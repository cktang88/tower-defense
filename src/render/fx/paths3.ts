// What the last paths of eight weapons add to the picture, all of it solid: every mine, stakes with pennants over the patches of a Minefield, slabs of rock that an Obelisk
// gathers and a Heartquake drives out of the ground, kegs on the backs of familiars, the rubble of a Landslide, the rock a Standing Stone leaves on
// the road, the crown of slabs round an Extinction, and the splinters of every element round a White Light. One mesh, written anew every frame, for all of it:
// one draw, and none when there is nothing to show. From about zoom 50 outwards the pieces have fewer corners. The second plate of a Relay is drawn by PlateFx, Full Circle by WreckerFx.
import * as THREE from 'three/webgpu';
import type { FxEvent, Projectile, Tower } from '../../sim/types';
import type { Stone } from '../../sim/boulder';
import { ELEMENTS, type ElementId } from '../../sim/components';
import { ELEMENTS_IN } from '../../sim/world';
import { QUAKE } from '../../sim/paths';
import { GeoBuilder, T, box, chamferBox, cone, cyl, octa, sphere, torus } from '../structures/geo';
import { partMaterial } from './spring';
import type { PathFx } from './paths2';
import { far, seen } from './view';
import { MINE_FLIGHT, mineArc } from '../../sim/muzzles-area';

const stone = { c: 0x8f8375, r: 0.95, j: 0.3 }, dark = { c: 0x5d544b, r: 0.95, j: 0.25 }, glow = { c: 0x2a2622, r: 0.6, e: 1, ec: 0xffffff, j: 0 };
const wood = { c: 0x8a5a34, r: 0.85, j: 0.15 }, red = { c: 0xc2321c, r: 0.8, j: 0.1 }, iron = { c: 0x4d4d53, r: 0.6, m: 0.25, j: 0.06 }, shell = { c: 0x2c2d33, r: 0.45, m: 0.3, j: 0.08 };
const build = (seed: number, f: (b: GeoBuilder) => void) => { const b = new GeoBuilder(seed); b.aoBase = -100; f(b); return b.build(); };

