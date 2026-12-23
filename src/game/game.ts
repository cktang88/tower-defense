// Game controller: owns the World and the run, exposes actions for the UI and input.
import { SPEC_BY_ID, cardText, pendingSpecTier, specFits, specsThatFit } from '../sim/specs';
import { mergeTowers } from './absorb';
import { CORE_BY_ID, CORE_SLOTS, rollKeystoneOffer, turnRecipe } from '../sim/cores';
import { Blend, StepClock, STEP } from './clock';
import { arriving, calmOf, LONGEST, LOOK_EVERY, type Sight } from './approach';
import { Notifier, classifyAnnouncement, defaultTier, type Tier, type ToastKind } from './notify';
import { LADDER, clampDanger, dangerEssence, hardshipsAt, oldHardships, pactPoints, stepOfBoth } from './danger';
import { aimLine, aimOf, turnAim } from './aims';
import { prog, MASTER_BY_ID, runRules, keystonePool, partKnown, SEALED_PARTS, recordRun, recordBestiary, bankAbandoned, rewardInfo, type Recap } from './meta';
import { ACT_ONE, FEAT, GOALS, midRunGift, withTally, type Tally } from './goals';
import { World, STEP_PARTS } from '../sim/world';
import { blockText, towerName } from './circuit-text';
import { generateMap, heightAt, floorAt, canBuild, pathPoint, LAYOUTS, type MapData, type BiomeId } from '../sim/map';
import { PUSH, planWave, refreshLanes, provoke, nextMenace, menaceCards, menaceReroll,  equipHorde, launchWave, adaptResistances, TOTAL_WAVES, WAVES_PER_ACT, LANE_THEMES, type WavePlan } from '../sim/waves';
import { STRATA } from '../sim/strata';
import { recipeCost, compileRecipe } from '../sim/recipe';
import { ELEMENT_WORD, TRAITS } from '../sim/surface';
import { ALL_MODS, ALL_DELIVERIES, ALL_ELEMENTS, ELEMENT_INDEX, ALL_TARGETS, toAim, MODS, type Recipe, type ElementId, type ModId } from '../sim/components';
import { ENEMY_INDEX, ENEMY_TYPES, AFFIX } from '../sim/enemies';
import type { Tower } from '../sim/types';
import { mulberry32 } from '../sim/rng';
import { flags } from '../flags';
import { COMBO_IDS, type ComboId } from '../sim/combos';
import { FIRSTS, firstMeeting, untell } from './firsts';
import { COMBO_TEXT } from './combos';
import { LEVEL_BY_ID, levelPlan, winLevel, type LevelDef } from './levels';
import { PLAIN_RELICS, closedParts, firstRoads, gentle, give, everything, noticeSteps, open, siegeOver, siegeSteps, startParts, startRack, type StepId } from './stages';
import type { PowerId } from './powers';
import { needWhy } from './hand';
import { OLD_START, OWN_OFTEN, RUNE_SHARE, SATCHELS, SURE_RUNES, TWO_RUNES, enoughTrios, mayTake, rollRune, rollSatchels } from './satchels';
import { INERT } from '../sim/inert';
import { COLLAPSE_TIME, FREEZE_TIME, METEOR_BLAST, METEOR_SHARE, METEOR_LAST, METEORS, TEMPEST_MAX, spellReach } from './powers';
import {
  RELIC_BY_ID, RELICS, rollDraft, addSeconds, CARDS, spoilOf, CHAMPION_KEYSTONE, LAW_WAVES, rollRoads, ROADS, loadMeta, saveMeta, store, evolutionOf, ABILITIES, partKey, partCategory,
  type DraftCard, type Meta, type Ability,
  partInfo, STARTER_PARTS } from './run';

export type Phase = 'menu' | 'build' | 'wave' | 'draft' | 'victory' | 'defeat';

/** the battlefields a run can be fought on: index = RunState.layout, for menus and `newRun(seed, { layout })` */
/** how near a level's building spot a click must be */
export const SITE_R = 9;
export const MAP_LAYOUTS = LAYOUTS.map((l, id) => ({ id, name: l.name, blurb: l.blurb, roads: l.roads.length }));

export interface RunState {
  seed: number;
  layout: number; // index into MAP_LAYOUTS (defaults to the seed's own layout)
  /** the gates were swung by hand since the last wave (Game.swingGates) */
  swung?: boolean;
  wave: number; // waves completed
  phase: Phase;
  unlocked: Set<string>;
  relics: string[];
  blueprints: Recipe[];
  mana: number; // Cataclysm charge
  draft: DraftCard[] | null;
  rerolls: number;
  greed: number;
  /** the part of it the Pact of the Horde put there: its mana is paid for, so it cannot be taken off again */
  sworn: number;
  /** how hard the horde is answering your dominance (sim/waves.ts MENACE): flawless waves raise it, leaks lower it */
  menace: number;
  /** the menace of the wave last won: it widens this draft */
  menacePay: number;
  adapted: ElementId | null;
  /** the player has been told what counter-gear is */
  gearSeen?: boolean;
  essence: number;
  elitesKilled: number;
  endless: boolean;
  plan: WavePlan;
  waveTime: number;
  callEarlyBonus: number;
  log: { t: number; text: string; kind: 'info' | 'good' | 'bad' | 'epic' }[];
  /** the step of Danger, and the hardships it brings (danger.ts) */
  danger: number; hard: string[];
  /** begun with the harder horde and the smaller Heart: a run under way when they came keeps what it had */ harder: boolean;
  /** begun with a satchel of three runes instead of the six old ones: its rewards show more runes */ satchel: boolean;
  /** the bought rune that will go into the satchel as a fourth, while the choice is open */ own: ModId | null;
  daily: string | null; // daily rite date key
  cores: Record<string, number>; // harvested elite cores in the satchel
  road: string | null; // branching road chosen for the current act
  /** waves whose spoils are still to come, oldest first: a wave called away from pays them at the next break */
  owed: number[];
  /** the wave the cards on the table are for */
  spoilWave: number;
  bounty: number; // extra champions promised for the next wave (Elite Bounty)
  // ---- Keystones and the meta loadout
  laws: string[]; // sworn Keystone Laws
  banned: string[]; // part keys / actions forbidden by Laws and the Master
  keystoneFinds: number; // finds not yet turned into an offer
  keystoneOffer: string[] | null; // the 1-of-N choice on screen
  keystonesTaken: number;
  master: string;
  keepsakes: string[];
  recap: Recap | null; // filled when the run ends
  deed: RunDeeds;
  /** things to say in the goal plaque, one at a time (ui/goals.ts) */
  news: GoalNews[];
  // ---- tools opening one at a time (stages.ts)
  /** the level being played; null: a long siege */
  level: string | null;
  /** what is open in a level */
  steps: StepId[];
  /** opened just now and not yet looked at: the unlock card shows the first */
  opened: StepId[];
  /** the next one of these costs nothing */
  free: PowerId[];
  /** a spell has been cast in this run: the hint about them stops */
  cast: boolean;
  /** the wave a spell was last cast in */
  castIn?: number;
  /** an upgrade has been bought in this run */
  bought: boolean;
  /** recipes the game put in the rack itself: an Evolution among them is no discovery */
  handed: string[];
}
export type GoalNews = { kind: 'goal'; id: string; level: number } | { kind: 'gift'; key: string };

/** what this run has done that the World does not count; read by tally() */
export interface RunDeeds {
  id: string; // tells this run from one that was left without an end
  spells: number; early: number; warlords: number; // from saves made before World.stats counted them
  streak: number; bestStreak: number; // waves in a row without a life lost
  actLost: number; // lives lost since the act began
  weapons: string[]; mostTowers: number;
  feats: string[];
  said: string[]; // goals already announced in this run
  paid: string[]; // goals this run has raised already (endless play after a win)
  booked: Tally | null; // what was counted when the run was won
  bookedTypes: number[];
}
const newDeeds = (): RunDeeds => ({ id: Math.random().toString(36).slice(2, 10), spells: 0, early: 0, warlords: 0, streak: 0, bestStreak: 0, actLost: 0, weapons: [], mostTowers: 0, feats: [], said: [], paid: [], booked: null, bookedTypes: [] });

const MUTATIONS = [
  'Wild Magic: element shifts every shot',
  'Feral Aim: fires at random enemies, +50% damage',
  'Unstable Core: +60% damage, 5% chance per shot to overheat',
  'Echoing: every hit has 10% to repeat',
  'Hungry: gains +1% damage per kill (permanent)',
];

const SAVE_KEY = 'cataclysm-foundry-run-v1';

export function defaultBlueprints(): Recipe[] {
  return [
    { delivery: 'bolt', element: 'lightning', mods: ['chain'], when: 'none', what: 'nova' },
    { delivery: 'cannon', element: 'fire', mods: ['split'], when: 'none', what: 'nova' },
    { delivery: 'arc', element: 'frost', mods: [], when: 'kill', what: 'nova' },
    { delivery: 'harpoon', element: 'fire', mods: [], when: 'none', what: 'nova' },
    { delivery: 'prism', element: 'frost', mods: ['split'], when: 'none', what: 'nova' },
    { delivery: 'arc', element: 'lightning', mods: ['multishot'], when: 'hit', what: 'chain' },
  ];
}

/** a recipe as one word, to compare two */
export const recipeWord = (b: Recipe): string => [b.delivery, b.element, [...b.mods].sort().join('+'), b.when, b.when === 'none' ? '' : b.what].join('/');

/** the horde's share of Danger is absent on wave 1 and full from wave 9: it should test the build, not the first two towers */
const dangerRamp = (n: number) => Math.min(1, (n - 1) / 8);

/** selling gives back this share of what was spent, at any time; moving costs this share */
export const SELL_SHARE = 0.5, MOVE_SHARE = 0.25;
/** gold: [the first one, more for each that stands] */
export const PRICE = { absorb: 120, mutate: 150, smelter: [180, 120], post: [160, 80], barricade: [50, 25] } as const;
/** lives the Heart wins back after every wave, and the most a wave's interest can be */
export const MEND = 2, INTEREST = 0.05, INTEREST_MAX = 60;
/** every tower of the same weapon and element you own makes the next one this much dearer */
export const COPY_STEP = 0.1;
/** the smith's fee for any rework */
export const REFORGE_FEE = 15;

/** combinations that hit a whole crowd at once: the first one is worth a name */
const ONCE: ComboId[] = ['shatter', 'flashfire', 'grounding', 'anvil', 'packed'];
/** foes from which a step is spread over the frames up to it (Game.frame) */
const SPREAD_FROM = 1000;
/** how much of a frame the unseen march may take, ms */
const MARCH_MS = 11;
/** the battle's pace for the moment a Warlord falls or the Heart makes its last stand: slow, but still moving. At 0.12 it looked like a hung game */
const BEAT = 0.4;
export class Game {
  map!: MapData;
  world!: World;
  run!: RunState;
  meta: Meta = loadMeta();
  speed = 1;
  paused = false;
  /** loaded into the middle of a battle, which waits until the player lets it go on */
  resumed = false;
  listeners = new Set<() => void>();
  /** on-screen toast budget (rate limit, merging, tiers); everything also lands in run.log */
  notifier = new Notifier();
  get toasts() { return this.notifier.visible; }
  biome: BiomeId = 'barrows';
  private uiClock = 0;
  private goalClock = 0;

  on(fn: () => void) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() { if (!this.held) for (const f of this.listeners) f(); }
  /** the end of a wave tells the player several things: the interface is drawn once, after all of them */
  private held = false;
  toast(text: string, kind: ToastKind = 'info', tier: Tier = defaultTier(kind), key?: string) {
    if (this.run) { this.run.log.push({ t: this.run.wave, text, kind }); if (this.run.log.length > 200) this.run.log.shift(); }
    if (tier === 0) return;
    this.notifier.push(text, kind, tier, performance.now(), key);
    this.emit();
  }

