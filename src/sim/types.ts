// Contract between the simulation (src/sim/world.ts) and the renderer (src/render/*).
// The renderer only READS these; it never mutates simulation state.
import type { Ball, Flung } from './wrecker';
import type { ElementId, Recipe, DeliveryId, TargetMode } from './components';
import type { TowerStats } from './recipe';

export const MAX_ENEMIES = 20000;

/** Structure-of-arrays horde, indexed 0..world.eCount-1; check eAlive[i]. */
export interface HordeView {
  eCount: number; // high-water mark of used slots
  eAlive: Uint8Array; // 1 alive, 0 free slot
  eType: Uint8Array; // index into ENEMY_TYPES
  eX: Float32Array; eY: Float32Array; eZ: Float32Array; // feet position (world metres)
  eYaw: Float32Array; // facing (radians, 0 = +z)
  eHp: Float32Array; eMaxHp: Float32Array;
  eScale: Float32Array; // model scale multiplier (champions are larger)
  eAnim: Float32Array; // walk-cycle phase (radians, advances with distance walked)
  /** it flies at this moment (not when dragged down to the road) */
  aloft?(i: number): boolean;
  eAir: Uint8Array; // 1 while airborne (thrown by gravity/knockback): renderer tumbles the model
  eSpin: Float32Array; // tumble angle while airborne
  eFlash: Float32Array; // 0..1 hit flash, decays
  eFrozen: Float32Array; // seconds left frozen (render as ice-encased, animation paused)
  eChill: Float32Array; // 0..5 chill stacks (blue tint)
  eBurn: Float32Array; // seconds of burning left (fire tint + flame particles)
  ePoison: Float32Array; // venom stacks (green tint)
  eShield: Float32Array; // shield hp (draw bubble when > 0)
  eAffix: Uint16Array; // AFFIX bit flags
  eBuried: Uint8Array; // burrower underground (draw a dirt mound only)
  eDying: Float32Array; // >0: death animation time remaining (slot is not alive; renderer may fade it)
  // optional render cues (World provides them; test fakes may omit them)
  eVuln?: Float32Array; // seconds left vulnerable (ground sigil)
  ePhase?: Uint8Array; // boss phase 0..2 (1+ enraged: ground aura)
  eShoved?: Float32Array; // seconds it is still sliding back from a shove (a heavy staggers)
  eDown?: Float32Array; // seconds it still lies where an orb threw it; over the last RISE of them it gets up
  eTurn?: Float32Array; // how fast a thrown body turns head over heels, radians a second; 0 = it was not thrown
  eShock?: Float32Array; // seconds of shock crackle left (lightning hits)
  eGrav?: Float32Array; // seconds of gravity swirl left (gravity hits / vortex pull)
  eBleedN?: Uint8Array; // Bleed stacks 0..10 (blood drips)
  eCurse?: Float32Array; // Curse stacks 0..10 (hex mark over the head)
}