/** a stake with a pennant that points along x, its foot at the origin */
export const flagGeo = (few = false) => build(91, (b) => {
  b.add(cyl(0.05, 0.07, 1.9, few ? 3 : 5), T(0, 0.95, 0), wood); if (!few) b.add(sphere(0.12, 0), T(0, 1.95, 0), iron);
  for (const [x, w, h] of [[0.24, 0.42, 0.62], [0.62, 0.36, 0.42], [0.95, 0.32, 0.2]]) b.add(box(w, h, 0.05), T(x, 1.55, 0), glow);
});
/** a slab of rock torn out of the ground: foot at the origin, a metre high, leaning towards z, its element in the breaks */
export const slabGeo = () => build(92, (b) => {
  b.add(cone(0.42, 1.15, 5), T(0, 0.42, 0, 0.3, 0.4, 0, 1, 1, 0.6), stone); b.add(cone(0.3, 0.8, 4), T(0.34, 0.24, -0.06, 0.24, 1, -0.35, 1, 1, 0.7), dark); b.add(cone(0.26, 0.68, 4), T(-0.32, 0.2, 0.04, 0.34, 2, 0.4, 1, 1, 0.7), stone);
  b.add(cone(0.16, 0.86, 4), T(0.1, 0.34, 0.2, 0.36, 0.3, -0.12), glow);
});
/** a keg on its side along z, middle at the origin, with a burning fuse */
export const kegGeo = (few = false) => build(93, (b) => {
  if (few) { b.add(cyl(0.3, 0.24, 0.42, 6), T(0, 0, 0.21, Math.PI / 2), red); b.add(cyl(0.24, 0.3, 0.42, 6), T(0, 0, -0.21, Math.PI / 2), red); b.add(octa(0.13), T(0, 0.5, 0.06), glow); return; }
  b.add(cyl(0.3, 0.24, 0.42, 10), T(0, 0, 0.21, Math.PI / 2), red); b.add(cyl(0.24, 0.3, 0.42, 10), T(0, 0, -0.21, Math.PI / 2), red);
  for (const z of [-0.27, 0.27]) b.add(torus(0.285, 0.035, 4, 12), T(0, 0, z), iron);
  b.add(cyl(0.025, 0.025, 0.3, 4), T(0, 0.38, 0, 0.3), iron); b.add(octa(0.11), T(0, 0.56, 0.06), glow);
});
/** a broken boulder, about a metre across from its middle */
export const rockGeo3 = (few = false) => build(94, (b) => {
  b.add(sphere(0.86, 0), T(0, -0.1, 0, 0.3, 0.5, 0, 1, 1.05, 0.9), { ...stone, j: 0.4 }); b.add(cone(0.62, 1.7, 5), T(-0.12, 0.35, 0.05, 0.14, 0.4, 0.12), { ...stone, c: 0xa09383 }); b.add(cone(0.42, 1.2, 4), T(0.42, 0.2, -0.1, -0.1, 1, -0.3), stone); b.add(sphere(0.62, few ? 0 : 1), T(0.45, -0.25, 0.3, 1, 0.2, 0), dark); b.add(sphere(0.55, few ? 0 : 1), T(-0.5, 0.2, -0.15, 0.4, 2, 0), stone);
  for (const [x, y, z, a] of [[0.1, 0.5, 0.5, 0.5], [-0.4, 0.05, 0.62, 1.4], [0.55, 0.2, 0.25, 0.2]]) b.add(chamferBox(0.4, 0.08, 0.12, 0.02), T(x, y, z, 0.4, a, a), glow);
});
/** a mine: an iron shell with stubs all round, half buried in the earth it threw up, and a small heart that shines */
export const mineGeo = (few = false) => build(96, (b) => {
  if (few) { b.add(cone(1.05, 0.34, 5), T(0, 0.12, 0, 0, 0.3), { c: 0x4a3524, r: 1, j: 0.3 }); b.add(cone(0.68, 1, 6), T(0, 0.45, 0), shell); b.add(octa(0.2), T(0, 0.72, 0), glow); return; }
  const n = 10; b.add(cone(1.05, 0.34, 9), T(0, 0.12, 0, 0, 0.3), { c: 0x4a3524, r: 1, j: 0.3 }); b.add(cyl(0.3, 0.6, 0.34, n), T(0, 0.38, 0), shell); b.add(cyl(0.2, 0.3, 0.1, n), T(0, 0.6, 0), shell);
  b.add(octa(0.17), T(0, 0.68, 0), glow); for (let k = 0; k < 5; k++) { const a = k * 1.257; b.add(cyl(0.05, 0.08, 0.2, 5), T(Math.sin(a) * 0.5, 0.5, Math.cos(a) * 0.5, Math.cos(a) * 0.9, 0, -Math.sin(a) * 0.9), iron); }
});
/** a splinter of one element, a metre long along z */
export const splinterGeo = () => build(95, (b) => { b.add(octa(0.5), T(0, 0, 0, 0, 0, 0, 0.36, 0.36, 1), { ...glow, c: 0x404040 }); });

interface Slab { x: number; y: number; z: number; yaw: number; size: number; at: number; stay: number; el: ElementId }
interface Rock { x: number; y: number; z: number; at: number; stay: number; r: number; el: ElementId }
const MOST = { mine: 260, flag: 40, slab: 190, keg: 80, rock: 90, splinter: 420 };
type Part = keyof typeof MOST;
/** how far up a slab stands, 0..1: it shoots out, stands and sinks back */
export const standing = (age: number, stay: number) => (age <= 0 ? 0 : age < 0.13 ? 1.12 * (age / 0.13) : age < stay ? 1 + 0.12 * Math.exp(-(age - 0.13) * 14) : Math.max(0, 1 - (age - stay) / 0.7));