  newRun(seed = ((Math.random() * 1e6) | 0) + 2, opts: { startWave?: number; danger?: number; daily?: string; layout?: number; /** the roads of a level's land, for looking at it behind the title */ roads?: number[]; /** the seed of the land, when it is not the run's own: Try again keeps the land that stands */ land?: number; /** an opening level (levels.ts): its map, its waves, nothing kept but the result */ level?: string; /** gold on top, as a share: offered after two losses */ help?: number; /** a world to look at behind the title, or a saved run coming back: not one more run played */ idle?: boolean; loadout?: { master: string; keepsakes: string[] }; /** a run from before the ladder: its own hardships */ hard?: string[] } = {}) {
    this.notifier.clear(); this.fresh = null; this.unseen.clear(); this.untried.clear(); this.resumed = false;
    if (this.unread !== null) { this.toast(`Your saved run could not be opened${this.unread ? `. You keep its ${this.unread} Essence` : ''}`, 'info', 1); this.unread = null; }
    const pm = prog(this.meta), level = opts.level ? LEVEL_BY_ID[opts.level] : undefined;
    if (level) { seed = level.seed; opts = { level: level.id, help: opts.help, layout: level.layout, loadout: { master: 'engineer', keepsakes: [] } }; }
    const lo = opts.loadout ?? (opts.daily ? { master: 'engineer', keepsakes: [] } : { master: pm.masters.includes(pm.master) ? pm.master : 'engineer', keepsakes: [...pm.equipped] });
    const danger = clampDanger(opts.danger ?? 0);
    this.biome = level?.biome ?? 'barrows';
    this.map = generateMap(opts.land ?? seed, this.biome, opts.layout ?? undefined, level?.roads ?? opts.roads);
    this.world = new World(this.map, seed);
    this.world.setGate(1);
    this.world.strata.on = flags.strata;
    this.casts = {}; this.lines = {};
    const slow = !everything(this.meta) && !opts.daily; // tools still opening one at a time
    this.run = {
      seed, layout: this.map.layout, wave: 0, phase: 'build', unlocked: startParts(this.meta), relics: [],
      blueprints: slow ? startRack(prog(this.meta).steps!) : defaultBlueprints().filter((b) => this.recipeUnlocked(b, new Set(this.meta.unlocked))),
      mana: 40, draft: null, rerolls: 0, greed: 0, sworn: 0, menace: 0, menacePay: 0, adapted: null, essence: 0, elitesKilled: 0, endless: false,
      plan: planWave(1, seed, 0, this.map.rifts, this.map.sharedRoad), waveTime: 0, callEarlyBonus: 0, owed: [], spoilWave: 0, log: [],
      danger, harder: PUSH.on, satchel: SATCHELS.on && !slow && !level, own: null, hard: opts.hard ?? hardshipsAt(danger), daily: opts.daily ?? null, cores: {}, bounty: 0, road: null,
      laws: [], banned: [], keystoneFinds: 0, keystoneOffer: null, keystonesTaken: 0,
      master: lo.master, keepsakes: lo.keepsakes, recap: null, deed: newDeeds(), news: [],
      level: null, steps: [], opened: [], free: [], cast: false, bought: false, handed: [],
    };
    this.met = {}; this.metAt = -99; this.knew = [...prog(this.meta).found]; this.found = null; this.first = null; this.firstWave = -1; this.newCombos = []; this.slowFor = 0;
    if (level) this.setLevel(level, opts.help ?? 0);
    else { if (!opts.idle) siegeSteps(this, 1); if (this.run.harder && !gentle(this)) this.world.lives = this.world.maxLives = PUSH.lives; if (this.run.satchel) for (const m of ALL_MODS) this.run.unlocked.delete(partKey('mod', m)); this.applyLoadout(); }
    const ad = runRules(this.run);
    this.world.diff = { hp: ad.hp * this.landHp(), speed: ad.speed, leak: ad.leak, adapt: ad.adapt }; // long, coverable roads get sturdier hosts
    this.world.gold = Math.round(this.world.gold * ad.startGold);
    this.run.plan = this.planFor(1, seed);
    if (this.run.satchel && !opts.idle) this.offerSatchels();
    if (this.run.keystoneFinds > 0 && !opts.idle) this.offerKeystone(); // a world to look at offers nothing: it would use up a won Keystone's promise to come first
    if (!slow && !level) while (this.run.blueprints.length < 6) this.run.blueprints.push({ delivery: 'bolt', element: 'fire', mods: [], when: 'none', what: 'nova' });
    if (opts.startWave && opts.startWave > 1) {
      this.run.wave = opts.startWave - 1;
      this.world.gold += 250 * opts.startWave;
      this.run.plan = this.planFor(opts.startWave, seed);
      this.biome = (['barrows', 'frost', 'inferno'] as BiomeId[])[Math.min(2, Math.floor((opts.startWave - 1) / WAVES_PER_ACT))];
      this.world.surface.setBiome(this.map, this.biome);
    }
    this.run.handed = this.run.blueprints.map(recipeWord);
    if (!opts.idle && !level) { this.meta.runs++; saveMeta(this.meta); }
    this.worth = !opts.idle && !slow && !level && !opts.daily ? aimLine(this.meta) : '';
    this.emit();
  }

  /** what this siege is asked to try, to be said once its land is on the screen (main.ts); empty: nothing, or said already */
  worth = '';
  /** the level being played, undefined in a long siege */
  get level(): LevelDef | undefined { return this.run?.level ? LEVEL_BY_ID[this.run.level] : undefined; }
  /** how often each level was lost since the page was opened */
  losses: Record<string, number> = {};
  private setLevel(l: LevelDef, help: number) {
    const r = this.run, w = this.world;
    r.level = l.id; r.steps = [...l.open]; r.unlocked = new Set(l.parts); r.mana = l.mana ?? 0;
    r.blueprints = l.rack.map((b) => ({ ...b, mods: [...b.mods] }));
    for (const [x, z] of l.walls ?? []) w.placeBarricade(x, z, this.barricadeHp());
    for (const q of l.stands ?? []) w.placeTower({ ...q.recipe, mods: [...q.recipe.mods] }, q.at[0], q.at[1]);
    w.gold = Math.round(l.gold * (1 + help)); w.lives = w.maxLives = l.hearts;
    if (l.ward) w.bossWard = l.ward;
    if (l.waves[0].gives) give(this, l.waves[0].gives);
  }
  /** a boss is within r metres of (x, z) */
  bossAt(x: number, z: number, r: number): boolean { const w = this.world; for (let i = 0; i < w.eCount; i++) if (w.eAlive[i] && ENEMY_TYPES[w.eType[i]].kind === 'boss' && (w.eX[i] - x) ** 2 + (w.eZ[i] - z) ** 2 < r * r) return true; return false; }
  /** a boss stands behind his ward */
  warded(): boolean { const w = this.world; for (let i = 0; i < w.eCount; i++) if (w.eAlive[i] && w.eShield[i] > 0 && ENEMY_TYPES[w.eType[i]].kind === 'boss') return true; return false; }
  /** a wave of a level is beaten: no spoils, no healing, and what the next one hands over */
  private levelWave(l: LevelDef) {
    const r = this.run, w = this.world;
    r.opened = []; r.greed = 0; r.elitesKilled += w.essenceDrops; w.essenceDrops = 0; w.adaptive.fill(0);
    for (const b of w.barricades) b.hp = b.maxHp;
    w.repairTowers();
    for (const p of w.posts) for (const so of p.soldiers) { so.hp = so.maxHp; so.respawn = 0; so.x = p.x + so.ox; so.z = p.z + so.oz; }
    if (w.smelters.length) { const inc = this.smelterIncome(); for (const m of w.smelters) { m.paid += inc; w.events.push({ t: 'gold', x: m.x, y: heightAt(this.map, m.x, m.z) + 4, z: m.z, amount: inc }); } w.gold += inc * w.smelters.length; }
    if (r.wave >= l.waves.length) { r.phase = 'victory'; this.losses[l.id] = 0; winLevel(this.meta, l, Math.round(w.lives)); return; }
    r.phase = 'build';
    r.plan = this.planFor(this.nextWaveNumber, r.seed);
    const { gives, mana } = l.waves[r.wave];
    if (gives) give(this, gives);
    r.mana = Math.max(r.mana, mana ?? 0);
  }

  /** wave plan with the run's Danger applied */
  /** the horde's health on this battlefield */
  private landHp() { return this.map.hpMul * (this.run.harder ? PUSH.maps[this.map.layout] ?? 1 : 1); }
  planFor(n: number, seed: number, greed = 0) {
    if (this.level) return levelPlan(this.level, n);
    const first = gentle(this), roads = first ? Math.min(this.map.rifts, firstRoads(n)) : this.map.rifts;
    const plan = planWave(n, seed, greed, roads, this.map.sharedRoad, undefined, first || !this.run?.harder);
    if (first && n < 4) { for (const gr of plan.groups) if (ENEMY_TYPES[ENEMY_INDEX[gr.kind]].flying) gr.kind = 'goblin'; refreshLanes(plan); }
    const rules = runRules(this.run ?? { hard: [], keepsakes: [] }, dangerRamp(n));
    const bounty = (this.run?.bounty ?? 0) + (this.run?.road === 'bones' && n > 0 ? 3 : 0) + rules.bounty;
    if (bounty > 0) {
      const rnd = mulberry32(seed + n * 911);
      const specials = [AFFIX.vampiric, AFFIX.splitter, AFFIX.hasted, AFFIX.frozenSoul, AFFIX.teleporter, AFFIX.molten, AFFIX.shielded];
      for (let k = 0; k < bounty; k++) {
        const affix = AFFIX.champion | specials[Math.floor(rnd() * specials.length)] | specials[Math.floor(rnd() * specials.length)];
        plan.groups.push({ kind: n > 10 ? 'ogre' : 'orc', count: 1, affix, path: k % roads, start: 8 + k * 6, interval: 1 });
      }
      plan.elites += bounty;
      plan.total += bounty;
    }
    const c = rules.count;
    if (c !== 1) {
      for (const gr of plan.groups) if (gr.kind !== 'boss' && gr.kind !== 'juggernaut' && gr.count > 1) { const n2 = Math.round(gr.count * c); gr.interval *= gr.count / n2; gr.count = n2; }
      plan.total = plan.groups.reduce((s2, gr) => s2 + gr.count, 0);
    }
    // counter-units against whatever the horde has adapted to
    const w = this.world;
    let equipped = false;
    // the element that did most is answered first, so a fading one never keeps the roads it no longer earns
    if (w && n > 1) for (const e of [...ALL_ELEMENTS].sort((a, b) => w.lean[ELEMENT_INDEX[b]] - w.lean[ELEMENT_INDEX[a]])) {
      const k = ELEMENT_INDEX[e];
      if (w.adaptive[k] > 0 && this.hasAnswer(e)) { equipHorde(plan, e, w.adaptive[k], w.lean[k], w.equipRoad[k]); equipped = true; }
    }
    const menace = this.run?.menace ?? 0;
    provoke(plan, menace, this.dominantGear());
    if (bounty > 0 || c !== 1 || equipped || menace > 0) refreshLanes(plan);
    return plan;
  }

  recipeUnlocked(r: Recipe, set = this.run.unlocked) {
    if (!set.has(partKey('delivery', r.delivery)) || !set.has(partKey('element', r.element))) return false;
    for (const m of r.mods) if (!set.has(partKey('mod', m))) return false;
    if (r.when !== 'none' && (!set.has(partKey('when', r.when)) || !set.has(partKey('what', r.what)))) return false;
    return true;
  }

  get nextWaveNumber() { return this.run.wave + 1; }
  /** the act being fought (during a wave or once the run has ended) or about to be fought (between waves) */
  get act() {
    const ph = this.run?.phase;
    const n = ph === 'wave' || ph === 'victory' || ph === 'defeat' ? Math.max(1, this.run.wave) : this.nextWaveNumber;
    return Math.min(4, Math.ceil(n / WAVES_PER_ACT));
  }

  // ------------------------------------------------------------------ waves
  startWave() {
    this.fresh = null; // the offer to fit a rune does not follow you into battle; the satchel does
    const r = this.run;
    if (r.phase !== 'build' && r.phase !== 'wave') return;
    // the pre-wave state is the save point: quitting mid-wave replays this wave rather than skipping it
    const fresh = r.phase === 'build'; // not called early: then the last wave is still about
    if (fresh) this.autosave();
    r.opened = []; // the card had its whole break
    const n = this.nextWaveNumber;
    const plan = this.planFor(n, r.seed, r.greed);
    this.world.relics.greed = r.greed;
    {
      const ad = runRules(r, dangerRamp(n));
      this.world.diff = { hp: ad.hp * this.landHp() * (r.road === 'blood' ? 1.25 : 1), speed: ad.speed * (r.road === 'ember' ? 1.2 : 1), leak: ad.leak, adapt: ad.adapt };
    }
    this.waveFrom = { lives: this.world.lives, leaked: this.world.stats.leaked };
    this.noteTowers();
    this.world.beginWave(r.seed, n); // after the save: a loaded run replays this wave identically
    this.world.keystoneCarried = CHAMPION_KEYSTONE.includes(n) && plan.elites > 0 && open(this, 'keystones');
    launchWave(this.world, plan);
    this.world.strata.beginWave(n, this.world.spawnQueue);
    if (r.road === 'ember') this.world.waveGoldMul *= 1.4;
    this.world.waveGoldMul *= runRules(r).pay;
    r.bounty = 0;
    r.plan = plan;
    r.phase = 'wave';
    r.waveTime = 0;
    r.wave = n;
    this.toast(plan.boss ? `☠ ${plan.label} approaches!` : `Wave ${n}: ${plan.label} — ${plan.total.toLocaleString()} enemies`, plan.boss ? 'epic' : 'info', plan.boss ? 3 : 0);
    if (this.level) this.marchOn(this.level);
    else if (this.sight && fresh) this.offstage = { left: LONGEST, calm: calmOf(this.world), w: this.world };
    this.emit();
  }
  /**
   * An opening battle does not show an empty road: the walk from the mouth of the road to just below the opening view passes at once, up to a
   * minute of it. The same steps run as if one had waited, so the company arrives as it always did.
   */
  /** set by the screen: is this place in the picture, now or as the battlefield opens? Without it (tools, tests) every step is played out */
  sight: Sight | null = null;
  private offstage: { left: number; calm: number; w: World; /** an opening battle's own end of the march */ until?: () => boolean } | null = null;
  /** the part of the march nobody sees, a slice a frame (approach.ts); true while it lasts */
  private marchUnseen(): boolean {
    const u = this.offstage, w = this.world;
    if (!u) return false;
    const said = w.events.length, shown = w.numbers.length, t0 = performance.now();
    while (this.sight && u.w === w && this.run.phase === 'wave' && u.left > 0 && (u.until ? !u.until() : calmOf(w) === u.calm && !arriving(w, this.sight))) {
      const n = u.until ? 1 : LOOK_EVERY;
      for (let k = 0; k < n; k++) this.runSteps(1, STEP); // one by one, as in play: sums of time come out the same to the last digit
      u.left -= n * STEP;
      w.events.length = Math.min(said, w.events.length); w.numbers.length = Math.min(shown, w.numbers.length); // nobody hears or sees what passed
      if (performance.now() - t0 > MARCH_MS) return true;
    }
    this.offstage = null;
    return false;
  }
  private marchOn(l: LevelDef) {
    const w = this.world, near = () => { for (let i = 0; i < w.eCount; i++) if (w.eAlive[i] && (w.eS[i] >= (l.from[w.ePath[i]] ?? l.from[0]) || w.eHp[i] < w.eMaxHp[i])) return true; return false; };
    if (this.sight) { this.offstage = { left: 60 - STEP / 2, calm: 0, w, until: near }; return; } // on screen a slice a frame: at once it held up the first frame by 90 ms and more
    const said = w.events.length, shown = w.numbers.length;
    for (let k = 0; k < 60 / STEP && this.run.phase === 'wave' && !near(); k++) this.runSteps(1, STEP);
    w.events.length = Math.min(said, w.events.length); w.numbers.length = Math.min(shown, w.numbers.length); // nobody hears or sees what passed
  }

