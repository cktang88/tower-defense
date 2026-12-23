// Where each kind of ground belongs, worked out from the land and from what stands on it: worn earth by roads, along
// footpaths and round camps; stones at the foot of cliffs; lush grass and moss in hollows; litter under trees.
// One small picture of the whole map (about 40 cm a pixel) that the painting (terrain.ts) sharpens with the scans' own height.
// Nothing here is a random cloud.
import * as THREE from 'three/webgpu';
import { GRID, CELL, LAYOUTS, MAP_HALF, FORTRESS, type MapData } from '../../sim/map';
import { clamp, fbm, smoothstep } from '../../sim/rng';
import type { Layout } from './layout';

export const COVER_N = 512, SHADE_N = 1024;
/** how much sun the land beyond the map gets */
export const CLOUDED = 0.4;
export const WORN = 0, STONES = 1, LUSH = 2, LITTER = 3;

export class Cover {
  readonly data = new Uint8Array(COVER_N * COVER_N * 4);
  readonly tex: THREE.DataTexture;
  /** 20 cm a dot, painted into the ground so that it costs the frame nothing. r: how much what stands there keeps the sky off it. g: sun between the clouds (sunAt) */
  readonly shadeData = new Uint8Array(SHADE_N * SHADE_N * 2);
  readonly shade: THREE.DataTexture;
  constructor() {
    const t = this.tex = new THREE.DataTexture(this.data, COVER_N, COVER_N, THREE.RGBAFormat);
    t.magFilter = t.minFilter = THREE.LinearFilter; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true;
    const s = this.shade = new THREE.DataTexture(this.shadeData, SHADE_N, SHADE_N, THREE.RGFormat);
    s.magFilter = s.minFilter = THREE.LinearFilter; s.colorSpace = THREE.NoColorSpace; s.needsUpdate = true;
  }
  /** 0..1 at a place in the world */
  at(x: number, z: number, kind: number): number {
    const S = COVER_N / (MAP_HALF * 2), px = clamp(Math.floor((x + MAP_HALF) * S), 0, COVER_N - 1), pz = clamp(Math.floor((z + MAP_HALF) * S), 0, COVER_N - 1);
    return this.data[(pz * COVER_N + px) * 4 + kind] / 255;
  }
  /** a round patch, strongest in the middle and gone at r; `core`: the part of r that has all of it */
  stamp(x: number, z: number, r: number, kind: number, amount = 1, core = 0.25): void {
    const S = COVER_N / (MAP_HALF * 2), cx = (x + MAP_HALF) * S - 0.5, cz = (z + MAP_HALF) * S - 0.5, R = r * S, D = this.data;
    for (let j = Math.max(0, Math.ceil(cz - R)); j <= Math.min(COVER_N - 1, cz + R); j++) for (let i = Math.max(0, Math.ceil(cx - R)); i <= Math.min(COVER_N - 1, cx + R); i++) {
      const d = Math.hypot(i - cx, j - cz) / R; if (d >= 1) continue;
      const o = (j * COVER_N + i) * 4 + kind, v = 255 * amount * (1 - smoothstep(core, 1, d));
      if (v > D[o]) D[o] = v;
    }
  }
  /** a footpath from a to b, a little winding, fainter toward its end */
  path(ax: number, az: number, bx: number, bz: number, seed: number): void {
    const len = Math.hypot(bx - ax, bz - az), n = Math.max(2, Math.ceil(len / 0.35)), ux = -(bz - az) / len, uz = (bx - ax) / len;
    for (let k = 0; k <= n; k++) {
      const t = k / n, off = (fbm(t * len * 0.09, seed * 3.7, 11, 2) - 0.5) * Math.min(len * 0.35, 6) * Math.sin(Math.PI * t);
      this.stamp(ax + (bx - ax) * t + ux * off, az + (bz - az) * t + uz * off, 1.05, WORN, 0.95 - 0.25 * t, 0.2);
    }
  }
  /** the ground is dark where something stands on it, and less so up to `r` metres away */
  dim(x: number, z: number, r: number, amount: number): void {
    const S = SHADE_N / (MAP_HALF * 2), cx = (x + MAP_HALF) * S - 0.5, cz = (z + MAP_HALF) * S - 0.5, R = r * S, D = this.shadeData;
    for (let j = Math.max(0, Math.ceil(cz - R)); j <= Math.min(SHADE_N - 1, cz + R); j++) for (let i = Math.max(0, Math.ceil(cx - R)); i <= Math.min(SHADE_N - 1, cx + R); i++) {
      const d = ((i - cx) ** 2 + (j - cz) ** 2) / (R * R); if (d >= 1) continue;
      const v = 255 * amount * (1 - d) * (1 - d), o = (j * SHADE_N + i) * 2;
      if (v > D[o]) D[o] = v;
    }
  }
  /** 0 in the shadow of a cloud, 1 in the sun */
  sunAt(x: number, z: number): number {
    const S = SHADE_N / (MAP_HALF * 2), i = clamp(Math.floor((x + MAP_HALF) * S), 0, SHADE_N - 1), j = clamp(Math.floor((z + MAP_HALF) * S), 0, SHADE_N - 1);
    return this.shadeData[(j * SHADE_N + i) * 2 + 1] / 255;
  }
  done(): void { this.tex.needsUpdate = this.shade.needsUpdate = true; }
  dispose(): void { this.tex.dispose(); this.shade.dispose(); }
}

