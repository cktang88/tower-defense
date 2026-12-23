// CPU-side analysis of the map shared by terrain, bridges and prop scattering.
import { GRID, CELL, MAP_HALF, CHASM_FLOOR, FORTRESS, LAYOUTS, heightAt, type MapData } from '../../sim/map';
const LAYOUT_NAME = (m: MapData) => LAYOUTS[m.layout]?.name;
import { fbm, smoothstep, lerp, clamp } from '../../sim/rng';
import { runNow } from '../../perf/scheduler';
import { breakBanks } from './ledges';

export interface BridgeSpan {
  x: number; z: number;
  dx: number; dz: number; // unit direction along the bridge (path direction)
  t0: number; t1: number; // extent along the direction (t0 < 0 < t1)
  halfWidth: number;
  deckY: (t: number) => number; // deck top height at parameter t
}

export interface Hub { x: number; z: number; r: number }

export interface Layout {
  N: number;
  /** render heights (bridge strips carved out so the stone bridges span a real gorge) */
  heights: Float32Array;
  roadDist: Float32Array; // metres to the nearest path centreline (clamped 30)
  cavity: Float32Array; // blurred height minus height (>0 in hollows)
  wet: Float32Array; // 1 at the chasm rim
  /** metres to the nearest building place, on the grid (ledges.ts); none on Low, where the banks stay whole */
  clear: Float32Array | null;
  bridges: BridgeSpan[]; // rendered spans (near-duplicate sim bridges merged)
  bridgeOwner: number[]; // map.bridges index -> rendered span index
  chasmDepth: (x: number, z: number) => number;
  chasmHalfWidth: (x: number) => number;
  hAt: (x: number, z: number) => number; // bilinear on render heights
  /** paved junction plazas: same-level crossings, merges and splits of the roads (and loop self-crossings) */
  hubs: Hub[];
  roadDistAt: (x: number, z: number) => number;
  slopeAt: (x: number, z: number) => number; // |grad h|
}

export function computeLayout(map: MapData, broken = false): Layout { return runNow(layoutJob(map, broken)); }