export interface Tower {
  id: number;
  recipe: Recipe;
  stats: TowerStats;
  x: number; y: number; z: number; // base position on the ground
  muzzleY: number; // height of the firing crystal above y
  level: number;
  xp: number;
  kills: number;
  damageDealt: number;
  cooldown: number;
  heat: number; // 0..100
  overclock: boolean;
  disabled: number; // seconds left disabled (overheated explosion)
  aimYaw: number; // turret yaw (atan2(dx, dz)); the sim turns it at the rig's rate (src/sim/muzzles.ts)
  aimPitch: number; // barrel elevation, already clamped to the rig's limits (cannon: launch angle)
  /** enemy slot the turret is tracking between shots (-1: none); visual aim only, never gates a shot */
  aimTarget?: number;
  /** world time this tower last held its fire because censer smoke hid every foe in range (tower panel) */
  blindT?: number;
  /** world time it last had to search for a target through censer smoke, at VERB.murkRate of its pace */
  murkT?: number;
  firing: number; // 0..1 recoil/flash pulse, decays
  orbitAngle: number;
  /** Halo on a Focus Lens: the enemies its ring of light burns this tick (drawn by FxRenderer.halo) */
  ringOn?: number[];
  shotCounter: number;
  timer: number;
  beamTarget: number; // enemy index or -1
  beamRamp: number;
  /** a Focus Lens's heat on the last ogre or heavier it held, and the world time it let go: the next one starts with it, a little cooler */
  beamKept: number; beamKeptAt: number;
  mutation?: string;
  evolution?: string;
  dmgMul?: number; // permanent multiplier (mutation)
  specs?: string[]; // specialisation ids, one per tier
  cores?: string[]; // socketed harvested cores
  /** number of Resonance Crystals amplifying this tower */
  resonance?: number;
  /** siege: heavy foes batter roadside towers; a wrecked tower is silent until the wave ends */
  hp?: number;
  maxHp?: number;
  wrecked?: boolean;
  /** why it is silent while `disabled` runs: it overheated, or a War Cry. Read only then */
  hush?: 'heat' | 'cry';
  hitT?: number;
  /** Refraction Circuits (src/sim/refraction.ts): id of the Prism this tower is routed into (-1 / undefined: fires directly) */
  link?: number;
  /** Prisms only: the enemy slot the lens is aiming routed shots at (-1: none) */
  lensTarget?: number;
  /** Prisms only: shots refracted so far */
  refracts?: number;
  /** Prisms with Afterimage: echoes stored */
  charge?: number;
  /** Jolt: world time before which a lightning chain cannot charge this tower again, and seconds of double speed banked */
  joltAt?: number;
  bank?: number;
  targetMode: TargetMode;
  /** Boulder Cradle: the way its stones take (Course.key); Spring Plate: where its plate lies and how it is turned (Throw.key); Wrecking Ball: where it hangs and the line it swings along (Line.key); -1 the best there is */
  way?: number;
  /** Boulder Cradle: seconds a loaded stone has waited for more of them to come along */
  held?: number;
  /** Wrecking Ball: its balls as they hang now (src/sim/wrecker.ts); Seeker: metres its boom is turned along the road, and is turning to */
  balls?: Ball[]; lead?: number; leadTo?: number; /** Wrecking Ball: how many it may still send over an edge, and who is in the air */ over?: number; flung?: Flung[];
  /** Spin-Up Barrels: 0..1 wind-up, heat at full spin (0..100) and seconds left venting */
  /** Ambush: seconds saved up. Sweep: the middle of its fan (yaw), found once */
  saved?: number; fan?: number; /** Sweep: the middle of what it sprays now, off its fan's own, and half its width */ fanMid?: number; fanWide?: number; /** Lone Giant: seconds it has grown. Cataclysm Engine: deaths counted */ grown?: number; tolls?: number; /** seconds until its next meteor may come */ tollT?: number; /** Live Wire: seconds to its next stroke. Thunderhead: its cloud, and seconds until it strikes or gathers */ wireT?: number; cloud?: { x: number; y: number; z: number; i: number; serial: number }; cloudT?: number; /** Carrion: deaths counted */ risen?: number; /** Extinction Event: where it strikes, and how often in a row it has */ anvil?: { x: number; z: number; n: number }; /** Solar Lance: seconds on its enemy, what it dealt there, seconds it stays dark */ lanceT?: number; lanceSum?: number; dark?: number; /** The Big One: shells saved, how many shots' worth is in the air, and until when */ shells?: number; vast?: number; vastT?: number;
  /** shots in the stream (STREAM): each shot adds one, and they drain away */
  stream?: number;
  /** Harpoon Gun: the enemies its last harpoons were aimed at (serials, newest first), and what is left of the damage one harpoon does to everybody else together */
  prey?: number[]; /** how many of them its last harpoons were aimed at */ marks?: number; stray?: number;
  /** its own output over the last two shots, and the damage it has really dealt in that time (World.spread) */
  force?: number; dealt?: number;
  /** world time from which its trigger may cast again */
  castReady?: number;
  spin?: number; spinHeat?: number; vent?: number; lastShot?: number;
  /** Catalyst: hits landed (every 4th detonates) */
  catalystN?: number;
  /** Catalyst on trial: whom it set off and until when not again: eSerial, time, eSerial, time... */
  lit?: number[];
}

export interface Projectile {
  active: boolean;
  element: ElementId;
  element2?: ElementId;
  /** Crawlers: it has gone off once */ again?: boolean;
  /** White Light: every element it carries (a bit for each) */ all?: number;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  size: number;
  life: number;
  age: number;
  /** visual style hint for the renderer */
  kind: 'bolt' | 'orb' | 'shard' | 'familiar' | 'mine';
  /** render-only mod look bits (PSTYLE): pierce spear, split fork, homing rune, bounce spark, giant, explosive */
  style?: number;
  gen: number; // recursion generation (0 = fired by a tower)
  towerId: number;
  // render-only trail helpers
  px: number; py: number; pz: number;
  /** render-only: where a mine / familiar left its tower (launcher lip, kennel door); see src/sim/muzzles-area.ts */
  sx?: number; sy?: number; sz?: number;
}

