// One big thing to know each map by (MapData.landmarks), and the walls of the town (MapData.walls). Readable from the farthest zoom: few, large, simple shapes.
// Where it can, a landmark stands in the gorge: always in the middle of the picture, and it takes no ground from the towers.
import * as THREE from 'three/webgpu';
import { canBuild, GORGE, LAYOUTS, WATCH, type Landmark, type MapData } from '../../sim/map';
import { mulberry32 } from '../../sim/rng';
import type { BiomeStyle } from './biomes';
import { GeoBuilder, hex, mixRGB, scaleRGB, trs, type RGB } from './geo';
import type { Layout } from './layout';
import { foliageMaterial, LeafBuilder } from './foliage';
import { SeeThrough } from './seeThrough';
import { carvedLook, carving, decodeCarving, FACE, landmarkMaterial, MASONRY, type Carving } from './carved';
import { FarShapes } from '../far';

type V = [number, number, number];
const v3 = (a: V) => new THREE.Vector3(...a);
interface Look { S: BiomeStyle; stone: RGB; wood: RGB; iron: RGB; bone: RGB; roof: RGB; cloth: RGB; leaves: LeafBuilder; rnd: () => number; ground: (x: number, z: number) => number }

/** a beam from a to b, w and d: half its width and depth */
function beam(gb: GeoBuilder, base: THREE.Matrix4, a: V, b: V, w: number, d = w, bevel = 0.04): void {
  const A = v3(a), B = v3(b), dir = B.clone().sub(A), len = dir.length(), m = new THREE.Matrix4().compose(A.add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()), new THREE.Vector3(1, 1, 1));
  gb.setMatrix(base.clone().multiply(m)); gb.box(w, len / 2, d, bevel, 0.01);
}
const put = (gb: GeoBuilder, base: THREE.Matrix4, ...a: Parameters<typeof trs>) => gb.setMatrix(base.clone().multiply(trs(...a)));

