import { reloadTo } from '../build';
import { drop, takeGraft, takeMove, takePower, takeRoute, takeTower, tidy, holding, type Hand, type Outcome } from '../game/hand';
import { type PowerId } from '../game/powers';
import { nextSpec } from '../game/markers';
import { CONSOLE, handLine, powerVals } from './powerbar';
import { barTip, barTipHTML } from './bartips';
import { QUALITIES, type QualityId } from '../perf/governor';
import type { Tower } from '../sim/types';
// DOM UI: HUD, Arcane Forge, drafts, tower panel, menus, codex, meta unlocks.
// Rendering is string-based with delegated click handlers (data-act / data-arg).
import { goalPlaqueHTML } from './goals';
import { cardFitHTML, cardPrice, markedTowers, surchargeLine, pickerHTML, runeAct, runeState, satchelCount, satchelHTML, socketRowHTML, trayHTML } from './runes';
import { toastsHTML, noticeChipsHTML, keystoneModalHTML, metaTipHTML, chronicleHTML, menuLoadoutHTML, foundryHTML, recapHTML, META_CODEX_TABS, codexBodyHTML, handleMetaAct, metaState } from './meta';
import { SPEC_BY_ID, SPEC_LEVELS, pendingSpecTier, specsForTier } from '../sim/specs';
import { MAP_LAYOUTS, type Game } from '../game/game';
import {
  DELIVERIES, ELEMENTS, MODS, TRIGGER_WHEN, TRIGGER_WHAT, ALL_DELIVERIES, ALL_ELEMENTS, ALL_MODS, ALL_WHEN, ALL_WHAT, TARGET_MODES, ALL_TARGETS, defaultTarget, type TargetMode,
  type Recipe, type ElementId, type ModId,
} from '../sim/components';
import { recipeCost, describeRecipe, payloadIndices } from '../sim/recipe';
import { WordTips } from './gloss-tip';
import { gloss } from './glossary';
import { bestiaryHTML, showHomeland, PAUSE_KEY } from './inspector';
import { rewardCardsHTML, RewardFX, type RewardCard, type Tier } from './reward';
import { explain, callouts, netStats, partLine, partTag, inertReason, whenInertReason, KEYWORDS, ELEMENT_GUIDE, REACTIONS, type NetStats } from './forge-explain';
import { ENEMY_TYPES, ENEMY_INDEX, AFFIX_NAMES, type EnemyKind } from '../sim/enemies';
import { ASCENSIONS, MAX_ASCENSION, dailySeed, EVENTS, ROADS } from '../game/run';
import { LAYOUT_NAMES, roadName } from '../sim/map';
import { RELIC_BY_ID, RELICS, EVOLUTIONS, evolutionOf, partInfo, partKey, metaCost, ALL_PART_IDS, CAT_LABEL, randomRecipe, partCategory, type PartCat } from '../game/run';
import { TOTAL_WAVES, LANE_THEMES, laneResists, menaceMul, menaceCards, menaceReroll, answersTo } from '../sim/waves';
import { TRAITS, ELEMENT_WORD, TRAIT_BY_ID, TRAIT_BULWARK, CENSER_TRAIT, VERB } from '../sim/surface';
import { mulberry32 } from '../sim/rng';
import { routeHTML, lensStatsHTML, circuitHint } from './circuit';
import { ASSET_ROOT } from './assets';
import { airBadge, airIcon, airLine, airTag, airTableHTML, flyerLines, recipeAirLine } from './air';
import { JOBS, MOD_JOB, foePic, partTile, towerPic } from './art';
import { AIR_WORD, partAir, recipeAir } from '../sim/air';

