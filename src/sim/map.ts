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
  layout: number; // index into LAYOUTS
  /** which of the layout's roads exist, for a level that needs fewer (game/levels.ts); missing: all */
  roads?: number[];
  heights: Float32Array; // (GRID+1)^2
  paths: Path[];
  roadMask: Float32Array; // (GRID+1)^2, 1 on the road
  chasmZ: (x: number) => number;
  /** gorge half-width at x (metres); with `chasm` the renderer mirrors the gorge exactly */
  chasmHalfWidth: (x: number) => number;
  /** chasm shape: z = z0 + sin(x*f1 + phase)*a1 + sin(x*f2)*a2, half-width = w0 + fbm(x*0.08, 3, seed+11)*wVar */
  chasm: ChasmShape;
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

type Pt = [number, number];

/** points on a circle around (cx, cz): angles in degrees, x = cx + r cos a, z = cz + r sin a (decreasing a = clockwise seen from above, +z up) */
function arc(cx: number, cz: number, r: number, a0: number, a1: number, step = 30): Pt[] {
  const out: Pt[] = [];
  const n = Math.max(1, Math.round(Math.abs(a1 - a0) / step));
  for (let i = 0; i <= n; i++) {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    out.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
  }
  return out;
}

/**
 * A looping road (prolate trochoid) starting at (x0, z0) heading `deg` (0 = +x, 90 = +z): it advances `adv` metres
 * per radian while swinging out `d` > adv metres to the left (side 1) or right (side -1), so every turn loops back
 * over itself in an at-grade crossing. Ends heading `deg` again, 2*pi*adv*turns metres further on.
 */
function loops(x0: number, z0: number, deg: number, adv: number, d: number, turns: number, side: 1 | -1 = 1, perTurn = 10): Pt[] {
  const hx = Math.cos((deg * Math.PI) / 180), hz = Math.sin((deg * Math.PI) / 180);
  const nx = -hz * side, nz = hx * side;
  const out: Pt[] = [];
  const steps = Math.round(turns * perTurn);
  for (let i = 0; i <= steps; i++) {
    const t = Math.PI + (i / steps) * turns * Math.PI * 2;
    const u = adv * (t - Math.PI) - d * Math.sin(t), v = d * (1 + Math.cos(t));
    out.push([x0 + hx * u + nx * v, z0 + hz * u + nz * v]);
  }
  return out;
}

// every road ends on the fortress gate, approached head-on from the north
const GATE: Pt[] = [[0, -50], [0, -58], [0, -66]];

export interface ChasmShape { z0: number; a1: number; f1: number; phase: number; a2: number; f2: number; w0: number; wVar: number }

export interface LayoutDef {
  name: string;
  /** one-line tactical identity for menus */
  blurb: string;
  /** control polylines, spawn first, gate last (Catmull-Rom through them) */
  roads: Pt[][];
  /** domain-warp amplitude multiplier for per-seed variety (1 = the classic ±5 m) */
  jitter: number;
  /** extra ground height (a mountainside, a hill) added to terrain and road bed alike */
  lift?: (x: number, z: number) => number;
  /**
   * Enemy health multiplier that evens out coverage between layouts. Set from the metres of the worst-covered
   * road inside 16 m of a tower, for the dozen best spots: The Ring ~60, The Funnel ~35, most maps 16-25, The
   * Coil and The Serpent 9-14.
   */
  hpMul: number;
  /** the hosts share most of one road, so waves are themed whole rather than per road */
  sharedRoad?: boolean;
  /** gorge overrides (centre z, wave amplitudes, width); defaults are the classic gorge */
  chasm?: Partial<Omit<ChasmShape, 'phase'>>;
}

// one switchback road down the western mountainside: three legs, two hairpins, then a straight run at the bridge
const DESCENT: Pt[] = [[-99, 86], [-84, 86], [-44, 86], ...arc(-36, 78, 8, 90, -90, 45), [-50, 70], [-68, 70],
  ...arc(-76, 62, 8, 90, 270, 45), [-58, 54], [-42, 54], ...arc(-40, 46, 8, 90, 0, 45), [-32, 38], [-30, 16], [-30, -8], [-32, -24], [-20, -40], ...GATE];

