// Hover, keyboard and touch for the words glossary.ts marks (and the older keyword chips: anything with data-tip="kw:").
// One tooltip beside the card or paragraph being read, one more for a word inside that tooltip, and nothing deeper.
// Event driven: no timers or listeners do any work while no word is under the pointer.
import { uiZoom } from './scale';
import './gloss.css';
import type { Game } from '../game/game';
import { TERM, liveOf, placeTip, termHTML, type Box } from './glossary';

const OPEN = 150, SWITCH = 170, CLOSE = 260;
const WORD = '.gl, [data-tip^="kw:"]';
/** what a tooltip must not cover: the thing being read */
const READING = '.rw-card, .spec-card, .gm-side, .mapcard, .fg-card, .fg-out, .slab, .wt, li, p';

const dist = (b: Box, x: number, y: number) => Math.hypot(Math.max(b.left - x, 0, x - b.right), Math.max(b.top - y, 0, y - b.bottom));

export class WordTips {
  private tips: HTMLElement[];
  /** the words whose tooltips are open: [outer, inner] */
  private words: (HTMLElement | null)[] = [null, null];
  private keys = ['', ''];
  private want: HTMLElement | null = null;
  private openTimer = 0; private closeTimer = 0;
  private x = 0; private y = 0; private near = Infinity;
  private touch = false; private byKey = false;
  private root: HTMLElement; private game: () => Game; private page: (id: string) => void;

  constructor(root: HTMLElement, game: () => Game, page: (id: string) => void) {
    this.page = page;
    this.root = root; this.game = game;
    this.tips = [0, 1].map((k) => { const d = document.createElement('div'); d.className = `wt hidden${k ? ' sub' : ''}`; d.setAttribute('role', 'tooltip'); d.id = `wt${k}`; return root.appendChild(d); });
    root.addEventListener('pointerover', (e) => { if (e.pointerType !== 'touch') this.over(e.target as HTMLElement, e); });
    root.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') this.over(null); });
    root.addEventListener('pointermove', (e) => this.moved(e), { passive: true });
    // window, capture: before the reward cards take the click
    window.addEventListener('pointerdown', (e) => this.down(e), true);
    window.addEventListener('click', (e) => this.click(e), true);
    window.addEventListener('keydown', (e) => { if (this.open && e.key === 'Escape' && this.byKey) this.close(); }, true);
    root.addEventListener('focusin', (e) => this.focus(e.target as HTMLElement));
    root.addEventListener('focusout', () => { if (this.byKey) this.close(); });
    root.addEventListener('scroll', () => this.close(), true);
  }
  get open() { return !!this.keys[0]; }

  /** a word the player can read now (cards still being dealt have their backs up) */
  private wordAt(el: HTMLElement | null): HTMLElement | null {
    const w = el?.closest?.<HTMLElement>(WORD) ?? null;
    return !w || w.closest('.rw-cards:not(.live)') || (w.closest('.wt.sub')) ? null : w;
  }

  private over(target: HTMLElement | null, e?: PointerEvent) {
    if (e) { this.x = e.clientX; this.y = e.clientY; }
    if (this.byKey && !target) return;
    const w = this.wordAt(target), inTip = target?.closest('.wt');
    if (w && w !== this.words[0] && w !== this.words[1]) {
      if (this.want === w) return;
      this.want = w;
      clearTimeout(this.openTimer);
      this.openTimer = window.setTimeout(() => { if (this.want === w && w.isConnected) this.show(w, inTip ? 1 : 0); this.want = null; }, this.open ? SWITCH : OPEN);
      if (!inTip) this.closeSoon();
      return;
    }
    this.want = null; clearTimeout(this.openTimer);
    if (w || inTip) { clearTimeout(this.closeTimer); this.closeTimer = 0; if (inTip && !inTip.classList.contains('sub') && w !== this.words[1] && this.keys[1]) this.closeSoon(1); }
    else if (this.open) this.closeSoon();
  }
  /** on the way to the tooltip nothing closes it, however far off the card's edge is */
  private moved(e: PointerEvent) {
    this.x = e.clientX; this.y = e.clientY;
    if (!this.closeTimer || !this.open) return;
    const d = Math.min(...this.tips.filter((_, k) => this.keys[k]).map((n) => dist(n.getBoundingClientRect(), this.x, this.y)));
    if (d < this.near - 1) { clearTimeout(this.openTimer); this.want = null; this.closeSoon(); }
    this.near = d;
  }
  private closeSoon(from = 0) {
    if (!this.keys[from]) return;
    clearTimeout(this.closeTimer);
    if (!this.closeTimer) this.near = Infinity;
    this.closeTimer = window.setTimeout(() => { this.closeTimer = 0; if (!this.byKey) this.close(from); }, CLOSE);
  }
  close(from = 0) {
    for (let k = from; k < 2; k++) { this.words[k]?.classList.remove('open'); this.words[k] = null; this.keys[k] = ''; this.tips[k].classList.add('hidden'); }
    if (!from) { clearTimeout(this.closeTimer); clearTimeout(this.openTimer); this.closeTimer = 0; this.want = null; this.byKey = false; this.touch = false; }
  }

