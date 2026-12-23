// What the new tower paths (src/sim/paths.ts, second set) look like from the play camera: Gatling, Siege Orb, Focus Lens, Tesla, Harpoon, and the
// growth of a Lone Giant. Everything glowing goes through the pools FxRenderer has anyway; only the solid things
// (chain links, lumps of earth and iron, spear stumps, balls of thundercloud) are four small instanced meshes, drawn only while there are any.
import { hypot } from './hypot';
import * as THREE from 'three/webgpu';
import { Fn, instanceColor, normalView, positionViewDirection, positionWorld, smoothstep, uniform, vec3, vec4 } from 'three/tsl';
import { fnoise } from './noise';
import type { FxEvent, Tower } from '../../sim/types';
import type { ElementId } from '../../sim/components';
import type { World } from '../../sim/world';
import { CLOUD, HOARD, LANCE, giantStage } from '../../sim/paths';
import { MUZZLE, muzzlePose, newPose } from '../../sim/muzzles';
import { LOOK, type RGB } from './palette';
import type { FoeAt } from './harpoon';
import { ADD, ALPHA, type ParticlePool } from './particles';
import { DDARK, DGLOW, type DecalPool } from './decals';
import { SPR, type SpritePool } from './sprites';
import { RIB, type RibbonPool } from './ribbons';
import { crowd } from '../horde/crowd';
import { CALM } from './might';

/** the drawing tools of FxRenderer that the paths use */
export interface PathHost {
  time: number; gy: ((x: number, z: number) => number) | null; add: ParticlePool; alpha: ParticlePool; sprites: SpritePool; ribbons: RibbonPool; glowDecals: DecalPool; darkDecals: DecalPool; spears: { foeAt: FoeAt | null };
  share(x: number, y: number, z: number, r: number): number;
  flash(x: number, y: number, z: number, s0: number, s1: number, col: RGB, int: number, life: number, shape?: number, param?: number, wait?: number, whole?: boolean): void;
  decal(dark: boolean, x: number, y: number, z: number, r: number, col: RGB, int: number, life: number, kind: number, progress?: boolean): void;
  light(x: number, y: number, z: number, col: RGB, int: number, dist: number, decay?: number): void;
  burst(pool: ParticlePool, x: number, y: number, z: number, n: number, sLo: number, sHi: number, up: number, lifeLo: number, lifeHi: number, s0: number, s1: number, grav: number, drag: number, col: RGB, a: number, mode: number, stretch?: number, floorY?: number, flat?: number): void;
  cone(pool: ParticlePool, x: number, y: number, z: number, dx: number, dy: number, dz: number, n: number, spread: number, sLo: number, sHi: number, life: number, s0: number, s1: number, grav: number, drag: number, col: RGB, a: number, mode: number, stretch?: number): void;
}
type Ev<T extends FxEvent['t']> = Extract<FxEvent, { t: T }>;
type At = { x: number; y: number; z: number };
interface Tie { a: number; sa: number; b: number; sb: number; tower: number; left: number; age: number; el: ElementId }
interface Pit { x: number; y: number; z: number; r: number; age: number; stay: number; el: ElementId; seed: number }
interface Ray { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; age: number; el: ElementId }

const rnd = Math.random, TAU = Math.PI * 2, HOT: RGB = [1, 0.95, 0.85], NONE: RGB = [0, 0, 0], DIRT: RGB = [0.16, 0.1, 0.06], GOLD: RGB = [1, 0.68, 0.22], STEEL: RGB = [0.35, 0.37, 0.4], STORM: RGB = [0.05, 0.06, 0.09];
const MOST_LINKS = 480, MOST_LUMPS = 260, MOST_STUMPS = 240, MOST_BALLS = 120, PTS = 24, RAY = 0.5;
/** a number that belongs to `n`, 0 to 1 */
const h1 = (n: number) => { const s = Math.sin(n * 127.1 + 3.7) * 43758.5453; return s - Math.floor(s); };

export class PathFx {
  readonly group = new THREE.Group();
  private links: THREE.InstancedMesh; private lumps: THREE.InstancedMesh; private stumps: THREE.InstancedMesh; private balls: THREE.InstancedMesh; private uTime = uniform(0);
  private nLink = 0; private nLump = 0; private nStump = 0; private nBall = 0;
  private ties: Tie[] = []; private pits: Pit[] = []; private rays: Ray[] = [];
  private pose = newPose();
  private P = new Float32Array(PTS * 3); private A = { x: 0, y: 0, z: 0, r: 0 }; private B = { x: 0, y: 0, z: 0, r: 0 };
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private q2 = new THREE.Quaternion(); private p = new THREE.Vector3(); private s = new THREE.Vector3(); private d = new THREE.Vector3(); private z = new THREE.Vector3(0, 0, 1); private e = new THREE.Euler(); private c = new THREE.Color();

