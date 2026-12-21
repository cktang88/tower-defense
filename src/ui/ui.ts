import type { Tower } from '../sim/types';
// DOM UI: HUD, Arcane Forge, drafts, tower panel, menus, codex, meta unlocks.
// Rendering is string-based with delegated click handlers (data-act / data-arg).
import { CORES, CORE_BY_ID, CORE_SLOTS } from '../sim/cores';
import { SPEC_BY_ID, SPEC_LEVELS, pendingSpecTier, specsForTier } from '../sim/specs';
import type { Game } from '../game/game';
import {
  DELIVERIES, ELEMENTS, MODS, TRIGGER_WHEN, TRIGGER_WHAT, ALL_DELIVERIES, ALL_ELEMENTS, ALL_MODS, ALL_WHEN, ALL_WHAT,
  type Recipe, type ElementId, type ModId,
} from '../sim/components';
import { recipeCost, describeRecipe, payloadIndices } from '../sim/recipe';
import { ENEMY_TYPES, ENEMY_INDEX, AFFIX_NAMES } from '../sim/enemies';
import { ASCENSIONS, MAX_ASCENSION, dailySeed, EVENTS, ROADS } from '../game/run';
import { LAYOUT_NAMES, layoutIndex } from '../sim/map';
import { RELIC_BY_ID, RELICS, EVOLUTIONS, evolutionOf, partInfo, partKey, metaCost, ALL_PART_IDS, CAT_LABEL, randomRecipe, partCategory, type PartCat } from '../game/run';
import { TOTAL_WAVES } from '../sim/waves';
import { mulberry32 } from '../sim/rng';
import { SHATTER_CD, HOLD_CD } from '../sim/hero';

const ELC: Record<ElementId, string> = { fire: '#ff7a1e', frost: '#7fd8ff', lightning: '#a8b8ff', gravity: '#8a5cff', poison: '#8ce03c', arcane: '#c46bff', gold: '#ffc93c' };
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const fmt = (n: number) => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(1) + 'k' : Math.round(n).toLocaleString();

export interface UIState {
  placing: number | null; // blueprint index
  selected: number | null; // tower id
  arming: string | null; // ability id
  grafting: number | null; // source tower id
  forge: { open: boolean; recipe: Recipe; target: { kind: 'blueprint'; index: number } | { kind: 'tower'; id: number } } | null;
  screen: 'menu' | 'game' | 'codex' | 'foundry' | 'settings' | 'help';
  codexTab: 'evolutions' | 'enemies' | 'relics' | 'runes' | 'achievements';
}

export class UI {
  state: UIState = { placing: null, selected: null, arming: null, grafting: null, forge: null, screen: 'menu', codexTab: 'evolutions' };
  root: HTMLElement;
  private coreHTML(t: Tower) {
    const r = this.game.run;
    const have = (t.cores ?? []).map((id) => CORE_BY_ID[id]).filter(Boolean);
    const slots = Array.from({ length: CORE_SLOTS }, (_, k) => have[k]
      ? `<span class="core-slot full" style="color:${have[k].color};border-color:${have[k].color}" title="${esc(have[k].name + ': ' + have[k].blurb)}">${have[k].icon}</span>`
      : '<span class="core-slot" title="Empty core socket">·</span>').join('');
    const inv = have.length < CORE_SLOTS ? CORES.filter((c) => (r.cores[c.id] ?? 0) > 0).map((c) =>
      `<button class="core-btn" data-act="core" data-arg="${c.id}" style="color:${c.color};border-color:${c.color}" title="Socket ${esc(c.name)}: ${esc(c.blurb)}">${c.icon}<small>×${r.cores[c.id]}</small></button>`).join('') : '';
    return `<div class="cores"><span class="lbl">Cores</span>${slots}${inv ? `<span class="lbl">socket:</span>${inv}` : ''}</div>`;
  }

  private specHTML(t: Tower) {
    const chosen = (t.specs ?? []).map((id) => SPEC_BY_ID[id]).filter(Boolean);
    const tier = pendingSpecTier(t.level, t.specs);
    const have = chosen.length ? `<div class="spec-have">${chosen.map((c) => `<span title="${esc(c.blurb)}">${c.icon} ${esc(c.name)}</span>`).join('')}</div>` : '';
    if (tier < 0) {
      const next = SPEC_LEVELS[chosen.length];
      return have + (next ? `<div style="font-size:14px;color:var(--txt2)">Next specialisation at level ${next}</div>` : '');
    }
    return have + `<div class="spec-pick"><div class="spec-title">✦ Choose a path (tier ${tier + 1})</div>${specsForTier(tier, t.recipe.delivery).map((sp) =>
      `<button class="spec-card ${sp.delivery ? 'sig' : ''}" data-act="spec" data-arg="${sp.id}"><b>${sp.icon} ${esc(sp.name)}${sp.delivery ? ' <em>signature</em>' : ''}</b><small>${esc(sp.blurb)}</small></button>`).join('')}</div>`;
  }

  private els: Record<string, HTMLElement> = {};
  private last: Record<string, string> = {};
  private game: Game;
  private bannerTimer = 0;
  onStart?: (opts: { continue?: boolean; seed?: number; daily?: string }) => void;
  onMenu?: () => void;

  constructor(game: Game, root: HTMLElement) {
    this.game = game;
    this.root = root;
    const ids = ['tutorial', 'topbar', 'adapt', 'blueprints', 'towerpanel', 'wavepanel', 'abilities', 'heropanel', 'toasts', 'banner', 'bossbar', 'help', 'modal', 'tip'];
    for (const id of ids) {
      const el = document.createElement('div');
      el.id = id;
      if (['blueprints', 'towerpanel', 'heropanel', 'help'].includes(id)) el.className = 'panel';
      if (id === 'wavepanel') el.className = 'panel parch';
      if (id === 'tip') el.className = 'panel tip hidden';
      if (id === 'bossbar') el.className = 'hidden';
      root.appendChild(el);
      this.els[id] = el;
    }
    this.applyScale();
    window.addEventListener('resize', () => this.applyScale());
    root.addEventListener('click', (e) => this.onClick(e));
    root.addEventListener('mousemove', (e) => this.onHover(e));
    root.addEventListener('mouseleave', () => this.els.tip.classList.add('hidden'));
    game.on(() => this.render());
  }

  private set(id: string, html: string) {
    if (this.last[id] === html) return;
    this.last[id] = html;
    this.els[id].innerHTML = html;
  }
  private show(id: string, on: boolean) { this.els[id].classList.toggle('hidden', !on); }

  banner(text: string, sub = '', kind = '') {
    const b = this.els.banner;
    b.classList.toggle('boss', kind === 'boss');
    b.innerHTML = `${esc(text)}${sub ? `<small>${esc(sub)}</small>` : ''}`;
    b.classList.remove('show');
    void b.offsetWidth;
    b.classList.add('show');
    clearTimeout(this.bannerTimer);
    this.bannerTimer = window.setTimeout(() => b.classList.remove('show'), kind === 'boss' ? 3600 : 2600);
  }

