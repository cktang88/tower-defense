// Where the arrows on the roads go. Pure maths, no three.js: the renderer (guide.ts) and the tests read the same plan.
//
// Every road is walked from rift to gate and laid down as short slots an arrow flows through. Three rules keep it readable:
//   shared   where two roads (or two laps) run together there is one line of arrows, which takes the roads' colours in turn
//   crossing where they cross, the first road laid runs through and the other one breaks off short of it, like a bridge in
//            a knot diagram, so arrows of different ways never touch
//   order    where a road crosses or leaves its own loop, numbered discs count along the way: 1, then 2, then 3 ...
import { floorAt, heightAt, pathSeg, FORTRESS, type MapData, type Path } from '../../sim/map';
import type { BridgeSpan } from '../environment/layout';

export const KIND = { ARROW: 0, WINGS: 1, SHADOW: 2, BADGE: 3, RIFT: 4, GATE: 5 } as const;

/** one thing to draw: it moves from A to B and starts again (A = B stands still). Directions are unit vectors on the ground. */
export interface Slot {
  kind: number;
  ax: number; ay: number; az: number; bx: number; by: number; bz: number;
  adx: number; adz: number; bdx: number; bdz: number;
  /** opacity at both ends */
  aa: number; ba: number;
  /** half width, metres */
  size: number;
  /** place in its line, so colours can travel with the arrows */
  j: number;
  /** roads that pass here at either end, as bits */
  ma: number; mb: number;
  /** glyph of a badge: its number */
  n: number;
}
export interface RoutePlan {
  slots: Slot[];
  /** walked samples, for the tests and for picking a road under the cursor */
  samples: Sample[];
}
export interface Sample { x: number; y: number; z: number; tx: number; tz: number; road: number; s: number; mask: number; shown: boolean }

const DS = 0.5;
/** one step of an arrow along its line. Short, so arrows never cut a corner; the shader shows every second one (mesh.ts) */
export const SPACING = 4.8;
/** half width of an arrow; the shader may grow it by GROW for a far camera and CLEAR has room for that */
export const ARROW = 1.05, GROW = 1.25;
/** centres of arrows going different ways never come closer than this */
export const CLEAR = 4.1;
/** closer than this and going the same way is the same road */
const SAME = 1.7;
/** arrows begin outside the rift and stop on the gate's doorstep */
const START = 13, END_Z = -57;
const BADGE_ROOM = 2.9;

/** road surface, arched bridge decks included */
export function surface(map: MapData, bridges: readonly BridgeSpan[], x: number, z: number): number {
  let y = floorAt(map, x, z);
  for (const b of bridges) {
    const t = (x - b.x) * b.dx + (z - b.z) * b.dz, u = (x - b.x) * b.dz - (z - b.z) * b.dx;
    if (t > b.t0 && t < b.t1 && Math.abs(u) < b.halfWidth + 1) y = Math.max(y, b.deckY(t));
  }
  return y;
}

/** height of a road at its k-th point: on its own storey, where roads run above each other */
export function roadTop(map: MapData, bridges: readonly BridgeSpan[], p: Path, k: number): number {
  return map.over === null || (!p.lvl[k] && bridges.some((b) => Math.hypot(b.x - p.pts[k * 2], b.z - p.pts[k * 2 + 1]) < 20)) ? surface(map, bridges, p.pts[k * 2], p.pts[k * 2 + 1]) : p.y[k];
}
const inHill = (map: MapData, p: Path, k: number) => p.lvl[k] === 1 && p.y[k] < heightAt(map, p.pts[k * 2], p.pts[k * 2 + 1]) - 1;
/** two samples this far apart in height are on different storeys and have nothing to do with each other */
const STOREY = 3;

/** the path at arc length s, with a direction averaged over the bend so arrows don't twitch */
function walk(p: Path, s: number): { x: number; z: number; tx: number; tz: number } {
  const at = (q: number): [number, number] => {
    q = Math.max(0, Math.min(p.length, q));
    let lo = 0, hi = p.cum.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (p.cum[m] <= q) lo = m; else hi = m; }
    const f = (q - p.cum[lo]) / (p.cum[hi] - p.cum[lo] || 1);
    return [p.pts[lo * 2] + (p.pts[hi * 2] - p.pts[lo * 2]) * f, p.pts[lo * 2 + 1] + (p.pts[hi * 2 + 1] - p.pts[lo * 2 + 1]) * f];
  };
  const [x, z] = at(s), a = at(s - 0.9), b = at(s + 0.9), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return { x, z, tx: (b[0] - a[0]) / l, tz: (b[1] - a[1]) / l };
}

