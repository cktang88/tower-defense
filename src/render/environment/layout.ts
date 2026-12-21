// CPU-side analysis of the map shared by terrain, bridges and prop scattering.
import { GRID, CELL, MAP_HALF, CHASM_FLOOR, FORTRESS, heightAt, type MapData } from '../../sim/map';
import { fbm, smoothstep, lerp, clamp } from '../../sim/rng';

export interface BridgeSpan {
  x: number; z: number;
  dx: number; dz: number; // unit direction along the bridge (path direction)
  t0: number; t1: number; // extent along the direction (t0 < 0 < t1)
  halfWidth: number;
  deckY: (t: number) => number; // deck top height at parameter t
}

export interface Layout {
  N: number;
  /** render heights (bridge strips carved out so the stone bridges span a real gorge) */
  heights: Float32Array;
  roadDist: Float32Array; // metres to the nearest path centreline (clamped 30)
  cavity: Float32Array; // blurred height minus height (>0 in hollows)
  wet: Float32Array; // 1 at the chasm rim
  bridges: BridgeSpan[]; // rendered spans (near-duplicate sim bridges merged)
  bridgeOwner: number[]; // map.bridges index -> rendered span index
  chasmDepth: (x: number, z: number) => number;
  chasmHalfWidth: (x: number) => number;
  hAt: (x: number, z: number) => number; // bilinear on render heights
  roadDistAt: (x: number, z: number) => number;
  slopeAt: (x: number, z: number) => number; // |grad h|
}

export function computeLayout(map: MapData): Layout {
  const N = GRID + 1;
  const seed = map.seed;
  const chasmHalfWidth = (x: number) => 6.5 + fbm(x * 0.08, 3, seed + 11) * 4;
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
      const px = p.pts[i * 2], pz = p.pts[i * 2 + 1];
      const R = 30;
      const gx0 = Math.max(0, Math.floor((px - R + MAP_HALF) / CELL)), gx1 = Math.min(GRID, Math.ceil((px + R + MAP_HALF) / CELL));
      const gz0 = Math.max(0, Math.floor((pz - R + MAP_HALF) / CELL)), gz1 = Math.min(GRID, Math.ceil((pz + R + MAP_HALF) / CELL));
      for (let gz = gz0; gz <= gz1; gz++) for (let gx = gx0; gx <= gx1; gx++) {
        const wx = gx * CELL - MAP_HALF, wz = gz * CELL - MAP_HALF;
        const d = Math.hypot(wx - px, wz - pz);
        const k = gz * N + gx;
        if (d < roadDist[k]) roadDist[k] = d;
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
    // smooth deck: straight line between abutments plus a gentle arch
    const y0 = deckAt(t0), y1 = deckAt(t1);
    const deckY = (t: number) => {
      const u = (t - t0) / (t1 - t0);
      return lerp(y0, y1, u) + Math.sin(u * Math.PI) * 0.6;
    };
    return { x: b.x, z: b.z, dx, dz, t0, t1, halfWidth: b.halfWidth, deckY };
  });

  // --- render heights: carve the earthen strip under each bridge
  const heights = new Float32Array(map.heights);
  for (const br of bridges) {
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
  const b1 = blur(heights, 3), b2 = blur(heights, 10);
  const cavity = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) cavity[i] = clamp((b1[i] - heights[i]) * 0.6 + (b2[i] - heights[i]) * 0.25, -4, 4);

  // --- wetness near the gorge
  const wet = new Float32Array(N * N);
  for (let gz = 0; gz <= GRID; gz++) for (let gx = 0; gx <= GRID; gx++) {
    const x = gx * CELL - MAP_HALF, z = gz * CELL - MAP_HALF;
    if (Math.abs(x) > 99) continue;
    const d = Math.abs(z - map.chasmZ(x)) - chasmHalfWidth(x);
    wet[gz * N + gx] = 1 - smoothstep(-1, 9 + fbm(x * 0.1, z * 0.1, seed + 4) * 6, d);
  }

  return { N, heights, roadDist, cavity, wet, bridges, bridgeOwner, chasmDepth, chasmHalfWidth, hAt, roadDistAt, slopeAt };
}

export const fortressDist = (x: number, z: number) => Math.hypot(x - FORTRESS.x, z - FORTRESS.z);