  // ---- Corpse Strata (off unless ?strata=1): one torch a wave ----
  /** the dead on a road before the next wave, for the wave panel; null when there is nothing to say */
  hillNews(path: number): { text: string; undead: boolean } | null {
    const S = this.world.strata, l = this.run.plan.lanes.find((q) => q.path === path);
    if (!S.on || !l) return null;
    const h = S.hills(path).sort((a, b) => b.h - a.h)[0], undead = !!l.theme && LANE_THEMES[l.theme].cls === 'undead';
    const n = undead ? S.willRaise(path, this.run.phase === 'wave' ? this.run.wave : this.nextWaveNumber, l.bodies - l.fliers) : 0;
    if (n > 0) return { undead: true, text: `The dead here will rise: about ${n < 20 ? n : Math.round(n / 10) * 10} more skeletons` };
    if (!h) return null;
    if (undead) return { undead: true, text: 'A legion walks over its own dead' };
    return { undead: false, text: h.h >= STRATA.barrow ? `A hill of the dead will hold them for ${Math.round(S.holdFor(h.h))} s` : 'The dead lie here, too low to hold anyone yet' };
  }
  burnRoad(path: number) {
    if (this.run.phase !== 'build' || !this.world.strata.torch(path)) return false;
    this.toast('The road burns clean. No torch left for the next wave', 'info', 0);
    this.autosave(); this.emit();
    return true;
  }
  /** a click on a hill during a wave */
  blowHill(x: number, z: number): boolean {
    const S = this.world.strata;
    if (!S.on || S.torches <= 0 || this.run.phase !== 'wave') return false;
    const h = S.hillNear(x, z);
    if (!h || !S.blow(h)) return false;
    this.emit();
    return true;
  }

  /** call the next wave while this one is still marching: bonus gold, mana */
  get earlyGold() { return Math.round(30 + this.run.wave * 8); }
  /** never on the last wave: the siege is won when both Warlords are dead, not when they have all arrived. Nor in a level, whose waves are lessons */
  canCallEarly() { const r = this.run; return r.phase === 'wave' && !r.level && !this.world.spawnQueue.length && (r.endless || r.wave < TOTAL_WAVES); }
  callEarly() {
    if (!this.canCallEarly()) return;
    const bonus = this.earlyGold;
    this.earn(bonus);
    this.run.mana = Math.min(300, this.run.mana + 15);
    this.toast(`Called early: +${bonus} gold`, 'good', 1, 'early');
    this.run.deed.early++;
    this.finishWave(true);
    this.run.phase = 'build'; // so that this moment is saved, with whoever is still on the road
    const cards = this.run.opened; this.startWave(); this.run.opened = cards; // there was no break to read them in
  }

  setGreed(n: number) {
    if (this.run.phase === 'wave') return;
    this.run.greed = Math.max(this.run.sworn, Math.min(5 + this.run.sworn, n));
    this.run.plan = this.planFor(this.nextWaveNumber, this.run.seed, this.run.greed);
    this.emit();
  }

  /** elements this run can build with: unlocked and not forbidden by a Master or Law */
  usableElements() { const r = this.run; return ALL_ELEMENTS.filter((e) => r.unlocked.has(partKey('element', e)) && !r.banned.includes(partKey('element', e))); }
  /** the horde only gears up against an element while the player holds another one: a run is never lost to a choice the game offered */
  private hasAnswer(e: ElementId) { return this.usableElements().some((x) => x !== e); }

  /** gear (World.eTrait) against the element the horde has adapted to most, 0 = none yet */
  private dominantGear() {
    const a = this.world?.adaptive;
    let best = 0;
    if (a) for (let k = 1; k <= ALL_ELEMENTS.length; k++) if (a[k - 1] > (best ? a[best - 1] : 0) && this.hasAnswer(ALL_ELEMENTS[k - 1])) best = k;
    return best;
  }

  /** lives and leaks when this wave began, to judge how it went */
  private waveFrom = { lives: 0, leaked: 0 };

  // ------------------------------------------------------------------ goals (goals.ts)
  /** only real runs count: the opening levels are lessons */
  private counts() { return !(this.run as RunState & { level?: unknown }).level; }

  /** everything this run has done so far */
  tally(win = false, waves = this.run.phase === 'wave' || this.run.phase === 'defeat' ? Math.max(0, this.run.wave - 1) : this.run.wave): Tally {
    const r = this.run, w = this.world, s = w.stats, d = r.deed;
    return {
      gold: Math.floor(s.goldEarned), kills: s.kills, damage: Math.floor(s.damage), shatters: s.shatters, refractions: s.refractions, fell: s.fellToDeath, combos: s.combos,
      champions: r.elitesKilled + w.essenceDrops, warlords: d.warlords + s.warlords, waves, keystones: r.keystonesTaken,
      melee: w.posts.reduce((a, p) => a + p.soldiers.reduce((b, so) => b + so.kills, 0), 0), streak: d.bestStreak,
      win, danger: r.danger, master: r.master, layout: String(r.layout), feats: d.feats,
    };
  }

  private feat(id: string, on: boolean) { const f = this.run.deed.feats; if (on && !f.includes(id)) f.push(id); }

  /** the towers that fight a wave: those it begins with, and those built or changed in it */
  private noteTowers() {
    const d = this.run.deed, ts = this.world.towers;
    for (const t of ts) if (t.recipe.delivery !== 'prism' && !d.weapons.includes(t.recipe.delivery)) d.weapons.push(t.recipe.delivery);
    d.mostTowers = Math.max(d.mostTowers, ts.length);
    this.feat('sevenfold', new Set(ts.flatMap((t) => [t.recipe.element, t.recipe.element2])).size - Number(ts.some((t) => !t.recipe.element2)) >= ALL_ELEMENTS.length);
  }

  /** a wave is won: before lives are mended and Greed is reset */
  private noteWave() {
    const r = this.run, d = r.deed, w = this.world, s = w.stats;
    if (!this.counts()) return;
    bankAbandoned(this.meta, d.id);
    const lost = Math.max(0, this.waveFrom.lives - w.lives), win = r.wave >= TOTAL_WAVES && !r.endless && !!r.plan.boss;
    d.streak = lost ? 0 : d.streak + 1;
    d.bestStreak = Math.max(d.bestStreak, d.streak);
    d.actLost += lost;
    this.feat('barehands', win && d.spells === 0);
    this.feat('onetrade', win && d.weapons.length === 1);
    this.feat('thread', win && w.lives <= FEAT.thread);
    if (r.wave % WAVES_PER_ACT === 0) { this.feat('cleanact', d.actLost === 0); d.actLost = 0; }
    this.feat('few', r.wave >= ACT_ONE * 2 && d.mostTowers <= FEAT.few);
    this.feat('overkill', s.biggestHit >= FEAT.overkill);
    this.feat('crowd', s.maxOnScreen >= FEAT.crowd);
    this.feat('oaths', r.laws.length >= FEAT.oaths);
    this.feat('greed', r.greed >= FEAT.greed);
    this.feat('early', d.early >= FEAT.early);
    this.announceGoals(win, r.wave);
    if (!win) prog(this.meta).open = { run: d.id, tally: { ...this.tally(false, r.wave), feats: [...d.feats] }, booked: d.booked, paid: [...d.paid] };
    saveMeta(this.meta);
  }

  /** the marks passed since the last look, each once a run */
  private announceGoals(win = false, waves?: number) {
    if (!this.counts()) return;
    const r = this.run, d = r.deed, p = prog(this.meta), now = withTally(p.deeds, this.tally(win, waves), d.booked);
    for (const g of GOALS) {
      const lv = p.levels[g.id] ?? 0;
      if (lv >= g.marks.length || d.said.includes(g.id) || d.paid.includes(g.id) || g.value(now, this.meta) < g.marks[lv]) continue;
      d.said.push(g.id);
      if (!win) r.news.push({ kind: 'goal', id: g.id, level: lv + 1 }); // the end screen says it better
    }
  }

  private finishWave(silent = false) {
    const r = this.run;
    this.closeBook();
    if (this.level) { this.levelWave(this.level); return; }
    const faced = r.menace;
    r.menace = nextMenace(faced, r.wave, this.world.stats.leaked - this.waveFrom.leaked, this.waveFrom.lives - this.world.lives, this.world.maxLives);
    this.discoverTried();
    this.noteWave();
    noticeSteps(this, true); siegeSteps(this, r.wave + 1);
    let adapted = adaptResistances(this.world);
    if (!open(this, 'gear')) { this.world.adaptive.fill(0); adapted = null; }
    r.adapted = adapted;
    if (adapted && !silent) {
      // the first gear of a run is the lesson: say it once in full, then leave it to the wave panel
      const first = !r.gearSeen; r.gearSeen = true;
      this.toast(first ? `The horde adapts: ${ELEMENT_WORD[adapted].toLowerCase()} barely hurts some of the next enemies. Build a second element` : `The horde adapts: ${TRAITS[adapted].name} enemies march next wave`, 'bad', first ? 2 : 0, first ? 'gear' : undefined);
    }
    r.menacePay = faced;
    r.essence += Math.ceil(faced / 2);
    r.essence += 2 + (r.plan.boss ? 10 : 0); // with half the Menace faced and 50 for the win: about 150 a run
    r.elitesKilled += this.world.essenceDrops;
    this.world.essenceDrops = 0;
    this.world.strata.endWave();
    r.greed = r.sworn = 0;
    this.world.relics.greed = 0;
    if (!runRules(r).noMend) this.world.lives = Math.min(this.world.maxLives, this.world.lives + MEND);
    for (const b of this.world.barricades) { b.maxHp = Math.max(b.maxHp, this.barricadeHp()); b.hp = b.maxHp; } // mended between waves
    this.world.mendBridges();
    this.world.repairTowers();
    for (const p of this.world.posts) { const hp = this.postHp(); for (const so of p.soldiers) { so.maxHp = Math.max(so.maxHp, hp); so.hp = so.maxHp; so.respawn = 0; so.x = p.x + so.ox; so.z = p.z + so.oz; } p.dmg = Math.max(p.dmg, this.postDmg()); }
    if (this.world.smelters.length) {
      const inc = this.smelterIncome();
      for (const m of this.world.smelters) { m.paid += inc; this.world.events.push({ t: 'gold', x: m.x, y: heightAt(this.map, m.x, m.z) + 4, z: m.z, amount: inc }); }
      this.earn(inc * this.world.smelters.length);
      if (!silent) this.toast(`Smelters pour ${inc * this.world.smelters.length} gold`, 'good', 0);
    }
    const interest = !runRules(r).noInterest ? Math.min(INTEREST_MAX, Math.floor(this.world.gold * INTEREST)) : 0;
    if (interest > 0 && !silent) { this.earn(interest); this.toast(`Treasury interest +${interest}`, 'good', 0); }
    if (r.wave >= TOTAL_WAVES && !r.endless && r.plan.boss) {
      r.phase = 'victory';
      this.endRun(true);
      return;
    }
    if (r.wave === 3 && this.counts()) { // the second gift of a run (goals.ts): something this run can still use
      const gift = midRunGift(this.meta, prog(this.meta));
      if (gift) { r.news.push({ kind: 'gift', key: `${gift.kind}:${gift.id}` }); this.toast(`A gift from the Foundry: ${rewardInfo(gift).name}`, 'epic', 0); }
    }
    if (r.wave % WAVES_PER_ACT === 0 && r.wave < TOTAL_WAVES) {
      const biomes: BiomeId[] = ['barrows', 'frost', 'inferno'];
      this.biome = biomes[Math.min(2, r.wave / WAVES_PER_ACT)];
      this.world.surface.setBiome(this.map, this.biome);
      this.toast(`Act ${r.wave / WAVES_PER_ACT + 1}: the land turns to ${this.biome === 'frost' ? 'the Frostbitten Wastes' : 'the Infernal Rift'}`, 'epic', 2);
    }
    this.turnGates();
    r.owed.push(r.wave);
    if (!silent) this.nextSpoil();
    if (spoilOf(r.wave) === 'keystone' && !r.level && open(this, 'keystones')) r.keystoneFinds++; // also when the next wave was called early
    if (!silent && r.keystoneFinds > 0 && !r.keystoneOffer) this.offerKeystone();
    r.plan = this.planFor(this.nextWaveNumber, r.seed);
    this.autosave();
  }

  /** the waves whose cards or oath follow the one on the table */
  stillOwed(): number[] { return this.run.owed.filter((n) => { const s = spoilOf(n); return s === 'road' || this.run.road !== 'hollow' && open(this, 'drafts') && (s !== 'keystone' || !open(this, 'keystones')); }); }
  /** lay out the oldest spoils still owed, or go on building when there are none */
  private nextSpoil() {
    const r = this.run;
    r.phase = 'build'; r.draft = null;
    while (r.owed.length) {
      const n = r.spoilWave = r.owed.shift()!, spoil = spoilOf(n);
      r.rerolls = 0;
      // mana and Keystones are offered from the second siege on
      if (spoil === 'road') { r.phase = 'draft'; r.draft = rollRoads(r.seed, n, runRules(r).roads, (id) => (id === 'bones' ? open(this, 'keystones') : id === 'blood' ? !gentle(this) || (prog(this.meta).sieges ?? 0) > 0 : true)); return; }
      if (r.road === 'hollow') { const gg = 40 + n * 12; this.earn(gg); this.toast(`The Hollow Road gives no reward cards: +${gg} gold`, 'info'); continue; }
      // before Keystones open, their waves pay in cards
      if (open(this, 'drafts') && (spoil === 'relic' || spoil === 'rune' || (spoil === 'keystone' && !open(this, 'keystones')))) { r.phase = 'draft'; r.draft = this.rollSpoils(0); return; }
    }
  }
  /** gold won, not gold got back: it counts for The Hoard */
  private earn(n: number) { this.world.gold += n; this.world.stats.goldEarned += n; }

  /** seconds of near-frozen time (boss kills) */
  hitStop = 0;

  continueEndless() {
    this.run.endless = true;
    this.run.essence = 0; // paid out with the win: only what comes now is still owed
    this.nextSpoil();
    this.run.plan = this.planFor(this.nextWaveNumber, this.run.seed);
    this.autosave(); // the win took the save away
    this.emit();
  }

