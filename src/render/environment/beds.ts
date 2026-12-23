// Broken beds of rock in the steep banks and the walls of the gorge, as in the battle paintings. They are built along the contour lines of the drawn
// ground, so they run through from block to block, follow every bend and grow out of the hill: each block's face goes down into the ground under it.
// (Ready-made pieces, set into the banks, hung over every hollow like brackets on a wall.) Nothing rises above the ground behind it, so nothing is hidden.
import * as THREE from 'three/webgpu';
import { MAP_HALF, type MapData } from '../../sim/map';
import { mulberry32 } from '../../sim/rng';
import type { Layout } from './layout';

/** thickness of the beds, from below, over and over: thin ones between thick ones */
const BEDS = [1.25, 0.6, 1.7, 0.75];
const LOWEST = -15, HIGHEST = 34;
/** steeper than this the bank breaks */
const STEEP = 0.75;
/** and steeper than this it is a cliff */
const CLIFF = 1.9;

/** how a piece ends, for the next one to go on from */
interface End { o: number; top: number; foot: number[]; back: number[]; rim: number[]; edge: number[] }
interface Block { z: number; near: number[]; far: number[]; x: number; y: number; wide: number }

/** `free`: metres to the nearest building place; `sunny`: tint of the ground at x, z; `keep`: how much rock this place wants, 0 to 1 */
export function* bedsJob(map: MapData, L: Layout, free: (x: number, z: number) => number, sunny: (x: number, z: number) => [number, number, number], keep: (x: number, z: number) => number, bare: (x: number, z: number) => boolean): Generator<void, Beds> {
  const rnd = mulberry32(map.seed * 13 + 911 + map.layout), STEP = 0.78125, N = Math.floor(MAP_HALF * 2 / STEP) - 10, X0 = -N * STEP / 2;
  const H = new Float32Array((N + 1) * (N + 1)); for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) H[j * (N + 1) + i] = L.hAt(X0 + i * STEP, X0 + j * STEP);
  yield;
  const pos: number[] = [], nor: number[] = [], col: number[] = [], all: Block[] = [];
  const wants = (x: number, z: number): boolean => Math.max(Math.abs(x), Math.abs(z)) < MAP_HALF - 6 && L.slopeAt(x, z) > STEEP && L.roadDistAt(x, z) > 4 && free(x, z) > 0.5 && !bare(x, z);
  let level = LOWEST;
  for (let b = 0; level < HIGHEST; b++) {
    const thick = BEDS[b % BEDS.length], y = level; level += thick; yield;
    // marching squares: each cell the line passes gives a piece from edge to edge, the higher ground on its left
    const next = new Map<number, number>(), at = new Map<number, [number, number]>(), into = new Set<number>();
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const k = j * (N + 1) + i, h = [H[k], H[k + 1], H[k + N + 2], H[k + N + 1]]; let up = 0; for (let q = 0; q < 4; q++) if (h[q] > y) up |= 1 << q; if (up === 0 || up === 15) continue;
      if (Math.max(...h) - Math.min(...h) < STEEP * STEP * 0.8) continue;
      const edge = [k * 2, (k + 1) * 2 + 1, (k + N + 1) * 2, k * 2 + 1], ends: number[] = [], starts: number[] = [];
      for (let q = 0; q < 4; q++) { const a = up >> q & 1, c = up >> ((q + 1) % 4) & 1; if (a === c) continue; (a ? ends : starts).push(edge[q]);
        if (!at.has(edge[q])) { const t = (y - h[q]) / (h[(q + 1) % 4] - h[q]), C = [[0, 0], [1, 0], [1, 1], [0, 1]], p = C[q], r = C[(q + 1) % 4]; at.set(edge[q], [X0 + (i + p[0] + (r[0] - p[0]) * t) * STEP, X0 + (j + p[1] + (r[1] - p[1]) * t) * STEP]); } }
      for (let q = 0; q < starts.length; q++) { next.set(starts[q], ends[q]); into.add(ends[q]); }
    }
    const done = new Set<number>(), lines: [number, number][][] = [];
    const walk = (s: number): void => { const line: [number, number][] = []; for (let e: number | undefined = s; e !== undefined && !done.has(e); e = next.get(e)) { done.add(e); line.push(at.get(e)!); } if (line.length > 3) lines.push(line); };
    for (const s of next.keys()) if (!into.has(s)) walk(s);
    for (const s of next.keys()) if (!done.has(s)) walk(s);
    for (const line of lines) blocks(line, y, thick);
  }
  return new Beds(pos, nor, col, all);

  /** cuts one contour line into blocks, each standing out a little more or less than its neighbour */
  function blocks(line: [number, number][], y: number, thick: number): void {
    let k = 0, last: { out: number; end: End | null } | null = null;
    while (k < line.length - 1) {
      // a cliff is no brickwork: ledges that go on from piece to piece without a joint, so that they read as layers
      const cliff = L.slopeAt(line[k][0], line[k][1]) > CLIFF, long = cliff ? 1.4 + rnd() * 2.4 : (1.3 + rnd() * 2.3) * (thick > 1 ? 1.25 : 0.9), s = k; let l = 0; while (k < line.length - 1 && l < long) { l += Math.hypot(line[k + 1][0] - line[k][0], line[k + 1][1] - line[k][1]); k++; }
      const [ax, az] = line[s], [bx, bz] = line[k], d = Math.hypot(bx - ax, bz - az); if (d < 0.4) { last = null; continue; }
      const mx = (ax + bx) / 2, mz = (az + bz) / 2, nx = -(bz - az) / d, nz = (bx - ax) / d, want = keep(mx, mz) + (rnd() - 0.5) * 0.25;
      if (want < 0.5 || !wants(mx, mz) || !wants(ax, az) || !wants(bx, bz)) { last = null; continue; }
      const room = Math.min(...[[ax, az], [mx, mz], [bx, bz]].map(([x, z]) => Math.min(L.roadDistAt(x, z) - 3.6, free(x, z) - 0.4))), out = Math.max(0.1, Math.min(room, (0.12 + rnd() ** 1.5 * (thick > 1 ? 1.15 : 0.6)) * Math.min(1, (want - 0.42) * 4)));
      const end = block(ax, az, bx, bz, nx, nz, out, y, thick, last ? last.out : -0.4, cliff ? last?.end ?? null : undefined);
      last = { out, end: cliff ? end : null };
    }
  }
  function block(ax: number, az: number, bx: number, bz: number, nx: number, nz: number, out: number, y: number, thick: number, before: number, joins?: End | null): End {
    const cliff = joins !== undefined;
    const long = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / long, tz = (bz - az) / long, o0 = joins?.o ?? out * (0.7 + rnd() * 0.5), o1 = out * (0.7 + rnd() * 0.5), tone = cliff ? 1 : 0.8 + rnd() * 0.35, sun = sunny((ax + bx) / 2, (az + bz) / 2), jag = (k: number): number => (rnd() - 0.5) * k;
    // broken off, not cut: the front has an edge down its middle, no two corners are level and no edge is upright
    const w = 0.3 + rnd() * 0.4, mx = ax + (bx - ax) * w, mz = az + (bz - az) * w, om = Math.max(0.12, out + jag(0.7) * Math.min(1, out * 2)), uneven = cliff ? 0.7 : 0.3, t0 = joins?.top ?? y + jag(uneven), t1 = y + jag(uneven), tm = y + jag(uneven), rim = 0.12 + rnd() * 0.25, lean = Math.min(0.5, long * 0.2);
    const p = (x: number, z: number, o: number, h: number): number[] => [x + nx * o, h, z + nz * o];
    const foot = (x: number, z: number, o: number): number[] => { const s = jag(lean), X = x + tx * s, Z = z + tz * s; return p(X, Z, o + 0.12, Math.min(y - Math.min(0.5, thick * 0.5), L.hAt(X + nx * (o + 0.12), Z + nz * (o + 0.12)) - 0.3)); };
    const back = (x: number, z: number, h: number): number[] => p(x, z, -0.75, Math.min(h + 0.1, L.hAt(x - nx * 0.75, z - nz * 0.75) + 0.05)); // over a crest it dips into the grass
    const A = joins?.edge ?? p(ax, az, o0, t0), M = p(mx, mz, om, tm), B = p(bx, bz, o1, t1), a = joins?.foot ?? foot(ax, az, o0), m = foot(mx, mz, om), c = foot(bx, bz, o1), A1 = joins?.rim ?? p(ax, az, o0 - rim, t0 + 0.09), M1 = p(mx, mz, om - rim * 1.5, tm + 0.09), B1 = p(bx, bz, o1 - rim, t1 + 0.09), A2 = joins?.back ?? back(ax, az, t0), B2 = back(bx, bz, t1), a2 = p(ax, az, -0.4, a[1]), c2 = p(bx, bz, -0.4, c[1]);
    const face = (0.36 + rnd() * 0.26) * tone, step = (0.54 + rnd() * 0.16) * tone, UP = [0, 1, 0], RIM = [nx * 0.9, 0.45, nz * 0.9];
    const bl: Block = { z: (az + bz) / 2, x: (ax + bx) / 2, y, wide: Math.hypot(bx - ax, bz - az) / 2 + out, near: [], far: [] }; all.push(bl);
    const corner = (v: number[], n: number[], k: number): number => { pos.push(v[0], v[1], v[2]); nor.push(n[0], n[1], n[2]); col.push(k * sun[0], k * 0.95 * sun[1], k * 0.88 * sun[2]); return pos.length / 3 - 1; };
    // whichever way round the corners come, the face looks along its normal
    const tri = (to: number[][], n: number[], a: number, b: number, c: number): void => {
      const e = (i: number, j: number, k: number): number => pos[i * 3 + k] - pos[j * 3 + k], out = (e(b, a, 1) * e(c, a, 2) - e(b, a, 2) * e(c, a, 1)) * n[0] + (e(b, a, 2) * e(c, a, 0) - e(b, a, 0) * e(c, a, 2)) * n[1] + (e(b, a, 0) * e(c, a, 1) - e(b, a, 1) * e(c, a, 0)) * n[2] >= 0;
      for (const t of to) t.push(a, out ? b : c, out ? c : b);
    };
    const flat = (to: number[][], k: number, n: number[], ...v: number[][]): void => { const q = v.map((u) => corner(u, n, k)); tri(to, n, q[0], q[1], q[2]); tri(to, n, q[0], q[2], q[3]); };
    // two facets, each with its own facing and light
    const both = [bl.near, bl.far], facet = (P: number[], Q: number[], f: number[], g: number[]): void => { const dx = Q[0] - P[0], dz = Q[2] - P[2], d = Math.hypot(dx, dz) || 1, sg = -dz * nx + dx * nz > 0 ? 1 : -1; flat(both, face * (0.9 + rnd() * 0.25), [-dz / d * sg, 0.05, dx / d * sg], f, g, Q, P); };
    facet(A, M, a, m); facet(M, B, m, c);
    const t = [corner(A, RIM, step), corner(M, RIM, step), corner(B, RIM, step), corner(A1, UP, step), corner(M1, UP, step), corner(B1, UP, step), corner(A2, UP, step), corner(B2, UP, step)], top = (to: number[], ...f: number[][]): void => { for (const [a, b, c] of f) tri([to], UP, t[a], t[b], t[c]); };
    top(bl.near, [0, 1, 4], [0, 4, 3], [1, 2, 5], [1, 5, 4], [3, 4, 6], [4, 7, 6], [4, 5, 7]); top(bl.far, [0, 1, 6], [1, 7, 6], [1, 2, 7]);
    // the side that looks out beside a neighbour that lies further back; the other one from near by, and on the thick beds
    if (!joins && o0 > before + 0.15) flat(both, face * 0.85, [nz, 0, -nx], a2, a, A, A2);
    if (!cliff && o1 > 0.3) flat(thick > 1 ? both : [bl.near], face * 0.85, [-nz, 0, nx], c, c2, B2, B);
    return { o: o1, top: t1, foot: c, back: B2, rim: B1, edge: B };
  }
}