const PART_PREFIX: Record<string, string> = { delivery: 'd', element: 'e', mod: 'm', when: 'w', what: 'x' };
/** A baked game-icons.net glyph (public/assets/ui/icons, styles in icons.css). */
export const icon = (name: string, cls = '') => `<i class="gi gi-${name}${cls ? ' ' + cls : ''}"></i>`;
/** Icon for a rune key such as 'delivery:bolt'. */
const partIcon = (key: string) => { const [c, id] = key.split(':'); return icon(`${PART_PREFIX[c]}-${id}`); };
/** signature paths have no glyph of their own: they wear their delivery's */
const specIcon = (id: string) => icon(SPEC_BY_ID[id]?.delivery ? `d-${SPEC_BY_ID[id].delivery}` : `s-${id}`);
const RAR_NAME = ['Common', 'Rare', 'Epic', 'Legendary'];
const KEY_HELP: [string, string][] = [['Click', 'Place or select'], ['Drag / W A S D', 'Move the view'], ['Right-drag / Q E', 'Turn and tilt'], ['Wheel', 'Zoom to the cursor'], ['1 to 6', 'Pick a tower'], ['F', 'Open the Forge'], ['P', 'Show or hide enemy routes'], ['Enter', 'Begin the wave'], ['Space', 'Pause'], ['G R H', 'Golem: move, shatter, hold'], ['B M K', 'Palisade, militia, smelter'], ['Z X C V', 'Cataclysms'], ['L', 'Route a gun to a Prism'], ['Tab', 'Look at the next elite']];
/** road and crossroads blurbs split into what you get (green) and what it costs (red) for the reward cards */
const ROAD_SPLIT: Record<string, [string, string]> = {
  ember: ['Every kill pays 40% more gold', 'Foes march 20% faster'],
  bones: ['Harvest their Cores: more Keystone finds', '3 champions join every wave'],
  forge: ['Levelling towers costs 35% less', 'Lose 15 integrity now'],
  hollow: ['Take 2 relics now', 'No spoils after waves (a little gold instead)'],
  blood: ['Cataclysms charge twice as fast', 'Foes have 25% more HP'],
};
const EVENT_SPLIT: Record<string, [string, string]> = {
  altar: ['Receive a random Epic or Legendary relic', 'Bleed 20 integrity into the altar'],
  bounty: ['Each champion drops a harvestable Core', 'Next wave brings 6 extra champions with rare affixes'],
  tithe: ['Every tower gains +1 level', 'Pay half your gold'],
  pact: ['Gain 100 Cataclysm charge; next wave pays +150% gold', 'Next wave: Greed +3 for free (more foes)'],
};
const AIM_WORDS: Record<TargetMode, string> = { first: 'Furthest along', last: 'Furthest back', strong: 'Most health', weak: 'Least health', elite: 'Bosses, champions', air: 'Flying foes', fast: 'Quickest foe', cluster: 'Thickest crowd', fortress: 'Nearest the Heart', afflicted: 'Most burns and hexes', carrier: 'Gear against you', close: 'Nearest the tower' };
/** relics are coloured by what they do: speed amber, damage red, gold yellow, and the elements their own */
const RELIC_COLOUR: Record<string, string> = { capitalism: '#ffc93c', midas: '#ffc93c', clockwork: '#ffa630', kinetic: '#ffa630', whetstone: '#e5483a', sunder: '#e5483a', bloodmoon: '#e5483a', glasscannon: '#e5483a', heartstone: '#ff6a7a', pyre: '#ff7a1e', chainreaction: '#ff7a1e', plague: '#8ce03c', overgrowth: '#8ce03c', shatterglass: '#7fd8ff', conductor: '#a8b8ff', horizon: '#8a5cff', leyline: '#35c4b0', eye: '#d05ad0', twinsouls: '#d05ad0', recursion: '#d05ad0' };
const JOB_COLOUR = { reach: '#5aa8ff', path: '#3fd6c4', area: '#ff8a3a', power: '#ff6a86' };
/** Toast text from the game carries Unicode glyphs; the skin shows a baked icon instead. */
const stripGlyph = (t: string) => t.replace(/^[^\p{L}\p{N}'"(]+/u, '');
const QUALITY_TEXT: Record<QualityId, string> = {
  auto: 'Keeps the frame rate steady: trims shadows, effects and shading, and resolution last, only while your computer needs it. Foes stay as clear as ever.',
  low: 'For older computers: lower resolution, few particles, simple shading.',
  medium: 'A little softer than High, with fewer particles.',
  high: 'The full picture.',
  ultra: 'Every shadow in every frame, and up to 4K. Needs a strong graphics card, and a restart of the game.',
};
const TOAST_ICON: Record<string, string> = { good: 'check', bad: 'warning', epic: 'evolution' };
const ELC: Record<ElementId, string> = { fire: '#ff7a1e', frost: '#7fd8ff', lightning: '#a8b8ff', gravity: '#b394ff', poison: '#8ce03c', arcane: '#c46bff', gold: '#ffc93c' };
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const fmt = (n: number) => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(1) + 'k' : Math.round(n).toLocaleString();
/** paper DPS; beams read start → fully ramped on one foe */
const dpsText = (s: { dps: number; rampMax: number }) => (s.rampMax > 1 ? `${fmt(s.dps)}→${fmt(s.dps * s.rampMax)}` : fmt(s.dps));

export type ForgeTab = 'delivery' | 'element' | 'mod' | 'trigger' | 'target';

export interface UIState extends Hand {
  forge: { open: boolean; recipe: Recipe; target: { kind: 'blueprint'; index: number } | { kind: 'tower'; id: number }; tab?: ForgeTab; preview?: string | null } | null;
  screen: 'menu' | 'game' | 'codex' | 'foundry' | 'settings' | 'help' | 'maps';
  codexTab: 'elements' | 'evolutions' | 'enemies' | 'relics' | 'runes' | 'achievements' | (typeof META_CODEX_TABS)[number];
}

export class UI {
  state: UIState = { placing: null, selected: null, arming: null, grafting: null, routing: null, moving: null, forge: null, screen: 'menu', codexTab: 'elements' };
  root: HTMLElement;
  private keysOpen = false;
  private slotOf: number | null = null;
  /** during a battle the war council folds to one line */
  private waveOpen = false;

  private specHTML(t: Tower) {
    const chosen = (t.specs ?? []).map((id) => SPEC_BY_ID[id]).filter(Boolean);
    const tier = pendingSpecTier(t.level, t.specs);
    const have = chosen.length ? `<div class="spec-have">${chosen.map((c) => `<span title="${esc(c.blurb)}">${specIcon(c.id)} ${esc(c.name)}</span>`).join('')}</div>` : '';
    if (tier < 0) {
      const next = SPEC_LEVELS[chosen.length];
      return have + (next ? `<div class="meta-line">Next specialisation at level ${next}</div>` : '');
    }
    return have + `<div class="spec-pick"><div class="spec-title">${icon('spec')} Choose a path</div>${specsForTier(tier, t.recipe.delivery).map((sp) =>
      `<button class="spec-card ${sp.delivery ? 'sig' : ''}" data-act="spec" data-arg="${sp.id}"><span class="sp-ico">${specIcon(sp.id)}</span><b>${esc(sp.name)}${sp.delivery ? ' <em>signature</em>' : ''}</b><small>${esc(sp.blurb)}</small></button>`).join('')}</div>`;
  }

  /** reward-screen juice: reveals, hover tilt, the pick, particles (ui/reward.ts) */
  fx: RewardFX;
  /** words that explain themselves: ui/glossary.ts marks them, ui/gloss-tip.ts shows them */
  private words: WordTips;
  private evoSeen = -1;
  private els: Record<string, HTMLElement> = {};
  private champions: { key: string; towers: Tower[] } = { key: '', towers: [] };
  private last: Record<string, string> = {};
  private game: Game;
  private bannerTimer = 0;
  onStart?: (opts: { continue?: boolean; seed?: number; daily?: string; layout?: number }) => void;
  onMenu?: () => void;

  constructor(game: Game, root: HTMLElement) {
    this.game = game;
    this.root = root;
    const ids = ['tutorial', 'topbar', 'adapt', 'blueprints', 'towerpanel', 'wavepanel', 'abilities', 'fit', 'satchel', 'toasts', 'goalnews', 'banner', 'bossbar', 'help', 'modal', 'tip'];
    // top-centre column: tutorial note, boss rail(s), notices and toasts stack in flow and never overlap
    const STACKED = ['tutorial', 'bossbar', 'adapt', 'toasts', 'goalnews'];
    const stack = document.createElement('div');
    stack.id = 'stack';
    root.appendChild(stack);
    for (const id of ids) {
      const el = document.createElement('div');
      el.id = id;
      if (['blueprints', 'towerpanel', 'fit', 'satchel'].includes(id)) el.className = 'panel';
      if (id === 'wavepanel') el.className = 'panel parch';
      if (id === 'tip') el.className = 'panel tip hidden';
      if (id === 'bossbar') el.className = 'hidden';
      (STACKED.includes(id) ? stack : root).appendChild(el);
      this.els[id] = el;
    }
    this.applyScale();
    window.addEventListener('resize', () => this.applyScale());
    root.addEventListener('click', (e) => this.onClick(e));
    root.addEventListener('keydown', (e) => { // Enter and Space press the focused control instead of starting the wave or pausing
      const n = e.target as HTMLElement;
      if ((e.key !== 'Enter' && e.key !== ' ') || !n.dataset.act || !n.matches(':focus-visible')) return;
      e.stopPropagation();
      if (n.tagName !== 'BUTTON') { e.preventDefault(); n.click(); }
    });
    root.addEventListener('mousemove', (e) => this.onHover(e));
    this.words = new WordTips(root, () => this.game);
    root.addEventListener('mouseleave', () => this.tipFor(null, 0, 0));
    root.addEventListener('focusin', (e) => { const n = (e.target as HTMLElement).closest<HTMLElement>('[data-tip^="bar:"]'); if (n?.matches(':focus-visible')) { const b = n.getBoundingClientRect(); this.tipFor(n, b.left, b.top, true); } });
    root.addEventListener('focusout', () => this.tipFor(null, 0, 0));
    this.fx = new RewardFX(root);
    this.fx.settings = () => game.meta.settings;
    game.on(() => this.render());
  }

  private set(id: string, html: string) {
    if (this.last[id] === html) return;
    this.last[id] = html;
    // keyboard: whatever can be clicked can be reached with Tab, and a redraw keeps the focus where it was
    const el = this.els[id], was = document.activeElement as HTMLElement | null, at = was && el.contains(was) && was.matches(':focus-visible') ? was.dataset : null;
    el.innerHTML = html;
    el.querySelectorAll<HTMLElement>('[data-act]:not(button):not([data-act=""])').forEach((n) => { n.tabIndex = 0; n.setAttribute('role', 'button'); });
    if (at?.act) el.querySelector<HTMLElement>(`[data-act="${at.act}"]${at.arg ? `[data-arg="${CSS.escape(at.arg)}"]` : ''}`)?.focus();
  }
  private show(id: string, on: boolean) { this.els[id].classList.toggle('hidden', !on); }

  /** Static skeleton + live values. `html` is only re-parsed when its structure changes; fast-moving numbers go
   *  through `vals` into elements marked data-v="name": key 'name' sets the text, 'name|--prop' a CSS variable. */
  private liveNodes: Record<string, { html: string; nodes: Record<string, HTMLElement>; vals: Record<string, string> }> = {};
  private setLive(id: string, html: string, vals: Record<string, string>) {
    this.set(id, html);
    let c = this.liveNodes[id];
    if (!c || c.html !== html) {
      const nodes: Record<string, HTMLElement> = {};
      this.els[id].querySelectorAll<HTMLElement>('[data-v]').forEach((n) => { nodes[n.dataset.v!] = n; });
      c = this.liveNodes[id] = { html, nodes, vals: {} };
    }
    for (const k in vals) {
      const v = vals[k];
      if (c.vals[k] === v) continue;
      c.vals[k] = v;
      const [name, prop] = k.split('|');
      const n = c.nodes[name];
      if (!n) continue;
      if (!prop) n.textContent = v; else if (prop === 'class') n.className = v; else if (prop.startsWith('--')) n.style.setProperty(prop, v); else n.setAttribute(prop, v);
    }
  }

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
    for (const id of ['topbar', 'adapt', 'blueprints', 'wavepanel', 'abilities', 'help', 'fit', 'satchel']) this.show(id, inGame && !(over && id !== 'topbar'));
    this.show('towerpanel', inGame && this.state.selected !== null && !!g.world.towerById(this.state.selected));
    if (!inGame) { this.show('bossbar', false); this.renderModal(); return; }
    const w = g.world, r = g.run;
    const fell = tidy(g, this.state, !!this.state.forge);
    this.tell(fell);
    if (this.state.selected !== this.slotOf) { this.slotOf = this.state.selected; runeState.slot = null; } // an open slot belongs to its tower

    // ---------------- top bar
    const lifeFrac = Math.max(0, w.lives) / w.maxLives;
    const label = over ? (r.phase === 'victory' ? 'Victorious' : 'Fallen') : r.phase === 'wave' ? (r.plan.label.startsWith('Wave') ? 'Under assault' : esc(r.plan.label)) : 'Next';
    this.setLive('topbar', `
      <div class="plaque foes" data-tip="bar:foes">${icon('skull')}<b data-v="foes"></b></div>
      <div id="wavebox"><div class="rod"></div><div class="cloth">
        <div class="wn">Wave ${r.phase === 'build' ? g.nextWaveNumber : r.wave}${r.endless ? '' : `<small> of ${TOTAL_WAVES}</small>`}</div>
        <div class="wl2">Act ${g.act > 3 ? '∞' : ['', 'I', 'II', 'III'][g.act]} · ${label}${r.road ? ` <span title="${esc(ROADS[r.road].name + ': ' + ROADS[r.road].blurb)}" style="color:${ROADS[r.road].color}">${icon('road-' + r.road)}</span>` : ''}</div></div></div>
      <div id="speed">
        <button class="tog ${g.paused ? 'on' : ''}" data-act="pause" data-tip="bar:pause" aria-label="Pause">${icon('pause')}</button>
        ${[0.5, 1, 2, 3].map((s) => `<button class="tog ${!g.paused && g.speed === s ? 'on' : ''}" data-act="speed" data-arg="${s}" data-tip="bar:speed${s}" aria-label="Speed ${s}×">${s === 0.5 ? '½' : s}×</button>`).join('')}
        <span class="pace" title="This computer can't fight the battle at the chosen speed. The picture stays smooth and the outcome is the same; it only takes longer.">⁠<b data-v="pace"></b></span>
      </div>`, { pace: !g.paused && g.clock.pace < 0.92 ? `running at ${(g.speed * g.clock.pace).toFixed(1)}×` : '', foes: fmt(w.aliveCount + w.spawnQueue.length) });
    void lifeFrac;

    const adapt = ALL_ELEMENTS.map((e, i) => w.adaptive[i] > 0.001 ? `<span class="chip" style="color:${ELC[e]}" title="${esc(TRAITS[e].name)}: ${esc(TRAITS[e].text)}">${icon('e-' + e)} ${esc(TRAITS[e].name)} foes</span>` : '').join('');
    const coreChip = noticeChipsHTML(g), rel = ''; // Keystones, Laws and relics fold into counters (ui/meta.ts)
    const specN = w.towers.reduce((a, t) => a + (pendingSpecTier(t.level, t.specs) >= 0 ? 1 : 0), 0);
    const specChip = specN ? `<span class="chip pulse remind" data-act="nextspec" data-tip="bar:spec" style="color:var(--gold-hi)">${icon('spec')} ${specN} tower${specN > 1 ? 's' : ''} can specialise</span>` : '';
    this.set('adapt', specChip + coreChip + adapt + rel);

    // ---------------- blueprints
    const bpVals: Record<string, string> = { gold: fmt(w.gold) }; // classes are live: a purse going up and down must not redraw a slot under a click
    const bps = r.blueprints.map((b, i) => {
      const cost = recipeCost(b);
      const sel = this.state.placing === i;
      const air = recipeAir(b);
      bpVals[`bp${i}|class`] = `bp sock f-${b.element} ${sel ? 'sel' : ''} ${w.gold < cost ? 'poor' : ''} ${evolutionOf(b) ? 'evo' : ''}`;
      return `<div class="bp sock f-${b.element}" data-v="bp${i}" data-act="bp" data-arg="${i}" data-tip="bar:tower${i}" aria-label="${esc(describeRecipe(b))}, ${cost} gold">
        ${towerPic(b)}<span class="key">${i + 1}</span><span class="el">${icon('e-' + b.element)}</span>${air.level === 'yes' ? '' : `<span class="noair">${airIcon(air.level)}</span>`}<span class="cost"><i class="coin"></i>${cost}</span></div>`;
    }).join('');
    this.setLive('blueprints', `<div class="purse" data-tip="bar:purse">${icon('gold')}<b data-v="gold"></b></div><div class="rack">${bps}</div>
      <button class="btn forge-go" data-act="forge-bp" data-arg="${this.state.placing ?? this.state.slot ?? 0}" data-tip="bar:forge">${icon('forge')} Forge <kbd>F</kbd></button>
      <button class="btn small bag ${runeState.satchel ? 'on' : ''}" data-act="satchel" data-tip="bar:runes">${icon('greed')} Runes ${satchelCount(g)} <kbd>I</kbd>${g.unseen.size ? `<em>${g.unseen.size} new</em>` : ''}</button>`, bpVals);

    // ---------------- runes: where a won one goes, and the satchel
    const free = this.state.forge === null && !holding(this.state);
    this.set('fit', free && !runeState.satchel && this.state.selected === null ? trayHTML(g) : '');
    this.set('satchel', free && runeState.satchel ? satchelHTML(g) : '');
    this.fits = free && this.state.screen === 'game' ? markedTowers(g) : null;

    // ---------------- tower panel
    if (this.state.selected !== null) {
      const t = w.towerById(this.state.selected);
      if (t) {
        const s = t.stats, air = recipeAir(t.recipe, s);
        const evo = t.evolution;
        const need = w.xpNeeded(t.level);
        const prism = t.recipe.delivery === 'prism', reach = w.effectiveRange(t), short = (e: ElementId) => ELEMENTS[e].name.split(' ')[0];
        // where each waiting path would take a bar: a tick in the path's own colour
        const tier = pendingSpecTier(t.level, t.specs), paths = tier < 0 ? [] : specsForTier(tier, t.recipe.delivery).map((sp) => { const c = structuredClone(s); sp.apply(c); return c; });
        const bar = (label: string, colour: string, of: (x: typeof s) => number, frac: (v: number) => number, value: string) => {
          const at = (v: number) => Math.max(0.02, Math.min(1, frac(v))).toFixed(3), v0 = of(s);
          return `<span>${label}</span><i style="--v:${at(v0)};--bc:${colour}">${paths.map((c, k) => Math.abs(of(c) / v0 - 1) > 0.005 ? `<u class="p${k}" style="--v:${at(of(c))}"></u>` : '').join('')}</i><b>${value}</b>`;
        };
        const act = (id: string, ico: string, name: string, foot: string, tip: string, on = false, off = false) => `<button class="tp-act ${on ? 'on' : ''} ${off ? 'disabled' : ''}" data-act="${id}" title="${esc(tip)}">${icon(ico)}<b>${esc(name)}</b><small>${foot}</small></button>`;
        const heat = s.spinup && (t.vent ?? 0) > 0 ? 100 : Math.max(t.heat, s.spinup ? t.spinHeat ?? 0 : 0), coin = (n: number) => `<i class="coin"></i>${n}`;
        const xpRow = `<span>Level up</span><i style="--v:${t.level >= 10 ? 1 : Math.min(1, t.xp / need).toFixed(2)};--bc:#8f9cff" title="Experience to the next level"></i><b>${t.level >= 10 ? 'top' : `${Math.floor(t.xp)}/${need}`}</b>`;
        const bad = (ico: string, text: string) => `<div class="tp-warn">${icon(ico)} ${text}</div>`;
        this.set('towerpanel', `<h2>${esc(short(t.recipe.element))}${t.recipe.element2 ? ` + ${esc(short(t.recipe.element2))}` : ''} ${esc(DELIVERIES[t.recipe.delivery].name)}</h2>
          ${evo ? `<div class="evo">${icon('evolution')} ${esc(evo)}</div>` : ''}
          <div class="tp-head"><span class="art f-${t.recipe.element}">${towerPic(t.recipe)}<span class="tp-lv" title="Level ${t.level}">${t.level}</span></span>
            ${prism ? `<div class="tp-grid">${lensStatsHTML(g, t)}</div>` : `<div class="tp-bars">
            ${bar('Damage', '#ff8a4a', (x) => x.damage, (v) => Math.log10(1 + v) / 3.5, fmt(s.damage))}
            ${bar('Speed', '#6fd6ff', (x) => x.rate, (v) => Math.sqrt(v / 25), `${s.rate.toFixed(s.rate < 10 ? 1 : 0)}/s`)}
            ${bar('Range', '#9bea72', (x) => x.range, (v) => (v * reach / s.range) / 45, `${reach.toFixed(0)} m`)}
            ${xpRow}<span>Heat</span><i class="${heat > 80 ? 'hot' : ''}" style="--v:${(heat / 100).toFixed(2)};--bc:#ff6a3a" title="At 100% it overheats and stops"></i><b>${Math.round(heat)}%</b></div>`}</div>
          ${prism ? `<div class="tp-bars" style="margin-top:5px">${xpRow}</div>` : ''}
          ${t.disabled > 0 ? bad('warning', `Overheated: silent for ${t.disabled.toFixed(0)}s`) : s.spinup && (t.vent ?? 0) > 0 ? bad('warning', 'Venting: its barrels are cooling') : ''}
          ${t.wrecked ? bad('wrecked', 'Wrecked: silent until the golems rebuild it after this wave') : t.hp !== undefined && t.maxHp && t.hp < t.maxHp ? `<div class="tp-gauges"><div><span>Structure <b>${Math.ceil(t.hp)}/${t.maxHp}</b></span><div class="bar hpbar"><div style="width:${(t.hp / t.maxHp) * 100}%"></div></div></div></div>` : ''}
          ${t.blindT !== undefined && w.time - t.blindT < 1 ? bad('warning', `Holding fire: censer smoke hides foes beyond ${VERB.fogSight} m`) : t.murkT !== undefined && w.time - t.murkT < 1 ? bad('warning', 'Searching through censer smoke: fires much slower') : ''}
          ${socketRowHTML(g, t)}
          <div class="tp-body">${pickerHTML(g, t) ?? `
          ${this.specHTML(t)}
          <div class="tp-mods">${t.recipe.mods.map((m) => `<span title="${esc(MODS[m].blurb)}">${partTile('mod', m)} ${esc(MODS[m].name)}</span>`).join('')}${t.recipe.when !== 'none' ? `<span title="Cast for free, ${esc(TRIGGER_WHEN[t.recipe.when].name.toLowerCase())}">${partTile('what', t.recipe.what)} ${esc(TRIGGER_WHAT[t.recipe.what].name)} ${esc(TRIGGER_WHEN[t.recipe.when].name.toLowerCase())}</span>` : ''}</div>
          ${routeHTML(g, t, this.state.routing === t.id)}
          ${prism ? '' : `<div class="tp-facts"><span>Damage a second <b>${dpsText(s)}</b></span><span>Kills <b>${fmt(t.kills)}</b></span><span>Dealt <b>${fmt(t.damageDealt)}</b></span><span title="${esc(air.why)}">${airIcon(air.level)} <b>${AIR_WORD[air.level]}</b></span>${t.y > 1.5 ? `<span>High ground <b>+${Math.round((reach / s.range - 1) * 100)}% range</b></span>` : ''}</div>`}
          ${t.mutation ? `<div class="recipe-line"><b>${icon('mutation')} ${esc(t.mutation)}</b></div>` : ''}
          ${t.resonance ? `<div class="evo-hint" style="color:#d7bcff">${icon('resonance')} Resonating ×${t.resonance}: +${t.resonance * 20}% damage, +${t.resonance * 10}% fire rate</div>` : ''}
`}</div>
          <div class="tp-acts">${this.state.grafting === t.id ? '<div class="recipe-line"><b>Click another tower to fuse it into this one…</b></div>' : ''}
            <div class="row"><button class="btn primary ${w.gold < g.levelCost(t) || t.level >= 10 ? 'disabled' : ''}" data-act="level" title="Upgrade (U)">${t.level >= 10 ? 'Top level' : `Upgrade <i class="coin"></i>${g.levelCost(t)}`}</button>
            <button class="btn small sell" data-act="sell" title="Sell it for half of all the gold spent on it (Delete)">Sell ${coin(g.sellValue(t))}</button></div>
            <div class="row">${prism ? act('noop', 'overclock', 'Overclock', 'guns only', 'A Prism never fires, so it cannot overclock', false, true) : act('overclock', 'overclock', 'Overclock', t.overclock ? 'on' : '×2 speed', 'Double fire rate (O). Builds heat; at 100% it explodes.', t.overclock)}
            ${act('target', 'target', 'Aim', esc(TARGET_MODES[t.targetMode].name.split(' ').pop()!), `Shoots first at: ${TARGET_MODES[t.targetMode].name}. ${TARGET_MODES[t.targetMode].blurb} Click to change (T).`)}
            ${act('reforge', 'reforge', 'Reforge', 'new parts', 'Change its parts in the Forge (F)')}
            ${act('move', 'route', 'Move', coin(g.moveCost(t)), g.moveBlock(t) ?? 'Move it to another spot (N). It keeps its level, runes and kills.', this.state.moving === t.id, !!g.moveBlock(t))}
            ${act('graft', 'graft', 'Graft', coin(g.graftCost()), 'Fuse another tower into this one', this.state.grafting === t.id)}
            ${act('mutate', 'mutate', 'Mutate', t.mutation ? 'done' : coin(g.mutateCost()), 'Random extra modifier, +50% damage, and a strange quirk', false, !!t.mutation)}</div></div>`);
      }
    }

    // ---------------- wave panel
    const plan = r.plan;
    const counts = new Map<string, number>();
    for (const gr of plan.groups) counts.set(gr.kind, (counts.get(gr.kind) ?? 0) + gr.count);
    const foes = [...counts.entries()].map(([k, n]) => ({ k: k as EnemyKind, n, d: ENEMY_TYPES[ENEMY_INDEX[k as EnemyKind]] })).sort((a, b) => b.d.hp - a.d.hp) // worst first
      .map(({ k, n, d }) => `<span class="foe ${d.hp >= 1000 ? 'big' : ''}" title="${n.toLocaleString()} ${esc(d.name)}">${foePic(k)}<b>${n >= 1e4 ? fmt(n) : n.toLocaleString()}</b><small>${esc(d.name.split(' ').pop()!)}</small></span>`).join('');
    const hillLine = (path: number) => { // Corpse Strata: what lies on the road, and the torch
      const q = g.hillNews(path);
      return !q ? '' : `<small class="hill ${q.undead ? 'rise' : ''}">${icon('skull')} ${esc(q.text)}${r.phase === 'build' && w.strata.torches > 0 ? ` <button class="btn small" data-act="torch" data-arg="${path}" title="One torch a wave, for all roads. Burn this road now, or keep the torch and blow up one hill during the wave by clicking it.">Burn</button>` : ''}</small>`;
    };
    // what marches down which road: themed roads make the element of the towers beside them a decision
    const gearWarning = (l: (typeof plan.lanes)[number]) => {
      const { element: el, count } = l.equipped!, use = answersTo(plan, l, (e) => r.unlocked.has(partKey('element', e)) && !r.banned.includes(partKey('element', e)));
      return `<small class="gearwarn" title="${esc(`${TRAITS[el].name}: ${TRAITS[el].text}`)}">${icon(`e-${el}`)}<span>${count.toLocaleString()} in ${esc(TRAITS[el].name)}: <b>${ELEMENT_WORD[el]} barely hurts them.</b> ${use.length ? `Use ${use.map((e) => ELEMENT_WORD[e]).join(' or ')}.` : 'Draft another element.'}</span></small>`;
    };
    const most = Math.max(1, ...plan.lanes.map((l) => l.bodies)), FROM: Record<string, string> = { West: '◀', East: '▶', South: '▼' };
    const lanes = `<div class="lanes">${[...plan.lanes].sort((a, b) => (g.map.paths[a.path]?.spawn.x ?? 0) - (g.map.paths[b.path]?.spawn.x ?? 0)).map((l) => {
      const resists = laneResists(l), road = g.map.paths[l.path];
      const tip = `${l.main ? 'The main thrust. ' : ''}${l.theme ? `${l.name}: ${LANE_THEMES[l.theme].verb}` : 'A mixed host.'} ${l.bodies.toLocaleString()} foes on this road.${l.fliers ? ` ${l.fliers.toLocaleString()} of them fly straight for the gate, along the winged arc.` : ''}`;
      return `<div class="lane ${l.theme ? 'themed' : ''} ${l.main ? 'main' : ''}" data-road="${l.path}" title="${esc(tip)}"><b><i>${road ? FROM[roadName(road)] ?? '' : ''}</i>${road ? roadName(road) : ''}</b><span class="host"><i style="width:${Math.max(3, (l.bodies / most) * 100).toFixed(0)}%"></i></span><span class="cnt">${l.bodies.toLocaleString()}</span>${resists.length ? `<em title="They shrug off ${resists.join(' and ')}">${resists.map((e) => `<i>${icon(`e-${e}`)}</i>`).join('')}</em>` : ''}${l.theme ? `<small class="theme">${esc(l.headline)}</small>` : ''}${l.equipped ? gearWarning(l) : ''}${l.bulwarks
        ? `<small title="${esc(TRAIT_BY_ID[TRAIT_BULWARK]!.text)}">${icon('shield')} ${l.bulwarks.toLocaleString()} shield-bearers: blasts from the front die on them</small>` : ''}${l.censers
        ? `<small title="${esc(CENSER_TRAIT.text)}">${icon('warning')} ${l.censers.toLocaleString()} censer-bearers: towers further than 8 m cannot see into their smoke</small>` : ''}${hillLine(l.path)}</div>`;
    }).join('')}${flyerLines(g, plan)}</div>`;
    const inWave = r.phase === 'wave';
    this.show('wavepanel', this.state.selected === null && !over);
    const waveName = (n: number) => `Wave ${n}${plan.label.startsWith('Wave') ? '' : `: ${esc(plan.label)}`}`;
    this.setLive('wavepanel', inWave ? `
      <button class="wp-tab" data-act="wavetab" data-tip="bar:wavetab"><b>Wave ${r.wave}</b><span><span data-v="queue"></span> to come</span><i class="v">${this.waveOpen ? '▼' : '▲'}</i></button>
      ${this.waveOpen ? `<div class="foes-list">${foes}</div>${lanes}` : ''}
      ${w.spawnQueue.length ? '' : `<button class="btn primary" data-act="early" data-tip="bar:early">${icon('early')} Call next wave</button>`}`
      : `
      <div class="wp-head"><h3>Next: ${waveName(g.nextWaveNumber)}</h3><span>${plan.total.toLocaleString()} foes${plan.elites ? ` · ${plan.elites} elite` : ''}</span></div>
      <div class="foes-list">${foes}</div>
      ${lanes}
      ${r.menace > 0 ? `<div class="menace" title="Clearing a wave without a leak raises Menace; it falls only when a wave costs a fifth of the Heart. The extra heavies wear gear against the element the horde fears most.">${icon('skull')}<span><b>Menace ${r.menace}</b>: ${menaceMul(r.menace).toFixed(1)}× ogres and champions. Pays ${r.menace} Essence${menaceCards(r.menace) ? ', a 4th draft card' : ''}${menaceReroll(r.menace) ? ', a free reroll' : ''}.</span></div>` : ''}
      <div class="greed">Greed<span class="step"><button class="btn small" data-act="greed" data-arg="-1" data-tip="bar:less" aria-label="Less greed">−</button><b>${r.greed}</b><button class="btn small" data-act="greed" data-arg="1" data-tip="bar:more" aria-label="More greed">+</button></span><small>${r.greed ? `+${r.greed * 25}% foes<br>+${r.greed * 50}% gold` : 'More foes, more gold'}</small></div>
      <button class="btn primary" data-act="start" data-tip="bar:start">${icon('begin')} Begin wave</button>`, { queue: fmt(w.spawnQueue.length) });

    // ---------------- abilities
    {
      const vals: Record<string, string> = {};
      const mana = Math.floor(r.mana), manaMax = Math.max(...g.abilities.map((a) => a.cost));
      powerVals(g, this.state, vals);
      const lives = Math.max(0, Math.ceil(w.lives)), lf = Math.max(0, w.lives) / w.maxLives;
      vals['heartorb|--f'] = lf.toFixed(3); vals['heartorb|class'] = `orb heart ${lf < 0.35 ? 'low' : ''}`; vals['lives|class'] = lives >= 1000 ? 'long' : ''; vals.lives = lives >= 1e4 ? `${(lives / 1e3).toFixed(lives >= 1e5 ? 0 : 1)}k` : String(lives);
      vals['manaorb|--f'] = Math.min(1, mana / manaMax).toFixed(3); vals.mana = String(mana);
      this.setLive('abilities', `<div id="handline" data-v="handline" role="status"></div>
        <div class="orb heart" data-v="heartorb" data-tip="bar:heart" tabindex="0"><i class="well"></i><i class="liq"></i><i class="glass"></i><i class="housing"></i><b data-v="lives"></b><small>Heart</small></div>
        ${CONSOLE}
        <div class="orb mana" data-v="manaorb" data-tip="bar:mana" tabindex="0"><i class="well"></i><i class="liq"></i><i class="glass"></i><i class="housing"></i>${g.abilities.map((a) => `<i class="notch" style="--n:${(a.cost / manaMax).toFixed(3)}"></i>`).join('')}<b data-v="mana"></b><small>Mana</small></div>`, vals);
      const line = handLine(g, this.state, this.refusal, (i) => this.towerName(i));
      const at = this.liveNodes.abilities.nodes.handline;
      if (at.dataset.h !== line) { at.dataset.h = line; at.innerHTML = line; }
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
    if (shown.length) this.setLive('bossbar', shown.map(({ i }, k) => `<div class="nm">${esc(ENEMY_TYPES[w.eType[i]].name)}${w.eShield[i] > 0 ? icon('shield') : ''} <small class="phase">${['', '· ENRAGED', '· LAST STAND'][w.ePhase[i]]}</small></div><div class="bar"><div data-v="b${k}" style="width:calc(var(--hp) * 100%)"></div><i class="tick" style="left:66%"></i><i class="tick" style="left:33%"></i></div>`).join('')
      + (bosses.length > shown.length ? `<div class="more">+${bosses.length - shown.length} more</div>` : ''),
      Object.fromEntries(shown.map(({ i }, k) => [`b${k}|--hp`, (w.eHp[i] / w.eMaxHp[i]).toFixed(4)])));

    // ---------------- toasts: tiered, merged and rate-limited by game/notify.ts
    this.set('goalnews', goalPlaqueHTML(g, performance.now()));
    this.set('toasts', toastsHTML(g, performance.now()));

    // ---------------- contextual tutorial (first runs only)
    let tut = '';
    if (g.meta.runs <= 2 && r.wave <= 3) {
      if (!w.towers.length) tut = 'I. Pick a <b>tower</b> on the left (or press <kbd>1</kbd>) and click open ground beside a road. High ground gives more range.';
      else if (r.phase === 'build' && r.wave === 0) tut = 'II. Build a couple more, then press <b>Begin Wave</b> (<kbd>Enter</kbd>). The arrows show the way they will come: <kbd>P</kbd> hides them.';
      else if (r.phase === 'wave' && r.wave === 1) tut = 'III. Click a tower to inspect it. Towers level up from kills. <b>Overclock</b> doubles fire rate until it explodes.';
      else if (r.phase === 'build' && r.wave >= 1) tut = 'IV. Open the <b>Arcane Forge</b> (<kbd>F</kbd>) to design your own towers: delivery + element + modifiers + trigger. Try Cannon + Fire + Fracture ×2.';
      else if (r.phase === 'wave' && r.mana >= Math.min(...g.abilities.map((a) => a.cost))) tut = 'V. Kills charge <b>Cataclysms</b> (bottom). Press <kbd>Z</kbd> and click the horde to rain meteors.';
    }
    if (this.state.routing !== null) tut = ''; // the label at the cursor does the talking
    else if (!g.taughtRoutes()) tut = circuitHint(g, this.state.placing !== null ? r.blueprints[this.state.placing] : null) || tut;
    this.show('tutorial', !!tut);
    this.set('tutorial', tut ? `<div class="parch">${tut}</div>` : '');

    this.set('help', `<button class="tog ${this.keysOpen ? 'on' : ''}" data-act="keys" data-tip="bar:keys" aria-label="Keys">${icon('help')}</button>${chronicleHTML(g)}<button class="tog" data-act="menu" data-tip="bar:menu" aria-label="Menu">${icon('menu')}</button>${this.keysOpen ? `<div class="pop slab"><dl class="keys">${KEY_HELP.map(([k, t]) => `<dt><kbd>${k}</kbd></dt><dd>${t}</dd>`).join('')}</dl></div>` : ''}`);
    this.renderModal();
    const at = this.tipEl; // a price or a cooldown moves on while its explanation is open
    if (at?.dataset.tip?.startsWith('bar:') && !this.els.tip.classList.contains('hidden')) { const t = at.isConnected ? barTip(g, at.dataset.tip.slice(4)) : null, h = t ? barTipHTML(t) : ''; if (!h) this.tipFor(null, 0, 0); else if (h !== this.last.tip) this.els.tip.innerHTML = this.last.tip = h; }
  }

  // =================================================================== modals
  private renderModal() {
    const g = this.game, st = this.state;
    let html = '';
    if (st.screen === 'menu') html = this.menuHTML();
    else if (st.screen === 'codex') html = this.codexHTML();
    else if (st.screen === 'foundry') html = foundryHTML(g);
    else if (st.screen === 'settings') html = this.settingsHTML();
    else if (st.screen === 'help') html = this.helpHTML();
    else if (st.screen === 'maps') html = this.mapsHTML();
    else if (g.run?.phase === 'draft' && g.run.draft) html = this.draftHTML();
    else if (g.run?.phase === 'victory' || g.run?.phase === 'defeat') html = this.endHTML();
    else if (g.run?.keystoneOffer && g.run.phase === 'build') html = keystoneModalHTML(g);
    else if (st.forge?.open) html = this.forgeHTML();
    this.set('modal', html ? `<div class="modal" id="${st.forge?.open && !html.includes('data-screen') ? 'forge' : 'm'}">${html}</div>` : '');
    // an evolution found for the first time gets its own moment over the battlefield
    const evos = g.meta.evolutions;
    if (this.evoSeen >= 0 && evos.length > this.evoSeen && st.screen === 'game') for (const id of evos.slice(this.evoSeen)) { const v = EVOLUTIONS.find((e) => e.id === id); if (v) this.fx.evolution(v.name, v.blurb); }
    this.evoSeen = evos.length;
    this.fx.scan();
    this.words.sync();
  }

  /** a newer release is out: its commit (build.ts) */
  newBuild: string | null = null;
  private menuHTML() {
    const g = this.game, m = g.meta;
    const daily = dailySeed();
    return `<div data-screen id="menu" style="position:absolute;inset:0;display:grid;place-items:center"><div>
      <div class="logo">Cataclysm<br>Foundry</div>
      <div class="sub">Forge unhinged magic. Hold the Foundry Heart against the horde.</div>
      <div class="panel ornate menu-plate"><div class="col">
        ${this.newBuild ? `<button class="btn" data-act="reload">New version, reload</button>` : ''}
        ${g.hasSave() ? `<button class="btn primary" data-act="continue">${icon('continue')} Continue Run</button>` : ''}
        <button class="btn ${g.hasSave() ? '' : 'primary'}" data-act="newrun">${icon('newrun')} New Run</button>
        ${menuLoadoutHTML(g)}
        ${m.ascension > 0 ? `<div class="asc-row" title="${esc(ASCENSIONS.slice(0, m.asc).map((a, i) => `A${i + 1} ${a.name}: ${a.blurb}`).join('\n') || 'No Ascension modifiers')}">
          <button class="btn small" data-act="asc" data-arg="-1">−</button>
          <span>Ascension <b>${m.asc}</b>${m.asc ? ` · ${esc(ASCENSIONS[m.asc - 1].name)}` : ''} <small>(×${(1 + 0.2 * m.asc).toFixed(1)} essence)</small></span>
          <button class="btn small" data-act="asc" data-arg="1">+</button></div>` : ''}
        <button class="btn" data-act="daily">${icon('daily')} Daily Rite <small>${daily.key}${m.daily[daily.key] ? ` · best ${m.daily[daily.key] > TOTAL_WAVES ? 'WON' : 'wave ' + m.daily[daily.key]}` : ''}</small></button>
        <button class="btn" data-act="screen" data-arg="foundry">${icon('foundry')} The Foundry <small style="color:var(--rune)">${m.essence} ${icon('essence')}</small></button>
        <button class="btn" data-act="screen" data-arg="codex">${icon('codex')} Codex</button>
        <button class="btn" data-act="screen" data-arg="help">${icon('help')} How to Play</button>
        <button class="btn" data-act="screen" data-arg="settings">${icon('settings')} Settings</button>
      </div></div>
      <div class="foot">Runs ${m.runs} · Wins ${m.wins} · Best wave ${m.bestWave} · Lifetime kills ${m.totalKills.toLocaleString()} · Evolutions ${m.evolutions.length}/${EVOLUTIONS.length} · <a href="./credits.txt" target="_blank" rel="noopener">Credits</a></div>
    </div></div>`;
  }

  /** run start: choose the battlefield (daily rites keep the seed's own layout) */
  private mapsHTML() {
    const card = (arg: string, img: string, name: string, blurb: string, roads: string) =>
      `<div class="mapcard" data-act="startmap" data-arg="${arg}" title="${esc(blurb)}"><div class="thumb">${img}</div><h3>${esc(name)}</h3><p>${esc(blurb)}</p><div class="roads">${roads}</div></div>`;
    const maps = MAP_LAYOUTS.map((m) => card(String(m.id), `<i class="mapimg" style="--map:image-set(url('${ASSET_ROOT}assets/ui/maps/map-${m.id}.webp') 1x, url('${ASSET_ROOT}assets/ui/maps/map-${m.id}@2x.webp') 2x)"></i>`,
      m.name, m.blurb, `${icon('militia')} ${m.roads} road${m.roads > 1 ? 's' : ''}`)).join('');
    const rnd = card('random', `<i class="mapimg random">${icon('dice')}</i>`, 'Random', 'The seed picks the battlefield.', `${icon('reroll')} any`);
    return `<div class="panel" data-screen style="width:1080px"><button class="btn small close" data-act="screen" data-arg="menu" title="Back (Esc)">${icon('close')}</button>
      <h1>Choose the Battlefield</h1>
      <p class="lore" style="text-align:center">Where will the Foundry make its stand? Curving roads, loops and crossings decide where your towers earn their keep.</p>
      <div class="mapgrid">${maps}${rnd}</div></div>`;
  }

  private helpHTML() {
    return `<div class="panel parch" data-screen style="width:780px"><button class="btn small close" data-act="screen" data-arg="menu" title="Back (Esc)">${icon('close')}</button>
      <h1>How to Play</h1>
      <p class="lore">You are the last engineer of the Cataclysm Foundry. Three roads, one Heart, and a horde that grows by the thousand.</p>
      <ul style="line-height:1.6">
        <li><b>Blueprints</b> (left) are tower recipes. Pick one and click open ground to build. Higher ground = more range (+3%/m).</li>
        <li><b>Arcane Forge (F)</b>: combine a <b>Delivery</b> (gatling, siege orb, beam, tesla, pulse, mines, familiars, meteor), an <b>Element</b>, <b>Modifiers</b> (split, chain, orbit, return, vortex…) and a <b>Trigger</b> that fires a <b>Bonus Cast</b>. Nothing is balanced. Break the game.</li>
        <li><b>Runes</b> you win are yours for the whole run: put each in as many towers as you like. Right after a win, click a marked tower. Later, click a slot on any tower, or open your satchel (<b>I</b>).</li>
        <li>Certain combinations are <b>Evolutions</b> (e.g. Stormgun, Cluster Sun, Event Horizon, Lighthouse of Ruin) that gain +25% damage and a codex entry.</li>
        <li><b>Prism Lens</b>: it never fires. Guns routed into it shoot at the crystal, and every shot leaves with the Prism's element, its modifiers and at least +20% damage, aimed by the Prism. <b>Drag from a gun to a Prism</b> (or select it and press <b>Route</b>). Prisms can feed other Prisms, up to four in a row.</li>
        <li>Towers are <b>alive</b>: they level up from kills. <b>Overclock</b> doubles fire rate but heat builds until they explode. <b>Graft</b> fuses two towers into a dual-element hybrid. <b>Mutate</b> for chaos.</li>
        <li>Between waves you <b>draft</b> new runes, relics, gold or integrity. The horde <b>adapts</b>: rely on one element and part of one road arrives geared against it. The wave preview names the gear; set a tower to target <b>Carriers</b>, or use another element there.</li>
        <li><b>Elements</b> change the battlefield, not just the damage: ${ALL_ELEMENTS.map((e) => `<b>${esc(ELEMENTS[e].name)}</b> ${esc(ELEMENT_GUIDE[e].does.charAt(0).toLowerCase() + ELEMENT_GUIDE[e].does.slice(1))}`).join('; ')}. See the Codex for where to build each.</li>
        <li><b>Destruction:</b> big blasts crack the stone bridges. A collapsed span drops everything on it into the abyss (double gold) and the horde piles up at the edge until the golems rebuild it.</li>
        <li><b>Last Stand</b>: once per run, when the Heart first falls to 35%, it erupts — blasting and stunning every foe near the gate and frenzying all towers (+60% fire rate) for 15s.</li>
        <li><b>Smelters (K)</b>: build on open ground; each pours gold after every wave (more each wave). Max 4.</li>
        <li><b>Militia (M)</b>: click a road to post three spearmen who hold the line and return after falling.</li>
        <li><b>Palisades (B)</b>: click a road to throw up a spiked wall. The horde must batter through it while your towers fire. Walls mend between waves; each one costs more.</li>
        <li>Elites and bosses sometimes drop a <b>Keystone</b> (about one a wave): choose one of three. <b>Sockets</b> reshape one tower (two per tower), <b>Laws</b> bind the whole run, and each has a price. At levels 3/6/9 towers <b>specialise</b>.</li>
        <li><b>Greed</b> summons extra enemies for more gold. <b>Call early</b> for bonus gold. Kills charge <b>Cataclysms</b> (Z X C V): Meteor Storm, Collapse, Tempest, Absolute Zero.</li>
        <li><b>Click a monster</b> to look it in the eye: what hurts it, what it shrugs off, who marches with it, and the way to its homeland. <b>Tab</b> walks through the elites.</li>
        <li><b>Flyers</b> (imps and wraiths) ignore the road and fly straight at the gate, along the winged arc shown between waves.${airTableHTML()}</li>
        <li>Throw foes into the <b>chasm</b> for double gold. A foe held up for too long turns <b>Furious</b> and cannot be stopped for ${VERB.furyTime}s.</li>
        <li>Survive 21 waves over three acts (Barrows → Frostbitten Wastes → Infernal Rift) and the Abyssal Warlords. Then go endless.</li>
      </ul></div>`;
  }

  private settingsHTML() {
    const s = this.game.meta.settings;
    return `<div class="panel" data-screen style="width:680px"><button class="btn small close" data-act="screen" data-arg="menu" title="Back (Esc)">${icon('close')}</button>
      <h1>Settings</h1>
      <div class="set-row" style="margin-top:14px">Graphics<div class="btnrow">${QUALITIES.map((q) => `<button class="btn small ${s.quality === q ? 'on' : ''}" data-act="quality" data-arg="${q}" title="${QUALITY_TEXT[q]}">${q}</button>`).join('')}</div></div>
      <div class="set-note">${QUALITY_TEXT[s.quality as QualityId] ?? ''}</div>
      <div class="set-row">Screen shake<div class="btnrow"><button class="btn small ${s.shake ? 'on' : ''}" data-act="toggle" data-arg="shake">${s.shake ? 'On' : 'Off'}</button></div></div>
      <div class="set-row">Damage numbers<div class="btnrow"><button class="btn small ${s.numbers ? 'on' : ''}" data-act="toggle" data-arg="numbers">${s.numbers ? 'On' : 'Off'}</button></div></div>
      <div class="set-row"><span title="Open a foe's page and the battle holds its breath">Pause while inspecting</span><div class="btnrow"><button class="btn small ${(s as unknown as Record<string, boolean>)[PAUSE_KEY] ? 'on' : ''}" data-act="toggle" data-arg="${PAUSE_KEY}">${(s as unknown as Record<string, boolean>)[PAUSE_KEY] ? 'On' : 'Off'}</button></div></div>
      <div class="set-row"><span title="Arrows along the roads the next wave takes. P shows or hides them at any time">Enemy routes</span><div class="btnrow">${([['build', 'While building'], ['always', 'Always'], ['off', 'Off']] as const).map(([v, t]) => `<button class="btn small ${(s.routes ?? 'build') === v ? 'on' : ''}" data-act="routes" data-arg="${v}">${t}</button>`).join('')}</div></div>
      <div class="set-row">Volume<div class="btnrow">${[0, 0.3, 0.6, 1].map((v) => `<button class="btn small ${s.volume === v ? 'on' : ''}" data-act="volume" data-arg="${v}">${Math.round(v * 100)}%</button>`).join('')}</div></div>
      <div class="set-row">Music<div class="btnrow">${[0, 0.3, 0.6, 1].map((v) => `<button class="btn small ${s.music === v ? 'on' : ''}" data-act="music" data-arg="${v}">${Math.round(v * 100)}%</button>`).join('')}</div></div>
      <div class="set-row">Interface size<div class="btnrow">${[0.85, 1, 1.15, 1.3].map((v) => `<button class="btn small ${s.uiScale === v ? 'on' : ''}" data-act="uiscale" data-arg="${v}">${Math.round(v * 100)}%</button>`).join('')}</div></div>
      
      <div class="btnrow"><button class="btn danger small" data-act="wipe">Erase all progress</button></div></div>`;
  }

  private codexHTML() {
    const g = this.game, m = g.meta, tab = this.state.codexTab;
    let body = '';
    if (tab === 'elements') body = elementsCodexHTML();
    if (tab === 'evolutions') body = EVOLUTIONS.map((e) => { const k = m.evolutions.includes(e.id); return `<div class="codex-item ${k ? '' : 'unknown'}"><b>${icon(k ? 'evolution' : 'lock')} ${k ? esc(e.name) : '??? Undiscovered'}</b><br>${k ? esc(e.blurb) : '<span class="lore">Combine the right runes to reveal this evolution.</span>'}</div>`; }).join('');
    if (tab === 'enemies') body = bestiaryHTML(g)
      + `<div class="codex-item"><b>Elite affixes</b><br>${Object.values(AFFIX_NAMES).join(' · ')}</div>`;
    if (tab === 'relics') body = RELICS.map((r) => `<div class="codex-item"><b>${icon('r-' + r.id)} ${esc(r.name)}</b><br>${esc(r.blurb)}</div>`).join('');
    if (tab === 'runes') body = ALL_PART_IDS.map((k) => { const p = partInfo(k)!; return `<div class="codex-item"><b>${partIcon(k)} ${esc(p.name)}</b> <small>${CAT_LABEL[partCategory(k)]}</small> ${airBadge(partAir(k.split(':')[0], k.split(':')[1]))}<br>${esc(p.blurb)}</div>`; }).join('');
    if (tab === 'achievements') {
      const all = ['Thousand Cuts', 'Ten Thousand Graves', 'Mind the Gap', 'Brittle Bones', 'Recursion Depth Exceeded', 'Overkill', 'Horde Compression', 'Mad Engineer', 'Cataclysm Averted'];
      body = all.map((a) => `<div class="codex-item ${m.achievements.includes(a) ? '' : 'unknown'}"><b>${icon('achievement')} ${a}</b></div>`).join('');
    }
    if ((META_CODEX_TABS as readonly string[]).includes(tab)) body = codexBodyHTML(g, tab);
    return `<div class="panel" data-screen style="width:860px"><button class="btn small close" data-act="screen" data-arg="menu" title="Back (Esc)">${icon('close')}</button>
      <h1>Codex</h1>
      <div class="tabs">${(['elements', 'evolutions', 'enemies', 'relics', 'runes', 'achievements', ...META_CODEX_TABS] as const).map((t) => `<button class="btn small ${tab === t ? 'on' : ''}" data-act="codextab" data-arg="${t}">${t}</button>`).join('')}</div>
      <div class="codex-grid" style="max-height:62vh;overflow:auto">${body}</div></div>`;
  }

  private draftHTML() {
    const g = this.game, r = g.run;
    const cards: RewardCard[] = r.draft!.map((c, i) => {
      const base = { act: 'draft', arg: i };
      if (c.kind === 'part') {
        const p = partInfo(c.id)!, [cat, id] = c.id.split(':');
        const pl = partLine(cat, id, r.blueprints[0]?.delivery);
        const pid = c.id.split(':')[1];
        const evos = EVOLUTIONS.filter((e) => { const src = e.match.toString(); return g.meta.evolutions.includes(e.id) && (src.includes(`'${pid}'`) || src.includes(`"${pid}"`)); }).slice(0, 2);
        const extra = evos.length ? `<div class="evo-hint">${icon('evolution')} Path to ${evos.map((e) => `<b>${esc(e.name)}</b>`).join(' / ')}</div>` : '';
        return { ...base, tier: p.rarity as Tier, type: `Rune · ${CAT_LABEL[partCategory(c.id)]}`, name: p.name, ico: cat === 'delivery' ? towerPic({ delivery: id, element: r.blueprints[0]?.element ?? 'fire' }) : partIcon(c.id), fly: '#blueprints',
          accent: cat === 'element' ? ELC[id as ElementId] : cat === 'mod' ? JOB_COLOUR[MOD_JOB[id as ModId]] : ELC[r.blueprints[0]?.element ?? 'fire'], gain: pl.line, price: cardPrice(g, c.id),
          chips: pl.kws.filter((k) => KEYWORDS[k]).slice(0, 3).map((k) => ({ label: KEYWORDS[k].name, tip: `kw:${k}` })), extra: cardFitHTML(g, c.id) + airTag(partAir(cat, id, r.blueprints[0])) + extra };
      }
      if (c.kind === 'relic') { const p = RELIC_BY_ID[c.id]; return { ...base, tier: p.rarity as Tier, type: 'Relic', scene: 'peaks', accent: RELIC_COLOUR[c.id], name: p.name, ico: icon('r-' + c.id), gain: p.blurb, fly: '#adapt' }; }
      if (c.kind === 'gold') return { ...base, tier: 0, type: 'Treasure', name: `${c.amount} Gold`, ico: icon('treasure'), accent: '#ffc93c', gain: `+${c.amount} gold now, looted from the dead`, rarity: 'Boon', fly: '#blueprints .purse' };
      if (c.kind === 'integrity') return { ...base, tier: 0, type: 'Repair', name: 'Heart Mortar', ico: icon('repair'), accent: '#ff6a5a', gain: `+${c.amount} integrity now and +10 max`, rarity: 'Boon', fly: '.orb.heart' };
      if (c.kind === 'ability') return { ...base, tier: 0, type: 'Power', name: 'Cataclysm Charge', ico: icon('power'), accent: '#5fe1ff', gain: `+${c.amount} charge for your Cataclysm spells`, rarity: 'Boon', fly: '.orb.mana' };
      if (c.kind === 'event') { const e = EVENTS[c.id], sp = EVENT_SPLIT[c.id]; return { ...base, tier: 2, type: 'Crossroads', scene: 'peaks', name: e.name, ico: icon('ev-' + c.id), accent: e.color, gain: sp?.[0] ?? e.blurb, price: sp?.[1], rarity: 'Bargain' }; }
      const e = ROADS[c.id], sp = ROAD_SPLIT[c.id];
      return { ...base, tier: 2, type: 'Oath for the whole act', scene: r.wave > 7 ? 'inferno' : 'frost', name: e.name, ico: icon('road-' + c.id), accent: e.color, gain: sp?.[0] ?? e.blurb, price: sp?.[1], rarity: 'Oath', fly: '#wavebox' };
    });
    const html = rewardCardsHTML(cards, `d${r.wave}:${r.draft!.map((c) => JSON.stringify(c)).join(',')}`);
    if (r.draft?.[0]?.kind === 'road') return `<div class="panel rw-panel" data-screen><h1>The Road to Act ${r.wave / 7 + 1}</h1>
      <p class="lore" style="text-align:center">The land breaks. Three roads lead on, and each binds you to an oath for the whole act.</p>
      ${html}</div>`;
    return `<div class="panel rw-panel" data-screen><h1>Spoils of Wave ${r.wave}</h1>
      <p class="lore" style="text-align:center">Choose one. ${r.adapted ? `<span style="color:#ff8a7a">The horde now wears gear against ${ELEMENT_WORD[r.adapted]}: a second element is the answer.</span>` : ''}</p>
      ${html}
      <div class="btnrow" style="justify-content:center"><button class="btn ${g.world.gold < g.rerollCost() ? 'disabled' : ''}" data-act="reroll">${icon('reroll')} Reroll <i class="coin"></i>${g.rerollCost()}</button><button class="btn" data-act="skipdraft">Take gold instead</button></div></div>`;
  }

  private endHTML() {
    const g = this.game, r = g.run, s = g.world.stats;
    const win = r.phase === 'victory';
    return `<div class="panel parch mt-end" data-screen data-recap="${r.seed}-${r.wave}-${r.phase}" style="width:1080px">${win ? '<i class="mt-crest"></i>' : ''}<h1 class="end-title ${win ? '' : 'fall'}">${win ? 'Cataclysm Averted' : 'The Foundry Falls'}</h1>
      <p class="lore" style="text-align:center">${win ? 'The Warlords are ash. The Foundry endures… for now.' : `The horde broke through on wave ${r.wave}.`}</p>
      <div class="mt-hero">
        <div>${icon('shield')}<b>${r.wave}</b><small>${r.wave === 1 ? 'Wave survived' : 'Waves survived'}</small></div>
        <div>${icon('skull')}<b data-count="${s.kills}">${s.kills.toLocaleString()}</b><small>Enemies slain</small></div>
        <div>${icon('swords')}<b>${fmt(s.damage)}</b><small>Damage dealt</small></div>
        <div>${icon('essence')}<b data-count="${r.essence}">${r.essence}</b><small>Essence earned</small></div>
      </div>
      <div class="mt-body"><div>
      <div class="endstats">
        <span>Biggest hit</span><span>${fmt(s.biggestHit)}</span>
        <span>Most alive at once</span><span>${s.maxOnScreen.toLocaleString()}</span>
        <span>Flung into the abyss</span><span>${s.fellToDeath.toLocaleString()}</span>
        <span>Shatters</span><span>${s.shatters.toLocaleString()}</span>
        <span>Trigger casts</span><span>${s.triggers.toLocaleString()}</span>
        <span>Combo kills</span><span>${s.combos.toLocaleString()}</span>
        <span>Bridges collapsed</span><span>${g.world.stats2.bridgesBroken}</span>
        <span>Relics</span><span>${r.relics.length}</span>
      </div>
      ${this.analyticsHTML()}</div>
      ${recapHTML(g)}</div>
      <div class="btnrow" style="justify-content:center">${win ? '<button class="btn primary" data-act="endless">Continue: Endless</button>' : ''}<button class="btn primary" data-act="newrun">New Run</button><button class="btn" data-act="retry">${icon('reroll')} Retry Seed</button><button class="btn" data-act="tomenu">Main Menu</button></div></div>`;
  }

  private analyticsHTML() {
    const g = this.game, w = g.world, s = w.stats, r = g.run;
    const key = `${r.seed}|${r.wave}|${w.towers.length}|${s.damage}`;
    if (this.champions.key !== key) this.champions = { key, towers: [...w.towers].sort((a, b) => b.damageDealt - a.damageDealt).slice(0, 5) };
    const towers = this.champions.towers;
    const top = towers[0]?.damageDealt || 1;
    const tRows = towers.map((t, i) => `<div class="an-row"><span>${i === 0 ? icon('crown') : ''}${esc(t.evolution ?? describeRecipe(t.recipe).split('·')[0])} <small>L${t.level}${t.specs?.length ? ' · ' + t.specs.map((x) => specIcon(x)).join('') : ''}</small></span>
      <div class="an-bar"><div style="width:${(t.damageDealt / top) * 100}%;background:${ELC[t.recipe.element]}"></div></div><b>${fmt(t.damageDealt)}</b></div>`).join('');
    const total = ALL_ELEMENTS.reduce((a, e) => a + s.damageByElement[e], 0) || 1;
    const els = ALL_ELEMENTS.filter((e) => s.damageByElement[e] > 0).map((e) => `<div title="${e} ${Math.round((s.damageByElement[e] / total) * 100)}%" style="flex:${s.damageByElement[e]};background:${ELC[e]}"></div>`).join('');
    return `<div class="analytics"><h3>Champions of the Foundry</h3>${tRows || '<i>No towers stood.</i>'}
      <h3>Damage by element</h3><div class="el-strip">${els}</div>
      <div class="an-meta">Seed ${r.seed} · ${esc(LAYOUT_NAMES[r.layout] ?? '')}${r.ascension ? ` · Ascension ${r.ascension}` : ''}${r.daily ? ` · Daily Rite ${r.daily}` : ''} · Gold earned ${fmt(s.goldEarned)}</div></div>`;
  }

  // ------------------------------------------------------------------ forge
  openForge(target: NonNullable<UIState['forge']>['target']) {
    const g = this.game;
    const base = target.kind === 'blueprint' ? g.run.blueprints[target.index] : g.world.towerById(target.id)!.recipe;
    this.state.forge = { open: true, recipe: { ...base, mods: [...base.mods] }, target, tab: 'mod', preview: null };
    this.render();
  }

  private forgeHTML() {
    const g = this.game, f = this.state.forge!, r = f.recipe;
    const un = g.run.unlocked;
    const compile = (x: Recipe) => g.compile(x);
    const stats = g.compile(r);
    const slots = stats.slots;
    const tab = f.tab ?? 'mod';
    const cost = recipeCost(r);
    const tgt = f.target.kind === 'blueprint' ? `Blueprint ${f.target.index + 1}` : 'Reforging a tower';
    const reforgeCost = f.target.kind === 'tower' ? Math.max(0, cost - recipeCost(g.world.towerById(f.target.id)!.recipe)) + 15 : 0;
    const payIdx = payloadIndices(r);
    const modCount = (m: ModId) => r.mods.filter((x) => x === m).length;

    // ---- the five steps a shot goes through; they are also the tabs
    const el = r.element, aim = r.target ?? defaultTarget(r.delivery);
    const stage = (t: ForgeTab, label: string, body: string, name: string) =>
      `<div class="fg-stage ${tab === t ? 'on' : ''}" data-act="forge-tab" data-arg="${t}"><div class="fg-lbl">${label}</div><div class="fg-sockets">${body}</div><div class="fg-name">${name}</div></div>`;
    const ring = (key: string, cls = '') => { const [c, id] = key.split(':'); return `<div class="ring ${cls}" data-tip="part:${key}">${partTile(c, id, el)}</div>`; };
    const modSlots = Array.from({ length: Math.max(slots, r.mods.length) }, (_, i) => {
      const m = r.mods[i];
      if (!m) return '<div class="ring s" title="Empty: pick a modifier below"><span class="hole">+</span></div>';
      const pay = payIdx.includes(i), dead = inertReason(r, m, stats);
      return `<div class="ring s full ${pay ? 'payload' : ''} ${dead ? 'dead' : ''} ${i >= slots ? 'over' : ''}" data-act="unmod" data-arg="${i}" data-prev="unmod:${i}" data-tip="slot:${i}">${partTile('mod', m)}${i > 0 ? `<span class="mv" data-act="modleft" data-arg="${i}" title="Move earlier">‹</span>` : ''}${dead ? `<span class="x">${icon('warning')}</span>` : ''}</div>`;
    }).join('');
    const pipe = `<div class="fg-bench">
      ${stage('delivery', 'Weapon', ring(`delivery:${r.delivery}`), esc(DELIVERIES[r.delivery].name))}
      ${stage('element', 'Element', ring(`element:${r.element}`) + (r.element2 ? `<div class="fg-graft" data-tip="part:element:${r.element2}">${icon('e-' + r.element2)}</div>` : ''), esc(ELEMENTS[r.element].name))}
      <div class="fg-tower">${towerPic(r)}</div>
      ${stage('mod', 'Modifiers', modSlots, `${r.mods.length} of ${slots}`)}
      ${stage('trigger', 'Bonus spell', r.when === 'none' ? ring('when:none') : ring(`when:${r.when}`, 's') + ring(`what:${r.what}`, 's'), r.when === 'none' ? 'None yet' : `${esc(TRIGGER_WHAT[r.what].name)} ${esc(TRIGGER_WHEN[r.when].name.toLowerCase())}`)}
      ${stage('target', 'Aim', `<div class="ring" title="${esc(TARGET_MODES[aim].blurb)}"><span class="art f-golem tm">${TARGET_MODES[aim].icon}</span></div>`, esc(TARGET_MODES[aim].name))}
    </div>`;

    // ---- the parts you own for the open step; what is still locked folds into one row of dark shapes
    // what it would add to this recipe now, never a list price: recipeCost alone knows the rules
    const extraCost = (cat: PartCat, id: string) => { const n = this.previewRecipe(r, `${cat}:${id}`); if (!n) return ''; const d = recipeCost(n) - cost; return d ? `<i class="coin"></i>${d > 0 ? '+' : '−'}${Math.abs(d)}` : ''; };
    const has = (cat: PartCat, id: string) => un.has(partKey(cat, id));
    const card = (cat: PartCat, id: string, sel: boolean, extra = '') => {
      const p = partInfo(partKey(cat, id))!, air = partAir(cat, id, r);
      const dead = cat === 'mod' ? inertReason({ ...r, mods: [...r.mods, id as ModId] }, id as ModId) : cat === 'when' ? whenInertReason({ ...r, when: id as Recipe['when'] }) : null;
      return `<div class="fg-card ${sel ? 'sel' : ''} ${dead ? 'dead' : ''}" data-act="pick" data-arg="${cat}:${id}" data-tip="part:${cat}:${id}" data-prev="${cat}:${id}">
        ${partTile(cat, id, el)}<span class="t"><b>${esc(p.name)}</b><small>${dead ? `${icon('warning')} No effect here` : `${esc(partTag(cat, id, r.delivery))}`}</small>${dead ? '' : `<span class="c">${extraCost(cat, id)}${air && air.level !== 'yes' ? ` ${airBadge(air)}` : ''}</span>`}</span>${extra}</div>`;
    };
    const find = (cat: PartCat, ids: readonly string[]) => {
      const no = ids.filter((id) => !has(cat, id));
      return no.length ? `<div class="fg-find">${icon('lock')} ${no.length} to find ${no.slice(0, 8).map((id) => `<span data-tip="part:${cat}:${id}">${partIcon(partKey(cat, id))}</span>`).join('')}${no.length > 8 ? `and ${no.length - 8} more` : ''}</div>` : '';
    };
    const own = <T extends string>(cat: PartCat, ids: readonly T[]) => ids.filter((id) => has(cat, id));
    let cards = '';
    const grid = (body: string, cls = '') => `<div class="fg-scroll"><div class="fg-cards ${cls}">${body}</div></div>`;
    if (tab === 'delivery') cards = grid(own('delivery', ALL_DELIVERIES).map((d) => card('delivery', d, r.delivery === d)).join(''), own('delivery', ALL_DELIVERIES).length > 6 ? 'c4 mid' : '') + find('delivery', ALL_DELIVERIES);
    if (tab === 'element') cards = grid(own('element', ALL_ELEMENTS).map((e) => card('element', e, r.element === e)).join(''), own('element', ALL_ELEMENTS).length > 6 ? 'c4 mid' : '') + find('element', ALL_ELEMENTS);
    if (tab === 'mod') { // in order of the job they do; the colour behind the icon says which
      const mine = own('mod', ALL_MODS);
      cards = grid(JOBS.map(([j]) => mine.filter((m) => MOD_JOB[m] === j).map((m) => card('mod', m, modCount(m) > 0, modCount(m) > 1 ? `<span class="n">×${modCount(m)}</span>` : '')).join('')).join(''), mine.length > 9 ? 'c4' : '') + find('mod', ALL_MODS);
    }
    if (tab === 'trigger') { // first when, then what
      const whens = own('when', ALL_WHEN).map((w) => card('when', w, r.when === w)), whats = own('what', ALL_WHAT).map((w) => card('what', w, r.what === w && r.when !== 'none'));
      cards = `<div class="fg-scroll"><div class="fg-cards c4">${whens.join('')}</div><div class="fg-hint" style="margin-top:8px">…cast this for free:</div><div class="fg-cards c4">${whats.join('')}</div></div>${find('what', ALL_WHAT) || find('when', ALL_WHEN)}`;
    }
    if (tab === 'target') cards = grid(ALL_TARGETS.map((m) => { const air = partAir('target', m); return `<div class="fg-card ${aim === m ? 'sel' : ''}" data-act="forge-target" data-arg="${m}" title="${esc(TARGET_MODES[m].blurb)}"><span class="art f-golem tm">${TARGET_MODES[m].icon}</span><span class="t"><b>${esc(TARGET_MODES[m].name)}</b><small>${AIM_WORDS[m]}${air && air.level !== 'yes' ? ` ${airBadge(air)}` : ''}</small></span></div>`; }).join(''), 'aim');
    const out = this.forgeOutHTML(r, f.preview ?? null, compile); // sets forgeBadge
    const hint = { delivery: 'How the tower attacks.', element: 'What every hit does to a foe.', mod: r.mods.includes('split') ? 'Whatever comes after Fracture powers its copies, so the order matters.' : surchargeLine(r) || 'Hover to preview, click to add.', trigger: 'When this happens…', target: 'Who it shoots first. Free, and you can change it later.' }[tab];

    return `<div class="panel"><button class="btn small close" data-act="forge-close" title="Close (F)" aria-label="Close">${icon('close')}</button>
      <div class="fg-head"><h1>${icon('forge')} The Arcane Forge</h1><span class="fg-target">${tgt}</span></div>
      ${pipe}
      <div class="fg-body"><div class="fg-pick"><div class="fg-hint">${this.forgeBadge || hint}</div>${cards}</div><div class="fg-out">${out}</div></div>
      <div class="btnrow forge-actions">
        <span class="fg-help">Click a seated modifier to take it out.</span>
        <button class="btn" data-act="forge-random">${icon('dice')} Randomize</button>
        <button class="btn" data-act="forge-clear">Clear modifiers</button>
        <span class="fg-cost">${f.target.kind === 'tower' ? 'Costs' : 'To build'} <i class="coin"></i><b>${f.target.kind === 'tower' ? reforgeCost : cost}</b></span>
        <button class="btn primary" data-act="forge-save">${f.target.kind === 'tower' ? 'Reforge' : 'Save blueprint'}</button>
      </div>
    </div>`;
  }

  private forgeBadge = '';
  /** the recipe a hovered rune or slot would produce, or null */
  private previewRecipe(r: Recipe, key: string | null): Recipe | null {
    if (!key) return null;
    const [cat, id] = key.split(':');
    const n: Recipe = { ...r, mods: [...r.mods] };
    if (cat === 'unmod') { n.mods.splice(Number(id), 1); return n; }
    if (cat === 'delivery') n.delivery = id as Recipe['delivery'];
    if (cat === 'element') n.element = id as ElementId;
    if (cat === 'when') n.when = id as Recipe['when'];
    if (cat === 'what') { n.what = id as Recipe['what']; if (n.when === 'none') n.when = 'kill'; }
    if (cat === 'mod') { if (n.mods.length >= this.game.compile(r).slots) return null; n.mods.push(id as ModId); }
    return n;
  }

  /** "What this tower does": sentence, resolution flow, net stats with before→after deltas, combos and warnings */
  private forgeOutHTML(r: Recipe, previewKey: string | null, compile: (x: Recipe) => ReturnType<Game['compile']>) {
    let pr = this.previewRecipe(r, previewKey);
    if (pr && JSON.stringify(pr) === JSON.stringify(r)) { pr = null; previewKey = null; }
    const show = pr ?? r;
    const ex = explain(show, compile);
    const now = netStats(r, compile), next = pr ? netStats(pr, compile) : null;
    const evo = evolutionOf(show);
    const kw = (k: string) => KEYWORDS[k] ? `<span class="kw" data-tip="kw:${k}">${esc(KEYWORDS[k].name)}</span>` : '';
    const stat = (label: string, k: keyof NetStats, fmtv: (v: number) => string, better: 1 | -1 = 1, tipk = '') => {
      const a = now[k] as number, b = next ? next[k] as number : a;
      const d = b - a, same = Math.abs(d) < 1e-6 * Math.max(1, Math.abs(a)) || (!isFinite(a) && !isFinite(b))
        || ((k === 'hit' || k === 'rate') && !!pr && (pr.delivery === 'beam') !== (r.delivery === 'beam')); // per hit vs per second: no delta
      const cls = same ? '' : (d > 0 ? 1 : -1) * better > 0 ? 'up' : 'down';
      const pct = !same && isFinite(a) && isFinite(b) && a > 0 && b > 0 && Math.abs(d / a) >= 0.005 ? ` ${d > 0 ? '+' : '−'}${Math.round(Math.abs(d / a) * 100)}%` : '';
      return `<div class="fg-stat ${cls}" ${tipk ? `data-tip="kw:${tipk}"` : ''}><span>${label}</span><b>${fmtv(b)}${!same && next && pct ? `<em>${d > 0 ? '▲' : '▼'}${pct}</em>` : ''}</b></div>`;
    };
    const num = (v: number) => (!isFinite(v) ? 'All' : v >= 100 ? fmt(v) : v >= 10 ? Math.round(v).toString() : (Math.round(v * 10) / 10).toString());
    const full = !pr && !!previewKey && previewKey.startsWith('mod:') && r.mods.length >= compile(r).slots;
    const beam = show.delivery === 'beam';
    const calls = callouts(show, compile).filter((c) => c.kind !== 'evo'); // the title names the evolution
    const order: Record<string, number> = { warn: 0, evo: 1, combo: 2, mult: 3, hint: 4 };
    calls.sort((a, b) => order[a.kind] - order[b.kind]);
    const MAXC = ex.sentence.length > 110 || ex.flow.length > 6 ? 2 : 3; // a long sentence or a second row of flow takes a callout's place
    const shown = calls.length > MAXC ? MAXC - 1 : MAXC;
    const callHTML = calls.slice(0, shown).map((c) => `<div class="fg-call ${c.kind}" ${c.kw ? `data-tip="kw:${c.kw}"` : ''}>${icon(c.icon)}<span><b>${esc(c.title)}</b> ${esc(c.text)}</span></div>`).join('')
      + (calls.length > shown ? `<div class="fg-more" data-tip="calls:${calls.slice(shown).map((c) => `${c.title}: ${c.text}`).join('|')}">+${calls.length - shown} more: ${esc(calls.slice(shown).map((c) => c.title).join(', '))}</div>` : '');
    const flow = ex.flow.map((s, i) => `${i ? `<b class="fg-to">${s.kind === 'bonus' && ex.flow[i - 1].kind !== 'bonus' ? '⟶' : '›'}</b>` : ''}<span class="fg-step ${s.kind}" ${s.kw ? `data-tip="kw:${s.kw}"` : ''}>${icon(s.icon)}${esc(s.label)}</span>`).join('');
    const prevName = previewKey ? (() => { const [c, id] = previewKey.split(':'); return c === 'unmod' ? `Remove ${MODS[r.mods[Number(id)]].name}` : `${c === 'mod' ? 'Add' : 'Swap to'} ${partInfo(previewKey)?.name ?? id}`; })() : '';
    this.forgeBadge = pr ? `<span class="fg-prev">Previewing: ${esc(prevName)} ›</span>` : full ? '<span class="fg-prev full">Slots full: click a slot to free one</span>' : '';
    return `<div class="fg-title">${evo ? `<span data-tip="evo:${evo.id}"><b class="evo">${esc(evo.name)}</b> <small>+25%</small></span>` : esc(DELIVERIES[show.delivery].name)}<span class="st">${(next ?? now).statuses.map(kw).join('')}</span></div>
      <div class="fg-tags"><span style="color:${ELC[show.element]}">${icon('e-' + show.element)} ${ELEMENTS[show.element].name}${show.element2 ? ` + ${ELEMENTS[show.element2].name}` : ''}</span></div>
      <div class="fg-sentence">${esc(ex.sentence)}</div>
      ${recipeAirLine(show, compile, (k) => this.game.run.unlocked.has(k))}
      <div class="fg-flow">${flow}</div>
      <div class="fg-stats">
        ${stat('DPS', 'dps', (v) => (beam ? `${num(v)}→${num(v * (next ?? now).rampMax)}` : num(v)), 1, beam ? 'ramp' : '')}
        ${stat(beam ? 'Dmg/sec' : 'Per hit', 'hit', num)}
        ${stat('Fire rate', 'rate', (v) => (beam ? 'Beam' : `${(Math.round(v * 100) / 100)}/s`))}
        ${stat('Range', 'range', (v) => `${Math.round(v)}m`)}
        ${stat('Area', 'area', (v) => (v ? `${(Math.round(v * 10) / 10)}m` : 'Single'), 1, 'area')}
        ${stat('Foes / shot', 'targets', num)}
        ${stat('Crit', 'crit', (v) => `${Math.round(v * 100)}%`, 1, 'crit')}
        ${stat('Cost', 'cost', (v) => `${Math.round(v)}g`, -1)}
      </div>
      <div class="fg-calls">${callHTML || '<div class="fg-call hint">' + icon('help') + '<span>Hover a part to preview what it changes.</span></div>'}</div>`;
  }

  // =================================================================== input
  private onClick(e: MouseEvent) {
    const el = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
    if (!el) return;
    const act = el.dataset.act!, arg = el.dataset.arg ?? '';
    const g = this.game, st = this.state, r0 = g.run?.blueprints ?? [];
    e.stopPropagation();
    switch (act) {
      case 'newrun': st.screen = 'maps'; break; // pick the battlefield first
      case 'startmap': st.screen = 'game'; this.onStart?.(arg === 'random' ? {} : { layout: Number(arg) }); break;
      case 'retry': st.screen = 'game'; this.onStart?.({ seed: g.run.seed, daily: g.run.daily ?? undefined, layout: g.run.daily ? undefined : g.run.layout }); break;
      case 'daily': { const d = dailySeed(); st.screen = 'game'; this.onStart?.({ seed: d.seed, daily: d.key }); break; }
      case 'asc': g.meta.asc = Math.max(0, Math.min(g.meta.ascension, MAX_ASCENSION, g.meta.asc + Number(arg))); break;
      case 'continue': st.screen = 'game'; this.onStart?.({ continue: true }); break;
      case 'tomenu': case 'menu': st.screen = 'menu'; this.onMenu?.(); break;
      case 'screen': st.screen = arg as UIState['screen']; break;
      case 'codextab': st.codexTab = arg as UIState['codexTab']; break;
      case 'meta': g.buyMetaUnlock(arg, metaCost(arg)); break;
      case 'quality': g.meta.settings.quality = arg; this.saveSettings(); this.onQuality(arg as QualityId); break;
      case 'homeland': showHomeland(arg, g); break;
      case 'toggle': (g.meta.settings as unknown as Record<string, boolean>)[arg] = !(g.meta.settings as unknown as Record<string, boolean>)[arg]; this.saveSettings(); break;
      case 'routes': g.meta.settings.routes = arg; this.saveSettings(); break;
      case 'volume': g.meta.settings.volume = Number(arg); this.saveSettings(); break;
      case 'music': g.meta.settings.music = Number(arg); this.saveSettings(); break;
      case 'uiscale': g.meta.settings.uiScale = Number(arg); this.applyScale(); this.saveSettings(); break;
      case 'wipe': if (confirm('Erase all Cataclysm Foundry progress?')) { localStorage.clear(); location.reload(); } break;
      case 'reload': if (this.newBuild) reloadTo(this.newBuild); break;
      case 'wavetab': this.waveOpen = !this.waveOpen; break;
      case 'keys': this.keysOpen = !this.keysOpen; metaState.chronicle = false; break;
      case 'pause': g.paused = !g.paused; break;
      case 'speed': g.speed = Number(arg); g.paused = false; break;
      case 'bp': this.tell(takeTower(g, st, Number(arg))); break;
      case 'nextspec': { const t = g.world.towerById(nextSpec(g, st.selected) ?? -1); if (t) { drop(st); st.selected = t.id; this.onGlide(t.x, t.z); } break; }
      case 'power': this.tell(takePower(g, st, arg as PowerId)); break;
      case 'forge-bp': this.openForge({ kind: 'blueprint', index: Number(arg) || 0 }); break;
      case 'core': if (this.state.selected != null) g.socketCore(this.state.selected, arg!); break;
      case 'spec': if (this.state.selected != null) g.chooseSpec(this.state.selected, arg!); break;
      case 'start': g.startWave(); this.banner(g.run.plan.boss ? g.run.plan.label : `Wave ${g.run.wave}`, g.run.plan.boss ? 'BOSS' : `${g.run.plan.total.toLocaleString()} enemies`); break;
      case 'early': g.callEarly(); break;
      case 'torch': g.burnRoad(Number(arg)); break;
      case 'greed': g.setGreed(g.run.greed + Number(arg)); break;
      case 'level': if (st.selected !== null) g.buyLevel(st.selected); break;
      case 'overclock': if (st.selected !== null) g.toggleOverclock(st.selected); break;
      case 'target': if (st.selected !== null) g.cycleTarget(st.selected); break;
      case 'reforge': if (st.selected !== null) this.openForge({ kind: 'tower', id: st.selected }); break;
      case 'graft': takeGraft(st); break;
      case 'move': this.tell(takeMove(g, st)); break;
      case 'route': this.tell(takeRoute(g, st)); break;
      case 'unroute': if (st.selected !== null) g.routeTower(st.selected, -1); st.routing = null; break;
      case 'seltower': drop(st); st.selected = Number(arg); break;
      case 'mutate': if (st.selected !== null) g.mutate(st.selected); break;
      case 'sell': if (st.selected !== null) { g.sellTower(st.selected); st.selected = null; drop(st); } break;
      case 'draft': g.chooseDraft(Number(arg)); break;
      case 'reroll': g.reroll(); break;
      case 'skipdraft': g.skipDraft(); break;
      case 'endless': g.continueEndless(); break;
      case 'forge-close': st.forge = null; break;
      case 'chronicle': this.keysOpen = false; // falls through: one of the two pages is open at a time
      case 'fitbp': { // the rune goes into a new-tower recipe: open the Forge with it already seated
        const key = g.fresh; g.fresh = null; if (!key) break;
        const i = Math.max(0, r0.findIndex((b) => g.compile(b).slots > b.mods.length)), [c, id] = key.split(':');
        this.openForge({ kind: 'blueprint', index: st.placing ?? i });
        const n = this.previewRecipe(st.forge!.recipe, `${c}:${id}`); if (n) st.forge!.recipe = n;
        st.forge!.tab = c === 'when' || c === 'what' ? 'trigger' : c as ForgeTab;
        break;
      }
      default: if (!runeAct(g, act, arg, st.selected)) handleMetaAct(g, act, arg); else if (act === 'take' || act === 'satchel') { st.placing = null; if (act === 'take') st.selected = null; } break; // Keystones, the Foundry, the Chronicle (ui/meta.ts)
      case 'forge-tab': st.forge!.tab = arg as ForgeTab; st.forge!.preview = null; break;
      case 'forge-target': st.forge!.recipe.target = arg as TargetMode; break;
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
        if (f.target.kind === 'blueprint') { g.run.blueprints[f.target.index] = { ...f.recipe, mods: [...f.recipe.mods], element2: undefined }; st.forge = null; g.autosave(); drop(st); this.tell(takeTower(g, st, f.target.index)); }
        else if (g.reforge(f.target.id, f.recipe)) st.forge = null;
        break;
      }
    }
    this.render();
  }

  /** towers a rune just won would help: marked on the battlefield while set (game/markers.ts) */
  fits: ReadonlySet<number> | null = null;
  /** move the view to a spot (main.ts) */
  onGlide: (x: number, z: number) => void = () => {};
  /** the Golem order under the cursor: main.ts shows its reach around him */
  peek: PowerId | null = null;
  /** why the last press did nothing, shown above the bar for a moment */
  private refusal: Outcome | null = null;
  private refusalTimer = 0;
  /** sounds for what came of a press (main.ts) */
  onOutcome: (o: Outcome) => void = () => {};
  towerName(i: number) { const b = this.game.run.blueprints[i]; return b ? evolutionOf(b)?.name ?? `${ELEMENTS[b.element].name} ${DELIVERIES[b.delivery].name}` : 'Tower'; }
  /** show what came of a key, a press on the bar or a click on the ground (game/hand.ts) */
  tell(o: Outcome | null): void {
    if (!o) return;
    this.onOutcome(o);
    clearTimeout(this.refusalTimer);
    this.refusal = o.did === 'refused' && o.why ? o : null;
    if (this.refusal) {
      const n = this.root.querySelector<HTMLElement>(o.power ? `[data-arg="${o.power}"]` : `[data-act="bp"][data-arg="${o.slot}"]`);
      n?.animate?.([0, -5, 5, -3, 3, 0].map((x) => ({ translate: `${x}px 0` })), 260);
      this.refusalTimer = window.setTimeout(() => { this.refusal = null; this.render(); }, 2600);
    }
  }

  /** Tab, from the battlefield into whatever panel is open; false when the focus is already in the interface */
  focusPanel(): boolean {
    if (this.root.contains(document.activeElement)) return false;
    for (const id of ['satchel', 'fit', 'towerpanel']) { const b = this.els[id].querySelector<HTMLElement>('.pk:not(:disabled), .ft:not(:disabled), .st, button:not(.close)'); if (b && this.els[id].offsetParent !== null) { b.focus({ focusVisible: true } as FocusOptions); return true; } }
    return false;
  }

  /** interface size setting: scales every HUD panel and modal */
  applyScale() {
    const z = this.game.meta.settings.uiScale ?? 1;
    const st = this.root.style as CSSStyleDeclaration & { zoom: string };
    st.zoom = String(z);
    // keep the zoomed layer exactly screen-sized
    st.width = `${100 / z}vw`; st.height = `${100 / z}vh`;
    st.setProperty('--vh', `${window.innerHeight / 100 / z}px`); // vh-based panel heights stay screen-relative under zoom
    // a modal is laid out for at least 1280 x 720 and shrunk to fit, so a large interface size never cuts one off
    const m = Math.min(1, window.innerWidth / z / 1280, window.innerHeight / z / 720);
    st.setProperty('--mz', String(m)); st.setProperty('--mvh', `${window.innerHeight / 100 / z / m}px`);
  }

  /** main.ts applies it to the renderer */
  onQuality: (q: QualityId) => void = () => {};
  private saveSettings() {
    try { localStorage.setItem('cataclysm-foundry-meta-v1', JSON.stringify(this.game.meta)); } catch { /* */ }
  }

  /** forge rune card: big name, one plain verb line, its numbers on this tower, keyword definitions, details */
  private partTipHTML(key: string, slot = -1) {
    const f = this.state.forge!, r = f.recipe;
    const p = partInfo(key)!;
    const [cat, id] = key.split(':');
    const pl = partLine(cat, id, r.delivery);
    const dead = cat === 'mod' ? inertReason(slot >= 0 ? r : { ...r, mods: [...r.mods, id as ModId] }, id as ModId) : cat === 'when' ? whenInertReason({ ...r, when: id as Recipe['when'] }) : null;
    const pay = slot >= 0 && payloadIndices(r).includes(slot);
    const kws = pl.kws.map((k) => KEYWORDS[k]).filter(Boolean).map((k) => `<div class="tt-kw"><b>${esc(k.name)}</b> ${esc(k.text)}</div>`).join('');
    return `<div class="tt-head r${p.rarity}">${partIcon(key)}<span>${esc(p.name)}</span></div>
      <div class="tt-type">${CAT_LABEL[partCategory(key)]} · ${RAR_NAME[p.rarity]}</div><i class="rule"></i>
      <div class="tt-line">${esc(pl.line)}.</div>
      ${dead ? `<div class="tt-warn">${icon('warning')} Does nothing on ${esc(DELIVERIES[r.delivery].name)}: ${esc(dead)}.</div>` : ''}
      ${airLine(partAir(cat, id, r))}
      ${pay ? `<div class="tt-pay">Payload: powers the Fracture copies at +25%, not the main shot.</div>` : ''}
      ${kws}<div class="tt-foot">${esc(p.blurb)}${slot >= 0 ? '<br>Click to remove.' : ''}</div>`;
  }

  private onHover(e: MouseEvent) {
    const f = this.state.forge;
    let target = e.target as HTMLElement;
    if (f?.open) {
      // live before→after: hovering a rune or a filled slot previews the change in "What this tower does"
      const pv = (target.closest('[data-prev]') as HTMLElement | null)?.dataset.prev || null;
      if (pv !== (f.preview ?? null)) {
        f.preview = pv;
        this.render(); // replaces the modal: look the hovered node up again
        target = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null) ?? target;
      }
    }
    this.tipFor(target.closest('[data-tip]') as HTMLElement | null, e.clientX, e.clientY);
  }
  private tipEl: HTMLElement | null = null;
  private tipWait = 0;
  /** show the explanation of `el`: after a short rest on it, at once when one is open already; null puts it away */
  private tipFor(el: HTMLElement | null, mx: number, my: number, now = false) {
    const f = this.state.forge;
    this.peek = el?.dataset.tip === 'bar:hshatter' ? 'hshatter' : el?.dataset.tip === 'bar:hhold' ? 'hhold' : null;
    const tip = this.els.tip;
    if (!el || el.dataset.tip!.startsWith('kw:')) { // words: ui/gloss-tip.ts
      clearTimeout(this.tipWait); this.tipEl = null; tip.classList.add('hidden'); return; }
    if (tip.classList.contains('hidden') && !now && !f?.open) {
      if (this.tipEl !== el) { this.tipEl = el; clearTimeout(this.tipWait); this.tipWait = window.setTimeout(() => { if (this.tipEl === el && el.isConnected) this.tipFor(el, mx, my, true); }, 150); }
      return;
    }
    this.tipEl = el;
    const [kind, ...rest] = el.dataset.tip!.split(':');
    const id = rest.join(':');
    let html = '';
    const tt = (ico: string, name: string, rar: number, type: string, body: string, foot = '') =>
      `<div class="tt-head r${rar}">${ico}<span>${esc(name)}</span></div><div class="tt-type">${type}</div><i class="rule"></i><div class="tt-body">${body}</div>${foot ? `<div class="tt-foot">${foot}</div>` : ''}`;
    if (kind === 'part') { const p = partInfo(id); if (p) html = f?.open ? this.partTipHTML(id) : tt(partIcon(id), p.name, p.rarity, `${CAT_LABEL[partCategory(id)]} rune · ${RAR_NAME[p.rarity]}`, esc(p.blurb)); }
    if (kind === 'slot' && f?.open) { const m = f.recipe.mods[Number(id)]; if (m) html = this.partTipHTML('mod:' + m, Number(id)); }
    if (kind === 'evo') { const v = EVOLUTIONS.find((x) => x.id === id); if (v) html = tt(icon('evolution'), v.name, 3, 'Evolution · discovered combination', esc(v.blurb), '+25% damage while the recipe keeps matching.'); }
    if (kind === 'calls') html = `<div class="tt-type" style="margin:0">Also</div><div class="tt-body">${id.split('|').map((x) => `<div>${esc(x)}</div>`).join('')}</div>`;
    if (!html) html = metaTipHTML(this.game, kind, id, tt);
    if (kind === 'relic') { const p = RELIC_BY_ID[id]; html = tt(icon('r-' + id), p.name, p.rarity, `Relic · ${RAR_NAME[p.rarity]}`, esc(p.blurb)); }
    if (kind === 'bar') { const t = barTip(this.game, id); if (t) html = barTipHTML(t); }
    if (!html) { tip.classList.add('hidden'); return; }
    if (this.last.tip !== html) { this.last.tip = html; tip.innerHTML = html; }
    tip.classList.remove('hidden');
    const z = this.game.meta.settings.uiScale ?? 1; // #ui is zoomed: layout px = screen px / z
    const tw = tip.offsetWidth * z, th = tip.offsetHeight * z;
    let x = mx + 18 + tw > innerWidth ? mx - 12 - tw : mx + 18;
    let y = Math.max(4, Math.min(innerHeight - th - 4, my + 14));
    if (kind === 'bar') { // beside what it explains, never on it: above the bar, under the top row, right of the towers
      const b = el.getBoundingClientRect(), mid = Math.max(6, Math.min(innerWidth - tw - 6, (b.left + b.right - tw) / 2));
      if (b.bottom > innerHeight - 160 * z) { const line = this.root.querySelector('#handline')?.getBoundingClientRect(); x = mid; y = (line?.height ? Math.min(line.top, b.top) : b.top - 14) - th - 4; }
      else if (b.top < 70 * z && b.left > 200 * z) { x = mid; y = b.bottom + 8; }
      else { x = b.right + 12 + tw > innerWidth ? b.left - 12 - tw : b.right + 12; y = Math.min(b.top, innerHeight - th - 6); }
      y = Math.max(4, y);
    }
    const out = f?.open ? this.root.querySelector('.fg-out') : null;
    if (out && !el.closest('.fg-out')) {
      // forge: anchor under (or over) the hovered rune and keep clear of "What this tower does", so the live deltas stay visible
      const b = el.getBoundingClientRect(), o = out.getBoundingClientRect();
      x = Math.min(b.left, o.left - tw - 6);
      y = b.bottom + 6 + th > innerHeight ? b.top - th - 6 : b.bottom + 6;
    }
    tip.style.left = Math.max(4, x) / z + 'px';
    tip.style.top = y / z + 'px';
  }
}