const VERTS = 30000; // of all pieces together
interface Shape { pos: Float32Array; nor: Float32Array; col: Float32Array; mat: Float32Array; n: number }
const shape = (g: THREE.BufferGeometry): Shape => { const a = (k: string) => g.attributes[k].array as Float32Array, o = { pos: a('position'), nor: a('normal'), col: a('color'), mat: a('mat'), n: g.attributes.position.count }; g.dispose(); return o; };

let made: Record<Part, Shape>[] | null = null;
/** the twelve shapes, one at a time, so that the first mine of a battle does not build them all in its frame */
export function* shapesJob(): Generator<unknown, void> {
  if (made) return;
  const out: Record<Part, Shape>[] = [];
  for (const f of [false, true]) { const o = {} as Record<Part, Shape>; for (const [k, g] of [['mine', mineGeo], ['flag', flagGeo], ['slab', slabGeo], ['keg', kegGeo], ['rock', rockGeo3], ['splinter', splinterGeo]] as const) { o[k] = shape(g(f)); yield; } out.push(o); }
  made ??= out;
}
const ready = (): Record<Part, Shape>[] => { if (!made) for (const _ of shapesJob()); return made!; };

export class PathParts {
  readonly group = new THREE.Group();
  readonly mesh: THREE.Mesh;
  /** how many of each are drawn now */
  readonly n: Record<Part, number> = { mine: 0, flag: 0, slab: 0, keg: 0, rock: 0, splinter: 0 };
  private shapes: Record<Part, Shape>[] | null = null; private at = 0; private few = 0;
  private pos = new Float32Array(VERTS * 3); private nor = new Float32Array(VERTS * 3); private col = new Float32Array(VERTS * 3); private loc = new Float32Array(VERTS * 3); private mat = new Float32Array(VERTS * 4); private tint = new Float32Array(VERTS * 4);
  private slabs: Slab[] = []; private rocks: Rock[] = [];
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(); private p = new THREE.Vector3(); private s = new THREE.Vector3(); private c = new THREE.Color();
  constructor() {
    const g = new THREE.BufferGeometry(); for (const [k, a, w] of [['position', this.pos, 3], ['normal', this.nor, 3], ['color', this.col, 3], ['loc', this.loc, 3], ['mat', this.mat, 4], ['pTint', this.tint, 4]] as const) g.setAttribute(k, new THREE.BufferAttribute(a, w));
    g.setDrawRange(0, 0); this.mesh = new THREE.Mesh(g, partMaterial('pTint', 'loc')); this.mesh.name = 'fx-path-parts'; this.mesh.visible = false; this.mesh.frustumCulled = false; this.mesh.castShadow = this.mesh.receiveShadow = true; this.group.add(this.mesh);
  }
  private put(k: Part, x: number, y: number, z: number, rx: number, ry: number, rz: number, sx: number, sy: number, sz: number, el: ElementId | number, bright: number) {
    if (this.n[k] >= MOST[k] || !seen(x, y, z, Math.max(sx, sy) * 1.3 + 2)) return; // 2 m more: its shadow
    const all = (this.shapes ??= ready()), g = all[this.at > VERTS / 2 ? 1 : this.few][k], o = this.at * 3; if (this.at + g.n > VERTS) return;
    this.n[k]++; const E = this.m.compose(this.p.set(x, y, z), this.q.setFromEuler(this.e.set(rx, ry, rz, 'YXZ')), this.s.set(sx, sy, sz)).elements, P = this.pos, N = this.nor, ix = 1 / (sx * sx), iy = 1 / (sy * sy), iz = 1 / (sz * sz);
    for (let i = 0; i < g.n * 3; i += 3) {
      const a = g.pos[i], b = g.pos[i + 1], c = g.pos[i + 2], u = g.nor[i] * ix, v = g.nor[i + 1] * iy, w = g.nor[i + 2] * iz, X = E[0] * u + E[4] * v + E[8] * w, Y = E[1] * u + E[5] * v + E[9] * w, Z = E[2] * u + E[6] * v + E[10] * w, l = 1 / (Math.sqrt(X * X + Y * Y + Z * Z) || 1);
      P[o + i] = E[0] * a + E[4] * b + E[8] * c + x; P[o + i + 1] = E[1] * a + E[5] * b + E[9] * c + y; P[o + i + 2] = E[2] * a + E[6] * b + E[10] * c + z; N[o + i] = X * l; N[o + i + 1] = Y * l; N[o + i + 2] = Z * l;
    }
    this.col.set(g.col, o); this.loc.set(g.pos, o); this.mat.set(g.mat, this.at * 4);
    this.c.setHex(typeof el === 'number' ? el : ELEMENTS[el].color); const T = this.tint, { r, g: G, b: B } = this.c; for (let i = this.at * 4, z1 = i + g.n * 4; i < z1; i += 4) { T[i] = r; T[i + 1] = G; T[i + 2] = B; T[i + 3] = bright; }
    this.at += g.n;
  }
  /** one pennant for a patch of three to eight mines; it stands until the last of them is gone */
  private flags: { x: number; y: number; z: number; id: number; n: number; up: boolean }[] = []; private fly = { x: 0, y: 0, z: 0 };
  private stake(p: Projectile) {
    let best: (typeof this.flags)[0] | undefined, near = 16; for (const f of this.flags) { const d = (f.x - p.x) ** 2 + (f.z - p.z) ** 2; if (f.id === p.towerId && f.n < 8 && d < near) { near = d; best = f; } }
    if (best) best.n++; else this.flags.push({ x: p.x + 0.9, y: p.y, z: p.z, id: p.towerId, n: 1, up: false });
  }
  private slab(s: Slab) { if (this.slabs.length >= 180) this.slabs.shift(); this.slabs.push(s); }

