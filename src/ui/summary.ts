// What every tower did: the popup after each wave, "How it's doing" on the tower panel, and the legend of the heatmap.
// The figures come from game/towerstats.ts. ui.ts only calls in here: render, act, tip, and `holds` for the reward cards.
import './summary.css';
import type { Game } from '../game/game';
import type { Tower } from '../sim/types';
import { ALL_ELEMENTS, ELEMENTS, type ElementId } from '../sim/components';
import { adviceFor, groupsOf, headline, helpWords, isSupport, lastWave, reportFor, type Report, type TowerRow } from '../game/towerstats';
import { towerPic } from './art';
import { HEAT_CSS } from '../game/heatscale';

const icon = (name: string) => `<i class="gi gi-${name}"></i>`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const ELC: Record<ElementId, string> = { fire: '#ff7a1e', frost: '#7fd8ff', lightning: '#a8b8ff', gravity: '#b394ff', poison: '#8ce03c', arcane: '#c46bff', gold: '#ffc93c' };
/** short enough for a column */
export const num = (n: number): string => (n >= 1e9 ? (n / 1e9).toFixed(1) + 'B' : n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(n >= 1e5 ? 0 : 1) + 'k' : n > 0 && n < 10 ? n.toFixed(1) : Math.round(n).toLocaleString('en'));
export const pct = (x: number): string => (x > 0 && x < 0.01 ? 'under 1%' : `${Math.round(x * 100)}%`);
const PER_GOLD = 'Damage for every gold you spent on it: building, upgrades, reforging and absorbing. What it really cost you, not list prices.';

export type View = 'damage' | 'value' | 'blueprint';
export type HeatBy = 'damage' | 'value';
type Tip = (ico: string, name: string, rar: number, type: string, body: string, foot?: string) => string;

/** against the wave before: up, down or about the same */
function change(now: number, was: number | undefined): string {
  if (was === undefined) return '<span class="ts-ch">new</span>';
  if (was <= 0) return `<span class="ts-ch">${now > 0 ? '▲' : '–'}</span>`;
  const d = now / was - 1;
  return Math.abs(d) < 0.05 ? '<span class="ts-ch">same</span>' : `<span class="ts-ch ${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'} ${d > 9.99 ? '×' + Math.round(now / was) : Math.round(Math.abs(d) * 100) + '%'}</span>`;
}

export class Summary {
  open = false;
  /** the player went to look at a tower or the map before choosing a reward: the cards wait behind a button */
  peek = false;
  /** the board coloured by how much each tower does (render/heat.ts) */
  heat = false; heatBy: HeatBy = 'damage';
  /** wave shown; -1 = the whole run */
  which = 0;
  view: View = 'damage';
  private unfolded = '';
  private el = document.createElement('div');
  private html = '';
  private seen: { led: unknown; wave: number } = { led: null, wave: 0 };
  private cache: { key: string; rep: Report | null } = { key: '', rep: null };
  /** main.ts: select the tower and glide the camera to it */
  onTower: (id: number) => void = () => {};
  constructor(private g: Game, root: HTMLElement) { this.el.id = 'report'; root.appendChild(this.el); }

  /** the reward cards stay away while the report is read */
  get holds(): boolean { return this.g.run?.phase === 'draft' && (this.open || this.peek); }
  private get quiet(): boolean { return !!this.g.meta.settings.quietReport; }
  private get over(): boolean { const p = this.g.run?.phase; return p === 'victory' || p === 'defeat'; }
  /** the heatmap is for building, not for fighting */
  get heatOn(): boolean { const p = this.g.run?.phase; return this.heat && !this.open && (p === 'build' || (p === 'draft' && this.peek)) && lastWave(this.g) > 0; }
  toggleHeat(): void {
    if (!lastWave(this.g)) { this.g.toast('The heatmap opens after your first wave', 'info'); return; }
    this.heat = !this.heat;
  }

