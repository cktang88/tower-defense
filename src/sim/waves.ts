// Wave composition: escalating from ~40 goblins to tens of thousands across three acts,
// with elites (Diablo-style affixes), bosses, and adaptive resistance to your favourite element.
import { ENEMY_INDEX, AFFIX, ENEMY_TYPES, type EnemyKind } from './enemies';
import { mulberry32 } from './rng';
import { TRAIT_BULWARK, TRAIT_CENSER } from './surface';
import type { World } from './world';
import { ALL_ELEMENTS, ELEMENT_INDEX, type ElementId } from './components';

export const WAVES_PER_ACT = 7;
export const ACTS = 3;
export const TOTAL_WAVES = WAVES_PER_ACT * ACTS;

export interface WavePlan {
  number: number; // 1-based overall
  act: number; // 1..3 (4+ = endless)
  boss: boolean;
  /** hpMul: optional per-group override of the wave's hpMul (bosses keep their own curve) */
  groups: { kind: EnemyKind; count: number; affix: number; path: number; start: number; interval: number; hpMul?: number; /** the siege column, which Menace reinforces */ siege?: boolean; /** counter-trait worn by the whole group: ELEMENT_INDEX + 1 */ equip?: number }[];
  total: number;
  hpMul: number;
  /** extra hp for ogres and champions: part of the crowd discount handed back */
  heavyMul: number;
  /** bodies of the full horde each foe stands for (thinOf) */
  thin: number;
  goldMul: number;
  label: string;
  elites: number;
  /** pace of all who walk, against their usual one, and of the Warlords on top */
  march?: number; lord?: number;
  /** companies of kinds that cover each other come down every road at once */
  companies?: boolean;
  /** what marches down each road (index = path), for the wave preview: a theme or the mixed host */
  lanes: LanePlan[];
  /** kinds that come in force in the next two waves; their scouts are in this one */
  gathers?: Gathering[];
}

/** one road's share of a wave: its theme (null = the mixed host) and a headline such as "400 imps" */
export interface LanePlan {
  path: number;
  theme: LaneThemeId | null;
  name: string; // "Bone Legion", or "Mixed host"
  kind: EnemyKind | null; // the theme's signature enemy
  count: number; // bodies of the signature kind on this road (all bodies when mixed)
  bodies: number; // everything on this road, squads and elites included
  fliers: number; // how many of them fly straight for the gate instead of taking the road
  main: boolean; // the main thrust: this road carries the biggest share of the wave
  headline: string; // "400 imps", "60 skeletons", "180 mixed"
  /** foes on this road that march equipped against an element (see TRAITS in surface.ts) */
  equipped?: { element: ElementId; count: number };
  /** shield-bearers on this road (TRAIT_BULWARK): foes behind them take little from blasts */
  bulwarks: number;
  /** censer-bearers on this road (TRAIT_CENSER): long-range towers cannot see the foes around them */
  censers: number;
}

/** what an answer has to cope with: two themed roads in one wave never ask the same question */
export type LaneClass = 'horde' | 'undead' | 'flyers' | 'heavies' | 'buried';
export type LaneThemeId = 'tide' | 'bone' | 'wings' | 'iron' | 'delve' | 'rime' | 'hex' | 'wall' | 'smoke';
/**
 * Themed lanes (Bloons-style): a road whose host is ~90% one kind, so an element's strengths and
 * blind spots decide the lane. `verb` is the answer the theme asks for (for the preview and docs).
 */
export const LANE_THEMES: Record<LaneThemeId, { name: string; act: number; cls: LaneClass; kinds: Partial<Record<EnemyKind, number>>; verb: string }> = {
  // the first kind listed is the theme's signature (the preview's headline)
  tide:  { name: 'Goblin Tide',     act: 1, cls: 'horde',   kinds: { goblin: 1 },                                verb: 'Crowds of weak enemies: use chains and blasts.' },
  bone:  { name: 'Bone Legion',     act: 1, cls: 'undead',  kinds: { skeleton: 1 },                              verb: 'Undead resist poison and ignore burning roads: blast or shock them.' },
  wings: { name: 'Black Wings',     act: 1, cls: 'flyers',  kinds: { imp: 1 },                                   verb: 'Flyers over the cliffs, nearly fire-proof, out of reach of the militia: shock them, or drag them down with gravity. Goblins run below them.' },
  iron:  { name: 'Armoured Column', act: 1, cls: 'heavies', kinds: { orc: 1, ogre: 0.12, juggernaut: 0.02 },     verb: 'Armour stops much of every hit. Lightning ignores it.' },
  // a phalanx: one legionary in four carries a tower shield (TRAIT_BULWARK), so blast towers need a partner here.
  // Bearers must be the kind they cover: a horde of goblins outruns brutes with shields
  wall:  { name: 'Shield-wall',     act: 1, cls: 'undead',  kinds: { skeleton: 1 },                              verb: 'A phalanx: blasts from the front die on its shields. Snipe, rail or beam the bearers, or strike from behind.' },
  // one goblin in ten swings a censer (TRAIT_CENSER): the wall's twin, it punishes range as the wall punishes blasts
  smoke: { name: 'Smoke Host',      act: 2, cls: 'horde',   kinds: { goblin: 1 },                                verb: 'Towers further than 8 m cannot see into the smoke: use pulses, mines or familiars. Kill a bearer and its smoke is gone.' },
  delve: { name: 'Burrower Swarm',  act: 2, cls: 'buried',  kinds: { burrower: 1 },                              verb: 'Untargetable while buried: ice forces them up; mines wait for them.' },
  rime:  { name: 'Rime Host',       act: 2, cls: 'flyers',  kinds: { wraith: 1 },                                verb: 'Undead flyers that dodge shots and cannot be poisoned: use beams, or drag them down with gravity. Legionaries march below them.' },
  hex:   { name: 'Hex Coven',       act: 2, cls: 'undead',  kinds: { shaman: 0.12, skeleton: 0.88 },             verb: 'Shamans ward the legion: burst the wards or snipe the shamans.' },
};
/** themes built but kept out of real waves until they are drawn: a rule nobody can see reads as a bug */
export const HELD_THEMES: ReadonlySet<LaneThemeId> = new Set<LaneThemeId>();
/** elements the bulk of a themed road shrugs off (>= 40% resistance), for the preview's "wrong tool here" icons */
export function laneResists(l: LanePlan): ElementId[] {
  if (!l.theme) return [];
  const out = new Set<ElementId>();
  for (const [kind, w] of Object.entries(LANE_THEMES[l.theme].kinds) as [EnemyKind, number][]) {
    if (w < 0.5 && kind !== l.kind) continue;
    for (const [e, r] of Object.entries(ENEMY_TYPES[ENEMY_INDEX[kind]].resist) as [ElementId, number][]) if (r >= 0.4) out.add(e);
    if (ENEMY_TYPES[ENEMY_INDEX[kind]].undead) out.add('poison');
  }
  return [...out];
}
const PLURAL: Record<EnemyKind, string> = {
  goblin: 'goblins', orc: 'brutes', skeleton: 'skeletons', imp: 'imps', ogre: 'ogres', burrower: 'burrowers',
  shaman: 'shamans', boss: 'warlords', wraith: 'wraiths', juggernaut: 'juggernauts',
};
/** themed lanes by position in the act: 0 = all mixed, 1-2 = that many themed roads, 3 = every road, 'all' = one theme everywhere */
const LANE_PATTERN: (number | 'all')[] = [0, 1, 2, 0, 'all', 2, 0];

