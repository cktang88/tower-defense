// The Field Guide: the one book of the game. It lies over whatever the player was doing (title, map, battle, Forge, reward
// cards) without touching any of it, holds the battle, and goes away again. First page: the game in six pictures and the
// questions people come with. Then search, six chapters, and pages of one form (ui/book-pages.ts, ui/book-search.ts).
// Its keys are caught before the battle's own. Nothing here runs while it is closed.
import './book.css';
import './book-drawings.css';
import { DRAWINGS } from './book-drawings';
import { foePic, towerPic } from './art';
import { liveOf, TERM, glossed } from './glossary';
import { CHAPTERS, SECTS, STEPS_SIX, TROUBLES, knownTo, pageOf, pages, type ChapterId, type Page } from './book-pages';
import { type Lore, teach } from './book-intents';
import { marked, search } from './book-search';
import { KEY_HELP } from './keys';
import type { EnemyKind } from '../sim/enemies';
import { ALL_ELEMENTS, type ElementId } from '../sim/components';
import { ELEMENT_WORD } from '../sim/surface';
import { LORE } from '../game/lore';
import { open as allowed } from '../game/stages';
import { prog } from '../game/meta';
import { saveMeta } from '../game/run';
import type { Game } from '../game/game';

const esc = (x: string) => x.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const gi = (n: string) => `<i class="gi gi-${n}"></i>`;
/** a scene in small tokens: t:<weapon>:<element>, f:<enemy>, i:<icon>, each with *n for a group and !icon for a mark; > + = ! between them */
export function sceneHTML(scene: string): string {
  let k = 0;
  return scene.split(' ').filter(Boolean).map((x) => {
    if (x === '>') return '<span class="sc-go"><i></i><i></i><i></i></span>';
    if (x.length === 1) return `<b class="sc-op">${x}</b>`;
    const [, kind, id, el, n, mark] = /^([tfi]):([\w-]+)(?::(\w+))?(?:\*(\d))?(?:!([\w-]+))?$/.exec(x) ?? [];
    const one = kind === 't' ? `<span class="art f-${el}">${towerPic({ delivery: id, element: el })}</span>` : kind === 'f' ? foePic(id as EnemyKind) : `<span class="art f-${/^e-(\w+)$/.exec(id)?.[1] ?? 'stone'}">${gi(id)}</span>`;
    return `<span class="sc ${kind === 'f' ? 'walks' : ''} ${Number(n) > 1 ? 'crowd' : ''}" style="--k:${k++}">${one.repeat(Number(n) || 1)}${mark ? `<em>${gi(mark)}</em>` : ''}</span>`;
  }).join('');
}

/** what has not been found is a dark shape on a lit ground */
const pic = (p: Page, known: boolean) => (known ? p.tile : `<span class="bk-shade ${p.id.startsWith('foe:') ? 'round' : ''}">${p.tile}</span>`);

interface View { /** '' is the first page */ ch: ChapterId | ''; id: string; q: string; sect: string; only: string }
const START: View = { ch: '', id: '', q: '', sect: '', only: '' };

export class Book {
  private el: HTMLElement | null = null;
  private game: () => Game;
  private at: View = START; private past: View[] = []; private next: View[] = [];
  private isOpen = false; private froze = false; private more = false; private asked: Element | null = null;
  /** where to go when a page names a homeland */
  onHome: (id: string) => void = () => {};
  onToggle: (open: boolean) => void = () => {};
  private root: HTMLElement;
  constructor(root: HTMLElement, game: () => Game) { this.root = root; this.game = game; window.addEventListener('keydown', (e) => { if (this.isOpen) this.key(e); }, true); }
  get open() { return this.isOpen; }

