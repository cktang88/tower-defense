// Steep banks as broken rock: beds of stone one over the other with sharp edges, and flat steps between them where grass or snow lies.
// Only the drawn land: the sim keeps its smooth heights, and wherever somebody walks or builds the two are the same.
import { GRID, CELL, MAP_HALF, canBuild, type MapData } from '../../sim/map';
import { smoothstep } from '../../sim/rng';

/** metres from one bed to the next */
export const BED = 2.4;
/** nearer to a road's middle than this, or to a place where a tower can stand, the land stays as the sim has it (metres) */
export const ROAD_CLEAR = 4.6, BUILD_CLEAR = 1.7;

const drawn = new WeakMap<Float32Array, Float32Array>();
/** the heights as drawn, for things that lie on the land; the sim's where nothing was broken */
export const drawnHeights = (map: MapData): Float32Array => drawn.get(map.heights) ?? map.heights;
/** height of the drawn ground at x, z */
export function drawnGround(map: MapData): (x: number, z: number) => number {
  const H = drawnHeights(map), W = GRID + 1, to = (v: number): number => Math.min(GRID - 1e-3, Math.max(0, (v + MAP_HALF) / CELL));
  return (x, z) => { const u = to(x), v = to(z), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * W + i; return (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + W] * (1 - a) + H[k + W + 1] * a) * b; };
}

/** breaks `heights` in place. Returns the metres from each point of the grid to the nearest building place (9 or more: 9) */
export function* breakBanks(map: MapData, heights: Float32Array, roadDist: Float32Array, chasmDepth: (x: number, z: number) => number): Generator<void, Float32Array> {
  const N = GRID + 1, was = heights.slice(), steep = new Float32Array(N * N), REACH = Math.ceil((BUILD_CLEAR + 1.4) / CELL), near = new Float32Array(N * N).fill(9), turn = map.seed % 628 / 100;
  for (let j = 1; j < GRID; j++) { if (j % 24 === 0) yield; for (let i = 1; i < GRID; i++) {
    const k = j * N + i; if (roadDist[k] < ROAD_CLEAR) continue;
    steep[k] = Math.hypot(was[k + 1] - was[k - 1], was[k + N] - was[k - N]) / (2 * CELL);
  } }
  // how far to the next building place, where that matters: in the blocks of 4 x 4 cells with a steep one in reach
  const B = GRID / 4 + 1, blocks = new Uint8Array(B * B);
  for (let j = 1; j < GRID; j++) for (let i = 1; i < GRID; i++) if (steep[j * N + i] > 0.5) for (let b = (j - REACH) >> 2; b <= (j + REACH) >> 2; b++) for (let a = (i - REACH) >> 2; a <= (i + REACH) >> 2; a++) if (a >= 0 && b >= 0 && a < B && b < B) blocks[b * B + a] = 1;
  for (let j = 0; j < N; j++) { if (j % 12 === 0) yield; for (let i = 0; i < N; i++) {
    const x = i * CELL - MAP_HALF, z = j * CELL - MAP_HALF; if (!blocks[(j >> 2) * B + (i >> 2)] || Math.abs(x) > 89 || Math.abs(z) > 89) continue;
    // the places between the points of the grid count too: some are smaller than a cell
    if (!canBuild(map, x, z)) {
      const o = j * N + i; if (Math.max(steep[o], steep[o + 1], steep[o + N], steep[o + N + 1]) < 0.4 || Math.min(steep[o], steep[o + 1], steep[o + N], steep[o + N + 1]) > 1.3) continue;
      let any = false; for (let q = 1; q < 9 && !any; q++) any = canBuild(map, x + (q % 3) * CELL / 3, z + Math.floor(q / 3) * CELL / 3);
      if (!any) continue;
    }
    near[j * N + i] = 0;
  } }
  // from the edges of the building grounds outwards
  for (let j = 1; j < GRID; j++) { if (j % 24 === 0) yield; for (let i = 1; i < GRID; i++) {
    const k = j * N + i; if (near[k] !== 0 || (near[k - 1] === 0 && near[k + 1] === 0 && near[k - N] === 0 && near[k + N] === 0)) continue;
    for (let b = -REACH; b <= REACH; b++) for (let a = -REACH; a <= REACH; a++) if (i + a >= 0 && i + a < N && j + b >= 0 && j + b < N) { const q = k + b * N + a, d = Math.hypot(a, b) * CELL; if (d < near[q]) near[q] = d; }
  } }
  for (let j = 1; j < GRID; j++) { if (j % 16 === 0) yield; for (let i = 1; i < GRID; i++) {
    const k = j * N + i; if (steep[k] < 0.5) continue;
    const x = i * CELL - MAP_HALF, z = j * CELL - MAP_HALF;
    const m = smoothstep(0.5, 0.95, steep[k]) * smoothstep(ROAD_CLEAR, ROAD_CLEAR + 1.6, roadDist[k]) * smoothstep(BUILD_CLEAR, BUILD_CLEAR + 1.3, near[k]) * (1 - smoothstep(91, 97, Math.max(Math.abs(x), Math.abs(z))))
      * (1 - smoothstep(0.75, 0.95, chasmDepth(x, z))); // the gorge's rim breaks too, its deep walls do not
    if (m <= 0) continue;
    // the beds lean and wave a little, and jump where a crack runs through
    const wave = Math.sin(x * 0.21 + z * 0.13 + turn) + Math.sin(z * 0.27 - x * 0.09 + turn * 2.3), block = Math.floor((x * 0.8 + z * 0.6) / 5.5 + wave * 0.6), jump = Math.sin(block * 12.9898) * 43758.5453;
    const lift = (jump - Math.floor(jump)) * 1.1 + wave * 0.8;
    const t = (was[k] + lift) / BED, bed = Math.floor(t), f = t - bed, rise = smoothstep(0.52, 0.88, f), to = (bed + rise * 0.86 + f * 0.14) * BED - lift;
    heights[k] = was[k] + (to - was[k]) * m;
  } }
  drawn.set(map.heights, heights);
  return near;
}
