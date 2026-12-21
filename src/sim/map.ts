// Battlefield layout: a deterministic heightfield, the roads the horde marches along,
// a chasm the roads bridge over, build plateaus, and the fortress plateau.
// Pure math (no three.js) so the simulation, the renderer and node tests all share it.
import { fbm, clamp, smoothstep, lerp } from './rng';
import { hypot2 } from './fmath';

export const MAP_HALF = 100; // world spans [-100, 100] on x and z (metres)
export const GRID = 256; // heightfield cells per side
export const CELL = (MAP_HALF * 2) / GRID;
export const CHASM_FLOOR = -22;
export const FORTRESS = { x: 0, z: -78, r: 15, h: 6 };

export interface Path {
  id: number;
  pts: Float32Array; // x,z pairs sampled every ~1m
  cum: Float32Array; // cumulative length at each point
  length: number;
  spawn: { x: number; z: number };
}

export type BiomeId = 'barrows' | 'frost' | 'inferno';

export interface MapData {
  seed: number;
  biome: BiomeId;
  heights: Float32Array; // (GRID+1)^2
  paths: Path[];
  roadMask: Float32Array; // (GRID+1)^2, 1 on the road
  chasmZ: (x: number) => number;
  bridges: { x: number; z: number; halfWidth: number; halfLength: number; angle: number }[];
}

// Catmull-Rom through control points, resampled at ~1m spacing
function samplePath(ctrl: [number, number][]): { pts: Float32Array; cum: Float32Array; length: number } {
  const raw: number[] = [];
  const P = (i: number) => ctrl[clamp(i, 0, ctrl.length - 1)];
  for (let i = 0; i < ctrl.length - 1; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    const steps = 40;
    for (let s = 0; s < steps; s++) {
      const t = s / steps, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      raw.push(f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1]));
    }
  }
  const last = ctrl[ctrl.length - 1];
  raw.push(last[0], last[1]);
  // resample at 1m
  const out: number[] = [raw[0], raw[1]];
  let acc = 0;
  for (let i = 2; i < raw.length; i += 2) {
    const dx = raw[i] - out[out.length - 2], dz = raw[i + 1] - out[out.length - 1];
    const d = hypot2(dx, dz);
    acc = d;
    if (acc >= 1 || i === raw.length - 2) out.push(raw[i], raw[i + 1]);
  }
  const pts = new Float32Array(out);
  const n = pts.length / 2;
  const cum = new Float32Array(n);
  for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + hypot2(pts[i * 2] - pts[i * 2 - 2], pts[i * 2 + 1] - pts[i * 2 - 1]);
  return { pts, cum, length: cum[n - 1] };
}

const LAYOUTS: [number, number][][][] = [
  [
    [[-92, 92], [-70, 70], [-62, 40], [-40, 22], [-30, 0], [-34, -24], [-20, -46], [-6, -60], [0, -66]],
    [[94, 88], [74, 66], [50, 58], [36, 34], [30, 8], [36, -18], [22, -44], [6, -60], [0, -66]],
    [[4, 98], [8, 76], [-6, 56], [-2, 34], [0, 10], [2, -16], [-4, -40], [0, -66]],
  ],
  // the Serpent: a long switchback centre road, flanks hug the mountains
  [
    [[-94, 60], [-80, 36], [-74, 8], [-66, -20], [-50, -40], [-28, -56], [-10, -62], [0, -66]],
    [[94, 60], [80, 36], [74, 8], [66, -20], [50, -40], [28, -56], [10, -62], [0, -66]],
    [[0, 98], [-30, 84], [-36, 64], [10, 56], [36, 42], [20, 24], [-14, 16], [-20, -6], [10, -22], [14, -42], [0, -66]],
  ],
  // the Funnel: all three hosts converge into one trunk road (horde compression)
  [
    [[-90, 94], [-64, 72], [-40, 56], [-14, 40], [-4, 24], [0, 4], [-2, -20], [2, -44], [0, -66]],
    [[90, 94], [64, 72], [40, 56], [14, 40], [4, 24], [0, 4], [2, -20], [-2, -44], [0, -66]],
    [[0, 98], [-6, 80], [6, 62], [0, 44], [0, 24], [0, 4], [0, -20], [0, -44], [0, -66]],
  ],
  // the Crossing: roads braid past each other over the chasm
  [
    [[-92, 92], [-60, 80], [-20, 64], [20, 40], [34, 16], [24, -10], [-6, -30], [-14, -50], [0, -66]],
    [[92, 92], [60, 80], [20, 64], [-20, 40], [-34, 16], [-24, -10], [6, -30], [14, -50], [0, -66]],
    [[0, 98], [2, 80], [-4, 60], [0, 40], [2, 18], [-2, -4], [0, -30], [0, -66]],
  ],
];
export const LAYOUT_NAMES = ['The Three Roads', 'The Serpent', 'The Funnel', 'The Crossing'];
export const layoutIndex = (seed: number) => (seed === 7 || seed <= 1 ? 0 : ((Math.imul(seed ^ 0x9e37, 2654435761) >>> 0) % 7919) % LAYOUTS.length);

