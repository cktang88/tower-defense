// Monster inspector: click a foe to see who it is, what is hurting it, what protects it, who marches with it
// and where it comes from. Data comes from src/game/inspect.ts (pure) and src/game/lore.ts; the live portrait is
// drawn by src/render/inspect-view.ts into the transparent .insp-portrait window. main.ts wires input and camera.
import './inspector.css';
import type { Game } from '../game/game';
import type { World } from '../sim/world';
import { ENEMY_TYPES, AFFIX, type EnemyKind } from '../sim/enemies';
import { DELIVERIES, type ElementId } from '../sim/components';
import { LORE, HOMELANDS, HOMELAND_ORDER, homelandOf, bestiaryRank, BESTIARY_RANKS, BOSS_RANKS, type HomelandId } from '../game/lore';
import { prog, noteInspected, noteHomeland } from '../game/meta';
import { saveMeta } from '../game/run';
import {
  affixTitles, AFFIX_ICON, AFFIX_TEXT, resistances, statuses, vitals, damageTaken, kin, bossPhases, visualSize,
} from '../game/inspect';

const icon = (name: string, cls = '') => `<i class="gi gi-${name}${cls ? ' ' + cls : ''}"></i>`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const fmt = (n: number) => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(1) + 'k' : Math.round(n).toLocaleString();
const pct = (f: number) => `${Math.round(f * 100)}%`;
const EL_NAME: Record<ElementId, string> = { fire: 'Fire', frost: 'Frost', lightning: 'Storm', gravity: 'Gravity', poison: 'Venom', arcane: 'Arcane', gold: 'Gold' };
const plural = (n: string) => (n.endsWith('y') ? n.slice(0, -1) + 'ies' : n + 's');
const KIND_ICON: Record<EnemyKind, string> = {
  goblin: 'skull', orc: 'armour', skeleton: 'skull', imp: 'e-fire', ogre: 'golem', burrower: 'h-warrens', shaman: 'c-shielded', boss: 'crown', wraith: 'e-frost', juggernaut: 'h-anvilwrack',
};