  // ------------------------------------------------------------------ drafts
  /** the rune or Keystone just won, offered to the towers that stand ("Fit it now?"); null once fitted or put off */
  fresh: string | null = null;
  /** won this run and not looked at in the satchel yet */
  unseen = new Set<string>();
  chooseDraft(i: number) {
    const r = this.run;
    const c = r.draft?.[i];
    if (!c) return;
    switch (c.kind) {
      case 'part': {
        const won = c.also ? [c.id, c.also] : [c.id];
        for (const k of won) { r.unlocked.add(k); this.unseen.add(k); }
        const [cat, id] = c.id.split(':');
        if (cat === 'delivery') { // a weapon asks nothing: it stands ready to build, or waits in the Forge when the rack is full
          const room = r.blueprints.length < 6; if (room) r.blueprints.push({ delivery: id as Recipe['delivery'], element: this.usableElements()[0] ?? 'fire', mods: [], when: 'none', what: 'nova' });
          this.toast(`New weapon: ${partInfo(c.id)!.name}. ${room ? 'It is ready to build' : 'Build it in the Forge'}`, 'good', 0); break;
        }
        this.fresh = c.id; this.toast(`New rune${c.also ? 's' : ''}: ${won.map((k) => partInfo(k)?.name ?? k).join(' and ')}`, 'good', 0); break;
      }
      case 'satchel': if (r.own) { this.meta.ownRune = r.own; saveMeta(this.meta); } for (const m of r.own ? [...c.id.split('+'), r.own] : c.id.split('+')) { const k = partKey('mod', m as ModId); r.unlocked.add(k); this.unseen.add(k); } this.toast(`Your first runes: ${[...c.id.split('+'), ...(r.own ? [r.own] : [])].map((m) => partInfo(`mod:${m}`)?.name ?? m).join(', ')}`, 'good', 0); r.own = null; break;
      case 'relic': r.relics.push(c.id); RELIC_BY_ID[c.id].apply(this.world); this.world.recompileAll(); this.toast(`Relic: ${RELIC_BY_ID[c.id].name}`, 'epic', 0); break;
      case 'gold': this.earn(c.amount); break;
      case 'integrity': this.world.maxLives += 10; this.world.lives = Math.min(this.world.maxLives, this.world.lives + c.amount); break;
      case 'ability': r.mana = Math.min(300, r.mana + c.amount); break;
      case 'event': this.resolveEvent(c.id); break;
      case 'road': this.takeRoad(c.id); break;
    }
    this.nextSpoil();
    this.autosave();
    this.emit();
  }

  private takeRoad(id: string) {
    const r = this.run, w = this.world;
    r.road = id;
    if (id === 'forge') w.lives = Math.max(1, w.lives - 10);
    if (id === 'hollow') {
      const rnd = mulberry32(r.seed + r.spoilWave * 313);
      const got: string[] = []; // never one that also makes the horde stronger: nobody chose it
      for (let k = 0; k < 2; k++) {
        const pool = RELICS.filter((x) => !r.relics.includes(x.id) && x.id !== 'bloodmoon');
        const rel = pool[Math.floor(rnd() * pool.length)];
        if (rel) { r.relics.push(rel.id); rel.apply(w); got.push(rel.name); }
      }
      if (got.length) this.toast(`Your relics: ${got.join(' and ')}`, 'epic', 2, 'hollow-relic');
      w.recompileAll();
    }
    this.toast(`You take ${ROADS[id].name}`, 'epic', 0);
    r.plan = this.planFor(this.nextWaveNumber, r.seed, r.greed);
  }

  private resolveEvent(id: string) {
    const r = this.run, w = this.world;
    switch (id) {
      case 'altar': {
        w.lives = Math.max(1, w.lives - 15);
        const pool = RELICS.filter((x) => x.rarity >= 2 && !r.relics.includes(x.id));
        const rel = pool[Math.floor(mulberry32(r.seed + r.spoilWave * 77)() * pool.length)];
        if (rel) { r.relics.push(rel.id); rel.apply(w); w.recompileAll(); this.toast(`The altar drinks deep. Relic: ${rel.name}`, 'epic'); }
        break;
      }
      case 'bounty': r.bounty += 6; this.toast('A bounty is posted: 6 champions march next wave', 'bad', 0); break;
      case 'tithe': {
        w.gold = Math.floor(w.gold / 2);
        for (const t of w.towers) if (t.level < 10) { t.level++; w.recompile(t); this.discover(t); w.events.push({ t: 'levelup', towerId: t.id }); }
        this.toast('The Forge accepts the tithe: every tower +1 level', 'epic', 0);
        break;
      }
      case 'pact': r.sworn = 3; r.greed = Math.min(8, r.greed + 3); r.mana = Math.min(300, r.mana + 100); this.toast('The pact is sealed: more enemies next wave', 'bad', 0); break;
    }
    r.plan = this.planFor(this.nextWaveNumber, r.seed, r.greed);
  }

  rerollCost() { return menaceReroll(this.run.menacePay) && this.run.rerolls === 0 ? 0 : runRules(this.run).flatReroll ? 25 : 25 * Math.pow(2, this.run.rerolls); }
  canReroll() { return !runRules(this.run).noReroll; }
  reroll() {
    const r = this.run;
    const cost = this.rerollCost();
    if (this.world.gold < cost || !r.draft || !this.canReroll() || r.draft[0]?.kind === 'satchel') return;
    this.world.gold -= cost;
    r.rerolls++;
    r.draft = this.rollSpoils(r.rerolls);
    this.autosave(); // or reloading gives the gold back and shows the first cards again
    this.emit();
  }
  /** the three satchels a run begins with (satchels.ts). The daily siege has the same for everyone: only weapons and runes that all players have */
  private offerSatchels() {
    const r = this.run, all = r.daily ? new Set(STARTER_PARTS) : r.unlocked, own = this.boughtRunes();
    const ready = own.find((m) => m === this.meta.ownRune) ?? own[0], first = ready ? [ready, ...own.filter((m) => m !== ready)] : [];
    const may = (m: ModId) => { const k = partKey('mod', m); return !r.banned.includes(k) && (r.daily ? !SEALED_PARTS.includes(k) : partKnown(this.meta, k) && !r.unlocked.has(k)); };
    const guns = new Set(ALL_DELIVERIES.filter((d) => all.has(partKey('delivery', d)) && !r.banned.includes(partKey('delivery', d))));
    // what the player owns stays out of the satchels as far as there is enough without it, so that all of it can be added; the one that lies ready always does
    let out = first.length; while (out > 1 && !enoughTrios(guns, (m) => may(m) && !first.slice(0, out).includes(m))) out--;
    const list = rollSatchels(r.seed, guns, (m) => may(m) && !first.slice(0, out).includes(m));
    if (!list.length) { for (const m of [...OLD_START, ...own]) if (!r.banned.includes(partKey('mod', m))) r.unlocked.add(partKey('mod', m)); return; } // forbidden down to nothing: then as it always was
    r.phase = 'draft'; r.draft = list.map((t) => ({ kind: 'satchel' as const, id: t.mods.join('+') })); r.own = ready ?? null;
  }
  /** runes bought in the Foundry that this run may use. The daily siege is the same for everyone, so there they count for nothing */
  private boughtRunes(): ModId[] {
    const r = this.run; if (!r.satchel || r.daily) return [];
    return ALL_MODS.filter((m) => { const k = partKey('mod', m); return !OLD_START.includes(m) && this.meta.unlocked.includes(k) && partKnown(this.meta, k) && !r.banned.includes(k); });
  }
  /** the player's own runes that can go into the satchel as a fourth: all they bought but what lies in one of the three anyway */
  ownRunes(): ModId[] {
    const there = new Set((this.run.draft ?? []).flatMap((c) => (c.kind === 'satchel' ? c.id.split('+') : [])));
    return there.size ? this.boughtRunes().filter((m) => !there.has(m)) : [];
  }
  pickOwn(m: string) { const k = this.ownRunes().find((x) => x === m); if (!k || k === this.run.own) return; this.run.own = k; this.autosave(); this.emit(); }
  /** a run that began with three runes is shown more of them: always after the first waves, later four times in five */
  private showRune(cards: DraftCard[], rerolls: number, hidden: Set<string>) {
    const r = this.run, sure = r.spoilWave <= SURE_RUNES, rnd = mulberry32(r.seed * 31 + r.spoilWave * 71 + rerolls * 13);
    const bought = this.boughtRunes(), owned = new Set(ALL_DELIVERIES.filter((d) => r.unlocked.has(partKey('delivery', d)))), near = new Set([...r.blueprints.map((b) => b.delivery), ...this.world.towers.map((t) => t.recipe.delivery)]);
    const useful = (c: DraftCard) => c.kind === 'part' && c.id.startsWith('mod:') && [...owned].some((d) => !INERT[c.id.slice(4) as ModId]?.[d]);
    if (cards.some(useful) || !sure && rnd() >= RUNE_SHARE) return;
    const m = rollRune(r.seed, r.spoilWave, rerolls, (x) => !hidden.has(partKey('mod', x)), owned, near, ALL_MODS, (x) => bought.includes(x));
    if (m) cards[Math.floor(rnd() * cards.length)] = { kind: 'part', id: partKey('mod', m) };
  }
  /** a rune reward holds at least one part the player can use: an element, a weapon, a rune that does something on a weapon they own, or half a trigger whose other half they have */
  private keepWord(cards: DraftCard[], rerolls: number, hidden: Set<string>) {
    const r = this.run, owned = new Set(ALL_DELIVERIES.filter((d) => r.unlocked.has(partKey('delivery', d)))), has = (cat: string) => [...r.unlocked].some((k) => k.startsWith(cat) && k !== 'when:none');
    const useful = (c: DraftCard) => { if (c.kind !== 'part') return false; const [cat, id] = c.id.split(':'); return cat === 'mod' ? [...owned].some((d) => !INERT[id as ModId]?.[d]) : cat === 'when' ? has('what:') : cat === 'what' ? has('when:') : true; };
    if (cards.some(useful)) return;
    const near = new Set([...r.blueprints.map((b) => b.delivery), ...this.world.towers.map((t) => t.recipe.delivery)]), m = rollRune(r.seed, r.spoilWave, rerolls, (x) => !hidden.has(partKey('mod', x)), owned, near, ALL_MODS);
    const rest = [...ALL_ELEMENTS.map((e) => partKey('element', e)), ...ALL_DELIVERIES.map((d) => partKey('delivery', d))].filter((k) => !hidden.has(k)), id = m ? partKey('mod', m) : rest[(r.seed + r.spoilWave + rerolls) % (rest.length || 1)];
    if (!id) return; // everything is won already
    let at = cards.length - 1; while (at > 0 && cards[at].kind === 'part') at--; // it takes the place of a card that is no part
    cards[cards[at].kind === 'part' ? cards.length - 1 : at] = { kind: 'part', id };
  }
  /** a draft that never offers Law-banned runes or runes still sealed in the Foundry */
  private rollSpoils(rerolls: number) {
    const r = this.run;
    const hidden = new Set(r.unlocked);
    for (const k of r.banned) hidden.add(k);
    for (const k of SEALED_PARTS) if (!partKnown(this.meta, k)) hidden.add(k);
    for (const k of closedParts(this)) hidden.add(k);
    const extra = runRules(r).cards + menaceCards(r.menacePay);
    const own = this.boughtRunes().map((m) => partKey('mod', m)), often = own.length ? { has: (k: string) => own.includes(k), times: OWN_OFTEN } : undefined;
    let cards = rollDraft(r.seed, r.spoilWave, hidden, r.relics, rerolls, extra, spoilOf(r.spoilWave), often);
    if (!open(this, 'crossroads')) { // a first siege: no bargains, and before runes only relics that explain themselves
      const fits = (c: DraftCard) => c.kind !== 'event' && c.kind !== 'ability' && (c.kind !== 'relic' || open(this, 'modifier') || PLAIN_RELICS.includes(c.id));
      const key = (c: DraftCard) => c.kind + ('id' in c ? c.id : ''), want = cards.length, out: DraftCard[] = [];
      for (let k = 0; k < 40 && out.length < want; k++) for (const c of k ? rollDraft(r.seed + k * 1009, r.spoilWave, hidden, r.relics, rerolls, extra, spoilOf(r.spoilWave)) : cards) if (out.length < want && fits(c) && !out.some((o) => key(o) === key(c))) out.push(c);
      cards = out;
    }
    if (r.satchel && spoilOf(r.spoilWave) !== 'road') this.showRune(cards, rerolls, hidden);
    // down to one element (Laws and Masters can forbid the rest): every draft offers a second until one is taken
    if (this.usableElements().length < 2 && !cards.some((c) => c.kind === 'part' && c.id.startsWith('element:'))) {
      const next = ALL_ELEMENTS.map((e) => partKey('element', e)).filter((k) => !hidden.has(k));
      if (next.length) cards[cards.length - 1] = { kind: 'part', id: next[(r.seed + r.spoilWave) % next.length] };
    }
    // a rune just opened by a goal is in the first draft that can hold it
    const pm = prog(this.meta), k = rerolls || r.daily ? undefined : pm.fresh.find((x) => x.includes(':') && !hidden.has(x));
    if (k) { pm.fresh = pm.fresh.filter((x) => x !== k); if (!cards.some((c) => c.kind === 'part' && c.id === k)) cards[0] = { kind: 'part', id: k }; }
    if (spoilOf(r.spoilWave) === 'rune') this.keepWord(cards, rerolls, hidden);
    if ((CARDS.second || r.satchel && TWO_RUNES.includes(r.spoilWave)) && open(this, 'modifier')) addSeconds(cards, r.seed, r.spoilWave, rerolls, hidden, r.unlocked);
    return cards;
  }
  skipDraft() {
    if (this.run.draft?.[0]?.kind === 'satchel') return; // a run needs its first runes
    const g = (60 + this.run.spoilWave * 15) * runRules(this.run).scrapMul;
    this.earn(g);
    this.nextSpoil();
    this.toast(`Scrapped the offer for ${g} gold`, 'info', 0);
    this.autosave();
    this.emit();
  }