  // =================================================================== render
  render() {
    const g = this.game;
    const inGame = this.state.screen === 'game' && !!g.run;
    const over = !!g.run && (g.run.phase === 'defeat' || g.run.phase === 'victory');
    for (const id of ['topbar', 'adapt', 'blueprints', 'wavepanel', 'abilities', 'heropanel', 'help']) this.show(id, inGame && !(over && id !== 'topbar'));
    this.show('towerpanel', inGame && this.state.selected !== null && !!g.world.towerById(this.state.selected));
    if (!inGame) { this.show('bossbar', false); this.renderModal(); return; }
    const w = g.world, r = g.run;

    // ---------------- top bar
    const lifeFrac = Math.max(0, w.lives) / w.maxLives;
    const label = over ? (r.phase === 'victory' ? 'Victorious' : 'Fallen') : r.phase === 'wave' ? (r.plan.label.startsWith('Wave') ? 'Under assault' : esc(r.plan.label)) : 'Preparing';
    this.set('topbar', `
      <div class="plaque gold" title="Gold"><i class="coin big"></i><b>${fmt(w.gold)}</b></div>
      <div id="wavebox"><div class="rod"></div><div class="cloth">
        <div class="wl">Act ${g.act > 3 ? '∞' : ['', 'I', 'II', 'III'][g.act]}${r.road ? ` · <span title="${esc(ROADS[r.road].name + ': ' + ROADS[r.road].blurb)}" style="color:${ROADS[r.road].color}">${ROADS[r.road].icon}</span>` : ''}</div>
        <div class="wn">Wave ${r.wave}${r.endless ? '' : `<small> of ${TOTAL_WAVES}</small>`}</div>
        <div class="wl2">${label}</div></div></div>
      <div class="plaque foes" title="Enemies on the field and still coming"><span class="skull">☠</span><b>${fmt(w.aliveCount + w.spawnQueue.length)}</b></div>
      <div id="speed">
        <button class="tog ${g.paused ? 'on' : ''}" data-act="pause" title="Pause (Space)">❚❚</button>
        ${[0.5, 1, 2, 3].map((s) => `<button class="tog ${!g.paused && g.speed === s ? 'on' : ''}" data-act="speed" data-arg="${s}" title="Speed ${s}×">${s === 0.5 ? '½' : s}×</button>`).join('')}
        <button class="tog" data-act="menu" title="Menu (Esc)">☰</button>
      </div>`);
    void lifeFrac;

    const adapt = ALL_ELEMENTS.map((e, i) => w.adaptive[i] > 0.001 ? `<span class="chip" style="color:${ELC[e]}">${ELEMENTS[e].icon} +${Math.round(w.adaptive[i] * 100)}% ${e} resist</span>` : '').join('');
    const rel = r.relics.map((id) => `<span class="chip relic" style="color:var(--gold-hi)" data-tip="relic:${id}">${RELIC_BY_ID[id].icon} ${esc(RELIC_BY_ID[id].name)}</span>`).join('');
    const coreN = Object.values(r.cores ?? {}).reduce((a, b) => a + b, 0);
    const coreChip = coreN ? `<span class="chip remind" style="color:#ffcf5a" title="Harvested elite cores: select a tower to socket them">◈ ${coreN} core${coreN > 1 ? 's' : ''} to socket</span>` : '';
    const specN = w.towers.reduce((a, t) => a + (pendingSpecTier(t.level, t.specs) >= 0 ? 1 : 0), 0);
    const specChip = specN ? `<span class="chip pulse remind" style="color:#f2c14e" title="Select a glowing tower to choose its specialisation path">✦ ${specN} tower${specN > 1 ? 's' : ''} can specialise</span>` : '';
    this.set('adapt', specChip + coreChip + adapt + rel);

    // ---------------- blueprints
    const bps = r.blueprints.map((b, i) => {
      const cost = recipeCost(b);
      const sel = this.state.placing === i;
      return `<div class="bp sock ${sel ? 'sel' : ''} ${w.gold < cost ? 'poor' : ''} ${evolutionOf(b) ? 'evo' : ''}" data-act="bp" data-arg="${i}" data-tip="bp:${i}" style="--el:${ELC[b.element]}">
        <span class="key">${i + 1}</span><span class="ico">${DELIVERIES[b.delivery].icon}</span>
        <span class="mods">${b.mods.map((m) => MODS[m].icon).join('')}</span><span class="cost"><i class="coin"></i>${cost}</span></div>`;
    }).join('');
    const smOk = w.gold >= this.game.smelterCost() && w.smelters.length < 4;
    this.set('blueprints', `<div class="rack-title">The Forge</div><div class="rack">${bps}</div>
      <div class="rack tools">
        <div class="sock tool" data-act="forge-bp" data-arg="${this.state.placing ?? 0}" title="Arcane Forge (F): craft and rework blueprints"><span class="key">F</span><span class="ico">⚒</span><span class="cost">Forge</span></div>
        <div class="sock tool ${this.state.arming === 'smelter' ? 'sel' : ''} ${smOk ? '' : 'poor'}" data-act="smelter" title="Smelter (K): build on open ground; pours +${this.game.smelterIncome()} gold after every wave. Max 4."><span class="key">K</span><span class="ico">⛏</span><span class="cost">${w.smelters.length >= 4 ? 'max' : `<i class="coin"></i>${this.game.smelterCost()}`}</span></div>
      </div>`);

    // ---------------- tower panel
    if (this.state.selected !== null) {
      const t = w.towerById(this.state.selected);
      if (t) {
        const s = t.stats;
        const evo = t.evolution;
        const need = w.xpNeeded(t.level);
        this.set('towerpanel', `
          <h2>${ELEMENTS[t.recipe.element].icon} ${esc(ELEMENTS[t.recipe.element].name.split(' ')[0])}${t.recipe.element2 ? ` + ${esc(ELEMENTS[t.recipe.element2].name.split(' ')[0])}` : ''} ${esc(DELIVERIES[t.recipe.delivery].name)}</h2>
          ${evo ? `<div class="evo">✦ ${esc(evo)}</div>` : ''}
          <div class="recipe-line">${t.recipe.mods.map((m) => `<b title="${esc(MODS[m].blurb)}">${MODS[m].icon} ${esc(MODS[m].name)}</b>`).join(' · ') || 'No modifiers'}</div>
          <div class="recipe-line">${t.recipe.when !== 'none' ? `Bonus: <b>${esc(TRIGGER_WHAT[t.recipe.what].name)}</b> ${esc(TRIGGER_WHEN[t.recipe.when].name.toLowerCase())}` : 'No trigger'}</div>
          ${t.mutation ? `<div class="recipe-line" style="color:#ff9a4a">☢ ${esc(t.mutation)}</div>` : ''}
          <div class="statgrid">
            <span>Level</span><span>${t.level}${t.level >= 10 ? ' (max)' : ''}</span>
            <span>Damage</span><span>${fmt(s.damage)}</span>
            <span>Rate</span><span>${s.rate.toFixed(2)}/s</span>
            <span>Range</span><span>${w.effectiveRange(t).toFixed(1)}m${t.y > 1.5 ? ` <small style="color:var(--fel)">(+${Math.round((w.effectiveRange(t) / s.range - 1) * 100)}% height)</small>` : ''}</span>
            <span>Paper DPS</span><span>${fmt(s.dps)}</span>
            <span>Kills</span><span>${fmt(t.kills)}</span>
            <span>Dealt</span><span>${fmt(t.damageDealt)}</span>
            <span>Target</span><span>${t.targetMode}</span>
          </div>
          <div style="font-size:14px;color:var(--txt2)">Living tower XP ${Math.floor(t.xp)} / ${need}</div>
          <div class="bar xpbar"><div style="width:${Math.min(100, (t.xp / need) * 100)}%"></div></div>
          <div style="font-size:14px;color:var(--txt2)">Heat ${Math.round(t.heat)}%${t.disabled > 0 ? ` — OVERHEATED ${t.disabled.toFixed(0)}s` : ''}</div>
          <div class="bar heatbar"><div style="width:${t.heat}%"></div></div>
          ${t.wrecked ? '<div class="evo-hint" style="color:#ff7a5a">⚒ Wrecked by the siege: silent until the golems rebuild it after this wave</div>' : t.hp !== undefined && t.maxHp && t.hp < t.maxHp ? `<div style="font-size:14px;color:var(--txt2)">Structure ${Math.ceil(t.hp)} / ${t.maxHp}</div><div class="bar hpbar"><div style="width:${(t.hp / t.maxHp) * 100}%"></div></div>` : ''}
          ${t.resonance ? `<div class="evo-hint" style="color:#c9a8ff">❖ Resonating ×${t.resonance}: +${t.resonance * 20}% damage, +${t.resonance * 10}% fire rate</div>` : ""}
          ${this.specHTML(t)}
          ${this.coreHTML(t)}
          <div class="btnrow">
            <button class="btn small ${w.gold < g.levelCost(t) || t.level >= 10 ? 'disabled' : ''}" data-act="level">▲ Level <i class="coin"></i>${g.levelCost(t)}</button>
            <button class="btn small ${t.overclock ? 'on' : ''}" data-act="overclock" title="Double fire rate. Builds heat; at 100% it explodes.">⚡ Overclock</button>
            <button class="btn small" data-act="target" title="Targeting: First (furthest along) · Strong (most HP) · Elite (bosses and affixed elites) · Air (flyers) · Cluster · Last · Close">◎ ${({ first: 'First', strong: 'Strong', elite: 'Elite', air: 'Air', cluster: 'Cluster', last: 'Last', close: 'Close' } as Record<string, string>)[t.targetMode] ?? t.targetMode}</button>
            <button class="btn small" data-act="reforge">⚒ Reforge</button>
            <button class="btn small ${this.state.grafting === t.id ? 'on' : ''}" data-act="graft" title="Fuse another tower into this one (${g.graftCost()} gold)">⧉ Graft</button>
            <button class="btn small ${t.mutation ? 'disabled' : ''}" data-act="mutate" title="Random extra modifier, +50% damage, and a strange quirk (${g.mutateCost()} gold)">☢ Mutate</button>
            <button class="btn small danger" data-act="sell">Sell <i class="coin"></i>${Math.round(g.invested(t) * (t.wrecked ? 0.25 : r.phase === 'wave' ? 0.6 : 0.8))}</button>
          </div>
          ${this.state.grafting === t.id ? '<div class="recipe-line" style="color:var(--gold-hi)">Click another tower to fuse it into this one…</div>' : ''}`);
      }
    }

    // ---------------- wave panel
    const plan = r.plan;
    const counts = new Map<string, number>();
    for (const gr of plan.groups) counts.set(gr.kind, (counts.get(gr.kind) ?? 0) + gr.count);
    const foes = [...counts.entries()].map(([k, n]) => `<span>${n.toLocaleString()} ${esc(ENEMY_TYPES[ENEMY_INDEX[k as keyof typeof ENEMY_INDEX]].name)}</span>`).join('');
    const inWave = r.phase === 'wave';
    this.show('wavepanel', this.state.selected === null && !over);
    this.set('wavepanel', inWave ? `
      <h3>Wave ${r.wave}${plan.label.startsWith('Wave') ? '' : ` — ${esc(plan.label)}`}</h3>
      <div class="foes-list">${foes}</div>
      <div style="font-size:14px;color:var(--txt2)">${fmt(w.spawnQueue.length)} still coming · ${plan.elites} elites</div>
      <div class="btnrow"><button class="btn small ${w.spawnQueue.length ? 'disabled' : ''}" data-act="early">⏩ Call next wave early (+gold)</button></div>`
      : `
      <h3>Next: Wave ${g.nextWaveNumber}${plan.label.startsWith('Wave') ? '' : ` — ${esc(plan.label)}`}</h3>
      <div class="foes-list">${foes}</div>
      <div style="font-size:14px;color:var(--txt2)">${plan.total.toLocaleString()} enemies · ${plan.elites} elites${plan.boss ? ' · <b style="color:#ff5a3a">BOSS</b>' : ''}</div>
      <div class="greed">Greed: <button class="btn small" data-act="greed" data-arg="-1">−</button><b style="color:var(--goldel)">${r.greed}</b><button class="btn small" data-act="greed" data-arg="1">+</button><span>+${r.greed * 25}% foes, +${r.greed * 50}% gold</span></div>
      <div class="btnrow"><button class="btn primary" data-act="start" style="width:100%">⚔ Begin Wave (Enter)</button></div>`);

    // ---------------- abilities
    {
      const h = w.hero;
      const dead = h.respawn > 0;
      this.set('heropanel', `<div class="hero-row ${this.state.arming === 'hero' ? 'on' : ''}" data-act="hero" title="Foundry Golem — press G (or click it), then click the ground to move it. It slams nearby foes, knocking light ones flying.">
        <div class="hero-ico">⛰</div>
        <div class="hero-info"><div class="hero-nm">Foundry Golem <small>${h.level}</small></div>
        ${dead ? `<div class="hero-dead">Reforming… ${Math.ceil(h.respawn)}s</div>` : `<div class="bar hpbar"><div style="width:${(h.hp / h.maxHp) * 100}%"></div></div>`}
        <div class="hero-sub">${this.state.arming === 'hero' ? 'Click the ground to send it' : `<kbd>G</kbd> move · ${fmt(h.kills)} slain`}</div></div></div>`);
      const sock = (act: string, key: string, ico: string, name: string, foot: string, opts: { cd?: number; off?: boolean; on?: boolean; tip?: string; fill?: number; ready?: boolean; arg?: string; dtip?: string }) =>
        `<div class="sock hb ${opts.off ? 'off' : ''} ${opts.on ? 'on' : ''} ${opts.ready ? 'ready' : ''}" data-act="${act}"${opts.arg ? ` data-arg="${opts.arg}"` : ''}${opts.dtip ? ` data-tip="${opts.dtip}"` : ''}${opts.tip ? ` title="${esc(opts.tip)}"` : ''} style="--cd:${opts.cd ?? 0};--fill:${opts.fill ?? 0}">
          ${opts.fill !== undefined ? '<i class="mfill"></i>' : ''}<i class="sweep"></i><span class="key">${key}</span><span class="ico">${ico}</span><span class="nm">${name}</span><span class="cost">${foot}</span></div>`;
      const mana = Math.floor(r.mana), manaMax = Math.max(...g.abilities.map((a) => a.cost));
      const heroSocks = [
        sock('hshatter', 'R', '⛰', 'Shatter', h.cdShatter > 0 ? `${Math.ceil(h.cdShatter)}s` : '', { cd: h.cdShatter > 0 ? h.cdShatter / SHATTER_CD : 0, off: dead, tip: 'Earthshatter (R): a huge slam that launches light foes into the air and stuns heavy ones' }),
        sock('hhold', 'H', '⛨', 'Hold', h.cdHold > 0 ? `${Math.ceil(h.cdHold)}s` : '', { cd: h.cdHold > 0 ? h.cdHold / HOLD_CD : 0, off: dead, on: h.hold > 0, tip: 'Hold the Line (H): taunt nearby foes to fight the golem; it takes 70% less damage for 6s' }),
        sock('barricade', 'B', '🪵', 'Palisade', w.barricades.length >= 6 ? 'max' : `<i class="coin"></i>${this.game.barricadeCost()}`, { off: w.gold < this.game.barricadeCost() || w.barricades.length >= 6, on: this.state.arming === 'barricade', tip: 'Palisade (B): click a road to block it. Foes must batter it down. Repaired after each wave. Max 6.' }),
        sock('post', 'M', '⚔', 'Militia', w.posts.length >= 4 ? 'max' : `<i class="coin"></i>${this.game.postCost()}`, { off: w.gold < this.game.postCost() || w.posts.length >= 4, on: this.state.arming === 'post', tip: 'Militia Post (M): click a road. Three spearmen hold it, fight, and return 10s after falling. Healed after each wave. Max 4.' }),
      ].join('');
      const abSocks = g.abilities.map((a) => {
        const frac = Math.min(1, r.mana / a.cost);
        return sock('ability', a.key, a.icon, a.name, frac >= 1 ? '' : `${a.cost}`, { arg: a.id, dtip: `ab:${a.id}`, fill: frac, ready: frac >= 1, on: this.state.arming === a.id });
      }).join('');
      const lives = Math.max(0, Math.ceil(w.lives)), lf = Math.max(0, w.lives) / w.maxLives;
      this.set('abilities', `
        <div class="orb heart ${lf < 0.35 ? 'low' : ''}" style="--f:${lf.toFixed(3)}" title="Foundry Heart: ${lives} / ${w.maxLives}"><i class="liq"></i><i class="glass"></i><b>${lives}</b><small>Heart</small></div>
        <div class="console"><div class="grp">${heroSocks}</div><i class="sep"></i><div class="grp">${abSocks}</div></div>
        <div class="orb mana" style="--f:${Math.min(1, mana / manaMax).toFixed(3)}" title="Cataclysm charge, earned from kills"><i class="liq"></i><i class="glass"></i>${g.abilities.map((a) => `<i class="notch" style="--n:${(a.cost / manaMax).toFixed(3)}"></i>`).join('')}<b>${mana}</b><small>Mana</small></div>`);
    }

    // ---------------- boss bar
    // the warlord(s) outrank juggernauts, then the toughest; twin warlords get a bar each
    const bosses: { i: number; rank: number }[] = [];
    for (let i = 0; i < w.eCount; i++) {
      if (!w.eAlive[i]) continue;
      const k = ENEMY_TYPES[w.eType[i]].kind;
      if (k !== 'boss' && k !== 'juggernaut') continue;
      bosses.push({ i, rank: (k === 'boss' ? 1e9 : 0) + w.eMaxHp[i] });
    }
    bosses.sort((a, b) => b.rank - a.rank);
    const shown = bosses.slice(0, bosses.length > 1 && bosses[1].rank >= 1e9 ? 2 : 1);
    this.show('bossbar', shown.length > 0);
    this.els.adapt.classList.toggle('below-boss', shown.length > 0);
    this.els.bossbar.classList.toggle('twin', shown.length > 1);
    this.els.adapt.classList.toggle('below-twin', shown.length > 1);
    if (shown.length) this.set('bossbar', shown.map(({ i }) => `<div class="nm">${esc(ENEMY_TYPES[w.eType[i]].name)}${w.eShield[i] > 0 ? ' 🛡' : ''} <small class="phase">${['', '· ENRAGED', '· LAST STAND'][w.ePhase[i]]}</small></div><div class="bar"><div style="width:${(w.eHp[i] / w.eMaxHp[i]) * 100}%"></div><i class="tick" style="left:66%"></i><i class="tick" style="left:33%"></i></div>`).join('')
      + (bosses.length > shown.length ? `<div class="more">+${bosses.length - shown.length} more</div>` : ''));

    // ---------------- toasts
    const now = performance.now();
    g.toasts = g.toasts.filter((t) => now - t.t < 4500);
    this.set('toasts', g.toasts.map((t) => `<div class="toast ${t.kind}">${esc(t.text)}</div>`).join(''));

    // ---------------- contextual tutorial (first runs only)
    let tut = '';
    if (g.meta.runs <= 2 && r.wave <= 3) {
      if (!w.towers.length) tut = '① Pick a <b>blueprint</b> on the left (or press <kbd>1</kbd>) and click open ground beside a road. High ground gives more range.';
      else if (r.phase === 'build' && r.wave === 0) tut = '② Build a couple more, then press <b>Begin Wave</b> (<kbd>Enter</kbd>). Enemies come from the three portals.';
      else if (r.phase === 'wave' && r.wave === 1) tut = '③ Click a tower to inspect it. Towers level up from kills. <b>Overclock</b> doubles fire rate until it explodes.';
      else if (r.phase === 'build' && r.wave >= 1) tut = '④ Open the <b>Arcane Forge</b> (<kbd>F</kbd>) to design your own towers: delivery + element + modifiers + trigger. Try Cannon + Fire + Fracture ×2.';
      else if (r.phase === 'wave' && r.mana >= Math.min(...g.abilities.map((a) => a.cost))) tut = '⑤ Kills charge <b>Cataclysms</b> (bottom). Press <kbd>Z</kbd> and click the horde to rain meteors.';
    }
    this.show('tutorial', !!tut);
    this.set('tutorial', tut ? `<div class="panel" style="padding:8px 14px;font-size:14px;max-width:560px">${tut}</div>` : '');

    this.set('help', `<span class="hk">? Keys</span><span class="keys"><kbd>LMB</kbd> place/select · <kbd>LMB drag</kbd>/<kbd>WASD</kbd> pan · <kbd>RMB drag</kbd> orbit &amp; tilt · <kbd>Q E</kbd> rotate · <kbd>Wheel</kbd> zoom to cursor · <kbd>1-6</kbd> blueprints · <kbd>F</kbd> forge · <kbd>G</kbd> golem · <kbd>B</kbd> palisade · <kbd>M</kbd> militia · <kbd>K</kbd> smelter · <kbd>Space</kbd> pause</span>`);
    this.renderModal();
  }