export function generateMap(seed = 1, biome: BiomeId = 'barrows'): MapData {
  const layout = LAYOUTS[layoutIndex(seed)];
  const paths: Path[] = layout.map((ctrl, id) => {
    const jittered = ctrl.map(([x, z], i) =>
      i === 0 || i === ctrl.length - 1 ? [x, z] as [number, number]
        : [x + (fbm(x * 0.05, z * 0.05, seed + id) - 0.5) * 10, z + (fbm(z * 0.05, x * 0.05, seed + 9) - 0.5) * 6] as [number, number]);
    const s = samplePath(jittered);
    return { id, ...s, spawn: { x: jittered[0][0], z: jittered[0][1] } };
  });

  const chasmZ = (x: number) => 14 + Math.sin(x * 0.045 + seed) * 7 + Math.sin(x * 0.11) * 2.5;
  const N = GRID + 1;
  const heights = new Float32Array(N * N);
  const roadMask = new Float32Array(N * N);

  // distance-to-road field (brute force over path samples, coarse grid then exact near)
  const roadDist = new Float32Array(N * N).fill(1e9);
  for (const p of paths) {
    const n = p.pts.length / 2;
    for (let i = 0; i < n; i++) {
      const px = p.pts[i * 2], pz = p.pts[i * 2 + 1];
      const gx0 = Math.max(0, Math.floor((px - 18 + MAP_HALF) / CELL)), gx1 = Math.min(GRID, Math.ceil((px + 18 + MAP_HALF) / CELL));
      const gz0 = Math.max(0, Math.floor((pz - 18 + MAP_HALF) / CELL)), gz1 = Math.min(GRID, Math.ceil((pz + 18 + MAP_HALF) / CELL));
      for (let gz = gz0; gz <= gz1; gz++) for (let gx = gx0; gx <= gx1; gx++) {
        const wx = gx * CELL - MAP_HALF, wz = gz * CELL - MAP_HALF;
        const d = hypot2(wx - px, wz - pz);
        const k = gz * N + gx;
        if (d < roadDist[k]) roadDist[k] = d;
      }
    }
  }

  const bridges: MapData['bridges'] = [];
  for (const p of paths) {
    // find where this path crosses the chasm centreline
    const n = p.pts.length / 2;
    for (let i = 1; i < n; i++) {
      const a = p.pts[i * 2 - 1] - chasmZ(p.pts[i * 2 - 2]);
      const b = p.pts[i * 2 + 1] - chasmZ(p.pts[i * 2]);
      if (a * b <= 0) {
        const x = p.pts[i * 2], z = p.pts[i * 2 + 1];
        const angle = Math.atan2(p.pts[i * 2] - p.pts[i * 2 - 2], p.pts[i * 2 + 1] - p.pts[i * 2 - 1]);
        bridges.push({ x, z, halfWidth: 3.2, halfLength: 11, angle });
        break;
      }
    }
  }

  for (let gz = 0; gz <= GRID; gz++) for (let gx = 0; gx <= GRID; gx++) {
    const x = gx * CELL - MAP_HALF, z = gz * CELL - MAP_HALF;
    const k = gz * N + gx;
    // rolling hills + ridges, terraced into cliffs for that layered highland look
    const n1 = fbm(x * 0.018, z * 0.018, seed, 5);
    const ridge = 1 - Math.abs(fbm(x * 0.03 + 40, z * 0.03, seed + 3, 4) * 2 - 1);
    let h = n1 * 16 + ridge * ridge * 9 - 6;
    const terr = Math.floor(h / 3.2) * 3.2;
    h = lerp(h, terr + smoothstep(0.6, 1, (h - terr) / 3.2) * 3.2, 0.75);
    // edges rise into mountains that frame the board
    const edge = Math.max(Math.abs(x), Math.abs(z));
    h += smoothstep(78, 100, edge) * 26 * (0.6 + fbm(x * 0.05, z * 0.05, seed + 5) * 0.8);
    // fortress plateau
    const fd = hypot2(x - FORTRESS.x, z - FORTRESS.z);
    h = lerp(FORTRESS.h, h, smoothstep(FORTRESS.r, FORTRESS.r + 10, fd));
    // carve the road valley: flat road bed, banks blend to the hills
    const d = roadDist[k];
    const roadH = Math.min(h, 0.4 + fbm(x * 0.02, z * 0.02, seed + 7) * 1.2);
    const bank = smoothstep(3.2, 13, d);
    if (fd > FORTRESS.r - 3) h = lerp(roadH, Math.max(h, roadH), bank);
    roadMask[k] = 1 - smoothstep(2.6, 4.2, d);
    // the chasm: a jagged gorge across the board; roads cross on bridges
    const cz = chasmZ(x);
    const cw = 6.5 + fbm(x * 0.08, 3, seed + 11) * 4;
    const cd = Math.abs(z - cz);
    if (cd < cw + 4 && Math.abs(x) < 96) {
      const depth = 1 - smoothstep(cw - 1.5, cw + 3, cd);
      const onBridge = d < 3.4;
      if (!onBridge) h = lerp(h, CHASM_FLOOR + fbm(x * 0.2, z * 0.2, seed) * 4, depth);
      else roadMask[k] = 1;
    }
    heights[k] = h;
  }
  return { seed, biome, heights, paths, roadMask, chasmZ, bridges };
}