/** what the next parts are made of (carved.ts, aKind): the builder's sway channel carries it */
const kind = (gb: GeoBuilder, k: number) => { gb.swayBase = k; };
const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** four corners in any order round, turned so that they face along (nx, ny, nz) */
function face(gb: GeoBuilder, a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, nx: number, ny: number, nz: number): void {
  const n = b.clone().sub(a).cross(c.clone().sub(a)); if (n.lengthSq() < 1e-8) n.copy(c.clone().sub(a).cross(d.clone().sub(a)));
  if (n.x * nx + n.y * ny + n.z * nz >= 0) gb.quad(a, b, c, d); else gb.quad(d, c, b, a);
}
const ROW = 0.95;
/** a number for a place, the same every time */
const pick = (a: number, b: number) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
/** how high a ruined wall still stands at `s` metres along: whole, a few courses gone, or a gap; always whole courses */
function ruin(full: number, s: number, seed: number, worn: number): number {
  const slow = Math.sin(s * 0.21 + seed) * 0.5 + Math.sin(s * 0.083 + seed * 2.3) * 0.5, lost = Math.max(0, slow + worn - 0.55) * 9 + (pick(Math.floor(s / 1.3), seed) < 0.3 + worn * 0.4 ? 1 : 0);
  return Math.max(0.6, full - Math.round(lost) * ROW);
}
interface Arch { x: number; half: number; y: number; h: number }
/** a wall of masonry along x, from z = 0 back to -thick: ragged on top, round arches through it, merlons where it is whole */
function curtain(gb: GeoBuilder, K: Look, M: THREE.Matrix4, x0: number, x1: number, thick: number, top: (x: number) => number, bot: (x: number) => number, arches: Arch[] = [], whole = 1e9, tone = 1): void {
  gb.setMatrix(M); gb.color = scaleRGB(K.stone, tone); kind(gb, MASONRY);
  const step = arches.length ? 0.42 : 1.3, n = Math.max(1, Math.round((x1 - x0) / step)), under = (x: number) => { for (const a of arches) { const u = Math.abs(x - a.x) / a.half; if (u < 1) return a.y + a.h - a.half + a.half * Math.sqrt(1 - u * u); } return null; };
  let last = -1e9;
  for (let i = 0; i <= n; i++) {
    const a = x0 + ((x1 - x0) * i) / n, b = x0 + ((x1 - x0) * (i + 1)) / n, m = (a + b) / 2, t = i < n ? top(m) : -1e9, prev = last; last = t;
    const lo = Math.min(bot(a), bot(b)) - 0.5; if (i > 0 && t < prev) face(gb, V3(a, Math.max(t, lo), 0), V3(a, prev, 0), V3(a, prev, -thick), V3(a, Math.max(t, lo), -thick), 1, 0, 0); else if (t > prev) face(gb, V3(a, Math.max(prev, lo), 0), V3(a, t, 0), V3(a, t, -thick), V3(a, Math.max(prev, lo), -thick), -1, 0, 0);
    if (i === n) break;
    const u = under(m), ya = u === null ? bot(a) - 0.5 : under(a) ?? u, yb = u === null ? bot(b) - 0.5 : under(b) ?? u;
    face(gb, V3(a, ya, 0), V3(b, yb, 0), V3(b, t, 0), V3(a, t, 0), 0, 0, 1); face(gb, V3(a, ya, -thick), V3(b, yb, -thick), V3(b, t, -thick), V3(a, t, -thick), 0, 0, -1); face(gb, V3(a, t, 0), V3(b, t, 0), V3(b, t, -thick), V3(a, t, -thick), 0, 1, 0);
    if (u !== null) face(gb, V3(a, ya, 0), V3(b, yb, 0), V3(b, yb, -thick), V3(a, ya, -thick), 0, -1, 0);
    if (t >= whole - 0.01 && (arches.length ? i % 4 < 2 : i % 2 === 0)) { const w = arches.length ? step : step * 0.42; if (!arches.length || i % 4 === 0) { gb.color = scaleRGB(K.stone, tone * (0.92 + K.rnd() * 0.2)); gb.setMatrix(M.clone().multiply(trs(arches.length ? b : m, t + 0.5, -0.3))); gb.box(w, 0.52, 0.32, 0.06, 0.05, K.rnd); gb.setMatrix(M); gb.color = scaleRGB(K.stone, tone); } }
  }
  for (const a of arches) for (const s of [-1, 1]) face(gb, V3(a.x + s * a.half, a.y - 1, 0), V3(a.x + s * a.half, a.y + a.h - a.half, 0), V3(a.x + s * a.half, a.y + a.h - a.half, -thick), V3(a.x + s * a.half, a.y - 1, -thick), -s, 0, 0);
  kind(gb, 0);
  for (const a of arches) for (let k = 0; k <= 8; k++) { const q = (k / 8) * Math.PI, r = a.half + 0.16; gb.color = scaleRGB(K.stone, tone * (k === 4 ? 1.25 : 0.95 + K.rnd() * 0.25)); put(gb, M, a.x + Math.cos(q) * r, a.y + a.h - a.half + Math.sin(q) * r, 0.02, 0, 0, q); gb.box(0.26, 0.24, 0.16, 0.04, 0.02, K.rnd); }
}
/** a round tower: foot, shaft, a ring of corbels and merlons where it is whole; `broken` bites one side of it away */
function drum(gb: GeoBuilder, K: Look, M: THREE.Matrix4, x: number, z: number, r: number, y0: number, h: number, broken: number, roof: number, turn = 0): void {
  const n = 14, B = M.clone().multiply(trs(x, 0, z, 0, turn, 0)), at = (k: number, q: number, y: number) => V3(Math.cos((k / n) * Math.PI * 2) * q, y, Math.sin((k / n) * Math.PI * 2) * q);
  const top = (k: number) => { const c = Math.max(0, Math.cos(((k + 0.5) / n) * Math.PI * 2 - 1.1)); return h - Math.round((broken * c ** 1.5 * 6 + (broken > 0 ? pick(k, x + z) : 0)) / 1) * ROW * (broken > 0 ? 1 : 0); };
  gb.setMatrix(B); kind(gb, MASONRY); const ri = r - 0.75;
  for (let k = 0; k < n; k++) {
    const t = top(k), p = top((k + n - 1) % n), nx = Math.cos(((k + 0.5) / n) * Math.PI * 2), nz = Math.sin(((k + 0.5) / n) * Math.PI * 2);
    gb.color = K.stone; face(gb, at(k, r + 0.45, y0), at(k + 1, r + 0.45, y0), at(k + 1, r, y0 + 5), at(k, r, y0 + 5), nx, 0, nz); face(gb, at(k, r, y0 + 5), at(k + 1, r, y0 + 5), at(k + 1, r, t), at(k, r, t), nx, 0, nz);
    gb.color = scaleRGB(K.stone, 0.42); face(gb, at(k, ri, h - 7), at(k + 1, ri, h - 7), at(k + 1, ri, t), at(k, ri, t), -nx, 0, -nz);
    gb.color = K.stone; face(gb, at(k, r, t), at(k + 1, r, t), at(k + 1, ri, t), at(k, ri, t), 0, 1, 0);
    if (Math.abs(t - p) > 0.01) { const s = t > p ? 1 : -1, a = (k / n) * Math.PI * 2; face(gb, at(k, r, Math.min(t, p)), at(k, r, Math.max(t, p)), at(k, ri, Math.max(t, p)), at(k, ri, Math.min(t, p)), Math.sin(a) * s, 0, -Math.cos(a) * s); }
  }
  gb.color = scaleRGB(K.stone, 0.3); for (let k = 0; k < n; k++) gb.tri(V3(0, h - 5.5, 0), at(k + 1, ri, h - 5.5), at(k, ri, h - 5.5)); // rubble floor inside
  kind(gb, 0);
  for (let k = 0; k < n; k++) if (top(k) >= h - 0.01) { const a = ((k + 0.5) / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); gb.color = scaleRGB(K.stone, 0.8 + K.rnd() * 0.2); put(gb, B, c * (r + 0.16), h - 0.35, s * (r + 0.16), 0, -a, 0); gb.box(0.32, 0.32, r * 0.23, 0.08, 0.02, K.rnd); if (!roof && k % 2) { gb.color = scaleRGB(K.stone, 0.95 + K.rnd() * 0.2); put(gb, B, c * (r - 0.1), h + 0.45, s * (r - 0.1), 0, -a, 0); gb.box(0.36, 0.55, r * 0.21, 0.07, 0.05, K.rnd); } }
  for (const a of [0.9, 2.2]) { if (top(Math.floor((a / (Math.PI * 2)) * n)) < h - 2.6) continue; gb.color = [0.02, 0.018, 0.016]; put(gb, B, Math.cos(a) * r, h - 3.4, Math.sin(a) * r, 0, -a, 0); gb.box(0.06, 0.65, 0.14, 0.02, 0); } // arrow slits
  if (roof) spire(gb, K, B, r + 0.45, h + 0.05, roof, n, 0.3 + K.rnd() * 0.25);
}
/** slates in rings over rafters, some of it fallen in */
function spire(gb: GeoBuilder, K: Look, B: THREE.Matrix4, r: number, y: number, h: number, n: number, gone: number): void {
  const rows = 6, hole = Math.floor(gone * n), at = (k: number, t: number, o = 0) => { const a = (k / n) * Math.PI * 2, q = r * (1 - t) ** 1.12 + o; return V3(Math.cos(a) * q, y + t * h, Math.sin(a) * q); };
  gb.setMatrix(B);
  for (let i = 0; i < rows; i++) for (let k = 0; k < n; k++) {
    const miss = k >= 2 && k < 2 + hole - Math.floor(i * 0.6) && !(i === 0 && k % 3 === 0); if (miss || pick(k * 3 + i, r + h) < 0.05) continue;
    const a = ((k + 0.5) / n) * Math.PI * 2, tone = 0.72 + pick(k + i * 7, 5) * 0.55; gb.color = scaleRGB(mixRGB(K.roof, K.stone, pick(i, k) * 0.25), tone); const t0 = i / rows, t1 = (i + 1) / rows;
    face(gb, at(k, t0, 0.1), at(k + 1, t0, 0.1), at(k + 1, t1), at(k, t1), Math.cos(a), 0.4, Math.sin(a)); gb.color = scaleRGB(K.roof, 0.25); face(gb, at(k, t0, -0.05), at(k + 1, t0, -0.05), at(k + 1, t1, -0.1), at(k, t1, -0.1), -Math.cos(a), -0.4, -Math.sin(a));
  }
  gb.color = scaleRGB(K.wood, 0.6); for (let k = 2; k <= 2 + hole; k++) { const a = at(k, 0), b = at(k, 0.94 - (k % 3) * 0.16); beam(gb, B, [a.x, a.y, a.z], [b.x, b.y, b.z], 0.1, 0.13, 0); }
}
/** a torch in an iron bracket */
function torch(gb: GeoBuilder, K: Look, M: THREE.Matrix4, x: number, y: number, z: number, s = 1): void {
  gb.color = K.iron; put(gb, M, x, y, z, 0.35, 0, 0); gb.box(0.07 * s, 0.5 * s, 0.07 * s, 0, 0); gb.color = [0.3, 0.15, 0.05]; gb.emissive = [1.5, 0.42, 0.05]; put(gb, M, x, y + 0.72 * s, z + 0.16 * s, 0, 0.4, 0); gb.lathe([[0.16 * s, 0], [0.24 * s, 0.22 * s], [0, 0.85 * s]], 6); gb.emissive = [0, 0, 0];
}
/** cloth that hangs from y down, torn at the hem */
function banner(gb: GeoBuilder, K: Look, M: THREE.Matrix4, x: number, y: number, z: number, w: number, h: number): void {
  gb.setMatrix(M); const n = 5; for (let k = 0; k < n; k++) for (let r = 0; r < 4; r++) { const X = (q: number) => x + (q / n - 0.5) * w, Y = (q: number, e: number) => y - h * (q / 4) * (q === 4 ? 0.8 + pick(e, x) * 0.3 : 1), Z = (q: number, e: number) => z + 0.14 * Math.sin(e * 1.9 + q * 0.6) * (q / 4); const gold = (k === 2 && (r === 1 || r === 2)) || r === 0; gb.color = scaleRGB(gold ? mixRGB(K.cloth, [0.75, 0.5, 0.18], 0.7) : K.cloth, 0.8 + 0.3 * pick(k, r)); const a = V3(X(k), Y(r, k), Z(r, k)), b = V3(X(k + 1), Y(r, k + 1), Z(r, k + 1)), c = V3(X(k + 1), Y(r + 1, k + 1), Z(r + 1, k + 1)), d = V3(X(k), Y(r + 1, k), Z(r + 1, k)); face(gb, a, b, c, d, 0, 0, 1); }
  gb.color = K.wood; beam(gb, M, [x - w * 0.62, y + 0.05, z], [x + w * 0.62, y + 0.05, z], 0.08, 0.08, 0);
}
const rubble = (gb: GeoBuilder, K: Look, at: (x: number, z: number) => number, x: number, z: number, r: number, n: number, big = 1) => { for (let k = 0; k < n; k++) { const a = K.rnd() * 6.28, q = Math.sqrt(K.rnd()) * r, s = (0.25 + K.rnd() ** 2 * 0.65) * big, X = x + Math.cos(a) * q, Z = z + Math.sin(a) * q; gb.color = scaleRGB(K.stone, 0.75 + K.rnd() * 0.35); gb.setMatrix(trs(X, at(X, Z) + s * 0.35, Z, K.rnd(), K.rnd() * 6, K.rnd() * 0.8)); gb.box(s, s * 0.7, s * 0.8, 0.08, 0.06, K.rnd); } };

