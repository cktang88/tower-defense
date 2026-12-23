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
  /** the rift it comes from: several routes of one road share it (LayoutDef.forks) */
  road: number;
  pts: Float32Array; // x,z pairs sampled every ~1m
  y: Float32Array; // height of the road surface at each point
  /** 1 where the road runs on the second storey: on a deck over the ground (MapData.over); else 0 */
  lvl: Uint8Array;
  cum: Float32Array; // cumulative length at each point
  /** which way each stretch runs: tx, tz, exactly as pathPoint() works them out */
  dir: Float64Array;
  length: number;
  spawn: { x: number; z: number };
}

/** The second storey: road decks standing over the ground, on the same grid as the heights. */
export interface Over {
  /** surface height of the nearest deck; meaningless where d > 4 */
  y: Float32Array;
  /** metres to its edge, negative inside, 99 where there is none near */
  d: Float32Array;
  decks: Deck[];
}
/** one unbroken stretch of second storey, for whoever builds it in stone: x, z, y triplets about a metre apart, a little of the ordinary road at both ends included */
export interface Deck { /** half its width, metres */ half: number; pts: number[] }
/** where a road splits: at arc length s of route routes[0] foes may still change to the other; `join` metres on, both are one road again */
export interface Fork { road: number; routes: number[]; s: number; join: number; x: number; z: number }

/** half the width of a deck, parapets left out; how thick its stone is; levels further apart than LEVEL_GAP have stone between them */
export const DECK_HALF = 3.6, DECK_THICK = 1.2, LEVEL_GAP = 3;

export type BiomeId = 'barrows' | 'frost' | 'inferno';

export interface MapData {
  seed: number;
  biome: BiomeId;
  layout: number; // index into LAYOUTS
  /** which of the layout's roads exist, for a level that needs fewer (game/levels.ts); missing: all */
  roads?: number[];
  heights: Float32Array; // (GRID+1)^2
  /** every route: first one for each road, then the other ways round the forks */
  paths: Path[];
  /** how many roads (rifts) there are: paths[0 .. rifts - 1] */
  rifts: number;
  forks: Fork[];
  /** a gate stands in each way round the forks, one of them shut (World.gate) */
  gates: boolean;
  /** null on maps where no road crosses above or below another */
  over: Over | null;
  /** of the layout as it was built (an opening level may play an older version of it) */
  hpMul: number; sharedRoad: boolean; rev: number;
  roadMask: Float32Array; // (GRID+1)^2, 1 on the road
  chasmZ: (x: number) => number;
  /** gorge half-width at x (metres); with `chasm` the renderer mirrors the gorge exactly */
  chasmHalfWidth: (x: number) => number;
  /** chasm shape: z = z0 + sin(x*f1 + phase)*a1 + sin(x*f2)*a2, half-width = w0 + fbm(x*0.08, 3, seed+11)*wVar */
  chasm: ChasmShape;
  landmarks: Landmark[]; walls: [x: number, z: number][][];
  /** ground taken by landmarks and walls */ blocked: { x: number; z: number; r: number }[]; /** what flyers go round: landmarks, the towers of a wall */ tall: { x: number; z: number; r: number }[];
  bridges: { x: number; z: number; halfWidth: number; halfLength: number; angle: number }[];
}

// Catmull-Rom through control points, resampled at ~1m spacing
function samplePath(ctrl: Pt[]): { pts: Float32Array; cum: Float32Array; dir: Float64Array; length: number; rise: Float32Array | null; lvl: Uint8Array } {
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
  const out: number[] = [raw[0], raw[1]], from = [0];
  let acc = 0;
  for (let i = 2; i < raw.length; i += 2) {
    const dx = raw[i] - out[out.length - 2], dz = raw[i + 1] - out[out.length - 1];
    const d = hypot2(dx, dz);
    acc = d;
    if (acc >= 1 || i === raw.length - 2) { out.push(raw[i], raw[i + 1]); from.push(i / 80); }
  }
  const pts = new Float32Array(out);
  const n = pts.length / 2;
  const cum = new Float32Array(n);
  for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + hypot2(pts[i * 2] - pts[i * 2 - 2], pts[i * 2 + 1] - pts[i * 2 - 1]);
  const dir = new Float64Array(n * 2); headings(pts, dir);
  // heights: straight between the control points that name one, with the kinks rounded off
  const lvl = new Uint8Array(n);
  let rise: Float32Array | null = null;
  if (ctrl.some((c) => c.length > 2)) {
    const ks: [number, number][] = [];
    ctrl.forEach((c, i) => { if (c[2] !== undefined) { let k = from.findIndex((f) => f >= i); if (k < 0) k = n - 1; ks.push([cum[k], c[2]]); } });
    const at = (q: number) => { let j = 0; while (j < ks.length - 1 && ks[j + 1][0] < q) j++; const a = ks[j], b = ks[Math.min(ks.length - 1, j + 1)]; return lerp(a[1], b[1], clamp((q - a[0]) / (b[0] - a[0] || 1), 0, 1)); };
    rise = new Float32Array(n);
    for (let i = 0; i < n; i++) { let q = 0; for (let k = -6; k <= 6; k++) q += at(cum[i] + k); rise[i] = q / 13; }
    for (let i = 0; i < n; i++) { const a = Math.min(ctrl.length - 2, Math.floor(from[i])); lvl[i] = ctrl[a][3] && ctrl[a + 1][3] ? 1 : 0; }
  }
  return { pts, cum, dir, length: cum[n - 1], rise, lvl };
}

function headings(pts: Float32Array, dir: Float64Array): void {
  for (let i = 0; i < pts.length / 2 - 1; i++) {
    const dx = pts[i * 2 + 2] - pts[i * 2], dz = pts[i * 2 + 3] - pts[i * 2 + 1], l = hypot2(dx, dz) || 1;
    dir[i * 2] = dx / l; dir[i * 2 + 1] = dz / l;
  }
}