/** A persistent area: black hole, burning ground, frost patch, venom cloud, static field, mine. */
export interface Field {
  active: boolean;
  kind: 'singularity' | 'burn' | 'ice' | 'venom' | 'static' | 'arcane' | 'gold';
  element: ElementId;
  x: number; y: number; z: number;
  radius: number;
  life: number;
  maxLife: number;
  towerId: number;
}

export type FxEvent =
  | { t: 'hit'; x: number; y: number; z: number; element: ElementId; size: number; crit: boolean }
  /** a shot or a piece of one that came down on bare rock, far from road and enemies */
  | { t: 'thud'; x: number; y: number; z: number; element: ElementId; size: number }
  /** siege: a Siege Orb burst here, this strong (1: a plain one) */
  | { t: 'explode'; x: number; y: number; z: number; element: ElementId; radius: number; /** over 0: a piece of a shot */ gen?: number; siege?: number; /** a Sky Anchor's stone came down: 1 the stone itself, less a piece of it. The seconds its crater glows */ slam?: number; stay?: number; /** a mine: the blast goes straight up */ mine?: boolean }
  /** somebody stepped on a mine: it goes off in a moment */
  | { t: 'click'; x: number; y: number; z: number; element: ElementId }
  /** a Siege Orb is on its way: where it will come down, how wide it bursts, and in how many seconds */
  | /** Ricochet Rounds: a round leaves a tower's wall that way */ { t: 'ricochet'; x: number; y: number; z: number; dx: number; dy: number; dz: number; element: ElementId }
  | /** Cluster Shells: the shell opens */ { t: 'airburst'; x: number; y: number; z: number; element: ElementId; radius: number }
  | /** Lone Giant: it has grown a stage (1 to 5) */ { t: 'grow'; towerId: number; stage: number }
  | /** The Big One: all n shells it saved leave at once */ { t: 'hoard'; towerId: number; n: number }
  | /** Solar Lance: the blow */ { t: 'lance'; x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; element: ElementId }
  | /** Whaler: a chain between two enemies (slot and serial) */ { t: 'tie'; a: number; sa: number; b: number; sb: number; secs: number; element: ElementId }
  | /** Winch: an enemy dragged back */ { t: 'haul'; towerId: number; i: number; serial: number; secs: number; element: ElementId }
  | /** Heartquake: the great pulse */ { t: 'quake'; x: number; y: number; z: number; radius: number; element: ElementId; towerId: number }
  | /** Standing Stone: a rock on the road */ { t: 'rock'; x: number; y: number; z: number; radius: number; stay: number; element: ElementId }
  | /** Crater: a pit whose edge has to be climbed */ { t: 'pit'; x: number; y: number; z: number; radius: number; stay: number; element: ElementId }
  | { t: 'lob'; x: number; y: number; z: number; radius: number; delay: number; element: ElementId }
  /** hop: 0 = leaves the tower, 1.. = chain jump n between enemies */
  | { t: 'arc'; x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; element: ElementId; hop?: number; /** a bolt of the spell Tempest, out of the sky */ sky?: boolean }
  /** a Tempest strikes: how far it reaches, and seconds until the next stroke */
  | { t: 'tempest'; x: number; y: number; z: number; radius: number; secs: number }
  | { t: 'death'; x: number; y: number; z: number; type: number; element: ElementId; scale: number; fell?: boolean }
  /** a shield-wall took the brunt of a blast for the foe at x,y,z; x1,y1,z1 is the bearer. Render only, at most 8 a tick */
  /** a geared foe shrugged off a hit of the element it is armed against. Render only: once a second per foe, at most 6 a tick */
  /** a hit on armour: most of it stopped, or `through` it */
  | { t: 'armour'; x: number; y: number; z: number; through: boolean }
  | { t: 'resist'; x: number; y: number; z: number; element: ElementId }
  | { t: 'guard'; x: number; y: number; z: number; x1: number; y1: number; z1: number }
  | { t: 'shatter'; x: number; y: number; z: number; scale: number }
  /** x/y/z: the barrel tip; dx/dy/dz: unit barrel direction when the delivery has a rig (src/sim/muzzles.ts) */
  | { t: 'muzzle'; towerId: number; x: number; y: number; z: number; element: ElementId; delivery: DeliveryId; dx?: number; dy?: number; dz?: number; size?: number }
  /** sx/sy/sz: where the meteor falls from (sky point back along the tower's aim, or a parent crater for split fragments) */
  | { t: 'meteorWarn'; x: number; y: number; z: number; radius: number; delay: number; element: ElementId; sx?: number; sy?: number; sz?: number; towerId?: number; slam?: boolean; /** called by a Cataclysm Engine's fifty deaths */ toll?: boolean }
  /** towerId: a tower's own pulse (drawn from its crystal, ring from its foot at ground y `gy`) */
  | { t: 'nova'; x: number; y: number; z: number; radius: number; element: ElementId; towerId?: number; gy?: number }
  /** earth-shaking ground slam: radial cracks, dust wall, chunks; no runes */
  | { t: 'quake'; x: number; y: number; z: number; radius: number }
  | { t: 'land'; x: number; y: number; z: number; heavy: boolean }
  | { t: 'overheat'; towerId: number; x: number; y: number; z: number }
  | { t: 'cast'; spell: 'meteor' | 'nova' | 'beam' | 'tornado' | 'storm' | 'explosion' | 'pillar'; element: ElementId; x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; power: number; /** a Sky Anchor's own call: its stone is drawn from meteorWarn */ slam?: boolean }
  | { t: 'leak'; x: number; y: number; z: number; lives: number }
  | { t: 'gold'; x: number; y: number; z: number; amount: number }
  | { t: 'levelup'; towerId: number }
  /** one tower streams into another (Absorb) */
  | { t: 'absorb'; x: number; y: number; z: number; x1: number; y1: number; z1: number; element: ElementId }
  /** an element reaction happened here (docs/design/elements.md): drawn as a callout */
  | { t: 'reaction'; name: 'steam' | 'flashfire' | 'shatter' | 'livewire' | 'grounding'; x: number; y: number; z: number }
  /** lightning arced into a tower and charged it */
  | { t: 'jolt'; towerId: number; x: number; y: number; z: number }
  /** Arcane sent a foe back along its road */
  | { t: 'rewind'; x0: number; y0: number; z0: number; x1: number; y1: number; z1: number }
  /** coins banked in the vault (amount > 0) or carried off through the gate (amount < 0) */
  | { t: 'coins'; x: number; y: number; z: number; amount: number }
  /** a foe pocketed coins from a pile; a foe held up too long turned Furious */
  | { t: 'loot'; x: number; y: number; z: number; amount: number }
  | { t: 'fury'; x: number; y: number; z: number }
  /** a shot bent through a Prism: towerId is the lens, element the colour it leaves with, i* / o* the way in and out (any length) */
  | { t: 'refract'; towerId: number; x: number; y: number; z: number; element: ElementId; from: ElementId; ix: number; iy: number; iz: number; ox: number; oy: number; oz: number }
  /** an instant line shot (Rail Slug): a bright streak from the barrel tip; heavy = a sniper round */
  /** a harpoon leaves the barrel and sticks in enemy `i` (while its serial is still `serial`) for `stick` seconds */
  | { t: 'harpoon'; towerId: number; x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; element: ElementId; size: number; i: number; serial: number; stick: number }
  /** a rolling stone: lands on the road, crushes `n` at once, breaks on something, or comes to rest (src/sim/boulder.ts). r its radius, v its speed */
  | { t: 'boulder'; at: 'thud' | 'bump' | 'crunch' | 'break' | 'spent'; id: number; x: number; y: number; z: number; r: number; v: number; yaw: number; n: number; element: ElementId }
  /** a Spring Plate slams up under `n` bodies, one of them comes down on `n` others, or a splinter flies (src/sim/spring.ts); r half the plate, or the body's radius */
  | { t: 'spring'; at: 'snap' | 'crash' | 'chip'; id: number; plate: number; x: number; y: number; z: number; r: number; yaw: number; n: number; element: ElementId }
  /** a Wrecking Ball goes through its lowest point after `n` blows, or strikes `n` at once (src/sim/wrecker.ts); r its radius, force its share of full speed */
  | { t: 'wrecker'; at: 'pass' | 'hit'; id: number; x: number; y: number; z: number; r: number; yaw: number; n: number; force: number; /** one of them was as heavy as an ogre */ heavy?: boolean; element: ElementId }
  | { t: 'tracer'; x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; element: ElementId; heavy: boolean };

/** A beam drawn this frame (rebuilt every tick). */
export interface BeamDraw {
  x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; width: number; element: ElementId; intensity: number;
  /** where it starts: 0 the lens, 1 an auxiliary emitter crystal (orbit / multishot), 2 a fork off the target */
  src?: 0 | 1 | 2;
}

/** Projectile.style bits */
export const PSTYLE = { PIERCE: 1, SPLIT: 2, HOMING: 4, BOUNCE: 8, GIANT: 16, EXPLOSIVE: 32, RAPID: 64 } as const;

/** Floating combat text, aggregated per enemy per ~0.15s by the sim. */
export interface DamageNumber { x: number; y: number; z: number; amount: number; crit: boolean; /** armour stopped more than got through */ dull?: boolean; /** shown by itself even over a crowd, where the others are added up */ own?: boolean; element: ElementId }