export type InspectTab = 'wounds' | 'defences' | 'kin' | 'lore';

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
  tab: InspectTab = 'wounds';
  follow = false;
  /** friend cycling cursor into the kin list */
  private friendAt = -1;
  private last = { x: 0, y: 0, z: 0, yaw: 0 };
  private fallen = false;
  private refresh = 0;
  private bodyHTML = '';
  private headKey = '';
  private nodes: Record<string, HTMLElement> = {};
  private weFroze = false;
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
    this.el.addEventListener('click', (e) => e.stopPropagation());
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
    if (r.width < 8) return null;
    const inset = 6; // inside the ring frame
    return { x: r.x + inset, y: r.y + inset, w: r.width - inset * 2, h: r.height - inset * 2 };
  }

  private live = false;
  /** the canvas now shows the close-up: drop the glyph stand-in */
  setLive(on: boolean) { if (on !== this.live) { this.live = on; this.nodes.portrait?.classList.toggle('live', on); } }

  /** where the unit is this frame (its last spot once it has fallen) */
  focus(): InspectFocus | null {
    if (this.idx < 0) return null;
    const w = this.w, i = this.idx;
    const alive = !this.fallen && w.eAlive[i] === 1 && w.eSerial[i] === this.serial;
    if (alive) this.last = { x: w.eX[i], y: w.eY[i], z: w.eZ[i], yaw: w.eYaw[i] };
    const v = visualSize(w, alive ? i : -1, this.type);
    const kind = ENEMY_TYPES[this.type].kind;
    const tone = !alive ? 3 : kind === 'boss' || kind === 'juggernaut' ? 2 : alive && w.eAffix[i] ? 1 : 0;
    return { i, ...this.last, h: v.h, r: v.r, lift: alive && w.eAir[i] ? 0 : v.lift, type: this.type, alive, tone };
  }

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
      this.el.innerHTML = this.skeleton(d.kind, alive ? w.eAffix[i] : 0);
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
      `<span class="ist ${s.tone}" title="${esc(s.name)}">${icon(s.icon)}<b>${esc(s.name)}</b>${s.t > 0 ? `<em>${s.t.toFixed(1)}s</em>` : ''}<small>${esc(s.detail)}</small></span>`).join('') || '<span class="ist none">No afflictions</span>' : '';
    if (alive) {
      const v = vitals(w, i);
      N.speed.textContent = v.speed <= 0.01 ? 'halted' : `${v.speed.toFixed(1)} m/s`;
      N.speed.classList.toggle('slow', v.speed < v.base - 0.05);
      N.threat.textContent = `${v.threat}`;
      N.gold.textContent = `~${fmt(v.gold)}`;
      N.armour.textContent = `${Math.round(w.eArmor[i])}`;
      const ph = bossPhases(w, i);
      if (ph && N.phase) N.phase.innerHTML = `Phase ${ph.phase + 1}/3 · <b>${ph.names[ph.phase]}</b>${ph.next !== null ? ` · ${ph.names[ph.phase + 1]} at ${pct(ph.next)}` : ' · final'}`;
    }
    const body = this.bodyFor(alive);
    if (body !== this.bodyHTML) { this.bodyHTML = body; N.body.innerHTML = body; }
  }

  private skeleton(kind: EnemyKind, affix: number) {
    const d = ENEMY_TYPES[this.type], L = LORE[kind];
    const titles = affixTitles(affix);
    const elite = affix !== 0, boss = kind === 'boss' || kind === 'juggernaut';
    const name = `${titles.includes('Champion') ? 'Champion ' : ''}${d.name}`;
    const sub = titles.filter((t) => t !== 'Champion');
    const tabs: [InspectTab, string, string][] = [['wounds', 'swords', 'Wounds'], ['defences', 'armour', 'Defences'], ['kin', 'kin', 'Kin'], ['lore', 'codex', 'Lore']];
    const ph = boss ? `<div class="insp-phase" data-n="phase"></div>` : '';
    const ticks = boss ? '<i class="tick" style="left:66%"></i><i class="tick" style="left:33%"></i>' : '';
    return `
      <div class="insp-head">
        <div class="insp-portrait ${this.live ? 'live' : ''} ${this.fallen ? 'fallen' : ''} ${boss ? 'boss' : elite ? 'elite' : ''}" data-n="portrait">
          <div class="insp-fallback">${icon(KIND_ICON[kind])}</div>
          ${this.fallen ? `<div class="insp-slain">${this.w.watch.leaked ? 'Breached' : 'Slain'}</div>` : ''}
        </div>
        <div class="insp-title panel ${boss ? 'boss' : elite ? 'elite' : ''}">
          <button class="insp-x" data-ia="close" title="Close (Esc)">${icon('close')}</button>
          <h2>${esc(name)}</h2>
          <div class="insp-epithet">${sub.length ? sub.map((t) => `<span class="aff">${esc(t)}</span>`).join(' · ') : esc(L.title)}</div>
          <div class="bar hpbar insp-hp ${boss ? 'boss' : ''}"><div data-n="hp"></div>${ticks}<span data-n="hptext"></span></div>
          <div class="bar insp-ward" data-n="wardrow"><div data-n="ward"></div><span data-n="wardtext"></span></div>
          ${ph}
        </div>
      </div>
      <div class="insp-body panel">
        <div class="insp-vitals">
          <span title="Ground speed (chill and stuns apply)">${icon('speed')}<b data-n="speed"></b></span>
          <span title="Heart integrity it costs if it reaches the gate">${icon('heart')}<b data-n="threat"></b></span>
          <span title="Gold bounty when slain">${icon('gold')}<b data-n="gold"></b></span>
          <span title="Flat armour: shaved off every direct hit (at least 20% always lands)">${icon('armour')}<b data-n="armour"></b></span>
        </div>
        <div class="insp-status" data-n="status"></div>
        <div class="insp-tabs">${tabs.map(([t, ic, label]) => `<button class="tog ${this.tab === t ? 'on' : ''}" data-ia="tab" data-arg="${t}">${icon(ic)}${label}</button>`).join('')}</div>
        <div class="insp-tab" data-n="body"></div>
        <div class="insp-foot">
          <button class="tog ${this.follow ? 'on' : ''}" data-ia="follow" title="Camera follows it" ${this.fallen ? 'disabled' : ''}>${icon('follow')}Follow</button>
          <button class="tog" data-ia="prev" title="Previous friend">${icon('prev')}</button>
          <button class="tog" data-ia="next" title="${this.fallen ? 'Next of kin' : 'Next friend'}">${icon('next')}</button>
          <button class="tog" data-ia="rift" title="Fly to the rift it came through">${icon('rift')}Rift</button>
          <button class="tog" data-ia="homeland" title="Visit their homeland">${icon('homeland')}Home</button>
          <button class="tog ${pauseSetting(this.game) ? 'on' : ''}" data-ia="pause" title="Pause the battle while inspecting">${icon('pause')}</button>
        </div>
      </div>`;
  }

  private bodyFor(alive: boolean): string {
    const w = this.w, i = this.idx, kind = ENEMY_TYPES[this.type].kind;
    if (this.tab === 'lore') return loreHTML(kind, prog(this.game.meta).bestiary[this.type] ?? 0, w.killsByType[this.type]);
    if (this.tab === 'wounds') return this.woundsHTML(alive);
    if (!alive) return `<p class="insp-note">It is beyond help now. ${this.friends().length ? 'Its kin still march: <b>next</b> finds the nearest.' : 'None of its kind remain on the field.'}</p>`;
    if (this.tab === 'defences') return this.defencesHTML();
    return this.kinHTML();
  }

  private towerName(id: number): string {
    if (id <= 0) return id === 0 ? 'Cataclysms and the golem' : 'Nothing yet';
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
      const how = W.leaked ? `It reached the Heart and tore away <b>${W.leaked}</b> integrity.`
        : W.fell ? 'It fell into the chasm. Gravity sends its regards.'
          : `Slain by <b>${this.towerName(W.killedBy)}</b>${W.killEl ? ` with ${icon('e-' + W.killEl)}${EL_NAME[W.killEl as ElementId]}` : ''}.`;
      out += `<p class="insp-epitaph">${how}</p>`;
    }
    out += `<div class="insp-total"><b>${fmt(total)}</b><small>damage taken${max ? ` · ${pct(Math.min(9.99, total / max))} of its health` : ''}</small></div>`;
    if (els.length) {
      const top = els[0].v;
      out += `<div class="insp-els">${els.map((e) => `<div class="iel">${icon('e-' + e.el)}<span>${EL_NAME[e.el]}</span><div class="bar"><div style="width:${pct(e.v / top)};background:var(--el-${e.el})"></div></div><b>${fmt(e.v)}</b><small>${pct(e.v / Math.max(1, total))}</small></div>`).join('')}</div>`;
    } else if (alive) out += `<p class="insp-note">Untouched so far. It walks like it knows it.</p>`;
    const rows: string[] = [];
    if (dm && dm.biggest > 0) rows.push(`<span>Biggest hit</span><b>${fmt(dm.biggest)}</b>`);
    if (dm && dm.top >= 0 && total > 0) rows.push(`<span>Hurt most by</span><b>${this.towerName(dm.top)}</b>`);
    if (W && W.hits) {
      const mitig = Math.max(0, W.raw - W.dealt - W.shield);
      rows.push(`<span>Since you looked</span><b>${W.hits} hits · ${fmt(W.dealt)}</b>`);
      if (mitig > 0.5) rows.push(`<span>Shrugged off</span><b>${fmt(mitig)} <small>(armour, resistance)</small></b>`);
      if (W.shield > 0.5) rows.push(`<span>Ward soaked</span><b>${fmt(W.shield)}</b>`);
      if (W.dodged) rows.push(`<span>Phased through</span><b>${W.dodged} shots</b>`);
    }
    if (rows.length) out += `<div class="insp-rows">${rows.map((r) => `<div>${r}</div>`).join('')}</div>`;
    return out;
  }

  private defencesHTML(): string {
    const w = this.w, i = this.idx, d = ENEMY_TYPES[this.type];
    const res = resistances(w, i);
    const grid = res.map((r) => {
      const cls = r.el === 'arcane' ? 'pierce' : r.total >= 0.5 ? 'hi' : r.total > 0 ? 'mid' : r.total < 0 ? 'weak' : 'none';
      const ad = r.adapt > 0.001 ? `<em title="Adaptive: the horde learned from your last waves">+${pct(r.adapt)}</em>` : '';
      return `<div class="ires ${cls}" title="${EL_NAME[r.el]}: takes ${pct(1 - r.total)} damage">${icon('e-' + r.el)}<b>${r.el === 'arcane' ? '—' : pct(r.total)}</b>${ad}</div>`;
    }).join('');
    const notes: string[] = [];
    notes.push(`${icon('armour')} <b>${Math.round(w.eArmor[i])} armour</b>: shaved off every direct hit; damage over time ignores it, and at least a fifth of any hit lands.`);
    if (d.kind === 'wraith') notes.push(`${icon('e-frost')} <b>Phasing</b>: about a third of direct hits pass straight through it.`);
    if (d.flying) notes.push(`${icon('m-homing')} <b>Flying</b>: ignores the road, cliffs and mines.`);
    if (d.burrows) notes.push(`${icon('h-warrens')} <b>Burrows</b>: untargetable while underground.`);
    if (d.mass >= 6) notes.push(`${icon('e-gravity')} <b>Massive</b>: too heavy to be lifted or thrown.`);
    if (w.eAffix[i] & AFFIX.frozenSoul) notes.push(`${icon('c-frozenSoul')} <b>Frozen Soul</b>: cannot be chilled or frozen.`);
    for (const bit of Object.values(AFFIX)) if (w.eAffix[i] & bit && bit !== AFFIX.frozenSoul) notes.push(`${icon(AFFIX_ICON[bit])} <b>${esc(affixTitles(bit)[0])}</b>: ${esc(AFFIX_TEXT[bit])}`);
    const adapt = res.some((r) => r.adapt > 0.001) ? '<p class="insp-note">Highlighted bonuses are <b>adaptive</b>: the horde hardens against whatever you leaned on last wave.</p>' : '';
    return `<div class="insp-res">${grid}</div>${adapt}<div class="insp-notes">${notes.map((n) => `<div>${n}</div>`).join('')}</div>`;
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

// ------------------------------------------------------------------------------------------------ lore and homelands
function loreHTML(kind: EnemyKind, lifetime: number, thisRun: number): string {
  const L = LORE[kind], H = homelandOf(kind);
  const total = lifetime + thisRun;
  const rank = bestiaryRank(kind, total);
  const steps = kind === 'boss' || kind === 'juggernaut' ? BOSS_RANKS : BESTIARY_RANKS.map((r) => r.kills);
  const next = steps.find((s) => s > total);
  return `<p class="lore insp-line">${esc(L.line)}</p>
    <p class="insp-entry">${esc(L.entry)}</p>
    ${rank >= 2 ? `<p class="insp-counsel">${icon('spec')} <b>Counsel:</b> ${esc(L.counsel)}</p>` : `<p class="insp-counsel sealed">${icon('lock')} Counsel unlocks after ${steps[1].toLocaleString()} kills of its kind.</p>`}
    <div class="insp-kills">${icon('skull')} Slain: <b>${total.toLocaleString()}</b> <small>(${thisRun.toLocaleString()} this run)</small>${next ? ` · next rank at ${next.toLocaleString()}` : ' · <b>Mastered</b>'}</div>
    <button class="insp-home" data-ia="homeland" style="--hc:${H.color}">${icon('h-' + H.id)}<span><small>Homeland</small><b>${esc(H.name)}</b></span>${icon('next')}</button>`;
}

let homelandEl: HTMLElement | null = null;
let homelandPaused = false;
/** The homeland page: a baked diorama, the vignette, its people and your tally. Pauses the battle while open. */
export function showHomeland(id: HomelandId | string, game: Game) {
  const H = HOMELANDS[id as HomelandId];
  if (!H) return;
  if (noteHomeland(game.meta, H.id)) saveMeta(game.meta);
  if (!homelandEl) {
    homelandEl = document.createElement('div');
    homelandEl.id = 'homeland';
    homelandEl.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      const b = (e.target as HTMLElement).closest('[data-hl]') as HTMLElement | null;
      if (!b && e.target === homelandEl) { hideHomeland(game); return; }
      if (!b) return;
      if (b.dataset.hl === 'close') hideHomeland(game);
      else showHomeland(b.dataset.hl!, game);
    });
    homelandEl.addEventListener('click', (e) => e.stopPropagation());
    (document.getElementById('ui') ?? document.body).appendChild(homelandEl);
  }
  if (!homelandEl.classList.contains('open')) { homelandPaused = !game.paused; game.paused = true; }
  const p = prog(game.meta);
  const kinds = H.kinds.map((k) => {
    const t = ENEMY_TYPES.findIndex((d) => d.kind === k);
    const n = (p.bestiary[t] ?? 0) + (game.world?.killsByType?.[t] ?? 0);
    return `<div class="hl-kind">${icon(KIND_ICON[k])}<b>${esc(ENEMY_TYPES[t].name)}</b><small>${esc(LORE[k].title)}</small><em>${n.toLocaleString()} slain</em></div>`;
  }).join('');
  const nav = HOMELAND_ORDER.map((h) => `<button class="tog ${h === H.id ? 'on' : ''}" data-hl="${h}" title="${esc(HOMELANDS[h].name)}">${icon('h-' + h)}</button>`).join('');
  homelandEl.innerHTML = `<div class="hl-page panel ornate" style="--hc:${H.color}">
      <button class="insp-x" data-hl="close" title="Back to the battle (Esc)">${icon('close')}</button>
      <div class="hl-art" style="background-image:image-set(url('/assets/ui/homelands/${H.art}.webp') 1x, url('/assets/ui/homelands/${H.art}@2x.webp') 2x)"><div class="hl-name"><small>The homeland of ${esc(H.people)}</small><h1>${esc(H.name)}</h1></div></div>
      <div class="hl-text">${H.vignette.map((t, k) => `<p class="${k === 0 ? 'first' : ''}">${esc(t)}</p>`).join('')}<p class="lore hl-motto">“${esc(H.motto)}”</p></div>
      <div class="hl-kinds">${kinds}</div>
      <div class="hl-nav">${nav}</div>
    </div>`;
  homelandEl.classList.add('open');
}
export const homelandOpen = () => !!homelandEl?.classList.contains('open');
export function hideHomeland(game: Game) {
  if (!homelandEl?.classList.contains('open')) return false;
  homelandEl.classList.remove('open');
  if (homelandPaused) game.paused = false;
  homelandPaused = false;
  return true;
}