  // =================================================================== modals
  private renderModal() {
    const g = this.game, st = this.state;
    let html = '';
    if (st.screen === 'menu') html = this.menuHTML();
    else if (st.screen === 'codex') html = this.codexHTML();
    else if (st.screen === 'foundry') html = this.foundryHTML();
    else if (st.screen === 'settings') html = this.settingsHTML();
    else if (st.screen === 'help') html = this.helpHTML();
    else if (g.run?.phase === 'draft' && g.run.draft) html = this.draftHTML();
    else if (g.run?.phase === 'victory' || g.run?.phase === 'defeat') html = this.endHTML();
    else if (st.forge?.open) html = this.forgeHTML();
    this.set('modal', html ? `<div class="modal" id="${st.forge?.open && !html.includes('data-screen') ? 'forge' : 'm'}">${html}</div>` : '');
  }

  private menuHTML() {
    const g = this.game, m = g.meta;
    const daily = dailySeed();
    return `<div data-screen id="menu" style="position:absolute;inset:0;display:grid;place-items:center"><div>
      <div class="logo">CATACLYSM<br>FOUNDRY</div>
      <div class="sub">Forge unhinged magic. Hold the Foundry Heart against the horde.</div>
      <div class="col">
        ${g.hasSave() ? '<button class="btn primary" data-act="continue">Continue Run</button>' : ''}
        <button class="btn ${g.hasSave() ? '' : 'primary'}" data-act="newrun">New Run</button>
        ${m.ascension > 0 ? `<div class="asc-row" title="${esc(ASCENSIONS.slice(0, m.asc).map((a, i) => `A${i + 1} ${a.name}: ${a.blurb}`).join('\n') || 'No Ascension modifiers')}">
          <button class="btn small" data-act="asc" data-arg="-1">−</button>
          <span>Ascension <b>${m.asc}</b>${m.asc ? ` · ${esc(ASCENSIONS[m.asc - 1].name)}` : ''} <small>(×${(1 + 0.2 * m.asc).toFixed(1)} essence)</small></span>
          <button class="btn small" data-act="asc" data-arg="1">+</button></div>` : ''}
        <button class="btn" data-act="daily">☀ Daily Rite <small style="color:var(--txt2)">${daily.key}${m.daily[daily.key] ? ` · best ${m.daily[daily.key] > TOTAL_WAVES ? 'WON' : 'wave ' + m.daily[daily.key]}` : ''}</small></button>
        <button class="btn" data-act="screen" data-arg="foundry">The Foundry <small style="color:var(--rune)">(${m.essence} ✧)</small></button>
        <button class="btn" data-act="screen" data-arg="codex">Codex</button>
        <button class="btn" data-act="screen" data-arg="help">How to Play</button>
        <button class="btn" data-act="screen" data-arg="settings">Settings</button>
      </div>
      <div class="foot">Runs ${m.runs} · Wins ${m.wins} · Best wave ${m.bestWave} · Lifetime kills ${m.totalKills.toLocaleString()} · Evolutions ${m.evolutions.length}/${EVOLUTIONS.length}</div>
    </div></div>`;
  }