/** A stone bridge is straight, so the road over the gorge is too: nobody walks on the air beside it. The bend is taken on the banks. */
function straighten(paths: Path[], chasmZ: (x: number) => number, half: (x: number) => number): void {
  const EASE = 11, lines: number[][] = []; // x, z, and the way it runs: roads that share a bridge share its line
  for (const p of paths) {
    const q = p.pts, n = q.length / 2, over = (i: number, more: number): boolean => i >= 0 && i < n && Math.abs(q[i * 2 + 1] - chasmZ(q[i * 2])) < half(q[i * 2]) + more;
    let moved = false;
    for (let i = 1; i < n; i++) {
      if ((q[i * 2 - 1] - chasmZ(q[i * 2 - 2])) * (q[i * 2 + 1] - chasmZ(q[i * 2])) > 0 || Math.abs(q[i * 2]) > 92 || p.lvl[i] || half(q[i * 2]) < 0) continue;
      let a = i, b = i; while (over(a - 1, 4) && i - a < 24) a--; while (over(b + 1, 4) && b - i < 24) b++;
      if (p.lvl[a] || p.lvl[b]) continue;
      let l = lines.find((o) => hypot2(o[0] - q[i * 2], o[1] - q[i * 2 + 1]) < 6);
      if (!l) { const dx = q[b * 2] - q[a * 2], dz = q[b * 2 + 1] - q[a * 2 + 1], d = hypot2(dx, dz) || 1; lines.push(l = [(q[a * 2] + q[b * 2]) / 2, (q[a * 2 + 1] + q[b * 2 + 1]) / 2, dx / d, dz / d]); }
      for (let k = Math.max(1, a - EASE); k <= Math.min(n - 2, b + EASE); k++) {
        if (p.lvl[k]) continue;
        const w = k < a ? smoothstep(a - EASE, a, k) : k > b ? 1 - smoothstep(b, b + EASE, k) : 1, u = (q[k * 2] - l[0]) * l[3] - (q[k * 2 + 1] - l[1]) * l[2]; // how far off the line
        q[k * 2] -= u * l[3] * w; q[k * 2 + 1] += u * l[2] * w;
      }
      moved = true; i = b + 1;
    }
    if (!moved) continue;
    for (let i = 1; i < n; i++) p.cum[i] = p.cum[i - 1] + hypot2(q[i * 2] - q[i * 2 - 2], q[i * 2 + 1] - q[i * 2 - 1]);
    headings(q, p.dir); p.length = p.cum[n - 1];
  }
}

/** x, z, then for roads that leave the ground: metres above the ordinary road bed, and 1 where it is on a deck (both ends of the stretch) */
type Pt = [x: number, z: number, rise?: number, storey?: 0 | 1];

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

