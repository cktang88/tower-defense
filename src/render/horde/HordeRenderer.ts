// Instanced horde renderer: one draw per enemy type + shared overlays, synced from the HordeView SoA.
import * as THREE from 'three/webgpu';
import type { Engine } from '../engine';
import type { HordeView } from '../../sim/types';
import { MAX_ENEMIES } from '../../sim/types';
import { ENEMY_TYPES, AFFIX, DEATH_WINDOW } from '../../sim/enemies';
import { FORTRESS } from '../../sim/map';
import { leanInto } from './lean';
import { land } from '../fx/land';
import { getModel, modelJob, MODEL_COUNT, type ModelDef } from './models';
import { makeTypeMaterial, hordeTime, applyHordeBiome, hordeEmisK, hordeDbg } from './material';
import { InstPool } from './pool';
import { loadHordeModels, readHordeModel, makeSkinnedMaterial, animSourceFor, type HordeModel, loadHeroModel, type HeroMaps, type HeroModel } from './skinned';
import { HordeAnimator, loadHordeAnim, makeAnimTexture, type AnimManifest, type LoadedAnim } from './anim';
import { RENDER_SCALE } from './scale';
import { BUDGET, LOD0_SIZE_PER_100M, LOD2_SIZE_PER_100M, QUAD_SIZE_PER_100M, farGrow, ration } from './levels';
import { BarRule, barKind } from './bars';
import { BIG_TYPES, drawnX, drawnZ, isHeavy, slotHash } from './place';
import { fetchBytes } from '../../load/net';
import { StatusFx } from './statusfx';
import { crowd } from './crowd';
import { ViewCull } from './cull';
import { WardRings } from './wards';
import { Impostors } from './impostor';
import { jobs, PRI } from '../../perf/scheduler';
import { exposeCrowd, updateCrowdLight } from './crowdlight';
import type { UnitSink } from '../elements/units';
import type { BodySource } from '../elements/ghosts';
import {
  shieldGeometry, shieldMaterial, moundGeometry, moundMaterial, hpBarMaterial, blobMaterial, dustMaterial,
} from './overlays';

const BODY_ATTRS = ['iPos', 'iMot', 'iSt', 'iElite', 'iX'];
const SKIN_ATTRS = [...BODY_ATTRS, 'iAnim'];
const OV_ATTRS = ['iPos', 'iSz'];

// Elite glow colour per affix bit (sRGB-ish linear values, pre-boosted)
const AFFIX_COL: [number, number, number][] = [
  [1.0, 0.78, 0.25], // champion gold
  [0.55, 0.6, 1.0], // shielded
  [1.0, 0.12, 0.15], // vampiric
  [0.45, 1.0, 0.3], // splitter
  [1.0, 0.95, 0.6], // hasted
  [0.4, 0.85, 1.0], // frozen soul
  [0.75, 0.35, 1.0], // teleporter
  [1.0, 0.4, 0.08], // molten
];
const ELITE_RGB = new Float32Array(256 * 3);
for (let f = 1; f < 256; f++) {
  let r = 0, g = 0, b = 0, n = 0;
  for (let k = 0; k < 8; k++) if (f & (1 << k)) { r += AFFIX_COL[k][0]; g += AFFIX_COL[k][1]; b += AFFIX_COL[k][2]; n++; }
  ELITE_RGB[f * 3] = r / n; ELITE_RGB[f * 3 + 1] = g / n; ELITE_RGB[f * 3 + 2] = b / n;
}

const SHAMAN = ENEMY_TYPES.findIndex((d) => d.kind === 'shaman');
const WRAITH = ENEMY_TYPES.findIndex((d) => d.kind === 'wraith');

/**
 * Types whose sculpted model has passed review and is drawn by default (the others keep the procedural mesh).
 * ?sculpt=all or ?sculpt=goblin,orc,... overrides it (see main.ts).
 */
export const SCULPT_DEFAULT: readonly string[] = ['goblin', 'orc', 'skeleton', 'imp', 'ogre', 'burrower', 'shaman', 'boss', 'juggernaut', 'wraith'];

/** the inspected foe's portrait shows this much of the field around it (squared metres) */
const PORTRAIT_VIEW2 = 40 * 40;

const AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0), AZ = new THREE.Vector3(0, 0, 1);

/** Middle of each sculpt's face in bind space (HEAD in tools/monsters/hero-paint.mjs; tests/portrait.test.ts keeps them equal). */
export const FACE_CENTRE: Record<string, readonly [number, number, number]> = {
  goblin: [0, 0.895, 0.26], orc: [0, 1.58, 0.25], skeleton: [0, 1.62, 0.07], imp: [0, 0.87, 0.17], ogre: [0, 2.92, 0.55],
  burrower: [0, 0.6, 0.6], shaman: [0, 1.6, 0.27], boss: [0, 2.12, 0.13], wraith: [0, 1.62, 0.16], juggernaut: [0, 2.14, 1.05],
};
interface HeadJoint { c: readonly [number, number, number]; joint: number; width: number; data: Uint16Array; k: number; modelHeight: number }