  private helpHTML() {
    return `<div class="panel" data-screen style="width:760px"><button class="btn small close" data-act="screen" data-arg="menu">✕</button>
      <h1>How to Play</h1>
      <p class="lore">You are the last engineer of the Cataclysm Foundry. Three roads, one Heart, and a horde that grows by the thousand.</p>
      <ul style="line-height:1.6">
        <li><b>Blueprints</b> (left) are tower recipes. Pick one and click open ground to build. Higher ground = more range (+3%/m).</li>
        <li><b>Arcane Forge (F)</b>: combine a <b>Delivery</b> (gatling, siege orb, beam, tesla, pulse, mines, familiars, meteor), an <b>Element</b>, <b>Modifiers</b> (split, chain, orbit, return, vortex…) and a <b>Trigger</b> that fires a <b>Bonus Cast</b>. Nothing is balanced. Break the game.</li>
        <li>Certain combinations are <b>Evolutions</b> (e.g. Stormgun, Cluster Sun, Event Horizon, Lighthouse of Ruin) that gain +25% damage and a codex entry.</li>
        <li>Towers are <b>alive</b>: they level up from kills. <b>Overclock</b> doubles fire rate but heat builds until they explode. <b>Graft</b> fuses two towers into a dual-element hybrid. <b>Mutate</b> for chaos.</li>
        <li>Between waves you <b>draft</b> new runes, relics, gold or integrity. The horde <b>adapts</b>: if one element deals over 40% of your damage it gains resistance to it.</li>
        <li><b>Destruction:</b> big blasts crack the stone bridges. A collapsed span drops everything on it into the abyss (double gold) and the horde piles up at the edge until the golems rebuild it.</li>
        <li><b>Last Stand</b>: once per run, when the Heart first falls to 35%, it erupts — blasting and stunning every foe near the gate and frenzying all towers (+60% fire rate) for 15s.</li>
        <li><b>Smelters (K)</b>: build on open ground; each pours gold after every wave (more each wave). Max 4.</li>
        <li><b>Militia (M)</b>: click a road to post three spearmen who hold the line and return after falling.</li>
        <li><b>Palisades (B)</b>: click a road to throw up a spiked wall. The horde must batter through it while your towers fire. Walls mend between waves; each one costs more.</li>
        <li><b>Harvest</b> elite champions for <b>Cores</b> and socket two into any tower. At levels 3/6/9 towers <b>specialise</b>.</li>
        <li><b>Greed</b> summons extra enemies for more gold. <b>Call early</b> for bonus gold. Kills charge <b>Cataclysms</b> (Z X C V): Meteor Storm, Collapse, Tempest, Absolute Zero.</li>
        <li>Gravity throws enemies; throw them into the <b>chasm</b> for double gold. Frozen enemies <b>shatter</b>. Venom <b>spreads</b>. Fire <b>catches</b>.</li>
        <li>Survive 21 waves over three acts (Barrows → Frostbitten Wastes → Infernal Rift) and the Abyssal Warlords. Then go endless.</li>
      </ul></div>`;
  }

