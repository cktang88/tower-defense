// Fir woods on the slopes round the board: dark, close together, thinning out towards the rock and the snow. Seen from 100 m and more, so a
// tree is two or three plain skirts of twigs in one mesh for all of them: one draw, no shadows of their own.
import * as THREE from 'three/webgpu';
import { MAP_HALF, type MapData } from '../../sim/map';
import { fbm, hash2, smoothstep as ss } from '../../sim/rng';
import type { BiomeStyle } from './biomes';
import { GeoBuilder, hex, mixRGB, scaleRGB, trs } from './geo';
import { propMaterial } from './propMat';
import { runNow } from '../../perf/scheduler';

const MOST = 1300, CELL = 5.5;
export interface FarWoods { mesh: THREE.Mesh | null; dispose(): void }

/** `skirt`: the mountains' own mesh, a square grid of points (skirtJob); the trees stand on that */
export function farWoods(map: MapData, S: BiomeStyle, skirt: THREE.BufferGeometry, half: number): FarWoods { return runNow(farWoodsJob(map, S, skirt, half)); }
/** the same in slices */
export function* farWoodsJob(map: MapData, S: BiomeStyle, skirt: THREE.BufferGeometry, half: number): Generator<void, FarWoods> {
  if (S.lava) return { mesh: null, dispose() {} }; // nothing grows in the canyon
  const p = skirt.getAttribute('position'), n = Math.round(Math.sqrt(p.count)), step = (half * 2) / (n - 1);
  const at = (x: number, z: number): { y: number; slope: number } => {
    const fx = (x + half) / step, fz = (z + half) / step, i = Math.min(n - 2, Math.floor(fx)), j = Math.min(n - 2, Math.floor(fz)), u = fx - i, v = fz - j, k = j * n + i;
    const a = p.getY(k), b = p.getY(k + 1), c = p.getY(k + n), d = p.getY(k + n + 1);
    return { y: u > v ? a + (b - a) * u + (d - b) * v : a + (d - c) * u + (c - a) * v, slope: Math.hypot(b - a, c - a) / step }; // the two triangles of a square, as they are drawn
  };
  const spots: { x: number; y: number; z: number; s: number; rank: number; r: number; out: number }[] = [], R = MAP_HALF + 190, m = Math.floor(R / CELL), line = S.snow > 0 ? 62 : 50;
  for (let j = -m; j <= m; j++) { if (j % 24 === 0) yield; for (let i = -m; i <= m; i++) {
    const r = hash2(i, j, map.seed + 71), x = (i + r * 0.9) * CELL, z = (j + hash2(i, j, map.seed + 72) * 0.9) * CELL, out = Math.max(Math.abs(x), Math.abs(z)) - MAP_HALF;
    if (out < 3) continue;
    const g = at(x, z); if (g.slope > 1.05 || g.y < -4) continue;
    const wood = ss(0.37, 0.55, fbm(x * 0.016, z * 0.016, map.seed + 73, 3)) * (1 - ss(line - 22, line, g.y)) * (1 - ss(0.65, 1.05, g.slope)), q = hash2(i, j, map.seed + 74);
    if (q < wood) spots.push({ x, y: g.y, z, r, s: (0.85 + hash2(i, j, map.seed + 75) * 0.6) * (1 - 0.35 * ss(line - 25, line, g.y)), rank: out * (0.6 + q), out });
  }
  }
  yield;
  spots.sort((a, b) => a.rank - b.rank); spots.length = Math.min(spots.length, MOST); spots.sort((a, b) => a.z - b.z); // row by row (rows.ts)
  const gb = new GeoBuilder(), lo = hex(S.id === 'frost' ? 0x26352c : 0x1c2c1c), snow = scaleRGB(hex(S.snowColor), 0.8), hi = hex(S.id === 'frost' ? 0x3d5145 : 0x35502c);
  for (const [i, t] of spots.entries()) {
    if (i % 200 === 199) yield;
    gb.setMatrix(trs(t.x, t.y, t.z, (t.r - 0.5) * 0.08, t.r * 6.28, 0, t.s)); const c = scaleRGB(mixRGB(lo, hi, t.r), 0.85), white = (k: number) => S.snow > 0 ? mixRGB(c, snow, k) : scaleRGB(c, 1 + k * 0.35); // snow lies thickest at the top
    gb.color = white(0.25);
    if (t.out > 80) gb.lathe([[2, 0.9], [0.7, 4.4]], 5);
    else { gb.lathe([[2.1, 0.9], [0.75, 3.1]], 5); gb.color = white(0.45); gb.lathe([[1.6, 2.7], [0.5, 5]], 5); }
    gb.color = white(0.65); gb.lathe([[t.out > 80 ? 1.35 : 1.1, t.out > 80 ? 3.9 : 4.6], [0, 8.6]], 5);
  }
  if (!gb.vertexCount) return { mesh: null, dispose() {} };
  const geo = gb.identity().build(), mat = propMaterial(S, { grain: 1, coverage: 0.8 }), mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'far-woods'; mesh.receiveShadow = false;
  return { mesh, dispose() { geo.dispose(); mat.dispose(); } };
}