export class HordeRenderer {
  readonly group = new THREE.Group();
  /** debug handle: scales all horde emissive (1 = normal) */
  readonly debugEmissive = hordeEmisK;
  /** debug handle: bitmask of emissive terms to disable (1 rim, 2 boss warm, 4 hairline, 8 fill, 16 burn, 32 flash, 64 part glow, 128 elite) */
  readonly debugTerms = hordeDbg;
  /** true once the CC0 character models + baked animation are loaded (procedural meshes until then) */
  skinned = false;
  /** per-type LOD pools of the skinned path: skin[t][0] near, skin[t][1] far */
  private skin: InstPool[][] = ENEMY_TYPES.map(() => []);
  /** textured close-up models by type: null while loading or unavailable (setCloseUp) */
  private closeUps = new Map<number, { pool: InstPool; maps: HeroMaps } | null>();
  private skinGeo: THREE.BufferGeometry[] = []; private skinH: number[] = []; private skinJ: string[][] = [];
  private closeUpSlot = -1;
  /** send a close-up's pictures and build its shaders before it is first drawn, so swapping it in never stalls a frame */
  warm: ((mesh: THREE.Mesh, maps: THREE.Texture[]) => Promise<unknown>) | null = null;
  /** head joint of each sculpted type: face centre in bind space, texel column and animation texels */
  private heads: (HeadJoint | null)[] = [];
  /** where the inspected unit's head was drawn this frame and the yaw it was drawn at (null: not drawn, or burrowed) */
  closeUpHead: { x: number; y: number; z: number; yaw: number } | null = null;
  private anim: { tex: THREE.Texture[] } | null = null;
  animator: HordeAnimator | null = null;
  /** last frame: instances drawn per LOD (stats) */
  readonly lodCount = [0, 0, 0, 0];
  /** last frame: triangles per mesh level, and what one foe of each type costs there */
  private lodTris = new Float64Array(3); private costs = new Float64Array(ENEMY_TYPES.length * 3);
  /** where the far mesh takes over (quality settings may raise it) */
  farSize = LOD2_SIZE_PER_100M;
  quadSize = QUAD_SIZE_PER_100M;
  /** the size a full body starts at, and the share of the triangle budget: both by the picture setting (perf/quality.ts) */
  nearSize = LOD0_SIZE_PER_100M; budget = 1;
  /** how much larger than usual a foe must be for each level, to keep its cap */
  private strict = [1, 1, 1]; // the few heavies feel only its square root: a horde around them must not cost them their detail
  /** the level each foe was drawn at last (3 = quad) */
  private level = new Uint8Array(MAX_ENEMIES).fill(3);
  /** the zoomed-out crowd: one quad per foe, one draw for all */
  readonly far = new Impostors();
  /** last frame: foes skipped because no camera could see them */
  culled = 0;
  private readonly cull = new ViewCull();
  /** room to leave around a foe of each type: its shadow, health bar and marks */
  private readonly cullR = Float32Array.from(ENEMY_TYPES, (d, t) => 3.5 + d.height * (RENDER_SCALE[t] ?? 1) * 1.5);
  private readonly ward = new WardRings();
  /** last frame: ms spent in the animation state machine */
  animMs = 0;
  /** procedural stand-in bodies made so far, and the one of each type */
  private bodies: InstPool[] = [];
  private bodyOf: (InstPool | undefined)[] = [];
  private models: ModelDef[] = [];
  private shield: InstPool;
  private mound: InstPool;
  private bars: InstPool;
  private blobs: InstPool;
  private clock = new Float32Array(MAX_ENEMIES);
  private dyMax = new Float32Array(MAX_ENEMIES);
  private chip = new Float32Array(MAX_ENEMIES);
  /** who wears a health bar; the game sets the choice, the picked foe and the one under the pointer */
  readonly barRule = new BarRule();
  /** foes in view, counted anew every frame */
  private inView = 0;
  /** seconds of the last frame on the wall clock, so bars also come and go while the game is paused; unset: the battle's own */
  wall = -1;
  private prevAlive = new Uint8Array(MAX_ENEMIES);
  private seed = new Float32Array(MAX_ENEMIES);
  // per-slot render jitter (precomputed from the slot hash)
  private jyaw = new Float32Array(MAX_ENEMIES);
  private jsc = new Float32Array(MAX_ENEMIES);
  private atkW = new Float32Array(MAX_ENEMIES);
  /** time a foe out of view has not been told of yet */
  private owed = new Float32Array(MAX_ENEMIES); private turn = 0;
  private isBig: boolean[] = [];
  private isHeavy: boolean[] = [];
  private biome = 'barrows';
  private prevFlash = new Float32Array(MAX_ENEMIES);
  private pulseAt = new Float32Array(MAX_ENEMIES).fill(-99);
  private shadows: boolean;
  private dust: InstPool;
  // footfall dust puffs (ring buffer): x, y, z, birth time, strength, seed
  private puffs = new Float32Array(256 * 6);
  private puffN = 0;
  private shakeAcc = 0;
  /** status VFX (flames, frost, arcs, drips, debris, sigils) attached to the biggest-on-screen units */
  readonly status = new StatusFx();
  /** ice blocks, props, carried coins and other element signs (render/elements): told where each foe was drawn */
  elements: UnitSink | null = null;

  /** types drawn with their sculpted, mocap-skinned model; the rest keep the procedural mesh in the same horde */
  sculptKinds: Set<string>;

  private readonly lazy: boolean;
  constructor(private engine: Engine, opts: { assets?: boolean; sculpt?: Iterable<string>; /** build and load nothing until kindJob() or the first foe of a type asks */ lazy?: boolean } = {}) {
    this.lazy = !!opts.lazy;
    this.sculptKinds = new Set(opts.sculpt ?? SCULPT_DEFAULT);
    this.group.name = 'horde';
    const shadows = (this.shadows = engine.quality !== 'low');
    for (let t = 0; t < MODEL_COUNT; t++) {
      this.isBig.push(BIG_TYPES.has(ENEMY_TYPES[t]?.kind ?? ''));
      this.isHeavy.push(isHeavy[t] ?? false);
      if (!opts.lazy) this.standIn(t);
    }
    for (let i = 0; i < MAX_ENEMIES; i++) {
      const hs = (this.seed[i] = slotHash(i));
      // render-only: ±10% scale, ±10° heading; and a step out of line: see place.ts
      this.jyaw[i] = (((hs * 331.7) % 1) - 0.5) * 0.35; this.jsc[i] = 0.9 + ((hs * 977.3) % 1) * 0.2;
    }
    const blobGeo = new THREE.PlaneGeometry(1, 1);
    const bm = blobMaterial(); bm.side = THREE.DoubleSide; bm.forceSinglePass = true;
    this.blobs = new InstPool(blobGeo, OV_ATTRS, bm, 512);
    this.blobs.mesh.renderOrder = 1;
    this.mound = new InstPool(moundGeometry(), OV_ATTRS, moundMaterial(), 64);
    this.mound.mesh.receiveShadow = shadows;
    this.shield = new InstPool(shieldGeometry(), OV_ATTRS, shieldMaterial(), 64);
    this.shield.mesh.renderOrder = 4;
    this.bars = new InstPool(new THREE.PlaneGeometry(1, 1), OV_ATTRS, hpBarMaterial(), 64);
    this.bars.mesh.renderOrder = 10;
    this.dust = new InstPool(new THREE.PlaneGeometry(1, 1), OV_ATTRS, dustMaterial(), 64);
    (this.dust.mesh.material as THREE.Material).side = THREE.DoubleSide;
    (this.dust.mesh.material as THREE.Material).forceSinglePass = true;
    this.dust.mesh.renderOrder = 1;
    for (const p of [this.blobs, this.mound, this.shield, this.bars, this.dust, this.status.pool, this.far.pool]) this.group.add(p.mesh);
    engine.scene.add(this.group);
    if (opts.assets !== false && !opts.lazy && typeof fetch === 'function') {
      const kinds = ENEMY_TYPES.map((d) => d.kind).filter((k) => this.sculptKinds.has(k));
      if (kinds.length) Promise.all([loadHordeModels(kinds), loadHordeAnim()])
        .then(([models, anim]) => this.useAssets(models, anim))
        .catch((e) => console.warn('[horde] CC0 models unavailable, keeping procedural meshes:', e));
    }
  }

