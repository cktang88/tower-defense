// Spell VFX renderer for Cataclysm Foundry. Reads the sim's projectiles / fields / beams / FX events each frame
// and draws them with a handful of instanced, mostly analytic GPU systems (≈20 draw calls total regardless of
// horde size). See docs/CREDITS.md for the MIT references whose techniques are adapted here.
import { murk } from './murk';
import { markQuick } from '../post/ink';
import { hypot } from './hypot';
import { Shake } from '../shake';
import { Lamp } from '../lamps';
import * as THREE from 'three/webgpu';
import { effect, type EffectDef, type ElementName } from 'rollshade';
import { RouteFx } from './routes';
import type { Engine } from '../engine';
import type { Projectile, Field, BeamDraw, FxEvent, DamageNumber, Tower } from '../../sim/types';
import type { ElementId, DeliveryId } from '../../sim/components';
import { ENEMY_TYPES } from '../../sim/enemies';
import { crowd } from '../horde/crowd';
import { setFxView } from './view';
import { addGain } from './tslutil';
import { due } from './due';
import { BoulderFx } from './boulder';
import { PlateFx } from './spring';
import { PathParts } from './paths3';
import { WreckerFx, type CraneGhost } from './wrecker';
import type { World } from '../../sim/world';
import type { Plate } from '../../sim/spring';
import type { Stone } from '../../sim/boulder';
import { HarpoonFx, type FoeAt, type HarpoonEvent } from './harpoon';
import { STYLE } from '../structures/style';
import { LOOK, ROLLSHADE_ELEMENT, hex, srgb, type RGB } from './palette';
import { ParticlePool, ADD, ALPHA } from './particles';
import { SpritePool, SPR } from './sprites';
import { DecalPool, DGLOW, DDARK } from './decals';
import { RibbonPool, RIB } from './ribbons';
import { WallPool, WALL } from './walls';
import { LightningSystem } from './lightning';
import { FlipPool } from './flip';
import { FLIPS } from './flips';
import { ProjectileRenderer } from './projectiles';
import { FieldRenderer } from './fields';
import { FieldLamps } from './fieldlamps';
import { GROUND } from './patches';
import { DamageNumbers } from './numbers';
import { SOOT as DARK, settle, soot, type Mark } from './soot';
import { burntAt } from '../elements/ground';
import { PathFx, type PathHost } from './paths2';
import { AreaTowerFx } from './areafx';
import { emitterWorld, meteorSkyOrigin } from '../../sim/muzzles-area';
import { MUZZLE, muzzlePose, newPose, nearestComet, ringCentre, ringPoint, cometAngle, RING_COMETS } from '../../sim/muzzles';

export interface FxFrameInput {
  projectiles: Projectile[]; fields: Field[]; beams: BeamDraw[];
  /** the boulders on the roads */
  stones?: readonly Stone[];
  /** the plates of a Spring Plate on the road, and those of the one in the hand */
  platesOf?: (t: Tower) => readonly Plate[]; ghost?: { plates: readonly Plate[]; x: number; y: number; z: number; element: ElementId } | null;
  /** the cranes of Wrecking Balls: the world they hang in, seconds the drawn moment lies before its last step, and the one in the hand */
  cranes?: { world: World; back: number; ghost?: CraneGhost | null };
  events: FxEvent[]; numbers: DamageNumber[];
  dt: number; time: number;
  /** optional: living boss-class enemies (max 2 used) — fields/bursts over them fade so the boss stays readable */
  bosses?: { x: number; y: number; z: number; r: number }[];
  /** optional: live enemy count (drives damage-number filtering); estimated from hit rate when absent */
  alive?: number;
  /** optional: the towers (area towers draw their charge-up, summon count and mod looks from them) */
  towers?: Tower[];
}

interface TBurst { active: boolean; x: number; y: number; z: number; r: number; age: number; life: number }

/** On-screen load governor tuning */
const LOAD_SOFT = 0.04;   // summed screen share of active bursts where new bursts start shrinking
const LOAD_HARD = 0.12;   // ... where new bursts are reduced to a token (smoke + scorch)
const BURST_CAP = 40;     // simultaneous explosions + novas
const LOCAL_R = 7;        // neighbourhood (m) used to fade repeat bursts from one tower / one spot
const LOCAL_FREE = 3;     // bursts allowed in a neighbourhood before fading

type CastSpell = Extract<FxEvent, { t: 'cast' }>['spell'];

interface TFlash { active: boolean; x: number; y: number; z: number; s0: number; s1: number; col: RGB; int: number; life: number; age: number; shape: number; param: number }
interface TDecal { active: boolean; dark: boolean; x: number; y: number; z: number; r: number; col: RGB; int: number; life: number; age: number; kind: number; rot: number; seed: number; progress: boolean; turn: number; /** the most darkness its place may take; what it covers this frame */ cap?: number; show?: number }
interface TWall { active: boolean; x: number; y: number; z: number; r0: number; r1: number; h: number; col: RGB; int: number; life: number; age: number; kind: number; seed: number }
interface TMeteor { active: boolean; x: number; y: number; z: number; radius: number; element: ElementId; age: number; delay: number; seed: number; proj: Projectile; fell: boolean; sx: number; sy: number; sz: number; hop: boolean; big: number; slam: boolean }
interface TLight { light: Lamp; int: number; decay: number }

const WHITE: RGB = [1, 1, 1];
const BLOOD = hex(0x6a0c0c);
const BONE = hex(0xd8ccb0);
const FLAT = () => 0;
const DIRT = hex(0x4a3e32), SPLINTER = hex(0x7a5a3a);
const WHITEHOT: RGB = [1, 0.72, 0.36];
const PALE = hex(0xc4b190); // dry dust and powder smoke in the light
const SOIL = hex(0x5e4a36); // the ring of a heavy blast: earth, not powder
const DUST = hex(0x8a7a66), NONE: RGB = [0, 0, 0];
const ICE: RGB = [0.3, 0.55, 0.8];
const SOOT = hex(0x2a2524);
const RIME = hex(0xa8c8dc), FROSTFOG = hex(0x8cc4ff);
const POWDER = hex(0x8d857c), VOID = hex(0x3a2a5c), BILE = hex(0x5f8a1c), HUM = hex(0x9a6fc0), GILT = hex(0xe2d3a0);
/** smoke of burning powder in the sun: near black would be a hole in the picture */
const REEK = hex(0x565150);
const COIN: RGB = [1.0, 0.5, 0.06];
const METAL = hex(0x6a6664), STEEL = hex(0xd8dde4); const SPARK = hex(0xffb04a);
const rnd = Math.random;
const BEAM_PTS = 48;
const HALO_PTS = 33;
// fixed colours (sRGB intent, converted once)
const C0 = srgb(0.03, 0.025, 0.02);
const C1 = srgb(0.04, 0.03, 0.03);
const C2 = srgb(0.05, 0.05, 0.08);
const C3 = srgb(0.06, 0.05, 0.05);
const C4 = srgb(0.08, 0.07, 0.07);
const C5 = srgb(0.1, 0.08, 0.08);
const C6 = srgb(0.12, 0.09, 0.12);
const C7 = srgb(0.12, 0.2, 0.04);
const C8 = srgb(0.2, 0.01, 0.01);
const C9 = srgb(0.2, 0.16, 0.13);
const C10 = srgb(0.2, 0.18, 0.18);
const C11 = srgb(0.24, 0.22, 0.24);
const C12 = srgb(0.25, 0.05, 0.04);
const C13 = srgb(0.25, 0.22, 0.04);
const C14 = srgb(0.28, 0.26, 0.26);
const C15 = srgb(0.4, 0.7, 0.12);
const C16 = srgb(0.42, 0.38, 0.32);
const C17 = srgb(0.42, 0.75, 0.12);
const C18 = srgb(0.55, 0.12, 0.02);
const C19 = srgb(0.55, 0.5, 0.1);
const C20 = srgb(0.6, 0.5, 0.4);
const C21 = srgb(0.7, 0.5, 0.35);

/** the three that take longest to shape, made one at a time before the rest (main.ts); FxRenderer picks them up */
const early: { boulders?: BoulderFx; plates?: PlateFx; wreckers?: WreckerFx } = {};
export const fxAhead: (() => void)[] = [() => { early.boulders = new BoulderFx(); }, () => { early.plates = new PlateFx(); }, () => { early.wreckers = new WreckerFx(); }];

export class FxRenderer {
  /** current camera shake amount (0..~2); the camera controller reads it, it decays by itself */
  private readonly shaker = new Shake();
  get shake(): number { return this.shaker.value; }
  /** heavy footfalls and the like, from outside */
  jolt(amount: number): void { this.shaker.jolt(amount); }
  /** `dt` is real time: in game time a shake would go on for as long as the game is paused */
  calm(dt: number): void { this.shaker.update(dt); }
  private group = new THREE.Group();
  private add: ParticlePool; private alpha: ParticlePool; private sprites: SpritePool;
  private glowDecals: DecalPool; private darkDecals: DecalPool; private ribbons: RibbonPool; private walls: WallPool;
  /** simulated fire and smoke (fx/flip.ts) */
  readonly flip: FlipPool;
  private lightning: LightningSystem; private proj: ProjectileRenderer; private fields: FieldRenderer;
  private numbers: DamageNumbers;
  private area: AreaTowerFx;
  private spears = new HarpoonFx();
  private boulders = early.boulders ?? new BoulderFx();
  private plates = early.plates ?? new PlateFx();
  private wreckers = early.wreckers ?? new WreckerFx();
  private paths3 = new PathParts();
  /** Refraction Circuits: route light-lines, refraction rays and the route preview (fx/routes.ts) */
  readonly routes = new RouteFx();
  /** the tower that is selected and the one under the pointer: only these show how far they reach */
  looked: readonly (number | null)[] = [];
  /** what the new tower paths look like (fx/paths2.ts) */
  private paths = new PathFx(this as unknown as PathHost);
  private flashes: TFlash[] = []; private fCur = 0;
  private decals: TDecal[] = []; private dCur = 0;
  private wallsT: TWall[] = []; private wCur = 0;
  private meteors: TMeteor[] = [];
  private lights: TLight[] = []; private fieldLamps: FieldLamps | null = null;
  private beamAcc = new Float32Array(256);
  private beamPts = new Float32Array(3 * 2);
  /** Rail Slug / Longshot tracers: a white-hot core streak that fades over a few frames (sim 'tracer' events) */
  private tracers: { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; life: number; max: number; el: ElementId; heavy: boolean }[] = [];
  private beamMain = new Float32Array(3 * BEAM_PTS);
  private beamH1 = new Float32Array(3 * BEAM_PTS);
  private beamH2 = new Float32Array(3 * BEAM_PTS);
  /** per-point width taper for beams: full at both ends, thin through the middle */
  private beamTaper = (() => {
    const w = new Float32Array(BEAM_PTS);
    for (let k = 0; k < BEAM_PTS; k++) {
      const f = k / (BEAM_PTS - 1);
      const e = Math.max(Math.max(0, 1 - f / 0.28), Math.max(0, (f - 0.62) / 0.38));
      w[k] = 0.4 + 0.6 * e * e * (3 - 2 * e);
    }
    return w;
  })();
  private projScratch: Projectile[] = [];
  private m = 1; // particle count multiplier from budget
  private level: 0 | 1 | 2 = 0;
  private muzzleThisFrame = 0;
  private rsActive = 0;
  private rsDefs = new Map<string, EffectDef>();
  private rsVecs: THREE.Vector3[] = [];
  private rsCur = 0;
  private time = 0;
  // ---- on-screen effect load governor
  private bursts: TBurst[] = [];
  private bCur = 0;
  /** summed projected screen share of active explosions/novas (0..n); internal budget signal */
  screenLoad = 0;
  private activeBursts = 0;
  private iMul = 1; // intensity multiplier applied to flashes/glow decals/walls while a burst is being built
  private camTanH = 0.4; private camAspect = 1.78;
  private hitRate = 0;
  private projV = new THREE.Vector3();
  private burstLoad = 0;
  private addCov = 0;       // additive coverage measured while building last frame (flashes, beams)
  private addCovNext = 0;
  private gainS = 1;        // smoothed global additive gain
  /** beams/lightning get thinner as the screen fills */
  private thin = 1;
  private lastLeak = -1e9;
  private bossN = 0;
  /** per-cell last-burst time: sustained fire on one spot merges into ~1 burst per gate interval */
  private hitCell = new Float32Array(2048).fill(-1e9);
  private bossFx = 0; // hit bursts spent near bosses this frame
  private bossD = new Float32Array(8); // x, z, r, y per boss
  private hitGate(x: number, z: number, minDt: number) {
    const ix = Math.floor(x / 1.5), iz = Math.floor(z / 1.5);
    const h = ((ix * 73856093) ^ (iz * 19349663)) & 2047;
    if (this.time - this.hitCell[h] < minDt) return false;
    this.hitCell[h] = this.time;
    return true;
  }

  private bossNearFn = (x: number, z: number) => this.bossNear(x, z);

  /** inside boss radius x 1.5 */
  private bossNear(x: number, z: number) {
    for (let i = 0; i < this.bossN; i++) {
      const r = this.bossD[i * 4 + 2] * 1.5;
      if ((x - this.bossD[i * 4]) ** 2 + (z - this.bossD[i * 4 + 1]) ** 2 < r * r) return true;
    }
    return false;
  }

  /** 1 = clear, 0.35 = overlaps a boss footprint (r + 2 m), smooth in between */
  private bossDim = (x: number, z: number, r: number) => {
    let k = 1;
    for (let i = 0; i < this.bossN; i++) {
      const d = hypot(x - this.bossD[i * 4], z - this.bossD[i * 4 + 1]);
      const lim = this.bossD[i * 4 + 2] + 2 + r;
      if (d < lim + 3) k = Math.min(k, d <= lim ? 0.35 : 0.35 + 0.65 * (d - lim) / 3);
    }
    return k;
  };
  /** additive sprites allowed per frame (projectile orbs are drawn first, so flashes are what gets dropped) */
  static readonly SPRITE_CAP = 600;

  constructor(private engine: Engine) {
    early.boulders = early.plates = early.wreckers = undefined;
    const low = engine.quality === 'low';  this.flip = new FlipPool(!low);
    this.add = new ParticlePool(low ? 8000 : 16000, 'add');
    this.alpha = new ParticlePool(low ? 3000 : 6000, 'alpha');
    this.sprites = new SpritePool(4000);
    this.glowDecals = new DecalPool(700, 'glow');
    this.darkDecals = new DecalPool(500, 'dark');
    this.ribbons = new RibbonPool(30000);
    this.walls = new WallPool(96);
    this.lightning = new LightningSystem(this.ribbons, this.sprites, this.add, 200);
    const pools = { add: this.add, alpha: this.alpha, sprites: this.sprites, glowDecals: this.glowDecals, ribbons: this.ribbons };
    this.proj = new ProjectileRenderer(pools, 5000);
    this.fields = new FieldRenderer(pools, this.lightning); this.fields.flip = this.flip;
    this.group.name = 'FxRenderer'; markQuick(this.group, true); // no steadying from one picture to the next: it would smear
    this.add.mesh.name = 'fx-add'; this.alpha.mesh.name = 'fx-alpha'; this.sprites.mesh.name = 'fx-sprites';
    this.glowDecals.mesh.name = 'fx-glowdecals'; this.darkDecals.mesh.name = 'fx-darkdecals'; this.ribbons.mesh.name = 'fx-ribbons';
    this.walls.mesh.name = 'fx-walls'; this.proj.group.name = 'fx-proj'; this.fields.group.name = 'fx-fields';
    this.area = new AreaTowerFx(pools);
    this.area.group.name = 'fx-area';
    this.spears.group.name = 'fx-harpoons';
    this.group.add(this.area.group, this.paths.group, this.routes.mesh, this.spears.group, this.boulders.group, this.plates.group, this.wreckers.group, this.paths3.group);
    this.group.add(this.darkDecals.mesh, this.glowDecals.mesh, this.fields.group, this.proj.group, this.alpha.mesh, this.flip.mesh,
      this.walls.mesh, this.ribbons.mesh, this.add.mesh, this.sprites.mesh);
    engine.scene.add(this.group);
    const container = engine.renderer.domElement.parentElement ?? document.body;
    this.numbers = new DamageNumbers(container);

    for (let i = 0; i < 600; i++) this.flashes.push({ active: false, x: 0, y: 0, z: 0, s0: 0, s1: 0, col: WHITE, int: 0, life: 1, age: 0, shape: 0, param: 0 });
    for (let i = 0; i < 400; i++) this.decals.push({ active: false, dark: false, x: 0, y: 0, z: 0, r: 1, col: WHITE, int: 0, life: 1, age: 0, kind: 0, rot: 0, seed: 0, progress: false, turn: 0 });
    for (let i = 0; i < 80; i++) this.wallsT.push({ active: false, x: 0, y: 0, z: 0, r0: 0, r1: 1, h: 1, col: WHITE, int: 0, life: 1, age: 0, kind: 0, seed: 0 });
    for (let i = 0; i < 64; i++) {
      this.meteors.push({
        active: false, x: 0, y: 0, z: 0, radius: 1, element: 'fire', age: 0, delay: 1, seed: 0, fell: false, sx: 0, sy: 0, sz: 0, hop: false, big: 1, slam: false,
        proj: { active: true, element: 'fire', x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 1, life: 1, age: 0, kind: 'orb', gen: 0, towerId: -1, px: 0, py: 0, pz: 0 },
      });
    }
    for (let i = 0; i < 16; i++) this.rsVecs.push(new THREE.Vector3());
    for (let i = 0; i < 96; i++) this.bursts.push({ active: false, x: 0, y: 0, z: 0, r: 1, age: 0, life: 1 });
    // rollshade 'feel' = shake + hit-stop + chromatic aberration on every hit; keep it off except during big
    // Cataclysm casts (we drive camera shake ourselves through `shake`)
    if (engine.fx) { engine.fx.feel = false; engine.fx.hitStopScale = 0; } // the library halts its spells for a moment at a hit: in the middle of a battle that looks like a dropped frame
    if (!low) {
      this.fieldLamps = new FieldLamps(this.group);
      for (let i = 0; i < 3; i++) {
        const l = new Lamp(0xffffff, 0, 30, 2);
        l.position.set(0, -50, 0);
        this.group.add(l);
        this.lights.push({ light: l, int: 0, decay: 4 });
      }
    }
  }

  /** test hook run each frame before the pools upload (preview tools) */
  debugHook: (() => void) | null = null;

  /** levelup events only carry a tower id: give the renderer a way to find the tower */
  towerLookup: ((id: number) => { x: number; y: number; z: number; muzzleY: number } | undefined) | null = null;
  /** harpoons ride along in their mark, and a gun taking aim shows where */
  set foeAt(fn: FoeAt | null) { this.spears.foeAt = fn; }
  /** ground height (familiar hounds walk on it); falls back to the projectile height */
  set groundAt(fn: ((x: number, z: number) => number) | null) { this.area.ground = this.fields.patches.ground = this.gy = fn; }
  private gy: ((x: number, z: number) => number) | null = null;
  /** 0..1 how much of a place is road: soot and embers lie thin on stone, or the road is lost under them */
  paved: ((x: number, z: number) => number) | null = null;
  private bare = (x: number, z: number): number => 1 - 0.65 * (this.paved?.(x, z) ?? 0);
  private byId = (id: number) => this.towerById(id);
  private lump: PathFx['lump'] = (...a) => this.paths.lump(...a);
  private fuse = (x: number, y: number, z: number, size: number) => this.sprites.add(x, y, z, size, 1, 0.72, 0.3, 1.5, SPR.STAR, 4);
  private landAt = (x: number, z: number, y: number, by = 3): number | null => { const g = (this.gy ?? FLAT)(x, z); return Math.abs(g - y) < by ? g : null; };
  private towersNow: Tower[] | undefined;
  private towerById(id: number): Tower | undefined {
    if (this.towersNow) { for (const t of this.towersNow) if (t.id === id) return t; return undefined; }
    const t = this.towerLookup?.(id) as Tower | undefined;
    return t && 'recipe' in t ? t : undefined;
  }

  /** share of particles the quality settings allow (perf/quality.ts) */
  detail = 1;
  setBudget(level: 0 | 1 | 2) {
    this.level = level;
    this.m = [1, 0.5, 0.25][level] * this.detail;
    this.proj.budgetLevel = level;
    this.fields.budget = this.m;
    this.lightning.budget = this.m;
    this.numbers.cap = [220, 140, 80][level];
  }