/** what follows from the land alone; propsJob adds what stands on it */
export function* coverJob(L: Layout, map: MapData): Generator<void, Cover> {
  const c = new Cover(), D = c.data, G = GRID + 1, H = L.heights, K = MAP_HALF * 2 / COVER_N;
  // steep ground, and how high the steep ground nearby is
  const steep = new Float32Array(G * G), foot = new Float32Array(G * G);
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const a = H[j * G + Math.max(0, i - 1)] - H[j * G + Math.min(GRID, i + 1)], b = H[Math.max(0, j - 1) * G + i] - H[Math.min(GRID, j + 1) * G + i];
    steep[j * G + i] = smoothstep(0.75, 1.15, Math.hypot(a, b) / (2 * CELL));
  }
  yield;
  const R = 4, near: [number, number, number][] = [];
  for (let v = -R; v <= R; v += 1) for (let u = -R; u <= R; u += 1) { const d = Math.hypot(u, v); if (d <= R + 0.3) near.push([u, v, 1 - d / (R + 1.2)]); }
  // from the steep places outwards: most of the land has none near
  const up = new Float64Array(G * G);
  for (let j = 0; j < G; j++) {
    if (j % 32 === 31) yield;
    for (let i = 0; i < G; i++) {
      const at = j * G + i, much = steep[at], h = H[at]; if (!(much > 0)) continue;
      for (const [u, v, w] of near) {
        const x = i + u, z = j + v; if (x < 0 || z < 0 || x > GRID || z > GRID) continue;
        const k = z * G + x, rise = h - H[k]; if (rise <= 0.5) continue;
        const e = much * smoothstep(0.5, 2.2, rise) * w; if (e > up[k]) up[k] = e;
      }
    }
  }
  for (let k = 0; k < up.length; k++) foot[k] = up[k] * (1 - steep[k] * 0.6);
  yield;
  // between the points of the coarse grid; where a dot lies in it is the same for every row and column of a picture n dots wide
  const dots = (n: number) => {
    const cell = new Int32Array(n), part = new Float64Array(n);
    for (let i = 0; i < n; i++) { const f = clamp(((i + 0.5) * (MAP_HALF * 2 / n) - MAP_HALF + MAP_HALF) / CELL, 0, GRID - 1e-3); cell[i] = Math.floor(f); part[i] = f - cell[i]; }
    return (a: Float32Array, i: number, j: number): number => {
      const u = part[i], v = part[j], k = cell[j] * G + cell[i];
      return (a[k] * (1 - u) + a[k + 1] * u) * (1 - v) + (a[k + G] * (1 - u) + a[k + G + 1] * u) * v;
    };
  };
  const grid = dots(COVER_N), fine = dots(SHADE_N);
  for (let j = 0; j < COVER_N; j++) {
    if (j % 24 === 23) yield;
    for (let i = 0; i < COVER_N; i++) {
      const x = (i + 0.5) * K - MAP_HALF, z = (j + 0.5) * K - MAP_HALF, o = (j * COVER_N + i) * 4, road = grid(L.roadDist, i, j), cav = grid(L.cavity, i, j);
      // carts and feet wander off the road, more in some stretches than in others
      const reach = road < 3.1 || road > 7.2 ? 7.2 : 4.0 + 3.2 * fbm(x * 0.07, z * 0.07, map.seed + 61, 2);
      const court = Math.hypot(x - FORTRESS.x, z - FORTRESS.z) - FORTRESS.r;
      D[o + WORN] = 255 * Math.max(1 - smoothstep(3.1, reach, road), 1 - smoothstep(0, 4.5, court));
      D[o + STONES] = 255 * clamp(grid(foot, i, j) * 1.25, 0, 1);
      D[o + LUSH] = 255 * smoothstep(0.1, 1.3, cav);
    }
  }
  // the floor of The Quarry is broken stone, not meadow
  if (LAYOUTS[map.layout]?.name === 'The Quarry') for (let j = 0; j < COVER_N; j++) for (let i = 0; i < COVER_N; i++) {
    const x = (i + 0.5) * K - MAP_HALF, z = (j + 0.5) * K - MAP_HALF, d = Math.hypot(x / 50, (z - 42) / 50), o = (j * COVER_N + i) * 4; if (d > 1.05) continue;
    const pit = 1 - smoothstep(0.86, 1.05, d + (fbm(x * 0.06, z * 0.06, map.seed + 5, 3) - 0.5) * 0.25);
    D[o + STONES] = Math.max(D[o + STONES], 255 * pit * (0.72 + 0.28 * fbm(x * 0.15, z * 0.15, map.seed + 6, 2))); D[o + LUSH] *= 1 - pit;
  }
  // The sun breaks through the clouds in broad clearings, mostly over the roads and the fort, where the play is; the land beyond
  // the map lies at CLOUDED throughout, so nothing shows where the two meet. Worked out on the coarse grid: it is soft anyway
  const sun = new Float32Array(G * G);
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    if (j % 64 === 63 && !i) yield;
    const x = i * CELL - MAP_HALF, z = j * CELL - MAP_HALF, home = Math.hypot(x - FORTRESS.x, z - FORTRESS.z) - FORTRESS.r;
    const open = fbm(x * 0.021, z * 0.021, map.seed + 97, 3) + 0.17 * Math.exp(-((L.roadDist[j * G + i] / 13) ** 2)) + 0.2 * Math.exp(-((Math.max(0, home) / 16) ** 2));
    const rim = smoothstep(MAP_HALF - 2, MAP_HALF - 16, Math.max(Math.abs(x), Math.abs(z)));
    sun[j * G + i] = CLOUDED + (smoothstep(0.44, 0.62, open) - CLOUDED) * rim;
  }
  for (let j = 0; j < SHADE_N; j++) {
    if (j % 64 === 63) yield;
    for (let i = 0; i < SHADE_N; i++) c.shadeData[(j * SHADE_N + i) * 2 + 1] = 255 * fine(sun, i, j);
  }
  return c;
}

/** a footpath from a place to the nearest road, if there is a sensible way */
export function pathToRoad(c: Cover, L: Layout, x: number, z: number, seed: number): void {
  let best = 34, bx = 0, bz = 0;
  for (let j = 0; j < L.N; j += 2) for (let i = 0; i < L.N; i += 2) if (L.roadDist[j * L.N + i] < 2) { const px = i * CELL - MAP_HALF, pz = j * CELL - MAP_HALF, d = Math.hypot(px - x, pz - z); if (d < best) { best = d; bx = px; bz = pz; } }
  if (best >= 34) return;
  for (let k = 1; k < 12; k++) { const t = k / 12, qx = x + (bx - x) * t, qz = z + (bz - z) * t; if (L.slopeAt(qx, qz) > 0.75 || L.chasmDepth(qx, qz) > 0.01) return; } // nobody walks up a cliff
  c.path(bx, bz, x, z, seed);
}
