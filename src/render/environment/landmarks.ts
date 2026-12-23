// One big thing to know each map by (MapData.landmarks), and the walls of the town (MapData.walls). Readable from the farthest zoom: few, large, simple shapes.
// Where it can, a landmark stands in the gorge: always in the middle of the picture, and it takes no ground from the towers.
import * as THREE from 'three/webgpu';
import { canBuild, GORGE, LAYOUTS, type Landmark, type MapData } from '../../sim/map';
import { mulberry32 } from '../../sim/rng';
import type { BiomeStyle } from './biomes';
import { GeoBuilder, hex, mixRGB, scaleRGB, trs, type RGB } from './geo';
import type { Layout } from './layout';
import { foliageMaterial, LeafBuilder } from './foliage';
import { propMaterial } from './propMat';
import { FarShapes } from '../far';

type V = [number, number, number];
const v3 = (a: V) => new THREE.Vector3(...a);
interface Look { S: BiomeStyle; stone: RGB; wood: RGB; iron: RGB; bone: RGB; roof: RGB; cloth: RGB; leaves: LeafBuilder; rnd: () => number }

/** a beam from a to b, w and d: half its width and depth */
function beam(gb: GeoBuilder, base: THREE.Matrix4, a: V, b: V, w: number, d = w, bevel = 0.04): void {
  const A = v3(a), B = v3(b), dir = B.clone().sub(A), len = dir.length(), m = new THREE.Matrix4().compose(A.add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()), new THREE.Vector3(1, 1, 1));
  gb.setMatrix(base.clone().multiply(m)); gb.box(w, len / 2, d, bevel, 0.01);
}
const put = (gb: GeoBuilder, base: THREE.Matrix4, ...a: Parameters<typeof trs>) => gb.setMatrix(base.clone().multiply(trs(...a)));

/** courses of big stones around a square or round tower, up to `h`, with battlements */
function tower(gb: GeoBuilder, K: Look, base: THREE.Matrix4, x: number, z: number, r: number, h: number, sides: number, roof: number, broken = 0): void {
  const step = 1.05, turn = sides === 4 ? Math.PI / 4 : 0, R = sides === 4 ? r * Math.SQRT2 : r;
  for (let y = -3, i = 0; y < h; y += step, i++) { gb.color = scaleRGB(K.stone, 0.72 + K.rnd() * 0.32); put(gb, base, x, y, z, 0, turn, 0); const w = R + (i % 2 ? 0.05 : 0) + (y < 0.4 ? 0.3 : 0); gb.lathe([[w, 0], [w, step - 0.05], [w - 0.09, step]], sides, undefined, true); }
  gb.color = scaleRGB(K.stone, 0.95); put(gb, base, x, h, z, 0, turn, 0); gb.lathe([[R + 0.1, 0], [R + 0.45, 0.35], [R + 0.45, 0.8]], sides, undefined, true);
  const n = sides === 4 ? 12 : 9;
  for (let k = 0; k < n; k++) {
    if (K.rnd() < broken) continue;
    const t = k / n, a = t * Math.PI * 2, q = r + 0.15; let px = Math.cos(a) * q, pz = Math.sin(a) * q;
    if (sides === 4) { const s = Math.floor(t * 4), u = ((t * 4) % 1) * 2 - 1 + 0.33; [px, pz] = [[u * q, -q], [q, u * q], [-u * q, q], [-q, -u * q]][s]; }
    gb.color = scaleRGB(K.stone, 0.85 + K.rnd() * 0.25); put(gb, base, x + px, h + 1.2, z + pz, 0, sides === 4 ? 0 : -a, 0); gb.box(0.42, 0.55, 0.42, 0.06, 0.03, K.rnd);
  }
  if (roof) { gb.color = K.roof; put(gb, base, x, h + 0.9, z, 0, turn, 0); gb.lathe([[R + 0.15, 0], [R * 0.62, roof * 0.42], [R * 0.25, roof * 0.8], [0, roof]], sides === 4 ? 4 : 10, undefined, true); }
}

