// A tiling picture of cauliflower clouds, worked out once: balls beside balls, with smaller balls on them. One look gives a pixel
// its height and which way it faces, so smoke and vapour can be lit by the sun of the act without looking next door.
//   r height 0..1 (0 in the folds)   g, b slope along x and z, 0.5 = flat   a a soft cloud for thickness
import * as THREE from 'three/webgpu';
import { runNow } from '../../perf/scheduler';

const SIZE = 256;
/** cells of the largest balls along a side: a picture laid over 8 m has balls of 1.6 m */
export const PUFF_CELLS = 5;
let cached: THREE.DataTexture | null = null;
const hash = (x: number, y: number, s: number): number => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

/** height of the highest ball over a place, balls of different size, `n` cells round */
function balls(u: number, v: number, n: number, seed: number): number {
  const x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y); let top = 0;
  for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
    const p = (i + a + n) % n, q = (j + b + n) % n, r = 0.42 + 0.42 * hash(p, q, seed + 2);
    const d2 = ((i + a + 0.15 + 0.7 * hash(p, q, seed)) - x) ** 2 + ((j + b + 0.15 + 0.7 * hash(p, q, seed + 1)) - y) ** 2;
    top = Math.max(top, Math.sqrt(Math.max(0, r * r - d2)) / 0.84);
  }
  return top;
}

export function puffTexture(): THREE.DataTexture { return cached ?? runNow(puffJob()); }
/** the same in slices, before a shader asks for it */
export function* puffJob(): Generator<void, THREE.DataTexture> {
  if (cached) return cached;
  const H = new Float32Array(SIZE * SIZE), d = new Uint8Array(SIZE * SIZE * 4), at = (x: number, y: number): number => H[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)];
  for (let y = 0; y < SIZE; y++, y % 16 || (yield)) for (let x = 0; x < SIZE; x++) {
    const u = x / SIZE, v = y / SIZE;
    H[y * SIZE + x] = balls(u, v, PUFF_CELLS, 1) * 0.6 + balls(u, v, PUFF_CELLS * 2 + 1, 11) * 0.27 + balls(u, v, PUFF_CELLS * 5, 21) * 0.13;
  }
  // spread over the whole range, so that a threshold means a share of the area
  const sorted = Float32Array.from(H).sort(); for (let i = 0; i < H.length; i++) H[i] = Math.min(1, Math.max(0, (H[i] - sorted[(H.length * 0.02) | 0]) / (sorted[(H.length * 0.98) | 0] - sorted[(H.length * 0.02) | 0])));
  const byte = (v: number): number => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let y = 0; y < SIZE; y++, y % 32 || (yield)) for (let x = 0; x < SIZE; x++) {
    const o = (y * SIZE + x) * 4; let soft = 0;
    for (const [a, b] of [[0, 0], [9, 0], [-9, 0], [0, 9], [0, -9]]) soft += at(x + a, y + b) / 5;
    d[o] = byte(at(x, y)); d[o + 1] = byte(0.5 + (at(x + 1, y) - at(x - 1, y)) * 7); d[o + 2] = byte(0.5 + (at(x, y + 1) - at(x, y - 1)) * 7); d[o + 3] = byte(soft);
  }
  if (cached) return cached;
  const t = (cached = new THREE.DataTexture(d, SIZE, SIZE, THREE.RGBAFormat, THREE.UnsignedByteType));
  t.name = 'fx-puffs'; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true;
  return t;
}