  /** `land(x, z, y)`: the ground there, near that height, or null where there is none */
  on(e: FxEvent, time: number, land: (x: number, z: number, y: number, by?: number) => number | null, tower: (id: number) => Tower | undefined) {
    if (e.t === 'quake' && 'towerId' in e) { // Heartquake: rock breaks out of all level ground in reach, high or low, from the tower outwards
      for (let k = 9; k < 130; k++) { const f = Math.sqrt(k / 130), r = e.radius * f, a = k * 2.4, x = e.x + Math.sin(a) * r, z = e.z + Math.cos(a) * r, y = land(x, z, e.y, 15); if (y === null) continue;
        const near = (q: number, w: number) => Math.abs((land(x + q, z + w, e.y, 15) ?? 99) - y) < 0.9;
        if (near(1, 0) && near(-1, 0) && near(0, 1) && near(0, -1)) this.slab({ x, y, z, yaw: a, size: 2 + 0.7 * f + 0.8 * ((k * 7) % 5) / 5, at: time + 0.05 + 0.36 * f, stay: 0.95, el: e.element }); }
    } else if (e.t === 'rock') { this.rocks.push({ x: e.x, y: e.y, z: e.z, at: time, stay: e.stay, r: e.radius, el: e.element }); if (this.rocks.length > 12) this.rocks.shift(); }
    else if (e.t === 'meteorWarn' && !e.toll && e.towerId !== undefined) { // Extinction: every strike on the same place breaks a wider crown out of the ground
      const t = tower(e.towerId); if (!t?.stats.path.again || e.radius < 1) return; const n = t.anvil?.n ?? 1, many = 5 + 3 * n, r = e.radius * (0.5 + 0.12 * n);
      for (let k = 0; k < many; k++) { const a = ((k + n * 0.4) / many) * 6.283, x = e.x + Math.sin(a) * r, z = e.z + Math.cos(a) * r, y = land(x, z, e.y); if (y !== null) this.slab({ x, y, z, yaw: a, size: 0.9 + 0.55 * n, at: time + e.delay + 0.02, stay: 2.4, el: e.element }); }
    }
  }