/** the horde the health curve is written for: ×1.335 a wave to ~12,800 bodies at wave 21, ×1.25 beyond */
function classicCount(n: number): number {
  const early = 1 + Math.max(0, 8 - n) / 7; // ×2.0 at wave 1, fading to ×1 at wave 8
  const base = 36 * Math.pow(1.335, Math.min(n, TOTAL_WAVES) - 1) * Math.max(1.1, early);
  return base * Math.pow(1.25, Math.max(0, n - TOTAL_WAVES));
}
/**
 * Enemy count curve. Act 1 opens as a swarm (~70 bodies at wave 1, ~230 by the first boss), climbs ×1.335 a wave to
 * ~2,250 at wave 15, then ×1.2 to ~6,700 at 21 and ×1.1 in endless. A road holds about 2,400 foes shoulder to
 * shoulder; past that they only sink into each other, so late hordes grow in health instead (thinOf).
 */
export function waveCount(n: number): number {
  return Math.round(classicCount(Math.min(n, FULL_ROAD)) * Math.pow(1.2, Math.max(0, Math.min(n, TOTAL_WAVES) - FULL_ROAD)) * Math.pow(1.1, Math.max(0, n - TOTAL_WAVES)));
}
const FULL_ROAD = 15;
/** how many bodies of the classic horde each foe of wave n stands for: its share of the health, and of the mana */
export const thinOf = (n: number) => Math.max(1, classicCount(n) / waveCount(n));

const ROSTER: Record<number, [EnemyKind, number][]> = {
  1: [['goblin', 10], ['orc', 2], ['imp', 1.2], ['skeleton', 2], ['shaman', 0.25]],
  2: [['goblin', 8], ['skeleton', 4], ['orc', 3], ['imp', 2], ['shaman', 1.4], ['burrower', 1.5], ['wraith', 1.5]],
  3: [['goblin', 8], ['skeleton', 4], ['orc', 4], ['imp', 3], ['shaman', 1.6], ['burrower', 2.5], ['wraith', 2.5], ['ogre', 0.35], ['juggernaut', 0.1]],
};

const AFFIX_POOL = [AFFIX.shielded, AFFIX.vampiric, AFFIX.splitter, AFFIX.hasted, AFFIX.frozenSoul, AFFIX.teleporter, AFFIX.molten];

const HEAVY_KEEP = 0.25; // share of the crowd discount (as an exponent) that ogres and champions do not take
const BOSS_HP = 1.1; // bosses keep their own hp curve: a weapon made for one enemy fells them in time, crowd weapons alone do so at the gate, if at all
/**
 * Per-enemy hp growth before the crowd discount: 1.11x/wave through act 1's opening, a steep
 * 1.24x/wave across waves 7-12 (act 2 is where a build has to come together), then 1.13x/wave in
 * act 3, where broken combos are meant to catch up and break the horde back.
 */
/**
 * How hard each wave leans on top of that curve: act 1 opens gently, every act builds up, peaks at its fifth wave,
 * takes a breath and ends on its boss, and the next one starts a notch above where the last began, not at its peak.
 */
const RAMP = [
  0.75, 0.8, 0.9, 1, 1.15, 1, 1.1,
  1.2, 1.4, 1.5, 1.7, 1.9, 1.6, 1.8,
  1.6, 1.6, 1.7, 1.8, 2, 1.8, 1.9,
];
const lean = (n: number) => RAMP[Math.min(n, RAMP.length) - 1];
function hpGrowth(n: number) {
  const a = Math.min(n, 6) - 1, b = Math.max(0, Math.min(n, 12) - 6), c = Math.max(0, n - 12);
  return Math.pow(1.11, a) * Math.pow(1.24, b) * Math.pow(1.13, c);
}

/** The harder horde and the smaller Heart (docs/design/balance-runs.md): what a siege has that is neither a player's first nor was begun before them.
 *  Balance runs turn single ones with PUSHSET (tools/balance/bot.mts); `on: false` is the horde as it was. */
export const PUSH = {
  /** companies (kinds that cover each other, on every road at the same moment, so that no single answer clears a road) from this wave on, so many a wave, and how big */ from: 8, on: true, times: 4, size: 1.25,
  /** health by act */ hp: [1, 1.35, 1.7], /** pace by act of all who walk */ march: [1, 1.05, 1.12],
  /** health by act of the bosses */ boss: [0.85, 2.4, 2.1], /** and their own pace */ lord: [0.75, 1, 1],
  /** a pack of fast burrowers in waves 3 to 6, this many times the usual size */ early: 3,
  /** a flock takes half a minute to arrive */ spread: true, /** scouts of the kinds that gather */ scouts: false,
  /** lives a siege begins with */ lives: 70, /** health on single maps, by layout: The Braid */ maps: { 7: 0.85 } as Record<number, number>,
};