/** Codex "enemies" page: the Bestiary grouped by homeland, entries revealed by kills. */
export function bestiaryHTML(game: Game): string {
  const p = prog(game.meta);
  return HOMELAND_ORDER.map((h) => {
    const H = HOMELANDS[h];
    const visited = p.homelands.includes(h);
    const entries = H.kinds.map((k) => {
      const t = ENEMY_TYPES.findIndex((d) => d.kind === k), d = ENEMY_TYPES[t], L = LORE[k];
      const n = (p.bestiary[t] ?? 0) + (game.world?.killsByType?.[t] ?? 0);
      const rank = bestiaryRank(k, n);
      if (rank === 0 && !p.inspected.includes(t)) return `<div class="codex-item unknown"><b>${icon('lock')} Unknown foe</b><br><small>Slay one to learn its name.</small></div>`;
      const res = Object.entries(d.resist).map(([e, v]) => `${icon('e-' + e)}${pct(v ?? 0)}`).join(' ') || 'no resistances';
      return `<div class="codex-item best"><b>${icon(KIND_ICON[k])} ${esc(d.name)}</b> <small>${esc(L.title)}</small>
        <div class="lore">${esc(L.line)}</div>
        ${rank >= 1 ? `<div>${esc(L.entry)}</div>` : ''}
        <small>${d.hp} hp · ${d.speed} m/s · armour ${d.armor} · ${res}${d.flying ? ' · flying' : ''}${d.burrows ? ' · burrows' : ''}</small>
        ${rank >= 2 ? `<div class="best-counsel">${icon('spec')} ${esc(L.counsel)}</div>` : ''}
        <small class="best-kills">${icon('skull')} ${n.toLocaleString()} slain · ${['Unseen', ...BESTIARY_RANKS.map((r) => r.name)][rank]}</small></div>`;
    }).join('');
    return `<div class="best-home" style="--hc:${H.color}"><button class="best-head" data-act="homeland" data-arg="${h}">${icon('h-' + h)}<b>${esc(H.name)}</b><small>${visited ? 'Visit again' : 'Visit'} ${icon('next')}</small></button>${entries}</div>`;
  }).join('');
}