/** The same in slices. It depends on the map alone, so every biome of a run shares one. */
/** `broken`: the banks as ledges of rock */
export function* layoutJob(map: MapData, broken = false): Generator<void, Layout> {
  const N = GRID + 1;
  const seed = map.seed;
  const chasmHalfWidth = map.chasmHalfWidth;
  const chasmDepth = (x: number, z: number) => {
    const cz = map.chasmZ(x);
    const cw = chasmHalfWidth(x);
    const cd = Math.abs(z - cz);
    if (cd < cw + 4 && Math.abs(x) < 96) return 1 - smoothstep(cw - 1.5, cw + 3, cd);
    return 0;
  };

  // --- road distance field
  const roadDist = new Float32Array(N * N).fill(30);
  for (const p of map.paths) {
    const n = p.pts.length / 2;
    for (let i = 0; i < n; i++) {
      if (i % 24 === 23) yield;
      if (p.lvl[i]) continue; // on a deck: the ground knows nothing of it
      const px = p.pts[i * 2], pz = p.pts[i * 2 + 1];
      const R = 30;
      const gx0 = Math.max(0, Math.floor((px - R + MAP_HALF) / CELL)), gx1 = Math.min(GRID, Math.ceil((px + R + MAP_HALF) / CELL));
      const gz0 = Math.max(0, Math.floor((pz - R + MAP_HALF) / CELL)), gz1 = Math.min(GRID, Math.ceil((pz + R + MAP_HALF) / CELL));
      for (let gz = gz0; gz <= gz1; gz++) for (let gx = gx0; gx <= gx1; gx++) {
        const wx = gx * CELL - MAP_HALF, wz = gz * CELL - MAP_HALF;
        const k = gz * N + gx, was = roadDist[k];
        if ((wx - px) ** 2 + (wz - pz) ** 2 > was * was * 1.000001) continue; // most are: no root for those
        const d = Math.hypot(wx - px, wz - pz);
        if (d < was) roadDist[k] = d;
      }
    }
  }
  const sampleGrid = (arr: Float32Array, x: number, z: number) => {
    const fx = clamp((x + MAP_HALF) / CELL, 0, GRID - 0.0001), fz = clamp((z + MAP_HALF) / CELL, 0, GRID - 0.0001);
    const ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz;
    const a = arr[iz * N + ix], b = arr[iz * N + ix + 1], c = arr[(iz + 1) * N + ix], d = arr[(iz + 1) * N + ix + 1];
    return lerp(lerp(a, b, tx), lerp(c, d, tx), tz);
  };
  const roadDistAt = (x: number, z: number) => sampleGrid(roadDist, x, z);

  // --- bridges: find where the gorge really is along each bridge axis
  const bridgeOwner: number[] = [];
  const uniq: MapData['bridges'] = [];
  for (const b of map.bridges) {
    const j = uniq.findIndex((u) => Math.hypot(u.x - b.x, u.z - b.z) < 7);
    if (j >= 0) { bridgeOwner.push(j); continue; }
    bridgeOwner.push(uniq.length);
    uniq.push(b);
  }
  const bridges: BridgeSpan[] = uniq.map((b) => {
    const dx = Math.sin(b.angle), dz = Math.cos(b.angle);
    const walk = (dir: number) => {
      let t = 0;
      for (; t < 40; t += 0.25) {
        const x = b.x + dx * t * dir, z = b.z + dz * t * dir;
        // probe both sides of the road strip (the strip itself keeps road height in the sim)
        const ox = dz * 5, oz = -dx * 5;
        const d = Math.max(chasmDepth(x + ox, z + oz), chasmDepth(x - ox, z - oz));
        if (d < 0.05) break;
      }
      return t + 2.5;
    };
    const t0 = -walk(-1), t1 = walk(1);
    const deckAt = (t: number) => heightAt(map, b.x + dx * t, b.z + dz * t);
    // the deck lies where the sim's road lies, only without its small bumps: whoever crosses has the stone under his feet
    const deckY = (t: number) => (deckAt(t - 1.2) + deckAt(t) * 2 + deckAt(t + 1.2)) / 4;
    return { x: b.x, z: b.z, dx, dz, t0, t1, halfWidth: b.halfWidth, deckY };
  });

  // --- render heights: carve the earthen strip under each bridge
  const heights = new Float32Array(map.heights);
  for (const br of bridges) {
    yield;
    for (let gz = 0; gz <= GRID; gz++) for (let gx = 0; gx <= GRID; gx++) {
      const x = gx * CELL - MAP_HALF, z = gz * CELL - MAP_HALF;
      const rx = x - br.x, rz = z - br.z;
      const t = rx * br.dx + rz * br.dz;
      const u = rx * br.dz - rz * br.dx;
      if (t < br.t0 - 1 || t > br.t1 + 1 || Math.abs(u) > br.halfWidth + 3) continue;
      const depth = chasmDepth(x, z);
      if (depth <= 0) continue;
      const k = gz * N + gx;
      const floor = CHASM_FLOOR + fbm(x * 0.2, z * 0.2, seed) * 4;
      heights[k] = Math.min(heights[k], lerp(heights[k], floor, depth));
    }
  }
  const clear = broken ? yield* breakBanks(map, heights, roadDist, chasmDepth) : null;
  const hAt = (x: number, z: number) => sampleGrid(heights, x, z);
  const slopeAt = (x: number, z: number) => {
    const e = CELL;
    return Math.hypot(hAt(x + e, z) - hAt(x - e, z), hAt(x, z + e) - hAt(x, z - e)) / (2 * e);
  };

  // --- cavity (two-scale box blur minus height)
  const blur = (src: Float32Array, r: number) => {
    const tmp = new Float32Array(N * N), out = new Float32Array(N * N);
    for (let z = 0; z < N; z++) {
      let acc = 0, cnt = 0;
      for (let x = -r; x <= r; x++) if (x >= 0 && x < N) { acc += src[z * N + x]; cnt++; }
      for (let x = 0; x < N; x++) {
        tmp[z * N + x] = acc / cnt;
        const xo = x - r, xi = x + r + 1;
        if (xo >= 0) { acc -= src[z * N + xo]; cnt--; }
        if (xi < N) { acc += src[z * N + xi]; cnt++; }
      }
    }
    for (let x = 0; x < N; x++) {
      let acc = 0, cnt = 0;
      for (let z = -r; z <= r; z++) if (z >= 0 && z < N) { acc += tmp[z * N + x]; cnt++; }
      for (let z = 0; z < N; z++) {
        out[z * N + x] = acc / cnt;
        const zo = z - r, zi = z + r + 1;
        if (zo >= 0) { acc -= tmp[zo * N + x]; cnt--; }
        if (zi < N) { acc += tmp[zi * N + x]; cnt++; }
      }
    }
    return out;
  };
  yield;
  const b1 = blur(heights, 3), b2 = blur(heights, 10);
  const cavity = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) cavity[i] = clamp((b1[i] - heights[i]) * 0.6 + (b2[i] - heights[i]) * 0.25, -4, 4);

  // --- wetness near the gorge
  const wet = new Float32Array(N * N);
  for (let gz = 0; gz <= GRID; gz++) { if (gz % 20 === 0) yield; for (let gx = 0; gx <= GRID; gx++) {
    const x = gx * CELL - MAP_HALF, z = gz * CELL - MAP_HALF;
    if (Math.abs(x) > 99) continue;
    const d = Math.abs(z - map.chasmZ(x)) - chasmHalfWidth(x);
    wet[gz * N + gx] = 1 - smoothstep(-1, 9 + fbm(x * 0.1, z * 0.1, seed + 4) * 6, d);
  } }

  yield;
  const hubs = findHubs(map);
  yield;
  const hubsOk = hubs.filter((h) => chasmDepth(h.x, h.z) < 0.01 && Math.abs(h.z - map.chasmZ(h.x)) > chasmHalfWidth(h.x) + h.r);
  return { N, heights, clear, roadDist, cavity, wet, bridges, bridgeOwner, chasmDepth, chasmHalfWidth, hAt, roadDistAt, slopeAt, hubs: hubsOk };
}