export function heightAt(map: MapData, x: number, z: number): number {
  const fx = clamp((x + MAP_HALF) / CELL, 0, GRID - 0.0001), fz = clamp((z + MAP_HALF) / CELL, 0, GRID - 0.0001);
  const ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz;
  const N = GRID + 1, H = map.heights;
  const a = H[iz * N + ix], b = H[iz * N + ix + 1], c = H[(iz + 1) * N + ix], d = H[(iz + 1) * N + ix + 1];
  return lerp(lerp(a, b, tx), lerp(c, d, tx), tz);
}

export function roadAt(map: MapData, x: number, z: number): number {
  const fx = clamp(Math.round((x + MAP_HALF) / CELL), 0, GRID), fz = clamp(Math.round((z + MAP_HALF) / CELL), 0, GRID);
  return map.roadMask[fz * (GRID + 1) + fx];
}

/** Ground height including bridge decks (the heightfield already keeps the road strip up). */
export function groundAt(map: MapData, x: number, z: number): number {
  return heightAt(map, x, z);
}

export function isChasm(map: MapData, x: number, z: number): boolean {
  return heightAt(map, x, z) < CHASM_FLOOR + 8;
}

/** Position and tangent along a path at arc length s (clamped). */
export function pathPoint(p: Path, s: number, out: { x: number; z: number; tx: number; tz: number }) {
  const n = p.cum.length;
  s = clamp(s, 0, p.length);
  // binary search
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (p.cum[mid] <= s) lo = mid; else hi = mid;
  }
  pathSegPoint(p, s, lo, hi, out);
  return out;
}

/**
 * pathPoint with a segment hint (the value it returned last time for the same walker).
 * Gives bit-identical results to pathPoint; skips the binary search when the walker is
 * still on (or just past) its previous segment. Returns the segment index to pass next time.
 */
export function pathPointHint(p: Path, s: number, out: { x: number; z: number; tx: number; tz: number }, hint: number): number {
  const cum = p.cum, n = cum.length;
  s = clamp(s, 0, p.length);
  // the binary search above yields the last lo <= n-2 with cum[lo] <= s
  let lo = -1;
  if (hint >= 0 && hint <= n - 2 && cum[hint] <= s) {
    if (hint === n - 2 || cum[hint + 1] > s) lo = hint;
    else if (hint + 1 === n - 2 || (hint + 2 <= n - 2 && cum[hint + 2] > s)) lo = hint + 1;
  }
  if (lo < 0) {
    lo = 0; let hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] <= s) lo = mid; else hi = mid;
    }
  }
  pathSegPoint(p, s, lo, lo + 1, out);
  return lo;
}

function pathSegPoint(p: Path, s: number, lo: number, hi: number, out: { x: number; z: number; tx: number; tz: number }) {
  const seg = p.cum[hi] - p.cum[lo] || 1;
  const t = (s - p.cum[lo]) / seg;
  const ax = p.pts[lo * 2], az = p.pts[lo * 2 + 1], bx = p.pts[hi * 2], bz = p.pts[hi * 2 + 1];
  out.x = ax + (bx - ax) * t;
  out.z = az + (bz - az) * t;
  const tl = hypot2(bx - ax, bz - az) || 1;
  out.tx = (bx - ax) / tl;
  out.tz = (bz - az) / tl;
}

/** Can a tower stand here? Not on the road, not in the chasm, not on steep ground, inside the board. */
export function canBuild(map: MapData, x: number, z: number): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  if (Math.abs(x) > 88 || Math.abs(z) > 88) return false;
  if (hypot2(x - FORTRESS.x, z - FORTRESS.z) < FORTRESS.r + 3) return false;
  const h = heightAt(map, x, z);
  if (h < CHASM_FLOOR + 10) return false;
  for (let a = 0; a < 6; a++) {
    const ox = Math.cos(a) * 1.6, oz = Math.sin(a) * 1.6;
    if (roadAt(map, x + ox, z + oz) > 0.2) return false;
    if (Math.abs(heightAt(map, x + ox, z + oz) - h) > 1.6) return false;
  }
  return true;
}