export const LAYOUTS: LayoutDef[] = [
  {
    name: 'The Three Roads',
    blurb: 'Three winding roads, three bridges: spread your towers or hold the gate where they meet.',
    jitter: 1, hpMul: 1,
    roads: [
      [[-92, 92], [-74, 74], [-56, 80], [-40, 68], [-48, 52], [-34, 42], [-30, 16], [-32, -8], [-46, -22], [-38, -38], [-18, -44], ...GATE],
      [[94, 88], [76, 70], [56, 62], [44, 72], [30, 60], [32, 42], [30, 16], [32, -8], [42, -26], [28, -40], [12, -44], ...GATE],
      [[4, 98], [6, 80], [-10, 66], [4, 54], [0, 42], [0, 16], [0, -10], [10, -22], [-6, -34], ...GATE],
    ],
  },
  {
    name: 'The Serpent',
    blurb: 'One long road snakes in deep S-bends from rim to gate; short mountain flanks punish an all-in centre.',
    jitter: 0.6, hpMul: 0.95,
    roads: [
      [[-94, 56], [-82, 40], [-74, 40], [-70, 16], [-72, -6], [-64, -26], [-50, -42], [-24, -48], ...GATE],
      [[94, 56], [82, 40], [74, 40], [70, 16], [72, -6], [64, -26], [50, -42], [24, -48], ...GATE],
      [[0, 98], [-6, 90], [-40, 86], [-52, 76], [-40, 68], [0, 70], [40, 68], [52, 58], [40, 50], [10, 48], [-4, 40],
        [-6, 16], [-4, -8], [12, -14], [36, -16], [42, -24], [32, -32], [-8, -32], [-16, -38], [-10, -45], ...GATE],
    ],
  },
  {
    name: 'The Funnel',
    blurb: 'Three bridges, then the hosts pour into one twisting trunk: blasts are at their best here, but nothing else stops them.',
    jitter: 0.8, hpMul: 1.1,
    roads: [
      [[-90, 92], [-66, 74], [-52, 56], [-46, 40], [-44, 16], [-42, -8], [-26, -14], [-6, -16], [14, -22], [22, -32], [8, -40], ...GATE],
      [[90, 92], [66, 74], [52, 56], [46, 40], [44, 16], [42, -8], [26, -14], [-6, -16], [14, -22], [22, -32], [8, -40], ...GATE],
      [[0, 98], [-8, 80], [8, 64], [-2, 48], [0, 38], [0, 16], [-2, -6], [-6, -16], [14, -22], [22, -32], [8, -40], ...GATE],
    ],
  },
  {
    name: 'The Crossing',
    blurb: 'Two roads braid over each other at two crossroads; a tower on a crossing hits both hosts twice.',
    jitter: 0.6, hpMul: 1,
    roads: [
      [[-92, 92], [-64, 84], [-30, 72], [0, 62], [26, 52], [38, 40], [36, 16], [36, -6], [20, -18], [0, -26], [-20, -34], [-26, -44], [-10, -46], ...GATE],
      [[92, 92], [64, 84], [30, 72], [0, 62], [-26, 52], [-38, 40], [-36, 16], [-36, -6], [-20, -18], [0, -26], [20, -34], [26, -44], [10, -46], ...GATE],
      [[0, 98], [-2, 84], [0, 62], [2, 48], [0, 40], [0, 16], [0, -8], [0, -26], [0, -40], ...GATE],
    ],
  },
  {
    name: 'The Coil',
    blurb: 'The main road loops over itself three times; towers inside a loop shoot the same host on every lap.',
    jitter: 0.3, hpMul: 0.95,
    roads: [
      [[-97, 58], [-90, 50], ...loops(-82, 46, 0, 7.5, 17, 2), [26, 46], [36, 42], [40, 36], [38, 16], [36, -6],
        ...loops(30, -12, 180, 5, 12, 1, 1), [-12, -14], [-24, -24], [-22, -40], [-8, -46], ...GATE],
      [[94, 70], [80, 62], [70, 50], [64, 40], [62, 16], [60, -8], [54, -30], [38, -42], [16, -46], ...GATE],
    ],
  },
  {
    name: 'The Ring',
    blurb: 'Every host must circle a walled hill before the gate: the hill sees the whole ring, the ring sees every tower.',
    jitter: 0.3, hpMul: 1.3, sharedRoad: true,
    lift: (x, z) => 5 * (1 - smoothstep(4, 11, hypot2(x - 14, z + 30))),
    roads: [
      [[-92, 88], [-70, 70], [-56, 56], [-44, 40], [-40, 16], [-36, -6], [-20, -14], ...arc(14, -30, 15, 90, -450, 30), [4, -47], [0, -54], [0, -60], [0, -66]],
      [[2, 98], [-8, 80], [6, 62], [-4, 44], [-6, 16], [-8, -4], [-6, -12], ...arc(14, -30, 15, 90, -450, 30), [4, -47], [0, -54], [0, -60], [0, -66]],
      [[92, 88], [72, 72], [58, 56], [50, 40], [48, 16], [44, -6], [34, -18], ...arc(14, -30, 15, 0, -450, 30), [4, -47], [0, -54], [0, -60], [0, -66]],
    ],
  },
  {
    name: 'The Descent',
    blurb: 'Two roads zig-zag down a terraced mountainside: the high terraces outrange everything, the hairpins are killing floors.',
    jitter: 0.4, hpMul: 1,
    lift: (x, z) => 16 * smoothstep(38, 92, z) * (0.85 + 0.15 * smoothstep(0, 60, Math.abs(x))),
    roads: [
      DESCENT,
      DESCENT.map(([x, z]): Pt => [-x, z]),
    ],
  },
  {
    name: 'The Braid',
    blurb: 'All three hosts knot at a single bridge, then unravel around two islands: break the bridge or garrison the isles.',
    jitter: 0.5, hpMul: 1.05,
    roads: [
      [[-92, 90], [-70, 78], [-40, 74], [-22, 60], [-6, 50], [0, 40], [0, 16], [0, -8], [-14, -16], [-30, -26], [-30, -40], [-12, -46], ...GATE],
      [[0, 98], [10, 84], [-4, 68], [2, 54], [0, 40], [0, 16], [0, -8], [2, -22], [-2, -36], ...GATE],
      [[92, 90], [70, 78], [40, 74], [22, 60], [6, 50], [0, 40], [0, 16], [0, -8], [14, -16], [30, -26], [30, -40], [12, -46], ...GATE],
    ],
  },
];
/** where a road's rift opens, as seen by the default camera (looking north at the gate) */
export const roadName = (p: Path): string => (p.spawn.x < -40 ? 'West' : p.spawn.x > 40 ? 'East' : 'South');
export const LAYOUT_NAMES = LAYOUTS.map((l) => l.name);
export const LAYOUT_BLURBS = LAYOUTS.map((l) => l.blurb);
/** the layout a seed plays on when none is chosen (seed 7 and seeds <= 1 keep the classic Three Roads) */
export const layoutIndex = (seed: number) => (seed === 7 || seed <= 1 ? 0 : ((Math.imul(seed ^ 0x9e37, 2654435761) >>> 0) % 7919) % LAYOUTS.length);
const normLayout = (l: number) => ((Math.floor(l) % LAYOUTS.length) + LAYOUTS.length) % LAYOUTS.length;