  // ------------------------------------------------------------------ towers
  /** `moving`: a tower on its way elsewhere does not stand in its own way */
  /** the only places a tower can stand in this level; undefined: anywhere */
  get sites(): [number, number][] | undefined { const l = this.level; return l?.crystal && open(this, 'prism') ? [...l.sites!, l.crystal] : l?.sites; }
  /** the building spot of a level a click here means */
  siteAt(x: number, z: number): [number, number] | undefined {
    const l = this.level, first = l && !l.sites && !this.world.towers.length ? l.hints.find((h) => h.when === 'placing')?.spot : undefined; // the glowing spot of the very first tower
    return (this.sites ?? (first ? [first] : [])).map((s) => ({ s, d: Math.hypot(s[0] - x, s[1] - z) })).filter((q) => q.d < SITE_R).sort((a, b) => a.d - b.d)[0]?.s;
  }
  /** where a tower held over (x, z) goes: there, or on the nearest ground within 3 m that takes it, at about the same height; null when there is none */
  spotNear(x: number, z: number, moving = -1): [number, number] | null {
    if (this.canPlace(x, z, moving)) return [x, z];
    if (this.sites) return null; // a level's own spots catch the tower themselves
    const y = heightAt(this.map, x, z);
    for (let r = 0.5; r <= 3; r += 0.5) for (let k = 0, n = Math.round(r * 8); k < n; k++) {
      const a = (k / n) * Math.PI * 2, u = x + Math.cos(a) * r, v = z + Math.sin(a) * r;
      if (this.canPlace(u, v, moving) && Math.abs(heightAt(this.map, u, v) - y) < 3) return [u, v];
    }
    return null;
  }
  canPlace(x: number, z: number, moving = -1): boolean {
    const sites = this.sites;
    if (sites) { const s = this.siteAt(x, z); return !!s && !this.world.towers.some((t) => t.id !== moving && Math.hypot(t.x - s[0], t.z - s[1]) < 2); }
    [x, z] = this.siteAt(x, z) ?? [x, z];
    if (!canBuild(this.map, x, z)) return false;
    for (const t of this.world.towers) if (t.id !== moving && (t.x - x) ** 2 + (t.z - z) ** 2 < 3.6 * 3.6) return false;
    for (const m of this.world.smelters) if ((m.x - x) ** 2 + (m.z - z) ** 2 < 4.5 * 4.5) return false;
    return true;
  }

  // ------------------------------------------------------------------ economy
  smelterCost() { return PRICE.smelter[0] + PRICE.smelter[1] * this.world.smelters.length; }
  /** what one smelter pays at the end of wave `n` */
  smelterIncome(n = this.run.wave) { return 25 + 10 * Math.max(1, n + (this.level?.depth ?? 0)); }
  placeSmelter(x: number, z: number): boolean {
    const w = this.world;
    if (runRules(this.run).noSmelter) { this.toast('Cold Furnace: smelters cannot be built', 'bad'); return false; }
    if (w.smelters.length >= 4) { this.toast('At most 4 smelters', 'bad'); return false; }
    if (!this.canPlace(x, z)) { this.toast('Smelters need open buildable ground', 'bad'); return false; }
    const cost = this.smelterCost();
    if (w.gold < cost) { this.toast(`A smelter costs ${cost} gold`, 'bad'); return false; }
    w.gold -= cost;
    w.smelters.push({ id: w.smelterId++, x, z, paid: 0 });
    w.events.push({ t: 'land', x, y: heightAt(this.map, x, z), z, heavy: true });
    this.toast(`Smelter raised: +${this.smelterIncome(this.run.phase === 'wave' ? this.run.wave : this.nextWaveNumber)} gold after this wave, more after each later one`, 'good', 0);
    this.emit();
    return true;
  }

  /** towers of the recipe's kind (same weapon, same element) on the map, `except` one: a changed modifier is no new kind */
  copies(r: Recipe, except = -1) { return this.world.towers.reduce((n, t) => n + Number(t.id !== except && t.recipe.delivery === r.delivery && t.recipe.element === r.element), 0); }
  /** what a tower costs to build now: its parts, and COPY_STEP more for every one of its kind you own. The only price of a tower. */
  towerPrice(r: Recipe, except = -1) { return Math.round((recipeCost(r) * (1 + COPY_STEP * this.copies(r, except))) / 5) * 5; }
  /** the copy price in one sentence, for the build bar and the forge */
  copyLine(r: Recipe) {
    const name = towerName({ recipe: r }), n = this.copies(r);
    return `Each ${name} you own makes the next one cost ${Math.round(COPY_STEP * 100)}% more${n ? ` (you own ${n}: +${Math.round(n * COPY_STEP * 100)}%)` : ''}.`;
  }
  /** gold to rework a standing tower: what the new one costs over the old one, both priced among the towers you own, so a copy is no cheaper this way */
  reforgePrice(t: Tower, r: Recipe) { return Math.max(0, this.towerPrice(r, t.id) - this.towerPrice(t.recipe, t.id)) + REFORGE_FEE; }
  /** half the price of the parts a rework takes off, when it makes the tower no dearer */
  reforgeBack(t: Tower, r: Recipe) { return this.reforgePrice(t, r) > REFORGE_FEE ? 0 : Math.round(Math.max(0, recipeCost(t.recipe) - recipeCost(r)) * 0.5); }
  placeTower(recipe: Recipe, x: number, z: number): Tower | null {
    const cost = this.towerPrice(recipe);
    if (this.world.gold < cost) { this.toast('Not enough gold', 'bad'); return null; }
    if (!this.canPlace(x, z)) { this.toast(this.level?.sites ? 'Build on a glowing spot' : 'Cannot build there', 'bad'); return null; }
    [x, z] = this.siteAt(x, z) ?? [x, z];
    if (this.level?.crystal && recipe.delivery !== 'prism' && x === this.level.crystal[0] && z === this.level.crystal[1]) { this.toast('Only a Prism fits here', 'bad'); return null; }
    this.world.gold -= cost;
    const t = this.world.placeTower(recipe, x, z);
    (t as Tower & { invested?: number }).invested = cost;
    this.world.led.spend(t.id, cost);
    this.discover(t);
    if (this.run.phase === 'wave') this.noteTowers(); // it fights in this wave too
    this.emit();
    return t;
  }

  private discover(t: Tower) {
    const evo = evolutionOf(t.recipe);
    const had = t.evolution;
    t.evolution = evo?.name;
    if (had !== t.evolution) this.world.recompile(t);
    this.untried.delete(t.id);
    if (evo && !this.run.level && !this.meta.evolutions.includes(evo.id) && !this.run.handed.includes(recipeWord(t.recipe))) this.untried.set(t.id, this.work(t));
  }
  /** towers that match an Evolution nobody has seen yet, and the work they had done by then: it is discovered once such a tower has fought */
  private untried = new Map<number, number>();
  private work(t: Tower) { return t.damageDealt + (t.refracts ?? 0); }
  private discoverTried() {
    for (const [id, was] of this.untried) {
      const t = this.world.towerById(id), evo = t && evolutionOf(t.recipe);
      if (!evo || this.meta.evolutions.includes(evo.id)) { this.untried.delete(id); continue; }
      if (this.work(t) <= was) continue;
      this.untried.delete(id);
      this.meta.evolutions.push(evo.id);
      saveMeta(this.meta);
      this.toast(`✦ Evolution discovered: ${evo.name}! ${evo.blurb}`, 'epic', 0); // Chronicle only: the UI gives it a full-screen moment
    }
  }

  /** the paths and Keystones a tower can still use with this recipe; `back` go to the satchel */
  keeps(t: Tower, r: Recipe): { specs?: string[]; cores?: string[]; back: string[]; gone: string[] } {
    const fits = (id: string) => CORE_BY_ID[id]?.fits?.(r) !== false, kept = specsThatFit(t.specs ?? [], r.delivery);
    return { specs: t.specs && kept, cores: t.cores?.filter(fits), back: (t.cores ?? []).filter((id) => !fits(id)), gone: (t.specs ?? []).filter((id) => !kept.includes(id)) };
  }
  /** after a tower's recipe changed: what no longer fits comes out, and a lost path may be chosen again */
  private refit(t: Tower) {
    const k = this.keeps(t, t.recipe);
    if (!k.back.length && !k.gone.length) return;
    t.specs = k.specs; t.cores = k.cores;
    this.returnCores(k.back);
    if (k.back.length) this.toast(`${k.back.map((id) => CORE_BY_ID[id].name).join(' and ')} no longer fits and is back with your runes`, 'info', 1);
    if (k.gone.length) this.toast(`${k.gone.map((id) => SPEC_BY_ID[id]?.name ?? id).join(' and ')} ${k.gone.length > 1 ? 'do' : 'does'} not suit this tower. Choose a new path`, 'info', 1);
  }

  invested(t: Tower) { return (t as Tower & { invested?: number }).invested ?? recipeCost(t.recipe); }

  /** half of everything spent on it: building, upgrades and new parts */
  sellValue(t: Tower) { return Math.floor(this.invested(t) * SELL_SHARE); }
  /** a quarter of what was spent on it; never added to what it is worth */
  moveCost(t: Tower) { return Math.max(10, Math.round((this.invested(t) * MOVE_SHARE) / 5) * 5); }

  /** null when this tower can be moved now, else the reason in plain words */
  moveBlock(t: Tower): string | null {
    if (this.run.phase !== 'build') return 'Towers can only be moved between waves';
    return this.world.gold < this.moveCost(t) ? `Moving it costs ${this.moveCost(t)} gold` : null;
  }

  moveTower(id: number, x: number, z: number): boolean {
    const t = this.world.towerById(id);
    if (!t) return false;
    const no = this.moveBlock(t) ?? (this.canPlace(x, z, id) ? null : 'Cannot build there');
    if (no) { this.toast(no, 'bad'); return false; }
    this.world.gold -= this.moveCost(t);
    this.world.led.spend(id, this.moveCost(t));
    [x, z] = this.siteAt(x, z) ?? [x, z];
    this.world.moveTower(t, x, z);
    this.emit();
    return true;
  }

  /** Keystones are never lost with their tower: they go back in the satchel, ready for another one */
  private returnCores(ids: string[] | undefined) { for (const id of ids ?? []) this.run.cores[id] = (this.run.cores[id] ?? 0) + 1; }

  sellTower(id: number) {
    const t = this.world.towerById(id);
    if (!t) return;
    const refund = this.sellValue(t), back = t.cores?.length ?? 0;
    this.returnCores(t.cores);
    this.world.gold += refund;
    this.world.removeTower(id);
    this.toast(`Sold for ${refund} gold${back ? `. ${back === 1 ? 'Its Keystone is' : 'Both Keystones are'} yours again` : ''}`, 'info', back ? 1 : 0);
    this.emit();
  }

  levelCost(t: Tower) { return Math.round(36 * Math.pow(t.level, 1.3) * (this.run.road === 'forge' ? 0.65 : 1) * runRules(this.run).levels); }
  buyLevel(id: number) {
    const t = this.world.towerById(id);
    if (!t || t.level >= 10) return;
    const c = this.levelCost(t);
    if (this.world.gold < c) return;
    this.world.gold -= c;
    this.run.bought = true;
    (t as Tower & { invested?: number }).invested = this.invested(t) + c;
    this.world.led.spend(t.id, c);
    t.level++;
    this.world.recompile(t);
    this.discover(t);
    this.world.events.push({ t: 'levelup', towerId: t.id });
    noticeSteps(this);
    this.emit();
  }

  reforge(id: number, recipe: Recipe): boolean {
    const t = this.world.towerById(id);
    if (!t) return false;
    const why = recipe.delivery !== t.recipe.delivery && needWhy(this, { placing: null, selected: null, arming: null, grafting: null, routing: null, moving: id }, t.x, t.z, recipe);
    if (why) { this.toast(why, 'bad'); return false; }
    const cost = this.reforgePrice(t, recipe), back = this.reforgeBack(t, recipe);
    if (this.world.gold + back < cost) { this.toast('Not enough gold to reforge', 'bad'); return false; }
    // half the parts taken off come back, and come off what a sale pays: buying, reworking and selling never earns
    this.world.gold += back - cost;
    this.world.led.spend(id, cost - back);
    const keep2 = t.recipe.element2, redelivered = recipe.delivery !== t.recipe.delivery;
    t.recipe = { ...recipe, mods: [...recipe.mods], element2: keep2 };
    if (recipe.target) t.targetMode = toAim(recipe.target); // the forge's targeting stage
    (t as Tower & { invested?: number }).invested = Math.max(0, this.invested(t) + cost - REFORGE_FEE - back);
    if (redelivered) { t.link = -1; t.way = undefined; t.held = 0; // which way a cradle's boulders go says nothing about how a plate throws
      this.world.pruneRoutes(); this.world.autoRoute(t); if (recipe.delivery === 'prism') t.overclock = false; }
    this.refit(t);
    this.world.recompileAll();
    if (recipe.delivery === 'spring') this.world.plates.waysOf(t); // laid now, not when somebody first asks: by then a wall may lie there
    if (recipe.delivery === 'wrecker') this.world.wreckers.linesOf(t);
    this.discover(t);
    if (this.run.phase === 'wave') this.noteTowers();
    this.emit();
    return true;
  }

  /** has the player seen a circuit work? (the first-use hint stops) */
  taughtRoutes() { return prog(this.meta).taughtRoutes || this.world.stats.refractions > 150; }

  /** Refraction Circuits: route a tower into a Prism (-1: fire directly). Says why when it cannot. */
  routeTower(srcId: number, lensId: number): boolean {
    const w = this.world, src = w.towerById(srcId), lens = w.towerById(lensId);
    if (!src) return false;
    const block = lens ? w.routeBlock(src, lens) : null;
    if (lens && block) { this.toast(blockText(w, block, src, lens), 'bad', undefined, 'route'); return false; }
    if (!w.route(srcId, lens ? lensId : -1)) return false;
    if (lens) {
      this.toast(`${towerName(src)} now fires through the ${towerName(lens)}`, 'good', undefined, 'route');
      const p = prog(this.meta);
      if (!p.taughtRoutes) { p.taughtRoutes = true; saveMeta(this.meta); }
    }
    this.emit();
    return true;
  }