  /** opens by itself when a wave has just ended; a loaded or a new run starts quietly */
  private watch(): void {
    const led = this.g.world?.led, wave = lastWave(this.g), p = this.g.run?.phase;
    if (led !== this.seen.led) { this.seen = { led, wave }; this.open = this.peek = this.heat = false; return; }
    if (p !== 'draft') this.peek = false;
    if (p === 'wave') this.open = false;
    if (wave === this.seen.wave) return;
    this.seen.wave = wave;
    if ((p === 'draft' || p === 'build') && !this.quiet && this.g.world.towers.length) this.show(wave);
  }
  show(which = lastWave(this.g)): void { this.open = true; this.which = which; this.view = 'damage'; this.unfolded = ''; }
  close(): void { this.open = false; }
  /** Enter, Escape or Space; every other key is held back while it is open. False: not mine */
  key(k: string): boolean {
    if (this.open) { if (k === 'enter' || k === 'escape' || k === ' ') this.close(); return true; }
    if (this.holds && (k === 'enter' || k === 'escape')) { this.peek = false; return true; }
    return false;
  }

  private report(): Report | null {
    const L = this.g.world.led, key = `${this.which}|${L.waves.length}|${lastWave(this.g)}|${this.g.world.towers.map((t) => t.id).join()}|${this.g.run.phase}`;
    if (this.cache.key !== key) this.cache = { key, rep: reportFor(this.g, this.which) };
    return this.cache.rep;
  }

  act(act: string, arg: string): boolean {
    const waves = this.g.world?.led.waves.map((w) => w.wave) ?? [];
    switch (act) {
      case 'rp-open': this.show(arg ? Number(arg) : undefined); return true;
      case 'rp-close': this.close(); return true;
      case 'rp-view': this.view = arg as View; if (arg !== 'blueprint') this.heatBy = arg as HeatBy; return true;
      case 'rp-wave': { const k = waves.indexOf(this.which) + Number(arg); if (waves[k] !== undefined) this.which = waves[k]; return true; }
      case 'rp-run': this.which = this.which < 0 ? lastWave(this.g) : -1; return true;
      case 'rp-fold': this.unfolded = this.unfolded === arg ? '' : arg; return true;
      case 'rp-tower': this.close(); this.peek = this.g.run.phase === 'draft'; this.onTower(Number(arg)); return true;
      case 'rp-map': this.close(); this.peek = this.g.run.phase === 'draft'; this.heat = true; return true;
      case 'rp-heat': this.toggleHeat(); return true;
      case 'rp-heatby': this.heatBy = arg as HeatBy; return true;
      case 'rp-reward': this.peek = false; return true;
    }
    return false;
  }

  render(inGame: boolean): void {
    if (inGame) this.watch(); else this.open = this.peek = false;
    let html = '';
    if (inGame && this.open) html = this.popup();
    else if (inGame) html = (this.heatOn ? this.legend() : '') + (this.holds ? `<button class="btn primary ts-back" data-act="rp-reward">Choose your reward <kbd>Enter</kbd></button>` : '');
    if (html === this.html) return;
    this.html = html;
    const at = this.el.querySelector('.ts-list')?.scrollTop ?? 0;
    this.el.innerHTML = html;
    const list = this.el.querySelector('.ts-list'); if (list) list.scrollTop = at;
  }