/** what comes through the air ends runs at one blow: at most this share of a wave's lives. The rest of the flock walks, as many lives and as much health */
export const AIR = { share: 0.5, /** in these waves flyers come from one side only, the same in both: the first answer to them pays twice */ oneSide: [7, 8] };
const AFOOT: Partial<Record<EnemyKind, EnemyKind>> = { wraith: 'skeleton', imp: 'goblin' };
const livesIn = (gs: WavePlan['groups']): number => gs.reduce((a, g) => a + g.count * ENEMY_TYPES[ENEMY_INDEX[g.kind]].lives * (g.affix & AFFIX.champion ? 2 : 1), 0);
const inAir = (gs: WavePlan['groups']): WavePlan['groups'] => gs.filter((g) => ENEMY_TYPES[ENEMY_INDEX[g.kind]].flying);
/** share of a wave's lives that comes through the air */
export const airShare = (plan: Pick<WavePlan, 'groups'>): number => livesIn(inAir(plan.groups)) / Math.max(1, livesIn(plan.groups));
/** takes what is too much out of the air, evenly from every flock, and returns those who walk instead, with their health next to the kind's own */
function land(groups: WavePlan['groups']): { group: WavePlan['groups'][number]; hp: number }[] {
  const flocks = inAir(groups).filter((g) => !g.affix && g.count >= 8), over = livesIn(inAir(groups)) - livesIn(groups) * AIR.share, share = over / livesIn(flocks);
  if (over <= 0 || !flocks.length) return [];
  const walk = flocks.map((g) => {
    const kind = AFOOT[g.kind]!, a = ENEMY_TYPES[ENEMY_INDEX[g.kind]], b = ENEMY_TYPES[ENEMY_INDEX[kind]], each = a.lives / b.lives;
    const down = Math.min(g.count - 1, Math.ceil(g.count * share)), count = down * each, span = g.interval * g.count;
    g.count -= down; g.interval = span / g.count;
    return { group: { ...g, kind, count, interval: span / count }, hp: a.hp / each / b.hp };
  });
  groups.push(...walk.map((q) => q.group));
  return walk;
}

/** kinds that end runs when nothing on the field answers them: too fast and high, too heavy, or out of reach */
const GATHER: EnemyKind[] = ['imp', 'wraith', 'burrower', 'ogre', 'juggernaut'];
export interface Gathering { kind: EnemyKind; count: number; wave: number; path: number }
/** what wave n is mostly about, if that is one of the dangerous kinds: a quarter of all it could cost, heavies counted threefold for their armour */
function force(n: number, seed: number, greed: number, roads: number, byWave: boolean): Gathering | null {
  if (n < 6 || n > TOTAL_WAVES) return null;
  const p = planWave(n, seed, greed, roads, byWave, HELD_THEMES, false, false), of = (g: WavePlan['groups'][number]) => { const d = ENEMY_TYPES[ENEMY_INDEX[g.kind]]; return g.hpMul === undefined ? g.count * d.lives * (d.speed < 2.2 ? 3 : 1) : 0; };
  let best: Gathering | null = null, top = Math.max(25, p.groups.reduce((s, g) => s + of(g), 0) * 0.25);
  for (const kind of GATHER) {
    const mine = p.groups.filter((g) => g.kind === kind && g.hpMul === undefined), v = mine.reduce((s, g) => s + of(g), 0);
    if (v >= top) { top = v; best = { kind, count: mine.reduce((s, g) => s + g.count, 0), wave: n, path: mine.sort((a, b) => b.count - a.count)[0].path }; }
  }
  return best;
}
/** a kind that comes in force in wave n and did not in the two before */
export function gathering(n: number, seed: number, greed = 0, roads = 3, byWave = false): Gathering | null {
  const q = force(n, seed, greed, roads, byWave);
  return q && force(n - 1, seed, greed, roads, byWave)?.kind !== q.kind && force(n - 2, seed, greed, roads, byWave)?.kind !== q.kind ? q : null;
}
/** lives a wave's scouts cost if all of them get through */
const SCOUTS = 10;
type Squad = { kind: EnemyKind; count: number; /** seconds after the company's own moment */ after: number; affix?: number; equip?: number };
const COMPANIES: ((size: number, n: number) => Squad[])[] = [
  // shamans walk behind ogres and shield them: kill the small one behind the big one
  (c, n) => [{ kind: 'ogre', count: Math.round(1 + (n - 8) * 0.3), after: 0 }, { kind: 'orc', count: c * 0.6, after: 0 }, { kind: 'shaman', count: n >= 15 ? 4 : 2, after: 3 }],
  // a slow wall of shields, and quick ones who come through it once the guns are busy
  (c) => [{ kind: 'skeleton', count: c * 0.8, after: 0, equip: TRAIT_BULWARK }, { kind: 'goblin', count: c * 1.6, after: 9, affix: AFFIX.hasted }],
  // ogres on the road; when they reach the guns, wraiths come over the cliffs
  (c, n) => [{ kind: 'ogre', count: Math.round(2 + (n - 8) * 0.4), after: 0 }, { kind: 'wraith', count: c * 0.8, after: 26 }],
  // brutes who heal from every death beside them, in a crowd of goblins
  (c) => [{ kind: 'goblin', count: c * 2, after: 0 }, { kind: 'orc', count: c * 0.4, after: 2, affix: AFFIX.vampiric }],
  // burrowers under the feet of brutes whom cold hardly slows
  (c) => [{ kind: 'orc', count: c * 0.6, after: 0, affix: AFFIX.frozenSoul }, { kind: 'burrower', count: c * 0.6, after: 1 }],
];

/**
 * Recount the lanes from the plan's groups. Call it after changing `plan.groups` (the larger waves of Danger,
 * bounties), so the preview never disagrees with what marches.
 */