  graftCost() { return PRICE.absorb; }
  /** fuse tower b into tower a: a gains b's element as a second element and its modifiers (over its slots a little: absorb.ts). */
  graft(aId: number, bId: number): boolean {
    const a = this.world.towerById(aId), b = this.world.towerById(bId);
    if (!a || !b || a === b) return false;
    if (this.run.banned.includes('act:graft')) { this.toast('Purist’s Creed: towers cannot absorb others', 'bad'); return false; }
    if (this.world.gold < this.graftCost()) { this.toast(`Absorbing needs ${this.graftCost()} gold`, 'bad'); return false; }
    this.world.gold -= this.graftCost();
    const m = mergeTowers(a, b); // the same figures as the preview (game/absorb.ts)
    a.recipe = m.recipe; a.level = m.level;
    a.cores = m.cores;
    this.returnCores(m.back);
    (a as Tower & { invested?: number }).invested = this.invested(a) + this.invested(b);
    this.world.removeTower(bId);
    this.world.led.fuse(aId, bId, this.graftCost());
    this.world.recompileAll();
    this.discover(a);
    this.world.events.push({ t: 'absorb', x: b.x, y: b.y, z: b.z, x1: a.x, y1: a.y + a.muzzleY, z1: a.z, element: b.recipe.element }, { t: 'levelup', towerId: a.id });
    this.toast(`${towerName(a)} absorbed ${towerName(b)}`, 'epic', 0);
    this.emit();
    return true;
  }

  mutateCost() { return PRICE.mutate; }
  mutate(id: number) {
    const t = this.world.towerById(id);
    if (!t || t.mutation) return;
    if (this.world.gold < this.mutateCost()) { this.toast('Mutation needs 150 gold', 'bad'); return; }
    this.world.gold -= this.mutateCost();
    this.world.led.spend(id, this.mutateCost());
    const rnd = mulberry32(this.run.seed + id * 31 + this.run.wave);
    const extra = ALL_MODS.filter((m) => this.run.unlocked.has(partKey('mod', m)) || MODS[m].rarity >= 2).filter((m) => mayTake(t.recipe.mods, m));
    const m = extra[Math.floor(rnd() * extra.length)];
    t.recipe.mods.push(m);
    t.mutation = MUTATIONS[Math.floor(rnd() * MUTATIONS.length)];
    t.dmgMul = (t.dmgMul ?? 1) * 1.5;
    this.refit(t);
    this.world.recompileAll();
    this.discover(t);
    this.toast(`Mutation: ${MODS[m].name} + ${t.mutation}`, 'epic');
    this.emit();
  }

  /** a tool just handed over: the first one is on the house */
  private gift(id: PowerId) { return this.run.free.includes(id); }
  private spend(id: PowerId, gold: number) { const k = this.run.free.indexOf(id); if (k >= 0) this.run.free.splice(k, 1); else this.world.gold -= gold; }

  postCost() { return this.gift('post') ? 0 : PRICE.post[0] + PRICE.post[1] * this.world.posts.length; }
  postHp() { return Math.round(220 * (1 + this.nextWaveNumber * 0.22)); }
  postDmg() { return Math.round(26 * (1 + this.nextWaveNumber * 0.18)); }
  placePost(x: number, z: number, y?: number): boolean {
    const w = this.world;
    if (!w.canPost(x, z, y)) { this.toast(w.posts.length >= 4 ? 'At most 4 militia posts' : 'Militia hold a road, away from bridges, the gate and other posts', 'bad'); return false; }
    const cost = this.postCost();
    if (w.gold < cost) { this.toast(`A militia post costs ${cost} gold`, 'bad'); return false; }
    this.spend('post', cost);
    w.placePost(x, z, this.postHp(), this.postDmg(), y);
    this.toast('Militia muster on the road', 'good', 0);
    this.emit();
    return true;
  }
  /** after every wave the gates change over by themselves (maps with `gates`) */
  private turnGates() { const w = this.world; if (w.gate >= 0) { w.setGate(1 - w.gate); this.run.swung = false; } }
  /** what it costs to swing them once more before the next wave; swinging back is free and gives the gold back */
  gateCost() { return Math.round((40 + 8 * this.nextWaveNumber) / 5) * 5; }
  swingGates(): boolean {
    const w = this.world, r = this.run, c = this.gateCost();
    if (w.gate < 0 || r.phase !== 'build') { if (w.gate >= 0 && r.phase === 'wave') this.toast('The gates move only between waves', 'info', 0); return false; }
    if (!r.swung && w.gold < c) { this.toast('Not enough gold', 'bad'); return false; }
    if (r.swung) w.gold += c; else w.gold -= c;
    r.swung = !r.swung; w.setGate(1 - w.gate);
    this.emit();
    return true;
  }
  barricadeCost() { return this.gift('barricade') ? 0 : PRICE.barricade[0] + PRICE.barricade[1] * this.world.barricades.length; }
  barricadeHp() { return Math.round(400 * (1 + this.nextWaveNumber * 0.3)); }
  placeBarricade(x: number, z: number, y?: number): boolean {
    const w = this.world;
    if (!w.canBarricade(x, z, y)) { this.toast(w.barricades.length >= 6 ? 'At most 6 barricades' : 'Barricades go on a road, away from bridges, the gate and each other', 'bad'); return false; }
    const c = this.barricadeCost();
    if (w.gold < c) { this.toast('Not enough gold', 'bad'); return false; }
    this.spend('barricade', c);
    w.placeBarricade(x, z, this.barricadeHp(), y);
    this.emit();
    return true;
  }

  /** socket a harvested elite core into a tower (max CORE_SLOTS per tower, permanent) */
  socketCore(id: number, coreId: string) {
    const t = this.world.towerById(id);
    const r = this.run;
    if (!t || !CORE_BY_ID[coreId] || !(r.cores[coreId] > 0) || (t.cores?.length ?? 0) >= CORE_SLOTS) return;
    const ks = CORE_BY_ID[coreId];
    if (ks.fits && !ks.fits(t.recipe)) { this.toast(`${ks.name} fits ${ks.fitsText?.toLowerCase() ?? 'other towers'}`, 'bad'); return; }
    r.cores[coreId]--;
    t.cores = [...(t.cores ?? []), coreId];
    this.world.recompile(t);
    this.world.events.push({ t: 'levelup', towerId: t.id });
    this.toast(`${ks.icon} ${ks.name} socketed: ${ks.blurb}`, 'epic', 0);
    this.emit();
  }

  /** pick a specialisation for the tier the tower has reached (levels 3 / 6 / 9) */
  chooseSpec(id: number, specId: string) {
    const t = this.world.towerById(id);
    const sp = SPEC_BY_ID[specId];
    if (!t || !sp || pendingSpecTier(t.level, t.specs) !== sp.tier || !specFits(specId, t.recipe.delivery)) return;
    const specs = [...(t.specs ?? []), specId].sort((a, b) => (SPEC_BY_ID[a]?.tier ?? 0) - (SPEC_BY_ID[b]?.tier ?? 0));
    if (specsThatFit(specs, t.recipe.delivery).length < specs.length) return; // it would work against one the tower has: the card is not offered either
    t.specs = specs;
    this.world.recompile(t);
    this.world.events.push({ t: 'levelup', towerId: t.id });
    this.toast(`${sp.icon} ${sp.name}: ${cardText(sp, t.recipe.delivery, specs)}`, 'epic', 0);
    this.emit();
  }

  toggleOverclock(id: number) {
    const t = this.world.towerById(id);
    if (!t || t.disabled > 0 || t.recipe.delivery === 'prism') return;
    t.overclock = !t.overclock;
    this.emit();
  }

  cycleTarget(id: number) {
    const t = this.world.towerById(id);
    if (!t) return;
    if (t.recipe.delivery === 'spring') { if (!this.world.plates.turnTo(t)) this.toast('It can only throw one way from here'); this.emit(); return; }
    if (t.recipe.delivery === 'wrecker') { if (!this.world.wreckers.turnTo(t)) this.toast('It can only swing one way from here'); this.emit(); return; }
    if (t.recipe.delivery === 'boulder') { if (!this.world.boulders.turnTo(t)) this.toast('Its boulders can only go one way from here'); this.emit(); return; }
    t.targetMode = ALL_TARGETS[(ALL_TARGETS.indexOf(t.targetMode) + 1) % ALL_TARGETS.length];
    this.emit();
  }

  // ------------------------------------------------------------------ Cataclysm abilities
  /** lines of advice said once a run, and the stretch of it (wave and phase) in which each stays up (coach.ts) */
  lines: Record<string, string> = {};
  /** spells still at work, for the bar: when they end (world time) and how long they last */
  casts: Record<string, { end: number; time: number }> = {};
  castAbility(a: Ability, x: number, z: number, at?: number): boolean {
    const r = this.run;
    if (r.mana < a.cost || r.phase !== 'wave') return false;
    r.mana -= a.cost;
    r.deed.spells++;
    r.cast = true; r.castIn = r.wave;
    const w = this.world;
    const y = floorAt(this.map, x, z, at);
    const power = 60 + r.wave * 28;
    const time = { meteorstorm: METEOR_LAST, singularity: COLLAPSE_TIME * (w.relics.eventHorizon ? 1.5 : 1), zero: FREEZE_TIME }[a.id as string];
    if (time) this.casts[a.id] = { end: w.time + time, time };
    switch (a.id) {
      case 'meteorstorm':
        w.events.push({ t: 'cast', spell: 'meteor', element: 'fire', x0: x, y0: y + 30, z0: z + 10, x1: x, y1: y + 1, z1: z, power: 3 });
        for (let k = 0; k < METEORS; k++) {
          const ang = w.rnd() * Math.PI * 2, rad = w.rnd() * (k % 2 ? a.radius : METEOR_BLAST); // every other one falls near the click, or a boss could be missed; sim rng keeps runs reproducible
          const mx = x + Math.cos(ang) * rad, mz = z + Math.sin(ang) * rad;
          w.events.push({ t: 'meteorWarn', x: mx, y: floorAt(this.map, mx, mz), z: mz, radius: 4, delay: 0.6 + k * 0.15, element: 'fire' });
          w.schedule(mx, mz, 0.6 + k * 0.15, power * 2, METEOR_BLAST, 'fire', 0, 1, METEOR_SHARE);
        }
        break;
      case 'singularity':
        w.singularity(x, y + 3.5, z, a.radius, COLLAPSE_TIME, power * 0.8, 0);
        w.events.push({ t: 'cast', spell: 'tornado', element: 'gravity', x0: x, y0: y + 20, z0: z, x1: x, y1: y + 1, z1: z, power: 2 });
        break;
      case 'tempest': {
        w.events.push({ t: 'cast', spell: 'storm', element: 'lightning', x0: x, y0: y + 25, z0: z, x1: x, y1: y + 1, z1: z, power: 2 });
        const hits = w.near(x, z, spellReach(this, a)).slice(0, TEMPEST_MAX);
        let px = x, py = y + 18, pz = z;
        for (const i of hits) {
          const ny = w.hitY(i);
          w.events.push({ t: 'arc', x0: px, y0: py, z0: pz, x1: w.eX[i], y1: ny, z1: w.eZ[i], element: 'lightning' });
          w.hurt(i, power, 'lightning', 0, false, 1);
          px = w.eX[i]; py = ny; pz = w.eZ[i];
        }
        break;
      }
      case 'zero': {
        w.events.push({ t: 'nova', x, y: y + 1, z, radius: a.radius, element: 'frost' });
        w.events.push({ t: 'cast', spell: 'nova', element: 'frost', x0: x, y0: y + 1, z0: z, x1: x + 1, y1: y + 1, z1: z, power: 2 });
        for (const i of w.near(x, z, spellReach(this, a)).slice()) {
          if (ENEMY_TYPES[w.eType[i]].kind !== 'boss') { w.eFrozen[i] = FREEZE_TIME; w.led.iceBy[i] = 0; }
          w.hurt(i, power * 0.4, 'frost', 0, false, 1);
        }
        break;
      }
    }
    this.emit();
    return true;
  }

  // ------------------------------------------------------------------ tick
  /** run `realDt` seconds of battle at once (tools, tests, fast-forward); the game itself draws with frame() */
  update(realDt: number) {
    if (!this.live()) return;
    let dt = Math.min(realDt, 0.05) * this.speed;
    if (this.hitStop > 0) { this.hitStop -= realDt; dt *= BEAT; } // a heavy beat when a boss falls
    // sub-step at high speed for stable physics
    const steps = Math.ceil(dt / (1 / 30));
    this.runSteps(steps, dt / steps);
    this.uiTick(realDt);
  }

  /** fixed steps and what is drawn between them (clock.ts) */
  readonly clock = new StepClock();
  readonly blend = new Blend();
  /** `lateBy`: how much longer the frame really took than the `realDt` the game animates by */
  /** one drawn frame: as many fixed sim steps as it owes, so results never depend on the frame rate or the game speed */
  frame(realDt: number, lateBy = 0) {
    this.blend.end(); // only if the last frame failed half way
    if (!this.live()) return;
    if (this.marchUnseen()) { this.uiTick(realDt); return; }
    const slow = this.hitStop > 0 ? BEAT : this.slowFor > 0 ? 0.3 : 1;
    if (this.hitStop > 0) this.hitStop -= realDt; else if (this.slowFor > 0) this.slowFor -= realDt;
    const steps = this.clock.owe(realDt + lateBy, this.speed * slow);
    if (this.partOf !== this.world) { this.partOf = this.world; this.partsDone = this.partMs = this.partKills = 0; }
    for (let s = 0; s < steps && this.live(); s++) this.stepTo(STEP_PARTS);
    // a big battle's step is too much for one frame: the next one is under way as far as the time towards it has gone by
    if (this.live() && this.run.phase === 'wave' && this.world.aliveCount > SPREAD_FROM) this.stepTo(Math.min(STEP_PARTS - 1, Math.floor(this.clock.alpha * STEP_PARTS + 1e-6)));
    this.uiTick(realDt);
  }