/**
 * Lay out the arrows for these roads. `roads` comes most dangerous first: the first one is never interrupted.
 * A generator, so the scheduler can spread it over frames.
 */
export function* planJob(map: MapData, roads: readonly number[], bridges: readonly BridgeSpan[] = [], shut?: ArrayLike<number>): Generator<void, RoutePlan> {
  const laid: Sample[] = [], grid = new Map<number, Sample[]>(), C = 5;
  const key = (x: number, z: number) => Math.floor(x / C) * 4096 + Math.floor(z / C);
  const near = (x: number, y: number, z: number, f: (o: Sample, d: number) => void): void => {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const o of grid.get(key(x + i * C, z + j * C)) ?? []) {
      const d = Math.hypot(o.x - x, o.z - z);
      if (d < C && Math.abs(o.y - y) < STOREY) f(o, d);
    }
  };
  const passes: Sample[][] = [], badges: { s: Sample; n: number; road: number }[] = [];
  const rifts: Sample[] = [];

  // the other ways round a fork are laid after the road they belong to, in its colour. No arrows lead into a way that is closed
  const closed = (k: number) => !!shut?.[k] && map.forks.some((f) => f.routes.includes(k) && f.routes.some((r) => !shut[r]));
  for (const id of roads.flatMap((r) => map.paths.filter((q) => (q.id === r || (q.id >= map.rifts && q.road === r)) && !closed(q.id)).map((q) => q.id))) {
    const p = map.paths[id], road = p.road, bit = 1 << road;
    let run: Sample[] = [];
    const end = () => { if (run.length) passes.push(run); run = []; };
    const all: { x: number; y: number; z: number; tx: number; tz: number; s: number }[] = [];
    // samples of this road wait a little before they join the grid, or a road would always meet itself
    const late: Sample[] = [];
    const settle = (upTo: number) => { while (late.length && late[0].s <= upTo) { const o = late.shift()!, k = key(o.x, o.z), c = grid.get(k); if (c) c.push(o); else grid.set(k, [o]); } };
    for (let s = START - 5; s < p.length; s += DS) {
      const q = walk(p, s);
      if (q.z < END_Z && Math.abs(q.x - FORTRESS.x) < 8) break;
      const seg = pathSeg(p, s), y = roadTop(map, bridges, p, seg);
      all.push({ ...q, y, s });
      if (all.length % 40 === 0) yield;
      settle(s - 9);
      let same: Sample | null = null, sd = SAME, shown = s >= START && !inHill(map, p, seg);
      near(q.x, y, q.z, (o, d) => {
        const dot = o.tx * q.tx + o.tz * q.tz;
        if (dot > 0.75 && d < sd) { same = o; sd = d; }
        else if (d < CLEAR && o.shown) shown = false;
      });
      if (same) { end(); near(q.x, y, q.z, (o, d) => { if (d < SAME && o.tx * q.tx + o.tz * q.tz > 0.75) o.mask |= bit; }); continue; }
      const o: Sample = { ...q, y, road, s, mask: bit, shown };
      if (!rifts.some((r) => r.road === road)) rifts.push(o);
      run.push(o); laid.push(o); late.push(o);
    }
    end(); settle(1e9);
    for (const [s, n] of numbers(all)) {
      const q = walk(p, s);
      let own: Sample | null = null, best = SAME;
      near(q.x, roadTop(map, bridges, p, pathSeg(p, s)), q.z, (o, d) => { if (d < best && o.tx * q.tx + o.tz * q.tz > 0.75) { best = d; own = o; } });
      if (own && !badges.some((b) => b.n === n && Math.hypot(b.s.x - own!.x, b.s.z - own!.z) < 5)) badges.push({ s: own, n, road });
    }
    yield;
  }
  // a disc sits in the line of arrows and gets room to itself
  for (const b of badges) near(b.s.x, b.s.y, b.s.z, (o, d) => { if (d < BADGE_ROOM) o.shown = false; });

  const slots: Slot[] = [];
  const still = (kind: number, o: Sample, size: number, n = 0): Slot => ({ kind, ax: o.x, ay: o.y, az: o.z, bx: o.x, by: o.y, bz: o.z, adx: o.tx, adz: o.tz, bdx: o.tx, bdz: o.tz, aa: 1, ba: 1, size, j: 0, ma: o.mask, mb: o.mask, n });
  for (const pass of passes) {
    let j = 0;
    for (let i = 0; i < pass.length;) {
      if (!pass[i].shown) { i++; continue; }
      let k = i;
      while (k + 1 < pass.length && pass[k + 1].shown) k++;
      const len = (k - i) * DS, n = Math.max(1, Math.round(len / SPACING));
      if (len > 2.4) for (let q = 0; q < n; q++) {
        const a = pass[i + Math.round((q / n) * (k - i))], b = pass[i + Math.round(((q + 1) / n) * (k - i))];
        slots.push({ kind: KIND.ARROW, ax: a.x, ay: a.y, az: a.z, bx: b.x, by: b.y, bz: b.z, adx: a.tx, adz: a.tz, bdx: b.tx, bdz: b.tz,
          aa: q === 0 ? 0 : 1, ba: q === n - 1 ? 0 : 1, size: ARROW, j: j++, ma: a.mask, mb: b.mask, n: 0 });
      }
      i = k + 1;
    }
    yield;
  }
  for (const b of badges) { const one = (b.s.mask & (b.s.mask - 1)) === 0 ? b.s.mask : 0; slots.push({ ...still(KIND.BADGE, b.s, 1.75, b.n), ma: one, mb: one }); } // plain where roads share the way
  for (const r of rifts) slots.push({ ...still(KIND.RIFT, r, 2.3), ma: 1 << r.road, mb: 1 << r.road });
  if (roads.length) { const p = map.paths[roads[0]], q = walk(p, p.length - 3.5); slots.push(still(KIND.GATE, { ...q, y: surface(map, bridges, q.x, q.z), road: roads[0], s: 0, mask: 0, shown: true }, 2.7)); }
  return { slots, samples: laid };
}