/** a town wall along the ground: whole here, down to its last courses there, towers of different heights where it turns */
function wallRun(gb: GeoBuilder, K: Look, L: Layout, w: [number, number][], h: number, map: MapData): void {
  let s = 0; const I = new THREE.Matrix4(), hAt = (x: number, z: number) => L.hAt(x, z);
  for (let i = 1; i < w.length; i++) {
    const [ax, az] = w[i - 1], [bx, bz] = w[i], len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len, P = Math.ceil(len / 6.5);
    for (let k = 0; k < P; k++) { // pieces of 6 m: each stands level on its stretch of ground
      const a = (k / P) * len, b = ((k + 1) / P) * len, mx = ax + ux * (a + b) / 2, mz = az + uz * (a + b) / 2; if (L.roadDistAt(mx, mz) < 6.4) continue;
      const g = hAt(mx, mz), M = trs(ax + ux * a, 0, az + uz * a, 0, -Math.atan2(uz, ux), 0), off = s + a, base = Math.round(g / ROW) * ROW;
      curtain(gb, K, M, 0, b - a + 0.05, 1.5, (x) => base + ruin(h, off + x, map.seed, 0.32), (x) => Math.min(hAt(ax + ux * (a + x), az + uz * (a + x)), g) - 0.8, [], base + h);
      if (ruin(h, off + 3, map.seed, 0.32) < h - 2) rubble(gb, K, hAt, mx - uz * 1.6, mz + ux * 1.6, 2.6, 6);
    }
    s += len;
  }
  for (const [i, [x, z]] of w.entries()) { if (!i || L.roadDistAt(x, z) < 6.6) continue; const q = pick(x, z); if (q < 0.25) { rubble(gb, K, hAt, x, z, 3, 12); continue; } drum(gb, K, I.clone().makeTranslation(x, hAt(x, z), z), 0, 0, 1.9 + q * 0.6, -3, h + 0.5 + q * 3.2, q > 0.72 ? 0 : 0.5 + q * 0.6, q > 0.72 ? 3.6 : 0, q * 6); }
}