  /** the procedural mesh of a type: drawn until its sculpted model is in, or for good if that can't be had */
  private standIn(t: number): InstPool {
    const m = this.model(t);
    const pool = new InstPool(m.geom, BODY_ATTRS, makeTypeMaterial({ spec: m.spec, height: m.height }), t === 7 ? 4 : 256);
    pool.mesh.castShadow = this.shadows;
    pool.mesh.receiveShadow = this.shadows;
    pool.mesh.name = `horde-${ENEMY_TYPES[t]?.kind ?? t}`;
    pool.mesh.visible = false;
    if (m.spec.ghost) pool.mesh.renderOrder = 2;
    this.bodies.push(pool); this.bodyOf[t] = pool;
    this.group.add(pool.mesh);
    return pool;
  }
  private model(t: number): ModelDef { return (this.models[t] ??= getModel(t)); }

  /** Switch to the CC0 character models (tools/horde/bake-models.mjs) driven by the baked animation. */
  useAssets(models: Record<string, HordeModel>, anim: LoadedAnim): void {
    this.useManifest(anim.manifest);
    ENEMY_TYPES.forEach((d, t) => { const md = models[d.kind]; if (md && this.sculptKinds.has(d.kind)) this.useKind(t, md, anim.textures[animSourceFor(anim.manifest.types, d.kind)]); });
  }

  /** the timing tables of every type's clips; the clips themselves come with useKind() */
  useManifest(manifest: AnimManifest): void {
    const types: AnimManifest['types'] = {};
    for (const d of ENEMY_TYPES) types[d.kind] = manifest.types[animSourceFor(manifest.types, d.kind)];
    this.animTypes = types;
    this.animator = new HordeAnimator({ ...manifest, types });
    this.anim = { tex: [] };
    for (let i = 0; i < MAX_ENEMIES; i++) this.animator.sizeJitter[i] = this.jsc[i];
  }
  private animTypes: AnimManifest['types'] = {};

  /** Draw a type with its sculpted model from now on. */
  useKind(t: number, md: HordeModel, tex: THREE.Texture): void {
    if (!this.anim || this.skin[t].length) return;
    const d = ENEMY_TYPES[t], m = this.model(t);
    this.anim.tex[t] = tex;
    const ta = this.animTypes[d.kind], joint = ta.jointNames?.indexOf('Head') ?? -1;
    this.heads[t] = joint < 0 ? null : { c: FACE_CENTRE[d.kind], joint, width: ta.width, data: (tex.image as { data: Uint16Array }).data, k: d.height / md.height, modelHeight: md.height };
    // the procedural head/weapon boosts address KayKit joint indices: the sculpts are already proportioned
    const spec = { ...m.spec, headK: 1, weaponK: 1, weather: false, ghost: false }, near = { ...spec, weather: m.spec.weather && this.shadows }; // dirt and mud: not on Low, and only on the detailed body. Ghosts are solid here, or snow shines through them
    this.skin[t] = md.lods.map((l, li) => {
      this.costs[t * 3 + li] = l.tris;
      const pool = new InstPool(l.geom, SKIN_ATTRS, makeSkinnedMaterial({ spec: li ? spec : near, modelHeight: md.height, height: d.height, anim: tex, twoClips: li === 0, far: li === 2 || (li === 1 && !!l.geom.attributes.uv), cheap: li > 0 && !spec.ghost && !this.isHeavy[t], ...(li > 0 && md.paint && l.geom.attributes.uv ? { paint: md.paint } : {}) }), t === 7 ? 4 : 256);
      pool.mesh.castShadow = this.shadows && li === 0;
      pool.mesh.receiveShadow = this.shadows;
      pool.mesh.name = `horde-${d.kind}-lod${li}`;
      pool.mesh.visible = false;
      if (spec.ghost) pool.mesh.renderOrder = 2;
      this.group.add(pool.mesh);
      return pool;
    });
    this.skinGeo[t] = md.lods[Math.min(1, md.lods.length - 1)].geom; this.skinH[t] = md.height; this.skinJ[t] = ta.jointNames ?? [];
    if (md.lods.length > 1) this.far.add(t, m, md.lods[1].geom, tex, ta.clips.walk, md.height, md.paint);
    const body = this.bodyOf[t];
    if (body) { body.count = 0; body.commit(); }
    this.skinned = true;
  }

  /** full meshes whose shadow shader still has to be built, and frames left to show them for */
  private primed = new Map<InstPool, number>();
  /** builds the shadow shader of a mesh over several frames; what it returns is called once the mesh has cast one (Warmer.warmShadow) */
  warmShadow: ((mesh: THREE.Mesh) => Promise<(() => void) | null>) | null = null;
  private cast = new Map<InstPool, () => void>();
  /** draw its shadow for a few frames, out of sight, so that everything about it is on the card */
  private async prime(p: InstPool): Promise<void> {
    const done = await this.warmShadow?.(p.mesh as THREE.Mesh).catch(() => null);
    if (done) this.cast.set(p, done);
    this.primed.set(p, 6);
  }
  /** has the sculpted model of a type arrived? */
  hasKind(t: number): boolean { return this.skin[t].length > 0; }
  /** a foe is on the field whose model nobody has loaded */
  onMissing: ((t: number) => void) | null = null;
  kindName(t: number): string { return ENEMY_TYPES[t].kind; }
  private failures = new Map<number, number>();
  /** its files could not be fetched, twice over: the stand-in stays */
  gaveUp(t: number): boolean { return (this.failures.get(t) ?? 0) > 1; }
  /** make room for `n` bodies of a type ahead of a wave (each level of detail may have to draw them all) */
  reserve(t: number, n: number): void { for (const p of this.skin[t]) p.ensure(n - 1); }
  private kindJobs = new Set<number>();
  private manifest: Promise<AnimManifest> | null = null;