  /** parts of the step under way that are done, in which world, what they cost and whom they killed */
  private partsDone = 0; private partOf: World | null = null; private partMs = 0; private partKills = 0;
  /** go on with the step under way until `to` parts of it are done; with all of them it counts */
  private stepTo(to: number) {
    if (this.partsDone >= to) return;
    const w = this.world, t0 = performance.now(), kills = w.stats.kills;
    if (this.partsDone === 0) this.blend.foes(w);
    while (this.partsDone < to) { if (this.partsDone === STEP_PARTS - 1) this.blend.rest(w); w.part(this.partsDone++, STEP); }
    this.partMs += performance.now() - t0; this.partKills += w.stats.kills - kills;
    if (to < STEP_PARTS) return;
    this.blend.done();
    this.clock.took(this.partMs);
    const killed = this.partKills;
    this.partsDone = this.partMs = this.partKills = 0;
    this.stepped(STEP, killed);
  }

  private live(): boolean { return !!this.run && !this.paused && (this.run.phase === 'wave' || this.run.phase === 'build'); }

  /** `steps` sim ticks of `step` seconds, then what the run makes of them */
  private runSteps(steps: number, step: number) {
    const killsBefore = this.world.stats.kills;
    if (this.partsDone && this.partOf === this.world) this.stepTo(STEP_PARTS); // never one step inside another
    for (let s = 0; s < steps; s++) this.world.tick(step);
    this.stepped(steps * step, this.world.stats.kills - killsBefore);
  }
  private stepped(dt: number, kills: number) {
    const r = this.run;
    this.resumed = false;
    while (this.world.announcements.length) { const text = this.world.announcements.shift()!; const c = classifyAnnouncement(text); this.toast(text, c.kind, c.tier, c.key); }
    while (this.world.coreDrops.length) {
      this.world.coreDrops.shift();
      if (!open(this, 'keystones')) continue;
      r.keystoneFinds++;
      this.toast(r.keystoneFinds > 1 ? `${r.keystoneFinds} Keystones found — choose after the wave` : 'Keystone found — choose one after the wave', 'epic', 3, 'keystone');
    }
    r.mana = Math.min(300, r.mana + (kills * 0.12 * (r.plan.thin ?? 1) + dt * 0.4) * (r.road === 'blood' ? 2 : 1));
    if (this.level?.ward && !this.lines.ward && this.warded()) { this.lines.ward = 'mana'; r.mana = Math.max(r.mana, ABILITIES.find((a) => a.id === 'meteorstorm')!.cost); } // whoever has spent it all can still answer
    if (r.phase === 'wave') {
      r.waveTime += dt;
      this.noticeCombos();
      if (this.world.lives <= 0) { r.phase = 'defeat'; this.closeBook(); if (r.level) this.losses[r.level] = (this.losses[r.level] ?? 0) + 1; else this.endRun(false); this.emit(); return; }
      if (!this.world.waveActive()) {
        this.toast(`Wave ${r.wave} cleared`, 'good', 0);
        this.held = true;
        try { this.finishWave(); } finally { this.held = false; }
        this.emit();
      }
    }
  }

  /** a combination seen for the first time: its name goes into the message slot once (ui/voice.ts). `at`: when it was first drawn */
  found: { id: ComboId; at: number } | null = null;
  /** when each combination first happened in this run, by wave */
  met: Partial<Record<ComboId, number>> = {};
  /** when this level's own combination first happened (world time) */
  metAt = -99;
  /** what was found before this run began: a level does not explain it again */
  knew: readonly string[] = [];
  private newCombos: ComboId[] = [];
  /** seconds of slow motion left: a level shows a combination once, slowly */
  private slowFor = 0;
  /** what the ledger counted since the last look. One name a wave; the others wait for the next time they happen */
  private noticeCombos(ended = false) {
    const n = this.world.led.comboN, p = prog(this.meta), show = this.level?.show; // a lesson names its own combination before any other
    for (let k = 0; k < COMBO_IDS.length; k++) {
      if (!n[k]) continue;
      const id = COMBO_IDS[k];
      if (this.met[id] === undefined) { this.met[id] = this.run.wave; if (this.level?.show === id) { this.slowFor = 3; this.metAt = this.world.time; } }
      if (!ended && n[k] < (ONCE.includes(id) || show === id ? 1 : 3)) continue; // a stray spark is no discovery yet
      if ((show && show !== id && !p.found.includes(show)) || p.found.includes(id) || this.newCombos.length) continue;
      this.found = { id, at: -1 };
      this.newCombos.push(id); p.found.push(id); saveMeta(this.meta);
      this.toast(`Combination found: ${COMBO_TEXT[id].name}`, 'epic', 0); // the Chronicle only
    }
  }
  private closeBook() {
    this.noticeCombos(true);
    const L = this.world.led;
    L.close(this.run.wave, this.world.towers);
    if (this.newCombos.length) L.waves[L.waves.length - 1].fresh = this.newCombos;
    this.newCombos = [];
  }

  /** something met for the first time ever: one line, one a wave (game/firsts.ts) */
  first: { id: string; text: string; page: string; at: number } | null = null;
  private firstWave = -1;
  private meet() {
    const wait = this.first; // something more urgent had the field until its moment was over
    if (wait && wait.at < 0 && !FIRSTS.find((q) => q.id === wait.id)?.when(this)) { untell(this, wait.id); this.first = null; this.firstWave = -1; }
    if (this.first || this.found || this.firstWave === this.run.wave) return;
    const f = firstMeeting(this); if (!f) return;
    this.first = { id: f.id, text: f.text, page: f.page, at: -1 }; this.firstWave = this.run.wave; saveMeta(this.meta);
  }

  /** the panels refresh five times a second */
  /** seconds played, whatever the game speed; a pause stops them */
  played = 0;
  private uiTick(realDt: number) {
    this.played += realDt;
    this.uiClock += realDt;
    this.goalClock += realDt;
    if (this.goalClock > 2) { this.goalClock = 0; if (this.run.phase === 'wave') this.announceGoals(); }
    if (this.uiClock > 0.2) { this.uiClock = 0; if (this.untried.size) this.discoverTried(); this.meet(); this.emit(); }
  }

  private endRun(win: boolean) {
    const r = this.run;
    this.discoverTried();
    const bonus = win ? 50 : 0;
    const mul = (r.relics.includes('bloodmoon') ? 1.5 : 1) * dangerEssence(r.danger);
    const earned = Math.round((r.essence + bonus) * mul);
    if (r.daily) this.meta.daily[r.daily] = Math.max(this.meta.daily[r.daily] ?? 0, win ? TOTAL_WAVES + 1 : r.wave);
    if (win && r.danger >= 5) this.meta.achievements = [...new Set([...this.meta.achievements, 'Ascendant'])];
    this.meta.essence += earned;
    r.essence = earned;
    this.meta.bestWave = Math.max(this.meta.bestWave, r.wave);
    const d = r.deed, t = this.tally(win);
    bankAbandoned(this.meta, d.id);
    this.meta.totalKills += t.kills - (d.booked?.kills ?? 0); // endless play goes on from a run that was counted when it was won
    if (win) this.meta.wins++;
    this.unlockAchievements();
    recordBestiary(this.meta, Array.from(this.world.killsByType, (n, k) => n - (d.bookedTypes[k] ?? 0)));
    const aim = everything(this.meta) ? aimOf(this.meta) : undefined;
    r.recap = recordRun(this.meta, { wave: r.wave, win, danger: r.danger, master: r.master, keystones: r.keystonesTaken, laws: r.laws.length, tally: t, booked: d.booked, paid: d.paid }, earned);
    if (!d.booked) turnAim(this.meta, aim, t);
    if (r.recap.opened) this.toast(`Danger ${r.recap.opened} is open: ${LADDER[r.recap.opened - 1].name}`, 'epic', 0);
    r.news = [];
    if (win) { d.booked = t; d.bookedTypes = Array.from(this.world.killsByType); }
    siegeOver(this.meta, win);
    saveMeta(this.meta);
    try { store.drop(SAVE_KEY); } catch { /* ignore */ }
  }

  private unlockAchievements() {
    const s = this.world.stats;
    const a = new Set(this.meta.achievements);
    if (s.kills >= 1000) a.add('Thousand Cuts');
    if (s.kills >= 10000) a.add('Ten Thousand Graves');
    if (s.fellToDeath >= 100) a.add('Mind the Gap');
    if (s.shatters >= 500) a.add('Brittle Bones');
    if (s.triggers >= 5000) a.add('Recursion Depth Exceeded');
    if (s.biggestHit >= 10000) a.add('Overkill');
    if (s.maxOnScreen >= 3000) a.add('Horde Compression');
    if (this.meta.evolutions.length >= 5) a.add('Mad Engineer');
    if (this.run.phase === 'victory') a.add('Cataclysm Averted');
    this.meta.achievements = [...a];
  }

  // ------------------------------------------------------------------ save / continue
  autosave() {
    const ph = this.run?.phase;
    // a finished run is never resumable; mid-wave the last save (taken as the wave began) stands
    if (this.run?.level || !ph || ph === 'victory' || ph === 'defeat' || ph === 'wave' || ph === 'menu') return;
    const kept = prog(this.meta).open; // interest and spoils come after the wave was noted: a run left now still counts them
    if (kept?.run === this.run.deed.id) { kept.tally = { ...this.tally(), feats: [...this.run.deed.feats] }; saveMeta(this.meta); }
    try {
      const r = this.run, w = this.world;
      store.set(SAVE_KEY, JSON.stringify({
        v: 1, seed: r.seed, land: this.map.seed, layout: r.layout, rev: this.map.rev, wave: r.wave, unlocked: [...r.unlocked], relics: r.relics, blueprints: r.blueprints,
        mana: r.mana, essence: r.essence, endless: r.endless, gold: w.gold, lives: w.lives, maxLives: w.maxLives, lastStand: w.lastStandUsed,
        gearSeen: r.gearSeen, adaptive: [...w.adaptive], lean: [...w.lean], equipRoad: [...w.equipRoad], biome: this.biome, phase: r.phase === 'draft' ? 'draft' : 'build', draft: r.draft,
        towers: w.towers.map((t) => ({ recipe: t.recipe, x: t.x, z: t.z, level: t.level, xp: t.xp, kills: t.kills, mutation: t.mutation, targetMode: t.targetMode, way: t.way, invested: this.invested(t), specs: t.specs, dmgMul: t.dmgMul, cores: t.cores, hp: w.towerHp(t), wrecked: t.wrecked })),
        barricades: w.barricades.map((b) => ({ x: b.x, y: b.y, z: b.z, hp: b.maxHp })),
        smelters: w.smelters.map((m) => ({ x: m.x, z: m.z, paid: m.paid })),
        posts: w.posts.map((p) => ({ x: p.x, y: p.y, z: p.z, hp: p.soldiers[0].maxHp, dmg: p.dmg })),
        stats: w.stats, danger: r.danger, hard: r.hard, harder: r.harder, satchel: r.satchel, own: r.own, daily: r.daily, cores: r.cores, road: r.road,
        bounty: r.bounty, greed: r.greed, sworn: r.sworn, menace: r.menace, menacePay: r.menacePay, hitStop: this.hitStop, world: w.snapshot(),
        laws: r.laws, banned: r.banned, keystoneFinds: r.keystoneFinds, keystoneOffer: r.keystoneOffer, keystonesTaken: r.keystonesTaken,
        master: r.master, keepsakes: r.keepsakes, deed: r.deed, free: r.free,
        champions: r.elitesKilled, killsByType: Array.from(w.killsByType), rerolls: r.rerolls, handed: r.handed, owed: r.owed, spoilWave: r.spoilWave, gate: w.gate, swung: r.swung, horde: w.aliveCount ? w.saveHorde() : undefined,
      }));
    } catch { /* ignore */ }
  }

  /** where the saved run is being fought, without loading it: the title screen shows that place */
  savedWorld(): { seed: number; layout?: number; biome: BiomeId; /** the wave it goes on with */ wave: number } | null {
    try { const s = JSON.parse(store.get(SAVE_KEY) ?? 'null'); return s && Number.isFinite(s.seed) ? { seed: Number.isFinite(s.land) ? s.land : s.seed, layout: s.layout, biome: s.biome ?? 'barrows', wave: (s.wave ?? 0) + 1 } : null; } catch { return null; }
  }

  hasSave() { try { return !!store.get(SAVE_KEY); } catch { return false; } }

  /** a save from before its map was rebuilt: what no longer stands on good ground moves to the nearest that is, walls and posts off the road are paid back */
  private newGround(s: Record<string, any>) {
    const w = this.world, put: { x: number; z: number; d: number }[] = [];
    let moved = 0;
    const settle = (t: { x: number; z: number }, gap: number) => {
      const ok = (x: number, z: number) => canBuild(this.map, x, z) && !put.some((q) => Math.hypot(q.x - x, q.z - z) < (gap + q.d) / 2);
      if (!ok(t.x, t.z)) for (let r = 1; r < 90; r++) {
        const n = Math.ceil(r * 5), a = Array.from({ length: n }, (_, k) => [t.x + Math.cos((k / n) * 6.2832) * r, t.z + Math.sin((k / n) * 6.2832) * r]).find(([x, z]) => ok(x, z));
        if (a) { t.x = a[0]; t.z = a[1]; moved++; break; }
      }
      put.push({ x: t.x, z: t.z, d: gap });
    };
    for (const t of s.towers) settle(t, 3.7);
    for (const m of s.smelters ?? []) settle(m, 5.3);
    const keep = (list: { x: number; z: number }[] = [], kept: unknown[] = [], ok: (x: number, z: number) => boolean, pay: number) => {
      for (let k = list.length - 1; k >= 0; k--) if (!ok(list[k].x, list[k].z)) { list.splice(k, 1); kept.splice(k, 1); w.gold += pay; moved++; }
    };
    keep(s.barricades, s.world?.barricades, (x, z) => w.canBarricade(x, z), PRICE.barricade[0] + PRICE.barricade[1]);
    keep(s.posts, s.world?.posts, (x, z) => w.canPost(x, z), PRICE.post[0] + PRICE.post[1]);
    // whoever was on the old roads goes on from as far along the new ones, and not from the middle of a hill; a road that is gone hands them to another
    const P = { x: 0, z: 0, tx: 0, tz: 0 };
    for (const e of s.horde ?? []) if (e[1] >= 0) { if (e[1] >= this.map.paths.length) e[1] %= this.map.rifts; const p = this.map.paths[e[1]]; e[7] = Math.max(0, Math.min(e[7], p.length - 40)); pathPoint(p, e[7], P); e[11] = P.x; e[12] = P.z; }
    (s.world?.posts ?? []).forEach((p: { soldiers: { x: number; y: number; z: number }[] }, k: number) => { for (const so of p.soldiers) so.y = floorAt(this.map, so.x, so.z, s.posts[k].y); });
    for (const b of s.world?.barricades ?? []) delete b.yaw; // it stands across the new road
    if (s.world) {
      const now = w.snapshot();
      Object.assign(s.world, { projectiles: [], fields: [], pending: [], corpses: [], corpseHues: [], bridgeHp: now.bridgeHp, bridgeMax: now.bridgeMax, bridgeDown: now.bridgeDown, bridgeGrace: now.bridgeGrace });
    }
    if (moved) this.toast('This battlefield was rebuilt: your towers moved to the nearest free ground', 'info', 0);
  }