const SHAPES: Record<Landmark['kind'], (gb: GeoBuilder, K: Look, M: THREE.Matrix4) => void> = {
  /** the gatehouse between the two ways, 16 m wide: two gates with their portcullises down, one tower whole, the other shot to pieces, the keep behind half without a roof. Its middle stands 9 m over the fork */
  gatehouse(gb, K, M) {
    const W = 5.4, F = M.clone().multiply(trs(0, 0, 3.1)), arches: Arch[] = [-1, 1].map((s) => ({ x: s * 2.35, half: 1.35, y: -4.6, h: 4.4 }));
    curtain(gb, K, F, -W, W, 1.6, (x) => 3.8 - (x > 3.4 ? Math.round((x - 3) * 1.1) * ROW : 0), () => -9, arches, 3.8);
    for (const a of arches) { kind(gb, 0); // iron bars, points below, one of them stuck half way up
      const up = a.x < 0 ? 0.2 : 1.3; for (let k = -3; k <= 3; k++) { gb.color = K.iron; const x = a.x + k * 0.36, y1 = a.y + a.h - a.half + Math.sqrt(Math.max(0, a.half ** 2 - (k * 0.36) ** 2)); put(gb, F, x, (a.y + up + y1) / 2, -0.75); gb.box(0.075, (y1 - a.y - up) / 2, 0.075, 0, 0); put(gb, F, x, a.y + up, -0.75, Math.PI, 0, 0); gb.lathe([[0.12, 0], [0, 0.35]], 4, undefined, true); }
      for (let y = a.y + up + 0.5; y < a.y + a.h - 0.5; y += 0.7) { gb.color = scaleRGB(K.iron, 1.2); put(gb, F, a.x, y, -0.7); gb.box(Math.min(a.half, Math.sqrt(Math.max(0.1, a.half ** 2 - Math.max(0, y - a.y - a.h + a.half) ** 2))), 0.07, 0.07, 0, 0); }
      gb.color = [0.012, 0.011, 0.01]; put(gb, F, a.x, a.y + a.h / 2, -1.5); gb.box(a.half + 0.1, a.h / 2 + 0.6, 0.05, 0, 0);
      put(gb, F, a.x, a.y - 0.6, 0.5); gb.color = scaleRGB(K.stone, 0.8); gb.box(1.9, 0.6, 1.1, 0.1, 0.05, K.rnd); }
    const back = (x0: number, z0: number, x1: number, z1: number, top: number) => { const l = Math.hypot(x1 - x0, z1 - z0); curtain(gb, K, M.clone().multiply(trs(x0, 0, z0, 0, -Math.atan2(z1 - z0, x1 - x0), 0)), 0, l, 1.3, (x) => ruin(top, x, x0 * 3 + z0, 0.25), () => -5, [], top); };
    back(W, 2.2, W, -4.6, 2.6); back(-W, -4.6, -W, 2.2, 3.2); back(W, -4.6, -W, -4.6, 2.4);
    kind(gb, 0); gb.color = scaleRGB(K.stone, 0.38); put(gb, M, 0, 1.0, -0.8); gb.box(W - 0.6, 0.2, 3.4, 0, 0);
    drum(gb, K, M, -6.2, 2.3, 2.15, -9.5, 7.6, 0, 5.2, 2.2); drum(gb, K, M, 6.2, 2.3, 2.15, -9.5, 6.2, 0.85, 0, -0.2);
    // the keep behind
    const Q = M.clone().multiply(trs(0.6, 0, -1.6)), k = 2.7, side = (a: number, top: (x: number) => number) => curtain(gb, K, Q.clone().multiply(trs(0, 0, 0, 0, a, 0)).multiply(trs(0, 0, k)), -k, k, 0.9, top, () => 0, [], 9.5, 1.05);
    side(0, () => 9.5); side(-Math.PI / 2, () => 9.5); side(Math.PI, (x) => 9.5 - Math.round(Math.max(0, x + 1) * 1.1) * ROW); side(Math.PI / 2, (x) => 9.5 - Math.round(Math.max(0, 1 - x) * 0.9) * ROW);
    kind(gb, 0); for (const [x, y, lit] of [[-1.5, 8.1, 0], [-0.2, 6.9, 1], [1.6, 5.4, 0]]) { gb.color = scaleRGB(K.stone, 1.15); put(gb, Q, x, y - 0.75, k + 0.05); gb.box(0.34, 0.1, 0.14, 0.03, 0); gb.color = lit ? [0.3, 0.14, 0.04] : [0.02, 0.018, 0.016]; gb.emissive = lit ? [0.9, 0.34, 0.06] : [0, 0, 0]; put(gb, Q, x, y, k + 0.02); gb.box(0.17, 0.62, 0.06, 0, 0); gb.emissive = [0, 0, 0]; }
    spire(gb, K, Q.clone().multiply(trs(0, 0, 0, 0, 0.3, 0)), k * 1.28, 9.7, 4.6, 8, 0.42);
    banner(gb, K, F, 0, 3.3, 0.14, 1.5, 4.2); banner(gb, K, M, -6.2, 6.4, 4.75, 1.2, 3.6);
    for (const x of [-4.3, -0.55, 0.55, 4.3]) torch(gb, K, F, x * 1.02, -2.4, 0.25, 1.25);
    rubble(gb, K, (x, z) => (x * 0 + z * 0) + M.elements[13] - 6, M.elements[12] + 6.6, M.elements[14] + 4.4, 1.3, 14);
  },
  /** tower of a windmill; its sails are a mesh of their own (SAILS) */
  mill(gb, K, M0) {
    const M = M0.clone().multiply(trs(0, 0, 0, 0, 0, 0, BIG_MILL)), lime = mixRGB(K.stone, [0.78, 0.74, 0.64], 0.5), n = 14, r = (y: number) => 3.15 - y * 0.13;
    kind(gb, MASONRY); gb.setMatrix(M); gb.color = scaleRGB(K.stone, 0.85); gb.lathe([[3.75, -2.5], [3.45, 1.2]], n, undefined, false); gb.color = lime; gb.lathe([[r(1.2), 1.2], [r(8), 8]], n, undefined, false); kind(gb, 0);
    gb.color = K.wood; put(gb, M, 0, 4.7, 0); gb.lathe([[2.5, 0], [3.7, 0.12], [3.7, 0.3], [2.5, 0.3]], n, undefined, true);
    for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), e = ((k + 1) / n) * Math.PI * 2; gb.color = scaleRGB(K.wood, 0.7 + K.rnd() * 0.4); beam(gb, M, [c * 3.55, 4.9, s * 3.55], [c * 3.55, 5.85, s * 3.55], 0.07, 0.07, 0); beam(gb, M, [c * 3.55, 5.8, s * 3.55], [Math.cos(e) * 3.55, 5.8, Math.sin(e) * 3.55], 0.06, 0.06, 0); beam(gb, M, [c * 2.7, 3.5, s * 2.7], [c * 3.5, 4.7, s * 3.5], 0.09, 0.09, 0); }
    spire(gb, K, M.clone().multiply(trs(0, 0, 0, 0, 2.6, 0)), 2.75, 7.9, 3.4, n, 0.12);
    gb.color = scaleRGB(K.wood, 0.55); put(gb, M, 0, 1.0, 3.35); gb.box(0.8, 1.5, 0.14, 0.05, 0); gb.color = K.stone; put(gb, M, 0, 2.65, 3.4); gb.box(1.15, 0.2, 0.25, 0.05, 0.02, K.rnd);
    for (const [a, y] of [[0.9, 3.4], [-0.9, 6.6], [0.5, 6.7]]) { gb.color = [0.4, 0.22, 0.08]; gb.emissive = [0.9, 0.34, 0.06]; put(gb, M, Math.sin(a) * r(y), y, Math.cos(a) * r(y), 0, a, 0); gb.box(0.3, 0.42, 0.06, 0, 0); gb.emissive = [0, 0, 0]; }
    gb.color = K.wood; beam(gb, M, [0, 8.6, 0], [0, 8.9, 3.6], 0.26); for (const [x, z] of [[2.3, 4.4], [3.0, 3.6], [2.7, 4.2]]) { gb.color = mixRGB(K.wood, [0.7, 0.6, 0.42], 0.6); put(gb, M, x, z === 4.2 ? 1.0 : 0.35, z, 0, x, 0); gb.box(0.45, 0.35, 0.35, 0.15, 0.04, K.rnd); }
  },
  /** a dragon that fell into the gorge: spine from west to east, ribs above the rim, the skull on its side */
  /** bones that have lain here for ages: yellowed, two ribs broken and one gone, moss where rain stands, rust running down from the chains that once held it */
  skeleton(gb, K, M) {
    const old = mixRGB(K.bone, hex(0x94702f), 0.6), moss = K.S.id === 'inferno' ? hex(0x7a5a3a) : K.S.id === 'frost' ? hex(0xc4d0da) : hex(0x4a5a28), rust = hex(0x6b3a1c);
    const spine = (t: number): V => [-21 + 38 * t, 3.4 + Math.sin(t * Math.PI) * 5.2 - (t < 0.2 ? (0.2 - t) * 34 : 0), Math.sin(t * 5) * 2.2];
    const bone = (pts: V[], r: number[], seg = 6) => { gb.color = scaleRGB(mixRGB(K.bone, old, K.rnd()), 0.68 + K.rnd() * 0.34); gb.setMatrix(M); gb.tube(pts.map(v3), r, seg); };
    for (let k = 0; k < 30; k++) { const p = spine(k / 29), q = spine(Math.min(1, (k + 0.75) / 29)), s = 0.45 + Math.sin((k / 29) * Math.PI) * 0.55; bone([p, q], [s, s * 0.85], 7); beam(gb, M, p, [p[0] - 0.7, p[1] + s * 2.3, p[2]], 0.16 * s + 0.08, 0.34 * s); }
    for (let k = 0; k < 11; k++) {
      const t = 0.24 + k * 0.05, p = spine(t), R = 3.6 + Math.sin((k / 10) * Math.PI) * 3.4;
      for (const s of [-1, 1]) { if (k === 7 && s < 0) continue; const cut = k === 3 && s > 0 ? 4 : k === 8 && s > 0 ? 5 : k === 5 && s < 0 ? 3 : 7, stained = s > 0 && (k === 4 || k === 9), at = (i: number): V => { const a = (i / 6) * 2.5; return [p[0] + Math.sin(a) * 1.3, p[1] - (1 - Math.cos(a)) * R * 0.8 + 0.3, p[2] + s * Math.sin(a) * R]; };
        const tone = 0.7 + K.rnd() * 0.32; for (let i = 0; i + 1 < cut; i++) { const a = at(i), b = at(i + 1), r = 0.46 - i * 0.045, last = i + 2 === cut && cut < 7, c = mixRGB(mixRGB(K.bone, old, 0.45 + i * 0.1), i === 0 ? moss : rust, i === 0 ? 0.65 : stained && i < 5 ? 0.75 - i * 0.12 : 0); gb.color = scaleRGB(c, tone * (0.96 + pick(i, k + s) * 0.08)); gb.setMatrix(M); gb.tube([v3(a).lerp(v3(b), -0.09), v3(a).lerp(v3(b), 0.5), v3(a).lerp(v3(b), last ? 1 : 1.04)], [r, r - 0.022, last ? 0.07 : r - 0.045], 6); if (pick(k * 3, i + s) < 0.4) { gb.color = scaleRGB(old, 0.16); const m = v3(a).lerp(v3(b), 0.62); beam(gb, M, [m.x - 0.05, m.y + r * 0.7, m.z + s * r * 0.75], [m.x + 0.12, m.y - r * 0.75, m.z + s * r * 0.8], 0.05, 0.07, 0); } } // a crack across it
        if (stained) for (let q = 0; q < 9; q++) { const e = at(1); gb.color = scaleRGB(mixRGB(K.iron, rust, 0.6), 0.8 + K.rnd() * 0.4); put(gb, M, e[0] + 0.1, e[1] + 0.2 - q * 0.62, e[2] + 0.55, 0, q % 2 ? 1.57 : 0, 0); for (const v of [-1, 1]) { gb.setMatrix(M.clone().multiply(trs(e[0] + 0.1 + (q % 2 ? 0 : v * 0.17), e[1] + 0.2 - q * 0.62, e[2] + 0.55 + (q % 2 ? v * 0.17 : 0)))); gb.box(0.06, 0.4, 0.06, 0, 0); } }
      }
    }
  },
  /** the sword is carved (tools/landmarks); this is what people have built round it: scaffolds, a stair, torches, a chain, a nest */
  sword(gb, K, M0) {
    const M = M0.clone().multiply(CARVED.sword!.at), w = scaleRGB(K.wood, 0.85), pole = (a: V, b: V, r = 0.13) => { gb.color = scaleRGB(w, 0.7 + K.rnd() * 0.5); beam(gb, M, a, b, r, r, 0); };
    const LEAN = 0.495, BACK = 0.2, X0 = 3.9, X1 = 7.3, Z0 = -1.4, Z1 = 1.8, floors = [1.6, 5.0]; // under the leaning blade: props and floors
    for (const x of [X0, X1]) for (const z of [Z0, Z1]) pole([x, -6, z], [x + 0.1, x === X1 ? 9.4 : 5.6, z]);
    for (const [i, y] of floors.entries()) { for (let k = 0; k < 6; k++) { if (i && k === 4) continue; gb.color = scaleRGB(w, 0.8 + K.rnd() * 0.5); put(gb, M, (X0 + X1) / 2 + 0.3, y, Z0 + 0.1 + k * 0.62, 0, (K.rnd() - 0.5) * 0.05, 0); gb.box(2.3, 0.07, 0.27, 0, 0.02, K.rnd); } pole([X0, y + 1.0, Z1], [X1, y + 1.0, Z1], 0.07); pole([X1, y + 1.0, Z0], [X1, y + 1.0, Z1], 0.07); pole([X0, y - 3.4, Z1], [X1, y, Z1], 0.08);
      const lx = X1 - 0.6; pole([lx - 0.3, y - 3.6, Z1 + 0.5], [lx - 0.3, y + 0.8, Z1], 0.06); pole([lx + 0.3, y - 3.6, Z1 + 0.5], [lx + 0.3, y + 0.8, Z1], 0.06); for (let q = 0; q < 7; q++) pole([lx - 0.3, y - 3.3 + q * 0.6, Z1 + 0.46 - q * 0.07], [lx + 0.3, y - 3.3 + q * 0.6, Z1 + 0.46 - q * 0.07], 0.045);
      torch(gb, K, M, i % 2 ? X1 : X0, y + 1.5, Z1 + 0.1, 0.95); }
    for (const [y, r] of [[8.4, 2.7], [8.9, 2.75]]) { gb.color = scaleRGB(mixRGB(K.wood, [0.6, 0.5, 0.35], 0.4), 0.9); put(gb, M, y * LEAN, y, -y * BACK, 0, 0, -0.44); gb.box(r, 0.13, 0.95, 0.05, 0.03, K.rnd); } // ropes round it
    for (let k = 0; k < 11; k++) { gb.color = scaleRGB(K.stone, 0.95 + K.rnd() * 0.25); const a = 1.9 + k * 0.13, q = 6.6 - k * 0.13; put(gb, M, Math.cos(a) * q, -5.6 + k * 0.42, Math.sin(a) * q, 0, -a, 0); gb.box(0.95, 0.3, 0.5, 0.04, 0.03, K.rnd); } // steps up the crag
    torch(gb, K, M, -3.6, -0.6, 4.2, 1.2); torch(gb, K, M, 3.0, -2.6, 5.6, 1.2);
    // a chain from the ring of the guard down to the rock
    const A = v3([24 * 0.495 - 7.6, 23.6, -4.6]), B = v3([-5.6, -2.4, 3.2]), N = 25; for (let k = 0; k < N; k++) { const t = (k + 0.5) / N, p = A.clone().lerp(B, t); p.x -= Math.sin(t * Math.PI) * 1.5; p.y -= Math.sin(t * Math.PI) * 1.2; gb.color = scaleRGB(mixRGB(K.iron, hex(0x57402f), 0.5), 0.9 + K.rnd() * 0.4); put(gb, M, p.x, p.y, p.z, 0.12, k % 2 ? 1.57 : 0, 0.1); for (const s of [-1, 1]) { gb.setMatrix(M.clone().multiply(trs(p.x, p.y, p.z, 0.12, k % 2 ? 1.57 : 0, 0.1)).multiply(trs(s * 0.3, 0, 0))); gb.box(0.09, 0.66, 0.1, 0, 0); gb.setMatrix(M.clone().multiply(trs(p.x, p.y, p.z, 0.12, k % 2 ? 1.57 : 0, 0.1)).multiply(trs(0, s * 0.62, 0))); gb.box(0.36, 0.09, 0.1, 0, 0); } }
    const NX = 25.5 * LEAN + 4.4, NZ = -25.5 * BACK; gb.color = scaleRGB(K.wood, 0.7); put(gb, M, NX, 25.6, NZ); gb.lathe([[0.7, 0], [1.35, 0.25], [1.45, 0.65], [1.05, 0.6], [0.6, 0.3]], 11, (a, i, r) => r * (0.9 + 0.2 * pick(a, i)), true); for (let k = 0; k < 12; k++) { const a = k * 0.55; pole([NX + Math.cos(a) * 0.8, 26, NZ + Math.sin(a) * 0.8], [NX + Math.cos(a + 0.7) * 1.8, 26.3 + K.rnd() * 0.3, NZ + Math.sin(a + 0.7) * 1.8], 0.045); }
  },
  /** a tree older than the war, 18 m: strands grown together into one trunk, each a root over the rock below and a bough above; lamps hang in it for the dead */
  tree(gb, K, M) {
    const hot = K.S.id === 'inferno', cold = K.S.id === 'frost', bark = mixRGB(scaleRGB(hex(K.S.bark), 1.3), hex(0x7d7364), 0.35), moss = hex(cold ? 0xc4d0da : hot ? 0x8a6a48 : 0x55642e), w = new THREE.Vector3();
    const low = (x: number, z: number): number => { w.set(x, 0, z).applyMatrix4(M); return Math.max(-5, K.ground(w.x, w.z) - w.y); }; // the ground under it, seen from its foot
    const limb = (pts: V[], r: number[], seg = 7, green = 0) => { const tone = 0.72 + K.rnd() * 0.4; gb.setMatrix(M); gb.tube(pts.map(v3), r, seg, (i) => scaleRGB(mixRGB(bark, moss, Math.max(0, green - i * 0.12)), tone)); };
    const tips: { at: V; r: number }[] = [], N = 8;
    limb([[0, -1, 0], [0.15, 3, 0], [-0.2, 7, 0.2], [0.3, 11.5, -0.2], [0, 14, 0]], [1.5, 1.15, 0.95, 0.6, 0.2], 8);
    for (let k = 0; k < N; k++) {
      const a0 = k / N * 6.283 + K.rnd() * 0.3, l = 5 + K.rnd() * 3.2, bend = (K.rnd() - 0.5) * 1.1, on = (d: number, a: number, up: number): V => { const x = Math.cos(a) * d, z = Math.sin(a) * d; return [x, low(x, z) + up, z]; };
      const y0 = 6 + (k % 4) * 1.35, L1 = 8.6 - (k % 4) * 1.15, a1 = a0 + 1.5 + (k % 2) * 0.25, e: V = [Math.cos(a1) * L1, y0 + 3 + K.rnd() * 1.6, Math.sin(a1) * L1], ring = (y: number, d: number): V => { const a = a0 + (y / y0) * 1.5; return [Math.cos(a) * d, y, Math.sin(a) * d]; };
      limb([on(l, a0 + bend, -0.35), on(l * 0.72, a0 + bend * 0.7, 0.08), on(l * 0.45, a0 + bend * 0.2, 0.22), [Math.cos(a0) * 1.75, 0.95, Math.sin(a0) * 1.75], ring(2.6, 1.15), ring(y0 * 0.72, 0.85), ring(y0, 0.8), [Math.cos(a1) * L1 * 0.42, y0 + 1.1, Math.sin(a1) * L1 * 0.42], [Math.cos(a1 + 0.12) * L1 * 0.72, y0 + 1.7, Math.sin(a1 + 0.12) * L1 * 0.72], e], [0.1, 0.3, 0.46, 0.7, 0.68, 0.56, 0.52, 0.42, 0.3, 0.1], 7, 0.75);
      if (k % 2) { const f = on(l * 0.45, a0 + bend * 0.2, 0.15); limb([f, on(l * 0.7, a0 - 0.45, 0.06), on(l * 0.95, a0 - 0.75, -0.3)], [0.34, 0.22, 0.07], 5, 0.5); }
      const m: V = [Math.cos(a1 + 0.12) * L1 * 0.68, y0 + 1.6, Math.sin(a1 + 0.12) * L1 * 0.68], b: V = [Math.cos(a1 + 0.62) * L1 * 0.86, y0 + 3.6, Math.sin(a1 + 0.62) * L1 * 0.86]; limb([m, [(m[0] + b[0]) / 2, m[1] + 0.8, (m[2] + b[2]) / 2], b], [0.27, 0.18, 0.07], 5);
      tips.push({ at: e, r: 1.7 }, { at: b, r: 1.45 }, { at: [Math.cos(a1) * L1 * 0.45, y0 + 5.2, Math.sin(a1) * L1 * 0.45], r: 1.5 });
      if (k % 2 === 0) { const y = m[1] - 2.6 - K.rnd() * 1.2; gb.color = K.iron; beam(gb, M, m, [m[0], y + 0.5, m[2]], 0.035, 0.035, 0); put(gb, M, m[0], y, m[2]); gb.lathe([[0.3, 0.52], [0.05, 0.78]], 6); gb.lathe([[0.26, -0.06], [0.26, 0.02]], 6); gb.color = [0.3, 0.17, 0.06]; gb.emissive = [1.5, 0.62, 0.14]; gb.lathe([[0.17, 0.02], [0.2, 0.3], [0.14, 0.5]], 6); gb.emissive = [0, 0, 0]; }
    }
    tips.push({ at: [0, 15.2, 0], r: 1.8 }, { at: [1.9, 13.6, 1.4], r: 1.5 }, { at: [-1.9, 13.8, -1.1], r: 1.5 });
    const A = hex(K.S.leafA), B = hex(K.S.leafB), deep = cold ? B : mixRGB(B, hex(0x8c2f14), 0.62), crown = new THREE.Vector3(0, 10.8, 0).applyMatrix4(M);
    for (const [i, t] of tips.entries()) { if (hot && i % 2) continue; const red = K.rnd(); for (let q = 0; q < (hot ? 2 : 3); q++) { // each bough holds a cloud of its own, with air between them; russet below, gold where the sun gets in
      const up = q === 2 ? 0.95 : 0, a = i * 1.7 + q * 2.6, d = q === 2 ? 0.2 : t.r * 0.72, at = new THREE.Vector3(t.at[0] + Math.cos(a) * d, t.at[1] + up, t.at[2] + Math.sin(a) * d).applyMatrix4(M), high = Math.min(1, Math.max(0, (t.at[1] + up - 8) / 7));
      K.leaves.puff(at, t.r * (q === 2 ? 0.95 : 0.85), 14, scaleRGB(mixRGB(deep, mixRGB(A, B, 0.55), Math.min(1, high * 0.75 + red * 0.35)), 0.9), K.rnd, crown, 8.5, B); } }
  },
  /** the king is carved (tools/landmarks); rocks at his feet */
  colossus(gb, K, M) { for (let k = 0; k < 9; k++) { const a = k * 0.75; gb.color = scaleRGB(K.stone, 0.6 + K.rnd() * 0.3); put(gb, M, Math.sin(a) * (6.5 + K.rnd() * 1.6), -19 + K.rnd() * 2, Math.cos(a) * (5.5 + K.rnd() * 1.5), K.rnd(), K.rnd() * 6, 0); gb.blob(1.4 + K.rnd() * 1.4, 1, 0.25, K.rnd, 0.8); } },
};
/** which landmark has a carved part, and where it stands from the landmark's own place */
const CARVED: Partial<Record<Landmark['kind'], { name: Carving; at: THREE.Matrix4 }>> = {
  colossus: { name: 'king', at: trs(0, -20.5, -0.6, 0, 0, 0, 1.02) }, sword: { name: 'sword', at: trs(-5, -4, 1.5, 0, 0.12, 0, 0.8) }, skeleton: { name: 'skull', at: trs(19.6, 6.4, 1.8, 0.3, -0.5, -0.12, 1.2) },
};
const BIG_MILL = 1.32;
/** where the sails hang on the mill, and how long they are */
const HUB: V = [0, 8.95, 3.75], SAIL = 7.6;
function sailsGeo(K: Look): THREE.BufferGeometry {
  const gb = new GeoBuilder(), I = new THREE.Matrix4(), cloth: RGB = K.S.id === 'inferno' ? hex(0xb8866a) : hex(0xc9bfa6);
  for (let k = 0; k < 4; k++) {
    const R = I.clone().makeRotationZ((k * Math.PI) / 2); gb.color = K.wood; beam(gb, R, [0, 0, 0], [0, SAIL, 0], 0.15);
    for (let q = 0; q < 6; q++) { gb.color = K.wood; beam(gb, R, [-0.1, 1.6 + q * 1.15, 0.05], [1.75, 1.6 + q * 1.15, 0.05], 0.06); if (k === 2 && q > 2) continue; gb.color = scaleRGB(cloth, 0.86 + K.rnd() * 0.2); put(gb, R, 0.92, 2.1 + q * 1.0, 0.0, 0, 0.1, 0); gb.box(0.8, 0.5, 0.03, 0.01, 0.02, K.rnd); }
  }
  gb.color = K.iron; put(gb, I, 0, 0, 0.1); gb.box(0.45, 0.45, 0.3, 0.1, 0);
  return gb.identity().build();
}

