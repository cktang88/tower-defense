// How black the ground may get. However many blasts fall on one place, it ends up as dark as under the strongest of them: at most 35 % off the
// ground's own brightness, half of that on the road, and all of it is gone some twelve seconds after the last hit.
// Three things darken it: burnt grass (elements/ground.ts), charred patches under a fresh blast (fx/patches.ts), and the marks here.
export const SOOT = { dark: 0.35, road: 0.175, secs: 12, /** the part of it a fresh blast's charred patch takes for its second and a half */ fresh: 0.1 } as const;

/** what is left for the marks where the grass is burnt so far already (0..1) and a fresh patch takes `fresh` */
export function soot(road: number, burnt: number, fresh: number): number {
  const most = SOOT.dark + (SOOT.road - SOOT.dark) * road;
  return Math.max(0.005, 1 - (1 - most) / ((1 - fresh) * (1 - most * burnt)));
}

export interface Mark { x: number; z: number; r: number; /** what it would cover on its own, 0..1 */ a: number; /** the most the ground here may lose, 0..1 */ cap: number }
const depth = (a: number) => -Math.log(1 - Math.min(0.99, Math.max(0, a)));

/** what each mark may cover so that together they never cover more than `cap`; written to `out` */
const each = new Float64Array(512), limit = new Float64Array(512);
export function settle(marks: readonly Mark[], n: number, out: Float32Array): void {
  n = Math.min(n, 512); for (let i = 0; i < n; i++) { each[i] = depth(Math.min(marks[i].a, marks[i].cap)); limit[i] = depth(marks[i].cap); }
  for (let i = 0; i < n; i++) {
    const p = marks[i], own = each[i]; let sum = own;
    for (let j = 0; j < n; j++) {
      if (j === i) continue; const q = marks[j], R = p.r + q.r, dx = p.x - q.x, dz = p.z - q.z, d2 = dx * dx + dz * dz; if (d2 >= R * R) continue;
      sum += each[j] * Math.min(1, 2.2 - (2.2 * Math.sqrt(d2)) / R);
    }
    out[i] = 1 - Math.exp(-own * Math.min(1, limit[i] / Math.max(1e-6, sum)));
  }
}