export function refreshLanes(plan: WavePlan) {
  const roads = plan.lanes.length;
  for (const l of plan.lanes) {
    const mine = plan.groups.filter((g) => g.path % roads === l.path);
    l.bodies = mine.reduce((s, g) => s + g.count, 0);
    l.fliers = mine.reduce((s, g) => s + (ENEMY_TYPES[ENEMY_INDEX[g.kind]].flying ? g.count : 0), 0);
    l.count = l.kind ? mine.reduce((s, g) => s + (g.kind === l.kind ? g.count : 0), 0) : l.bodies;
    l.bulwarks = mine.reduce((s, g) => s + (g.equip === TRAIT_BULWARK ? g.count : 0), 0);
    l.censers = mine.reduce((s, g) => s + (g.equip === TRAIT_CENSER ? g.count : 0), 0);
    // `equip` is stamped on groups by equipWave; one road only ever carries gear against one element
    const geared = mine.filter((g) => g.equip && g.equip <= ALL_ELEMENTS.length);
    l.equipped = geared.length ? { element: ALL_ELEMENTS[geared[0].equip! - 1], count: geared.reduce((s, g) => s + g.count, 0) } : undefined;
    l.headline = `${l.count.toLocaleString('en-US')} ${l.kind ? PLURAL[l.kind] : 'mixed'}`;
  }
}

/**
 * `roads`: how many roads the map has (Coil and Descent have two). `byWave`: the hosts share one road for
 * most of the march (The Ring), so a wave takes one theme everywhere instead of one per road.
 */
