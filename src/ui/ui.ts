import { reloadTo } from '../build';
import { drop, takeMove, takePower, takeRoute, takeTower, tidy, holding, type Hand, type Outcome } from '../game/hand';
import { powerState, type PowerId } from '../game/powers';
import { nextSpec } from '../game/markers';
import { silence } from '../game/inspect';
import { CONSOLE, handLine, powerVals } from './powerbar';
import { barTip, barTipHTML } from './bartips';
import { type QualityId } from '../perf/governor';
import type { Tower } from '../sim/types';
// DOM UI: HUD, Arcane Forge, drafts, tower panel, menus, codex, meta unlocks.
// Rendering is string-based with delegated click handlers (data-act / data-arg).
import { campaign, goalState, metaState, settingsState } from './screen-state';
import {
  campaignHTML, chronicleHTML, dangerHTML, doingHTML, endHTML, firstRunesHTML, goHTML, wavePanelHTML, forgeAct, forgeHTML, forgeKey, foundryHTML, goalPlaqueHTML, handleMetaAct, keystoneModalHTML, levelEndHTML, loadScreens, metaTipHTML,
  noFx, noReport, onSlide, openForge, previewRecipe, rewardCardsHTML, screensHere, settingsHTML, showHomeland, spendTab, stepStop, toggleDoing, unchanged, type Screens,
} from './late';
import { menuLoadoutHTML, roadSoFar } from './title';
import { strayClick } from './twice';
import { cardFitHTML, cardPrice, closeSatchel, markedTowers, pickerHTML, runeAct, runeState, settleSlot, satchelCount, satchelHTML, socketRowHTML, swapsIn, trayHTML } from './runes';
import { coach, type Hint } from '../game/coach';
import { STEPS, met, open, powerOpen, slotCap, specTier, spellsOpen, everything, type Step, type StepId, unlockAll, unlockEverything, named, news } from '../game/stages';
import { LEVELS, nextLevel, wonWith } from '../game/levels';
import { livePainting, titlePainting } from './painting';
import { changePictures } from './gallery';
import { SPEC_BY_ID, cardText, SPEC_LEVELS, specsForTier } from '../sim/specs';
import { MAP_LAYOUTS, type Game } from '../game/game';
import {
  DELIVERIES, ELEMENTS, MODS, TRIGGER_WHEN, TRIGGER_WHAT, ALL_ELEMENTS, TARGET_MODES, AUTO_AIM, autoAim, type TargetMode,
  type Recipe, type ElementId, type ModId,
} from '../sim/components';
import { describeRecipe, payloadIndices } from '../sim/recipe';
import type { ForgeState } from './forge';
import { WordTips } from './gloss-tip';
import { forgeTip, gloss, glossed } from './glossary';
import type { RewardCard, RewardFX, Tier } from './reward';
import { partLine, rateText, inertReason, whenInertReason, KEYWORDS, together } from './forge-explain';
import { ENEMY_TYPES, ENEMY_INDEX, type EnemyKind } from '../sim/enemies';
import { chooseDanger, mapRecord, prog } from '../game/meta';
import { dailySeed, EVENTS, ROADS, saveMeta } from '../game/run';
import { roadName } from '../sim/map';
import { RELIC_BY_ID, EVOLUTIONS, evolutionOf, partInfo, partKey, metaCost, CAT_LABEL, partCategory } from '../game/run';
import { TOTAL_WAVES, LANE_THEMES, laneResists, menaceMul, menaceCards, menaceReroll, answersTo } from '../sim/waves';
import { TRAITS, ELEMENT_WORD, TRAIT_BY_ID, TRAIT_BULWARK, CENSER_TRAIT, VERB } from '../sim/surface';
import { towerName } from '../game/circuit-text';
import { routeHTML, lensStatsHTML, circuitHint } from './circuit';
import { ICON_NAMES } from './icon-names';
import { fine } from './scale';
import { newsDue, newsHTML, newsRead } from './news';
import { ASSET_ROOT } from './assets';
import { Guide } from './guide';
import { speak, inForceHTML, type Voice } from './voice';
import './turn.css';
import { wayWords } from '../sim/spring';
import { uiZoom, upright, smallForge } from './scale';
import { EdgeArrows } from './edge';
import { airIcon, airLine, airTag, flyerLines } from './air';
import { MOD_JOB, foePic, partTile, towerPic } from './art';
import type { Summary } from './summary';
import { AIR_WORD, partAir, recipeAir } from '../sim/air';
import { jobTag } from './jobs';