  frame(o: { projectiles: readonly Projectile[]; towers?: readonly Tower[]; stones?: readonly Stone[] }, time: number, ground: (x: number, z: number) => number, spark?: (x: number, y: number, z: number, size: number) => void, lump?: PathFx['lump']) {
    for (const k of Object.keys(MOST) as Part[]) this.n[k] = 0;
    this.at = 0; this.few = far() > 0.4 ? 1 : 0;
    const by = new Map<number, Tower>(); let shots = false;
    for (const t of o.towers ?? []) {
      const P = t.stats.path; if (!P || t.wrecked) continue;
      if (P.field || P.keg) by.set(t.id, t); if (P.white) shots = true;
      if (P.quake) { // a slab for every pulse since the last quake circles the Obelisk; at the fifth they all come down
        const n = t.disabled > 0 ? 0 : t.shotCounter % QUAKE.every;
        for (let k = 0; k < n; k++) { const a = time * 0.7 + (k / (QUAKE.every - 1)) * 6.283; this.put('slab', t.x + Math.sin(a) * 3.1, t.y + 2.2 + 0.9 * n + 0.25 * Math.sin(time * 2 + k), t.z + Math.cos(a) * 3.1, 0.15, a, 0.1, 1.7, 1.9, 1.7, t.recipe.element, 1.4); }
      }
      if (P.white) { // a crystal for each element that feeds it
        let all = 0; for (const u of o.towers ?? []) if (u.link === t.id && u.id !== t.id) for (const el of [u.recipe.element, u.recipe.element2]) if (el) all |= bit(el);
        const L = ELEMENTS_IN(all); L.forEach((el, k) => { const a = time * 0.8 + (k / L.length) * 6.283; this.put('splinter', t.x + Math.sin(a) * 2.6, t.y + 6.2 + 0.2 * Math.sin(time * 2.4 + k), t.z + Math.cos(a) * 2.6, Math.PI / 2, a, 0, 1.5, 1.5, 1.6, el, 1.5); });
      }
    }
    for (const f of this.flags) f.n = 0;
    for (const p of o.projectiles) {
      if (!p.active) continue;
      if (p.kind === 'mine') { const run = (p as { hunt?: number }).hunt !== undefined || p.vy !== 0, q = p.age * 9, blink = Math.sin(time * 6.5 + p.x * 9 + p.z * 5) > 0.2 ? 2 : 0.5;
        if (p.sx !== undefined && p.age < MINE_FLIGHT) { const a = mineArc({ x: p.sx, y: p.sy!, z: p.sz! }, p, p.age / MINE_FLIGHT, this.fly); this.put('mine', a.x, a.y - 0.3, a.z, q, 0, q * 0.7, 0.7, 0.8, 0.7, p.element, 2); continue; }
        this.put('mine', p.x, p.y - 0.12, p.z, 0, p.x * 7, 0, 0.95, 1, 0.95, p.element, blink); if (!run && by.get(p.towerId)?.stats.path.field) this.stake(p); }
      else if (p.kind === 'familiar') { if (!by.get(p.towerId)?.stats.path.keg) continue;
        const S = Math.max(0.9, p.size * 2.4), yaw = Math.atan2(p.vx, p.vz); this.put('keg', p.x, ground(p.x, p.z) + 1.3 * S, p.z, 0, yaw, 0, S * 2, S * 2, S * 1.9, 0xffa030, 3 + 1.6 * Math.sin(time * 31 + p.x)); spark?.(p.x, ground(p.x, p.z) + 2.4 * S, p.z, S * (1.5 + 0.5 * Math.sin(time * 31 + p.x))); }
      else if (shots && p.all) { const L = ELEMENTS_IN(p.all), v = Math.hypot(p.vx, p.vy, p.vz) || 1, ux = p.vx / v, uz = p.vz / v, yaw = Math.atan2(p.vx, p.vz), pitch = -Math.asin(p.vy / v), r = 0.55 + p.size * 0.5;
        for (let k = 0; k < L.length; k++) { const a = p.age * 13 + (k / L.length) * 6.283, c = Math.cos(a) * r, s = Math.sin(a) * r; this.put('splinter', p.x + uz * c, p.y + s, p.z - ux * c, pitch, yaw, 0, 0.55, 0.55, 1.25, L[k], 1.6); } }
    }
    this.flags = this.flags.filter((f) => f.n > 0); for (const f of this.flags) if (f.up ||= f.n > 2) this.put('flag', f.x, f.y - 0.3, f.z, 0.06, 0.25 * Math.sin(time * 3 + f.x), 0.05, 1.5, 1.35, 1.5, 0xff3a18, 0.7);
    for (const s of o.stones ?? []) if (s.slide && s.state === 1 && s.wait <= 0) for (let k = 0; k < 9; k++) { // the slope comes along: rubble that tumbles before each boulder, never off the edge of a bridge
      const h = (n: number) => { const f = Math.sin(n * 91.7 + s.id * 37.3 + k * 17.1) * 4375.5; return f - Math.floor(f); }, fx = Math.sin(s.yaw), fz = Math.cos(s.yaw), a = (0.9 + 2.2 * h(1)) * s.r, b = (h(2) - 0.5) * s.r * 2.8, r = 0.55 + 0.6 * h(3), hop = Math.abs(Math.sin(time * (3 + 3 * h(4)) + k)) * 1.3;
      const x = s.x + fx * a + fz * b, z = s.z + fz * a - fx * b; if (Math.abs(ground(x, z) - s.y + s.r) < 1.6) lump?.(x, s.y - s.r + r * 0.8 + hop, z, r, r, r, s.yaw + h(5) * 6, 0.27, 0.22, 0.17, s.went / r / 2);
    }
    for (const r of this.rocks) { // Standing Stone: taller than whoever stands before it, sinking when its time is up
      const age = time - r.at, up = age < 0 ? 0 : standing(age + 0.13, r.stay); if (up > 0) this.put('rock', r.x, r.y + (up - 1) * 3.6 + 1.35, r.z, 0.2, r.x, 0.15, r.r * 0.95, 2.6, r.r * 0.8, r.el, 1.5 * Math.min(1, (r.stay + 0.6 - age) * 0.7));
    }
    this.rocks = this.rocks.filter((r) => time >= r.at - 0.1 && time - r.at < r.stay + 0.8);
    for (const s of this.slabs) { const up = standing(time - s.at, s.stay); if (up > 0) this.put('slab', s.x, s.y - s.size * (1 - up), s.z, 0.28, s.yaw, 0.5 * Math.sin(s.x * 7 + s.z * 3), s.size * (0.75 + 0.35 * Math.sin(s.z * 5)), s.size * (0.4 + 0.75 * up), s.size, s.el, 2.6 * Math.exp(-Math.max(0, time - s.at) * 1.1) + 0.2); }
    this.slabs = this.slabs.filter((s) => time > s.at - 4 && time - s.at < s.stay + 0.8);
    const g = this.mesh.geometry; g.setDrawRange(0, this.at); this.mesh.visible = this.at > 0;
    if (this.at) for (const k in g.attributes) { const a = g.attributes[k] as THREE.BufferAttribute; a.clearUpdateRanges(); a.addUpdateRange(0, this.at * a.itemSize); a.needsUpdate = true; }
  }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
const BITS = new Map<ElementId, number>(); const bit = (el: ElementId) => { let b = BITS.get(el); if (b === undefined) { for (b = 1; ELEMENTS_IN(b)[0] !== el; b <<= 1); BITS.set(el, b); } return b; };