export function planWave(n: number, seed: number, greed = 0, roads = 3, byWave = false, held = HELD_THEMES, /** a player's first siege */ first = false, /** with the scouts of the next two waves */ ahead = PUSH.scouts && !first): WavePlan {
  const rnd = mulberry32(seed * 131 + n * 977);
  const act = Math.min(4, Math.ceil(n / WAVES_PER_ACT));
  const inAct = ((n - 1) % WAVES_PER_ACT) + 1;
  const boss = n <= TOTAL_WAVES && inAct === WAVES_PER_ACT;
  let total = Math.round(waveCount(n) * (1 + greed * 0.25));
  // act 3's own heavies join over three waves: all at once they landed on top of the siege column and wave 15 ended sound runs
  const roster = ROSTER[Math.min(3, act)].map(([k, w]): [EnemyKind, number] => [k, k === 'ogre' || k === 'juggernaut' ? w * Math.min(1, (n - 14) / 3) : w]);
  const weightSum = roster.reduce((s, r) => s + r[1], 0);
  const groups: WavePlan['groups'] = [];
  // seconds over which the wave arrives: tight early (a swarm, not a trickle), longer for the big hordes
  const duration = 16 + Math.min(n > 14 ? 26 : 40, Math.sqrt(total) * 0.8);
  let elites = 0;
  // the main thrust: one road carries half of the horde, so an evenly spread defence springs a leak
  const main = Math.floor(rnd() * roads);
  const mainShare = roads === 1 ? 1 : roads === 2 ? 0.6 : 0.5;
  const share = (p: number) => (p === main ? mainShare : (1 - mainShare) / (roads - 1));
  // themed lanes: some roads carry one kind (~90%), the rest the mixed host; waves 1-2 and bosses stay mixed
  const pool = (Object.keys(LANE_THEMES) as LaneThemeId[]).filter((id) => LANE_THEMES[id].act <= act && !held.has(id) && ((id !== 'iron' && id !== 'wall') || n >= 5));
  const pick = () => pool[Math.floor(rnd() * pool.length)];
  // surge waves (2nd and 5th of each act) bring well over the curve's bodies; act 3's roads have no room left for it
  const surge = inAct % 3 === 2 && !boss ? (act >= 3 ? 1 : 1.7) : 1;
  const pattern = n <= 2 || boss ? 0 : act >= 2 && inAct === 4 ? 3 : LANE_PATTERN[inAct - 1];
  const laneTheme: (LaneThemeId | null)[] = new Array(roads).fill(null);
  const allRoads = laneTheme.map((_, p) => p);
  if (pattern === 'all' && roads > 1 && !byWave) pool.splice(0, pool.length, ...pool.filter((id) => id !== 'wall' && id !== 'smoke')); // never on every road
  if (pattern === 'all' || (pattern && (byWave || roads === 1))) {
    let t = pick();
    while (t === 'wings' && act === 1) t = pick(); // no all-flier wave before there is a defence to answer it
    laneTheme.fill(t);
  }
  else if (pattern === 3) {
    // the showcase: undead, flyers and heavies at once, one per road (two of them on a two-road map)
    const classes: LaneClass[] = ['undead', 'flyers', 'heavies'];
    const turn = Math.floor(rnd() * 3);
    for (const p of allRoads) { const of = pool.filter((id) => LANE_THEMES[id].cls === classes[(p + turn) % 3]); laneTheme[p] = of[Math.floor(rnd() * of.length)]; }
  } else {
    // the main thrust is themed first, so the big push is the one that asks the question
    const order = [main, ...allRoads.filter((p) => p !== main)];
    const taken = new Set<LaneClass>();
    for (const p of order.slice(0, pattern as number)) {
      // fliers ignore the road, so in act 1 they come as the side show, never the main thrust
      const left = pool.filter((id) => !taken.has(LANE_THEMES[id].cls) && !(id === 'wings' && p === main && act === 1));
      const t = left[Math.floor(rnd() * left.length)];
      laneTheme[p] = t; taken.add(LANE_THEMES[t].cls);
    }
  }
  // pressure spikes: part of the goblin share arrives as a dense rush down one road
  const rushes = Math.min(4, 1 + Math.floor(n / 6));
  let rushPool = 0;
  // hp a road's host carries per unit of share, so a themed road is as heavy as the mixed host it replaces
  const heft = (w: number, kind: EnemyKind) => w * Math.pow(ENEMY_TYPES[ENEMY_INDEX[kind]].hp / 30, 0.65);
  const mixedHeft = roster.reduce((s, r) => s + heft(r[1], r[0]), 0) / weightSum;
  for (let p = 0; p < roads; p++) {
    const theme = laneTheme[p] ? LANE_THEMES[laneTheme[p]!] : null;
    const tSum = theme ? Object.values(theme.kinds).reduce((a, b) => a + b, 0) : 0;
    const themeHeft = theme ? (Object.entries(theme.kinds) as [EnemyKind, number][]).reduce((s, [k, w]) => s + heft(w, k), 0) / tSum : 1;
    // act 1's sturdier themes run half again as full, or a column of brutes would be a handful of bodies
    const even = Math.min(act >= 3 ? 1.15 : 1.6, mixedHeft / themeHeft) * (act === 1 && themeHeft > mixedHeft ? 1.5 : 1);
    const kinds = new Set<EnemyKind>([...roster.map((r) => r[0]), ...(theme ? (Object.keys(theme.kinds) as EnemyKind[]) : [])]);
    for (const kind of kinds) {
      const rw = (roster.find((r) => r[0] === kind)?.[1] ?? 0) / weightSum;
      // the theme's ogres and juggernauts only join the column in act 3
      const tw = theme && (kind !== 'ogre' && kind !== 'juggernaut' || act >= 3) ? (theme.kinds[kind] ?? 0) / tSum : 0;
      const weight = theme ? 0.92 * tw * even + 0.08 * rw : rw;
      if (weight <= 0) continue; // the ±1 noise below must not conjure a juggernaut the wave has no place for
      const def = ENEMY_TYPES[ENEMY_INDEX[kind]];
      // heavier enemies are fewer: scale count by 1/hp^0.35
      let c = Math.round((total * surge * share(p) * weight) / Math.pow(def.hp / 30, 0.35) + (rnd() - 0.5) * 2);
      if (kind === 'goblin' && !theme) { const r = Math.round(c * 0.3); rushPool += r; c -= r; }
      if (c <= 0) continue;
      groups.push({ kind, count: c, affix: 0, path: p, start: rnd() * duration * 0.2, interval: (duration * 0.7) / c });
    }
  }
  // rushes and squads keep to the mixed roads while there are any, so a themed road stays readable
  const mixedRoads = allRoads.filter((p) => !laneTheme[p]);
  const rushRoad = () => (mixedRoads.length ? mixedRoads[Math.floor(rnd() * mixedRoads.length)] : Math.floor(rnd() * roads));
  for (let r = 0; r < rushes && rushPool > 0; r++) {
    const c = Math.round(rushPool / rushes);
    // ~5 goblins a second down one road, at a random moment of the wave
    const road = rushRoad();
    if (c > 0) groups.push({ kind: 'goblin', count: c, affix: n >= 9 && r % 2 ? AFFIX.hasted : 0, path: road, start: duration * (0.15 + rnd() * 0.6), interval: 0.2 });
  }
  // threat squads from wave 4: problems a pure damage pile cannot solve on its own
  // - war bands: a shaman (or two) wrapped in heavies, so the ward keeps landing on them
  // - delve packs: burrowers surfacing together
  // - wraith flocks: fast fliers that ignore the road
  const push = PUSH.on && !first && n >= PUSH.from && n <= TOTAL_WAVES;
  if (push) {
    const size = Math.min(40, 4 + n * 1.1) * Math.max(1, Math.pow(total / 400, 0.25)) * PUSH.size * Math.pow(1 + greed * 0.25, 0.75) /* Greed's quarter more counts for them too */, turn = Math.floor(rnd() * COMPANIES.length);
    for (let k = 0; k < PUSH.times; k++) for (const p of allRoads) for (const q of COMPANIES[(turn + k * roads + p) % COMPANIES.length](size, n)) {
      // more companies do not mean more ogres: each one who gets in costs eight lives
      const count = Math.max(1, Math.round(q.kind === 'ogre' ? q.count * Math.min(1, 2 / PUSH.times) : q.count));
      groups.push({ kind: q.kind, count, affix: q.affix ?? 0, path: p, start: duration * ((k + 0.5) / PUSH.times) + q.after, interval: Math.min(0.3, 5 / count), equip: q.equip });
    }
  } else if (n >= 4) {
    const squads = Math.min(9, Math.floor((n - 2) / 2));
    for (let k = 0; k < squads; k++) {
      const type = (k + n) % 3;
      const path = rushRoad();
      const start = duration * (0.25 + rnd() * 0.6);
      const size = Math.round(Math.min(40, 4 + n * 1.1) * Math.max(1, Math.pow(total / 400, 0.25)));
      const own = laneTheme[path];
      if (own) {
        // every road is themed: the squad is more of the same, packed tight
        const kind = Object.keys(LANE_THEMES[own].kinds)[0] as EnemyKind;
        if (kind !== 'shaman') groups.push({ kind, count: Math.max(3, Math.round(size / Math.pow(ENEMY_TYPES[ENEMY_INDEX[kind]].hp / 30, 0.35))), affix: 0, path, start, interval: 0.3 });
        else groups.push({ kind: 'skeleton', count: Math.round(size * 0.7), affix: 0, path, start, interval: 0.3 });
      } else if (type === 0 || n < 6) {
        groups.push({ kind: 'shaman', count: n >= 10 ? 2 : 1, affix: n >= 12 ? AFFIX.frozenSoul : 0, path, start: start + 0.6, interval: 0.6 });
        groups.push({ kind: n >= 12 ? 'orc' : 'skeleton', count: size, affix: 0, path, start, interval: 0.3 });
      } else if (type === 1) {
        groups.push({ kind: 'burrower', count: Math.max(3, Math.round(size * 0.4)), affix: n >= 14 ? AFFIX.hasted : 0, path, start, interval: 0.35 });
      } else {
        groups.push({ kind: 'wraith', count: Math.max(4, Math.round(size * 0.6)), affix: 0, path, start, interval: 0.3 });
      }
    }
  }
  // a pack of fast burrowers, halfway through, on a road other than the main thrust: until wave 7 nothing asked for a second look
  if (PUSH.early && !first && n >= 3 && n <= 6) groups.push({ kind: 'burrower', count: Math.round((n - 1) * PUSH.early), affix: AFFIX.hasted, path: (main + 1) % roads, start: duration * 0.5, interval: 0.12 });
  // the siege column: ogres from act 2, juggernauts from act 3, strung out behind the main thrust. Splash and throws
  // are measured against crowds; these are too heavy to throw and too few to splash, so somebody has to shoot them
  if (n >= 8 && !boss) {
    const column: [EnemyKind, number][] = [['ogre', Math.round(1 + (n - 8) * 0.7)], ['juggernaut', n >= 13 ? Math.round((n - 10) * 0.25) : 0]];
    for (const [kind, c] of column) if (c > 0) groups.push({ kind, count: c, affix: 0, path: main, start: duration * 0.3, interval: (duration * 0.5) / c, siege: true });
  }
  // elites: Diablo-style champion packs
  const eliteCount = n < 2 ? 0 : Math.min(48, Math.floor(1 + n * 0.85 + greed * 2));
  for (let e = 0; e < eliteCount; e++) {
    const kinds: EnemyKind[] = act >= 3 ? ['orc', 'skeleton', 'shaman', 'ogre', 'wraith', 'burrower'] : act === 2 ? ['orc', 'skeleton', 'shaman', 'wraith', 'burrower'] : ['orc', 'skeleton', 'goblin', 'shaman'];
    const kind = kinds[Math.floor(rnd() * kinds.length)];
    let affix = AFFIX.champion;
    const extra = 1 + Math.floor(rnd() * Math.min(3, act + 1));
    for (let k = 0; k < extra; k++) affix |= AFFIX_POOL[Math.floor(rnd() * AFFIX_POOL.length)];
    groups.push({ kind, count: 1, affix, path: Math.floor(rnd() * roads), start: duration * (0.2 + rnd() * 0.7), interval: 1 });
    elites++;
  }
  if (boss) {
    const bp = Math.floor(rnd() * roads);
    const at = duration * 0.1;
    // the Twin Warlords carry a champion's 3x hp but not its double leak cost: one leaked warlord is
    // 30 lives, a grievous wound rather than an instant loss at the end of a 21-wave run
    groups.push({ kind: act === 2 ? 'juggernaut' : 'boss', count: act === 3 ? 2 : 1, affix: 0, path: bp, start: at, interval: 6, hpMul: BOSS_HP * [1.3, 4.5, 2.8][act - 1] * (first ? 1 : PUSH.boss[act - 1]) });
    // the honour guard: champions march in step with the warlord, a wraith flock screams overhead
    // (no shamans: a ward is 30% of max hp, which on a warlord is a second health bar every 4 s)
    groups.push({ kind: 'wraith', count: 6 + act * 6, affix: 0, path: bp, start: at + 4, interval: 0.25 });
    for (let k = 0; k < 2 + act + (act === 2 ? 1 : 0); k++) {
      groups.push({ kind: act === 1 ? 'orc' : 'ogre', count: 1, affix: AFFIX.champion | AFFIX_POOL[Math.floor(rnd() * AFFIX_POOL.length)], path: bp, start: at - 3 + k * 1.5, interval: 1 });
      elites++;
    }
  }
  if (n > TOTAL_WAVES && n % 5 === 0) groups.push({ kind: 'boss', count: 1 + Math.floor((n - TOTAL_WAVES) / 5), affix: AFFIX.champion | AFFIX.shielded, path: 2, start: duration * 0.5, interval: 5 });
  // shields: one legionary in four on a Shield-wall road, one in three on the main road of two mixed waves
  const shield = (path: number, kinds: EnemyKind[], share: number, equip = TRAIT_BULWARK) => {
    for (const g of [...groups]) {
      const c = Math.round(g.count * share);
      if (g.path !== path || !kinds.includes(g.kind) || g.affix || g.count < 2 || c < 1) continue;
      if (c < g.count) groups.push({ ...g, count: g.count - c, interval: (g.interval * g.count) / (g.count - c) });
      g.interval = (g.interval * g.count) / c; g.count = c; g.equip = equip;
    }
  };
  for (const p of allRoads) if (laneTheme[p] === 'wall') shield(p, ['skeleton'], 1 / 4);
  for (const p of allRoads) if (laneTheme[p] === 'smoke') shield(p, ['goblin'], 1 / 10, TRAIT_CENSER);
  if ((n === 8 || n === 15) && !laneTheme.includes('wall')) shield(main, ['skeleton'], 1 / 3);
  // scouts: two waves long, a few of a kind that gathers march ahead of it, packed tight, so a gap shows before it is deep
  const gathers: Gathering[] = [];
  if (ahead) for (const m of [n + 1, n + 2]) {
    const q = gathering(m, seed, greed, roads, byWave);
    if (!q || gathers.some((o) => o.kind === q.kind)) continue;
    gathers.push(q);
    const count = Math.ceil(SCOUTS / ENEMY_TYPES[ENEMY_INDEX[q.kind]].lives);
    groups.push({ kind: q.kind, count, affix: 0, path: q.path, start: duration * 0.5, interval: 0.25 });
  }
  // a kind in force takes half a minute to arrive: a gap costs lives slowly enough to do something about it
  if (PUSH.spread && !first) for (const g of groups) if (GATHER.includes(g.kind) && g.count >= 8 && !g.affix && g.interval * g.count < 28 && ENEMY_TYPES[ENEMY_INDEX[g.kind]].speed >= 2.2) { g.interval = 28 / g.count; g.start = Math.min(g.start, duration * 0.25); }
  if (AIR.oneSide.includes(n)) { const side = Math.floor(mulberry32(seed * 131 + 7)() * roads); for (const g of inAir(groups)) g.path = side; }
  const afoot = land(groups);
  // the slow ones set out early, so that a wave ends with a fight and not with a long wait for them
  for (const g of groups) if (ENEMY_TYPES[ENEMY_INDEX[g.kind]].speed < 2.2 && !(push && g.kind === 'ogre' && !g.siege && !g.affix)) { g.start *= 0.15; g.interval *= PUSH.spread && !first ? 0.7 : 0.4; }
  total = groups.reduce((s, g) => s + g.count, 0);
  // per-enemy hp: growth, discounted as the crowd swells (big hordes are many weak bodies, not walls)
  const thin = thinOf(n), crowd = Math.pow(classicCount(n) / classicCount(1), 0.42);
  const hpMul = (hpGrowth(n) / crowd) * thin * lean(n) * (first ? 1 : PUSH.hp[Math.min(3, act) - 1]);
  for (const q of afoot) q.group.hpMul = Math.max(0.35, hpMul) * q.hp;
  // a champion is no crowd: with the full discount (÷8.8 by wave 21) splash meant for goblins killed it too
  // and they are as many as ever, so thinning the crowd does not thicken them
  const heavyMul = Math.pow(crowd, HEAVY_KEEP) / thin;
  // income per wave grows roughly linearly; per-kill gold shrinks as hordes swell
  const baseGold = groups.reduce((s, g) => s + g.count * ENEMY_TYPES[ENEMY_INDEX[g.kind]].gold, 0);
  const goldMul = (110 + n * 34) / Math.max(1, baseGold);
  const lanes: LanePlan[] = laneTheme.map((id, p) => ({
    path: p, theme: id, name: id ? LANE_THEMES[id].name : 'Mixed host', main: p === main,
    kind: id ? (Object.keys(LANE_THEMES[id].kinds)[0] as EnemyKind) : null, // the signature kind is listed first
    count: 0, bodies: 0, fliers: 0, bulwarks: 0, censers: 0, headline: '',
  }));
  const named = [...new Set(laneTheme.filter((t): t is LaneThemeId => !!t))].map((t) => LANE_THEMES[t].name);
  const label = boss ? (act === 2 ? 'The Juggernaut' : act === 3 ? 'The Twin Warlords' : 'The Abyssal Warlord')
    : named.length ? named.join(' · ') : `Wave ${n}`;
  const plan: WavePlan = { number: n, act, boss, groups, total, hpMul: Math.max(0.35, hpMul), heavyMul, thin, goldMul, label, elites, lanes, march: first ? 1 : PUSH.march[Math.min(3, act) - 1], lord: first ? 1 : PUSH.lord[Math.min(3, act) - 1], ...(gathers.length ? { gathers } : {}), ...(push ? { companies: true } : {}) };
  refreshLanes(plan);
  return plan;
}