  // ---------------------------------------------------------------- the popup
  private popup(): string {
    const g = this.g, rep = this.report(), waves = g.world.led.waves, k = waves.findIndex((w) => w.wave === this.which), run = this.which < 0;
    const step = (d: number, label: string) => `<button class="btn small ${run || !waves[k + d] ? 'disabled' : ''}" data-act="rp-wave" data-arg="${d}" aria-label="${label}">${d < 0 ? '◀' : '▶'}</button>`;
    const tab = (v: View, name: string, tip = '') => `<button class="btn small ${this.view === v ? 'on' : ''}" data-act="rp-view" data-arg="${v}"${tip ? ` title="${esc(tip)}"` : ''}>${name}</button>`;
    let body = '<p class="ts-none">No towers to compare yet.</p>', top = '';
    if (rep?.rows.length) {
      const h = headline(rep, g.usableElements());
      const said = (label: string, t: TowerRow, text: string) => `<span class="ts-pick" data-tip="ts:${t.id}">${towerPic(t.info.recipe)}<span><small>${label}</small><b>${esc(t.name)}</b>: ${text}</span></span>`;
      top = `<div class="ts-top">${h.best ? said('Best tower', h.best, `${pct(h.best.share)} of all damage`) : ''}${h.value ? said('Best value', h.value, `${num(h.value.perGold)} damage per gold`) : ''}${h.tip ? said('Tip', h.tip.tower, esc(h.tip.text[0].toLowerCase() + h.tip.text.slice(1))) : ''}</div>`;
      body = this.view === 'blueprint' ? this.groups(rep) : this.towers(rep, run);
      const rest = [rep.other > 0 ? `golem, militia, spells and relics ${pct(rep.other / rep.total)}` : '', rep.gone > 0 ? `towers no longer standing ${pct(rep.gone / rep.total)}` : ''].filter(Boolean);
      body += `<div class="ts-rest">${rest.length ? `The rest: ${rest.join(', ')}.` : ''}</div>`;
    }
    return `<div class="ts-shade" data-act="rp-close"></div><div class="panel ornate ts-panel" role="dialog" aria-label="Tower report">
      <button class="btn small close" data-act="rp-close" aria-label="Close">${icon('close')}</button>
      <div class="ts-title">${step(-1, 'Earlier wave')}<h1>${run ? 'The whole run' : `Wave ${this.which}`}</h1>${step(1, 'Later wave')}<button class="btn small ${run ? 'on' : ''}" data-act="rp-run">Whole run</button></div>
      ${top}<div class="ts-tabs">${tab('damage', 'Damage')}${tab('value', 'Damage per gold', PER_GOLD)}${tab('blueprint', 'By blueprint', 'Towers with the same parts, added up. A tower you changed counts as what it is now.')}</div>
      ${body}
      <div class="ts-foot"><button class="ts-check" data-act="toggle" data-arg="quietReport" role="checkbox" aria-checked="${this.quiet}"><i>${this.quiet ? '✓' : ''}</i>Don't show automatically</button>
        ${this.over ? '' : `<button class="btn" data-act="rp-map">Show on the map</button>`}<button class="btn primary" data-act="rp-close">Continue <kbd>Enter</kbd></button></div></div>`;
  }