  private settingsHTML() {
    const s = this.game.meta.settings;
    return `<div class="panel" data-screen style="width:480px"><button class="btn small close" data-act="screen" data-arg="menu">✕</button>
      <h1>Settings</h1>
      <div class="btnrow" style="margin-top:14px">Graphics: ${['low', 'high', 'ultra'].map((q) => `<button class="btn small ${s.quality === q ? 'on' : ''}" data-act="quality" data-arg="${q}">${q}</button>`).join('')}</div>
      <div class="btnrow">Screen shake: <button class="btn small ${s.shake ? 'on' : ''}" data-act="toggle" data-arg="shake">${s.shake ? 'On' : 'Off'}</button></div>
      <div class="btnrow">Damage numbers: <button class="btn small ${s.numbers ? 'on' : ''}" data-act="toggle" data-arg="numbers">${s.numbers ? 'On' : 'Off'}</button></div>
      <div class="btnrow">Volume: ${[0, 0.3, 0.6, 1].map((v) => `<button class="btn small ${s.volume === v ? 'on' : ''}" data-act="volume" data-arg="${v}">${Math.round(v * 100)}%</button>`).join('')}</div>
      <div class="btnrow">Music: ${[0, 0.3, 0.6, 1].map((v) => `<button class="btn small ${s.music === v ? 'on' : ''}" data-act="music" data-arg="${v}">${Math.round(v * 100)}%</button>`).join('')}</div>
      <div class="btnrow">Interface size: ${[0.85, 1, 1.15, 1.3].map((v) => `<button class="btn small ${s.uiScale === v ? 'on' : ''}" data-act="uiscale" data-arg="${v}">${Math.round(v * 100)}%</button>`).join('')}</div>
      <p style="color:var(--txt2);font-size:14px">Graphics changes apply on reload.</p>
      <div class="btnrow"><button class="btn danger small" data-act="wipe">Erase all progress</button></div></div>`;
  }

  private foundryHTML() {
    const g = this.game, m = g.meta;
    const items = ALL_PART_IDS.map((k) => {
      const p = partInfo(k)!;
      const owned = m.unlocked.includes(k);
      const cost = metaCost(k);
      return `<div class="rune r${p.rarity} ${owned ? 'sel' : ''}" data-act="${owned ? '' : 'meta'}" data-arg="${k}" data-tip="part:${k}">
        <span class="g">${p.icon}</span><span>${esc(p.name)}<br><small style="color:var(--txt2)">${CAT_LABEL[partCategory(k)]}</small></span>
        <span class="c">${owned ? '✓' : `${cost} ✧`}</span></div>`;
    }).join('');
    return `<div class="panel" data-screen style="width:900px"><button class="btn small close" data-act="screen" data-arg="menu">✕</button>
      <h1>The Foundry</h1>
      <p class="lore" style="text-align:center">Spend Essence (✧ ${m.essence}) to make runes available at the start of every run. Essence is earned every run, win or lose.</p>
      <div class="meta-grid">${items}</div></div>`;
  }

  private codexHTML() {
    const g = this.game, m = g.meta, tab = this.state.codexTab;
    let body = '';
    if (tab === 'evolutions') body = EVOLUTIONS.map((e) => { const k = m.evolutions.includes(e.id); return `<div class="codex-item ${k ? '' : 'unknown'}"><b>${k ? esc(e.name) : '??? Undiscovered'}</b><br>${k ? esc(e.blurb) : '<span class="lore">Combine the right runes to reveal this evolution.</span>'}</div>`; }).join('');
    if (tab === 'enemies') body = ENEMY_TYPES.map((e) => `<div class="codex-item"><b>${esc(e.name)}</b> <small>${e.hp} hp · ${e.speed} m/s · armour ${e.armor}${e.flying ? ' · flying' : ''}${e.burrows ? ' · burrows' : ''}</small><br>${esc(e.blurb)}<br><small style="color:var(--txt2)">${Object.entries(e.resist).map(([k, v]) => `${k} ${Math.round((v ?? 0) * 100)}%`).join(', ') || 'no resistances'}</small></div>`).join('')
      + `<div class="codex-item"><b>Elite affixes</b><br>${Object.values(AFFIX_NAMES).join(' · ')}</div>`;
    if (tab === 'relics') body = RELICS.map((r) => `<div class="codex-item"><b>${r.icon} ${esc(r.name)}</b><br>${esc(r.blurb)}</div>`).join('');
    if (tab === 'runes') body = ALL_PART_IDS.map((k) => { const p = partInfo(k)!; return `<div class="codex-item"><b>${p.icon} ${esc(p.name)}</b> <small>${CAT_LABEL[partCategory(k)]} · <i class="coin"></i>${p.cost}</small><br>${esc(p.blurb)}</div>`; }).join('');
    if (tab === 'achievements') {
      const all = ['Thousand Cuts', 'Ten Thousand Graves', 'Mind the Gap', 'Brittle Bones', 'Recursion Depth Exceeded', 'Overkill', 'Horde Compression', 'Mad Engineer', 'Cataclysm Averted'];
      body = all.map((a) => `<div class="codex-item ${m.achievements.includes(a) ? '' : 'unknown'}"><b>${m.achievements.includes(a) ? '★' : '☆'} ${a}</b></div>`).join('');
    }
    return `<div class="panel" data-screen style="width:860px"><button class="btn small close" data-act="screen" data-arg="menu">✕</button>
      <h1>Codex</h1>
      <div class="tabs">${(['evolutions', 'enemies', 'relics', 'runes', 'achievements'] as const).map((t) => `<button class="btn small ${tab === t ? 'on' : ''}" data-act="codextab" data-arg="${t}">${t}</button>`).join('')}</div>
      <div class="codex-grid" style="max-height:62vh;overflow:auto">${body}</div></div>`;
  }