  constructor(private h: PathHost) {
    const link = new THREE.TorusGeometry(0.2, 0.065, 5, 8); link.scale(0.75, 1.35, 1); link.rotateX(Math.PI / 2);
    this.links = new THREE.InstancedMesh(link, new THREE.MeshStandardNodeMaterial({ color: 0xb9c0ca, roughness: 0.45, metalness: 0.4, emissive: 0x2a3038 }), MOST_LINKS);
    const lump = new THREE.IcosahedronGeometry(1, 1), at = lump.attributes.position;
    for (let i = 0; i < at.count; i++) { const x = at.getX(i), y = at.getY(i), z = at.getZ(i), k = 0.8 + 0.3 * h1(Math.round(x * 9) * 3.1 + Math.round(y * 9) * 7.3 + Math.round(z * 9) * 1.7); at.setXYZ(i, x * k, y * k, z * k); }
    lump.computeVertexNormals();
    this.lumps = new THREE.InstancedMesh(lump, new THREE.MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0 }), MOST_LUMPS);
    const stump = new THREE.CylinderGeometry(0.075, 0.075, 1.5, 5); stump.rotateX(Math.PI / 2); stump.translate(0, 0, 0.75);
    this.stumps = new THREE.InstancedMesh(stump, new THREE.MeshStandardNodeMaterial({ color: 0xd4dae4, roughness: 0.4, metalness: 0.35, emissive: 0x3a4048 }), MOST_STUMPS);
    // balls of cloud: solid in the middle, torn at the limb, dark below and lighter on top; the colour carries the flash inside
    const vapour = new THREE.NodeMaterial(); vapour.transparent = true; vapour.depthWrite = false;
    vapour.fragmentNode = Fn(() => {
      const n = fnoise(positionWorld.mul(0.9).add(vec3(0, this.uTime.mul(-0.25), 0))).mul(0.5).add(0.5), up = normalView.y.mul(0.5).add(0.5), limb = normalView.dot(positionViewDirection).clamp(0, 1);
      const o = vec4(instanceColor.mul(up.mul(up).mul(1.8).add(0.35)).mul(n.mul(0.7).add(0.65)), smoothstep(0.12, 0.75, limb.add(n.mul(0.35)).sub(0.22)).mul(smoothstep(0.0, 0.2, limb)).mul(0.62)).toVar();
      return o;
    })();
    this.balls = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 3), vapour, MOST_BALLS); this.balls.setColorAt(0, this.c.set(1, 1, 1)); this.balls.renderOrder = 22; this.balls.name = 'fx-path-cloud';
    this.links.name = 'fx-path-links'; this.lumps.name = 'fx-path-lumps'; this.stumps.name = 'fx-path-stumps'; this.lumps.setColorAt(0, this.c.set(1, 1, 1));
    for (const o of [this.links, this.lumps, this.stumps, this.balls]) { o.count = 0; o.visible = false; o.frustumCulled = false; this.group.add(o); }
  }
  dispose() { for (const o of [this.links, this.lumps, this.stumps, this.balls]) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); o.dispose(); } }

  // ------------------------------------------------------------------ building blocks, also for other files: call them between begin() and end(), every frame
  begin() { this.nLink = this.nLump = this.nStump = this.nBall = 0; this.uTime.value = this.h.time; }
  end() {
    for (const [o, n] of [[this.links, this.nLink], [this.lumps, this.nLump], [this.stumps, this.nStump], [this.balls, this.nBall]] as const) {
      o.count = n; o.visible = n > 0; if (n) { o.instanceMatrix.needsUpdate = true; if (o.instanceColor) o.instanceColor.needsUpdate = true; }
    }
  }
  /** a rough lump of stone, earth or iron, one unit of scale = 1 m of radius; colours are linear */
  lump(x: number, y: number, z: number, sx: number, sy: number, sz: number, turn: number, r: number, g: number, b: number) {
    if (this.nLump >= MOST_LUMPS) return;
    this.m.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e.set(0, turn, 0)), this.s.set(sx, sy, sz)); this.lumps.setMatrixAt(this.nLump, this.m); this.lumps.setColorAt(this.nLump++, this.c.setRGB(r, g, b));
  }
  /** an iron chain from a to b that hangs `sag` metres in the middle and never through the ground; `on` 0..1: how much of it is out yet */
  chain(a: At, b: At, sag = 0, on = 1, size = 1.35) {
    const len = hypot(b.x - a.x, b.y - a.y, b.z - a.z) || 1, n = Math.min(40, Math.max(2, Math.round(len / (0.37 * size))));
    for (let i = 0; i < n && this.nLink < MOST_LINKS; i++) {
      const u = ((i + 0.5) / n) * on, x = a.x + (b.x - a.x) * u, z = a.z + (b.z - a.z) * u, y = Math.max(this.top(x, z, a.y - 9) + 0.2, a.y + (b.y - a.y) * u - sag * 4 * u * (1 - u));
      this.d.set(b.x - a.x, b.y - a.y - sag * 4 * (1 - 2 * u), b.z - a.z).normalize(); this.q.setFromUnitVectors(this.z, this.d).multiply(this.q2.setFromAxisAngle(this.z, (i & 1) * Math.PI / 2));
      this.m.compose(this.p.set(x, y, z), this.q, this.s.setScalar(size)); this.links.setMatrixAt(this.nLink++, this.m);
    }
  }
  private top(x: number, z: number, y: number) { return this.h.gy?.(x, z) ?? y; }

  // ------------------------------------------------------------------ events
  /** a round leaves the wall of a tower: a hard ring there, and the sparks go the way it goes */
  ricochet(e: Ev<'ricochet'>) {
    const h = this.h, L = LOOK[e.element], l = hypot(e.dx, e.dy, e.dz) || 1; if (!h.share(e.x, e.y, e.z, 2)) return;
    h.flash(e.x, e.y, e.z, 0.7, 3.2, HOT, 2, 0.1, SPR.STAR, 4); h.flash(e.x, e.y, e.z, 0.5, 2.8, L.body, 1.4, 0.22, SPR.RING);
    h.cone(h.add, e.x, e.y, e.z, e.dx / l, e.dy / l + 0.1, e.dz / l, 9, 0.35, 12, 26, 0.26, 0.15, 0.03, 8, 2, L.accent, 1.6, ADD.STREAK, 0.05);
    h.cone(h.alpha, e.x, e.y, e.z, e.dx / l, 0.5, e.dz / l, 3, 0.8, 2, 5, 0.6, 0.15, 0.1, 20, 0.6, STEEL, 0.9, ALPHA.CHUNK);
  }
  /** the shell opens over the road: a ring in the air, and its bombs streak down */
  airburst(e: Ev<'airburst'>) {
    const h = this.h, L = LOOK[e.element], g = this.top(e.x, e.z, e.y - 6); if (!h.share(e.x, e.y, e.z, 4)) return;
    h.flash(e.x, e.y, e.z, 1.5, 6.5, HOT, 2.6, 0.12, SPR.STAR, 8, 0, true); h.flash(e.x, e.y, e.z, 1.5, 9, L.body, 1.7, 0.3, SPR.RING, 0, 0, true);
    h.burst(h.add, e.x, e.y, e.z, 26, 9, 22, -0.5, 0.3, 0.55, 0.3, 0.06, 14, 1, L.accent, 1.8, ADD.STREAK, 0.06, g);
    h.burst(h.alpha, e.x, e.y, e.z, 8, 5, 11, 0.1, 0.6, 1, 0.28, 0.2, 22, 0.4, STEEL, 1, ALPHA.CHUNK, 0, g);
    h.light(e.x, e.y, e.z, L.body, 80, 22, 8);
  }
  /** a Lone Giant has grown: the ground gives way under it and light runs up it */
  grow(t: Tower, stage: number) {
    const h = this.h, L = LOOK[t.recipe.element], full = stage >= 5, k = 0.7 + 0.1 * stage;
    h.decal(false, t.x, t.y + 0.1, t.z, 6.5 * k, GOLD, 1.6, 0.6, DGLOW.SHOCK, true); h.decal(true, t.x, t.y + 0.07, t.z, 4.6 * k, NONE, 1, 9, DDARK.CRACK, true);
    h.flash(t.x, t.y + t.muzzleY, t.z, 2, 7 * k, full ? HOT : GOLD, full ? 2.4 : 1.6, full ? 0.4 : 0.25, SPR.STAR, full ? 8 : 4, 0, true);
    h.burst(h.add, t.x, t.y + 0.6, t.z, full ? 40 : 20, 4, 11, 1.4, 0.4, 0.8, 0.24, 0.05, 6, 1.4, full ? GOLD : L.accent, 1.5, ADD.STREAK, 0.05, t.y);
    h.burst(h.alpha, t.x, t.y + 0.3, t.z, 14, 3, 8, 0.8, 0.6, 1.1, 0.34, 0.26, 22, 0.5, DIRT, 1, ALPHA.CHUNK, 0, t.y, 0.4);
    h.light(t.x, t.y + 3, t.z, GOLD, 60, 18, 3);
  }
  /** all the shells it saved leave at once: the ground jumps, and fire stands out of the barrel */
  hoard(t: Tower, n: number) {
    const h = this.h, L = LOOK[t.recipe.element], k = Math.min(1, n / HOARD.most), M = MUZZLE[t.recipe.delivery], o = this.pose; if (!M) return;
    muzzlePose(M, t.level, t.recipe.mods, t.x, t.y, t.z, t.aimYaw, t.aimPitch, o);
    h.flash(o.x, o.y, o.z, 3, 6 + 6 * k, HOT, 3, 0.14, SPR.STAR, 6, 0, true); h.flash(o.x, o.y, o.z, 2, 4 + 3 * k, L.body, 2, 0.24, SPR.GLOW, 0, 0, true);
    h.cone(h.add, o.x, o.y, o.z, o.dx, o.dy, o.dz, 10 + 5 * n, 0.22, 14, 34, 0.3, 1.1, 0.3, 0, 4, L.body, 1.4, ADD.FLAME);
    h.cone(h.add, o.x, o.y, o.z, o.dx, o.dy, o.dz, 12 + 6 * n, 0.4, 16, 40, 0.4, 0.26, 0.05, 6, 2, L.accent, 1.8, ADD.STREAK, 0.06);
    h.burst(h.alpha, t.x, t.y + 0.2, t.z, 6 + 5 * n, 4, 9, 0.5, 0.5, 0.9, 0.3, 0.22, 24, 0.5, DIRT, 1, ALPHA.CHUNK, 0, t.y, 0.3);
    h.light(o.x, o.y, o.z, L.body, 90, 30, 6);
  }
  lance(e: Ev<'lance'>) {
    const h = this.h, L = LOOK[e.element], g = this.top(e.x1, e.z1, e.y1 - 1);
    this.rays.push({ x0: e.x0, y0: e.y0, z0: e.z0, x1: e.x1, y1: e.y1, z1: e.z1, el: e.element, age: 0 }); if (this.rays.length > 12) this.rays.shift();
    h.flash(e.x0, e.y0, e.z0, 3, 7, HOT, 2.6, 0.3, SPR.STAR, 8, 0, true); h.flash(e.x1, e.y1, e.z1, 3, 9, HOT, 3, 0.22, SPR.STAR, 6, 0, true); h.flash(e.x1, e.y1, e.z1, 1.5, 8, L.body, 1.6, 0.4, SPR.RING, 0, 0, true);
    h.burst(h.add, e.x1, e.y1, e.z1, 34, 8, 24, 0.5, 0.3, 0.7, 0.28, 0.05, 14, 1.4, L.accent, 1.8, ADD.STREAK, 0.055, g);
    h.decal(true, e.x1, g + 0.06, e.z1, 5, NONE, 1, 6, DDARK.CRACK, true); h.decal(false, e.x1, g + 0.09, e.z1, 2.6, L.body, 0.8, 1.8, DGLOW.CRATER, true);
    h.light(e.x1, e.y1 + 1, e.z1, L.body, 90, 26, 4);
  }
  tie(e: Ev<'tie'>) { if (this.ties.length < 40) this.ties.push({ a: e.a, sa: e.sa, b: e.b, sb: e.sb, tower: -1, left: e.secs, age: 0, el: e.element }); }
  haul(e: Ev<'haul'>) { if (this.ties.length < 40) this.ties.push({ a: e.i, sa: e.serial, b: -1, sb: 0, tower: e.towerId, left: e.secs, age: 0, el: e.element }); }
  pit(e: Ev<'pit'>) {
    for (const o of this.pits) if (hypot(o.x - e.x, o.z - e.z) < o.r * 0.5) { o.stay = o.age + e.stay; o.r = Math.max(o.r, e.radius); return; } // the same hole, dug again
    if (this.pits.length >= 16) this.pits.shift();
    this.pits.push({ x: e.x, y: e.y, z: e.z, r: e.radius, age: 0, stay: e.stay, el: e.element, seed: rnd() * 100 });
  }

  // ------------------------------------------------------------------ every frame, between begin() and end()
  frame(towers: readonly Tower[], world: World | undefined, dt: number) {
    let barbs = false;
    for (const t of towers) {
      if (t.disabled > 0 || t.wrecked) continue;
      const p = t.stats.path;
      if (p.giant) this.giant(t, dt);
      if (p.sweep) this.sweep(t);
      if (p.ring) this.barrels(t, dt);
      if (p.hoard) this.store(t);
      if (p.lance) this.gather(t, dt);
      if (p.cross) this.crossed(t, towers);
      if (p.cloud) this.cloud(t);
      if (p.wire && world) for (const o of world.wiresOf(t)) this.wire(t, o);
      barbs ||= !!p.barbs;
    }
    if (barbs && world) this.barbs(world);
    this.chains(towers, dt); this.holes(dt); this.beams(dt);
  }

  /** every stage of a Lone Giant is one light round its foot; full grown it stands in golden light, and embers rise round it */
  private giant(t: Tower, dt: number) {
    const h = this.h, n = giantStage(t.grown), r = 3.1 + 0.18 * n;
    if (n >= 5) { h.glowDecals.add(t.x, t.y + 0.1, t.z, r * 1.35, GOLD[0], GOLD[1], GOLD[2], 0.55 + 0.1 * Math.sin(h.time * 2), DGLOW.GLOW); if (rnd() < dt * 16) { const a = rnd() * TAU; h.add.emit(t.x + Math.sin(a) * r, t.y + 0.3, t.z + Math.cos(a) * r, 0, 2.6 + rnd() * 2, 0, 1.6, 0.2, 0.05, -0.5, 0.6, GOLD[0], GOLD[1], GOLD[2], 1.2, ADD.EMBER); } }
    else for (let k = 0; k < n; k++) { const a = (k / 5) * TAU + 0.3; h.sprites.add(t.x + Math.sin(a) * r, t.y + 0.5, t.z + Math.cos(a) * r, 0.9, GOLD[0], GOLD[1], GOLD[2], 0.9, SPR.STAR, 4); }
  }
  /** the strip of ground a Sweep covers, edged with light, and the line it is spraying along right now */
  private sweep(t: Tower) {
    if ((t.aimTarget ?? -1) < 0 && t.firing <= 0) return;
    if (t.fan === undefined) return;
    const mid = t.fan + (t.fanMid ?? 0), w = t.fanWide ?? 1, R = t.stats.range, L = LOOK[t.recipe.element], P = this.P;
    for (const s of [-1, 1]) this.ground(t, mid + s * w, 2.4, R, 0.22, L.body, 0.6);
    for (let i = 0; i < PTS; i++) { const a = mid - w + (2 * w * i) / (PTS - 1), x = t.x + Math.sin(a) * R, z = t.z + Math.cos(a) * R; P[i * 3] = x; P[i * 3 + 1] = Math.max(this.top(x, z, t.y), t.y - 2.5) + 0.25; P[i * 3 + 2] = z; }
    this.h.ribbons.strip(P, PTS, 0.26, L.body[0], L.body[1], L.body[2], 0.65, RIB.BEAM);
    this.ground(t, t.aimYaw, 2.4, R, 0.7, L.accent, 0.3);
  }
  private ground(t: Tower, yaw: number, r0: number, r1: number, w: number, C: RGB, k: number) {
    const P = this.P; for (let i = 0; i < 12; i++) { const r = r0 + ((r1 - r0) * i) / 11, x = t.x + Math.sin(yaw) * r, z = t.z + Math.cos(yaw) * r; P[i * 3] = x; P[i * 3 + 1] = Math.max(this.top(x, z, t.y), t.y - 2.5) + 0.25; P[i * 3 + 2] = z; }
    this.h.ribbons.strip(P, 12, w, C[0], C[1], C[2], k, RIB.BEAM);
  }
  /** Storm of Steel: a crown of fire round the head, one tongue for every barrel */
  private barrels(t: Tower, dt: number) {
    if (t.firing <= 0) return;
    const h = this.h, L = LOOK[t.recipe.element], n = t.stats.path.ring ? 8 : 0, y = t.y + t.muzzleY, near = crowd.thin(t.x, t.z);
    for (let k = 0; k < n; k++) {
      const a = t.aimYaw + (k / n) * TAU, x = Math.sin(a), z = Math.cos(a), beat = 0.5 + 0.5 * Math.sin(h.time * 34 + k * 2.4);
      h.sprites.add(t.x + x * 2.1, y, t.z + z * 2.1, 0.7 + 0.9 * beat, L.core[0], L.core[1], L.core[2], (0.4 + 1.1 * beat) * (1 - 0.3 * near), SPR.STAR, 4);
      if (rnd() < dt * 9) h.add.emit(t.x + x * 2.2, y, t.z + z * 2.2, x * 20, 0.4, z * 20, 0.15, 1.1, 0.3, 0, 3, L.body[0], L.body[1], L.body[2], 1.3, ADD.FLAME);
      if (rnd() < dt * 2.5) h.alpha.emit(t.x + x, y, t.z + z, z * 3, 3 + rnd() * 2, -x * 3, 0.9, 0.12, 0.1, 18, 0.4, GOLD[0] * 0.7, GOLD[1] * 0.6, GOLD[2] * 0.5, 1, ALPHA.CHUNK, 0, t.y);
    }
  }
  /** the shells it has saved hang round its head, their fuses alight; with the last one they all burn brighter */
  private store(t: Tower) {
    const h = this.h, n = t.shells ?? 0, L = LOOK[t.recipe.element], full = n >= HOARD.most;
    for (let k = 0; k < n; k++) {
      const a = (k / HOARD.most) * TAU + h.time * (CALM ? 0.1 : 0.4), r = 3, x = t.x + Math.sin(a) * r, z = t.z + Math.cos(a) * r, y = t.y + t.muzzleY + 0.3 + 0.12 * Math.sin(h.time * 2 + k);
      this.lump(x, y, z, 0.62, 0.62, 0.62, a, 0.16, 0.15, 0.16); h.sprites.add(x, y, z, 2.6, L.body[0], L.body[1], L.body[2], full ? 0.75 : 0.4, SPR.GLOW);
      h.sprites.add(x, y + 0.65, z, (full ? 1.6 : 1.1) * (0.85 + 0.3 * h1(Math.floor(h.time * 14) + k)), L.accent[0], L.accent[1], L.accent[2], full ? 1.9 : 1.2, SPR.STAR, 4);
    }
    if (full) h.glowDecals.add(t.x, t.y + 0.1, t.z, 4.4, L.body[0], L.body[1], L.body[2], 0.4 + 0.2 * Math.sin(h.time * 6), DGLOW.GLOW);
  }
  /** Solar Lance: light runs into the lens and the mark closes round the enemy; afterwards the lens only smoulders */
  private gather(t: Tower, dt: number) {
    const h = this.h, L = LOOK[t.recipe.element], o = this.pose, dark = (t.dark ?? 0) > 0, k = dark ? 0 : Math.min(1, (t.lanceT ?? 0) / LANCE.gather); if (!dark && k <= 0) return;
    muzzlePose(MUZZLE.beam!, t.level, t.recipe.mods, t.x, t.y, t.z, t.aimYaw, t.aimPitch, o);
    if (dark) { if (rnd() < dt * 16) h.add.emit(o.x, o.y, o.z, (rnd() - 0.5) * 1.5, 1 + rnd(), (rnd() - 0.5) * 1.5, 0.7, 0.16, 0.03, 3, 1, L.edge[0], L.edge[1], L.edge[2], 1.1, ADD.EMBER); return; }
    h.sprites.add(o.x, o.y, o.z, 1 + 3.6 * k * k, L.body[0], L.body[1], L.body[2], 0.5 + 1.3 * k, SPR.STAR, 8); h.sprites.add(o.x, o.y, o.z, 6 - 4.6 * k, L.accent[0], L.accent[1], L.accent[2], 0.25 + 0.7 * k, SPR.RING);
    if (rnd() < dt * (10 + 40 * k)) { const a = rnd() * TAU, u = rnd() * 2 - 1, c = Math.sqrt(1 - u * u), x = c * Math.sin(a), z = c * Math.cos(a), r = 5; h.add.emit(o.x + x * r, o.y + u * r * 0.7, o.z + z * r, -x * r * 2.6, -u * r * 1.8, -z * r * 2.6, 0.36, 0.2, 0.05, 0, 0, L.accent[0], L.accent[1], L.accent[2], 1.3, ADD.STREAK, 0.07); }
    if (h.spears.foeAt?.(t.beamTarget, -1, this.A)) { const F = this.A; h.sprites.add(F.x, F.y, F.z, (1.4 + F.r) * (3 - 2 * k), L.body[0], L.body[1], L.body[2], 0.3 + 1.1 * k, SPR.RING); }
  }
  /** two beams on one enemy: a white cross where they meet */
  private crossed(t: Tower, towers: readonly Tower[]) {
    if (t.beamTarget < 0 || t.firing <= 0) return; let other: Tower | undefined;
    for (const o of towers) if (o !== t && o.recipe.delivery === 'beam' && o.beamTarget === t.beamTarget && o.firing > 0) other = o;
    if (!other || (other.stats.path.cross && other.id < t.id) || !this.h.spears.foeAt?.(t.beamTarget, -1, this.A)) return;
    const h = this.h, F = this.A, L = LOOK[t.recipe.element], M = LOOK[other.recipe.element], w = 0.85 + 0.15 * Math.sin(h.time * 40), u = (h.time * 3) % 1;
    h.sprites.add(F.x, F.y, F.z, 5.5 * w, HOT[0], HOT[1], HOT[2], 1.6, SPR.STAR, 4); h.sprites.add(F.x, F.y, F.z, 3 + 1.5 * u, M.body[0], M.body[1], M.body[2], 1.2 * (1 - u), SPR.RING);
    if (rnd() < 0.5) h.burst(h.add, F.x, F.y, F.z, 2, 6, 15, 0.8, 0.2, 0.4, 0.2, 0.04, 16, 1.5, L.accent, 1.5, ADD.STREAK, 0.05);
  }
  /** Thunderhead: a dark ring of cloud with a hole over the ones it strikes, lit from inside; its shadow goes with it */
  private cloud(t: Tower) {
    const h = this.h, c = t.cloud, L = LOOK[t.recipe.element]; if (!c) return;
    const R = CLOUD.wide, y = c.y + CLOUD.high, C = t.recipe.element === 'lightning' ? STORM : L.smoke, beat = Math.max(0, 1 - (CLOUD.every - (t.cloudT ?? 0)) / 0.18);
    h.darkDecals.add(c.x, c.y + 0.12, c.z, R * 1.1, 0, 0, 0, 0.3, DDARK.SCORCH, 0, 0, 0.4); h.glowDecals.add(c.x, c.y + 0.14, c.z, R * 1.1, L.edge[0], L.edge[1], L.edge[2], 0.12 + 0.35 * beat, DGLOW.GLOW);
    for (let k = 0; k < 16 && this.nBall < MOST_BALLS; k++) {
      const a = (k / 16) * TAU + h.time * (CALM ? 0.05 : 0.2), r = R * (0.56 + 0.26 * h1(k)), s = 0.95 + 0.75 * h1(k + 9), l = 0.02 + 0.22 * beat * h1(k + Math.floor(h.time * 2));
      this.m.compose(this.p.set(c.x + Math.sin(a) * r, y + 0.7 * h1(k + 4), c.z + Math.cos(a) * r), this.q.setFromEuler(this.e.set(0, a, 0)), this.s.set(s * 1.3, s * 0.8, s * 1.3)); this.balls.setMatrixAt(this.nBall, this.m);
      this.balls.setColorAt(this.nBall++, this.c.setRGB(C[0] + L.edge[0] * l, C[1] + L.edge[1] * l, C[2] + L.edge[2] * l));
    }
    const f = Math.floor(h.time * (CALM ? 3 : 11)) + t.id * 7, a = h1(f) * TAU; // sheet lightning inside
    if (h1(f + 0.5) < 0.55) h.sprites.add(c.x + Math.sin(a) * R * 0.55, y - 0.2, c.z + Math.cos(a) * R * 0.55, 3.2, L.accent[0], L.accent[1], L.accent[2], 0.35 + 0.6 * beat, SPR.GLOW);
  }
  /** a wire sags between two towers, and sparks run along it */
  private wire(t: Tower, o: Tower) {
    const h = this.h, P = this.P, L = LOOK[t.recipe.element], x0 = t.x, y0 = t.y + t.muzzleY, z0 = t.z, x1 = o.x, y1 = o.y + Math.max(2, o.muzzleY || 0), z1 = o.z, sag = hypot(x1 - x0, z1 - z0) * 0.05;
    const at = (u: number, i: number) => { P[i] = x0 + (x1 - x0) * u; P[i + 1] = y0 + (y1 - y0) * u - sag * 4 * u * (1 - u); P[i + 2] = z0 + (z1 - z0) * u; };
    for (let i = 0; i < 14; i++) at(i / 13, i * 3);
    h.ribbons.strip(P, 14, 0.75, L.body[0], L.body[1], L.body[2], 0.55 + 0.25 * h1(Math.floor(h.time * 13) + t.id), RIB.BOLT);
    for (let k = 0; k < 3; k++) { at((h.time * (CALM ? 0.2 : 0.7) + k / 3 + t.id * 0.13) % 1, 0); h.sprites.add(P[0], P[1], P[2], 1.3, L.core[0], L.core[1], L.core[2], 1.3, SPR.STAR, 4); }
    h.sprites.add(x1, y1, z1, 1.5, L.body[0], L.body[1], L.body[2], 0.8, SPR.GLOW);
  }
  /** every harpoon that still sticks in somebody can be counted */
  private barbs(w: World) {
    const F = this.A;
    for (let i = 0; i < w.eCount && this.nStump < MOST_STUMPS - 6; i++) {
      if (!w.eAlive[i]) continue; const n = w.harpoonsIn(i); if (!n || !this.h.spears.foeAt?.(i, w.eSerial[i], F)) continue;
      for (let k = 0; k < n; k++) {
        const a = h1(w.eSerial[i] + k * 3.3) * TAU, up = 0.7 + 0.9 * h1(k + w.eSerial[i] * 0.7), g = 1.15 + F.r * 0.45, D = this.d.set(Math.sin(a), up, Math.cos(a)).normalize();
        const x = F.x + D.x * F.r * 0.55, y = F.y + D.y * F.r * 0.45, z = F.z + D.z * F.r * 0.55;
        this.m.compose(this.p.set(x, y, z), this.q.setFromUnitVectors(this.z, D), this.s.set(g, g, g)); this.stumps.setMatrixAt(this.nStump++, this.m);
        this.h.sprites.add(x + D.x * 1.4 * g, y + D.y * 1.4 * g, z + D.z * 1.4 * g, 0.8 + 0.15 * n, GOLD[0], GOLD[1], GOLD[2], 0.5 + 0.2 * n, SPR.STAR, 4);
      }
    }
  }

  private chains(towers: readonly Tower[], dt: number) {
    const h = this.h, A = this.A, B = this.B, P = this.P; let w = 0;
    for (const c of this.ties) {
      c.left -= dt; c.age += dt; const T = c.tower >= 0 ? towers.find((t) => t.id === c.tower) : undefined, M = T && MUZZLE[T.recipe.delivery], a = !!h.spears.foeAt?.(c.a, c.sa, A); let b = false;
      if (T && M) { muzzlePose(M, T.level, T.recipe.mods, T.x, T.y, T.z, T.aimYaw, T.aimPitch, this.pose); B.x = this.pose.x; B.y = this.pose.y; B.z = this.pose.z; b = true; } else if (c.tower < 0) b = !!h.spears.foeAt?.(c.b, c.sb, B);
      if (c.left <= 0 || !a || !b) { if (c.tower < 0) for (const [on, E] of [[a, A], [b, B]] as const) if (on) h.burst(h.alpha, E.x, E.y, E.z, 7, 2, 6, 0.6, 0.6, 1, 0.24, 0.2, 20, 0.5, STEEL, 1, ALPHA.CHUNK); continue; } // it breaks: the links fly
      this.ties[w++] = c;
      const len = hypot(B.x - A.x, B.y - A.y, B.z - A.z) || 1, sag = T ? 0 : Math.max(0, 1.6 - len * 0.1), L = LOOK[c.el];
      if (!T) { A.y += A.r * 1.1; B.y += B.r * 1.1; } // over their shoulders, where it is seen
      this.chain(A, B, sag, T ? 1 : Math.min(1, c.age * 6), T ? 1.35 : 2.1);
      for (let i = 0; i < 10; i++) { const u = i / 9; P[i * 3] = A.x + (B.x - A.x) * u; P[i * 3 + 1] = A.y + (B.y - A.y) * u - sag * 4 * u * (1 - u); P[i * 3 + 2] = A.z + (B.z - A.z) * u; }
      h.ribbons.strip(P, 10, 1, L.body[0], L.body[1], L.body[2], (T ? 0.35 : 0.14) + 0.9 * Math.max(0, 1 - c.age * 3), RIB.BEAM);
      for (const E of T ? [A] : [A, B]) h.sprites.add(E.x, E.y, E.z, 1.6 + E.r, L.body[0], L.body[1], L.body[2], 0.6 + Math.max(0, 1.4 - c.age * 4), SPR.RING);
      if (T && rnd() < dt * 40) h.cone(h.alpha, A.x, this.top(A.x, A.z, A.y - 1) + 0.1, A.z, (A.x - B.x) / len, 0.6, (A.z - B.z) / len, 2, 0.5, 3, 7, 0.7, 0.24, 0.2, 20, 0.5, DIRT, 1, ALPHA.CHUNK); // its heels tear up the road
    }
    this.ties.length = w;
  }
  /** a hole with a wall of earth round it: what one has to climb over */
  private holes(dt: number) {
    const h = this.h; let w = 0;
    for (const o of this.pits) {
      o.age += dt; const out = o.stay - o.age; if (out <= 0) continue; this.pits[w++] = o;
      const up = Math.min(1, o.age / 0.18) * Math.min(1, out / 0.6), L = LOOK[o.el], g = this.top(o.x, o.z, o.y);
      h.darkDecals.add(o.x, g + 0.08, o.z, o.r * 1.05, 0, 0, 0, 0.95 * up, DDARK.SCORCH, 0, o.seed, 0.4); h.glowDecals.add(o.x, g + 0.1, o.z, o.r * 0.62, L.body[0], L.body[1], L.body[2], 0.8 * up * Math.max(0.25, 1 - o.age / 2.5), DGLOW.GLOW);
for (let k = 0; k < 26; k++) { const a = ((k + 0.6 * h1(k * 7 + o.seed)) / 26) * TAU, r = o.r * (0.84 + 0.24 * h1(k + o.seed)), s = o.r * (0.07 + 0.09 * h1(k * 3 + o.seed)), d = 0.7 + 0.5 * h1(k * 5 + o.seed), x = o.x + Math.sin(a) * r, z = o.z + Math.cos(a) * r; this.lump(x, this.top(x, z, o.y) + s * (0.7 * up - 0.6), z, s * 1.4, s, s * 1.1, a * 5, 0.15 * d, 0.09 * d, 0.052 * d); }
    }
    this.pits.length = w;
  }
  /** the blow of a Solar Lance: as thick as a tower for a moment, then a thread that cools */
  private beams(dt: number) {
    let w = 0; const P = this.P, h = this.h;
    for (const r of this.rays) {
      r.age += dt; const k = 1 - r.age / RAY; if (k <= 0) continue; this.rays[w++] = r; const L = LOOK[r.el];
      for (let i = 0; i < 8; i++) { const u = i / 7; P[i * 3] = r.x0 + (r.x1 - r.x0) * u; P[i * 3 + 1] = r.y0 + (r.y1 - r.y0) * u; P[i * 3 + 2] = r.z0 + (r.z1 - r.z0) * u; }
      h.ribbons.strip(P, 8, 4.4 * k * k + 0.3, L.body[0], L.body[1], L.body[2], 1.8 * k, RIB.BEAM); h.ribbons.strip(P, 8, 1.5 * k * k + 0.1, HOT[0], HOT[1], HOT[2], 2.6 * k, RIB.BEAM);
    }
    this.rays.length = w;
  }
}