/** an arc whose radius goes from r0 to r1 and which climbs through the given heights, evenly spaced over it */
function winding(cx: number, cz: number, r0: number, r1: number, a0: number, a1: number, ...rise: number[]): Pt[] {
  const n = Math.round(Math.abs(a1 - a0) / 30);
  return arc(cx, cz, 1, a0, a1).map(([x, z], i): Pt => {
    const f = i / n, r = r0 + (r1 - r0) * smoothstep(0.35, 1, f), q = f * (rise.length - 1), j = Math.min(rise.length - 2, Math.floor(q));
    return [cx + (x - cx) * r, cz + (z - cz) * r, rise[j] + (rise[j + 1] - rise[j]) * (q - j)];
  });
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

export interface ChasmShape {
  z0: number; a1: number; f1: number; phase: number; a2: number; f2: number; w0: number; wVar: number;
  /** metres north per metre east */ tilt: number;
  /** where it ends in the west and in the east (beyond the board: it does not) */ x0: number; x1: number;
  /** filled up to this height (a lake, a moat; lava in the last act); null: an abyss. To the sim both are the end of whoever falls in */ water: number | null;
}
/** a landmark's z when it stands in the gorge, wherever that runs on this seed */
export const GORGE = 999;
/** one big thing to know a map by; nobody builds within `r` of it */
export interface Landmark { kind: 'gatehouse' | 'mill' | 'skeleton' | 'sword' | 'tree' | 'colossus'; x: number; z: number; ry?: number; r: number }

/** `h` below 0: an arm of the gorge. Flat up to `top` metres from its middle, gone at `foot`; `squeeze` below 1 makes it longer from east to west */
export interface Hill { x: number; z: number; h: number; top: number; foot: number; squeeze?: number; /** a bastion: walled up right beside the road instead of sloping down to it */ wall?: boolean }
export interface LayoutDef {
  name: string;
  /** one-line tactical identity for menus */
  blurb: string;
  /** control polylines, spawn first, gate last (Catmull-Rom through them) */
  roads: Pt[][];
  /** other ways round for a road: the same control points up to the fork and after the join, its own between. They count as one road */
  forks?: { road: number; way: Pt[] }[];
  /** a gate stands in each way round the fork; one is shut at a time (World.gate) */
  gates?: boolean;
  /** half width of this map's decks; missing: DECK_HALF */
  deckHalf?: number;
  /** flat-topped knolls to build on, metres above the road bed; a road is cut through them */
  hills?: Hill[];
  /** counts up when the layout is rebuilt, so that a run saved before can be helped onto the new ground (Game.loadSave) */
  rev?: number;
  /** the version of this map the opening levels were made on (they ask for single roads) */
  classic?: Pick<LayoutDef, 'roads' | 'jitter' | 'hpMul' | 'lift' | 'sharedRoad'>;
  /** domain-warp amplitude multiplier for per-seed variety (1 = the classic ±5 m) */
  jitter: number;
  /** extra ground height (a mountainside, a hill) added to terrain and road bed alike */
  lift?: (x: number, z: number) => number;
  /**
   * Enemy health multiplier that evens out coverage between layouts. Set from the metres of the worst-covered
   * road inside 16 m of a tower, for the dozen best spots: The Ring ~60, The Quarry ~45, The
   * Descent between the two, most maps 16-25, The
   * Coil and The Serpent 9-14.
   */
  hpMul: number;
  /** the hosts share most of one road, so waves are themed whole rather than per road */
  sharedRoad?: boolean;
  /** gorge overrides (centre z, wave amplitudes, width, slant, ends, water); defaults are the classic gorge */
  chasm?: Partial<ChasmShape>;
  landmarks?: Landmark[];
  /** town walls, corner to corner; nobody builds on them */
  walls?: [x: number, z: number][][];
}

// one switchback road down the western mountainside: three legs, two hairpins, then a straight run at the bridge
const DESCENT: Pt[] = [[-99, 86], [-84, 86], [-44, 86], ...arc(-36, 78, 8, 90, -90, 45), [-50, 70], [-68, 70],
  ...arc(-76, 62, 8, 90, 270, 45), [-58, 54], [-42, 54], ...arc(-40, 46, 8, 90, 0, 45), [-32, 38], [-30, 16], [-30, -8], [-32, -24], [-20, -40], ...GATE];

// The Descent: a mountain with one road wound round it. Both hosts come over viaducts to its top and go down together, under both viaducts.
/** its summit, how much wider than deep it is, and the height the hosts arrive at */
const PEAK = { x: 0, z: 48, wide: 1.35, top: 17 };
/** a point of the winding road: `f` 0 where the east viaduct comes in .. 1 where it leaves for the gorge. Clockwise from above, ever wider and lower */
const wound = (f: number): Pt => {
  const a = ((30 - 390 * f) * Math.PI) / 180, r = 17 + 14 * smoothstep(0, 0.8, f);
  return [PEAK.x + Math.cos(a) * r * PEAK.wide, PEAK.z + Math.sin(a) * r, PEAK.top * (1 - Math.min(1, f / 0.93))];
};
const WOUND: Pt[] = [...Array.from({ length: 14 }, (_, i) => wound(i / 13)), [41, 36, 0], [39, 14], [35, -12, 0], [21, -22], [-2, -21], [-18, -27], [-20, -39], [-9, -46], ...GATE];
const TOP = PEAK.top;
/** the crag on it: three broken terraces, none right above the other, and the bastion on the east side between the two turns */
const CROWN: Hill[] = [
  { x: 0, z: 47, h: TOP + 4.5, top: 9.6, foot: 12.2, squeeze: 0.64 }, { x: 3, z: 48, h: TOP + 9, top: 5.6, foot: 7.4, squeeze: 0.62 }, { x: -1.5, z: 46.8, h: TOP + 13.5, top: 2.7, foot: 4.4, squeeze: 0.62 },
  { x: 31.7, z: 47, h: TOP - 0.5, top: 5.2, foot: 7, squeeze: 1.1, wall: true },
];

// The Braid: three rifts, one road, two ways round the ravine
const STRANDS: Pt[][] = [[[-92, 90], [-70, 80], [-46, 82], [-24, 80], [-8, 74]], [[0, 98], [8, 88], [2, 80]], [[92, 90], [70, 80], [46, 82], [24, 80], [8, 74]]];
const WEST_WAY: Pt[] = [[0, 66], [0, 59], [-13, 54], [-28, 50], [-35, 38], [-32, 16], [-34, -3], [-28, -18], [-15, -29], [-5, -39]];
const EAST_WAY: Pt[] = [[0, 66], [0, 59], [11, 54, 0], [21, 48, 2.5], [30, 38, 6, 1], [31, 22, 7, 1], [26, 6, 7, 1], [22, -4, 6, 1], [18, -15, 2.5], [14, -28, 0], [5, -39]];
const KNOT: Pt[] = [[0, -46], [0, -52], [0, -58], [0, -66]];

// The Quarry: a pit with two ramps, each half a turn, one behind the other. The haul road leaves the floor under the second one.
const PIT = { x: 0, z: 54, wide: 1.36 }, RIM = 14;
/** half a turn down the pit, clockwise from above, from angle `a0`; it starts to fall at `from` (0..1), and is a bridge between `b0` and `b1` */
const ramp = (a0: number, from: number, b0 = 2, b1 = 2): Pt[] => Array.from({ length: 9 }, (_, i): Pt => {
  const f = i / 8, a = ((a0 - 180 * f) * Math.PI) / 180, r = 32 - 12 * f, up = RIM * (1 - Math.max(0, f - from) / (1.3 - from));
  return f >= b0 && f <= b1 ? [PIT.x + Math.cos(a) * r * PIT.wide, PIT.z + Math.sin(a) * r, up, 1] : [PIT.x + Math.cos(a) * r * PIT.wide, PIT.z + Math.sin(a) * r, up];
});
const HAUL: Pt[] = [[0, 43, 0], [0, 32, 0], [0, 20, 0], [-1, 2, 0], [-4, -10], [-16, -15], [-20, -26], [-8, -33], [10, -32], [20, -38], [10, -47], ...GATE];
const QUARRY: Hill[] = [
  { x: 0, z: 58, h: RIM, top: 46, foot: 60, squeeze: 0.8 }, { x: PIT.x, z: PIT.z, h: 7, top: 21, foot: 25, squeeze: 1 / PIT.wide }, { x: PIT.x, z: PIT.z, h: 0.3, top: 11, foot: 15, squeeze: 1 / PIT.wide },
  { x: -13.5, z: 38, h: 7, top: 5, foot: 6, wall: true }, { x: 16, z: 33.5, h: 7, top: 5, foot: 6, squeeze: 0.8, wall: true }, // two benches cut into the wall beside the way out
];

// The Two Gates: three rifts, one road, and behind a gatehouse two ways that cross each other twice, a street below and a rampart above
const HOSTS: Pt[][] = [[[-95, 70], [-76, 74], [-52, 84], [-28, 84], [-9, 78]], [[0, 98], [3, 90], [1, 82]], [[95, 70], [76, 74], [52, 84], [28, 84], [9, 78]]];
const LOW_WAY: Pt[] = [[0, 72], [0, 65], [-11, 58], [-26, 53], [-33, 43, 0], [-29, 31, -1.5], [-16, 26, -3], [0, 27, -3], [15, 27, -1.5], [23, 20, 0], [25, 4], [24, -10], [14, -19.3, -1.5], [-2, -19.3, -3], [-18, -21, -1.5], [-28, -29, 0], [-25, -40], [-11, -46], [0, -52], [0, -58], [0, -66]];
const HIGH_WAY: Pt[] = [[0, 72], [0, 65], [11, 58, 0], [30, 56, 2], [39, 47, 4], [31, 38, 6], [19, 38, 7.5], [8, 37, 7.5, 1], [-2, 29, 7.5, 1], [-10, 19, 7.5, 1], [-14, 6, 7.5, 1], [-13, -8, 7.5, 1], [-7, -18, 7.5, 1], [2, -27, 7, 1], [13, -29, 5.5], [25, -33, 3], [26, -42, 1], [14, -48, 0], [0, -52], [0, -58], [0, -66]];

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
    landmarks: [{ kind: 'colossus', x: 15, z: GORGE, r: 0 }],
  },
  {
    name: 'The Two Gates',
    blurb: 'One gate stands open, the other is shut, and after every wave they change over. Build where a tower sees both ways.',
    rev: 2, jitter: 0.2, hpMul: 0.95, sharedRoad: true, deckHalf: 3, gates: true, chasm: { z0: 4, a1: 0, a2: 0.5, w0: 6, wVar: 2, water: -2.2 }, // the moat
    landmarks: [{ kind: 'gatehouse', x: 0, z: 51.5, r: 6.6 }],
    walls: [[[-12.6, 63.6], [-22, 68], [-39, 67], [-53, 58], [-60, 41], [-58, 20]], [[12.4, 63.6], [22, 68], [41, 67], [56, 58], [63, 41], [61, 20]], [[-8.4, 53.6], [-4, 52.4]], [[8.6, 53.6], [4, 52.4]]],
    hills: [{ x: -12, z: 42, h: 7, top: 6, foot: 11, squeeze: 0.8 }, { x: 4, z: -8, h: 7, top: 6, foot: 11 }, { x: -9, z: -32, h: 5, top: 5, foot: 9, squeeze: 0.8 }, { x: 38, z: 27, h: 7, top: 5, foot: 9 }],
    roads: HOSTS.map((h) => [...h, ...LOW_WAY]),
    forks: HOSTS.map((h, road) => ({ road, way: [...h, ...HIGH_WAY] })),
  },
  {
    name: 'The Quarry',
    blurb: 'Two hosts wind down two ramps into one pit. Build on the rim and the terraces: up there every tower reaches further.',
    rev: 2, jitter: 0.2, hpMul: 1.1, sharedRoad: true, deckHalf: 3.2,
    hills: [...QUARRY, { x: -20, z: -1, h: -1, top: 10, foot: 14 }, { x: 17, z: 2, h: -1, top: 9, foot: 13 }],
    chasm: { z0: 3, a1: 1.5, w0: 6, x0: -44, x1: 38, water: -3 }, // the lowest part of the pit is flooded
    roads: [
      [[-97, 80, RIM], [-84, 76, RIM], [-68, 68, RIM], ...ramp(180, 0.12), [25, 47], [14, 43, 0], ...HAUL],
      [[97, 80, RIM], [84, 74, RIM], [68, 64, RIM], ...ramp(360, 0.62, 0.37, 0.63), [-26, 63], [-15, 67], [-4, 63, 0], [0, 54], ...HAUL],
    ],
  },
  {
    name: 'The Crossing',
    blurb: 'Two roads change places twice, one on a viaduct, the other through the gate beneath it.',
    rev: 2, jitter: 0.4, hpMul: 1,
    chasm: { z0: 13, a1: 3, tilt: 0.2 }, landmarks: [{ kind: 'skeleton', x: 1, z: GORGE, ry: -0.2, r: 0 }],
    // a knoll at deck height on each side of both crossings
    hills: [{ x: 6, z: 80, h: 7, top: 6, foot: 14 }, { x: -4, z: 44, h: 6.5, top: 6, foot: 13 }, { x: 5, z: -11, h: 5.5, top: 4.5, foot: 11 }, { x: 0, z: -42, h: 2, top: 4, foot: 10 }],
    roads: [
      [[-92, 92], [-66, 85, 0], [-36, 76, 4], [-19, 69, 6.6, 1], [0, 62, 6.6, 1], [19, 55, 6.6, 1], [32, 47, 3], [41, 36, 0], [40, 16], [41, -8, 0], [28, -17, -2.5], [12, -23, -4], [0, -28, -4], [-13, -34, -3], [-27, -40, 0], [-22, -48], [-10, -49], ...GATE],
      [[92, 92], [66, 85, 0], [36, 76, -1], [14, 67, -3], [0, 62, -3], [-14, 57, -3], [-32, 48, 0], [-41, 36, 0], [-40, 16], [-42, -7, 0], [-31, -15, 3], [-16, -21, 5.6, 1], [0, -28, 5.6, 1], [15, -35, 5.6, 1], [28, -41, 3], [23, -49, 0.8], [10, -50, 0], ...GATE],
    ],
    classic: {
      jitter: 0.6, hpMul: 1,
      roads: [
        [[-92, 92], [-64, 84], [-30, 72], [0, 62], [26, 52], [38, 40], [36, 16], [36, -6], [20, -18], [0, -26], [-20, -34], [-26, -44], [-10, -46], ...GATE],
        [[92, 92], [64, 84], [30, 72], [0, 62], [-26, 52], [-38, 40], [-36, 16], [-36, -6], [-20, -18], [0, -26], [20, -34], [26, -44], [10, -46], ...GATE],
        [[0, 98], [-2, 84], [0, 62], [2, 48], [0, 40], [0, 16], [0, -8], [0, -26], [0, -40], ...GATE],
      ],
    },
  },
  {
    name: 'The Coil',
    blurb: 'The west road winds up round a mound and leaves over its own head, twice. The other host walks straight in.',
    rev: 2, jitter: 0.3, hpMul: 0.95,
    chasm: { z0: 8, a1: 3, water: -2.2 }, landmarks: [{ kind: 'mill', x: 39, z: 27, ry: 0.25, r: 6.4 }],
    // the mounds inside the two windings
    hills: [{ x: -38, z: 64, h: 6.5, top: 5, foot: 8 }, { x: -5, z: 63, h: 5, top: 5, foot: 11 }, { x: 25, z: -25, h: 5, top: 4.5, foot: 8 }, { x: -24, z: 10, h: -1, top: 15, foot: 20, squeeze: 0.75 }, { x: 38, z: 7, h: -1, top: 9, foot: 14, squeeze: 0.8 }],
    roads: [
      [[-97, 88], [-82, 87.5], [-58, 86.5, 0], ...winding(-38, 64, 22, 11, 90, -270, -1.2, -1.6, 7.6), [-29, 75, 8.8, 1], [-20, 74.5, 8.8, 1], [-7, 74, 7.8, 1], [9, 73, 4.5], [26, 68, 1.5], [35, 57, 0], [30, 42], [17, 33], [13, 16], [13, -4, -0.4], [13, -13, -1.6],
        ...winding(25, -25, 12, 12, 180, 450, -1.6, 8.7), [20, -13, 8.8, 1], [13, -13, 8.8, 1], [3, -13, 7.8, 1], [-12, -15, 5], [-26, -22, 2], [-32, -33, 0], [-22, -44], [-9, -48], ...GATE],
      [[94, 70], [80, 62], [70, 50], [64, 40], [62, 16], [60, -8], [54, -30], [40, -44], [18, -48], ...GATE],
    ],
    classic: {
      jitter: 0.3, hpMul: 0.95,
      roads: [
        [[-97, 58], [-90, 50], ...loops(-82, 46, 0, 7.5, 17, 2), [26, 46], [36, 42], [40, 36], [38, 16], [36, -6],
          ...loops(30, -12, 180, 5, 12, 1, 1), [-12, -14], [-24, -24], [-22, -40], [-8, -46], ...GATE],
        [[94, 70], [80, 62], [70, 50], [64, 40], [62, 16], [60, -8], [54, -30], [38, -42], [16, -46], ...GATE],
      ],
    },
  },
  {
    name: 'The Ring',
    blurb: 'Every host must circle a walled hill before the gate: the hill sees the whole ring, the ring sees every tower.',
    rev: 1, jitter: 0.3, hpMul: 1.3, sharedRoad: true,
    chasm: { z0: 4, a1: 15, f1: 0.028, phase: 1.57, a2: 1 }, landmarks: [{ kind: 'sword', x: 19, z: GORGE, r: 0 }],
    lift: (x, z) => 5 * (1 - smoothstep(4, 11, hypot2(x - 14, z + 30))),
    roads: [
      [[-92, 88], [-70, 70], [-56, 56], [-44, 40], [-40, 16], [-36, -6], [-20, -14], ...arc(14, -30, 15, 90, -450, 30), [4, -47], [0, -54], [0, -60], [0, -66]],
      [[2, 98], [-8, 80], [6, 62], [-4, 44], [-6, 16], [-8, -4], [-6, -12], ...arc(14, -30, 15, 90, -450, 30), [4, -47], [0, -54], [0, -60], [0, -66]],
      [[92, 88], [72, 72], [58, 56], [50, 40], [48, 16], [44, -6], [34, -18], ...arc(14, -30, 15, 0, -450, 30), [4, -47], [0, -54], [0, -60], [0, -66]],
    ],
  },
  {
    name: 'The Descent',
    blurb: 'Both hosts cross to a mountain top on viaducts, then wind down round it together, under their own bridges.',
    rev: 2, jitter: 0.25, hpMul: 1.25, sharedRoad: true, deckHalf: 3.2,
    // the mountain and the two shoulders the viaducts spring from; a knoll in the last bend
    // low ground first between the camera and the lowest turn
    hills: [{ x: 0, z: 88, h: 2, top: 15, foot: 28, squeeze: 0.45 }, { x: PEAK.x, z: PEAK.z, h: TOP + 1, top: 6, foot: 34, squeeze: 1 / PEAK.wide }, ...CROWN, { x: -67, z: 78, h: TOP, top: 14, foot: 27 }, { x: 67, z: 80, h: TOP, top: 14, foot: 27 }, { x: 53, z: 57, h: 6, top: 6, foot: 13 }, { x: -6, z: -33, h: 3, top: 5, foot: 10 }],
    chasm: { z0: 4, a1: 3.5 },
    roads: [
      [[-97, 84, TOP], [-84, 83, TOP], [-68, 78, TOP], [-50, 69, TOP, 1], [-40, 64, TOP, 1], [-29, 59.5, TOP, 1], [-23, 59, TOP, 1], [-16, 61, TOP], [-7, 64, TOP], [5, 64, TOP], [13, 61.5, TOP], ...WOUND],
      [[97, 84, TOP], [84, 83, TOP], [68, 80, TOP], [52, 73, TOP, 1], [40, 67, TOP, 1], [28, 60.5, TOP, 1], ...WOUND],
    ],
    classic: {
      jitter: 0.4, hpMul: 1, lift: (x, z) => 16 * smoothstep(38, 92, z) * (0.85 + 0.15 * smoothstep(0, 60, Math.abs(x))),
      roads: [DESCENT, DESCENT.map(([x, z]): Pt => [-x, z])],
    },
  },
  {
    name: 'The Braid',
    blurb: 'One road parts round a ravine and closes again. Bar one way and all of them take the other.',
    rev: 2, jitter: 0.4, hpMul: 0.85, sharedRoad: true, deckHalf: 2.75,
    chasm: { a1: 3, tilt: -0.14 }, landmarks: [{ kind: 'tree', x: 5, z: 37, r: 6.4 }],
    hills: [{ x: -14, z: 41, h: 2, top: 7, foot: 12 }, { x: -52, z: 34, h: 2.5, top: 6, foot: 13 }, { x: -14, z: -7, h: 2, top: 5, foot: 10 }, { x: -48, z: -10, h: 2.5, top: 6, foot: 13 }, { x: 32, z: 17, h: -1, top: 13, foot: 17, squeeze: 0.8 }],
    roads: STRANDS.map((s) => [...s, ...WEST_WAY, ...KNOT]),
    forks: STRANDS.map((s, road) => ({ road, way: [...s, ...EAST_WAY, ...KNOT] })),
    classic: {
      jitter: 0.5, hpMul: 1.05,
      roads: [
        [[-92, 90], [-70, 78], [-40, 74], [-22, 60], [-6, 50], [0, 40], [0, 16], [0, -8], [-14, -16], [-30, -26], [-30, -40], [-12, -46], ...GATE],
        [[0, 98], [10, 84], [-4, 68], [2, 54], [0, 40], [0, 16], [0, -8], [2, -22], [-2, -36], ...GATE],
        [[92, 90], [70, 78], [40, 74], [22, 60], [6, 50], [0, 40], [0, 16], [0, -8], [14, -16], [30, -26], [30, -40], [12, -46], ...GATE],
      ],
    },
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
  const key = JSON.stringify([seed, biome, layout, roads ?? null]), made = ahead;
  if (made?.key === key) { ahead = null; return made.map; }
  const g = mapJob(seed, biome, layout, roads); let r = g.next(); while (!r.done) r = g.next(); return r.value;
}
let ahead: { key: string; map: MapData } | null = null;
/** the same map, made in slices behind a loading screen: the next generateMap() with these arguments returns it at once */
export function* mapAhead(seed: number, biome: BiomeId, layout = layoutIndex(seed), roads?: number[]): Generator<void, void> {
  ahead = { key: JSON.stringify([seed, biome, layout, roads ?? null]), map: yield* mapJob(seed, biome, layout, roads) };
}
function* mapJob(seed: number, biome: BiomeId, layout: number, roads?: number[]): Generator<void, MapData> {
  layout = Number.isFinite(layout) ? normLayout(layout) : layoutIndex(seed);
  const def: LayoutDef = roads && LAYOUTS[layout].classic ? { ...LAYOUTS[layout], forks: undefined, gates: undefined, hills: undefined, deckHalf: undefined, lift: undefined, sharedRoad: undefined, chasm: undefined, landmarks: undefined, walls: undefined, ...LAYOUTS[layout].classic } : LAYOUTS[layout];
  const lift = def.lift ?? (() => 0);
  // a smooth per-seed domain warp: shared control points warp identically, so merged trunks stay merged;
  // spawns and the gate approach stay put
  const warp = ([x, z, ...up]: Pt, i: number, n: number): Pt => {
    if (i === 0 || i === n - 1) return [x, z, ...up];
    const k = def.jitter * smoothstep(-50, -38, z) * (1 - smoothstep(90, 97, Math.max(Math.abs(x), Math.abs(z))));
    return [x + (fbm(x * 0.05, z * 0.05, seed) - 0.5) * 10 * k, z + (fbm(z * 0.05, x * 0.05, seed + 9) - 0.5) * 6 * k, ...up];
  };
  const ways = (roads ? roads.map((k) => def.roads[k]) : def.roads).map((ctrl, road) => ({ ctrl, road }));
  const rifts = ways.length;
  for (const f of def.forks ?? []) ways.push({ ctrl: f.way, road: f.road });
  const risen: (Float32Array | null)[] = [];
  const paths: Path[] = ways.map(({ ctrl, road }, id) => {
    const warped = ctrl.map((p, i) => warp(p, i, ctrl.length));
    const { rise, ...s } = samplePath(warped);
    risen.push(rise);
    return { id, road, ...s, y: new Float32Array(s.cum.length), spawn: { x: warped[0][0], z: warped[0][1] } };
  });
  const storeys = risen.some((r) => r !== null);

  const chasm: ChasmShape = { z0: 14, a1: 7, f1: 0.045, a2: 2.5, f2: 0.11, w0: 6.5, wVar: 4, tilt: 0, x0: -200, x1: 200, water: null, phase: seed, ...def.chasm };
  const chasmZ = (x: number) => chasm.z0 + x * chasm.tilt + Math.sin(x * chasm.f1 + chasm.phase) * chasm.a1 + Math.sin(x * chasm.f2) * chasm.a2;
  const chasmHalfWidth = (x: number) => {
    const w = chasm.w0 + fbm(x * 0.08, 3, seed + 11) * chasm.wVar;
    return x > chasm.x0 + 14 && x < chasm.x1 - 14 ? w : lerp(-9, w, smoothstep(chasm.x0, chasm.x0 + 14, x) * (1 - smoothstep(chasm.x1 - 14, chasm.x1, x)));
  };
  if (chasm.w0 > 0) straighten(paths, chasmZ, chasmHalfWidth);
  const N = GRID + 1;
  const heights = new Float32Array(N * N);
  const roadMask = new Float32Array(N * N);

  // distance-to-road field (brute force over path samples, coarse grid then exact near)
  const roadDist = new Float32Array(N * N).fill(1e9);
  // on maps with a second storey: how far the bed is raised here, from the road points around, the nearest first
  const wSum = new Float64Array(storeys ? N * N : 0), wRise = new Float64Array(wSum.length);
  for (const p of paths) {
    const n = p.pts.length / 2, rise = risen[p.id];
    for (let i = 0; i < n; i++) {
      if (i % 60 === 59) yield;
      if (p.lvl[i]) continue; // leaves the ground alone
      const up = rise ? rise[i] : 0;
      const px = p.pts[i * 2], pz = p.pts[i * 2 + 1];
      const gx0 = Math.max(0, Math.floor((px - 18 + MAP_HALF) / CELL)), gx1 = Math.min(GRID, Math.ceil((px + 18 + MAP_HALF) / CELL));
      const gz0 = Math.max(0, Math.floor((pz - 18 + MAP_HALF) / CELL)), gz1 = Math.min(GRID, Math.ceil((pz + 18 + MAP_HALF) / CELL));
      for (let gz = gz0; gz <= gz1; gz++) for (let gx = gx0; gx <= gx1; gx++) {
        const wx = gx * CELL - MAP_HALF, wz = gz * CELL - MAP_HALF;
        const k = gz * N + gx; if (!storeys && (wx - px) ** 2 + (wz - pz) ** 2 > roadDist[k] * roadDist[k] * 1.000001) continue; // no root for those that are nearer to another point
        const d = hypot2(wx - px, wz - pz);
        if (d < roadDist[k]) roadDist[k] = d;
        if (storeys) { const w = Math.exp(-1.5 * d); wSum[k] += w; wRise[k] += w * up; }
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
      if (a * b > 0 || Math.abs(p.pts[i * 2]) > 92 || p.lvl[i] || chasmHalfWidth(p.pts[i * 2]) < 0) continue; // a deck needs no bridge
      const x = p.pts[i * 2], z = p.pts[i * 2 + 1];
      if (bridges.some((br) => hypot2(br.x - x, br.z - z) < 6)) continue;
      const angle = Math.atan2(p.pts[i * 2] - p.pts[i * 2 - 2], p.pts[i * 2 + 1] - p.pts[i * 2 - 1]);
      bridges.push({ x, z, halfWidth: 3.2, halfLength: 11, angle });
    }
  }

  // the gorge depends on x alone: once for each column
  const gorgeZ = new Float64Array(N), gorgeW = new Float64Array(N);
  for (let gx = 0; gx <= GRID; gx++) { gorgeZ[gx] = chasmZ(gx * CELL - MAP_HALF); gorgeW[gx] = chasmHalfWidth(gx * CELL - MAP_HALF); }
  yield;
  for (let gz = 0; gz <= GRID; gz++, gz % 16 || (yield)) for (let gx = 0; gx <= GRID; gx++) {
    const x = gx * CELL - MAP_HALF, z = gz * CELL - MAP_HALF;
    const k = gz * N + gx;
    // rolling hills + ridges, terraced into cliffs for that layered highland look
    const n1 = fbm(x * 0.018, z * 0.018, seed, 5);
    const ridge = 1 - Math.abs(fbm(x * 0.03 + 40, z * 0.03, seed + 3, 4) * 2 - 1);
    const up = lift(x, z);
    let h = n1 * 16 + ridge * ridge * 9 - 6 + up;
    const base = 0.4 + fbm(x * 0.02, z * 0.02, seed + 7) * 1.2 + up;
    const terr = Math.floor(h / 3.2) * 3.2;
    h = lerp(h, terr + smoothstep(0.6, 1, (h - terr) / 3.2) * 3.2, 0.75);
    for (const q of def.hills ?? []) if (q.h > 0 && !q.wall) h = lerp(base + q.h, h, smoothstep(q.top, q.foot, hypot2((x - q.x) * (q.squeeze ?? 1), z - q.z)));
    // edges rise into mountains that frame the board
    const edge = Math.max(Math.abs(x), Math.abs(z));
    if (edge > 78) h += smoothstep(78, 100, edge) * 26 * (0.6 + fbm(x * 0.05, z * 0.05, seed + 5) * 0.8) * (z < -92 ? 1 - 0.85 * smoothstep(92, 98, -z) * (1 - smoothstep(16, 52, Math.abs(x))) : 1); // falls away behind the castle, beyond the last tower spot: it stands against the sky
    // fortress plateau
    const fd = hypot2(x - FORTRESS.x, z - FORTRESS.z);
    h = lerp(FORTRESS.h, h, smoothstep(FORTRESS.r, FORTRESS.r + 10, fd));
    // carve the road valley: flat road bed, banks blend to the hills
    const d = roadDist[k];
    let roadH = Math.min(h, base);
    if (storeys && wSum[k] > 0) {
      const rise = wRise[k] / wSum[k];
      roadH = lerp(roadH, base + rise, smoothstep(0.1, 0.8, Math.abs(rise)));
      // cut into the hill, or an embankment falling away at about 45 degrees
      const bank = h > roadH ? smoothstep(3.4, 13, d) : smoothstep(4.2, 4.2 + Math.max(4, 1.6 * (roadH - h)), d);
      if (fd > FORTRESS.r - 3) h = lerp(roadH, h, bank);
    } else {
      const bank = smoothstep(3.2, 13, d);
      if (fd > FORTRESS.r - 3) h = lerp(roadH, Math.max(h, roadH), bank);
    }
    for (const q of def.hills ?? []) if (q.wall) h = lerp(h, base + q.h, (1 - smoothstep(q.top, q.foot, hypot2((x - q.x) * (q.squeeze ?? 1), z - q.z))) * smoothstep(3.8, 5, d));
    roadMask[k] = 1 - smoothstep(2.6, 4.2, d);
    // the chasm: a jagged gorge across the board; roads cross on bridges
    const cz = gorgeZ[gx], cw = gorgeW[gx];
    const cd = Math.abs(z - cz);
    if (cd < cw + 4 && Math.abs(x) < 96) {
      const depth = 1 - smoothstep(cw - 1.5, cw + 3, cd);
      const onBridge = d < 3.4;
      if (!onBridge) h = lerp(h, CHASM_FLOOR + fbm(x * 0.2, z * 0.2, seed) * 4, depth);
      else roadMask[k] = 1;
    }
    // an arm of the gorge: only roads on the ground keep it away, a deck stands in it
    for (const q of def.hills ?? []) {
      const arm = q.h < 0 && d > 5 ? (1 - smoothstep(q.top, q.foot, hypot2((x - q.x) * (q.squeeze ?? 1), z - q.z))) * smoothstep(5, 9, d) : 0;
      if (arm > 0) h = lerp(h, Math.min(h, CHASM_FLOOR + fbm(x * 0.2, z * 0.2, seed) * 4), arm);
    }
    heights[k] = h;
  }
  const over = storeys ? raiseStorey(paths, risen, (x, z) => 0.4 + fbm(x * 0.02, z * 0.02, seed + 7) * 1.2 + lift(x, z), heights, def.deckHalf ?? DECK_HALF) : null;
  const map: MapData = { seed, biome, layout, roads, heights, paths, rifts, forks: findForks(paths, rifts), gates: !!def.gates, over, hpMul: def.hpMul, sharedRoad: !!def.sharedRoad, rev: (def.rev ?? 0) + 1, roadMask, chasmZ, chasmHalfWidth, chasm, bridges, landmarks: def.landmarks ?? [], walls: def.walls ?? [], blocked: [...(def.landmarks ?? []).map(({ x, z, r }) => ({ x, z, r })), ...(def.walls ?? []).flatMap((w) => [...alongWall(w), ...w.map(([x, z]) => ({ x, z, r: 4.2 }))]), ...(def.name === 'The Descent' ? [WATCH] : [])],
    tall: [...(def.landmarks ?? []).filter((l) => l.r > 0).map(({ x, z, r }) => ({ x, z, r: r + 3.4 })), ...(def.walls ?? []).flatMap((w) => w.slice(1).map(([x, z]) => ({ x, z, r: 3.4 })))] };
  for (const p of paths) for (let i = 0; i < p.y.length; i++) if (!p.lvl[i]) p.y[i] = heightAt(map, p.pts[i * 2], p.pts[i * 2 + 1]);
  return map;
}

/** lays the decks on the grid; fills in Path.y where the road is on them */
function raiseStorey(paths: Path[], risen: (Float32Array | null)[], base: (x: number, z: number) => number, heights: Float32Array, half: number): Over | null {
  const N = GRID + 1, y = new Float32Array(N * N), d = new Float32Array(N * N).fill(99), w = new Float64Array(N * N), wy = new Float64Array(N * N), decks: Deck[] = [], bare = new Uint8Array(N * N);
  for (const p of paths) {
    const rise = risen[p.id], n = p.lvl.length;
    if (!rise) continue;
    for (let i = 0; i < n; i++) if (p.lvl[i]) p.y[i] = base(p.pts[i * 2], p.pts[i * 2 + 1]) + rise[i];
    for (let a = 0; a < n; a++) {
      if (!p.lvl[a]) continue;
      let b = a;
      while (b + 1 < n && p.lvl[b + 1]) b++;
      const pts: number[] = [];
      for (let i = Math.max(0, a - 12); i <= Math.min(n - 1, b + 12); i++) {
        const px = p.pts[i * 2], pz = p.pts[i * 2 + 1], py = base(px, pz) + rise[i], stone = i >= a - 4 && i <= b + 4; // past its end only the height goes on, falling with the road: no step there
        if (stone) pts.push(px, pz, py);
        const gx0 = Math.max(0, Math.ceil((px - 9 + MAP_HALF) / CELL)), gx1 = Math.min(GRID, Math.floor((px + 9 + MAP_HALF) / CELL));
        const gz0 = Math.max(0, Math.ceil((pz - 9 + MAP_HALF) / CELL)), gz1 = Math.min(GRID, Math.floor((pz + 9 + MAP_HALF) / CELL));
        for (let gz = gz0; gz <= gz1; gz++) for (let gx = gx0; gx <= gx1; gx++) {
          const q = hypot2(gx * CELL - MAP_HALF - px, gz * CELL - MAP_HALF - pz), k = gz * N + gx, v = Math.exp(-1.5 * q);
          if (stone && q - half < d[k]) { d[k] = q - half; bare[k] = p.lvl[i] ? 1 : 0; }
          w[k] += v; wy[k] += v * py;
        }
      }
      // routes that share a stretch share its stone
      if (!decks.some((o) => hypot2(o.pts[0] - pts[0], o.pts[1] - pts[1]) < 1 && Math.abs(o.pts.length - pts.length) < 9)) decks.push({ half, pts });
      a = b;
    }
  }
  if (!decks.length) return null;
  for (let k = 0; k < y.length; k++) if (w[k] > 0) {
    y[k] = wy[k] / w[k];
    if (bare[k] && d[k] < 1.5) heights[k] = Math.min(heights[k], y[k] - 0.3); // no knoll comes up through a deck
  }
  return { y, d, decks };
}

/** where the routes of one road part and meet again */
function findForks(paths: Path[], rifts: number): Fork[] {
  const out: Fork[] = [];
  for (const b of paths.slice(rifts)) {
    const a = paths[b.road], na = a.cum.length, nb = b.cum.length, n = Math.min(na, nb);
    let k = 0, j = 1;
    while (k < n && hypot2(a.pts[k * 2] - b.pts[k * 2], a.pts[k * 2 + 1] - b.pts[k * 2 + 1]) < 0.35) k++;
    while (j < n && hypot2(a.pts[(na - j) * 2] - b.pts[(nb - j) * 2], a.pts[(na - j) * 2 + 1] - b.pts[(nb - j) * 2 + 1]) < 1.2) j++;
    k = Math.max(0, k - 1);
    out.push({ road: b.road, routes: [a.id, b.id], s: a.cum[k], join: a.cum[na - j] - a.cum[k], x: a.pts[k * 2], z: a.pts[k * 2 + 1] });
  }
  return out;
}

const bilinear = (H: Float32Array, x: number, z: number): number => {
  const fx = clamp((x + MAP_HALF) / CELL, 0, GRID - 0.0001), fz = clamp((z + MAP_HALF) / CELL, 0, GRID - 0.0001);
  const ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz, k = iz * (GRID + 1) + ix;
  return lerp(lerp(H[k], H[k + 1], tx), lerp(H[k + GRID + 1], H[k + GRID + 2], tx), tz);
};

/** metres to the edge of the deck at (x, z): negative inside it, up to 99 with none near */
export function overEdge(map: MapData, x: number, z: number): number { return map.over ? bilinear(map.over.d, x, z) : 99; }

/** surface of the second storey at (x, z): the deck standing here; NaN where there is none */
export function overAt(map: MapData, x: number, z: number): number {
  return map.over && bilinear(map.over.d, x, z) <= 0 ? bilinear(map.over.y, x, z) : NaN;
}

/**
 * The surface under a point: the one helper for everything that stands, lies, falls or bursts. Of the ground and the deck
 * at the same place it is the highest that is not above y; without y, the one the sky sees.
 */
export function floorAt(map: MapData, x: number, z: number, y = 1e9): number {
  const g = heightAt(map, x, z);
  if (map.over === null) return g;
  const o = overAt(map, x, z);
  if (o !== o) return g;
  return y > Math.max(g, o) - 1.5 ? Math.max(g, o) : Math.min(g, o);
}

/** 1 when the surface under this point belongs to the second storey (a deck), as Path.lvl */
export function levelAt(map: MapData, x: number, z: number, y = 1e9): 0 | 1 {
  if (map.over === null) return 0;
  const o = overAt(map, x, z);
  if (o !== o) return 0;
  const g = heightAt(map, x, z);
  return (y > Math.max(g, o) - 1.5) === (o > g) ? 1 : 0;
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

/** Is there road to put a wall or a post on, on the storey this height belongs to? */
export function roadHere(map: MapData, x: number, z: number, y = 1e9): boolean {
  const o = overAt(map, x, z);
  if (Math.abs(o - heightAt(map, x, z)) < 1.6) return roadAt(map, x, z) >= 0.5 || overEdge(map, x, z) < -0.6; // the end of a deck
  if (levelAt(map, x, z, y) === 0) return roadAt(map, x, z) >= 0.5;
  return overAt(map, x, z) > heightAt(map, x, z) - 0.5 && overEdge(map, x, z) < -0.6;
}

export function isChasm(map: MapData, x: number, z: number): boolean {
  return heightAt(map, x, z) < CHASM_FLOOR + 8;
}

/** the point of a road at or before arc length s */
export function pathSeg(p: Path, s: number): number {
  let lo = 0, hi = p.cum.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (p.cum[mid] <= s) lo = mid; else hi = mid; }
  return lo;
}

/**
 * What a tower at (x, y, z) can hit, per route and road point: 1 where no stone of a deck lies between. The build
 * preview lights up the same points, so the rule for the player is short: what lights up is what it hits. Hills never block.
 */
export function sightFrom(map: MapData, x: number, y: number, z: number, reach = 1e9): Uint8Array[] {
  const y0 = y + 5.2;
  return map.paths.map((p) => {
    const on = new Uint8Array(p.y.length);
    for (let k = 0; k < on.length; k++) {
      const x1 = p.pts[k * 2], z1 = p.pts[k * 2 + 1], y1 = p.y[k] + 1.2;
      const len = hypot2(x1 - x, z1 - z), n = Math.min(90, Math.ceil(len / 0.8));
      if (len > reach) continue;
      let side = 0, clear = 1;
      for (let j = 0; j <= n && clear; j++) {
        const f = j / n, px = x + (x1 - x) * f, pz = z + (z1 - z) * f, py = y0 + (y1 - y0) * f, o = overAt(map, px, pz);
        if (o !== o || o < heightAt(map, px, pz) + 1.5) { side = 0; continue; }
        const now = py > o ? 1 : py < o - DECK_THICK ? -1 : 0;
        if (now === 0 || (side !== 0 && now !== side)) clear = 0;
        side = now;
      }
      on[k] = clear;
    }
    return on;
  });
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
  s = clamp(s, 0, p.length);
  const lo = segHint(p.cum, s, hint);
  pathSegPoint(p, s, lo, lo + 1, out);
  return lo;
}
/** the stretch of road that holds arc length s (already within the road), looked for from `hint` on */
export function segHint(cum: Float32Array, s: number, hint: number): number {
  const n = cum.length;
  // the binary search above yields the last lo <= n-2 with cum[lo] <= s
  if (hint >= 0 && hint <= n - 2 && cum[hint] <= s) {
    if (hint === n - 2 || cum[hint + 1] > s) return hint;
    if (hint + 1 === n - 2 || (hint + 2 <= n - 2 && cum[hint + 2] > s)) return hint + 1;
  }
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= s) lo = mid; else hi = mid;
  }
  return lo;
}