  // ------------------------------------------------------------------ frame
  frame(input: FxFrameInput) {
    const { dt, time } = input;
    this.time = time; this.near = input.towers ?? this.near;
    const cam = this.engine.camera;
    setFxView(cam, this.gy); murk.begin(cam);
    this.add.begin(time); this.alpha.begin(time); this.flip.begin(time); this.sprites.begin(time);
    this.glowDecals.begin(time); this.darkDecals.begin(time); this.ribbons.begin(time, cam); this.walls.begin(time);
    this.muzzleThisFrame = 0;

    this.bossN = 0;
    if (input.bosses) for (const b of input.bosses) {
      if (this.bossN >= 2) break;
      const k = this.bossN * 4;
      this.bossD[k] = b.x; this.bossD[k + 1] = b.z; this.bossD[k + 2] = b.r; this.bossD[k + 3] = b.y;
      this.bossN++;
    }
    this.fields.bossDim = this.bossN ? this.bossDim : null;
    this.proj.bossNear = this.bossN ? this.bossNearFn : null;
    this.bossFx = 0;
    this.updateLoad(dt);
    // global additive budget: every additive FX material scales by addGain
    this.addCov = this.addCovNext; this.addCovNext = 0;
    this.screenLoad = this.burstLoad + this.addCov;
    const gT = 1 / (1 + this.screenLoad * 4);
    this.gainS += (gT - this.gainS) * (gT < this.gainS ? 1 - Math.exp(-dt * 12) : 1 - Math.exp(-dt * 2));
    addGain.value = this.gainS;
    this.thin = Math.max(0.45, 1 / (1 + this.screenLoad * 3));
    this.lightning.widthMul = this.thin;
    this.sprites.cap = FxRenderer.SPRITE_CAP;
    this.hitRate = this.hitRate * Math.exp(-dt * 2) + input.numbers.length * (1 - Math.exp(-dt * 2)) / Math.max(dt, 1e-3);
    this.numbers.crowded = (input.alive ?? (this.hitRate > 70 ? 999 : 0)) > 25;
    this.towersNow = input.towers;
    this.fields.power ??= (id) => { const t = this.towerById(id); return t ? Math.min(1, (t.level - 1) * 0.05 + (t.recipe.mods?.length ?? 0) * 0.14) : 0; };
    for (let i = 0; i < input.events.length; i++) { this.event(input.events[i]); this.paths3.on(input.events[i], time, this.landAt, this.byId); }
    for (let i = 0; i < input.numbers.length; i++) {
      const n = input.numbers[i];
      this.numbers.spawn(n.x, n.y, n.z, n.amount, n.crit, n.element, false, !!n.dull, !!n.own);
    }

    this.drawTracers(dt);
    this.stones(input.stones ?? [], dt);
    if (input.platesOf) this.plates.frame(input.towers ?? [], input.platesOf, this.gy ?? FLAT, this.time, input.ghost);
    if (input.cranes) this.wreckers.frame(input.cranes.world, input.towers ?? [], this.gy ?? FLAT, input.cranes.back, (t) => 1 + 0.03 * (t.level - 1), input.cranes.ghost);
    this.spears.frame(dt, this.gy, this.speared, this.spearTrail, this.spearChain);
    this.updateMeteors(dt);
    // meteors in flight ride along with the projectile list
    let projs = input.projectiles;
    if (this.projScratch.length) {
      this.projScratch.length = 0;
    }
    for (const m of this.meteors) if (m.active && m.fell) this.projScratch.push(m.proj);
    if (this.projScratch.length) { for (const p of input.projectiles) this.projScratch.push(p); projs = this.projScratch; }
    // Halo / Volley beams leave their own emitter crystals beside the lens (BeamDraw.src 1)
    for (const b of input.beams) if (b.src === 1) this.proj.queueCrystal(b.x0, b.y0 + 0.1, b.z0, 0.45, LOOK[b.element].body);
    if (input.towers) this.towerCues(input.towers, dt);
    this.proj.frame(projs, time, dt);
    this.area.budget = this.m;
    this.area.bossDim = this.bossN ? this.bossDim : null;
    this.area.frame(input.towers, input.projectiles, time, dt);
    this.fieldLamps?.update(input.fields, dt);
    this.fields.frame(input.fields, time, dt, (x, y, z, s, c, int, life) => this.flash(x, y, z, s * 0.3, s, c as RGB, int, life, SPR.STAR, 8));
    this.beams(input.beams, dt);
    this.lightning.frame(dt);
    this.routes.budget = this.m;
    this.routes.frame(input.towers, time, dt);
    this.paths.begin();
    this.paths3.frame(input, time, this.gy ?? FLAT, this.fuse, this.lump);
    if (input.towers) this.paths.frame(input.towers, input.cranes?.world, dt);
    this.paths.end();
    this.updateTimed(dt);

    this.debugHook?.();
    this.add.end(); this.alpha.end(); this.flip.end(); this.sprites.end();
    this.glowDecals.end(); this.darkDecals.end(); this.ribbons.end(); this.walls.end();
    // a mesh with nothing in it is not handed to the renderer at all
    for (const g of [this.fields.group, this.proj.group]) for (const o of g.children) { const n = ((o as THREE.Mesh).geometry as THREE.InstancedBufferGeometry | undefined)?.instanceCount; if (n !== undefined && Number.isFinite(n)) o.visible = n > 0; }
    this.numbers.frame(dt, cam);
    for (const l of this.lights) {
      l.int *= Math.exp(-l.decay * dt);
      l.light.intensity = l.int < 1 ? 0 : l.int;
    }
    if (this.engine.fx) this.engine.fx.update(Math.min(dt, 0.05));
  }

  /** optional: compile the rollshade moves we use (slow on WebGL2; call during loading) */
  async prewarm(spells: CastSpell[] = ['meteor', 'nova', 'explosion'], elements: ElementId[] = ['fire', 'frost', 'lightning']) {
    const fx = this.engine.fx;
    if (!fx) return;
    for (const s of spells) for (const e of elements) fx.add(this.rsDef(s, e));
    await fx.prewarm();
  }

  dispose() {
    this.engine.scene.remove(this.group);
    this.add.dispose(); this.alpha.dispose(); this.flip.dispose(); this.sprites.dispose(); this.glowDecals.dispose(); this.darkDecals.dispose();
    this.ribbons.dispose(); this.paths.dispose(); this.walls.dispose(); this.proj.dispose(); this.fields.dispose(); this.boulders.dispose(); this.plates.dispose(); this.wreckers.dispose(); this.paths3.dispose(); this.numbers.dispose();
    for (const l of this.lights) l.light.dispose();
  }

  // ------------------------------------------------------------------ on-screen load governor
  private share(x: number, y: number, z: number, r: number) {
    const cam = this.engine.camera, c = cam.position;
    const v = this.projV.set(x, y, z).project(cam);
    if (v.z > 1 || Math.abs(v.x) > 1.3 || Math.abs(v.y) > 1.3) return 0; // off-screen bursts cost nothing
    const d = Math.max(4, hypot(x - c.x, y - c.y, z - c.z));
    const rr = Math.min(1, r / (d * this.camTanH)); // radius in half-screen-heights
    return (Math.PI * rr * rr) / (4 * this.camAspect);
  }

  private updateLoad(dt: number) {
    const cam = this.engine.camera;
    this.camTanH = Math.tan(((cam.fov ?? 45) * Math.PI) / 360);
    this.camAspect = cam.aspect || 1.78;
    let load = 0, n = 0;
    for (const b of this.bursts) {
      if (!b.active) continue;
      b.age += dt;
      if (b.age >= b.life) { b.active = false; continue; }
      n++;
      load += this.share(b.x, b.y, b.z, b.r) * (1 - b.age / b.life);
    }
    this.burstLoad = load; this.screenLoad = load; this.activeBursts = n;
  }

  /**
   * Gain (0..1) for a new explosion/nova from the current on-screen load, the simultaneous-burst cap and how
   * many bursts are already active around this spot (a tower hammering one lane). Registers the burst.
   */
  private admit(x: number, y: number, z: number, r: number, life = 0.6) {
    let local = 0;
    const lr = Math.max(LOCAL_R, r * 1.5), lr2 = lr * lr;
    for (const b of this.bursts) if (b.active && (b.x - x) ** 2 + (b.z - z) ** 2 < lr2) local++;
    let g = 1;
    if (this.screenLoad > LOAD_SOFT) g = Math.max(0, 1 - (this.screenLoad - LOAD_SOFT) / (LOAD_HARD - LOAD_SOFT));
    if (local > LOCAL_FREE) g *= 1 / (1 + (local - LOCAL_FREE) * 0.45);
    if (this.activeBursts >= BURST_CAP) g = 0;
    if (this.level > 0) g *= this.level === 1 ? 0.8 : 0.6;
    if (g > 0.15) {
      const b = this.bursts[this.bCur]; this.bCur = (this.bCur + 1) % this.bursts.length;
      b.active = true; b.x = x; b.y = y; b.z = z; b.r = r * (0.5 + 0.5 * g); b.age = 0; b.life = life;
      const s = this.share(x, y, z, b.r);
      this.screenLoad += s; this.activeBursts++;
    }
    return g;
  }

  // ------------------------------------------------------------------ timed primitives
  private flash(x: number, y: number, z: number, s0: number, s1: number, col: RGB, int: number, life: number, shape: number = SPR.GLOW, param = 0, wait = 0, whole = false) { // whole: the crowd does not make it smaller
    if (this.bossN && this.bossNear(x, z)) { s0 *= 0.5; s1 *= 0.5; int = Math.min(int, 1.2); }
    // over a packed lane a flash stays the size of a couple of foes: it marks the hit without wiping out the crowd
    const pk = whole ? 0 : crowd.thin(x, z);
    if (pk > 0) { const cap = 9 - 6.5 * pk; if (s0 > cap) s0 = cap; if (s1 > cap) s1 = cap; int *= 1 - 0.4 * pk; life *= 1 - 0.35 * pk; }
    const f = this.flashes[this.fCur]; this.fCur = (this.fCur + 1) % this.flashes.length;
    f.active = true; f.x = x; f.y = y; f.z = z; f.s0 = s0; f.s1 = s1; f.col = col; f.int = int * this.iMul; f.life = life; f.age = -wait; f.shape = shape; f.param = param;
  }

  private decal(dark: boolean, x: number, y: number, z: number, r: number, col: RGB, int: number, life: number, kind: number, progress = false, rot = rnd() * 6.28, turn = 0) {
    if (dark) life = Math.min(life, DARK.secs);
    // marks of one kind on one place do not pile up: the next blast refreshes the one that is there
    if (!progress) for (const o of this.decals) if (o.active && o.kind === kind && o.dark === dark && !o.progress && !turn && o.r >= r * 0.8 && hypot(o.x - x, o.z - z) < o.r * 0.35) { o.age = Math.min(o.age, 0.12); o.life = Math.max(o.life, life); return; }
    // cracks do not cross fresh cracks: many stones that break on one place leave one star of them
    if (dark && kind === DDARK.CRACK) for (const o of this.decals) if (o.active && o.dark && o.kind === kind && o.age < o.life * 0.6 && hypot(o.x - x, o.z - z) < (o.r + r) * 0.6) return;
    const d = this.decals[this.dCur]; this.dCur = (this.dCur + 1) % this.decals.length;
    d.active = true; d.dark = dark; d.x = x; d.y = y; d.z = z; d.r = r; d.col = col; d.int = dark ? int : int * this.iMul; d.life = life; d.age = 0; d.kind = kind; d.progress = progress; d.rot = rot; d.turn = turn; d.seed = rnd(); d.cap = d.show = undefined;
  }

  private wall(x: number, y: number, z: number, r0: number, r1: number, h: number, col: RGB, int: number, life: number, kind: number) {
    { const pk = crowd.thin(x, z); int *= 1 - 0.5 * pk; life *= 1 - 0.35 * pk; }
    const w = this.wallsT[this.wCur]; this.wCur = (this.wCur + 1) % this.wallsT.length;
    w.active = true; w.x = x; w.y = y; w.z = z; w.r0 = r0; w.r1 = r1; w.h = h; w.col = col; w.int = int * this.iMul; w.life = life; w.age = 0; w.kind = kind; w.seed = rnd() * 10;
  }

  private near: readonly Tower[] = [];
  private light(x: number, y: number, z: number, col: RGB, int: number, dist: number, decay = 5) {
    if (!this.lights.length) return;
    // sustained fire on a boss re-lit it every frame and washed its model out: dim lights near bosses, cap the rest
    int = Math.min(int, 90);
    for (let b = 0; b < this.bossN; b++) {
      const k = b * 4, dx = x - this.bossD[k], dz = z - this.bossD[k + 1], R = this.bossD[k + 2] * 3 + 4;
      if (dx * dx + dz * dz < R * R) { int = Math.min(int, 18); break; }
    }
    // right beside a tower a light would bleach its stone
    for (const t of this.near) { const d2 = (t.x - x) ** 2 + (t.z - z) ** 2; if (d2 < 49) int *= Math.max(0.15, d2 / 49); }
    let best = this.lights[0];
    for (const l of this.lights) if (l.int < best.int) best = l;
    if (best.int > int) return;
    best.light.position.set(x, y, z);
    best.light.color.setRGB(col[0], col[1], col[2]);
    best.light.distance = dist;
    best.int = int; best.decay = decay;
  }

  /** the marks on the ground share what darkness it may take (fx/soot.ts) */
  private marks: Mark[] = []; private markOf: number[] = []; private covers = new Float32Array(400);
  private sootAt(x: number, z: number, r: number): number { // a mark that touches the road counts as one on it
    let w = 0; if (this.paved) { w = this.paved(x, z); for (let k = 0; k < 4 && w < 1; k++) w = Math.max(w, this.paved(x + (k < 2 ? (k * 2 - 1) * r * 0.6 : 0), z + (k > 1 ? (k * 2 - 5) * r * 0.6 : 0))); }
    const road = Math.min(1, w); return soot(road, burntAt(x, z), DARK.fresh * (1 - 0.65 * road));
  }
  private darken() {
    let n = 0;
    for (let i = 0; i < this.decals.length; i++) {
      const d = this.decals[i]; if (!d.active || !d.dark || (d.kind !== DDARK.SCORCH && d.kind !== DDARK.CRACK)) continue;
      const k = d.age / d.life, m = this.marks[n] ??= { x: 0, z: 0, r: 0, a: 0, cap: 0 };
      m.x = d.x; m.z = d.z; m.r = d.r; m.a = Math.min(1, d.int) * (d.kind === DDARK.CRACK ? 0.5 : 0.85) * (k < 0.4 ? 1 : (1 - k) / 0.6); m.cap = d.cap ??= this.sootAt(d.x, d.z, d.r); this.markOf[n++] = i;
    }
    settle(this.marks, n, this.covers);
    for (let i = 0; i < n; i++) { const d = this.decals[this.markOf[i]]; d.show = this.covers[i] / (d.kind === DDARK.CRACK ? 0.5 : 0.85); }
  }

  private updateTimed(dt: number) {
    for (const f of this.flashes) {
      if (!f.active) continue;
      f.age += dt;
      if (f.age >= f.life) { f.active = false; continue; }
      if (f.age < 0) continue; // it waits for its moment
      const k = f.age / f.life;
      const e = 1 - Math.pow(1 - k, 3);
      const s = f.s0 + (f.s1 - f.s0) * e;
      const it = f.int * Math.pow(1 - k, 2);
      if (it > 0.15) this.addCovNext += this.share(f.x, f.y, f.z, s * 0.35) * Math.min(1, it);
      this.sprites.add(f.x, f.y, f.z, s, f.col[0], f.col[1], f.col[2], it, f.shape, f.param, 1, f.param);
    }
    this.darken();
    for (const d of this.decals) {
      if (!d.active) continue;
      d.age += dt;
      if (d.age >= d.life) { d.active = false; continue; }
      const k = d.age / d.life;
      const pool = d.dark ? this.darkDecals : this.glowDecals;
      if (d.show !== undefined && d.show < 0.06) continue; // nobody can see it on ground that is dark already
      if (d.show !== undefined) pool.add(d.x, d.y, d.z, d.r, d.col[0], d.col[1], d.col[2], d.show, d.kind, d.progress ? k : 0, d.rot, d.seed);
      else if (d.progress) pool.add(d.x, d.y, d.z, d.r, d.col[0], d.col[1], d.col[2], d.int, d.kind, k, d.rot, d.seed);
      else {
        const fade = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
        const grow = Math.min(1, d.age / 0.12);
        pool.add(d.x, d.y, d.z, d.r * (0.6 + 0.4 * grow), d.col[0], d.col[1], d.col[2], d.int * fade, d.kind, 0, d.rot + d.age * (d.turn || 0.4), d.seed);
      }
    }
    for (const w of this.wallsT) {
      if (!w.active) continue;
      w.age += dt;
      if (w.age >= w.life) { w.active = false; continue; }
      const k = w.age / w.life;
      const e = 1 - Math.pow(1 - k, 2.5);
      this.walls.add(w.x, w.y, w.z, w.r0 + (w.r1 - w.r0) * e, w.h * (w.kind === WALL.SHOCK ? (1 - k * 0.6) : 1), w.col[0], w.col[1], w.col[2], w.int, w.kind, k, w.seed);
    }
  }

  // ------------------------------------------------------------------ particle helpers
  /** n particles from a point, random sphere directions biased by `up` */
  private burst(pool: ParticlePool, x: number, y: number, z: number, n: number, sLo: number, sHi: number, up: number,
    lifeLo: number, lifeHi: number, s0: number, s1: number, grav: number, drag: number, col: RGB, a: number, mode: number,
    stretch = 0, floorY = -1e4, flat = 1) {
    const cnt = Math.max(1, Math.round(n * this.m));
    for (let i = 0; i < cnt; i++) {
      let dx = rnd() * 2 - 1, dy = rnd() * 2 - 1, dz = rnd() * 2 - 1;
      const l = hypot(dx, dy, dz) || 1; dx /= l; dy = dy / l * flat + up; dz /= l;
      const l2 = hypot(dx, dy, dz) || 1;
      const sp = sLo + (sHi - sLo) * Math.pow(rnd(), 1.5);
      const k = sp / l2;
      pool.emit(x, y, z, dx * k, dy * k, dz * k, lifeLo + (lifeHi - lifeLo) * rnd(), s0 * (0.6 + 0.8 * rnd()), s1, grav, drag,
        col[0], col[1], col[2], pool === this.add ? a * this.iMul : a, mode, stretch, floorY);
    }
  }

  /** fire shape language: rising, tapering flame tongues (orange -> red) with a smoke wisp above */
  private tongues(x: number, y: number, z: number, n: number, size: number, L: (typeof LOOK)[ElementId]) {
    const cnt = Math.max(1, Math.round(n * Math.max(0.5, this.m)));
    for (let i = 0; i < cnt; i++) {
      const jx = (rnd() - 0.5) * size * 0.8, jz = (rnd() - 0.5) * size * 0.8;
      const C = rnd() < 0.6 ? L.body : L.edge;
      this.add.emit(x + jx, y + rnd() * size * 0.3, z + jz, jx * 0.6, 2.2 + rnd() * 2.2, jz * 0.6, 0.32 + rnd() * 0.22,
        size * (1.1 + rnd() * 0.5), size * 0.35, -4, 2.5, C[0], C[1], C[2], 0.9 * this.iMul, ADD.FLAME);
    }
    if (rnd() < 0.5) this.alpha.emit(x, y + size, z, 0, 1.4, 0, 1.0 + rnd() * 0.5, size * 0.7, size * 2, -0.5, 1, L.smoke[0], L.smoke[1], L.smoke[2], 0.45, ALPHA.SMOKE);
  }

  /** streaks converging on a point from a shell (gravity shape language) */
  private implode(x: number, y: number, z: number, r0: number, n: number, col: RGB) {
    const cnt = Math.max(1, Math.round(n * this.m));
    for (let i = 0; i < cnt; i++) {
      let dx = rnd() * 2 - 1, dy = rnd() * 2 - 1, dz = rnd() * 2 - 1;
      const l = hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
      const r = r0 * (0.7 + rnd() * 0.5), life = 0.22 + rnd() * 0.12, k = 3;
      const sp = r * k / (1 - Math.exp(-k * life));
      this.add.emit(x + dx * r, y + dy * r, z + dz * r, -dx * sp, -dy * sp, -dz * sp, life, 0.14, 0.04, 0, k, col[0], col[1], col[2], 1.4, ADD.STREAK, 0.05);
    }
  }

  private smoke(x: number, y: number, z: number, n: number, size: number, col: RGB, a = 0.6, rise = 1.5, life = 2.2) {
    if (this.flip.ready && n >= 3) { // one recorded cloud where a heap of soft balls was
      const u = size * 1.55 * Math.min(1, Math.max(0.7, Math.sqrt(n / 6)));
      if (this.flip.add('puff', x, y - u * 0.3, z, u, col, Math.min(1, a * 1.5), NONE, 0, 1.75 / life + rnd() * 0.15, 0, (rnd() - 0.5) * 0.8)) return;
    }
    const cnt = Math.max(1, Math.round(n * this.m));
    for (let i = 0; i < cnt; i++) {
      const ang = rnd() * 6.283, r = rnd() * size * 0.6;
      this.alpha.emit(x + Math.cos(ang) * r, y + rnd() * size * 0.4, z + Math.sin(ang) * r, Math.cos(ang) * size * 0.8, rise * (0.6 + rnd()), Math.sin(ang) * size * 0.8,
        life * (0.7 + rnd() * 0.6), size * (0.5 + rnd() * 0.4), size * (1.4 + rnd()), -0.3, 1.4, col[0], col[1], col[2], a, ALPHA.SMOKE);
    }
  }

  /** a ring of dust that rolls out over the ground to about 1.3 `r`; false while its pictures are not in */
  private dust(x: number, y: number, z: number, r: number, col: RGB, a: number, speed = 1): boolean {
    return this.flip.ready && (this.flip.add('dust', x, y, z, r, col, a * (1 - 0.4 * crowd.thin(x, z)), NONE, 0, speed + rnd() * 0.1, 0, (rnd() - 0.5) * 0.3) || true);
  }

  /** earth shaken off the back of a hill by those who walk inside it (environment/inside.ts) */
  hillDust(x: number, y: number, z: number, n: number): void { this.smoke(x, y, z, 1 + n / 60, 0.9 + Math.min(1, n / 120), DIRT, 0.5, 1.1, 1.5); }

  /** tracers: a thin hot core inside a wider element-tinted glow, both shrinking toward the target as they fade */
  private drawTracers(dt: number) {
    let w = 0;
    for (const tr of this.tracers) {
      tr.life -= dt;
      if (tr.life <= 0) continue;
      this.tracers[w++] = tr;
      const k = tr.life / tr.max, L = LOOK[tr.el];
      // the tail retracts toward the impact as it fades, so it reads as a round in flight
      const a = 1 - k;
      this.beamPts[0] = tr.x0 + (tr.x1 - tr.x0) * a * 0.7; this.beamPts[1] = tr.y0 + (tr.y1 - tr.y0) * a * 0.7; this.beamPts[2] = tr.z0 + (tr.z1 - tr.z0) * a * 0.7;
      this.beamPts[3] = tr.x1; this.beamPts[4] = tr.y1; this.beamPts[5] = tr.z1;
      this.ribbons.strip(this.beamPts, 2, (tr.heavy ? 0.5 : 0.32) * this.thin, L.body[0], L.body[1], L.body[2], 1.1 * k, RIB.BEAM);
      this.ribbons.strip(this.beamPts, 2, (tr.heavy ? 0.16 : 0.1), 1, 0.97, 0.9, 1.6 * k, RIB.BEAM);
    }
    this.tracers.length = w;
  }