  private learnt = false;
  /** the words beginners use: a small file, fetched when the guide first opens. Without it the search still knows the pages' own words. */
  private async learn() {
    if (this.learnt) return; this.learnt = true;
    try { const r = await fetch('./assets/guide/search.json'); if (!r.ok) throw new Error(String(r.status)); teach(await r.json() as Lore); if (this.isOpen && this.at.q) this.draw(); } catch { this.learnt = false; }
  }
  /** opens at a page, or where it was last left; from another page it is one step further, and Back returns */
  show(id = '') {
    this.learn();
    const g = this.game(), p = id ? pageOf(id) : undefined;
    if (!this.isOpen) {
      this.asked = document.activeElement; this.isOpen = true; this.past = []; this.next = [];
      this.froze = !g.paused; g.paused = true;
      if (!prog(g.meta).book) { prog(g.meta).book = pages().filter((x) => x.known && x.known(g)).map((x) => x.id); saveMeta(g.meta); } // what was met before the book came is not news
      this.make(); this.at = START; this.el!.classList.add('open'); this.onToggle(true);
      if (p) this.at = { ...START, ch: p.ch, id: p.id };
      this.draw(true); this.input.focus({ preventScroll: true });
    } else if (p) this.go({ ...START, ch: p.ch, id: p.id }); else if (!id) this.go(START);
  }
  close() {
    if (!this.isOpen) return;
    const P = prog(this.game().meta), met = pages().filter((x) => x.known && this.knows(x)).map((x) => x.id);
    if (met.some((x) => !P.book?.includes(x))) { P.book = met; saveMeta(this.game().meta); } // 'New' is what was met since the guide was last open
    this.isOpen = false; this.el!.classList.remove('open'); this.input.blur();
    if (this.froze) this.game().paused = false;
    this.onToggle(false);
    if (this.asked instanceof HTMLElement && this.asked.isConnected) this.asked.focus({ preventScroll: true });
  }
  toggle(id = '') { if (this.isOpen) this.close(); else this.show(id); }

  private go(v: View, step = true) {
    if (step && JSON.stringify(v) !== JSON.stringify(this.at)) { this.past.push(this.at); this.next = []; }
    this.at = v; this.more = false; this.draw(true);
  }
  private turn(back: boolean) { const [a, b] = back ? [this.past, this.next] : [this.next, this.past], v = a.pop(); if (v) { b.push(this.at); this.at = v; this.more = false; this.draw(true); } }