  /**
   * Load one type in slices: its model and clips, then its shaders (`warm`, when given) before it is first drawn.
   * Until it has run, foes of that type are drawn with the procedural stand-in. Safe to ask for twice.
   */
  *kindJob(t: number, warm?: (mesh: THREE.Mesh) => Promise<unknown>): Generator<unknown, void, any> {
    if (this.hasKind(t) || this.kindJobs.has(t)) return;
    const kind = ENEMY_TYPES[t].kind;
    if (!this.sculptKinds.has(kind)) { if (!this.bodyOf[t]) { const p = this.standIn(t); if (warm) yield warm(p.mesh); } return; }
    this.kindJobs.add(t);
    try {
      const manifest: AnimManifest = yield (this.manifest ??= fetchBytes('./assets/anim/manifest.json').then((b) => JSON.parse(new TextDecoder().decode(b)) as AnimManifest));
      const src = animSourceFor(manifest.types, kind), ta = manifest.types[src];
      const [glb, clips]: ArrayBuffer[] = yield Promise.all([fetchBytes(`./assets/models/horde/${kind}.glb`), fetchBytes(`./assets/anim/${ta.bin}`)]);
      if (!this.animator) { this.useManifest(manifest); yield; }
      const md: HordeModel = yield readHordeModel(glb, kind);
      yield;
      this.models[t] ??= yield* modelJob(t);
      yield;
      this.useKind(t, md, makeAnimTexture(ta.rows, ta.width, new Uint16Array(clips)));
      if (warm) for (const p of this.skin[t]) yield warm(p.mesh);
      // the zoomed-out picture of it, never during a wave: until then its far mesh is drawn
      // the first one seen close casts a shadow, and that shader is built in the frame that needs it: do that now. The title screen's too, loaded without `warm`
      if (this.shadows && (warm || this.warm)) jobs.add(`shadow shader: ${kind}`, () => this.prime(this.skin[t][0]), { when: 'calm', priority: PRI.soon });
      jobs.add(`far picture: ${kind}`, () => this.far.bake(this.engine.renderer), { when: 'calm', priority: PRI.soon });
    } catch (e) {
      this.kindJobs.delete(t); this.manifest = null; this.failures.set(t, (this.failures.get(t) ?? 0) + 1); // asked again before the next wave that needs it
      console.warn(`[horde] ${kind}: model unavailable, keeping the stand-in:`, e);
    }
  }

  /** the crowd mesh, animation and size of a kind, for afterimages (render/elements/ghosts.ts) */
  bodySource(t: number): BodySource | null {
    const m = this.models[t];
    return m && this.anim && this.skin[t]?.length ? { geom: this.skinGeo[t], tex: this.anim.tex[t], modelHeight: this.skinH[t], height: ENEMY_TYPES[t].height, hover: m.spec.hover, joints: this.skinJ[t] } : null;
  }

  /**
   * Draw one unit (the inspected one) with its textured close-up model: -1 for none. The model loads on first use and
   * the unit keeps its crowd mesh until then, so the rest of the horde never pays for it.
   */
  setCloseUp(slot: number, type = -1): void {
    if (slot !== this.closeUpSlot) this.closeUpHead = null; // the last monster's head must not aim this one's portrait
    this.closeUpSlot = slot;
    if (slot >= 0) this.prepareCloseUp(type);
  }
  /** fetch and build a kind's close-up model ahead of need (the pointer rests on one of them) */
  prepareCloseUp(type: number): void {
    if (!this.skin[type]?.length || this.closeUps.has(type) || typeof createImageBitmap !== 'function') return;
    this.closeUps.set(type, null);
    loadHeroModel(ENEMY_TYPES[type].kind).then((m) => this.useCloseUp(type, m)).catch((e) => console.warn('[horde] close-up model unavailable:', e));
  }

  /** the close-up mesh of a type once it is loaded and ready to draw */
  closeUpMesh(type: number): THREE.Mesh | null { return this.closeUps.get(type)?.pool.mesh ?? null; }
  /** what belongs in a portrait besides the body. Not the flames and vapours: the lens stands in the middle of them and would see nothing else */
  get worn(): THREE.Object3D[] { return [this.shield.mesh]; }

  /** the full-detail mesh of a type, before it has drawn anything (null: procedural) */
  fullMesh(type: number): THREE.Mesh | null { return this.skin[type]?.[0]?.mesh ?? null; }

  /** Install a loaded close-up model for a type (setCloseUp does this itself; tools pass one read from disk). */
  useCloseUp(type: number, m: HeroModel): void {
    if (!this.anim) return;
    // each set of maps is ~16 MB on the GPU: keep the last few kinds
    for (const [t, c] of this.closeUps) {
      if (this.closeUps.size <= 4) break;
      if (t === type || !c) continue;
      this.freeCloseUp(c); this.closeUps.delete(t);
    }
    const d = ENEMY_TYPES[type], spec = { ...this.models[type].spec, headK: 1, weaponK: 1, weather: this.models[type].spec.weather && this.shadows, ghost: false };
    const pool = new InstPool(m.geom, SKIN_ATTRS, makeSkinnedMaterial({ spec, modelHeight: m.height, height: d.height, anim: this.anim.tex[type], twoClips: true, maps: m.maps }), 1);
    pool.mesh.castShadow = pool.mesh.receiveShadow = this.shadows;
    pool.mesh.name = `horde-${d.kind}-closeup`;
    if (spec.ghost) pool.mesh.renderOrder = 2;
    const asked = this.closeUps.has(type); // thrown out again while its shaders were being built: let it go
    const install = (): void => { if (asked && !this.closeUps.has(type)) { this.freeCloseUp({ pool, maps: m.maps }); return; } pool.commit(); this.group.add(pool.mesh); this.closeUps.set(type, { pool, maps: m.maps }); if (this.shadows && this.warm && this.closeUpSlot < 0) this.primed.set(pool, 6); };
    if (this.warm) this.warm(pool.mesh, [m.maps.color, m.maps.normal, m.maps.orm]).catch(() => {}).then(install); else install();
  }