  /** Essence of a saved run that could not be opened: said when the next one begins */
  private unread: number | null = null;
  loadSave(): boolean {
    try {
      const raw = store.get(SAVE_KEY);
      if (!raw) return false;
      const s = JSON.parse(raw);
      // a hole in these would spread: gold or Essence that is no number stays that way for good
      if (![s.seed, s.wave, s.mana, s.essence, s.gold, s.lives, s.maxLives, s.world ? s.world.time : 0].every(Number.isFinite) || ![s.unlocked, s.relics, s.blueprints, s.towers].every(Array.isArray)) throw new Error('parts missing');
      const old = s.danger === undefined; // from before Danger was one ladder
      this.newRun(s.seed, { danger: old ? stepOfBoth(s.ascension, pactPoints(s.pacts)) : s.danger, hard: old ? oldHardships(s.ascension, s.pacts) : s.hard, daily: s.daily ?? undefined, layout: s.layout ?? undefined, land: Number.isFinite(s.land) ? s.land : undefined, idle: true, loadout: { master: s.master ?? 'engineer', keepsakes: s.keepsakes ?? [] } });
      const r = this.run, w = this.world;
      r.wave = s.wave; r.unlocked = new Set(s.unlocked); r.relics = s.relics; r.blueprints = s.blueprints;
      r.cores = s.cores ?? {}; r.road = s.road ?? null; r.mana = s.mana; r.essence = s.essence; r.endless = s.endless; r.phase = s.phase === 'draft' && s.draft ? 'draft' : 'build'; r.draft = r.phase === 'draft' ? s.draft : null;
      r.bounty = s.bounty ?? 0; r.greed = s.greed ?? 0; r.sworn = s.sworn ?? 0; r.gearSeen = s.gearSeen ?? false; r.menace = s.menace ?? 0; r.menacePay = s.menacePay ?? 0;
      r.deed = { ...newDeeds(), ...(s.deed ?? {}) };
      for (const id of r.relics) RELIC_BY_ID[id]?.apply(w);
      r.harder = !!s.harder; r.satchel = !!s.satchel; r.own = r.satchel && ALL_MODS.includes(s.own) ? s.own : null; // an older run keeps its six runes and its rewards
      r.laws = s.laws ?? []; r.banned = s.banned ?? []; r.keystoneFinds = s.keystoneFinds ?? 0; r.keystoneOffer = s.keystoneOffer ?? null;
      r.keystonesTaken = s.keystonesTaken ?? 0;
      w.laws = [...r.laws];
      for (const id of r.laws) CORE_BY_ID[id]?.swear?.(w);
      w.gold = s.gold; w.lives = s.lives; w.maxLives = s.maxLives; w.lastStandUsed = !!s.lastStand;
      s.adaptive.forEach((v: number, i: number) => (w.adaptive[i] = v));
      (s.lean ?? []).forEach((v: number, i: number) => (w.lean[i] = v)); // absent in older saves
      (s.equipRoad ?? []).forEach((v: number, i: number) => (w.equipRoad[i] = v));
      this.biome = s.biome;
      w.surface.setBiome(this.map, this.biome);
      Object.assign(w.stats, s.stats);
      r.elitesKilled = s.champions ?? 0; r.rerolls = s.rerolls ?? 0; r.owed = s.owed ?? []; r.spoilWave = s.spoilWave ?? s.wave; r.handed = s.handed ?? r.handed;
      w.killsByType.set(s.killsByType ?? r.deed.bookedTypes); // an older save: at least what was booked when the run was won
      const rebuilt = (s.rev ?? 0) !== this.map.rev;
      if (rebuilt) this.newGround(s);
      for (const tt of s.towers) {
        const t = w.placeTower(tt.recipe, tt.x, tt.z);
        t.level = tt.level; t.xp = tt.xp; t.kills = tt.kills; t.mutation = tt.mutation; t.targetMode = toAim(tt.targetMode); t.way = tt.way; t.specs = tt.specs; t.dmgMul = tt.dmgMul; t.cores = tt.cores;
        (t as Tower & { invested?: number }).invested = tt.invested;
        w.recompile(t);
        if (tt.hp !== undefined) { t.maxHp = w.towerMaxHp(t); t.hp = tt.hp; }
        if (tt.wrecked) { t.wrecked = true; t.hp = 0; t.disabled = 1e9; }
        this.refit(t); w.recompile(t); // a save from when what did not fit stayed in
        this.discover(t);
      }
      for (const b of s.barricades ?? []) w.placeBarricade(b.x, b.z, b.hp, b.y);
      for (const p of s.posts ?? []) w.placePost(p.x, p.z, p.hp, p.dmg, p.y);
      for (const m of s.smelters ?? []) w.smelters.push({ id: w.smelterId++, x: m.x, z: m.z, paid: m.paid ?? 0 });
      if (s.world) w.restore(s.world); // clocks, bridges, tower runtime and ids, soldiers, shots in flight
      if (rebuilt) for (const t of w.towers) { const to = t.link !== undefined && t.link >= 0 ? w.towerById(t.link) : undefined; if (to && w.routeBlock(t, to) === 'range') t.link = -1; }
      w.led.load(s.world?.ledger, w.towers, s.wave);
      if (!s.world?.ledger) for (const t of w.towers) w.led.spend(t.id, this.invested(t));
      this.hitStop = s.hitStop ?? 0;
      w.setGate(s.gate >= 0 ? s.gate : 1); r.swung = !!s.swung;
      r.plan = this.planFor(this.nextWaveNumber, r.seed, r.greed);
      r.opened = []; r.free = s.free ?? [];
      if (s.horde?.length) { w.loadHorde(s.horde); this.startWave(); this.resumed = true; } // left after calling a wave early: straight back into it
      this.emit();
      return true;
    } catch (e) {
      console.warn('save corrupt', e);
      this.unread = 0;
      try { // the run is over, what it earned is not lost
        const s = JSON.parse(store.get(SAVE_KEY)!), won = Math.round((s.essence > 0 && s.essence < 1e5 ? s.essence : 0) * dangerEssence(clampDanger(s.danger ?? stepOfBoth(s.ascension, pactPoints(s.pacts)))));
        if (won) { this.meta.essence += won; this.unread = won; saveMeta(this.meta); }
      } catch { /* not even that can be read */ }
      try { store.drop(SAVE_KEY); } catch { /* */ }
      return false;
    }
  }

  // ------------------------------------------------------------------ Keystones
  /** turn one pending find into a 1-of-N choice */
  private offerKeystone() {
    const r = this.run;
    if (r.keystoneFinds <= 0 || r.keystoneOffer) return;
    const rnd = mulberry32(r.seed * 31 + r.wave * 7717 + r.keystonesTaken * 131 + r.keystoneFinds);
    r.keystoneOffer = rollKeystoneOffer(rnd, keystonePool(this.meta).filter((id) => { if (CORE_BY_ID[id]?.kind === 'law' && !LAW_WAVES.includes(r.wave)) return false; const to = CORE_BY_ID[id]?.turns?.[1]; return !to || !r.banned.includes(to); }), r.laws, runRules(r).keystoneChoices, this.world.towers.map((t) => t.recipe));
    const pm = prog(this.meta);
    const fresh = r.daily ? undefined : pm.fresh.find((x) => CORE_BY_ID[x] && !r.laws.includes(x));
    if (fresh) { pm.fresh = pm.fresh.filter((x) => x !== fresh); if (!r.keystoneOffer.includes(fresh)) r.keystoneOffer[0] = fresh; }
    for (const id of r.keystoneOffer) if (!pm.seenKeystones.includes(id)) pm.seenKeystones.push(id);
    saveMeta(this.meta);
  }

  /** take Keystone `i` from the offer: a Socket goes to the satchel, a Law is sworn at once. -1 melts it for Essence. */
  chooseKeystone(i: number) {
    const r = this.run, w = this.world;
    const id = r.keystoneOffer?.[i];
    if (!r.keystoneOffer) return;
    r.keystoneOffer = null;
    r.keystoneFinds = Math.max(0, r.keystoneFinds - 1);
    const ks = id ? CORE_BY_ID[id] : undefined;
    if (!ks) { r.essence += 3; this.toast('The Keystone melts into Essence', 'info', 0); }
    else {
      r.keystonesTaken++;
      if (ks.kind === 'socket') { r.cores[id!] = (r.cores[id!] ?? 0) + 1; this.fresh = `core:${id}`; this.unseen.add(this.fresh); }
      else {
        r.laws.push(ks.id);
        w.laws = [...r.laws];
        ks.swear?.(w);
        for (const b of ks.bans ?? []) { r.unlocked.delete(b); if (!r.banned.includes(b)) r.banned.push(b); }
        // the Law remakes what you own of the forbidden part, so swearing it is never free and never a loss
        if (ks.turns) {
          if (!r.banned.includes(ks.turns[1])) r.unlocked.add(ks.turns[1]);
          for (const t of w.towers) {
            const next = turnRecipe(ks, t.recipe);
            if (next === t.recipe) continue;
            for (const m of t.recipe.mods) if (!next.mods.includes(m)) w.gold += MODS[m].cost; // parts the new weapon cannot use
            const moved = next.delivery !== t.recipe.delivery;
            t.recipe = next;
            if (moved) { t.link = -1; w.pruneRoutes(); w.autoRoute(t); }
            this.refit(t);
            w.events.push({ t: 'levelup', towerId: t.id });
          }
          r.blueprints = r.blueprints.map((b) => turnRecipe(ks, b));
        }
        r.blueprints = r.blueprints.map((b) => this.sanitize(b));
        w.recompileAll();
        for (const t of w.towers) this.discover(t);
        this.toast(`New rule for this run: ${ks.name}`, 'epic', 0);
      }
    }
    if (r.keystoneFinds > 0) this.offerKeystone();
    this.autosave();
    this.emit();
  }

  /** rework a blueprint so it only uses runes this run still allows (after a Law or a Master's ban) */
  sanitize(b: Recipe): Recipe {
    const un = this.run.unlocked, ok = (cat: string, id: string) => un.has(partKey(cat as 'mod', id));
    const firstOf = <T extends string>(cat: string, all: readonly T[], cur: T) => ok(cat, cur) ? cur : all.find((x) => ok(cat, x)) ?? cur;
    const out: Recipe = { ...b, mods: b.mods.filter((m, i) => ok('mod', m) && mayTake(b.mods.slice(0, i), m)) };
    out.delivery = firstOf('delivery', ALL_DELIVERIES, b.delivery);
    out.element = firstOf('element', ALL_ELEMENTS, b.element);
    if (out.when !== 'none' && (!ok('when', out.when) || !ok('what', out.what))) { out.when = 'none'; out.what = 'nova'; }
    return out;
  }

  /** a rack without its runes may hold the same tower twice */
  private distinct(list: Recipe[]): Recipe[] { return this.run.satchel ? list.filter((b, i) => list.findIndex((x) => recipeWord(x) === recipeWord(b)) === i) : list; }

  /** Master, Danger and Keepsakes chosen before the run (run once from newRun) */
  private applyLoadout() {
    const r = this.run, w = this.world;
    const m = MASTER_BY_ID[r.master] ?? MASTER_BY_ID.engineer;
    for (const k of m.parts ?? []) r.unlocked.add(k);
    for (const b of m.bans ?? []) { r.unlocked.delete(b); r.banned.push(b); }
    for (const id of m.relics ?? []) { const rel = RELIC_BY_ID[id]; if (rel) { r.relics.push(id); rel.apply(w); } }
    if (m.gold) w.gold += m.gold;
    if (m.slots) w.bonuses.extraSlots += m.slots;
    const dLives = (m.maxLives ?? 0) + runRules(r).lives;
    if (dLives) { w.maxLives += dLives; w.lives = Math.min(w.lives, w.maxLives); }
    if (m.blueprints) {
      const ok = r.satchel ? this.distinct(m.blueprints.map((b) => this.sanitize(b))) : m.blueprints.filter((b) => this.recipeUnlocked(b));
      if (ok.length) r.blueprints = ok.map((b) => ({ ...b, mods: [...b.mods] }));
    } else r.blueprints = this.distinct(r.blueprints.map((b) => this.sanitize(b)));
    if (r.keepsakes.includes('locket')) r.keystoneFinds++;
    if (r.keepsakes.includes('notes')) {
      const cand = SEALED_PARTS.concat(['mod:bounce', 'mod:return', 'mod:orbit', 'mod:homing', 'mod:giant', 'element:arcane', 'element:poison', 'element:gravity', 'delivery:beam', 'delivery:mine'])
        .filter((k) => !r.unlocked.has(k) && !r.banned.includes(k));
      const k = cand[Math.floor(mulberry32(r.seed * 3 + 1)() * cand.length)];
      if (k) r.unlocked.add(k);
    }
    w.recompileAll();
  }

  // ------------------------------------------------------------------ meta
  buyMetaUnlock(key: string, cost: number) {
    if (!partKnown(this.meta, key)) return;
    if (this.meta.essence < cost || this.meta.unlocked.includes(key)) return;
    this.meta.essence -= cost;
    this.meta.unlocked.push(key);
    saveMeta(this.meta);
    this.emit();
  }

  compile(r: Recipe, level = 1) { return compileRecipe(r, level, this.world?.bonuses); }
  partCat = partCategory;
  abilities = ABILITIES;
}