/** a town wall along the ground, breached here and there */
function wallRun(gb: GeoBuilder, K: Look, L: Layout, w: [number, number][], h: number, map: MapData): void {
  const I = new THREE.Matrix4();
  for (let i = 1; i < w.length; i++) {
    const [ax, az] = w[i - 1], [bx, bz] = w[i], len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 1.7)), ry = -Math.atan2(bz - az, bx - ax);
    for (let k = 0; k < n; k++) {
      const u = (k + 0.5) / n, x = ax + (bx - ax) * u, z = az + (bz - az) * u; if (L.roadDistAt(x, z) < 4.6) continue;
      const g = L.hAt(x, z), gap = Math.sin(x * 0.23 + z * 0.19 + map.seed) * 0.5 + 0.5, top = h * (gap > 0.86 ? 0.25 + K.rnd() * 0.2 : gap > 0.74 ? 0.6 + K.rnd() * 0.2 : 1);
      for (let y = -1.6, r = 0; y < top; r++, y += 0.95) { gb.color = scaleRGB(K.stone, 0.7 + K.rnd() * 0.36); gb.setMatrix(trs(x + Math.cos(ry) * (r % 2 ? 0.3 : -0.3), g + y + 0.47, z - Math.sin(ry) * (r % 2 ? 0.3 : -0.3), 0, ry, 0)); gb.box(0.84, 0.46, 0.75 + (y < 0 ? 0.12 : 0), 0.05, 0.02, K.rnd); }
      if (top === h && k % 2) { gb.color = scaleRGB(K.stone, 1); gb.setMatrix(trs(x, g + h + 0.95, z + 0, 0, ry, 0)); gb.box(0.5, 0.5, 0.35, 0.05, 0.02, K.rnd); }
    }
  }
  for (const [x, z] of w.slice(1)) if (L.roadDistAt(x, z) > 7) tower(gb, K, I.clone().makeTranslation(x, L.hAt(x, z), z), 0, 0, 1.9, h + 1.8, 10, K.rnd() < 0.5 ? 3.6 : 0, 0.3);
}