/** the watchtower on the crag of The Descent: half of it fallen in, a door with a stair and a torch to measure it by, ivy on the shady side */
function watchTower(gb: GeoBuilder, K: Look, L: Layout, x: number, z: number): void {
  const y = L.hAt(x, z) - 0.1, M = trs(x, y, z), R = 2.75, H = 9.5, DOOR = 1.75, sill = 1.5, on = (a: number, r: number, up: number): V => [Math.cos(a) * r, up, Math.sin(a) * r];
  drum(gb, K, M, 0, 0, R, -4, H, 1.15, 0, 1.0);
  const D = M.clone().multiply(trs(...on(DOOR, R, sill), 0, Math.PI / 2 - DOOR, 0)); // the door, looking out
  gb.color = [0.02, 0.018, 0.016]; put(gb, D, 0, 0.95, 0.02); gb.box(0.55, 0.98, 0.1, 0.02, 0);
  gb.color = scaleRGB(K.wood, 0.75); put(gb, D, -0.72, 0.9, 0.42, 0, -1.1, 0.06); gb.box(0.5, 0.9, 0.05, 0.02, 0.02, K.rnd); // off its hinge
  for (let k = 0; k <= 6; k++) { const q = (k / 6) * Math.PI; gb.color = scaleRGB(K.stone, 0.95 + K.rnd() * 0.3); put(gb, D, Math.cos(q) * 0.75, 1.75 + Math.sin(q) * 0.5, 0.1, 0, 0, q); gb.box(0.2, 0.19, 0.18, 0.04, 0.02, K.rnd); }
  for (const s of [-1, 1]) for (let k = 0; k < 4; k++) { gb.color = scaleRGB(K.stone, 0.9 + K.rnd() * 0.25); put(gb, D, s * 0.74, 0.22 + k * 0.42, 0.1); gb.box(k % 2 ? 0.2 : 0.27, 0.2, 0.17, 0.04, 0.02, K.rnd); }
  torch(gb, K, D, 1.35, 1.7, 0.2, 0.9);
  for (let k = 0; k < 12; k++) { const a = DOOR + 0.05 + k * 0.17, up = sill - 0.12 - k * 0.27; gb.color = scaleRGB(K.stone, 0.9 + K.rnd() * 0.28); put(gb, M, ...on(a, R + 0.75, up - 0.5), 0, -a, 0); gb.box(0.7, 0.55, 0.36, 0.05, 0.03, K.rnd); } // steps round the foot
  // floor beams that still stick out where the wall is gone
  gb.color = scaleRGB(K.wood, 0.6); for (let k = 0; k < 4; k++) beam(gb, M, [-1.6 + k * 0.2, 4.4, -1.5 + k * 0.95], [1.6 + pick(k, 3) * 1.6, 4.3 - pick(k, 5) * 0.9, -1.5 + k * 0.95], 0.11, 0.14, 0);
  const ivy = K.S.id === 'inferno' ? hex(0x6e5a34) : K.S.id === 'frost' ? hex(0x46564e) : hex(0x35481f); // three stems that climb and spread
  for (let s = 0; s < 3; s++) for (let k = 0; k < 90; k++) { const t = pick(k, s * 7 + 1), a = 2.35 + s * 0.42 + (pick(k, s + 40) - 0.5) * (0.25 + t * 0.55), up = -0.6 + t * (6.2 - s * 1.4), q = 0.15 + pick(s, k) * 0.17; gb.color = scaleRGB(ivy, 0.6 + pick(k + 9, s) * 0.8); put(gb, M, ...on(a, R + 0.1 + (up < 1 ? 0.45 * (1 - up / 1) : 0) + pick(k, 77) * 0.12, up), 0.5, Math.PI / 2 - a + (pick(k, 5) - 0.5), pick(k, 6) * 6); gb.box(q, q * 0.75, 0.03, 0, 0); }
  rubble(gb, K, (a, b) => L.hAt(a, b), x + 4.2, z + 0.8, 2.8, 34, 0.62); rubble(gb, K, () => y + H - 6.6, x + 0.5, z, 1.5, 12, 0.6);
}

