// CPU-baked tileable noise texture shared by every environment material.
// Sampling a texture is far cheaper than evaluating 3D noise per pixel, and tiling is hidden by
// mixing several scales/rotations in the shaders.
//   R: tileable fbm (value noise, 6 octaves)
//   G: worley "stone" edge distance (F2 - F1): 0 in the mortar gaps, ~1 in stone centres
//   B: worley cell id (random per stone)
//   A: ridged high-frequency fbm (cracks, grain)
import * as THREE from 'three/webgpu';
import { runNow } from '../../perf/scheduler';

const SIZE = 512;
let cached: THREE.DataTexture | null = null;

function hashI(x: number, y: number, s: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** the random corner values of one lattice: looked up a hundred times each, so worked out once */
const corners = new Map<number, Float64Array>();
function lattice(period: number, seed: number): Float64Array {
  let a = corners.get(period * 1024 + seed);
  if (!a) { corners.set(period * 1024 + seed, a = new Float64Array(period * period)); for (let y = 0; y < period; y++) for (let x = 0; x < period; x++) a[y * period + x] = hashI(x, y, seed); }
  return a;
}

/** x and y are not negative */
function periodicValue(x: number, y: number, period: number, seed: number): number {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10), v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
  const L = lattice(period, seed), x0 = xi % period, x1 = (xi + 1) % period, y0 = (yi % period) * period, y1 = ((yi + 1) % period) * period;
  const a = L[y0 + x0], b = L[y0 + x1], c = L[y1 + x0], d = L[y1 + x1];
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbmP(x: number, y: number, period: number, oct: number, seed: number, ridged = false): number {
  let s = 0, amp = 0.5, norm = 0, f = 1;
  for (let o = 0; o < oct; o++) {
    let n = periodicValue(x * f, y * f, period * f, seed + o * 31);
    if (ridged) n = 1 - Math.abs(n * 2 - 1);
    s += n * amp;
    norm += amp;
    amp *= 0.5;
    f *= 2;
  }
  return s / norm;
}

export function getNoiseTexture(): THREE.DataTexture { return cached ?? runNow(noiseJob()); }

/** Bake the texture in slices of a few rows; the loading screen runs this before anything asks for the texture. */
export function* noiseJob(): Generator<void, THREE.DataTexture> {
  if (cached) return cached;
  // half-float: 8-bit quantisation shows up as stair-steps in bump derivatives and strata iso-lines
  const data = new Uint16Array(SIZE * SIZE * 4);
  const h = THREE.DataUtils.toHalfFloat;
  const CELLS = 12; // worley cells per tile
  const pts: number[] = [];
  for (let cy = 0; cy < CELLS; cy++) for (let cx = 0; cx < CELLS; cx++) {
    pts.push(cx + 0.15 + hashI(cx, cy, 7) * 0.7, cy + 0.15 + hashI(cx, cy, 9) * 0.7);
  }
  for (let y = 0; y < SIZE; y++) { if (y % 8 === 7) yield; for (let x = 0; x < SIZE; x++) {
    const u = x / SIZE, v = y / SIZE;
    const r = fbmP(u * 8, v * 8, 8, 6, 1);
    const a = fbmP(u * 16, v * 16, 16, 4, 5, true);
    // worley with wrap
    const px = u * CELLS, py = v * CELLS;
    const ix = Math.floor(px), iy = Math.floor(py);
    let f1 = 9, f2 = 9, id = 0;
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
      const cx = ix + ox, cy = iy + oy;
      const wx = ((cx % CELLS) + CELLS) % CELLS, wy = ((cy % CELLS) + CELLS) % CELLS;
      const k = (wy * CELLS + wx) * 2;
      const fx = cx + (pts[k] - wx), fy = cy + (pts[k + 1] - wy);
      const d = Math.hypot(fx - px, fy - py);
      if (d < f1) { f2 = f1; f1 = d; id = hashI(wx, wy, 3); } else if (d < f2) f2 = d;
    }
    const edge = Math.min(1, (f2 - f1) * 2.2);
    const i = (y * SIZE + x) * 4;
    data[i] = h(r);
    data[i + 1] = h(edge);
    data[i + 2] = h(id);
    data[i + 3] = h(a);
  } }
  if (cached) return cached; // somebody could not wait
  const tex = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 16;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true; corners.clear();
  cached = tex;
  return tex;
}