const SHAPES: Record<Landmark['kind'], (gb: GeoBuilder, K: Look, M: THREE.Matrix4) => void> = {
  /** a keep between the two ways, 13 m high, two turrets in front, a banner over the fork */
  gatehouse(gb, K, M) {
    tower(gb, K, M, 0, 0, 3.7, 8.6, 4, 0, 0.1);
    for (const s of [-1, 1]) tower(gb, K, M, s * 3.6, 3.4, 1.55, 10.2, 10, 4.4);
    tower(gb, K, M, 0, -0.9, 2.1, 11.2, 4, 3.6);
    gb.color = hex(0x14100d); put(gb, M, 0, 2.6, 3.72); gb.box(1.1, 2.2, 0.12, 0.05, 0); put(gb, M, 0, 4.7, 3.72, 0, 0, Math.PI / 4); gb.box(0.8, 0.8, 0.12, 0.05, 0);
    gb.color = K.cloth; put(gb, M, 0, 7.1, 4.0, 0.06, 0, 0); gb.box(1.0, 1.7, 0.05, 0.02, 0); gb.color = mixRGB(K.cloth, [1, 0.8, 0.35], 0.75); put(gb, M, 0, 7.3, 4.08, 0.06, 0, Math.PI / 4); gb.box(0.45, 0.45, 0.04, 0.02, 0);
  },
  /** tower of a windmill; its sails are a mesh of their own (SAILS) */
  mill(gb, K, M) {
    for (let y = -2, i = 0; y < 8; y += 1, i++) { const r = (q: number) => 3.1 - q * 0.13; gb.color = scaleRGB(mixRGB(K.stone, [0.9, 0.86, 0.76], 0.55), 0.8 + K.rnd() * 0.25); put(gb, M, 0, y, 0); gb.lathe([[r(y), 0], [r(y + 1), 0.96], [r(y + 1) - 0.06, 1]], 12, undefined, true); }
    gb.color = K.wood; put(gb, M, 0, 5.1, 0); gb.lathe([[2.6, 0], [3.5, 0.15], [3.5, 0.35], [2.5, 0.35]], 12, undefined, true);
    for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; beam(gb, M, [Math.cos(a) * 3.35, 5.4, Math.sin(a) * 3.35], [Math.cos(a) * 3.35, 6.3, Math.sin(a) * 3.35], 0.07); }
    gb.color = K.roof; put(gb, M, 0, 8, 0); gb.lathe([[2.45, 0], [2.2, 0.9], [1.3, 2.1], [0, 2.8]], 12, undefined, true);
    gb.color = scaleRGB(K.wood, 0.6); put(gb, M, 0, 1.1, 2.95); gb.box(0.75, 1.3, 0.15, 0.05, 0); put(gb, M, 0, 4, 2.7); gb.box(0.4, 0.5, 0.12, 0.05, 0);
    beam(gb, M, [0, 8.6, 0], [0, 8.9, 3.5], 0.24);
  },
  /** a dragon that fell into the gorge: spine from west to east, ribs above the rim, the skull on its side */
  skeleton(gb, K, M) {
    const spine = (t: number): V => [-21 + 38 * t, 3.4 + Math.sin(t * Math.PI) * 5.2 - (t < 0.2 ? (0.2 - t) * 34 : 0), Math.sin(t * 5) * 2.2];
    const bone = (pts: V[], r: number[], seg = 6) => { gb.color = scaleRGB(K.bone, 0.85 + K.rnd() * 0.22); gb.setMatrix(M); gb.tube(pts.map(v3), r, seg); };
    for (let k = 0; k < 30; k++) { const p = spine(k / 29), q = spine(Math.min(1, (k + 0.75) / 29)), s = 0.45 + Math.sin((k / 29) * Math.PI) * 0.55; bone([p, q], [s, s * 0.85], 7); beam(gb, M, p, [p[0] - 0.7, p[1] + s * 2.3, p[2]], 0.16 * s + 0.08, 0.34 * s); }
    for (let k = 0; k < 11; k++) {
      const t = 0.24 + k * 0.05, p = spine(t), R = 3.6 + Math.sin((k / 10) * Math.PI) * 3.4;
      for (const s of [-1, 1]) { if (k === 7 && s < 0) continue; const cut = k === 3 && s > 0 ? 4 : 7; bone(Array.from({ length: cut }, (_, i): V => { const a = (i / 6) * 2.5; return [p[0] + Math.sin(a) * 1.3, p[1] - (1 - Math.cos(a)) * R * 0.8 + 0.3, p[2] + s * Math.sin(a) * R]; }), Array.from({ length: cut }, (_, i) => 0.44 - i * 0.045)); }
    }
    // the skull, 8 m, jaws apart, looking east and a little to the camera
    const H = M.clone().multiply(trs(18.0, 6.6, 1.6, 0.4, -0.6, -0.12, 1.25));
    gb.color = K.bone; put(gb, H, 0, 0.6, 0); gb.box(2.4, 1.5, 2.0, 0.7, 0.12, K.rnd, 0.72); put(gb, H, 4.0, 0.1, 0, 0, 0, -0.08); gb.box(2.7, 0.95, 1.25, 0.45, 0.08, K.rnd, 0.7);
    gb.color = scaleRGB(K.bone, 0.85); put(gb, H, 2.8, -2.0, 0, 0, 0, -0.28); gb.box(3.4, 0.4, 1.1, 0.2, 0.05, K.rnd);
    for (const s of [-1, 1]) {
      gb.color = hex(0x0c0a08); put(gb, H, 1.0, 1.0, s * 1.75, 0, 0, 0.3); gb.box(0.75, 0.55, 0.35, 0.2, 0); put(gb, H, 6.0, 0.75, s * 0.6); gb.box(0.3, 0.25, 0.3, 0.1, 0);
      gb.color = scaleRGB(K.bone, 0.75); gb.setMatrix(H); gb.tube([[-1.6, 1.6, s * 1.5], [-3.6, 3.2, s * 2.4], [-6.0, 4.0, s * 2.7], [-8.0, 3.8, s * 2.3]].map((p) => v3(p as V)), [0.6, 0.46, 0.28, 0.05], 6);
      for (let k = 0; k < 5; k++) { gb.color = K.bone; put(gb, H, 2.4 + k * 0.95, -0.95, s * 0.95, Math.PI, 0, 0); gb.lathe([[0.2, 0], [0, 0.95 - k * 0.06]], 5, undefined, true); }
    }
  },
  /** a sword for a giant, driven into the bottom of the gorge */
  sword(gb, K, M) {
    const steel: RGB = K.S.id === 'inferno' ? hex(0x9a8f88) : hex(0x868f97), gold = hex(0x8a6426), B = M.clone().multiply(trs(0, 3, -1.5, -0.12, 0.35, 0.16, 1.25));
    const blade: [number, number][] = [[-23, 2.1], [-8, 2.0], [-2, 1.85], [3.5, 1.75], [9, 1.7]];
    for (let i = 1; i < blade.length; i++) { const [y0, w0] = blade[i - 1], [y1, w1] = blade[i]; for (const s of [-1, 1]) for (const f of [-1, 1]) {
      gb.setMatrix(B); gb.color = scaleRGB(steel, (s * f > 0 ? 1.12 : 0.8) * (0.94 + K.rnd() * 0.1));
      const q = [new THREE.Vector3(0, y0, f * 0.42), new THREE.Vector3(s * w0, y0, 0), new THREE.Vector3(s * w1, y1, 0), new THREE.Vector3(0, y1, f * 0.42)]; if (s * f < 0) q.reverse(); gb.quad(q[0], q[1], q[2], q[3]); } }
    gb.color = gold; put(gb, B, 0, 9.4, 0); gb.box(4.6, 0.55, 0.75, 0.2, 0.03, K.rnd); for (const s of [-1, 1]) { put(gb, B, s * 4.7, 9.0, 0, 0, 0, s * 0.5); gb.box(0.75, 0.75, 0.85, 0.25, 0); }
    gb.color = K.cloth; for (let k = 0; k < 6; k++) { put(gb, B, 0, 10.2 + k * 0.72, 0); gb.color = scaleRGB(hex(0x4a2a22), k % 2 ? 0.7 : 1); gb.lathe([[0.62, 0], [0.7, 0.35], [0.62, 0.7]], 9, undefined, true); }
    gb.color = gold; put(gb, B, 0, 15.4, 0); gb.blob(1.15, 1, 0.04, K.rnd, 0.9);
  },
  /** a tree older than the war, 17 m, its roots over the rock */
  tree(gb, K, M) {
    const bark = scaleRGB(hex(K.S.bark), 1.25), hot = K.S.id === 'inferno', limb = (pts: V[], r: number[], seg = 8) => { gb.color = scaleRGB(bark, 0.8 + K.rnd() * 0.35); gb.setMatrix(M); gb.tube(pts.map(v3), r, seg); };
    limb([[0, -1, 0], [0.3, 2, 0], [-0.2, 5, 0.3], [0.4, 8, 0], [0.2, 11, -0.3]], [2.3, 1.55, 1.25, 1.05, 0.5], 11);
    for (let k = 0; k < 9; k++) { const a = k * 0.7 + K.rnd() * 0.3, c = Math.cos(a), s = Math.sin(a), l = 3.6 + K.rnd() * 2.2; limb([[c * 0.8, 1.7, s * 0.8], [c * 2.1, 0.7, s * 2.1], [c * l * 0.8, 0.2, s * l * 0.8], [c * l, -0.8, s * l]], [0.75, 0.55, 0.36, 0.12], 6); }
    const tips: V[] = [];
    for (let k = 0; k < 9; k++) { const a = k * 2.4, c = Math.cos(a), s = Math.sin(a), y0 = 5 + (k % 5) * 1.25, l = 7.2 - (k % 5) * 0.75, e: V = [c * l, y0 + 4.2 + K.rnd() * 1.4, s * l]; limb([[c * 0.6, y0, s * 0.6], [c * l * 0.45, y0 + 1.6, s * l * 0.45], e], [0.62, 0.42, 0.16], 6); tips.push(e, [c * l * 0.55, y0 + 4.4, s * l * 0.55]); }
    tips.push([0, 13.4, 0], [1.6, 12.8, 1.6], [-2, 12.4, -1]);
    const A = hex(K.S.leafA), B = hex(K.S.leafB), crown = new THREE.Vector3(0, 10.5, 0).applyMatrix4(M);
    for (const [i, t] of tips.entries()) { if (hot && i % 2) continue; for (let q = 0; q < (hot ? 2 : 4); q++) { // a crown in clumps, gold in the sun and green below
      const r = 1.35 + K.rnd() * 0.5, at = new THREE.Vector3(t[0] + (K.rnd() - 0.5) * 4, t[1] + (K.rnd() - 0.45) * 2.4, t[2] + (K.rnd() - 0.5) * 4).applyMatrix4(M);
      K.leaves.puff(at, r, 13, scaleRGB(mixRGB(A, B, 0.15 + K.rnd() * 0.7), 0.85), K.rnd, crown, 8.5, B); } }
  },
  /** a stone king, up to the hips in the gorge, both hands on his sword */
  colossus(gb, K, M0) {
    const M = M0.clone().multiply(trs(0, 5.5, -1, 0, 0, 0, 1.15));
    const st = (k: number) => { gb.color = scaleRGB(K.stone, k * (0.92 + K.rnd() * 0.16)); };
    st(0.6); put(gb, M, 0, -15, 0); gb.box(5.6, 8, 3.8, 0.8, 0.3, K.rnd, 0.8);
    for (let k = 0; k < 9; k++) { const a = -1.2 + k * 0.3; st(k % 2 ? 0.66 : 0.88); put(gb, M, Math.sin(a) * 3.6, -5, Math.cos(a) * 2.3, 0.1, a, 0); gb.box(0.75, 4.4, 0.5, 0.2, 0.06, K.rnd, 0.8); } // folds of his robe
    st(0.75); put(gb, M, 0, -5, -0.4); gb.box(3.5, 4.6, 2.3, 0.7, 0.1, K.rnd, 0.88);
    st(0.95); put(gb, M, 0, 2.4, 0); gb.box(3.4, 3.2, 2.1, 0.7, 0.08, K.rnd, 1.24); st(0.7); put(gb, M, 0, -0.6, 0.15); gb.box(3.2, 0.5, 2.15, 0.15, 0.04, K.rnd); // chest, belt
    for (const s of [-1, 1]) {
      st(0.95); put(gb, M, s * 4.0, 4.6, 0, 0, 0, s * -0.35); gb.blob(1.75, 2, 0.05, K.rnd, 0.95, false);
      st(0.85); beam(gb, M, [s * 4.5, 4.6, 0.3], [s * 4.6, 0.2, 1.6], 1.0, 1.0, 0.4); st(0.95); beam(gb, M, [s * 4.6, 0.3, 1.6], [s * 0.7, 1.4, 4.7], 0.8, 0.8, 0.32); st(1.05); put(gb, M, s * 0.55, 1.5, 4.8, 0, s * 0.3, 0); gb.box(0.9, 0.8, 0.8, 0.3, 0.05, K.rnd);
    }
    st(0.55); for (const s of [-1, 1]) beam(gb, M, [s * 3.3, 5.2, 1.9], [s * 0.5, 2.2, 2.75], 0.42, 0.2, 0.1); // the hem of his cloak
    st(0.8); beam(gb, M, [0, 0.8, 4.8], [0, -20, 4.8], 0.95, 0.3, 0.12); st(1); put(gb, M, 0, 0.1, 4.8); gb.box(2.6, 0.38, 0.5, 0.14, 0.02, K.rnd); put(gb, M, 0, 2.9, 4.8); gb.blob(0.7, 1, 0.05, K.rnd);
    st(0.85); put(gb, M, 0, 6.1, 0); gb.box(1.0, 0.9, 1.0, 0.3, 0.04, K.rnd);
    const H = M.clone().multiply(trs(0, 8.7, 0.5, -0.22, 0.14, 0, 1.45)); st(1.08); put(gb, H, 0, 0, 0); gb.box(1.45, 1.75, 1.6, 0.55, 0.06, K.rnd, 0.94); // head
    st(1.1); put(gb, H, 0, 0, 1.7); gb.box(0.27, 0.6, 0.32, 0.1, 0.02, K.rnd, 0.6); st(0.95); put(gb, H, 0, 0.72, 1.5); gb.box(1.25, 0.2, 0.32, 0.1, 0.02, K.rnd);
    for (const s of [-1, 1]) { gb.color = scaleRGB(K.stone, 0.28); put(gb, H, s * 0.62, 0.36, 1.55); gb.box(0.3, 0.13, 0.08, 0.04, 0); st(1); put(gb, H, s * 0.75, -0.25, 1.45, 0, s * 0.35, 0); gb.box(0.42, 0.3, 0.22, 0.12, 0.02, K.rnd); }
    for (let k = 0; k < 5; k++) { st(0.78 + (k % 2) * 0.16); put(gb, H, (k - 2) * 0.52, -1.7 - (2 - Math.abs(k - 2)) * 0.32, 1.35, 0.12, 0, 0); gb.box(0.3, 1.15, 0.36, 0.12, 0.04, K.rnd, 1.25); } // beard
    st(0.9); put(gb, H, 0, 1.75, 0); gb.lathe([[1.7, 0], [1.85, 0.7], [1.6, 0.7]], 10, undefined, true);
    for (let k = 0; k < 10; k++) { if (k === 2 || k === 3) continue; const a = (k / 10) * Math.PI * 2; st(1); put(gb, H, Math.cos(a) * 1.72, 2.9, Math.sin(a) * 1.72, 0, -a, 0); gb.box(0.18, 0.75, 0.42, 0.08, 0.02, K.rnd, 0.35); }
  },
};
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