  private show(word: HTMLElement, level: 0 | 1) {
    clearTimeout(this.closeTimer); this.closeTimer = 0;
    this.close(level);
    const id = word.dataset.tip!.slice(3), html = termHTML(id, liveOf(this.game()), level === 0);
    if (!html) return;
    this.words[level] = word; this.keys[level] = id; word.classList.add('open');
    this.put(level, html, word, TERM[id].colour);
  }
  private put(level: number, html: string, word: HTMLElement, colour: string) {
    const tip = this.tips[level];
    tip.innerHTML = `${html}<div class="wt-go">Click for its page</div>`; tip.style.setProperty('--wc', colour);
    tip.classList.remove('hidden', 'many');
    const at = word.getBoundingClientRect(), W = innerWidth, H = innerHeight;
    // the first reading surface that leaves room beside it; else the word's own block
    let read: Element = word.closest(READING) ?? word.parentElement!;
    const wide = word.closest('#towerpanel, #wavepanel, #inspector'); if (wide) read = wide;
    const z = uiZoom(this.game().meta.settings); // #ui is zoomed: layout px = screen px / z
    const box = read.getBoundingClientRect(), p = placeTip(at, box, tip.offsetWidth * z, tip.offsetHeight * z, W, H);
    tip.style.left = `${p.x / z}px`; tip.style.top = `${p.y / z}px`;
  }

  /** after a redraw: the word may be a new element, or gone */
  sync() {
    if (!this.open || (this.words[0]?.isConnected && this.words[0].getClientRects().length)) return;
    const again = this.byKey ? null : this.wordAt(document.elementFromPoint(this.x, this.y) as HTMLElement | null);
    if (again && again.dataset.tip === `kw:${this.keys[0]}`) { this.words[0] = again; again.classList.add('open'); } else this.close();
  }

  // ---- keyboard: a focused card or button explains all its words at once
  private focus(el: HTMLElement) {
    if (!el.matches(':focus-visible')) return;
    const ids = [...new Set([...(el.matches(WORD) ? [el] : el.querySelectorAll<HTMLElement>(WORD))].map((n) => n.dataset.tip!.slice(3)))].filter((id) => TERM[id]).slice(0, 4);
    if (!ids.length) { if (this.byKey) this.close(); return; }
    this.close();
    const live = liveOf(this.game());
    this.words[0] = el; this.keys[0] = ids[0]; this.byKey = true;
    this.put(0, ids.map((id) => `<div class="one">${termHTML(id, live, false)}</div>`).join(''), el, TERM[ids[0]].colour);
    this.tips[0].classList.toggle('many', ids.length > 1);
    el.setAttribute('aria-describedby', 'wt0');
  }

  // ---- touch: a tap on a word explains it and does nothing else
  private down(e: PointerEvent) {
    this.touch = e.pointerType === 'touch';
    if (!this.touch) return;
    const t = e.target as HTMLElement, w = this.wordAt(t);
    if (w) this.show(w, w.closest('.wt') ? 1 : 0);
    else if (!t.closest?.('.wt')) this.close();
  }
  private click(e: MouseEvent) {
    const t = e.target as HTMLElement;
    const tip = t.closest?.<HTMLElement>('.wt'), w = this.wordAt(t), touch = (e as PointerEvent).pointerType === 'touch';
    if (!tip && !w || !tip && !touch && w!.closest('button, [data-act], [data-ia]')) return; // a word on a card: the click is the card's
    e.stopPropagation(); e.preventDefault();
    const id = w ? w.dataset.tip!.slice(3) : this.keys[tip!.classList.contains('sub') ? 1 : 0];
    if (id && !(touch && w)) { this.close(); this.page(id); }
  }
}