export function generateMap(seed = 1, biome: BiomeId = 'barrows', layout = layoutIndex(seed), roads?: number[]): MapData {
  layout = Number.isFinite(layout) ? normLayout(layout) : layoutIndex(seed);
  const def = LAYOUTS[layout];
  const lift = def.lift ?? (() => 0);
  // a smooth per-seed domain warp: shared control points warp identically, so merged trunks stay merged;
  // spawns and the gate approach stay put
  const warp = ([x, z]: Pt, i: number, n: number): Pt => {
    if (i === 0 || i === n - 1) return [x, z];
    const k = def.jitter * smoothstep(-50, -38, z) * (1 - smoothstep(90, 97, Math.max(Math.abs(x), Math.abs(z))));
    return [x + (fbm(x * 0.05, z * 0.05, seed) - 0.5) * 10 * k, z + (fbm(z * 0.05, x * 0.05, seed + 9) - 0.5) * 6 * k];
  };
  const paths: Path[] = (roads ? roads.map((k) => def.roads[k]) : def.roads).map((ctrl, id) => {
    const warped = ctrl.map((p, i) => warp(p, i, ctrl.length));
    const s = samplePath(warped);
    return { id, ...s, spawn: { x: warped[0][0], z: warped[0][1] } };
  });

  const chasm: ChasmShape = { z0: 14, a1: 7, f1: 0.045, a2: 2.5, f2: 0.11, w0: 6.5, wVar: 4, ...def.chasm, phase: seed };
  const chasmZ = (x: number) => chasm.z0 + Math.sin(x * chasm.f1 + chasm.phase) * chasm.a1 + Math.sin(x * chasm.f2) * chasm.a2;
  const chasmHalfWidth = (x: number) => chasm.w0 + fbm(x * 0.08, 3, seed + 11) * chasm.wVar;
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

  // a bridge wherever a road crosses the chasm centreline (loops may cross more than once);
  // roads sharing a crossing share one bridge
  const bridges: MapData['bridges'] = [];
  for (const p of paths) {
    const n = p.pts.length / 2;
    for (let i = 1; i < n; i++) {
      const a = p.pts[i * 2 - 1] - chasmZ(p.pts[i * 2 - 2]);
      const b = p.pts[i * 2 + 1] - chasmZ(p.pts[i * 2]);
      if (a * b > 0 || Math.abs(p.pts[i * 2]) > 92) continue;
      const x = p.pts[i * 2], z = p.pts[i * 2 + 1];
      if (bridges.some((br) => hypot2(br.x - x, br.z - z) < 6)) continue;
      const angle = Math.atan2(p.pts[i * 2] - p.pts[i * 2 - 2], p.pts[i * 2 + 1] - p.pts[i * 2 - 1]);
      bridges.push({ x, z, halfWidth: 3.2, halfLength: 11, angle });
    }
  }

  for (let gz = 0; gz <= GRID; gz++) for (let gx = 0; gx <= GRID; gx++) {
    const x = gx * CELL - MAP_HALF, z = gz * CELL - MAP_HALF;
    const k = gz * N + gx;
    // rolling hills + ridges, terraced into cliffs for that layered highland look
    const n1 = fbm(x * 0.018, z * 0.018, seed, 5);
    const ridge = 1 - Math.abs(fbm(x * 0.03 + 40, z * 0.03, seed + 3, 4) * 2 - 1);
    const up = lift(x, z);
    let h = n1 * 16 + ridge * ridge * 9 - 6 + up;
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
    const roadH = Math.min(h, 0.4 + fbm(x * 0.02, z * 0.02, seed + 7) * 1.2 + up);
    const bank = smoothstep(3.2, 13, d);
    if (fd > FORTRESS.r - 3) h = lerp(roadH, Math.max(h, roadH), bank);
    roadMask[k] = 1 - smoothstep(2.6, 4.2, d);
    // the chasm: a jagged gorge across the board; roads cross on bridges
    const cz = chasmZ(x);
    const cw = chasmHalfWidth(x);
    const cd = Math.abs(z - cz);
    if (cd < cw + 4 && Math.abs(x) < 96) {
      const depth = 1 - smoothstep(cw - 1.5, cw + 3, cd);
      const onBridge = d < 3.4;
      if (!onBridge) h = lerp(h, CHASM_FLOOR + fbm(x * 0.2, z * 0.2, seed) * 4, depth);
      else roadMask[k] = 1;
    }
    heights[k] = h;
  }
  return { seed, biome, layout, roads, heights, paths, roadMask, chasmZ, chasmHalfWidth, chasm, bridges };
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