/**
 * Menace: the horde answers dominance, and pays for it. Each wave cleared without a leak raises it by one, up to the
 * act's cap; it only falls when a wave costs a fifth of the Heart, so leaking on purpose never pays. Each point
 * multiplies the ogres and champions (not juggernauts: those are a cliff, not a slope) and earns Essence and
 * wider drafts. Bodies, speed and plain
 * hp barely touch a strong build (they feed splash and shatter), and builds differ in power a thousandfold, so no
 * fixed curve can press all of them. Broken combos stay broken; they meet the Warlord's best.
 */
export const MENACE = { on: true, from: 5, caps: [2, 4, 6, 10], step: 1.2, fallAt: 0.2, card: 3, reroll: 6 };
export const menaceMul = (menace: number) => Math.pow(MENACE.step, menace);
/** what the menace of the wave just won adds to its draft: one more card, then a free reroll */
export const menaceCards = (menace: number) => (menace >= MENACE.card ? 1 : 0);
export const menaceReroll = (menace: number) => menace >= MENACE.reroll;
/** the menace the next wave is planned with, after wave `wave` ended */
export function nextMenace(menace: number, wave: number, leaked: number, livesLost: number, maxLives: number): number {
  if (!MENACE.on || wave < MENACE.from) return 0;
  const cap = MENACE.caps[Math.min(4, Math.ceil((wave + 1) / WAVES_PER_ACT)) - 1];
  const by = leaked === 0 ? 1 : livesLost >= maxLives * MENACE.fallAt ? -1 : 0;
  return Math.max(0, Math.min(cap, menace + by));
}
/**
 * Multiply the siege column's ogres and the champions by the menace; the wave's total bounty stays what it was. Half the
 * extra ones wear `gear`
 * (World.eTrait) against the element the horde has learnt to fear most, so one runaway element is not enough: a
 * shatter chain took 800 plain ogres without a leak.
 */
