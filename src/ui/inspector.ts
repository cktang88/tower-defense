// Monster inspector: click a foe to see who it is, what is hurting it, what protects it, who marches with it
// and where it comes from. Data comes from src/game/inspect.ts (pure) and src/game/lore.ts; the live portrait is
// drawn by src/render/inspect-view.ts into the transparent .insp-portrait window. main.ts wires input and camera.
import { drawnX, drawnZ } from '../render/horde/place';
import type { Tower } from '../sim/types';
import './inspector.css';
import type { Game } from '../game/game';
import type { World } from '../sim/world';
import { ENEMY_TYPES, AFFIX, type EnemyKind } from '../sim/enemies';
import { DELIVERIES, RUNES, type ElementId } from '../sim/components';
import { LORE, homelandOf, bestiaryRank, BESTIARY_RANKS, BOSS_RANKS } from '../game/lore';
import { prog, noteInspected } from '../game/meta';
import { KIND_ICON, showHomeland } from './homeland';
export { showHomeland, hideHomeland, homelandOpen } from './homeland';
import { saveMeta } from '../game/run';
import { gloss, glossed } from './glossary';
import { foePic } from './art';
import {
  affixTitles, AFFIX_ICON, AFFIX_TEXT, resistances, statuses, vitals, damageTaken, kin, bossPhases, visualSize,
} from '../game/inspect';

const icon = (name: string, cls = '') => `<i class="gi gi-${name}${cls ? ' ' + cls : ''}"></i>`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const fmt = (n: number) => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(1) + 'k' : Math.round(n).toLocaleString();
const pct = (f: number) => `${Math.round(f * 100)}%`;
const EL_NAME: Record<ElementId, string> = { fire: 'Fire', frost: 'Frost', lightning: 'Lightning', gravity: 'Gravity', poison: 'Poison', arcane: 'Arcane', gold: 'Gold' };
const plural = (n: string) => (n.endsWith('y') ? n.slice(0, -1) + 'ies' : n + 's');

export type InspectTab = 'wounds' | 'defences' | 'kin';

/** Settings key for pausing the game while the inspector is open (generic toggle in the Settings screen). */
export const PAUSE_KEY = 'pauseInspect';
const pauseSetting = (g: Game) => !!(g.meta.settings as unknown as Record<string, boolean>)[PAUSE_KEY];

/** What the camera / portrait need about the unit this frame. */
export interface InspectFocus { i: number; x: number; y: number; z: number; yaw: number; h: number; r: number; lift: number; type: number; alive: boolean; tone: number }

export class Inspector {
  readonly el: HTMLElement;
  /** slot index and spawn serial of the inspected unit (-1 / 0: closed) */
  idx = -1;
  serial = 0;
  type = 0;
  tab: InspectTab = 'defences';
  follow = false;
  /** friend cycling cursor into the kin list */
  private friendAt = -1;
  private last = { x: 0, y: 0, z: 0, yaw: 0 };
  private fallen = false;
  private refresh = 0;
  private bodyHTML = '';
  private headKey = '';
  private nodes: Record<string, HTMLElement> = {};
  weFroze = false;
  private closeTimer = 0;

  /** camera hooks for main.ts */
  onJump?: (x: number, z: number, follow: boolean) => void;
  onRift?: (path: number) => void;
  onClosed?: () => void;

