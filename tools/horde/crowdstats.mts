// How packed and how overlapped a horde is, measured on the bodies as drawn (sim position + render jitter and size).
import { ENEMY_TYPES } from '../../src/sim/enemies';
import { BODY_RADIUS } from '../../src/sim/crowd';
import type { World } from '../../src/sim/world';

export interface Overlap { n: number; /** share of foes sunk into another by more than 15 / 30 / 50% of full spacing */ d15: number; d30: number; d50: number; /** the same (30%) for pairs with a heavy in them */ heavy: number; heavies: number }
export function overlap(w: World): Overlap {
  const N = w.eCount, cell = new Map<number, number[]>(), key = (x: number, z: number) => Math.floor(x / 6) * 1000 + Math.floor(z / 6);
  const R = new Float32Array(N), worst = new Float32Array(N);
  const live = (i: number) => w.eAlive[i] && !w.eAir[i] && !w.eBuried[i];
  let n = 0, heavies = 0, heavy = 0, a = 0, b = 0, c = 0;
  for (let i = 0; i < N; i++) if (live(i)) { n++; R[i] = BODY_RADIUS[ENEMY_TYPES[w.eType[i]].kind] * w.eScale[i]; const k = key(w.eX[i], w.eZ[i]); (cell.get(k) ?? cell.set(k, []).get(k)!).push(i); }
  for (let i = 0; i < N; i++) if (live(i)) {
    for (let gx = -1; gx <= 1; gx++) for (let gz = -1; gz <= 1; gz++) for (const j of cell.get(key(w.eX[i] + gx * 6, w.eZ[i] + gz * 6)) ?? []) {
      if (j === i || w.aloft(i) !== w.aloft(j)) continue;
      const rr = R[i] + R[j], d = Math.hypot(w.eX[i] - w.eX[j], w.eZ[i] - w.eZ[j]);
      if (d < rr) worst[i] = Math.max(worst[i], 1 - d / rr);
    }
    if (worst[i] > 0.15) a++; if (worst[i] > 0.3) b++; if (worst[i] > 0.5) c++;
    if (ENEMY_TYPES[w.eType[i]].mass >= 8) { heavies++; if (worst[i] > 0.3) heavy++; }
  }
  return { n, d15: a / n, d30: b / n, d50: c / n, heavy: heavies ? heavy / heavies : 0, heavies };
}
const pc = (v: number) => `${(v * 100).toFixed(0)}%`;
export const overlaps = (w: World) => { const o = overlap(w); return `overlapped >15% ${pc(o.d15)} >30% ${pc(o.d30)} >50% ${pc(o.d50)}, heavies >30% ${pc(o.heavy)} of ${o.heavies}`; };
/** bodies per 2 m ground cell, as the average foe sees it, and the fullest cell */
export function density(w: World): string {
  let s = 0, n = 0, m = 0;
  for (const c of w.surface.crowd) { s += c * c; n += c; m = Math.max(m, c); }
  return `crowd per cell ${(s / Math.max(1, n)).toFixed(1)} (max ${m})`;
}