export function provoke(plan: WavePlan, menace: number, gear = 0) {
  if (menace <= 0) return;
  const k = menaceMul(menace), purse = () => plan.groups.reduce((s, g) => s + g.count * ENEMY_TYPES[ENEMY_INDEX[g.kind]].gold, 0), before = purse();
  const extra: WavePlan['groups'] = [];
  for (const g of plan.groups) {
    const champion = (g.affix & AFFIX.champion) !== 0;
    if (g.hpMul !== undefined || !(champion || (g.siege && g.kind === 'ogre'))) continue; // the act bosses are what they are
    const c = Math.round(g.count * k) - g.count;
    if (c < 1) continue;
    if (champion) plan.elites += c;
    // they arrive inside the time the few had, not one after another for minutes
    const span = Math.max(12, g.interval * g.count), geared = gear && !g.equip ? Math.ceil(c / 2) : 0;
    if (geared) extra.push({ ...g, count: geared, interval: span / geared, equip: gear });
    if (c > geared) extra.push({ ...g, count: c - geared, interval: span / (c - geared) });
  }
  plan.groups.push(...extra);
  plan.goldMul *= before / Math.max(1, purse());
  plan.total = plan.groups.reduce((s, g) => s + g.count, 0);
}

/** Push a wave into the world's spawn queue. */
export function launchWave(world: World, plan: WavePlan) {
  const orders: World['spawnQueue'] = [];
  for (const g of plan.groups) {
    const type = ENEMY_INDEX[g.kind];
    // juggernauts and warlords have their own per-act multiplier instead
    const heavy = g.hpMul === undefined && g.kind !== 'juggernaut' && (g.kind === 'ogre' || (g.affix & AFFIX.champion) !== 0);
    const hp = (g.hpMul ?? plan.hpMul) * (heavy ? plan.heavyMul : g.kind === 'juggernaut' && g.hpMul === undefined ? 1 / plan.thin : 1) * (g.kind === 'boss' || g.kind === 'juggernaut' ? 1 + (plan.act - 1) * 1.5 : 1);
    for (let k = 0; k < g.count; k++) {
      orders.push({ type, affix: g.affix, path: g.path, equip: g.equip, at: world.spawnClock + g.start + k * g.interval, hpMul: hp, ...(plan.boss && g.kind === 'juggernaut' && g.hpMul !== undefined ? { lord: true } : {}) });
    }
  }
  for (const o of orders) world.spawnQueue.push(o);
  world.spawnQueue.sort((a, b) => b.at - a.at);
  world.waveGoldMul = plan.goldMul;
  world.waveNo = plan.number;
  world.march = plan.march ?? 1; world.lordMarch = plan.lord ?? 1;
}