  private head(cols: string[]): string { return `<div class="ts-row ts-cols"><span></span><span></span>${cols.map((c) => `<span>${c}</span>`).join('')}</div>`; }
  private row(t: TowerRow, rep: Report, rank: number, max: number, run: boolean): string {
    const value = this.view === 'value', v = value ? t.perGold : t.dealt, r = t.info.recipe;
    const help = isSupport(t, rep) ? (t.help > 0 ? `helped ${num(t.help)}` : helpWords(t)) : '';
    const act = this.over ? '' : ` data-act="rp-tower" data-arg="${t.id}" role="button" tabindex="0"`;
    return `<div class="ts-row"${act} data-tip="ts:${t.id}"><b class="ts-rank">${rank}</b>${towerPic(r)}<span class="ts-name"><b>${esc(t.name)}</b><small>Level ${t.info.level}${help ? ` · <em>${help}</em>` : ''}</small></span>
      <span class="ts-bar"><i style="width:${max > 0 ? Math.max(0.5, (v / max) * 100).toFixed(1) : 0}%;background:${ELC[r.element]}"></i></span><b class="ts-num">${num(v)}</b><span class="ts-share">${value ? `${num(t.spent)} <i class="coin"></i>` : pct(t.share)}</span>${run ? '<span></span>' : change(v, value ? t.was?.perGold : t.was?.dealt)}</div>`;
  }
  private towers(rep: Report, run: boolean): string {
    const value = this.view === 'value', rows = value ? [...rep.rows].sort((a, b) => b.perGold - a.perGold || a.rank - b.rank) : rep.rows;
    const max = rows.reduce((m, t) => Math.max(m, value ? t.perGold : t.dealt), 0);
    return this.head(['Tower', '', value ? 'Per gold' : 'Damage', value ? 'Spent' : 'Share', run ? '' : 'Last wave']) + `<div class="ts-list">${rows.map((t, k) => this.row(t, rep, k + 1, max, run)).join('')}</div>`;
  }
  private groups(rep: Report): string {
    const gs = groupsOf(rep, this.g.run.blueprints), max = gs.reduce((m, q) => Math.max(m, q.dealt), 0);
    return `<div class="ts-by">` + this.head(['Blueprint', '', 'Damage', 'Each', 'Per gold', 'Share']) + `<div class="ts-list">${gs.map((q, k) => {
      const on = this.unfolded === q.key;
      return `<div class="ts-row ${on ? 'on' : ''}" data-act="rp-fold" data-arg="${esc(q.key)}" role="button" tabindex="0" aria-expanded="${on}"><b class="ts-rank">${k + 1}</b>${towerPic(q.recipe)}<span class="ts-name"><b>${esc(q.name)} ×${q.rows.length}</b><small>${esc(q.parts) || 'No modifiers'}</small></span>
        <span class="ts-bar"><i style="width:${max > 0 ? Math.max(0.5, (q.dealt / max) * 100).toFixed(1) : 0}%;background:${ELC[q.recipe.element]}"></i></span><b class="ts-num">${num(q.dealt)}</b><span class="ts-share">${num(q.average)}</span><span class="ts-share">${num(q.perGold)}</span><span class="ts-share">${pct(q.share)} ${on ? '▲' : '▼'}</span></div>`
        + (on ? q.rows.map((t) => `<div class="ts-row ts-sub"${this.over ? '' : ` data-act="rp-tower" data-arg="${t.id}" role="button" tabindex="0"`} data-tip="ts:${t.id}"><span></span><b class="ts-rank">${t.rank}</b><span class="ts-name"><small>Level ${t.info.level}</small></span><span class="ts-bar"><i style="width:${max > 0 ? ((t.dealt / max) * 100).toFixed(1) : 0}%;background:${ELC[q.recipe.element]}"></i></span><b class="ts-num">${num(t.dealt)}</b><span></span><span class="ts-share">${num(t.perGold)}</span><span class="ts-share">${pct(t.share)}</span></div>`).join('') : '');
    }).join('')}</div></div>`;
  }

  /** the end screen's top five over the whole run, and the way to the rest */
  champions(): string {
    const L = this.g.world.led, key = `end|${L.waves.length}|${this.g.run.seed}|${this.g.world.towers.length}`;
    if (this.last.key !== key) {
      const rep = reportFor(this.g, -1), top = rep?.rows[0]?.dealt || 1;
      this.last = { key, html: !rep?.rows.length ? '<i>No towers stood.</i>' : rep.rows.slice(0, 5).map((t) => `<div class="an-row"><span>${t.rank === 1 ? icon('crown') : ''}${esc(t.name)} <small>Level ${t.info.level}</small></span>
      <div class="an-bar"><div style="width:${((t.dealt / top) * 100).toFixed(1)}%;background:${ELC[t.info.recipe.element]}"></div></div><b>${num(t.dealt)}</b></div>`).join('') + '<button class="btn small" data-act="rp-open" data-arg="-1">All towers, wave by wave</button>' };
    }
    return this.last.html;
  }
  private last = { key: '', html: '' };

  /** the tooltip on a row */
  tip(id: number, tt: Tip): string {
    const rep = this.report(), t = rep?.rows.find((q) => q.id === id);
    if (!rep || !t) return '';
    const line = (a: string, b: string) => `<div class="ts-line"><span>${a}</span><b>${b}</b></div>`, help = helpWords(t);
    return tt(towerPic(t.info.recipe), t.name, 0, `Level ${t.info.level}${t.parts ? ` · ${esc(t.parts)}` : ''}`,
      line('Kills', t.kills.toLocaleString('en')) + line('Idle', pct(t.idle)) + line('Resisted', pct(t.resisted)) + line('Damage per gold', num(t.perGold))
      + (t.elite + t.boss > 0 ? line('To elites and bosses', num(t.elite + t.boss)) : '') + (t.help > 0 ? line('Damage it helped others do', num(t.help)) : '') + (help && !isSupport(t, rep) ? `<div>It ${help} enemies.</div>` : ''), esc(adviceFor(t, rep, this.g.usableElements()).text));
  }