/**
 * Where a road meets itself, as [distance along the road, number]. Crossings are numbered on the way in, both times.
 * After a stretch walked twice (The Ring) the numbers stand where the two laps part: first round again, then out.
 */
function numbers(all: { x: number; y: number; z: number; tx: number; tz: number; s: number }[]): [number, number][] {
  const at: number[] = [], n = all.length;
  // the closest earlier point of the road for each sample, if the road was here before
  const met = all.map((q, j) => {
    let bi = -1, bd = 1.3;
    for (let i = 0; i < j - 24; i++) { const d = Math.hypot(all[i].x - q.x, all[i].z - q.z); if (d < bd && Math.abs(all[i].y - q.y) < STOREY) { bd = d; bi = i; } }
    return bi;
  });
  for (let j = 0; j < n; j++) {
    if (met[j] < 0) continue;
    let k = j, mid = j, md = 9;
    while (k + 1 < n && met[k + 1] >= 0) k++;
    for (let q = j; q <= k; q++) { const o = all[met[q]], d = Math.hypot(o.x - all[q].x, o.z - all[q].z); if (d < md) { md = d; mid = q; } }
    const dot = all[mid].tx * all[met[mid]].tx + all[mid].tz * all[met[mid]].tz;
    if (dot > 0.75) { if (k < n - 1) at.push(all[met[k]].s + 11, all[k].s + 8.5); } // the laps part here
    else at.push(all[met[mid]].s - 7.6, all[mid].s - 7.6);
    j = k;
  }
  return at.sort((a, b) => a - b).map((s, i) => [s, i + 1]);
}

/** the roads under a point on the ground or on a deck, as bits */
export function roadsAt(plan: RoutePlan, x: number, z: number, reach = 3.4, y?: number): number {
  let best = reach, mask = 0;
  for (const o of plan.samples) { const d = Math.hypot(o.x - x, o.z - z); if (d < best && (y === undefined || Math.abs(o.y - y) < STOREY)) { best = d; mask = o.mask; } }
  return mask;
}

/** where a slot's arrow is at f = 0..1 of its way (the shader does the same sum) */
export function slotAt(s: Slot, f: number): { x: number; z: number; dx: number; dz: number; a: number } {
  const len = Math.hypot(s.bx - s.ax, s.bz - s.az), f2 = f * f, f3 = f2 * f;
  const h0 = 2 * f3 - 3 * f2 + 1, h1 = f3 - 2 * f2 + f, h2 = 3 * f2 - 2 * f3, h3 = f3 - f2;
  const dx = s.adx + (s.bdx - s.adx) * f, dz = s.adz + (s.bdz - s.adz) * f, l = Math.hypot(dx, dz) || 1;
  return { x: s.ax * h0 + s.adx * len * h1 + s.bx * h2 + s.bdx * len * h3, z: s.az * h0 + s.adz * len * h1 + s.bz * h2 + s.bdz * len * h3, dx: dx / l, dz: dz / l, a: s.aa + (s.ba - s.aa) * f };
}