  private draftHTML() {
    const g = this.game, r = g.run;
    const cards = r.draft!.map((c, i) => {
      let icon = '?', name = '', blurb = '', kind = '', rar = 0, color = 'var(--bone)';
      if (c.kind === 'part') { const p = partInfo(c.id)!; icon = p.icon; name = p.name; blurb = p.blurb; kind = `NEW RUNE · ${CAT_LABEL[partCategory(c.id)]}`; rar = p.rarity; if (partCategory(c.id) === 'element') color = ELC[c.id.split(':')[1] as ElementId]; }
      if (c.kind === 'relic') { const p = RELIC_BY_ID[c.id]; icon = p.icon; name = p.name; blurb = p.blurb; kind = 'RELIC'; rar = p.rarity; color = 'var(--gold-hi)'; }
      if (c.kind === 'gold') { icon = '<i class="coin big"></i>'; name = `${c.amount} Gold`; blurb = 'A war chest looted from the dead.'; kind = 'TREASURE'; color = 'var(--goldel)'; }
      if (c.kind === 'integrity') { icon = '♥'; name = 'Heart Mortar'; blurb = `Repair the Foundry Heart: +${c.amount} integrity and +10 max.`; kind = 'REPAIR'; color = '#ff6a5a'; }
      if (c.kind === 'event') { const e = EVENTS[c.id]; icon = e.icon; name = e.name; blurb = e.blurb; kind = 'CROSSROADS'; rar = 2; color = e.color; }
      if (c.kind === 'road') { const e = ROADS[c.id]; icon = e.icon; name = e.name; blurb = e.blurb; kind = 'THE ROAD AHEAD'; rar = 3; color = e.color; }
      if (c.kind === 'ability') { icon = '✦'; name = 'Cataclysm Charge'; blurb = `+${c.amount} charge for your Cataclysm spells.`; kind = 'POWER'; color = 'var(--rune)'; }
      let hint = '';
      if (c.kind === 'part') {
        const pid = c.id.split(':')[1];
        const evos = EVOLUTIONS.filter((e) => { const src = e.match.toString(); return src.includes(`'${pid}'`) || src.includes(`"${pid}"`); }).slice(0, 2);
        if (evos.length) hint = `<div class="evo-hint">✦ Path to ${evos.map((e) => `<b>${g.meta.evolutions.includes(e.id) ? esc(e.name) : '???'}</b>`).join(' / ')}</div>`;
        const cost = partInfo(c.id)?.cost;
        if (cost) hint += `<div class="card-cost"><i class="coin"></i>${cost} per use</div>`;
      }
      const RAR = ['Common', 'Rare', 'Epic', 'Legendary'];
      return `<div class="card r${rar}" data-act="draft" data-arg="${i}"><div class="kind">${kind}</div><div class="big" style="color:${color}">${icon}</div><h3>${esc(name)}</h3><p>${esc(blurb)}</p>${hint}<div class="rar rar${rar}">${c.kind === 'part' || c.kind === 'relic' ? RAR[rar] : c.kind === 'event' ? 'Bargain' : c.kind === 'road' ? 'Oath' : 'Boon'}</div><div class="keyhint">${i + 1}</div></div>`;
    }).join('');
    if (r.draft?.[0]?.kind === 'road') return `<div class="panel" data-screen style="width:820px"><h1>The Road to Act ${r.wave / 7 + 1}</h1>
      <p class="lore" style="text-align:center">The land breaks. Three roads lead on, and each binds you to an oath for the whole act.</p>
      <div class="cards">${cards}</div></div>`;
    return `<div class="panel" data-screen style="width:820px"><h1>Spoils of Wave ${r.wave}</h1>
      <p class="lore" style="text-align:center">Choose one. ${r.adapted ? `<span style="color:#ff8a7a">The horde has adapted to ${r.adapted}.</span>` : ''}</p>
      <div class="cards">${cards}</div>
      <div class="btnrow" style="justify-content:center"><button class="btn ${g.world.gold < g.rerollCost() ? 'disabled' : ''}" data-act="reroll">↻ Reroll (<i class="coin"></i>${g.rerollCost()})</button><button class="btn" data-act="skipdraft">Scrap for gold</button></div></div>`;
  }

  private endHTML() {
    const g = this.game, r = g.run, s = g.world.stats;
    const win = r.phase === 'victory';
    return `<div class="panel" data-screen style="width:620px"><h1>${win ? 'Cataclysm Averted' : 'The Heart Has Fallen'}</h1>
      <p class="lore" style="text-align:center">${win ? 'The Warlords are ash. The Foundry endures… for now.' : `The horde broke through on wave ${r.wave}.`}</p>
      <div class="endstats">
        <span>Waves survived</span><span>${r.wave}</span>
        <span>Enemies slain</span><span>${s.kills.toLocaleString()}</span>
        <span>Most alive at once</span><span>${s.maxOnScreen.toLocaleString()}</span>
        <span>Damage dealt</span><span>${fmt(s.damage)}</span>
        <span>Biggest hit</span><span>${fmt(s.biggestHit)}</span>
        <span>Flung into the abyss</span><span>${s.fellToDeath.toLocaleString()}</span>
        <span>Shatters</span><span>${s.shatters.toLocaleString()}</span>
        <span>Trigger casts</span><span>${s.triggers.toLocaleString()}</span>
        <span>Combo kills</span><span>${s.combos.toLocaleString()}</span>
        <span>Bridges collapsed</span><span>${g.world.stats2.bridgesBroken}</span>
        <span>Relics</span><span>${r.relics.length}</span>
        <span>Essence earned</span><span>✧ ${r.essence}</span>
      </div>
      ${this.analyticsHTML()}
      <div class="btnrow" style="justify-content:center">${win ? '<button class="btn primary" data-act="endless">Continue: Endless</button>' : ''}<button class="btn primary" data-act="newrun">New Run</button><button class="btn" data-act="retry">↻ Retry Seed</button><button class="btn" data-act="tomenu">Main Menu</button></div></div>`;
  }

  private analyticsHTML() {
    const g = this.game, w = g.world, s = w.stats, r = g.run;
    const towers = [...w.towers].sort((a, b) => b.damageDealt - a.damageDealt).slice(0, 5);
    const top = towers[0]?.damageDealt || 1;
    const tRows = towers.map((t, i) => `<div class="an-row"><span>${i === 0 ? '👑 ' : ''}${esc(t.evolution ?? describeRecipe(t.recipe).split('·')[0])} <small>L${t.level}${t.specs?.length ? ' · ' + t.specs.map((x) => SPEC_BY_ID[x]?.icon).join('') : ''}</small></span>
      <div class="an-bar"><div style="width:${(t.damageDealt / top) * 100}%;background:${ELC[t.recipe.element]}"></div></div><b>${fmt(t.damageDealt)}</b></div>`).join('');
    const total = ALL_ELEMENTS.reduce((a, e) => a + s.damageByElement[e], 0) || 1;
    const els = ALL_ELEMENTS.filter((e) => s.damageByElement[e] > 0).map((e) => `<div title="${e} ${Math.round((s.damageByElement[e] / total) * 100)}%" style="flex:${s.damageByElement[e]};background:${ELC[e]}"></div>`).join('');
    return `<div class="analytics"><h3>Champions of the Foundry</h3>${tRows || '<i>No towers stood.</i>'}
      <h3>Damage by element</h3><div class="el-strip">${els}</div>
      <div class="an-meta">Seed ${r.seed} · ${esc(LAYOUT_NAMES[layoutIndex(r.seed)])}${r.ascension ? ` · Ascension ${r.ascension}` : ''}${r.daily ? ` · Daily Rite ${r.daily}` : ''} · Gold earned ${fmt(s.goldEarned)}</div></div>`;
  }