  /** the blow of a harpoon: a hard white spark, splinters thrown back along the line, dust off the ground */
  private speared = (e: HarpoonEvent, dx: number, dy: number, dz: number) => {
    const { x1: x, y1: y, z1: z } = e, L = LOOK[e.element], g = this.admit(x, y, z, 5, 0.5);
    this.shaker.jolt(0.05);
    if (g <= 0.15) return;
    const i0 = this.iMul; this.iMul = g;
    this.flash(x, y, z, 1.2, 5.5, L.core, 2.2, 0.14, SPR.STAR, 4);
    this.flash(x, y, z, 0.8, 3.4, L.body, 1.4, 0.24, SPR.RING);
    this.cone(this.add, x, y, z, -dx, -dy + 0.35, -dz, 12, 0.7, 7, 17, 0.4, 0.16, 0.03, 12, 2, L.accent, 1.4, ADD.STREAK, 0.045);
    this.cone(this.alpha, x, y, z, -dx, 0.5, -dz, 5, 0.9, 3, 7, 0.7, 0.2, 0.12, 18, 1, METAL, 1, ALPHA.CHUNK);
    if (this.gy) { const gy = this.gy(x, z); this.decal(false, x, gy + 0.08, z, 3.2, L.body, 0.8, 0.45, DGLOW.SHOCK, true); this.smoke(x, gy + 0.4, z, 3, 1.1, DIRT, 0.4, 1.2, 0.9); }
    this.muzzleElement(x, y, z, -dx, -dy, -dz, e.element, 1.8);
    this.iMul = i0;
    this.light(x, y, z, L.body, 70, 10, 8);
  };
  private spearTrail = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: RGB, k: number) => {
    const P = this.beamPts; P[0] = x0; P[1] = y0; P[2] = z0; P[3] = x1; P[4] = y1; P[5] = z1;
    this.ribbons.strip(P, 2, 0.55 * this.thin, col[0], col[1], col[2], 0.9 * k, RIB.BEAM);
    this.ribbons.strip(P, 2, 0.16, 1, 0.97, 0.9, 1.2 * k, RIB.BEAM);
  };
  /** the chain runs back to the gun for a moment and sags as it goes slack */
  private chainPts = new Float32Array(3 * 9);
  private spearChain = (e: HarpoonEvent, x: number, y: number, z: number, k: number) => {
    const P = this.chainPts, sag = (1 - k) * 1.8;
    for (let i = 0; i < 9; i++) { const u = i / 8; P[i * 3] = e.x0 + (x - e.x0) * u; P[i * 3 + 1] = e.y0 + (y - e.y0) * u - sag * 4 * u * (1 - u); P[i * 3 + 2] = e.z0 + (z - e.z0) * u; }
    this.ribbons.strip(P, 9, 0.13, 0.62, 0.66, 0.72, 0.5 * k, RIB.TRAIL);
  };

  // ------------------------------------------------------------------ rolling stones
  private stoneAcc = 0;
  /** how far each had rolled when it last threw up a cloud */
  private wakes = new Map<number, number>();
  /** dust at the foot of every stone, grit thrown up behind it, and what its element does on the way */
  private stones(list: readonly Stone[], dt: number) {
    this.boulders.frame(list, this.time);
    if (!list.length) { this.wakes.clear(); return; }
    if (dt <= 0) return;
    for (const s of list) if (s.state === 1 && s.wait <= 0 && s.lift < 0.6 && s.v > 3.5) { const was = this.wakes.get(s.id); if (was === undefined || Math.abs(s.went - was) >= 1.7 + list.length * 0.16) { this.wakes.set(s.id, s.went); this.wake(s); } }
    this.stoneAcc += dt * 30 * Math.max(0.35, this.m) / Math.max(1, list.length / 6);
    const n = Math.min(3, Math.floor(this.stoneAcc)); this.stoneAcc -= Math.floor(this.stoneAcc);
    for (let k = 0; k < n; k++) for (const s of list) {
      if (s.state !== 1 || s.wait > 0 || s.lift > 0.6) continue;
      const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw), y = s.y - s.r, side = rnd() < 0.5 ? -1 : 1, w = s.r * (0.35 + rnd() * 0.4) * side, v = s.v, big = s.r / 1.5;
      const x = s.x - fx * s.r * 0.5 + fz * w, z = s.z - fz * s.r * 0.5 - fx * w;
      if (!this.flip.ready) this.alpha.emit(x, y + 0.15, z, fz * side * (1 + rnd() * 2) - fx * v * 0.12, 0.7 + rnd() * 1.1, -fx * side * (1 + rnd() * 2) - fz * v * 0.12, 0.7 + rnd() * 0.7, 0.45 * big, (1.1 + v * 0.05) * big, -0.2, 1.8, DUST[0], DUST[1], DUST[2], 0.34, ALPHA.SMOKE);
      if (rnd() < v / 22) this.alpha.emit(x, y + 0.2, z, fz * side * (1 + rnd() * 3) + fx * v * 0.35, 2.5 + rnd() * 3, -fx * side * (1 + rnd() * 3) + fz * v * 0.35, 0.8, 0.1 + rnd() * 0.12, 0.08, 18, 0.4, DIRT[0], DIRT[1], DIRT[2], 1, ALPHA.CHUNK, 0, y);
      if (rnd() < 0.55) this.stoneElement(s.element, s.x, s.y, s.z, s.r, y);
      if (s.element2 && rnd() < 0.3) this.stoneElement(s.element2, s.x, s.y, s.z, s.r, y);
    }
  }
  /**
   * What stands in the air behind it: a wall of dust as high as the stone itself, higher the faster it goes, and through that its element. Fire leaves
   * a lane of flames burning, poison boils up, ice throws rime, gravity draws the dust in, lightning walks beside it.
   */
  private wake(s: Stone) {
    const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw), foot = s.y - s.r, big = s.r / 1.5, fast = Math.min(1.5, s.v / 11), x = s.x - fx * s.r * 0.9, z = s.z - fz * s.r * 0.9, L = LOOK[s.element], el = s.element, off = (rnd() - 0.5) * s.r;
    if (!this.flip.ready) return;
    const px = x + fz * off, pz = z - fx * off, turn = (rnd() - 0.5) * 0.5, u = (1.15 + 0.75 * fast) * big;
    // the ground gives way under it: clods torn out and thrown back over its own track, and now and then the road cracks
    this.cone(this.alpha, x, foot + 0.3, z, -fx * 0.75, 0.9, -fz * 0.75, 7, 0.75, 3, 5 + 6 * fast, 1.1, 0.34 * big, 0.26 * big, 18, 0.4, DIRT, 1, ALPHA.CHUNK);
    if (rnd() < 0.35) this.decal(true, s.x, foot + 0.05, s.z, 2.4 * big, C9, 0.75, 7, DDARK.CRACK, true);
    // a wall of dust to each side of the lane it has cleared
    for (const v of [-1, 1]) this.flip.add('puff', s.x - fx * s.r * 0.4 + fz * v * s.r * 1.55, foot, s.z - fz * s.r * 0.4 - fx * v * s.r * 1.55, (1.05 + 0.6 * fast) * big, SOIL, 0.4, NONE, 0, 1.4 + rnd() * 0.2, 0, v * 0.35);
    // what its element adds goes to the sides as well: the furrow behind it stays open
    const lee = (rnd() < 0.5 ? -1 : 1) * s.r * 1.25;
    if (el === 'frost' || el === 'poison' || el === 'gravity') this.flip.add('puff', x + fz * lee, foot + 0.1, z - fx * lee, u, el === 'frost' ? RIME : el === 'poison' ? L.smoke : VOID, 0.85, NONE, 0, 1.05 + rnd() * 0.2, 0, turn);
    if (el === 'fire' || s.element2 === 'fire') {
      const back = s.r * 2.6, bx = s.x - fx * back + fz * off * 0.7, bz = s.z - fz * back - fx * off * 0.7; // a ribbon of fire, narrower than the boulder
      this.flip.add('fire', bx, foot, bz, (0.95 + 0.4 * fast) * big, REEK, 0.4, LOOK.fire.body, 0.95, 1, 0, turn * 0.4, 0.8 + rnd() * 0.4);
      this.light(bx, foot + 1.2, bz, LOOK.fire.body, 60, 11, 3);
    } else if (el === 'poison') {
      this.flip.add('blast', px, foot - 0.2, pz, 1.15 * big, BILE, 0.55, L.body, 0.14, 1.1, 0.05, turn);
      for (let k = 0; k < 4; k++) this.add.emit(px + (rnd() - 0.5) * 3, foot + 0.2, pz + (rnd() - 0.5) * 3, 0, 1.4 + rnd() * 1.8, 0, 0.6 + rnd() * 0.5, 0.18, 0.5, -1.5, 1, L.core[0], L.core[1], L.core[2], 0.6, ADD.GLOW);
    } else if (el === 'frost') this.burst(this.alpha, px, foot + 0.3, pz, 5, 2, 6 + 4 * fast, 0.9, 0.5, 1, 0.26, 0.16, 18, 0.7, ICE, 1.15, ALPHA.CHUNK, 0, foot);
    else if (el === 'lightning') {
      for (const v of [-1, 1]) { const a = (2.2 + rnd() * 2.6) * v * big, b = (rnd() - 0.3) * 4; this.lightning.spawn(s.x, s.y + s.r * 0.6, s.z, s.x + fz * a + fx * b, foot + 0.1, s.z - fx * a + fz * b, L.body, L.edge, 0.42, 0.2); this.flash(s.x + fz * a + fx * b, foot + 0.3, s.z - fx * a + fz * b, 0.5, 2, L.accent, 1.4, 0.16, SPR.STAR, 4); }
      this.light(s.x, s.y + 1, s.z, L.body, 80, 13, 9);
    } else if (el === 'gravity') this.implode(s.x, s.y, s.z, s.r * 3.4, 10, L.accent);
    else { this.burst(this.add, px, foot + 0.4, pz, 9, 2, 7, 1, 0.4, 0.9, 0.34, 0.05, el === 'gold' ? 9 : 1, 1.6, L.accent, 1.3, ADD.STAR); this.flash(s.x, s.y, s.z, s.r, s.r * 2.6, L.body, 0.7, 0.22, SPR.RING); }
  }
  private stoneElement(el: ElementId, x: number, y: number, z: number, r: number, foot: number) {
    const L = LOOK[el], a = rnd() * 6.283, h = rnd() * 1.6 - 0.6, c = Math.sqrt(Math.max(0, 1 - h * h)), px = x + Math.cos(a) * c * r, py = y + h * r, pz = z + Math.sin(a) * c * r;
    if (el === 'fire') { // pieces of what glows in the cracks drop and die on the road; its flames trail behind it (wake)
      this.add.emit(px, py, pz, Math.cos(a) * 2, 1 + rnd() * 2, Math.sin(a) * 2, 0.7 + rnd() * 0.5, 0.3, 0.1, 14, 0.5, L.accent[0], L.accent[1], L.accent[2], 1.6, ADD.EMBER, 0, foot);
    } else if (el === 'frost') this.alpha.emit(px, foot + 0.3, pz, (rnd() - 0.5) * 2, 0.4, (rnd() - 0.5) * 2, 0.9, 0.5, 1.3, 0, 2, RIME[0], RIME[1], RIME[2], 0.28, ALPHA.MIST);
    else if (el === 'poison') { // slime runs off it in threads
      this.burst(this.alpha, px, py, pz, 2, 0.5, 2.5, 0.2, 0.6, 1, 0.3, 0.2, 16, 0.6, L.body, 1, ALPHA.DROP, 0.05, foot);
      this.alpha.emit(px, py, pz, 0, 0.8, 0, 0.9, 0.4, 1.2, -0.3, 1.5, L.smoke[0], L.smoke[1], L.smoke[2], 0.4, ALPHA.SMOKE);
    } else if (el === 'lightning') {
      const b = a + 0.7 + rnd(), g = 0.6 - rnd() * 1.2, e = Math.sqrt(1 - g * g); this.lightning.spawn(px, py, pz, x + Math.cos(b) * e * r * 1.1, y + g * r * 1.1, z + Math.sin(b) * e * r * 1.1, L.core, L.edge, 0.2, 0.09); // from crack to crack
      if (rnd() < 0.3) this.lightning.spawn(px, py, pz, x + (rnd() - 0.5) * 4 * r, foot + 0.1, z + (rnd() - 0.5) * 4 * r, L.body, L.edge, 0.14, 0.12); }
    else this.add.emit(px, py, pz, (rnd() - 0.5) * 2, 1 + rnd() * 1.5, (rnd() - 0.5) * 2, 0.5, 0.22, 0.04, el === 'gold' ? 8 : -1, 1, L.accent[0], L.accent[1], L.accent[2], 0.9, ADD.STAR);
  }
  private stoneAct(e: Extract<FxEvent, { t: 'boulder' }>) {
    const { x, y, z, r } = e, foot = y - r, fx = Math.sin(e.yaw), fz = Math.cos(e.yaw), rock = hex(STYLE[e.element].stone);
    const L = LOOK[e.element], big = r / 1.5, fast = Math.min(1.6, e.v / 11);
    if (e.at === 'crunch') { // a bow wave of dust and grit; the bodies tell the rest
      const ax = x + fx * r * 0.8, az = z + fz * r * 0.8;
      this.smoke(ax, foot + 0.3, az, Math.min(6, 2 + e.n), (0.8 + 0.14 * Math.min(5, e.n)) * big, DUST, 0.42, 1, 0.9);
      this.cone(this.alpha, x + fx * r, foot + 0.5, z + fz * r, fx * 0.7, 0.9, fz * 0.7, 4 + Math.min(8, e.n * 2), 0.8, 3, 6 + e.v * 0.6, 0.9, 0.17, 0.11, 18, 0.6, DIRT, 1, ALPHA.CHUNK);
      if (e.n > 1) this.flash(ax, foot + 0.9, az, 1.1 * big, 3.4 * big, L.body, 1.1, 0.14, SPR.STAR, 6);
    } else if (e.at === 'thud' || e.at === 'bump') { // it lands, or a bank or a palisade throws it back
      const hard = e.at === 'thud' ? 1 : 0.8;
      if (!this.dust(x, foot, z, 2 * hard * big, SOIL, 0.55, 1.8)) this.smoke(x, foot + 0.2, z, 7, 1.1 * big, DUST, 0.45, 0.7, 1.3);
      this.burst(this.alpha, x, foot + 0.2, z, 14 * hard, 2, 5 + 4 * fast, 0.9, 0.5, 1.1, 0.2, 0.12, 18, 0.5, DIRT, 1, ALPHA.CHUNK, 0, foot);
      this.burst(this.alpha, x, y, z, 5 * hard, 2, 6, 0.8, 0.6, 1, 0.22, 0.16, 18, 0.4, rock, 1, ALPHA.CHUNK, 0, foot);
      this.decal(false, x, foot + 0.07, z, 3.2 * big, L.body, 0.55, 0.4, DGLOW.SHOCK, true);
    } else {
      const hard = e.at === 'break' ? 1 : 0.45, n = Math.round(34 * hard * big);
      if (!this.flip.ready) this.smoke(x, foot + 0.6, z, Math.round(9 * hard), 1.5 * big, DUST, 0.5, 1.2, 1.5);
      else if (e.at === 'break') {
        this.flip.add('dust', x, foot, z, 2.6 * big, SOIL, 0.55, NONE, 0, 1.6, 0, (rnd() - 0.5) * 0.3);
        this.flip.add('blast', x, foot, z, 2.1 * big, SOIL, 0.6, L.body, e.element === 'fire' ? 0.7 : 0.25, 0.9, 0, (rnd() - 0.5) * 0.3);
      } else this.flip.add('puff', x, foot, z, 1.6 * big, SOIL, 0.5, NONE, 0, 1.4, 0, (rnd() - 0.5) * 0.4);
      this.burst(this.alpha, x, y, z, n, 3, (7 + e.v * 0.7) * hard + 2, 0.9, 0.9, 1.9, 0.4 * big, 0.3, 17, 0.25, rock, 1, ALPHA.CHUNK, 0, foot);
      if (e.at === 'break') {
        this.cone(this.alpha, x, y, z, fx, 0.6, fz, 14, 0.6, 6, 10 + e.v * 0.8, 1.4, 0.55, 0.42, 17, 0.2, rock, 1, ALPHA.CHUNK);
        this.decal(true, x, foot + 0.05, z, 2.7 * big, C9, 0.85, 5, DDARK.CRACK, true); this.decal(false, x, foot + 0.07, z, 5 * big, L.body, 0.9, 0.45, DGLOW.SHOCK, true);
        this.light(x, y + 1, z, L.body, 110, 15, 5);
      }
    }
  }

  // ------------------------------------------------------------------ plates that throw
  private plateAct(e: Extract<FxEvent, { t: 'spring' }>) {
    const { x, y, z, r } = e, fx = Math.sin(e.yaw), fz = Math.cos(e.yaw), L = LOOK[e.element];
    if (e.at === 'snap') { // it slams up: dust from under the free end, grit and splinters after the bodies
      if (e.plate === 9) this.plates.pass(e, this.time); else this.plates.snap(e.id, e.plate, this.time);
      const bx = x - fx * r, bz = z - fz * r;
      if (!this.dust(bx, y, bz, 1.9, SOIL, 0.55, 1.7)) this.smoke(bx, y + 0.3, bz, 7, 1.2, DUST, 0.45, 0.8, 1.2);
      else for (const v of [-1, 1]) this.flip.add('puff', x + fz * r * v, y, z - fx * r * v, 1.1, SOIL, 0.45, NONE, 0, 1.5, 0.03, v * 0.3);
      this.cone(this.alpha, x, y + 0.6, z, fx * 0.55, 1, fz * 0.55, 22, 0.5, 7, 15, 1.3, 0.24, 0.16, 20, 0.3, DIRT, 1, ALPHA.CHUNK);
      this.cone(this.alpha, x, y + 0.6, z, fx * 0.4, 1, fz * 0.4, 9, 0.6, 5, 11, 1.4, 0.34, 0.1, 18, 0.3, SPLINTER, 1, ALPHA.CHUNK);
      this.cone(this.add, x, y + 0.8, z, fx * 0.5, 1, fz * 0.5, 10, 0.5, 6, 13, 0.7, 0.2, 0.03, 9, 1.2, L.accent, 1.3, ADD.STREAK, 0.05);
      this.decal(false, x, y + 0.1, z, r * 1.7, L.body, 0.5, 0.35, DGLOW.SHOCK, true);
      this.light(x, y + 1.6, z, L.body, 55, 10, 6); // the camera keeps still: the bodies are the show
    } else if (e.at === 'crash') { // World sends the dust of the landing itself; this is what it does to those it falls on
      if (!e.n) return;
      this.flash(x, y + 0.7, z, 0.6 * r + 0.4, 2 + r, L.body, 1.1, 0.14, SPR.STAR, 5);
      this.cone(this.alpha, x, y + 0.5, z, fx * 0.7, 0.9, fz * 0.7, 3 + 2 * e.n, 0.8, 3, 7, 0.9, 0.16, 0.1, 18, 0.5, DIRT, 1, ALPHA.CHUNK);
      this.decal(false, x, y + 0.07, z, 1.6 + r, L.body, 0.55, 0.3, DGLOW.SHOCK, true);
    } else this.cone(this.alpha, x, y, z, fx, 0.35, fz, 2, 0.15, 14, 19, 0.45, 0.3, 0.12, 14, 0.2, SPLINTER, 1, ALPHA.CHUNK);
  }

  // ------------------------------------------------------------------ balls that swing
  private ballAct(e: Extract<FxEvent, { t: 'wrecker' }>) {
    const { x, y, z, r, force } = e, fx = Math.sin(e.yaw), fz = Math.cos(e.yaw), L = LOOK[e.element];
    if (e.at === 'pass') { // it only just clears the road: a little dust goes after it
      if (force > 0.45) this.smoke(x + fx * 1.2, y + 0.25, z + fz * 1.2, 2, 0.8, DUST, 0.16 * force, 0.7, 0.9);
      return;
    }
    const hx = x + fx * r * 0.8, hz = z + fz * r * 0.8;
    this.flash(hx, y, hz, 0.5 + 0.3 * r, 1.7 + r * force, L.body, 1.0, 0.12, SPR.STAR, 5);
    this.cone(this.alpha, hx, y - r * 0.4, hz, fx, 0.55, fz, 5 + Math.min(9, 2 * e.n), 0.6, 4, 7 + 6 * force, 0.9, 0.18, 0.12, 18, 0.35, DIRT, 1, ALPHA.CHUNK);
    this.cone(this.add, hx, y, hz, fx, 0.4, fz, 4 + Math.min(5, e.n), 0.55, 5, 11, 0.4, 0.13, 0.03, 9, 1.2, L.accent, 1.2, ADD.STREAK, 0.05);
    if (force > 0.9) { this.dust(hx, y - r, hz, 1.1 + force * 0.4, SOIL, 0.45, 1.8); this.light(hx, y, hz, L.body, 26 * force, 7, 7); }
  }

  // ------------------------------------------------------------------ events
  private landed = 0;
  private event(e: FxEvent) {
    switch (e.t) {
      case 'hit': return this.onHit(e.x, e.y, e.z, e.element, e.size, e.crit);
      case 'thud': { // it hit a cliff or bare ground and nobody: chips of stone and a spark of its element, over in a quarter of a second; no light, no smoke, no mark
        const L = LOOK[e.element], q = Math.min(1, 0.4 + e.size * 0.2); if (this.share(e.x, e.y, e.z, 1) === 0) return;
        this.flash(e.x, e.y, e.z, 0.35 * q, 1.5 * q, L.body, 1.2, 0.1, SPR.STAR, 4);
        this.burst(this.add, e.x, e.y, e.z, 5 * q, 3, 7, 0.9, 0.12, 0.25, 0.11, 0.02, 16, 2, L.accent, 1.2, ADD.STREAK, 0.04);
        return this.burst(this.alpha, e.x, e.y, e.z, 5 * q, 2, 5, 1.1, 0.3, 0.5, 0.15, 0.1, 20, 0.5, METAL, 0.8, ALPHA.CHUNK, 0, e.y - 3);
      }
      case 'armour': return this.onArmour(e.x, e.y, e.z, e.through);
      case 'click': return this.mineClick(e.x, e.y, e.z, e.element);
      case 'explode': if (e.mine) return this.mineBlast(e.x, e.y, e.z, e.radius, e.element); if (e.slam) return this.slamBlast(e.x, e.y, e.z, e.radius, e.element, e.slam, e.stay ?? 3); if (e.gen) return this.pieceHit(e.x, e.y, e.z, e.radius, e.element); if (e.siege) this.siegeBlast(e.x, e.y, e.z, e.radius, e.siege, e.element); return this.explode(e.x, e.y, e.z, e.element, e.radius); // the earth first: the fire burns in front of it
      case 'ricochet': return this.paths.ricochet(e);
      case 'airburst': return this.paths.airburst(e);
      case 'grow': { const t = this.towerById(e.towerId); return t && this.paths.grow(t, e.stage); }
      case 'hoard': { const t = this.towerById(e.towerId); return t && this.paths.hoard(t, e.n); }
      case 'lance': return this.paths.lance(e);
      case 'tie': return this.paths.tie(e);
      case 'haul': return this.paths.haul(e);
      case 'pit': return this.paths.pit(e);
      case 'lob': if (this.paths.lob(e)) return; return this.decal(false, e.x, e.y + 0.09, e.z, e.radius, LOOK[e.element].body, 0.42, e.delay, DGLOW.WARN, true);
      case 'tempest': // the ground under it: every stroke keeps the same mark alight
        this.decal(false, e.x, e.y + 0.09, e.z, e.radius, LOOK.lightning.body, 0.55, e.secs + 0.5, DGLOW.RUNE, false, 0); return;
      case 'arc': {
        const L = LOOK[e.element];
        const hop = e.hop ?? 0;
        if (e.sky) { // Tempest: a thick bolt, a thin one beside it, and a ring where it struck
          this.lightning.spawn(e.x0, e.y0, e.z0, e.x1, e.y1, e.z1, L.body, L.edge, 1.05, 0.34);
          this.lightning.spawn(e.x0 - 5, e.y0, e.z0 + 3, e.x1, e.y1, e.z1, L.core, L.body, 0.35, 0.2);
          this.flash(e.x1, e.y1, e.z1, 1.1, 4, L.body, 1.6, 0.2, SPR.STAR, 6); this.flash(e.x1, e.y1, e.z1, 0.8, 6, L.accent, 1.5, 0.3, SPR.RING);
          return;
        }
        // the zap off the prong is the fattest; each chain jump is thinner, so the path reads tower -> 1 -> 2 -> 3
        const w = (e.element === 'lightning' ? 0.55 : 0.4) * (hop === 0 ? 1.25 : Math.pow(0.82, hop));
        this.lightning.spawn(e.x0, e.y0, e.z0, e.x1, e.y1, e.z1, e.element === 'lightning' ? L.body : L.core, e.element === 'lightning' ? L.edge : L.body, w, hop === 0 ? 0.26 : 0.3);
        if (hop > 0) {
          // a jump: a second, offset filament and a node ring on the enemy it lands on
          this.lightning.spawn(e.x0, e.y0 + 0.2, e.z0, e.x1, e.y1 + 0.2, e.z1, L.core, L.body, w * 0.45, 0.18);
          this.flash(e.x1, e.y1, e.z1, 0.4, 2.2, L.accent, 1.6, 0.22, SPR.RING);
        }
        this.flash(e.x1, e.y1, e.z1, 1, 2.6, L.body, 2, 0.15, SPR.STAR, 4);
        return;
      }
      case 'death': return this.death(e.x, e.y, e.z, e.type, e.element, e.scale, !!e.fell);
      case 'shatter': return this.shatter(e.x, e.y, e.z, e.scale);
      case 'muzzle': return this.muzzle(e.x, e.y, e.z, e.element, e.delivery, e.dx ?? 0, e.dy ?? 0, e.dz ?? 0, e.size ?? 0.2);
      case 'meteorWarn': return this.meteorWarn(e.x, e.y, e.z, e.radius, e.delay, e.element, e.sx, e.sy, e.sz, e.towerId, e.slam);
      case 'nova': return e.towerId !== undefined ? this.towerNova(e.towerId, e.x, e.gy ?? e.y, e.z, e.radius, e.element) : this.nova(e.x, e.y, e.z, e.radius, e.element);
      case 'land': {
        const s = e.heavy ? 1.6 : 0.8;
        // a heavy one shakes up a little soil, a small one only every fifth time: the clods say it for the rest
        if ((e.heavy || this.landed++ % 5 === 0) && !this.dust(e.x, e.y, e.z, s * 0.75, SOIL, 0.4, 2)) this.smoke(e.x, e.y + 0.2, e.z, e.heavy ? 4 : 2, s * 0.7, SOIL, 0.35, 0.5, 0.7);
        this.burst(this.alpha, e.x, e.y + 0.2, e.z, e.heavy ? 8 : 3, 2, 5, 0.8, 0.5, 0.9, 0.12, 0.1, 18, 0.5, DIRT, 1, ALPHA.CHUNK, 0, e.y);
        if (e.heavy) { this.decal(false, e.x, e.y + 0.06, e.z, 2.5, C20, 0.7, 0.5, DGLOW.SHOCK, true); this.shaker.jolt(0.08); }
        return;
      }
      case 'refract': {
        // the gem flares in the new element, throws the spectrum along the way out, and rings outward
        if (!this.routes.flash(e.towerId, this.time, e.x, e.y, e.z, e.from, e.ix, e.iy, e.iz, e.ox, e.oy, e.oz)) return;
        const L = LOOK[e.element];
        this.flash(e.x, e.y, e.z, 1.4, 3.6, L.body, 1.7, 0.2, SPR.STAR, 6);
        if (e.element !== e.from) this.flash(e.x, e.y, e.z, 0.8, 3.2, L.accent, 1.1, 0.26, SPR.RING);
        const l = hypot(e.ox, e.oy, e.oz) || 1;
        if (this.level < 2) this.cone(this.add, e.x, e.y, e.z, e.ox / l, e.oy / l, e.oz / l, 4, 0.5, 5, 12, 0.28, 0.16, 0.03, 2, 3, L.body, 1.3, ADD.STREAK, 0.04);
        this.light(e.x, e.y, e.z, L.body, 45, 9, 9);
        return;
      }
      case 'overheat': return this.overheat(e.x, e.y, e.z);
      case 'tracer': {
        if (this.tracers.length >= 64) this.tracers.shift();
        const max = e.heavy ? 0.22 : 0.14;
        this.tracers.push({ x0: e.x0, y0: e.y0, z0: e.z0, x1: e.x1, y1: e.y1, z1: e.z1, life: max, max, el: e.element, heavy: e.heavy });
        const L = LOOK[e.element];
        this.flash(e.x1, e.y1, e.z1, 0.3, e.heavy ? 1.6 : 1.1, L.core, 1.6, 0.12, SPR.STAR, 4);
        return;
      }
      case 'harpoon': return this.spears.add(e, LOOK[e.element].body);
      case 'boulder': return this.stoneAct(e);
      case 'spring': return this.plateAct(e);
      case 'wrecker': return this.ballAct(e);
      case 'cast': return this.cast(e);
      case 'leak': {
        this.shaker.jolt(0.25 + Math.min(0.35, e.lives * 0.04));
        if (this.time - this.lastLeak < 0.4) return; // one leak effect per 0.4 s
        this.lastLeak = this.time;
        const g = this.admit(e.x, e.y, e.z, 8, 0.6);
        if (g <= 0.15) return;
        const red: RGB = [0.85, 0.08, 0.05];
        const i0 = this.iMul; this.iMul = g;
        this.flash(e.x, e.y + 2.5, e.z, 2, 7, red, 1.2, 0.3, SPR.STAR, 6);
        this.decal(false, e.x, e.y + 0.08, e.z, 8, red, 0.9, 0.6, DGLOW.SHOCK, true);
        this.wall(e.x, e.y, e.z, 1.5, 7, 3, red, 0.4, 0.5, WALL.SHOCK);
        this.burst(this.add, e.x, e.y + 1, e.z, 12, 5, 12, 0.6, 0.3, 0.6, 0.2, 0.05, 10, 2, red, 1.0, ADD.STREAK, 0.04);
        this.smoke(e.x, e.y + 0.5, e.z, 4, 1.4, C3, 0.5, 1, 1.6);
        this.iMul = i0;
        this.light(e.x, e.y + 3, e.z, red, 400, 15, 4);
        return;
      }
      case 'quake': return this.quake(e.x, e.y, e.z, e.radius, 'towerId' in e);
      case 'gold': return this.gold(e.x, e.y, e.z, e.amount);
      case 'absorb': return this.absorbed(e.x, e.y, e.z, e.x1, e.y1, e.z1, e.element);
      case 'levelup': {
        const t = this.towerLookup?.(e.towerId);
        if (t) this.levelupAt(t.x, t.y, t.z, t.muzzleY);
        return;
      }
    }
  }

  /** the absorbed tower comes apart from the foot up and its pieces fly into the crown of the other */
  private absorbed(x: number, y: number, z: number, x1: number, y1: number, z1: number, el: ElementId) {
    const L = LOOK[el], n = Math.round(110 * this.m), fly = 0.75;
    this.decal(false, x, y + 0.08, z, 5, L.body, 1.4, 1.1, DGLOW.RUNE, false);
    this.flash(x, y + 3, z, 2, 7, L.body, 2, 0.5, SPR.STAR, 6);
    for (let i = 0; i < n; i++) {
      const a = rnd() * 6.283, r = 0.5 + rnd() * 1.4, h = rnd() * 6, life = fly + rnd() * 0.25, px = x + Math.cos(a) * r, py = y + 0.3 + h, pz = z + Math.sin(a) * r, g = 9;
      // thrown so that gravity brings it to the crown exactly at the end of its life
      this.add.emit(px, py, pz, (x1 - px) / life, (y1 - py) / life + 0.5 * g * life, (z1 - pz) / life, life, 0.55, 0.22, g, 0, L.body[0], L.body[1], L.body[2], 1.5, ADD.STAR, 0.05, -1e4, (h / 6) * 0.45);
    }
    this.flash(x1, y1, z1, 1.5, 7, LOOK.gold.body, 2.4, 1.3, SPR.STAR, 7);
  }

  /** Level-up burst at a tower base (the levelup event has no position: the game calls this with the tower's). */
  levelupAt(x: number, y: number, z: number, muzzleY = 6) {
    const G = LOOK.gold;
    this.wall(x, y, z, 1.2, 1.6, muzzleY + 10, G.body, 1.6, 1.4, WALL.PILLAR);
    this.decal(false, x, y + 0.08, z, 5, G.body, 1.4, 1.2, DGLOW.RUNE, false);
    this.decal(false, x, y + 0.08, z, 7, G.core, 1.2, 0.7, DGLOW.SHOCK, true);
    this.flash(x, y + muzzleY, z, 2, 9, G.body, 3, 0.7, SPR.STAR, 8);
    for (let i = 0; i < Math.round(40 * this.m); i++) {
      const a = rnd() * 6.283, r = 0.8 + rnd() * 1.6;
      this.add.emit(x + Math.cos(a) * r, y + rnd() * 2, z + Math.sin(a) * r, -Math.sin(a) * 2, 4 + rnd() * 6, Math.cos(a) * 2, 1.2 + rnd() * 0.6, 0.35, 0.05, -1, 1, G.accent[0], G.accent[1], G.accent[2], 1.6, ADD.STAR);
    }
  }

  private onHit(x: number, y: number, z: number, el: ElementId, size: number, crit: boolean) {
    if (this.bossN && this.bossNear(x, z)) {
      // sustained fire on a boss: a handful of small bursts per frame, merged per spot
      if (this.bossFx >= 4 || !this.hitGate(x, z, 0.12)) return;
      this.bossFx++;
      size *= 0.6;
    } else if (!this.hitGate(x, z, crit ? 0.03 : 0.07)) return;
    const i0 = this.iMul; this.iMul = this.loadMul() * (this.bossN ? this.bossDim(x, z, 0) : 1);
    try { this.hitBody(x, y, z, el, size, crit); } finally { this.iMul = i0; }
  }

  /** a blow on armour. Most of it stopped: a few dull chips and a grey spark. Through it: steel splinters fly and a clean white crack */
  private onArmour(x: number, y: number, z: number, through: boolean) {
    if (this.admit(x, y, z, 2, 0.4) <= 0.15) return;
    if (through) {
      this.burst(this.alpha, x, y, z, 7, 4, 9, 0.9, 0.4, 0.8, 0.26, 0.12, 20, 1, STEEL, 1, ALPHA.CHUNK, 0, y - 2);
      this.burst(this.add, x, y, z, 6, 7, 15, 0.5, 0.12, 0.26, 0.13, 0.03, 12, 3, STEEL, 1.5, ADD.STREAK, 0.04);
    } else { // it glances off: sparks fly wide and drop
      this.burst(this.alpha, x, y, z, 5, 2, 6, 0.6, 0.3, 0.5, 0.26, 0.12, 18, 1, METAL, 1.7, ALPHA.CHUNK, 0, y - 1.5);
      this.burst(this.add, x, y, z, 9, 6, 13, 0.7, 0.16, 0.36, 0.14, 0.03, 22, 2, SPARK, 1.7, ADD.STREAK, 0.045, y - 1.8);
    }
  }

  private hitBody(x: number, y: number, z: number, el: ElementId, size: number, crit: boolean) {
    const L = LOOK[el];
    const s = Math.max(0.4, size);
    this.flash(x, y, z, s * 1.5, s * (crit ? 6 : 3), L.body, crit ? 1.8 : 1.0, crit ? 0.22 : 0.12, crit ? SPR.STAR : SPR.GLOW, crit ? 6 : 0);
    const n = crit ? 10 : 3;
    switch (el) {
      case 'fire':
        this.tongues(x, y, z, crit ? 3 : 1, Math.max(0.5, s * 1.4), L);
        if (crit) this.burst(this.add, x, y, z, 3, 2, 5, 0.8, 0.3, 0.6, 0.12, 0.04, 6, 2, L.accent, 1.2, ADD.EMBER);
        break;
      case 'frost': this.burst(this.alpha, x, y, z, n, 3, 7, 0.5, 0.4, 0.7, 0.16, 0.1, 16, 1, ICE, 1, ALPHA.CHUNK, 0, y - 1.5); break;
      case 'lightning': this.burst(this.add, x, y, z, n + 2, 5, 14, 0.3, 0.12, 0.25, 0.12, 0.03, 10, 3, L.body, 1.3, ADD.STREAK, 0.03); break;
      case 'poison':
        this.burst(this.alpha, x, y, z, n + 3, 1.5, 4, 0.6, 0.5, 0.8, 0.26, 0.18, 12, 1, C15, 0.95, ALPHA.DROP, 0.05, y - 1.5);
        this.burst(this.add, x, y, z, 3, 0.3, 1, 1, 0.5, 0.8, 0.2, 0.45, -1, 1, L.core, 0.8, ADD.GLOW);
        break;
      case 'arcane':
        this.burst(this.add, x, y, z, n + 2, 3, 8, 0.4, 0.3, 0.6, 0.3, 0.05, 2, 3, rnd() < 0.5 ? L.body : L.accent, 1.4, ADD.STAR);
        if (crit) this.decal(false, x, y - 0.8, z, 1.6, L.body, 1.0, 0.5, DGLOW.RUNE);
        break;
      case 'gravity': this.implode(x, y, z, 1.6 * s, 6 + n, L.edge); this.flash(x, y, z, s * 2.2, s * 0.5, L.edge, 1.2, 0.2, SPR.LENS); break;
      case 'gold':
        this.burst(this.alpha, x, y, z, 1 + (crit ? 3 : 0) + (rnd() < 0.5 ? 1 : 0), 2, 5, 1.2, 0.8, 1.1, 0.4, 0.4, 20, 0.4, COIN, 1, ALPHA.COIN, 0, y - 1.5);
        this.burst(this.add, x, y, z, n, 2, 6, 0.6, 0.4, 0.7, 0.3, 0.05, 6, 2, L.accent, 1.4, ADD.STAR);
        break;
    }
    if (crit) this.shaker.jolt(0.015);
  }

  /** Explosion; `force` skips the on-screen load governor (Cataclysm casts, meteors, overheat). */
  explode(x: number, y: number, z: number, el: ElementId, radius: number, force = false) {
    const R0 = Math.max(0.8, radius), foes = force || !crowd.total || (this.bossN && this.bossDim(x, z, R0) < 0.99) || y - (this.gy?.(x, z) ?? y) > 2.5 ? 99 : crowd.within(x, z, R0);
    if (foes <= 2) return this.pieceHit(x, y, z, R0, el); // the show belongs where the enemies are
    let g = force ? 1 : this.admit(x, y, z, R0 * 1.6, 0.45 + Math.min(0.4, R0 * 0.04));
    // a recorded blast brings its own dark smoke and cannot wash the picture out: it keeps most of its strength in a crowd of them,
    // until there are many; then those that go off side by side at once join into fewer, larger ones
    const kind = el === 'fire' ? 'blast' : el === 'frost' || el === 'poison' || el === 'gravity' ? 'dust' : null;
    if (kind && this.flip.ready && R0 > 1.6 && this.level === 0) { if (!force && this.flip.count > 5 && this.flip.swell(kind, x, z, this.flip.count > 9 ? 0.75 : 0.42)) { this.burst(this.add, x, y + 0.3, z, 6, 6, 14, 0.8, 0.3, 0.6, 0.14, 0.04, 9, 1.5, LOOK[el].body, 1, ADD.STREAK, 0.04); return; } else if (this.flip.count < 8) g = Math.max(g, el === 'fire' ? 0.7 : 0.5); }
    if (g <= 0.15) {
      // token: no additive light at all, just the ground mark and a puff so the hit still registers
      this.decal(true, x, y + 0.06, z, R0 * 0.9, el === 'frost' ? RIME : C1, 0.7, 3, el === 'frost' ? DDARK.RIME : DDARK.SCORCH);
      if (el === 'fire' && this.flip.ready && this.flip.count < 12) this.flip.add('blast', x, y, z, R0 * 0.5, REEK, 0.55, LOOK.fire.body, 0.55, 2, 0, (rnd() - 0.5) * 0.4); // small and gone in a second
      else if (rnd() < 0.5) this.smoke(x, y + 0.4, z, 1, R0 * 0.5, SOOT, 0.35, 0.8, 1.0);
      return;
    }
    const bk = this.bossN ? this.bossDim(x, z, R0) : 1;
    const m0 = this.m, i0 = this.iMul;
    this.m = m0 * g * (bk < 0.99 ? 0.4 : 1); this.iMul = g * bk;
    try { this.explodeBody(x, y, z, el, R0 * (0.75 + 0.25 * g) * Math.min(1, 0.7 + foes * 0.03), g, bk < 0.99); } finally { this.m = m0; this.iMul = i0; }
  }

  /** a piece of a shot goes off: a spark of its element, a few clods, a small scorch mark. No cloud: the shell itself had that, and there are dozens of these */
  private pieces = 0; private pieceAt = -1;
  private pieceHit(x: number, y: number, z: number, R: number, el: ElementId) {
    if (this.pieceAt !== this.time) { this.pieceAt = this.time; this.pieces = 0; }
    if (this.pieces++ > 12 || this.share(x, y, z, 1) === 0) return;
    const L = LOOK[el], s = Math.min(1.1, 0.3 + R * 0.14);
    this.flash(x, y + 0.4, z, s, s * 3.2, L.body, 1.6, 0.13, SPR.STAR, 5);
    this.burst(this.add, x, y + 0.3, z, 7, 4, 9 + R, 0.9, 0.18, 0.4, 0.15, 0.03, 16, 2, L.accent, 1.4, ADD.STREAK, 0.045);
    this.burst(this.alpha, x, y + 0.2, z, 4, 2, 6, 1, 0.4, 0.8, 0.2, 0.14, 20, 0.5, DIRT, 1, ALPHA.CHUNK, 0, y);
    if (this.pieces < 5) this.decal(true, x, y + 0.05, z, R * 0.45, el === 'frost' ? RIME : C1, 0.4, 1.6, el === 'frost' ? DDARK.RIME : DDARK.SCORCH);
  }

  /** what a Siege Orb adds to its burst: earth thrown up in a crown, a short ring of dust low over the ground, and a hole of scorched ground that stays a while */
  private orbs = 0; private orbAt = -9; // how many siege orbs landed within about a second
  private siegeBlast(x: number, y: number, z: number, R: number, force: number, el: ElementId) {
    const lvl = this.level > 1 ? 0.6 : this.level > 0 ? 0.8 : 1; // explode() has asked for the room already; a siege orb comes every few seconds
    const m0 = this.m, big = Math.min(1.4, force), k = Math.max(0.5, lvl) * big; this.m = m0 * lvl;
    try {
      this.flash(x, y + R * 0.25, z, R * 1.5, R * 2.8, WHITEHOT, 3.4, 0.12, SPR.GLOW, 0, 0, true); // the heart of light: gone before one can look at it
      // a thin ring of soil runs outward over the ground and is gone in 0.6 s; the weight is in the light, the earth and the bodies it throws
      const rec = this.flip.ready, late = this.time - this.orbAt; this.orbs = this.orbs * Math.max(0, 1 - late) + 1; this.orbAt = this.time;
      const many = this.orbs > 5 || this.flip.count > 10; // a battery at work: each ring smaller
      if (rec) this.flip.add('dust', x, y, z, R * (many ? 0.75 : 0.95), SOIL, many ? 0.4 : 0.55, NONE, 0, 2.6 + rnd() * 0.3, 0, (rnd() - 0.5) * 0.3);
      else for (let i = 0, n = Math.round(12 * k); i < n; i++) {
        const a = ((i + rnd() * 0.9) / n) * 6.283, ca = Math.cos(a), sa = Math.sin(a), sp = R * 4 * (0.85 + rnd() * 0.4);
        this.alpha.emit(x + ca * R * 0.4, y + 0.3, z + sa * R * 0.4, ca * sp, 0.6, sa * sp, 0.6, R * 0.2, R * 0.4, 0, 2.8, SOIL[0], SOIL[1], SOIL[2], 0.4, ALPHA.SMOKE);
      }
      const L = LOOK[el];
      if (!many) { // the weight of it: rays, a ring that runs through the ground, fire and splinters that skim the road, cracks and a crater that glow and cool
        this.flash(x, y + 1, z, R * 0.8, R * 3.6, WHITE, 1.7, 0.1, SPR.STAR, 6, 0, true);
        this.decal(false, x, y + 0.07, z, R * 1.6, L.body, 0.8, 0.2, DGLOW.SHOCK, true);
        this.light(x, y + 2.5, z, L.body, 320 * R, R * 6, 6);
        if (el === 'fire') for (let i = 0; i < 16; i++) {
          const a = ((i + rnd() * 0.7) / 16) * 6.283, ca = Math.cos(a), sa = Math.sin(a), sp = R * (3 + rnd() * 1.4), C = rnd() < 0.4 ? L.accent : L.body;
          this.add.emit(x + ca * R * 0.3, y + 0.4, z + sa * R * 0.3, ca * sp, 0.6, sa * sp, 0.3 + rnd() * 0.15, R * 0.4, R * 0.14, -2, 3.6, C[0], C[1], C[2], 1.4, ADD.FLAME);
        }
        this.burst(this.add, x, y + 0.35, z, 22, R * 4, R * 8, 0.08, 0.18, 0.36, 0.28, 0.05, 6, 2.6, L.accent, 1.8, ADD.STREAK, 0.05, y);
      }
      this.decal(false, x, y + 0.09, z, R * 0.62, L.body, 0.7, 1.6, DGLOW.CRATER, true);
      if (!many) this.decal(true, x, y + 0.06, z, R * 1.15, C0, 0.95, 5, DDARK.CRACK, true);
      // the wave of earth: a fan of streaks straight up, then a leaning crown of clods and stones that come down again
      for (let i = 0; i < Math.round((many ? 5 : 12) * k); i++) {
        const a = rnd() * 6.283, sp = R * (0.3 + rnd() * 0.9), c = 0.8 + rnd() * 0.5;
        this.alpha.emit(x + Math.cos(a) * 0.6, y + 0.3, z + Math.sin(a) * 0.6, Math.cos(a) * sp, 11 + rnd() * 9, Math.sin(a) * sp, 0.45 + rnd() * 0.2, 0.4, R * (0.16 + rnd() * 0.1), 16, 1, DIRT[0] * c, DIRT[1] * c, DIRT[2] * c, 0.8, ALPHA.SMOKE);
      }
      for (let i = 0; i < Math.round((many ? 40 : 66) * k); i++) {
        const a = rnd() * 6.283, ca = Math.cos(a), sa = Math.sin(a), far = i % 6 === 0, sp = R * (far ? 2.4 + rnd() * 1.2 : 0.8 + rnd() * 1.7), s = far ? 0.8 + rnd() * 0.7 : 0.4 + rnd() * rnd() * 1.4, c = 0.35 + rnd() * 0.5, up = far ? 11 + rnd() * 4 : 8 + rnd() * 9;
        const x0 = x + ca * R * 0.3, z0 = z + sa * R * 0.3, air = up / 13; // the time until it is down again
        this.alpha.emit(x0, y + 0.3, z0, ca * sp, up, sa * sp, far ? air : air + 0.35, s, far ? s : s * 0.85, 26, 0, DIRT[0] * c, DIRT[1] * c, DIRT[2] * c, 1, ALPHA.CHUNK, 0, y);
        // the ones that fly far leap twice more, each time lower
        if (far) for (let b = 1, T = air, q = sp, X = x0 + ca * sp * air, Z = z0 + sa * sp * air; b < 3; b++) { const u = up * 0.42 ** b, t = u / 13; q *= 0.6; this.alpha.emit(X, y + 0.05, Z, ca * q, u, sa * q, b < 2 ? t : t + 0.4, s, b < 2 ? s : s * 0.6, 26, 0, DIRT[0] * c, DIRT[1] * c, DIRT[2] * c, 1, ALPHA.CHUNK, 0, y, T); T += t; X += ca * q * t; Z += sa * q * t; }
      }
      this.burst(this.add, x, y + 0.4, z, 26 * big, R * 2, R * 4.5, 0.9, 0.5, 1.1, 0.16, 0.04, 18, 1.1, C20, 1.3, ADD.EMBER, 0, y); // glowing splinters
      this.decal(true, x, y + 0.05, z, R * 0.85, C0, 0.95, 4, DDARK.SCORCH);
    } finally { this.m = m0; }
  }

  private explodeBody(x: number, y: number, z: number, el: ElementId, R: number, g: number, onBoss = false) {
    const L = LOOK[el];
    const big = Math.min(3, R / 3);
    const gy = y + 0.06;
    // universal: hot flash, shockwave ring, sparks
    // bright core is brief (<0.15 s); smoke + dark debris carry the rest so the ground stays readable
    const ball = el === 'fire' && this.flip.ready; // a simulated fireball brings its own heart and smoke
    const rec = this.flip.ready, room = this.flip.count < 6; // recorded pieces to spare: the second and third act of a blast
    if (ball) this.flash(x, y + R * 0.35, z, R * 1.4, R * 2.1, WHITEHOT, onBoss ? 0.7 : rnd() < 0.15 ? 3 : 2, 0.17, SPR.GLOW); // nothing else on the screen is as bright, for a moment
    else if (rec) { if (!onBoss) this.flash(x, y + R * 0.3, z, R, R * 1.6, L.core, 1, 0.1, SPR.GLOW); }
    else if (!onBoss) { // centred on a boss: no bright core, smoke + debris only
      this.flash(x, y + R * 0.3, z, R * 0.5, R * 1.7, L.body, 1.0, 0.13, SPR.STAR, 8);
      this.flash(x, y + R * 0.3, z, R * 0.6, R * 1.1, L.body, 0.9, 0.07, SPR.GLOW);
    }
    if (!rec) this.decal(false, x, gy + 0.02, z, R * 1.4, L.body, 0.75, 0.32 + big * 0.05, DGLOW.SHOCK, true);
    if (!rec && R > 2.5 && g > 0.6) this.wall(x, y, z, R * 0.3, R * 1.2, R * 0.5, L.body, 0.45, 0.3, WALL.SHOCK);
    if (el !== 'gravity' && g > 0.7 && this.screenLoad < LOAD_SOFT) this.light(x, y + R * 0.6 + 1, z, L.body, 70 * R * R, R * 3.5, 9);
    if (el !== 'fire' && el !== 'frost') this.burst(this.alpha, x, y + 0.3, z, 3 + R, R * 1.5, R * 4, 1.0, 0.6, 1.1, 0.18, 0.12, 20, 0.6, SOOT, 1, ALPHA.CHUNK, 0, y);
    this.shaker.jolt(0.06 * R);
    const nS = 10 + R * 7;
    switch (el) {
      case 'fire': {
        // the fireball folds into dark smoke and drifts off (fx/flip.ts); until its pictures are in: licks of flame and puffs
        const pk = crowd.thin(x, z), ig = Math.min(1, this.iMul);
        if (ball) {
          if (R > 3 && room && !onBoss) this.flip.add('blast', x + (rnd() - 0.5) * R * 0.3, y + R * 0.7, z, R * Math.min(0.6, 0.2 + R * 0.06), REEK, 0.55, L.body, 1.5 + 0.3 * ig, 1.7 + rnd() * 0.15, 0.07, (rnd() - 0.5) * 0.3); // a strong one climbs: a second ball rolls up out of the first
          this.flip.add('blast', x, y, z, R * (0.86 + rnd() * 0.12), REEK, (0.62 - 0.12 * pk) * (onBoss ? 0.5 : 1), L.body, (1.15 + 0.5 * ig) * (onBoss ? 0.5 : 1), 1.7 + 0.2 * pk + rnd() * 0.25, 0, (rnd() - 0.5) * 0.3);
        }
        else for (let i = 0; i < Math.round((5 + R * 2.5) * this.m); i++) {
          // licking tongues: mostly upward, spread over the blast footprint
          const a = rnd() * 6.283, rr = R * Math.sqrt(rnd()) * 0.7, sp = R * (0.3 + rnd() * 0.5);
          const C = rnd() < 0.15 ? L.accent : rnd() < 0.7 ? L.body : L.edge;
          this.add.emit(x + Math.cos(a) * rr, y + 0.2, z + Math.sin(a) * rr, Math.cos(a) * sp, R * (1.0 + rnd() * 0.9), Math.sin(a) * sp, 0.3 + rnd() * 0.25,
            R * (0.6 + rnd() * 0.4), R * 0.2, -4, 2.5, C[0], C[1], C[2], 0.6 * this.iMul, ADD.FLAME);
        }
        this.burst(this.add, x, y + 0.3, z, nS * (ball ? 0.6 : 0.3), R * 2, R * 5.5, 0.9, 0.5, 1.4, 0.16, 0.04, 9, 1.2, L.accent, 1.0, ADD.EMBER, 0, y);
        this.burst(this.add, x, y + 0.3, z, nS * 0.12, R * 4, R * 8, 0.5, 0.2, 0.4, 0.12, 0.04, 12, 2.5, L.accent, 0.8, ADD.STREAK, 0.04);
        if (!ball) this.smoke(x, y + R * 0.5, z, 6 + R * 2, R * 0.9, L.smoke, 0.85, R * 0.6, 2.2 + big);
        this.burst(this.alpha, x, y + 0.3, z, 4 + R * 2, R * 2, R * 5, 1.1, 0.8, 1.4, 0.22, 0.14, 22, 0.6, DIRT, 1, ALPHA.CHUNK, 0, y);
        this.decal(true, x, gy, z, R * (rec ? 0.9 : 1.1), C1, 0.5, 3, DDARK.SCORCH);
        this.fields.patches.stamp(GROUND.BURN, x, gy, z, R * (rec ? 0.75 : 0.9), 0.7 * this.bare(x, z), 1.6);
        break;
      }
      case 'frost': {
        // a star of spears that shoots out of the ground, low and flat: all lean away, one upright in the middle
        if (rec) {
          const n = Math.round((7 + Math.min(6, R)) * Math.max(0.6, this.m)), a0 = rnd() * 6.283;
          for (let i = 0; i <= n; i++) {
            const mid = i === n, a = a0 + (i + (rnd() - 0.5) * 0.5) / n * 6.283, q = mid ? 0 : R * 0.14, px = x + Math.cos(a) * q, pz = z + Math.sin(a) * q, h = this.gy ? this.gy(px, pz) : y;
            this.fields.spear(px, Math.abs(h - y) < 2.5 ? h : y, pz, Math.min(1.8, R * (mid ? 0.42 : i % 2 ? 0.4 : 0.58)) * (0.85 + rnd() * 0.3), mid ? 0.7 : 0.5, mid ? 0.1 : 0.95 + rnd() * 0.35, a, this.time + rnd() * 0.05, 0.75 + rnd() * 0.4);
          }
          this.fields.erupt(x, y, z, R * 0.8, Math.round(4 + R), this.time, this.gy);
        } else this.fields.erupt(x, y, z, R, Math.round((7 + R * 2.2) * Math.max(0.5, this.m)), this.time, this.gy);
        const mist = this.dust(x, y, z, R * 0.7, FROSTFOG, 0.8, 1.35);
        if (mist && !onBoss) this.flash(x, y + R * 0.3, z, R * 2.2, R * 1.2, L.core, 1.6, 0.22, SPR.STAR, 6);
        this.burst(this.alpha, x, y + 0.3, z, nS * (mist ? 0.7 : 1), R * 2, R * 6, 1.2, 0.7, 1.4, 0.42, 0.26, 20, 0.8, ICE, 1.15, ALPHA.CHUNK, 0, y);
        this.burst(this.add, x, y + 0.3, z, nS, R * 3, R * 7, 0.4, 0.3, 0.6, 0.3, 0.03, 4, 3, L.core, 1.0, ADD.STAR);
        if (!mist) for (let i = 0; i < Math.round(6 * this.m); i++) {
          const a = rnd() * 6.283, r = R * (0.3 + rnd() * 0.6);
          this.alpha.emit(x + Math.cos(a) * r, y + 0.4, z + Math.sin(a) * r, Math.cos(a) * R * 0.5, 0.3, Math.sin(a) * R * 0.5, 2.0, R * 0.6, R * 1.2, 0, 1, 0.18, 0.32, 0.48, 0.25, ALPHA.MIST);
        }
        this.fields.patches.stamp(GROUND.ICE, x, gy, z, R * (rec ? 0.95 : 1.1), 0.8, 3.5);
        break;
      }
      case 'lightning': {
        if (rec) { // it strikes from the sky, then runs out over the ground and forks
          const lean = (rnd() - 0.5) * 12, hi = 34; // from beyond the upper edge of the picture
          for (let i = 0; i < 3; i++) this.lightning.spawn(x + lean + i * 0.3, y + hi, z - 3 + rnd() * 2, x, y + 0.2, z, L.body, L.edge, i > 1 ? 0.6 : 1.1, 0.24 + rnd() * 0.12);
          const arms = Math.round((4 + R * 0.8) * Math.max(0.6, this.m)), a0 = rnd() * 6.283;
          for (let i = 0; i < arms; i++) {
            const a = a0 + (i + rnd() * 0.6) * 6.283 / arms, r = R * (0.5 + rnd() * 0.25), mx = x + Math.cos(a) * r, mz = z + Math.sin(a) * r;
            this.lightning.spawn(x, y + 0.3, z, mx, y + 0.25, mz, L.body, L.edge, 0.85, 0.32 + rnd() * 0.15);
            for (let k = -1; k < 2; k += 2) { const b = a + k * (0.35 + rnd() * 0.4), q = R * (0.4 + rnd() * 0.35); this.lightning.spawn(mx, y + 0.25, mz, mx + Math.cos(b) * q, y + 0.15, mz + Math.sin(b) * q, L.body, L.edge, 0.55, 0.36 + rnd() * 0.2); }
          }
          if (!onBoss) { this.flash(x, y + 0.4, z, R * 0.8, R * 1.5, L.edge, 0.9, 0.22, SPR.GLOW); this.flash(x, y + 0.6, z, R * 1.2, R * 0.7, L.edge, 1.1, 0.16, SPR.STAR, 7); }
          this.smoke(x, y + 0.2, z, 3, R * 0.22, SOOT, 0.5, 0.8, 1.2); // it leaves a wisp, no cloud
        }
        const arcs = rec ? 0 : Math.round((3 + R * 1.2) * this.m);
        for (let i = 0; i < arcs; i++) {
          const a = rnd() * 6.283, r = R * (0.7 + rnd() * 0.5);
          this.lightning.spawn(x, y + R * 0.4, z, x + Math.cos(a) * r, y + rnd() * 0.5, z + Math.sin(a) * r, L.body, L.edge, 0.45, 0.2 + rnd() * 0.1);
        }
        this.burst(this.add, x, y + 0.5, z, nS * 1.4, R * 4, R * 10, 0.6, 0.2, 0.5, 0.16, 0.03, 14, 2.6, L.core, 1.3, ADD.STREAK, 0.035);
        this.flash(x, y + R * 0.4, z, R * 2, R * 3, L.edge, 0.7, 0.07, SPR.GLOW);
        this.fields.patches.stamp(GROUND.STATIC, x, gy, z, R * (rec ? 0.9 : 1.1), 0.8, 0.9);
        this.decal(true, x, gy - 0.01, z, R * (rec ? 0.62 : 0.8), C2, 0.5, rec ? 1.8 : 3, DDARK.SCORCH);
        break;
      }
      case 'gravity': {
        // implosion: debris and streaks pulled IN, then violet ring
        for (let i = 0; i < Math.round(nS * this.m); i++) {
          const a = rnd() * 6.283, r = R * (1.0 + rnd() * 0.6), life = 0.35 + rnd() * 0.15;
          const k = 3, d = r * k / (1 - Math.exp(-k * life));
          const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
          this.add.emit(px, y + 0.3 + rnd() * R * 0.5, pz, -Math.cos(a) * d, 0.5, -Math.sin(a) * d, life, 0.18, 0.05, 0, k, L.edge[0], L.edge[1], L.edge[2], 1.3 * this.iMul, ADD.STREAK, 0.05);
        }
        if (rec) { // the dust of a blast run backwards: drawn in from all sides; stones follow it in and up; then all of it flies apart
          const T = 0.45;
          this.flip.add('dust', x, y, z, R * 0.78, VOID, 1, NONE, 0, -FLIPS.dust.life / T, 0, (rnd() - 0.5) * 0.3);
          for (let i = 0; i < Math.round((8 + R * 3) * this.m); i++) {
            const a = rnd() * 6.283, q = R * (0.7 + rnd() * 0.6), wait = rnd() * 0.12, v = q / (T - wait), h = (R * 0.55) / (T - wait);
            this.alpha.emit(x + Math.cos(a) * q, y + 0.2, z + Math.sin(a) * q, -Math.cos(a) * v, h * 0.4, -Math.sin(a) * v, T - wait, 0.28 + rnd() * 0.25, 0.12, -h * 2.4, 0.01, C6[0], C6[1], C6[2], 1, ALPHA.CHUNK, 0, y, wait);
          }
          // the hole: nothing comes out of it but its ring, until it shuts and lets go
          for (let i = 0; i < 2; i++) this.alpha.emit(x, y + R * 0.4, z, 0, 0, 0, T + 0.03, R * 0.9, R * 0.6, 0, 0.01, 0.004, 0.001, 0.008, 1, ALPHA.SMOKE);
          if (!onBoss) this.flash(x, y + R * 0.4, z, R * 0.5, R * 1.8, L.edge, 1.8, 0.18, SPR.GLOW, 0, T);
          this.flash(x, y + R * 0.4, z, R * 0.8, R * 2.4, L.edge, 1.8, 0.2, SPR.RING, 0, T);
          for (let i = 0; i < Math.round(nS * 0.8 * this.m); i++) {
            const a = rnd() * 6.283, v = R * (2 + rnd() * 5), w = R * (0.6 + rnd() * 2);
            if (i % 2) this.alpha.emit(x, y + R * 0.5, z, Math.cos(a) * v, w, Math.sin(a) * v, 0.8 + rnd() * 0.5, 0.26, 0.16, 20, 0.7, C6[0], C6[1], C6[2], 1, ALPHA.CHUNK, 0, y, T);
            else this.add.emit(x, y + R * 0.5, z, Math.cos(a) * v * 1.6, w, Math.sin(a) * v * 1.6, 0.35 + rnd() * 0.2, 0.16, 0.04, 6, 2.5, L.edge[0], L.edge[1], L.edge[2], 1.4 * this.iMul, ADD.STREAK, 0.04, -1e4, T);
          }
        }
        this.flash(x, y + R * 0.4, z, R * 2.2, R * (rec ? 1.05 : 0.6), L.edge, rec ? 2.4 : 1.4, rec ? 0.47 : 0.3, SPR.LENS);
        if (!rec) this.burst(this.alpha, x, y + 0.3, z, 4 + R * 2, R * 1.5, R * 4, 1.4, 0.8, 1.4, 0.2, 0.12, 18, 0.6, C6, 1, ALPHA.CHUNK, 0, y);
        this.fields.patches.stamp(GROUND.GRAVITY, x, gy, z, R * (rec ? 0.72 : 1.1), 0.8, 2.5);
        this.decal(false, x, gy, z, R * (rec ? 0.7 : 1), L.body, rec ? 0.5 : 1.2, rec ? 0.6 : 1.4, DGLOW.VORTEX);
        break;
      }
      case 'poison': {
        this.burst(this.alpha, x, y + 0.5, z, nS * (rec ? 0.4 : 1.3), R * 1.5, R * 4.5, 1.6, 0.7, 1.3, 0.38, 0.24, 14, 0.8, C17, 0.95, ALPHA.DROP, 0.07, y);
        // a cloud that swells slowly and hangs, where fire bursts
        if (rec) {
          // a splash, not a cloud: a low wave runs out and a crown of heavy drops stands up over it
          this.flip.add('dust', x, y, z, R * 0.92, BILE, onBoss ? 0.5 : 0.95, L.body, 0.5, 1.4 + rnd() * 0.1, 0, (rnd() - 0.5) * 0.3);
          const n = Math.round((6 + R * 1.6) * Math.max(0.5, this.m));
          for (let i = 0; i < n; i++) { const a = (i + rnd() * 0.5) / n * 6.283, v = R * (0.9 + rnd() * 0.7), late = i % 3 === 0 ? 0.18 + rnd() * 0.2 : 0; this.alpha.emit(x + Math.cos(a) * R * 0.2, y + 0.2, z + Math.sin(a) * R * 0.2, Math.cos(a) * v, 6 + rnd() * 5 + R * 0.4, Math.sin(a) * v, 0.9 + rnd() * 0.3, 0.3 + rnd() ** 2 * 1.1, 0.25, 18, 0.2, 0.1, 0.38, 0.02, 1, ALPHA.DROP, 0.075, y, late); }
        }
        else for (let i = 0; i < Math.round((4 + R) * this.m); i++) {
          const a = rnd() * 6.283, r = R * rnd() * 0.7;
          this.alpha.emit(x + Math.cos(a) * r, y + 0.5, z + Math.sin(a) * r, Math.cos(a) * R * 0.6, 0.6, Math.sin(a) * R * 0.6, 2.8, R * 0.5, R * 1.3, -0.1, 0.8, 0.08, 0.2, 0.02, 0.16, ALPHA.MIST);
        }
        this.burst(this.add, x, y + 0.3, z, nS * 0.5, R, R * 3, 1, 0.5, 1, 0.3, 0.4, 3, 1, L.core, 0.7, ADD.GLOW);
        const rb = this.bossN && this.bossDim(x, z, R) < 0.99 ? 0.55 : 1;
        this.fields.patches.stamp(GROUND.VENOM, x, gy, z, R * rb * (rec ? 0.9 : 1), 0.7, 3.5);
        if (!rec) this.decal(true, x, gy - 0.01, z, R * 0.9 * rb, C7, 0.35, 4, DDARK.SPLAT);
        break;
      }
      case 'arcane': {
        if (rec) { // the circle lets go of its light: it winds up from the rim to a point above, and bursts there
          const T = 0.4, turn = rnd() < 0.5 ? 1 : -1, top = y + R * 0.9;
          for (let i = 0; i < Math.round((18 + R * 7) * Math.max(0.5, this.m)); i++) {
            const a = rnd() * 6.283, wait = rnd() * 0.16, t = T - wait * 0.4, C = i % 3 ? L.body : [0.35, 0.85, 1], q = R * (0.8 + rnd() * 0.25), v = q / t;
            this.add.emit(x + Math.cos(a) * q, y + 0.2, z + Math.sin(a) * q, (-Math.cos(a) - Math.sin(a) * 0.5 * turn) * v, (top - y) / t, (-Math.sin(a) + Math.cos(a) * 0.5 * turn) * v, t, 0.45, 0.2, 0, 0.01, C[0], C[1], C[2], 1.5 * this.iMul, i % 2 ? ADD.STREAK : ADD.STAR, i % 2 ? 0.12 : 0, -1e4, wait);
          }
          if (!onBoss) { const ray = rnd() * 6.283; this.flash(x, top, z, R * 1.1, R * 2.4, L.body, 0.6, 0.3, SPR.STAR, 6, T); this.flash(x, top, z, R * 0.9, R * 0.4, L.core, 0.45, 0.25, SPR.GLOW, ray, T); }
          for (let i = 0; i < Math.round(nS * 0.7 * this.m); i++) { const a = rnd() * 6.283, v = R * (2 + rnd() * 4); this.add.emit(x, top, z, Math.cos(a) * v, (rnd() - 0.2) * R * 2.5, Math.sin(a) * v, 0.5 + rnd() * 0.4, 0.42, 0.06, 4, 2.2, i % 3 ? L.accent[0] : 0.35, i % 3 ? L.accent[1] : 0.85, i % 3 ? L.accent[2] : 1, 1.2 * this.iMul, ADD.STAR, 0, -1e4, T); }
        }
        this.burst(this.add, x, y + 0.5, z, nS * (rec ? 0.3 : 1), R * 2, R * 6, 0.6, 0.4, 0.9, 0.35, 0.05, 3, 2.5, L.body, 1.1, ADD.STAR);
        this.burst(this.add, x, y + 0.5, z, nS * (rec ? 0.3 : 0.7), R * 3, R * 7, 0.4, 0.3, 0.7, 0.14, 0.03, 4, 2.5, L.accent, 1.1, ADD.STREAK, 0.04);
        this.burst(this.add, x, y + 0.5, z, nS * 0.4, R * 2, R * 5, 0.6, 0.3, 0.7, 0.3, 0.05, 3, 2.5, [0.4, 0.9, 1], 1.0, ADD.STAR);
        if (rec) { // two circles, one on the ground and one in the air, turning against each other over a dark middle
          const spin = rnd() < 0.5 ? 1 : -1;
          this.decal(true, x, gy - 0.02, z, R * 0.42, [0.012, 0.002, 0.03], 1, 0.95, DDARK.VOID);
          this.decal(false, x, gy, z, R * 1.0, L.body, 1.5, 0.95, DGLOW.RUNE, false, rnd() * 6.28, spin * 1.6);
          this.decal(false, x, y + R * 0.75, z, R * 0.58, L.accent, 1.5, 0.75, DGLOW.RUNE, false, rnd() * 6.28, spin * -3);
          for (let i = 0; i < Math.round((6 + R) * Math.max(0.6, this.m)); i++) { const a = rnd() * 6.283, q = R * (0.45 + rnd() * 0.55), C = i % 4 ? L.body : [0.35, 0.85, 1]; this.add.emit(x + Math.cos(a) * q, y + 0.3, z + Math.sin(a) * q, 0, R * (0.8 + rnd() * 0.9), 0, 0.6 + rnd() * 0.45, 0.95 + rnd() * 0.5, 0.7, 0, 0.4, C[0], C[1], C[2], 1.6 * this.iMul, ADD.RUNE, 0.001, -1e4, rnd() * 0.3); }
          // the strike: a column of light from the lower circle through the upper one
          if (!onBoss) for (let i = 0; i < 2; i++) this.add.emit(x, y + R * 0.9, z, 0, 4, 0, 0.34, R * (i ? 0.2 : 0.55), R * 0.05, 0, 0.01, i ? 1 : L.body[0], i ? 0.85 : L.body[1], i ? 1 : L.body[2], (i ? 1.5 : 0.8) * this.iMul, ADD.STREAK, R * (i ? 1.1 : 0.45), -1e4, 0.36);
        } else this.decal(false, x, gy, z, R * 1.15, L.body, 1, 1.2, DGLOW.RUNE);
        break;
      }
      case 'gold': {
        if (rec) { // a fountain: coins thrown high, turning over, glinting where the light meets them
          for (let i = 0; i < Math.round((12 + R * 7) * Math.max(0.5, this.m)); i++) {
            const a = rnd() * 6.283, v = R * (0.3 + rnd() * 1.1), w = 9 + rnd() * 7 + R * 0.6, wait = rnd() * 0.2, ox = Math.cos(a) * v, oz = Math.sin(a) * v;
            this.alpha.emit(x, y + 0.4, z, ox, w, oz, 1.15 + rnd() * 0.35, 0.7 + rnd() * 0.2, 0.7, 22, 0.15, 0.85, 0.43, 0.05, 1, ALPHA.COIN, 0, y + 0.1, wait);
            if (i % 3 === 0) { const t = 0.25 + rnd() * 0.5; this.add.emit(x + ox * t, y + 0.4 + w * t - 11 * t * t, z + oz * t, ox, w - 22 * t, oz, 0.22, 0.2, 1.1, 22, 0.1, 1, 0.85, 0.5, 1.5 * this.iMul, ADD.STAR, 0, -1e4, wait + t); }
          }
          // the jet it rides on: narrow, tall, and falling back in on itself
          for (let i = 0; i < Math.round((10 + R * 5) * Math.max(0.5, this.m)); i++) { const a = rnd() * 6.283, v = R * rnd() * 0.45; this.add.emit(x, y + 0.3, z, Math.cos(a) * v, 12 + rnd() * 10 + R * 0.6, Math.sin(a) * v, 0.6 + rnd() * 0.5, 0.34, 0.14, 24, 0.2, L.body[0], L.body[1], L.body[2], 1.5 * this.iMul, ADD.STREAK, 0.09, y, rnd() * 0.3); }
          if (!onBoss) this.flash(x, y + 1, z, R * 1.2, R * 2, L.body, 1.6, 0.3, SPR.GLOW);
        } else this.gold(x, y, z, 6 + R * 3, true);
        this.burst(this.add, x, y + 0.5, z, nS, R * 2, R * 6, 0.8, 0.4, 0.9, 0.3, 0.05, 6, 2, L.accent, 1.1, ADD.STAR);
        const rays = this.dust(x, y, z, R * 0.6, GILT, 0.25, 1.7);
        this.decal(false, x, gy, z, R * (rays ? 0.7 : 1.1), L.body, rays ? 0.5 : 1.2, 1.6, DGLOW.SPARKLE);
        break;
      }
    }
  }

  private death(x: number, y: number, z: number, type: number, el: ElementId, scale: number, fell: boolean) {
    const def = ENEMY_TYPES[type] ?? ENEMY_TYPES[0];
    const h = def.height * Math.max(0.5, scale);
    const s = Math.sqrt(h);
    if (fell) { this.smoke(x, y + 0.2, z, 2, 0.6 * s, DIRT, 0.45, 0.6, 1.0); return; }
    const cy = y + h * 0.5;
    const L = LOOK[el];
    const i0 = this.iMul; this.iMul = this.loadMul();
    try { this.deathBody(x, y, z, def, h, s, cy, L, el); } finally { this.iMul = i0; }
  }

  /** dims small, frequent additive bits (hits, deaths) as the screen fills with bursts */
  private loadMul() { return Math.max(0.35, 1 - (this.screenLoad / LOAD_HARD) * 0.65); }

  private deathBody(x: number, y: number, z: number, def: (typeof ENEMY_TYPES)[number], h: number, s: number, cy: number, L: (typeof LOOK)[ElementId], el: ElementId) {
    // element-coloured dissolve sparks
    if (el === 'fire') this.tongues(x, y + 0.2, z, 1 + Math.round(s), 0.6 * s, L);
    else this.burst(this.add, x, cy, z, 2 + 2 * s, 1, 3.5, 1.2, 0.5, 0.9, 0.16, 0.04, -2, 1.5, L.body, 1.1, ADD.EMBER);
    switch (def.kind) {
      case 'skeleton':
        this.burst(this.alpha, x, cy, z, 8 * s, 2, 6, 1, 0.9, 1.4, 0.22 * s, 0.18 * s, 20, 0.5, BONE, 1, ALPHA.CHUNK, 0, y);
        this.smoke(x, y + 0.4, z, 2, 0.7 * s, C16, 0.4, 0.8, 1.2);
        break;
      case 'wraith':
        for (let i = 0; i < Math.round(6 * this.m); i++) this.alpha.emit(x, cy, z, (rnd() - 0.5) * 2, 1 + rnd() * 2, (rnd() - 0.5) * 2, 1.4, 0.6 * s, 1.6 * s, -0.5, 1, 0.6, 0.85, 1.0, 0.35, ALPHA.MIST);
        this.burst(this.add, x, cy, z, 10, 1, 4, 1.5, 0.6, 1.2, 0.3, 0.05, -2, 1, LOOK.frost.core, 1.4, ADD.STAR);
        break;
      case 'imp':
        this.burst(this.add, x, cy, z, 12, 2, 6, 0.8, 0.4, 0.9, 0.16, 0.04, 6, 1.5, LOOK.fire.accent, 2, ADD.EMBER);
        this.burst(this.alpha, x, cy, z, 6, 2, 5, 1, 0.5, 0.8, 0.14, 0.1, 16, 1, C18, 0.95, ALPHA.DROP, 0.05, y);
        this.smoke(x, cy, z, 3, 0.6, C5, 0.55, 1, 1.2);
        break;
      case 'juggernaut':
        this.burst(this.add, x, cy, z, 30, 5, 12, 0.8, 0.3, 0.6, 0.12, 0.03, 14, 1.5, [1, 0.75, 0.4], 2.2, ADD.STREAK, 0.04, y);
        this.burst(this.alpha, x, cy, z, 14, 3, 7, 1, 1, 1.5, 0.45, 0.4, 20, 0.5, C14, 1, ALPHA.CHUNK, 0, y);
        this.smoke(x, cy, z, 5, 1.4, C4, 0.4, 1.2, 1.4);
        this.shaker.jolt(0.15);
        break;
      case 'burrower':
        this.burst(this.alpha, x, cy, z, 10, 2, 5, 1, 0.6, 1, 0.24, 0.18, 16, 0.8, C19, 0.95, ALPHA.DROP, 0.05, y);
        this.burst(this.alpha, x, y + 0.3, z, 8, 2, 5, 1, 0.8, 1.2, 0.25, 0.2, 20, 0.5, DIRT, 1, ALPHA.CHUNK, 0, y);
        this.decal(true, x, y + 0.05, z, 1.2 * s, C13, 0.85, 5, DDARK.SPLAT);
        break;
      default: {
        // flesh: goblins, orcs, ogres, shamans, boss
        const nd = (6 + 6 * s) * (def.kind === 'boss' ? 4 : 1);
        this.burst(this.alpha, x, cy, z, nd, 2, 4 + 1.5 * s, 0.9, 0.5, 0.9, 0.09 * s, 0.07 * s, 16, 0.8, BLOOD, 0.95, ALPHA.DROP, 0.025, y);
        this.burst(this.alpha, x, cy, z, 3 * s, 2, 5, 1, 0.8, 1.2, 0.18 * s, 0.14 * s, 20, 0.6, C12, 1, ALPHA.CHUNK, 0, y);
        this.decal(true, x, y + 0.05, z, 0.9 * s * (def.kind === 'boss' ? 2 : 1), C8, 0.85, 6, DDARK.SPLAT);
        if (def.kind === 'boss' || def.kind === 'ogre') {
          this.smoke(x, y + 0.5, z, 5, 1.5, SOIL, 0.35, 0.8, 1.2);
          this.decal(false, x, y + 0.08, z, h * 1.4, C21, 0.7, 0.6, DGLOW.SHOCK, true);
          this.shaker.jolt(def.kind === 'boss' ? 1 : 0.2, def.kind === 'boss');
        }
      }
    }
    if (el === 'fire') this.smoke(x, cy, z, 2, 0.5 * s, LOOK.fire.smoke, 0.5, 1.2, 1.4);
    if (el === 'gold') this.gold(x, y, z, 3, true);
  }

  private shatter(x: number, y: number, z: number, scale: number) {
    const s = Math.sqrt(Math.max(0.5, scale));
    const cy = y + 0.9 * s;
    const F = LOOK.frost;
    this.flash(x, cy, z, 1, 4.5 * s, F.core, 2.6, 0.18, SPR.STAR, 6);
    this.burst(this.alpha, x, cy, z, 14 * s, 3, 9, 0.7, 0.6, 1.2, 0.3 * s, 0.22 * s, 22, 0.6, ICE, 1.2, ALPHA.CHUNK, 0, y);
    this.burst(this.add, x, cy, z, 16 * s, 4, 11, 0.4, 0.3, 0.6, 0.12, 0.03, 12, 2, F.core, 2.2, ADD.STREAK, 0.04, y);
    this.burst(this.add, x, cy, z, 10, 1, 4, 0.6, 0.5, 1.0, 0.35, 0.05, 1, 1.5, F.accent, 1.6, ADD.STAR);
    for (let i = 0; i < Math.round(3 * this.m); i++) this.alpha.emit(x, cy, z, (rnd() - 0.5) * 3, 0.5, (rnd() - 0.5) * 3, 1.4, 0.8 * s, 2 * s, 0, 1.5, 0.2, 0.35, 0.5, 0.25, ALPHA.MIST);
    this.decal(false, x, y + 0.07, z, 2.2 * s, F.body, 1.2, 0.4, DGLOW.SHOCK, true);
    this.decal(true, x, y + 0.05, z, 1.4 * s, RIME, 0.8, 3, DDARK.RIME);
    this.shaker.jolt(0.03);
  }

  private cuePose = newPose();
  private foe = { x: 0, y: 0, z: 0, r: 0 };
  /** tower-side cues: the tesla prong crackles as it charges, a mortar barrel smokes after a shot */
  private haloPts = new Float32Array(HALO_PTS * 3); private haloTaper = new Float32Array(HALO_PTS); private haloAt = { x: 0, y: 0, z: 0 };
  private towerCues(towers: readonly Tower[], dt: number) {
    if (this.level >= 2) return;
    const P = this.cuePose;
    for (const t of towers) {
      if (t.disabled > 0 || t.wrecked) continue;
      const d = t.recipe.delivery;
      if (t.stats.ring > 0) this.halo(t, dt);
      if (d === 'harpoon') { // the last second before the shot: a hair-thin line and a glint in the sight
        const left = t.cooldown / (t.overclock ? 2 : 1), on = t.aimTarget ?? -1, F = this.foe;
        if (on < 0 || left > 1 || left < -0.2 || !this.spears.foeAt?.(on, -1, F)) continue;
        muzzlePose(MUZZLE[d]!, t.level, t.recipe.mods, t.x, t.y, t.z, t.aimYaw, t.aimPitch, P);
        const k = 1 - Math.max(0, left), L = LOOK[t.recipe.element], B = this.beamPts;
        B[0] = P.x; B[1] = P.y; B[2] = P.z; B[3] = F.x; B[4] = F.y; B[5] = F.z;
        this.ribbons.strip(B, 2, 0.09, L.body[0], L.body[1], L.body[2], 0.32 * k, RIB.BEAM);
        this.sprites.add(P.x, P.y + 0.6, P.z, 0.5 + 0.8 * k * k, L.core[0], L.core[1], L.core[2], 0.5 * k * k, SPR.STAR);
        continue;
      }
      if (d !== 'arc' && d !== 'cannon') continue;
      const rig = MUZZLE[d]!;
      const L = LOOK[t.recipe.element];
      if (d === 'arc') {
        // charge 0..1 across the cooldown; only while it has something to zap (aimTarget)
        if ((t.aimTarget ?? -1) < 0) continue;
        const rate = Math.max(0.1, t.stats.rate * (t.overclock ? 2 : 1));
        const charge = 1 - Math.min(1, Math.max(0, t.cooldown) * rate);
        if (charge < 0.45 || rnd() > charge * charge * dt * 14) continue;
        muzzlePose(rig, t.level, t.recipe.mods, t.x, t.y, t.z, t.aimYaw, 0, P);
        // crackles creep from the coil crown out to the prong tip as the charge builds
        const cx = (P.px + P.x) / 2, cy = P.py + 0.2, cz = (P.pz + P.z) / 2;
        const a = rnd() * 6.283, r = 0.6 + rnd() * 0.6;
        const fromTip = rnd() < charge;
        this.lightning.spawn(fromTip ? P.x : cx, fromTip ? P.y : cy, fromTip ? P.z : cz, cx + Math.cos(a) * r, cy - 0.4 - rnd() * 0.8, cz + Math.sin(a) * r, L.core, L.body, 0.14 + 0.12 * charge, 0.07);
        this.sprites.add(P.x, P.y, P.z, 0.6 + 0.9 * charge, L.body[0], L.body[1], L.body[2], 0.5 * charge, SPR.GLOW);
      } else if (t.firing > 0.2 && rnd() < t.firing * dt * 8) {
        // spent-charge wisp curling off the mortar mouth
        muzzlePose(rig, t.level, t.recipe.mods, t.x, t.y, t.z, t.aimYaw, t.aimPitch, P);
        this.alpha.emit(P.x, P.y, P.z, P.dx * 0.5, 0.9, P.dz * 0.5, 1.4, 0.3, 0.9, -0.3, 1.2, C10[0], C10[1], C10[2], 0.35, ALPHA.SMOKE);
      }
    }
  }

  /** Halo on a Focus Lens: a tilted wheel of light turns round its head, three comets chasing each other; what it burns, it burns with sparks thrown off the wheel */
  private halo(t: Tower, dt: number) {
    const P = ringCentre(t), L = LOOK[t.recipe.element], on = t.ringOn ?? [], hot = on.length > 0 ? 1 : 0, Q = this.haloAt;
    const B = this.haloPts, W = this.haloTaper, N = HALO_PTS;
    const at = (a: number, k: number) => { ringPoint(t, P, a, Q); B[k * 3] = Q.x; B[k * 3 + 1] = Q.y; B[k * 3 + 2] = Q.z; };
    for (let k = 0; k < N; k++) at((k / (N - 1)) * Math.PI * 2, k);
    this.ribbons.strip(B, N, 1.1, L.body[0], L.body[1], L.body[2], 0.26 + 0.14 * hot, RIB.BOLT);
    for (let c = 0; c < RING_COMETS; c++) {
      const head = cometAngle(t, c);
      for (let k = 0; k < N; k++) { const f = k / (N - 1); at(head - (1 - f) * 1.9, k); W[k] = (0.25 + 0.75 * f) * Math.min(1, (1 - f) * 7 + 0.04); }
      this.ribbons.strip(B, N, 1.7, L.body[0], L.body[1], L.body[2], 1.2 + 0.7 * hot, RIB.TRAIL, W);
      this.ribbons.strip(B, N, 0.8, L.accent[0], L.accent[1], L.accent[2], 0.8 + 0.4 * hot, RIB.TRAIL, W);
      at(head, 0); const x = B[0], y = B[1], z = B[2];
      this.sprites.add(x, y, z, 2.6 + 0.6 * hot, L.body[0], L.body[1], L.body[2], 0.75 + 0.35 * hot, SPR.GLOW);
      this.sprites.add(x, y, z, 1.0 + 0.3 * hot, L.body[0], L.body[1], L.body[2], 0.9, SPR.STAR, 4, 1, (this.time * 0.4) % 1);
      if (rnd() < dt * 9 * this.m) this.add.emit(x, y, z, (x - P.px) * 0.5, 0.6 + rnd(), (z - P.pz) * 0.5, 0.7, 0.22, 0.04, -0.4, 1, L.body[0], L.body[1], L.body[2], 1.2, ADD.STAR);
    }
    for (const i of on) { // what it burns takes its sparks from the nearest comet
      const F = this.foe, life = 0.28;
      if (!this.spears.foeAt?.(i, -1, F)) continue;
      nearestComet(t, F.x, F.y, F.z, Q);
      this.sprites.add(F.x, F.y, F.z, 1.6 * (0.85 + 0.3 * rnd()), L.body[0], L.body[1], L.body[2], 0.8, SPR.STAR, 6, 1, rnd());
      for (let n = dt * 34 * this.m; n > rnd(); n--) this.add.emit(Q.x, Q.y, Q.z, (F.x - Q.x) / life + (rnd() - 0.5) * 3, (F.y - Q.y) / life + (rnd() - 0.5) * 3, (F.z - Q.z) / life + (rnd() - 0.5) * 3,
        life, 0.3, 0.12, 0, 0, L.body[0], L.body[1], L.body[2], 2, ADD.STREAK, 0.05);
    }
  }

  /** sparks thrown along a barrel direction (dx, dy, dz) in a cone of half-angle ~`spread` */
  private cone(pool: ParticlePool, x: number, y: number, z: number, dx: number, dy: number, dz: number, n: number, spread: number, sLo: number, sHi: number,
    life: number, s0: number, s1: number, grav: number, drag: number, col: RGB, a: number, mode: number, stretch = 0) {
    const cnt = Math.max(1, Math.round(n * this.m));
    for (let i = 0; i < cnt; i++) {
      const jx = dx + (rnd() - 0.5) * spread * 2, jy = dy + (rnd() - 0.5) * spread * 2, jz = dz + (rnd() - 0.5) * spread * 2;
      const l = hypot(jx, jy, jz) || 1, sp = sLo + (sHi - sLo) * rnd();
      pool.emit(x, y, z, jx / l * sp, jy / l * sp, jz / l * sp, life * (0.7 + 0.6 * rnd()), s0, s1, grav, drag, col[0], col[1], col[2], pool === this.add ? a * this.iMul : a, mode, stretch);
    }
  }

  /** element flavour on a muzzle: what comes out of the barrel besides light */
  private muzzleElement(x: number, y: number, z: number, dx: number, dy: number, dz: number, el: ElementId, k: number) {
    const L = LOOK[el];
    switch (el) {
      case 'fire': this.cone(this.add, x, y, z, dx, dy, dz, 3 * k, 0.25, 2, 5, 0.25, 0.5 * k, 0.15, -2, 3, L.body, 1, ADD.FLAME); break;
      case 'frost': this.cone(this.alpha, x, y, z, dx, dy, dz, 2 * k, 0.6, 1.2, 4, 0.8, 0.35 * k, 1.3 * k, -0.2, 2, [0.42, 0.56, 0.66], 0.2, ALPHA.MIST); break;
      case 'lightning': if (rnd() < 0.6) this.lightning.spawn(x, y, z, x + dx * 1.6 * k + (rnd() - 0.5), y + dy * 1.6 * k + (rnd() - 0.5), z + dz * 1.6 * k + (rnd() - 0.5), L.core, L.edge, 0.2, 0.08); break;
      case 'gravity': this.flash(x, y, z, 0.3, 1.6 * k, L.edge, 1.2, 0.18, SPR.LENS); break;
      case 'poison': this.cone(this.alpha, x, y, z, dx, dy, dz, 2 * k, 0.5, 1, 3, 0.6, 0.12, 0.08, 14, 0.5, [0.25, 0.6, 0.03], 0.95, ALPHA.DROP); break;
      case 'arcane': this.flash(x, y, z, 0.4, 1.4 * k, L.accent, 1.4, 0.2, SPR.RING); break;
      case 'gold': if (rnd() < 0.5) this.alpha.emit(x, y, z, dx * 3 + (rnd() - 0.5) * 2, 3, dz * 3 + (rnd() - 0.5) * 2, 0.8, 0.3, 0.3, 16, 0.5, 1.0, 0.5, 0.06, 1, ALPHA.COIN); break;
    }
  }

  private muzzle(x: number, y: number, z: number, el: ElementId, d: DeliveryId, dx = 0, dy = 0, dz = 0, size = 0.2) {
    const cap = [90, 50, 25][this.level];
    if (++this.muzzleThisFrame > cap) return;
    const L = LOOK[el];
    const aimed = dx !== 0 || dy !== 0 || dz !== 0;
    switch (d) {
      case 'bolt':
        // gatling flash: a short forward tongue + a cone of streaks along the barrel
        this.flash(x, y, z, 0.5, 1.3, L.body, 1.3, 0.06, SPR.STAR, 4);
        if (aimed) {
          this.flash(x + dx * 0.5, y + dy * 0.5, z + dz * 0.5, 0.35, 0.9, L.core, 1.1, 0.05, SPR.GLOW);
          if (rnd() < 0.45 * this.m) this.cone(this.add, x, y, z, dx, dy, dz, 2, 0.18, 8, 16, 0.1, 0.08, 0.02, 0, 3, L.body, 1.3, ADD.STREAK, 0.03);
          if (rnd() < 0.35) this.muzzleElement(x, y, z, dx, dy, dz, el, 0.8);
        } else if (rnd() < 0.3 * this.m) this.burst(this.add, x, y, z, 2, 4, 9, 0.2, 0.08, 0.15, 0.08, 0.02, 4, 3, L.body, 1.2, ADD.STREAK, 0.03);
        break;
      case 'cannon': {
        const big = Math.min(2, Math.max(1, size / 0.75));
        this.flash(x, y, z, 2 * big, 7 * big, L.body, 2.4, 0.18, SPR.STAR, 6); this.flash(x + dx, y + dy, z + dz, 1.6 * big, 3.4 * big, L.core, 1.8, 0.12, SPR.GLOW);
        if (aimed) {
          { const gy = this.gy?.(x, z) ?? y - 3; if (!this.dust(x - dx * 1.4, gy, z - dz * 1.4, 1.3 * big, SOIL, 0.45, 2.2)) this.smoke(x - dx * 1.4, gy + 0.3, z - dz * 1.4, 4, 0.9 * big, SOIL, 0.35, 0.4, 0.7); } // the shot shakes the dust out from under the gun
          // mortar blast: forward cone of fire, then a smoke ring rolling off the muzzle
          this.cone(this.add, x, y, z, dx, dy, dz, 6, 0.3, 6, 12, 0.22, 0.45 * big, 0.1, -1, 4, L.accent, 1.3, ADD.FLAME);
          let px = -dz, pz = dx; const pl = hypot(px, pz) || 1; px /= pl; pz /= pl;
          const qx = dy * pz, qy = dz * px - dx * pz, qz = -dy * px; // second ring axis (dir x p)
          const smokeC = el === 'fire' ? L.smoke : C10, puff = this.flip.ready && this.flip.add('puff', x + dx * 0.9 * big, y + (dy * 0.9 - 0.3) * big, z + dz * 0.9 * big, 1.05 * big, POWDER, 0.5, L.body, 0.35, 1.9, 0.03, (rnd() - 0.5) * 2);
          const n = puff ? 0 : Math.round(10 * Math.max(0.5, this.m));
          for (let i = 0; i < n; i++) {
            const a = ((i + rnd() * 0.8) / n) * 6.283, ca = Math.cos(a), sa = Math.sin(a);
            const rx = px * ca + qx * sa, ry = qy * sa, rz = pz * ca + qz * sa;
            const r0 = 0.35 * big, sp = (1.9 + rnd() * 0.9) * big; // uneven, or it is a string of beads
            this.alpha.emit(x + rx * r0 + dx * 0.2, y + ry * r0 + dy * 0.2, z + rz * r0 + dz * 0.2, rx * sp + dx * 2.2, ry * sp + dy * 2.2 + 0.3, rz * sp + dz * 2.2,
              1.1 + rnd() * 0.4, 0.55 * big, (1.5 + rnd() * 0.5) * big, -0.25, 2.2, smokeC[0], smokeC[1], smokeC[2], 0.55, ALPHA.SMOKE);
          }
          this.muzzleElement(x, y, z, dx, dy, dz, el, 1.4 * big);
        } else this.smoke(x, y, z, 3, 0.7, el === 'fire' ? L.smoke : C10, 0.5, 1.2, 1.2);
        this.burst(this.add, x, y, z, 4, 3, 8, 0.6, 0.2, 0.5, 0.14, 0.04, 6, 2, L.accent, 1.2, ADD.EMBER);
        this.shaker.jolt(0.01 * big);
        break;
      }
      case 'harpoon':
        // steam from the cylinders and a short hard flash: gas drives it, not powder
        this.flash(x, y, z, 0.8, 3, L.body, 1.8, 0.1, SPR.STAR, 4);
        if (aimed) {
          this.cone(this.add, x, y, z, dx, dy, dz, 6, 0.16, 10, 22, 0.16, 0.12, 0.03, 0, 3, L.accent, 1.3, ADD.STREAK, 0.04);
          for (const sg of [-1, 1]) this.cone(this.alpha, x - dx * 1.6, y - dy * 1.6, z - dz * 1.6, -dz * sg - dx * 0.4, 0.25, dx * sg - dz * 0.4, 4, 0.35, 3, 6, 0.8, 0.3, 1.1, -0.4, 3, C20, 0.3, ALPHA.SMOKE);
        }
        this.shaker.jolt(0.02);
        break;
      case 'beam':
        this.flash(x, y, z, 1.5, 2.5, L.body, 1.5, 0.12, SPR.GLOW);
        break;
      case 'arc':
        // the discharge: a hot ball on the prong and short crackles round it
        this.flash(x, y, z, 1, 3, L.body, 2.4, 0.12, SPR.STAR, 6);
        this.flash(x, y, z, 0.3, 1.6, L.core, 1.6, 0.1, SPR.GLOW);
        for (let i = 0; i < 3; i++) this.lightning.spawn(x, y, z, x + (rnd() - 0.5) * 2.2 - dx * 0.6, y + rnd() * 1.2, z + (rnd() - 0.5) * 2.2 - dz * 0.6, L.core, L.body, 0.2, 0.1);
        if (aimed) this.muzzleElement(x, y, z, dx, dy, dz, el, 0.8);
        break;
      case 'nova':
        // the charged crystal discharges (the ring itself is towerNova)
        this.flash(x, y, z, 1.5, 4.5, L.core, 2.2, 0.2, SPR.STAR, 4);
        break;
      case 'mine':
        // launcher kick: a puff and sparks out of the chute lip
        this.flash(x, y, z, 0.8, 2, L.body, 1.6, 0.15, SPR.STAR, 4);
        this.smoke(x, y, z, 2, 0.4, C10, 0.45, 0.8, 0.8);
        break;
      case 'summon':
        this.flash(x, y, z, 1, 3.5, L.body, 2, 0.3, SPR.SPIRIT);
        this.burst(this.add, x, y, z, 10, 1, 3, 0.5, 0.4, 0.8, 0.25, 0.04, -1, 2, L.accent, 1.5, ADD.STAR);
        break;
      case 'meteor':
        // the lens flares and a sigil climbs skyward from it (areafx.ts)
        this.flash(x, y, z, 1.5, 4, L.body, 2.2, 0.25, SPR.STAR, 8);
        this.area.sigil(x, y, z, el);
        break;
    }
  }

  /** earth slam: crack decal, dust ring, rock chunks. No additive light at all. */
  private quake(x: number, y: number, z: number, radius: number, slabs = false) { // `slabs`: a Heartquake throws rock, not dust
    const R = Math.max(2, radius);
    if (!slabs) this.decal(true, x, y + 0.05, z, R * 1.05, [0.035, 0.028, 0.022], 1, 2.2, DDARK.CRACK, true);
    if (!slabs) this.decal(true, x, y + 0.04, z, R * 0.45, C1, 0.7, 2.4, DDARK.SCORCH);
    // low dust wall: smoke puffs riding outward to the radius
    const n = slabs || this.dust(x, y, z, R * 0.8, DUST, 0.8, 0.9) ? 0 : Math.round((22 + R * 2.5) * Math.max(0.5, this.m));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + rnd() * 0.25, life = 1.3 + rnd() * 0.6;
      const k = 2.2, sp = R * (0.85 + rnd() * 0.25) * k / (1 - Math.exp(-k * life));
      const C = rnd() < 0.5 ? DIRT : C9;
      this.alpha.emit(x + Math.cos(a) * 0.8, y + 0.3 + rnd() * 0.4, z + Math.sin(a) * 0.8, Math.cos(a) * sp, 0.4 + rnd() * 0.6, Math.sin(a) * sp,
        life, 0.9 + R * 0.06, 1.8 + R * 0.12, -0.25, k, C[0], C[1], C[2], 0.6, ALPHA.SMOKE);
    }
    if (!slabs) this.smoke(x, y + 0.4, z, 5, R * 0.25, SOIL, 0.4, 1.2, 1.1);
    // flying rocks
    this.burst(this.alpha, x, y + 0.4, z, 12 + R * 2, R * 0.8, R * 2.2, 1.6, 0.9, 1.5, 0.35, 0.25, 24, 0.3, C9, 1, ALPHA.CHUNK, 0, y);
    this.burst(this.alpha, x, y + 0.3, z, 10 + R, R * 0.5, R * 1.5, 0.8, 0.6, 1.0, 0.18, 0.12, 22, 0.5, DIRT, 1, ALPHA.CHUNK, 0, y);
    this.shaker.jolt(0.3 + Math.min(0.5, R * 0.03));
  }

  private nova(x: number, y: number, z: number, radius: number, el: ElementId, force = false) {
    const R = Math.max(1, radius);
    const g = force ? 1 : this.admit(x, y, z, R, 0.45);
    if (g <= 0.15) return;
    const m0 = this.m, i0 = this.iMul;
    this.m = m0 * g; this.iMul = g;
    if (this.bossN) this.iMul *= this.bossDim(x, z, R * 0.3);
    try { this.novaBody(x, y, z, R, el); } finally { this.m = m0; this.iMul = i0; }
  }

  private novaBody(x: number, y: number, z: number, R: number, el: ElementId) {
    const L = LOOK[el];
    if (el === 'arcane') {
      // arcane novas are mostly enemy wards/blinks (shamans, teleporters): a thin faint ring and a few motes, no glyph
      this.decal(false, x, y + 0.08, z, R * 1.02, L.body, 0.22, 0.45, DGLOW.SHOCK, true);
      const n = Math.round((6 + R) * this.m);
      for (let i = 0; i < n; i++) {
        const a = rnd() * 6.283, life = 0.4 + rnd() * 0.2, k = 3, sp = R * k / (1 - Math.exp(-k * life));
        this.add.emit(x, y + 0.4, z, Math.cos(a) * sp, 0.3, Math.sin(a) * sp, life, 0.12, 0.04, 0, k, L.body[0], L.body[1], L.body[2], 0.6 * this.iMul, ADD.STAR);
      }
      return;
    }
    this.decal(false, x, y + 0.08, z, R * 1.08, L.body, 1.0, 0.4, DGLOW.SHOCK, true);
    this.decal(false, x, y + 0.07, z, R * 0.7, L.core, 0.45, 0.25, DGLOW.GLOW, false);
    this.wall(x, y, z, 0.6, R, Math.min(3.5, 0.8 + R * 0.25), L.body, 0.7, 0.4, WALL.SHOCK);
    this.flash(x, y + 1, z, R * 0.3, R * 0.9, L.core, 1.1, 0.12, SPR.GLOW);
    // ground-hugging radial streaks riding the ring
    const n = Math.round((24 + R * 3) * this.m);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + rnd() * 0.2, life = 0.35 + rnd() * 0.1;
      const k = 3, sp = R * k / (1 - Math.exp(-k * life));
      const C = rnd() < 0.5 ? L.body : L.core;
      this.add.emit(x + Math.cos(a) * 0.5, y + 0.3 + rnd() * 0.5, z + Math.sin(a) * 0.5, Math.cos(a) * sp, 0.5 + rnd(), Math.sin(a) * sp, life, 0.2, 0.08, 2, k, C[0], C[1], C[2], 1.1 * this.iMul, el === 'lightning' ? ADD.STREAK : ADD.EMBER, 0.04);
    }
    if (el === 'lightning') {
      for (let i = 0; i < Math.round(5 * this.m); i++) {
        const a = rnd() * 6.283;
        this.lightning.spawn(x, y + 1, z, x + Math.cos(a) * R, y + 0.2, z + Math.sin(a) * R, L.body, L.edge, 0.4, 0.2);
      }
    }
    if (el === 'frost') this.burst(this.alpha, x, y + 0.5, z, 10 + R, R, R * 2.5, 0.5, 0.4, 0.7, 0.25, 0.15, 18, 1.5, ICE, 1.1, ALPHA.CHUNK, 0, y);
    if (el === 'fire') this.smoke(x, y + 0.4, z, 4, R * 0.35, L.smoke, 0.45, 0.8, 1.4);
    if (el === 'poison') this.fields.patches.stamp(GROUND.VENOM, x, y + 0.06, z, R * 0.9 * (this.bossN && this.bossDim(x, z, R) < 0.99 ? 0.55 : 1), 0.6, 2);
    this.shaker.jolt(0.03 * R);
  }

  /**
   * A tower's own nova (sim tags it with towerId): the charged crystal flashes, light runs down the obelisk and
   * the ring rolls out along the ground from the foot (gy). Swell (growing) gets a thicker double ring.
   */
  private towerNova(id: number, x: number, gy: number, z: number, radius: number, el: ElementId) {
    const t = this.towerById(id);
    if (!t) return this.nova(x, gy + 0.5, z, radius, el);
    const L = LOOK[el];
    const c = emitterWorld(t, this.novaE);
    const g = this.admit(x, gy, z, radius, 0.45);
    if (g <= 0.15) return;
    const i0 = this.iMul; this.iMul = g * (this.bossN ? this.bossDim(x, z, radius * 0.3) : 1);
    try {
      // the discharge runs down the crystal and the obelisk to its foot
      this.beamPts[0] = c.x; this.beamPts[1] = c.y; this.beamPts[2] = c.z;
      this.beamPts[3] = x; this.beamPts[4] = gy + 0.3; this.beamPts[5] = z;
      this.ribbons.strip(this.beamPts, 2, 1.1, L.body[0], L.body[1], L.body[2], 1.2 * this.iMul, RIB.BEAM);
      this.flash(c.x, c.y, c.z, 1, 3.5, L.body, 1.4, 0.25, SPR.GLOW);
      const grow = t.stats.growing > 1;
      if (grow) {
        // Swell: a second, wider and thicker ring band rolling out behind the first
        this.wall(x, gy, z, 0.8, radius * 1.05, Math.min(4.5, 1.4 + radius * 0.3), L.body, 0.55, 0.55, WALL.SHOCK);
        this.decal(false, x, gy + 0.09, z, radius * 1.15, L.accent, 0.8, 0.55, DGLOW.SHOCK, true);
      }
      const m0 = this.m; this.m = m0 * g;
      try { this.novaBody(x, gy, z, radius, el); } finally { this.m = m0; }
    } finally { this.iMul = i0; }
  }
  private novaE = { x: 0, y: 0, z: 0 };

  private meteorWarn(x: number, y: number, z: number, radius: number, delay: number, el: ElementId, sx?: number, sy?: number, sz?: number, towerId?: number, slam = false) {
    let m = this.meteors.find((q) => !q.active);
    if (!m) { m = this.meteors[0]; for (const q of this.meteors) if (q.age / q.delay > m.age / m.delay) m = q; }
    m.active = true; m.x = x; m.y = y; m.z = z; m.radius = Math.max(1, radius); m.element = el; m.age = 0; m.delay = Math.max(0.15, delay); m.seed = rnd(); m.fell = false;
    m.proj.element = el; m.proj.size = Math.max(0.8, radius * 0.32); m.proj.kind = 'orb';
    // where it falls from: the sky back along the tower's aim (sim), or the parent crater for split fragments (hop)
    const H = 38 + m.radius * 3;
    if (sx === undefined || sy === undefined || sz === undefined) { sx = x - H * 0.35; sy = y + H; sz = z - H * 0.25; }
    m.sx = sx; m.sy = sy; m.sz = sz; m.hop = sy - y < 10;
    m.slam = slam;
    // Detonator: a bigger crater and scorch
    const t = towerId !== undefined ? this.towerById(towerId) : undefined;
    if (t?.stats.path?.again && t.anvil) m.proj.size *= 1 + 0.4 * (t.anvil.n - 1); // Extinction: each is a bigger rock than the last
    m.big = t && t.recipe.mods.includes('explosive') ? 1.5 : 1;
  }

  private updateMeteors(dt: number) {
    for (const m of this.meteors) {
      if (!m.active) continue;
      m.age += dt;
      const L = LOOK[m.element];
      const k = Math.min(1, m.age / m.delay);
      if (m.slam) this.darkDecals.add(m.x, m.y + 0.06, m.z, m.radius * (0.3 + 0.75 * k), 0.01, 0.01, 0.015, 0.25 + 0.7 * k, DDARK.VOID, 0, 0, m.seed); // its shadow grows
      this.glowDecals.add(m.x, m.y + 0.09, m.z, m.radius, L.body[0], L.body[1], L.body[2], m.slam ? 0.7 : 1.3, DGLOW.WARN, k, m.seed * 6, m.seed);
      // fall during the last part of the delay
      const fallT = m.hop ? m.delay : Math.min(m.slam ? 0.8 : 0.55, m.delay * 0.8);
      const tf = (m.age - (m.delay - fallT)) / fallT;
      if (tf >= 0 && tf < 1) {
        m.fell = true;
        const sx = m.sx, sy = m.sy, sz = m.sz;
        // fall: accelerating straight down the streak; hop: a split fragment arcing out of the crater
        const e = m.hop ? tf : tf * tf;
        const hopY = m.hop ? 4 * tf * (1 - tf) * (3 + hypot(m.x - sx, m.z - sz) * 0.5) : 0;
        const p = m.proj;
        p.px = p.x; p.py = p.y; p.pz = p.z;
        p.x = sx + (m.x - sx) * e; p.y = sy + (m.y + m.proj.size - sy) * e + hopY; p.z = sz + (m.z - sz) * e;
        p.vx = (m.x - sx) * 2 * tf / fallT; p.vy = (m.y - sy) * 2 * tf / fallT; p.vz = (m.z - sz) * 2 * tf / fallT;
        // fiery trail ribbon from a point behind the head
        const back = Math.min(1, 0.35 + tf * 0.5);
        const bt = Math.max(0, tf - back), eb = bt * bt;
        this.beamPts[0] = sx + (m.x - sx) * eb; this.beamPts[1] = sy + (m.y - sy) * eb; this.beamPts[2] = sz + (m.z - sz) * eb;
        this.beamPts[3] = p.x; this.beamPts[4] = p.y; this.beamPts[5] = p.z;
        this.ribbons.strip(this.beamPts, 2, m.proj.size * 3.2, L.body[0], L.body[1], L.body[2], 1.4, RIB.TRAIL);
        this.sprites.add(p.x, p.y, p.z, m.proj.size * 9, L.body[0], L.body[1], L.body[2], 0.8, SPR.GLOW);
        if (this.flip.ready) { // it sheds rolling fire, or the smoke of its element
          if (rnd() < dt * (m.slam ? 12 : 20)) { const u = m.proj.size * (m.slam ? 0.6 : 1.5 + rnd() * 0.7), hot = m.element === 'fire'; this.flip.add(hot ? 'blast' : 'puff', p.x, p.y - u * 0.4, p.z, u, hot ? REEK : L.smoke, 0.75, hot ? L.body : NONE, hot ? 0.8 : 0, (m.slam ? 3.4 : 1.9) + rnd() * 0.4, 0, (rnd() - 0.5) * 2); }
        } else if (due(0.8, dt)) this.alpha.emit(p.x, p.y, p.z, 0, 0, 0, 1.6, m.proj.size * 1.5, m.proj.size * 4, -0.3, 1, L.smoke[0], L.smoke[1], L.smoke[2], 0.6, ALPHA.SMOKE);
      }
      if (m.age >= m.delay) {
        m.active = false; m.fell = false;
        // a fragment's blast is the sim's own 'explode' event; only full meteors add the crater set piece
        if (!m.hop && !m.slam) this.meteorImpact(m.x, m.y, m.z, m.radius * m.big, m.element);
      }
    }
  }

  /** somebody stands on a mine: its rune snaps shut to a point, and a spark jumps */
  private mineClick(x: number, y: number, z: number, el: ElementId) {
    if (this.admit(x, y, z, 1.5, 0.3) <= 0.15) return;
    const L = LOOK[el];
    this.flash(x, y + 0.3, z, 2.6, 0.3, L.core, 1.5, 0.22, SPR.RING, 0, 0, true);
    this.burst(this.add, x, y + 0.2, z, 5, 3, 6, 1.4, 0.1, 0.2, 0.12, 0.03, 10, 2, L.accent, 1.5, ADD.STREAK, 0.04);
  }
  /** A mine goes off: no ball, a jet. A narrow column of fire and earth straight up, over in a moment, and a small dark hole */
  private mineBlast(x: number, y: number, z: number, R: number, el: ElementId) {
    const L = LOOK[el], gy = this.gy?.(x, z) ?? y - 0.8, b = Math.min(1.6, R / 3.2), g = this.admit(x, gy, z, R * 0.8, 0.4), H = 8.5 * b;
    this.decal(true, x, gy + 0.05, z, R * 0.6, C0, 0.9, 3, DDARK.SCORCH);
    if (g <= 0.15) return this.smoke(x, gy + 0.5, z, 1, R * 0.4, SOOT, 0.4, 2.5, 0.8);
    const i0 = this.iMul, m0 = this.m; this.iMul = g * (this.bossN ? this.bossDim(x, z, R) : 1); this.m = m0 * Math.max(0.5, g);
    try {
      for (let i = 0, n = Math.max(6, Math.round(14 * this.m)); i < n; i++) { // white-hot streaks ahead of the fire: they draw the column, no tube round it
        const a = rnd() * 6.283, s = rnd() * 0.9, v = (13 + rnd() * 15) * Math.sqrt(b), C = rnd() < 0.5 ? L.core : L.accent;
        this.add.emit(x + Math.cos(a) * 0.3 * b, gy + 0.3 + rnd() * 1.2, z + Math.sin(a) * 0.3 * b, Math.cos(a) * s, v, Math.sin(a) * s, 0.24 + rnd() * 0.22, 0.42 * b, 0.12, 20, 1, C[0], C[1], C[2], 2 * this.iMul, ADD.STREAK, 0.07);
      }
      this.flash(x, gy + 0.8, z, R * 0.55, R * 0.9, L.core, 1.8, 0.09, SPR.GLOW, 0, 0, true);
      for (let i = 0, n = Math.max(8, Math.round(24 * this.m)); i < n; i++) { // the jet: all at once, the fastest pieces highest
        const v = (6 + 15 * (i / n)) * Math.sqrt(b), a = rnd() * 6.283, s = 0.35 + rnd() * 0.7, C = i > n * 0.6 ? L.accent : L.body;
        this.add.emit(x + Math.cos(a) * 0.25, gy + 0.4 + rnd() * 0.5, z + Math.sin(a) * 0.25, Math.cos(a) * s, v, Math.sin(a) * s, 0.4 + rnd() * 0.22, (1.5 - 0.6 * (i / n)) * b, 0.35 * b, 14, 1.2, C[0], C[1], C[2], 1.3 * this.iMul, ADD.FLAME);
      }
      for (let i = 0, n = Math.max(6, Math.round(16 * this.m)); i < n; i++) { // earth and stones go up in it and rain down close by
        const a = rnd() * 6.283, s = 0.4 + rnd() * 1.5, v = 10 + rnd() * 9, c = 0.45 + rnd() * 0.5, big = 0.28 + rnd() * rnd() * 0.6;
        this.alpha.emit(x, gy + 0.3, z, Math.cos(a) * s, v, Math.sin(a) * s, v / 12 + 0.15, big, big * 0.8, 24, 0, DIRT[0] * c, DIRT[1] * c, DIRT[2] * c, 1, ALPHA.CHUNK, 0, gy);
      }
      for (let i = 0; i < 4; i++) this.alpha.emit(x, gy + 0.6 + i * 1.1 * b, z, (rnd() - 0.5) * 0.6, 3.2 - i * 0.3, (rnd() - 0.5) * 0.6, 0.9 + rnd() * 0.4, 0.8 * b, (1.5 + i * 0.25) * b, -0.2, 1.6, L.smoke[0], L.smoke[1], L.smoke[2], 0.6, ALPHA.SMOKE);
      if (el === 'lightning') this.lightning.spawn(x, gy, z, x + (rnd() - 0.5) * 1.5, gy + H, z, L.core, L.edge, 0.5, 0.16);
      else if (el === 'frost') this.fields.spear(x, gy, z, R * 1.2, 0.5, 0.08, rnd() * 6.283, this.time, 0.7);
    } finally { this.iMul = i0; this.m = m0; }
  }
  /** A Sky Anchor's stone strikes: everything goes flat. One white-hot moment, fire and splinters low over the ground, and a crater whose lip glows while it slows */
  private slamBlast(x: number, y: number, z: number, R: number, el: ElementId, force: number, stay: number) {
    const L = LOOK[el], gy = this.gy?.(x, z) ?? y - 0.5, whole = force >= 1, late = this.time - this.slamAt;
    this.slams = this.slams * Math.max(0, 1 - late) + 1; this.slamAt = this.time;
    const many = this.slams > 4, life = stay * force, h = gy + 0.06;
    const flat = whole && el === 'fire' && this.flip.ready;
    if (flat) { // no ball that rises: a low burst, and a ring of fire that shoots out over the ground
      this.explode(x, gy, z, el, R * 0.62, true);
      this.flip.add('dust', x, gy - R * 0.1, z, R * 1.15, REEK, 0.7, NONE, 0, 1.3 + rnd() * 0.1, 0, (rnd() - 0.5) * 0.3);
      for (let i = 0, n = many ? 12 : 24; i < n; i++) {
        const a = ((i + rnd() * 0.7) / n) * 6.283, ca = Math.cos(a), sa = Math.sin(a), sp = R * (3.6 + rnd() * 1.6), C = rnd() < 0.4 ? L.accent : L.body;
        this.add.emit(x + ca * R * 0.25, gy + 0.5, z + sa * R * 0.25, ca * sp, 0.6, sa * sp, 0.36 + rnd() * 0.2, R * 0.42, R * 0.16, -2, 3.6, C[0], C[1], C[2], 1.5, ADD.FLAME);
      }
    }
    else this.explode(x, y, z, el, R * 0.72, whole);
    this.decal(true, x, h, z, R * 0.62, C0, 0.95, life + 1.5, DDARK.SCORCH);
    this.decal(false, x, h + 0.04, z, R * 0.85, L.body, 1.7, life, DGLOW.CRATER, true);
    if (!whole) return;
    this.flash(x, gy + 0.6, z, R * 1.7, R * 0.9, WHITEHOT, 3, 0.13, SPR.GLOW, 0, 0, true); // it does not swell like a fireball, it is there at once
    this.flash(x, gy + 1, z, R * 0.7, R * 3, WHITE, 1.6, 0.09, SPR.STAR, 4, 0, true);
    this.decal(true, x, h + 0.01, z, R * 1.25, C0, 1, life + 2, DDARK.CRACK, true);
    if (!many) { if (!flat) this.dust(x, gy - R * 0.12, z, R * 1.05, DUST, 0.75, 1.5); }
    this.burst(this.add, x, gy + 0.35, z, 30, R * 4, R * 8, 0.06, 0.18, 0.4, 0.3, 0.06, 6, 2.6, L.accent, 2, ADD.STREAK, 0.05, gy, 0.06); // splinters skim the ground
    this.burst(this.alpha, x, gy + 0.3, z, 16, R * 1.8, R * 3.6, 0.22, 0.5, 0.9, 0.42, 0.34, 24, 0.6, DIRT, 1, ALPHA.CHUNK, 0, gy, 0.2);
    this.light(x, gy + 2.5, z, L.body, 450 * R, R * 6, 4);
    this.shaker.jolt(0.35 + R * 0.06);
  }
  private slams = 0; private slamAt = -9;

  private meteorImpact(x: number, y: number, z: number, R: number, el: ElementId) {
    const L = LOOK[el];
    this.explode(x, y, z, el, R, true);
    if (el !== 'fire' || !this.flip.ready) this.wall(x, y, z, R * 0.3, R * 0.45, R * 3.5, L.body, 0.8, 0.6, WALL.PILLAR);
    this.burst(this.alpha, x, y + 0.5, z, 10 + R * 3, R * 2, R * 5, 1.4, 1.2, 2.0, 0.35, 0.3, 22, 0.4, C9, 1, ALPHA.CHUNK, 0, y);
    this.smoke(x, y + 0.5, z, 6, R * 0.55, SOIL, 0.45, 2, 1.5);
    this.decal(true, x, y + 0.05, z, R * 1.5, C0, 1, 9, DDARK.SCORCH);
    if (el === 'fire') this.decal(true, x, y + 0.06, z, R * 1.05, C0, 1, 8, DDARK.CRACK, true); // its cracks glow and cool
    this.flash(x, y + 2, z, Math.min(4, R), Math.min(9, R * 2.4), L.body, 1.2, 0.3, SPR.STAR, 8);
    this.light(x, y + 3, z, L.body, 450 * R, R * 6, 4);
    this.shaker.jolt(0.35 + R * 0.06);
  }

  private overheat(x: number, y: number, z: number) {
    const F = LOOK.fire;
    this.explode(x, y + 4, z, 'fire', 4, true);
    this.burst(this.add, x, y + 5, z, 60, 8, 20, 0.8, 0.5, 1.2, 0.14, 0.04, 12, 1.2, [1, 0.85, 0.5], 2.2, ADD.STREAK, 0.04, y);
    this.burst(this.alpha, x, y + 5, z, 16, 5, 12, 1, 1, 1.6, 0.4, 0.35, 20, 0.4, C11, 1, ALPHA.CHUNK, 0, y);
    this.smoke(x, y + 6, z, 14, 2.2, C3, 0.75, 3, 3.5);
    this.flash(x, y + 5, z, 3, 12, F.core, 3, 0.4, SPR.STAR, 6);
    this.shaker.jolt(0.5);
  }

  private gold(x: number, y: number, z: number, amount: number, silent = false) {
    const n = Math.min(18, 2 + Math.round(Math.sqrt(amount) * 2));
    const G = LOOK.gold;
    for (let i = 0; i < Math.round(n * Math.max(0.5, this.m)); i++) {
      const a = rnd() * 6.283, sp = 1.5 + rnd() * 2.5;
      this.alpha.emit(x, y + 1, z, Math.cos(a) * sp, 7 + rnd() * 4, Math.sin(a) * sp, 1.2 + rnd() * 0.5, 0.5, 0.5, 22, 0.4, 1.0, 0.5, 0.06, 1, ALPHA.COIN, 0, y + 0.1);
    }
    this.burst(this.add, x, y + 1.2, z, 6, 1, 3, 1, 0.4, 0.8, 0.32, 0.05, 1, 2, G.accent, 1.3, ADD.STAR);
    if (!silent || this.hitGate(x, z, 0.25)) this.flash(x, y + 1.2, z, 0.4, 1.5, G.body, 1.2, 0.16, SPR.STAR, 4);
    if (!silent) this.numbers.spawn(x, y + 1, z, amount, false, 'gold', true);
  }

  private beams(list: BeamDraw[], dt: number) {
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      const L = LOOK[b.element];
      const I = Math.max(0.2, b.intensity);
      const w = Math.max(0.4, b.width * 1.8) * (0.8 + 0.3 * I) * this.thin;
      // sinuous core + two helix strands twisting round it
      let ax = b.x1 - b.x0, ay = b.y1 - b.y0, az = b.z1 - b.z0;
      const len = hypot(ax, ay, az) || 1; ax /= len; ay /= len; az /= len;
      {
        const mx = (b.x0 + b.x1) / 2, my = (b.y0 + b.y1) / 2, mz = (b.z0 + b.z1) / 2;
        const sh = this.share(mx, my, mz, 1);
        if (sh > 0) this.addCovNext += sh * (len * w * 1.2) / Math.PI * Math.min(1, I);
      }
      let px = -az, py = 0, pz = ax; const pl = hypot(px, pz) || 1; px /= pl; pz /= pl;
      const qx = ay * pz - az * py, qy = az * px - ax * pz, qz = ax * py - ay * px;
      const N = BEAM_PTS, M = this.beamMain, H1 = this.beamH1, H2 = this.beamH2;
      const t = this.time;
      for (let k = 0; k < N; k++) {
        const f = k / (N - 1), d = f * len;
        const env = Math.sin(f * Math.PI);
        const wob = Math.sin(d * 0.9 - t * 9 + i) * w * 0.12 * env;
        const bx = b.x0 + ax * d, by = b.y0 + ay * d, bz = b.z0 + az * d;
        M[k * 3] = bx + qx * wob; M[k * 3 + 1] = by + qy * wob; M[k * 3 + 2] = bz + qz * wob;
        const ang = d * 0.7 - t * 12 + i * 2, hr = w * 0.55 * (0.4 + 0.6 * env);
        const c1 = Math.cos(ang) * hr, s1 = Math.sin(ang) * hr;
        H1[k * 3] = bx + px * c1 + qx * s1; H1[k * 3 + 1] = by + py * c1 + qy * s1; H1[k * 3 + 2] = bz + pz * c1 + qz * s1;
        H2[k * 3] = bx - px * c1 - qx * s1; H2[k * 3 + 1] = by - py * c1 - qy * s1; H2[k * 3 + 2] = bz - pz * c1 - qz * s1;
      }
      const T = this.beamTaper;
      this.ribbons.strip(M, N, w * 1.8, L.edge[0], L.edge[1], L.edge[2], 0.18 * I, RIB.BEAM, T);
      this.ribbons.strip(M, N, w * 0.7, L.body[0], L.body[1], L.body[2], 0.85 * I, RIB.BEAM, T);
      // helix strands only show near the ends (BOLT style has no length fade, so the taper does it)
      this.ribbons.strip(H1, N, w * 0.22, L.accent[0], L.accent[1], L.accent[2], 0.4 * I, RIB.BOLT, T);
      this.ribbons.strip(H2, N, w * 0.22, L.accent[0], L.accent[1], L.accent[2], 0.4 * I, RIB.BOLT, T);
      const flick = 0.85 + 0.3 * rnd();
      const onB = this.bossN > 0 && this.bossNear(b.x1, b.z1) ? 0.45 : 1; // keep the boss visible under beam impacts
      // no glow over the one it burns: what flies off him shows the heat
      this.sprites.add(b.x1, b.y1, b.z1, w * 2.6 * flick * onB, L.body[0], L.body[1], L.body[2], 0.9 * I * onB, SPR.STAR, 6, 1, rnd());
      this.sprites.add(b.x0, b.y0, b.z0, w * 2.5, L.body[0], L.body[1], L.body[2], 0.7 * I, SPR.GLOW);
      if (b.src === 0 || b.src === 1) {
        // the lens / emitter crystal blazes while it feeds the beam: a capped star that grows with the ramp
        const pulse = 0.85 + 0.15 * Math.sin(this.time * 18 + i);
        this.sprites.add(b.x0, b.y0, b.z0, w * (1.6 + 0.8 * Math.min(2, I)) * pulse, L.core[0], L.core[1], L.core[2], Math.min(1.2, 0.6 * I), SPR.STAR, 4, 1, (this.time * 0.5) % 1);
        if (b.element === 'gravity' || b.element === 'arcane') this.sprites.add(b.x0, b.y0, b.z0, w * 3, L.edge[0], L.edge[1], L.edge[2], 0.5, b.element === 'gravity' ? SPR.LENS : SPR.RING, 0, 1, (this.time * 0.7) % 1);
      }
      // impact spray: a few sparks at first; the longer it burns one spot, the more of them, then smoke, then molten drops that fall and lie glowing
      const heat = b.src === 0 ? Math.max(0, Math.min(1, (b.intensity - 0.6) / 0.9)) : 0.2, gy = heat > 0.1 ? this.gy?.(b.x1, b.z1) ?? b.y1 - 1 : 0;
      const k = i & 255;
      this.beamAcc[k] += Math.min(dt, 0.1) * (20 + 110 * heat) * this.m;
      let dx = b.x0 - b.x1, dy = b.y0 - b.y1, dz = b.z0 - b.z1; const dl = hypot(dx, dy, dz) || 1; dx /= dl; dy /= dl; dz /= dl;
      while (this.beamAcc[k] >= 1) {
        this.beamAcc[k] -= 1;
        const sp = (4 + rnd() * 8) * (0.8 + 0.9 * heat), what = rnd();
        if (what < 0.05 * heat + (b.element === 'fire' ? 0.07 : 0.03)) { this.alpha.emit(b.x1 + dx * 0.4, b.y1 + 0.4, b.z1 + dz * 0.4, (rnd() - 0.5) * 0.8, 1.6 + 1.6 * heat, (rnd() - 0.5) * 0.8, 0.8 + 0.7 * heat, 0.35 + 0.2 * heat, 1.1 + 1.1 * heat, -0.6, 1, L.smoke[0], L.smoke[1], L.smoke[2], 0.3 + 0.35 * heat, ALPHA.SMOKE); continue; }
        if (heat > 0.35 && what > 1 - 0.3 * heat) { this.add.emit(b.x1 + dx * 0.4, b.y1, b.z1 + dz * 0.4, dx * 3 + (rnd() - 0.5) * 6, 3 + rnd() * 4.5, dz * 3 + (rnd() - 0.5) * 6, 0.8 + rnd() * 0.6, 0.6 + 0.45 * heat, 0.22, 16, 0.4, L.accent[0], L.accent[1], L.accent[2], 1.9, ADD.EMBER, 0, gy + 0.08); continue; }
        this.add.emit(b.x1, b.y1, b.z1, (dx + (rnd() - 0.5) * 1.6) * sp, (dy + rnd() * 1.2) * sp, (dz + (rnd() - 0.5) * 1.6) * sp, 0.25 + rnd() * 0.25, 0.14 + 0.14 * heat, 0.04, 14, 1.6, L.core[0], L.core[1], L.core[2], 2.2, ADD.STREAK, 0.045 + 0.02 * heat, b.y1 - 2);
      }
      if (b.element === 'lightning' && due(0.3, dt)) this.lightning.spawn(b.x0, b.y0, b.z0, b.x1, b.y1, b.z1, L.core, L.edge, w * 0.4, 0.08);
      this.glowDecals.add(b.x1, b.y1 - 0.9, b.z1, w * 2.5, L.body[0], L.body[1], L.body[2], 0.6 * I, DGLOW.GLOW, 0, 0, 0.3);
    }
  }

  // ------------------------------------------------------------------ rollshade casts
  private rsDef(spell: CastSpell, el: ElementId) {
    const key = spell + ':' + el;
    let d = this.rsDefs.get(key);
    if (!d) { d = effect(spell, ROLLSHADE_ELEMENT[el] as ElementName, { id: 'cf-' + key }); this.rsDefs.set(key, d); }
    return d;
  }

  private cast(e: Extract<FxEvent, { t: 'cast' }>) {
    if (e.slam) return; // meteorWarn draws it
    const fx = this.engine.fx;
    if (fx && this.rsActive < 6) {
      const from = this.rsVecs[this.rsCur], to = this.rsVecs[this.rsCur + 1];
      this.rsCur = (this.rsCur + 2) % this.rsVecs.length;
      from.set(e.x0, e.y0, e.z0); to.set(e.x1, e.y1 + 1, e.z1);
      const scale = Math.min(3, 1.1 + Math.max(0, e.power) * 0.4);
      try {
        const h = fx.play(this.rsDef(e.spell, e.element), { from, to, scale, power: e.power, floorY: e.y1 });
        this.rsActive++;
        fx.feel = true;
        let done = false;
        h.on('hit', (hit) => { this.shaker.jolt(Math.min(0.4, hit.shake ?? 0.1)); });
        h.on('end', () => { if (!done) { done = true; this.rsActive--; if (this.rsActive <= 0) fx.feel = false; } });
        return;
      } catch (err) {
        console.warn('[fx] rollshade cast failed, falling back', err);
      }
    }
    // fallback: our own approximations
    const R = 3 + Math.max(0, e.power) * 1.5;
    switch (e.spell) {
      case 'meteor': {
        // falls along the caster's aim (same streak as the sim's own meteorWarn, so the two coincide)
        const o = meteorSkyOrigin(e.x1, e.y1, e.z1, Math.atan2(e.x1 - e.x0, e.z1 - e.z0), R);
        this.meteorWarn(e.x1, e.y1, e.z1, R, 0.9, e.element, o.x, o.y, o.z);
        break;
      }
      case 'nova': this.nova(e.x1, e.y1, e.z1, R * 1.5, e.element, true); break;
      case 'explosion': this.explode(e.x1, e.y1, e.z1, e.element, R, true); break;
      case 'pillar': {
        const L = LOOK[e.element];
        this.wall(e.x1, e.y1, e.z1, R * 0.4, R * 0.55, R * 5, L.body, 1.8, 1.0, WALL.PILLAR);
        this.explode(e.x1, e.y1, e.z1, e.element, R * 0.8, true);
        break;
      }
      case 'tornado': {
        const L = LOOK[e.element];
        this.wall(e.x1, e.y1, e.z1, R * 0.8, R * 0.9, R * 3.5, L.body, 1.4, 2.5, WALL.VORTEX);
        this.decal(false, e.x1, e.y1 + 0.06, e.z1, R * 1.4, L.body, 1, 2.5, DGLOW.VORTEX);
        break;
      }
      case 'storm': {
        for (let i = 0; i < 6; i++) {
          const a = rnd() * 6.283, r = rnd() * R * 1.5;
          const x = e.x1 + Math.cos(a) * r, z = e.z1 + Math.sin(a) * r;
          if (e.element === 'lightning') this.lightning.spawn(x + 2, e.y1 + 25, z, x, e.y1, z, LOOK.lightning.body, LOOK.lightning.edge, 0.9, 0.3);
          else this.meteorWarn(x, e.y1, z, R * 0.5, 0.4 + rnd() * 0.8, e.element);
        }
        break;
      }
      case 'beam': {
        const L = LOOK[e.element];
        this.lightning.spawn(e.x0, e.y0, e.z0, e.x1, e.y1 + 1, e.z1, L.core, L.body, 1.2, 0.5);
        this.explode(e.x1, e.y1, e.z1, e.element, R * 0.6, true);
        break;
      }
    }
  }
}

export { LOOK } from './palette';