/**
 * Counter-units: equip `share` of one road's rank and file against an element (TRAITS in surface.ts). Groups are
 * split in two so equipped and plain foes march mixed; champions, bosses and lone foes stay plain.
 */
export function equipWave(plan: WavePlan, element: ElementId, share: number, path: number) {
  const roads = plan.lanes.length;
  // a road carries gear against one element only: a second one takes the next free road, or waits
  const taken = (p: number) => plan.groups.some((g) => g.path % roads === p && g.equip);
  for (let n = 0; n < roads && taken(path); n++) path = (path + 1) % roads;
  if (!taken(path)) arm(plan, ELEMENT_INDEX[element] + 1, share, path);
}
function arm(plan: WavePlan, trait: number, share: number, path: number) {
  const roads = plan.lanes.length, out: WavePlan['groups'] = [];
  for (const g of plan.groups) {
    const n = g.kind === 'boss' || g.kind === 'juggernaut' || g.count < 2 || g.equip || g.path % roads !== path ? 0 : Math.round(g.count * share);
    if (n > 0) {
      out.push({ ...g, count: n, interval: (g.interval * g.count) / n, equip: trait });
      if (n < g.count) out.push({ ...g, count: g.count - n, interval: (g.interval * g.count) / (g.count - n) });
    } else out.push(g);
  }
  plan.groups = out;
}
/**
 * How much of its road an adapted element's counter-units make up. Act 1 shows the idea on a handful (15%, a fifth at
 * most), act 2 asks for a second element (30-40%), act 3 insists (35-50%).
 */
export const equipShare = (adapted: number, act = 3) => (act <= 1 ? Math.min(0.2, 0.1 + adapted * 0.5) : act === 2 ? Math.min(0.4, 0.2 + adapted) : Math.min(0.5, 0.25 + adapted));
/** one road wears the gear; from act 2 on a second does too when one element did 70% of all damage */
export const equipRoads = (lean: number, act: number, roads: number) => (act <= 1 || lean < 0.7 ? 1 : Math.min(2, roads));
/** arm the wave against an element, on as many roads as its dominance has earned; `first` is where it worked best */
export function equipHorde(plan: WavePlan, element: ElementId, adapted: number, lean: number, first: number) {
  const roads = plan.lanes.length, share = equipShare(adapted, plan.act), n = equipRoads(lean, plan.act, roads), own = ELEMENT_INDEX[element] + 1;
  equipWave(plan, element, share, first);
  for (let p = 0; p < roads; p++) {
    const armed = new Set(plan.groups.filter((g) => g.equip === own).map((g) => g.path % roads));
    if (armed.size >= n) return;
    // a road that already carries another element's gear keeps it; shields and censers march beside this one
    if (!armed.has(p) && !plan.groups.some((g) => g.path % roads === p && g.equip && g.equip <= ALL_ELEMENTS.length)) arm(plan, own, share, p);
  }
}

/** what to build beside a geared road: elements you hold that nothing in this wave is geared against, those its theme does not shrug off first */
export function answersTo(plan: WavePlan, lane: LanePlan, has: (e: ElementId) => boolean): ElementId[] {
  const geared = new Set(plan.lanes.map((l) => l.equipped?.element)), dull = new Set(laneResists(lane));
  return ALL_ELEMENTS.filter((e) => has(e) && !geared.has(e) && !dull.has(e) && e !== 'gold').slice(0, 2);
}

/**
 * The horde adapts to the element that did the most to it last wave: the larger of its share of the damage and its
 * share of foes touched by its verb. Over 40%, the next wave brings counter-units down the road where that element
 * worked best (World.adaptive +0.1, at most 0.5; the others fade by 0.05). In act 1 only one kind appears at a time.
 */
export function adaptResistances(world: World): ElementId | null {
  const dealt = (e: ElementId) => { const d = world.waveDamage[e]; return d === Infinity ? 1e30 : d > 0 ? d : 0; }; // a NaN share would never adapt
  const total = ALL_ELEMENTS.reduce((s, e) => s + dealt(e), 0);
  let adapted: ElementId | null = null, top = 0.4;
  for (const e of ALL_ELEMENTS) {
    const k = ELEMENT_INDEX[e];
    let touched = 0, best = -1;
    for (let p = 0; p < 8; p++) { const n = world.roadTouched[k * 8 + p]; touched += n; if (n > best) { best = n; world.equipRoad[k] = p; } }
    const share = Math.max(total > 0 ? dealt(e) / total : 0, touched / Math.max(1, world.waveBodies));
    if (share > top) { top = share; adapted = e; }
    world.lean[k] = total > 0 ? dealt(e) / total : 0;
    world.waveDamage[e] = 0;
  }
  if (adapted && world.waveNo < WAVES_PER_ACT && ALL_ELEMENTS.some((e) => e !== adapted && world.adaptive[ELEMENT_INDEX[e]] > 0)) adapted = null;
  for (const e of ALL_ELEMENTS) {
    const k = ELEMENT_INDEX[e];
    world.adaptive[k] = e === adapted ? Math.min(0.5 + 0.1 * (world.diff.adapt - 1), world.adaptive[k] + 0.1 * world.diff.adapt) : Math.max(0, world.adaptive[k] - 0.05);
  }
  world.roadTouched.fill(0); world.waveBodies = 0;
  return adapted;
}