/** the walls of the quarry: benches cut into every slope that is too steep to build on. The ground's own contours, taken in steps, with straight faces between */
const NEAR = [-1.2, -0.4, 0.4, 1.2];
function quarryFaces(gb: GeoBuilder, K: Look, L: Layout, map: MapData): void {
  const pale: RGB = K.S.id === 'inferno' ? hex(0xa98a66) : K.S.id === 'frost' ? hex(0x8f959c) : hex(0x9a927e), H = 2.3, D = 1.6, X0 = -60, Z0 = -20, NX = 76, NZ = 72, low = (map.chasm.water ?? 0) - 1.2;
  const h = (i: number, j: number) => { const x = X0 + i * D, z = Z0 + j * D; return L.hAt(x, z) + Math.min(2.4, L.slopeAt(x, z) * 0.7) + (pick(Math.floor(i / 2), Math.floor(j / 2)) - 0.5) * 0.9; }; // blocks were taken out here and there
  const decks: [number, number, number][] = []; for (const d of map.over?.decks ?? []) for (let i = 0; i < d.pts.length; i += 3) decks.push([d.pts[i], d.pts[i + 1], d.half + 1.8]);
  const on = new Uint8Array(NX * NZ); for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const x = X0 + (i + 0.5) * D, z = Z0 + (j + 0.5) * D, y = L.hAt(x, z); on[j * NX + i] = +(L.slopeAt(x, z) > 0.62 && y > low && y < 15 && L.roadDistAt(x, z) > 4.6 && (x / 58) ** 2 + ((z - 38) / 55) ** 2 < 1 && !NEAR.some((a) => NEAR.some((b) => canBuild(map, x + a, z + b))) && !decks.some((d) => Math.hypot(d[0] - x, d[1] - z) < d[2])); }
  const has = (i: number, j: number) => i >= 0 && j >= 0 && i < NX && j < NZ && !!on[j * NX + i];
  gb.identity();
  type Q = { x: number; z: number; h: number };
  const cut = (p: Q[], y: number, above: boolean): Q[] => { const o: Q[] = []; for (let k = 0; k < p.length; k++) { const a = p[k], b = p[(k + 1) % p.length], ia = a.h > y === above, ib = b.h > y === above; if (ia) o.push(a); if (ia !== ib) { const t = (y - a.h) / (b.h - a.h); o.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, h: y }); } } return o; };
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) if (has(i, j)) {
    const c = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]): Q => ({ x: X0 + (i + a) * D, z: Z0 + (j + b) * D, h: h(i + a, j + b) }));
    let cap = -1e9; for (let b = -1; b <= 2; b++) for (let a = -1; a <= 2; a++) cap = Math.max(cap, L.hAt(X0 + (i + a) * D, Z0 + (j + b) * D) + 0.15); // no kerb round the rim
    for (const T of [[c[0], c[1], c[2]], [c[0], c[2], c[3]]]) {
      const lo = Math.min(...T.map((q) => q.h)), hi = Math.max(...T.map((q) => q.h)), gx = ((T[1].h - T[0].h) * (T[2].z - T[0].z) - (T[2].h - T[0].h) * (T[1].z - T[0].z)) / ((T[1].x - T[0].x) * (T[2].z - T[0].z) - (T[2].x - T[0].x) * (T[1].z - T[0].z)), gz = ((T[1].x - T[0].x) * (T[2].h - T[0].h) - (T[2].x - T[0].x) * (T[1].h - T[0].h)) / ((T[1].x - T[0].x) * (T[2].z - T[0].z) - (T[2].x - T[0].x) * (T[1].z - T[0].z));
      for (let k = Math.ceil(lo / H); (k - 1) * H < hi; k++) {
        const full = k * H, y0 = full - H, y = Math.max(y0 + 0.1, Math.min(full, cap)); let p = T; if (lo < y0) p = cut(p, y0, true); if (hi > full) p = cut(p, full, false); if (p.length < 3) continue;
        const tone = 0.86 + pick(Math.floor(p[0].x / 5) + k * 13, Math.floor(p[0].z / 5)) * 0.26;
        kind(gb, 0); gb.color = scaleRGB(pale, tone * 0.92); for (let q = 1; q < p.length - 1; q++) { const a = V3(p[0].x, y, p[0].z), b = V3(p[q].x, y, p[q].z), e = V3(p[q + 1].x, y, p[q + 1].z); if ((b.z - a.z) * (e.x - a.x) - (b.x - a.x) * (e.z - a.z) > 0) gb.tri(a, b, e); else gb.tri(a, e, b); }
        kind(gb, FACE); gb.color = scaleRGB(pale, tone);
        if (lo < y0) { const e = p.filter((q) => Math.abs(q.h - y0) < 1e-6); if (e.length === 2) face(gb, V3(e[0].x, y0 - 0.1, e[0].z), V3(e[1].x, y0 - 0.1, e[1].z), V3(e[1].x, y, e[1].z), V3(e[0].x, y, e[0].z), -gx, 0, -gz); }
      }
    }
    // where the benches end they are cut off down to the ground
    for (const [a, b, di, dj] of [[0, 1, 0, -1], [1, 2, 1, 0], [2, 3, 0, 1], [3, 0, -1, 0]]) if (!has(i + di, j + dj)) { const A = c[a], B = c[b], n = 3; kind(gb, FACE); gb.color = scaleRGB(pale, 0.85); for (let q = 0; q < n; q++) { const u = q / n, v = (q + 1) / n, hm = A.h + (B.h - A.h) * (u + v) / 2, y = Math.min(cap, Math.ceil(hm / H) * H), P = (t: number, Y: number) => V3(A.x + (B.x - A.x) * t, Y, A.z + (B.z - A.z) * t); face(gb, P(u, hm - 1.2), P(v, hm - 1.2), P(v, y), P(u, y), di, 0, dj); } }
  }
  kind(gb, 0);
}