/** Codex: what each element does and where to build it, the reactions, the horde's counter-gear */
function elementsCodexHTML(): string {
  const sentence = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
  const item = (ico: string, name: string, small: string, body: string) => `<div class="codex-item"><b>${ico} ${esc(name)}</b> <small>${esc(small)}</small><br>${body}</div>`;
  return `<div class="codex-item wide"><b>${icon('air-yes')} What hits flyers</b> <small>Imps and wraiths fly straight at the gate and ignore the road.</small>${airTableHTML()}</div>`
    + ALL_ELEMENTS.map((e) => { const x = ELEMENT_GUIDE[e]; return item(icon('e-' + e), ELEMENTS[e].name, x.verb, `${esc(x.does)}.<br><b>Where:</b> ${esc(x.spot)}<br><b>Weak spot:</b> ${esc(x.weak)}`); }).join('')
    + REACTIONS.map((q) => item(icon('e-' + q.els[0]) + icon('e-' + q.els[1]), KEYWORDS[q.kw].name, q.how, esc(KEYWORDS[q.kw].text))).join('')
    + ALL_ELEMENTS.map((e) => item(icon('e-' + e), TRAITS[e].name, `Counters ${ELEMENTS[e].name}`, `Takes ${Math.round(VERB.traitResist * 100)}% less damage from it. ${esc(sentence(TRAITS[e].text))}.`)).join('')
    + item(icon('warning'), KEYWORDS.furious.name, 'Every foe', esc(KEYWORDS.furious.text));
}