  private freeCloseUp(c: { pool: InstPool; maps: HeroMaps }): void {
    this.group.remove(c.pool.mesh); this.primed.delete(c.pool);
    (c.pool.mesh.material as THREE.Material).dispose(); c.pool.mesh.geometry.dispose();
    c.maps.color.dispose(); c.maps.normal.dispose(); c.maps.orm.dispose();
  }

  /** Skin the inspected unit's head centre on the CPU, as the vertex shader does (makeSkinnedMaterial). */
  private trackHead(t: number, A: Float32Array, o: number): void {
    const h = this.heads[t];
    if (!h) return;
    const p = new THREE.Vector3(), [cx, cy, cz] = h.c, d = h.data;
    for (const [row, w] of [[A[o + 20], 1 - A[o + 22]], [A[o + 21], A[o + 22]]]) {
      const r0 = Math.floor(row), f = row - r0;
      for (const [r, wf] of [[r0, w * (1 - f)], [r0 + 1, w * f]]) {
        const q = (r * h.width + h.joint * 3) * 4;
        if (wf <= 0 || q + 11 >= d.length) continue;
        const m = (k: number): number => THREE.DataUtils.fromHalfFloat(d[q + k]);
        p.x += wf * (m(0) * cx + m(1) * cy + m(2) * cz + m(3));
        p.y += wf * (m(4) * cx + m(5) * cy + m(6) * cz + m(7));
        p.z += wf * (m(8) * cx + m(9) * cy + m(10) * cz + m(11));
      }
    }
    const mid = h.modelHeight * 0.5 * A[o + 4] * h.k;
    p.multiplyScalar(A[o + 4] * h.k).applyAxisAngle(AX, A[o + 6]).applyAxisAngle(AZ, A[o + 7]);
    p.y -= mid; p.applyAxisAngle(AX, A[o + 5]); p.y += mid; // airborne tumble
    p.applyAxisAngle(AY, A[o + 3]);
    this.closeUpHead = { x: A[o] + p.x, y: A[o + 1] + this.models[t].spec.hover + p.y, z: A[o + 2] + p.z, yaw: A[o + 3] };
  }

  /**
   * Camera shake owed to heavy footfalls since the last call (0..~0.5); the game adds it to its shake
   * (e.g. `fx.shake += horde.takeShake()`), scaled down with distance from the camera target.
   */
  takeShake(): number { const s = Math.min(0.5, this.shakeAcc); this.shakeAcc = 0; return s; }

  /** Biome-aware readability: on red/dark inferno ground the faction rim shifts toward cool cyan-white. */
  setBiome(biome: string): void {
    applyHordeBiome(biome); this.biome = biome;
  }

