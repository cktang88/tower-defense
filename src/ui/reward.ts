// Reward and choice presentation: rarity cards (baked frames, art windows, foil), the reveal sequence (deal face
// down, rarity build-up, flip, burst, sting), hover tilt with a pointer-tracked holo sheen, and the pick (the chosen
// card flies to where it goes, the rest burn away). ui.ts and meta.ts build cards with rewardCardsHTML(); the UI calls
// fx.scan() after every render. All particles go to one canvas whose loop runs only while something is alive.
import './reward.css';
import type { UiSting } from '../audio';
import { gloss } from './glossary';

export type Tier = 0 | 1 | 2 | 3;
export const TIER_NAME = ['Common', 'Rare', 'Epic', 'Legendary'] as const;
export const TIER_COL = ['#c4b8a4', '#6f9cff', '#c070ff', '#ffc040'] as const;

export interface RewardCard {
  tier: Tier;
  act: string; arg: string | number;
  type: string;          // type line, e.g. "Rune · Element"
  name: string;
  ico: string;           // icon HTML
  accent?: string;       // element / road colour tinting the art window
  gain: string;          // what you get (green)
  price?: string;        // what it costs (red)
  chips?: { label: string; tip: string }[];
  extra?: string;        // raw HTML under the text (evolution path, fits line)
  also?: { name: string; ico: string; tip: string }; // a second rune that comes with the card
  rarity?: string;       // plate text; defaults to the tier name
  fly?: string;          // selector the chosen card flies to
  scene?: 'forge' | 'peaks' | 'rift' | 'frost' | 'inferno'; // painted backdrop in the art window
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
/** the numbers are what a player compares, so they are set larger than the words round them */
const numbers = (html: string) => html.replace(/(^|\s|\(|>)([+−×-]?\d[\d.,]*(?:%|m\b|s\b|×)?)/g, '$1<em>$2</em>');
/** what a gift takes away stands in the colour of a price */
const losses = (html: string) => html.replace(/−\d+(?:\.\d+)?% (?:fire rate|damage|range)/g, '<span class="rw-loss">$&</span>');
const gi = (n: string) => `<i class="gi gi-${n}"></i>`;

export function rewardCardHTML(c: RewardCard, i: number): string {
  const seen = new Set((c.chips ?? []).map((k) => k.tip.replace('kw:', ''))); // a word is marked once a card, and not when a chip explains it
  const chips = c.chips?.length ? `<div class="rw-chips">${c.chips.map((k) => `<span class="rw-kw" data-tip="${esc(k.tip)}">${esc(k.label)}</span>`).join('')}</div>` : '';
  const short = !c.price && !c.chips?.length && c.gain.length < 60;
  return `<div class="rw-card r${c.tier} sc-${c.scene ?? 'forge'}" data-act="${c.act}" data-arg="${c.arg}" data-fly="${esc(c.fly ?? '#blueprints')}" style="--n:${i};${c.accent && c.tier < 3 ? `--acc:${c.accent}` : ''}">
  ${c.tier === 3 ? '<i class="rw-rays"></i>' : ''}<i class="rw-aura"></i>
  <div class="rw-tilt"><div class="rw-flip">
    <div class="rw-face">
      <div class="rw-art"><i class="rw-scene"></i><i class="rw-tint"></i><i class="rw-glow"></i><span class="rw-ico">${c.ico}</span></div>
      <i class="rw-frame"></i><i class="rw-foil"></i><i class="rw-shine"></i>
      <h3 class="rw-name ${c.name.length > 17 ? 'long' : ''}">${esc(c.name)}</h3>
      <div class="rw-body ${short ? 'short' : ''}">
        <div class="rw-type">${gloss(esc(c.type), { seen })}</div>
        <div class="rw-gain">${gi('level')}<span>${gloss(numbers(losses(esc(c.gain))), { seen })}</span></div>
        ${c.price ? `<div class="rw-price">${gi('warning')}<span>${gloss(numbers(esc(c.price)), { seen })}</span></div>` : ''}
        ${gloss(c.extra ?? '', { seen })}${chips}
        ${c.also ? `<div class="rw-also" data-tip="${esc(c.also.tip)}">And also: ${c.also.ico}<b>${esc(c.also.name)}</b></div>` : ''}
      </div>
      <div class="rw-rar">${esc(c.rarity ?? TIER_NAME[c.tier])}</div>
      <i class="rw-glare"></i>
    </div>
    <div class="rw-back"><i class="rw-leak"></i></div>
  </div></div>
  ${c.tier >= 2 ? '<i class="rw-flash"></i>' : ''}<b class="keyhint" title="Press ${i + 1}">${i + 1}</b></div>`;
}

/** a row of reward cards; `key` identifies the offer so a re-render never replays its reveal */
export function rewardCardsHTML(cards: RewardCard[], key: string): string {
  return `<div class="rw-cards ${cards.length > 3 ? 'many' : ''}" data-reveal="${esc(key)}">${cards.map(rewardCardHTML).join('')}</div>`;
}

// ================================================================================== particles
interface P { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; col: string; g: number; drag: number; star: boolean; tx?: number; ty?: number }
interface Emitter { el: HTMLElement; tier: Tier; acc: number }

const DEAL = 0.42, DEAL_GAP = 0.09, FLIP_GAP = 0.14;
const CHARGE = [0, 0.22, 0.45, 0.95];
const BURST = [10, 22, 40, 90];

export class RewardFX {
  onSting?: (k: UiSting) => void;
  settings: () => { shake: boolean } = () => ({ shake: true });
  private root: HTMLElement;
  private layer: HTMLDivElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private parts: P[] = [];
  private emitters: Emitter[] = [];
  private sprites = new Map<string, HTMLCanvasElement>();
  private raf = 0;
  private last = 0;
  private dpr = 1;
  private revealKey = '';
  private revealing: HTMLElement | null = null;
  private timers: number[] = [];
  private recapKey = '';
  private reduced = matchMedia('(prefers-reduced-motion: reduce)');

  constructor(root: HTMLElement) {
    this.root = root;
    this.layer = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'rw-layer' }));
    this.canvas = document.body.appendChild(Object.assign(document.createElement('canvas'), { id: 'rw-canvas' }));
    this.ctx = this.canvas.getContext('2d')!;
    // capture phase: skip a reveal before ui.ts sees the click, start the pick animation before the modal re-renders
    root.addEventListener('click', (e) => this.onClickCapture(e), true);
    window.addEventListener('keydown', (e) => this.onKey(e), true);
    root.addEventListener('pointermove', (e) => this.onMove(e));
    root.addEventListener('pointerover', (e) => this.onOver(e));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.kick(); });
  }

  private get still() { return this.reduced.matches; }
  private sting(k: UiSting) { this.onSting?.(k); }

  // ------------------------------------------------------------------ scan after every ui render
  scan() {
    const box = this.root.querySelector<HTMLElement>('.rw-cards[data-reveal]');
    if (box) { this.fit(box); for (const b of box.querySelectorAll<HTMLElement>('.rw-body:not([data-fit])')) this.fitWords(b); }
    if (this.evoQueue.length && this.root.querySelector('.rw-panel, .mt-end')) { this.evoQueue.length = 0; this.layer.querySelector('.rw-evo')?.remove(); } // never over another choice
    if (box && !box.dataset.done) this.reveal(box);
    if (!box && this.revealing) this.stopReveal();
    for (const el of this.root.querySelectorAll<HTMLElement>('.rw-card.r3')) if (!this.emitters.some((m) => m.el === el)) this.emitters.push({ el, tier: 3, acc: 0 });
    const end = this.root.querySelector<HTMLElement>('.mt-end[data-recap]');
    if (end && end.dataset.recap !== this.recapKey) { this.recapKey = end.dataset.recap!; this.recap(end); }
    else if (end && !end.matches('.rc-play, .rc-done')) end.classList.add('seen');
    else if (end) end.classList.add('rc-done');
    if (this.emitters.length) this.kick();
  }

  /** the stage never scrolls: it shrinks for four cards, a large UI scale or a short window, and grows on a big screen */
  private fit(box: HTMLElement) {
    const p = box.closest<HTMLElement>('.panel');
    if (!p) return;
    p.style.removeProperty('--fit');
    const n = box.childElementCount, z = parseFloat(getComputedStyle(this.root).zoom || '1') || 1;
    // a phone gets low cards that fill its width, in real pixels: shrunk to fit, their words were 8 px high (reward.css, .sm). The class is on each card too, for the copy that flies away
    const sm = this.root.classList.contains('phone');
    for (const q of [box, ...box.children]) q.classList.toggle('sm', sm);
    if (sm) { p.style.setProperty('--fit', (1 / z).toFixed(4)); p.style.setProperty('--rw-w', `${innerWidth}px`); p.style.setProperty('--rw-h', `${innerHeight}px`); return; }
    const w = n * 264 + (n - 1) * 34 + 70, h = p.offsetHeight, W = innerWidth / z, H = innerHeight / z;
    const k = Math.min((H - 16) / h, W / w); // under 1 it must shrink; on a big screen it grows into three quarters of the room
    p.style.setProperty('--fit', (k < 1 ? k : Math.max(1, Math.min(1.5, k * 0.78))).toFixed(3));
  }

  /** a card with a lot to say uses smaller letters: its words never run over its name or its foot */
  private fitWords(b: HTMLElement) {
    if (!b.offsetHeight) return;
    b.dataset.fit = '1';
    if (b.closest('.sm')) return; // there the picture gives way to the words
    const kids = [...b.children] as HTMLElement[];
    for (let f = 1; f > 0.7; f -= 0.06) {
      b.style.setProperty('--words', f.toFixed(2));
      const B = b.getBoundingClientRect(), k = B.height / b.offsetHeight, rs = kids.map((q) => q.getBoundingClientRect()).filter((r) => r.height); // the card may be small, or turned
      if (Math.max(...rs.map((r) => r.bottom)) - Math.min(...rs.map((r) => r.top)) <= B.height + 6 * k) return;
    }
  }

  private reveal(box: HTMLElement) {
    box.dataset.done = '1';
    const key = box.dataset.reveal!;
    const cards = [...box.querySelectorAll<HTMLElement>('.rw-card')];
    if (key === this.revealKey || this.still) { // already shown (a re-render) or reduced motion: just settle
      box.classList.add('live');
      if (key !== this.revealKey) { this.revealKey = key; box.classList.add('fade'); this.sting(`flip${this.maxTier(cards)}` as UiSting); }
      return;
    }
    this.revealKey = key;
    this.stopReveal();
    this.revealing = box;
    box.classList.add('dealing');
    cards.forEach((c, i) => { c.style.animationDelay = `${i * DEAL_GAP}s`; this.at(i * DEAL_GAP, () => this.sting('deal')); });
    // flip in rarity order so the best card comes last and builds longest
    const order = cards.map((c, i) => ({ c, i, t: this.tierOf(c) })).sort((a, b) => a.t - b.t || a.i - b.i);
    let t = DEAL + (cards.length - 1) * DEAL_GAP;
    for (const { c, t: tier } of order) {
      const ch = CHARGE[tier];
      if (ch) this.at(t, () => this.charge(c, tier));
      t += ch;
      this.at(t, () => this.flip(c, tier));
      t += FLIP_GAP;
    }
    this.at(t + 0.25, () => this.settle(box));
  }

  private charge(c: HTMLElement, tier: Tier) {
    c.classList.add('charge');
    if (tier >= 2) this.sting(tier === 3 ? 'charge3' : 'charge2');
    if (tier === 3) { // embers sucked into the card
      const r = c.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      for (let k = 0; k < 40; k++) {
        const a = Math.random() * Math.PI * 2, d = 160 + Math.random() * 120, life = 0.5 + Math.random() * 0.4;
        this.parts.push({ x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d, vx: 0, vy: 0, life, max: life, size: 3 + Math.random() * 4, col: TIER_COL[3], g: 0, drag: 0, star: false, tx: cx, ty: cy });
      }
      this.kick();
    }
  }

  private flip(c: HTMLElement, tier: Tier) {
    c.classList.remove('charge');
    c.classList.add('up');
    this.sting(`flip${tier}` as UiSting);
    this.at(0.16, () => this.burstAt(c, tier));
    if (tier === 3 && this.settings().shake) {
      const p = c.closest<HTMLElement>('.panel');
      p?.classList.remove('rw-shake'); void p?.offsetWidth; p?.classList.add('rw-shake');
    }
  }

  private settle(box: HTMLElement) {
    box.classList.remove('dealing');
    box.classList.add('live');
    box.querySelectorAll('.rw-card').forEach((c) => { c.classList.add('up'); c.classList.remove('charge'); });
    if (this.revealing === box) this.revealing = null;
  }

  /** finish the reveal at once (click or Space): every card face up, one sting for the best card */
  skip() {
    const box = this.revealing;
    if (!box) return;
    this.timers.forEach(clearTimeout); this.timers = [];
    box.classList.add('instant');
    const cards = [...box.querySelectorAll<HTMLElement>('.rw-card')];
    const unflipped = cards.filter((c) => !c.classList.contains('up'));
    this.settle(box);
    if (unflipped.length) { this.sting(`flip${this.maxTier(unflipped)}` as UiSting); unflipped.forEach((c) => this.burstAt(c, this.tierOf(c), 0.5)); }
    requestAnimationFrame(() => box.classList.remove('instant'));
  }

  private stopReveal() { this.timers.forEach(clearTimeout); this.timers = []; this.revealing = null; }
  /** run f after sec (on the virtual clock in manual mode); `keep` timers survive a skipped or replaced reveal */
  private at(sec: number, f: () => void, keep = false) {
    if (this.manual) { this.queue.push({ t: this.vnow + sec, f }); return; }
    const id = window.setTimeout(f, sec * 1000);
    if (!keep) this.timers.push(id);
  }
  private tierOf(c: HTMLElement): Tier { return (Number(/\br(\d)\b/.exec(c.className)?.[1] ?? 0) as Tier); }
  private maxTier(cs: HTMLElement[]): Tier { return cs.reduce<number>((a, c) => Math.max(a, this.tierOf(c)), 0) as Tier; }

  // ------------------------------------------------------------------ input
  private onClickCapture(e: MouseEvent) {
    const t = e.target as HTMLElement;
    if (this.revealing && this.revealing.isConnected) {
      if (this.revealing.closest('.modal')?.contains(t)) { e.stopPropagation(); e.preventDefault(); this.skip(); }
      return;
    }
    const card = t.closest<HTMLElement>('.rw-cards.live .rw-card');
    if (card) { this.pick(card); return; }
    const spec = t.closest<HTMLElement>('.spec-card');
    if (spec) { this.burstAt(spec, spec.classList.contains('sig') ? 2 : 1, 0.6); this.sting('pick'); }
  }

  private onKey(e: KeyboardEvent) {
    if (this.revealing?.isConnected && (e.key === ' ' || e.key === 'Enter' || e.key === 'Escape')) {
      if (e.key !== 'Escape') { e.preventDefault(); e.stopPropagation(); }
      this.skip();
      return;
    }
    if (e.key >= '1' && e.key <= '9' && !e.repeat) {
      const card = this.root.querySelectorAll<HTMLElement>('.rw-cards .rw-card')[Number(e.key) - 1];
      if (!card) return;
      if (this.revealing) this.skip();
      // drafts are chosen by main.ts's own key handler; Keystones have none, so click the card for them
      if (card.dataset.act === 'draft') this.pick(card); else card.click();
    }
  }

  private onOver(e: PointerEvent) {
    const card = (e.target as HTMLElement).closest<HTMLElement>('.rw-cards.live .rw-card');
    if (card && card !== this.hover) {
      if (this.hover) this.untilt(this.hover);
      this.hover = card;
      if (!this.still) { card.classList.remove('jig'); void card.offsetWidth; card.classList.add('jig'); }
    }
  }
  private hover: HTMLElement | null = null;

  private onMove(e: PointerEvent) {
    const card = (e.target as HTMLElement).closest<HTMLElement>('.rw-cards.live .rw-card, .spec-card');
    if (!card) { if (this.hover) { this.untilt(this.hover); this.hover = null; } return; }
    const r = card.getBoundingClientRect();
    const px = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), py = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    const s = card.style, k = this.still ? 0 : card.classList.contains('spec-card') ? 4 : 11;
    s.setProperty('--mx', `${(px * 100).toFixed(1)}%`); s.setProperty('--my', `${(py * 100).toFixed(1)}%`);
    s.setProperty('--ry', `${((px - 0.5) * 2 * k).toFixed(2)}deg`); s.setProperty('--rx', `${((0.5 - py) * 2 * k).toFixed(2)}deg`);
    s.setProperty('--px', ((px - 0.5) * 2).toFixed(2)); s.setProperty('--py', ((py - 0.5) * 2).toFixed(2));
    s.setProperty('--hyp', Math.min(1, Math.hypot(px - 0.5, py - 0.5) * 2).toFixed(2));
  }
  private untilt(c: HTMLElement) { for (const p of ['--mx', '--my', '--rx', '--ry', '--px', '--py', '--hyp']) c.style.removeProperty(p); }

  // ------------------------------------------------------------------ the pick: fly to the target, burn the rest
  pick(card: HTMLElement) {
    const box = card.closest<HTMLElement>('.rw-cards');
    if (!box || box.dataset.picked) return;
    box.dataset.picked = '1';
    this.sting('pick');
    const tier = this.tierOf(card);
    const target = document.querySelector<HTMLElement>(card.dataset.fly || '#blueprints') ?? document.querySelector<HTMLElement>('#topbar');
    const clone = (el: HTMLElement, pad = false) => {
      const r = el.getBoundingClientRect(), z = r.width / el.offsetWidth; // UI scale and stage fit together
      const c = el.cloneNode(true) as HTMLElement;
      c.classList.add('rw-ghost'); c.removeAttribute('data-act');
      Object.assign(c.style, { left: `${r.left - (pad ? 46 * z : 0)}px`, top: `${r.top - (pad ? 70 * z : 0)}px`, width: `${el.offsetWidth}px`, height: `${el.offsetHeight}px`, transform: `scale(${z})` });
      this.layer.appendChild(c);
      return { c, r, z };
    };
    if (this.still) return;
    const { c, r, z } = clone(card);
    this.burstAt(card, tier, 0.6);
    const tr = target?.getBoundingClientRect();
    const dx = tr ? tr.left + tr.width / 2 - (r.left + r.width / 2) : 0, dy = tr ? tr.top + tr.height / 2 - (r.top + r.height / 2) : -300;
    const fly = c.animate([
      { transform: `translate(0,0) scale(${z})`, opacity: 1 },
      { transform: `translate(0,-24px) scale(${z * 1.1}) rotate(-2deg)`, opacity: 1, offset: 0.22 },
      { transform: `translate(${dx}px,${dy}px) scale(${z * 0.12}) rotate(8deg)`, opacity: 0.2 },
    ], { duration: 640, easing: 'cubic-bezier(.5,0,.75,.2)', fill: 'forwards' });
    for (let k = 1; k < 20; k++) this.at(k * 0.03, () => { if (c.isConnected) this.trail(c, tier); }, true);
    this.at(0.62, () => {
      fly.cancel(); c.remove();
      if (tr) { this.burstXY(tr.left + tr.width / 2, tr.top + tr.height / 2, tier, 0.45); this.sting('land'); }
    }, true);
    let burnt = false;
    for (const o of box.querySelectorAll<HTMLElement>('.rw-card')) {
      if (o === card) continue;
      const g = clone(o, true).c;
      g.classList.add('rw-burn');
      this.embers(o);
      burnt = true;
      this.at(0.6, () => g.remove(), true);
    }
    if (burnt) this.sting('burn');
  }

  // ------------------------------------------------------------------ evolution discovered: a non-blocking legendary moment
  private evoQueue: { name: string; blurb: string }[] = [];
  evolution(name: string, blurb: string) {
    this.evoQueue.push({ name, blurb });
    if (this.evoQueue.length === 1) this.showEvo();
  }
  private showEvo() {
    const { name, blurb } = this.evoQueue[0], hold = this.evoQueue.length > 1 ? 1.8 : 3.2; // several at once: keep them moving
    const el = document.createElement('div');
    el.className = 'rw-evo';
    el.innerHTML = `<i class="rw-rays"></i><i class="rw-crest"></i><div class="rw-evo-plate"><div class="rw-type">Evolution discovered</div>${gi('evolution')}<h3>${esc(name)}</h3><p>${esc(blurb)}</p></div>`;
    this.layer.appendChild(el);
    this.sting('flip3');
    this.at(0.12, () => { const p = el.querySelector<HTMLElement>('.rw-evo-plate'); if (p) this.burstAt(p, 3); });
    this.at(hold, () => el.classList.add('out'), true);
    this.at(hold + 0.55, () => { if (!el.isConnected) return; el.remove(); this.evoQueue.shift(); if (this.evoQueue.length) this.showEvo(); }, true);
  }

  // ------------------------------------------------------------------ recap: stats tick up, unlocked goals stamp in
  private recap(end: HTMLElement) {
    if (this.still) { end.classList.add('rc-done'); return; }
    end.classList.add('rc-play');
    const win = !!end.querySelector('.end-title:not(.fall)');
    end.querySelectorAll<HTMLElement>('[data-count]').forEach((n) => {
      const to = Number(n.dataset.count), t0 = performance.now(), dur = 1100;
      const step = () => { const k = Math.min(1, (performance.now() - t0) / dur); n.textContent = Math.round(to * (1 - (1 - k) ** 3)).toLocaleString(); if (k < 1 && n.isConnected) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    });
    end.querySelectorAll<HTMLElement>('.gm-won').forEach((u, i) => this.at(1.15 + i * 0.35, () => { if (u.isConnected) { this.burstAt(u, 3, 0.5); this.sting('flip2'); } }));
    if (win) this.at(0.3, () => { const h = end.querySelector<HTMLElement>('.end-title'); if (h) { this.burstAt(h, 3); } });
  }

  // ------------------------------------------------------------------ particle helpers
  private burstAt(el: HTMLElement, tier: Tier, scale = 1) {
    const r = el.getBoundingClientRect();
    this.burstXY(r.left + r.width / 2, r.top + r.height / 2, tier, scale, r.width / 2, r.height / 2);
  }

  private burstXY(x: number, y: number, tier: Tier, scale = 1, hw = 24, hh = 24) {
    if (this.still || document.hidden) return;
    const n = Math.round(BURST[tier] * scale), col = TIER_COL[tier];
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2, sp = (60 + Math.random() ** 2 * 620) * (0.6 + tier * 0.2), life = 0.5 + Math.random() * (0.5 + tier * 0.25);
      this.parts.push({ x: x + Math.cos(a) * hw * (0.8 + Math.random() * 0.3), y: y + Math.sin(a) * hh * (0.8 + Math.random() * 0.3), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 80, life, max: life,
        size: 3 + Math.random() * (3 + tier * 2), col: Math.random() < 0.25 ? '#fff6dc' : col, g: 260, drag: 2.2, star: Math.random() < 0.3 + tier * 0.1 });
    }
    this.kick();
  }

  private trail(el: HTMLElement, tier: Tier) {
    const r = el.getBoundingClientRect();
    for (let k = 0; k < 3; k++) {
      const life = 0.35 + Math.random() * 0.3;
      this.parts.push({ x: r.left + Math.random() * r.width, y: r.top + Math.random() * r.height, vx: (Math.random() - 0.5) * 40, vy: (Math.random() - 0.5) * 40, life, max: life, size: 3 + Math.random() * 4, col: TIER_COL[tier], g: 0, drag: 1, star: true });
    }
    this.kick();
  }

  private embers(el: HTMLElement) {
    if (this.still) return;
    const r = el.getBoundingClientRect();
    for (let k = 0; k < 26; k++) {
      const life = 0.4 + Math.random() * 0.6;
      this.parts.push({ x: r.left + Math.random() * r.width, y: r.top + Math.random() * r.height, vx: (Math.random() - 0.5) * 60, vy: -40 - Math.random() * 90, life, max: life, size: 2 + Math.random() * 3, col: Math.random() < 0.5 ? '#ff6a1a' : '#ffc070', g: -60, drag: 1.2, star: false });
    }
    this.kick();
  }

  private sprite(col: string, star: boolean) {
    const key = col + star;
    let s = this.sprites.get(key);
    if (s) return s;
    s = document.createElement('canvas'); s.width = s.height = 64;
    const c = s.getContext('2d')!, g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.1, col); g.addColorStop(0.35, col + '55'); g.addColorStop(1, col + '00');
    c.fillStyle = g; c.fillRect(0, 0, 64, 64);
    if (star) { // four-point twinkle
      c.globalCompositeOperation = 'lighter'; c.fillStyle = col;
      for (const [w, h] of [[64, 3], [3, 64]]) { const l = c.createLinearGradient(32 - w / 2, 32 - h / 2, 32 + w / 2, 32 + h / 2); l.addColorStop(0, 'rgba(0,0,0,0)'); l.addColorStop(0.5, '#fff'); l.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = l; c.fillRect(32 - w / 2, 32 - h / 2, w, h); }
    }
    this.sprites.set(key, s);
    return s;
  }

  private kick() {
    if (this.raf || document.hidden) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  private frame(now: number) {
    this.raf = 0;
    if (this.manual) return;
    const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
    this.step(dt);
    this.draw(now);
    if ((this.parts.length || this.emitters.length) && !document.hidden) this.raf = requestAnimationFrame((t) => this.frame(t));
    else this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  private step(dt: number) {
    // legendary idle sparkle: a few motes rising around each face-up legendary card
    this.emitters = this.emitters.filter((m) => m.el.isConnected);
    for (const m of this.emitters) {
      if (!m.el.classList.contains('up') && !m.el.closest('.live')) continue;
      m.acc += dt * 14;
      const r = m.el.getBoundingClientRect();
      while (m.acc > 1 && this.parts.length < 500) {
        m.acc -= 1;
        const edge = Math.random(), life = 0.9 + Math.random() * 0.8;
        const x = edge < 0.5 ? r.left + Math.random() * r.width : (Math.random() < 0.5 ? r.left : r.right) + (Math.random() - 0.5) * 16;
        const y = edge < 0.5 ? r.bottom - Math.random() * 20 : r.top + Math.random() * r.height;
        this.parts.push({ x, y, vx: (Math.random() - 0.5) * 18, vy: -30 - Math.random() * 50, life, max: life, size: 2 + Math.random() * 4, col: TIER_COL[3], g: -10, drag: 0.4, star: Math.random() < 0.4 });
      }
    }
    const ps = this.parts;
    let w = 0;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      p.life -= dt;
      if (p.life <= 0) continue;
      if (p.tx !== undefined) { const k = 1 - p.life / p.max; p.x += (p.tx - p.x) * Math.min(1, dt * (2 + k * 10)); p.y += (p.ty! - p.y) * Math.min(1, dt * (2 + k * 10)); }
      else { p.vx -= p.vx * p.drag * dt; p.vy += p.g * dt - p.vy * p.drag * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
      ps[w++] = p;
    }
    ps.length = w;
  }

  private draw(now: number) {
    const cv = this.canvas, dpr = Math.min(1.5, devicePixelRatio || 1);
    if (cv.width !== Math.round(innerWidth * dpr) || cv.height !== Math.round(innerHeight * dpr) || dpr !== this.dpr) {
      this.dpr = dpr; cv.width = Math.round(innerWidth * dpr); cv.height = Math.round(innerHeight * dpr);
    }
    const c = this.ctx;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.globalCompositeOperation = 'lighter';
    this.parts.forEach((p, i) => {
      const k = p.life / p.max, a = Math.min(1, k * 2.5) * (p.star ? 0.6 + 0.4 * Math.sin(now / 60 + i) : 1);
      const s = p.size * (p.star ? 3.2 : 2.2) * (0.6 + 0.4 * k);
      c.globalAlpha = a;
      const v = p.star ? 0 : Math.hypot(p.vx, p.vy);
      if (v > 90) { // fast sparks streak along their path
        const q = Math.min(4, v / 90), co = p.vx / v * dpr, si = p.vy / v * dpr;
        c.setTransform(co, si, -si, co, p.x * dpr, p.y * dpr);
        c.drawImage(this.sprite(p.col, false), -s * q, -s * 0.5, s * q * 2, s);
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
      } else c.drawImage(this.sprite(p.col, p.star), p.x - s, p.y - s, s * 2, s * 2);
    });
    c.globalAlpha = 1;
  }

  // ------------------------------------------------------------------ deterministic preview (tools/ui/preview.ts ?at=)
  /** manual mode: timers queue on a virtual clock instead of setTimeout, and nothing animates until seek() */
  manual = false;
  private queue: { t: number; f: () => void }[] = [];
  private vnow = 0;
  private born = new Map<Animation, number>();
  /** jump the reveal to `sec` after it began: run due timers in order, step particles between them, then pose and
   *  pause every CSS animation and transition at the matching time and draw the particles once */
  seek(sec: number) {
    const born = this.born;
    const note = () => { getComputedStyle(document.body).opacity; for (const a of document.getAnimations()) if (!born.has(a)) born.set(a, this.vnow); };
    note();
    for (;;) {
      this.queue.sort((a, b) => a.t - b.t);
      const e = this.queue[0];
      if (!e || e.t > sec) break;
      this.queue.shift();
      for (; this.vnow + 1 / 60 <= e.t; this.vnow += 1 / 60) this.step(1 / 60);
      this.vnow = e.t;
      this.pose(); // so f measures cards where they really are at this moment
      e.f();
      document.body.offsetWidth; // flush styles so new transitions and animations exist
      note();
    }
    for (; this.vnow + 1 / 60 <= sec; this.vnow += 1 / 60) this.step(1 / 60);
    this.vnow = sec;
    this.pose();
    this.draw(performance.now());
  }
  private pose() { // live animations only: pausing a cancelled CSS animation revives it
    for (const a of document.getAnimations()) { a.pause(); a.currentTime = (this.vnow - (this.born.get(a) ?? this.vnow)) * 1000; }
  }

}