  // ------------------------------------------------------------------ forge
  openForge(target: NonNullable<UIState['forge']>['target']) {
    const g = this.game;
    const base = target.kind === 'blueprint' ? g.run.blueprints[target.index] : g.world.towerById(target.id)!.recipe;
    this.state.forge = { open: true, recipe: { ...base, mods: [...base.mods] }, target };
    this.render();
  }

  private forgeHTML() {
    const g = this.game, f = this.state.forge!, r = f.recipe;
    const un = g.run.unlocked;
    const slots = g.compile(r).slots + (f.target.kind === 'tower' ? 0 : 0);
    const chip = (cat: PartCat, id: string, sel: boolean, extra = '') => {
      const p = partInfo(partKey(cat, id))!;
      const locked = !un.has(partKey(cat, id));
      const col = cat === 'element' ? ELC[id as ElementId] : 'var(--bone)';
      return `<div class="rune r${p.rarity} ${sel ? 'sel' : ''} ${locked ? 'locked' : ''}" data-act="${locked ? '' : 'pick'}" data-arg="${cat}:${id}" data-tip="part:${cat}:${id}">
        <span class="g" style="color:${col}">${p.icon}</span><span>${esc(p.name)}</span><span class="c">${p.cost ? '<i class="coin"></i>' + p.cost : ''}</span>${extra}</div>`;
    };
    const modCount = (m: ModId) => r.mods.filter((x) => x === m).length;
    const payIdx = payloadIndices(r);
    const stats = g.compile(r);
    const evo = evolutionOf(r);
    const cost = recipeCost(r);
    const tgt = f.target.kind === 'blueprint' ? `Blueprint ${f.target.index + 1}` : 'Reforge tower';
    const reforgeCost = f.target.kind === 'tower' ? Math.max(0, cost - recipeCost(g.world.towerById(f.target.id)!.recipe)) + 15 : 0;
    return `<div class="panel"><button class="btn small close" data-act="forge-close">✕</button>
      <h1>⚒ The Arcane Forge</h1>
      <div style="text-align:center;color:var(--txt2)">${tgt} · click runes to assemble · modifiers stack · right-click a slot to remove</div>
      <div class="forge-grid">
        <div class="forge-col"><h3>I · Delivery</h3><div class="runes">${ALL_DELIVERIES.map((d) => chip('delivery', d, r.delivery === d)).join('')}</div></div>
        <div class="forge-col"><h3>II · Element</h3><div class="runes">${ALL_ELEMENTS.map((e) => chip('element', e, r.element === e)).join('')}</div>
          ${r.element2 ? `<div class="recipe-line">Grafted: <b style="color:${ELC[r.element2]}">${esc(ELEMENTS[r.element2].name)}</b></div>` : ''}</div>
        <div class="forge-col"><h3>III · Modifiers (${r.mods.length}/${slots})</h3>
          <div class="slots">${Array.from({ length: Math.max(slots, r.mods.length) }, (_, i) => {
            const m = r.mods[i];
            if (!m) return '<div class="slot"></div>';
            const pay = payIdx.includes(i);
            const div = i > 0 && r.mods[i - 1] === 'split' && r.mods.indexOf('split') === i - 1 ? '<div class="slot-div" title="Modifiers after the first Split ride in the payload: they only empower the fragments, at +25% strength">⇣</div>' : '';
            return `${div}<div class="slot full ${pay ? 'payload' : ''} ${i >= slots ? 'over' : ''}" data-act="unmod" data-arg="${i}" title="${esc(MODS[m].name)}${pay ? ' (payload: fragments only, +25%)' : ''} — click to remove">${MODS[m].icon}${i > 0 ? `<span class="mv" data-act="modleft" data-arg="${i}" title="Move earlier">‹</span>` : ''}</div>`;
          }).join('')}</div>
          ${r.mods.includes('split') ? `<div class="payload-note">Order matters: modifiers after <b>Fracture</b> form the <b style="color:#ffb36a">payload</b> carried by the fragments (+25%). ${payIdx.length ? `Payload: ${payIdx.map((k) => MODS[r.mods[k]].name).join(', ')}.` : 'Move a modifier after Fracture to arm the fragments.'}</div>` : ''}
          <div class="runes">${ALL_MODS.map((m) => chip('mod', m, modCount(m) > 0, modCount(m) > 1 ? `<span class="n">x${modCount(m)}</span>` : '')).join('')}</div></div>
        <div class="forge-col"><h3>IV · Trigger</h3><div class="runes">${ALL_WHEN.map((w) => chip('when', w, r.when === w)).join('')}</div>
          <h3 style="margin-top:10px">Bonus Cast</h3><div class="runes">${ALL_WHAT.map((w) => chip('what', w, r.what === w && r.when !== 'none')).join('')}</div></div>
      </div>
      <div class="forge-summary">
        <div>
          ${evo ? `<div class="evo">✦ Evolution: ${esc(evo.name)}</div><div class="lore">${esc(evo.blurb)} (+25% damage)</div>` : '<div class="lore">No evolution… yet. Keep experimenting.</div>'}
          <div class="desc" style="margin-top:8px">${esc(describeRecipe(r))}</div>
          <div class="recipe-line">${esc(DELIVERIES[r.delivery].blurb)}</div>
          <div class="recipe-line" style="color:${ELC[r.element]}">${esc(ELEMENTS[r.element].blurb)}</div>
        </div>
        <div>
          <div class="statgrid">
            <span>Damage</span><span>${fmt(stats.damage)}</span><span>Rate</span><span>${stats.rate.toFixed(2)}/s</span>
            <span>Range</span><span>${stats.range.toFixed(1)}m</span><span>Projectiles</span><span>${stats.projectiles}</span>
            <span>Area</span><span>${stats.aoe ? stats.aoe.toFixed(1) + 'm' : '—'}</span><span>Pierce / Bounce</span><span>${stats.pierce} / ${stats.bounce}</span>
            <span>Chain</span><span>${stats.chain}</span><span>Split</span><span>${stats.split ? `${stats.split}×, depth ${stats.splitDepth}` : '—'}</span>
            <span>Crit</span><span>${Math.round(stats.crit * 100)}% ×${stats.critMult}</span><span>Paper DPS</span><span style="color:var(--gold-hi)">${fmt(stats.dps)}</span>
          </div>
          <div class="btnrow">
            <button class="btn" data-act="forge-random">🎲 Randomize</button>
            <button class="btn" data-act="forge-clear">Clear mods</button>
            <button class="btn primary" data-act="forge-save">${f.target.kind === 'tower' ? `Reforge (<i class="coin"></i>${reforgeCost})` : `Save blueprint (build <i class="coin"></i>${cost})`}</button>
          </div>
        </div>
      </div></div>`;
  }