const ROW = 4, ROWS = Math.ceil(MAP_HALF * 2 / ROW);
/** All beds as one shape: the triangles for near by, then those for afar over the same corners; both in rows from north to south, so what is in view is one piece. */
export class Beds {
  readonly geo = new THREE.BufferGeometry(); private index: Uint32Array; private whole: Uint32Array | null = null; private at: [number, number][] = [];
  /** where each row begins, near and far */
  private starts = [new Uint32Array(ROWS + 1), new Uint32Array(ROWS + 1)];
  constructor(pos: number[], nor: number[], col: number[], private blocks: Block[]) {
    for (const [k, a] of [['position', pos], ['normal', nor], ['color', col]] as const) this.geo.setAttribute(k, new THREE.BufferAttribute(new Float32Array(a), 3));
    this.geo.setAttribute('aEmissive', new THREE.BufferAttribute(new Float32Array(pos.length), 3));
    const row = (b: Block): number => Math.max(0, Math.min(ROWS - 1, Math.floor((b.z + MAP_HALF) / ROW)));
    blocks.sort((a, b) => row(a) - row(b)); const all: number[] = [];
    for (const [k, st] of this.starts.entries()) { let r = 0; for (const [i, b] of blocks.entries()) { while (r <= row(b)) st[r++] = all.length; (this.at[i] ??= [0, 0])[k] = all.length; for (const v of k ? b.far : b.near) all.push(v); } while (r <= ROWS) st[r++] = all.length; }
    this.index = new Uint32Array(all); this.geo.setIndex(new THREE.BufferAttribute(this.index, 1));
  }
  /** what to draw for a view over the land from z0 to z1: first corner, how many */
  range(z0: number, z1: number, far: boolean): [number, number] {
    const st = this.starts[far ? 1 : 0], a = Math.max(0, Math.min(ROWS, Math.floor((z0 + MAP_HALF) / ROW))), b = Math.max(a, Math.min(ROWS, Math.ceil((z1 + MAP_HALF) / ROW)));
    return [st[a], st[b] - st[a]];
  }
  /** a tower stands here: blocks that would reach into it go; the bank below carries it and stays */
  clear(x: number, y: number, z: number, r: number): boolean {
    const I = this.geo.index!; let gone = false;
    for (const [i, b] of this.blocks.entries()) if (b.y > y - 0.4 && Math.hypot(b.x - x, b.z - z) < r + b.wide) {
      this.whole ??= this.index.slice(); gone = true;
      for (const [k, n] of [b.near.length, b.far.length].entries()) { this.index.fill(0, this.at[i][k], this.at[i][k] + n); I.addUpdateRange(this.at[i][k], n); }
    }
    if (gone) I.needsUpdate = true; return gone;
  }
  regrow(): void { if (!this.whole) return; const I = this.geo.index!; this.index.set(this.whole); this.whole = null; I.clearUpdateRanges(); I.needsUpdate = true; }
}