/** the point at arc length s on stretch `lo`, without the direction of the road there: a long search along the road needs only this */
export function pathSpot(p: Path, s: number, lo: number, out: { x: number; z: number }): void {
  const t = (s - p.cum[lo]) / (p.cum[lo + 1] - p.cum[lo] || 1), ax = p.pts[lo * 2], az = p.pts[lo * 2 + 1];
  out.x = ax + (p.pts[lo * 2 + 2] - ax) * t; out.z = az + (p.pts[lo * 2 + 3] - az) * t;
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

/** the watchtower on the crag of The Descent */
export const WATCH = { x: -5.2, z: 45.5, r: 4.7 };
/** the ground a wall takes: its corners have towers */
const alongWall = (w: [number, number][]): MapData['blocked'] => w.slice(1).flatMap(([x, z], i) => { const [x0, z0] = w[i], n = Math.ceil(hypot2(x - x0, z - z0) / 2); return Array.from({ length: n + 1 }, (_, k) => ({ x: lerp(x0, x, k / n), z: lerp(z0, z, k / n), r: 2.4 })); });

/** how high the floor of a tower at (x, z) lies: on a slope it is built up, so that the hill behind it reaches no higher than its plinth */
export function floorOf(map: MapData, x: number, z: number): number {
  const y = heightAt(map, x, z); let up = 0;
  for (let a = 0; a < 12; a++) up = Math.max(up, heightAt(map, x + Math.cos(a * Math.PI / 6) * 1.5, z + Math.sin(a * Math.PI / 6) * 1.5) - y);
  return y + clamp(up - 0.5, 0, 1.7);
}

/** Can a tower stand here? Not on the road, not in the chasm, not on steep ground, inside the board. */
export function canBuild(map: MapData, x: number, z: number): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  if (Math.abs(x) > 88 || Math.abs(z) > 88) return false;
  if (hypot2(x - FORTRESS.x, z - FORTRESS.z) < FORTRESS.r + 3) return false;
  for (const b of map.blocked) if ((b.x - x) ** 2 + (b.z - z) ** 2 < b.r * b.r) return false;
  const h = heightAt(map, x, z);
  if (h < CHASM_FLOOR + 10) return false;
  // not under a deck or hard against it
  if (map.over !== null && overEdge(map, x, z) < 2 && bilinear(map.over.y, x, z) > h - 3) return false;
  for (let a = 0; a < 6; a++) {
    const ox = Math.cos(a) * 1.6, oz = Math.sin(a) * 1.6;
    if (roadAt(map, x + ox, z + oz) > 0.2) return false;
    if (Math.abs(heightAt(map, x + ox, z + oz) - h) > 1.6) return false;
  }
  return true;
}