const PART_PREFIX: Record<string, string> = { delivery: 'd', element: 'e', mod: 'm', when: 'w', what: 'x' };
/** A baked game-icons.net glyph (public/assets/ui/icons). */
export const icon = (name: string, cls = '') => `<i class="gi gi-${name}${cls ? ' ' + cls : ''}"></i>`;
/** Icon for a rune key such as 'delivery:bolt'. */
const partIcon = (key: string) => { const [c, id] = key.split(':'); return icon(`${PART_PREFIX[c]}-${id}`); };
/** signature paths have no glyph of their own: they wear their delivery's */
const specIcon = (id: string) => icon(SPEC_BY_ID[id]?.delivery ? `d-${SPEC_BY_ID[id].delivery}` : `s-${id}`);
const RAR_NAME = ['Common', 'Rare', 'Epic', 'Legendary'];
/** road and crossroads blurbs split into what you get (green) and what it costs (red) for the reward cards */
const ROAD_SPLIT: Record<string, [string, string]> = {
  ember: ['Every kill pays 40% more gold', 'Enemies march 20% faster'],
  bones: ['More Keystones: each champion can drop one', '3 champions join every wave'],
  forge: ['Levelling towers costs 35% less', 'Costs 10 lives now'],
  hollow: ['Take 2 relics now', 'No reward cards after waves (a little gold instead)'],
  blood: ['Kills give twice the mana', 'Enemies have 25% more health'],
};
const EVENT_SPLIT: Record<string, [string, string]> = {
  altar: ['Take a random Epic or Legendary relic', 'Costs 15 lives'],
  bounty: ['Each champion can drop a Keystone', 'Next wave brings 6 extra champions with rare traits'],
  tithe: ['Every tower gains +1 level', 'Pay half your gold'],
  pact: ['Gain 100 mana; next wave pays +150% gold', 'Next wave: Greed +3 for free (more enemies)'],
};
/** relics are coloured by what they do: speed amber, damage red, gold yellow, and the elements their own */
const RELIC_COLOUR: Record<string, string> = { capitalism: '#ffc93c', midas: '#ffc93c', clockwork: '#ffa630', kinetic: '#ffa630', whetstone: '#e5483a', sunder: '#e5483a', bloodmoon: '#e5483a', glasscannon: '#e5483a', heartstone: '#ff6a7a', pyre: '#ff7a1e', chainreaction: '#ff7a1e', plague: '#8ce03c', overgrowth: '#8ce03c', shatterglass: '#7fd8ff', conductor: '#a8b8ff', horizon: '#8a5cff', leyline: '#35c4b0', eye: '#d05ad0', twinsouls: '#d05ad0', recursion: '#d05ad0' };
const JOB_COLOUR = { reach: '#5aa8ff', path: '#3fd6c4', area: '#ff8a3a', power: '#ff6a86' };
/** Toast text from the game carries Unicode glyphs; the skin shows a baked icon instead. */
const stripGlyph = (t: string) => t.replace(/^[^\p{L}\p{N}'"(]+/u, '');
const QUALITY_TEXT: Record<QualityId, string> = {
  auto: 'Keeps the frame rate steady: trims shadows, effects and shading, and resolution last, only while your computer needs it. Enemies stay as clear as ever.',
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


/** what the title does by itself, before the other screens are here */
const TITLE_ONLY = ['book', 'reload', 'news-read'];

export interface UIState extends Hand {
  forge: ForgeState | null;
  screen: 'menu' | 'game' | 'foundry' | 'settings' | 'maps' | 'campaign' | 'news';
}

/** what each battlefield is about, in the order of LAYOUTS: at most five words, so that it stays on one line */
const MAP_LINES = ['Three roads meet at the gate', 'One gate open, one shut', 'Two ramps down into a pit', 'Roads cross twice', 'One road loops three times', 'A ring around a hill', 'Winds down round a mountain', 'Everyone crosses one bridge'];

/** how far the damage, speed and range bars fill */
const BAR = [(v: number) => Math.log10(1 + v) / 3.5, (v: number) => Math.sqrt(v / 25), (v: number) => v / 45];

/** glyphs that stand 84 px high and more somewhere: always the 128 px file */
const LARGE = new Set<string>(['crown', 'dice', 'forge']);

export class UI {
  state: UIState = { placing: null, selected: null, arming: null, grafting: null, routing: null, moving: null, forge: null, screen: 'menu' };
  root: HTMLElement;
  private slotOf: number | null = null;
  /** the tower panel shows everything, not just the short view */
  private more = false;
  /** the end screen's second page */
  private endDetails = false;
  /** the menu in the corner, with one of its pages open; the battle waits behind it */
  private menu: null | 'main' | 'chronicle' = null;
  private wasPaused = false;
  /** the reader has opened the Keystone offer that waits in the wave panel */
  stone = false;
  /** the sentence of the wave panel is open */
  private waveMore = false;
  /** during a battle the war council folds to one line */
  private waveOpen = false;

  /** a Boulder Cradle: which way its boulders go, and the button that sends them another way */
  private wayHTML(t: Tower): string {
    const B = this.game.world.boulders, all = B.waysOf(t), on = B.courseOf(t);
    if (!on) return `<div class="tp-warn">${icon('warning')} No road here for a boulder to roll down</div>`;
    const text = `${on.dir < 0 ? 'Up the road, to meet them' : 'Down the road, after them'}: <b>${Math.round(on.length)} m</b>`;
    return `<div class="circuit"><div class="ct-words">${text}</div>${all.length < 2 ? '' : `<div class="btnrow"><button class="btn small" data-act="target" title="Send its boulders another way (T). The road they will take is lit.">Turn <kbd>T</kbd> <small>${all.indexOf(on) + 1}/${all.length}</small></button></div>`}</div>`;
  }
  /** a Spring Plate: which way it throws, and the button that turns it */
  private throwHTML(t: Tower): string {
    const B = this.game.world.plates, all = B.waysOf(t), on = B.throwOf(t);
    if (!on) return `<div class="tp-warn">${icon('warning')} No free road here for its plate</div>`;
    const what = (l: typeof on.far) => (l.gone ? '<b>into the chasm</b>' : l.back > 1 ? `<b>${Math.round(l.back)} m</b> back` : 'off the road');
    return `<div class="circuit"><div class="ct-words">Throws <b>${wayWords(on)}</b>. Small enemies land ${what(on.far)}, Tusk Brutes ${what(on.near)}</div>${all.length < 2 ? '' : `<div class="btnrow"><button class="btn small" data-act="target" title="Turn the way it throws (T). The arc shows where they come down.">Turn <kbd>T</kbd> <small>${all.indexOf(on) + 1}/${all.length}</small></button></div>`}</div>`;
  }
  private lineHTML(t: Tower): string {
    const W = this.game.world.wreckers, all = W.linesOf(t), on = W.lineOf(t);
    if (!on) return `<div class="tp-warn">${icon('warning')} No free road here for its ball</div>`;
    const way = t.stats.orbit ? 'round in a circle' : on.turn === 0 ? 'across the road' : on.turn === 2 ? 'along the road' : 'slanting over the road';
    return `<div class="circuit"><div class="ct-words">Swings <b>${way}</b>${on.edge ? ', small enemies can fall <b>into the chasm</b>' : ''}</div>${all.length < 2 || t.stats.orbit ? '' : `<div class="btnrow"><button class="btn small" data-act="target" title="Turn the line it swings along (T). The arc shows where it strikes.">Turn <kbd>T</kbd> <small>${all.indexOf(on) + 1}/${all.length}</small></button></div>`}</div>`;
  }
  private specHTML(t: Tower) {
    const chosen = (t.specs ?? []).map((id) => SPEC_BY_ID[id]).filter(Boolean);
    const tier = specTier(this.game, t);
    if (!open(this.game, 'spec')) return '';
    const have = chosen.length ? `<div class="spec-have">${chosen.map((c) => `<span title="${esc(cardText(c, t.recipe.delivery, t.specs))}">${specIcon(c.id)} ${esc(c.name)}</span>`).join('')}</div>` : '';
    if (tier < 0) {
      const next = SPEC_LEVELS[chosen.length];
      return have + (next ? `<div class="meta-line">Next specialisation at level ${next}</div>` : '');
    }
    const reach = this.game.world.effectiveRange(t) / t.stats.range || 1;
    const tries = (sp: { id: string }) => { const c = this.game.world.withPath(t, sp.id); return ` data-try="${c.damage * together(t.recipe.delivery, c)},${c.rate},${c.range * reach}"`; };
    return `<div class="spec-pick">${specsForTier(tier, t.recipe.delivery, t.specs).map((sp) =>
      `<button class="spec-card ${sp.delivery ? 'sig' : ''}" data-act="spec" data-arg="${sp.id}"${tries(sp)}><span class="sp-ico">${specIcon(sp.id)}</span><b>${esc(sp.name)}</b><small>${glossed(cardText(sp, t.recipe.delivery, t.specs))}</small></button>`).join('')}</div>`;
  }

  /** reward-screen juice: reveals, hover tilt, the pick, particles (ui/reward.ts) */
  fx: RewardFX | typeof noFx = noFx;
  /** words that explain themselves: ui/glossary.ts marks them, ui/gloss-tip.ts shows them */
  private words: WordTips;
  /** what every tower did: the popup after a wave and the heatmap (ui/summary.ts) */
  report: Summary | typeof noReport = noReport;
  /** where unseen enemies are (ui/edge.ts); main.ts gives it the camera */
  edge: EdgeArrows;
  /** the hint on screen: main.ts marks its spot or tower on the ground */
  hint: Hint | null = null;
  private ring = document.createElement('div');
  private evoSeen = -1;
  private els: Record<string, HTMLElement> = {};
  private last: Record<string, string> = {};
  private game: Game;
  private bannerTimer = 0;
  onStart?: (opts: { continue?: boolean; seed?: number; daily?: string; layout?: number; land?: number; level?: string; help?: number }) => void;
  onMenu?: () => void;

  constructor(game: Game, root: HTMLElement) {
    this.game = game;
    const glyphs = document.createElement('style'), size = fine() ? '@2x' : ''; // 170 rules out of a list of names: 4 kB less to download
    glyphs.textContent = ICON_NAMES.map((n) => `.gi-${n}{background-image:url("${ASSET_ROOT}assets/ui/icons/${n}${LARGE.has(n) ? '@2x' : size}.webp")}.rw-ico .gi-${n}{background-image:url("${ASSET_ROOT}assets/ui/icons/big/${n}.webp"),url("${ASSET_ROOT}assets/ui/icons/${n}@2x.webp")}`).join('');
    document.head?.appendChild(glyphs);
    this.root = root;
    const ids = ['say', 'topbar', 'blueprints', 'towerpanel', 'wavepanel', 'abilities', 'fit', 'satchel', 'banner', 'bossbar', 'help', 'modal', 'tip'];
    // top-centre column: tutorial note, boss rail(s), notices and toasts stack in flow and never overlap
    const STACKED = ['bossbar', 'say'];
    const stack = document.createElement('div');
    stack.id = 'stack';
    this.edge = new EdgeArrows(root);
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
    this.ring.id = 'coachring'; this.ring.className = 'hidden'; root.appendChild(this.ring);
    this.word.id = 'word'; this.word.setAttribute('role', 'status'); root.appendChild(this.word);
    this.turn.id = 'turn'; this.turn.innerHTML = '<div><i></i><h2><span class="hand">Turn your phone sideways</span><span class="wide">Make the window wider</span></h2>The battlefield needs the room.</div>'; root.appendChild(this.turn);
    this.applyScale();
    window.addEventListener('resize', () => this.applyScale());
    for (const ev of ['pointerdown', 'click', 'contextmenu']) window.addEventListener(ev, (e) => this.menuShield(e), true);
    root.addEventListener('pointerdown', (e) => { this.down = e.target as Element; }, true);
    const up = () => { this.down = null; if (this.late) { this.late = false; setTimeout(() => this.render()); } }; // after the click
    for (const ev of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(ev, up, true);
    root.addEventListener('click', (e) => {
      const b = document.activeElement; // a button clicked with the mouse lets go of the keyboard, or Space would press it again instead of pausing
      if (e.detail && b instanceof HTMLButtonElement && root.contains(b)) b.blur();
      this.onClick(e);
    });
    root.addEventListener('keydown', (e) => { // Enter and Space press the focused control instead of starting the wave or pausing
      const n = e.target as HTMLElement;
      if ((e.key !== 'Enter' && e.key !== ' ') || !n.dataset.act || !n.matches(':focus-visible')) return;
      e.stopPropagation();
      if (n.tagName !== 'BUTTON') { e.preventDefault(); n.click(); }
    });
    for (const ev of ['input', 'change'] as const) root.addEventListener(ev, (e) => { if (screensHere()) onSlide(e, this.game.meta); });
    root.addEventListener('mousemove', (e) => this.onHover(e));
    this.book = new Guide(root, () => this.game); this.book.onFail = () => this.lost('The Field Guide could not be loaded. Check the connection and try again');
    this.book.onHome = (id) => this.bring(() => showHomeland(id, this.game));
    this.words = new WordTips(root, () => this.game, (id) => this.guide(id));
    root.addEventListener('mouseleave', () => this.tipFor(null, 0, 0));
    root.addEventListener('focusin', (e) => { const n = (e.target as HTMLElement).closest<HTMLElement>('[data-tip^="bar:"]'); if (n?.matches(':focus-visible')) { const b = n.getBoundingClientRect(); this.tipFor(n, b.left, b.top, true); } });
    root.addEventListener('focusout', () => this.tipFor(null, 0, 0));
    game.on(() => this.render());
  }
  /** the screens are here: main.ts hangs its own things on them */
  onScreens: (s: Screens) => void = () => {};
  private wish: (() => void) | null = null;
  /** a line at the foot of the screen for what a part still to be downloaded is doing: notices (toast) show only in a battle */
  private word = document.createElement('div');
  private wordTimer = 0;
  private lost(text: string): void {
    this.word.textContent = text; this.word.className = 'bad';
    clearTimeout(this.wordTimer); this.wordTimer = window.setTimeout(() => { this.word.textContent = ''; }, 8000);
  }
  private waiting(on: boolean): void { this.root.classList.toggle('fetching', on); clearTimeout(this.wordTimer); this.word.className = ''; this.word.textContent = on ? 'Fetching the rest of the Foundry…' : ''; }
  /** the screens that are a download of their own (late.ts), quietly */
  fetchScreens(): Promise<void> {
    return loadScreens().then((s) => {
      if (this.report !== noReport) return;
      this.report = new s.Summary(this.game, this.root); this.root.insertBefore(document.getElementById('report')!, this.ring); // under the hints, the tooltips and the messages
      this.fx = new s.RewardFX(this.root); this.fx.settings = () => this.game.meta.settings; s.bagsFly(this.root, (k) => this.fx.onSting?.(k));
      this.onScreens(s);
    });
  }
  /** do this once the screens are here: at once, or after the download. The last thing asked for counts, and a download that fails is told */
  bring(then: () => void): void {
    if (this.report !== noReport) { then(); return; }
    this.wish = then; this.waiting(true);
    const mine = () => { const w = this.wish === then; if (w) { this.wish = null; this.waiting(false); } return w; };
    this.fetchScreens().then(() => { if (mine()) then(); }, () => { if (mine()) this.lost('This part of the game could not be loaded. Check the connection and try again'); });
  }

  /** what the mouse button went down on, until it comes up; `late`: something waited for that */
  private down: Element | null = null;
  private late = false;
  private set(id: string, html: string) {
    if (this.last[id] === html) return;
    if (this.down && this.els[id].contains(this.down)) { this.late = true; return; } // the mouse button is down on it: a redraw now would swallow the click
    this.last[id] = html;
    // keyboard: whatever can be clicked can be reached with Tab, and a redraw keeps the focus where it was
    const el = this.els[id], was = document.activeElement as HTMLElement | null, at = was && el.contains(was) && was.matches(':focus-visible') ? was.dataset : null;
    const were = new Set([...el.querySelectorAll<HTMLElement>('[data-keep]')].map((n) => n.dataset.keep));
    const kept = [...el.querySelectorAll<HTMLElement>('[data-keep]')].map((n) => [n.dataset.keep!, n.scrollTop] as const).filter(([, y]) => y > 0);
    el.innerHTML = html;
    for (const [k, y] of kept) { const n = el.querySelector<HTMLElement>(`[data-keep="${CSS.escape(k)}"]`); if (n) n.scrollTop = y; } // a list that jumps to its top puts another row under the pointer
    for (const n of el.querySelectorAll<HTMLElement>('[data-keep]')) { const sel = were.has(n.dataset.keep) ? null : n.querySelector<HTMLElement>('.pk.sel'); if (sel) n.scrollTop += sel.getBoundingClientRect().bottom - n.getBoundingClientRect().bottom > 0 ? sel.offsetTop - n.offsetTop - 8 : 0; } // a list that opens with a rune picked shows it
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
    if (c && this.last[id] !== html) html = c.html; // the redraw waits for the mouse button: until then the old numbers go on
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

  /** who has the message slot now; a big title keeps it silent until this moment */
  saying: Voice | null = null;
  private bannerEnds = 0;
  banner(text: string, sub = '', kind = '') {
    const b = this.els.banner;
    b.classList.toggle('boss', kind === 'boss');
    b.innerHTML = `${esc(text)}${sub ? `<small>${esc(sub)}</small>` : ''}`;
    b.classList.remove('show');
    void b.offsetWidth;
    b.classList.add('show');
    this.bannerEnds = performance.now() + (kind === 'boss' ? 3600 : 2600);
    clearTimeout(this.bannerTimer);
    this.bannerTimer = window.setTimeout(() => b.classList.remove('show'), kind === 'boss' ? 3600 : 2600);
  }

  // =================================================================== render
  render() {
    const g = this.game;
    const inGame = this.state.screen === 'game' && !!g.run;
    const over = !!g.run && (g.run.phase === 'defeat' || g.run.phase === 'victory');
    for (const id of ['topbar', 'say', 'blueprints', 'wavepanel', 'abilities', 'help', 'fit', 'satchel']) this.show(id, inGame && !(over && id !== 'topbar'));
    this.show('towerpanel', inGame && this.state.selected !== null && !!g.world.towerById(this.state.selected));
    this.report.render(inGame);
    if (!inGame) { this.point(null); this.show('bossbar', false); this.renderModal(); this.keepTip(); return; }
    const w = g.world, r = g.run;
    if (!r.keystoneOffer || r.phase !== 'build') this.stone = false;
    if (r.phase !== 'build' || r.swung || w.gold < g.gateCost()) this.gateAsk = false;
    const fell = tidy(g, this.state, !!this.state.forge || this.stone || this.gateAsk);
    this.tell(fell);
    if (this.state.selected !== this.slotOf) { this.slotOf = this.state.selected; settleSlot(true, this.slotOf); this.more = false; if (this.slotOf !== null) closeSatchel(g); } else if (runeState.offer) settleSlot(false, this.slotOf); // an open slot belongs to its tower

    // ---------------- top bar
    const lifeFrac = Math.max(0, w.lives) / w.maxLives;
    const label = over ? (r.phase === 'victory' ? 'Victorious' : 'Fallen') : r.phase === 'wave' ? (r.plan.label.startsWith('Wave') ? 'Under assault' : esc(r.plan.label.split(' · ')[0])) : 'Get ready'; // a mixed wave has up to three names: one fits the banner
    this.setLive('topbar', `
      <div class="plaque foes" data-tip="bar:foes">${icon('skull')}<b data-v="foes"></b></div>
      <div id="wavebox"><div class="rod"></div><div class="cloth">
        <div class="wn">Wave ${Math.min(r.phase === 'build' ? g.nextWaveNumber : r.wave, g.level?.waves.length ?? 1e9)}${r.endless ? '' : `<small> of ${g.level?.waves.length ?? TOTAL_WAVES}</small>`}</div>
        <div class="wl2"${r.phase === 'wave' && r.plan.label.includes(' · ') ? ` title="${esc(r.plan.label)}"` : ''}>${g.level ? esc(g.level.name) + '</div></div></div>' : `Act ${g.act > 3 ? '∞' : ['', 'I', 'II', 'III'][g.act]} · ${label}${r.road ? ` <span title="${esc(ROADS[r.road].name + ': ' + ROADS[r.road].blurb)}" style="color:${ROADS[r.road].color}">${icon('road-' + r.road)}</span>` : ''}</div></div></div>`}`, { foes: fmt(w.aliveCount + w.spawnQueue.length) });
    void lifeFrac;

    // ---------------- blueprints
    const bpVals: Record<string, string> = { gold: fmt(w.gold) }; // classes are live: a purse going up and down must not redraw a slot under a click
    const bps = r.blueprints.map((b, i) => {
      const cost = g.towerPrice(b);
      const sel = this.state.placing === i;
      const air = recipeAir(b);
      bpVals[`bp${i}|class`] = `bp sock f-${b.element} ${sel ? 'sel' : ''} ${w.gold < cost ? 'poor' : ''} ${evolutionOf(b) ? 'evo' : ''}`;
      return `<div class="bp sock f-${b.element}" data-v="bp${i}" data-act="bp" data-arg="${i}" data-tip="bar:tower${i}" aria-label="${esc(describeRecipe(b))}, ${cost} gold">
        ${towerPic(b)}<span class="key">${i + 1}</span><span class="el">${icon('e-' + b.element)}</span>${air.level === 'yes' ? '' : `<span class="noair">${airIcon(air.level)}</span>`}<span class="cost"><i class="coin"></i>${cost}</span></div>`;
    }).join('');
    this.setLive('blueprints', `<div class="purse" data-tip="bar:purse">${icon('gold')}<b data-v="gold"></b></div><div class="rack">${bps}</div>
      ${!open(g, 'forge') ? '' : `<button class="btn forge-go" data-act="forge-bp" data-arg="${this.state.placing ?? this.state.slot ?? 0}" data-tip="bar:forge">${icon('forge')} Forge <kbd>F</kbd></button>
      ${g.level && !open(g, 'modifier') ? '' : `<button class="btn small bag ${runeState.satchel ? 'on' : ''}" data-act="satchel" data-tip="bar:runes">${icon('greed')} Runes ${satchelCount(g)} <kbd>I</kbd>${g.unseen.size ? `<em>${g.unseen.size} new</em>` : ''}</button>`}`}${inForceHTML(g)}`, bpVals);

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
        const prism = t.recipe.delivery === 'prism', reach = w.effectiveRange(t), short = (e: ElementId) => ELEMENTS[e].name;
        // where each waiting path would take a bar: a tick in the path's own colour
        const tier = specTier(g, t), paths = tier < 0 || this.more || runeState.slot || swapsIn(g, t) ? [] : specsForTier(tier, t.recipe.delivery, t.specs).map((sp) => w.withPath(t, sp.id));
        const bar = (label: string, colour: string, of: (x: typeof s) => number, frac: (v: number) => number, value: string) => {
          const at = (v: number) => Math.max(0.02, Math.min(1, frac(v))).toFixed(3), v0 = of(s);
          return `<span>${label}</span><i data-now="${v0}" style="--v:${at(v0)};--bc:${colour}">${paths.map((c, k) => Math.abs(of(c) / v0 - 1) > 0.005 ? `<u class="p${k}" style="--v:${at(of(c))}"></u>` : '').join('')}</i><b>${value}</b>`;
        };
        const act = (id: string, ico: string, name: string, foot: string, tip: string, on = false, off = false) => `<button class="tp-act ${on ? 'on' : ''} ${off ? 'disabled' : ''}" data-act="${id}" title="${esc(tip)}">${icon(ico)}<b>${esc(name)}</b><small>${foot}</small></button>`;
        const heat = s.spinup && (t.vent ?? 0) > 0 ? 100 : Math.max(t.heat, s.spinup ? t.spinHeat ?? 0 : 0), coin = (n: number) => `<i class="coin"></i>${n}`, pay = (n: number) => (w.gold < n ? `<span class="cant">${icon('lock')}${coin(n)}</span>` : coin(n));
        const more = this.more && !runeState.slot, choose = tier >= 0 && !more && !runeState.slot && !swapsIn(g, t); // a rune in hand comes first: the slots must be there to click
        const xp = `<i class="tp-xp" style="--v:${t.level >= 10 ? 1 : Math.min(1, t.xp / need).toFixed(2)}"><span>${t.level >= 10 ? 'Top level' : 'Next level'}</span></i>`;
        const bad = (ico: string, text: string) => `<div class="tp-warn">${icon(ico)} ${text}</div>`;
        const drawn = this.last.towerpanel, mute = silence(t);
        this.set('towerpanel', `<button class="btn small close" data-act="unselect" title="Close (Esc)" aria-label="Close">${icon('close')}</button><h2>${esc(short(t.recipe.element))}${t.recipe.element2 ? ` + ${esc(short(t.recipe.element2))}` : ''} ${esc(DELIVERIES[t.recipe.delivery].name)}</h2>
          ${evo ? `<div class="evo">${icon('evolution')} ${esc(evo)}</div>` : ''}
          <div class="tp-head"><span class="art f-${t.recipe.element}" title="${t.level >= 10 ? 'Level 10, the top' : `Level ${t.level}. ${Math.floor(t.xp)} of ${need} experience to the next one. Kills earn it.`}">${towerPic(t.recipe)}<span class="tp-lv">${t.level}</span>${xp}</span>
            ${prism ? `<div class="tp-grid">${lensStatsHTML(g, t)}</div>` : `<div class="tp-bars">
            ${bar('Damage', '#ff8a4a', (x) => x.damage * together(t.recipe.delivery, x), BAR[0], fmt(s.damage) + (together(t.recipe.delivery, s) > 1 ? ` <small title="Shots at once">×${together(t.recipe.delivery, s)}</small>` : ''))}
            ${bar('Fire rate', '#6fd6ff', (x) => x.rate, BAR[1], rateText(s.rate))}
            ${bar('Range', '#9bea72', (x) => (x.range * reach) / s.range, BAR[2], `${reach.toFixed(0)} m`)}
            ${heat >= 1 ? `<span>Heat</span><i class="${heat > 80 ? 'hot' : ''}" style="--v:${(heat / 100).toFixed(2)};--bc:#ff6a3a" title="At 100% it overheats and stops"></i><b>${Math.round(heat)}%</b>` : ''}</div>`}</div>
          ${mute ? bad(t.wrecked ? 'wrecked' : 'warning', mute) : ''}
          ${t.wrecked ? '' : t.hp !== undefined && t.maxHp && t.hp < t.maxHp ? `<div class="tp-gauges"><div><span>Health <b>${Math.ceil(t.hp)}/${t.maxHp}</b></span><div class="bar hpbar"><div style="width:${(t.hp / t.maxHp) * 100}%"></div></div></div></div>` : ''}
          ${t.blindT !== undefined && w.time - t.blindT < 1 ? bad('warning', `Holding fire: censer smoke hides enemies beyond ${VERB.fogSight} m`) : t.murkT !== undefined && w.time - t.murkT < 1 ? bad('warning', 'Searching through censer smoke: fires much slower') : ''}
          ${choose ? '' : socketRowHTML(g, t)}
          <div class="tp-body ${more ? 'open' : ''}">${pickerHTML(g, t) ?? `
          ${choose ? `<div class="tp-ask"><b>Choose a path</b><small>Free. It stays with this weapon.</small></div>${this.specHTML(t)}` : ''}
          ${choose ? '' : open(g, 'report') ? doingHTML(g, t) : ''}
          ${t.recipe.delivery === 'boulder' ? this.wayHTML(t) : t.recipe.delivery === 'spring' ? this.throwHTML(t) : t.recipe.delivery === 'wrecker' ? this.lineHTML(t) : routeHTML(g, t, this.state.routing === t.id)}
          ${!more ? '' : `<div class="tp-tiles">
            ${prism || !open(g, 'overclock') ? '' : act('overclock', 'overclock', 'Overclock', t.overclock ? 'on' : '×2 speed', 'Double fire rate (O). Builds heat; at 100% it stops and cools down.', t.overclock)}
            ${prism || t.recipe.delivery === 'boulder' || t.recipe.delivery === 'spring' || t.recipe.delivery === 'wrecker' || t.recipe.delivery === 'nova' || !open(g, 'aim') ? '' : act('target', 'target', 'Aim', TARGET_MODES[t.targetMode].name, t.targetMode === 'auto' ? `Automatic: takes ${AUTO_AIM[autoAim(t.recipe.delivery, t.stats.rate)]} first, which suits this weapon. Click to change (T).` : `${TARGET_MODES[t.targetMode].blurb} Click to change (T).`)}
            ${!open(g, 'forge') ? '' : act('reforge', 'reforge', 'Forge', 'all parts', 'Change any of its parts in the Forge (F)')}
            ${!open(g, 'experiments') ? '' : act('mutate', 'mutate', 'Mutate', t.mutation ? 'done' : pay(g.mutateCost()), 'Random extra rune, +50% damage, and a strange quirk', false, !!t.mutation)}</div>
          ${this.specHTML(t)}
          <div class="tp-mods">${t.recipe.mods.map((m) => `<span title="${esc(MODS[m].blurb)}">${partTile('mod', m)} ${esc(MODS[m].name)}</span>`).join('')}${t.recipe.when !== 'none' ? `<span title="Cast for free, ${esc(TRIGGER_WHEN[t.recipe.when].name.toLowerCase())}">${partTile('what', t.recipe.what)} ${esc(TRIGGER_WHAT[t.recipe.what].name)} ${esc(TRIGGER_WHEN[t.recipe.when].name.toLowerCase())}</span>` : ''}</div>
          ${prism ? '' : `<div class="tp-facts"><span>Damage per second <b>${dpsText(s)}</b></span><span title="${esc(air.why)}">${airIcon(air.level)} <b>${AIR_WORD[air.level]}</b></span>${t.y > 1.5 ? `<span>High ground <b>+${Math.round((reach / s.range - 1) * 100)}% range</b></span>` : ''}</div>`}
          ${t.mutation ? `<div class="recipe-line"><b>${icon('mutation')} ${esc(t.mutation)}</b></div>` : ''}
          ${t.resonance ? `<div class="evo-hint" style="color:#d7bcff">${icon('resonance')} Resonating ×${t.resonance}: +${t.resonance * 20}% damage, +${t.resonance * 10}% fire rate</div>` : ''}`}
`}</div>
          <div class="tp-acts ${choose ? 'one' : ''}">
            <button class="btn ${choose ? '' : 'primary'} up ${w.gold < g.levelCost(t) || t.level >= 10 ? 'disabled' : ''}" data-act="level" data-tip="bar:level${t.id}">${t.level >= 10 ? 'Top level' : `Upgrade ${pay(g.levelCost(t))}`}</button>
            <div class="row three">${choose || !open(g, 'move') ? '' : `<button class="btn small ${this.state.moving === t.id ? 'on' : ''} ${g.moveBlock(t) ? 'disabled' : ''}" data-act="move" title="${esc(g.moveBlock(t) ?? 'Move it to another spot (N). It keeps its level, runes and kills.')}">${r.phase === 'build' ? `Move ${pay(g.moveCost(t))}` : 'Move<small>between waves</small>'}</button>`}
            ${choose ? '' : `<button class="btn small sell" data-act="sell" title="Sell it for half of all the gold spent on it (Delete)">Sell ${coin(g.sellValue(t))}</button>`}
            ${!choose && !open(g, 'forge') && !open(g, 'aim') && !open(g, 'overclock') ? '' : `<button class="btn small ${more ? 'on' : ''}" data-act="more" aria-expanded="${more}" title="${more ? 'Back to the short view' : 'Overclock, aim, the Forge, and every number'}">${more ? 'Less' : 'More'}</button>`}</div>${t.overclock && !more ? `<div class="tp-tiles one">${act('overclock', 'overclock', 'Overclock is on', 'click to stop', 'Double fire rate (O). Builds heat; at 100% it stops and cools down.', true)}</div>` : ''}</div>`);
        if (this.tried && drawn !== this.last.towerpanel) this.showTry(document.elementFromPoint(this.mx, this.my)?.closest<HTMLElement>('#towerpanel [data-try]')?.dataset.try ?? ''); // the choice may be gone, or the panel another tower's
      }
    }

    // ---------------- wave panel
    const wp = wavePanelHTML(g, { more: this.waveMore, tab: this.waveOpen });
    const inHand = r.phase === 'build' && holding(this.state), beside = r.phase === 'build' && (this.state.selected !== null || inHand); // a tower's panel leaves the button that goes on in sight, and so does a tower in the hand: the ground under the wave panel is ground to build on. With a spell in the hand it goes altogether, in a wave too: a click meant for the crowd behind it called the next wave
    this.show('wavepanel', !!wp.html && !this.state.arming && (this.state.selected === null || beside) && !over && !this.report.holds);
    this.els.wavepanel.classList.toggle('slim', beside); this.els.towerpanel.classList.toggle('above', beside);
    this.root.classList.toggle('choosing', this.state.selected !== null && !!this.els.towerpanel.querySelector('.tp-ask')); // small.css
    if (beside) this.setLive('wavepanel', goHTML(g), {}); else this.setLive('wavepanel', wp.html, wp.live);

    // ---------------- abilities
    {
      const vals: Record<string, string> = {};
      const mana = Math.floor(r.mana), manaMax = Math.max(...g.abilities.map((a) => a.cost));
      powerVals(g, this.state, vals);
      const lives = Math.max(0, Math.ceil(w.lives)), lf = Math.max(0, w.lives) / w.maxLives;
      vals['heartorb|--f'] = lf.toFixed(3); vals['heartorb|class'] = `orb heart ${lf < 0.35 ? 'low' : ''}`; vals['lives|class'] = lives >= 1000 ? 'long' : ''; vals.lives = lives >= 1e4 ? `${(lives / 1e3).toFixed(lives >= 1e5 ? 0 : 1)}k` : String(lives);
      vals['manaorb|--f'] = Math.min(1, mana / manaMax).toFixed(3); vals.mana = String(mana);
      this.setLive('abilities', `
        <div class="orb heart" data-v="heartorb" data-tip="bar:heart" tabindex="0"><i class="well"></i><i class="liq"></i><i class="glass"></i><i class="housing"></i><b data-v="lives"></b><small>Heart</small></div>
        ${CONSOLE}
        <div class="${spellsOpen(g) ? '' : 'gone '}orb mana" data-v="manaorb" data-tip="bar:mana" tabindex="0"><i class="well"></i><i class="liq"></i><i class="glass"></i><i class="housing"></i>${g.abilities.map((a) => `<i class="notch" style="--n:${(a.cost / manaMax).toFixed(3)}"></i>`).join('')}<b data-v="mana"></b><small>Mana</small></div>`, vals);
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
    this.els.bossbar.classList.toggle('twin', shown.length > 1);
    if (shown.length) this.setLive('bossbar', shown.map(({ i }, k) => `<div class="nm">${esc(ENEMY_TYPES[w.eType[i]].name)}${w.eShield[i] > 0 ? icon('shield') : ''} <small class="phase">${['', '· War Cry', '· Bone Shield'][w.ePhase[i]]}</small></div><div class="bar"><div data-v="b${k}" style="width:calc(var(--hp) * 100%)"></div><i class="tick" style="left:66%"></i><i class="tick" style="left:33%"></i></div>`).join('')
      + (bosses.length > shown.length ? `<div class="more">+${bosses.length - shown.length} more</div>` : ''),
      Object.fromEntries(shown.map(({ i }, k) => [`b${k}|--hp`, (w.eHp[i] / w.eMaxHp[i]).toFixed(4)])));

    // ---------------- one message at a time (ui/voice.ts); whatever is open to be read or answered silences it
    let tip = coach(g, this.state);
    if (this.state.routing === null && open(g, 'prism') && !g.taughtRoutes()) { const c = circuitHint(g, this.state.placing !== null ? r.blueprints[this.state.placing] : null); if (c) tip = { text: c }; }
    const now = performance.now(), said = speak(g, now, {
      reading: over || r.phase === 'draft' || this.report.open || !!this.state.forge || this.stone || this.gateAsk || this.menuOpen,
      busy: this.report.heatOn || !!this.last.fit || now < this.bannerEnds,
      refusal: handLine(this.refusal, (i) => this.towerName(i)), card: this.newsHTML(), tip: tip?.text ?? '',
      plaque: () => (open(g, 'goals') ? goalPlaqueHTML(g, now) : ''),
    });
    if (said?.by === 'found' && this.saying !== 'found') this.fx.onSting?.('flip2');
    this.saying = said?.by ?? null; if (this.saying === 'tip') named(g, said!.html);
    this.set('say', said?.html ?? ''); this.show('say', !!said);
    if (this.saying !== 'tip' && !(g.level && this.state.forge && !this.menuOpen)) tip = null; // a level goes on pointing inside the Forge

    if (over) this.menu = null;
    if (!g.fresh) g.notifier.drop('runecost'); // fitted or put away: its price is no longer news
    this.setLive('help', `<button class="tog ${g.paused ? 'on' : ''}" data-act="pause" data-tip="bar:pause" aria-label="Pause">${icon('pause')}</button><button class="tog ${g.speed !== 1 ? 'on' : ''}" data-act="nextspeed" data-tip="bar:speed" aria-label="Speed ${g.speed}×">${g.speed === 0.5 ? '½' : g.speed}×</button><button class="tog" data-act="book" data-tip="bar:guide" aria-label="Field Guide">${icon('codex')}</button><button class="tog ${this.menu ? 'on' : ''}" data-act="menu" data-tip="bar:menu" aria-label="Menu">${icon('menu')}</button>${this.menuPopHTML()}<span class="pace" title="This computer can't fight the battle at the chosen speed. The picture stays smooth and the outcome is the same; it only takes longer.">⁠<b data-v="pace"></b></span>`, { pace: !g.paused && r.phase === 'wave' && g.clock.pace < 0.92 && g.clock.pace > 0.05 ? `running at ${(g.speed * g.clock.pace).toFixed(1)}×` : '' });
    this.renderModal();
    this.point(tip); // after the modal: it may point at something in the Forge
    this.keepTip();
    const at = this.tipEl; // a price or a cooldown moves on while its explanation is open
    if (at?.dataset.tip?.startsWith('bar:') && !this.els.tip.classList.contains('hidden')) { const t = at.isConnected ? barTip(g, at.dataset.tip.slice(4)) : null, h = t ? barTipHTML(t) : ''; if (!h) this.tipFor(null, 0, 0); else if (h !== this.last.tip) this.els.tip.innerHTML = this.last.tip = h; }
  }

  // =================================================================== modals
  private renderModal() {
    const g = this.game, st = this.state;
    let html = '';
    if (st.screen === 'news' || (st.screen === 'menu' && newsDue(g.meta))) html = this.menuHTML() + newsHTML();
    else if (st.screen === 'menu') html = this.menuHTML();
    else if (st.screen === 'foundry') html = foundryHTML(g);
    else if (st.screen === 'settings') html = settingsHTML(this.game.meta, QUALITY_TEXT, campaign.sure);
    else if (st.screen === 'maps') html = this.mapsHTML();
    else if (st.screen === 'campaign') html = campaignHTML(g);
    else if (this.report.holds) html = ''; // the reward cards wait until the report is read
    else if (g.run?.phase === 'draft' && g.run.draft) html = this.draftHTML();
    else if (g.run?.phase === 'victory' || g.run?.phase === 'defeat') html = g.level ? levelEndHTML(g) : endHTML(g, this.endDetails);
    else if (this.stone && g.run?.keystoneOffer && g.run.phase === 'build') html = keystoneModalHTML(g);
    else if (this.gateAsk) html = this.gateHTML();
    else if (st.forge?.open) html = forgeHTML(g, st.forge);
    this.set('modal', html ? `<div class="modal" id="${st.forge?.open && !html.includes('data-screen') ? 'forge' : 'm'}">${html}</div>` : '');
    if (html.includes('class="pt ')) { livePainting(this.els.modal); changePictures(this.els.modal, nextLevel(g.meta)?.id); }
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
    return `<div data-screen id="menu" style="position:absolute;inset:0;display:grid;place-items:center">${titlePainting()}<div>
      <div class="logo">Cataclysm<br>Foundry</div>
      <div class="sub">Forge unhinged magic. Hold the Foundry Heart against the horde.</div>
      <div class="panel ornate menu-plate"><div class="col">
        ${this.newBuild ? `<button class="btn" data-act="reload">New version, reload</button>` : ''}
        ${!everything(m) ? `<button class="btn primary" data-act="play">${icon('continue')} ${wonWith(m, LEVELS[0].id) === undefined ? 'Play' : `The road <small>${roadSoFar(m)}</small>`}</button>` : ''}
        ${g.hasSave() ? `<button class="btn ${everything(m) ? 'primary' : ''}" data-act="continue">${icon('continue')} Continue <small>Wave ${g.savedWorld()?.wave ?? 1}</small></button>` : ''}
        ${!everything(m) ? '' : `<button class="btn ${g.hasSave() ? '' : 'primary'}" data-act="newrun">${icon('newrun')} New Run</button>`}
        ${met(m, 'foundry') ? menuLoadoutHTML(g) : ''}
        ${!everything(m) ? '' : `<button class="btn" data-act="screen" data-arg="campaign" title="Ten short battles that show one tool each, all open">${icon('road-ember')} The road <small>${roadSoFar(m)}</small></button>`}
        ${!met(m, 'daily') ? '' : `<button class="btn" data-act="daily">${icon('daily')} Daily Rite <small>${new Date(daily.key).toLocaleDateString('en', { day: 'numeric', month: 'long', timeZone: 'UTC' })}${m.daily[daily.key] ? ` · best ${m.daily[daily.key] > TOTAL_WAVES ? 'WON' : 'wave ' + m.daily[daily.key]}` : ''}</small></button>`}
        ${!met(m, 'foundry') ? '' : `<button class="btn" data-act="screen" data-arg="foundry">${icon('foundry')} The Foundry <small style="color:var(--rune)">${m.essence} ${icon('essence')}</small></button>`}
        <button class="btn" data-act="book">${icon('codex')} Field Guide</button>
        <button class="btn" data-act="screen" data-arg="settings">${icon('settings')} Settings</button>
      </div></div>
      <div class="foot">${!met(m, 'goals') ? '' : `Runs ${m.runs} · Wins ${m.wins} · Best wave ${m.bestWave} · `}<a href="./credits.txt" target="_blank" rel="noopener">Credits</a>${m.runs ? ' · <button class="plain" data-act="screen" data-arg="news">What’s new</button>' : ''}</div>
    </div></div>`;
  }

  /** run start: choose the battlefield (daily rites keep the seed's own layout). The picture does the talking; the full text is the tooltip */
  private mapsHTML() {
    const card = (arg: string, img: string, name: string, line: string, tip: string, roads: string, record = '') =>
      `<button class="mapcard" data-act="startmap" data-arg="${arg}" title="${esc(tip)}">${img}<b>${esc(name)}</b><span>${esc(line)}</span>${roads ? `<em>${roads}</em>` : ''}${record ? `<i class="mapbest ${record.startsWith('Won') ? 'won' : ''}">${record}</i>` : ''}</button>`;
    const maps = MAP_LAYOUTS.map((m) => card(String(m.id), `<i class="mapimg" style="--map:url('${ASSET_ROOT}assets/ui/maps/map-${m.id}@2x.webp')"></i>`,
      m.name, MAP_LINES[m.id] ?? '', m.blurb, `${m.roads} road${m.roads > 1 ? 's' : ''}`, mapRecord(this.game.meta, m.id))).join('');
    return `<div class="panel mapscreen" data-screen><button class="btn small close" data-act="screen" data-arg="menu" title="Back (Esc)">${icon('close')}</button>
      <h1>Choose the Battlefield</h1>${dangerHTML(this.game.meta)}
      <div class="mapgrid">${maps}${card('random', `<i class="mapimg random">${icon('dice')}</i>`, 'Random', 'Let the dice decide', 'The seed picks the battlefield.', '')}</div></div>`;
  }


  private draftHTML() {
    const g = this.game, r = g.run;
    if (r.draft![0]?.kind === 'satchel') return firstRunesHTML(r.draft!, g.ownRunes(), r.own);
    const cards: RewardCard[] = r.draft!.map((c, i) => {
      const base = { act: 'draft', arg: i };
      if (c.kind === 'part') {
        const p = partInfo(c.id)!, [cat, id] = c.id.split(':');
        const pl = partLine(cat, id, r.blueprints[0]?.delivery);
        const pid = c.id.split(':')[1];
        const evos = EVOLUTIONS.filter((e) => { const src = e.match.toString(); return g.meta.evolutions.includes(e.id) && (src.includes(`'${pid}'`) || src.includes(`"${pid}"`)); }).slice(0, 2);
        const extra = evos.length ? `<div class="evo-hint">${icon('evolution')} Path to ${evos.map((e) => `<b>${esc(e.name)}</b>`).join(' / ')}</div>` : '';
        return { ...base, tier: p.rarity as Tier, type: cat === 'element' ? `Rune · ${ELEMENT_WORD[id as ElementId]} element` : `Rune · ${CAT_LABEL[partCategory(c.id)]}`, name: p.name, ico: cat === 'delivery' ? towerPic({ delivery: id, element: r.blueprints[0]?.element ?? 'fire' }) : partIcon(c.id), fly: '#blueprints',
          accent: cat === 'element' ? ELC[id as ElementId] : cat === 'mod' ? JOB_COLOUR[MOD_JOB[id as ModId]] : ELC[r.blueprints[0]?.element ?? 'fire'], gain: pl.card ?? pl.line, price: cardPrice(g, c.id),
          chips: pl.kws.filter((k) => KEYWORDS[k]).slice(0, 3).map((k) => ({ label: KEYWORDS[k].name, tip: `kw:${k}` })), also: c.also ? { name: partInfo(c.also)!.name, ico: partIcon(c.also), tip: `part:${c.also}` } : undefined, extra: cardFitHTML(g, c.id) + jobTag(cat, id) + (cat === 'element' ? '' : airTag(partAir(cat, id, r.blueprints[0]))) + extra };
      }
      if (c.kind === 'relic') { const p = RELIC_BY_ID[c.id]; return { ...base, tier: p.rarity as Tier, type: 'Relic', scene: 'peaks', accent: RELIC_COLOUR[c.id], name: p.name, ico: icon('r-' + c.id), gain: p.blurb, fly: '#blueprints' }; }
      if (c.kind === 'gold') return { ...base, tier: 0, type: 'Treasure', name: `${c.amount} Gold`, ico: icon('treasure'), accent: '#ffc93c', gain: `+${c.amount} gold now, looted from the dead`, rarity: 'Boon', fly: '#blueprints .purse' };
      if (c.kind === 'integrity') return { ...base, tier: 0, type: 'Repair', name: 'Heart Mortar', ico: icon('repair'), accent: '#ff6a5a', gain: `+${c.amount} lives now, and the Heart can hold 10 more`, rarity: 'Boon', fly: '.orb.heart' };
      if (c.kind === 'ability') return { ...base, tier: 0, type: 'Power', name: 'Mana', ico: icon('power'), accent: '#5fe1ff', gain: `+${c.amount} mana for your spells`, rarity: 'Boon', fly: '.orb.mana' };
      if (c.kind === 'event') { const e = EVENTS[c.id], sp = EVENT_SPLIT[c.id]; return { ...base, tier: 2, type: 'Crossroads', scene: 'peaks', name: e.name, ico: icon('ev-' + c.id), accent: e.color, gain: sp?.[0] ?? e.blurb, price: sp?.[1], rarity: 'Bargain' }; }
      const e = ROADS[c.id], sp = ROAD_SPLIT[c.id];
      return { ...base, tier: 2, type: 'Oath for the whole act', scene: r.spoilWave > 7 ? 'inferno' : 'frost', name: e.name, ico: icon('road-' + c.id), accent: e.color, gain: sp?.[0] ?? e.blurb, price: sp?.[1], rarity: 'Oath', fly: '#wavebox' };
    });
    const html = rewardCardsHTML(cards, `d${r.spoilWave}:${r.draft!.map((c) => JSON.stringify(c)).join(',')}`);
    const owed = g.stillOwed(), more = !owed.length ? '' : owed.length === 1 ? `The reward for Wave ${owed[0]} comes next. ` : `The rewards for Waves ${owed.slice(0, -1).join(', ')} and ${owed[owed.length - 1]} come next. `; // waves called early pay at the break, oldest first
    if (r.draft?.[0]?.kind === 'road') return `<div class="panel rw-panel" data-screen><h1>The Road to Act ${r.spoilWave / 7 + 1}</h1>
      <p class="lore" style="text-align:center"><span class="rw-how">The land breaks. </span>Three roads lead on, and each binds you to an oath for the whole act. ${more}</p>
      ${html}</div>`;
    return `<div class="panel rw-panel" data-screen><h1>Reward for Wave ${r.spoilWave}</h1>
      <p class="lore" style="text-align:center">Choose one. ${r.draft!.some((c) => c.kind === 'part') ? '<span class="rw-how">A rune is yours for the whole run: each tower you put it in costs gold, but it is never used up. </span>' : ''}${more}${r.adapted ? `<span style="color:#ff8a7a">The horde now wears gear against ${ELEMENT_WORD[r.adapted]}: a second element is the answer.</span>` : ''}</p>
      ${html}
      <div class="btnrow" style="justify-content:center"><button class="btn ${g.world.gold < g.rerollCost() ? 'disabled' : ''}" data-act="reroll">${icon('reroll')} Reroll <i class="coin"></i>${g.rerollCost()}</button><button class="btn" data-act="skipdraft">Take <i class="coin"></i>${g.skipPay()} gold instead</button>${open(g, 'report') && g.world.led.waves.length ? '<button class="btn" data-act="rp-open">Report</button>' : ''}</div></div>`;
  }

  // ------------------------------------------------------------------ forge (ui/forge.ts)
  openForge(target: ForgeState['target']) { this.state.forge = openForge(this.game, target); this.render(); }
  /** a key inside the Forge; false when it means nothing there */
  forgeKey(k: string): boolean { const q = forgeKey(k), n = q ? this.els.modal.querySelector<HTMLElement>(q) : null; n?.click(); return !!n; }

  // =================================================================== input
  private onClick(e: MouseEvent) {
    const el = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
    if (strayClick(e.detail, el?.dataset.act ?? '')) { e.stopPropagation(); return; }
    if (!el) return;
    const act = el.dataset.act!, arg = el.dataset.arg ?? '';
    const g = this.game, st = this.state, r0 = g.run?.blueprints ?? [];
    e.stopPropagation();
    if (this.report === noReport && !TITLE_ONLY.includes(act) && !(act === 'screen' && ['news', 'menu'].includes(arg))) { this.bring(() => this.onClick(e)); return; }
    if (this.wish) { this.wish = null; this.waiting(false); } // something else was clicked meanwhile
    if (this.report.act(act, arg)) { this.render(); return; }
    switch (act) {
      case 'doing': toggleDoing(); break;
      case 'news-read': newsRead(g.meta); st.screen = 'menu'; break;
      case 'newrun': st.screen = 'maps'; break; // pick the battlefield first
      case 'startmap': st.screen = 'game'; this.onStart?.(arg === 'random' ? {} : { layout: Number(arg) }); break;
      case 'enddetails': this.endDetails = !this.endDetails; break;
      case 'nextdanger': chooseDanger(g.meta, g.run.danger + 1); saveMeta(g.meta); st.screen = 'maps'; break;
      case 'retry': st.screen = 'game'; this.onStart?.(g.run.daily ? { seed: g.run.seed, daily: g.run.daily } : { layout: g.run.layout, land: g.map.seed }); break; // the same land, so it stands at once, but a new horde and new cards
      case 'spend': metaState.foundryTab = spendTab(g) ?? 'keepsakes'; this.from = 'game'; st.screen = 'foundry'; break;
      case 'collection': goalState.fold = 'looks'; metaState.foundryTab = 'goals'; this.from = 'game'; st.screen = 'foundry'; break;
      case 'keepsakes': metaState.foundryTab = 'keepsakes'; this.from = 'game'; st.screen = 'foundry'; break;
      case 'daily': { const d = dailySeed(); st.screen = 'game'; this.onStart?.({ seed: d.seed, daily: d.key }); break; }
      case 'danger': chooseDanger(g.meta, Number(arg)); saveMeta(g.meta); break;
      case 'continue': st.screen = 'game'; this.onStart?.({ continue: true }); break;
      case 'tomenu': this.leave(); break;
      case 'play': if (wonWith(g.meta, LEVELS[0].id) === undefined) { st.screen = 'game'; this.onStart?.({ level: LEVELS[0].id }); } else { campaign.at = ''; this.from = 'menu'; st.screen = 'campaign'; } break;
      case 'to-map': campaign.at = ''; this.from = 'menu'; st.screen = 'campaign'; this.onMenu?.(); break;
      case 'stop': campaign.at = arg; break;
      case 'level-go': st.screen = 'game'; this.onStart?.({ level: arg, help: el.dataset.help ? 0.3 : 0 }); break;
      case 'siege-go': if (met(g.meta, 'maps')) { this.from = 'menu'; st.screen = 'maps'; } else { st.screen = 'game'; this.onStart?.({ layout: 0 }); } break;
      case 'open-ask': campaign.sure = !campaign.sure; break;
      case 'open-all': unlockEverything(g.meta); campaign.sure = false; campaign.at = ''; break;
      case 'open-whole': unlockAll(g.meta); campaign.sure = false; campaign.at = ''; g.toast('Everything is unlocked. The Foundry holds enough Essence for every starting rune.', 'epic', 2); break;
      case 'screen': settingsState.erase = false; campaign.sure = false; if (arg === 'menu') this.back(); else { this.from = st.screen === 'game' ? 'game' : 'menu'; st.screen = arg as UIState['screen']; if (arg === 'foundry' && prog(g.meta).masters.length < 2) metaState.foundryTab = spendTab(g) ?? 'masters'; } break;
      case 'book': this.guide(arg); break;
      case 'meta': g.buyMetaUnlock(arg, metaCost(arg)); break;
      case 'quality': g.meta.settings.quality = arg; this.saveSettings(); this.onQuality(arg as QualityId); break;
      case 'homeland': showHomeland(arg, g); break;
      case 'toggle': (g.meta.settings as unknown as Record<string, boolean>)[arg] = !(g.meta.settings as unknown as Record<string, boolean>)[arg]; this.saveSettings(); break;
      case 'routes': g.meta.settings.routes = arg; this.saveSettings(); break;
      case 'bars': g.meta.settings.bars = arg; this.saveSettings(); break;
      case 'camspeed': g.meta.settings.camSpeed = Number(arg); this.saveSettings(); break;
      case 'uiscale': g.meta.settings.uiScale = Number(arg); this.applyScale(); this.saveSettings(); break;
      case 'wipe': if (arg === 'yes') { localStorage.clear(); location.reload(); } else { settingsState.erase = arg !== 'no'; this.render(); } break;
      case 'reload': if (this.newBuild) reloadTo(this.newBuild); break;
      case 'wavetab': this.waveOpen = !this.waveOpen; break;
      case 'chronicle': this.menu = act; break;
      case 'menuback': this.menu = 'main'; break;
      case 'menu': this.toggleMenu(); break;
      case 'cam': this.onCam(arg); break;
      case 'stone': this.stone = !this.stone; drop(st); break;
      case 'gate-no': this.answerGate(false); return;
      case 'gate-yes': this.answerGate(true); return;
      case 'wavemore': this.waveMore = !this.waveMore; break;
      case 'nextspeed': g.speed = g.speed >= 3 || g.speed < 1 ? 1 : g.speed + 1; g.paused = false; break;
      case 'news-ok': this.readNews(); break;
      case 'news-use': this.useNews(); break;
      case 'pause': g.paused = !g.paused; break;
      case 'speed': g.speed = Number(arg); if (this.menu) this.wasPaused = false; else g.paused = false; break; // the open menu holds the battle
      case 'bp': this.tell(takeTower(g, st, Number(arg))); break;
      case 'nextspec': { const t = g.world.towerById(nextSpec(g, st.selected) ?? -1); if (t) { drop(st); st.selected = t.id; this.onGlide(t.x, t.z); } break; }
      case 'power': this.tell(takePower(g, st, arg as PowerId)); break;
      case 'forge-bp': this.openForge({ kind: 'blueprint', index: Number(arg) || 0 }); break;
      case 'core': if (this.state.selected != null) g.socketCore(this.state.selected, arg!); break;
      case 'spec': if (this.state.selected != null) g.chooseSpec(this.state.selected, arg!); break;
      case 'start': this.begin(); break;
      case 'early': g.callEarly(); break;
      case 'edge': { const q = this.edge.at(Number(arg)); if (q) this.onGlide(q.x, q.z); break; }
      case 'torch': g.burnRoad(Number(arg)); break;
      case 'greed': g.setGreed(g.run.greed + Number(arg)); break;
      case 'level': if (st.selected !== null) g.buyLevel(st.selected); break;
      case 'overclock': if (st.selected !== null) g.toggleOverclock(st.selected); break;
      case 'target': if (st.selected !== null) g.cycleTarget(st.selected); break;
      case 'reforge': if (st.selected !== null) this.openForge({ kind: 'tower', id: st.selected }); break;
      case 'move': this.tell(takeMove(g, st)); break;
      case 'route': this.tell(takeRoute(g, st)); break;
      case 'unroute': if (st.selected !== null) g.routeTower(st.selected, -1); st.routing = null; break;
      case 'seltower': drop(st); st.selected = Number(arg); break;
      case 'more': this.more = !this.more || !!runeState.slot; runeState.slot = null; break;
      case 'mutate': if (st.selected !== null) g.mutate(st.selected); break;
      case 'unselect': st.selected = null; drop(st); break;
      case 'sell': if (st.selected !== null) { g.sellTower(st.selected); st.selected = null; drop(st); } break;
      case 'draft': g.chooseDraft(Number(arg)); break;
      case 'ownrune': g.pickOwn(arg!); break;
      case 'reroll': g.reroll(); break;
      case 'skipdraft': g.skipDraft(); break;
      case 'endless': g.continueEndless(); break;
      case 'forge-close': st.forge = null; break;
      case 'fitbp': { // the rune goes into a new-tower recipe: open the Forge with it already seated
        const key = g.fresh; g.fresh = null; if (!key) break;
        const i = Math.max(0, r0.findIndex((b) => g.compile(b).slots > b.mods.length)), [c, id] = key.split(':');
        this.openForge({ kind: 'blueprint', index: st.placing ?? i });
        const n = previewRecipe(g, st.forge!.recipe, `${c}:${id}`); if (n) st.forge!.recipe = n;
        st.forge!.walk = false; st.forge!.tab = c === 'when' || c === 'what' ? 'trigger' : c as 'mod';
        break;
      }
      default: if (st.forge && forgeAct(g, st.forge, act, arg)) break; if (!runeAct(g, act, arg, st.selected)) handleMetaAct(g, act, arg); else if (act === 'take' || act === 'satchel') { st.placing = null; if (act === 'take' || runeState.satchel) st.selected = null; } if (act === 'keystone') this.stone = false; break; // Keystones, the Foundry, the Chronicle (ui/meta.ts)
      case 'forge-save': {
        const f = st.forge!;
        if (f.target.kind === 'blueprint') { g.run.blueprints[f.target.index] = { ...f.recipe, mods: [...f.recipe.mods], element2: undefined }; st.forge = null; g.autosave(); drop(st); this.tell(takeTower(g, st, f.target.index)); }
        else if (unchanged(g, f)) { const t = g.world.towerById(f.target.id)!; if (f.recipe.target) { t.recipe.target = f.recipe.target; t.targetMode = f.recipe.target; } st.forge = null; }
        else if (g.reforge(f.target.id, f.recipe)) st.forge = null;
        break;
      }
    }
    this.render();
  }

  /** the Field Guide lies over whatever is on the screen and changes none of it */
  book!: Guide;
  guide(id = '') { this.tipFor(null, 0, 0); this.words.close(); this.bring(() => this.book.show(id)); /* its little pictures wear the styles of the screens */ }
  /** the page about a thing of the interface, if there is one */
  pageAt(el: Element | null): string | undefined { const n = el?.closest<HTMLElement>('[data-tip]'); return n ? this.book.pageOf(n.dataset.tip!) : undefined; }
  /** the screen a page was opened from: its close button and Esc go back there */
  private from: 'menu' | 'game' = 'menu';
  /** Esc and Enter put away what's new, also where it came up by itself over the title; false: it is not there */
  newsKey(k: string): boolean { const m = this.game.meta, at = this.state.screen; if (!['escape', 'enter'].includes(k) || !(at === 'news' || (at === 'menu' && newsDue(m)))) return false; newsRead(m); this.state.screen = 'menu'; this.render(); return true; }
  back() { this.state.screen = this.from; this.from = 'menu'; }
  leave() { if (this.menu) { this.menu = null; this.game.paused = this.wasPaused; } this.state.forge = null; this.state.screen = this.game.level ? 'campaign' : 'menu'; campaign.at = ''; this.onMenu?.(); }
  /** arrow keys on the campaign map; false: not there */
  campaignKey(k: string): boolean { if (this.state.screen !== 'campaign' || !k.startsWith('arrow')) return false; stepStop(k === 'arrowright' || k === 'arrowup' ? 1 : -1); this.render(); return true; }
  /** a level has just begun: one of them begins in the Forge */
  levelBegun() {
    // nothing of the last battle stays on the screen, and its undo must not pay out in this one
    Object.assign(runeState, { slot: null, pick: null, offer: null, satchel: false, undo: null });
    this.more = this.endDetails = this.stone = this.gateAsk = false; goalState.got = ''; this.refusal = null; this.els.banner.classList.remove('show'); this.report.begin();
    const l = this.game.level; if (l?.forge && !this.game.world.towers.length) { this.openForge({ kind: 'blueprint', index: this.game.run.blueprints.length }); Object.assign(this.state.forge!, { tab: l.forge, walk: true, reach: 1 }); }
  }
  toggleMenu(open = !this.menu) {
    if (open === !!this.menu) return;
    this.menu = open ? 'main' : null;
    if (open) { this.wasPaused = this.game.paused; this.game.paused = true; drop(this.state); } else this.game.paused = this.wasPaused;
  }
  get menuOpen() { return !!this.menu; }
  /** with the corner menu open a press anywhere else closes it and does nothing more */
  private closing = false;
  private menuShield(e: Event) {
    if (e.type === 'pointerdown') this.closing = false;
    if (!this.closing) {
      if (!this.menu || this.state.screen !== 'game' || this.book.open || (e.target as Element).closest?.('#help .pop')) return;
      this.closing = true; this.toggleMenu(false); this.render();
    }
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.type === 'click') this.closing = false;
  }
  /** camera buttons of the menu (main.ts) */
  onCam: (what: string) => void = () => {};
  private menuPopHTML(): string {
    const g = this.game;
    if (!this.menu) return '';
    if (this.menu === 'chronicle') return chronicleHTML(g);
    const row = (act: string, arg: string, ico: string, name: string, tip: string, k = '') => `<button class="btn" data-act="${act}" data-arg="${arg}" title="${tip}">${icon(ico)} ${name}${k ? `<span class="k">${k}</span>` : ''}</button>`;
    const cam = ([['left', '⟲', 'Turn the view to the left (Q)'], ['right', '⟳', 'Turn the view to the right (E)'], ['level', '◣', 'Look along the ground from low down (Page Down)'], ['above', '▣', 'Look down on it from above (Page Up)'], ['in', '+', 'Move the view closer (mouse wheel)'], ['out', '−', 'Move the view further away (mouse wheel)'], ['reset', '⌂', 'Put the view back where it started']] as const).map(([a, t, tip]) => `<button class="tog" data-act="cam" data-arg="${a}" title="${tip}" aria-label="${tip}">${t}</button>`).join('');
    return `<div class="pop slab cmenu">${row('menu', '', 'continue', 'Continue', 'Close the menu and go on fighting', 'Esc')}
      ${row('speed', '0.5', 'early', 'Half speed', 'Run the battle at half speed until you change it', g.speed < 1 ? 'on' : '')}
      ${row('book', '', 'codex', 'Field Guide', 'How everything works. You come back to where you were', '?')}
      ${row('book', 'keys', 'help', 'Keys', 'Every key and mouse control of the game')}
      ${row('chronicle', '', 'begin', 'What happened', 'The last things that happened in this battle')}
      ${row('screen', 'settings', 'settings', 'Settings', 'Picture, sound and the size of the interface')}
      ${row('tomenu', '', 'menu', 'Leave', g.run.level ? 'Back to the map. This level starts again next time' : 'Save and go to the title screen')}
      <h4>View</h4><div class="view">${cam}</div></div>`;
  }

  /** the card for something that has just opened */
  /** the break in which a "New" card was last read */
  private newsRead: { run: object; wave: number } | null = null;
  private readNews() { const r = this.game.run; if (r.opened[0] !== 'spec') this.newsRead = { run: r, wave: r.wave }; return r.opened.shift(); }
  /** what the card's button would cost now, if that is more gold than there is */
  private newsShort(s: Step): number {
    const g = this.game, u = s.use; if (!u || 'forge' in u) return 0;
    const cost = 'card' in u ? g.towerPrice(s.card!) : powerState(g, u.power).kind === 'poor' ? powerState(g, u.power).price : 0;
    return cost > g.world.gold ? cost : 0;
  }
  private newsHTML(): string {
    const g = this.game, id = news(g), s = id && STEPS[id];
    // never over a fight, and one a break: the next waits for the next one. A path to choose is the player's own doing, and comes at once
    if (!s || g.run.phase !== 'build' || this.report.open || id !== 'spec' && this.newsRead?.run === g.run && this.newsRead.wave === g.run.wave) return '';
    if (this.state.selected !== null || this.state.forge) return ''; // it waits while a tower or the Forge is open: it would lie over what one reads
    if (holding(this.state)) { // the card never lies over the spot to click, and is done once its tool is in hand
      const st = this.state, held = st.placing === null ? null : g.run.blueprints[st.placing];
      if (s.use && 'power' in s.use ? st.arming === s.use.power : held && s.card && held.delivery === s.card.delivery && held.element === s.card.element) this.readNews();
      return '';
    }
    const pic = s.card ? towerPic(s.card) : icon(s.ico), can = !!s.use, short = this.newsShort(s);
    return `<div class="unlock slab f-${s.field}"><span class="art">${pic}</span><h3><small>New</small>${esc(s.name)}</h3><p>${esc(s.line)}</p>
      <div class="btnrow">${can ? `<button class="btn small" data-act="news-ok" title="Close this. You can use it whenever you like">Later</button><button class="btn primary small" data-act="news-use" ${short ? `disabled title="It costs ${short.toLocaleString('en')} gold. You have ${Math.floor(g.world.gold).toLocaleString('en')}"` : 'title="Take it in hand and use it now"'}>${esc(s.button ?? 'Use it')}${short ? `, ${short.toLocaleString('en')} gold` : ''}</button>` : '<button class="btn primary small" data-act="news-ok" title="Close this and go on with the battle">Good</button>'}</div></div>`;
  }
  private useNews() {
    const g = this.game, st = this.state, id = this.readNews(), s = id && STEPS[id];
    if (!s?.use) return;
    if ('power' in s.use) this.tell(takePower(g, st, s.use.power));
    else if ('card' in s.use) { const i = g.run.blueprints.findIndex((b) => b.delivery === s.card!.delivery && b.element === s.card!.element); if (i >= 0) this.tell(takeTower(g, st, i)); }
    else { this.openForge(st.selected !== null ? { kind: 'tower', id: st.selected } : { kind: 'blueprint', index: 0 }); Object.assign(this.state.forge!, { tab: s.use.forge, walk: true, reach: 9 }); }
  }

  /** the gold frame round what the hint talks about */
  private point(h: Hint | null) {
    this.hint = h;
    const n = h?.at ? [...this.root.querySelectorAll<HTMLElement>(h.at)].find((e) => e.getBoundingClientRect().width > 0) : null;
    this.ring.classList.toggle('hidden', !n);
    if (!n) return;
    const b = n.getBoundingClientRect(), z = uiZoom(this.game.meta.settings), s = this.ring.style;
    s.left = `${(b.left - 7) / z}px`; s.top = `${(b.top - 7) / z}px`; s.width = `${(b.width + 14) / z}px`; s.height = `${(b.height + 14) / z}px`;
    this.ring.classList.toggle('over', !!n.closest('.modal'));
  }

  /** towers a rune just won would help: marked on the battlefield while set (game/markers.ts) */
  fits: ReadonlySet<number> | null = null;
  /** move the view to a spot (main.ts) */
  onGlide: (x: number, z: number) => void = () => {};
  /** why the last press did nothing, shown above the bar for a moment */
  private refusal: Outcome | null = null;
  private refusalTimer = 0;
  /** sounds for what came of a press (main.ts) */
  onOutcome: (o: Outcome) => void = () => {};
  towerName(i: number) { const b = this.game.run.blueprints[i]; return b ? evolutionOf(b)?.name ?? towerName({ recipe: b }) : 'Tower'; }
  /** show what came of a key, a press on the bar or a click on the ground (game/hand.ts) */
  tell(o: Outcome | null, ms = 2600, /** where on the screen the click was: a refusal is said there, not in the bar's line as well */ at?: { x: number; y: number }): void {
    if (!o) return;
    this.onOutcome(o);
    clearTimeout(this.refusalTimer);
    this.refusal = null;
    const no = o.did === 'refused' && !!o.why;
    this.spot(no && at ? o.why! : '', at);
    if (no) {
      if (!at) this.refusal = o;
      const n = this.root.querySelector<HTMLElement>(o.power ? `[data-arg="${o.power}"]` : `[data-act="bp"][data-arg="${o.slot}"]`);
      n?.animate?.([0, -5, 5, -3, 3, 0].map((x) => ({ translate: `${x}px 0` })), 260);
      if (!at) this.refusalTimer = window.setTimeout(() => { this.refusal = null; this.render(); }, ms);
    }
  }
  private spotEl: HTMLElement | null = null;
  /** one short word where the click was, gone by itself; the next one takes its place, so they never pile up */
  private spot(why: string, at?: { x: number; y: number }): void {
    this.spotEl?.remove(); this.spotEl = null;
    if (!why || !at) return;
    const e = this.spotEl = document.createElement('div'); e.className = 'nospot'; e.setAttribute('role', 'status');
    const long = why.length > 24 ? 2600 : 1200; // a sentence needs longer than two words
    e.textContent = why; e.style.setProperty('--long', `${long}ms`);
    this.root.append(e);
    const z = uiZoom(this.game.meta.settings), w = e.offsetWidth / 2 + 8; // the interface is drawn at a scale of its own, the click is not
    e.style.left = `${Math.max(w, Math.min(innerWidth / z - w, at.x / z))}px`; e.style.top = `${Math.max(e.offsetHeight + 22, at.y / z)}px`;
    window.setTimeout(() => { e.remove(); if (this.spotEl === e) this.spotEl = null; }, long); // not animationend: with less motion there is none
  }

  private bare: object | null = null;
  /** Begin wave, by button or Enter. With no tower and the gold for one it asks, once a run */
  begin(): void {
    const g = this.game, r = g.run; if (r.phase !== 'build') return;
    if (this.bare !== r && !g.world.towers.length && r.blueprints.some((b) => g.towerPrice(b) <= g.world.gold)) {
      this.bare = r; this.tell({ did: 'refused', why: 'No tower stands yet. Press again to begin without one.' }, 5000); return;
    }
    this.refusal = null; g.startWave();
    this.banner(r.plan.boss ? r.plan.label : `Wave ${r.wave}`, r.plan.boss ? 'BOSS' : `${r.plan.total.toLocaleString()} enemies`);
  }

  /** Tab, from the battlefield into whatever panel is open; false when the focus is already in the interface */
  focusPanel(): boolean {
    if (this.root.contains(document.activeElement)) return false;
    for (const id of ['satchel', 'fit', 'towerpanel']) { const b = this.els[id].querySelector<HTMLElement>('.pk:not(:disabled), .ft:not(:disabled), .st, button:not(.close)'); if (b && this.els[id].offsetParent !== null) { b.focus({ focusVisible: true } as FocusOptions); return true; } }
    return false;
  }

  private turn = document.createElement('div');
  /** interface size setting: scales every HUD panel and modal */
  applyScale() {
    const z = uiZoom(this.game.meta.settings);
    const st = this.root.style as CSSStyleDeclaration & { zoom: string };
    st.zoom = String(z); st.setProperty('--z', String(z)); this.root.classList.toggle('phone', z < 0.86);
    const up = upright(); this.turn.classList.toggle('on', up);
    if (up && this.state.screen === 'game' && this.game.run?.phase === 'wave') this.game.paused = true; // nobody is watching the gate
    // keep the zoomed layer exactly screen-sized
    st.width = `${100 / z}vw`; st.height = `${100 / z}vh`;
    st.setProperty('--vh', `${window.innerHeight / 100 / z}px`); // vh-based panel heights stay screen-relative under zoom
    // a modal is laid out for at least 1280 x 720 and shrunk to fit, so a large interface size never cuts one off
    const m = Math.min(1, window.innerWidth / z / 1280, window.innerHeight / z / 720);
    st.setProperty('--mz', String(m)); st.setProperty('--mvh', `${window.innerHeight / 100 / z / m}px`);
    const f = smallForge(window.innerWidth, window.innerHeight, z * m); this.root.classList.toggle('small', f > 0); st.setProperty('--fz', String(f / z)); st.setProperty('--fh', `${window.innerHeight / (f || 1)}px`);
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
      <div class="tt-type">${CAT_LABEL[partCategory(key)]} rune · ${RAR_NAME[p.rarity]}</div><i class="rule"></i>
      <div class="tt-line">${esc(pl.line)}.</div>
      ${dead ? `<div class="tt-warn">${icon('warning')} Does nothing on ${esc(DELIVERIES[r.delivery].name)}: ${esc(dead)}.</div>` : ''}
      ${airLine(partAir(cat, id, r))}
      ${pay ? `<div class="tt-pay">Copies only: powers the Fracture copies at +25%, not the main shot.</div>` : ''}
      ${kws}<div class="tt-foot">${esc(p.blurb)}${slot >= 0 ? '<br>Click to remove.' : ''}</div>`;
  }

  /** resting on a rune or a path: the tower's own bars run on to where it would take them. Touches only what is there */
  private tried = '';
  private showTry(to: string) {
    this.tried = to;
    const v = to ? to.split(',').map(Number) : [], say = [(x: number) => fmt(x), rateText, (x: number) => `${x.toFixed(0)} m`];
    this.els.towerpanel.querySelectorAll<HTMLElement>('.tp-bars i[data-now]').forEach((i, k) => {
      const b = i.nextElementSibling as HTMLElement, now = Number(i.dataset.now), was = say[k](now);
      if (!v.length || say[k](v[k]) === was) { i.classList.remove('try', 'less'); b.textContent = was; return; }
      i.classList.add('try'); i.classList.toggle('less', v[k] < now); i.style.setProperty('--t', String(Math.max(0.02, Math.min(1, BAR[k](v[k])))));
      b.innerHTML = `${was.replace(/[^0-9.kMB]+$/, '')} → <span class="${v[k] < now ? 'less' : 'more'}">${say[k](v[k])}</span>`;
    });
  }

  private onHover(e: MouseEvent) {
    this.mx = e.clientX; this.my = e.clientY;
    const to = (e.target as HTMLElement).closest<HTMLElement>('#towerpanel [data-try]')?.dataset.try ?? '';
    if (to !== this.tried) this.showTry(to);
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
  private mx = 0; private my = 0;
  /** after a redraw: what an open tooltip explains may be a new element under a cursor that never moved, or gone */
  private keepTip() {
    const el = this.tipEl;
    if (!el || this.els.tip.classList.contains('hidden') || (el.isConnected && el.getClientRects().length)) return;
    const n = document.elementFromPoint(this.mx, this.my)?.closest<HTMLElement>('[data-tip]') ?? null;
    this.tipFor(n, this.mx, this.my);
  }
  /** the question before the shut gate is opened for gold */
  gateAsk = false;
  /** a click on the shut gate: it asks first when it would cost gold. Shutting it again gives the gold back, so that needs no question */
  askGate(): void {
    const g = this.game;
    if (g.run.phase === 'build' && g.world.gate >= 0 && !g.run.swung && g.world.gold >= g.gateCost()) { this.gateAsk = true; drop(this.state); } else g.swingGates(); // says why when it can not
    this.render();
  }
  answerGate(yes: boolean): void { this.gateAsk = false; if (yes) this.game.swingGates(); this.render(); }
  private gateHTML(): string {
    const g = this.game, c = g.gateCost();
    return `<div class="panel ask-panel" data-screen role="dialog" aria-label="Open this gate?"><h1>Open this gate?</h1>
      <p>It costs <b><i class="coin"></i>${c} gold</b>. You have ${fmt(g.world.gold)}.</p><p>The other gate shuts, and the next wave comes this way instead. Until the wave starts you can change it back and get the gold back.</p>
      <div class="btnrow" style="justify-content:center"><button class="btn" data-act="gate-no">Cancel <kbd>Esc</kbd></button><button class="btn primary" data-act="gate-yes">Open for <i class="coin"></i>${c} <kbd>Enter</kbd></button></div></div>`;
  }
  /** T: the next aim, and the panel opens far enough to say which (a Boulder Cradle shows its way there anyway) */
  turnAim(): void {
    const t = this.state.selected === null ? undefined : this.game.world.towerById(this.state.selected); if (!t || t.recipe.delivery === 'prism' || t.recipe.delivery === 'nova') return;
    if (t.recipe.delivery !== 'boulder' && t.recipe.delivery !== 'spring' && t.recipe.delivery !== 'wrecker') this.more = true;
    this.game.cycleTarget(t.id);
  }
  private tipWait = 0;
  /** an explanation is on screen: what is in hand does not lie under it as well */
  get tipOpen(): boolean { return !this.els.tip.classList.contains('hidden'); }
  /** show the explanation of `el`: after a short rest on it, at once when one is open already; null puts it away */
  private tipFor(el: HTMLElement | null, mx: number, my: number, now = false) {
    const f = this.state.forge;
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
    if (!html && screensHere()) html = metaTipHTML(this.game, kind, id, tt);
    if (kind === 'ts') html = this.report.tip(Number(id), tt);
    if (kind === 'relic') { const p = RELIC_BY_ID[id]; html = tt(icon('r-' + id), p.name, p.rarity, `Relic · ${RAR_NAME[p.rarity]}`, esc(p.blurb)); }
    if (kind === 'bar') { const t = barTip(this.game, id); if (t) html = barTipHTML(t); }
    if (!html) { tip.classList.add('hidden'); return; }
    if (this.last.tip !== html) { this.last.tip = html; tip.innerHTML = html; }
    tip.classList.remove('hidden');
    const z = uiZoom(this.game.meta.settings); // #ui is zoomed: layout px = screen px / z
    const tw = tip.offsetWidth * z, th = tip.offsetHeight * z;
    let x = mx + 18 + tw > innerWidth ? mx - 12 - tw : mx + 18;
    let y = Math.max(4, Math.min(innerHeight - th - 4, my + 14));
    if (kind === 'bar') { // beside what it explains, never on it: above the bar, under the top row, right of the towers
      const b = el.getBoundingClientRect(), mid = Math.max(6, Math.min(innerWidth - tw - 6, (b.left + b.right - tw) / 2));
      if (b.bottom > innerHeight - 160 * z) { x = mid; y = b.top - 18 - th; }
      else if (b.top < 70 * z && b.left > 200 * z) { x = mid; y = b.bottom + 8; }
      else { x = b.right + 12 + tw > innerWidth ? b.left - 12 - tw : b.right + 12; y = Math.min(b.top, innerHeight - th - 6); }
      y = Math.max(4, y);
    }
    const out = f?.open ? this.root.querySelector('.fg-out') : null;
    if (out && !el.closest('.fg-out')) {
      // forge: anchor under (or over) the hovered rune and keep clear of "What this tower does", so the live deltas stay visible
      const p = forgeTip(el.getBoundingClientRect(), out.getBoundingClientRect(), tw, th, innerHeight); x = p.x; y = p.y;
    }
    tip.style.left = Math.max(4, x) / z + 'px';
    tip.style.top = y / z + 'px';
  }
}