  // ------------------------------------------------------------------------------------------------ the shell
  private get input() { return this.el!.querySelector('input')!; }
  private part(n: string) { return this.el!.querySelector<HTMLElement>(`.bk-${n}`)!; }
  private make() {
    if (this.el) return;
    const d = this.el = document.createElement('div'); d.id = 'book'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', 'Field Guide');
    d.innerHTML = `<div class="panel bk"><header class="bk-head"><button class="btn small" data-bk="back" aria-label="Back" title="Back (Alt and left arrow)">${gi('prev')}</button><button class="btn small" data-bk="fwd" aria-label="Forward" title="Forward (Alt and right arrow)">${gi('next')}</button>
      <label class="bk-find">${gi('inspect')}<input type="text" spellcheck="false" autocomplete="off" placeholder="Ask or search: flyers, more gold, slow" aria-label="Search the Field Guide" aria-controls="bk-list"><button data-bk="wipe" aria-label="Clear the search" title="Clear">${gi('close')}</button></label>
      <button class="btn" data-bk="close">Close <kbd>Esc</kbd></button></header>
      <nav class="bk-nav" aria-label="Chapters"></nav><div class="bk-body"><div class="bk-list" id="bk-list"></div><article class="bk-page" tabindex="-1" aria-live="polite"></article><div class="bk-start"></div><span class="bk-down l"></span><span class="bk-down r"></span></div></div>`;
    for (const n of ['list', 'page', 'start']) this.part(n).addEventListener('scroll', () => this.ends(), { passive: true });
    for (const ev of ['pointerdown', 'pointerup', 'wheel', 'mousemove']) d.addEventListener(ev, (e) => e.stopPropagation());
    d.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); });
    d.addEventListener('input', (e) => { e.stopPropagation(); if (e.target === this.input) this.ask(this.input.value); });
    d.addEventListener('click', (e) => { e.stopPropagation(); const t = e.target as HTMLElement; if (t === d) { this.close(); return; } const b = t.closest<HTMLElement>('[data-bk]'); if (b) this.act(b.dataset.bk!, b.dataset.arg ?? ''); });
    this.root.appendChild(d);
  }
  private act(a: string, arg: string) {
    const v = this.at;
    if (a === 'close') this.close();
    else if (a === 'back' || a === 'fwd') this.turn(a === 'back');
    else if (a === 'wipe') { this.input.value = ''; this.ask(''); this.input.focus(); }
    else if (a === 'home') this.go(START);
    else if (a === 'ch') this.go({ ...START, ch: arg as ChapterId });
    else if (a === 'sect') this.go({ ...v, id: '', q: '', sect: v.sect === arg ? '' : arg });
    else if (a === 'only') this.go({ ...v, id: '', q: '', only: v.only === arg ? '' : arg });
    else if (a === 'pick') this.go({ ...v, id: arg });
    else if (a === 'page') this.show(arg);
    else if (a === 'more') { this.more = !this.more; this.draw(); this.part('page').querySelector<HTMLElement>('[data-bk="more"]')?.focus(); }
    else if (a === 'try') { this.input.value = arg; this.ask(arg); this.input.focus(); }
    else if (a === 'land') { this.close(); this.onHome(arg); }
  }
  /** a search is one step back, however long it was typed */
  private ask(q: string) {
    const was = this.at, v: View = q.trim() ? { ...START, ch: was.ch, q, id: '' } : { ...START, ch: was.ch };
    if (!was.q && q.trim()) { this.past.push(was); this.next = []; }
    if (!q.trim() && was.q && this.past.length) { this.at = this.past.pop()!; this.next = []; } else this.at = v;
    this.more = false; this.draw(true);
  }

  // ------------------------------------------------------------------------------------------------ what the pages show
  private readonly knows = (p: Page) => knownTo(p, this.game());
  private isNew(p: Page) { return !!p.known && this.knows(p) && !(prog(this.game().meta).book ?? []).includes(p.id); }
  /** the pages in the list on the left, as they are shown */
  private listed(): Page[] {
    const v = this.at;
    if (v.q) return search(v.q, this.knows).map((h) => h.p);
    if (!v.ch) return [];
    return SECTS[v.ch].flatMap((x) => pages().filter((p) => p.ch === v.ch && p.sect === x)).filter((p) => (!v.sect || p.sect === v.sect) && this.passes(p));
  }
  private passes(p: Page) { const o = this.at.only; return !o || (o === 'new' ? this.isNew(p) : o === 'lost' ? !this.knows(p) : p.tags.has(o) && this.knows(p)); }
  private draw(scroll = false) {
    const g = this.game(), v = this.at, el = this.el!, list = this.listed(), P = prog(g.meta);
    const cur = v.id ? pageOf(v.id) : list[0];
    const front = !v.ch && !v.q && !v.id;
    el.querySelector('.bk')!.classList.toggle('front', front); el.querySelector('.bk')!.classList.toggle('asking', !!v.q);
    for (const [a, on] of [['back', this.past.length], ['fwd', this.next.length]] as const) { const b = el.querySelector<HTMLButtonElement>(`[data-bk="${a}"]`)!; b.classList.toggle('disabled', !on); b.setAttribute('aria-disabled', String(!on)); }
    if (this.input.value !== v.q) this.input.value = v.q;
    const chapter = cur && !front && !v.q ? cur.ch : v.q ? '' : v.ch, news = (c: string) => pages().some((p) => p.ch === c && this.isNew(p));
    this.put('nav', `<button data-bk="home" ${front ? 'aria-current="page"' : ''}>${gi('codex')}<span>How to play</span></button>${(Object.keys(CHAPTERS) as ChapterId[]).map((c) => `<button data-bk="ch" data-arg="${c}" ${c === chapter ? 'aria-current="page"' : ''}>${gi(CHAPTERS[c][1])}<span>${CHAPTERS[c][0]}</span>${news(c) ? '<em>New</em>' : ''}</button>`).join('')}`);
    this.put('start', front ? this.frontHTML() : '');
    this.put('list', front ? '' : v.q ? this.foundHTML(list, cur) : this.listHTML(list, cur));
    this.put('page', front ? '' : cur ? this.pageHTML(cur) : '');
    if (cur && !front && this.isNew(cur) && (v.id || v.q)) { (P.book ??= []).push(cur.id); saveMeta(g.meta); }
    if (scroll) { this.part('page').scrollTop = 0; this.part('start').scrollTop = 0; this.part('list').querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' }); }
    this.ends();
  }
  /** a shade and an arrow where a column goes on below its edge */
  private ends() { for (const [n, c] of [['list', 'l'], ['page', 'r']] as const) { const d = this.part(n); this.el!.querySelector(`.bk-down.${c}`)!.classList.toggle('on', d.scrollHeight - d.scrollTop - d.clientHeight > 14); } }
  private put(n: string, html: string) { const d = this.part(n) as HTMLElement & { was?: string }; if (d.was !== html) { d.was = html; const y = d.scrollTop; d.innerHTML = html; d.scrollTop = y; } }

  private frontHTML() {
    return `<h2>The game in six pictures</h2><div class="bk-six">${STEPS_SIX.map(([id, sc, n, line], k) => `<button data-bk="page" data-arg="${id}"><span class="scene">${sceneHTML(sc)}</span><b><i>${k + 1}</i> ${n}</b><span>${esc(line)}</span></button>`).join('')}</div>
      <h2>What do you want to know?</h2><div class="bk-ask">${TROUBLES.map(([q, id]) => { const p = pageOf(id)!; return `<button data-bk="page" data-arg="${id}">${p.tile}<span>${esc(q)}</span></button>`; }).join('')}</div>`;
  }
  private tile(p: Page, on: boolean) {
    const k = this.knows(p), fresh = this.isNew(p);
    return `<button class="bk-tile ${k ? '' : 'unknown'}" data-bk="pick" data-arg="${esc(p.id)}" ${on ? 'aria-current="true"' : ''} ${k ? '' : `aria-label="Not found yet. ${esc(p.riddle ?? '')}"`}>${pic(p, k)}<span>${k ? esc(p.name) : 'Not found'}</span>${fresh ? '<em>New</em>' : ''}</button>`;
  }
  private listHTML(list: Page[], cur?: Page) {
    const v = this.at, ch = v.ch as ChapterId, mine = pages().filter((p) => p.ch === ch), chip = (a: string, arg: string, on: boolean, html: string, label = '') => `<button class="bk-chip" data-bk="${a}" data-arg="${arg}" aria-pressed="${on}" ${label ? `title="${label}" aria-label="${label}"` : ''}>${html}</button>`;
    const only: string[] = [];
    if (mine.some((p) => p.tags.has('air'))) only.push(chip('only', 'air', v.only === 'air', `${gi('air-yes')} Hits flyers`));
    if (mine.some((p) => p.tags.has('flies'))) only.push(chip('only', 'flies', v.only === 'flies', `${gi('air-yes')} Flies`));
    if (mine.some((p) => this.isNew(p))) only.push(chip('only', 'new', v.only === 'new', 'New'));
    if (mine.some((p) => !this.knows(p))) only.push(chip('only', 'lost', v.only === 'lost', `${gi('lock')} Not found`));
    if (ch === 'runes' || ch === 'towers') for (const e of ALL_ELEMENTS) only.push(chip('only', e, v.only === e, gi(`e-${e}`), `Only what has to do with ${ELEMENT_WORD[e as ElementId].toLowerCase()}`));
    let html = '', sect = '';
    for (const p of list) {
      if (p.sect !== sect) { sect = p.sect; const finds = mine.filter((x) => x.sect === sect && x.known), got = finds.filter(this.knows).length; html += `${html ? '</div>' : ''}<h3>${esc(sect)}${finds.length ? ` <small>${got} of ${finds.length} found</small>` : ''}</h3><div class="bk-tiles">`; }
      html += this.tile(p, p === cur);
    }
    return `<div class="bk-chips">${chip('sect', '', !v.sect, 'All')}${SECTS[ch].map((x) => chip('sect', x, v.sect === x, esc(x))).join('')}</div>${only.length ? `<div class="bk-chips only"><span>Only</span>${only.join('')}</div>` : ''}${html ? `${html}</div>` : '<p class="bk-none">Nothing here fits. Take a filter off.</p>'}`;
  }
  private foundHTML(list: Page[], cur?: Page) {
    const q = this.at.q;
    if (!list.length) return `<div class="bk-none"><p>No page for <b>${esc(q)}</b>. Try one word, or one of these.</p><div class="bk-chips">${['flyers', 'gold', 'slow', 'sell', 'armour', 'camera', 'spells', 'militia'].map((w) => `<button class="bk-chip" data-bk="try" data-arg="${w}">${w}</button>`).join('')}</div></div>`;
    return `<p class="bk-count" role="status">${list.length === 1 ? 'One page' : `${list.length} pages`}, best first</p>${list.map((p) => { const k = this.knows(p); return `<button class="bk-row ${k ? '' : 'unknown'}" data-bk="pick" data-arg="${esc(p.id)}" ${p === cur ? 'aria-current="true"' : ''}>${pic(p, k)}<span><b>${k ? marked(p.name, q, esc) : 'Not found yet'}</b> <small>${esc(CHAPTERS[p.ch][0])}: ${esc(p.sect)}</small><span>${k ? marked(p.says, q, esc) : esc(p.riddle ?? '')}</span></span></button>`; }).join('')}`;
  }
  private pageHTML(p: Page) {
    const g = this.game();
    if (!this.knows(p)) return `<header class="unknown">${pic(p, false)}<div><h2>Not found yet</h2><small>${esc(p.sect)}</small></div></header><p class="says">${esc(p.riddle ?? '')}</p>${this.seeHTML(['keystone', 'evolution', 'foe', 'goal', 'chronicle'].filter((x) => pageOf(x)?.ch === p.ch).slice(0, 2))}`;
    const self = p.id, seen = new Set<string>([self]), live = liveOf(g), now = [live ? TERM[self]?.now?.(live) : '', p.tally?.(g)].filter(Boolean).join(' '), more = p.more.filter((x) => x.trim() && x.trim() !== p.says);
    const kind = p.id.startsWith('foe:') ? p.id.slice(4) as EnemyKind : null;
    return `<header>${p.tile}<div><h2>${esc(p.name)}</h2><small>${esc(p.kind)}</small></div></header>
      ${DRAWINGS[p.id] ? `<div class="scene draws ${/^(part:delivery:wrecker|twogates|fork)$/.test(p.id) ? 'above' : ''}" aria-hidden="true"><div class="draw">${DRAWINGS[p.id]}</div></div>` : `<div class="scene ${kind ? 'big' : ''}">${sceneHTML(p.scene)}</div>`}
      <p class="says">${glossed(p.says, { self, seen })}</p>
      ${p.facts.length ? `<ul class="bk-facts ${p.facts.length > 2 && p.facts.every((f) => f[2].length < 21 && f[1].length < 9) ? 'two' : ''}">${p.facts.map(([i, val, label]) => `<li>${gi(i)}<b>${esc(val)}</b><span>${esc(label)}</span></li>`).join('')}</ul>` : ''}
      ${g.run && p.step && !allowed(g, p.step) ? `<p class="now">${gi('lock')} Not open yet. The battles ahead will give it to you.</p>` : ''}
      ${now ? `<p class="now">${glossed(now, { self, seen })}</p>` : ''}
      ${self === 'keys' ? `<dl class="bk-keys">${KEY_HELP.filter(([, , id]) => !id || !g.run || allowed(g, id)).map(([k, t]) => `<dt><kbd>${esc(k)}</kbd></dt><dd>${esc(t)}</dd>`).join('')}</dl>` : ''}
      ${kind && LORE[kind].line ? `<p class="line">${esc(LORE[kind].line)}</p>` : ''}
      ${this.seeHTML(p.see)}
      ${more.length || p.home ? `<button class="btn small" data-bk="more" aria-expanded="${this.more}">${this.more ? 'Less' : 'More'}</button>${this.more ? `<div class="bk-more">${more.map((x) => `<p>${glossed(x, { self, seen })}</p>`).join('')}${p.home ? `<button class="btn small" data-bk="land" data-arg="${p.home}">${gi('homeland')} See the homeland</button>` : ''}</div>` : ''}` : ''}`;
  }
  private seeHTML(ids: string[]) {
    const ps = ids.map(pageOf).filter((x): x is Page => !!x && this.knows(x));
    return ps.length ? `<div class="bk-see"><span>See also</span>${ps.map((p) => `<button data-bk="page" data-arg="${esc(p.id)}">${p.tile}${esc(p.name)}</button>`).join('')}</div>` : '';
  }

  // ------------------------------------------------------------------------------------------------ keys
  private key(e: KeyboardEvent) {
    e.stopImmediatePropagation();
    if (e.ctrlKey || e.metaKey) return;
    const k = e.key, inp = this.input, typing = document.activeElement === inp;
    const stop = () => e.preventDefault();
    if (e.altKey) { if (k === 'ArrowLeft' || k === 'ArrowRight') { stop(); this.turn(k === 'ArrowLeft'); } return; }
    if (k === 'Escape') { stop(); if (this.at.q) { inp.value = ''; this.ask(''); inp.focus(); } else this.close(); }
    else if (k === 'F1') { stop(); this.close(); }
    else if (k === 'ArrowDown' || k === 'ArrowUp') { stop(); this.walk(k === 'ArrowDown' ? 1 : -1); }
    else if ((k === 'PageDown' || k === 'PageUp') && !e.repeat) { stop(); this.part('page').scrollBy({ top: k === 'PageDown' ? 260 : -260 }); }
    else if (k === 'Enter' && typing) { stop(); const cur = this.at.id ? pageOf(this.at.id) : this.listed()[0]; if (cur) { this.go({ ...this.at, id: cur.id }); this.part('page').focus({ preventScroll: true }); } }
    else if (k === 'Tab') { // stays in the book
      const xs = [...this.el!.querySelectorAll<HTMLElement>('button, input')].filter((x) => x.getClientRects().length), a = xs.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey ? a <= 0 && document.activeElement !== this.part('page') : a === xs.length - 1) { stop(); xs[e.shiftKey ? xs.length - 1 : 0].focus(); }
    } else if (!typing && (k.length === 1 && k !== ' ' || k === 'Backspace')) inp.focus(); // any letter searches
  }
  /** the next or the last page in the list; browsing is not a step to come back from */
  private walk(by: number) {
    if (!this.at.ch && !this.at.q) { this.go({ ...START, ch: 'basics' }); return; }
    const xs = this.listed(), k = xs.findIndex((p) => p.id === this.at.id);
    const to = xs[Math.max(0, Math.min(xs.length - 1, (k < 0 ? 0 : k) + by))];
    if (to) this.go({ ...this.at, id: to.id }, false);
  }
}