/** steps cut into the walls of the quarry: pale blocks wherever the ground is too steep to build on */
function quarrySteps(gb: GeoBuilder, K: Look, L: Layout, map: MapData): void {
  const white: RGB = K.S.id === 'inferno' ? hex(0xd0b48c) : hex(0xbfb7a2), H = 1.75, D = 1.5, low = (map.chasm.water ?? 0) - 0.6;
  for (let z = -18; z < 92; z += D) for (let x = -58; x < 58; x += D) {
    const a = L.hAt(x, z), b = L.hAt(x + D, z), c = L.hAt(x, z + D), d = L.hAt(x + D, z + D), lo = Math.min(a, b, c, d), hi = Math.max(a, b, c, d), gx = (b + d - a - c) / 2 / D, gz = (c + d - a - b) / 2 / D, g = Math.hypot(gx, gz);
    if (g < 0.8 || hi < low) continue;
    for (let row = Math.ceil(lo / H); row * H < hi; row++) { // a course along every contour, its front on the line
      const y = row * H, t = (y - (a + b + c + d) / 4) / g, px = x + D / 2 + (gx / g) * t, pz = z + D / 2 + (gz / g) * t;
      if (y < low || y > 15 || L.roadDistAt(px, pz) < 5.2 || (px / 58) ** 2 + ((pz - 38) / 55) ** 2 > 1 || canBuild(map, px, pz)) continue;
      gb.color = scaleRGB(white, (0.84 + K.rnd() * 0.2) * (row % 2 ? 0.88 : 1));
      gb.setMatrix(trs(px + (gx / g) * 0.75, y - H / 2, pz + (gz / g) * 0.75, 0, Math.atan2(gx, gz), 0)); gb.box(1.12, H / 2 + 0.12, 0.95, 0.05, 0.015, K.rnd);
    }
  }
}