  // ---------------------------------------------------------------- the heatmap
  private legend(): string {
    const by = (v: HeatBy, name: string) => `<button class="btn small ${this.heatBy === v ? 'on' : ''}" data-act="rp-heatby" data-arg="${v}">${name}</button>`;
    return `<div class="ts-legend slab"><div><b>What your towers did in wave ${lastWave(this.g)}</b>${by('damage', 'Damage')}${by('value', 'Per gold')}<button class="btn small" data-act="rp-heat" aria-label="Close the heatmap">${icon('close')}</button></div>
      <div><span>least</span><i style="background:${HEAT_CSS}"></i><span>most</span><span>${this.heatBy === 'damage' ? '<b>%</b> share of all damage' : '<b>#1</b> is the best value'}</span><span class="ts-dead"><u></u>enemies died here</span></div></div>`;
  }
}

// ------------------------------------------------------------------ on the tower panel
let folded = false;
export function toggleDoing(): void { folded = !folded; }
/** "How it's doing": one line until it is opened */
export function doingHTML(g: Game, t: Tower): string {
  const now = g.run.phase === 'wave' ? 0 : lastWave(g), wave = reportFor(g, now), run = reportFor(g, -1);
  const a = wave?.rows.find((r) => r.id === t.id), b = run?.rows.find((r) => r.id === t.id);
  if (!run || !b || b.live <= 0) return '';
  const place = a && a.live > 0 && wave ? `${a.rank} of ${wave.rows.length}` : 'new';
  const head = `<button class="ts-doing ${folded ? 'on' : ''}" data-act="doing" aria-expanded="${folded}"><b>How it's doing</b><span>${place}</span><i>${folded ? '▲' : '▼'}</i></button>`;
  if (!folded) return head;
  const has = a && a.live > 0 ? a : null, pair = (label: string, f: (r: TowerRow) => string, tip = '') => `<span${tip ? ` title="${esc(tip)}"` : ''}>${label}</span><b>${has ? f(has) : '–'}</b><b>${f(b)}</b>`;
  const src = has && wave ? { r: has, rep: wave } : { r: b, rep: run }, adv = adviceFor(src.r, src.rep, g.usableElements());
  const sum = b.dealt || 1, els = ALL_ELEMENTS.map((e, i) => ({ e, v: b.el[i] / sum })).filter((q) => q.v >= 0.01).sort((x, y) => y.v - x.v);
  return head + `<div class="ts-card"><div class="ts-grid"><i></i><small>${now ? `Wave ${now}` : 'This wave'}</small><small>Whole run</small>
    ${pair('Rank by damage', (r) => String(r.rank))}${pair('Damage', (r) => num(r.dealt))}${pair('Kills', (r) => r.kills.toLocaleString('en'))}
    ${pair('Damage per gold', (r) => num(r.perGold), PER_GOLD)}${b.help > 0 ? pair('Helped others do', (r) => num(r.help), 'Damage other towers did only because of this one') : ''}${pair('Idle', (r) => pct(r.idle), 'Time with enemies on the field and none in range')}</div>
    ${els.length > 1 ? `<div class="ts-els">${els.map((q) => `<span title="${esc(ELEMENTS[q.e].name)}" style="flex:${q.v.toFixed(3)};background:${ELC[q.e]}">${q.v > 0.12 ? pct(q.v) : ''}</span>`).join('')}</div>` : ''}
    <p class="${adv.bad ? 'bad' : ''}">${esc(adv.text)}</p></div>`;
}