/**
 * Junctions worth a paved plaza: where two roads cross at an angle, where roads merge into or split from a
 * shared trunk, and where a looping road crosses itself. Deterministic, pure maths on the path samples.
 */
export function findHubs(map: MapData): Hub[] {
  const raw: Hub[] = [];
  const add = (x: number, z: number, r: number) => {
    if (Math.hypot(x - FORTRESS.x, z - FORTRESS.z) < FORTRESS.r + 6) return;
    if (Math.max(Math.abs(x), Math.abs(z)) > MAP_HALF - 8) return;
    raw.push({ x, z, r });
  };
  const P = map.paths;
  const NEAR = 1.6; // centrelines this close count as one road
  // spatial hash of every path's samples (2 m cells)
  const grid = new Map<number, number[]>();
  const key = (x: number, z: number) => (Math.floor(x / 2) + 200) * 1000 + Math.floor(z / 2) + 200;
  P.forEach((p, pi) => { for (let j = 0; j < p.pts.length / 2; j++) { const k = key(p.pts[j * 2], p.pts[j * 2 + 1]); let c = grid.get(k); if (!c) grid.set(k, (c = [])); c.push(pi, j); } });
  for (let a = 0; a < P.length; a++) for (let b = 0; b < P.length; b++) {
    const pa = P[a].pts, pb = P[b].pts, na = pa.length / 2;
    // run-length of "a is on b" along a: run ends are merges/splits, short runs are crossings
    let runStart = -1;
    for (let i = 0; i <= na; i++) {
      let on = false;
      if (i < na) {
        const x = pa[i * 2], z = pa[i * 2 + 1];
        const cx = Math.floor(x / 2), cz = Math.floor(z / 2);
        for (let gx = cx - 1; gx <= cx + 1 && !on; gx++) for (let gz = cz - 1; gz <= cz + 1 && !on; gz++) {
          const c = grid.get((gx + 200) * 1000 + gz + 200);
          if (!c) continue;
          for (let q = 0; q < c.length; q += 2) {
            if (c[q] !== b) continue;
            const j = c[q + 1];
            if (a === b && Math.abs(i - j) < 30) continue; // a loop must have travelled away before it crosses itself
            const dx = pb[j * 2] - x, dz = pb[j * 2 + 1] - z;
            if (dx * dx + dz * dz < NEAR * NEAR && P[a].lvl[i] === 0 && P[b].lvl[j] === 0) { on = true; break; }
          }
        }
      }
      if (on && runStart < 0) runStart = i;
      if (!on && runStart >= 0) {
        const len = i - runStart; // ~1 m per sample
        if (len < 12) {
          const m = Math.floor((runStart + i - 1) / 2);
          add(pa[m * 2], pa[m * 2 + 1], 6); // crossing
        } else if (a !== b) {
          // merge (unless the shared run starts at the spawn) and split (unless it runs into the gate)
          if (runStart > 2) add(pa[runStart * 2], pa[runStart * 2 + 1], 5.5);
          if (i < na - 2) add(pa[(i - 1) * 2], pa[(i - 1) * 2 + 1], 5.5);
        }
        runStart = -1;
      }
    }
  }
  // nearby junctions share one plaza: greedy clusters (12 m), centred on their points, wide enough to cover them
  const out: Hub[] = [];
  const used = new Set<number>();
  raw.forEach((h, i) => {
    if (used.has(i)) return;
    const grp = raw.filter((q, j) => !used.has(j) && Math.hypot(q.x - h.x, q.z - h.z) < 12);
    raw.forEach((q, j) => { if (grp.includes(q)) used.add(j); });
    const x = grp.reduce((s2, q) => s2 + q.x, 0) / grp.length, z = grp.reduce((s2, q) => s2 + q.z, 0) / grp.length;
    const spread = Math.max(...grp.map((q) => Math.hypot(q.x - x, q.z - z)));
    out.push({ x, z, r: Math.min(8, Math.max(...grp.map((q) => q.r)) + spread * 0.6) });
  });
  return out;
}

export const fortressDist = (x: number, z: number) => Math.hypot(x - FORTRESS.x, z - FORTRESS.z);
