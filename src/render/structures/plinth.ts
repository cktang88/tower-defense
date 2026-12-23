// What a tower stands on where the ground falls away: a square stone plinth turned to the slope, wider at the foot, with a buttress at
// each corner. It is built for its place and goes down into the ground as that is drawn, all round. A round one, however deep, shows a crescent
// that ends in a point: an upside-down cone, under a tower that seems to hover.
import * as THREE from 'three/webgpu';
import { GeoBuilder, T, chamferBox } from './geo';

export type Ground = (x: number, z: number) => number;
/** metres down to its foot, how much wider it gets per metre (at a cliff not at all: spreading, it would run ahead of the rock), and which way it faces */
export interface Plinth { deep: number; batter: number; turn: number }
/** how deep it ends: on into the ground (a cliff has notches narrower than the search sees: more there) */
const into = (deep: number): number => deep + Math.max(0.6, deep * 0.15);

/** half its width `d` metres below the foot of a tower of radius r */
export const halfAt = (p: Plinth, r: number, d: number): number => r * 0.98 + p.batter * d;
/** the point of its edge at `u` (0 to 4: once round), `q` from the middle */
export const edgeAt = (p: Plinth, q: number, u: number): [x: number, z: number] => {
  const k = Math.floor(u) % 4, v = (u % 1) * 2 - 1, a = p.turn + k * Math.PI / 2, s = Math.sin(a), c = Math.cos(a); return [(s + c * v) * q, (c - s * v) * q];
};

/** the plinth for a tower of radius r at x, y, z; null on level ground */
export function plinthAt(ground: Ground, x: number, y: number, z: number, r: number): Plinth | null {
  let low = 0;
  for (let a = 0; a < 48; a++) { low = Math.max(low, y - ground(x + Math.sin(a * Math.PI / 24) * r, z + Math.cos(a * Math.PI / 24) * r)); }
  if (low < 0.2) return null;
  // turned so that its foot lies as level as it can: with one corner alone on the drop it would hang there like a tooth
  let p: Plinth = { deep: 0, batter: 0, turn: 0 }, least = Infinity;
  for (let k = 0; k < 10; k++) {
    const q = { deep: 0, batter: 0, turn: k * Math.PI / 20 }; let most = 0;
    for (let u = 0; u < 4; u += 0.125) { const [a, b] = edgeAt(q, r * 1.2, u); most = Math.max(most, y - ground(x + a, z + b)); }
    if (most < least) { least = most; p = q; }
  }
  for (const batter of [0.28, 0.12, 0]) {
    p = { ...p, deep: low, batter }; let lies = false;
    for (let n = 0; n < 24; n++) { // wider means further down the slope, so look again
      const q = halfAt(p, r, into(p.deep)); let most = 0;
      for (let u = 0; u < 4; u += 0.025) for (const f of [0.7, 1]) { const [a, b] = edgeAt(p, q * f, u); most = Math.max(most, y - ground(x + a, z + b)); }
      if (most <= p.deep) { lies = true; break; }
      p.deep = most + 0.02;
    }
    if (lies && p.deep < 7) break;
  }
  return { ...p, deep: into(p.deep) };
}

/** its stones, only where they look out of the ground. Its foot is at 0 and its top at p.deep, so that damp and moss sit at the bottom */
export function plinthGeo(ground: Ground, x: number, y: number, z: number, r: number, p: Plinth): THREE.BufferGeometry {
  const b = new GeoBuilder(7 + Math.round(Math.abs(x * 13 + z * 7))), rows = Math.max(1, Math.min(7, Math.round(p.deep / 0.7))), h = p.deep / rows, stone = 0x7f7766, dark = 0x645e51;
  const core = new THREE.CylinderGeometry((halfAt(p, r, 0) - 0.12) * Math.SQRT2, (halfAt(p, r, p.deep) - 0.12) * Math.SQRT2, p.deep, 4, 1);
  b.add(core, T(0, p.deep / 2 - 0.02, 0, 0, p.turn + Math.PI / 4), { c: 0x4a453b, r: 0.95, j: 0.02 });
  /** a stone in the wall from u0 to u1, `out` in front of it */
  const lay = (row: number, side: number, u0: number, u1: number, out: number, thick: number): void => {
    const top = h * row, q = halfAt(p, r, top + h / 2), mid = (u0 + u1) / 2, w = (u1 - u0) * 2 * q, a = p.turn + side * Math.PI / 2, s = Math.sin(a), c = Math.cos(a), v = (mid * 2 - 1) * q;
    let seen = false; for (const e of [-0.5, 0, 0.5]) for (const f of [0, 0.4]) { const m = v + e * w, n = q + out + f; if (ground(x + s * n + c * m, z + c * n - s * m) < y - top - 0.06) seen = true; }
    if (!seen) return;
    const n = q + out - thick / 2;
    b.add(chamferBox(w * (0.94 + b.r() * 0.04), h * (0.9 + b.r() * 0.07), thick, 0.06), T(s * n + c * v, p.deep - top - h / 2, c * n - s * v, -Math.atan(p.batter), a + (b.r() - 0.5) * 0.03, 0), { c: b.r() < 0.5 ? stone : dark, r: 0.88, j: 0.08 });
  };
  for (let row = 0; row < rows; row++) for (let k = 0; k < 4; k++) {
    const cuts = row % 2 ? [0.17, 0.5, 0.83] : [0.17, 0.36, 0.64, 0.83]; // joints break from row to row
    for (let i = 1; i < cuts.length; i++) lay(row, k, cuts[i - 1], cuts[i], 0, 0.4);
    for (const [u0, u1] of [[-0.04, 0.17], [0.83, 1.04]]) lay(row, k, u0, u1, row ? 0.22 : 0.08, 0.62); // the buttresses, below a flush first course
  }
  return b.build();
}
