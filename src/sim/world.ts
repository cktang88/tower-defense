// The horde simulation. Pure TypeScript, deterministic per seed, no three.js.
// Thousands of enemies live in typed arrays; towers turn Recipes into projectiles, beams,
// arcs, fields and bonus casts that can recurse into each other.
import { SPEC_BY_ID, CATACLYSM_HIT } from './specs';
import { NO_PATH, PATHS, giantStage, AGAIN, AMBUSH, BARBS, CARRION, GUARD, KEG, ROCK, ROW, CHOIR, CLOSE, CRAWL, DAISY, FIELD40, PULL, QUAKE, CLOUD, CROSSED, LANCE, LEAP, TIE, WINCH, WIRE, FASTEST, GIANT, HOARD, PIT, RAIN, STORM, SWEEP, STORE, CHORD, CROWN, WHITE, AFAR, TOLLS, TOUGH, VULTURE, WALLS } from './paths';
import { COL, GEAR, Ledger, RESONANCE_R } from './ledger';
import { CROWD_HELD } from './combos';
import { CORE_BY_ID, rollKeystoneDrop } from './cores';
import { ENEMY_TYPES, armorShare, ENEMY_INDEX, AFFIX, DEATH_WINDOW } from './enemies';
import { DELIVERIES, RUNES, WANE, FUSE, LITTER, ELEMENTS, ELEMENT_INDEX, ALL_ELEMENTS, toAim, autoAim, type ElementId, type Recipe } from './components';
import { compileRecipe, TRIAL, twin, refreshDps, NO_BONUS, AFFLICT, HARPOON, critOf, SPIN, SPIN_AVG, spinMul, type GlobalBonuses, type TowerStats, ZAP_BLAST, HALO_BEAM, LOB_RAM, CROWD, thinned, FAMILIAR, BEAM_LINE, BEAM_KEEP, packed, beamRampCap, TESLA, HOMEWARD, GATLING, STREAM, fade, settle, pulseReach, heightReach, SIEGE, SLAM, MINE } from './recipe';
import { MAX_ENEMIES, PSTYLE, type HordeView, type Tower, type Projectile, type Field, type FxEvent, type BeamDraw, type DamageNumber } from './types';
import { GROUND_ONLY } from './air';
import { type MapData, type Path, type Fork, heightAt, floorAt, floorOf, overAt, overEdge, levelAt, roadHere, sightFrom, pathPoint, pathPointHint, pathSpot, segHint, pathSeg, FORTRESS, CHASM_FLOOR, MAP_HALF, DECK_THICK, LEVEL_GAP } from './map';
import { type Dice, mulberry32, clamp } from './rng';
import { asFractions, hypot2, hypot3 } from './fmath';
import { MUZZLE, muzzlePose, newPose, turnToward, clampPitch, pitchToward, nearestComet, cometAngle, ringCentre, ringPoint, type MuzzleSpec } from './muzzles';
import { PRISM_LENS_Y, MAX_LENSES, LENS_XP, FAN_SHARE, isRoutable, lensOf, applyLens, carrier, type Lens, type RouteBlock } from './refraction';
import { TRAIT_BULWARK, TRAIT_CENSER, Surface, SURF, VERB } from './surface';
import { Strata, STRATA } from './strata';
import { Boulders, ROLL } from './boulder';
import { Plates } from './spring';
import { Wreckers } from './wrecker';
import { Crowd } from './crowd';
import { INERT } from './inert';
import { emitterWorld, meteorSkyOrigin, MUZZLES, SUMMON_EXIT_SPEED, SUMMON_EXIT_FAN, SUMMON_EXIT_TIME, type Vec3 } from './muzzles-area';

/** kinds with something of their own to do every step (World.enemySpecial) */
const SPECIAL = Uint8Array.from(ENEMY_TYPES, (d) => (d.kind === 'shaman' || d.kind === 'boss' || d.kind === 'juggernaut' || d.burrows ? 1 : 0));
const GRID_CELL = 4;
/** the named recipe with a turning beam of its own (EVOLUTIONS in game/run.ts) */
export const LIGHTHOUSE = 'Lighthouse of Ruin';
/** snapshots kept per foe, one a second, for Arcane's rewind */
const HIST = 5;
/** World.eTrait values: ELEMENT_INDEX + 1 of the element worn against (names and texts in TRAITS) */
const TRAIT_WET = 1, TRAIT_GRIT = 2, TRAIT_INSULATED = 3, TRAIT_CHAINED = 4, TRAIT_DOCTOR = 5, TRAIT_ANCHORED = 6, TRAIT_TITHE = 7;
/** venom per foe is capped at 20 + 15% of its max hp per second (World.venomCap) */
const VENOM_CAP_FLAT = 20, VENOM_CAP_SHARE = 0.15, VENOM_CAP_HEAVY = 0.05; // heavies carry a third of the share
const GRID_N = Math.ceil((MAP_HALF * 2) / GRID_CELL) + 1;
const GRAVITY = 28;
const MAX_PROJECTILES = 6000;
/** half the lane a piercing round clears beyond its own body, m */
const SWEEP_SIDE = 0.8;
/** the spell Tempest: strokes, seconds between two, enemies each may strike, what a stroke does of the spell's power, seconds a small one staggers, bolts from the sky */
export const TEMPEST = { strokes: 20, every: 0.5, most: 120, share: 0.4, stun: 0.15, bolts: 7 } as const;
const MAX_FIELDS = 400;
/** Fracture: pieces of pieces in one step, more than any battle but the thickest has */
export const BREAKS = 600;
/** shots in the air from which rings of shards are drawn together: far more than a siege has, short of the thickest of a horde */
export const MANY_SHOTS = 3000;
const MAX_FAMILIARS = 500;
/** how much of poison at work counts towards that: it is meant to grow and pass from one to the next, but not without end */
const PLAGUE_COUNTS = 0.5;
/** when three in ten are left, the rest begin to run: faster the fewer they are, up to this much faster, and slows hold them only half as well. A Warlord speeds up less */
const HURRY = 1.4, HURRY_AT = 0.3, HURRY_BOSS = 0.2;
/** without it, towers shelling a horde waiting at a broken span re-collapse it the tick it is rebuilt: the wave never ends */
const BRIDGE_GRACE = 5;
/** how hard a blast hits a bridge, by whose it is: towers only scratch it, a power of the player's aimed at it brings it down. Breaking one is a decision */
const BRIDGE_CRACK = { tower: 0.04, power: 2.5 };
/** a throw that leaves a foe this much nearer to the gate, in metres, sends it running back */
const GAINED = 3;
/** seconds after which an enemy that militia cannot kill walks through them: they come back faster than one brute can cut them down, and no tower may reach it there */
const MILITIA_HOLD = 60;
/** seconds a heavy (mass >= 6) can be pinned by singularities before it shrugs them off for HEAVY_BREAK seconds */
const HEAVY_HOLD = 4, HEAVY_BREAK = 2.5;
/** each freeze or pin in a row lasts half as long as the one before, until the foe has had this many free seconds */
const HOLD_REST = 4;
/** seconds between two shoves of a foe too heavy to throw, so that small shoves never add up to a wall */
const HEAVY_SHOVE = 3;

export interface Proj extends Projectile {
  element2?: ElementId;
  damage: number;
  aoe: number;
  pierce: number;
  bounce: number;
  chain: number;
  split: number;
  splitDepth: number;
  accel: number;
  homing: number;
  growing: number;
  lingering: number;
  returns: boolean;
  returning: boolean;
  passed: number; // foes a shot has gone through or bounced off (familiars: bites taken)
  skim: boolean; // hugs the ground at chest height (Fracture shards of a pulse)
  orbit: boolean;
  /** Halo on trial: whom this shot has hit how often: eSerial, times, eSerial, times... Plain numbers, so that a save keeps it */
  rung?: number[];
  orbitR: number;
  orbitA: number;
  lobbed: boolean;
  crit: number;
  critMult: number;
  knock: number;
  speed0: number;
  /** ledger only: the Prisms it went through (packed rows) and how much stronger they made it */
  lensBy: number; lensMul: number;
  /** Ricochet Rounds: towers it may still bounce off, the one it flies to (-1: none) and the last one */
  walls: number; wall: number; lastWall: number; /** Minefield: the big enemy this mine leaps at */ hunt?: number; huntS?: number; /** Crawlers: metres it has run */ ran?: number;
  ox: number; oz: number; // origin (tower) for return / orbit
  oy: number; // spawn height (the barrel tip): orbiting shots ease down from it
  hit: Int32Array; // recently hit enemy ids (ring)
  hitN: number;
  target: number;
  retarget: number; /** one of a Volley's extra shots on its way through a Prism */ mate?: boolean; /** a Longshot familiar's one enemy: serial and full health */ prey: number; preyHp: number;
  dupe: number;
  /** Refraction: id of the Prism this shot is flying into (-1: hunting the horde), lenses passed so far */
  route: number;
  lensN: number;
  /** afflictions a lens added (Serrated, Hex, Catalyst) */
  bleed: number; curse: number; catalyst: number;
  /** Refraction: modifiers and elements earlier lenses gave the shot (bit masks) */
  seen: number; worn: number;
}

interface PendingMeteor { x: number; z: number; t: number; damage: number; radius: number; element: ElementId; towerId: number; gen: number; /** at least this share of the full health of everything it hits */ share?: number; /** Cluster Shells: one of the bombs */ bomb?: boolean; /** Cataclysm Engine: its toll */ toll?: boolean }
interface SpawnOrder { type: number; affix: number; path: number; at: number; hpMul: number; /** counter-trait worn (World.eTrait) */ equip?: number; /** the one its act ends with */ lord?: boolean }

export interface RelicFlags {
  capitalism: boolean; // +1% damage per 40 gold held, at most +50%
  shatterglass: boolean; // frozen deaths always shatter into 2x shards
  plague: boolean; // poison spreads full stacks
  chainReaction: boolean; // explosions 25% chance to echo
  twinSouls: boolean; // familiars duplicate on kill
  kineticBattery: boolean; // accelerate bonus doubled
  eventHorizon: boolean; // singularities +50% radius/duration
  pyre: boolean; // burning deaths ignite neighbours twice as far
  midas: boolean; // +3 gold per kill
  recursion: number; // extra trigger generations
  bloodmoon: boolean;
  greed: number; // greed stacks this wave
}

export const DEFAULT_RELICS: RelicFlags = {
  capitalism: false, shatterglass: false, plague: false, chainReaction: false, twinSouls: false,
  kineticBattery: false, eventHorizon: false, pyre: false, midas: false, recursion: 0, bloodmoon: false, greed: 0,
};

export interface RunStats {
  kills: number;
  leaked: number;
  damage: number;
  damageByElement: Record<ElementId, number>;
  biggestHit: number;
  maxOnScreen: number;
  fellToDeath: number;
  shatters: number;
  triggers: number;
  combos: number;
  /** act bosses and Warlords slain; one that reaches the Heart is not */
  warlords: number;
  goldEarned: number;
  /** shots bent through Prism Lenses (Refraction Circuits) */
  refractions: number;
}

/** damage by element: read and set by name like any record, but the numbers lie in `sum` (by ELEMENT_INDEX). hurt() adds to them thousands of times a
 *  step, and a write to a record by a changing name costs many times one to a list */
const dmgRecord = (sum: Float64Array): Record<ElementId, number> => {
  const o = {} as Record<ElementId, number>;
  for (const e of ALL_ELEMENTS) { const k = ELEMENT_INDEX[e]; Object.defineProperty(o, e, { enumerable: true, get: () => sum[k], set: (v: number) => { sum[k] = v; } }); }
  return o;
};
/** what skin stops by itself, foe type * 7 + ELEMENT_INDEX (Arcane passes every skin), and how wide each type is */
export const SKIN = new Float64Array(ENEMY_TYPES.length * 7), WIDE = Float64Array.from(ENEMY_TYPES, (d) => d.radius);
ENEMY_TYPES.forEach((d, t) => { for (const e of ALL_ELEMENTS) if (e !== 'arcane') SKIN[t * 7 + ELEMENT_INDEX[e]] = d.resist[e] ?? 0; });

export interface Soldier { x: number; z: number; ox: number; oz: number; yaw: number; hp: number; maxHp: number; respawn: number; cd: number; target: number; hitT: number; swing: number; kills: number; atk: number }
export interface Post { id: number; x: number; y: number; z: number; dmg: number; soldiers: Soldier[] }

/** Full damage ledger for the one enemy the player is inspecting (World.watch). */
export interface Watch {
  serial: number;
  /** pre-mitigation damage aimed at it, hp damage dealt, damage soaked by wards, hits landed, projectiles phased through */
  raw: number; dealt: number; shield: number; hits: number; dodged: number;
  /** what armour, its own resistance and its gear stopped */
  armour: number; skin: number; gear: number;
  biggest: number; biggestEl: ElementId | ''; biggestTower: number;
  byTower: Map<number, number>;
  /** set on death: killer tower id (0 = spell/militia/none), element, fell into the chasm, world time */
  killedBy: number; killEl: ElementId | ''; fell: boolean; diedAt: number;
  /** lives it cost if it reached the Heart */
  leaked: number;
}
export const newWatch = (serial: number): Watch => ({
  serial, raw: 0, dealt: 0, shield: 0, hits: 0, dodged: 0, armour: 0, skin: 0, gear: 0, biggest: 0, biggestEl: '', biggestTower: -1,
  byTower: new Map(), killedBy: -1, killEl: '', fell: false, diedAt: -1, leaked: 0,
});

/** coins from a Midas kill, lying on the ground until looted or banked */
export interface CoinPile { x: number; y: number; z: number; value: number; life: number; chasers: number; by?: number }
/** reactions announced in the world where they happen (FxEvent 'reaction') */
export type ReactionId = 'steam' | 'flashfire' | 'shatter' | 'livewire' | 'grounding';

/** half a palisade's width; how far from their post spearmen follow a foe; how far past its own radius a singularity pulls */
/** the one ceiling: skin, gear, armour, cover and phasing together never stop more than this share of a hit (tests/resist-cap.test.ts) */
export const MAX_RESIST = 0.8;
/** share of a slow an enemy feels: a Frozen Soul a fifth, the Warlord two fifths, so that no battery of frost ever parks him */
export const slowFelt = (kind: string, affix: number) => (affix & AFFIX.frozenSoul ? 1 - MAX_RESIST : kind === 'boss' ? 0.4 : 1);
export const WALL_HALF = 5.2, POST_LEASH = 9, VORTEX_REACH = 1.3;

/** a champion's ward grows back to this share of its health once nothing has hurt it for so many seconds, and only so often in its life */
export const WARD = { back: 0.25, calm: 4, times: 2 };

/** a weapon made for one enemy leaves only this share of its element on everybody else */
const ASIDE = 0.3;
/** bites of a Longshot's familiar: it bakes 4.5 times as slowly and bites 5 times as hard */
const LONG_BITES = 3;
const aside = (t: Tower | undefined) => (t?.stats.stick ? HARPOON.status : t?.stats.lone ? ASIDE : 1);
/** chains of lightning a pool of static sends out at once, at most */
const STATIC_SPARKS = 4;
/** pieces World.part() cuts a step into */
export const STEP_PARTS = 3;
const ones = (n: number) => { let c = 0; for (; n; n &= n - 1) c++; return c; };
const EL = Object.keys(ELEMENT_INDEX) as ElementId[], IN = new Map<number, ElementId[]>();
/** the elements of a set of bits */
export const ELEMENTS_IN = (all: number) => { let l = IN.get(all); if (!l) IN.set(all, (l = EL.filter((e) => all & (1 << ELEMENT_INDEX[e])))); return l; };
/** Tesla paths that strike on a clock of their own: runes that make a Coil slow and strong must not make those strong for nothing */
const steady = (t: Tower) => Math.max(0.1, Math.min(2, t.stats.rate / CLOUD.rate));
export class World implements HordeView {
  map: MapData;
  rnd: Dice;
  time = 0;

  // ---- horde SoA ----
  eCount = 0;
  eAlive = new Uint8Array(MAX_ENEMIES);
  eType = new Uint8Array(MAX_ENEMIES);
  eX = new Float32Array(MAX_ENEMIES); eY = new Float32Array(MAX_ENEMIES); eZ = new Float32Array(MAX_ENEMIES);
  eVx = new Float32Array(MAX_ENEMIES); eVy = new Float32Array(MAX_ENEMIES); eVz = new Float32Array(MAX_ENEMIES);
  eYaw = new Float32Array(MAX_ENEMIES);
  eHp = new Float32Array(MAX_ENEMIES); eMaxHp = new Float32Array(MAX_ENEMIES);
  eScale = new Float32Array(MAX_ENEMIES);
  eAnim = new Float32Array(MAX_ENEMIES);
  eAir = new Uint8Array(MAX_ENEMIES);
  eSpin = new Float32Array(MAX_ENEMIES);
  eFlash = new Float32Array(MAX_ENEMIES);
  eFrozen = new Float32Array(MAX_ENEMIES);
  eChill = new Float32Array(MAX_ENEMIES);
  /** a champion's own ward (AFFIX.shielded): seconds since anything hurt it, how often the ward has grown back, seconds since the first hit on it */
  eCalm = new Float32Array(MAX_ENEMIES); eWardN = new Uint8Array(MAX_ENEMIES); eWardT = new Float32Array(MAX_ENEMIES);
  eBurn = new Float32Array(MAX_ENEMIES); eBurnDps = new Float32Array(MAX_ENEMIES);
  ePoison = new Float32Array(MAX_ENEMIES); ePoisonT = new Float32Array(MAX_ENEMIES);
  eShield = new Float32Array(MAX_ENEMIES);
  /** element-agnostic afflictions (modifiers, see AFFLICT in recipe.ts): Serrated bleed (stacks, per-stack dps,
   * seconds left, element index) and Hex curse (stacks, seconds left) */
  /** seconds a harpoon still sticks in it, and the share of its armour that is open meanwhile */
  eHook = new Float32Array(MAX_ENEMIES); eOpen = new Float32Array(MAX_ENEMIES);
  eBleedN = new Uint8Array(MAX_ENEMIES); eBleedPer = new Float32Array(MAX_ENEMIES); eBleedT = new Float32Array(MAX_ENEMIES); eBleedEl = new Uint8Array(MAX_ENEMIES);
  /** Conductor: seconds an enemy still takes more, and how much; Fracture: seconds it still limps; gold already paid by a big one, as a share of its health */
  eCharge = new Float32Array(MAX_ENEMIES); eChargeBy = new Float32Array(MAX_ENEMIES); eLimp = new Float32Array(MAX_ENEMIES); eRansom = new Float32Array(MAX_ENEMIES);
  eCurse = new Float32Array(MAX_ENEMIES); eCurseT = new Float32Array(MAX_ENEMIES);
  eAffix = new Uint16Array(MAX_ENEMIES);
  /** unique per spawn (slots are reused) */
  eSerial = new Uint32Array(MAX_ENEMIES);
  private serialNext = 1;
  /** serials of bosses/juggernauts killed since the renderer last drained it */
  bossKills: number[] = [];
  /** serials of act bosses that are no Warlord by kind (act 2 ends with a juggernaut) */
  private lords = new Set<number>();
  eBuried = new Uint8Array(MAX_ENEMIES);
  eDying = new Float32Array(MAX_ENEMIES);
  eS = new Float32Array(MAX_ENEMIES); // progress along path
  ePath = new Int8Array(MAX_ENEMIES); // -1 = flyer heading straight for the gate
  eLane = new Float32Array(MAX_ENEMIES);
  /** the storey it is on: 1 on a deck or in a tunnel, else 0 (always 0 where the map has one storey) */
  eLvl = new Uint8Array(MAX_ENEMIES);
  eStun = new Float32Array(MAX_ENEMIES);
  eTimer = new Float32Array(MAX_ENEMIES); // burrow / shaman ward / warlord summon timer
  eAffixT = new Float32Array(MAX_ENEMIES); // elite affix timer (own clock: sharing eTimer starved the summons and doubled the ward rate)
  eSpeed = new Float32Array(MAX_ENEMIES);
  eArmor = new Float32Array(MAX_ENEMIES);
  eHeld = new Float32Array(MAX_ENEMIES); // seconds held in a singularity
  eFx = new Uint8Array(MAX_ENEMIES); // status bitmask for combo kills
  eLastEl = new Uint8Array(MAX_ENEMIES);
  eLastTower = new Int32Array(MAX_ENEMIES);
  eDmgAcc = new Float32Array(MAX_ENEMIES); eDmgT = new Float32Array(MAX_ENEMIES); eDmgCrit = new Uint8Array(MAX_ENEMIES);
  /** damage armour kept off since the last number: where it is more than what got through, the number is grey */
  eDmgStop = new Float32Array(MAX_ENEMIES);
  eGoldMul = new Float32Array(MAX_ENEMIES);
  eStuck = new Float32Array(MAX_ENEMIES); // seconds without forward progress (watchdog)
  eBestS = new Float32Array(MAX_ENEMIES);
  eVuln = new Float32Array(MAX_ENEMIES);
  /** render-only cues: seconds of shock crackle / gravity swirl left (never read by gameplay) */
  eShock = new Float32Array(MAX_ENEMIES);
  eGrav = new Float32Array(MAX_ENEMIES);
  ePhase = new Uint8Array(MAX_ENEMIES); // boss phase 0..2
  /** heavies pinned by black holes: world time before which they can't be held again, and the tick last counted */
  eNextHold = new Float64Array(MAX_ENEMIES);
  /** freezes and pins in a row, and the world time at which the count starts over */
  private eHolds = new Float32Array(MAX_ENEMIES); private eRested = new Float64Array(MAX_ENEMIES);
  private eHoldTick = new Float64Array(MAX_ENEMIES);
  eNextFreeze = new Float32Array(MAX_ENEMIES); // world time before which the enemy can't be frozen again // 'Steam' reaction: +30% damage taken while > 0
  // ---- element verbs (docs/design/elements.md; tuning in VERB, src/sim/surface.ts) ----
  /** counter-trait worn against an element the horde has adapted to: ELEMENT_INDEX + 1, 0 = none (TRAITS) */
  eTrait = new Uint8Array(MAX_ENEMIES);
  /** surface cell under each ground foe this tick (-1: in the air, buried or off the board) */
  eCell = new Int32Array(MAX_ENEMIES);
  /** seconds left: Wet, dragged down by gravity, sliding from a shove, panicking; and nerve already spent at a fire line */
  eWet = new Float32Array(MAX_ENEMIES); eGround = new Float32Array(MAX_ENEMIES); eShoved = new Float32Array(MAX_ENEMIES);
  ePanic = new Float32Array(MAX_ENEMIES); /** 1: it runs back because a fall put it ahead, and gains no road meanwhile */ eBack = new Uint8Array(MAX_ENEMIES); /** metres to the gate it would have now without that fall, 0: it owes nothing. Another throw, a shove or a fright on the way does not cancel it */ eDue = new Float32Array(MAX_ENEMIES); /** seconds militia have held it up in all */ ePikes = new Float32Array(MAX_ENEMIES); eNerve = new Float32Array(MAX_ENEMIES);
  /** frost statue: 1 while entombed, and the damage its ice is holding */
  eStatue = new Uint8Array(MAX_ENEMIES); eIce = new Float32Array(MAX_ENEMIES);
  /** venom received (dps); the infection grows to incubateMax times this inside a living host */
  eDose = new Float32Array(MAX_ENEMIES);
  /** Catalyst: this much of the venom's damage per second has already landed at once, for this many more seconds */
  ePaid = new Float32Array(MAX_ENEMIES); ePaidT = new Float32Array(MAX_ENEMIES);
  /** Midas: the coin pile this foe is after (slot, -1 none), its patience, loot timer, coins carried, and 1 once it has been lured */
  eLure = new Int8Array(MAX_ENEMIES); eLureT = new Float32Array(MAX_ENEMIES); eLootT = new Float32Array(MAX_ENEMIES);
  eCarry = new Float32Array(MAX_ENEMIES); private ePurse = new Uint8Array(MAX_ENEMIES); eLured = new Uint8Array(MAX_ENEMIES);
  /** 1 once Arcane has rewound this foe (it works once) */
  eRewound = new Uint8Array(MAX_ENEMIES); private eArcN = new Uint8Array(MAX_ENEMIES);
  private eNextShove = new Float32Array(MAX_ENEMIES); private eNextPanic = new Float32Array(MAX_ENEMIES);
  /** elements whose verb has acted on this foe (bit = ELEMENT_INDEX) */
  eTouch = new Uint8Array(MAX_ENEMIES);
  /** Siege Orb throw (World.toss): launch speed (0: not thrown by an orb), turns per second in the air, where on its road it stood, when it can be thrown again */
  eKick = new Float32Array(MAX_ENEMIES); eTurn = new Float32Array(MAX_ENEMIES); eTossS = new Float32Array(MAX_ENEMIES); /** how far along its road a black hole seized it, and when one last had hold of it */ eGripS = new Float32Array(MAX_ENEMIES); eGripT = new Float32Array(MAX_ENEMIES).fill(-9); eSteady = new Float32Array(MAX_ENEMIES);
  /** seconds it still lies where an orb threw it, the last part of it getting up */
  eDown = new Float32Array(MAX_ENEMIES);
  /** the shared delay limit (World.delay): seconds of delay banked lately, and seconds of fury left */
  eDelay = new Float32Array(MAX_ENEMIES); eFury = new Float32Array(MAX_ENEMIES);
  // ---- inspector tallies (read-only for gameplay; one or two writes per hurt) ----
  /** hp damage taken since spawn, its biggest single hit, and the per-element split (index i * 7 + ELEMENT_INDEX) */
  eDmgTaken = new Float32Array(MAX_ENEMIES); eBigHit = new Float32Array(MAX_ENEMIES);
  eDmgEl = new Float32Array(MAX_ENEMIES * 7);
  /** render cue: world time a foe may next show `resist`, and how many were pushed this tick */
  private eResistT = new Float32Array(MAX_ENEMIES); private resistFx = 0;
  private eClankT = new Float32Array(MAX_ENEMIES); private clankFx = 0;
  /** heaviest hitter, Misra-Gries style (one counter): exact when one tower did most of the work */
  eTopTower = new Int32Array(MAX_ENEMIES); eTopW = new Float32Array(MAX_ENEMIES);
  /** warband key (same wave, kind, road and affixes) and the rift (path index) it came through */
  eGroup = new Uint16Array(MAX_ENEMIES); eRift = new Int8Array(MAX_ENEMIES);
  /** warband key stamped on the next spawn (spawner, summons inherit the summoner's) */
  private spawnGroupCur = 0;
  /** kills per enemy type this run (bestiary) */
  killsByType = new Uint32Array(ENEMY_TYPES.length);
  /** the one enemy (by serial; 0 = none) whose damage the inspector tallies in full */
  watch: Watch = newWatch(0);
  private free: number[] = [];
  /** path-segment hints for pathPointHint (look-ahead point, current point); results are identical to pathPoint */
  private eSegA = new Int32Array(MAX_ENEMIES);
  private eSegB = new Int32Array(MAX_ENEMIES);
  /** road segment a foe is on (index into its path's points) */
  roadSeg(i: number) {
    const c = this.map.paths[this.ePath[i]].cum, k = this.eSegB[i], s = this.eS[i];
    return k < c.length - 1 && c[k] <= s && s <= c[k + 1] ? k : (this.eSegB[i] = segHint(c, clamp(s, 0, this.map.paths[this.ePath[i]].length), k));
  }
  aliveCount = 0;
  /** destructible bridges: hp, max hp, seconds until rebuilt (0 = standing) */
  bridgeHp: number[] = [];
  bridgeMax: number[] = [];
  bridgeDown: number[] = [];
  /** seconds a freshly rebuilt span ignores blasts, so the waiting horde can actually cross */
  bridgeGrace: number[] = [];
  stats2 = { bridgesBroken: 0 };
  /** who reached the gate in this wave: kind, road, how many, lives lost. Only read by the end screen, never by the sim */
  through: { type: number; path: number; n: number; lives: number }[] = [];
  /** Thronefall-style barricades across the road: ground foes must break through */
  barricades: { id: number; x: number; y: number; z: number; yaw: number; hp: number; maxHp: number; hitT: number; atk: number; /** sin/cos(yaw), refreshed each tick */ fx: number; fz: number }[] = [];
  barricadeId = 1;
  /** Kingdom Rush-style militia posts: 3 soldiers hold a rally point on the road, fight, and respawn */
  posts: Post[] = [];
  /** economy buildings: Smelters pay gold at the end of each wave */
  smelters: { id: number; x: number; z: number; paid: number }[] = [];
  smelterId = 1;
  private postId = 1;
  /** messages for the game layer to show (boss phases etc.) */
  announcements: string[] = [];
  /** the run's difficulty multipliers (set by the game layer) */
  diff = { hp: 1, speed: 1, leak: 1, adapt: 1 };

  // ---- spatial grid ----
  private cellStart = new Int32Array(GRID_N * GRID_N + 1);
  private cellItems = new Int32Array(MAX_ENEMIES); private cellOf = new Int32Array(MAX_ENEMIES);
  private cellCount = new Int32Array(GRID_N * GRID_N);
  private query: number[] = [];
  /** barrel-tip scratch for the projectile-tower rigs (src/sim/muzzles.ts) */
  private mzp = newPose();
  private aimScan = 0;

  // ---- towers & spells ----
  towers: Tower[] = [];
  private nextTowerId = 1;
  projectiles: Proj[] = [];
  private projFree: Proj[] = [];
  /** projectiles killed since the last compaction (still in the array) and the oldest-live scan cursor */
  private projDead = 0;
  private retireAt = 0;
  fields: Field[] = [];
  /** the ground grid: surfaces, fuel, plague, fog, corpse mass (docs/design/elements.md) */
  surface: Surface;
  /** Corpse Strata prototype (src/sim/strata.ts): off unless switched on */
  strata!: Strata;
  /** stones rolling along the roads (src/sim/boulder.ts) */
  boulders!: Boulders;
  /** plates that throw whoever stands on them (src/sim/spring.ts) */
  plates!: Plates;
  /** iron balls that swing over the road (src/sim/wrecker.ts) */
  wreckers!: Wreckers;
  /** foes as solid bodies (src/sim/crowd.ts); crowd.on = false lets them overlap */
  crowd!: Crowd;
  /** infected foes alive now */
  infected = 0;
  /** coins lying on the field (value 0 = empty slot) and gold the horde has carried off this run */
  piles: CoinPile[] = [];
  goldLooted = 0;
  /** this wave: foes spawned, and foes each element's verb touched per road (element * 8 + road) */
  waveBodies = 0; roadTouched = new Int32Array(56);
  /** the road each element touched most foes on last wave: its counter-units come down that one */
  equipRoad = new Uint8Array(7);
  private laneStatues = new Int32Array(8); private laneCrowd = new Int32Array(8);
  /** where every foe stood, one snapshot a second (Arcane rewinds to it): HIST × x, z, s */
  private hist = new Float32Array(MAX_ENEMIES * HIST * 3);
  private histAt = 0; private histClock = 0;
  private pending: PendingMeteor[] = [];
  /** the ward a boss raises at a third of his health, as a share of all of it */
  bossWard = 0.2;
  /** glowing craters of Sky Anchors; the newest comes first */
  private craters: { x: number; y: number; z: number; radius: number; left: number; tick: number; dps: number; element: ElementId; towerId: number }[] = [];
  /** until when a crater slows this foe (world time) */
  private eMire = new Float32Array(MAX_ENEMIES);
  /** while a Meteor Storm's blast goes off: a boss has already lost his share to it */
  private spareBoss = false;
  private familiarCount = 0;
  private triggerBudget = 0;
  /** how many of them this step has left */
  private breaks = 0;
  /** Tesla Coil On Hit / On Crit internal cooldown: world time each arc tower may next fire its bonus cast */
  private arcTrigReady = new Map<number, number>();
  private roadSamples: { x: number; y: number; z: number }[] = [];

  // ---- outputs for the renderer ----
  events: FxEvent[] = [];
  beams: BeamDraw[] = [];
  numbers: DamageNumber[] = [];

  // ---- economy / run ----
  gold = 300;
  lives = 100;
  /** Heart's Last Stand: fires once per run when the Heart first drops to 35% */
  lastStandUsed = false;
  /** seconds of Last Stand tower frenzy remaining */
  frenzyT = 0;
  maxLives = 100;
  bonuses: GlobalBonuses = { ...NO_BONUS };
  /** copies of each stacking relic taken so far (game/run.ts nextCopy) */
  relicCopies = new Map<string, number>();
  relics: RelicFlags = { ...DEFAULT_RELICS };
  /** share of the last wave's damage each element did: near 1, the next wave wears gear on every road (waves.ts equipHorde) */
  lean = new Float32Array(7);
  adaptive = new Float32Array(7); // extra resistance per element from adaptive waves
  private dealtBy = new Float64Array(7); private waveBy = new Float64Array(7);
  stats: RunStats = { kills: 0, leaked: 0, damage: 0, damageByElement: dmgRecord(this.dealtBy), biggestHit: 0, maxOnScreen: 0, fellToDeath: 0, shatters: 0, triggers: 0, combos: 0, warlords: 0, goldEarned: 0, refractions: 0 };
  waveDamage = dmgRecord(this.waveBy);
  spawnQueue: SpawnOrder[] = []; // sorted by `at` descending
  /** how many the wave had at its fullest, and whether its last tenth now runs: nobody waits for one ogre */
  private host = 0; /** 0 while the horde is whole, up to 1 as the last ones run */ run = 0; /** 1 for a horde of a thousand and more; the last of a small wave start later and run less */ private big = 0;
  spawnClock = 0;
  essenceDrops = 0; // elites slain this wave (essence for the meta layer)
  coreDrops: { id: string; x: number; z: number }[] = []; // Keystone finds for the game layer (rare, pity-timed)
  /** elite kills since the last Keystone find (pity timer; carried across waves) */
  keystonePity = 0;
  keystoneCarried = false;
  /** sworn Keystone Laws: per-tower effects applied in recompile */
  laws: string[] = [];

  /** who did what (src/sim/ledger.ts): counts only, never read by the sim */
  led: Ledger;

  private tmpP = { x: 0, z: 0, tx: 0, tz: 0 };
  private tmpE: Vec3 = { x: 0, y: 0, z: 0 };

  constructor(map: MapData, seed = 1) {
    this.map = map;
    this.rnd = mulberry32(seed * 7919 + 13);
    asFractions(this as unknown as Record<string, number>, 'time', 'gold', 'spawnClock', 'histClock', 'coinScan', 'leadX', 'leadZ', 'steer', 'cover', 'share', 'lump', 'siege', 'waveGoldMul');
    asFractions(this.stats, 'damage', 'biggestHit', 'goldEarned');
    this.surface = new Surface(map);
    this.led = new Ledger(map.paths.length);
    this.strata = new Strata(this, MAX_ENEMIES);
    this.boulders = new Boulders(this, MAX_ENEMIES); this.plates = new Plates(this, MAX_ENEMIES); this.wreckers = new Wreckers(this);
    this.crowd = new Crowd(this);
    this.shut = new Uint8Array(map.paths.length);
    for (let b = 0; b < map.bridges.length; b++) { this.bridgeMax.push(70); this.bridgeHp.push(70); this.bridgeDown.push(0); this.bridgeGrace.push(0); }
    for (let i = MAX_ENEMIES - 1; i >= 0; i--) this.free.push(i);
    // road sample points for mine layers
    for (const p of map.paths) for (let s = 4; s < p.length - 8; s += 3) {
      pathPoint(p, s, this.tmpP);
      this.roadSamples.push({ x: this.tmpP.x, y: p.y[pathSeg(p, s)], z: this.tmpP.z });
    }
  }

  // =====================================================================
  // Enemies
  // =====================================================================
  spawn(type: number, path: number, affix = 0, hpMul = 1, s = 0, equip = 0): number {
    const i = this.free.pop();
    if (i === undefined) return -1;
    const def = ENEMY_TYPES[type];
    const p = this.map.paths[path % this.map.paths.length];
    pathPoint(p, s, this.tmpP);
    const lane = (this.rnd() * 2 - 1) * (def.radius > 1.2 ? 0.8 : 2.3);
    let hp = def.hp * hpMul * this.diff.hp;
    if (affix & AFFIX.champion) hp *= 3;
    if (this.relics.bloodmoon) hp *= 1.25;
    this.eAlive[i] = 1;
    this.eSerial[i] = this.serialNext++;
    this.eType[i] = type;
    this.eX[i] = this.tmpP.x - this.tmpP.tz * lane + (this.rnd() - 0.5) * 2;
    this.eZ[i] = this.tmpP.z + this.tmpP.tx * lane + (this.rnd() - 0.5) * 2;
    this.eLvl[i] = 0;
    if (this.map.over !== null && !def.flying) { this.eSegB[i] = pathSeg(p, s); this.eLvl[i] = p.lvl[this.eSegB[i]]; }
    this.eY[i] = Math.max(this.map.over !== null ? this.footing(i, p) : heightAt(this.map, this.eX[i], this.eZ[i]), def.flying ? 0.5 : -99);
    this.eVx[i] = this.eVy[i] = this.eVz[i] = 0;
    this.eYaw[i] = Math.atan2(this.tmpP.tx, this.tmpP.tz);
    this.eHp[i] = this.eMaxHp[i] = hp;
    this.eScale[i] = (affix & AFFIX.champion ? 1.35 : 1) * (0.92 + this.rnd() * 0.16);
    this.eAnim[i] = this.rnd() * 6.28;
    this.eAir[i] = 0; this.eSpin[i] = 0; this.eFlash[i] = 0; this.eFrozen[i] = 0; this.eChill[i] = 0;
    this.eBurn[i] = 0; this.eBurnDps[i] = 0; this.ePoison[i] = 0; this.ePoisonT[i] = 0;
    this.eShield[i] = affix & AFFIX.shielded ? hp * 0.4 : 0;
    this.eCalm[i] = 99; this.eWardN[i] = 0; this.eWardT[i] = 0;
    this.eAffix[i] = affix;
    this.eBuried[i] = def.burrows ? 1 : 0;
    this.eDying[i] = 0;
    this.eS[i] = s;
    this.eStuck[i] = 0; this.eBestS[i] = s; this.ePhase[i] = 0; this.eNextFreeze[i] = 0; this.eNextHold[i] = 0; this.eHolds[i] = 0; this.eRested[i] = 0; this.eHoldTick[i] = -1; this.eResistT[i] = 0; this.eClankT[i] = 0;
    this.ePath[i] = def.flying ? -1 : path % this.map.paths.length;
    this.eLane[i] = lane;
    this.eStun[i] = 0;
    this.eTimer[i] = this.rnd() * 3;
    this.eAffixT[i] = this.eTimer[i];
    this.eSpeed[i] = def.speed * (affix & AFFIX.hasted ? 1.6 : 1) * (0.9 + this.rnd() * 0.2) * this.diff.speed * (def.flying ? 1 : this.march) * (def.kind === 'boss' ? this.lordMarch : 1);
    this.eArmor[i] = armorShare(def, (affix & AFFIX.champion) !== 0);
    this.eHeld[i] = 0;
    this.eFx[i] = 0;
    this.eLastTower[i] = -1; this.led.clear(i);
    this.eDmgAcc[i] = 0; this.eDmgT[i] = 0; this.eDmgCrit[i] = 0; this.eDmgStop[i] = 0;
    this.eGoldMul[i] = 1;
    this.eVuln[i] = 0; this.eShock[i] = 0; this.eGrav[i] = 0;
    this.eGripT[i] = this.eWallT[i] = -9; this.eGripS[i] = s; this.eChargeBy[i] = 0; this.eBleedN[i] = 0; this.eBleedPer[i] = 0; this.eBleedT[i] = 0; this.eCurse[i] = 0; this.eCurseT[i] = 0; this.eHook[i] = 0; this.eCharge[i] = 0; this.eLimp[i] = 0; this.eRansom[i] = 0;
    this.eDmgTaken[i] = 0; this.eBigHit[i] = 0; this.eDmgEl.fill(0, i * 7, i * 7 + 7); this.eTopTower[i] = -1; this.eTopW[i] = 0;
    this.eKick[i] = this.eTurn[i] = this.eDown[i] = this.eSteady[i] = this.eMire[i] = 0;
    this.eDelay[i] = 0; this.eFury[i] = 0; this.strata.spawned(i); this.boulders.fresh(i); this.plates.fresh(i);
    this.eGroup[i] = this.spawnGroupCur; this.eRift[i] = p.road;
    this.spawnVerbs(i, equip);
    if (i >= this.eCount) this.eCount = i + 1;
    this.aliveCount++;
    return i;
  }

  private release(i: number) {
    this.eAlive[i] = 0;
    this.aliveCount--;
    this.free.push(i);
    if (i === this.eCount - 1) {
      while (this.eCount > 0 && !this.eAlive[this.eCount - 1] && this.eDying[this.eCount - 1] <= 0) this.eCount--;
    }
  }

  /** the foes from where the last call left off up to slot `to` */
  private updateEnemies(dt: number, to: number) {
    // Each part of a foe's step is a method of its own: the first time anything rare happens the engine throws away the compiled code of
    // the method it happens in, and one loop with everything in it ran half its life uncompiled
    const { eAffix, eAir, eAlive, eDown, eFrozen, eGround, eLastTower, eStatue, eStuck, eStun, eTrait, eType, eVx, eVz } = this;
    let i = this.foeAt;
    for (; i < to && i < this.eCount; i++) {
      if (!eAlive[i]) { if (this.eDying[i] > 0) this.fade(i, dt); continue; }
      const def = ENEMY_TYPES[eType[i]];
      if (!this.wear(i, def, dt)) continue;

      // rare per-kind behaviour lives in small helpers so this hot loop keeps stable type
      // feedback (one huge body kept deoptimising, and unoptimised code boxes every float)
      const aff = eAffix[i];
      if (aff) this.enemyAffixes(i, aff, dt);
      if (SPECIAL[eType[i]]) this.enemySpecial(i, def, dt);
      // ---- airborne physics (thrown by gravity, knockback, explosions) ----
      if (eAir[i]) {
        if (eStatue[i]) this.shatterStatue(i, eLastTower[i], 1, this.led.thrower(i, this.led.row(eLastTower[i]))); // a thrown statue breaks
        else this.enemyAirborne(i, dt);
        continue;
      }
      if (this.groundLive || eTrait[i] === TRAIT_DOCTOR) this.groundTouch(i, def, dt);
      if (eGround[i] > 0) eGround[i] -= dt;

      if (eFrozen[i] > 0) {
        eFrozen[i] -= dt;
        if (eStatue[i]) { eStuck[i] = 0; if (eFrozen[i] <= 0) this.thaw(i); }
        continue;
      }
      if (eDown[i] > 0) { eDown[i] -= dt; eVx[i] = eVz[i] = 0; continue; }
      if (eStun[i] > 0) { eStun[i] -= dt; continue; }

      this.stride(i, def, dt);
    }
    this.foeAt = i;
  }
  private foeAt = 0;

  /** a body on the ground: it sinks away */
  private fade(i: number, dt: number) {
    const { eAir, eDying, eY } = this;
    eDying[i] -= dt;
    if (eAir[i]) { this.corpseFalls(i, dt); if (eAir[i]) { if (eDying[i] <= 0) eDying[i] = 0; return; } }
    if (eDying[i] < 0.9) eY[i] -= dt * 0.6; // sink over the last 0.9 s only, so heavies topple first
    if (eDying[i] <= 0) { eDying[i] = 0; }
  }

  /** harm over time and everything that runs out; false: it died of it */
  private wear(i: number, def: (typeof ENEMY_TYPES)[number], dt: number): boolean {
    const { eAlive, eBleedT, eBurn, eBurnDps, eCharge, eChill, eCurse, eCurseT, eDelay, eFlash, eFury, eGrav, eHook, eLimp, ePoisonT, eShock, eVuln } = this;
    eFlash[i] = Math.max(0, eFlash[i] - dt * 5);

    if (eFury[i] > 0) eFury[i] -= dt;
    else if (eDelay[i] > 0) eDelay[i] = Math.max(0, eDelay[i] - (VERB.delayMax / VERB.delayWindow) * dt);

    // ---- damage over time ----
    if (eBurn[i] > 0) {
      if (!(RUNES.pyre && this.relics.pyre)) eBurn[i] -= dt; // Eternal Pyre on trial: it never goes out
      this.hurt(i, eBurnDps[i] * dt * this.seep(i, this.led.burnBy[i]), 'fire', this.ownerOf(i, this.led.burnBy[i]), false, 9, true, this.led.burnBy[i]);
      if (!eAlive[i]) return false;
    }
    if (ePoisonT[i] > 0 && !this.sicken(i, def.mass, dt)) return false;
    if (eHook[i] > 0) eHook[i] -= dt;
    if (eBleedT[i] > 0 && !this.bleed(i, dt)) return false;
    if (eCharge[i] > 0) eCharge[i] -= dt;
    if (eLimp[i] > 0) eLimp[i] -= dt;
    if (eCurseT[i] > 0 && (eCurseT[i] -= dt) <= 0) eCurse[i] = 0;
    if (eChill[i] > 0) eChill[i] = Math.max(0, eChill[i] - dt * 0.7);
    if (eVuln[i] > 0) eVuln[i] -= dt;
    if (eShock[i] > 0) eShock[i] -= dt;
    if (eGrav[i] > 0) eGrav[i] -= dt;
    return true;
  }
  private sicken(i: number, mass: number, dt: number): boolean {
    const { eAlive, eDose, ePaid, ePaidT, ePoison, ePoisonT } = this;
    if (mass >= 8) ePoisonT[i] -= dt; // heavies shake it off in 5 s; anything smaller carries it to the grave
    else if (!this.off(4)) ePoison[i] = Math.min(this.venomCap(i), eDose[i] * VERB.incubateMax, ePoison[i] * (1 + VERB.incubate * dt));
    let paid = 0;
    if (ePaidT[i] > 0) { ePaidT[i] -= dt; paid = ePaid[i]; }
    this.hurt(i, Math.max(0, ePoison[i] - paid) * dt * this.seep(i, this.led.venomBy[i]), 'poison', this.ownerOf(i, this.led.venomBy[i]), false, 9, true, this.led.venomBy[i]);
    if (!eAlive[i]) return false;
    if (ePoisonT[i] <= 0) { ePoison[i] = 0; eDose[i] = 0; ePaidT[i] = 0; }
    return true;
  }
  private bleed(i: number, dt: number): boolean {
    const { eAir, eAlive, eBleedEl, eBleedN, eBleedPer, eBleedT, eFrozen, eStun, eVx, eVz } = this;
    // Bleed runs 2.5x faster while the foe is walking (not frozen, stunned, airborne or rooted)
    eBleedT[i] -= dt;
    const walking = eFrozen[i] <= 0 && eStun[i] <= 0 && !eAir[i] && eVx[i] * eVx[i] + eVz[i] * eVz[i] > 0.09;
    this.hurt(i, eBleedN[i] * eBleedPer[i] * (walking ? AFFLICT.bleedMoving : 1) * dt * this.seep(i, this.led.bleedBy[i]), ALL_ELEMENTS[eBleedEl[i]], this.ownerOf(i, this.led.bleedBy[i]), false, 9, true, this.led.bleedBy[i]);
    if (!eAlive[i]) return false;
    if (eBleedT[i] <= 0) { eBleedN[i] = 0; eBleedPer[i] = 0; }
    return true;
  }

  private stride(i: number, def: (typeof ENEMY_TYPES)[number], dt: number) {
    const map = this.map, T = this.lane;
    const { eAnim, eBack, eChill, eGround, eLane, eLimp, eLure, ePanic, ePath, eS, eSegA, eShoved, eSpeed, eVx, eVz, eX, eYaw, eZ } = this;
    const aff = this.eAffix[i], slow = Math.min(0.65, eChill[i] * 0.13) * slowFelt(def.kind, aff) * (def.kind === 'boss' ? 1 : 1 - this.big * this.run / 2);
    let spd = eSpeed[i] * (1 - slow) * (eGround[i] > 0 ? 0.5 : 1) * (eLimp[i] > 0 ? 1 - TRIAL.limp * slowFelt(def.kind, aff) : 1) * (1 + this.run * (def.kind === 'boss' ? HURRY_BOSS * this.big : 0.8 + (HURRY - 0.8) * this.big)); // a dragged-down flyer trudges
    if (this.eMire[i] > this.time) { const whole = eSpeed[i] * (1 - SLAM.most), k = 1 - SLAM.slow * (def.kind === 'boss' ? 1 - MAX_RESIST : slowFelt(def.kind, aff)); if (spd > whole) spd = Math.max(whole, spd * k); }
    if (this.strata.on && this.strata.rush[i] > 0) { this.strata.rush[i] -= dt; spd *= STRATA.flood; }
    let tx: number, tz: number;
    if (ePath[i] < 0) {
      tx = FORTRESS.x; tz = FORTRESS.z + FORTRESS.r * 0.5;
    } else {
      const p = map.paths[ePath[i]];
      // pathPointHint, written out: 3.5 m further along the road
      const { cum, pts, dir } = p;
      const s = clamp(eS[i] + 3.5, 0, p.length);
      const g = segHint(cum, s, eSegA[i]), t = (s - cum[g]) / (cum[g + 1] - cum[g] || 1), rx = dir[g * 2], rz = dir[g * 2 + 1];
      eSegA[i] = g;
      const ax = pts[g * 2], az = pts[g * 2 + 1];
      tx = ax + (pts[g * 2 + 2] - ax) * t - rz * eLane[i];
      tz = az + (pts[g * 2 + 3] - az) * t + rx * eLane[i];
      // cutting the inside of a bend outruns the arc length; catch eS up so the look-ahead stays ahead
      const ahead = hypot2(tx - eX[i], tz - eZ[i]);
      if (ahead < 3 && !(ePanic[i] > 0 && eBack[i])) eS[i] = Math.min(p.length, eS[i] + 3.5 - ahead);
      // and on the outside of a long winding the arc length outruns the foe: hold it back, or it would cut across the bends
      else if (map.over !== null && ahead > 5 && ahead < 9 && eShoved[i] <= 0 && ePanic[i] <= 0) {
        const lag = (tx - eX[i]) * rx + (tz - eZ[i]) * rz - 5; // along the road only: one who stands beside it is not behind
        if (lag > 0) eS[i] = Math.max(0, eS[i] - Math.min(lag, 0.5) * spd * dt);
      }
      if (this.barricades.length > 0 || this.posts.length > 0 || this.anyBridgeDown || this.strata.on || (def.mass >= 8 && this.towers.length > 0) || eLure[i] >= 0 || ePanic[i] > 0) {
        T[5] = tx; T[6] = tz;
        if (this.waylaid(i, def, dt, p)) return;
        tx = T[5]; tz = T[6];
      }
    }
    let dx = tx - eX[i], dz = tz - eZ[i];
    const dl = hypot2(dx, dz) || 1;
    dx /= dl; dz /= dl;
    this.steer = 5;
    if (this.groundLive) { T[5] = dx; T[6] = dz; this.groundMarch(i, def, dt); spd *= T[7]; }
    const k = Math.min(1, dt * this.steer);
    eVx[i] += (dx * spd - eVx[i]) * k;
    eVz[i] += (dz * spd - eVz[i]) * k;
    const mx = eVx[i] * dt, mz = eVz[i] * dt;
    eX[i] += mx; eZ[i] += mz;
    const moved = hypot2(mx, mz);
    eAnim[i] += moved * (3.2 / Math.max(0.6, def.height * 0.6));
    if (moved > 1e-4) {
      const want = Math.atan2(mx, mz);
      let d = want - eYaw[i];
      while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; // the short way round
      eYaw[i] += d * Math.min(1, dt * 8);
    }
    if (ePath[i] < 0) this.glide(i, def, dt); else { T[5] = mx; T[6] = mz; T[7] = moved; this.tread(i, dt); }
  }

  /**
   * Numbers handed from one part of a foe's step to the next; as arguments each would be boxed, thousands of times a step.
   * 0..3: a place on its road and the way the road runs there, 4: metres along it, 5 and 6: where it wants to go, the way it goes, or how far it went, 7: a factor or a length
   */
  private readonly lane = new Float64Array(8);
  /** what may hold a foe up or lead it off its road; true: it goes nowhere this step */
  private waylaid(i: number, def: (typeof ENEMY_TYPES)[number], dt: number, p: MapData['paths'][number]): boolean {
    const P = this.tmpP, T = this.lane;
    const { eBuried, eLure, ePanic, eS, eStuck, eVx, eVz, eX, eZ } = this;
    if ((this.barricades.length || this.posts.length || (def.mass >= 8 && this.towers.length)) && !eBuried[i] && this.enemyBlocked(i, def, dt)) return true;
    if (this.strata.on && this.strata.hold(i, def, dt)) return true;
    if (eLure[i] >= 0) {
      const at = this.chaseCoins(i, dt);
      if (at === 2) return true; // looting
      if (at === 1) { const pl = this.piles[eLure[i]]; T[5] = pl.x; T[6] = pl.z; eStuck[i] = 0; }
    } else if (ePanic[i] > 0) {
      // bolt back the way it came, off to one side
      ePanic[i] -= dt; eStuck[i] = 0;
      if (this.eDue[i] > 0) { this.eDue[i] = Math.max(0, this.eDue[i] - this.eSpeed[i] * dt); if (ePanic[i] <= 0) { if (this.toGate(i) < this.eDue[i] - 2) ePanic[i] = 0.3; else this.eDue[i] = 0; } } // slower uphill than reckoned: on, until it is as late as it would have been
      pathPoint(p, Math.max(0, eS[i] - 3), P);
      const side = i & 1 ? 3 : -3;
      T[5] = P.x - P.tz * side; T[6] = P.z + P.tx * side;
    }
    if (this.anyBridgeDown) {
      const bt = this.bridgeAt(T[5], T[6]);
      if (bt >= 0 && this.bridgeDown[bt] > 0 && this.bridgeAt(eX[i], eZ[i]) < 0) {
        // the span ahead is gone: mill about at the edge (horde compression)
        eVx[i] *= 0.8; eVz[i] *= 0.8; eStuck[i] = 0;
        return true;
      }
    }
    return false;
  }

  private glide(i: number, def: (typeof ENEMY_TYPES)[number], dt: number) {
    const { eAir, eGround, eS, eVx, eVy, eVz, eX, eY, eZ } = this;
    const g = floorAt(this.map, eX[i], eZ[i]); // over decks, not under them
    const v = hypot2(eVx[i], eVz[i]) || 1, dx = eVx[i] / v, dz = eVz[i] / v;
    // flight altitude is added via def.alt (hitY / renderer hover); it climbs before it comes to a hill
    let cruise = Math.max(g, 0.5); if (eGround[i] <= 0) cruise = Math.max(cruise, floorAt(this.map, eX[i] + dx * 3, eZ[i] + dz * 3), floorAt(this.map, eX[i] + dx * 6, eZ[i] + dz * 6));
    if (eGround[i] > 0) {
      if (g < CHASM_FLOOR + 8) { eAir[i] = 1; eVy[i] = -2; return; } // dragged down with no ground below: it falls
      cruise = g - (def.alt ?? 0);
    }
    eY[i] = Math.max(eY[i] + (cruise - eY[i]) * Math.min(1, dt * 3), g - (def.alt ?? 0) + (eGround[i] > 0 ? 0 : 0.6));
    // round what stands in its way: a tower, a gatehouse
    if (eGround[i] <= 0) {
      const side = Math.min(v, 6) * dt;
      for (const t of this.towers) this.swerve(i, t.x, t.z, 2.3, dx, dz, side);
      for (const t of this.map.tall) this.swerve(i, t.x, t.z, t.r, dx, dz, side);
    }
    eS[i] = 400 - hypot2(eX[i] - FORTRESS.x, eZ[i] - FORTRESS.z);
    if (hypot2(eX[i] - FORTRESS.x, eZ[i] - FORTRESS.z) < FORTRESS.r * 0.7) { this.leak(i); }
  }

  /** flyer i slides to the nearer side of a round thing ahead, never faster than it flies */
  private swerve(i: number, x: number, z: number, r: number, dx: number, dz: number, most: number) {
    const ox = x - this.eX[i], oz = z - this.eZ[i], on = ox * dx + oz * dz; if (on < -r || on > r + 5) return;
    const off = ox * dz - oz * dx, room = r - Math.abs(off); if (room <= 0) return; // off > 0: it stands to the right, slide left
    const s = Math.min(room, most) * (off > 0 ? -1 : 1);
    this.eX[i] += dz * s; this.eZ[i] -= dx * s;
  }

  private tread(i: number, dt: number) {
    const map = this.map, T = this.lane, moved = T[7];
    const { eAir, eBack, eBestS, eLane, eLvl, ePanic, ePath, eS, eSegB, eShoved, eStuck, eVy, eX, eY, eZ } = this;
    const p = map.paths[ePath[i]];
    const g0 = segHint(p.cum, clamp(eS[i], 0, p.length), eSegB[i]), rx = p.dir[g0 * 2], rz = p.dir[g0 * 2 + 1];
    eSegB[i] = g0;
    const on = Math.max(eShoved[i] > 0 || ePanic[i] > 0 ? -moved : -0.5 * moved, T[5] * rx + T[6] * rz);
    eS[i] = Math.max(0, eS[i] + (ePanic[i] > 0 && eBack[i] ? Math.min(0, on) : on));
    if (eShoved[i] > 0) { eShoved[i] -= dt; eStuck[i] = 0; }
    if ((eShoved[i] > 0 || ePanic[i] > 0) && eS[i] < eBestS[i]) eBestS[i] = eS[i];
    if (map.over !== null) eLvl[i] = p.lvl[eSegB[i]];
    const g = map.over !== null ? this.footing(i, p) : this.anyBridgeDown ? this.groundH(eX[i], eZ[i]) : heightAt(map, eX[i], eZ[i]);
    if (g < CHASM_FLOOR + 8 && this.eBuried[i] > 0 && !this.anyBridgeDown) { // the crowd does not steer who digs: cutting a corner of a deck it keeps to the planks
      const P = this.tmpP; pathPoint(p, eS[i], P); eLane[i] *= 0.8;
      eX[i] += (P.x - eX[i]) * 0.2; eZ[i] += (P.z - eZ[i]) * 0.2; return;
    }
    if (g < CHASM_FLOOR + 8) { eAir[i] = 1; eVy[i] = 0; return; } // shoved off the bridge or a deck (or it fell)
    eY[i] = map.over !== null ? eY[i] + (g - eY[i]) * Math.min(1, dt * 14) : this.strata.on ? eY[i] + (g + this.strata.lift(ePath[i], eS[i], eLane[i]) - eY[i]) * Math.min(1, dt * 12) : g;
    if (eS[i] >= p.length - 1.5) { this.leak(i); return; }
    if (map.forks.length > 0) this.atFork(i);
    // watchdog: anything that makes no forward progress for 6 s snaps back onto its road
    if (eS[i] > eBestS[i] + 0.5) { eBestS[i] = eS[i]; eStuck[i] = 0; }
    else if ((eStuck[i] += dt) > 6) this.enemyUnstick(i, p);
  }

  private enemyAffixes(i: number, aff: number, dt: number) {
    // the Last Stand bone shield is granted once; it must not regenerate like the Shielded affix (made bosses unkillable)
    if ((aff & AFFIX.shielded) && this.ePhase[i] < 2) {
      if (this.eCalm[i] < 1 || this.eWardT[i] > 0) this.eWardT[i] += dt;
      this.eCalm[i] += dt;
      const full = this.eMaxHp[i] * WARD.back;
      if (this.eCalm[i] >= WARD.calm && this.eWardN[i] < WARD.times && this.eShield[i] < full) { this.eShield[i] = full; this.eWardN[i]++; this.eCalm[i] = 0; }
    }
    this.eAffixT[i] -= dt;
    if (this.eAffixT[i] <= 0) {
      this.eAffixT[i] = 4 + this.rnd() * 2;
      if ((aff & AFFIX.teleporter) && !this.eAir[i] && this.ePath[i] >= 0) {
        const P = this.tmpP;
        this.eS[i] += 9;
        const p = this.map.paths[this.ePath[i]];
        pathPoint(p, this.eS[i], P);
        this.eX[i] = P.x - P.tz * this.eLane[i];
        this.eZ[i] = P.z + P.tx * this.eLane[i];
        this.events.push({ t: 'nova', x: this.eX[i], y: this.eY[i] + 1, z: this.eZ[i], radius: 1.5, element: 'arcane' });
      }
    }
  }

  private enemySpecial(i: number, def: (typeof ENEMY_TYPES)[number], dt: number) {
    // shamans ward their neighbours
    if (def.kind === 'shaman') {
      this.eTimer[i] -= dt;
      if (this.eTimer[i] <= 0) {
        this.eTimer[i] = 4;
        this.nearAt(this.eX[i], this.eY[i], this.eZ[i], 6);
        for (const j of this.query) if (j !== i) this.eShield[j] = Math.max(this.eShield[j], this.eMaxHp[j] * 0.3);
        this.events.push({ t: 'nova', x: this.eX[i], y: this.eY[i] + 0.5, z: this.eZ[i], radius: 6, element: 'arcane' });
      }
    }
    if ((def.kind === 'boss' || def.kind === 'juggernaut') && this.ePhase[i] < 2) {
      const f = this.eHp[i] / this.eMaxHp[i];
      if (f < (this.ePhase[i] === 0 ? 0.66 : 0.33)) this.bossPhase(i, ++this.ePhase[i]);
    }
    if (def.kind === 'boss') {
      this.eTimer[i] -= dt;
      if (this.eTimer[i] <= 0 && this.ePath[i] >= 0) {
        this.eTimer[i] = 3;
        this.spawnGroupCur = this.eGroup[i];
        for (let k = 0; k < 6; k++) this.spawn(0, this.ePath[i], 0, 1 + this.time / 600, Math.max(0, this.eS[i] - 2));
        this.spawnGroupCur = 0;
      }
    }
    if (def.burrows) {
      this.eTimer[i] -= dt;
      if (this.eTimer[i] <= 0) { this.eBuried[i] ^= 1; this.eTimer[i] = this.eBuried[i] ? 3.2 : 2.2; }
    }
  }

  /** who died in the air falls on in its arc and lies where it lands; nothing in the sim reads it */
  private corpseFalls(i: number, dt: number) {
    this.eVy[i] -= GRAVITY * dt;
    this.eX[i] = clamp(this.eX[i] + this.eVx[i] * dt, -MAP_HALF + 1, MAP_HALF - 1); this.eZ[i] = clamp(this.eZ[i] + this.eVz[i] * dt, -MAP_HALF + 1, MAP_HALF - 1);
    const was = this.eY[i]; this.eY[i] += this.eVy[i] * dt;
    this.eSpin[i] += dt * (this.eTurn[i] || 6 + hypot2(this.eVx[i], this.eVz[i]) * 0.4);
    const g = floorAt(this.map, this.eX[i], this.eZ[i], was + 1.5);
    if (this.eY[i] <= g && g > CHASM_FLOOR + 8) { this.eY[i] = g; this.eAir[i] = 0; this.eSpin[i] = 0; this.eVx[i] = this.eVy[i] = this.eVz[i] = 0; this.events.push({ t: 'land', x: this.eX[i], y: g, z: this.eZ[i], heavy: false }); }
  }
  private enemyAirborne(i: number, dt: number) {
    this.eVy[i] -= GRAVITY * dt;
    this.eX[i] += this.eVx[i] * dt;
    this.eY[i] += this.eVy[i] * dt;
    this.eZ[i] += this.eVz[i] * dt;
    this.eSpin[i] += dt * (this.eTurn[i] || 6 + hypot2(this.eVx[i], this.eVz[i]) * 0.4);
    this.eX[i] = clamp(this.eX[i], -MAP_HALF + 1, MAP_HALF - 1);
    this.eZ[i] = clamp(this.eZ[i], -MAP_HALF + 1, MAP_HALF - 1);
    const g = this.map.over !== null ? this.fallFloor(i, dt) : this.groundH(this.eX[i], this.eZ[i]);
    // the abyss floor is uneven (up to 4 m above CHASM_FLOOR): landing anywhere on it is the end
    if (this.eY[i] <= CHASM_FLOOR + 1.5 || (g < CHASM_FLOOR + 8 && this.eY[i] <= g)) { this.kill(i, 'gravity', this.eLastTower[i], 0, true, this.led.thrower(i, this.led.row(this.eLastTower[i]))); return; }
    if (this.eY[i] <= g && this.eVy[i] < 0) {
      // an orb's throw does no harm by itself: only what it fell further than it was thrown up counts
      const kick = this.eKick[i], impact = kick > 0 ? Math.sqrt(Math.max(0, this.eVy[i] * this.eVy[i] - kick * kick)) : -this.eVy[i];
      this.eY[i] = g;
      this.eAir[i] = 0;
      this.eSpin[i] = 0;
      const V = hypot2(this.eVx[i], this.eVz[i]) < 0.01 ? MINE : SIEGE; // straight up and down: that was a mine
      this.eVx[i] *= 0.2; this.eVz[i] *= 0.2; this.eVy[i] = 0;
      this.events.push({ t: 'land', x: this.eX[i], y: g, z: this.eZ[i], heavy: impact > 14 });
      if (impact > 9) this.hurt(i, (impact - 9) * 0.04 * this.eMaxHp[i] + (impact - 9) * 6, 'gravity', this.eLastTower[i], false, 9, true, this.led.thrower(i, this.led.row(this.eLastTower[i])));
      if (this.eTouch[i] & 8 && (impact > 4 || kick > 4) && !this.off(3)) this.crush(i);
      if (this.eAlive[i]) {
        // a black hole's throw that went astray: one hop back to where that seized it
        if (this.ePath[i] >= 0 && this.time - this.eGripT[i] < 4 && (!this.roadNextTo(i, this.eX[i], g, this.eZ[i], this.eLvl[i]) || this.map.paths[this.byRoad].length - this.byS < this.map.paths[this.ePath[i]].length - Math.min(this.eS[i], this.eGripS[i]) - 2)) {
          this.castOut(i, 0, 0, 0, 4, this.eFury[i] > 0); this.eGripT[i] = -9; this.eKick[i] = this.eVy[i]; this.eTossS[i] = this.eS[i]; return;
        }
        const road = this.ePath[i], was = this.eS[i], left = Math.max(this.toGate(i), this.eDue[i], this.time - this.eGripT[i] < 4 && road >= 0 ? this.map.paths[road].length - this.eGripS[i] : 0);
        this.resyncPath(i); this.led.shoveBy[i] = 65535; // on its feet again
        if (kick > 0) {
          this.eKick[i] = this.eTurn[i] = 0; this.eDown[i] = V.lie; this.eSteady[i] = this.time + V.lie + V.steady;
          if (this.ePath[i] === road && this.eS[i] > this.eTossS[i] && this.eS[i] - was < 12) this.eS[i] = this.eTossS[i]; // a bend must not make it a short cut
          this.eBestS[i] = this.eS[i]; this.eStuck[i] = 0;
        }
        // a fall onto a stretch nearer to the gate is no short cut either: it runs back up the road first, and is as late as if it had walked
        const won = left - this.toGate(i);
        this.eDue[i] = won > GAINED ? left : 0;
        if (won > GAINED) { this.eBack[i] = 1; this.ePanic[i] = Math.max(this.ePanic[i], ((this.map.over !== null ? 0.6 : 0.5) * won + 0.3 * Math.min(won, 10)) / Math.max(1, this.eSpeed[i])); this.eBestS[i] = this.eS[i]; this.eStuck[i] = 0; }
      }
      this.plates.landed(i);
    }
  }

  /** barricades, siege targets and militia stop an enemy's march; true when it was held this tick */
  private enemyBlocked(i: number, def: (typeof ENEMY_TYPES)[number], dt: number): boolean {
    if (this.barricades.length) {
      let blocked = false;
      for (const b of this.barricades) {
        // the wall spans the full road: test in its local frame (v along the road, u across it)
        const dx = this.eX[i] - b.x, dz = this.eZ[i] - b.z;
        const fx = b.fx, fz = b.fz;
        const v = dx * fx + dz * fz, u = dx * fz - dz * fx;
        if (this.map.over !== null && Math.abs(this.eY[i] - b.y) > LEVEL_GAP) continue; // the road above or below this one
        if (Math.abs(u) > WALL_HALF || v < -1.6 || v > 0.4) continue;
        if (b.atk++ < 10) b.hp -= Math.min(4, def.mass) * (3 + this.waveNo * 0.5) * (def.kind === 'boss' ? 1 : 1 + this.big * this.run) * dt; // only ~10 can swing at once
        if (v > -0.6) { this.eX[i] -= fx * 0.6 * dt * 4; this.eZ[i] -= fz * 0.6 * dt * 4; } // can't pass through
        b.hitT = 0.15;
        blocked = true;
        break;
      }
      if (blocked) { this.eWallT[i] = this.time; this.eVx[i] *= 0.6; this.eVz[i] *= 0.6; this.eStuck[i] = 0; this.eAnim[i] += dt * 2; return true; }
    }
    if (def.mass >= 8 && !this.eAir[i] && this.towers.length) {
      // siege: ogres, juggernauts and warlords stop to smash towers built hard against the road
      let sieged = false;
      for (const t of this.towers) {
        if (t.wrecked) continue;
        const dt2 = (t.x - this.eX[i]) ** 2 + (t.z - this.eZ[i]) ** 2;
        if (dt2 > 5.5 * 5.5 || (this.map.over !== null && Math.abs(this.eY[i] - t.y) > 6)) continue; // its fists do not reach another storey
        const mx = this.towerMaxHp(t);
        if (t.maxHp !== mx) { t.hp = (t.hp ?? mx) + mx - (t.maxHp ?? mx); t.maxHp = mx; } // levelled up mid-wave
        t.hp = (t.hp ?? mx) - Math.min(20, def.mass) * (5 + this.waveNo * 1.0) * dt;
        t.hitT = 0.15;
        this.eYaw[i] = Math.atan2(t.x - this.eX[i], t.z - this.eZ[i]);
        if (t.hp <= 0) this.wreckTower(t);
        sieged = true;
        break;
      }
      if (sieged) { this.eVx[i] *= 0.6; this.eVz[i] *= 0.6; this.eStuck[i] = 0; this.eAnim[i] += dt * 2; return true; }
    }
    if (this.posts.length && !this.eAir[i] && this.ePikes[i] < MILITIA_HOLD) {
      let engaged = false;
      for (const p of this.posts) for (const so of p.soldiers) {
        if (so.respawn > 0) continue;
        const ds = (this.eX[i] - so.x) ** 2 + (this.eZ[i] - so.z) ** 2;
        if (ds > 1.7 * 1.7 || (this.map.over !== null && Math.abs(this.eY[i] - p.y) > LEVEL_GAP)) continue;
        if (so.atk++ < 4) so.hp -= Math.min(6, def.mass) * (5 + this.waveNo * 0.8) * dt;
        so.hitT = 0.15;
        engaged = true;
        break;
      }
      if (engaged) { this.ePikes[i] += dt; this.eWallT[i] = this.time; this.eVx[i] *= 0.6; this.eVz[i] *= 0.6; this.eStuck[i] = 0; this.eAnim[i] += dt * 2; return true; }
    }
    return false;
  }

  /** watchdog: snap an enemy that made no progress for 6 s back onto its road */
  private enemyUnstick(i: number, p: MapData['paths'][number]) {
    const P = this.tmpP;
    this.eStuck[i] = 0;
    this.resyncPath(i);
    pathPoint(p, this.eS[i] + 1, P);
    if (hypot2(P.x - this.eX[i], P.z - this.eZ[i]) > 4 || this.eS[i] <= this.eBestS[i] + 0.5) {
      this.eS[i] = Math.max(this.eS[i], this.eBestS[i]) + 1;
      pathPoint(p, this.eS[i], P);
      this.eX[i] = P.x; this.eZ[i] = P.z;
    }
    this.eBestS[i] = this.eS[i];
  }

  /** index of the bridge deck under (x, z), or -1 */
  bridgeAt(x: number, z: number): number {
    const bs = this.map.bridges;
    const sc = this.bridgeSC;
    if (sc.length !== bs.length * 2) { sc.length = 0; for (const br of bs) sc.push(Math.sin(br.angle), Math.cos(br.angle)); }
    for (let b = 0; b < bs.length; b++) {
      const br = bs[b];
      const dx = x - br.x, dz = z - br.z;
      const sn = sc[b * 2], cs = sc[b * 2 + 1];
      const along = dx * sn + dz * cs;
      const across = dx * cs - dz * sn;
      if (Math.abs(along) < br.halfLength && Math.abs(across) < br.halfWidth + 0.6) return b;
    }
    return -1;
  }
  /** cached sin/cos of each bridge's angle (bridgeAt runs per enemy per tick while a span is down) */
  private bridgeSC: number[] = [];

  /** terrain height, except a collapsed bridge drops into the abyss */
  groundH(x: number, z: number): number {
    if (this.bridgeDown.length) {
      let down = false;
      for (let b = 0; b < this.bridgeDown.length; b++) if (this.bridgeDown[b] > 0) { down = true; break; }
      if (down) { const b = this.bridgeAt(x, z); if (b >= 0 && this.bridgeDown[b] > 0) return CHASM_FLOOR - 6; }
    }
    return heightAt(this.map, x, z);
  }

  /** between waves: what still stands is whole again, so that scratches never add up to a broken bridge */
  mendBridges() { for (let b = 0; b < this.bridgeHp.length; b++) if (this.bridgeDown[b] <= 0) this.bridgeHp[b] = this.bridgeMax[b]; }
  /** heavy blasts crack bridges; at 0 hp the span collapses and everything on it falls */
  private damageBridges(x: number, z: number, radius: number, gen: number, by: number) {
    if (radius < 2.5) return;
    const mul = by > 0 ? BRIDGE_CRACK.tower : BRIDGE_CRACK.power;
    const bs = this.map.bridges;
    for (let b = 0; b < bs.length; b++) {
      if (this.bridgeDown[b] > 0 || this.bridgeGrace[b] > 0) continue;
      const br = bs[b];
      if (hypot2(x - br.x, z - br.z) > br.halfLength + radius) continue;
      this.bridgeHp[b] -= mul * radius * (gen <= 1 ? 1 : 0.5);
      if (this.bridgeHp[b] <= 0) this.collapseBridge(b, by);
    }
  }

  collapseBridge(b: number, by = 0) {
    const br = this.map.bridges[b];
    this.bridgeDown[b] = 18;
    this.bridgeMax[b] += 35;
    this.stats2.bridgesBroken++;
    let n = 0;
    for (let i = 0; i < this.eCount; i++) {
      if (!this.eAlive[i] || this.eAir[i] || this.ePath[i] < 0) continue;
      if (this.bridgeAt(this.eX[i], this.eZ[i]) !== b) continue;
      this.led.shoveBy[i] = by;
      this.eAir[i] = 1; this.eVy[i] = 2 + this.rnd() * 3; this.eVx[i] *= 0.3; this.eVz[i] *= 0.3; n++;
    }
    for (let a = -br.halfLength; a <= br.halfLength; a++) for (let u = -br.halfWidth; u <= br.halfWidth; u++)
      this.surface.clearCell(this.surface.cell(br.x + Math.sin(br.angle) * a + Math.cos(br.angle) * u, br.z + Math.cos(br.angle) * a - Math.sin(br.angle) * u));
    const y = heightAt(this.map, br.x, br.z);
    for (let k = -2; k <= 2; k++) {
      const ex = br.x + Math.sin(br.angle) * k * br.halfLength * 0.45, ez = br.z + Math.cos(br.angle) * k * br.halfLength * 0.45;
      this.events.push({ t: 'explode', x: ex, y, z: ez, element: k % 2 ? 'fire' : 'gravity', radius: 5 });
      this.events.push({ t: 'land', x: ex, y, z: ez, heavy: true });
    }
    this.announcements.push(`⚠ A bridge collapses! ${n ? `${n} ${n === 1 ? 'enemy falls' : 'enemies fall'} into the chasm. ` : ''}The horde must wait for repairs`);
  }

  /** `y`: which storey is meant, where two roads cross above each other (the upper one without it) */
  canBarricade(x: number, z: number, y?: number): boolean {
    if (!Number.isFinite(x + z)) return false;
    if (this.roadYaw(x, z, y) === null) return false; // junctions: no single road to span
    if (!roadHere(this.map, x, z, y) || this.bridgeAt(x, z) >= 0) return false;
    if (hypot2(x - FORTRESS.x, z - FORTRESS.z) < FORTRESS.r + 4) return false;
    for (const b of this.barricades) if (hypot2(b.x - x, b.z - z) < 8) return false;
    return this.barricades.length < 6;
  }

  /** direction of the single road at (x,z), or null where roads meet (tangents disagree) */
  roadYaw(x: number, z: number, y?: number): number | null {
    let best = 1e9, yaw = 0;
    const storeys = this.map.over !== null, h = storeys ? floorAt(this.map, x, z, y) : 0;
    const near: number[] = [];
    for (const p of this.map.paths) {
      let pb = 1e9, py = 0;
      for (let s = 0; s < p.length; s += 1) {
        pathPoint(p, s, this.tmpP);
        const d = (this.tmpP.x - x) ** 2 + (this.tmpP.z - z) ** 2;
        if (storeys && d < 400 && Math.abs(p.y[pathSeg(p, s)] - h) > LEVEL_GAP) continue;
        if (d < pb) { pb = d; py = Math.atan2(this.tmpP.tx, this.tmpP.tz); }
      }
      if (pb < 7 * 7) near.push(py);
      if (pb < best) { best = pb; yaw = py; }
    }
    for (const a of near) { const da = Math.abs(Math.atan2(Math.sin(a - yaw), Math.cos(a - yaw))); if (da > 0.45) return null; }
    return yaw;
  }

  placeBarricade(x: number, z: number, hp: number, at?: number) {
    const yaw = this.roadYaw(x, z, at) ?? 0, y = floorAt(this.map, x, z, at);
    const b = { id: this.barricadeId++, x, y, z, yaw, hp, maxHp: hp, hitT: 0, atk: 0, fx: Math.sin(yaw), fz: Math.cos(yaw) };
    this.barricades.push(b);
    this.events.push({ t: 'land', x, y, z, heavy: true });
    return b;
  }

  towerMaxHp(t: Tower) { return Math.round(400 * (1 + 0.5 * (t.level - 1))); }
  /** what is left of it, for a save: one that levelled up since the last repair has the new level's share too */
  towerHp(t: Tower): number | undefined { return t.hp === undefined || t.maxHp === undefined || t.wrecked ? t.hp : t.hp + this.towerMaxHp(t) - t.maxHp; }
  wreckTower(t: Tower) {
    t.wrecked = true; t.hp = 0; t.disabled = 1e9; t.overclock = false;
    this.events.push({ t: 'explode', x: t.x, y: t.y + 3, z: t.z, element: 'fire', radius: 4 });
    this.events.push({ t: 'land', x: t.x, y: t.y, z: t.z, heavy: true });
    this.announcements.push('⚠ A tower has been wrecked! It will be rebuilt after the wave');
  }
  /** wrecked towers are rebuilt between waves */
  repairTowers() {
    for (const t of this.towers) { t.maxHp = this.towerMaxHp(t); if (t.wrecked) t.disabled = 0; t.wrecked = false; t.hp = t.maxHp; }
  }

  canPost(x: number, z: number, y?: number): boolean {
    if (!Number.isFinite(x + z) || !roadHere(this.map, x, z, y) || this.bridgeAt(x, z) >= 0) return false;
    if (hypot2(x - FORTRESS.x, z - FORTRESS.z) < FORTRESS.r + 4) return false;
    for (const p of this.posts) if (hypot2(p.x - x, p.z - z) < 10) return false;
    return this.posts.length < 4;
  }

  placePost(x: number, z: number, hp: number, dmg: number, at?: number): Post {
    const y = floorAt(this.map, x, z, at);
    const soldiers: Soldier[] = [];
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2;
      const ox = Math.sin(a) * 1.6, oz = Math.cos(a) * 1.6;
      soldiers.push({ x: x + ox, z: z + oz, ox, oz, yaw: 0, hp, maxHp: hp, respawn: 0, cd: k * 0.25, target: -1, hitT: 0, swing: 0, kills: 0, atk: 0 });
    }
    const p: Post = { id: this.postId++, x, y, z, dmg, soldiers };
    this.posts.push(p);
    this.events.push({ t: 'land', x, y, z, heavy: false });
    return p;
  }

  private updatePosts(dt: number) {
    for (const p of this.posts) for (const so of p.soldiers) {
      so.hitT = Math.max(0, so.hitT - dt);
      so.swing = Math.max(0, so.swing - dt * 3);
      if (so.respawn > 0) {
        so.respawn -= dt;
        if (so.respawn <= 0) { so.hp = so.maxHp; so.x = p.x + so.ox; so.z = p.z + so.oz; }
        continue;
      }
      if (so.hp <= 0) { so.respawn = 10; so.target = -1; this.events.push({ t: 'land', x: so.x, y: floorAt(this.map, so.x, so.z, p.y + 2), z: so.z, heavy: false }); continue; }
      so.hp = Math.min(so.maxHp, so.hp + so.maxHp * 0.02 * dt);
      // keep or pick a target near the rally point
      let t = so.target;
      if (t >= 0 && (!this.eAlive[t] || this.eAir[t] || (this.eX[t] - p.x) ** 2 + (this.eZ[t] - p.z) ** 2 > POST_LEASH * POST_LEASH)) t = -1;
      if (t < 0) {
        this.nearAt(so.x, p.y, so.z, 7);
        let bd = 1e9;
        for (const i of this.query) {
          if (!this.eAlive[i] || this.eAir[i] || this.eBuried[i] || this.aloft(i)) continue;
          const d = (this.eX[i] - so.x) ** 2 + (this.eZ[i] - so.z) ** 2;
          if (d < bd) { bd = d; t = i; }
        }
      }
      so.target = t;
      const gx = t >= 0 ? this.eX[t] : p.x + so.ox, gz = t >= 0 ? this.eZ[t] : p.z + so.oz;
      const dx = gx - so.x, dz = gz - so.z, d = hypot2(dx, dz);
      if (d > (t >= 0 ? 1.3 : 0.2)) { const st = Math.min(d, 5 * dt), nx = so.x + (dx / d) * st, nz = so.z + (dz / d) * st; if (this.map.over === null || Math.abs(this.foot(nx, nz, p.y) - p.y) < LEVEL_GAP) { so.x = nx; so.z = nz; } }
      if (d > 0.05) so.yaw = Math.atan2(dx, dz);
      so.cd -= dt;
      if (t >= 0 && d < 1.9 && so.cd <= 0) {
        so.cd = 0.8; so.swing = 1;
        const before = this.eAlive[t];
        this.hurt(t, p.dmg, 'arcane', 0, false, 1);
        if (before && !this.eAlive[t]) so.kills++;
      }
    }
  }

  /** Last Stand: the wounded Heart erupts once per run, hurling back every foe at the gate
   *  and driving all towers into a 15 s frenzy (+60% fire rate) */
  lastStand() {
    this.lastStandUsed = true; this.frenzyT = 15; this.led.mute = true;
    const R = 34, fx = FORTRESS.x, fz = FORTRESS.z, fy = heightAt(this.map, fx, fz);
    this.events.push({ t: 'quake', x: fx, y: fy, z: fz, radius: R });
    this.events.push({ t: 'nova', x: fx, y: fy + 2, z: fz, radius: R, element: 'gold' });
    this.near(fx, fz, R);
    const hitsLS = this.takeQuery();
    for (const i of hitsLS) {
      if (this.ePath[i] < 0) continue;
      this.hurt(i, this.eMaxHp[i] * 0.25 + 60 * this.waveNo, 'arcane', 0, false, 1);
      if (!this.eAlive[i]) continue;
      const def = ENEMY_TYPES[this.eType[i]];
      this.eStun[i] = Math.max(this.eStun[i], def.mass >= 8 ? 2 : 4);
      if (!this.eAir[i] && def.mass < 6) { this.eAir[i] = 1; this.eVy[i] = 9 + this.rnd() * 5; this.led.shoveBy[i] = 0; this.eVx[i] = (this.eX[i] - fx) * 0.5; this.eVz[i] = (this.eZ[i] - fz) * 0.5; }
    }
    this.dropQuery(); this.led.mute = false;
    this.announcements.push('✦ THE HEART\'S LAST STAND — the Foundry erupts!' + (this.towers.length ? ' Towers fire much faster for 15s' : ''));
  }

  /** Boss phase transitions at 66% and 33% health: war cry, reinforcements, last stand. */
  private bossPhase(i: number, phase: number) {
    const def = ENEMY_TYPES[this.eType[i]];
    const x = this.eX[i], y = this.eY[i], z = this.eZ[i];
    const path = Math.max(0, this.ePath[i]);
    this.spawnGroupCur = this.eGroup[i]; // reinforcements join the boss's warband
    if (phase === 1) {
      // War Cry: silences nearby towers and quickens the march
      let silenced = 0;
      for (const t of this.towers) if ((t.x - x) ** 2 + (t.z - z) ** 2 < 22 * 22) { if (t.disabled < 3.5) { t.disabled = 3.5; t.hush = 'cry'; } silenced++; }
      this.eSpeed[i] *= 1.35;
      const kind = def.kind === 'boss' ? ENEMY_INDEX.ogre : ENEMY_INDEX.burrower;
      for (let k = 0; k < 4; k++) this.spawn(kind, path, AFFIX.hasted, 1 + this.time / 400, Math.max(0, this.eS[i] - 3 - k));
      this.events.push({ t: 'nova', x, y, z, radius: 22, element: 'fire' });
      this.events.push({ t: 'cast', spell: 'pillar', element: 'fire', x0: x, y0: y, z0: z, x1: x, y1: y + 20, z1: z, power: 2 });
      this.announcements.push(`☠ ${def.name} roars a War Cry${silenced ? ` — ${silenced} towers silenced!` : '!'}`);
    } else {
      // Bone Shield: a ward of his own and a flock of wraiths
      this.eShield[i] = Math.max(this.eShield[i], this.eMaxHp[i] * this.bossWard);
      this.eAffix[i] |= AFFIX.shielded;
      for (let k = 0; k < 6; k++) this.spawn(ENEMY_INDEX.wraith, path, 0, 1 + this.time / 400, Math.max(0, this.eS[i] - 2));
      this.events.push({ t: 'nova', x, y, z, radius: 16, element: 'arcane' });
      this.events.push({ t: 'cast', spell: 'storm', element: 'arcane', x0: x, y0: y, z0: z, x1: x, y1: y + 12, z1: z, power: 2 });
      this.announcements.push(`☠ ${def.name} raises a Bone Shield and calls wraiths!`);
    }
    this.spawnGroupCur = 0;
  }

  /** after a throw, find the closest point on the enemy's road again */
  private resyncPath(i: number) {
    if (this.ePath[i] < 0) return;
    if (this.map.over !== null) { this.findRoad(i); return; }
    const p = this.map.paths[this.ePath[i]];
    const held = this.time - this.eGripT[i] < 4, to = held ? this.eGripS[i] + 2 : this.eS[i] + 30; // thrown by a black hole: never by a stretch ahead of where that seized it
    let best = this.eS[i], bd = 1e9;
    for (let s = held ? 0 : Math.max(0, this.eS[i] - 30); s < Math.min(p.length, to); s += 1.5) {
      pathPoint(p, s, this.tmpP);
      const d = (this.tmpP.x - this.eX[i]) ** 2 + (this.tmpP.z - this.eZ[i]) ** 2;
      if (d < bd) { bd = d; best = s; }
    }
    this.eS[i] = best;
  }

  /** metres of road a foe on foot has left to the gate */
  private toGate(i: number): number { return this.ePath[i] < 0 ? 0 : this.map.paths[this.ePath[i]].length - this.eS[i]; }
  /** how much of its way to the gate it has behind it, 0..1 (a flyer's way is the straight line) */
  wayGone(i: number): number {
    const on = this.ePath[i] >= 0, p = this.map.paths[on ? this.ePath[i] : this.eRift[i]] ?? this.map.paths[0];
    if (on) return Math.min(1, this.eS[i] / p.length);
    const n = p.pts.length, gx = p.pts[n - 2], gz = p.pts[n - 1];
    return Math.max(0, 1 - Math.hypot(this.eX[i] - gx, this.eZ[i] - gz) / Math.max(1, Math.hypot(p.pts[0] - gx, p.pts[1] - gz)));
  }
  private leakFrac = 0;
  private leak(i: number) {
    const def = ENEMY_TYPES[this.eType[i]];
    // the fraction carries over: rounding each foe up made every 1-life foe cost 2 at any multiplier above 1
    const owed = def.lives * (this.eAffix[i] & AFFIX.champion ? 2 : 1) * this.diff.leak + this.leakFrac, lives = Math.floor(owed + 1e-6);
    this.leakFrac = Math.max(0, owed - lives);
    this.lives -= lives;
    this.stats.leaked++; this.led.leaked(this.ePath[i]); this.led.fate(this.eType[i], 1, true);
    const road = this.ePath[i] < 0 ? -1 : this.eRift[i], by = this.through.find((q) => q.type === this.eType[i] && q.path === road);
    if (by) { by.n++; by.lives += lives; } else this.through.push({ type: this.eType[i], path: road, n: 1, lives });
    if (this.eSerial[i] === this.watch.serial) this.watch.leaked = lives;
    if (this.eCarry[i] > 0) this.robbed(i);
    this.events.push({ t: 'leak', x: this.eX[i], y: this.eY[i], z: this.eZ[i], lives });
    this.eDying[i] = 0;
    this.release(i);
  }

  // =====================================================================
  // Spatial queries
  // =====================================================================
  private rebuildGrid() {
    const { cellCount: cc, cellStart, cellItems, cellOf, eAlive, eX, eZ } = this, n = this.eCount, N = GRID_N;
    cc.fill(0);
    for (let i = 0; i < n; i++) {
      if (!eAlive[i]) continue;
      const cx = clamp(((eX[i] + MAP_HALF) / GRID_CELL) | 0, 0, N - 1), cz = clamp(((eZ[i] + MAP_HALF) / GRID_CELL) | 0, 0, N - 1);
      cc[(cellOf[i] = cz * N + cx)]++;
    }
    let acc = 0;
    for (let c = 0; c < N * N; c++) { const k = cc[c]; cellStart[c] = cc[c] = acc; acc += k; }
    cellStart[N * N] = acc;
    for (let i = 0; i < n; i++) if (eAlive[i]) cellItems[cc[cellOf[i]]++] = i;
  }

  /** fills this.query with alive, targetable enemies within r of (x,z) (2D) */
  near(x: number, z: number, r: number, includeBuried = false): number[] {
    // overwrite in place and truncate once: `q.length = 0` frees the backing store, so every
    // query used to regrow it from scratch
    const q = this.query;
    let n = 0;
    const N = GRID_N;
    const x0 = clamp(((x - r + MAP_HALF) / GRID_CELL) | 0, 0, N - 1), x1 = clamp(((x + r + MAP_HALF) / GRID_CELL) | 0, 0, N - 1);
    const z0 = clamp(((z - r + MAP_HALF) / GRID_CELL) | 0, 0, N - 1), z1 = clamp(((z + r + MAP_HALF) / GRID_CELL) | 0, 0, N - 1);
    const r2 = r * r;
    for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) {
      const c = cz * N + cx;
      for (let k = this.cellStart[c]; k < this.cellStart[c + 1]; k++) {
        const i = this.cellItems[k];
        if (!this.eAlive[i] || (!includeBuried && this.eBuried[i])) continue;
        const dx = this.eX[i] - x, dz = this.eZ[i] - z;
        const rr = r + WIDE[this.eType[i]];
        if (dx * dx + dz * dz <= Math.max(r2, rr * rr)) q[n++] = i;
      }
    }
    q.length = n;
    return q;
  }

  /** near() for whatever bursts, strikes or spreads at a height: foes on another storey have stone between them and it */
  nearAt(x: number, y: number, z: number, r: number, buried = false): number[] {
    const q = this.near(x, z, r, buried);
    if (this.map.over === null) return q;
    const f = floorAt(this.map, x, z, y), lv = levelAt(this.map, x, z, y);
    let n = 0;
    for (let k = 0; k < q.length; k++) if (!this.apart(q[k], f, lv)) q[n++] = q[k];
    q.length = n;
    return q;
  }
  /** is there stone between foe i and something on storey lv, whose floor is at height f? */
  private apart(i: number, f: number, lv: number): boolean {
    return this.eLvl[i] !== lv && Math.abs(this.eY[i] - f) > LEVEL_GAP;
  }
  /** leaves in this.query only what tower t can hit */
  private inSight(t: Tower): number[] {
    const q = this.query;
    if (this.map.over === null && !t.stats.path.blind) return q;
    let n = 0;
    for (let k = 0; k < q.length; k++) if (this.canHit(t, q[k]) && !this.tooNear(t, q[k])) q[n++] = q[k];
    q.length = n;
    return q;
  }
  /** Bridges and tunnels are stone: a tower hits the stretches of road that light up when it is placed, and no others. Hills never block */
  canHit(t: Tower, i: number): boolean {
    if (this.map.over === null || this.ePath[i] < 0) return true;
    let e = this.sights[t.id];
    if (e === undefined || e.x !== t.x || e.z !== t.z) this.sights[t.id] = e = { x: t.x, z: t.z, on: sightFrom(this.map, t.x, t.y, t.z) };
    return e.on[this.ePath[i]][this.eSegB[i]] !== 0;
  }
  private sights: { x: number; z: number; on: Uint8Array[] }[] = [];

  /** where a foe on foot stands: its own storey, or nothing (the abyss) where it was pushed over the edge of a deck */
  private footing(i: number, p: Path): number {
    const x = this.eX[i], z = this.eZ[i];
    if (this.eLvl[i] === 0) return this.anyBridgeDown ? this.groundH(x, z) : heightAt(this.map, x, z);
    const o = overAt(this.map, x, z), g = heightAt(this.map, x, z);
    if (o === o) return o;
    const y = p.y[Math.min(this.eSegB[i], p.y.length - 1)];
    return y < g ? y : y - g < 1 ? g : CHASM_FLOOR; // a tunnel has walls
  }
  /** the surface at (x, z) that someone walking at height y steps on */
  foot(x: number, z: number, y: number): number {
    const g = this.groundH(x, z);
    if (this.map.over === null) return g;
    const o = overAt(this.map, x, z);
    return o === o && (Math.abs(o - y) < 1.2 || Math.abs(o - y) < Math.abs(g - y)) ? o : g; // where a bank falls away beside a deck, one stays on the deck
  }
  /** is there a drop beside foe i at (x, z): the chasm, or the ground far below its deck? */
  private dropAt(i: number, x: number, z: number): boolean {
    if (this.map.over === null) return this.groundH(x, z) < CHASM_FLOOR + 8;
    if (this.eLvl[i] === 0) return this.groundH(x, z) < CHASM_FLOOR + 8;
    return overEdge(this.map, x, z) > 0 && this.eY[i] - heightAt(this.map, x, z) > 4;
  }
  /** what a body in the air will land on; decks stop it from above and from below, tunnel walls from every side */
  private fallFloor(i: number, dt: number): number {
    const m = this.map, x = this.eX[i], z = this.eZ[i], g = this.groundH(x, z), o = overAt(m, x, z), x0 = x - this.eVx[i] * dt, z0 = z - this.eVz[i] * dt, o0 = overAt(m, x0, z0);
    const tall = ENEMY_TYPES[this.eType[i]].height * this.eScale[i];
    if (o !== o) {
      if (o0 === o0 && this.eLvl[i] === 1 && o0 < g - 2 && this.eY[i] < g - 2) { // against the wall of a tunnel
        this.eX[i] = x0; this.eZ[i] = z0; this.eVx[i] = this.eVz[i] = 0;
        return o0;
      }
      this.eLvl[i] = 0;
      return g;
    }
    if (o0 !== o0) this.eLvl[i] = o > g ? (this.eY[i] > o - 1 ? 1 : 0) : this.eY[i] < g - 2 ? 1 : 0;
    const roof = o > g ? (this.eLvl[i] === 0 ? o - DECK_THICK : 1e9) : this.eLvl[i] === 1 ? Math.max(g - 1, o + tall + 0.5) : 1e9;
    if (roof - g > LEVEL_GAP && this.eY[i] + tall > roof) { this.eY[i] = Math.max(this.eLvl[i] ? o : g, roof - tall); if (this.eVy[i] > 0) this.eVy[i] = 0; }
    return this.eLvl[i] ? o : g;
  }
  /** back on its feet: the nearest road on the storey it landed on, its own if that is close. A fall from a deck may cost it a lap */
  private findRoad(i: number) {
    const own = this.ePath[i], paths = this.map.paths;
    if (!this.roadNextTo(i, this.eX[i], this.eY[i], this.eZ[i], this.eLvl[i])) return;
    const bp = this.byRoad, bs = this.byS;
    if (bp !== own) this.ePath[i] = bp;
    this.eS[i] = bs; this.eSegB[i] = pathSeg(paths[bp], bs); this.eLvl[i] = paths[bp].lvl[this.eSegB[i]];
    if (bs < this.eBestS[i] || bp !== own) { this.eBestS[i] = bs; this.eStuck[i] = 0; }
  }
  private byRoad = 0; private byS = 0;
  /** the road by a place on a storey, for this foe: into byRoad and byS. On a map without decks only its own road counts */
  private roadNextTo(i: number, x: number, y: number, z: number, lvl: number): boolean {
    const own = this.ePath[i], P = this.tmpP, paths = this.map.paths, flat = this.map.over === null;
    let bp = -1, bs = 0, bd = 1e9, top = 1e9;
    { // it lands near where it is on its own road: what is farther than that need not be looked at (the result is the same, a tenth of the way)
      const p = paths[own], s = own < 0 ? 0 : 1.5 * Math.floor(clamp(this.eS[i], 0, p.length - 0.01) / 1.5);
      if (own >= 0) { const g = segHint(p.cum, s, this.eSegB[i]); pathSpot(p, s, g, P); if (flat || Math.abs(p.y[g] - y) <= LEVEL_GAP || (p.lvl[g] === lvl && p.lvl[g] !== 1)) top = hypot2(P.x - x, P.z - z); }
    }
    for (let k = 0; k < paths.length; k++) {
      if (flat && k !== own) continue;
      const p = paths[k], cost = k === own ? 0 : 8;
      for (let s = 0, g = 0; s < p.length;) {
        g = segHint(p.cum, s, g); pathSpot(p, s, g, P);
        const near = hypot2(P.x - x, P.z - z) + cost;
        if (flat || Math.abs(p.y[g] - y) <= LEVEL_GAP || (p.lvl[g] === lvl && p.lvl[g] !== 1)) {
          const d = near + (Math.abs(s - this.eS[i]) > 30 ? 3 : 0);
          if (d < bd) { bd = d; bp = k; bs = s; }
        }
        s += 1.5 * Math.max(1, Math.floor((near - (bd < top ? bd : top)) / 1.5)); // nothing closer can come sooner than that
      }
    }
    this.byRoad = bp; this.byS = bs;
    return bp >= 0;
  }
  /** a black hole has hold of it: from where it was seized counts, not from where the hole dragged it */
  private seize(i: number) {
    if (this.time - this.eGripT[i] > 0.5) this.eGripS[i] = this.eS[i];
    this.eGripT[i] = this.time;
  }
  /**
   * A black hole bursts: outward and up, at `sp` and `up` m/s. Over an edge if one is there, but never on towards the gate: who would land ahead of
   * where it was seized (or by another turn of the road that is) is thrown back onto the road there instead. `letGo`: it has been held as long as
   * may be and drops where it was seized: every hold would cost it some metres more, and black holes in a row kept a horde before the gate for good.
   */
  private castOut(i: number, dx: number, dz: number, sp: number, up: number, letGo = false) {
    const m = this.map, road = this.ePath[i], x = this.eX[i], y = this.eY[i], z = this.eZ[i];
    this.eAir[i] = 1; this.eVx[i] = dx * sp; this.eVz[i] = dz * sp; this.eVy[i] = up;
    if (road < 0) return;
    const p = m.paths[road], home = this.time - this.eGripT[i] < 4 ? Math.min(this.eS[i], this.eGripS[i]) : this.eS[i]; // what seized it long ago, or who had its place before it, does not count
    const fall = (to: number) => (up + Math.sqrt(Math.max(0, up * up + 2 * GRAVITY * (y - to)))) / GRAVITY, floor = (a: number, b: number, top: number) => (m.over !== null ? floorAt(m, a, b, top) : this.groundH(a, b));
    let air = fall(floor(x, z, y + 1)), ahead = false;
    for (const top of m.over !== null ? [y + 1, y + 1 + (up * up) / (2 * GRAVITY)] : [y + 1]) { // it may come down on a deck it was under
      const at = fall(floor(x + dx * sp * air, z + dz * sp * air, top)), lx = clamp(x + dx * sp * at, -MAP_HALF + 1, MAP_HALF - 1), lz = clamp(z + dz * sp * at, -MAP_HALF + 1, MAP_HALF - 1), ly = floor(lx, lz, top);
      if (ly < CHASM_FLOOR + 8) return; // into the abyss
      ahead ||= !this.roadNextTo(i, lx, ly, lz, m.over !== null && overAt(m, lx, lz) === ly ? 1 : 0) || m.paths[this.byRoad].length - this.byS < p.length - home - 1;
    }
    if (!ahead) return;
    const s = letGo ? home : Math.max(0, home - ((i * 7) % 9)), P = pathPoint(p, s, this.tmpP), side = ((i * 5) % 7) * 0.6 - 1.8, ox = P.x - P.tz * side - x, oz = P.z + P.tx * side - z, to = m.over !== null ? p.y[pathSeg(p, s)] : this.groundH(x + ox, z + oz);
    air = Math.max(air, hypot2(ox, oz) / 22);
    this.eVx[i] = ox / air; this.eVz[i] = oz / air; this.eVy[i] = (to - y) / air + (GRAVITY * air) / 2;
  }

  // ---- forks ----
  /** per route: 1 while its way round the fork is closed by a barricade or a fallen bridge */
  shut: Uint8Array;
  /** on a map with gates: which way round the forks is shut by its gate (index into Fork.routes), -1 without gates */
  gate = -1;
  setGate(k: number) { this.gate = this.map.gates ? k : -1; this.closeRoutes(); }
  /** does something of radius r at (x, z) stand across this way round the fork? y NaN: whatever the storey */
  private onWay(f: Fork, k: number, x: number, z: number, y: number, r: number): boolean {
    const m = this.map, p = m.paths[k], end = k === f.routes[0] ? f.s + f.join : p.length - (m.paths[f.routes[0]].length - f.s - f.join);
    for (let s = f.s + 6; s < end - 6; s += 1.5) { pathPoint(p, s, this.tmpP); if ((this.tmpP.x - x) ** 2 + (this.tmpP.z - z) ** 2 < r * r && (y !== y || Math.abs(p.y[pathSeg(p, s)] - y) < LEVEL_GAP)) return true; }
    return false;
  }
  /** what a barricade here does to the fork: nothing (it stands on neither way), turn the horde, or close the last way open */
  barsWay(x: number, z: number, y: number): 'none' | 'turns' | 'last' {
    for (const f of this.map.forks) for (const k of f.routes) if (this.onWay(f, k, x, z, y, 3)) return f.routes.every((o) => o === k || this.shut[o] === 1) ? 'last' : 'turns';
    return 'none';
  }
  private closeRoutes() {
    const m = this.map;
    this.shut.fill(0);
    if (this.gate >= 0) for (const f of m.forks) this.shut[f.routes[this.gate]] = 1;
    for (const f of m.forks) for (const k of f.routes) {
      const crosses = (x: number, z: number, y: number, r: number) => this.onWay(f, k, x, z, y, r);
      if (this.barricades.some((b) => crosses(b.x, b.z, b.y, 3))
        || m.bridges.some((b, n) => this.bridgeDown[n] > 0 && crosses(b.x, b.z, NaN, 3))) this.shut[k] = 1;
    }
  }
  /** the way a foe takes from the rift on: every way round the forks alike */
  private routeFor(road: number): number {
    let n = 0;
    for (const p of this.map.paths) if (p.road === road) n++;
    if (n < 2) return road;
    let k = (this.rnd() * n) | 0;
    for (const p of this.map.paths) if (p.road === road && k-- === 0) return p.id;
    return road;
  }
  /** one way closed: whoever has not passed the fork takes the other. With both closed they keep to theirs and break through */
  private atFork(i: number) {
    const k = this.ePath[i];
    if (this.shut[k] === 0) return;
    for (const f of this.map.forks) {
      if (this.eS[i] > f.s || this.eS[i] < f.s - 12 || !f.routes.includes(k)) continue;
      const to = f.routes.find((r) => this.shut[r] === 0) ?? (this.gate >= 0 ? f.routes[1 - this.gate] : undefined); // a shut gate holds, a wall or a gap does not
      if (to === undefined || to === k) continue;
      this.ePath[i] = to; this.eSegA[i] = this.eSegB[i] = pathSeg(this.map.paths[to], this.eS[i]);
      return;
    }
  }

  /**
   * Stable copy of this.query for callers that hurt() while iterating (kill() reuses this.query).
   * Pooled per nesting depth instead of query.slice() so big crowds don't churn the GC.
   * Every takeQuery() must be paired with a dropQuery() once the copy is no longer read.
   */
  private takeQuery(): number[] {
    let a = this.qPool[this.qDepth];
    if (!a) this.qPool[this.qDepth] = a = [];
    this.qDepth++;
    const q = this.query, n = q.length;
    a.length = n;
    for (let k = 0; k < n; k++) a[k] = q[k];
    return a;
  }
  private dropQuery() { this.qDepth--; }
  private qPool: number[][] = [];
  private qDepth = 0;

  /** One pass over the grid in the order of nearAt(), so of two as near the same one wins. Distance is asked first: stone and `skip` matter only for
   *  whoever would be chosen, and a lightning jump in a crowd has hundreds in reach. Leaves this.query alone */
  private nearestExcept(x: number, y: number, z: number, r: number, skip: Int32Array | null, skipN: number, also = -1, /** the farthest instead */ far = false): number {
    const N = GRID_N, { cellStart, cellItems, eX, eZ } = this, r2 = r * r, stone = this.map.over !== null, m = skip ? Math.min(skipN, skip.length) : 0;
    const x0 = clamp(((x - r + MAP_HALF) / GRID_CELL) | 0, 0, N - 1), x1 = clamp(((x + r + MAP_HALF) / GRID_CELL) | 0, 0, N - 1);
    const z0 = clamp(((z - r + MAP_HALF) / GRID_CELL) | 0, 0, N - 1), z1 = clamp(((z + r + MAP_HALF) / GRID_CELL) | 0, 0, N - 1);
    let best = -1, bd = far ? -1 : 1e9, f = 0, lv = -1;
    for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) {
      const c = cz * N + cx;
      search: for (let k = cellStart[c], end = cellStart[c + 1]; k < end; k++) {
        const i = cellItems[k], dx = eX[i] - x, dz = eZ[i] - z, d = dx * dx + dz * dz;
        if ((far ? d <= bd : d >= bd) || i === also || !this.eAlive[i] || this.eBuried[i]) continue;
        if (d > r2) { const rr = r + WIDE[this.eType[i]]; if (d > rr * rr) continue; }
        for (let q = 0; q < m; q++) if (skip![q] === i) continue search;
        if (stone) { if (lv < 0) { f = floorAt(this.map, x, z, y); lv = levelAt(this.map, x, z, y); } if (this.apart(i, f, lv)) continue; }
        bd = d; best = i;
      }
    }
    return best;
  }

  hitY(i: number) { const d = ENEMY_TYPES[this.eType[i]]; return this.eY[i] + (this.eAir[i] ? 0 : d.alt ?? 0) + d.height * 0.55 * this.eScale[i]; }

  // =====================================================================
  // Damage pipeline
  // =====================================================================
  /** burns, poison and wounds under armour (RUNES.sear): what of them gets through */
  private seep(i: number, by: number): number {
    if (!RUNES.sear || this.eArmor[i] <= 0) return 1;
    const t = this.towerById(this.ownerOf(i, by));
    return 1 - TRIAL.sear * (1 - (t ? this.getsThrough(t, i) : 1 - this.eArmor[i]));
  }
  /** Conductor: the strongest charge counts, and they never add up */
  private charge(i: number, k: number) { this.eChargeBy[i] = this.eCharge[i] > 0 ? Math.max(this.eChargeBy[i], k) : k; this.eCharge[i] = TRIAL.chargeTime; }
  /** Longshot: the one enemy of a blast or a pulse that takes all of it; -1 when everybody does */
  private taker(t: Tower | undefined, hits: readonly number[]): number {
    if (!t || t.stats.beside >= 1) return -1;
    if (this.struck >= 0) return this.struck;
    let b = -1;
    for (const i of hits) if (b < 0 || this.eHp[i] > this.eHp[b]) b = i;
    return b;
  }
  /** Volley: another enemy for each of its extra shots, as many as there are */
  private mates(t: Tower, target: number, range: number, want = t.stats.own): number[] {
    const out: number[] = [];
    if (want <= 0) return out;
    this.near(t.x, t.z, range);
    const q = this.inSight(t);
    let n = q.length;
    if (GROUND_ONLY.has(t.recipe.delivery)) for (let k = n - 1; k >= 0; k--) if (this.aloft(q[k])) q[k] = q[--n];
    for (let k = 0; k < n; k++) if (q[k] === target) { q[k] = q[--n]; break; }
    while (n > 0 && out.length < want) { const k = (this.rnd() * n) | 0; out.push(q[k]); q[k] = q[--n]; }
    if (t.stats.path.ring && target >= 0) { const once = [target, ...out]; for (let k = 0; k < once.length * (STORM.each - 1) && out.length < want; k++) out.push(once[k % once.length]); } // Storm of Steel: three barrels at one enemy, no more
    return out;
  }
  /** pace of the wave's walkers (WavePlan.march) */
  march = 1;
  /** and of its Warlords, on top */
  lordMarch = 1;
  /** share of the next hit that a shield-wall lets through; hurt() takes it and sets it back to 1 */
  private cover = 1;
  /** the share a bystander takes of the next hit (Longshot); hurt() takes it and sets it back to 1 */
  private share = 1;
  /** the foe a Detonator round struck: the blast round it is no second chance at a full shot */
  private struck = -1;
  /** this hit is an arc, not a piece of a shot */
  private jump = false;
  /** Ricochet: what the bounces so far add to this hit */
  private lift = 1;
  /** Detonator: what the crowd in the last blast adds to it */
  private pack = 1;
  private packs(t: Tower | undefined, n: number) { return t && t.stats.bulk > 0 ? 1 + Math.min(TRIAL.bulkMax, t.stats.bulk * Math.max(0, n - 1)) / t.stats.stack : 1; }
  /** Ramjet on trial: the further from its tower, the harder */
  private ram(id: number, i: number, dot: boolean): number {
    const t = this.towerById(id);
    if (!t || t.stats.ram <= 0 || (dot && t.recipe.delivery !== 'beam')) return 1;
    const q = Math.min(1, hypot2(this.eX[i] - t.x, this.eZ[i] - t.z) / this.effectiveRange(t));
    return 1 + t.stats.ram * (this.relics.kineticBattery ? 2 : 1) * q * q;
  }
  /** Seeker on trial: whoever within reach of `i` has the most others around it */
  private thick(i: number, r: number): number {
    this.nearAt(this.eX[i], this.eY[i], this.eZ[i], TRIAL.thick);
    const near = this.takeQuery();
    let best = i, most = -1;
    for (const a of near) {
      if (this.aloft(a) !== this.aloft(i)) continue;
      let n = a === i ? 0.5 : 0; // the one it picked, unless another is better
      for (const b of near) if (hypot2(this.eX[a] - this.eX[b], this.eZ[a] - this.eZ[b]) < r) n++;
      if (n > most) { most = n; best = a; }
    }
    this.dropQuery();
    return best;
  }
  /** Gravity on trial: what the crowd in the same blast adds to the damage a heavy enemy takes */
  private press(hits: readonly number[], element: ElementId): number {
    if (!RUNES.crush || element !== 'gravity') return 1;
    let n = 0;
    for (const i of hits) if (ENEMY_TYPES[this.eType[i]].mass < 6) n++;
    return 1 + Math.min(TRIAL.crushMax, TRIAL.crush * n);
  }
  /** TowerStats.heat for the next element applied, from a pulse: it strikes before the enemy knows whose it is */
  private flame = -1;
  /** share of `element` that skin and gear stop on foe i, before armour */
  soakOf(i: number, element: ElementId): number {
    const k = ELEMENT_INDEX[element];
    return this.eTrait[i] === k + 1 ? VERB.traitResist : SKIN[this.eType[i] * 7 + k];
  }
  /** `cover`, raised as far as it must be for cover and soak together to stay under the ceiling */
  private coverFor(i: number, element: ElementId, cover: number): number {
    return cover === 1 ? 1 : Math.max(cover, Math.min(1, (1 - MAX_RESIST) / (1 - this.soakOf(i, element))));
  }

  /** core damage function. Returns damage dealt. `by`: the ledger row that earned it, when that is not `towerId` (burns, falls, thaws) */
  hurt(i: number, amount: number, element: ElementId, towerId: number, crit: boolean, gen: number, dot = false, by = this.led.row(towerId)): number {
    const beside = this.share, cover = this.cover;
    this.cover = this.share = 1;
    const burst = this.bursting; this.bursting = false;
    const raw = this.raw; this.raw = false;
    if (RUNES.ramjet && towerId > 0 && !raw) amount *= this.ram(towerId, i, dot);
    const whole = (amount *= beside);
    if (!this.eAlive[i] || amount <= 0) return 0;
    this.eCalm[i] = 0;
    amount *= this.coverFor(i, element, cover);
    const def = ENEMY_TYPES[this.eType[i]];
    const tower = towerId > 0 ? this.towerById(towerId) : undefined;
    const L = this.led, k = ELEMENT_INDEX[element], hp = this.eHp[i];
    if (this.eStatue[i]) { // the ice holds the blow until it breaks
      L.blow(i, by, amount, this.eIce[i]);
      this.eIce[i] = Math.min(1e30, this.eIce[i] + amount);
      this.eLastTower[i] = towerId; this.eLastEl[i] = k;
      return 0;
    }
    const counts = this.lump || (dot && element === 'poison' && tower && !tower.stats.lone ? PLAGUE_COUNTS : 1);
    this.lump = 0;
    const reach = tower && !burst ? this.spread(tower, (amount * counts) / beside) * (raw ? 1 : this.bell ? this.tolled(tower, i) : this.fed(tower, i)) : 1;
    let dmg = amount * reach;
    const geared = this.eTrait[i] === k + 1, aimed = amount < hp ? amount : hp;
    L.aimed(by, aimed);
    if (geared && !dot && this.resistFx < 6 && this.time >= this.eResistT[i]) {
      this.resistFx++; this.eResistT[i] = this.time + 1;
      this.events.push({ t: 'resist', x: this.eX[i], y: this.eY[i] + def.height * this.eScale[i], z: this.eZ[i], element });
    }
    if (element !== 'arcane') {
      const soak = geared ? VERB.traitResist : SKIN[this.eType[i] * 7 + k]; // soakOf
      dmg *= 1 - soak;
      if (soak > 0) L.resisted(by, k, aimed, soak, geared ? GEAR : this.eType[i]);
    } else if (geared) { dmg *= 1 - VERB.traitResist; L.resisted(by, k, aimed, VERB.traitResist, GEAR); } // Arcane breaks every rule but time: its wounds close on an Anchored foe...
    else if (this.surface.stillCells > 0 && this.eCell[i] >= 0 && this.surface.still[this.eCell[i]] === this.surface.smokeTick) dmg *= VERB.anchorSoak; // ...and mostly on those beside it, until another element breaks the anchor
    const bare = dmg;
    if (tower && !dot && element !== 'lightning' && this.eArmor[i] > 0) { // Longshot ignores armour, a beam burns through it
      const stops = this.armorAgainst(i, tower.stats) * (RUNES.gap && crit && element === 'arcane' ? 1 - TRIAL.gap : 1); // a critical hit of Arcane finds the gap
      dmg *= 1 - stops;
      this.eDmgStop[i] += bare - dmg;
      // a dull clank where armour takes most of the blow, a clear crack where something got it out of the way
      const cue = stops >= 0.45 ? 1 : this.eArmor[i] >= 0.3 && stops <= this.eArmor[i] * 0.6 ? 2 : 0;
      if (cue && this.clankFx < 4 && this.time >= this.eClankT[i]) {
        this.clankFx++; this.eClankT[i] = this.time + 0.5;
        this.events.push({ t: 'armour', x: this.eX[i], y: this.hitY(i), z: this.eZ[i], through: cue === 2 });
      }
    }
    const least = whole * reach * (1 - MAX_RESIST);
    dmg = Math.max(dmg, least);
    const plain = dmg;
    const phase = Math.min(0.3, 1 - least / dmg); // a wraith dodges less of what it already resists
    if (!raw) {
    if (this.eFrozen[i] > 0 && element !== 'frost') dmg *= 1.5;
    if (this.eAir[i]) dmg *= 1.25;
    if (tower && tower.stats.execute > 0 && this.eHp[i] * 3 < this.eMaxHp[i]) dmg *= 1 + tower.stats.execute / tower.stats.stack; // Longshot finishes the wounded
    if (this.eVuln[i] > 0) dmg *= 1.3;
    if (this.eCharge[i] > 0) dmg *= 1 + this.eChargeBy[i]; // Conductor: whoever an arc reached
    if (this.eCurse[i] > 0) dmg *= 1 + AFFLICT.curseAmp * this.eCurse[i]; // Hex: +6% per stack, from every source
    }
    if (element === 'gold') dmg *= 1 + this.gold / 2500;
    if (this.relics.capitalism) dmg *= 1 + Math.min(0.5, this.gold / 4000);
    const W = this.eSerial[i] === this.watch.serial ? this.watch : null;
    if ((this.eAffix[i] & AFFIX.splitter) === 0 && def.kind === 'wraith' && !dot && this.rnd() < phase) { if (W) W.dodged++; return 0; } // phased
    if (W) { W.raw += amount; W.hits++; W[geared ? 'gear' : 'skin'] += amount * reach - bare; W.armour += Math.max(0, bare - plain); }
    if (this.eShield[i] > 0) {
      const strip = element === 'arcane' ? VERB.wardShred : 1;
      const ab = Math.min(this.eShield[i], dmg * strip);
      this.eShield[i] -= ab;
      dmg -= ab / strip;
      if (W) W.shield += ab;
      if (dmg <= 0) return 0;
    }
    if (!(dmg < 1e30)) dmg = this.eHp[i]; // a broken combo may kill anything, but never turn the damage ledger into Infinity / NaN
    if (tower && tower.stats.stick > 0 && !this.tied) dmg = this.stray(tower, i, dmg, dot);
    this.eHp[i] = hp - dmg;
    const dealt = dmg < hp ? dmg : hp; // overkill hurts nobody
    L.hit(by, k, dealt, HEAVY[this.eType[i]] ? 2 : this.eAffix[i] !== 0 ? 1 : 0);
    if (this.eFrozen[i] > 0 && k !== 1) L.helped(L.iceBy[i], by, dealt, 1.5);
    if (this.eCurse[i] > 0) L.helped(L.curseBy[i], by, dealt, 1 + AFFLICT.curseAmp * this.eCurse[i], 'marked');
    if (this.eVuln[i] > 0) L.helped(L.lureBy[i], by, dealt, 1.3, 'bait');
    if (this.eAir[i]) L.helped(L.thrower(i, by), by, dealt, 1.25, dot ? undefined : 'midair');
    if (tower && !dot) {
      if ((tower.resonance ?? 0) > 0) L.combo('tune', 0, by, dealt);
      if (tower.stats.ail > 0) { const q = this.ailedBy(i, by); if (q >= 0) L.combo('ailing', q, by, dealt); }
    }
    if (!dot) this.eFlash[i] = 1;
    if (tower && gen > 0 && gen < 6 && tower.stats.limp > 0 && !this.jump && (!dot || tower.recipe.delivery === 'beam')) this.eLimp[i] = TRIAL.limpTime; // a piece of a Fracture
    this.eLastTower[i] = towerId;
    this.eLastEl[i] = k;
    this.stats.damage += dealt;
    this.dealtBy[k] += dealt;
    this.waveBy[k] += dmg;
    if (dmg > this.stats.biggestHit) this.stats.biggestHit = dmg;
    if (tower) tower.damageDealt += dealt;
    if (RUNES.ransom && (this.eFx[i] & 64) !== 0 && def.mass >= 8) { // once gold has touched a big one, every tenth of its health it loses shakes coins out of it
      this.eRansom[i] += dealt / this.eMaxHp[i];
      if (this.eRansom[i] >= TRIAL.ransom && !this.off(6)) { const k2 = Math.floor(this.eRansom[i] / TRIAL.ransom); this.eRansom[i] -= k2 * TRIAL.ransom; this.dropCoins(this.eX[i], this.eY[i], this.eZ[i], def.gold * this.waveGoldMul * TRIAL.ransomPay * k2, undefined, by); }
    }
    if (this.ties.length && !this.tied) for (const c of this.ties) { // Whaler: the other end of the chain feels it too
      const o = c.a === i && c.sa === this.eSerial[i] ? c.b : c.b === i && c.sb === this.eSerial[i] ? c.a : -1;
      if (o < 0 || !this.same(o, o === c.a ? c.sa : c.sb)) continue;
      const me = this.eSerial[i], was = this.whole;
      this.tied = this.whole = true; this.hurt(o, dealt * TIE.share, 'arcane', c.towerId, false, 9, true); this.tied = false; this.whole = was;
      if (!this.same(i, me)) return dmg; // the other one died of it, and what its death set off has killed this one already
      break;
    }
    this.eDmgAcc[i] += dmg;
    this.tally(i, dealt, element, k, towerId, W);
    if (crit) this.eDmgCrit[i] = 1;
    if (this.eHp[i] <= 0) this.kill(i, element, towerId, gen, false, by);
    else if (!dot && tower !== undefined && (tower.stats.shred > 0 || tower.stats.bleed > 0 || tower.stats.curse > 0 || tower.stats.catalystEvery > 0 || this.lensAff !== null)) this.afflict(i, tower, amount);
    return dmg;
  }

  /**
   * Modifier afflictions, element-agnostic (stacking rules in docs/design/archetypes.md):
   *  Bleed  +1 stack per hit (max 10); each stack bleeds bleed% of the hardest hit per second; 4s, refreshed by every hit
   *  Curse  +N stacks per hit (max 10); +6% damage taken per stack; 6s, refreshed by every hit
   *  Catalyst every Nth hit consumes burn, venom, bleed and curse on the target for one burst
   */
  private lensAff: { bleed: number; curse: number; catalyst: number } | null = null; // what the lenses added to the shot now landing
  private afflict(i: number, t: Tower, hit: number) {
    const s = t.stats, A = this.lensAff;
    const bleed = s.bleed + (A ? A.bleed : 0), curse = s.curse + (A ? A.curse : 0);
    const every = A && A.catalyst ? (s.catalystEvery ? Math.min(s.catalystEvery, A.catalyst) : A.catalyst) : s.catalystEvery;
    if (s.shred > 0 && this.eArmor[i] > 0) { // Spin-Up: rounds chip armour off for good, down to half of what it wore
      const half = this.armorOf(i) * AFFLICT.shredKeep;
      if (this.eArmor[i] > half) this.eArmor[i] = Math.max(half, this.eArmor[i] - s.shred * AFFLICT.shred);
    }
    if (bleed > 0) {
      if (this.eBleedT[i] <= 0) { this.eBleedN[i] = 0; this.eBleedPer[i] = 0; }
      this.eBleedN[i] = Math.min(AFFLICT.bleedMax, this.eBleedN[i] + 1);
      if (hit * bleed >= this.eBleedPer[i]) this.led.bleedBy[i] = this.led.row(t.id);
      // each stack bleeds for the hit that opened it; on a full foe a new wound takes the place of one of the ten
      this.eBleedPer[i] += (hit * bleed - this.eBleedPer[i]) / this.eBleedN[i];
      this.eBleedT[i] = AFFLICT.bleedTime;
      this.eBleedEl[i] = ELEMENT_INDEX[t.recipe.element];
    }
    if (curse > 0) {
      if (this.eCurse[i] <= 0) this.led.count(this.led.row(t.id), COL.marked);
      this.led.curseBy[i] = this.led.row(t.id);
      this.eCurse[i] = Math.min(AFFLICT.curseMax, (this.eCurseT[i] > 0 ? this.eCurse[i] : 0) + curse);
      this.eCurseT[i] = AFFLICT.curseTime;
    }
    if (every > 0 && (t.catalystN = (t.catalystN ?? 0) + 1) % every === 0 && !this.detonate(i, t) && RUNES.catalyst) t.catalystN--; // on trial it waits for an enemy with two afflictions
  }

  /** the armour it marched in with */
  private armorOf(i: number) { return armorShare(ENEMY_TYPES[this.eType[i]], (this.eAffix[i] & AFFIX.champion) !== 0); }
  /** share of this tower's direct hits that armour stops on foe i, after everything that ignores or opens armour. Spells and militia strike past it */
  armorAgainst(i: number, s: { armorPierce: number }): number { return this.eArmor[i] * (RUNES.brittle && (this.eChill[i] > 0.5 || this.eFrozen[i] > 0) ? 1 - TRIAL.brittle : 1) * (this.eHook[i] > 0 ? 1 - this.eOpen[i] : 1) * (1 - s.armorPierce); }
  /** the share of this tower's hit that armour lets through */
  getsThrough(t: Tower, i: number) { return t.recipe.element === 'lightning' || t.recipe.delivery === 'beam' ? 1 : 1 - this.armorAgainst(i, t.stats); }

  /** Bleed, Curse and Catalyst on beams: each quarter-second of beam counts as one hit of that much damage */
  private beamAfflict(i: number, t: Tower, hit: number) {
    if (this.eAlive[i] && (t.stats.bleed > 0 || t.stats.curse > 0 || t.stats.catalystEvery > 0 || this.lensAff !== null)) this.afflict(i, t, hit);
  }

  /** the row of another tower whose ailment this foe carries, -1: none */
  private ailedBy(i: number, by: number): number {
    const L = this.led;
    if (this.eBurn[i] > 0 && L.burnBy[i] !== by) return L.burnBy[i];
    if (this.ePoisonT[i] > 0 && L.venomBy[i] !== by) return L.venomBy[i];
    if (!RUNES.ruin && this.eBleedT[i] > 0 && L.bleedBy[i] !== by) return L.bleedBy[i];
    if (this.eChill[i] > 0.5 && L.chillBy[i] !== by) return L.chillBy[i];
    return -1;
  }

  /**
   * Catalyst: every damage-over-time still to come on the foe lands at once (x1.5, +10% per Curse stack), 50% splash.
   * Burn, bleed and Curse are spent. Venom stays and grows on, or a growing infection would be worth more left alone: only
   * the damage that has just landed is not dealt again, and until then there is nothing of it to detonate.
   */
  private lump = 0; // how much of the next blow counts towards its tower's limit; 0: as usual
  /** Catalyst on trial: may this tower set this enemy off again? If so, its next time starts to count */
  private fused(i: number, t: Tower) {
    const lit = (t.lit ??= []), key = this.eSerial[i];
    let n = 0; // who may go off again anyway drops out
    for (let k = 0; k < lit.length; k += 2) if (lit[k + 1] > this.time) { lit[n++] = lit[k]; lit[n++] = lit[k + 1]; }
    lit.length = n;
    for (let k = 0; k < n; k += 2) if (lit[k] === key) return false;
    lit.push(key, this.time + FUSE);
    return true;
  }

  private detonate(i: number, t: Tower): boolean {
    const venom = this.ePoisonT[i] > 0 && this.ePaidT[i] <= 0;
    const left = (this.eBurn[i] > 0 ? this.eBurnDps[i] * this.eBurn[i] : 0) + (venom ? this.ePoison[i] * this.ePoisonT[i] : 0)
      + (this.eBleedT[i] > 0 ? this.eBleedN[i] * this.eBleedPer[i] * this.eBleedT[i] : 0);
    const kinds = +(this.eBurn[i] > 0) + +venom + +(this.eBleedT[i] > 0);
    if (left <= 0 || (RUNES.catalyst && (kinds < 2 || !this.fused(i, t)))) return false;
    const from = this.ailedBy(i, this.led.row(t.id));
    const burst = left * (RUNES.catalyst ? TRIAL.kind * kinds : AFFLICT.catalystMul) * (1 + AFFLICT.catalystCurse * this.eCurse[i]);
    if (venom) { this.ePaid[i] = this.ePoison[i]; this.ePaidT[i] = this.ePoisonT[i]; }
    this.eBurn[i] = 0; this.eBleedN[i] = 0; this.eBleedT[i] = 0; this.eBleedPer[i] = 0; this.eCurse[i] = 0; this.eCurseT[i] = 0;
    // seconds of venom in one blow count towards the tower's limit (spread) as the seconds would have, or the blow would be worth less than they
    const rot = venom ? this.ePaid[i] * this.ePaidT[i] : 0;
    const weight = (left - rot + (rot * (t.stats.lone ? 1 : PLAGUE_COUNTS)) / (Math.max(1, this.ePaidT[i]) * (RUNES.catalyst ? TRIAL.kind * kinds : AFFLICT.catalystMul))) / left;
    const x = this.eX[i], y = this.hitY(i), z = this.eZ[i], el = t.recipe.element;
    this.events.push({ t: 'explode', x, y, z, element: el, radius: AFFLICT.catalystR });
    this.nearAt(x, y, z, AFFLICT.catalystR);
    const hits = this.takeQuery();
    this.lump = weight; // first the one it is for, then whoever stands beside it: the limit thins what comes last
    const dealt = this.hurt(i, burst, el, t.id, true, 6, true);
    for (const j of hits) if (j !== i) { this.lump = weight; this.hurt(j, burst * AFFLICT.catalystSplash, el, t.id, false, 6, true); }
    this.dropQuery();
    this.lump = 0;
    if (from >= 0) this.led.combo('cashin', from, this.led.row(t.id), dealt);
    return true;
  }

  /** elites, juggernauts and bosses (Longshot crits them more) */
  private isElite(i: number) { const k = ENEMY_TYPES[this.eType[i]].kind; return this.eAffix[i] !== 0 || k === 'boss' || k === 'juggernaut'; }
  /** how many afflictions a foe carries */
  afflictions(i: number) {
    return (this.eBurn[i] > 0 ? 1 : 0) + (this.ePoisonT[i] > 0 ? 1 : 0) + (this.eChill[i] > 0.5 ? 1 : 0) + (this.eFrozen[i] > 0 ? 1 : 0)
      + (RUNES.ruin ? 0 : (this.eBleedT[i] > 0 ? 1 : 0) + (this.eCurseT[i] > 0 ? 1 : 0) + (this.eVuln[i] > 0 ? 1 : 0));
  }

  /** inspector bookkeeping for one landed hit (no gameplay effect) */
  private tally(i: number, dmg: number, element: ElementId, k: number, towerId: number, W: Watch | null) {
    this.eDmgTaken[i] += dmg;
    this.eDmgEl[i * 7 + k] += dmg;
    if (dmg > this.eBigHit[i]) this.eBigHit[i] = dmg;
    if (this.eTopTower[i] === towerId) this.eTopW[i] += dmg;
    else if ((this.eTopW[i] -= dmg) < 0) { this.eTopTower[i] = towerId; this.eTopW[i] = -this.eTopW[i]; }
    if (W) {
      W.dealt += dmg;
      W.byTower.set(towerId, (W.byTower.get(towerId) ?? 0) + dmg);
      if (dmg > W.biggest) { W.biggest = dmg; W.biggestEl = element; W.biggestTower = towerId; }
    }
  }

  /** start tallying one enemy in full for the inspector (slot index; -1 stops) */
  inspect(i: number) {
    this.watch = newWatch(i >= 0 ? this.eSerial[i] : 0);
  }

  /**
   * The shared delay limit. Anything that costs a foe time (a verb, a pile, a wall) calls this with the seconds it
   * takes, per tick or in one lump, BEFORE applying it, and skips the effect when it returns false. After 8 s of
   * delay within 20 s the foe turns Furious for 4 s and nothing may delay it.
   */
  delay(i: number, seconds: number): boolean {
    if (this.eFury[i] > 0) return false;
    // the balance drains all the time, so add the drain back: 8 s of unbroken delay is the limit
    if ((this.eDelay[i] += seconds * (1 + VERB.delayMax / VERB.delayWindow)) < VERB.delayMax) return true;
    this.eDelay[i] = 0; this.eFury[i] = VERB.furyTime;
    this.events.push({ t: 'fury', x: this.eX[i], y: this.hitY(i), z: this.eZ[i] });
    return false;
  }

  /** the most venom (damage per second) one foe can carry: death spread doubles stacks, so without a cap they overflow */
  venomCap(i: number) { return VENOM_CAP_FLAT + (ENEMY_TYPES[this.eType[i]].mass >= 8 ? VENOM_CAP_HEAVY : VENOM_CAP_SHARE) * this.eMaxHp[i]; }
  /** every venom source goes through here: adds dps up to the foe's cap and refreshes the timer */
  /** whose burn, poison or bleed this is: the tower that last touched the foe, else the one that laid it. A plague passed on, or ground lit by a chained hit, must not belong to nobody */
  private ownerOf(i: number, by: number): number { return this.eLastTower[i] > 0 ? this.eLastTower[i] : this.led.owner(by) || this.eLastTower[i]; }
  private envenom(i: number, dps: number, by: number) {
    this.led.venom(i, by, dps, this.eDose[i]);
    this.eDose[i] = Math.min(this.venomCap(i), this.eDose[i] + dps);
    this.ePoison[i] = Math.min(this.venomCap(i), this.ePoison[i] + dps);
    this.ePoisonT[i] = 5;
    this.eFx[i] |= 8; this.touched(i, 4);
  }

  // =====================================================================
  // Element verbs (docs/design/elements.md; tuning in VERB, src/sim/surface.ts)
  // =====================================================================
  /** balance harness only: a bit per ELEMENT_INDEX switches that element's verb off, leaving its damage and status */
  verbsOff = 0;
  private off(k: number) { return this.verbsOff !== 0 && (this.verbsOff >> k & 1) === 1; }
  /** a flyer out of reach of the ground (gravity drags it down for a while) */
  aloft(i: number) { return this.ePath[i] < 0 && this.eGround[i] <= 0; }
  /** any surface, plague, fog or statue on the field this tick */
  private groundLive = false;
  private steer = 5;
  /** when a wall or a spearman last stopped this foe */
  private eWallT = new Float32Array(MAX_ENEMIES).fill(-9);
  private calloutAt: Partial<Record<ReactionId, number>> = {};
  /** at most one callout per reaction every 0.7 s: it teaches, it must not carpet the field */
  private callout(name: ReactionId, x: number, y: number, z: number, set: number, by: number, dealt = 0) {
    this.led.combo(name, set, by, dealt);
    if (this.time < (this.calloutAt[name] ?? 0)) return;
    this.calloutAt[name] = this.time + 0.7;
    this.events.push({ t: 'reaction', name, x, y, z });
  }
  /** an element's verb acted on this foe: the horde adapts to what touches it, not only to what hurts it */
  private touched(i: number, k: number) {
    const bit = 1 << k;
    if (this.eTouch[i] & bit) return;
    this.eTouch[i] |= bit;
    this.roadTouched[k * 8 + (this.eRift[i] & 7)]++;
  }

  private spawnVerbs(i: number, equip: number) {
    this.waveBodies++;
    this.eTrait[i] = equip;
    this.eCell[i] = -1; this.eWet[i] = 0; this.eGround[i] = 0; this.eShoved[i] = 0; this.ePanic[i] = 0; this.eBack[i] = 0; this.eDue[i] = 0; this.ePikes[i] = 0; this.eNerve[i] = 0;
    this.eStatue[i] = 0; this.eIce[i] = 0; this.eLure[i] = -1; this.eLureT[i] = 0; this.eLootT[i] = 0; this.eCarry[i] = 0; this.eLured[i] = 0; this.ePurse[i] = 0;
    this.eNextShove[i] = 0; this.eNextPanic[i] = 0; this.eRewound[i] = 0; this.eArcN[i] = 0; this.eTouch[i] = 0; this.eDose[i] = 0; this.ePaidT[i] = 0;
    for (let h = 0; h < HIST; h++) this.remember(i, h);
  }
  private remember(i: number, h: number) {
    const o = (i * HIST + h) * 3;
    this.hist[o] = this.eX[i]; this.hist[o + 1] = this.eZ[i]; this.hist[o + 2] = this.eS[i];
  }

  /** once a tick: who stands in each cell, how many are statues or infected; and the rewind snapshots */
  private countCrowd(dt: number) {
    const S = this.surface, n = this.eCount;
    S.crowd.fill(0); S.statues.fill(0); this.laneStatues.fill(0); this.laneCrowd.fill(0);
    let infected = 0, statues = 0, bulwarks = 0;
    S.airOut();
    for (let i = 0; i < n; i++) {
      if (!this.eAlive[i]) continue;
      const p = this.ePath[i], sick = this.ePoison[i] > 0;
      if (p >= 0) this.laneCrowd[p]++;
      if (this.eTrait[i] === TRAIT_BULWARK) bulwarks++;
      else if (this.eTrait[i] === TRAIT_ANCHORED) S.anchor(this.eX[i], this.eZ[i], VERB.guardR, this.eLvl[i]);
      else if (this.eTrait[i] === TRAIT_CENSER && !this.eBuried[i]) S.censer(this.eX[i], this.eZ[i], VERB.smokeR, this.eLvl[i]);
      if (sick) infected++;
      if (this.eAir[i] || this.eBuried[i] || this.aloft(i)) { this.eCell[i] = -1; continue; }
      const k = this.eCell[i] = S.cell(this.eX[i], this.eZ[i], this.eLvl[i]);
      if (k < 0) continue;
      S.crowd[k]++;
      if (this.eStatue[i]) { S.statues[k]++; statues++; if (p >= 0) this.laneStatues[p]++; }
      if (sick && ENEMY_TYPES[this.eType[i]].mass < 8 && !this.off(4)) S.shed(k, this.eDose[i] * VERB.shed, VERB.plagueLife, this.eLastTower[i], this.led.venomBy[i]);
    }
    this.infected = infected;
    this.bulwarks = bulwarks; this.guardFx = 0; this.resistFx = 0; this.clankFx = 0;
    this.groundLive = statues > 0 || S.active.length > 0;
    this.histClock += dt;
    if (this.histClock >= VERB.rewindSec / (HIST - 1)) {
      this.histClock = 0; this.histAt = (this.histAt + 1) % HIST;
      for (let i = 0; i < n; i++) if (this.eAlive[i] && !this.eAir[i]) this.remember(i, this.histAt);
    }
  }

  /** what the ground under a foe does to it: fire burns and panics, plague infects, fog wets, ice digs burrowers out */
  private groundTouch(i: number, def: (typeof ENEMY_TYPES)[number], dt: number) {
    if (this.eWet[i] > 0) this.eWet[i] -= dt;
    const trait = this.eTrait[i], S = this.surface;
    if (trait === TRAIT_DOCTOR && this.infected > 0 && (this.time + i * 0.37) % VERB.cureEvery < dt) this.cure(i);
    if (this.eBuried[i]) {
      const b = S.cell(this.eX[i], this.eZ[i], this.eLvl[i]);
      if (b >= 0 && S.kind[b] === SURF.ICE && trait !== TRAIT_GRIT) { this.eBuried[i] = 0; this.eTimer[i] = 2.2; this.touched(i, 1); } // frozen ground: forced up
      return;
    }
    const k = this.eCell[i];
    if (k < 0 || this.eStatue[i]) return;
    if (S.fog[k] > 0 || S.kind[k] === SURF.WATER) this.eWet[i] = VERB.wetTime;
    if (S.kind[k] === SURF.ICE) { if (trait === TRAIT_GRIT) S.melt(k); }
    else if (S.kind[k] === SURF.FIRE) {
      if (trait === TRAIT_WET) { S.douse(k); return; }
      if (S.fresh[k] > 0 && this.ePath[i] >= 0 && this.time >= this.eNextPanic[i] && !this.fearless(i, def) && this.delay(i, VERB.panicTime)) {
        this.eNextPanic[i] = this.time + VERB.panicCd; this.ePanic[i] = Math.max(this.ePanic[i], VERB.panicTime); this.eBack[i] = this.eDue[i] > 0 ? 1 : 0;
      }
      if (this.eBurn[i] < 1) this.eBurn[i] = 1;
      const heat = S.heat(k);
      if (heat > this.eBurnDps[i]) { this.eBurnDps[i] = heat; this.led.burnBy[i] = S.by[k]; }
      this.eLastTower[i] = S.owner[k]; this.eFx[i] |= 1; this.touched(i, 0);
    }
    if (S.plagueT[k] > 0 && this.eDose[i] < S.plague[k]) {
      if (this.eDose[i] <= 0) this.eLastTower[i] = S.plagueOwner[k];
      this.envenom(i, S.plague[k] - this.eDose[i], S.plagueBy[k]);
    }
  }
  /** a plague doctor heals the sickest foe in reach, itself included */
  private cure(i: number) {
    this.nearAt(this.eX[i], this.eY[i], this.eZ[i], VERB.cureR);
    let best = -1;
    for (const j of this.query) if (this.ePoison[j] > 0 && (best < 0 || this.ePoison[j] > this.ePoison[best])) best = j;
    if (best < 0) return;
    this.ePoison[best] = 0; this.ePoisonT[best] = 0; this.eDose[best] = 0; this.ePaidT[best] = 0;
    this.events.push({ t: 'nova', x: this.eX[best], y: this.eY[best] + 0.5, z: this.eZ[best], radius: 1.4, element: 'gold' });
  }
  private fearless(i: number, def: (typeof ENEMY_TYPES)[number]) { return def.mass >= 6 || this.eTrait[i] === TRAIT_WET || !!def.undead; }

  /** how the ground changes the march: momentum on ice, groping in fog, balking at fire, squeezing past statues */
  private groundMarch(i: number, def: (typeof ENEMY_TYPES)[number], dt: number): void {
    const T = this.lane, dx = T[5], dz = T[6]; T[7] = 1;
    const k = this.eCell[i];
    if (k < 0) return;
    const S = this.surface;
    let mul = 1;
    if (S.fog[k] > 0) mul *= VERB.fogSpeed;
    if (S.kind[k] === SURF.ICE && this.eTrait[i] !== TRAIT_GRIT) { this.steer = def.mass >= 8 ? 3 : 5 * VERB.iceSteer; this.touched(i, 1); }
    const a = S.cell(this.eX[i] + dx * 1.6, this.eZ[i] + dz * 1.6, this.eLvl[i]);
    if (a < 0 || a === k) { if (this.eNerve[i] > 0) this.eNerve[i] -= dt * 0.5; T[7] = mul; return; }
    if (S.kind[a] === SURF.FIRE && S.kind[k] !== SURF.FIRE && this.eBurn[i] <= 0 && !this.fearless(i, def)) {
      // stop at the fire line until nerve runs out; the more bodies press behind, the sooner that is
      if (this.eNerve[i] < VERB.nerve / (1 + VERB.press * S.crowd[k]) && this.delay(i, dt)) {
        this.eNerve[i] += dt; this.eStuck[i] = 0; this.touched(i, 0);
        T[7] = 0; return;
      }
    } else if (this.eNerve[i] > 0) this.eNerve[i] -= dt * 0.5;
    if (S.statues[a] > 0 && def.mass < 8 && this.ePath[i] >= 0) {
      // squeeze round a statue on whichever side is open
      const rx = -dz * 2, rz = dx * 2, ax = this.eX[i] + dx * 1.6, az = this.eZ[i] + dz * 1.6;
      const l = S.cell(ax + rx, az + rz), r = S.cell(ax - rx, az - rz);
      const bl = l < 0 || S.pit[l] > 0 || S.statues[l] > 0 || this.eLane[i] > 2.9, br = r < 0 || S.pit[r] > 0 || S.statues[r] > 0 || this.eLane[i] < -2.9;
      this.eStuck[i] = 0; this.touched(i, 1);
      if (bl && br) { T[7] = this.delay(i, dt) ? mul * 0.12 : mul; return; } // walled off: creep
      this.eLane[i] = clamp(this.eLane[i] + (bl ? -1 : br ? 1 : this.eLane[i] >= 0 ? 1 : -1) * 4 * dt, -3.2, 3.2);
      mul *= 0.45;
    }
    T[7] = mul;
  }

  /** a hit marks the cell under its target */
  private markGround(i: number, element: 'fire' | 'frost', dmg: number, by: number) {
    if (this.clean) return;
    if (this.eAir[i] || this.aloft(i) || this.off(element === 'fire' ? 0 : 1)) return;
    const t = this.towerById(this.eLastTower[i]), rolls = t?.recipe.delivery === 'boulder'; // a boulder's fire stays in its own path and dies out behind it
    this.paintCell(this.surface.cell(this.eX[i], this.eZ[i], this.eLvl[i]), element, dmg * VERB.groundBurn * (t?.stats.embers ?? 1), this.eLastTower[i], this.eX[i], this.eY[i], this.eZ[i], by, rolls ? VERB.fireGens : 0, rolls ? ROLL.embers : 9);
  }
  private paintCell(k: number, element: 'fire' | 'frost', dps: number, owner: number, x: number, y: number, z: number, by: number, gen = 0, life = 9) {
    const S = this.surface, was = k >= 0 ? S.by[k] : 0, sick = k >= 0 ? S.plagueBy[k] : 0;
    S.src = by;
    const r = element === 'fire' ? this.surface.ignite(k, dps, owner, gen, life) : this.surface.glaze(k, owner);
    if (r === 'steam') this.callout('steam', x, y + 1.5, z, was, by);
    else if (r === 'flash') this.callout('flashfire', x, y + 1.5, z, sick, by);
  }
  /** a blast or pulse of fire or frost paints the whole circle, foes or not: you can lay ground ahead of the horde */
  private paintGround(x: number, y: number, z: number, radius: number, element: ElementId, dmg: number, owner: number, gen = 0, life = 9) {
    if ((element !== 'fire' && element !== 'frost') || this.off(element === 'fire' ? 0 : 1)) return;
    const S = this.surface, lv = levelAt(this.map, x, z, y), embers = this.towerById(owner)?.stats.embers ?? 1;
    for (let oz = -radius; oz <= radius; oz += 2) for (let ox = -radius; ox <= radius; ox += 2) {
      if (ox * ox + oz * oz > radius * radius) continue;
      this.paintCell(S.cell(x + ox, z + oz, lv), element, dmg * VERB.blastBurn * embers, owner, x, y, z, this.led.row(owner), gen, life);
    }
  }

  // ---- frost: Entomb ----
  /** the share a hold keeps after those just before it; `lasts` seconds from now the foe is free to rest */
  private holdFade(i: number) { if (this.time >= this.eRested[i]) this.eHolds[i] = 0; return Math.pow(0.5, this.eHolds[i]); }
  private held(i: number, lasts: number) { this.eHolds[i]++; this.eRested[i] = this.time + lasts + HOLD_REST; }
  private freeze(i: number, def: (typeof ENEMY_TYPES)[number], by: number) {
    this.eChill[i] = 0;
    const heavy = def.mass >= 8, p = this.ePath[i], S = this.surface;
    const k = S.cell(this.eX[i], this.eZ[i], this.eLvl[i]);
    const statue = !this.off(1) && !heavy && p >= 0 && !this.eAir[i] && k >= 0 && this.eTrait[i] !== TRAIT_GRIT && !(this.eAffix[i] & AFFIX.frozenSoul) && S.statues[k] === 0
      && this.laneStatues[p] < Math.max(VERB.statuesPerLane, this.laneCrowd[p] * VERB.statuesPerCrowd);
    const tough = def.kind === 'boss' || this.eTrait[i] === TRAIT_GRIT || (this.eAffix[i] & AFFIX.frozenSoul) !== 0; // feels only what MAX_RESIST leaves
    const t = (tough ? 1.8 * (1 - MAX_RESIST) : heavy ? 0.8 : statue ? VERB.statueTime : 1.8) * this.holdFade(i);
    if (!this.delay(i, t)) return;
    this.eFrozen[i] = t; this.held(i, t); this.touched(i, 1); this.led.iceBy[i] = by; this.led.count(by, COL.frozen);
    // diminishing returns: a thaw window so nothing can be frozen forever
    this.eNextFreeze[i] = this.time + t + (heavy ? 2.5 : 1.0);
    if (statue) { this.eStatue[i] = 1; this.eIce[i] = 0; this.eVx[i] = this.eVz[i] = 0; this.eLure[i] = -1; S.statues[k]++; this.laneStatues[p]++; this.groundLive = true; }
  }
  /** the ice melts by itself: every blow it was holding lands at once */
  private thaw(i: number) {
    this.eStatue[i] = 0; this.eFrozen[i] = 0;
    const held = this.eIce[i];
    this.eIce[i] = 0;
    if (held > 0) this.hurt(i, held, ELEMENT_IDS[this.eLastEl[i]], this.eLastTower[i], false, 6, true, this.led.blowBy[i]);
  }
  /** force breaks a statue: the foe dies and everything the ice held, plus 30% of its max hp, bursts over 3 m */
  private shatterStatue(i: number, towerId: number, gen: number, by = this.led.row(towerId)) {
    this.eStatue[i] = 0;
    const k = this.eCell[i];
    if (k >= 0 && this.surface.statues[k] > 0) this.surface.statues[k]--;
    const x = this.eX[i], y = this.hitY(i), z = this.eZ[i], left = Math.max(0, this.eHp[i]);
    const t = towerId > 0 ? this.towerById(towerId) : undefined; // the blow of a weapon made for one enemy does not burst over the crowd
    const burst = this.eIce[i] * aside(t) + this.eMaxHp[i] * VERB.shatterShare * (t?.stats.lone ? 0.5 : 1);
    this.eHp[i] = 0; this.eAir[i] = 0; this.eIce[i] = 0;
    this.stats.damage += left; this.stats.damageByElement.frost += left; this.waveDamage.frost += left;
    if (t) t.damageDealt += left;
    this.led.hit(by, 1, left, this.eAffix[i] !== 0 ? 1 : 0);
    this.led.helped(this.led.iceBy[i], by, left, Infinity); // no ice, no shatter
    this.callout('shatter', x, y + 1, z, this.led.iceBy[i], by, left);
    if (this.eFrozen[i] <= 0) this.eFrozen[i] = 0.01;
    this.verbKill = true;
    this.kill(i, 'frost', towerId, gen, false, by);
    this.nearAt(x, y, z, VERB.shatterR);
    const hits = this.takeQuery();
    for (const j of hits) {
      if (!this.eAlive[j]) continue;
      if (this.eStatue[j]) this.shatterStatue(j, towerId, gen + 1, by); // dominoes
      else this.hurt(j, burst, 'frost', towerId, false, gen + 1, true, by);
    }
    this.dropQuery();
  }
  /** set just before kill() by a verb that earned the spectacle bounty */
  private verbKill = false;

  // ---- lightning: Conduct ----
  private liveWire(i: number) { return this.eWet[i] > 0 || this.eChill[i] > 0.5 || this.eFrozen[i] > 0; }
  /** the chain arcs into the nearest other tower and banks 0.8 s of extra fire in it (each tower once a second) */
  private jolt(src: Tower, x: number, y: number, z: number) {
    let best: Tower | null = null, bd = VERB.joltR * VERB.joltR;
    for (const o of this.towers) {
      if (o === src || o.disabled > 0 || this.time < (o.joltAt ?? 0) || o.recipe.delivery === 'prism') continue;
      const d = (o.x - x) ** 2 + (o.z - z) ** 2;
      if (d < bd) { bd = d; best = o; }
    }
    if (!best) return;
    best.joltAt = this.time + VERB.joltCd;
    best.bank = VERB.joltBank;
    this.led.combo('jolt', this.led.row(src.id), this.led.row(best.id));
    const ty = best.y + best.muzzleY;
    this.events.push({ t: 'arc', x0: x, y0: y, z0: z, x1: best.x, y1: ty, z1: best.z, element: 'lightning', hop: 1 });
    this.events.push({ t: 'jolt', towerId: best.id, x: best.x, y: ty, z: best.z });
  }

  // ---- gravity: Throw ----
  private throwBack(i: number, def: (typeof ENEMY_TYPES)[number], power: number, by: number) {
    if (this.off(3)) return;
    if (this.eStatue[i]) { this.shatterStatue(i, this.eLastTower[i], 1, by); return; }
    if (this.eAir[i] || this.eBuried[i]) return;
    if (def.mass >= 6) { this.nudge(i, def, VERB.shove * power, by); return; }
    const chained = this.eTrait[i] === TRAIT_CHAINED;
    if (this.ePath[i] < 0) {
      if (chained) return;
      if (this.eGround[i] <= 0) this.callout('grounding', this.eX[i], this.hitY(i), this.eZ[i], by, by);
      this.eGround[i] = VERB.groundTime; this.touched(i, 3); this.led.shove(i, by);
      return;
    }
    if (this.time < this.eNextShove[i]) return;
    this.eNextShove[i] = this.time + VERB.shoveCd;
    const P = this.tmpP;
    pathPoint(this.map.paths[this.ePath[i]], this.eS[i], P);
    const tx = P.tx, tz = P.tz;
    // beside a drop: over the edge
    for (const side of [1, -1]) {
      const ox = -tz * side, oz = tx * side;
      if (this.dropAt(i, this.eX[i] + ox * 4, this.eZ[i] + oz * 4) && this.rnd() < VERB.edgeP * power) {
        this.hurl(i, ox, oz, by);
        if (chained) { // the chain takes its neighbours along
          this.nearAt(this.eX[i], this.eY[i], this.eZ[i], VERB.dragR);
          for (const j of this.query) if (j !== i && !this.eAir[j] && this.ePath[j] >= 0 && ENEMY_TYPES[this.eType[j]].mass < 6) { this.eLastTower[j] = this.eLastTower[i]; this.hurl(j, ox, oz, by); }
        }
        return;
      }
    }
    if (!this.delay(i, chained ? 0.6 * (1 - MAX_RESIST) : 0.6)) return;
    // up the road it came; on ice nothing stops the slide
    const v = ((VERB.shove * power) / Math.sqrt(Math.max(1, def.mass))) * (chained ? 0.4 : 1); // at 0.4 of the speed a chained foe slides about a fifth as far
    this.eVx[i] = -tx * v; this.eVz[i] = -tz * v;
    this.eShoved[i] = 0.5; this.ePanic[i] = this.eDue[i] > 0 ? 0.3 : 0; this.touched(i, 3); this.led.shove(i, by);
  }
  /** a body gravity threw lands on the horde: everyone under it takes a share of ITS max health, so heavy bodies are the best ammunition */
  private crush(i: number) {
    this.nearAt(this.eX[i], this.eY[i], this.eZ[i], VERB.crushR);
    const hits = this.takeQuery();
    let n = 0;
    for (const j of hits) {
      if (j === i || this.eAir[j]) continue;
      // what cannot be moved takes the whole blow
      const k = ENEMY_TYPES[this.eType[j]].mass >= 6 ? VERB.crushHeavy : 1;
      this.hurt(j, this.eMaxHp[i] * VERB.crush * k, 'gravity', this.eLastTower[i], false, 6, true, this.led.thrower(i, this.led.row(this.eLastTower[i])));
      if (++n >= VERB.crushMax) break;
    }
    this.dropQuery();
  }
  private hurl(i: number, ox: number, oz: number, by: number) { this.led.shove(i, by); this.eAir[i] = 1; this.eVy[i] = 6; this.eVx[i] = ox * 9; this.eVz[i] = oz * 9; this.touched(i, 3); }

  // ---- arcane: Rewind ----
  /** once per foe: back to where it stood 4 s ago (a boss slips back one step), wounds and all */
  private rewind(i: number, def: (typeof ENEMY_TYPES)[number], by: number) {
    if (this.off(5) || this.eRewound[i] || ++this.eArcN[i] < VERB.rewindEvery || this.eStatue[i] || this.eBuried[i]) return;
    const h = def.mass >= 20 ? (this.histAt + HIST - 1) % HIST : (this.histAt + 1) % HIST;
    const o = (i * HIST + h) * 3, H = this.hist, x0 = this.eX[i], y0 = this.hitY(i), z0 = this.eZ[i];
    if (this.ePath[i] >= 0 && this.groundH(H[o], H[o + 1]) < CHASM_FLOOR + 8) return; // the bridge it stood on is gone
    if (this.adaptive[5] > 0) { // Anchored foes hold everyone near them in the present
      this.nearAt(x0, y0, z0, VERB.guardR);
      for (const j of this.query) if (this.eTrait[j] === TRAIT_ANCHORED) { this.eArcN[i] = 0; return; }
    }
    if (!this.delay(i, def.mass >= 20 ? 1 : VERB.rewindSec)) return;
    this.eRewound[i] = 1; this.touched(i, 5); this.led.count(by, COL.shoved);
    this.eX[i] = H[o]; this.eZ[i] = H[o + 1]; this.eS[i] = H[o + 2]; this.eBestS[i] = Math.min(this.eBestS[i], H[o + 2]);
    if (this.ePath[i] >= 0) {
      const p = this.map.paths[this.ePath[i]];
      this.eAir[i] = 0; this.eSpin[i] = 0;
      if (this.map.over !== null) { this.eSegB[i] = pathSeg(p, this.eS[i]); this.eLvl[i] = p.lvl[this.eSegB[i]]; this.eY[i] = this.footing(i, p); }
      else this.eY[i] = this.groundH(this.eX[i], this.eZ[i]);
    }
    this.eVx[i] = this.eVy[i] = this.eVz[i] = 0; this.eStuck[i] = 0; this.eLure[i] = -1;
    this.eCell[i] = this.aloft(i) ? -1 : this.surface.cell(this.eX[i], this.eZ[i], this.eLvl[i]);
    this.events.push({ t: 'rewind', x0, y0, z0, x1: this.eX[i], y1: this.hitY(i), z1: this.eZ[i] });
  }

  // ---- gold: Tempt ----
  /** a Midas bounty lands on the ground, thrown toward the tower that earned it; one pile per cell */
  private dropCoins(x: number, y: number, z: number, value: number, tower?: Tower, by = this.led.row(tower?.id ?? 0)) {
    if (tower) {
      const dx = tower.x - x, dz = tower.z - z, d = hypot2(dx, dz) || 1, r = Math.min(VERB.pileThrow, Math.max(0, d - 3));
      const nx = x + (dx / d) * r, nz = z + (dz / d) * r;
      if (this.groundH(nx, nz) > CHASM_FLOOR + 8) { x = nx; z = nz; }
    }
    y = floorAt(this.map, x, z, y + 1);
    const S = this.surface, k = S.cell(x, z);
    let slot = -1;
    for (let p = 0; p < this.piles.length; p++) {
      const q = this.piles[p];
      if (q.value <= 0) { if (slot < 0) slot = p; continue; }
      if (S.cell(q.x, q.z) === k && Math.abs(q.y - y) < LEVEL_GAP) { q.value += value; return; } // the pile grows but its clock runs on
    }
    if (slot < 0) {
      if (this.piles.length >= VERB.piles || this.groundH(x, z) < CHASM_FLOOR + 8) { this.bankCoins(x, z, value); return; }
      this.piles.push({ x, y, z, value, life: VERB.pileLife, chasers: 0, by });
    } else { const q = this.piles[slot]; q.x = x; q.y = y; q.z = z; q.value = value; q.life = VERB.pileLife; q.chasers = 0; q.by = by; }
  }
  /** the first Midas hit shakes a purse out of a foe: a fifth of its own bounty, paid early and as bait */
  private shakeLoose(i: number, def: (typeof ENEMY_TYPES)[number], by: number) {
    if (this.off(6) || this.eAir[i] || this.aloft(i) || this.eGoldMul[i] <= 0) return;
    let best: Tower | undefined, bd = 40 * 40;
    for (const t of this.towers) {
      if (!t.stats.elements.includes('gold')) continue;
      const d = (t.x - this.eX[i]) ** 2 + (t.z - this.eZ[i]) ** 2;
      if (d < bd) { bd = d; best = t; }
    }
    this.ePurse[i] = 1;
    this.dropCoins(this.eX[i], this.eY[i], this.eZ[i], def.gold * this.waveGoldMul * VERB.purse, best, by);
  }
  private bankCoins(x: number, z: number, value: number) {
    this.gold += value; this.stats.goldEarned += value;
    this.events.push({ t: 'coins', x, y: floorAt(this.map, x, z), z, amount: value });
  }
  private coinScan = 0;
  private updateCoins(dt: number) {
    if (!this.piles.length) return;
    const over = !this.waveActive();
    const scan = (this.coinScan += dt) >= 0.25;
    if (scan) this.coinScan = 0;
    for (let p = 0; p < this.piles.length; p++) {
      const q = this.piles[p];
      if (q.value <= 0) continue;
      q.life -= dt;
      if (q.life <= 0 || over) { this.bankCoins(q.x, q.z, q.value); q.value = 0; continue; }
      if (!scan) continue;
      this.nearAt(q.x, q.y, q.z, VERB.lureR);
      for (const i of this.query) {
        const def = ENEMY_TYPES[this.eType[i]];
        if (this.eTrait[i] === TRAIT_TITHE) { // no stopping: scoops the lot on its way past
          if ((this.eX[i] - q.x) ** 2 + (this.eZ[i] - q.z) ** 2 < 9) { this.events.push({ t: 'loot', x: this.eX[i], y: this.eY[i], z: this.eZ[i], amount: q.value }); this.eCarry[i] += q.value; q.value = 0; break; }
          continue;
        }
        if (q.chasers >= VERB.lureMax || this.eLured[i] || def.mass >= 6 || this.ePath[i] < 0 || this.eAir[i] || this.eFrozen[i] > 0 || this.eBuried[i] || this.eFury[i] > 0 || def.undead) continue;
        this.eLured[i] = 1; this.eLure[i] = p; this.eLureT[i] = VERB.lureTime; this.eLootT[i] = 0; this.touched(i, 6); this.led.lureBy[i] = q.by ?? 0; this.led.count(q.by ?? 0, COL.lured);
        q.chasers++;
      }
    }
    if (over) { this.piles.length = 0; this.coinScan = 0; }
  }
  /** 0 = gave up, 1 = running for the pile, 2 = stooped over it */
  private chaseCoins(i: number, dt: number): 0 | 1 | 2 {
    const q = this.piles[this.eLure[i]];
    this.eLureT[i] -= dt;
    if (q && q.value > 0 && this.eLureT[i] > 0 && this.delay(i, dt)) {
      if ((q.x - this.eX[i]) ** 2 + (q.z - this.eZ[i]) ** 2 > 1.6 * 1.6) return 1;
      this.eVx[i] *= 0.6; this.eVz[i] *= 0.6; this.eStuck[i] = 0;
      this.eVuln[i] = 0.2; // bent over the coins with its guard down: +30% damage
      if ((this.eLootT[i] += dt) < VERB.lootTime) return 2;
      const take = Math.min(q.value, Math.max(1, q.value / 4));
      q.value = q.value - take < 0.5 ? 0 : q.value - take;
      this.eCarry[i] += take;
      this.events.push({ t: 'loot', x: this.eX[i], y: this.eY[i], z: this.eZ[i], amount: take });
    }
    this.eLure[i] = -1; this.eStuck[i] = 0;
    this.resyncPath(i); this.eBestS[i] = this.eS[i];
    return 0;
  }
  /** a looter got through the gate: its coins are gone, and it takes as much again from the vault */
  private robbed(i: number) {
    const c = Math.min(this.gold, this.eCarry[i]);
    this.gold -= c; this.goldLooted += c + this.eCarry[i];
    this.events.push({ t: 'coins', x: this.eX[i], y: this.eY[i], z: this.eZ[i], amount: -Math.round(c + this.eCarry[i]) });
    this.eCarry[i] = 0;
  }
  /** towers do not waste shots on a foe hidden in steam or censer smoke (further than 8 m) or on a statue whose ice already holds its death */
  /** Lookout: right under its nose it sees nobody */
  private tooNear(t: Tower, i: number) { const b = t.stats.path.blind; return b !== undefined && (this.eX[i] - t.x) ** 2 + (this.eZ[i] - t.z) ** 2 < b * b; }
  private unseen(i: number, t: Tower) {
    if (this.tooNear(t, i)) return true;
    if (this.map.over !== null && !this.canHit(t, i)) return true;
    const tx = t.x, tz = t.z;
    if (this.eStatue[i] && this.eIce[i] >= this.eHp[i]) return true;
    if (this.surface.fogCells === 0 && this.surface.smokeCells === 0) return false;
    const k = this.eCell[i];
    return k >= 0 && this.surface.murky(k) && (this.eX[i] - tx) ** 2 + (this.eZ[i] - tz) ** 2 > VERB.fogSight * VERB.fogSight;
  }

  /** in censer smoke and beyond sight: a long gun's line goes over its head, or one visible goblin would give away the column */
  private smoked(i: number, tx: number, tz: number) {
    const S = this.surface;
    if (S.smokeCells === 0 || this.eCell[i] < 0 || S.smoke[this.eCell[i]] !== S.smokeTick) return false;
    return (this.eX[i] - tx) ** 2 + (this.eZ[i] - tz) ** 2 > VERB.fogSight * VERB.fogSight;
  }

  /** applies element statuses for a direct hit */
  private applyStatus(i: number, element: ElementId, dmg: number, by: number, power = 1) {
    const flame = this.flame; this.flame = -1;
    if (!this.eAlive[i]) return;
    const def = ENEMY_TYPES[this.eType[i]];
    this.react(i, element, dmg, by);
    if (!this.eAlive[i]) return;
    switch (element) {
      case 'fire':
        const hot = dmg * 0.5 * power * (flame >= 0 ? flame : this.towerById(this.eLastTower[i])?.stats.heat ?? 1);
        this.kindled(i, by);
        if (this.eBurn[i] <= 0 || hot > this.eBurnDps[i]) this.led.burnBy[i] = by; // the hottest fire is the one that burns
        this.eBurnDps[i] = Math.max(this.eBurnDps[i] * (this.eBurn[i] > 0 ? 1 : 0), hot);
        this.eBurn[i] = 3;
        this.eFx[i] |= 1;
        this.markGround(i, 'fire', dmg * power, by);
        break;
      case 'frost':
        this.markGround(i, 'frost', dmg * power, by);
        if (this.eStatue[i]) break;
        if (this.eChill[i] <= 0) this.led.count(by, COL.slowed);
        this.led.chillBy[i] = by;
        this.eChill[i] += 1 * power;
        this.eFx[i] |= 2;
        if (this.eChill[i] >= 5 && this.eFrozen[i] <= 0 && this.time >= this.eNextFreeze[i]) this.freeze(i, def, by);
        break;
      case 'lightning':
        if (def.mass >= 20) { if (this.eShock[i] <= 0 && this.delay(i, 0.02)) this.eStun[i] = Math.max(this.eStun[i], 0.02); } // a fifth of the jolt, twice a second at most: rapid arcs once stun-locked them
        else { // the time each zap adds counts as delay: volleys used to stun-lock whole ranks
          const t = def.mass >= 8 ? 0.02 : 0.1;
          if (this.eStun[i] < t && this.delay(i, t - Math.max(0, this.eStun[i]))) this.eStun[i] = t;
        }
        this.eFx[i] |= 4;
        this.eShock[i] = 0.45;
        break;
      case 'poison':
        this.envenom(i, dmg * 0.22 * power, by);
        break;
      case 'gravity':
        this.eFx[i] |= 16;
        this.eGrav[i] = 0.6;
        this.throwBack(i, def, power, by);
        if (this.eAlive[i] && def.mass < 2 && this.rnd() < 0.12 * power && !this.eAir[i] && this.ePath[i] >= 0 && this.eTrait[i] !== TRAIT_CHAINED && this.delay(i, 0.8)) {
          this.touched(i, 3); this.led.shove(i, by);
          this.eAir[i] = 1;
          this.eVy[i] = 7 + this.rnd() * 4;
          this.eVx[i] += (this.rnd() - 0.5) * 4; this.eVz[i] += (this.rnd() - 0.5) * 4;
        }
        break;
      case 'arcane': this.eFx[i] |= 32; this.rewind(i, def, by); break;
      case 'gold': if (!(this.eFx[i] & 64)) this.shakeLoose(i, def, by); this.eGoldMul[i] = Math.min(VERB.bountyCap, this.eGoldMul[i] + 0.5); this.eFx[i] |= 64; break;
    }
  }

  /**
   * Gauss: lightning on an airborne foe hits for +80% and slams it back down (fall damage). The reactions that
   * make a new state live with their verbs: Steam and Flashfire in paintCell, Shatter in shatterStatue, Live Wire
   * in chainFrom, Grounding in throwBack.
   */
  private react(i: number, element: ElementId, dmg: number, by: number) {
    if (element === 'lightning' && this.eAir[i] && this.eVy[i] > -20) {
      this.eVy[i] = -26;
      const from = this.led.thrower(i, by), dealt = this.hurt(i, dmg * 0.8, 'lightning', this.eLastTower[i], false, 6, true, by);
      this.led.combo('gauss', from, by, dealt);
    }
  }

  private kill(i: number, element: ElementId, towerId: number, gen: number, fell: boolean, by = this.led.row(towerId)) {
    const L = this.led;
    if (fell) L.hit(by, 3, Math.max(0, this.eHp[i]), HEAVY[this.eType[i]] ? 2 : this.eAffix[i] !== 0 ? 1 : 0); // the drop takes whatever health it had left
    L.count(by, COL.kills); L.died(this.ePath[i], this.eS[i]); L.fate(this.eType[i], this.wayGone(i), false);
    const burnBy = L.burnBy[i], venomBy = L.venomBy[i];
    { const k = ENEMY_TYPES[this.eType[i]].kind; if ((k === 'boss' || k === 'juggernaut') && this.bossKills.length < 64) this.bossKills.push(this.eSerial[i]); }
    const def = ENEMY_TYPES[this.eType[i]];
    const x = this.eX[i], y = this.eY[i], z = this.eZ[i];
    const tower = towerId > 0 ? this.towerById(towerId) : undefined;
    const frozen = this.eFrozen[i] > 0;
    const burning = this.eBurn[i] > 0;
    const venom = this.eDose[i], grown = this.ePoison[i], affix = this.eAffix[i], maxHp = this.eMaxHp[i], verb = this.verbKill;
    this.verbKill = false;
    const champion = this.eAffix[i] !== 0;
    this.killsByType[this.eType[i]]++;
    if (ENEMY_TYPES[this.eType[i]].kind === 'boss' || this.lords.delete(this.eSerial[i])) this.stats.warlords++;
    if (this.eSerial[i] === this.watch.serial) { const W = this.watch; W.killedBy = towerId; W.killEl = element; W.fell = fell; W.diedAt = this.time; }
    // gold
    const base = def.gold * this.waveGoldMul;
    let g = base * Math.min(1, this.eGoldMul[i]), bounty = base * Math.max(0, this.eGoldMul[i] - 1); // the Midas bounty falls as coins
    if (this.ePurse[i]) g -= base * VERB.purse; // already shaken out of it
    if (fell) g *= 2;
    else if (verb || (element === 'fire' && venom > 0)) g += base * VERB.spectacle; // shatter and flashfire kills pay like a fall
    // bonuses scale with the wave's per-kill value so 10k-enemy waves don't flood the treasury
    if (this.relics.midas) g += base * 0.6;
    if (element === 'gold' || (tower && tower.stats.elements.includes('gold'))) bounty += base * 1.2;
    let bits = this.eFx[i], fxCount = 0;
    while (bits) { fxCount += bits & 1; bits >>= 1; }
    if (fxCount >= 3) { g += base; this.stats.combos++; }
    if (this.relics.greed > 0) { g *= 1 + 0.5 * this.relics.greed; bounty *= 1 + 0.5 * this.relics.greed; }
    if (fell) { g += bounty; bounty = 0; } // nobody can rob the abyss
    this.gold += g;
    this.stats.goldEarned += g;
    if (g >= 5 || champion) this.events.push({ t: 'gold', x, y: y + def.height, z, amount: Math.round(g) });
    this.stats.kills++;
    if (fell) this.stats.fellToDeath++;
    const boss = def.kind === 'boss';
    if (champion || boss) {
      if (champion) this.essenceDrops++;
      if (rollKeystoneDrop(this, this.rnd())) { this.coreDrops.push({ id: 'keystone', x, z }); this.events.push({ t: 'gold', x, y, z, amount: 0 }); }
    }
    // flush damage number
    if (this.eDmgAcc[i] > 0 && this.numbers.length < 300) {
      this.numbers.push({ x, y: y + def.height * this.eScale[i], z, amount: this.eDmgAcc[i], crit: !!this.eDmgCrit[i], dull: this.eDmgStop[i] > this.eDmgAcc[i], element });
    }
    this.eDmgAcc[i] = 0;
    this.events.push({ t: 'death', x, y, z, type: this.eType[i], element, scale: this.eScale[i], fell });
    let bell: Tower | null = null; // a death counts for one Cataclysm Engine, the one that is nearest to its meteor; those its own meteor kills for none, or it would feed itself
    for (const m of this.mourners) if ((x - m.x) ** 2 + (z - m.z) ** 2 < this.effectiveRange(m) ** 2) { if (m.stats.path.tolls && !this.bell && (!bell || (m.tollT ?? 0) - (m.tolls ?? 0) < (bell.tollT ?? 0) - (bell.tolls ?? 0))) bell = m; if (m.stats.path.carrion) this.rise(m, x, y, z); }
    if (bell) this.toll(bell);
    this.eAlive[i] = 0;
    this.aliveCount--;
    this.eDying[i] = fell ? 0 : DEATH_WINDOW[def.kind];
    this.free.push(i);

    if (tower) {
      tower.kills++;
      tower.xp += champion ? 6 : def.mass >= 8 ? 4 : 1;
      this.checkLevel(tower);
    }

    if (bounty > 0 && this.off(6)) { this.gold += bounty; this.stats.goldEarned += bounty; }
    else if (bounty > 0) this.dropCoins(x, y, z, bounty, tower, by);
    if (this.eCarry[i] > 0) { const c = this.eCarry[i] * VERB.spill; this.eCarry[i] = 0; this.dropCoins(x, y, z, c); }
    if (venom > 0 && !fell && !def.flying) this.surface.shed(this.surface.cell(x, z, this.eLvl[i]), venom * VERB.shed, VERB.corpsePlague, towerId, venomBy);

    // ---- on-death chain reactions ----
    if (frozen) {
      this.stats.shatters++;
      this.events.push({ t: 'shatter', x, y, z, scale: this.eScale[i] * def.height });
      const shards = (tower?.stats.shatter ? (tower.stats.lone ? 2 : 6) : 0) + (this.relics.shatterglass ? 4 : 0);
      if (shards > 0 && gen < 6) this.ringShards(x, y + 0.8, z, shards, Math.max(15, this.eMaxHp[i] * (tower?.stats.lone ? 0.15 : 0.3)), 'frost', towerId, gen + 1);
      if (tower && tower.stats.trigger.when === 'shatter') this.fireTrigger(tower, x, y, z, gen, i);
    } else if (tower?.stats.shatter && gen < 6) {
      this.ringShards(x, y + 0.8, z, tower.stats.lone ? 2 : 6, Math.max(10, this.eMaxHp[i] * (tower.stats.lone ? 0.15 : 0.3)), tower.recipe.element, towerId, gen + 1);
    }
    if (burning) {
      const r = this.relics.pyre ? 5 : 2.5, keep = tower?.stats.lone ? 0.3 : 0.8; // the heat one enemy was held in does not leap to a whole crowd
      this.nearAt(x, y, z, r);
      for (const j of this.query) { if (this.eBurn[j] <= 0 || this.eBurnDps[i] * keep + 2 > this.eBurnDps[j]) L.burnBy[j] = burnBy; this.eBurn[j] = Math.max(this.eBurn[j], 2); this.eBurnDps[j] = Math.max(this.eBurnDps[j], this.eBurnDps[i] * keep + 2); this.eFx[j] |= 1; }
    }
    if (venom > 0) {
      this.nearAt(x, y, z, 3.5);
      let n = 0;
      for (const j of this.query) {
        if (n++ >= 4) break;
        this.envenom(j, venom * (this.relics.plague ? 1 : 0.5), venomBy);
        if (this.relics.plague) this.ePoison[j] = Math.max(this.ePoison[j], Math.min(this.venomCap(j), grown)); // full strength: as strong as it had grown, not as it began
      }
    }
    if (venom > 0 && RUNES.censer && this.relics.plague && gen < 12) { // Plague Censer on trial: it bursts onto the six nearest. What the burst itself kills (gen 12) does not burst again, or a dense crowd would go up all at once
      this.events.push({ t: 'explode', x, y: y + 0.6, z, element: 'poison', radius: TRIAL.burstR });
      this.nearAt(x, y, z, TRIAL.burstR);
      const near = this.takeQuery(), far = (j: number) => (this.eX[j] - x) ** 2 + (this.eZ[j] - z) ** 2;
      near.sort((a, b) => far(a) - far(b) || a - b);
      for (const j of near.slice(0, TRIAL.burstN)) if (this.eAlive[j]) { this.bursting = true; this.hurt(j, maxHp * TRIAL.burst, 'poison', towerId, false, 12, true, venomBy); }
      this.dropQuery();
    }
    if (!fell) this.surface.bury(this.surface.cell(x, z, this.eLvl[i]), def.mass, this.strata.on ? 0 : undefined);
    if (!fell && this.strata.on && !def.flying) this.strata.bury(i, def.mass, element);
    if (affix & AFFIX.splitter && this.ePath[i] >= 0) {
      // the splitlings carry their parent's burn and venom (read first: spawn() may reuse slot i)
      const pp = this.ePath[i], ps = this.eS[i], pb = this.eBurn[i], pbd = this.eBurnDps[i];
      this.spawnGroupCur = this.eGroup[i];
      for (let k = 0; k < 4; k++) {
        const c = this.spawn(0, pp, 0, 1.5, ps);
        if (c >= 0) { this.eBurn[c] = pb; this.eBurnDps[c] = pbd; this.eLastTower[c] = towerId; L.burnBy[c] = burnBy; if (venom > 0) this.envenom(c, venom, venomBy); }
      }
      this.spawnGroupCur = 0;
    }
    if (affix & AFFIX.molten) this.events.push({ t: 'explode', x, y: y + 1, z, element: 'fire', radius: 3 });
    if (affix & AFFIX.vampiric) {
      this.nearAt(x, y, z, 6);
      for (const j of this.query) this.eHp[j] = Math.min(this.eMaxHp[j], this.eHp[j] + maxHp * 0.1);
    }
    if (tower && tower.stats.trigger.when === 'kill') this.fireTrigger(tower, x, y + 1, z, gen, i);
  }

  // =====================================================================
  // Towers
  // =====================================================================
  towerById(id: number): Tower | undefined {
    // hot (every hurt/projectile/field): O(1) lookup, rebuilt whenever the towers array changes
    if (this.towerIdxRef !== this.towers || this.towerIdxLen !== this.towers.length) {
      this.towerIdx.length = 0;
      for (const t of this.towers) if (this.towerIdx[t.id] === undefined) this.towerIdx[t.id] = t;
      this.towerIdxRef = this.towers; this.towerIdxLen = this.towers.length;
    }
    const t = this.towerIdx[id];
    return t !== undefined && t.id === id ? t : undefined;
  }
  private towerIdx: (Tower | undefined)[] = [];
  private towerIdxRef: Tower[] | null = null;
  private towerIdxLen = -1;

  placeTower(recipe: Recipe, x: number, z: number): Tower {
    const y = floorOf(this.map, x, z);
    const t: Tower = {
      id: this.nextTowerId++, recipe: structuredCloneRecipe(recipe), stats: compileRecipe(recipe, 1, this.bonuses),
      x, y, z, muzzleY: 5.2, level: 1, xp: 0, kills: 0, damageDealt: 0, cooldown: 0.3, heat: 0, overclock: false,
      disabled: 0, aimYaw: 0, aimPitch: 0, firing: 0, orbitAngle: 0, shotCounter: 0, timer: 0, beamTarget: -1, beamRamp: 0, beamKept: 0, beamKeptAt: 0,
      targetMode: toAim(recipe.target),
      spin: 0, spinHeat: 0, vent: 0, lastShot: -9, catalystN: 0,
      // optional fields declared up front (as undefined) so every tower shares one hidden class: the
      // siege check in the per-enemy loop otherwise deoptimises on 'wrong map'
      mutation: undefined, evolution: undefined, dmgMul: undefined, specs: undefined, cores: undefined,
      resonance: undefined, hp: undefined, maxHp: undefined, wrecked: undefined, hitT: undefined,
      way: recipe.delivery === 'boulder' || recipe.delivery === 'spring' || recipe.delivery === 'wrecker' ? -1 : undefined, held: undefined, link: -1, lensTarget: -1, refracts: 0, charge: 0, joltAt: 0, bank: 0,
      force: undefined, aimTarget: undefined, stream: 0, dealt: 0, castReady: undefined,
    };
    asFractions(t, 'damageDealt', 'cooldown', 'heat', 'disabled', 'aimYaw', 'aimPitch', 'firing', 'orbitAngle', 'timer', 'beamRamp', 'beamKept', 'beamKeptAt', 'spin', 'spinHeat', 'vent', 'lastShot', 'joltAt', 'bank', 'stream', 'dealt', 'saved', 'grown');
    // area-tower aim (src/sim/muzzles-area.ts): the kennel is built with its door toward the nearest road
    if (recipe.delivery === 'summon') this.faceRoad(t);
    if (recipe.delivery === 'prism') t.muzzleY = PRISM_LENS_Y;
    this.towers.push(t);
    this.led.add(t);
    this.autoRoute(t);
    this.recompileAll(); // resonance auras depend on neighbours
    return t;
  }

  /** turn a 'body'-facing tower (kennel) toward the nearest road sample; render/aim only */
  private faceRoad(t: Tower) {
    let best = Infinity, bx = t.x, bz = t.z + 1;
    for (const sp of this.roadSamples) {
      const d = (sp.x - t.x) ** 2 + (sp.z - t.z) ** 2;
      if (d < best) { best = d; bx = sp.x; bz = sp.z; }
    }
    t.aimYaw = Math.atan2(bx - t.x, bz - t.z);
  }

  /** the same tower on another spot: level, parts, cores and records all stay; only its aim and its routes are looked at anew */
  moveTower(t: Tower, x: number, z: number) {
    t.x = x; t.z = z; t.y = floorOf(this.map, x, z);
    t.beamTarget = -1; t.beamRamp = 0; t.beamKept = 0; t.firing = 0; t.lensTarget = -1;
    if (t.recipe.delivery === 'summon') this.faceRoad(t);
    this.recompileAll(); // resonance and range first: routes depend on them
    for (const o of this.towers) {
      const L = (o === t || o.link === t.id) && o.link !== undefined && o.link >= 0 ? this.towerById(o.link) : undefined;
      if (L && this.routeBlock(o, L) === 'range') o.link = -1;
    }
    if (!(t.link !== undefined && t.link >= 0)) this.autoRoute(t);
    this.recompileAll();
  }

  removeTower(id: number) {
    const old = this.towerById(id);
    if (old) this.led.gone(old);
    this.towers = this.towers.filter((t) => t.id !== id);
    this.pruneRoutes();
    this.recompileAll();
  }

  /** GemCraft-style amplifiers: Resonance Crystals boost every other tower in range */
  static readonly RESONANCE_R = RESONANCE_R;
  private resonance(t: Tower): number {
    let n = 0;
    for (const o of this.towers) {
      if (o === t) continue;
      const k = o.recipe.mods.filter((m) => m === 'resonator').length;
      if (k && (o.x - t.x) ** 2 + (o.z - t.z) ** 2 <= World.RESONANCE_R ** 2) n += k;
    }
    return n;
  }

  recompile(t: Tower) {
    t.stats = compileRecipe(t.recipe, t.level, this.bonuses);
    const plain = t.stats.damage;
    t.stats.damage *= (t.dmgMul ?? 1) * (t.evolution ? 1.25 : 1);
    const reach = t.stats.range;
    for (const id of t.specs ?? []) SPEC_BY_ID[id]?.apply(t.stats);
    if (t.stats.path !== NO_PATH) this.walkPath(t);
    for (const id of t.cores ?? []) CORE_BY_ID[id]?.apply?.(t.stats, t.recipe);
    for (const id of this.laws) CORE_BY_ID[id]?.apply?.(t.stats, t.recipe);
    if (t.recipe.delivery === 'nova') { t.stats.aoe *= t.stats.range / reach; pulseReach(t.stats); }
    const own = t.recipe.mods.filter((m) => m === 'resonator').length;
    if (own && !RUNES.resonance) t.stats.damage *= Math.pow(0.75, own);
    const res = fade(this.resonance(t)); // the second crystal in reach gives half, the third a quarter
    t.resonance = res;
    if (res) { t.stats.damage *= 1 + (RUNES.resonance ? TRIAL.tuned : 0.2) * res; t.stats.rate *= 1 + 0.1 * res; }
    // Law of Refraction: lenses focus twice; towers that could be routed but are not deal 25% less
    const law = this.laws.includes('lenslaw');
    if (law && t.recipe.delivery !== 'prism' && isRoutable(t.recipe.delivery) && !(t.link !== undefined && t.link >= 0)) t.stats.damage *= 0.75;
    if (t.recipe.delivery === 'prism') {
      const L = lensOf(t.recipe, t.level, law);
      const has = (id: string) => (t.specs ?? []).includes(id);
      const P = t.stats.path;
      if (P.white) { L.all = this.feeds(t); L.damageMul *= 1 + WHITE.each * (ones(L.all) - 1); }
      if (PATHS.on) { /* the rest is done to each shot as it passes (refract, bent) */ }
      else if (has('beamsplitter')) L.twin = Math.min(1, L.twin + 0.5);
      if (!PATHS.on && has('spectrumcrown')) L.rich *= 2;
      if (!PATHS.on && has('whitelight')) L.damageMul *= 1.5;
      if (!PATHS.on && has('choir')) { const kinds = new Set(this.towers.filter((o) => o.link === t.id).map((o) => o.recipe.delivery)).size; L.focus += 0.1 * kinds; L.attuned += 0.1 * kinds; }
      L.damageMul *= (t.dmgMul ?? 1) * (t.evolution ? 1.25 : 1) * (res ? 1 + 0.2 * res : 1);
      this.lensCache.set(t.id, L);
    }
    settle(t.stats, plain);
    refreshDps(t.stats, t.recipe.delivery); // paper DPS after specs, cores and auras
  }

  /** the elements of a Prism and of everything that fires through it, near or through other Prisms (a bit for each) */
  private feeds(t: Tower, deep = 0): number {
    let all = 1 << ELEMENT_INDEX[t.recipe.element]; if (t.recipe.element2) all |= 1 << ELEMENT_INDEX[t.recipe.element2];
    if (deep <= MAX_LENSES) for (const o of this.towers) if (o.link === t.id && o !== t) all |= this.feeds(o, deep + 1);
    return all;
  }
  /** White Light: what the shot carries besides its own one or two elements */
  private whiten(all: number, e: ElementId, e2: ElementId | undefined, hits: readonly number[], dmg: number, by: number) {
    const rest = ELEMENTS_IN(all).filter((x) => x !== e && x !== e2);
    this.clean = true; for (const x of rest) for (const j of hits) if (this.eAlive[j]) this.applyStatus(j, x, dmg * WHITE.share, by); this.clean = false;
  }
  /** what the paths of a Prism do to the damage of a shot from t, and how many more enemies it goes for (at `others` strength each) */
  private bent(t: Tower, L: Tower, passed: number, spend: boolean) {
    const P = L.stats.path, B = this.bend; B.mul = 1; B.more = 0;
    if (P.afar) B.mul *= Math.min(AFAR.most, 1 + AFAR.each * hypot2(t.x - L.x, t.z - L.z));
    if (P.twins) B.more++;
    if (P.crown && passed > 0) { B.mul *= CROWN.share; B.more += P.crown - 1; }
    if ((L.charge ?? 0) >= 1 && P.store) { const n = Math.min(STORE.each, L.charge! | 0); if (spend) L.charge! -= n; B.more += n; }
    return B;
  }
  /** White light burns and freezes the enemy, not the ground: fire and frost on one spot would hide it in steam from its own Prism */
  private clean = false;
  private bend = { mul: 1, more: 0 }; private only = [0];

  /** what a path makes of the tower where it stands */
  private walkPath(t: Tower) {
    const s = t.stats;
    if (s.path.giant) {
      s.path = { ...s.path, alone: !this.towers.some((o) => o.id !== t.id && (o.x - t.x) ** 2 + (o.z - t.z) ** 2 < GIANT.alone ** 2) };
      if (!s.path.alone) t.grown = 0;
      const n = giantStage(t.grown); s.damage *= 1 + (GIANT.single.includes(t.recipe.delivery) ? GIANT.lone : GIANT.big) * n; s.range *= 1 + GIANT.further * n;
    }
    if (s.path.choir) { const r = s.range ** 2; let n = 0; for (const o of this.towers) if (o.id !== t.id && (o.x - t.x) ** 2 + (o.z - t.z) ** 2 < r) n++; s.rate *= 1 + CHOIR.each * Math.min(CHOIR.most, n); }
    if (s.path.sweep) {
      if (t.link !== undefined && t.link >= 0) s.path = { ...s.path, sweep: false }; // a Prism wants its shots aimed
      else { s.rate *= SWEEP.fast; if (s.path.ring) { s.projectiles -= STORM.barrels - 1; s.own -= STORM.barrels - 1; s.rate *= STORM.barrels; } } // eight barrels, eight fans: they take turns
    }
  }

  /** the whole tower as it would be with one more path */
  withPath(t: Tower, id: string): TowerStats {
    const c = { ...t, specs: [...(t.specs ?? []), id] };
    this.recompile(c);
    if (t.recipe.delivery === 'prism') this.recompile(t); // the lens is kept by the tower's id
    return c.stats;
  }

  /** the whole tower as it would be one level higher: its numbers, its reach on the ground and, for a Prism, what its lens does */
  levelled(t: Tower): { stats: TowerStats; range: number; lens: Lens | null } {
    const c = { ...t, level: t.level + 1 }, prism = t.recipe.delivery === 'prism';
    this.recompile(c);
    const out = { stats: c.stats, range: this.effectiveRange(c), lens: prism ? this.lensFor(c) : null };
    if (prism) this.recompile(t); // the lens is kept by the tower's id
    return out;
  }

  recompileAll() { for (const t of this.towers) this.recompile(t); }

  xpNeeded(level: number) { return Math.round(10 * Math.pow(1.75, level - 1)); }

  private checkLevel(t: Tower) {
    while (t.level < 10 && t.xp >= this.xpNeeded(t.level)) {
      t.xp -= this.xpNeeded(t.level);
      t.level++;
      this.recompile(t);
      this.events.push({ t: 'levelup', towerId: t.id });
    }
  }

  /** range bonus from height above the local road level: +3% per metre, up to +45% */
  effectiveRange(t: Tower) {
    return t.stats.range * heightReach(t.y, t.recipe?.delivery);
  }

  private pickTarget(t: Tower, range: number, mode: Tower['targetMode'] | 'crowd' = t.targetMode, low = GROUND_ONLY.has(t.recipe.delivery)): number {
    if (mode === 'auto') mode = autoAim(t.recipe.delivery, t.stats.rate);
    const tx = t.x, tz = t.z;
    this.near(tx, tz, range);
    let best = -1, bestScore = -1e18, smoked = 0, plain = false;
    const smoky = this.surface.smokeCells > 0;
    for (const i of this.query) {
      let score: number;
      if (low && this.aloft(i)) continue;
      if (this.unseen(i, t)) { if (this.smoked(i, tx, tz)) smoked++; continue; }
      if (smoky && !plain) plain = (this.eX[i] - tx) ** 2 + (this.eZ[i] - tz) ** 2 < VERB.fogSight * VERB.fogSight;
      switch (mode) {
        case 'strong': score = t.stats.stick ? this.eMaxHp[i] * 2 - this.eHp[i] * 0.5 : this.eHp[i]; break; // of equals a Harpoon Gun finishes the wounded one
        case 'air': score = this.eS[i] + (ENEMY_TYPES[this.eType[i]].flying ? 1e5 : 0); break;
        case 'crowd': score = this.eS[i] * 0.01 + this.countNear(i, 4); break;
        default: score = this.eS[i] + (this.ePath[i] < 0 ? 100 : 0);
      }
      if (score > bestScore) { bestScore = score; best = i; }
    }
    if (smoked && best < 0) t.blindT = this.time;
    // a third or more of what is in range is smoke and nobody stands in plain sight: a target has to be searched for
    if (smoked * 3 > this.query.length && best >= 0 && !plain) t.murkT = this.time;
    return best;
  }

  private countNear(i: number, r: number) {
    // cheap density estimate from the grid cell occupancy
    const N = GRID_N;
    const cx = clamp(((this.eX[i] + MAP_HALF) / GRID_CELL) | 0, 0, N - 1);
    const cz = clamp(((this.eZ[i] + MAP_HALF) / GRID_CELL) | 0, 0, N - 1);
    let n = 0;
    const rr = Math.ceil(r / GRID_CELL);
    for (let z = Math.max(0, cz - rr); z <= Math.min(N - 1, cz + rr); z++)
      for (let x = Math.max(0, cx - rr); x <= Math.min(N - 1, cx + rr); x++) n += this.cellStart[z * N + x + 1] - this.cellStart[z * N + x];
    return n;
  }

  /** how many times faster than usual a tower works, by its paths and what is round it */
  private pace(t: Tower, dt: number, range: number): number {
    const p = t.stats.path; let k = 1;
    if (p.close) { this.nearAt(t.x, t.y, t.z, CLOSE.reach); if (this.query.length) k = CLOSE.by[t.recipe.delivery] ?? CLOSE.fast; }
    if (p.ambush) {
      this.near(t.x, t.z, range);
      if (!this.inSight(t).length) t.saved = Math.min(AMBUSH.most, (t.saved ?? 0) + dt);
      else if (t.saved! > 0) { t.saved! -= dt; k *= AMBUSH.fast; }
    }
    if (p.alone && this.aliveCount > 0 && giantStage(t.grown) < GIANT.most) { const was = giantStage(t.grown); t.grown = (t.grown ?? 0) + dt; if (giantStage(t.grown) > was) { this.recompile(t); this.events.push({ t: 'grow', towerId: t.id, stage: giantStage(t.grown) }); } }
    return Math.min(k, p.sweep ? FASTEST / SWEEP.fast : FASTEST);
  }

  /** the Cataclysm Engines of this step */
  private mourners: Tower[] = [];
  private updateTowers(dt: number) {
    this.mourners.length = 0;
    for (const t of this.towers) {
      this.salvo = 1;
      t.firing = Math.max(0, t.firing - dt * 4);
      if (t.hitT) t.hitT = Math.max(0, t.hitT - dt); // or it trembles from its first blow to the end of the siege
      if (t.stream) t.stream *= 1 - dt / STREAM;
      { // the tower's own output over its last two shots (at least a second), and what it has really dealt in that time (spread)
        const q = t.stats, fast = (t.overclock ? 2 : 1) * (this.frenzyT > 0 ? 1.6 : 1) * (t.bank! > 0 ? 2 : 1), beam = t.recipe.delivery === 'beam';
        const span = beam ? 1 : Math.max(1, 2 / Math.max(0.05, q.rate));
        t.force = q.damage * Math.max(1, q.rate * span) * fast * (beam ? 0.1 * (1 + t.beamRamp) : 1) * (1 + q.crit * (critOf(q) - 1)) * (beam || t.recipe.delivery === 'nova' ? 1 : (q.projectiles + (RUNES.mitosis && !INERT.duplicate?.[t.recipe.delivery] ? twin() * q.duplicate : 0)) * (t.recipe.delivery === 'summon' ? (FAMILIAR.bites / 10) * (RUNES.twins && this.relics.twinSouls ? 2 : 1) : 1));
        if (t.dealt) t.dealt *= 1 - dt / span;
      }
      if (t.disabled > 0) { t.disabled -= dt; t.beamTarget = -1; if (t.recipe.delivery === 'wrecker') this.wreckers.swing(t, dt, t.stats.rate, false); continue; }
      if (!t.overclock) t.heat = Math.max(0, t.heat - dt * 20);
      const s = t.stats;
      const range = this.effectiveRange(t);
      if (t.recipe.delivery === 'prism') { this.updateLens(t, dt, range); continue; }
      if (s.path.tolls || s.path.carrion) this.mourners.push(t); if (t.tollT) t.tollT = Math.max(0, t.tollT - dt);
      if (s.path.wire) this.liveWires(t, dt);
      if (s.path.cloud) this.storm(t, dt, range);
      const pace = this.pace(t, dt, range); if (t.force) t.force *= pace * (t.vastT! > this.time ? t.vast! : 1);
      const mx = t.x, my = t.y + t.muzzleY, mz = t.z;
      // Jolt: while banked lightning lasts, the tower lives twice as fast
      let tick = dt * pace;
      if (t.bank! > 0) { t.bank! -= dt; tick *= 2; }

      // timer trigger
      if (s.trigger.when === 'timer') {
        t.timer += dt;
        if (t.timer >= s.trigger.cd) {
          t.timer = 0;
          const target = this.pickTarget(t, range, 'crowd');
          if (target >= 0) this.fireTrigger(t, this.eX[target], this.hitY(target), this.eZ[target], 0, -1);
        }
      }

      const rate = s.rate * (t.overclock ? 2 : 1) * (this.frenzyT > 0 ? 1.6 : 1);
      if (t.recipe.delivery === 'beam') { this.updateBeam(t, dt, range, rate * (tick / dt)); continue; }
      if (t.recipe.delivery === 'nova') {
        t.cooldown -= tick;
        if (t.cooldown <= 0) {
          this.nearAt(t.x, t.y + 1.2, t.z, s.aoe * (s.growing > 1 ? 1.4 : 1));
          if (this.query.length) { t.cooldown = Math.max(t.cooldown, -dt) + 1 / rate; this.shotFired(t, 0); t.shotCounter++; this.cataclysm(t, -1, s.damage); const great = s.path.quake && t.shotCounter % s.path.quake === 0; if (great) { this.extra = QUAKE.harder; t.cooldown += QUAKE.silent; }
            this.nova(t, t.x, t.y + 1.2, t.z, s.aoe * (s.growing > 1 ? 1.4 : 1) * (great ? QUAKE.wide : 1), s.damage * (s.growing > 1 ? 1.6 : 1), 0); this.extra = 1;
            if (great) this.shake(t, s.aoe * QUAKE.wide); if (s.path.pull && t.shotCounter % s.path.pull === 0) this.dragIn(t, s.aoe); }
        }
        continue;
      }
      if (t.recipe.delivery === 'boulder') {
        t.cooldown = Math.max(0, t.cooldown - tick);
        if (this.boulders.ready(t, tick)) t.cooldown = 1 / rate;
        continue;
      }
      if (t.recipe.delivery === 'spring') {
        t.cooldown = Math.max(0, t.cooldown - tick);
        t.cooldown = this.plates.ready(t, dt, 1 / rate) || t.cooldown;
        continue;
      }
      if (t.recipe.delivery === 'wrecker') { this.wreckers.swing(t, tick, rate); continue; }
      let fireRate = rate;
      if (s.spinup) {
        // Spin-Up Barrels: wind up while firing, 4s at full spin overheats, 1s to vent (SPIN in recipe.ts)
        if ((t.vent ?? 0) > 0) { t.vent = (t.vent ?? 0) - dt; t.spin = SPIN.afterVent; if (t.recipe.delivery !== 'cannon') t.lastShot = this.time; }
        else if (this.time - (t.lastShot ?? -9) < 0.6 + SPIN_AVG / (rate * SPIN.min)) { // still firing (even at the slowest wind)
          t.spin = Math.min(1, (t.spin ?? 0) + dt * SPIN.up);
          if (t.spin >= 1 && (t.spinHeat = (t.spinHeat ?? 0) + (dt * 100) / SPIN.heatTime) >= 100) { t.spinHeat = 0; t.vent = SPIN.vent; }
        } else { t.spin = Math.max(0, (t.spin ?? 0) - dt * SPIN.down); t.spinHeat = Math.max(0, (t.spinHeat ?? 0) - dt * 50); }
        fireRate = (rate * spinMul(t.spin ?? 0)) / SPIN_AVG;
        if (t.recipe.delivery === 'cannon') fireRate = rate; // so slow a gun winds and vents between two shots: only the average counts
        else if ((t.vent ?? 0) > 0) t.cooldown = Math.max(t.cooldown, t.vent ?? 0);
      }
      t.cooldown -= tick;
      // a Siege Orb never becomes a quick gun: what is left over goes into the shot
      let owed = 1;
      if (t.recipe.delivery === 'cannon') {
        if (fireRate * pace > SIEGE.fastest) { owed = (fireRate * pace) / SIEGE.fastest; fireRate = SIEGE.fastest / pace; }
        if (this.time - (t.lastShot ?? -9) < 1 / SIEGE.fastest - dt / 2) t.cooldown = Math.max(t.cooldown, 1e-3);
      }
      const rig = MUZZLE[t.recipe.delivery];
      if (rig && !s.path.sweep) this.trackAim(t, rig, dt, range); // visual traverse between shots; never gates a shot
      if (t.cooldown > 0 && !(s.path.hoard && t.shells)) continue;
      // Refraction Circuits: a routed tower fires into its Prism whenever the circuit has a target
      if (t.link !== undefined && t.link >= 0 && t.recipe.delivery !== 'mine' && this.fireRouted(t, rig ?? null, Math.min(rate, t.recipe.delivery === 'cannon' ? SIEGE.fastest : rate), dt, owed)) continue;
      let target = -1;
      if (s.path.hoard && rig) { // The Big One: no shell leaves before they are held fast, or before there is room for no more
        if (t.cooldown <= 0 && (t.shells ?? 0) < s.path.hoard) { t.shells = (t.shells ?? 0) + 1; t.cooldown = Math.max(t.cooldown, -dt * pace) + 1 / fireRate; }
        if (!t.shells || t.shells < HOARD.least || ((Math.round(this.time * 30) + t.id) & 3) !== 0) continue;
        target = this.snared(t, range); const fast = target >= 0; if (target < 0 && t.shells >= s.path.hoard) target = this.pickTarget(t, range);
        if (target < 0) continue;
        this.nearAt(this.eX[target], this.eY[target], this.eZ[target], HOARD.near);
        const harder = fast ? HOARD.stuck : HOARD.harder, near = this.takeQuery(), n = t.shells; t.shells = 0; this.salvo = 1; this.events.push({ t: 'hoard', towerId: t.id, n });
        for (let k = 0; k < n; k++) { const at = near.length ? near[((k * near.length) / n) | 0] : target; if (!this.eAlive[at]) continue; this.aimFire(t, rig, at, 0); this.volley(t, this.mzp.x, this.mzp.y, this.mzp.z, at, 0, harder * owed); }
        this.dropQuery(); this.shotFired(t, 0, this.mzp); t.lastShot = this.time; t.shotCounter += n; t.vast = n * harder; t.vastT = this.time + 3; // what it saved counts as many shots, not as one
        continue;
      }
      if (t.recipe.delivery === 'mine') {
        // mines go on the road regardless of targets, but only while enemies are around
        const lead = this.pickTarget(t, range), most = s.path.field;
        if (most && this.minesOf(t) >= most) continue;
        if (lead < 0 && !most) continue;
        // the launcher turns to the drop spot (same spot the switch below seeds); render/aim only
        if (lead >= 0) t.aimYaw = Math.atan2(this.eX[lead] + this.eVx[lead] * 1.2 - t.x, this.eZ[lead] + this.eVz[lead] * 1.2 - t.z);
      } else {
        target = this.pickTarget(t, range);
        if (target < 0) continue;
        const dx = this.eX[target] - t.x, dz = this.eZ[target] - t.z;
        // the kennel never turns: its door keeps facing the road (faceRoad at placement)
        // Spin-Up spray: pick the round's own foe first, so the barrels swing to where it goes
        if (s.path.sweep) { target = this.sweepTarget(t, range); if (target < 0) { this.blank(t, rig!, fireRate, dt * pace); continue; } }
        else if (s.path.pit) { const m = this.pitted(t, range); if (m >= 0) target = m; }
        else if (s.spray > 0 && (t.recipe.delivery === 'bolt' || t.recipe.delivery === 'cannon')) target = this.sprayTarget(target, s.spray);
        if (rig) this.aimFire(t, rig, target, 0); // snaps to the firing solution, barrel tip in this.mzp
        else if (t.recipe.delivery !== 'summon') {
          t.aimYaw = Math.atan2(dx, dz);
          t.aimPitch = Math.atan2(this.hitY(target) - my, hypot2(dx, dz));
        }
      }
      if (t.murkT === this.time) fireRate *= VERB.murkRate;
      t.cooldown = Math.max(t.cooldown, -dt * pace) + 1 / fireRate; // carry the frame overshoot: fire rate no longer snaps to whole frames
      // one shot a tick at most: a gun faster than that puts the shots it owes into the one it fires
      this.salvo = Math.max(1, fireRate * dt * pace) * owed;
      this.shotFired(t, 0, rig ? this.mzp : undefined);
      t.lastShot = this.time;
      t.shotCounter++;
      const vortex = s.vortexEvery > 0 && t.shotCounter % s.vortexEvery === 0;
      if (s.stick > 0) { t.stray = HARPOON.stray * s.damage; if (target >= 0) t.prey = [this.eSerial[target], ...(t.prey ?? [])].slice(0, 6); t.marks = 1; }
      this.cataclysm(t, target, s.damage);
      const mates = s.own > 0 ? this.mates(t, target >= 0 ? target : this.pickTarget(t, range), range) : NO_HITS, shots = s.projectiles - s.own + mates.length; // Volley: its shots come first, then those of the paths
      switch (t.recipe.delivery) {
        case 'bolt': case 'cannon': case 'harpoon':
          if (vortex) { this.singularity(this.eX[target], this.hitY(target), this.eZ[target], 5.5, 3, s.damage * (s.stick ? 0.08 : 0.35), t.id); break; }
          // shots leave the barrel tip; a Mitosis twin leaves the twin barrel beside it
          this.insideBarrel(target);
          if (s.rail > 0 || s.hitscan) this.railShot(t, target, mates);
          else this.volley(t, this.mzp.x, this.mzp.y, this.mzp.z, target, 0, 1, mates);
          if (s.duplicate && this.rnd() < twin() * s.duplicate) {
            const tw = muzzlePose(rig!, t.level, t.recipe.mods, t.x, t.y, t.z, t.aimYaw, t.aimPitch, this.mzp, rig!.twinX * (t.shotCounter & 1 ? 1 : -1));
            this.insideBarrel(target);
            if (s.rail > 0 || s.hitscan) this.railShot(t, target, mates); else this.volley(t, tw.x, tw.y, tw.z, target, 0, 1, mates);
          }
          break;
        case 'arc': {
          // Mitosis: a chance of one more zap
          const firsts = shots + (s.duplicate && this.rnd() < twin() * s.duplicate ? 1 : 0);
          this.near(t.x, t.z, range);
          const pool = this.inSight(t).slice(0, 40);
          for (let k = 0; k < firsts; k++) {
            const tgt = k === 0 ? target : mates[k - 1] ?? pool[(this.rnd() * pool.length) | 0];
            if (tgt === undefined || tgt < 0) continue;
            this.events.push({ t: 'arc', x0: this.mzp.x, y0: this.mzp.y, z0: this.mzp.z, x1: this.eX[tgt], y1: this.hitY(tgt), z1: this.eZ[tgt], element: t.recipe.element, hop: 0 });
            const crit = this.rnd() < s.crit + (s.eliteCrit > 0 && this.isElite(tgt) ? s.eliteCrit : 0);
            const zx = this.eX[tgt], zy = this.hitY(tgt), zz = this.eZ[tgt];
            this.zapHit(t, tgt, s.damage * (k ? s.beside : 1) * (crit ? s.critMult : 1), mx, my, mz, crit, t.recipe.element, s.chain);
            // Detonator and Residue work on zaps as they do on zaps bent through a lens (relayZap)
            if (s.aoe > 0) this.explode(zx, zy, zz, s.aoe, s.damage * (k ? s.beside : 1) * ZAP_BLAST * (crit ? s.critMult : 1), t.recipe.element, t.id, 1, s.knockback, crit);
            if (s.lingering > 0) this.addField(fieldKindFor(t.recipe.element), t.recipe.element, zx, Math.max(floorAt(this.map, zx, zz, zy), zy - 1), zz, 2.8, s.lingering, t.id);
            // zaps roll On Hit / On Crit like shots do, behind a per-tower cooldown so chain storms stay bounded
            const w = s.trigger.when;
            if ((w === 'hit' && this.rnd() < s.trigger.chance) || (w === 'crit' && crit)) {
              if (this.time >= (this.arcTrigReady.get(t.id) ?? 0)) {
                this.arcTrigReady.set(t.id, this.time + Math.max(0.15, s.trigger.cd));
                this.fireTrigger(t, this.eX[tgt], this.hitY(tgt), this.eZ[tgt], 0, tgt);
              }
            }
            if (vortex) this.singularity(this.eX[tgt], this.hitY(tgt), this.eZ[tgt], 5.5, 3, s.damage * 0.35, t.id);
          }
          break;
        }
        case 'mine': {
          // drop glyph-mines in the path of the lead enemies (falls back to a random road spot)
          const lead = this.pickTarget(t, range);
          let bx: number, bz: number, by: number;
          if (s.path.field && (t.shotCounter & 1 || lead < 0)) { // Minefield: every other one goes where the road is still bare
            const sp = this.bareRoad(t, range); if (!sp) break; bx = sp.x; bz = sp.z; by = sp.y + 1;
          } else if (lead >= 0) { by = this.eY[lead] + 1; bx = this.eX[lead] + this.eVx[lead] * 1.2; bz = this.eZ[lead] + this.eVz[lead] * 1.2; }
          else {
            const sp = this.roadSamples[(this.rnd() * this.roadSamples.length) | 0];
            if ((sp.x - t.x) ** 2 + (sp.z - t.z) ** 2 > range * range) break;
            bx = sp.x; bz = sp.z; by = sp.y + 1;
          }
          const lip = emitterWorld(t, this.tmpE);
          if (s.path.crawl) { bx = t.x + Math.sin(t.aimYaw) * 2; bz = t.z + Math.cos(t.aimYaw) * 2; by = t.y + 1; }
          for (let m = 0; m < shots; m++) {
            const j = m ? mates[m - 1] : undefined; // Volley: in front of another enemy
            const x = j !== undefined && !s.path.crawl ? this.eX[j] + this.eVx[j] * 1.2 : bx + (m ? (this.rnd() - 0.5) * 5 : 0), z = j !== undefined && !s.path.crawl ? this.eZ[j] + this.eVz[j] * 1.2 : bz + (m ? (this.rnd() - 0.5) * 5 : 0);
            const q = this.newProj(t, x, floorAt(this.map, x, z, j !== undefined ? this.eY[j] + 1 : by) + 0.15, z, 0, 0, 0, 0);
            q.kind = 'mine'; q.life = s.path.field ? FIELD40.life : 30; q.speed0 = 0; if (m) q.damage *= s.beside;
            if (s.path.crawl) { const i = this.pickTarget(t, range, 'crowd'); if (i >= 0) { q.hunt = i; q.huntS = this.eSerial[i]; } }
            q.sx = lip.x; q.sy = lip.y; q.sz = lip.z; // render-only: the lob starts at the launcher lip
          }
          break;
        }
        case 'summon': {
          // familiars step out of the kennel door (muzzles-area.ts) in a small fan, then hunt
          const door = emitterWorld(t, this.tmpE);
          for (let k = 0; k < shots * (RUNES.twins && this.relics.twinSouls ? 2 : 1); k++) { // Twin Souls on trial: each with a twin
            if (this.familiarCount >= MAX_FAMILIARS) break;
            const a = t.aimYaw + (this.rnd() - 0.5) * 2 * SUMMON_EXIT_FAN;
            const sp = Math.min(s.speed, SUMMON_EXIT_SPEED);
            const p = this.newProj(t, door.x, t.y + 1.2, door.z, Math.sin(a) * sp, 0, Math.cos(a) * sp, 0);
            p.sx = door.x; p.sy = door.y; p.sz = door.z;
            p.kind = 'familiar'; p.life = s.path.guard ? GUARD.life : 14; p.pierce = (s.beside < 1 ? LONG_BITES : FAMILIAR.bites) - 1 + s.pierce + s.bounce; p.returns = false; p.homing = 8; p.target = k ? mates[k - 1] ?? target : target;
            if (k) p.damage *= s.beside;
            this.familiarCount++;
          }
          break;
        }
        case 'meteor': {
          const radius = s.aoe;
          for (let k = 0; k < shots; k++) {
            const own = k > 0 && k <= mates.length, tgt = k === 0 ? target : own ? mates[k - 1] : this.pickTarget(t, range, 'strong');
            if (tgt < 0) continue;
            const lead = this.eAir[tgt] ? 0 : SLAM.fall - 0.9; // it falls longer than other meteors, and is aimed ahead by that much
            const x = this.eX[tgt] + this.eVx[tgt] * lead + (k && !own ? (this.rnd() - 0.5) * 8 : 0), z = this.eZ[tgt] + this.eVz[tgt] * lead + (k && !own ? (this.rnd() - 0.5) * 8 : 0);
            if (k === 0) t.aimYaw = Math.atan2(x - t.x, z - t.z);
            if (s.path.row) { // Starfall
              const { p: road, s: at } = this.roadBy(x, this.eY[tgt], z), n = s.path.row, Q = { x: 0, z: 0, tx: 0, tz: 0 };
              for (let q = 0; q < n; q++) { pathPoint(road, clamp(at + (q / (n - 1) - 0.5) * ROW.road, 0, road.length - 1), Q); this.meteor(t, Q.x, Q.z, radius * ROW.wide, s.damage * ROW.share * (k ? s.beside : 1), 0, vortex && q === 0, q * ROW.gap); }
              t.vast = n * ROW.share; t.vastT = this.time + 5;
              continue;
            }
            if (s.path.again && k === 0) { const a = this.anvilOf(t, x, z, radius, range); this.meteor(t, a.x, a.z, radius * (1 + AGAIN.wide * (a.n - 1)), s.damage * a.n, 0, vortex); t.vast = a.n; t.vastT = this.time + 5; continue; }
            this.meteor(t, x, z, radius, s.damage * (k ? s.beside : 1), 0, vortex);
          }
          break;
        }
      }
    }
  }

  // =====================================================================
  // Refraction Circuits (src/sim/refraction.ts, docs/design/new-dimension.md): Prism Lenses bend the
  // shots of towers routed into them. Only routed shots ever look at a lens (O(1) per shot).
  // =====================================================================
  /** compiled lens per Prism tower id (recompile fills it) */
  private lensCache = new Map<number, Lens>();
  private routeLenses: Tower[] = [];
  private routeRes = { first: null as unknown as Tower, last: null as unknown as Tower, target: -1, lenses: this.routeLenses };

  lensFor(t: Tower): Lens {
    let L = this.lensCache.get(t.id);
    if (!L) { L = lensOf(t.recipe, t.level, this.laws.includes('lenslaw')); this.lensCache.set(t.id, L); }
    return L;
  }
  /** the crystal a routed shot flies into */
  lensPoint(L: Tower) { return { x: L.x, y: L.y + PRISM_LENS_Y, z: L.z }; }
  private liveLens(id: number | undefined): Tower | null {
    if (id === undefined || id < 0) return null;
    const L = this.towerById(id);
    return L && L.recipe.delivery === 'prism' && !(L.disabled > 0) ? L : null;
  }

  private sees(L: Tower) { const i = L.lensTarget ?? -1; return i >= 0 && this.eAlive[i] === 1; }
  /** the lens after `L` for a shot in flight, or null when `L` should fire because nothing further along sees a foe */
  private passOn(L: Tower, passed: number): Tower | null {
    const next = passed < MAX_LENSES ? this.liveLens(L.link) : null;
    if (!next || !this.sees(L)) return next;
    let N: Tower | null = next;
    for (let k = passed; N && k < MAX_LENSES; k++) { if (this.sees(N)) return next; N = this.liveLens(N.link); }
    return null;
  }
  /** The route a tower fires along: its lenses in order and the last lens's target; null if the circuit has no target. */
  routeOf(t: Tower) {
    const first = this.liveLens(t.link);
    if (!first) { if (t.link !== undefined && t.link >= 0 && !this.towerById(t.link)) t.link = -1; return null; }
    const ls = this.routeLenses;
    ls.length = 0; ls.push(first);
    let L = first;
    while (ls.length < MAX_LENSES) {
      const N = this.liveLens(L.link);
      if (!N || ls.includes(N) || N === t) break;
      ls.push(N); L = N;
    }
    // the furthest lens that sees a foe fires, so a chain covers every kill zone along it
    while (!this.sees(L)) { ls.pop(); if (!ls.length) return null; L = ls[ls.length - 1]; }
    const tg = L.lensTarget ?? -1;
    const R = this.routeRes;
    R.first = first; R.last = L; R.target = tg;
    return R;
  }

  /** lenses on the longest chain that ends in `t` (counting `t` itself when it is a Prism) */
  private lensesInto(t: Tower, guard = 0): number {
    let up = 0;
    if (guard <= MAX_LENSES) for (const o of this.towers) if (o.link === t.id && o.recipe.delivery === 'prism') up = Math.max(up, this.lensesInto(o, guard + 1));
    return up + (t.recipe.delivery === 'prism' ? 1 : 0);
  }

  /** Why `src` cannot be routed into `lens` (null: it can). Pure rule check: the UI turns the reason into words. */
  routeBlock(src: Tower, lens: Tower): RouteBlock | null {
    if (!isRoutable(src.recipe.delivery)) return 'source';
    if (src === lens) return 'self';
    if (lens.recipe.delivery !== 'prism') return 'target';
    // walking downstream from the lens must never come back to src (routes form a forest)
    let depth = 1;
    for (let L: Tower | undefined = lens; L && L.link !== undefined && L.link >= 0 && depth <= MAX_LENSES + 1; depth++) {
      if (L.link === src.id) return 'loop';
      L = this.towerById(L.link);
      if (!L || L.recipe.delivery !== 'prism') break;
    }
    if (depth + this.lensesInto(src) > MAX_LENSES) return 'depth';
    if (!lens.stats.path.afar && (lens.x - src.x) ** 2 + (lens.z - src.z) ** 2 > this.effectiveRange(src) ** 2) return 'range';
    return null;
  }
  canRoute(src: Tower, lens: Tower): boolean { return this.routeBlock(src, lens) === null; }

  /** Route a tower into a Prism (lensId), or back to direct fire (-1). Returns false if the route is not allowed. */
  route(srcId: number, lensId: number): boolean {
    const src = this.towerById(srcId);
    if (!src) return false;
    if (lensId < 0) { src.link = -1; this.recompileAll(); return true; } // (Choir counts who feeds a lens)
    const lens = this.towerById(lensId);
    if (!lens || !this.canRoute(src, lens)) return false;
    src.link = lensId;
    this.recompileAll();
    return true;
  }

  /** Drop routes a sale, graft or reforge made impossible (the lens is gone, or an end changed its delivery). */
  pruneRoutes() {
    for (const t of this.towers) {
      if (t.link === undefined || t.link < 0) continue;
      const L = this.towerById(t.link);
      if (!L || L.recipe.delivery !== 'prism' || !isRoutable(t.recipe.delivery)) t.link = -1;
    }
  }

  /**
   * Placement defaults: a new gun routes into the nearest Prism in range; a new Prism adopts the unrouted guns in
   * range. Returns the pairs [source, lens] it would make, so the build ghost can show them before the click.
   */
  autoRoutes(t: Tower): [Tower, Tower][] {
    const usual = (a: Tower, b: Tower) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2 <= this.effectiveRange(a) ** 2; // a Long Focus takes shots from anywhere, but only when the player says so
    const railed = (o: Tower) => o.recipe.mods.includes('rail') || !!o.stats.path.sweep; // a bent slug loses its piercing line, and a Prism ends a Sweep: route them by hand only
    if (t.recipe.delivery === 'prism') return this.towers.filter((o) => o !== t && !railed(o) && o.recipe.delivery !== 'prism' && !(o.link !== undefined && o.link >= 0) && usual(o, t) && this.canRoute(o, t)).map((o) => [o, t]);
    if (!isRoutable(t.recipe.delivery) || railed(t)) return [];
    let best: Tower | null = null, bd = Infinity;
    for (const o of this.towers) {
      if (o === t || o.recipe.delivery !== 'prism' || !usual(t, o) || !this.canRoute(t, o)) continue;
      const d = (o.x - t.x) ** 2 + (o.z - t.z) ** 2;
      if (d < bd) { bd = d; best = o; }
    }
    return best ? [[t, best]] : [];
  }
  autoRoute(t: Tower) { for (const [a, b] of this.autoRoutes(t)) a.link = b.id; }

  /** a Prism picks the target its routed shots leave for (its own targeting mode, its own range) */
  private updateLens(t: Tower, dt: number, range: number) {
    t.timer -= dt;
    let i = t.lensTarget ?? -1;
    if (i >= 0 && (!this.eAlive[i] || this.eBuried[i] || (this.eX[i] - t.x) ** 2 + (this.eZ[i] - t.z) ** 2 > range * range || !this.canHit(t, i))) i = -1;
    if (i < 0 || t.timer <= 0) { t.timer = 0.2; i = this.pickTarget(t, range); }
    t.lensTarget = i;
    // Afterimage: with nothing to shoot at the crystal charges, and the next shots each leave with an echo
    if (t.stats.path.store) { if (i < 0) t.charge = Math.min(t.stats.path.store, (t.charge ?? 0) + STORE.fast * dt); }
    else if (t.specs?.includes('afterimage') && i < 0) t.charge = Math.min(20, (t.charge ?? 0) + 2 * dt);
    if (i >= 0) t.aimYaw = turnToward(t.aimYaw, Math.atan2(this.eX[i] - t.x, this.eZ[i] - t.z), 6 * dt);
  }

  /** velocity for a shot at (p.x,p.y,p.z) to reach the point: straight at `speed`, or a lob that lands on it */
  private launchAt(p: Proj, x: number, y: number, z: number, speed: number) {
    const dx = x - p.x, dy = y - p.y, dz = z - p.z, dh = hypot2(dx, dz);
    if (p.lobbed) {
      const T = this.lobTime(dh, Math.max(8, speed), dy);
      p.vx = dx / T; p.vz = dz / T; p.vy = (dy + 0.5 * GRAVITY * T * T) / T;
      p.life = p.age + T + 2;
    } else {
      const d = hypot3(dx, dy, dz) || 1, sp = Math.max(8, speed);
      p.vx = (dx / d) * sp; p.vy = (dy / d) * sp; p.vz = (dz / d) * sp;
      p.life = p.age + d / sp + 1;
    }
    p.speed0 = hypot3(p.vx, p.vy, p.vz);
  }

  /** Fire a routed gun (bolt, orb or zap) into its first lens. False when the circuit has no target. */
  private fireRouted(t: Tower, rig: MuzzleSpec | null, rate: number, dt: number, owed = 1): boolean {
    const R = this.routeOf(t);
    if (!R) return false;
    this.salvo = owed;
    const s = t.stats, L = this.lensPoint(R.first);
    const yaw = Math.atan2(L.x - t.x, L.z - t.z);
    let tip: { x: number; y: number; z: number; dx: number; dy: number; dz: number } | undefined;
    if (rig) {
      const p = this.mzp;
      muzzlePose(rig, t.level, t.recipe.mods, t.x, t.y, t.z, yaw, t.aimPitch, p);
      const pitch = s.lobbed ? 0.9 : pitchToward(rig, t.level, t.recipe.mods, Math.max(0.5, hypot2(L.x - p.px, L.z - p.pz)), L.y - p.py);
      muzzlePose(rig, t.level, t.recipe.mods, t.x, t.y, t.z, yaw, pitch, p);
      t.aimYaw = yaw; t.aimPitch = clampPitch(rig, pitch); t.muzzleY = p.y - t.y; t.aimTarget = -1;
      tip = p;
    } else t.aimYaw = yaw;
    t.cooldown = Math.max(t.cooldown, -dt) + 1 / rate;
    this.shotFired(t, 0, tip);
    t.shotCounter++;
    const ox = tip ? tip.x : t.x, oy = tip ? tip.y : t.y + t.muzzleY, oz = tip ? tip.z : t.z;
    if (t.recipe.delivery === 'arc') this.relayZap(t, R, ox, oy, oz);
    else {
      const own = this.mates(R.last, R.target, this.effectiveRange(R.last), s.own).length, n = s.projectiles - s.own + own + (s.duplicate && this.rnd() < twin() * s.duplicate ? 1 : 0);
      for (let k = 0; k < n; k++) {
        const p = this.newProj(t, ox, oy, oz, 0, 0, 0, 0);
        p.mate = k > 0 && k <= own; if (k) p.damage *= s.beside;
        p.route = R.first.id;
        if (s.stick) p.homing = 6; // a bent harpoon still goes for one enemy (updateProjectiles, refract)
        this.launchAt(p, L.x + (k ? (this.rnd() - 0.5) * 0.6 : 0), L.y, L.z + (k ? (this.rnd() - 0.5) * 0.6 : 0), s.speed);
      }
    }
    // shot-count parts land on the circuit's target
    const tg = R.target;
    if (s.vortexEvery > 0 && t.shotCounter % s.vortexEvery === 0) this.singularity(this.eX[tg], this.hitY(tg), this.eZ[tg], 5.5, 3, s.damage * 0.35, t.id);
    this.cataclysm(t, tg, s.damage);
    return true;
  }

  /** Move a routed shot toward its lens; refract on arrival. True: the shot was handled this tick. */
  private flyRoute(p: Proj, t: Tower, dt: number): boolean {
    const L = this.liveLens(p.route);
    if (!L) { p.route = -1; return false; } // the lens fell: the shot flies on as a plain shot
    const lx = L.x, ly = L.y + PRISM_LENS_Y, lz = L.z;
    const bx = lx - p.x, by = ly - p.y, bz = lz - p.z;
    if (p.lobbed) p.vy -= GRAVITY * dt;
    else {
      const d = hypot3(bx, by, bz) || 1, sp = Math.max(8, hypot3(p.vx, p.vy, p.vz));
      p.vx = (bx / d) * sp; p.vy = (by / d) * sp; p.vz = (bz / d) * sp;
    }
    const step = hypot3(p.vx, p.vy, p.vz) * dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    const ax = lx - p.x, ay = ly - p.y, az = lz - p.z;
    const passed = ax * bx + ay * by + az * bz <= 0; // crossed the lens this tick
    if (passed || hypot3(ax, ay, az) <= Math.max(0.8, step * 0.5)) {
      if (L.stats.path.sing && !this.joins(p, t, L)) return true;
      this.refract(p, t, L);
    }
    return true;
  }

  /** Choir: the first shot waits in the crystal, those that come meanwhile become part of it. True: it leaves now */
  private joins(p: Proj, t: Tower, L: Tower): boolean {
    let c = this.chords.get(L.id);
    if (!c || !c.p.active || c.p.route !== L.id || this.time > c.until + 1) { c = { p, n: 1, sum: p.damage, until: this.time + CHORD.secs, vx: p.vx, vy: p.vy, vz: p.vz }; this.chords.set(L.id, c); }
    if (c.p !== p) {
      c.n++; c.sum += p.damage; const q = c.p; q.aoe = Math.max(q.aoe, p.aoe); q.pierce = Math.max(q.pierce, p.pierce); q.chain = Math.max(q.chain, p.chain); q.homing = Math.max(q.homing, p.homing); q.seen |= p.seen; q.worn |= p.worn;
      this.killProj(p); return false;
    }
    if (this.time < c.until) { const s = this.lensPoint(L); p.x = p.px = s.x; p.y = p.py = s.y; p.z = p.pz = s.z; p.vx = c.vx; p.vy = c.vy; p.vz = c.vz; p.life = Math.max(p.life, p.age + 1); return false; }
    const k = Math.min(CHORD.most, 1 + CHORD.each * (c.n - 1)); this.chords.delete(L.id);
    if (c.n > 1) { t.vast = Math.max(t.vastT! > this.time ? t.vast ?? 1 : 1, k); t.vastT = this.time + 2; p.size *= Math.min(3, 1 + 0.15 * (c.n - 1)); }
    p.damage = c.sum * k; return true;
  }
  private chords = new Map<number, { p: Proj; n: number; sum: number; until: number; vx: number; vy: number; vz: number }>();
  /** a pooled copy of a refracted shot (lens Fracture / Volley / Mitosis) */
  private cloneShot(t: Tower, p: Proj): Proj {
    const c = this.newProj(t, p.x, p.y, p.z, p.vx, p.vy, p.vz, p.gen);
    c.element = p.element; c.element2 = p.element2; c.damage = p.damage; c.aoe = p.aoe; c.size = p.size; c.knock = p.knock;
    c.pierce = p.pierce; c.bounce = p.bounce; c.chain = p.chain; c.split = p.split; c.splitDepth = p.splitDepth;
    c.accel = p.accel; c.homing = p.homing; c.growing = p.growing; c.lingering = p.lingering; c.returns = p.returns;
    c.lobbed = p.lobbed; c.crit = p.crit; c.critMult = p.critMult; c.kind = p.kind; c.style = p.style; c.lensN = p.lensN; c.lensBy = p.lensBy; c.lensMul = p.lensMul; c.dupe = p.dupe;
    c.bleed = p.bleed; c.curse = p.curse; c.catalyst = p.catalyst; c.seen = p.seen; c.worn = p.worn;
    c.speed0 = p.speed0; c.age = p.age; c.all = p.all;
    return c;
  }

  /** a shot reaches lens L: take its element, Focus and modifiers, then leave for the next lens or the lens's target */
  private refract(p: Proj, t: Tower, L: Tower) {
    const lens = this.lensFor(L);
    const lp = this.lensPoint(L);
    const from = p.element;
    p.x = lp.x; p.y = lp.y; p.z = lp.z;
    const B = this.bent(t, L, p.lensN, true), more = B.more; p.damage *= B.mul; if (lens.all) p.all = (p.all ?? 0) | lens.all;
    p.lensMul *= applyLens(p, lens) * lensCopies(lens) * B.mul;
    if (p.all) p.element2 = undefined; // whiten sees to it
    p.lensBy = p.lensBy * 4096 + this.led.row(L.id);
    p.lensN++; p.hitN = 0;
    p.style = (p.style ?? 0) | (p.pierce > 0 ? PSTYLE.PIERCE : 0) | (p.homing > 0 ? PSTYLE.HOMING : 0) | (p.bounce > 0 ? PSTYLE.BOUNCE : 0) | (lens.explosive ? PSTYLE.EXPLOSIVE : 0) | (lens.giant ? PSTYLE.GIANT : 0);
    const ev: Extract<FxEvent, { t: 'refract' }> = { t: 'refract', towerId: L.id, x: lp.x, y: lp.y, z: lp.z, element: p.element, from, ix: p.vx, iy: p.vy, iz: p.vz, ox: 0, oy: 0, oz: 0 };
    this.events.push(ev);
    L.refracts = (L.refracts ?? 0) + 1; L.firing = 1;
    this.stats.refractions++;
    L.xp += LENS_XP;
    this.checkLevel(L);
    const speed = Math.max(p.lobbed ? t.stats.speed : p.speed0, 10) * lens.speedMul;
    const next = this.passOn(L, p.lensN);
    // fan out: Fracture / Volley in the lens make copies at FAN_SHARE, Mitosis a full-strength twin
    const shots = this.fanBuf; shots.length = 0; shots.push(p);
    if (lens.fan > 1) { p.damage *= FAN_SHARE; for (let k = 1; k < lens.fan; k++) shots.push(this.cloneShot(t, p)); }
    if (lens.twin > 0 && this.rnd() < lens.twin) shots.push(this.cloneShot(t, p));
    const second = shots.length; for (let k = 0; k < more; k++) shots.push(this.cloneShot(t, p));
    if (!L.stats.path.store && (L.charge ?? 0) >= 1) { L.charge = (L.charge ?? 0) - 1; shots.push(this.cloneShot(t, p)); }
    let pool: number[] | null = null; const took = this.took; took.length = 0;
    for (let k = 0; k < shots.length; k++) {
      const q = shots[k];
      if (!q.active) continue;
      const own = k >= second && k < second + more; // a path's copy: for another enemy, or not at all
      if (next) { q.route = next.id; const np = this.lensPoint(next); this.launchAt(q, np.x, np.y, np.z, speed); continue; }
      q.route = -1;
      let tg = t.stats.stick ? this.pickTarget(L, this.effectiveRange(L), 'strong') : L.lensTarget ?? -1;
      const low = GROUND_ONLY.has(t.recipe.delivery);
      if (tg < 0 || !this.eAlive[tg] || (low && this.aloft(tg))) tg = this.pickTarget(L, this.effectiveRange(L), L.targetMode, low);
      if (k > 0 || q.mate) {
        // copies spread over the crowd around the lens's target
        if (!pool) { this.near(L.x, L.z, this.effectiveRange(L)); pool = this.inSight(L).filter((i) => !low || !this.aloft(i)).slice(0, 48); }
        if (own) { const free = pool.filter((i) => !took.includes(i)); if (!free.length) { this.killProj(q); continue; } tg = free[(this.rnd() * free.length) | 0]; }
        else if (pool.length > 1) tg = pool[(this.rnd() * pool.length) | 0];
      }
      took.push(tg);
      if (tg < 0) { this.launchAt(q, lp.x + (lp.x - t.x), heightAt(this.map, lp.x + (lp.x - t.x), lp.z + (lp.z - t.z)), lp.z + (lp.z - t.z), speed); continue; }
      if (t.stats.stick > 0 && (!k || own)) { // the Prism aims for the gun: whom it picks is the harpoon's mark
        if (!k) { t.stray = HARPOON.stray * t.stats.damage; t.marks = 0; }
        const id = this.eSerial[tg]; t.prey = [id, ...(t.prey ?? []).filter((x) => x !== id)].slice(0, 6); t.marks = Math.min(6, (t.marks ?? 0) + 1);
      }
      const tx = this.eX[tg], tz = this.eZ[tg];
      const dh = hypot2(tx - lp.x, tz - lp.z);
      const tof = q.lobbed ? this.lobTime(dh, speed, this.hitY(tg) - lp.y) : dh / speed;
      const kk = q.lobbed ? 1 : 0.8;
      const ax = tx + this.eVx[tg] * tof * kk, az = tz + this.eVz[tg] * tof * kk;
      this.launchAt(q, ax, q.lobbed ? floorAt(this.map, ax, az, this.hitY(tg)) : this.hitY(tg), az, speed);
      q.life = q.age + (q.lobbed ? tof + 2 : (this.effectiveRange(L) * 1.6) / speed + 0.4);
      q.target = tg; q.ox = L.x; q.oz = L.z;
    }
    ev.ox = p.vx; ev.oy = p.vy; ev.oz = p.vz;
  }
  private fanBuf: Proj[] = []; private took: number[] = [];

  /** run a carrier through every lens of a route (zaps and beams: no flight), counting refractions on each lens */
  private throughLenses(R: NonNullable<ReturnType<World['routeOf']>>, el: ElementId, el2: ElementId | undefined, count: boolean, px: number, py: number, pz: number) {
    const c = carrier(el, 1, el2);
    let fan = 1, k = 0, by = 0, mul = 1, more = 0, all = 0; const from0 = this.sender;
    for (const L of R.lenses) {
      const N = R.lenses[++k];
      const lens = this.lensFor(L);
      const from = c.element;
      if (from0) { const B = this.bent(from0, L, k - 1, count); c.damage *= B.mul; mul *= B.mul; more += B.more; }
      if (lens.all) all |= lens.all;
      mul *= applyLens(c, lens) * lensCopies(lens); by = by * 4096 + this.led.row(L.id);
      if (lens.fan > 1) { fan *= lens.fan; c.damage *= FAN_SHARE; }
      if (count) {
        const lp = this.lensPoint(L);
        const out = N ? this.lensPoint(N) : { x: this.eX[R.target], y: this.hitY(R.target), z: this.eZ[R.target] };
        this.events.push({ t: 'refract', towerId: L.id, x: lp.x, y: lp.y, z: lp.z, element: c.element, from, ix: lp.x - px, iy: lp.y - py, iz: lp.z - pz, ox: out.x - lp.x, oy: out.y - lp.y, oz: out.z - lp.z });
        L.refracts = (L.refracts ?? 0) + 1; L.firing = 1; this.stats.refractions++; L.xp += LENS_XP; this.checkLevel(L);
        px = lp.x; py = lp.y; pz = lp.z;
      }
    }
    if (all) c.element2 = undefined;
    this.led.lens = by; this.led.lensShare = mul > 1 ? 1 - 1 / mul : 0; // the caller takes this back when its zap or beam has landed
    return { c, fan: Math.min(fan, 12), more, all };
  }
  /** whose zap or beam goes through the Prisms now */
  private sender: Tower | null = null;

  /** Tesla zap through a route: tower → lens → … → target(s), transformed by every lens */
  private relayZap(t: Tower, R: NonNullable<ReturnType<World['routeOf']>>, ox: number, oy: number, oz: number) {
    const s = t.stats;
    let px = ox, py = oy, pz = oz;
    for (const L of R.lenses) { const lp = this.lensPoint(L); this.events.push({ t: 'arc', x0: px, y0: py, z0: pz, x1: lp.x, y1: lp.y, z1: lp.z, element: t.recipe.element, hop: 0 }); px = lp.x; py = lp.y; pz = lp.z; }
    const last = R.last, tg0 = R.target;
    this.sender = t; const { c, fan, more, all } = this.throughLenses(R, t.recipe.element, t.recipe.element2, true, ox, oy, oz); this.sender = null;
    const n = Math.min(16, fan * (s.projectiles - s.own + this.mates(last, tg0, this.effectiveRange(last), s.own).length));
    this.lensAff = c.bleed || c.curse || c.catalyst ? c : null;
    this.near(last.x, last.z, this.effectiveRange(last));
    const pool = this.inSight(last).slice(0, 48), others = pool.filter((i) => i !== tg0), m = n + Math.min(more, others.length);
    for (let k = 0; k < m; k++) {
      const tg = k === 0 ? tg0 : k >= n ? others.splice((this.rnd() * others.length) | 0, 1)[0] : pool[(this.rnd() * pool.length) | 0];
      if (tg === undefined || tg < 0 || !this.eAlive[tg]) continue;
      const tx = this.eX[tg], ty = this.hitY(tg), tz = this.eZ[tg];
      this.events.push({ t: 'arc', x0: px, y0: py, z0: pz, x1: tx, y1: ty, z1: tz, element: all ? ELEMENTS_IN(all)[(t.shotCounter + k) % ones(all)] : c.element, hop: 0 });
      const crit = this.rnd() < s.crit;
      const dmg = s.damage * (k && k < n ? s.beside : 1) * c.damage * (crit ? s.critMult : 1);
      this.zapHit(t, tg, dmg, px, py, pz, crit, c.element, s.chain + c.chain);
      if (c.element2 && c.element2 !== t.recipe.element2 && this.eAlive[tg]) this.applyStatus(tg, c.element2, dmg * 0.5, this.led.row(t.id));
      if (all) this.whiten(all, c.element, c.element2, [tg], dmg, this.led.row(t.id));
      if (c.aoe > 0) this.explode(tx, ty, tz, c.aoe, dmg * ZAP_BLAST, c.element, t.id, 1, c.knock, crit);
      if (c.lingering > 0) this.addField(fieldKindFor(c.element), c.element, tx, Math.max(floorAt(this.map, tx, tz, ty), ty - 1), tz, 2.8, c.lingering, t.id);
      const w = s.trigger.when;
      if (((w === 'hit' && this.rnd() < s.trigger.chance) || (w === 'crit' && crit)) && this.time >= (this.arcTrigReady.get(t.id) ?? 0)) {
        this.arcTrigReady.set(t.id, this.time + Math.max(0.15, s.trigger.cd));
        this.fireTrigger(t, tx, ty, tz, 0, tg);
      }
    }
    this.lensAff = null; this.led.lens = 0;
  }

  /** a Focus Lens takes a new enemy: cold, so that a swarm never lets it build up; only from one ogre or heavier to the next some heat stays */
  private beamTurns(t: Tower, target: number) {
    t.beamTarget = target;
    t.beamRamp = target >= 0 && ENEMY_TYPES[this.eType[target]].mass >= BEAM_KEEP.mass ? Math.max(0, t.beamKept - (this.time - t.beamKeptAt) * BEAM_KEEP.cools) : 0;
  }
  private beamHeats(t: Tower, target: number, dt: number) {
    t.beamRamp = Math.min(beamRampCap(t.stats.accel) * (t.stats.path.weld ? 3 : 1), t.beamRamp + dt * (0.6 + t.stats.accel * 1.8) * (t.stats.path.cross ? 2 : 1));
    if (ENEMY_TYPES[this.eType[target]].mass >= BEAM_KEEP.mass) { t.beamKept = t.beamRamp; t.beamKeptAt = this.time; }
  }

  /** Focus Lens beam bent through a route: lens → prism → … → target; the last segment carries the circuit's element */
  private beamRouted(t: Tower, R: NonNullable<ReturnType<World['routeOf']>>, dt: number, dps: number, tick: boolean) {
    const s = t.stats, rig = MUZZLE.beam!, lp = this.mzp, mods = t.recipe.mods;
    const target = R.target;
    if (target !== t.beamTarget) this.beamTurns(t, target);
    this.beamHeats(t, target, dt);
    const ramp = 1 + t.beamRamp * (s.growing > 1 ? 1.5 : 1);
    const L0 = this.lensPoint(R.first);
    t.aimTarget = -1;
    t.aimYaw = turnToward(t.aimYaw, Math.atan2(L0.x - t.x, L0.z - t.z), 2 * rig.yawRate * dt);
    muzzlePose(rig, t.level, mods, t.x, t.y, t.z, t.aimYaw, t.aimPitch, lp);
    t.aimPitch = turnToward(t.aimPitch, clampPitch(rig, pitchToward(rig, t.level, mods, Math.max(0.5, hypot2(L0.x - lp.px, L0.z - lp.pz)), L0.y - lp.py)), 2 * rig.pitchRate * dt);
    muzzlePose(rig, t.level, mods, t.x, t.y, t.z, t.aimYaw, t.aimPitch, lp);
    t.muzzleY = lp.y - t.y;
    t.firing = 0.5;
    const w = s.size * (0.6 + Math.min(3, t.beamRamp) * 0.35);
    let px = lp.x, py = lp.y, pz = lp.z;
    this.sender = t; const { c, fan: fans, more, all } = this.throughLenses(R, t.recipe.element, t.recipe.element2, tick, px, py, pz), fan = fans + more; this.sender = null;
    if (s.ring > 0) { nearestComet(t, L0.x, L0.y, L0.z, lp); px = lp.x; py = lp.y; pz = lp.z; }
    let el = t.recipe.element;
    for (const L of R.lenses) {
      const q = this.lensPoint(L);
      this.beams.push({ x0: px, y0: py, z0: pz, x1: q.x, y1: q.y, z1: q.z, width: w * 0.8, element: el, intensity: 0.7, src: 0 });
      el = this.lensFor(L).element; px = q.x; py = q.y; pz = q.z;
    }
    const tx = this.eX[target], ty = this.hitY(target), tz = this.eZ[target];
    this.beams.push({ x0: px, y0: py, z0: pz, x1: tx, y1: ty, z1: tz, width: w * (c.size > 0.2 ? 1.6 : 1), element: all ? ELEMENTS_IN(all)[Math.floor(this.time * 12) % ones(all)] : c.element, intensity: 0.6 + Math.min(3, t.beamRamp) * 0.3, src: 0 });
    const d = dps * c.damage * ramp;
    this.hurt(target, d * dt, c.element, t.id, false, 0, true);
    if (fan > 1) {
      this.nearAt(tx, ty, tz, 8);
      const hits = this.takeQuery();
      let n = 0;
      for (const j of hits) {
        if (j === target || !this.eAlive[j]) continue;
        if (++n >= fan) break;
        this.beams.push({ x0: px, y0: py, z0: pz, x1: this.eX[j], y1: this.hitY(j), z1: this.eZ[j], width: w * 0.7, element: c.element, intensity: 0.6, src: 2 });
        this.hurt(j, (d / ramp) * dt, c.element, t.id, false, 1, true);
      }
      this.dropQuery();
    }
    if (tick) {
      if (this.eAlive[target]) { this.applyStatus(target, c.element, d * 0.25, this.led.row(t.id)); if (c.element2) this.applyStatus(target, c.element2, d * 0.12, this.led.row(t.id)); }
      if (all && this.eAlive[target]) this.whiten(all, c.element, c.element2, [target], d * 0.25, this.led.row(t.id));
      this.lensAff = c.bleed || c.curse || c.catalyst ? c : null;
      this.beamAfflict(target, t, d * 0.25);
      this.lensAff = null;
      if (c.aoe > 0) this.explode(tx, ty, tz, c.aoe * 0.6, (d / ramp) * 0.25, c.element, t.id, 1, c.knock * 0.3, false);
      if (s.chain + c.chain > 0) this.chainFrom(t, tx, ty, tz, target, s.chain + c.chain, (d / ramp) * 0.25 * 0.6, c.element, 0);
      if (c.lingering > 0 && this.rnd() < 0.3) this.addField(fieldKindFor(c.element), c.element, tx, ty - 1, tz, 2.5, c.lingering, t.id);
      if (s.trigger.when === 'hit' && this.rnd() < s.trigger.chance) this.fireTrigger(t, tx, ty, tz, 0, target);
      if (s.trigger.when === 'crit' && this.rnd() < s.crit) this.fireTrigger(t, tx, ty, tz, 0, target);
      this.beamShot(t, target, d * 0.25);
    }
    this.led.lens = 0;
  }

  /**
   * How far one tower's force goes. Its shots deal REACH times their own hit in full, over whatever they strike, pass,
   * jump to, splash, burn or call down; past that more spread still adds, but never in full, so parts that spread a shot
   * over a crowd do not multiply without end. Paths (`fed`, settle) lift the hit itself and are never thinned.
   */
  /** Plague Censer on trial: a dead enemy's own burst is not the tower's output, so the crowd limit does not count it; for the next hurt() only */
  private bursting = false;
  /** the only one the last blast caught, or -1 */
  private sole = -1;
  private spread(t: Tower, amount: number): number {
    const own = t.force ?? 0;
    if (own <= 0 || this.whole) return 1;
    t.dealt = (t.dealt ?? 0) + amount;
    return thinned(t.recipe.delivery, t.dealt / own); // hits' worth dealt lately, this one included
  }
  /** the last two towers that set an enemy on fire, and until when that counts: the hottest fire is the one that burns, but a Vulture cares who lit it */
  private lit = { a: new Uint16Array(MAX_ENEMIES), at: new Float32Array(MAX_ENEMIES), b: new Uint16Array(MAX_ENEMIES), bt: new Float32Array(MAX_ENEMIES) };
  private kindled(i: number, by: number) { const l = this.lit; if (l.a[i] !== by) { l.b[i] = l.a[i]; l.bt[i] = l.at[i]; l.a[i] = by; } l.at[i] = this.time + 3; }
  private litByOther(i: number, me: number) { const l = this.lit; return this.eBurn[i] > 0 && ((this.led.burnBy[i] !== me) || (l.a[i] !== me && l.at[i] > this.time) || (l.b[i] !== me && l.bt[i] > this.time)); }
  /** what a path adds to one hit: distance flown, ailments on the foe, the stream behind the shot */
  private atRock(i: number, by: number) { for (const r of this.rocks) if (r.towerId === by && r.left > ROCK.free && (this.eX[i] - r.x) ** 2 + (this.eZ[i] - r.z) ** 2 < 25) return true; return false; }
  /** the meteor of a Cataclysm Engine is falling: nothing else of the tower's adds to it, and a crowd weapon's does little to whoever is big */
  private bell = false;
  private tolled(t: Tower, i: number): number { return ENEMY_TYPES[this.eType[i]].mass >= 6 && !GIANT.single.includes(t.recipe.delivery) ? TOUGH : 1; }
  private fed(t: Tower, i: number): number {
    const s = t.stats;
    const more = (s.path.ambush && t.saved! > 0 && t.firing > 0 ? AMBUSH.harder : 1) * (s.path.alone && !GIANT.single.includes(t.recipe.delivery) && ENEMY_TYPES[this.eType[i]].mass < 6 ? (1 + GIANT.harder * giantStage(t.grown)) / (1 + GIANT.big * giantStage(t.grown)) : 1) * (s.path.guard && ENEMY_TYPES[this.eType[i]].mass < 6 ? GUARD.harder : 1) * (s.path.barbs ? 1 + (BARBS.each * this.harpoonsIn(i)) / s.stack : 1) * (s.path.vulture && (this.litByOther(i, this.led.row(t.id)) || (this.eFrozen[i] > 0 && this.led.iceBy[i] !== this.led.row(t.id))) ? VULTURE.harder : s.path.vulture ? VULTURE.else : 1) * (s.path.rock && this.rocks.length && this.eStun[i] > 0 && this.atRock(i, t.id) ? ROCK.harder : 1) * (s.path.pull ? Math.min(PULL.most, 1 + PULL.close * Math.max(0, 1 - hypot2(this.eX[i] - t.x, this.eZ[i] - t.z) / s.range)) : 1) * (s.path.winch && this.winched.has(this.eSerial[i]) ? WINCH.harder : 1) * (s.path.pit && this.eMire[i] > this.time && ENEMY_TYPES[this.eType[i]].mass < 6 ? PIT.harder : 1) * (s.far ? 1 + (s.far * hypot2(this.eX[i] - t.x, this.eZ[i] - t.z)) / s.stack : 1) * (s.ail ? 1 + (s.ail * this.afflictions(i)) / s.stack : 1) * (s.streak ? 1 + (s.streak * (t.stream ?? 0)) / s.stack : 1);
    // a weapon made for crowds gains little from its paths on whoever is big
    return (more > 1 && PATHS.on && ENEMY_TYPES[this.eType[i]].mass >= 6 && !GIANT.single.includes(t.recipe.delivery) ? 1 + (more - 1) * TOUGH : more) * this.extra;
  }
  private shotFired(t: Tower, gen: number, tip?: { x: number; y: number; z: number; dx: number; dy: number; dz: number }) {
    t.firing = 1;
    if (gen === 0) t.stream = (t.stream ?? 0) + this.salvo;
    if (gen === 0 && tip) {
      this.events.push({ t: 'muzzle', towerId: t.id, x: tip.x, y: tip.y, z: tip.z, element: t.recipe.element, delivery: t.recipe.delivery, dx: tip.dx, dy: tip.dy, dz: tip.dz, size: t.stats.size });
    } else if (gen === 0) {
      const o = MUZZLES[t.recipe.delivery] ? emitterWorld(t, this.tmpE) : { x: t.x, y: t.y + t.muzzleY, z: t.z };
      this.events.push({ t: 'muzzle', towerId: t.id, x: o.x, y: o.y, z: o.z, element: t.recipe.element, delivery: t.recipe.delivery });
    }
    if (t.overclock) {
      t.heat += (100 / 9) / Math.max(0.5, t.stats.rate * 2);
      if (t.heat >= 100) {
        t.heat = 0;
        t.disabled = 8; t.hush = 'heat';
        t.overclock = false;
        this.events.push({ t: 'overheat', towerId: t.id, x: t.x, y: t.y + t.muzzleY, z: t.z });
        this.explode(t.x, t.y + 2, t.z, 7, t.stats.damage * 8 + 200, t.recipe.element, t.id, 3, 6, false);
      }
    }
  }

  // =====================================================================
  // Turret aim (src/sim/muzzles.ts): visual traverse between shots, exact firing solution at the shot
  // =====================================================================
  /** Mortar flight time: a high, readable arc (about 50-56 degrees on the flat, never under 45 degrees downhill). */
  private lobTime(dist: number, speed: number, dy: number) { return Math.max(0.6 + dist / Math.max(4, speed), Math.sqrt(2 * Math.max(0, dist - dy) / GRAVITY)); }
  /** Lead point for a shot from (x, z): writes this.leadX/Z, returns the flight time. */
  private lead(t: Tower, x: number, y: number, z: number, target: number) {
    const s = t.stats;
    const tx = this.eX[target], tz = this.eZ[target];
    const dist = hypot2(tx - x, tz - z);
    // instant rounds (Rail Slug, Longshot Gatling) strike where the foe is now: aim there, not ahead of it
    const tof = s.lobbed ? this.lobTime(dist, s.speed, this.hitY(target) - y) : s.speed > 0 && s.rail <= 0 && !s.hitscan ? dist / s.speed : 0;
    const k = s.lobbed ? 1 : 0.8;
    this.leadX = tx + this.eVx[target] * tof * k; this.leadZ = tz + this.eVz[target] * tof * k;
    return tof;
  }
  private leadX = 0; private leadZ = 0;

  /** Turn toward the tracked target at the rig's rate; re-acquire (rarely) shortly before the next shot. */
  private trackAim(t: Tower, rig: MuzzleSpec, dt: number, range: number) {
    let i = t.aimTarget ?? -1;
    if (i >= 0 && (!this.eAlive[i] || this.eBuried[i] || this.unseen(i, t))) i = -1;
    // a Harpoon Gun shows whom it will strike well before it does, and follows when a tougher one walks into reach
    const slow = t.recipe.delivery === 'harpoon';
    if ((i < 0 || slow) && t.cooldown < (slow ? 1.8 : 0.6) && ((++this.aimScan + t.id) & (slow ? 7 : 3)) === 0) i = this.pickTarget(t, range);
    t.aimTarget = i;
    if (i < 0) return;
    const p = this.mzp;
    const dx = this.eX[i] - t.x, dz = this.eZ[i] - t.z, d = hypot2(dx, dz);
    t.aimYaw = turnToward(t.aimYaw, Math.atan2(dx, dz), rig.yawRate * dt);
    if (!rig.pitches) return;
    muzzlePose(rig, t.level, t.recipe.mods, t.x, t.y, t.z, t.aimYaw, t.aimPitch, p);
    let want: number;
    if (t.stats.lobbed) { const T = this.lobTime(d, t.stats.speed, this.hitY(i) - p.y); want = Math.atan2((floorAt(this.map, this.eX[i], this.eZ[i], this.hitY(i)) - p.y + 0.5 * GRAVITY * T * T) / T, d / T); }
    else want = pitchToward(rig, t.level, t.recipe.mods, Math.max(0.5, d - hypot2(p.px - t.x, p.pz - t.z)), this.hitY(i) - p.py);
    t.aimPitch = turnToward(t.aimPitch, clampPitch(rig, want), rig.pitchRate * dt);
    t.muzzleY = p.y - t.y;
  }

  /**
   * The firing solution from the barrel tip: yaw at the lead point, pitch along the line of fire (or the
   * mortar's launch angle). Independent of the traverse history, so aim never changes where shots land.
   * Leaves the tip pose in this.mzp. `lateral`: twin barrel / auxiliary emitter offset.
   */
  private aimFire(t: Tower, rig: MuzzleSpec, target: number, lateral: number) {
    const p = this.mzp, ty = this.hitY(target);
    let yaw = Math.atan2(this.eX[target] - t.x, this.eZ[target] - t.z), pitch = t.stats.lobbed ? 0.9 : 0;
    muzzlePose(rig, t.level, t.recipe.mods, t.x, t.y, t.z, yaw, pitch, p, lateral);
    for (let it = 0; it < 2; it++) {
      const T = this.lead(t, p.x, p.y, p.z, target);
      yaw = Math.atan2(this.leadX - t.x, this.leadZ - t.z);
      if (rig.pitches) {
        if (t.stats.lobbed) { const dd = hypot2(this.leadX - p.x, this.leadZ - p.z); pitch = Math.atan2((floorAt(this.map, this.leadX, this.leadZ, ty) - p.y + 0.5 * GRAVITY * T * T) / T, dd / T); } // same ground aim as volley()
        else pitch = pitchToward(rig, t.level, t.recipe.mods, Math.max(0.5, hypot2(this.leadX - p.px, this.leadZ - p.pz)), ty - p.py);
      }
      muzzlePose(rig, t.level, t.recipe.mods, t.x, t.y, t.z, yaw, pitch, p, lateral);
    }
    t.aimYaw = yaw; t.aimPitch = clampPitch(rig, pitch); t.aimTarget = target;
    t.muzzleY = p.y - t.y;
  }

  private volley(t: Tower, x: number, y: number, z: number, target: number, gen: number, dmgMul: number, mates: readonly number[] = NO_HITS, alone = false) {
    if (RUNES.seeker && t.stats.homing > 0 && t.stats.lobbed && gen === 0 && target >= 0 && !t.stats.orbit && !alone) target = this.thick(target, t.stats.aoe);
    const s = t.stats;
    for (const j of mates) this.volley(t, x, y, z, j, gen, dmgMul * s.beside, NO_HITS, true); // Longshot: the full shot is for one enemy, not one each
    const ty = this.hitY(target);
    // lead the target
    const tof = this.lead(t, x, y, z, target);
    const px = this.leadX, pz = this.leadZ;
    const dist = hypot2(px - x, pz - z);
    const baseYaw = Math.atan2(px - x, pz - z);
    const n = alone ? 1 : Math.max(1, s.projectiles - s.own);
    for (let k = 0; k < n; k++) {
      const yaw = baseYaw + (n > 1 ? (k / (n - 1) - 0.5) * s.spread : 0);
      let vx: number, vy: number, vz: number;
      if (s.lobbed) {
        const T = tof;
        const dd = dist;
        const hs = dd / T;
        vx = Math.sin(yaw) * hs; vz = Math.cos(yaw) * hs;
        vy = (floorAt(this.map, px, pz, ty) - y + 0.5 * GRAVITY * T * T) / T; // lobs burst on landing: aim at the ground under the lead point, not past the foe
      } else {
        const sp = s.speed;
        const pitch = Math.atan2(ty - y, dist);
        vx = Math.sin(yaw) * Math.cos(pitch) * sp; vz = Math.cos(yaw) * Math.cos(pitch) * sp; vy = Math.sin(pitch) * sp;
      }
      const p = this.newProj(t, x, y, z, vx, vy, vz, gen);
      p.damage *= dmgMul;
      p.target = target;
      if (p.kind === 'orb' && gen === 0 && !s.orbit) { const fx = x + vx * tof, fz = z + vz * tof; this.events.push({ t: 'lob', x: fx, y: floorAt(this.map, fx, fz, ty), z: fz, radius: p.aoe, delay: tof, element: p.element }); }
      // Halo: the shot swings out of the barrel tip onto its ring (radius and height ease from the tip)
      if (s.orbit) { p.orbit = true; p.orbitA = Math.atan2(x - t.x, z - t.z) + k * (Math.PI * 2 / n) + this.rnd(); p.orbitR = Math.max(1.5, hypot2(x - t.x, z - t.z)); p.oy = y; p.life = 6; p.lobbed = false; p.ox = t.x; p.oz = t.z; }
    }
  }

  /** A foe standing closer than the barrel tip is shot from the trunnion: from the tip the round would fly backwards. */
  private salvo = 1;
  private insideBarrel(target: number) {
    const m = this.mzp;
    if ((this.eX[target] - m.x) * m.dx + (this.eZ[target] - m.z) * m.dz < 0.3) { m.x = m.px; m.y = m.py; m.z = m.pz; }
  }

  /** Spin-Up spray: a share of the stream lands on a random foe beside the target (a lone foe takes it all) */
  /** Sweep: the third of a circle round the tower with the most road in reach, found once */
  private fanOf(t: Tower): number {
    if (t.fan !== undefined) return t.fan;
    const r2 = this.effectiveRange(t) ** 2, at: number[] = [];
    for (const p of this.roadSamples) if ((p.x - t.x) ** 2 + (p.z - t.z) ** 2 < r2) at.push(Math.atan2(p.x - t.x, p.z - t.z));
    let best = t.aimYaw, most = -1;
    for (let k = 0; k < 48; k++) {
      const a = (k / 48) * Math.PI * 2 - Math.PI; let n = 0;
      for (const b of at) { const d = Math.abs(bend(b - a)); if (d < SWEEP.half) n += 1 + 0.2 * (1 - d / SWEEP.half); } // of equals the one that looks straight at it
      if (n > most) { most = n; best = a; }
    }
    return (t.fan = best);
  }
  /** where the sweeping barrels point now */
  private sweepYaw(t: Tower) { const k = this.time / SWEEP.time + t.id * 0.37, f = k % 2; return this.fanOf(t) + (t.fanMid ?? 0) + (t.fanWide ?? SWEEP.half) * (f < 1 ? 2 * f - 1 : 3 - 2 * f) + (t.stats.path.ring ? ((t.shotCounter % STORM.barrels) * Math.PI * 2) / STORM.barrels : 0); }
  /** Sweep: whoever is first in the line the barrels point along, or nobody */
  private sweepTarget(t: Tower, range: number): number {
    this.near(t.x, t.z, range);
    let lo = SWEEP.half, hi = -SWEEP.half; const fan = this.fanOf(t); // across everyone in front of it, no wider
    if (!t.stats.path.ring) for (const i of this.query) { const b = bend(Math.atan2(this.eX[i] - t.x, this.eZ[i] - t.z) - fan); if (Math.abs(b) > SWEEP.half || this.unseen(i, t)) continue; if (b < lo) lo = b; if (b > hi) hi = b; }
    const none = lo > hi; if (none) { const n = this.pickTarget(t, range); if (n >= 0) t.fan = turnToward(fan, Math.atan2(this.eX[n] - t.x, this.eZ[n] - t.z), 0.15); this.near(t.x, t.z, range); } // nobody in front: it turns to where they are
    const wide = none ? SWEEP.half : clamp((hi - lo) / 2 + 0.1, SWEEP.least, SWEEP.half), mid = none ? 0 : (lo + hi) / 2;
    t.fanWide = (t.fanWide ?? SWEEP.half) + (wide - (t.fanWide ?? SWEEP.half)) * 0.15; t.fanMid = (t.fanMid ?? 0) + (mid - (t.fanMid ?? 0)) * 0.15;
    const a = this.sweepYaw(t); let best = -1, near = Infinity;
    for (const i of this.query) {
      const dx = this.eX[i] - t.x, dz = this.eZ[i] - t.z, d = hypot2(dx, dz);
      if (d >= near || Math.abs(bend(Math.atan2(dx, dz) - a)) * d > Math.max(0.6, SWEEP.slice * d) || this.unseen(i, t)) continue;
      near = d; best = i;
    }
    return best;
  }
  /** Sweep: rounds into the empty part of its fan */
  private blank(t: Tower, rig: MuzzleSpec, fireRate: number, dt: number) {
    const s = t.stats, p = this.mzp, d = s.range * 0.7;
    t.aimYaw = this.sweepYaw(t); t.aimTarget = -1;
    const x = t.x + Math.sin(t.aimYaw) * d, z = t.z + Math.cos(t.aimYaw) * d;
    t.aimPitch = clampPitch(rig, Math.atan2(floorAt(this.map, x, z) + 0.8 - (t.y + t.muzzleY), d));
    muzzlePose(rig, t.level, t.recipe.mods, t.x, t.y, t.z, t.aimYaw, t.aimPitch, p); t.muzzleY = p.y - t.y;
    t.cooldown = Math.max(t.cooldown, -dt) + 1 / fireRate; this.salvo = Math.max(1, fireRate * dt);
    this.shotFired(t, 0, p); t.lastShot = this.time; t.shotCounter++; this.cataclysm(t, -1, s.damage);
    if (s.rail > 0 || s.hitscan) this.events.push({ t: 'tracer', x0: p.x, y0: p.y, z0: p.z, x1: x, y1: floorAt(this.map, x, z) + 0.5, z1: z, element: t.recipe.element, heavy: s.armorPierce > 0 });
    else this.newProj(t, p.x, p.y, p.z, p.dx * s.speed, p.dy * s.speed, p.dz * s.speed, 0);
  }
  private sprayTarget(target: number, share: number) {
    if (this.rnd() >= share) return target;
    this.nearAt(this.eX[target], this.eY[target], this.eZ[target], 3.5);
    const n = this.query.length;
    if (n < 2) return target;
    const j = this.query[(this.rnd() * n) | 0];
    return j >= 0 && this.eAlive[j] && (this.aloft(target) || !this.aloft(j)) ? j : target; // a gun that fires at walkers does not stray to a flyer
  }

  /**
   * Rail Slug: an instant line from the barrel tip through the target out to 1.15x range. Every foe within
   * 0.9m of it is struck nearest-first through impact() (so blasts, splits, chains and fields still apply),
   * keeping stats.rail of the damage per foe passed. A Longshot round (hitscan) is the same line, stopping
   * after 1 + pierce foes at full damage: a sniper tracer that cannot miss. Leaves this.mzp untouched.
   */
  private railShot(t: Tower, target: number, mates: readonly number[] = NO_HITS, alone = false) {
    for (const j of mates) this.railShot(t, j, NO_HITS, true);
    const s = t.stats, x0 = this.mzp.x, y0 = this.mzp.y, z0 = this.mzp.z;
    const harpoon = s.stick > 0, L = this.effectiveRange(t) * 1.15, n = alone ? 1 : Math.max(1, s.projectiles - s.own);
    if (harpoon) this.toughest(t, target, n);
    const maxHits = s.rail > 0 ? CROWD.railHits : 1 + Math.round(s.pierce);
    for (let k = 0; k < n; k++) {
      // a volley of harpoons strikes one tough enemy each; with nobody left to strike, the rest stay in the barrel
      const aim = harpoon ? this.marks[k] ?? -1 : target;
      if (aim < 0 || (harpoon && !this.eAlive[aim])) continue;
      const base = Math.atan2(this.eX[aim] - x0, this.eZ[aim] - z0);
      const d0 = Math.max(1, hypot2(this.eX[aim] - x0, this.eZ[aim] - z0)), dropY = (this.hitY(aim) - y0) / d0;
      const yaw = base + (n > 1 && !harpoon ? (k / (n - 1) - 0.5) * s.spread : 0);
      const dx = Math.sin(yaw), dz = Math.cos(yaw);
      this.near(x0 + dx * L * 0.5, z0 + dz * L * 0.5, L * 0.5 + 1);
      const line: number[] = [], along: number[] = [];
      for (const j of this.query) {
        const rx = this.eX[j] - x0, rz = this.eZ[j] - z0, a = rx * dx + rz * dz;
        if (harpoon && j !== aim && a < d0) continue; // it flies over the heads of the small ones to the one it aimed at
        if (a < 0 || a > L * (j === aim ? 2 : 1) || Math.abs(rx * dz - rz * dx) > 0.9 || this.smoked(j, t.x, t.z) || !this.canHit(t, j)) continue;
        line.push(j); along.push(a);
      }
      const order = line.map((_, q) => q).sort((p, q) => along[p] - along[q]);
      const p = this.newProj(t, x0, y0, z0, dx * s.speed, 0, dz * s.speed, 0);
      if (alone) p.damage *= s.beside;
      let end = L, left = maxHits, share = 1, passed = 0;
      for (const q of order) {
        const j = line[q];
        if (!this.eAlive[j]) continue;
        p.x = this.eX[j]; p.y = this.hitY(j); p.z = this.eZ[j];
        const hp = this.eHp[j] + this.eShield[j];
        const grow = Math.pow(s.keep, passed), i0 = this.eSerial[j];
        if (harpoon) this.events.push({ t: 'harpoon', towerId: t.id, x0: passed ? p.x - dx * 2 : x0, y0: passed ? p.y : y0, z0: passed ? p.z - dz * 2 : z0, x1: p.x, y1: p.y, z1: p.z, element: t.recipe.element, size: s.size, i: j, serial: i0, stick: s.stick });
        this.impact(p, t, j, p.damage * grow * share);
        if (harpoon) p.lingering = 0; // ground of its element only where it struck first
        passed++; end = along[q]; share = 1;
        // overkill: what the kill did not need carries on to the next foe in line without using up a hit
        const over = this.eAlive[j] ? 0 : -this.eHp[j];
        if (over > 0.05 * hp && s.hitscan && !harpoon) { share = Math.min(1, over / (over + hp)); continue; }
        if (--left <= 0) break;
      }
      if (harpoon) { this.killProj(p); continue; }
      const far = s.rail > 0 ? Math.max(end, Math.min(L, d0 * 1.6)) : order.length ? end : Math.min(L, d0 * 1.3);
      // straight down the barrel to the target, then on along the ground through whatever stood behind it
      const n0 = Math.min(far, d0), xm = x0 + dx * n0, ym = y0 + dropY * n0, zm = z0 + dz * n0, heavy = s.armorPierce > 0;
      this.events.push({ t: 'tracer', x0, y0, z0, x1: xm, y1: ym, z1: zm, element: t.recipe.element, heavy });
      if (far > n0 + 0.5) this.events.push({ t: 'tracer', x0: xm, y0: ym, z0: zm, x1: x0 + dx * far, y1: ym, z1: z0 + dz * far, element: t.recipe.element, heavy });
      if (order.length) while (p.walls > 0 && this.toWall(p, p.target)) { // Ricochet Rounds, all in an instant
        const o = this.towerById(p.wall)!, fx = p.x, fy = p.y, fz = p.z; p.x = o.x; p.y = o.y + 2; p.z = o.z;
        if (!this.offWall(p)) break;
        const j = p.target;
        this.events.push({ t: 'tracer', x0: fx, y0: fy, z0: fz, x1: o.x, y1: o.y + 2, z1: o.z, element: t.recipe.element, heavy }, { t: 'tracer', x0: o.x, y0: o.y + 2, z0: o.z, x1: this.eX[j], y1: this.hitY(j), z1: this.eZ[j], element: t.recipe.element, heavy });
        p.x = this.eX[j]; p.y = this.hitY(j); p.z = this.eZ[j]; this.impact(p, t, j, p.damage);
      }
      this.killProj(p);
    }
  }

  /** the enemies a volley of harpoons goes for: the tower's own target, then the ones with the most health left */
  private marks: number[] = [];
  private toughest(t: Tower, target: number, n: number) {
    const m = this.marks; m.length = 0; m.push(target);
    if (n < 2) return;
    this.near(t.x, t.z, this.effectiveRange(t));
    while (m.length < n) {
      let best = -1;
      for (const i of this.query) if ((best < 0 || this.eHp[i] > this.eHp[best]) && !m.includes(i) && !this.unseen(i, t)) best = i;
      if (best < 0) return;
      m.push(best);
    }
  }
  /**
   * A Harpoon Gun is for one tough enemy. Whoever its last harpoon was not aimed at takes from one small pot, whatever
   * brought the damage there: Volley, Conductor, Fracture, a blast, burning ground. What reaches them does open their armour.
   */
  private stray(t: Tower, i: number, dmg: number, dot: boolean): number {
    const at = t.prey?.indexOf(this.eSerial[i]) ?? -1;
    if (at >= 0 && (dot || at < (t.marks ?? 1))) return dmg; // what burns or bleeds on in an earlier mark is still its own
    if (!dot) this.pryOpen(t, i);
    const got = Math.min(dmg, t.stray ?? 0);
    t.stray = (t.stray ?? 0) - got;
    return got;
  }
  private pryOpen(t: Tower, i: number) {
    this.eOpen[i] = this.eHook[i] > 0 ? Math.max(this.eOpen[i], t.stats.open) : t.stats.open;
    this.eHook[i] = Math.max(this.eHook[i], t.stats.stick);
  }
  /** a harpoon sticks: the enemy stops for a moment and part of its armour lies open to every tower */
  /** harpoons in an enemy (by its serial): when each falls out; and how often it has been winched back */
  private stuck = new Map<number, number[]>();
  private winched = new Map<number, number>();
  /** harpoons that stick in enemy i now */
  harpoonsIn(i: number): number { let n = 0; for (const u of this.stuck.get(this.eSerial[i]) ?? NO_HITS) if (u > this.time) n++; return n; }
  /** pairs a Whaler has chained together; enemies on their way back along the road on a Winch */
  private ties: { a: number; sa: number; b: number; sb: number; left: number; tick: number; towerId: number }[] = [];
  private hauls: { i: number; serial: number; left: number }[] = [];
  private same(i: number, serial: number) { return this.eAlive[i] === 1 && this.eSerial[i] === serial; }
  private updateChains(dt: number) {
    for (let k = this.hauls.length - 1; k >= 0; k--) {
      const h = this.hauls[k], i = h.i, go = Math.min(h.left, WINCH.speed * dt); h.left -= go;
      if (!this.same(i, h.serial) || this.ePath[i] < 0 || this.eAir[i]) { this.hauls.splice(k, 1); continue; }
      const p = this.map.paths[this.ePath[i]], P = this.tmpP, s = Math.max(1, this.eS[i] - go); pathPoint(p, s, P);
      const x = P.x - P.tz * this.eLane[i], z = P.z + P.tx * this.eLane[i];
      if (h.left <= 0 || s <= 1 || (this.map.over === null && this.groundH(x, z) < CHASM_FLOOR + 8)) { this.hauls.splice(k, 1); if (h.left > 0) continue; }
      this.eS[i] = this.eBestS[i] = s; this.eX[i] = x; this.eZ[i] = z; this.eStuck[i] = 0; this.eVx[i] = this.eVz[i] = 0; this.eStun[i] = Math.max(this.eStun[i], dt * 1.5);
      if (this.map.over !== null) { this.eSegB[i] = pathSeg(p, s); this.eLvl[i] = p.lvl[this.eSegB[i]]; this.eY[i] = this.footing(i, p); } else this.eY[i] = this.groundH(x, z);
    }
    for (let k = this.ties.length - 1; k >= 0; k--) {
      const c = this.ties[k];
      if ((c.left -= dt) <= 0 || !this.same(c.a, c.sa) || !this.same(c.b, c.sb)) { this.ties.splice(k, 1); continue; }
      if ((c.tick -= dt) > 0) continue;
      c.tick = 0.2;
      const x0 = this.eX[c.a], z0 = this.eZ[c.a], dx = this.eX[c.b] - x0, dz = this.eZ[c.b] - z0, len = hypot2(dx, dz) || 1;
      this.nearAt(x0 + dx / 2, this.eY[c.a], z0 + dz / 2, len / 2 + TIE.near);
      for (const i of this.query) {
        if (ENEMY_TYPES[this.eType[i]].mass >= 6 || ENEMY_TYPES[this.eType[i]].flying || this.eAir[i] || this.eDown[i] > 0 || this.time < this.eSteady[i] || this.eStatue[i]) continue;
        const rx = this.eX[i] - x0, rz = this.eZ[i] - z0, a = (rx * dx + rz * dz) / len;
        if (a < 0 || a > len || Math.abs(rx * dz - rz * dx) / len > TIE.near || !this.delay(i, TIE.trip)) continue;
        this.eDown[i] = TIE.trip; this.eSteady[i] = this.time + TIE.trip + SIEGE.steady * 2; this.led.shove(i, this.led.row(c.towerId));
      }
    }
  }
  private spear(t: Tower, i: number) {
    const s = t.stats;
    if (!this.eAlive[i]) return;
    const def = ENEMY_TYPES[this.eType[i]], boss = def.kind === 'boss', serial = this.eSerial[i];
    this.pryOpen(t, i);
    if (PATHS.on) {
      if (this.stuck.size > 200) { this.stuck.clear(); this.winched.clear(); }
      const in_ = (this.stuck.get(serial) ?? []).filter((u) => u > this.time); in_.push(this.time + s.stick); this.stuck.set(serial, in_.slice(-BARBS.most));
      if (s.path.winch && def.mass >= 6 && this.ePath[i] >= 0 && !this.eAir[i] && !this.eStatue[i]) {
        const n = this.winched.get(serial) ?? 0, far = (boss ? WINCH.boss : WINCH.far) / 2 ** n;
        if (far > 0.4 && this.delay(i, far / Math.max(1, this.eSpeed[i]))) { this.winched.set(serial, n + 1); this.hauls.push({ i, serial, left: far }); this.led.shove(i, this.led.row(t.id)); this.events.push({ t: 'haul', towerId: t.id, i, serial, secs: far / WINCH.speed, element: t.recipe.element }); }
      }
      if (s.path.tie && def.mass >= 6 && !this.ties.some((c) => (c.a === i && c.sa === serial) || (c.b === i && c.sb === serial))) {
        this.nearAt(this.eX[i], this.eY[i], this.eZ[i], TIE.reach); let j = -1;
        for (const q of this.query) if (q !== i && ENEMY_TYPES[this.eType[q]].mass >= 6 && !this.ties.some((c) => (c.a === q && this.same(q, c.sa)) || (c.b === q && this.same(q, c.sb))) && (j < 0 || this.eHp[q] > this.eHp[j])) j = q;
        if (j >= 0) { this.ties.push({ a: i, sa: serial, b: j, sb: this.eSerial[j], left: TIE.secs, tick: 0, towerId: t.id }); this.events.push({ t: 'tie', a: i, sa: serial, b: j, sb: this.eSerial[j], secs: TIE.secs, element: t.recipe.element }); }
      }
    }
    const secs = s.stop * (boss ? HARPOON.bossStop : 1);
    if (this.eStatue[i] || this.eAir[i] || this.eStun[i] >= secs || !this.delay(i, secs)) return;
    this.eStun[i] = secs;
  }

  private newProj(t: Tower, x: number, y: number, z: number, vx: number, vy: number, vz: number, gen: number): Proj {
    const s = t.stats;
    if (this.projectiles.length - this.projDead >= MAX_PROJECTILES) {
      // pool full: retire the oldest live projectile rather than drop the new one. It is killed
      // (so familiar counts stay right) and compacted away at the end of the tick; shifting the
      // array here would corrupt the projectile loop that is usually running.
      const arr = this.projectiles;
      while (this.retireAt < arr.length && !arr[this.retireAt].active) this.retireAt++;
      if (this.retireAt < arr.length) this.killProj(arr[this.retireAt]);
    }
    const p = this.projFree.pop() ?? ({ hit: new Int32Array(24) } as Proj);
    p.active = true; p.element = t.recipe.element; p.element2 = t.recipe.element2;
    p.x = p.px = x; p.y = p.py = y; p.z = p.pz = z; p.vx = vx; p.vy = vy; p.vz = vz;
    p.size = s.size; p.age = 0; p.hunt = undefined; p.ran = 0; p.all = 0; p.again = false;
    p.life = s.lobbed ? 6 : (s.range * 1.6) / Math.max(4, s.speed) + 0.4;
    p.kind = t.recipe.delivery === 'cannon' ? 'orb' : 'bolt';
    p.gen = gen; p.towerId = t.id;
    p.damage = s.damage * Math.pow(0.75, gen) * (gen === 0 ? this.salvo : 1);
    p.aoe = s.aoe; p.pierce = s.pierce; p.bounce = s.bounce; p.chain = s.chain;
    p.split = s.split; p.splitDepth = s.splitDepth; p.accel = s.accel; p.homing = s.homing;
    p.growing = s.growing; p.lingering = s.lingering; p.returns = s.returns; p.returning = false; p.skim = false; p.passed = 0;
    p.orbit = false; if (p.rung) p.rung.length = 0; p.orbitR = 0; p.orbitA = 0; p.lobbed = s.lobbed; p.crit = s.crit; p.critMult = critOf(s);
    p.knock = s.knockback; p.speed0 = hypot3(vx, vy, vz); p.ox = t.x; p.oz = t.z; p.hitN = 0; p.target = -1; p.retarget = 0; p.mate = false; p.prey = p.preyHp = 0;
    p.dupe = s.duplicate; p.oy = y; p.route = -1; p.lensN = 0; p.lensBy = 0; p.lensMul = 1; p.bleed = p.curse = p.catalyst = p.seen = p.worn = 0; p.walls = gen === 0 ? s.path.walls ?? 0 : 0; p.wall = p.lastWall = -1;
    p.style = (s.pierce > GATLING.pierce ? PSTYLE.PIERCE : 0) | (s.split > 0 ? PSTYLE.SPLIT : 0) | (s.homing > 0 ? PSTYLE.HOMING : 0) | (s.bounce > 0 ? PSTYLE.BOUNCE : 0)
      | (t.recipe.mods.includes('giant') ? PSTYLE.GIANT : 0) | (t.recipe.mods.includes('explosive') ? PSTYLE.EXPLOSIVE : 0) | (t.recipe.mods.includes('rapid') ? PSTYLE.RAPID : 0);
    this.projectiles.push(p);
    return p;
  }

  private killProj(p: Proj) {
    if (!p.active) return;
    p.active = false;
    this.projDead++;
    if (p.kind === 'familiar') this.familiarCount--;
  }

  /** Ricochet Rounds: a round that has done its work turns to the nearest tower it has not just come from */
  private toWall(p: Proj, struck: number): boolean {
    let best = -1, near: number = WALLS.tower ** 2;
    for (const o of this.towers) { const d = (o.x - p.x) ** 2 + (o.z - p.z) ** 2; if (o.id !== p.towerId && o.id !== p.lastWall && d < near) { near = d; best = o.id; } }
    if (best < 0) return false;
    p.wall = p.lastWall = best; p.life = p.age + 3; p.returns = false; p.hit[0] = struck; p.hitN = 1;
    return true;
  }
  /** ... and leaves it for a new enemy, twice as strong */
  private offWall(p: Proj): boolean {
    const i = this.nearestExcept(p.x, p.y, p.z, WALLS.enemy, p.hit, p.hitN);
    if (i < 0) return false;
    const dx = this.eX[i] - p.x, dy = this.hitY(i) - p.y, dz = this.eZ[i] - p.z, d = hypot3(dx, dy, dz) || 1, sp = Math.max(24, p.speed0);
    p.vx = (dx / d) * sp; p.vy = (dy / d) * sp; p.vz = (dz / d) * sp;
    p.wall = -1; p.walls--; p.damage *= WALLS.harder; p.target = i; p.passed = 0; p.pierce = 0; p.bounce = 0;
    this.events.push({ t: 'hit', x: p.x, y: p.y, z: p.z, element: p.element, size: p.size * 2, crit: true }, { t: 'ricochet', x: p.x, y: p.y, z: p.z, dx: dx / d, dy: dy / d, dz: dz / d, element: p.element });
    return true;
  }
  private updateProjectiles(dt: number) {
    const arr = this.projectiles;
    for (let pi = 0; pi < arr.length; pi++) {
      const p = arr[pi];
      if (!p.active) continue;
      p.px = p.x; p.py = p.y; p.pz = p.z;
      p.age += dt;
      const t = this.towerById(p.towerId);
      if (!t) { this.killProj(p); continue; }
      if (p.age > p.life) {
        if (p.returns && !p.returning && p.kind !== 'mine') { p.returning = true; p.life += p.life; p.hitN = 0; p.damage *= HOMEWARD; p.passed = 0; }
        else {
          if (p.kind === 'familiar' && t.stats.path.keg) this.blowUp(p, t);
          if (p.lobbed || p.kind === 'orb') this.impact(p, t, -1);
          this.killProj(p); continue;
        }
      }
      // ---- mines sit and wait ----
      if (p.kind === 'mine') {
        const mp = t.stats.path;
        if (p.target < 0 && p.hunt !== undefined) { if (this.same(p.hunt, p.huntS!)) this.crawl(p, dt, 0, mp.crawl ? CRAWL.speed : FIELD40.speed, p.hunt); else p.hunt = undefined; }
        else if (mp.crawl && p.target < 0) this.crawl(p, dt, CRAWL.reach, CRAWL.speed);
        if (p.target >= 0) { // it has clicked: a moment later it goes off, under the one who stepped on it if he is still near
          if ((p.retarget -= dt) > 0) continue;
          const i = p.target, on = this.eAlive[i] === 1 && hypot2(this.eX[i] - p.x, this.eZ[i] - p.z) < 3 && Math.abs(this.eY[i] - p.y) < 3;
          this.mine = true; p.damage *= MINE.blow; this.extra = Math.min(CRAWL.most, (1 + (mp.field ? CRAWL.pack : CRAWL.harder) * Math.min(1, (p.ran ?? 0) / 10)) * DAISY.harder ** (p.passed || 0)); this.impact(p, t, on ? i : -1); this.extra = 1; this.mine = false; if (mp.daisy) this.setOff(p);
          if (mp.crawl && !mp.field && !p.again) { p.again = true; p.damage *= CRAWL.again / MINE.blow; p.target = -1; p.hunt = undefined; p.passed = 0; p.hitN = 0; p.life = p.age + 12; } else this.killProj(p);
        } else if (((p.age * 10) | 0) % 2 === 0) {
          this.nearAt(p.x, p.y, p.z, 1.3);
          if (this.query.length && (!mp.crawl || p.hunt === undefined || this.query.includes(p.hunt))) { if (mp.field && p.hunt === undefined && ENEMY_TYPES[this.eType[this.query[0]]].mass >= 6) this.leapAt(p, this.query[0]); p.target = this.query[0]; p.retarget = MINE.fuse; p.life = Math.max(p.life, p.age + 1); this.events.push({ t: 'click', x: p.x, y: p.y, z: p.z, element: p.element }); }
        }
        continue;
      }
      // ---- routed shots fly into their Prism (no collisions on the way: the circuit owns them) ----
      if (p.route >= 0 && this.flyRoute(p, t, dt)) continue;
      if (p.wall >= 0) { // Ricochet Rounds: on its way to a tower, it strikes nobody
        const o = this.towerById(p.wall), dx = (o?.x ?? p.x) - p.x, dy = o ? o.y + 2 - p.y : 0, dz = (o?.z ?? p.z) - p.z, d = hypot3(dx, dy, dz), step = Math.max(24, p.speed0) * dt;
        if (o && d > step + 1) { p.x += (dx / d) * step; p.y += (dy / d) * step; p.z += (dz / d) * step; continue; }
        if (!o || !this.offWall(p)) { this.killProj(p); continue; }
      }
      // ---- motion ----
      const grow = p.growing > 1 ? Math.min(p.growing, 1 + p.age * 0.9) : 1;
      if (p.orbit) {
        // the ring runs through the enemy the tower aims at, close to the ground, and breathes a little to catch its neighbours;
        // with nobody there it sweeps the disc between 24% and 60% of the range
        const reach = this.effectiveRange(t), prey = t.aimTarget ?? -1, on = prey >= 0 && this.eAlive[prey] === 1 && !ENEMY_TYPES[this.eType[prey]].flying, sway = Math.sin(p.age * 2.1 + p.ox);
        const want = on ? clamp(hypot2(this.eX[prey] - p.ox, this.eZ[prey] - p.oz) + sway * 0.8, 1.5, reach) : reach * (0.42 + 0.18 * sway);
        p.orbitR += Math.max(-dt * 8, Math.min(dt * 8, want - p.orbitR));
        const turn = dt * (14 / Math.max(2, p.orbitR)) * (1 + p.accel * p.age * 0.3);
        p.orbitA += turn;
        if ((p.retarget += turn) > Math.PI * 2) { p.retarget -= Math.PI * 2; p.hitN = 0; p.passed = 0; } // a new lap strikes everyone again
        p.x = p.ox + Math.sin(p.orbitA) * p.orbitR;
        p.z = p.oz + Math.cos(p.orbitA) * p.orbitR;
        // skim the ground at chest height: a ring fixed to the tower's own level buried itself in every rise
        // and passed over every road below it
        const ry = floorAt(this.map, p.x, p.z, p.y) + 1.1 + Math.sin(p.age * 3) * 0.3;
        p.y = ry + Math.max(0, p.oy - ry) * Math.exp(-p.age * 5);
      } else if (p.returning) {
        const dx = t.x - p.x, dy = t.y + t.muzzleY - p.y, dz = t.z - p.z;
        const d = hypot3(dx, dy, dz);
        if (d < 1.2) { this.killProj(p); continue; }
        const sp = Math.max(p.speed0, 20);
        p.vx = (dx / d) * sp; p.vy = (dy / d) * sp; p.vz = (dz / d) * sp;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      } else {
        if (p.lobbed) p.vy -= GRAVITY * dt;
        if (p.accel > 0 && !p.lobbed) { // a lob keeps its arc (speeding it up would overshoot the mark); it lands harder instead
          const m = 1 + p.accel * dt;
          p.vx *= m; p.vy *= m; p.vz *= m;
        }
        // familiars run straight out of the kennel door for SUMMON_EXIT_TIME before they start hunting
        if ((p.homing > 0 || p.kind === 'familiar') && !(p.kind === 'familiar' && p.age < SUMMON_EXIT_TIME)) {
          p.retarget -= dt;
          // familiars re-pick the nearest prey as they run; a Seeker shot stays on the foe its tower chose
          // (so the targeting priority means something) and hunts the nearest only once that one is dead or hit
          let lost = p.target < 0 || !this.eAlive[p.target];
          if (!lost && p.kind !== 'familiar') for (let k = 0; k < Math.min(p.hitN, p.hit.length); k++) if (p.hit[k] === p.target) { lost = p.retarget <= 0; break; }
          if (lost || (p.kind === 'familiar' && p.retarget <= 0)) {
            const post = p.kind === 'familiar' && t.stats.path.guard ? this.postOf(t) : null;
            p.target = post ? this.nearestExcept(post.x, post.y + 1, post.z, GUARD.reach, p.hit, p.hitN) : this.nearestExcept(p.x, p.y, p.z, p.kind === 'familiar' ? 30 : 12, p.hit, p.hitN);
            p.retarget = 0.4;
          }
          if (p.target < 0 && p.kind === 'familiar' && t.stats.path.guard) { // nobody there: back to its place on the road
            const post = this.postOf(t), a = (p.ox * 7.3 + p.age * 0.5 * 3.1 + p.dupe) % 6.28, gx = post.x + Math.sin(a) * 1.8 - p.x, gz = post.z + Math.cos(a) * 1.8 - p.z, d = hypot2(gx, gz) || 1, sp = Math.min(9, d * 3);
            p.vx = (gx / d) * sp; p.vz = (gz / d) * sp; p.vy = 0;
          }
          if (p.target >= 0) {
            const dx = this.eX[p.target] - p.x, dy = this.hitY(p.target) - p.y, dz = this.eZ[p.target] - p.z;
            const d = hypot3(dx, dy, dz) || 1;
            const sp = Math.max(hypot3(p.vx, p.vy, p.vz), p.kind === 'familiar' ? 9 : 10);
            // steer harder close in, or a fast round circles its prey forever
            const k = Math.min(1, Math.max((p.homing || 8) * dt * 0.6, p.kind === 'familiar' ? 0 : (sp * dt * 1.5) / d));
            p.vx += ((dx / d) * sp - p.vx) * k; p.vy += ((dy / d) * sp - p.vy) * k; p.vz += ((dz / d) * sp - p.vz) * k;
          }
        }
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      }
      if (Math.abs(p.x) > MAP_HALF || Math.abs(p.z) > MAP_HALF) { this.killProj(p); continue; }
      const g = floorAt(this.map, p.x, p.z, p.py);
      if (p.skim) p.y = Math.max(g + 1, p.y + (g + 1 - p.y) * Math.min(1, dt * 14));
      if (p.y <= g && p.gen === 0 && !p.lobbed && !p.returning && g < t.y + 4 && (p.x - t.x) ** 2 + (p.z - t.z) ** 2 < 81) { // the edge of the hill its own tower stands on: over it, and on to the target
        p.y = g + 0.4; const j = p.target;
        p.vy = j >= 0 && this.eAlive[j] ? (this.hitY(j) - p.y) * hypot2(p.vx, p.vz) / Math.max(1, hypot2(this.eX[j] - p.x, this.eZ[j] - p.z)) : Math.max(p.vy, 0);
      }
      if (p.y <= g) {
        if (p.lobbed || p.kind === 'orb' || p.aoe > 0) {
          p.y = g; this.impact(p, t, -1, p.damage * (p.lobbed ? 1 + p.accel * LOB_RAM * p.age : 1));
          if (p.lobbed || !p.returns || p.returning) { this.killProj(p); continue; }
        }
        if (p.kind === 'familiar') p.y = g + 0.6;
        else if (p.returns && !p.returning) { p.y = g + 0.5; p.returning = true; p.life += p.age; p.hitN = 0; p.damage *= HOMEWARD; p.passed = 0; } // it ran through everyone on its way down: home it comes
        else if (p.walls > 0 && p.hitN > 0 && this.toWall(p, p.hit[p.hitN - 1])) continue;
        else { this.killProj(p); continue; }
      }
      if (p.kind === 'orb' && p.gen === 0 && p.lobbed && !p.orbit && p.vy < 0 && p.y - g < RAIN.high && t.stats.path.rain) { this.rainBombs(p, t); this.killProj(p); continue; }
      if (p.lobbed && !p.orbit) continue; // lobbed shots only burst on landing
      // ---- collision ----
      // a piercing round sweeps the stretch it just flew and may run several foes through in one tick; others
      // test the point they reached
      const sweeps = p.pierce > 0 && p.kind !== 'familiar' && !p.orbit;
      const flown = sweeps ? hypot2(p.x - p.px, p.z - p.pz) : 0, ux = flown > 0 ? (p.x - p.px) / flown : 0, uz = flown > 0 ? (p.z - p.pz) / flown : 0;
      const half = flown / 2;
      // the lane a piercing round clears is SWEEP_SIDE wider than its own body, however long the tick was
      const rad = 0.35 + p.size * 0.6 * grow + (sweeps ? SWEEP_SIDE : 0), qx = sweeps ? (p.x + p.px) / 2 : p.x, qz = sweeps ? (p.z + p.pz) / 2 : p.z;
      for (let again = sweeps ? 6 : 1; again > 0 && p.active; again--) {
      this.near(qx, qz, rad + half);
      let hitIdx = -1;
      const only = t.stats.stick > 0 && p.gen === 0 && p.hitN === 0 && p.target >= 0 && this.eAlive[p.target] ? p.target : -1; // a bent harpoon flies past everyone but its mark
      for (const i of this.query) {
        if (only >= 0 && i !== only) continue;
        if (p.kind === 'orb' && this.aloft(i)) continue;
        if (sweeps) {
          const rx = this.eX[i] - qx, rz = this.eZ[i] - qz, a = clamp(rx * ux + rz * uz, -half, half);
          if ((rx - ux * a) ** 2 + (rz - uz * a) ** 2 > rad * rad) continue;
        }
        if (Math.abs(this.hitY(i) - p.y) > ENEMY_TYPES[this.eType[i]].height * this.eScale[i] * 0.7 + rad) continue;
        let seen = false;
        for (let k = 0; k < Math.min(p.hitN, p.hit.length); k++) if (p.hit[k] === i) { seen = true; break; }
        if (!seen) { hitIdx = i; break; }
      }
      if (hitIdx < 0) break;
      p.hit[p.hitN % p.hit.length] = hitIdx;
      p.hitN++;
      const speedMul = p.accel > 0 && p.speed0 > 0 && t.stats.ram <= 0 ? Math.min(6, hypot3(p.vx, p.vy, p.vz) / p.speed0) * (this.relics.kineticBattery ? 2 : 1) : 1;
      const runs = p.kind === 'familiar' ? 1 + Math.min(FAMILIAR.frenzyMax, p.passed) * FAMILIAR.frenzy : Math.pow(t.stats.keep, p.passed);
      this.lift = t.stats.skip > 0 ? Math.pow(t.stats.skip / CROWD.keep, Math.min(8, p.passed)) : 1; // on top of the crowd limit: more enemies in reach of one shot would only run into it
      let dmg = p.damage * grow * clamp(speedMul, 1, 3) * runs;
      if (p.kind === 'familiar' && t.stats.beside < 1) { if (this.eSerial[hitIdx] === p.prey || this.eMaxHp[hitIdx] > p.preyHp) { p.prey = this.eSerial[hitIdx]; p.preyHp = this.eMaxHp[hitIdx]; } else dmg *= t.stats.beside; } // Longshot: the toughest it has met
      if (p.orbit && RUNES.wane) dmg *= this.wane(p, hitIdx);
      this.impact(p, t, hitIdx, dmg); this.lift = 1;
      if (!p.active) break;
      if (p.orbit || p.returning) { p.passed++; break; } // orbiters and boomerangs keep going
      if (p.kind === 'familiar') {
        // Frenzy: every bite makes the next one harder, and a kill is a meal (no bite spent, life back)
        p.passed++;
        this.nearAt(p.x, p.y, p.z, FAMILIAR.rakeR);
        const raked = this.takeQuery();
        for (const j of raked) if (j !== hitIdx && this.eAlive[j]) { this.share = t.stats.beside; this.hurt(j, dmg * FAMILIAR.rake, p.element, t.id, false, 1); }
        this.dropQuery();
        const fed = !this.eAlive[hitIdx];
        if (!fed && t.stats.path.guard && ENEMY_TYPES[this.eType[hitIdx]].mass < 6 && !this.aloft(hitIdx) && this.delay(hitIdx, GUARD.hold)) this.eStun[hitIdx] = Math.max(this.eStun[hitIdx], GUARD.hold);
        if (fed) p.life = Math.min(p.age + 14, p.life + FAMILIAR.feed);
        if ((!fed || t.stats.beside < 1) && --p.pierce < 0) { if (t.stats.path.keg) this.blowUp(p, t); this.killProj(p); } // a Longshot's meal costs a bite like any other
        break;
      }
      // Lance Tip: running a foe through costs a pierce only if it survives; each one passed adds damage
      // Ricochet, on trial: it leaps while there is somebody in reach, and runs through only when there is not
      const leap = p.bounce > 0 && (RUNES.leap || p.pierce <= 0) ? this.nearestExcept(p.x, p.y, p.z, CROWD.bounceReach, p.hit, p.hitN) : -1;
      if (p.pierce > 0 && leap < 0) { if (this.eAlive[hitIdx]) p.pierce--; p.passed++; continue; }
      if (p.bounce > 0) {
        if (this.eAlive[hitIdx]) p.bounce--;
        p.passed++;
        const nxt = leap;
        if (nxt >= 0) {
          const dx = this.eX[nxt] - p.x, dy = this.hitY(nxt) - p.y, dz = this.eZ[nxt] - p.z;
          const d = hypot3(dx, dy, dz) || 1;
          const sp = Math.max(18, hypot3(p.vx, p.vy, p.vz));
          p.vx = (dx / d) * sp; p.vy = (dy / d) * sp; p.vz = (dz / d) * sp;
          p.age = Math.min(p.age, p.life * 0.5);
          break;
        }
      }
      if (p.walls > 0 && this.toWall(p, hitIdx)) break;
      if (p.returns && !p.returning) {
        // Boomerang: it turns on the foe it struck last and cuts it again as it leaves, then everything on the way home
        p.returning = true; p.hitN = 0; p.damage *= HOMEWARD; p.passed = 0;
        if (this.eAlive[hitIdx]) { this.impact(p, t, hitIdx, dmg * HOMEWARD); p.hit[p.hitN++] = hitIdx; }
        break;
      }
      this.killProj(p);
      }
    }
    // compact
    let w = 0;
    for (let r = 0; r < arr.length; r++) {
      const p = arr[r];
      if (p.active) arr[w++] = p; else this.projFree.push(p);
    }
    arr.length = w;
    this.projDead = 0;
    this.retireAt = 0;
  }

  /** what happens when a projectile meets an enemy (idx >= 0) or the ground (idx = -1) */
  /** the stretch of road nearest to a place */
  private roadBy(x: number, y: number, z: number): { p: Path; s: number } {
    let best = Infinity, on = this.map.paths[0], at = 0;
    for (const p of this.map.paths) for (let k = 0; k < p.cum.length; k++) {
      const d = (p.pts[2 * k] - x) ** 2 + (p.pts[2 * k + 1] - z) ** 2 + (this.map.over === null ? 0 : (p.y[k] - y) ** 2); if (d < best) { best = d; on = p; at = p.cum[k]; }
    }
    return { p: on, s: at };
  }
  /** Cluster Shells: the shell comes apart and its bombs fall along the road */
  private rainBombs(p: Proj, t: Tower) {
    const { p: road, s } = this.roadBy(p.x, p.y - 4, p.z), n = t.stats.path.rain!, P = { x: 0, z: 0, tx: 0, tz: 0 };
    this.events.push({ t: 'explode', x: p.x, y: p.y, z: p.z, element: p.element, radius: 1.5 }, { t: 'airburst', x: p.x, y: p.y, z: p.z, element: p.element, radius: RAIN.road / 2 });
    for (let k = 0; k < n; k++) {
      const at = clamp(s + (k / (n - 1) - 0.5) * RAIN.road, 0, road.length - 1), delay = 0.35 + 0.08 * k; pathPoint(road, at, P);
      const y = floorAt(this.map, P.x, P.z, p.y);
      this.events.push({ t: 'lob', x: P.x, y, z: P.z, radius: p.aoe * RAIN.wide, delay, element: p.element });
      this.pending.push({ x: P.x, z: P.z, t: delay, damage: p.damage * RAIN.share, radius: p.aoe * RAIN.wide, element: p.element, towerId: t.id, gen: 1, bomb: true });
    }
  }
  /** Crater: of the pit with the most small enemies in reach, the one who came in last, or -1 */
  private pitted(t: Tower, range: number): number {
    let best = -1, most = 1;
    for (const c of this.craters) {
      if (c.towerId !== t.id || c.left < 1 || (c.x - t.x) ** 2 + (c.z - t.z) ** 2 > range * range) continue;
      this.nearAt(c.x, c.y, c.z, c.radius); let n = 0, last = -1;
      for (const i of this.inSight(t)) if (this.eMire[i] > this.time && ENEMY_TYPES[this.eType[i]].mass < 6 && !this.aloft(i)) { n++; if (last < 0 || this.eS[i] < this.eS[last]) last = i; }
      if (n > most) { most = n; best = last; }
    }
    return best;
  }
  /** Crawlers: a mine on the road goes after the nearest enemy; with a Minefield it leaps */
  private crawl(p: Proj, dt: number, reach: number, speed: number, at = -1) {
    let i = at;
    if (i < 0) { let near = reach * reach; this.nearAt(p.x, p.y, p.z, reach); for (const q of this.query) { const d = (this.eX[q] - p.x) ** 2 + (this.eZ[q] - p.z) ** 2; if (d < near && !this.aloft(q)) { near = d; i = q; } } }
    if (i < 0) return;
    const dx = this.eX[i] - p.x, dz = this.eZ[i] - p.z, d = hypot2(dx, dz) || 1, go = Math.min(d, speed * dt);
    p.ran = (p.ran ?? 0) + go; p.x += (dx / d) * go; p.z += (dz / d) * go; p.y = floorAt(this.map, p.x, p.z, p.y + 1) + 0.15; p.vx = (dx / d) * speed; p.vz = (dz / d) * speed;
  }
  private minesOf(t: Tower) { let n = 0; for (const p of this.projectiles) if (p.active && p.kind === 'mine' && p.towerId === t.id) n++; return n; }
  /** Minefield: a piece of road in reach with no mine of its own near it, out of a few looked at */
  private bareRoad(t: Tower, range: number) {
    const near = this.roadSamples.filter((p) => (p.x - t.x) ** 2 + (p.z - t.z) ** 2 < range * range); let best: { x: number; y: number; z: number } | null = null, most = -1;
    for (let k = 0; k < 6 && near.length; k++) {
      const c = near[(this.rnd() * near.length) | 0], x = c.x + (this.rnd() - 0.5) * 4, z = c.z + (this.rnd() - 0.5) * 4; let d = 1e9;
      for (const p of this.projectiles) if (p.active && p.kind === 'mine' && p.towerId === t.id) d = Math.min(d, (p.x - x) ** 2 + (p.z - z) ** 2);
      if (d > most) { most = d; best = { x, y: c.y, z }; }
    }
    return best;
  }
  /** Minefield: the nearest mines leap at a big enemy one of them has under it */
  private leapAt(p: Proj, i: number) {
    const all = this.projectiles.filter((q) => q.active && q !== p && q.kind === 'mine' && q.towerId === p.towerId && q.target < 0 && q.hunt === undefined && (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < FIELD40.leap ** 2);
    all.sort((a, b) => (a.x - p.x) ** 2 + (a.z - p.z) ** 2 - (b.x - p.x) ** 2 - (b.z - p.z) ** 2);
    for (const q of all.slice(0, FIELD40.pack)) { q.hunt = i; q.huntS = this.eSerial[i]; }
  }
  /** Daisy Chain: every mine near this one goes a moment later, and harder */
  private setOff(p: Proj) {
    for (const q of this.projectiles) if (q.active && q !== p && q.kind === 'mine' && q.towerId === p.towerId && q.target < 0 && (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < DAISY.reach ** 2 && Math.abs(q.y - p.y) < 3) {
      this.nearAt(q.x, q.y, q.z, 3); q.target = this.query.length ? this.query[0] : 0; q.retarget = DAISY.wait; q.passed = Math.min(DAISY.most, (p.passed || 0) + 1); q.life = Math.max(q.life, q.age + 1);
      this.events.push({ t: 'click', x: q.x, y: q.y, z: q.z, element: q.element });
    }
  }
  private dig(x: number, y: number, z: number, radius: number, secs: number, element: ElementId, towerId: number) {
    if (this.craters.length < 40) this.craters.unshift({ x, y, z, radius: radius * PIT.wide, left: secs, tick: 0, dps: 0, element, towerId });
    this.events.push({ t: 'pit', x, y, z, radius: radius * PIT.wide, stay: secs, element });
  }
  /** The Big One: one of the small enemies that cannot run, where most of them stand, or -1 */
  private snared(t: Tower, range: number): number {
    this.near(t.x, t.z, range);
    const q = this.inSight(t).filter((i) => ENEMY_TYPES[this.eType[i]].mass < 6 && (this.eFrozen[i] > 0 || this.eStun[i] > 0 || this.eChill[i] > 0.5 || this.eLimp[i] > 0 || this.eDown[i] > 0 || this.eGround[i] > 0 || this.eMire[i] > this.time || this.time - this.eWallT[i] < 0.3));
    if (q.length < HOARD.held) return -1;
    let best = -1, most = HOARD.held - 1; const step = Math.max(1, Math.ceil(q.length / 24));
    for (let a = 0; a < q.length; a += step) { let n = 0; for (const j of q) if ((this.eX[j] - this.eX[q[a]]) ** 2 + (this.eZ[j] - this.eZ[q[a]]) ** 2 < HOARD.near ** 2) n++; if (n > most) { most = n; best = q[a]; } }
    return best;
  }
  private impact(p: Proj, t: Tower, idx: number, dmg = p.damage) {
    if (p.kind === 'orb' && p.gen === 0 && t.stats.path.pit) this.dig(p.x, floorAt(this.map, p.x, p.z, p.y + 1) + 0.3, p.z, p.aoe, t.stats.path.pit, p.element, t.id);
    const own = this.lensAff, D = this.led, lens = D.lens, share = D.lensShare;
    this.lensAff = p.bleed || p.curse || p.catalyst ? p : null;
    D.lens = p.lensBy; D.lensShare = p.lensMul > 1 ? 1 - 1 / p.lensMul : 0;
    this.land(p, t, idx, dmg);
    this.lensAff = own; D.lens = lens; D.lensShare = share;
  }
  /** Nobody and no road within r of this spot: a cliff, a roof, a wood. The road counts only at about the same height, not at the foot of the rock. */
  astray(x: number, y: number, z: number, r: number): boolean {
    for (let k = 0; k < 17; k++) {
      const a = k * Math.PI / 4, d = k === 0 ? 0 : k < 9 ? r * 0.5 : r, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, f = floorAt(this.map, px, pz, y + 1);
      if (Math.abs(f - y) < 2.5 && roadHere(this.map, px, pz, f)) return false;
    }
    this.nearAt(x, y, z, r);
    return this.query.length === 0;
  }
  private land(p: Proj, t: Tower, idx: number, dmg: number) {
    const x = idx >= 0 ? this.eX[idx] : p.x, z = idx >= 0 ? this.eZ[idx] : p.z;
    const y = idx >= 0 ? this.hitY(idx) : p.y;
    const crit = this.rnd() < p.crit + (idx >= 0 && t.stats.eliteCrit > 0 && this.isElite(idx) ? t.stats.eliteCrit : 0);
    const d = crit ? dmg * p.critMult : dmg;
    const el = p.element2 && this.rnd() < 0.5 ? p.element2 : p.element;
    // Detonator on a bolt or a familiar: the foe it strikes takes the hit, everything round it a share of it
    const sting = idx >= 0 && (t.recipe.delivery === 'bolt' || t.recipe.delivery === 'summon' || t.recipe.delivery === 'harpoon');
    const splash = t.stats.stick ? HARPOON.splash : CROWD.splash;
    let lone = idx; // who the pieces of a Fracture may come back to
    const swell = p.growing > 1 ? Math.min(p.growing, 1 + p.age * 0.9) : 1;
    const stray = idx < 0 && (p.aoe > 0 || p.lingering > 0) && this.astray(x, y, z, Math.max(p.aoe * swell, p.lingering > 0 ? 2.8 + p.aoe * 0.3 : 0));
    if (stray) this.events.push({ t: 'thud', x, y, z, element: el, size: t.stats.size });
    else if (p.aoe > 0) {
      const e2 = p.element2;
      const both = e2 !== undefined && el !== e2;
      if (sting) this.struck = idx;
      if (p.kind === 'orb') this.siege = (p.gen === 0 ? 1 : SIEGE.fragment) * (1 + 0.1 * Math.max(0, p.knock - 2));
      const hits = this.explode(x, y, z, p.aoe * swell, sting ? d * splash : d, el, t.id, p.gen, p.knock, crit, both);
      this.struck = -1;
      if (!sting) lone = this.sole;
      if (sting && this.eAlive[idx]) { this.share = this.pack * this.lift; this.hurt(idx, d * (1 - splash), el, t.id, crit, p.gen); }
      if (both) for (const j of hits) this.applyStatus(j, e2, d * 0.5, this.led.row(t.id));
      if (p.all) this.whiten(p.all, el, p.element2, hits, d, this.led.row(t.id));
      // Conductor / Storm on a blast: the arc leaps on from the foe at the heart of the burst
      if (p.chain > 0) {
        const from = idx >= 0 ? idx : this.nearestExcept(x, y, z, Math.max(1.5, p.aoe), null, 0);
        if (from >= 0) this.chainFrom(t, x, y, z, from, p.chain, d * t.stats.chainFalloff, el, p.gen);
      }
    } else if (idx >= 0) {
      this.directHit(t, idx, d, p.gen, p.x, p.y, p.z, crit, el, p.chain);
      if (p.element2) this.applyStatus(idx, p.element2, d * 0.5, this.led.row(t.id));
      if (p.all) { this.only[0] = idx; this.whiten(p.all, el, p.element2, this.only, d, this.led.row(t.id)); }
      if (p.knock > 0 && this.eAlive[idx]) this.knock(idx, p.vx, p.vz, p.knock, this.led.row(t.id));
    }
    if (idx >= 0 && p.gen === 0 && t.stats.stick > 0) this.spear(t, idx);
    if (p.lingering > 0 && !stray) this.addField(fieldKindFor(el), el, x, Math.max(floorAt(this.map, x, z, y), y - 1), z, 2.8 + p.aoe * 0.3, p.lingering, t.id);
    // FRACTURE: split into smaller copies of itself (recursive)
    if (p.split > 0 && p.splitDepth > 0 && p.gen < 7 && (p.gen === 0 || (this.breaks -= p.split) > 0)) { // pieces of pieces that pierce would break by the ten thousand in the thick of a horde
      if (p.gen === 0) this.again(t, lone, p.aoe > 0 && !sting ? d * packed(1) : d, el);
      const n = p.split;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + this.rnd() * 0.8;
        const sp = Math.max(10, p.speed0 * 0.6);
        const c = this.newProj(t, x, y + 0.4, z, Math.sin(a) * sp, p.lobbed ? 7 + this.rnd() * 5 : (this.rnd() - 0.3) * 4, Math.cos(a) * sp, p.gen + 1);
        c.size = p.size * 0.6;
        // a fragment breaks off what the shot still had, and strikes one foe: only what comes after Fracture rides on in it
        c.damage = dmg * CROWD.fragment; c.pierce = 0; c.bounce = 0; c.homing = 0;
        c.aoe = p.aoe * 0.7;
        c.splitDepth = p.splitDepth - 1;
        c.bleed = p.bleed; c.curse = p.curse; c.catalyst = p.catalyst; c.lensBy = p.lensBy; c.lensMul = p.lensMul;
        c.split = c.splitDepth > 0 ? n : 0;
        c.kind = p.kind === 'orb' ? 'orb' : 'shard';
        c.lobbed = p.lobbed;
        c.life = p.lobbed ? 4 : 0.7;
        c.orbit = false;
        c.returns = false;
        const pl = t.stats.payload;
        if (pl) {
          // order-sensitive crafting: the fragments carry the payload modifiers
          c.aoe = Math.max(c.aoe, 0) + pl.aoe; c.homing += pl.homing; c.pierce += pl.pierce; c.bounce += pl.bounce;
          c.chain += pl.chain; c.lingering += pl.lingering; c.accel += pl.accel; c.damage *= pl.damageMul; c.knock += pl.knock;
          if (pl.homing > 0) c.life = Math.max(c.life, 1.6);
        }
        if (idx >= 0) { c.hit[0] = idx; c.hitN = 1; }
      }
    }
    if (crit && t.stats.trigger.when === 'crit') this.fireTrigger(t, x, y, z, p.gen, idx);
    if (t.stats.trigger.when === 'hit' && this.rnd() < t.stats.trigger.chance) this.fireTrigger(t, x, y, z, p.gen, idx);
    const spent = t.stats.beside < 1 && p.pierce <= 0; // a Longshot's familiar on its last bite has none to share
    if (p.dupe > 0 && p.kind === 'familiar' && idx >= 0 && !spent && (RUNES.litter ? !this.eAlive[idx] && this.litter(t) < LITTER : RUNES.mitosis ? p.gen === 0 && p.hitN === 2 : !this.eAlive[idx]) && this.familiarCount < MAX_FAMILIARS) {
      const c = this.newProj(t, x, y, z, -p.vx, 3, -p.vz, RUNES.mitosis ? p.gen + 1 : p.gen);
      this.pup(c, p, t);
      this.familiarCount++;
    }
    if (this.relics.twinSouls && !RUNES.twins && p.dupe >= 0 && p.kind === 'familiar' && idx >= 0 && !spent && !this.eAlive[idx] && this.familiarCount < MAX_FAMILIARS && this.rnd() < 0.5) {
      const c = this.newProj(t, x, y, z, p.vz, 3, -p.vx, p.gen);
      this.pup(c, p, t);
      this.familiarCount++;
    }
  }

  /** a familiar split off another, which does not split again itself: when everything it bites dies, two became hundreds. Under a Longshot (`beside`) it shares what bites are left */
  private pup(c: Proj, p: Proj, t: Tower) {
    c.kind = 'familiar'; c.life = 10; c.homing = 8;
    c.pierce = t.stats.beside < 1 ? p.pierce - 1 : 6; c.prey = p.prey; c.preyHp = p.preyHp; c.dupe = -1;
  }

  /** Guard Post: the piece of road beside the Kiln, found once */
  private posted = new Map<number, { x: number; y: number; z: number; tx: number; tz: number }>();
  private postOf(t: Tower) {
    const had = this.posted.get(t.id); if (had && had.tx === t.x && had.tz === t.z) return had;
    let best = this.roadSamples[0], near = Infinity;
    for (const p of this.roadSamples) { const d = (p.x - t.x) ** 2 + (p.z - t.z) ** 2 + 4 * (p.y - t.y) ** 2; if (d < near) { near = d; best = p; } }
    const at = { x: best.x, y: best.y, z: best.z, tx: t.x, tz: t.z }; this.posted.set(t.id, at); return at;
  }
  /** Carrion: every fifth of the dead near a Kiln rises */
  private rise(t: Tower, x: number, y: number, z: number) {
    if ((x - t.x) ** 2 + (z - t.z) ** 2 > CARRION.reach ** 2 || (t.risen = (t.risen ?? 0) + 1) < CARRION.deaths) return;
    t.risen = 0; if (this.familiarCount >= MAX_FAMILIARS) return;
    const c = this.newProj(t, x, y + 0.6, z, 0, 3, 0, 0), s = t.stats;
    c.kind = 'familiar'; c.life = s.path.guard ? GUARD.life : CARRION.life; c.homing = 8; c.returns = false; c.pierce = (s.beside < 1 ? LONG_BITES : FAMILIAR.bites) - 1 + s.pierce + s.bounce; c.sx = x; c.sy = y; c.sz = z; c.age = SUMMON_EXIT_TIME; c.damage *= CARRION.harder;
    this.familiarCount++;
    this.events.push({ t: 'cast', spell: 'meteor', element: t.recipe.element, x0: x, y0: y, z0: z, x1: x, y1: y + 1, z1: z, power: 0.4 });
  }
  /** Powder Kegs: a familiar goes up, and those beside it a moment later */
  private blowUp(p: Proj, t: Tower) {
    const left = Math.max(0, p.pierce);
    this.explode(p.x, p.y, p.z, KEG.radius, p.damage * (KEG.worth + KEG.left * left), p.element, t.id, 1, 2, false);
    for (const q of this.projectiles) if (q.active && q !== p && q.kind === 'familiar' && q.towerId === p.towerId && (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < KEG.next ** 2 && Math.abs(q.y - p.y) < 3) q.life = Math.min(q.life, q.age + KEG.wait);
  }
  /** Standing Stone: rocks on the road; whoever is small stops before them (delay: nobody for ever) */
  rocks: { x: number; y: number; z: number; tx: number; tz: number; path: number; left: number; towerId: number }[] = [];
  private setRock(t: Tower, x: number, z: number, y: number) {
    const { p, s } = this.roadBy(x, y, z), P = { x: 0, z: 0, tx: 0, tz: 0 };
    if (this.rocks.some((r) => r.path === p.road)) return;
    pathPoint(p, s, P); if (hypot2(P.x - x, P.z - z) > 5) return;
    this.rocks.push({ x: P.x, y: floorAt(this.map, P.x, P.z, y + 1), z: P.z, tx: P.tx, tz: P.tz, path: p.road, left: ROCK.secs + ROCK.free, towerId: t.id });
    this.events.push({ t: 'rock', x: P.x, y, z: P.z, radius: ROCK.reach, stay: ROCK.secs, element: t.recipe.element });
  }
  private updateRocks(dt: number) {
    for (let k = this.rocks.length - 1; k >= 0; k--) {
      const r = this.rocks[k]; if ((r.left -= dt) <= 0) { this.rocks.splice(k, 1); continue; }
      if (r.left <= ROCK.free) continue;
      const by = this.led.row(r.towerId);
      this.nearAt(r.x, r.y + 1, r.z, WALL_HALF);
      for (const i of this.query) if ((this.eX[i] - r.x) * r.tx + (this.eZ[i] - r.z) * r.tz < 0.5 && (this.eX[i] - r.x) * r.tx + (this.eZ[i] - r.z) * r.tz > -ROCK.reach && ENEMY_TYPES[this.eType[i]].mass < 6 && !this.aloft(i) && !this.eAir[i] && !this.eStatue[i] && this.delay(i, dt)) { this.eStun[i] = Math.max(this.eStun[i], dt * 2); this.led.shove(i, by); }
    }
  }
  /** Extinction Event: the place it strikes now, and how hard */
  private anvilOf(t: Tower, x: number, z: number, r: number, range: number): { x: number; z: number; n: number } {
    const a = t.anvil;
    if (a && (a.x - t.x) ** 2 + (a.z - t.z) ** 2 < range * range) { this.near(a.x, a.z, r * 0.8); const n = this.query.filter((i) => !this.aloft(i)).length; if (n) { a.n = Math.min(n >= AGAIN.crowd ? AGAIN.most : AGAIN.lone, a.n + 1); return a; } }
    return (t.anvil = { x, z, n: 1 });
  }
  /** how many familiars of this Kiln are about */
  private litter(t: Tower) { let n = 0; for (const p of this.projectiles) if (p.active && p.kind === 'familiar' && p.towerId === t.id) n++; return n; }

  /** Halo on trial: what the next lap of a shot still does to an enemy it has hit before */
  private wane(p: Proj, i: number) {
    const rung = (p.rung ??= []), key = this.eSerial[i];
    let k = 0;
    while (k < rung.length && rung[k] !== key) k += 2;
    if (k === rung.length) rung.push(key, 0);
    return Math.max(WANE.least, Math.pow(WANE.keep, rung[k + 1]++));
  }

  /** Fracture on trial: with nobody else near, its pieces hit the heavy enemy they broke on again */
  private again(t: Tower, i: number, dmg: number, el: ElementId) {
    if (!RUNES.again || i < 0 || !this.eAlive[i] || ENEMY_TYPES[this.eType[i]].mass < 8 || this.nearestExcept(this.eX[i], this.hitY(i), this.eZ[i], 6, null, 0, i) >= 0) return;
    this.hurt(i, dmg * TRIAL.again, el, t.id, false, 1);
  }

  private directHit(t: Tower, idx: number, dmg: number, gen: number, fx: number, fy: number, fz: number, crit = this.rnd() < t.stats.crit, element: ElementId = t.recipe.element, chain = t.stats.chain) {
    if (!this.eAlive[idx]) return;
    const d = crit && dmg === t.stats.damage ? dmg * critOf(t.stats) : dmg;
    const x = this.eX[idx], y = this.hitY(idx), z = this.eZ[idx];
    this.events.push({ t: 'hit', x, y, z, element, size: t.stats.size, crit });
    this.eLastTower[idx] = t.id; // the ground its element marks is this tower's
    // one harpoon carries the element of many shots: three shots' worth of cold, but not a fire three times as hot
    const el = t.stats.stick ? HARPOON.status : 1, cold = t.stats.stick ? 3 : 1;
    this.applyStatus(idx, element, d * el, this.led.row(t.id), element === 'frost' ? cold : 1);
    if (t.recipe.element2) this.applyStatus(idx, t.recipe.element2, d * 0.5 * el, this.led.row(t.id), t.recipe.element2 === 'frost' ? cold : 1);
    // never more than the round itself: a share of a boss's health would outdo every weapon made for bosses
    const giant = t.stats.giantslayer > 0 && gen === 0 ? Math.min(d * CROWD.giantCap, t.stats.giantslayer * this.eMaxHp[idx] * (ENEMY_TYPES[this.eType[idx]].kind === 'boss' ? CROWD.bossShare / CROWD.giantShare : 1)) : 0;
    this.share = this.lift;
    this.hurt(idx, d, element, t.id, crit, gen);
    if (giant > 0) { const own = t.force; t.force = 0; this.hurt(idx, giant, element, t.id, crit, gen, true); t.force = own; } // a share of its health, not of the shot
    if (chain > 0) this.chainFrom(t, x, y, z, idx, chain, d * t.stats.chainFalloff, element, gen);
  }

  /** a Tesla's zap: the first enemy feels a third of it, and the force builds as it jumps on (chainFrom) */
  private zapHit(t: Tower, idx: number, dmg: number, fx: number, fy: number, fz: number, crit: boolean, element: ElementId, chain: number) {
    const x = this.eX[idx], y = this.hitY(idx), z = this.eZ[idx], stood = this.eAlive[idx];
    this.directHit(t, idx, dmg * (t.stats.beside < 1 && !RUNES.jolt ? 1 : TESLA.first), 0, fx, fy, fz, crit, element, 0);
    if (stood && chain > 0) this.chainFrom(t, x, y, z, idx, chain, dmg * t.stats.chainFalloff, element, 0);
  }

  chainFrom(t: Tower, x: number, y: number, z: number, from: number, jumps: number, dmg: number, element: ElementId, gen: number) {
    // Conduct: lightning hops only 5 m, gains jumps from crowds, runs free through live wires (wet or chilled foes)
    // and jolts the towers it passes
    const volt = element === 'lightning' && !this.off(2), S = this.surface;
    let bonus = 0, wire = volt && from >= 0 && this.liveWire(from);
    const cap = Math.min(64, jumps + 1 + (volt ? VERB.maxCrowdJumps : 0));
    const visited = new Int32Array(cap); // per call: hurt() -> kill() -> triggers can re-enter
    let vn = 0;
    if (from >= 0) {
      visited[vn++] = from;
      if (volt) {
        this.touched(from, 2);
        this.jolt(t, this.eX[from], this.hitY(from), this.eZ[from]);
        if (this.eTrait[from] === TRAIT_INSULATED) return;
      }
    }
    let cx = x, cy = y, cz = z;
    const coil = t.recipe.delivery === 'arc';
    for (let j = 0; j < jumps + bonus && vn < cap; j++) {
      const nxt = this.nearestExcept(cx, cy, cz, (volt ? (wire ? VERB.wireHop : VERB.hop) : 7.5) * (coil ? t.stats.path.leap ?? 1 : 1), visited, vn, -1, coil && !!t.stats.path.leap);
      if (nxt < 0) break;
      const span = coil && t.stats.path.leap ? 1 + hypot2(this.eX[nxt] - cx, this.eZ[nxt] - cz) / LEAP.metres : 1;
      visited[vn++] = nxt;
      const nx = this.eX[nxt], ny = this.hitY(nxt), nz = this.eZ[nxt];
      this.events.push({ t: 'arc', x0: cx, y0: cy, z0: cz, x1: nx, y1: ny, z1: nz, element, hop: j + 1 });
      const last = volt && this.eTrait[nxt] === TRAIT_INSULATED;
      if (volt) {
        const k = S.cell(nx, nz, this.eLvl[nxt]);
        if (k >= 0) bonus = Math.min(VERB.maxCrowdJumps, bonus + ((S.crowd[k] / VERB.bodiesPerJump) | 0));
        this.touched(nxt, 2);
        this.jolt(t, nx, ny, nz);
        const w = this.liveWire(nxt);
        if (w && !wire) this.callout('livewire', nx, ny, nz, this.led.chillBy[nxt], this.led.row(t.id), Math.min(dmg, this.eHp[nxt]));
        wire = w;
      }
      this.eLastTower[nxt] = t.id; // before the element: the ground it marks is this tower's
      this.applyStatus(nxt, element, dmg * t.stats.beside * aside(t), this.led.row(t.id));
      if (t.stats.charge > 0) this.charge(nxt, t.stats.charge);
      this.share = t.stats.beside;
      this.jump = true; this.extra = span; this.hurt(nxt, dmg, element, t.id, false, gen + 1); this.jump = false; this.extra = 1;
      if (last) break;
      cx = nx; cy = ny; cz = nz;
      // a Tesla's built-in jumps grow, in any element; crowd, Conductor and other jumps fall off
      if (coil && j < TESLA.jumps - 1) dmg *= TESLA.grow;
      else if (!wire && !(coil && j < TESLA.jumps)) dmg *= 0.92;
    }
  }

  /** who holds this foe for the blast of row `by`: 0 a wall or a spearman; the row of the tower whose black hole has it; -1 nobody else */
  private heldBy(i: number, by: number): number {
    if (by > 0 && this.time - this.eWallT[i] < 0.12) return 0;
    if (this.eGrav[i] > 0 && this.eHeld[i] > 0 && this.eAir[i]) { const s = this.led.thrower(i, by); if (s !== by && s > 0) return s; }
    return -1;
  }
  /** returns the enemies caught in the blast */
  explode(x: number, y: number, z: number, radius: number, dmg: number, element: ElementId, towerId: number, gen: number, knock: number, crit: boolean, keepHits = false): number[] {
    const rest = aside(this.towerById(towerId));
    const slam = this.slam, mine = this.mine; this.slam = 0; this.mine = false;
    this.events.push(mine ? { t: 'explode', x, y, z, element, radius, mine } : slam > 0 ? { t: 'explode', x, y, z, element, radius, slam, stay: SLAM.stay } : this.siege > 0 ? { t: 'explode', x, y, z, element, radius, siege: this.siege, gen } : { t: 'explode', x, y, z, element, radius, gen });
    const by = this.led.row(towerId);
    this.damageBridges(x, z, radius, gen, by);
    const t = this.towerById(towerId);
    this.paintGround(x, y, z, radius, element, dmg * (t?.stats.beside ?? 1), towerId);
    this.nearAt(x, y, z, radius);
    if (this.siege > 0) { let n = 0; for (const i of this.query) if (!this.aloft(i)) this.query[n++] = i; this.query.length = n; } // an orb bursts on the ground, under every flyer
    const hits = keepHits ? this.query.slice() : this.takeQuery();
    let walled = 0, wallD = 0, pulled = 0, pullD = 0, puller = 0;
    const wall = this.bulwarks > 0 && this.raiseWall(hits, x, z), one = this.taker(t, hits), pack = this.pack = this.packs(t, hits.length), press = this.press(hits, element);
    const siege = this.siege; this.siege = 0; // blasts this one sets off are not orbs
    if (t) dmg *= packed(hits.length);
    for (const i of hits) {
      if (this.spareBoss && ENEMY_TYPES[this.eType[i]].kind === 'boss') continue;
      const d = hypot2(this.eX[i] - x, this.eZ[i] - z);
      const cover = wall ? this.behindWall(i) : 1, share = (one < 0 || i === one ? 1 : t!.stats.beside) * pack * (press > 1 && ENEMY_TYPES[this.eType[i]].mass >= 6 ? press : 1); // under 1: a shield is in the way, and braced feet do not leave the ground
      const fall = 1 - 0.45 * clamp(d / radius, 0, 1);
      if (towerId > 0) this.eLastTower[i] = towerId;
      this.applyStatus(i, element, dmg * fall * share * this.coverFor(i, element, cover) * rest, by);
      this.cover = cover; this.share = share;
      const held = this.heldBy(i, by), dealt = this.hurt(i, dmg * fall, element, towerId, crit, gen);
      if (held === 0) { walled++; wallD += dealt; } else if (held > 0) { pulled++; pullD += dealt; puller = held; }
      if (t && t.stats.charge > 0 && this.eAlive[i]) this.charge(i, t.stats.charge);
      if (siege > 0) { if (cover === 1) this.toss(i, x, z, d / radius, siege, element === 'gravity', by); continue; }
      if (mine && element !== 'gravity' && d <= MINE.step && cover === 1) { this.liftUp(i, by); continue; }
      if (!this.eAlive[i]) continue;
      if (slam > 0 && element !== 'gravity') { if (cover === 1) this.pressFlat(i, d / radius, by); continue; }
      if (element === 'gravity') {
        // implosion: drag inward and up
        const def = ENEMY_TYPES[this.eType[i]];
        if (def.mass < 6 && this.eTrait[i] !== TRAIT_CHAINED && !(this.eAir[i] && this.eVy[i] > 0) && this.delay(i, 0.8)) { // never kick a body that is still rising: volleys used to juggle foes 50 m up
          this.touched(i, 3);
          const dx = x - this.eX[i], dz = z - this.eZ[i];
          this.led.shove(i, by);
          this.eAir[i] = 1; this.eVx[i] = dx * 1.6 / def.mass; this.eVz[i] = dz * 1.6 / def.mass; this.eVy[i] = 6 + 4 / def.mass;
        }
      } else if (knock > 0 && cover === 1) this.knock(i, this.eX[i] - x, this.eZ[i] - z, knock * fall, by);
    }
    if (siege > 0) { // who stands just outside is thrown off its feet for a moment
      this.nearAt(x, y, z, radius * SIEGE.brink);
      for (const i of this.query) {
        if (!this.eAlive[i] || this.eAir[i] || this.eDown[i] > 0 || this.ePath[i] < 0 || this.time < this.eSteady[i] || this.eBuried[i] || ENEMY_TYPES[this.eType[i]].mass >= 2 || this.eTrait[i] === TRAIT_CHAINED) continue;
        if (hypot2(this.eX[i] - x, this.eZ[i] - z) <= radius || !this.delay(i, SIEGE.fall)) continue;
        this.eDown[i] = SIEGE.fall; this.eSteady[i] = this.time + SIEGE.fall + SIEGE.steady; this.led.shove(i, by);
      }
    }
    if (walled >= CROWD_HELD) this.led.combo('anvil', 0, by, wallD);
    if (pulled >= CROWD_HELD) this.led.combo('packed', puller, by, pullD);
    if (t && t.stats.trigger.when === 'hit' && hits.length && this.rnd() < t.stats.trigger.chance) this.fireTrigger(t, x, y, z, gen, -1);
    if (this.relics.chainReaction && gen < 5 && this.rnd() < 0.25) {
      const a = this.rnd() * Math.PI * 2;
      this.pending.push({ x: x + Math.cos(a) * radius * 0.8, z: z + Math.sin(a) * radius * 0.8, t: 0.25, damage: dmg * 0.6, radius: radius * 0.8, element, towerId, gen: gen + 1 });
    }
    this.sole = hits.length === 1 ? hits[0] : -1;
    if (!keepHits) { this.dropQuery(); return NO_HITS; }
    return hits;
  }

  /**
   * Corpse Strata: a hill of the dead goes up under the horde. `share` is the part of its own max hp a foe in a crush at
   * the crest loses. The element does what it always does: burns, entombs, infects, throws, rewinds. Returns foes hit.
   */
  hillBlast(at: { x: number; z: number; tx: number; tz: number }, radius: number, share: number, element: ElementId, B: { rim: number; alone: number; crush: number; heavy: number; boss: number }): number {
    const { x, z, tx, tz } = at, y = heightAt(this.map, x, z), S = this.surface;
    this.events.push({ t: 'explode', x, y: y + 1.5, z, element, radius });
    this.events.push({ t: 'land', x, y, z, heavy: true });
    this.nearAt(x, y, z, radius);
    const hits = this.takeQuery();
    let n = 0, mean = 0;
    for (const i of hits) {
      if (!this.eAlive[i] || this.aloft(i)) continue;
      const def = ENEMY_TYPES[this.eType[i]], d = hypot2(this.eX[i] - x, this.eZ[i] - z), near = 1 - (1 - B.rim) * clamp(d / radius, 0, 1);
      const k = S.cell(this.eX[i], this.eZ[i]), tight = B.alone + (1 - B.alone) * Math.min(1, (k >= 0 ? S.crowd[k] : 1) / B.crush);
      const dmg = this.eMaxHp[i] * share * near * tight * (def.kind === 'boss' ? B.boss : def.mass >= 6 ? B.heavy : 1);
      n++; mean += dmg;
      if (this.eStatue[i]) { this.shatterStatue(i, -1, 1); continue; }
      this.hurt(i, dmg, element, -1, false, 5);
      if (!this.eAlive[i]) continue;
      this.applyStatus(i, element, dmg * 0.25, 0, element === 'frost' ? 5 : 1);
      if (!this.eAlive[i] || def.mass >= 6 || this.eStatue[i] || this.eTrait[i] === TRAIT_CHAINED) continue;
      // thrown back the way it came, and outward: off the road's edge if there is one
      const u = (this.eX[i] - x) * -tz + (this.eZ[i] - z) * tx, v = (5 + 8 * near + (i % 5) * 0.5) * (element === 'gravity' ? 1.6 : 1), side = clamp(u * 0.8, -4, 4) * (element === 'gravity' ? 2 : 1);
      this.led.shoveBy[i] = 0;
      this.eAir[i] = 1; this.eVy[i] = 4 + 4 * near + (i % 4) * 0.5;
      this.eVx[i] = -tx * v - tz * side; this.eVz[i] = -tz * v + tx * side;
      this.eShoved[i] = 2; this.eStun[i] = Math.max(this.eStun[i], 0.8);
    }
    this.dropQuery();
    if (n) this.paintGround(x, y, z, radius * 0.7, element, (mean / n) * 0.25, -1);
    return n;
  }

  // ---- shield-wall (TRAIT_BULWARK) ----
  /** living bearers this tick, and `guard` events pushed this tick */
  private bulwarks = 0;
  private guardFx = 0;
  /** bearers facing the blast being resolved: index, x, z, facing x, facing z, blast's distance in front, blast's offset across */
  private wallB: number[] = [];
  /**
   * Which shields face this blast. Whatever stands between a blast and a foe is itself inside the blast, so only
   * the foes it hit need looking at. Positions are kept, so a wall stops the blast that kills its bearer.
   */
  private raiseWall(hits: ArrayLike<number>, x: number, z: number): boolean {
    const W = this.wallB; W.length = 0;
    for (let h = 0; h < hits.length && W.length < 16 * 7; h++) {
      const b = hits[h];
      if (this.eTrait[b] !== TRAIT_BULWARK || !this.eAlive[b] || this.eAir[b] || this.eBuried[b]) continue;
      const fx = Math.sin(this.eYaw[b]), fz = Math.cos(this.eYaw[b]);
      const dx = x - this.eX[b], dz = z - this.eZ[b], front = dx * fx + dz * fz;
      if (front >= -0.35) W.push(b, this.eX[b], this.eZ[b], fx, fz, Math.max(0, front), dx * fz - dz * fx);
    }
    return W.length > 0;
  }
  /** share of the blast that reaches foe i: wallSelf for a bearer facing it, wallSoak if the line crosses a shield, else all */
  private behindWall(i: number): number {
    if (this.eAir[i] || this.aloft(i)) return 1;
    const W = this.wallB;
    if (this.eTrait[i] === TRAIT_BULWARK) { for (let w = 0; w < W.length; w += 7) if (W[w] === i) return VERB.wallSelf; return 1; }
    for (let w = 0; w < W.length; w += 7) {
      const dx = this.eX[i] - W[w + 1], dz = this.eZ[i] - W[w + 2], fx = W[w + 3], fz = W[w + 4];
      const back = -(dx * fx + dz * fz);
      if (back < 0.2 || back > VERB.wallDepth) continue;
      const front = W[w + 5], across = dx * fz - dz * fx;
      if (Math.abs(W[w + 6] + (across - W[w + 6]) * (front / (front + back))) > VERB.wallHalf || Math.abs(across) > VERB.wallHalf + back) continue;
      if (this.guardFx < 8) {
        this.guardFx++;
        const b = W[w], h = ENEMY_TYPES[this.eType[b]].height * 0.6;
        this.events.push({ t: 'guard', x: this.eX[i], y: this.eY[i] + ENEMY_TYPES[this.eType[i]].height * 0.6, z: this.eZ[i], x1: W[w + 1], y1: this.eY[b] + h, z1: W[w + 2] });
      }
      if (!this.wallSeen) { this.wallSeen = true; this.announcements.push('⛨ Shield-wall! It soaks blasts for the enemies behind it. Use shots that pierce, beams or snipers, or land the blast behind it'); }
      return VERB.wallSoak;
    }
    return 1;
  }
  /** the first soaked blast of a run explains itself */
  wallSeen = false;

  /** what is too heavy to throw still gives a step: a fifth of the shove at least, back up its road (never off a bridge), and not again for a while */
  private nudge(i: number, def: (typeof ENEMY_TYPES)[number], v: number, by: number) {
    if (this.ePath[i] < 0 || this.eAir[i] || this.eBuried[i] || this.time < this.eNextShove[i] || !this.delay(i, 0.6 * (1 - MAX_RESIST))) return;
    this.eNextShove[i] = this.time + HEAVY_SHOVE;
    const k = v * Math.max(1 - MAX_RESIST, 1 / def.mass), P = this.tmpP;
    pathPoint(this.map.paths[this.ePath[i]], this.eS[i], P);
    this.eVx[i] = -P.tx * k; this.eVz[i] = -P.tz * k;
    this.eShoved[i] = 0.5; this.touched(i, 3); this.led.shove(i, by);
  }
  private knock(i: number, dx: number, dz: number, power: number, by: number) {
    const def = ENEMY_TYPES[this.eType[i]];
    if (this.eStatue[i]) { this.shatterStatue(i, this.eLastTower[i], 1, by); return; }
    if (this.aloft(i)) return;
    const d = hypot2(dx, dz) || 1;
    if (def.mass >= 6) { this.nudge(i, def, power * 3, by); return; }
    if (!this.delay(i, 0.4)) return;
    this.led.shove(i, by);
    const k = this.surface.cell(this.eX[i], this.eZ[i], this.eLvl[i]);
    const ice = k >= 0 && this.surface.kind[k] === SURF.ICE && this.eTrait[i] !== TRAIT_GRIT;
    if (ice) this.led.combo('blackice', this.surface.by[k], by);
    const imp = (power * 3 * (ice ? VERB.iceKnock : 1)) / def.mass;
    this.eVx[i] += (dx / d) * imp; this.eVz[i] += (dz / d) * imp;
    if (imp > 3.5) { this.eAir[i] = 1; this.eVy[i] = imp * 0.9; }
  }

  /**
   * Throws a body into the air, for anything that strikes hard enough (an orb's blast, a rolling stone). `out` and `up` are the speeds in m/s a
   * goblin gets, away along (dx, dz); a heavier body gets less, by the root of its mass. What is too heavy to throw gives a step, ice breaks, and who has
   * been held up too long stays on its feet. Returns true when it left the ground: it falls, lands, gets hurt and walks on by the rules in enemyAirborne.
   */
  fling(i: number, dx: number, dz: number, out: number, up: number, by: number): boolean {
    if (!this.eAlive[i] || this.eAir[i] || this.eBuried[i] || this.aloft(i)) return false;
    if (this.eStatue[i]) { this.shatterStatue(i, this.eLastTower[i], 1, by); return false; }
    const def = ENEMY_TYPES[this.eType[i]];
    if (def.mass >= 6) { this.nudge(i, def, out, by); return false; }
    const k = (this.eTrait[i] === TRAIT_CHAINED ? 1 - MAX_RESIST : 1) / Math.sqrt(Math.max(1, def.mass)), d = hypot2(dx, dz) || 1;
    if (!this.delay(i, (2 * up * k) / GRAVITY + 0.3)) return false; // the time in the air, and getting up
    this.led.shove(i, by);
    this.eAir[i] = 1; this.ePanic[i] = 0; this.eTossS[i] = this.eS[i]; // it lands no nearer to the gate than this, and must not take a former throw's spot for its own
    this.eVx[i] = (dx / d) * out * k; this.eVz[i] = (dz / d) * out * k; this.eVy[i] = up * k;
    return true;
  }

  /** strength of the orb that is bursting (0: nothing that throws) */
  private siege = 0;
  /**
   * A Siege Orb's throw: up by weight and by how near it stood (`far` 0 at the centre, 1 at the edge), and out to the sides or back up the road, never on
   * towards the gate. Gravity throws towards the centre instead. A body it killed flies the same way. Who has just got up again cannot be thrown.
   */
  private toss(i: number, x: number, z: number, far: number, force: number, inward: boolean, by: number) {
    const def = ENEMY_TYPES[this.eType[i]], alive = this.eAlive[i] === 1;
    if (this.ePath[i] < 0) return; // flyers
    if (def.mass >= 6) { if (alive) this.nudge(i, def, (def.kind === 'boss' ? 0.25 : 1) * SIEGE.stagger * force, by); return; }
    if (alive ? this.eAir[i] || this.time < this.eSteady[i] : !(this.eDying[i] > 0) || this.eFrozen[i] > 0) return;
    const chance = ((i * 7919) % 97) / 97 - 0.5, P = this.tmpP, m = Math.sqrt(Math.max(1, def.mass)); // the same for the same foe, so that nothing random moves
    const up = Math.sqrt(2 * GRAVITY * SIEGE.high * Math.min(SIEGE.most, force) * (1 - SIEGE.edge * clamp(far, 0, 1)) * (1 + 0.4 * chance)), air = (2 * up) / m / GRAVITY;
    let dx = this.eX[i] - x, dz = this.eZ[i] - z;
    const d = hypot2(dx, dz);
    if (d > 0.3) { dx /= d; dz /= d; } else { dx = Math.sin(i * 2.4); dz = Math.cos(i * 2.4); }
    if (inward) { dx = -dx; dz = -dz; }
    pathPoint(this.map.paths[this.ePath[i]], this.eS[i], P);
    // so slow a gun gets a second try at the edge (throwBack had the first)
    if (inward && alive && !this.off(3)) for (const v of [1, -1]) if (this.dropAt(i, this.eX[i] - P.tz * v * 4, this.eZ[i] + P.tx * v * 4) && this.rnd() < VERB.edgeP) { this.hurl(i, -P.tz * v, P.tx * v, by); return; }
    const k = this.surface.cell(this.eX[i], this.eZ[i], this.eLvl[i]), ice = alive && k >= 0 && this.surface.kind[k] === SURF.ICE && this.eTrait[i] !== TRAIT_GRIT;
    if (ice) this.led.combo('blackice', this.surface.by[k], by);
    let reach = ((inward ? Math.min(d, SIEGE.out) : SIEGE.out) * Math.min(SIEGE.most, force) * (1 + 0.6 * chance)) / m;
    let on = (dx * P.tx + dz * P.tz) * reach, side = (dz * P.tx - dx * P.tz) * reach;
    if (on > 0) on *= -0.2; // ahead of the blast: up, and a little back
    else on *= 1; // behind it: far back up the road, so that a hole opens
    if (ice) on *= VERB.iceKnock;
    const lane = (this.eZ[i] - P.z) * P.tx - (this.eX[i] - P.x) * P.tz, drop = side !== 0 && this.dropAt(i, this.eX[i] - P.tz * side * SIEGE.brim, this.eZ[i] + P.tx * side * SIEGE.brim); // only who stood at the brim goes over it
    if (!drop) side = clamp(lane + side, Math.min(lane, -SIEGE.verge), Math.max(lane, SIEGE.verge)) - lane;
    if (drop) { dx = P.tx * on - P.tz * side; dz = P.tz * on + P.tx * side; }
    else { // so far back the road may bend: land on it, not beside it
      const q = pathPoint(this.map.paths[this.ePath[i]], Math.max(1, this.eS[i] + on), { x: 0, z: 0, tx: 0, tz: 0 });
      dx = q.x - q.tz * (lane + side) - this.eX[i]; dz = q.z + q.tx * (lane + side) - this.eZ[i];
    }
    const to = drop ? 0 : (this.map.over !== null ? floorAt(this.map, this.eX[i] + dx, this.eZ[i] + dz, this.eY[i] + 1) : this.groundH(this.eX[i] + dx, this.eZ[i] + dz)) - this.eY[i];
    if (!drop && (Math.abs(to) > 1.5 || (this.map.over !== null && Math.abs(floorAt(this.map, this.eX[i] + dx * 1.4, this.eZ[i] + dz * 1.4, this.eY[i] + 1) - this.eY[i]) > 2))) dx = dz = 0; // no wall, no lower road, and not its very edge
    reach = hypot2(dx, dz);
    const vy = up / m, turns = (1 + ((i * 31) % 5 > 2 ? 1 : 0)) * (i % 3 ? 1 : -1); // some head over heels twice, some backwards
    if (alive) {
      const kind = this.eTrait[i] === TRAIT_CHAINED ? 1 - MAX_RESIST : 1;
      // fling's speeds are a goblin's; the way to go is already in metres here
      if (!this.fling(i, dx, dz, (reach * m) / air, up, by)) return;
      if (inward) this.touched(i, 3);
      this.eKick[i] = vy * kind; this.eTossS[i] = this.eS[i];
      this.eTurn[i] = kind < 1 ? 0.01 : (turns * Math.PI * 2) / air;
      this.delay(i, SIEGE.lie - 0.3 + (ice ? reach / Math.max(1, this.eSpeed[i]) : 0)); // lying there counts against the shared limit too
    } else {
      this.eAir[i] = 1; this.eSpin[i] = 0; this.eVy[i] = vy; this.eVx[i] = dx / air; this.eVz[i] = dz / air;
      this.eTurn[i] = (turns * Math.PI * 2) / air; this.eDying[i] += air;
    }
  }

  /** strength of the stone that is coming down (0: none) */
  private slam = 0;
  /** A Sky Anchor's stone: nobody flies. Near the middle they are pressed to the ground, and one in the air is struck out of it. */
  private pressFlat(i: number, far: number, by: number) {
    if (this.eStatue[i]) { this.shatterStatue(i, this.eLastTower[i], 1, by); return; }
    const def = ENEMY_TYPES[this.eType[i]];
    if (far > SLAM.flat || this.ePath[i] < 0 || this.eBuried[i] || this.eDown[i] > 0 || this.time < this.eSteady[i] || def.mass >= 6 || this.eTrait[i] === TRAIT_CHAINED || !this.delay(i, SLAM.down)) return;
    this.led.shove(i, by);
    if (this.eAir[i]) { this.eVy[i] = Math.min(this.eVy[i], -20); this.eVx[i] *= 0.3; this.eVz[i] *= 0.3; this.eKick[i] = 40; this.eTossS[i] = this.eS[i]; return; } // the blow was the harm, not the fall
    this.eDown[i] = SLAM.down; this.eSteady[i] = this.time + SLAM.down + SLAM.steady;
  }
  /** the blast that is resolved is a mine's */
  private mine = false;
  /** A mine goes off under it: straight up, by weight, and down on the same spot. A body it killed goes the same way. */
  private liftUp(i: number, by: number) {
    const def = ENEMY_TYPES[this.eType[i]], alive = this.eAlive[i] === 1;
    if (this.ePath[i] < 0 || this.eAir[i] || this.eBuried[i] || (!alive && (!(this.eDying[i] > 0) || this.eFrozen[i] > 0))) return;
    if (alive && (this.time < this.eSteady[i] || def.mass >= 6) && !this.eStatue[i]) return;
    const chance = ((i * 7919) % 97) / 97 - 0.5, up = Math.sqrt(2 * GRAVITY * MINE.high * (1 + 0.5 * chance)), vy = up / Math.sqrt(Math.max(1, def.mass)), air = (2 * vy) / GRAVITY;
    if (alive) {
      const kind = this.eTrait[i] === TRAIT_CHAINED ? 1 - MAX_RESIST : 1;
      if (!this.fling(i, 1, 0, 0, up, by)) return;
      this.eKick[i] = vy * kind; this.eTossS[i] = this.eS[i]; this.eTurn[i] = kind < 1 ? 0.01 : (Math.PI * 2 * (i % 2 ? 1 : -1)) / air;
      this.delay(i, MINE.lie);
    } else { this.eAir[i] = 1; this.eSpin[i] = 0; this.eVx[i] = this.eVz[i] = 0; this.eVy[i] = vy; this.eTurn[i] = (Math.PI * 2) / air; this.eDying[i] += air; }
  }
  /** the spell Tempest: for ten seconds it strikes whoever is where it was called down, up to `TEMPEST.most` enemies at a time, the next ones first */
  private tempests: { x: number; y: number; z: number; r: number; power: number; left: number; t: number; from: number }[] = [];
  tempest(x: number, y: number, z: number, r: number, power: number) { const s = { x, y, z, r, power, left: TEMPEST.strokes, t: 0, from: 0 }; this.tempests.push(s); this.thunder(s); }
  private thunder(s: { x: number; y: number; z: number; r: number; power: number; left: number; t: number; from: number }) {
    s.left--; s.t += TEMPEST.every; this.events.push({ t: 'tempest', x: s.x, y: s.y, z: s.z, radius: s.r, secs: TEMPEST.every });
    const all = this.near(s.x, s.z, s.r).slice(), n = Math.min(TEMPEST.most, all.length), bolts = Math.max(1, Math.ceil(n / TEMPEST.bolts));
    let px = 0, py = 0, pz = 0;
    for (let k = 0; k < n; k++) {
      const i = all[(s.from + k) % all.length]; if (!this.eAlive[i]) continue;
      const x = this.eX[i], y = this.hitY(i), z = this.eZ[i], sky = k % bolts === 0;
      // some are struck from the sky, and from each the lightning runs on to a few beside it: more lines than that are only a tangle
      if (sky) this.events.push({ t: 'arc', x0: x + 3, y0: y + 26, z0: z - 2, x1: x, y1: y, z1: z, element: 'lightning', sky: true });
      else if (k % bolts < 3 && (x - px) ** 2 + (z - pz) ** 2 < 144) this.events.push({ t: 'arc', x0: px, y0: py, z0: pz, x1: x, y1: y, z1: z, element: 'lightning', hop: 1 });
      px = x; py = y; pz = z;
      const small = ENEMY_TYPES[this.eType[i]].mass < 6; if (small && this.eAffix[i] === 0) this.eShield[i] = 0; // a Shaman's shields: without this they swallow nearly all of so many light strokes
      if (small && this.delay(i, TEMPEST.stun)) this.eStun[i] = Math.max(this.eStun[i], TEMPEST.stun);
      this.hurt(i, s.power * TEMPEST.share, 'lightning', 0, false, 1);
    }
    if (!n) this.events.push({ t: 'arc', x0: s.x + 3, y0: s.y + 26, z0: s.z - 2, x1: s.x, y1: s.y, z1: s.z, element: 'lightning', sky: true });
    s.from += n;
  }
  private updateCraters(dt: number) {
    for (let k = this.craters.length - 1; k >= 0; k--) if ((this.craters[k].left -= dt) <= 0) this.craters.splice(k, 1);
    for (const c of this.craters) {
      if ((c.tick -= dt) > 0) continue;
      c.tick += 0.25;
      this.nearAt(c.x, c.y, c.z, c.radius);
      const hits = this.takeQuery(), by = this.led.row(c.towerId), dmg = c.dps * 0.25 * packed(hits.length), t = this.towerById(c.towerId);
      for (const i of hits) {
        if (!this.eAlive[i] || this.eAir[i] || this.aloft(i) || this.eBuried[i] || this.eMire[i] - this.time > 0.03) continue; // one crater at a time
        if (this.eMire[i] < this.time - 0.1) this.led.count(by, COL.slowed);
        this.eMire[i] = this.time + 0.27;
        this.hurt(i, dmg * (t ? this.getsThrough(t, i) : 1 - this.eArmor[i]), c.element, c.towerId, false, 3, true); // armour stops the heat as it stops the stone
      }
      this.dropQuery();
    }
  }

  /** Heartquake: small enemies in its circle lie down */
  private shake(t: Tower, r: number) {
    this.events.push({ t: 'quake', x: t.x, y: t.y, z: t.z, radius: r, element: t.recipe.element, towerId: t.id });
    this.nearAt(t.x, t.y + 1.2, t.z, r);
    for (const i of this.query) {
      if (ENEMY_TYPES[this.eType[i]].mass >= 6 || this.aloft(i) || this.eAir[i] || this.eDown[i] > 0 || this.eBuried[i] || this.time < this.eSteady[i] || this.eStatue[i] || !this.delay(i, QUAKE.lie)) continue;
      this.eDown[i] = QUAKE.lie; this.eSteady[i] = this.time + QUAKE.lie + SIEGE.steady; this.led.shove(i, this.led.row(t.id));
    }
  }
  /** Undertow: small enemies in its circle are dragged towards it, less every time (delay) */
  private dragIn(t: Tower, r: number) {
    this.nearAt(t.x, t.y + 1.2, t.z, r);
    const hits = this.takeQuery(), by = this.led.row(t.id);
    for (const i of hits) {
      const dx = t.x - this.eX[i], dz = t.z - this.eZ[i], d = hypot2(dx, dz);
      if (!this.eAlive[i] || d < 3 || ENEMY_TYPES[this.eType[i]].mass >= 6 || this.eAir[i] || this.eBuried[i] || this.eStatue[i]) continue;
      this.knock(i, dx, dz, PULL.force * Math.min(1, d / r), by);
    }
    this.dropQuery();
  }
  private nova(t: Tower, x: number, y: number, z: number, radius: number, dmg: number, gen: number) {
    // a tower's own pulse (gen 0 at its base) is drawn from the obelisk crystal down to its foot
    const own = gen === 0 && x === t.x && z === t.z;
    this.events.push({ t: 'nova', x, y, z, radius, element: t.recipe.element, towerId: own ? t.id : undefined, gy: own ? t.y : undefined });
    this.paintGround(x, y, z, radius, t.recipe.element, dmg * t.stats.beside, t.id);
    this.nearAt(x, y, z, radius);
    const hits = this.takeQuery();
    const crit = this.rnd() < t.stats.crit, by = this.led.row(t.id);
    let walled = 0, wallD = 0, pulled = 0, pullD = 0, puller = 0;
    dmg *= packed(hits.length);
    const one = this.taker(t, hits), pack = this.packs(t, hits.length), press = this.press(hits, t.recipe.element);
    for (const i of hits) {
      const share = (one < 0 || i === one ? 1 : t.stats.beside) * pack * (press > 1 && ENEMY_TYPES[this.eType[i]].mass >= 6 ? press : 1), whole = crit ? dmg * t.stats.critMult : dmg, d = whole * share;
      this.flame = t.stats.heat;
      this.eLastTower[i] = t.id; // before the element: ground lit for nobody burned past the limit on what one tower does to a crowd (spread)
      this.applyStatus(i, t.recipe.element, d, by);
      if (t.recipe.element2) this.applyStatus(i, t.recipe.element2, d * 0.5, by);
      this.share = share;
      const held = this.heldBy(i, by), dealt = this.hurt(i, whole, t.recipe.element, t.id, crit, gen);
      if (held === 0) { walled++; wallD += dealt; } else if (held > 0) { pulled++; pullD += dealt; puller = held; }
      if (t.stats.charge > 0 && this.eAlive[i]) this.charge(i, t.stats.charge);
      if (t.stats.chain > 0 && this.rnd() < 0.15) this.chainFrom(t, this.eX[i], this.hitY(i), this.eZ[i], i, t.stats.chain, d * 0.5, t.recipe.element, gen);
      if (t.stats.knockback > 0 && this.eAlive[i]) this.knock(i, this.eX[i] - x, this.eZ[i] - z, t.stats.knockback, this.led.row(t.id));
    }
    if (t.stats.lingering > 0) {
      const f = this.addField(fieldKindFor(t.recipe.element), t.recipe.element, x, y - 1, z, radius * 0.8, t.stats.lingering * 0.5, t.id);
      // a pulse soaks the ground at full strength: at a field's usual half, its own burn always outshone the ground's
      if (f) (f as Field & { dmg?: number }).dmg = dmg;
    }
    if (walled >= CROWD_HELD) this.led.combo('anvil', 0, by, wallD);
    if (pulled >= CROWD_HELD) this.led.combo('packed', puller, by, pullD);
    if (hits.length) {
      if (t.stats.trigger.when === 'hit' && this.rnd() < t.stats.trigger.chance * 2) {
        const j = hits[(this.rnd() * hits.length) | 0];
        if (this.eAlive[j]) this.fireTrigger(t, this.eX[j], this.hitY(j), this.eZ[j], gen, j);
      }
      if (crit && t.stats.trigger.when === 'crit') this.fireTrigger(t, x, y, z, gen, -1);
    }
    if (t.stats.split > 0 && gen === 0 && hits.length === 1) this.again(t, hits[0], dmg, t.recipe.element);
    if (t.stats.split > 0 && gen < 3) this.ringShards(x, y, z, t.stats.split * 2 * t.stats.splitDepth, dmg * CROWD.fragment, t.recipe.element, t.id, gen + 1, true);
    this.dropQuery();
  }

  private ringShards(x: number, y: number, z: number, n: number, dmg: number, element: ElementId, towerId: number, gen: number, skim = false) {
    const t = this.towerById(towerId);
    if (!t) return;
    if (this.projectiles.length > MANY_SHOTS && n > 3) { const few = Math.ceil(n / 4); dmg *= n / few; n = few; } // thousands in the air already: fewer and as much harder
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const p = this.newProj(t, x, y, z, Math.sin(a) * 22, 1.5, Math.cos(a) * 22, gen);
      p.kind = 'shard'; p.skim = skim; if (t.stats.lone) p.knock = 0; p.size = 0.22; p.damage = dmg; p.aoe = 0; p.life = 0.5; p.pierce = 1; p.bounce = 0;
      p.split = 0; p.splitDepth = 0; p.lobbed = false; p.orbit = false; p.returns = false; p.element = element; p.lingering = 0;
    }
  }

  private meteor(t: Tower, x: number, z: number, radius: number, dmg: number, gen: number, vortex = false, later = 0) {
    const y = floorAt(this.map, x, z); // out of the sky: a deck takes it for the road below
    // falls from the sky back along the tower's aim, so the streak runs the way the telescope points
    const stone = t.recipe.delivery === 'meteor' && gen === 0, delay = (stone ? SLAM.fall : 0.9) + later;
    const yaw = t.recipe.delivery === 'meteor' ? t.aimYaw : Math.atan2(x - t.x, z - t.z);
    const sky = meteorSkyOrigin(x, y, z, yaw, radius, this.tmpE);
    this.events.push({ t: 'meteorWarn', x, y, z, radius, delay, element: t.recipe.element, sx: sky.x, sy: sky.y, sz: sky.z, towerId: gen === 0 ? t.id : undefined, ...(stone ? { slam: true } : {}) });
    if (gen === 0) {
      const o = t.recipe.delivery === 'meteor' ? emitterWorld(t, this.tmpE) : { x: t.x, y: t.y + t.muzzleY, z: t.z };
      this.events.push({ t: 'cast', spell: 'meteor', element: t.recipe.element, x0: o.x, y0: o.y, z0: o.z, x1: x, y1: y + 1, z1: z, power: 1, ...(stone ? { slam: true } : {}) });
    }
    this.pending.push({ x, z, t: delay, damage: dmg, radius, element: t.recipe.element, towerId: t.id, gen });
    if (vortex) this.singularity(x, y + 1.5, z, radius, 3, dmg * 0.2, t.id);
  }

  /** delayed explosion (meteors, player abilities) — respects pause and game speed */
  schedule(x: number, z: number, delay: number, damage: number, radius: number, element: ElementId, towerId = 0, gen = 1, share = 0) {
    this.pending.push({ x, z, t: delay, damage, radius, element, towerId, gen, ...(share ? { share } : {}) });
  }

  singularity(x: number, y: number, z: number, radius: number, life: number, dmg: number, towerId: number) {
    const r = this.relics.eventHorizon ? radius * 1.5 : radius;
    const l = this.relics.eventHorizon ? life * 1.5 : life;
    const f = this.addField('singularity', 'gravity', x, Math.max(y, floorAt(this.map, x, z, y) + 2.2), z, r, l, towerId);
    if (f) (f as Field & { dmg?: number }).dmg = dmg;
  }

  private addField(kind: Field['kind'], element: ElementId, x: number, y: number, z: number, radius: number, life: number, towerId: number): Field | null {
    let f: Field | undefined;
    for (const q of this.fields) if (!q.active) { f = q; break; }
    if (!f) {
      if (this.fields.length >= MAX_FIELDS) return null;
      f = { active: false } as Field;
      this.fields.push(f);
    }
    f.active = true; f.kind = kind; f.element = element; f.x = x; f.y = y; f.z = z;
    f.radius = radius; f.life = life; f.maxLife = life; f.towerId = towerId;
    (f as Field & { tick?: number; dmg?: number }).tick = 0;
    (f as Field & { dmg?: number }).dmg = undefined; // a recycled slot must not keep a previous singularity's damage
    return f;
  }

  private updateFields(dt: number) {
    for (const f of this.fields) {
      if (!f.active) continue;
      f.life -= dt;
      const t = this.towerById(f.towerId);
      const ff = f as Field & { tick?: number; dmg?: number };
      const full = (ff.dmg ?? (t ? t.stats.damage * (t.stats.stick ? 1 : 0.5) * t.stats.embers : 20)) * (t?.stats.beside ?? 1), base = full, by = this.led.row(f.towerId);
      if (f.kind === 'singularity') {
        const ending = f.life <= 0;
        this.nearAt(f.x, f.y, f.z, f.radius * VORTEX_REACH);
        const hits = this.takeQuery(); // hurt() -> kill() reuses this.query
        for (const i of hits) {
          const def = ENEMY_TYPES[this.eType[i]];
          const dx = f.x - this.eX[i], dz = f.z - this.eZ[i];
          const d = hypot2(dx, dz) || 0.01;
          if (ending) {
            // FLING: hurl everything outward and upward
            if (def.mass < 6 && this.eFury[i] <= 0) {
              const sp = (14 + this.rnd() * 8) / Math.sqrt(def.mass);
              this.led.shove(i, by);
              this.castOut(i, -dx / d, -dz / d, sp, 9 + this.rnd() * 8);
            }
            this.hurt(i, base * 2, 'gravity', f.towerId, false, 2);
            continue;
          }
          this.hurt(i, base * 1.2 * dt, 'gravity', f.towerId, false, 2, true);
          this.eFx[i] |= 16;
          this.eGrav[i] = 0.6;
          if (def.mass >= 6) {
            // pinned, but like freeze with a break-free window: back-to-back vortex shots used to
            // hold a shielded juggernaut in place forever and the wave could never end
            if (this.time >= this.eNextHold[i]) {
              this.eStun[i] = Math.max(this.eStun[i], 0.05);
              if (this.eHoldTick[i] !== this.time) { this.eHoldTick[i] = this.time; this.eHeld[i] += dt; }
              if (this.eHeld[i] >= HEAVY_HOLD * (def.kind === 'boss' ? 1 - MAX_RESIST : 1) * this.holdFade(i)) { this.eHeld[i] = 0; this.eNextHold[i] = this.time + HEAVY_BREAK; this.held(i, HEAVY_BREAK); }
            }
            continue;
          }
          // the shared limit counts every second in the hole's grip: one hole holds to its end, hole after hole does not
          if (this.eFury[i] > 0) { if (this.eAir[i] && this.time - this.eGripT[i] < 0.1) this.castOut(i, -dx / d, -dz / d, 2, 5, true); continue; } // let go: it drops, and not ahead of where it was seized
          this.seize(i);
          if (d < f.radius * 0.45 && this.eHoldTick[i] !== this.time) { this.eHoldTick[i] = this.time; if (!this.delay(i, dt)) continue; } // once a tick, however many holes pull
          const pull = (16 / def.mass) * dt;
          if (d < f.radius * 0.45) {
            // caught: lifted into orbit around the core, stunned
            this.led.shoveBy[i] = by;
            this.eAir[i] = 1;
            const tang = 7;
            this.eVx[i] = (dx / d) * 4 + (-dz / d) * tang;
            this.eVz[i] = (dz / d) * 4 + (dx / d) * tang;
            this.eVy[i] = (f.y + 0.6 * Math.sin(this.time * 4 + i) - this.eY[i]) * 4 + GRAVITY * dt;
            this.eHeld[i] += dt;
          } else if (!this.eAir[i]) {
            this.eX[i] += (dx / d) * pull * 3; this.eZ[i] += (dz / d) * pull * 3;
            if (this.eChill[i] <= 0) this.led.count(by, COL.slowed);
            this.eChill[i] = Math.max(this.eChill[i], 2.5); // drag slows them
          } else {
            this.eVx[i] += (dx / d) * pull * 12; this.eVz[i] += (dz / d) * pull * 12;
          }
        }
        this.dropQuery();
        if (ending) this.events.push({ t: 'explode', x: f.x, y: f.y, z: f.z, element: 'gravity', radius: f.radius * 1.2 });
      } else {
        ff.tick = (ff.tick ?? 0) - dt;
        if (ff.tick <= 0) {
          ff.tick = 0.33;
          this.nearAt(f.x, f.y, f.z, f.radius);
          const hits = this.takeQuery(), base = full * packed(hits.length); // burning ground is a crowd's trouble too
          let sparks = 0;
          for (const i of hits) {
            if (this.aloft(i) && f.kind !== 'static') continue; // ground fields miss flyers, unless gravity dragged them down
            switch (f.kind) {
              case 'burn': if (this.eBurn[i] <= 0 || base * 0.6 > this.eBurnDps[i]) this.led.burnBy[i] = by; this.eBurn[i] = Math.max(this.eBurn[i], 1.5); this.eBurnDps[i] = Math.max(this.eBurnDps[i], base * 0.6); this.eFx[i] |= 1; break;
              case 'ice': this.applyStatus(i, 'frost', base, by, 0.8); break;
              case 'venom': this.applyStatus(i, 'poison', base * 0.6, by); break;
              case 'static': if (t && this.rnd() < 0.3) sparks++; break;
              case 'arcane': this.hurt(i, base * 0.25, 'arcane', f.towerId, false, 3, true); break;
              case 'gold': this.eGoldMul[i] = Math.min(VERB.bountyCap, this.eGoldMul[i] + 0.1); this.hurt(i, base * 0.15, 'gold', f.towerId, false, 3, true); break;
            }
          }
          // all sparks of a pool start in its middle and take the same way: a crowd in it makes them stronger, not hundreds
          for (let k = Math.min(sparks, STATIC_SPARKS); k > 0; k--) this.chainFrom(t!, f.x, f.y + 0.5, f.z, -1, 2, (base * 0.5 * sparks) / Math.min(sparks, STATIC_SPARKS), 'lightning', 3);
          this.dropQuery();
        }
      }
      if (f.life <= 0) f.active = false;
    }
  }

  private updatePending(dt: number) {
    for (let k = this.pending.length - 1; k >= 0; k--) {
      const m = this.pending[k];
      m.t -= dt;
      if (m.t > 0) continue;
      this.pending.splice(k, 1);
      const t = this.towerById(m.towerId);
      const y = floorAt(this.map, m.x, m.z) + 0.5;
      // a tower's own meteor (gen 0) can crit like any other shot, and its crits feed On Crit
      const crit = !!t && (m.gen === 0 || !!m.bomb) && this.rnd() < t.stats.crit;
      if (m.bomb && t) { this.siege = 0.5; if (t.stats.path.pit) this.dig(m.x, y - 0.2, m.z, m.radius, t.stats.path.pit, m.element, t.id); }
      const stone = t && t.recipe.delivery === 'meteor' && !m.share ? (m.gen === 0 ? 1 : SLAM.piece) : 0; // the pieces of its Fracture too
      const whole = crit ? m.damage * t!.stats.critMult : m.damage, dmg = stone ? whole * SLAM.blow : whole;
      if (m.share) for (let i = 0; i < this.eCount; i++) if (this.eAlive[i] && hypot2(this.eX[i] - m.x, this.eZ[i] - m.z) < m.radius + ENEMY_TYPES[this.eType[i]].radius && !this.apart(i, y, levelAt(this.map, m.x, m.z))) {
        // a boss loses exactly the share, whatever ice or curse is on him, and the blast below passes him by
        const boss = ENEMY_TYPES[this.eType[i]].kind === 'boss', amp = (this.eFrozen[i] > 0 ? 1.5 : 1) * (this.eAir[i] ? 1.25 : 1) * (this.eVuln[i] > 0 ? 1.3 : 1) * (1 + AFFLICT.curseAmp * this.eCurse[i]);
        this.eShield[i] = 0; // nothing else breaks a ward at one blow
        this.hurt(i, boss ? this.eMaxHp[i] * m.share / amp : Math.max(0, this.eMaxHp[i] * m.share - dmg), m.element, m.towerId, false, m.gen);
      }
      this.spareBoss = !!m.share;
      this.slam = stone; this.whole = this.bell = !!m.toll; this.extra = m.bomb ? RAIN.harder : 1;
      const e2 = stone ? t!.recipe.element2 : undefined, hits = this.explode(m.x, y, m.z, m.radius, dmg, m.element, m.towerId, m.gen, m.toll ? 0 : 4, crit, e2 !== undefined); // the meteor of a Cataclysm Engine pushes nobody: it would break every statue, and all the ice had held would count as its own
      if (e2) for (const i of hits) if (this.eAlive[i]) this.applyStatus(i, e2, dmg * 0.5 * packed(hits.length) * this.pack * (1 - 0.45 * clamp(hypot2(this.eX[i] - m.x, this.eZ[i] - m.z) / m.radius, 0, 1)), this.led.row(t!.id)); // as thin as the blast itself
      this.slam = 0; this.whole = this.bell = false; if (stone === 1 && t!.stats.path.rock) this.setRock(t!, m.x, m.z, y); this.extra = 1;
      if (t && t.stats.split > 0 && m.gen === 0 && !m.share) this.again(t, this.sole, dmg * packed(1), m.element);
      if (stone && this.craters.length < 40) this.craters.unshift({ x: m.x, y, z: m.z, radius: m.radius * SLAM.crater, left: SLAM.stay * stone, tick: 0.25, dps: (whole * SLAM.burn * (t!.recipe.mods.includes('explosive') ? SLAM.embers : 1)) / SLAM.stay, element: m.element, towerId: m.towerId });
      this.spareBoss = false;
      if (t && t.stats.chain > 0 && m.gen < 4) {
        const from = this.nearestExcept(m.x, y, m.z, Math.max(1.5, m.radius), null, 0);
        if (from >= 0) this.chainFrom(t, m.x, y, m.z, from, t.stats.chain, dmg * t.stats.chainFalloff, m.element, m.gen);
      }
      if (crit && t!.stats.trigger.when === 'crit') this.fireTrigger(t!, m.x, y, m.z, m.gen, -1);
      if (t && t.stats.lingering > 0) this.addField(fieldKindFor(m.element), m.element, m.x, y, m.z, m.radius * 0.8, t.stats.lingering, t.id);
      if (t && t.stats.split > 0 && m.gen < 4) {
        // meteor fragments: scatter smaller meteors around the crater
        for (let s = 0; s < t.stats.split; s++) {
          const a = this.rnd() * Math.PI * 2, r = m.radius * (1.2 + this.rnd());
          const q = { x: m.x + Math.cos(a) * r, z: m.z + Math.sin(a) * r, t: 0.35 + this.rnd() * 0.3, damage: m.damage * CROWD.fragment, radius: m.radius * 0.6, element: m.element, towerId: m.towerId, gen: m.gen + 1 + (t.stats.splitDepth > m.gen + 1 ? 0 : 5) };
          this.pending.push(q);
          // visual only: the fragment is flung out of the parent crater along a hop
          this.events.push({ t: 'meteorWarn', x: q.x, y: floorAt(this.map, q.x, q.z), z: q.z, radius: q.radius, delay: q.t, element: q.element, sx: m.x, sy: y + 0.5, sz: m.z });
        }
      }
    }
  }

  // =====================================================================
  // Beams
  // =====================================================================
  /** Cataclysm Engine: a death in reach of `t` */
  private toll(t: Tower) {
    if ((t.tolls = Math.min(TOLLS.deaths, (t.tolls ?? 0) + 1)) < TOLLS.deaths || (t.tollT ?? 0) > 0) return;
    t.tolls = 0; t.tollT = TOLLS.wait;
    const i = GIANT.single.includes(t.recipe.delivery) ? this.strongest() : this.thickest(), s = t.stats, one = s.damage * s.rate * (t.recipe.delivery === 'beam' ? 0.1 : s.projectiles);
    if (i >= 0) this.meteor(t, this.eX[i], this.eZ[i], GIANT.single.includes(t.recipe.delivery) ? TOLLS.narrow : TOLLS.radius, one * TOLLS.worth * (TOLLS.by[t.recipe.delivery] ?? 1), 1); if (i >= 0) { this.pending[this.pending.length - 1].toll = true; for (let k = this.events.length - 1; k >= 0 && k > this.events.length - 4; k--) { const e = this.events[k]; if (e.t === 'meteorWarn') { e.toll = true; break; } } }
  }
  /** the enemy with the most health on the map, or -1 */
  private strongest(): number { let b = -1; for (let i = 0; i < this.eCount; i++) if (this.eAlive[i] && !this.eBuried[i] && (b < 0 || this.eHp[i] > this.eHp[b])) b = i; return b; }
  /** somebody in the thickest crowd on the map, or -1 */
  private thickest(): number {
    const N = GRID_N, c = this.cellStart; let most = 0, best = -1;
    for (let z = 1; z < N - 1; z++) for (let x = 1; x < N - 1; x++) {
      const at = c[z * N + x]; if (c[z * N + x + 1] === at) continue;
      let n = 0; for (let k = -1; k < 2; k++) n += c[(z + k) * N + x + 2] - c[(z + k) * N + x - 1];
      const j = this.cellItems[at];
      if (n > most && this.eAlive[j] && !this.eBuried[j]) { most = n; best = j; }
    }
    return best;
  }
  /** Cataclysm: every so many shots a meteor of the tower's element, worth CATACLYSM_HIT of its hits. `i`: where, or -1 for whoever it would aim at */
  private cataclysm(t: Tower, i: number, hit: number) {
    const s = t.stats;
    if (!s.cataclysmEvery || t.shotCounter % s.cataclysmEvery) return;
    if (i < 0) i = this.pickTarget(t, this.effectiveRange(t));
    if (i >= 0) this.meteor(t, this.eX[i], this.eZ[i], Math.max(4, s.aoe * 1.5), hit * CATACLYSM_HIT, 1);
  }
  /** what a beam counts as a shot: each quarter second it burns */
  private beamShot(t: Tower, i: number, hit: number) {
    const s = t.stats;
    t.shotCounter++;
    if (s.vortexEvery && i >= 0 && t.shotCounter % (s.vortexEvery * 4) === 0) this.singularity(this.eX[i], this.hitY(i), this.eZ[i], 5, 3, s.damage * 0.25, t.id);
    this.cataclysm(t, i, hit);
  }
  /** the Lighthouse of Ruin's own reward: one comet of its ring throws a beam out to the edge of the range, turning with the ring. Whoever it touches takes
   *  a place among the few the ring may burn, so it reaches further and never burns more of them */
  private swept: number[] = []; // nearest first
  private sweep(t: Tower, range: number): number[] {
    const a = cometAngle(t, 0), dx = Math.sin(a), dz = Math.cos(a), c = this.tmpE, out = this.swept; out.length = 0;
    ringPoint(t, ringCentre(t), a, c);
    const ex = t.x + dx * range, ez = t.z + dz * range;
    this.beams.push({ x0: c.x, y0: c.y, z0: c.z, x1: ex, y1: heightAt(this.map, ex, ez) + 1, z1: ez, width: t.stats.size * 0.8, element: t.recipe.element, intensity: 0.8, src: 1 });
    this.near(t.x, t.z, range); const pool = this.inSight(t), along = (i: number) => (this.eX[i] - t.x) * dx + (this.eZ[i] - t.z) * dz;
    for (const i of pool) { const d = along(i); if (d > 0 && d < range && Math.abs((this.eX[i] - t.x) * dz - (this.eZ[i] - t.z) * dx) < 1.2 + ENEMY_TYPES[this.eType[i]].radius) out.push(i); }
    return out.sort((p, q) => along(p) - along(q) || p - q);
  }
  /** Halo on a Focus Lens, on trial: a ring of light round the tower burns the nearest enemies, beside the beam and without its build-up */
  private ringOfLight(t: Tower, dt: number, dps: number, tick: boolean, range: number) {
    const r = t.stats.ring, el = t.recipe.element;
    t.orbitAngle += dt * 1.7;
    this.nearAt(t.x, t.y, t.z, r);
    const hits = this.takeQuery(), far = (i: number) => (this.eX[i] - t.x) ** 2 + (this.eZ[i] - t.z) ** 2;
    hits.sort((a, b) => far(a) - far(b) || a - b);
    const line = t.evolution === LIGHTHOUSE ? this.sweep(t, range) : NO_HITS;
    const on = t.ringOn ??= []; on.length = 0;
    for (const i of [...line, ...hits.filter((q) => !line.includes(q))].slice(0, TRIAL.ringMost)) { // a Focus Lens is not a crowd weapon
      if (!line.includes(i)) on.push(i);
      this.hurt(i, dps * dt * TRIAL.ringPart, el, t.id, false, 1, true);
      if (tick && this.eAlive[i]) this.applyStatus(i, el, dps * 0.25 * TRIAL.ringPart, this.led.row(t.id));
    }
    this.dropQuery();
  }
  private updateBeam(t: Tower, dt: number, range: number, rate: number) {
    const s = t.stats;
    const mx = t.x, my = t.y + t.muzzleY, mz = t.z;
    let dps = s.damage * (rate / 10) * (1 + (s.crit * (s.critMult - 1)));
    t.cooldown -= dt;
    if (t.dark! > 0) { t.dark! -= dt; return; } // Solar Lance: spent
    const tick = t.cooldown <= 0;
    if (tick) t.cooldown = 0.25;
    // the beam leaves the lens (src/sim/muzzles.ts); damage geometry stays on the tower axis (mx, mz)
    const rig = MUZZLE.beam!, lp = this.mzp, mods = t.recipe.mods;
    let oc = 0; for (const m of mods) if (m === 'overcharge') oc++;
    const glow = 1 + 0.35 * oc; // Overcharge: hotter, wider
    if (s.orbit) {
      // lighthouse of death: a sweeping beam that hits everything along its line
      t.orbitAngle += dt * (1.6 + s.accel * 0.5);
      const beams = s.projectiles;
      for (let b = 0; b < beams; b++) {
        const a = t.orbitAngle + (b * Math.PI * 2) / beams;
        const ex = mx + Math.sin(a) * range, ez = mz + Math.cos(a) * range;
        const ey = heightAt(this.map, ex, ez) + 1;
        // beam 0 leaves the lens; the others leave emitter crystals ringed round the head at their own yaw
        muzzlePose(rig, t.level, mods, t.x, t.y, t.z, a, -0.12, lp);
        this.beams.push({ x0: lp.x, y0: lp.y, z0: lp.z, x1: ex, y1: ey, z1: ez, width: s.size * (s.growing > 1 ? 2 : 1) * (1 + 0.2 * oc), element: t.recipe.element, intensity: glow, src: b === 0 ? 0 : 1 });
        this.lineDamage(t, mx, mz, ex, ez, 1.2 * (s.growing > 1 ? 1.8 : 1), dps * dt * HALO_BEAM, tick, dt);
      }
      if (tick) this.beamShot(t, -1, dps * 0.25 * HALO_BEAM);
      t.aimYaw = t.orbitAngle; t.aimPitch = clampPitch(rig, -0.12);
      t.firing = 0.6;
      return;
    }
    if (s.ring > 0) this.ringOfLight(t, dt, dps, tick, range);
    if (t.link !== undefined && t.link >= 0) { const R = this.routeOf(t); if (R) { this.beamRouted(t, R, dt, dps, tick); return; } }
    let target = t.beamTarget;
    if (target < 0 || !this.eAlive[target] || this.eBuried[target] || (this.eX[target] - t.x) ** 2 + (this.eZ[target] - t.z) ** 2 > (range * (s.path.weld ?? 1)) ** 2 || this.unseen(target, t)) {
      target = this.pickTarget(t, range); t.lanceT = t.lanceSum = 0;
      this.beamTurns(t, target);
    }
    if (target < 0) { t.beamRamp = Math.max(0, t.beamRamp - dt * 2); t.aimTarget = -1; return; }
    this.beamHeats(t, target, dt);
    const ramp = 1 + t.beamRamp * (s.growing > 1 ? 1.5 : 1);
    const tx = this.eX[target], ty = this.hitY(target), tz = this.eZ[target];
    // the lens swings fast but not instantly onto a new target; the beam always leaves the lens
    t.aimTarget = target;
    t.aimYaw = turnToward(t.aimYaw, Math.atan2(tx - t.x, tz - t.z), 2 * rig.yawRate * dt);
    muzzlePose(rig, t.level, mods, t.x, t.y, t.z, t.aimYaw, t.aimPitch, lp);
    t.aimPitch = turnToward(t.aimPitch, clampPitch(rig, pitchToward(rig, t.level, mods, Math.max(0.5, hypot2(tx - lp.px, tz - lp.pz)), ty - lp.py)), 2 * rig.pitchRate * dt);
    muzzlePose(rig, t.level, mods, t.x, t.y, t.z, t.aimYaw, t.aimPitch, lp);
    t.muzzleY = lp.y - t.y;
    t.firing = 0.5;
    t.stream = (t.stream ?? 0) + rate * dt;
    if (t.overclock && tick) this.shotFired(t, 1);
    const crossed = s.path.cross === true && this.towers.some((o) => o !== t && o.beamTarget === target && o.recipe.delivery === 'beam' && !(o.disabled > 0) && !(o.dark! > 0));
    if (crossed) { dps *= CROSSED; if (t.force) t.force *= CROSSED; }
    const w = s.size * (0.6 + Math.min(3, t.beamRamp) * 0.35) * (1 + 0.2 * oc) * (crossed ? 1.5 : 1);
    let ex = tx, ey = ty, ez = tz;
    if (s.pierce > 0) {
      // beam continues to full range, hitting everything on the line
      const d = hypot2(tx - mx, tz - mz) || 1;
      ex = mx + ((tx - mx) / d) * range; ez = mz + ((tz - mz) / d) * range; ey = ty;
      this.lineDamage(t, mx, mz, ex, ez, 1, dps * dt * BEAM_LINE, tick, dt); // the build-up belongs to the one it holds
    }
    if (s.ring > 0) nearestComet(t, tx, ty, tz, lp); // with a Halo the beam leaves its ring
    this.beams.push({ x0: lp.x, y0: lp.y, z0: lp.z, x1: ex, y1: ey, z1: ez, width: w, element: t.recipe.element, intensity: (0.6 + Math.min(3, t.beamRamp) * 0.3) * glow, src: 0 });
    this.hurt(target, dps * dt * ramp, t.recipe.element, t.id, false, 0, true);
    if (s.path.lance) this.gather(t, target, (s.damage * rate * dt) / 10, ramp, dt, lp.x, lp.y, lp.z);
    if (tick) {
      if (this.eAlive[target]) this.shine(target, t, dps * 0.25 * ramp);
      this.beamAfflict(target, t, dps * 0.25 * ramp);
      if (s.aoe > 0) this.explode(tx, ty, tz, s.aoe * 0.6, dps * 0.25 * CROWD.splash, t.recipe.element, t.id, 1, s.knockback * 0.3, false);
      if (s.chain > 0) this.chainFrom(t, tx, ty, tz, target, s.chain, dps * 0.25 * 0.6, t.recipe.element, 0);
      if (t.stats.trigger.when === 'hit' && this.rnd() < s.trigger.chance) this.fireTrigger(t, tx, ty, tz, 0, target);
      if (t.stats.trigger.when === 'crit' && this.rnd() < s.crit) this.fireTrigger(t, tx, ty, tz, 0, target);
      if (s.lingering > 0 && this.rnd() < 0.3) this.addField(fieldKindFor(t.recipe.element), t.recipe.element, tx, ty - 1, tz, 2.5, s.lingering, t.id);
      this.beamShot(t, target, dps * 0.25 * ramp);
    }
    // FRACTURE / VOLLEY on beams: the beam forks from the target to neighbours
    const volley = s.projectiles - 1; // Volley forks get their own emitter crystals beside the lens
    const forks = (s.split > 0 ? s.split * s.splitDepth : 0) + volley;
    if (forks > 0) {
      this.nearAt(tx, ty, tz, 8);
      let n = 0;
      const hits = this.takeQuery(); // hurt() -> kill() reuses this.query
      for (const j of hits) {
        if (j === target) continue;
        if (n++ >= forks) break;
        const fx = this.eX[j], fy = this.hitY(j), fz = this.eZ[j];
        if (n <= volley) {
          const side = (n & 1 ? 1 : -1) * rig.twinX * (1 + ((n - 1) >> 1) * 0.6);
          muzzlePose(rig, t.level, mods, t.x, t.y, t.z, t.aimYaw, t.aimPitch, lp, side);
          if (s.ring > 0) nearestComet(t, fx, fy, fz, lp);
          this.beams.push({ x0: lp.x, y0: lp.y, z0: lp.z, x1: fx, y1: fy, z1: fz, width: w * 0.7, element: t.recipe.element, intensity: 0.8 * glow, src: 1 });
        } else this.beams.push({ x0: tx, y0: ty, z0: tz, x1: fx, y1: fy, z1: fz, width: w * 0.6, element: t.recipe.element, intensity: 0.7 * glow, src: 2 });
        const part = n <= volley ? 1 : 0.5; // a Volley's beams are whole ones that never build up, a Fracture's are halves
        this.hurt(j, dps * dt * part, t.recipe.element, t.id, false, 1, true);
        if (tick && this.eAlive[j]) this.shine(j, t, dps * 0.25 * part * ASIDE);
        if (tick) this.beamAfflict(j, t, dps * 0.25 * part);
      }
      this.dropQuery();
    }
  }

  /** the towers a Live Wire's wires end at, nearest first */
  wiresOf(t: Tower): Tower[] {
    const far = (o: Tower) => (o.x - t.x) ** 2 + (o.z - t.z) ** 2, r = (t.stats.path.wire ?? 0) ** 2;
    return this.towers.filter((o) => o !== t && far(o) < r).sort((a, b) => far(a) - far(b) || a.id - b.id).slice(0, WIRE.most);
  }
  private liveWires(t: Tower, dt: number) {
    const ends = this.wiresOf(t); if (!ends.length) return;
    const strike = (t.wireT = (t.wireT ?? 0) - dt) <= 0; if (strike) t.wireT += WIRE.every;
    for (const o of ends) this.currentTo(t, o, strike);
  }
  private currentTo(t: Tower, o: Tower, strike: boolean) {
    const x0 = t.x, z0 = t.z, y0 = t.y + t.muzzleY, x1 = o.x, z1 = o.z, y1 = o.y + Math.max(2, o.muzzleY || 0), len = hypot2(x1 - x0, z1 - z0) || 1, ux = (x1 - x0) / len, uz = (z1 - z0) / len;
    this.beams.push({ x0, y0, z0, x1, y1, z1, width: 0.12, element: t.recipe.element, intensity: 0.5, src: 2 });
    if (!strike) return;
    this.near((x0 + x1) / 2, (z0 + z1) / 2, len / 2 + WIRE.near);
    const hits = this.takeQuery(); let n = 0;
    for (const i of hits) {
      const dx = this.eX[i] - x0, dz = this.eZ[i] - z0, a = dx * ux + dz * uz;
      if (a < 0 || a > len || Math.abs(dx * uz - dz * ux) > WIRE.near + ENEMY_TYPES[this.eType[i]].radius || !this.canHit(t, i)) continue;
      if (n++ < 8) this.events.push({ t: 'arc', x0: x0 + ux * a, y0: y0 + ((y1 - y0) * a) / len, z0: z0 + uz * a, x1: this.eX[i], y1: this.hitY(i), z1: this.eZ[i], element: t.recipe.element, hop: 1 });
      this.eLastTower[i] = t.id; this.applyStatus(i, t.recipe.element, t.stats.damage * WIRE.harder, this.led.row(t.id));
      this.extra = WIRE.harder; this.hurt(i, t.stats.damage * steady(t), t.recipe.element, t.id, false, 1); this.extra = 1;
    }
    this.dropQuery();
  }
  /** Thunderhead: the cloud gathers over the thickest crowd in reach, drifts along with it and strikes */
  private storm(t: Tower, dt: number, range: number) {
    let c = t.cloud; t.cloudT = (t.cloudT ?? 0) - dt;
    if (c && (!this.eAlive[c.i] || this.eSerial[c.i] !== c.serial)) { // whom it followed is dead: the next one near
      const j = this.nearestExcept(c.x, c.y, c.z, CLOUD.next, null, 0);
      if (j >= 0) { c.i = j; c.serial = this.eSerial[j]; } else { c = t.cloud = undefined; t.cloudT = CLOUD.gather; }
    }
    if (!c) {
      if (t.cloudT > 0) return;
      const i = this.pickTarget(t, range, 'crowd'); if (i < 0) { t.cloudT = 0.5; return; }
      t.cloud = { x: this.eX[i], y: this.eY[i], z: this.eZ[i], i, serial: this.eSerial[i] }; return;
    }
    const dx = this.eX[c.i] - c.x, dz = this.eZ[c.i] - c.z, d = hypot2(dx, dz), step = Math.min(d, CLOUD.speed * dt);
    if (d > 1e-6) { c.x += (dx / d) * step; c.z += (dz / d) * step; } c.y += (this.eY[c.i] - c.y) * Math.min(1, dt * 3);
    if (t.cloudT > 0) return;
    t.cloudT += CLOUD.every; if (t.cloudT < 0) t.cloudT = CLOUD.every;
    this.nearAt(c.x, c.y, c.z, CLOUD.wide);
    const hits = this.takeQuery(), full = Math.min(1, CLOUD.few + ((1 - CLOUD.few) * (hits.length - 1)) / (CLOUD.full - 1)), n = Math.min(CLOUD.most, hits.length), from = (this.rnd() * hits.length) | 0;
    for (let k = 0; k < n; k++) {
      const i = hits[(from + ((k * hits.length) / n | 0)) % hits.length]; if (!this.eAlive[i]) continue;
      this.events.push({ t: 'arc', x0: c.x + (this.eX[i] - c.x) * 0.3, y0: c.y + CLOUD.high, z0: c.z + (this.eZ[i] - c.z) * 0.3, x1: this.eX[i], y1: this.hitY(i), z1: this.eZ[i], element: t.recipe.element, hop: 0 });
      this.eLastTower[i] = t.id; this.applyStatus(i, t.recipe.element, t.stats.damage, this.led.row(t.id));
      this.extra = CLOUD.harder; this.hurt(i, t.stats.damage * full * steady(t), t.recipe.element, t.id, false, 1); this.extra = 1;
    }
    this.dropQuery();
  }
  /** Solar Lance: five seconds of heat, and then all of it again at once */
  private gather(t: Tower, i: number, cold: number, ramp: number, dt: number, x: number, y: number, z: number) {
    t.lanceSum = (t.lanceSum ?? 0) + cold * ramp; t.lanceT = (t.lanceT ?? 0) + dt;
    if (t.lanceT < LANCE.gather || !this.eAlive[i]) return;
    const x1 = this.eX[i], y1 = this.hitY(i), z1 = this.eZ[i], sum = Math.min(t.lanceSum * LANCE.times, (cold / dt) * (1 + beamRampCap(t.stats.accel)) * LANCE.most) * (1 + (t.stats.far * hypot2(x1 - t.x, z1 - t.z)) / t.stats.stack);
    t.lanceT = 0; t.dark = LANCE.dark;
    this.events.push({ t: 'lance', x0: x, y0: y, z0: z, x1, y1, z1, element: t.recipe.element }, { t: 'tracer', x0: x, y0: y, z0: z, x1, y1, z1, element: t.recipe.element, heavy: true }, { t: 'explode', x: x1, y: y1, z: z1, element: t.recipe.element, radius: 2.5 });
    this.whole = this.raw = true; this.hurt(i, sum, t.recipe.element, t.id, false, 0, true); this.whole = false;
  }
  /** a blow that has been paid for already: the limit on what one tower does passes it by (spread) */
  /** how much a path lifts the next hits themselves, past the limit on what one tower does */
  private extra = 1;
  private whole = false; private tied = false;
  /** the next hit is the damage it says, whatever its enemy suffers from: no Hex, no ice, nothing a path adds */
  private raw = false;
  /** what a quarter-second of a beam leaves on an enemy: its element, and a second one at half strength */
  private shine(i: number, t: Tower, hit: number) {
    const by = this.led.row(t.id), e2 = t.recipe.element2;
    this.applyStatus(i, t.recipe.element, hit, by);
    if (e2 && this.eAlive[i]) this.applyStatus(i, e2, hit * 0.5, by);
  }
  private lineDamage(t: Tower, x0: number, z0: number, x1: number, z1: number, width: number, dmg: number, tick: boolean, dt: number) {
    const len = hypot2(x1 - x0, z1 - z0) || 1;
    const dx = (x1 - x0) / len, dz = (z1 - z0) / len;
    let passed = 0;
    for (let s = 0; s < len; s += 3.5) {
      const cx = x0 + dx * s, cz = z0 + dz * s;
      this.near(cx, cz, 2.2 + width); this.inSight(t);
      const hits = this.takeQuery();
      for (const i of hits) {
        const ex = this.eX[i] - x0, ez = this.eZ[i] - z0;
        const along = ex * dx + ez * dz;
        if (along < s - 1.75 || along >= s + 1.75) continue;
        const perp = Math.abs(ex * dz - ez * dx);
        if (perp > width + ENEMY_TYPES[this.eType[i]].radius) continue;
        // Lance Tip on a beam: every foe on the line takes a tenth of the heat
        this.hurt(i, dmg * (t.stats.orbit ? 1 : Math.pow(Math.max(0.9, t.stats.keep), passed)), t.recipe.element, t.id, false, 0, true);
        passed++;
        if (tick && this.eAlive[i]) {
          this.shine(i, t, dmg * 4);
          this.beamAfflict(i, t, (dmg / dt) * 0.25);
          if (t.stats.knockback > 0) this.knock(i, dz, -dx, t.stats.knockback * 0.4, this.led.row(t.id));
        }
      }
      this.dropQuery();
    }
  }

  // =====================================================================
  // Triggers (bonus casts) — recursion allowed, bounded by generation + budget
  // =====================================================================
  fireTrigger(t: Tower, x: number, y: number, z: number, gen: number, exclude: number) {
    if (gen >= 3 + this.relics.recursion || t.stats.trigger.chance <= 0) return; // no chance at all: the Vow of Silence
    const s0 = t.stats.trigger; // a bonus cast rests as long as its card says, however fast the shots land
    if (this.triggerBudget <= 0) return;
    if (s0.when !== 'kill' && s0.when !== 'shatter') { if (this.time < (t.castReady ?? 0)) return; t.castReady = this.time + s0.cd; }
    if (t.disabled > 0) return; // silenced by a War Cry, overheated or wrecked: no bonus casts either
    this.triggerBudget--;
    this.stats.triggers++;
    const s = t.stats;
    const dmg = s.damage * Math.pow(0.8, gen) * (t.recipe.delivery === 'beam' ? 2.5 : s.stick ? HARPOON.cast : 1) * (s.trigger.mul ?? 1);
    const ng = gen + 1;
    switch (s.trigger.what) {
      case 'recast': {
        const d = t.recipe.delivery;
        if (d === 'bolt' || d === 'cannon' || d === 'summon') {
          const tgt = this.nearestExcept(x, y, z, 14, null, 0, exclude);
          if (tgt < 0) return;
          this.volley(t, x, y + 0.5, z, tgt, ng, 0.6);
        } else if (d === 'harpoon') { // a second harpoon, thrown from the wound at the enemy next to it
          const j = this.nearestExcept(x, y, z, 14, null, 0, exclude);
          if (j < 0) return;
          this.events.push({ t: 'harpoon', towerId: t.id, x0: x, y0: y + 0.5, z0: z, x1: this.eX[j], y1: this.hitY(j), z1: this.eZ[j], element: t.recipe.element, size: s.size * 0.7, i: j, serial: this.eSerial[j], stick: 2 });
          this.directHit(t, j, s.damage * 0.6 * Math.pow(0.8, gen), ng, x, y, z);
        } else if (d === 'boulder') this.boulders.recast(t, x, y, z, dmg * 0.6, ng);
        else if (d === 'spring') this.plates.recast(t, x, y, z, dmg * 0.6, ng);
        else if (d === 'wrecker') this.wreckers.recast(t, x, y, z, dmg * 0.6, ng);
        else if (d === 'meteor') this.meteor(t, x, z, s.aoe * 0.7, dmg * 0.6, ng);
        else if (d === 'nova') this.nova(t, x, y, z, s.aoe * 0.6, dmg * 0.6, ng);
        else if (d === 'mine') {
          const p = this.newProj(t, x, floorAt(this.map, x, z, y) + 0.15, z, 0, 0, 0, ng); p.kind = 'mine'; p.life = 20;
        } else this.chainFrom(t, x, y, z, exclude, 3 + s.chain, dmg, t.recipe.element, ng);
        break;
      }
      case 'nova': this.explode(x, y, z, 4, dmg * 0.8, t.recipe.element, t.id, ng, s.knockback, false); break;
      case 'singularity': this.singularity(x, y, z, 5, 2.5, dmg * 0.4, t.id); break;
      case 'meteor': {
        const gy = floorAt(this.map, x, z);
        this.events.push({ t: 'meteorWarn', x, y: gy, z, radius: 4.5, delay: 0.6, element: t.recipe.element });
        this.pending.push({ x, z, t: 0.6, damage: dmg * 2, radius: 4.5, element: t.recipe.element, towerId: t.id, gen: ng });
        break;
      }
      case 'chain': this.chainFrom(t, x, y, z, exclude, 5 + s.chain, dmg, t.recipe.element === 'fire' || t.recipe.element === 'frost' ? t.recipe.element : 'lightning', ng); break;
      case 'shards': this.ringShards(x, y, z, 7 + s.projectiles, dmg * 0.2, t.recipe.element, t.id, ng); break;
    }
  }

  // =====================================================================
  // Main tick
  // =====================================================================
  waveGoldMul = 1;
  /** current wave number (siege and melee pressure scale with it, not with run time) */
  waveNo = 1;

  get anyBridgeDown() { return this.bridgeDownCount > 0; }
  private bridgeDownCount = 0;

  /** one step of the battle */
  tick(dt: number) { for (let k = 0; k < STEP_PARTS; k++) this.part(k, dt); }

  /**
   * A step in STEP_PARTS pieces of about the same size, for a game that spreads it over the frames between two steps (Game.frame).
   * Always all of them and in order; the outcome is that of tick(), bit for bit. What is drawn in between must not look at places
   * half a crowd has left already: Blend keeps the last finished ones.
   */
  part(k: number, dt: number) {
    if (k === 0) { this.stepOpens(dt); this.foeAt = 0; this.updateEnemies(dt, this.eCount >> 1); }
    else if (k === 1) this.updateEnemies(dt, 1e9);
    else this.stepCloses(dt);
  }

  private stepOpens(dt: number) {
    this.time += dt;
    for (let k = this.barricades.length - 1; k >= 0; k--) {
      const b = this.barricades[k];
      b.hitT = Math.max(0, b.hitT - dt);
      if (b.hp <= 0) {
        const y = b.y;
        this.events.push({ t: 'explode', x: b.x, y: y + 1, z: b.z, element: 'fire', radius: 3 });
        this.events.push({ t: 'land', x: b.x, y, z: b.z, heavy: true });
        this.barricades.splice(k, 1);
        this.announcements.push('A barricade has been smashed!');
      }
    }
    this.bridgeDownCount = 0;
    for (let b = 0; b < this.bridgeDown.length; b++) {
      if (this.bridgeGrace[b] > 0) this.bridgeGrace[b] = Math.max(0, this.bridgeGrace[b] - dt);
      if (this.bridgeDown[b] <= 0) continue;
      this.bridgeDown[b] -= dt;
      if (this.bridgeDown[b] <= 0) { this.bridgeDown[b] = 0; this.bridgeHp[b] = this.bridgeMax[b]; this.bridgeGrace[b] = BRIDGE_GRACE; this.announcements.push('The Foundry has rebuilt a bridge'); }
      else this.bridgeDownCount++;
    }
    this.triggerBudget = 260; this.breaks = BREAKS;
    // spawner
    this.spawnClock += dt;
    // spawnQueue is sorted by time DESCENDING so the next order is popped from the end in O(1)
    const q = this.spawnQueue;
    if (q.length) this.host = Math.max(this.host, this.aliveCount + q.length);
    const left = this.host > 0 && !q.length ? this.aliveCount / this.host : 1;
    this.big = Math.min(1, this.host / 1000);
    const from = 0.1 + (HURRY_AT - 0.1) * this.big;
    this.run = left < from ? 1 - left / from : 0;
    if (!q.length && !this.aliveCount) this.host = 0;
    while (q.length && q[q.length - 1].at <= this.spawnClock) {
      const o = q.pop()!;
      this.spawnGroupCur = 1 + ((this.waveNo * 977 + o.type * 131 + o.path * 31 + o.affix * 7) % 65535);
      const i = this.spawn(o.type, this.routeFor(o.path), o.affix, o.hpMul, 0, o.equip);
      if (i < 0) { o.at += 0.25; q.push(o); this.spawnGroupCur = 0; break; }
      if (o.lord) this.lords.add(this.eSerial[i]);
    }
    this.spawnGroupCur = 0;
    if (this.map.forks.length) this.closeRoutes();
    this.rebuildGrid();
    this.countCrowd(dt);
    for (const b of this.barricades) { b.atk = 0; b.fx = Math.sin(b.yaw); b.fz = Math.cos(b.yaw); }
    for (const p of this.posts) for (const so of p.soldiers) so.atk = 0;
  }
  private stepCloses(dt: number) {
    this.beams.length = 0; // only towers draw them, further down
    this.crowd.step(dt);
    this.rebuildGrid();
    this.frenzyT = Math.max(0, this.frenzyT - dt);
    if (!this.lastStandUsed && this.lives > 0 && this.lives <= this.maxLives * 0.35) this.lastStand();
    if (this.posts.length) this.updatePosts(dt);
    this.updateTowers(dt);
    this.led.clock(this.towers, this.aliveCount, dt);
    this.boulders.update(dt); this.plates.update(dt);
    this.updateProjectiles(dt);
    this.updateFields(dt);
    this.updatePending(dt);
    if (this.craters.length) this.updateCraters(dt);
    if (this.tempests.length) { for (const s of this.tempests) if ((s.t -= dt) <= 0) this.thunder(s); this.tempests = this.tempests.filter((s) => s.left > 0); }
    if (this.rocks.length) this.updateRocks(dt);
    if (this.ties.length || this.hauls.length) this.updateChains(dt);
    this.surface.update(dt, this.waveActive() ? this.rnd : this.embers);
    this.strata.update(dt);
    this.updateCoins(dt);
    // damage numbers: flush accumulated damage every ~0.3s per enemy
    for (let i = 0; i < this.eCount; i++) {
      if (!this.eAlive[i] || this.eDmgAcc[i] <= 0) continue;
      this.eDmgT[i] += dt;
      if (this.eDmgT[i] >= 0.3) {
        if (this.numbers.length < 300) this.numbers.push({ x: this.eX[i], y: this.eY[i] + ENEMY_TYPES[this.eType[i]].height * this.eScale[i], z: this.eZ[i], amount: this.eDmgAcc[i], crit: !!this.eDmgCrit[i], dull: this.eDmgStop[i] > this.eDmgAcc[i], element: ELEMENT_IDS[this.eLastEl[i]] });
        this.eDmgAcc[i] = 0; this.eDmgT[i] = 0; this.eDmgCrit[i] = 0; this.eDmgStop[i] = 0;
      }
    }
    if (this.aliveCount > this.stats.maxOnScreen) this.stats.maxOnScreen = this.aliveCount;
  }

  /** for the renderer: consume per-frame outputs */
  drain() {
    const out = { events: this.events, numbers: this.numbers };
    this.events = [];
    this.numbers = [];
    return out;
  }

  /** what still burns after a wave spreads by dice of its own: no save holds the ground, and a run gone on with throws none for it */
  private embers = mulberry32(1);
  waveActive() { return this.spawnQueue.length > 0 || this.aliveCount > 0; }

  /**
   * Canonical start of a wave: reseed the sim RNG from (seed, wave) and, with the field clear, reset
   * the slot allocator. A run loaded from its pre-wave save then plays the wave out exactly as the
   * original would (the RNG stream and the death-order of free slots are not part of the save).
   */
  beginWave(seed: number, wave: number) {
    this.rnd = mulberry32(seed * 7919 + wave * 104729 + 13);
    this.keystoneCarried = false; this.keystonePity = 0; this.leakFrac = 0; this.through = []; this.aimScan = 0;
    if (this.aliveCount === 0) {
      this.host = this.run = this.big = 0; this.histClock = 0; this.histAt = 0; this.calloutAt = {}; this.piles.length = 0; this.coinScan = 0;
      // nothing of the last fight that a save does not hold: a run gone on with has none of it
      for (const t of this.towers) { t.joltAt = 0; t.bank = 0; t.wireT = t.cloudT = t.vast = t.vastT = t.stray = t.marks = 0; t.cloud = t.fan = t.fanMid = t.fanWide = t.prey = t.lit = t.flung = undefined; t.over = undefined; t.leadTo = t.lead; }
      this.stuck.clear(); this.winched.clear(); this.ties.length = this.hauls.length = this.rocks.length = this.craters.length = this.tempests.length = 0; this.arcTrigReady.clear();
      for (const p of this.projectiles) { p.hit.fill(-1); p.target = -1; p.hunt = undefined; p.prey = 0; if (p.rung) p.rung.length = 0; } // whom a familiar or a mine knew is dead: the new enemies in their places are nobody it has bitten
      this.crowd.reset(); this.boulders.reset(); this.plates.reset(); this.wreckers.reset();
      this.surface.reset(this.strata.on); // not saved: a loaded run starts the wave on the same clean ground
      this.free.length = 0;
      for (let i = MAX_ENEMIES - 1; i >= 0; i--) this.free.push(i);
      this.eDying.fill(0, 0, this.eCount);
      this.eCount = 0;
    }
  }

  /** runtime state a run save needs beyond what the game layer records (see Game.autosave) */
  /** everyone still on the field, for a save taken as the next wave is called on top of this one. What burns or slows them is not kept */
  saveHorde(): number[][] {
    const out: number[][] = [];
    for (let i = 0; i < this.eCount; i++) if (this.eAlive[i]) out.push([this.eType[i], this.ePath[i], this.eAffix[i], this.eTrait[i], Number(this.lords.has(this.eSerial[i])), this.eBuried[i], this.ePhase[i],
      ...[this.eS[i], this.eHp[i], this.eMaxHp[i], this.eShield[i], this.eX[i], this.eZ[i], this.eSpeed[i], this.eArmor[i], this.eCarry[i], this.eWardN[i]].map((v) => Math.round(v * 100) / 100)]);
    return out;
  }
  loadHorde(all: number[][]) {
    for (const [type, path, affix, trait, lord, buried, phase, s, hp, max, shield, x, z, speed, armor, carry, grown] of all) {
      const i = this.spawn(type, Math.max(0, path), affix, 1, s, trait);
      if (i < 0) return;
      this.eMaxHp[i] = max; this.eHp[i] = Math.max(0.01, hp); this.eShield[i] = shield; this.eX[i] = x; this.eZ[i] = z; this.eSpeed[i] = speed; this.eArmor[i] = armor < 1 ? Math.min(this.armorOf(i), armor) : this.armorOf(i); // a save from when armour was a flat number
      this.eBuried[i] = buried; this.ePhase[i] = phase; this.eCarry[i] = carry;
      this.eWardN[i] = grown ?? 0;
      if (lord) this.lords.add(this.eSerial[i]);
    }
  }

  snapshot() {
    const row = new Map<number, number>(); // enemies get new serials from a save: until then they go by their place in saveHorde()
    for (let i = 0; i < this.eCount; i++) if (this.eAlive[i]) row.set(this.eSerial[i], row.size);
    const place = (i: number) => (i >= 0 && this.eAlive[i] ? row.get(this.eSerial[i])! : -1);
    const rows = (r: number[] = []) => r.flatMap((q, k) => (k % 2 === 0 && row.has(q) ? [row.get(q)!, r[k + 1]] : []));
    const shots = this.projectiles.filter((p) => p.active).slice(-1500), first = (serial: number) => (row.has(serial) ? row.get(serial)! + 1 : 0); // 0: nobody
    return {
      corpses: this.strata.on ? this.surface.saveCorpses() : [], corpseHues: this.strata.on ? this.strata.hueSave() : [], torches: this.strata.torches,
      ledger: this.led.save(),
      dice: this.rnd.at?.(), aimScan: this.aimScan, time: this.time, spawnClock: this.spawnClock, goldLooted: this.goldLooted, frenzyT: this.frenzyT, nextTowerId: this.nextTowerId,
      bridgeHp: [...this.bridgeHp], bridgeMax: [...this.bridgeMax], bridgeDown: [...this.bridgeDown], bridgeGrace: [...this.bridgeGrace], bridgesBroken: this.stats2.bridgesBroken,
      towers: this.towers.map((t) => ({ id: t.id, cooldown: t.cooldown, heat: t.heat, overclock: t.overclock, disabled: t.disabled, timer: t.timer, shotCounter: t.shotCounter, orbitAngle: t.orbitAngle, beamTarget: t.beamTarget, beamRamp: t.beamRamp, beamKept: t.beamKept, beamKeptAt: t.beamKeptAt, link: t.link, aimYaw: t.aimYaw, aimPitch: t.aimPitch, muzzleY: t.muzzleY, damageDealt: t.damageDealt,
        joltAt: t.joltAt, bank: t.bank, charge: t.charge, refracts: t.refracts, catalystN: t.catalystN, saved: t.saved, grown: t.grown, tolls: t.tolls, tollT: t.tollT, shells: t.shells, risen: t.risen, anvil: t.anvil && { ...t.anvil }, lanceT: t.lanceT, lanceSum: t.lanceSum, dark: t.dark, castReady: t.castReady, spin: t.spin, spinHeat: t.spinHeat, vent: t.vent, lastShot: t.lastShot, way: t.way, held: t.held, balls: t.balls?.map((b) => ({ ...b, hit: [], at: [] })), lead: t.lead, stream: t.stream, dealt: t.dealt, prey: t.prey?.filter((q) => row.has(q)).map(first), stray: t.stray, lensTarget: t.lensTarget })),
      posts: this.posts.map((p) => ({ id: p.id, soldiers: p.soldiers.map((so) => ({ ...so })) })), postId: this.postId,
      barricades: this.barricades.map((b) => ({ id: b.id, yaw: b.yaw, hp: b.hp })), barricadeId: this.barricadeId, smelterId: this.smelterId,
      // at most 1500 shots in flight, which keeps the save well inside the localStorage quota
      projectiles: shots.map((p) => ({ ...p, hit: Array.from(p.hit, place), target: p.kind === 'mine' && p.target >= 0 && !this.eAlive[p.target] ? MAX_ENEMIES - 1 : place(p.target), /* a mine that has clicked goes off, whoever stepped on it may be dead */
        rung: rows(p.rung), hunt: p.hunt !== undefined && this.same(p.hunt, p.huntS!) ? place(p.hunt) : undefined, huntS: first(p.huntS ?? 0), prey: first(p.prey) })),
      fields: this.fields.filter((f) => f.active).map((f) => ({ ...f })),
      chords: [...this.chords].map(([id, c]) => ({ ...c, id, p: shots.indexOf(c.p) })).filter((c) => c.p >= 0),
      pending: this.pending.map((m) => ({ ...m })), stones: this.boulders.save(),
    };
  }

  /** apply a snapshot() after the game layer has re-placed towers, barricades and posts in saved order */
  restore(s: ReturnType<World['snapshot']>) {
    this.surface.loadCorpses(s.corpses ?? []); this.strata.hueLoad(s.corpseHues ?? []); this.strata.torches = s.torches ?? this.strata.torches;
    if (s.dice !== undefined) this.rnd = mulberry32(s.dice); this.aimScan = s.aimScan ?? 0; // between two waves too, a familiar flies out the same way
    this.time = s.time; this.spawnClock = s.spawnClock; this.goldLooted = s.goldLooted ?? 0; this.frenzyT = s.frenzyT;
    this.bridgeHp = [...s.bridgeHp]; this.bridgeMax = [...s.bridgeMax]; this.bridgeDown = [...s.bridgeDown]; this.bridgeGrace = [...s.bridgeGrace];
    this.stats2.bridgesBroken = s.bridgesBroken;
    const serial = (n = 0) => (n > 0 ? n - 1 + this.serialNext : 0);
    s.towers.forEach((st, k) => { const t = this.towers[k]; if (t) for (const [q, v] of Object.entries(st)) if (v !== undefined) (t as unknown as Record<string, unknown>)[q] = v; });
    for (const t of this.towers) if (t.prey) t.prey = t.prey.map(serial);
    this.towers = [...this.towers]; // ids changed: invalidate the id lookup
    this.nextTowerId = s.nextTowerId;
    this.lensCache.clear(); this.recompileAll(); // a Prism's strength is kept by its number, and some paths and laws go by who is linked to whom
    s.posts.forEach((sp, k) => { const p = this.posts[k]; if (p) { p.id = sp.id; p.soldiers = sp.soldiers.map((so) => ({ ...so })); } });
    this.postId = s.postId;
    s.barricades.forEach((sb, k) => { const b = this.barricades[k]; if (b) Object.assign(b, sb); });
    this.barricadeId = s.barricadeId; this.smelterId = s.smelterId;
    this.projectiles = s.projectiles.map((p) => ({ ...p, hit: Int32Array.from(p.hit), rung: Array.isArray(p.rung) ? p.rung.map((q, k) => (k % 2 ? q : q + this.serialNext)) : [], huntS: serial(p.huntS), prey: serial(p.prey) }) as Proj); // loadHorde() comes next and hands out these serials
    this.chords = new Map((s.chords ?? []).map(({ id, ...c }) => [id, { ...c, p: this.projectiles[c.p] }]));
    this.familiarCount = this.projectiles.filter((p) => p.kind === 'familiar').length;
    this.fields = s.fields.map((f) => ({ ...f }));
    this.pending = s.pending.map((m) => ({ ...m })); this.boulders.load(s.stones ?? []);
  }
}

const NO_HITS: number[] = [];
const ELEMENT_IDS = Object.keys(ELEMENTS) as ElementId[];
/** how many times the damage a lens's extra copies carry together */
/** an angle brought back to -π..π */
const bend = (a: number) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
const lensCopies = (L: Lens) => (L.fan > 1 ? L.fan * FAN_SHARE : 1) * (1 + L.twin);
/** enemy types the ledger counts as bosses */
const HEAVY = ENEMY_TYPES.map((d) => d.kind === 'boss' || d.kind === 'juggernaut');

export function fieldKindFor(el: ElementId): Field['kind'] {
  switch (el) {
    case 'fire': return 'burn';
    case 'frost': return 'ice';
    case 'poison': return 'venom';
    case 'lightning': return 'static';
    case 'gravity': return 'singularity';
    case 'gold': return 'gold';
    default: return 'arcane';
  }
}

function structuredCloneRecipe(r: Recipe): Recipe {
  return { ...r, mods: [...r.mods] };
}

export { DELIVERIES };
