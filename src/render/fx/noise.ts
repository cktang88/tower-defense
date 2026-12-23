// Noise for effect shaders, looked up instead of computed. A layer of smoke or a scorched patch used to work out up to three
// octaves of 3D gradient noise for every pixel it covers, and effects overlap many deep: one texture read replaces that.
// noise() and fnoise() take the same argument and give about the same range as mx_noise_float and mx_fractal_noise_float.
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';

type N = any;
const { texture, vec2, float } = TSL as N;
const SIZE = 128, CELLS = 16;

const hash = (x: number, y: number, s: number): number => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) * ((Math.PI * 2) / 4294967296); };
/** the slope at a corner of the lattice, looked up many times and worked out once */
const slopes = new Map<number, Float64Array>();
function slope(period: number, seed: number): Float64Array {
  let s = slopes.get(period * 64 + seed);
  if (!s) { slopes.set(period * 64 + seed, s = new Float64Array(period * period * 2)); for (let y = 0; y < period; y++) for (let x = 0; x < period; x++) { const a = hash(x, y, seed); s[(y * period + x) * 2] = Math.cos(a); s[(y * period + x) * 2 + 1] = Math.sin(a); } }
  return s;
}
/** tileable 2D gradient noise, about -1..1 */
function grad(x: number, y: number, period: number, seed: number): number {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, w = (a: number): number => ((a % period) + period) % period, S = slope(period, seed);
  const g = (i: number, j: number): number => { const k = (w(y0 + j) * period + w(x0 + i)) * 2; return S[k] * (fx - i) + S[k + 1] * (fy - j); };
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10), a = g(0, 0), b = g(1, 0), c = g(0, 1), d = g(1, 1);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 1.35;
}

let cached: THREE.DataTexture | null = null;
export function fxNoiseTexture(): THREE.DataTexture {
  if (cached) return cached;
  const d = new Uint8Array(SIZE * SIZE * 4), byte = (v: number): number => Math.max(0, Math.min(255, Math.round((v * 0.5 + 0.5) * 255)));
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const u = (x / SIZE) * CELLS, v = (y / SIZE) * CELLS, o = (y * SIZE + x) * 4, n = grad(u, v, CELLS, 1);
    d[o] = byte(n); d[o + 1] = byte(n + grad(u * 2, v * 2, CELLS * 2, 2) * 0.5 + grad(u * 4, v * 4, CELLS * 4, 3) * 0.25); d[o + 2] = byte(grad(u, v, CELLS, 4)); d[o + 3] = 255;
  }
  const t = (cached = new THREE.DataTexture(d, SIZE, SIZE, THREE.RGBAFormat, THREE.UnsignedByteType));
  t.name = 'fx-noise'; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true;
  return t;
}

// the third coordinate slides the pattern; an explicit level lets it be read inside a branch
const at = (p: N): N => texture(fxNoiseTexture(), vec2(p.x.add(p.z.mul(1.37)), p.y.add(p.z.mul(2.11))).div(CELLS)).level(float(0));
export const noise = (p: N): N => at(p).x.mul(2).sub(1);
export const fnoise = (p: N, ..._octaves: N[]): N => at(p).y.mul(2).sub(1);