export interface LandmarkParts { objects: THREE.Object3D[]; update(dt: number): void; look(cam: THREE.PerspectiveCamera, height: number): void; dispose(): void }

export function* landmarksJob(map: MapData, L: Layout, S: BiomeStyle): Generator<void, LandmarkParts> {
  const hot = S.id === 'inferno', cold = S.id === 'frost', rnd = mulberry32(map.seed * 19 + 5);
  const K: Look = { S, rnd, leaves: new LeafBuilder(), stone: hex(hot ? 0xb08a6c : cold ? 0x7a7f8b : 0x857d6c), wood: hex(cold ? 0x5a4a3c : 0x6b4e33), iron: hex(0x33302f), bone: hex(hot ? 0xc8b08c : 0xb3a88e), roof: hex(hot ? 0x7a3f2c : cold ? 0x3f4c60 : 0x4a4f63), cloth: hex(hot ? 0x7c2a1c : 0x8c2b26) };
  const gb = new GeoBuilder(), at = (l: Landmark) => { const z = l.z === GORGE ? map.chasmZ(l.x) : l.z, y = l.z === GORGE ? 0 : L.hAt(l.x, z); return trs(l.x, y, z, 0, l.ry ?? 0, 0); };
  const objects: THREE.Object3D[] = [], geos: THREE.BufferGeometry[] = []; let sails: THREE.Mesh | null = null;
  const mat = propMaterial(S, { grain: 1, coverage: cold ? 0.55 : 0.4, scan: { id: 'Rock023', size: 2.6, contrast: 0.7 } });
  for (const l of map.landmarks) {
    const M = at(l); SHAPES[l.kind](gb, K, M); yield;
    if (l.kind === 'mill') { const g = sailsGeo(K); geos.push(g); sails = new THREE.Mesh(g, mat); sails.name = 'mill-sails'; sails.castShadow = true; const hold = new THREE.Group(); hold.applyMatrix4(M.multiply(trs(...HUB, -0.08, 0, 0))); hold.add(sails); objects.push(hold); }
  }
  for (const w of map.walls) { wallRun(gb, K, L, w, 4.2, map); yield; }
  if (LAYOUTS[map.layout]?.name === 'The Quarry') { quarrySteps(gb, K, L, map); yield; }
  let leaf: THREE.Material | null = null;
  if (K.leaves.vertexCount) { leaf = foliageMaterial(S, 0.5, false); const g = K.leaves.build(), m = new THREE.Mesh(g, leaf); m.name = 'landmark-leaves'; m.castShadow = m.receiveShadow = true; geos.push(g); objects.push(m); }
  const far = new FarShapes(0.3);
  if (gb.vertexCount) {
    const g = gb.identity().build(), mesh = new THREE.Mesh(g, mat); mesh.name = 'landmark'; mesh.castShadow = mesh.receiveShadow = true; geos.push(g); objects.push(mesh);
    yield* far.addJob(mesh);
  }
  return {
    objects,
    update(dt) { if (sails) sails.rotation.z -= dt * 0.45; },
    look(cam, height) { if (geos.length) far.look(cam, height); },
    dispose() { far.dispose(); for (const g of geos) g.dispose(); mat.dispose(); leaf?.dispose(); },
  };
}