  constructor(private game: Game, root: HTMLElement) {
    this.el = document.createElement('div');
    this.el.id = 'inspector';
    this.el.className = 'insp-wrap hidden';
    root.appendChild(this.el);
    // actions fire on pointerdown: the live body re-renders a few times a second and would eat a click
    this.el.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      const b = (e.target as HTMLElement).closest('[data-ia]') as HTMLElement | null;
      if (!b) return;
      e.preventDefault();
      this.act(b.dataset.ia!, b.dataset.arg ?? '');
    });
    this.el.addEventListener('click', (e) => { // no pointer: Enter or Space on a button
      e.stopPropagation();
      const b = e.detail ? null : (e.target as HTMLElement).closest<HTMLElement>('[data-ia]');
      if (b) this.act(b.dataset.ia!, b.dataset.arg ?? '');
    });
    this.el.addEventListener('keydown', (e) => { if (['Enter', ' ', 'Tab'].includes(e.key) && (e.target as HTMLElement).matches(':focus-visible')) e.stopPropagation(); });
  }

  /** the keyboard goes into the window; false when it is there already */
  enter(): boolean {
    if (this.el.contains(document.activeElement)) return false;
    this.el.querySelector<HTMLElement>('.insp-tabs [data-ia]')?.focus({ focusVisible: true } as FocusOptions);
    return true;
  }
  /** a redraw keeps the keyboard on the button it was on */
  private redraw(el: HTMLElement, html: string) {
    const was = document.activeElement as HTMLElement | null, at = was && el.contains(was) ? was.dataset : null;
    el.innerHTML = html;
    if (at?.ia) (el.querySelector<HTMLElement>(`[data-ia="${at.ia}"]${at.arg ? `[data-arg="${CSS.escape(at.arg)}"]` : ''}:not(:disabled)`) ?? el.querySelector<HTMLElement>('[data-ia]'))?.focus({ focusVisible: true, preventScroll: true } as FocusOptions);
  }

  get open() { return this.idx >= 0; }
  private get w(): World { return this.game.world; }

  /** inspect slot i (a living enemy) */
  inspect(i: number) {
    const w = this.w;
    if (i < 0 || !w.eAlive[i]) return;
    const fresh = this.idx < 0;
    this.idx = i; this.serial = w.eSerial[i]; this.type = w.eType[i];
    this.fallen = false; this.friendAt = -1; this.headKey = ''; this.bodyHTML = '';
    w.inspect(i);
    if (noteInspected(this.game.meta, this.type)) saveMeta(this.game.meta);
    clearTimeout(this.closeTimer);
    this.el.classList.remove('hidden');
    void this.el.offsetWidth;
    this.el.classList.add('open');
    if (fresh && pauseSetting(this.game) && !this.game.paused) { this.game.paused = true; this.weFroze = true; }
    this.update(0, true);
  }

  /** `resume` false keeps the game paused (the menu is opening over the battle) */
  close(resume = true) {
    if (this.idx < 0) return;
    this.idx = -1; this.serial = 0; this.follow = false;
    if (this.el.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    this.w.inspect(-1);
    if (this.weFroze) { if (resume) this.game.paused = false; this.weFroze = false; }
    this.el.classList.remove('open');
    clearTimeout(this.closeTimer);
    this.closeTimer = window.setTimeout(() => { if (this.idx < 0) this.el.classList.add('hidden'); }, 260);
    this.onClosed?.();
  }

  /** the portrait window in CSS px (null while closed or collapsed) */
  portraitRect(): { x: number; y: number; w: number; h: number } | null {
    const p = this.nodes.portrait;
    if (this.idx < 0 || !p || !this.el.classList.contains('open')) return null;
    const r = p.getBoundingClientRect();
    if (r.width < 8 || r.height < 24) return null; // a phone leaves the portrait out (small.css)
    const inset = 6; // inside the ring frame
    return { x: r.x + inset, y: r.y + inset, w: r.width - inset * 2, h: r.height - inset * 2 };
  }

  private live = false;
  /** the canvas now shows the close-up: drop the glyph stand-in */
  /** it digs: nothing to see through the lens, so the card shows its painted face */
  get buried(): boolean { return this.idx >= 0 && !this.fallen && this.w.eBuried[this.idx] !== 0; }

  setLive(on: boolean) { if (on !== this.live) { this.live = on; this.nodes.portrait?.classList.toggle('live', on); } }

  /** where the unit is this frame (its last spot once it has fallen) */
  focus(): InspectFocus | null {
    if (this.idx < 0) return null;
    const w = this.w, i = this.idx;
    const alive = !this.fallen && w.eAlive[i] === 1 && w.eSerial[i] === this.serial;
    if (alive) this.last = { x: drawnX(w, i), y: w.eY[i], z: drawnZ(w, i), yaw: w.eYaw[i] };
    const v = visualSize(w, alive ? i : -1, this.type);
    const kind = ENEMY_TYPES[this.type].kind;
    const tone = !alive ? 3 : kind === 'boss' || kind === 'juggernaut' ? 2 : alive && w.eAffix[i] ? 1 : 0;
    return { i, ...this.last, h: v.h, r: v.r, lift: alive && w.eAir[i] ? 0 : v.lift, type: this.type, alive, tone };
  }

  /** its page in the Field Guide (main.ts) */
  onBook: (id: string) => void = () => {};
  private act(a: string, arg: string) {
    const w = this.w;
    switch (a) {
      case 'close': this.close(); break;
      case 'tab': this.tab = arg as InspectTab; this.bodyHTML = ''; this.update(0, true); break;
      case 'follow': this.follow = !this.follow; if (this.follow) { const f = this.focus(); if (f) this.onJump?.(f.x, f.z, true); } this.update(0, true); break;
      case 'pause': {
        const s = this.game.meta.settings as unknown as Record<string, boolean>;
        s[PAUSE_KEY] = !s[PAUSE_KEY];
        saveMeta(this.game.meta);
        if (s[PAUSE_KEY] && !this.game.paused) { this.game.paused = true; this.weFroze = true; }
        if (!s[PAUSE_KEY] && this.weFroze) { this.game.paused = false; this.weFroze = false; }
        this.headKey = ''; this.update(0, true);
        break;
      }
      case 'friend': case 'prev': case 'next': {
        const list = this.friends();
        if (!list.length) break;
        let j: number;
        if (a === 'friend') j = Number(arg);
        else {
          this.friendAt = a === 'next' ? (this.friendAt + 1) % list.length : (this.friendAt - 1 + list.length) % list.length;
          j = list[this.friendAt];
        }
        if (j >= 0 && w.eAlive[j]) {
          const keep = this.friendAt;
          this.inspect(j);
          this.friendAt = keep;
          this.onJump?.(w.eX[j], w.eZ[j], this.follow);
        }
        break;
      }
      case 'rift': this.onRift?.(w.eRift[this.idx] ?? 0); break;
      case 'book': this.onBook(`foe:${ENEMY_TYPES[this.type].kind}`); break;
      case 'homeland': showHomeland(LORE[ENEMY_TYPES[this.type].kind].home, this.game); break;
    }
  }

  /** friends to cycle: its warband in marching order, then the nearest others */
  private friends(): number[] {
    const w = this.w;
    if (this.idx < 0) return [];
    if (this.fallen) {
      // next of kin: the nearest living unit of its own kind
      let best = -1, bd = Infinity;
      for (let j = 0; j < w.eCount; j++) {
        if (!w.eAlive[j] || w.eType[j] !== this.type) continue;
        const d = (w.eX[j] - this.last.x) ** 2 + (w.eZ[j] - this.last.z) ** 2;
        if (d < bd) { bd = d; best = j; }
      }
      return best >= 0 ? [best] : [];
    }
    const k = kin(w, this.idx);
    const seen = new Set<number>(k.warband);
    const list = [...k.warband];
    for (const n of k.near) if (!seen.has(n.i)) list.push(n.i);
    return list;
  }

  /** per-frame: live bars every frame, the rest a few times a second */
  update(dt: number, force = false) {
    if (this.idx < 0) return;
    const w = this.w, i = this.idx;
    const alive = w.eAlive[i] === 1 && w.eSerial[i] === this.serial;
    if (!alive && !this.fallen) { this.fallen = true; this.follow = false; this.headKey = ''; this.bodyHTML = ''; this.friendAt = -1; force = true; }
    const d = ENEMY_TYPES[this.type];
    const key = `${this.serial}|${this.fallen}|${alive ? w.eAffix[i] : 0}|${pauseSetting(this.game)}|${this.follow}|${this.tab}`;
    if (key !== this.headKey) {
      this.headKey = key;
      this.redraw(this.el, this.skeleton(d.kind, alive ? w.eAffix[i] : 0));
      this.nodes = {};
      this.el.querySelectorAll<HTMLElement>('[data-n]').forEach((n) => { this.nodes[n.dataset.n!] = n; });
      this.bodyHTML = '';
      force = true;
    }
    const N = this.nodes;
    if (alive) {
      const hp = Math.max(0, w.eHp[i]), mx = w.eMaxHp[i] || 1;
      N.hp.style.width = pct(Math.min(1, hp / mx));
      N.hptext.textContent = `${fmt(hp)} / ${fmt(mx)}`;
      const ward = w.eShield[i];
      N.wardrow.classList.toggle('none', ward <= 0.5);
      N.ward.style.width = pct(Math.min(1, ward / (mx * 0.4)));
      N.wardtext.textContent = ward > 0.5 ? `${fmt(ward)} ward` : '';
    } else {
      N.hp.style.width = '0%';
      N.hptext.textContent = this.w.watch.leaked ? 'Reached the Heart' : 'Slain';
      N.wardrow.classList.add('none');
    }
    this.refresh -= dt;
    if (!force && this.refresh > 0) return;
    this.refresh = 0.2;
    // statuses and vitals
    N.status.innerHTML = alive ? statuses(w, i).map((s) =>
      `<span class="ist ${s.tone}" title="${esc(s.name)}">${icon(s.icon)}<b>${esc(s.name)}</b>${s.t > 0 ? `<em>${s.t.toFixed(1)}s</em>` : ''}<small>${esc(s.detail)}</small></span>`).join('') : '';
    if (alive) {
      const v = vitals(w, i);
      N.speed.textContent = v.speed <= 0.01 ? 'halted' : `${v.speed.toFixed(1)} m/s`;
      N.speed.classList.toggle('slow', v.speed < v.base - 0.05);
      N.threat.textContent = `${v.threat}`;
      N.gold.textContent = `~${fmt(v.gold)}`;
      N.armour.textContent = pct(w.eArmor[i]);
      const ph = bossPhases(w, i);
      if (ph && N.phase) N.phase.innerHTML = `Phase ${ph.phase + 1}/3 · <b>${ph.names[ph.phase]}</b>${ph.next !== null ? ` · ${ph.names[ph.phase + 1]} at ${pct(ph.next)}` : ' · final'}`;
    }
    const body = this.bodyFor(alive);
    if (body !== this.bodyHTML) { this.bodyHTML = body; this.redraw(N.body, body); }
  }

  private skeleton(kind: EnemyKind, affix: number) {
    const d = ENEMY_TYPES[this.type], L = LORE[kind];
    const titles = affixTitles(affix);
    const elite = affix !== 0, boss = kind === 'boss' || kind === 'juggernaut';
    const name = `${titles.includes('Champion') ? 'Champion ' : ''}${d.name}`;
    const sub = titles.filter((t) => t !== 'Champion');
    const tabs: [InspectTab, string][] = [['defences', 'Defences'], ['wounds', 'Damage'], ['kin', 'Friends']];
    const ph = boss ? `<div class="insp-phase" data-n="phase"></div>` : '';
    const ticks = boss ? '<i class="tick" style="left:66%"></i><i class="tick" style="left:33%"></i>' : '';
    return `
      <div class="insp-portrait ${this.live ? 'live' : ''} ${this.fallen ? 'fallen' : ''} ${boss ? 'boss' : elite ? 'elite' : ''}" data-n="portrait">
        <div class="insp-fallback">${foePic(kind)}</div>
        <div class="insp-vitals">
          <span title="Ground speed (chill and stuns apply)">${icon('speed')}<b data-n="speed"></b></span>
          <span title="Lives it costs if it reaches the gate">${icon('heart')}<b data-n="threat"></b></span>
          <span title="Gold bounty when slain">${icon('gold')}<b data-n="gold"></b></span>
          <span title="Armour: the share of each tower hit that it stops">${icon('armour')}<b data-n="armour"></b></span>
        </div>
        <div class="insp-status" data-n="status"></div>
        ${this.fallen ? `<div class="insp-slain">${this.w.watch.leaked ? 'Breached' : 'Slain'}</div>` : ''}
        <button class="btn small insp-x" data-ia="close" title="Close (Esc)">${icon('close')}</button>
      </div>
      <div class="insp-title panel ${boss ? 'boss' : elite ? 'elite' : ''}">
        <h2>${esc(name)}</h2>
        <div class="insp-epithet">${sub.length ? sub.map((t) => `<span class="aff">${esc(t)}</span>`).join(' · ') : esc(L.title)}</div>
        <div class="bar hpbar insp-hp ${boss ? 'boss' : ''}"><div data-n="hp"></div>${ticks}<span data-n="hptext"></span></div>
        <div class="bar insp-ward" data-n="wardrow"><div data-n="ward"></div><span data-n="wardtext"></span></div>
        ${ph}
      </div>
      <div class="insp-body panel">
        <div class="insp-tabs">${tabs.map(([t, label]) => `<button class="tog ${this.tab === t ? 'on' : ''}" data-ia="tab" data-arg="${t}">${label}</button>`).join('')}<button class="tog" data-ia="book" title="Its page in the Field Guide">Guide</button></div>
        <div class="insp-tab" data-n="body"></div>
        <div class="insp-foot">
          <button class="tog ${this.follow ? 'on' : ''}" data-ia="follow" title="The camera follows it" ${this.fallen ? 'disabled' : ''}>${icon('follow')}<small>Follow</small></button>
          <button class="tog" data-ia="prev" title="Previous friend">${icon('prev')}<small>Back</small></button>
          <button class="tog" data-ia="next" title="${this.fallen ? 'The nearest of its kind' : 'Next friend'}">${icon('next')}<small>Next</small></button>
          <button class="tog" data-ia="rift" title="Fly to the rift it came through">${icon('rift')}<small>Rift</small></button>
          <button class="tog ${pauseSetting(this.game) ? 'on' : ''}" data-ia="pause" title="Pause the battle while inspecting">${icon('pause')}<small>Pause</small></button>
          <button class="tog insp-visit" data-ia="homeland" title="Visit ${esc(homelandOf(kind).name)}">${icon('h-' + homelandOf(kind).id)}<small>Home</small></button>
        </div>
      </div>`;
  }

  private bodyFor(alive: boolean): string {
    const w = this.w, i = this.idx, kind = ENEMY_TYPES[this.type].kind;
    if (this.tab === 'wounds') return this.woundsHTML(alive);
    if (!alive) return `<p class="insp-note">It is beyond help now. ${this.friends().length ? 'Its kin still march: <b>Next</b> finds the nearest.' : 'None of its kind remain on the field.'}</p>`;
    if (this.tab === 'defences') return this.defencesHTML();
    return this.kinHTML();
  }

  /** the tower the player has selected: the armour line says what it gets through */
  picked?: () => Tower | null;
  private towerName(id: number): string {
    if (id <= 0) return id === 0 ? 'Your spells and the militia' : 'Nothing yet';
    const t = this.w.towerById(id);
    if (!t) return 'A tower since sold';
    return `${EL_NAME[t.recipe.element]} ${DELIVERIES[t.recipe.delivery]?.name ?? t.recipe.delivery} <small>#${t.id}</small>`;
  }

  private woundsHTML(alive: boolean): string {
    const w = this.w, i = this.idx;
    const W = w.watch.serial === this.serial ? w.watch : null;
    // a fallen unit's slot may be reused: read only the watch ledger then
    const dm = alive ? damageTaken(w, i) : null;
    const total = dm ? dm.total : W?.dealt ?? 0;
    const els = dm ? dm.byEl : [];
    const max = alive ? w.eMaxHp[i] : 0;
    let out = '';
    if (!alive && W) {
      const how = W.leaked ? `It reached the Heart and cost you <b>${W.leaked}</b> ${W.leaked === 1 ? 'life' : 'lives'}.`
        : W.fell ? 'It fell into the chasm. Gravity sends its regards.'
          : `Slain by <b>${this.towerName(W.killedBy)}</b>${W.killEl ? ` with ${icon('e-' + W.killEl)}${EL_NAME[W.killEl as ElementId]}` : ''}.`;
      out += `<p class="insp-epitaph">${how}</p>`;
    }
    out += `<div class="insp-total"><b>${fmt(total)}</b><small>damage taken${max ? ` · ${pct(Math.min(9.99, total / max))} of its health` : ''}</small></div>`;
    if (els.length) {
      const top = els[0].v;
      out += `<div class="insp-els">${els.map((e) => `<div class="iel">${icon('e-' + e.el)}<span>${EL_NAME[e.el]}</span><div class="bar"><div style="width:${pct(e.v / top)};background:var(--el-${e.el})"></div></div><b>${fmt(e.v)}</b><small>${pct(e.v / Math.max(1, total))}</small></div>`).join('')}</div>`;
    } else if (alive) out += `<p class="insp-note">Nothing has hit it yet.</p>`;
    const rows: string[] = [];
    if (dm && dm.biggest >= 0.5) rows.push(`<span>Biggest hit</span><b>${fmt(dm.biggest)}</b>`);
    if (dm && dm.top >= 0 && total > 0) rows.push(`<span>Hurt most by</span><b>${this.towerName(dm.top)}</b>`);
    if (W && W.hits) {
      rows.push(`<span>Since you looked</span><b>${W.hits} hits · ${fmt(W.dealt)}</b>`);
      for (const [n, v] of [['armour', W.armour], ['resistance', W.skin], ['gear', W.gear], ['ward', W.shield]] as const) if (v > 0.5) rows.push(`<span>Stopped by its ${n}</span><b>${fmt(v)}</b>`);
      if (W.dodged) rows.push(`<span>Phased through</span><b>${W.dodged} shots</b>`);
    }
    if (rows.length) out += `<div class="insp-rows">${rows.map((r) => `<div>${r}</div>`).join('')}</div>`;
    return out;
  }

  private defencesHTML(): string {
    const w = this.w, i = this.idx, d = ENEMY_TYPES[this.type];
    const res = resistances(w, i);
    const grid = res.map((r) => {
      const cls = r.el === 'arcane' && !r.total ? 'pierce' : r.total >= 0.5 ? 'hi' : r.total > 0 ? 'mid' : r.total < 0 ? 'weak' : 'none';
      const ad = r.adapt > 0.001 ? `<em title="Adaptive: the horde learned from your last waves">+${pct(r.adapt)}</em>` : '';
      return `<div class="ires f-${r.el} ${cls}" title="${EL_NAME[r.el]}: takes ${pct(1 - r.total)} damage">${icon('e-' + r.el)}<b>${r.total > 0 ? pct(r.total) : r.total < 0 ? `+${pct(-r.total)}` : 'none'}</b>${ad}</div>`;
    }).join('');
    const notes: string[] = [];
    if (w.eArmor[i] > 0.005) {
      const t = this.picked?.();
      notes.push(`${icon('armour')} <b>Armour stops ${pct(w.eArmor[i])} of each hit.</b> Lightning, Longshot, the Harpoon Gun${RUNES.sear ? ' and the Focus Lens ignore it; it stops burn, poison and bleed half as well.' : ', the Focus Lens, burn, poison and bleed ignore it.'}${t ? ` The tower you picked (${esc(DELIVERIES[t.recipe.delivery].name)}) gets <b>${pct(w.getsThrough(t, i))}</b> through.` : ''}`);
    }
    if (d.kind === 'wraith') notes.push(`${icon('e-frost')} <b>Phasing</b>: about a third of direct hits pass straight through it.`);
    if (d.flying) notes.push(`${icon('air-yes')} <b>Flying</b>: ignores the road, cliffs, barricades and militia. Every tower can hit it unless its shots circle low (Halo).`);
    if (d.burrows) notes.push(`${icon('h-warrens')} <b>Burrows</b>: cannot be hit while underground.`);
    if (d.mass >= 6) notes.push(`${icon('e-gravity')} <b>Massive</b>: too heavy to be thrown; a knock-back only moves it a step.`);
    if (w.eAffix[i] & AFFIX.frozenSoul) notes.push(`${icon('c-frozenSoul')} <b>Frozen Soul</b>: chills and freezes work only a fifth as well.`);
    for (const bit of Object.values(AFFIX)) if (w.eAffix[i] & bit && bit !== AFFIX.frozenSoul) notes.push(`${icon(AFFIX_ICON[bit])} <b>${esc(affixTitles(bit)[0])}</b>: ${esc(AFFIX_TEXT[bit])}`);
    const adapt = res.some((r) => r.adapt > 0.001) ? '<p class="insp-note">Highlighted bonuses are <b>adaptive</b>: the horde grows resistant to the elements you used most last wave.</p>' : '';
    return `<div class="insp-lead">How much less damage it takes from:</div><div class="insp-res">${grid}</div>${adapt}<div class="insp-notes">${notes.map((n) => `<div>${gloss(n)}</div>`).join('')}</div>`;
  }

  private kinHTML(): string {
    const w = this.w, i = this.idx, d = ENEMY_TYPES[this.type];
    const k = kin(w, i);
    const row = (j: number, extra = '') => {
      const dd = ENEMY_TYPES[w.eType[j]], aff = affixTitles(w.eAffix[j]);
      const hp = Math.max(0, w.eHp[j] / (w.eMaxHp[j] || 1));
      return `<button class="ikin ${w.eAffix[j] ? 'elite' : ''}" data-ia="friend" data-arg="${j}">${icon(KIND_ICON[dd.kind])}<span>${aff.includes('Champion') ? 'Champion ' : ''}${esc(dd.name)}${extra}</span><i class="hpdot" style="--hp:${pct(hp)}"></i></button>`;
    };
    let out = `<div class="insp-kinhead"><b>${k.sameType.toLocaleString()}</b> ${esc(k.sameType === 1 ? d.name : plural(d.name))} on the field</div>`;
    if (k.wards.length) out += `<div class="insp-sub">${icon('c-shielded')} Warded by ${k.wards.length} Hex Shaman${k.wards.length > 1 ? 's' : ''}</div>${k.wards.slice(0, 2).map((j) => row(j, ` <small>${Math.round(Math.hypot(w.eX[j] - w.eX[i], w.eZ[j] - w.eZ[i]))} m</small>`)).join('')}`;
    out += `<div class="insp-sub">${icon('kin')} Its warband: ${k.warband.length ? `marched in with <b>${k.warband.length}</b> others` : 'it came alone'}</div>`;
    out += k.warband.slice(0, 4).map((j) => row(j)).join('');
    const near = k.near.filter((n) => !k.warband.includes(n.i)).slice(0, 4);
    if (near.length) out += `<div class="insp-sub">${icon('target')} Nearest allies</div>${near.map((n) => row(n.i, ` <small>${Math.round(n.d)} m</small>`)).join('')}`;
    return out;
  }
}