  // =================================================================== input
  private onClick(e: MouseEvent) {
    const el = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
    if (!el) return;
    const act = el.dataset.act!, arg = el.dataset.arg ?? '';
    const g = this.game, st = this.state;
    e.stopPropagation();
    switch (act) {
      case 'newrun': st.screen = 'game'; this.onStart?.({}); break;
      case 'retry': st.screen = 'game'; this.onStart?.({ seed: g.run.seed, daily: g.run.daily ?? undefined }); break;
      case 'daily': { const d = dailySeed(); st.screen = 'game'; this.onStart?.({ seed: d.seed, daily: d.key }); break; }
      case 'asc': g.meta.asc = Math.max(0, Math.min(g.meta.ascension, MAX_ASCENSION, g.meta.asc + Number(arg))); break;
      case 'continue': st.screen = 'game'; this.onStart?.({ continue: true }); break;
      case 'tomenu': case 'menu': st.screen = 'menu'; this.onMenu?.(); break;
      case 'screen': st.screen = arg as UIState['screen']; break;
      case 'codextab': st.codexTab = arg as UIState['codexTab']; break;
      case 'meta': g.buyMetaUnlock(arg, metaCost(arg)); break;
      case 'quality': g.meta.settings.quality = arg; this.saveSettings(); break;
      case 'toggle': (g.meta.settings as unknown as Record<string, boolean>)[arg] = !(g.meta.settings as unknown as Record<string, boolean>)[arg]; this.saveSettings(); break;
      case 'volume': g.meta.settings.volume = Number(arg); this.saveSettings(); break;
      case 'music': g.meta.settings.music = Number(arg); this.saveSettings(); break;
      case 'uiscale': g.meta.settings.uiScale = Number(arg); this.applyScale(); this.saveSettings(); break;
      case 'wipe': if (confirm('Erase all Cataclysm Foundry progress?')) { localStorage.clear(); location.reload(); } break;
      case 'pause': g.paused = !g.paused; break;
      case 'speed': g.speed = Number(arg); g.paused = false; break;
      case 'bp': st.placing = st.placing === Number(arg) ? null : Number(arg); st.selected = null; st.arming = null; break;
      case 'forge-bp': this.openForge({ kind: 'blueprint', index: Number(arg) || 0 }); break;
      case 'core': if (this.state.selected != null) g.socketCore(this.state.selected, arg!); break;
      case 'smelter': st.arming = st.arming === 'smelter' ? null : 'smelter'; st.placing = null; st.selected = null; break;
      case 'post': st.arming = st.arming === 'post' ? null : 'post'; st.placing = null; st.selected = null; break;
      case 'barricade': st.arming = st.arming === 'barricade' ? null : 'barricade'; st.placing = null; st.selected = null; break;
      case 'hshatter': g.world.heroShatter(); break;
      case 'hhold': g.world.heroHold(); break;
      case 'hero': st.arming = st.arming === 'hero' ? null : 'hero'; st.placing = null; st.selected = null; break;
      case 'spec': if (this.state.selected != null) g.chooseSpec(this.state.selected, arg!); break;
      case 'start': g.startWave(); this.banner(g.run.plan.boss ? g.run.plan.label : `Wave ${g.run.wave}`, g.run.plan.boss ? 'BOSS' : `${g.run.plan.total.toLocaleString()} enemies`); break;
      case 'early': g.callEarly(); break;
      case 'greed': g.setGreed(g.run.greed + Number(arg)); break;
      case 'ability': st.arming = st.arming === arg ? null : arg; st.placing = null; break;
      case 'level': if (st.selected !== null) g.buyLevel(st.selected); break;
      case 'overclock': if (st.selected !== null) g.toggleOverclock(st.selected); break;
      case 'target': if (st.selected !== null) g.cycleTarget(st.selected); break;
      case 'reforge': if (st.selected !== null) this.openForge({ kind: 'tower', id: st.selected }); break;
      case 'graft': st.grafting = st.grafting === st.selected ? null : st.selected; break;
      case 'mutate': if (st.selected !== null) g.mutate(st.selected); break;
      case 'sell': if (st.selected !== null) { g.sellTower(st.selected); st.selected = null; } break;
      case 'draft': g.chooseDraft(Number(arg)); break;
      case 'reroll': g.reroll(); break;
      case 'skipdraft': g.skipDraft(); break;
      case 'endless': g.continueEndless(); break;
      case 'forge-close': st.forge = null; break;
      case 'pick': {
        const f = st.forge!;
        const [cat, id] = arg.split(':') as [PartCat, string];
        if (cat === 'delivery') f.recipe.delivery = id as Recipe['delivery'];
        if (cat === 'element') f.recipe.element = id as ElementId;
        if (cat === 'when') f.recipe.when = id as Recipe['when'];
        if (cat === 'what') { f.recipe.what = id as Recipe['what']; if (f.recipe.when === 'none') f.recipe.when = 'kill'; }
        if (cat === 'mod') {
          const slots = g.compile(f.recipe).slots;
          if (f.recipe.mods.length < slots) f.recipe.mods.push(id as ModId);
          else g.toast('All modifier slots are full — click a slot to remove one', 'bad');
        }
        break;
      }
      case 'unmod': st.forge!.recipe.mods.splice(Number(arg), 1); break;
      case 'modleft': { const ms = st.forge!.recipe.mods, k = Number(arg); if (k > 0) [ms[k - 1], ms[k]] = [ms[k], ms[k - 1]]; break; }
      case 'forge-clear': st.forge!.recipe.mods = []; break;
      case 'forge-random': {
        const rnd = mulberry32((Math.random() * 1e9) | 0);
        const nr = randomRecipe(rnd, g.run.unlocked, g.compile(st.forge!.recipe).slots);
        st.forge!.recipe = { ...nr, element2: st.forge!.recipe.element2 };
        break;
      }
      case 'forge-save': {
        const f = st.forge!;
        if (f.target.kind === 'blueprint') { g.run.blueprints[f.target.index] = { ...f.recipe, mods: [...f.recipe.mods], element2: undefined }; st.placing = f.target.index; st.forge = null; g.autosave(); }
        else if (g.reforge(f.target.id, f.recipe)) st.forge = null;
        break;
      }
    }
    this.render();
  }

  /** interface size setting: scales every HUD panel and modal */
  applyScale() {
    const z = this.game.meta.settings.uiScale ?? 1;
    const st = this.root.style as CSSStyleDeclaration & { zoom: string };
    st.zoom = String(z);
    // keep the zoomed layer exactly screen-sized
    st.width = `${100 / z}vw`; st.height = `${100 / z}vh`;
    st.setProperty('--vh', `${window.innerHeight / 100 / z}px`); // vh-based panel heights stay screen-relative under zoom
  }

  private saveSettings() {
    try { localStorage.setItem('cataclysm-foundry-meta-v1', JSON.stringify(this.game.meta)); } catch { /* */ }
  }

  private onHover(e: MouseEvent) {
    const el = (e.target as HTMLElement).closest('[data-tip]') as HTMLElement | null;
    const tip = this.els.tip;
    if (!el) { tip.classList.add('hidden'); return; }
    const [kind, ...rest] = el.dataset.tip!.split(':');
    const id = rest.join(':');
    let html = '';
    if (kind === 'part') { const p = partInfo(id); if (p) html = `<b style="font-family:Cinzel;color:var(--gold-hi)">${p.icon} ${esc(p.name)}</b><br>${esc(p.blurb)}`; }
    if (kind === 'relic') { const p = RELIC_BY_ID[id]; html = `<b style="font-family:Cinzel;color:var(--gold-hi)">${p.icon} ${esc(p.name)}</b><br>${esc(p.blurb)}`; }
    if (kind === 'ab') { const a = this.game.abilities.find((x) => x.id === id)!; html = `<b style="font-family:Cinzel;color:var(--rune)">${a.icon} ${esc(a.name)} (${a.key})</b><br>${esc(a.blurb)}<br><small>Costs ${a.cost} charge. Click, then click the battlefield.</small>`; }
    if (kind === 'bp') { const b = this.game.run.blueprints[Number(id)]; const s = this.game.compile(b); html = `<b style="font-family:Cinzel;color:var(--gold-hi)">${esc(describeRecipe(b))}</b><br>DPS ≈ ${fmt(s.dps)} · range ${s.range.toFixed(0)}m<br><small>Click to place · double-click blueprint in forge to edit</small>`; }
    if (!html) { tip.classList.add('hidden'); return; }
    tip.innerHTML = html;
    tip.classList.remove('hidden');
    tip.style.left = Math.min(innerWidth - 320, e.clientX + 16) + 'px';
    tip.style.top = Math.min(innerHeight - 120, e.clientY + 12) + 'px';
  }
}
