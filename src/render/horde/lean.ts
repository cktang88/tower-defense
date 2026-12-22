// The slope of the land under a foot shadow, packed into one number so that it travels in the spare fourth value of the
// shadow's place. A level square on a slope loses its uphill half inside the land, cut off in a straight line.
import { GRID, MAP_HALF, type MapData } from '../../sim/map';

/** steps per unit of slope; slopes are held to +-1.2 */
export const LEAN = 200, LEAN_ROW = 512;
const S = 2, PER = GRID / (MAP_HALF * 2), hold = (d: number): number => Math.round(Math.max(-1.2, Math.min(1.2, d * PER / (2 * S))) * LEAN);

/** 0 is level: also on a bridge, on a wall, in the air */
/** the same for a shadow's row in its buffer: x, y, z are there already, the lean goes behind them */
export function leanInto(map: MapData | null, B: Float32Array, q: number): void { B[q + 3] = packLean(map, B[q], B[q + 1], B[q + 2]); }
export function packLean(map: MapData | null, x: number, y: number, z: number): number {
  if (!map) return 0;
  const i = Math.round((x + MAP_HALF) * PER), j = Math.round((z + MAP_HALF) * PER), N = GRID + 1, H = map.heights;
  if (i < S || j < S || i > GRID - S || j > GRID - S) return 0;
  const k = j * N + i;
  if (Math.abs(H[k] - y) > 0.9) return 0;
  return hold(H[k + S] - H[k - S]) * LEAN_ROW + hold(H[k + S * N] - H[k - S * N]);
}