/** the sway channel of the builder is what the part is made of */
const asKind = (g: THREE.BufferGeometry) => { g.setAttribute('aKind', g.getAttribute('aSway')); g.deleteAttribute('aSway'); return g; };

export interface LandmarkParts { objects: THREE.Object3D[]; update(dt: number): void; look(cam: THREE.PerspectiveCamera, height: number): void; /** the landmark, clear while it stands before a road */ clear: SeeThrough | null; dispose(): void }
/** how far each reaches from its middle, metres */
const REACH: Record<Landmark['kind'], number> = { colossus: 15, gatehouse: 12, mill: 14, skeleton: 26, sword: 15, tree: 14 };

/** along the roads, every 3 m or so, 1 m up */
function roadPoints(map: MapData, L: Layout): number[] {
  const out: number[] = []; for (const p of map.paths) for (let i = 3; i < p.pts.length / 2 - 3; i += 3) { const x = p.pts[i * 2], z = p.pts[i * 2 + 1]; if (L.chasmDepth(x, z) < 0.3) out.push(x, L.hAt(x, z) + 1, z); }
  return out;
}

export function* landmarksJob(map: MapData, L: Layout, S: BiomeStyle): Generator<void, LandmarkParts> {
  const hot = S.id === 'inferno', cold = S.id === 'frost', rnd = mulberry32(map.seed * 19 + 5);
  const K: Look = { S, rnd, ground: (x, z) => L.hAt(x, z), leaves: new LeafBuilder(), stone: hex(hot ? 0xb08a6c : cold ? 0x7a7f8b : 0x857d6c), wood: hex(cold ? 0x5a4a3c : 0x6b4e33), iron: hex(0x33302f), bone: hex(hot ? 0xc8b08c : 0xb3a88e), roof: hex(hot ? 0x7a3f2c : cold ? 0x454b55 : 0x45474d), cloth: hex(hot ? 0x7c2a1c : 0x8c2b26) };
  const gb = new GeoBuilder(), at = (l: Landmark) => { const z = l.z === GORGE ? map.chasmZ(l.x) : l.z, y = l.z === GORGE ? 0 : L.hAt(l.x, z); return trs(l.x, y, z, 0, l.ry ?? 0, 0); };
  const objects: THREE.Object3D[] = [], geos: THREE.BufferGeometry[] = []; let sails: THREE.Mesh | null = null;
  const mat = landmarkMaterial(S), look = carvedLook(S, K.stone, K.bone); let gone = false;
  const first = map.landmarks[0], clear = first ? new SeeThrough(first.x, first.z === GORGE ? map.chasmZ(first.x) : first.z, REACH[first.kind], roadPoints(map, L)) : null; clear?.cut(mat);
  for (const l of map.landmarks) {
    const M = at(l); SHAPES[l.kind](gb, K, M); kind(gb, 0); yield;
    const cv = CARVED[l.kind]; if (cv) { const hold = new THREE.Group(); hold.name = 'landmark-carved'; objects.push(hold); const Q = M.clone().multiply(cv.at); void carving(cv.name).then((b) => { if (!b || gone) return; const g = decodeCarving(b, look(cv.name), Q), mesh = new THREE.Mesh(g, mat); mesh.name = 'landmark-stone'; mesh.castShadow = mesh.receiveShadow = true; geos.push(g); hold.add(mesh); clear?.add(mesh); }); }
    if (l.kind === 'mill') { const g = asKind(sailsGeo(K)); geos.push(g); sails = new THREE.Mesh(g, mat); sails.name = 'mill-sails'; sails.castShadow = true; const hold = new THREE.Group(); hold.applyMatrix4(M.multiply(trs(HUB[0] * BIG_MILL, HUB[1] * BIG_MILL, HUB[2] * BIG_MILL, -0.08, 0, 0, BIG_MILL))); hold.add(sails); objects.push(hold); }
  }
  for (const w of map.walls) { wallRun(gb, K, L, w, 4.2, map); yield; }
  if (LAYOUTS[map.layout]?.name === 'The Quarry') { quarryFaces(gb, K, L, map); yield; }
  if (LAYOUTS[map.layout]?.name === 'The Descent') { watchTower(gb, K, L, WATCH.x, WATCH.z); yield; }
  let leaf: THREE.Material | null = null;
  if (K.leaves.vertexCount) { leaf = foliageMaterial(S, 0.5, false); clear?.cut(leaf); const g = K.leaves.build(), m = new THREE.Mesh(g, leaf); m.name = 'landmark-leaves'; m.castShadow = m.receiveShadow = true; geos.push(g); objects.push(m); clear?.add(m); }
  const far = new FarShapes(0.3);
  if (gb.vertexCount) {
    const g = asKind(gb.identity().build()), mesh = new THREE.Mesh(g, mat); mesh.name = 'landmark'; mesh.castShadow = mesh.receiveShadow = true; geos.push(g); objects.push(mesh); yield; clear?.add(mesh);
    yield* far.addJob(mesh);
  }
  return {
    objects,
    update(dt) { if (sails) sails.rotation.z -= dt * 0.45; },
    clear,
    look(cam, height) { if (geos.length) far.look(cam, height); clear?.look(cam); },
    dispose() { gone = true; far.dispose(); for (const g of geos) g.dispose(); mat.dispose(); leaf?.dispose(); },
  };
}