  update(v: HordeView, dt: number, time: number): void {
    hordeTime.value = time;
    this.closeUpHead = null;
    const skinned = this.skinned;
    for (const p of this.bodies) p.count = 0;
    for (const l of this.skin) for (const p of l) p.count = 0;
    for (const c of this.closeUps.values()) if (c) c.pool.count = 0;
    this.shield.count = this.mound.count = this.bars.count = this.blobs.count = this.dust.count = 0;
    ration(this.strict, this.lodTris, this.budget); this.lodTris.fill(0);
    const nearSize = this.nearSize * this.strict[0], bigSize = this.nearSize * Math.sqrt(this.strict[0]), midSize = Math.max(this.farSize * this.strict[1], this.quadSize * this.strict[2]), quadSize = this.quadSize * this.strict[2];
    this.lodCount.fill(0);
    if (!this.lazy && typeof this.engine.renderer?.setRenderTarget === 'function') this.far.bake(this.engine.renderer); updateCrowdLight(this.engine.scene); exposeCrowd(this.biome, this.engine.post ? this.engine.post.foeExposure : this.engine.renderer?.toneMappingExposure ?? 0, !!this.engine.post); this.far.begin();
    const n = Math.min(v.eCount, MAX_ENEMIES);
    const fx = FORTRESS.x, fz = FORTRESS.z, fr = FORTRESS.r + 11;
    const { eX: X, eY: Y, eZ: Z, eAlive, eFrozen, eType } = v, { atkW, owed, prevAlive } = this, turn = this.turn++;
    // gate assault weight (also drives the animator's attack state)
    for (let i = 0; i < n; i++) {
      const dx = X[i] - fx, dz = Z[i] - fz, d2 = dx * dx + dz * dz;
      atkW[i] = d2 < fr * fr && v.eAlive[i] === 1 && !(v.eFrozen[i] > 0) ? Math.min(1, (fr - Math.sqrt(d2)) / 6) : 0;
    }
    const an = skinned ? this.animator : null;
    const ta = performance.now();
    if (an) an.update(v, dt, this.atkW);
    this.animMs = performance.now() - ta;
    const cam = this.engine.camera.position;
    const cx = cam.x, cy = cam.y, cz = cam.z;
    const st = this.status;
    st.begin(cx, cz);
    crowd.begin();
    this.elements?.beginUnits(this.engine.camera);
    this.cull.set(this.engine.camera);
    this.ward.begin();
    this.barRule.begin(this.wall < 0 ? dt : this.wall, this.inView); this.inView = 0;
    this.culled = 0;
    // the portrait looks at the inspected foe from its own camera: whatever stands around it is drawn too
    const q0 = this.closeUpSlot, qx = q0 >= 0 ? v.eX[q0] : 1e9, qz = q0 >= 0 ? v.eZ[q0] : 1e9;
    const lod = an ? an.lod : null, { cull, cullR } = this;
    for (let i = 0; i < n; i++) {
      // Nine foes in ten are out of view in a big battle: while that stays so, what is kept of them is brought up to date every
      // fourth frame, for all the time since. Not of those in ice, which counts the time itself (elements/units.ts)
      if (lod !== null && lod[i] === 3 && ((i + turn) & 3) !== 0 && prevAlive[i] === 1 && eAlive[i] === 1 && !(eFrozen[i] > 0) && cull.foe(X, Y, Z, i, cullR, eType[i]) && (X[i] - qx) * (X[i] - qx) + (Z[i] - qz) * (Z[i] - qz) > PORTRAIT_VIEW2) {
        owed[i] += dt; this.culled++;
        continue;
      }
      const alive = v.eAlive[i] === 1;
      const dying = v.eDying[i];
      if (!alive) {
        this.prevAlive[i] = 0;
        if (!(dying > 0)) { this.dyMax[i] = 0; continue; }
        if (this.elements?.gone(i)) continue; // burst with its ice: no body left to fall
        { const lies = DEATH_WINDOW[ENEMY_TYPES[v.eType[i]].kind], w = dying < lies ? dying : lies; if (w > this.dyMax[i]) this.dyMax[i] = w; } // one a blast threw flies whole: it fades once it lies there
      } else {
        if (!this.prevAlive[i]) { this.clock[i] = this.seed[i] * 10; this.chip[i] = 1; this.barRule.shown[i] = 0; this.dyMax[i] = 0; this.prevAlive[i] = 1; owed[i] = 0; this.pulseAt[i] = -99; this.prevFlash[i] = 0; st.reset(i); }
      }
      const t = v.eType[i];
      if (!ENEMY_TYPES[t]) continue;
      const m = this.model(t);
      const frozen = v.eFrozen[i] > 0;
      if (alive) { const d = dt + owed[i]; owed[i] = 0; if (!frozen) this.clock[i] += d; st.due[0] = d; st.stepDue(v, i); }
      // nobody can see it: no instance, no shadow, no signs, and the animator lets it coast
      const wx = v.eX[i], wz = v.eZ[i];
      if (this.cull.foe(v.eX, v.eY, v.eZ, i, this.cullR, t) && (wx - qx) * (wx - qx) + (wz - qz) * (wz - qz) > PORTRAIT_VIEW2) {
        this.culled++;
        if (an) an.lod[i] = 3;
        this.prevFlash[i] = v.eFlash[i];
        if (alive) this.elements?.hidden?.(v, i);
        continue;
      }
      if (alive) this.inView++;
      const jr = m.radius;
      const x = drawnX(v, i), y = v.eY[i], z = drawnZ(v, i);
      const yaw = (an && (this.skin[t]?.length ?? 0) > 0 ? an.yaw[i] : v.eYaw[i]) + this.jyaw[i];
      const sc = (v.eScale[i] || 1) * m.spec.boost * this.jsc[i]; // render-only boost: hit logic uses eScale
      const dissolve = alive ? 0 : 1 - Math.min(1, dying / (this.dyMax[i] || 1));
      const hpFrac = v.eMaxHp[i] > 0 ? Math.max(0, Math.min(1, v.eHp[i] / v.eMaxHp[i])) : 1;

      if (v.eBuried[i] && alive) {
        const k = this.mound.count;
        if (!this.mound.ensure(k)) continue;
        this.mound.count++;
        const a = this.mound.data, q = k * 8;
        a[q] = x; a[q + 1] = y; a[q + 2] = z; a[q + 3] = yaw;
        this.barRule.shown[i] = 0;
        a[q + 4] = m.radius * 0.95 * sc; a[q + 5] = 0; a[q + 6] = this.seed[i] * 20; a[q + 7] = 0;
        continue;
      }

      // zoomed out: one quad, and only the signs that matter at that size
      if (an && this.far.slot[t] >= 0 && (v.eAffix[i] & 255) === 0) {
        const ddx = x - cx, ddy = y - cy, ddz = z - cz, dist = Math.sqrt(ddx * ddx + ddy * ddy + ddz * ddz), Hh = m.height * sc;
        const ox = v.eX[i] - qx, oz = v.eZ[i] - qz;
        if ((this.lodTris[2] >= BUDGET[2] * this.budget * 1.5 || Hh * 100 < quadSize * dist * (0.82 + 0.36 * this.seed[i]) * (this.level[i] === 3 ? 1.04 : 0.96)) && ox * ox + oz * oz > 49 && this.far.pool.ensure(this.far.pool.count)) {
          // written out here instead of a call with nine numbers: each would be boxed, for every foe, every frame
          const F = this.far.pool.data, f = this.far.pool.count++ * 8;
          F[f] = x; F[f + 1] = y + m.spec.hover; F[f + 2] = z; F[f + 3] = yaw; F[f + 4] = Hh; F[f + 5] = this.far.slot[t] + Math.min(0.98, dissolve); F[f + 6] = an.phase[i]; F[f + 7] = this.seed[i];
          this.lodCount[3]++; this.level[i] = 3;
          an.lod[i] = 2; this.prevFlash[i] = v.eFlash[i];
          this.bar(v, i, t, dt, m.spec.hover + Hh, jr * sc);
          if (!alive) continue;
          if (m.spec.hover === 0) crowd.addFrom(F, f);
          // it stands on a shadow, a wider one from high up: dark under light is what the eye finds first in a far crowd
          if (this.blobs.ensure(this.blobs.count)) {
            const B = this.blobs.data, q = this.blobs.count++ * 8, hv = m.spec.hover > 0, wide = 1 + 0.35 * Math.min(1, Math.max(0, (dist - 75) / 60));
            B[q] = x; B[q + 1] = y; B[q + 2] = z; leanInto(land.map, B, q); B[q + 4] = jr * sc * (hv ? 1.5 : 2.2) * wide; B[q + 5] = hv ? 0.4 : 0.7; B[q + 6] = 0; B[q + 7] = 1;
          }
          if (t === SHAMAN && this.ward.show(i, x, z) && this.blobs.ensure(this.blobs.count)) {
            const B = this.blobs.data, q = this.blobs.count++ * 8;
            B[q] = x; B[q + 1] = y; B[q + 2] = z; leanInto(land.map, B, q); B[q + 4] = (6 / 0.86) * 2; B[q + 5] = 0; B[q + 6] = 3; B[q + 7] = 1;
          }
          if (st.active(v, i)) { st.px[i] = x; st.py[i] = y + m.spec.hover; st.pz[i] = z; st.yawA[i] = yaw; st.ph[i] = Hh; st.pr[i] = jr * sc; st.score[i] = Hh / Math.max(1, dist); st.take(i); }
          if (this.elements) { if (frozen || this.elements.marked?.(v, i)) this.elements.unit(v, i, x, y + m.spec.hover, z, yaw, Hh, jr * sc, dist); else this.elements.hidden?.(v, i); }
          continue;
        }
      }

      // body: skinned LOD pick by projected size, else the procedural pool
      let body: InstPool, grow = 1;
      const sk = skinned && (this.skin[t]?.length ?? 0) > 0;
      if (sk) {
        const ddx = x - cx, ddy = y - cy, ddz = z - cz;
        const dist = Math.sqrt(ddx * ddx + ddy * ddy + ddz * ddz);
        const close = i === this.closeUpSlot ? this.closeUps.get(t) : null;
        // the friends beside the inspected unit share its portrait: full mesh for them too
        const q = this.closeUpSlot, beside = q >= 0 && (v.eX[i] - v.eX[q]) ** 2 + (v.eZ[i] - v.eZ[q]) ** 2 < 49;
        const size = m.height * sc * 100;
        grow = farGrow(dist, m.height * sc);
        const was = this.level[i]; // 8% between coming and going
        const lod = beside || i === this.closeUpSlot || size > (this.isHeavy[t] ? bigSize : nearSize) * dist * (was <= 0 ? 0.96 : 1.04) ? 0 : size > midSize * dist * (was <= 1 ? 0.96 : 1.04) || this.skin[t].length < 3 ? 1 : 2;
        this.level[i] = lod;
        body = close ? close.pool : this.skin[t][lod];
        this.lodCount[lod]++; this.lodTris[lod] += this.costs[t * 3 + lod];
        if (an) an.lod[i] = lod === 0 ? 0 : dist > 110 ? 2 : 1; // animator: far walkers update every 2-4 frames
      } else { body = this.bodyOf[t] ?? this.standIn(t); this.onMissing?.(t); }
      const k = body.count;
      if (!body.ensure(k)) continue;
      body.count++;
      const A = body.data, o = k * body.stride;
      A[o] = x; A[o + 1] = y; A[o + 2] = z; A[o + 3] = v.eAir[i] && an ? yaw + an.roll[i] * 1.6 : yaw;
      A[o + 4] = sc * grow; A[o + 5] = v.eAir[i] ? v.eSpin[i] : 0;
      if (sk && an) { A[o + 6] = an.pitch[i]; A[o + 7] = an.roll[i]; } else { A[o + 6] = v.eAnim[i]; A[o + 7] = this.clock[i]; }
      // hit: a short rim-kick pulse with a cooldown (sustained fire can't keep a unit lit); big bodies barely flicker
      const fl = v.eFlash[i];
      if (fl > this.prevFlash[i] + 0.05 && time - this.pulseAt[i] > 0.35) this.pulseAt[i] = time;
      this.prevFlash[i] = fl;
      const pulse = Math.max(0, 1 - (time - this.pulseAt[i]) / 0.14);
      const heavy = this.isHeavy[t];
      A[o + 8] = pulse * (t === 7 ? 0.12 : heavy ? 0.2 : 0.8);
      const aff = v.eAffix[i] & 255;
      A[o + 9] = this.seed[i]; A[o + 11] = dissolve; A[o + 10] = aff ? ((aff & AFFIX.champion) ? 1.6 : 1.1) : 0;
      A[o + 12] = ELITE_RGB[aff * 3]; A[o + 13] = ELITE_RGB[aff * 3 + 1]; A[o + 14] = ELITE_RGB[aff * 3 + 2]; A[o + 15] = 0;
      // gate assault weight, champion alt look, affix bits, low-ground lift (road valleys/gorges sit at y≈1 under cliffs)
      A[o + 16] = this.atkW[i]; A[o + 17] = (aff & AFFIX.champion) ? 1 : 0; A[o + 18] = aff; A[o + 19] = Math.max(0, Math.min(1, (3.5 - y) / 3));
      if (sk && an) { A[o + 20] = an.rowA[i]; A[o + 21] = an.rowB[i]; A[o + 22] = an.blend[i]; A[o + 23] = an.flinch[i]; if (i === this.closeUpSlot) this.trackHead(t, A, o); }

      const R = m.radius * sc, Hh = m.height * sc;
      const hov = m.spec.hover;
      // contact blob
      if (dissolve < 0.9 && this.blobs.ensure(this.blobs.count)) {
        const B = this.blobs.data, q = this.blobs.count++ * 8;
        B[q] = x; B[q + 1] = y; B[q + 2] = z; leanInto(land.map, B, q);
        // elites/bosses get a glowing ground ring around the shadow (gold champion, red warlord)
        const ring = !alive ? 0 : t === 7 ? 2 : hov > 0 ? 0 : (aff & AFFIX.champion) ? 1 : (aff & AFFIX.molten) ? 4 : (aff & AFFIX.vampiric) ? 6
          : (aff & AFFIX.frozenSoul) ? 5 : (aff & AFFIX.hasted) ? 7 : 0;
        const lone = t === WRAITH, bs = R * (lone ? 2.6 : hov > 0 ? 1.7 : 2.6); // a dark robe over snow needs its shadow to be seen flying
        B[q + 4] = ring ? bs * 1.45 : bs; B[q + 5] = (hov > 0 && !lone ? 0.45 : 0.8) * (1 - dissolve); B[q + 6] = ring; B[q + 7] = ring ? 1 / 1.45 : 1;
      }
      // shaman: a faint aura ring at its ward radius (6 m, see World shaman ward); shamans walking together share one
      if (alive && t === SHAMAN && this.ward.show(i, x, z) && this.blobs.ensure(this.blobs.count)) {
        const B = this.blobs.data, q = this.blobs.count++ * 8;
        B[q] = x; B[q + 1] = y; B[q + 2] = z; leanInto(land.map, B, q);
        B[q + 4] = (6 / 0.86) * 2; B[q + 5] = 0; B[q + 6] = 3; B[q + 7] = 1;
      }
      // warlord telegraph: red ring on the ground where its blows land. Only while it swings; shown all march
      // long it read as a bug and taught players to ignore it
      if (alive && t === 7 && this.atkW[i] > 0.05 && this.blobs.ensure(this.blobs.count)) {
        const B = this.blobs.data, q = this.blobs.count++ * 8, ah = R * 2.6;
        B[q] = x + Math.sin(yaw) * ah; B[q + 1] = y; B[q + 2] = z + Math.cos(yaw) * ah; B[q + 3] = 0;
        B[q + 4] = R * 1.7 * this.atkW[i]; B[q + 5] = 0; B[q + 6] = 2; B[q + 7] = 1;
      }
      this.bar(v, i, t, dt, hov + Hh, R);
      if (!alive) continue;
      if (hov === 0) crowd.addFrom(A, o);
      if (st.active(v, i)) {
        const ddx = x - cx, ddy = y - cy, ddz = z - cz;
        st.px[i] = x; st.py[i] = y + hov; st.pz[i] = z; st.yawA[i] = yaw; st.ph[i] = Hh; st.pr[i] = R; st.score[i] = Hh / Math.max(1, Math.sqrt(ddx * ddx + ddy * ddy + ddz * ddz)); st.take(i);
      }
      const el = this.elements;
      if (el) { if (el.yaw && el.plain?.(v, i)) el.yaw[i] = yaw; else el.unit(v, i, x, y + hov, z, yaw, Hh, R, Math.sqrt((x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2)); }
      if (v.eShield[i] > 0 && (aff & AFFIX.shielded) && this.shield.ensure(this.shield.count)) {
        const S = this.shield.data, q = this.shield.count++ * 8;
        S[q] = x; S[q + 1] = y + hov + Hh * 0.5; S[q + 2] = z; S[q + 3] = 0;
        S[q + 4] = Math.max(R * 1.2, Hh * 0.4); S[q + 5] = Hh * 0.58; S[q + 6] = 0; S[q + 7] = 1;
      }
    }
    st.end(v, time);
    if (an) this.footfalls(an, time);
    this.drawDust(time);
    for (const p of this.bodies) p.commit();
    for (const [p, left] of this.primed) { // one instance far under the ground, for as many frames as a shadow redraw may take to come round
      if (p.count === 0 && p.ensure(0)) { p.data.fill(0, 0, p.stride); p.data[1] = -400; p.count = 1; }
      if (left <= 1) { this.primed.delete(p); this.cast.get(p)?.(); this.cast.delete(p); } else this.primed.set(p, left - 1);
      break; // one kind at a time
    }
    for (const l of this.skin) for (const p of l) p.commit();
    for (const c of this.closeUps.values()) c?.pool.commit();
    this.far.pool.commit();
    this.shield.commit(); this.mound.commit(); this.bars.commit(); this.blobs.commit();
  }

  /** the health bar of one foe in view: a pale piece behind the health shows what the last blows took */
  private bar(v: HordeView, i: number, t: number, dt: number, top: number, R: number): void {
    const x = drawnX(v, i), y = v.eY[i], z = drawnZ(v, i), c = this.engine.camera.position, rule = this.barRule, alive = v.eAlive[i] === 1, affix = v.eAffix[i];
    const hp = alive && v.eMaxHp[i] > 0 ? Math.max(0, Math.min(1, v.eHp[i] / v.eMaxHp[i])) : alive ? 1 : 0;
    const ward = affix !== 0 && alive ? v.eShield[i] / Math.max(1, v.eMaxHp[i]) / 0.4 : 0; // a champion begins with a ward of 40% of its health
    this.chip[i] = Math.max(hp, this.chip[i] - dt * 0.6);
    const hurt = hp < 0.999 || (ward > 0 && ward < 0.99);
    const on = rule.ease(i, alive && rule.wants(i, hurt, affix, this.isBig[t], (x - c.x) ** 2 + (y - c.y) ** 2 + (z - c.z) ** 2));
    if (on <= 0 || !this.bars.ensure(this.bars.count)) return;
    const B = this.bars.data, q = this.bars.count++ * 8;
    B[q] = x; B[q + 1] = y + top * 1.04 + 0.35; B[q + 2] = z; B[q + 3] = hp;
    B[q + 4] = Math.max(1.0, R * 1.5); B[q + 5] = barKind(t === 7 ? 2 : affix ? 1 : 0, on); B[q + 6] = this.chip[i]; B[q + 7] = Math.min(1, ward);
  }

  /** Heavy footfalls (animator events): a dust puff at the foot and camera shake for the near ones. */
  private footfalls(an: HordeAnimator, time: number): void {
    const cam = this.engine.camera.position;
    for (let e = 0; e < an.eventCount; e++) {
      const x = an.events[e * 4], z = an.events[e * 4 + 1], str = an.events[e * 4 + 2], t = an.events[e * 4 + 3];
      if (str < 0.2) continue; // heavies only (ogre, warlord, juggernaut); orc steps are too many and too light
      const y = an.eventY[e];
      const k = (this.puffN++ % 256) * 6;
      const P = this.puffs;
      P[k] = x; P[k + 1] = y + 0.05; P[k + 2] = z; P[k + 3] = time; P[k + 4] = Math.min(1.5, str); P[k + 5] = Math.abs(x * 0.37 + z * 0.11 + t) % 1;
      const dx = x - cam.x, dz = z - cam.z;
      const d2 = dx * dx + dz * dz;
      if (str >= 0.3) this.shakeAcc += str * 0.05 * Math.max(0, 1 - d2 / (90 * 90));
    }
  }

  private drawDust(time: number): void {
    const n = Math.min(this.puffN, 256);
    for (let j = 0; j < n; j++) {
      const k = j * 6, P = this.puffs, age = (time - P[k + 3]) / 0.9;
      if (!(age >= 0 && age < 1)) continue;
      if (!this.dust.ensure(this.dust.count)) break;
      const D = this.dust.data, q = this.dust.count++ * 8;
      D[q] = P[k]; D[q + 1] = P[k + 1]; D[q + 2] = P[k + 2]; D[q + 3] = 0;
      D[q + 4] = 1.6 + P[k + 4] * 2.4; D[q + 5] = Math.min(1, 0.4 + P[k + 4]); D[q + 6] = age; D[q + 7] = P[k + 5];
    }
    this.dust.commit();
  }

  dispose(): void {
    this.engine.scene.remove(this.group);
    for (const c of this.closeUps.values()) if (c) this.freeCloseUp(c);
    this.closeUps.clear(); this.far.dispose();
    for (const p of [...this.bodies, ...this.skin.flat(), this.shield, this.mound, this.bars, this.blobs, this.dust, this.status.pool]) {
      (p.mesh.material as THREE.Material).dispose();
      p.mesh.geometry.dispose();
    }
  }
}
