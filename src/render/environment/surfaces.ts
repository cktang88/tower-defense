// CC0 PBR surface sets (ambientCG, see docs/research/assets.md) packed by tools/pack-surfaces.py into
//   <Set>_c.webp  RGB = colour with ambient occlusion baked in (sRGB)
//   <Set>_n.webp  RGB = OpenGL normal x, normal y, height (linear)
// and sampled in world space (metres per tile from the scan's physical size), with a cheap
// two-scale anti-tiling blend and triplanar projection for cliffs.
import * as THREE from 'three/webgpu';
import { texture, vec2, vec3, float, mix, dot, normalize, abs, pow, mat2, step, sin, cos, fract, dFdx, dFdy, Fn, If } from 'three/tsl';
import { nz, ss, type N } from './tsl';
import { fetchBytes } from '../../load/net';

export type SetId =
  | 'Ground037' | 'Grass004' | 'Ground067' | 'Rock023' | 'PavingStones070'
  | 'Snow006' | 'Gravel040' | 'Gravel040s' | 'Ground080' | 'Ground103';

/** measured linear mean colour of each packed scan (tools/pack-surfaces.py --mean) */
export const MEAN: Record<SetId, [number, number, number]> = {
  Grass004: [0.0888, 0.1155, 0.0197],
  Gravel040: [0.1094, 0.1109, 0.0926],
  Gravel040s: [0.1094, 0.1109, 0.0926],
  Ground037: [0.3105, 0.2873, 0.0937],
  Ground067: [0.1696, 0.1029, 0.0457],
  Ground080: [0.3829, 0.2862, 0.1363],
  Ground103: [0.1279, 0.0902, 0.0515],
  PavingStones070: [0.2606, 0.2526, 0.2296],
  Rock023: [0.2655, 0.2621, 0.2505],
  Snow006: [0.5595, 0.5688, 0.5705],
};

/** half as large: seen only in the painting of the ground, 5 cm a dot */
const SMALL = new Set(['Ground037', 'Gravel040s']);
const BASE = `${(import.meta as any).env?.BASE_URL ?? '/'}assets/textures/env/`;
const cache = new Map<string, THREE.Texture>();
let pending: Promise<unknown>[] = [];
/** when a texture's picture is in (or has failed, and the flat stand-in stays) */
const arrival = new WeakMap<THREE.Texture, Promise<unknown>>();
export const textureReady = (t: THREE.Texture): Promise<unknown> => arrival.get(t) ?? Promise.resolve();
/** files loaded here (not handed over by a tool), which release() may free */
const owned = new Set<string>();
/** every file a biome asked for, in order (tests: a run on one biome must not ask for another's) */
export const surfaceLog: string[] = [];
/** the files used by the world being built: its builder sets this around each of its slices */
let user: Set<string> | null = null;
export function* trackSurfaces<T>(job: Generator<unknown, T, any>, files: Set<string>): Generator<unknown, T, any> {
  let send: unknown;
  for (;;) {
    user = files;
    let r: IteratorResult<unknown, T>;
    try { r = job.next(send); } finally { user = null; }
    if (r.done) return r.value;
    send = yield r.value;
  }
}
/** Free the pictures no world in `inUse` needs. */
export function releaseSurfaces(inUse: Set<string>[]) {
  for (const f of [...owned]) if (!inUse.some((s) => s.has(f))) { cache.get(f)?.dispose(); cache.delete(f); owned.delete(f); }
}
/** the loaded pictures of a world, for uploading them ahead of the first draw */
export const surfaceTextures = (files: Set<string>): THREE.Texture[] => [...files].map((f) => cache.get(f)).filter((t): t is THREE.Texture => !!t);

function load(file: string, srgb: boolean): THREE.Texture {
  const key = file;
  if (user) user.add(key);
  let t = cache.get(key);
  if (t) return t;
  surfaceLog.push(file);
  // placeholder: neutral mid value / flat normal until the image arrives (never black)
  const cv = (typeof document !== 'undefined' ? document.createElement('canvas') : {}) as HTMLCanvasElement;
  if (typeof cv.getContext !== 'function' || !cv.getContext('2d')) {
    // no DOM canvas (headless Node renders): flat placeholder, callers should provideSurface() first
    const d = new THREE.DataTexture(new Uint8Array(srgb ? [118, 112, 100, 255] : [128, 128, 128, 255]), 1, 1);
    d.wrapS = d.wrapT = THREE.RepeatWrapping; d.minFilter = d.magFilter = THREE.LinearFilter;
    d.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    d.needsUpdate = true;
    cache.set(key, d);
    return d;
  }
  // same size as the packed file: three allocates immutable storage on first upload
  const sz = (srgb ? 1024 : 512) / (SMALL.has(file.split('_')[0]) ? 2 : 1);
  cv.width = cv.height = sz;
  const g2 = cv.getContext('2d')!;
  g2.fillStyle = srgb ? 'rgb(118,112,100)' : 'rgb(128,128,128)';
  g2.fillRect(0, 0, sz, sz);
  t = new THREE.Texture(cv);
  const tex = t;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  cache.set(key, tex);
  owned.add(key);
  // decoded off the main thread; the flat stand-in above shows until then
  const p = fetchBytes(BASE + file)
    .then((buf) => createImageBitmap(new Blob([buf], { type: 'image/webp' }), { imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))
    .then((bmp) => {
      if (cache.get(key) !== tex) { bmp.close(); return; } // the world that wanted it is gone
      tex.image = bmp;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = true;
      tex.anisotropy = 4;
      (tex as any).flipY = false;
      tex.needsUpdate = true;
    })
    .catch((e) => console.warn('surface texture failed', file, e));
  pending.push(p); arrival.set(tex, p);
  return tex;
}

/** headless/tests: register an already-decoded texture for a packed file name (e.g. 'Rock023_c.webp') */
export function provideSurface(file: string, tex: THREE.Texture) {
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  cache.set(file, tex);
}

/** resolves once every surface texture requested so far has loaded */
export function surfacesReady(): Promise<void> {
  const p = pending; pending = [];
  return Promise.all(p).then(() => undefined);
}

export interface Surf {
  id: SetId;
  c: THREE.Texture;
  n: THREE.Texture;
  size: number; // metres per tile
}

export function surf(id: SetId, size: number): Surf {
  return { id, c: load(`${id}_c.webp`, true), n: load(`${id}_n.webp`, false), size };
}

/**
 * Re-tint a scan to a palette colour: keeps the scan's detail (scaled by `contrast`) but moves its
 * mean to `target` (linear RGB node), so every photographed surface sits in the biome palette.
 */
export function toPalette(s: Surf, c: N, target: N, contrast = 1): N {
  const m = MEAN[s.id];
  const mean: N = vec3(m[0], m[1], m[2]);
  return mix(mean, c, contrast).div(mean).mul(target);
}

export interface Sample {
  c: N; // linear albedo
  t: N; // tangent-space normal xy (-1..1)
  h: N; // height 0..1
}

const ROT = mat2(0.6, -0.8, 0.8, 0.6);

/**
 * Planar sample at world 2D coords with anti-tiling: a second lookup at a rotated, larger scale is
 * blended in by a broad noise field, so the scan never repeats visibly across a field.
 */
export function planar(s: Surf, p: N, mixField?: N): Sample {
  const uv1: N = p.div(s.size);
  const uv2: N = (ROT.mul(p) as N).div(s.size * 1.73).add(vec2(0.37, 0.71));
  const k: N = mixField ?? ss(0.35, 0.65, nz(p.add(vec2(13.1, 7.7)), 37, 0.4).x);
  const c1: N = texture(s.c, uv1), c2: N = texture(s.c, uv2);
  const n1: N = texture(s.n, uv1), n2: N = texture(s.n, uv2);
  const c: N = mix(c1.rgb, c2.rgb, k);
  const nn: N = mix(n1, n2, k);
  // rotate the second sample's tangent frame back is skipped: the blend is soft and the relief isotropic
  return { c, t: nn.xy.mul(2).sub(1), h: nn.z };
}

/**
 * A scan laid down in hexagons, each shifted and turned its own way, so it never repeats (after Mikkelsen, "Practical Real-Time
 * Hex-Tiling", JCGT 2022: weights to the 7th power and by brightness keep the contrast in the seams). Six reads: for the painting.
 */
export function hexTile(s: Surf, p: N, seed = 0): Sample {
  const st: N = p.div(s.size).toVar(), dx: N = dFdx(st).toVar(), dy: N = dFdy(st).toVar(), q: N = st.mul(1.6);
  const g: N = vec2(q.x.sub(q.y.mul(0.57735)), q.y.mul(1.1547)).toVar(), b: N = g.floor(), f: N = g.fract();
  const k: N = float(1).sub(f.x).sub(f.y), up: N = step(k, 0), s2: N = up.mul(2).sub(1);
  const w: N[] = [k.negate().mul(s2), up.sub(f.y.mul(s2)), up.sub(f.x.mul(s2))], v: N[] = [b.add(up), b.add(vec2(up, up.oneMinus())), b.add(vec2(up.oneMinus(), up))];
  let c: N = vec3(0), t: N = vec2(0), h: N = float(0), sum: N = float(0);
  for (let i = 0; i < 3; i++) {
    const id: N = v[i].add(seed * 17.3), r: N = fract(sin(vec3(dot(id, vec2(127.1, 311.7)), dot(id, vec2(269.5, 183.3)), dot(id, vec2(419.2, 371.9)))).mul(43758.5453)).toVar();
    const a: N = r.z.mul(6.2832), ca: N = cos(a).toVar(), sa: N = sin(a).toVar(), turn = (u: N): N => vec2(ca.mul(u.x).sub(sa.mul(u.y)), sa.mul(u.x).add(ca.mul(u.y)));
    const at: N = turn(st).add(r.xy), gx: N = turn(dx), gy: N = turn(dy);
    const C: N = (texture(s.c, at) as N).grad(gx, gy).rgb.toVar(), H: N = (texture(s.n, at) as N).grad(gx, gy).toVar(), n: N = H.xy.mul(2).sub(1);
    const m: N = pow(w[i].max(0), float(7)).mul(dot(C, vec3(0.2126, 0.7152, 0.0722)).div(MEAN[s.id][1]).clamp(0, 2).mul(0.6).add(0.4)).toVar();
    c = c.add(C.mul(m)); h = h.add(H.z.mul(m)); sum = sum.add(m);
    t = t.add(vec2(ca.mul(n.x).sub(sa.mul(n.y)), sa.mul(n.x).add(ca.mul(n.y))).mul(m)); // its slope, turned back
  }
  return { c: c.div(sum).toVar(), t: t.div(sum).toVar(), h: h.div(sum).toVar() };
}

/** single lookup (no anti-tiling) for cheap distant / secondary layers */
export function planar1(s: Surf, p: N): Sample {
  const uv: N = p.div(s.size);
  const c: N = texture(s.c, uv), n: N = texture(s.n, uv);
  return { c: c.rgb, t: n.xy.mul(2).sub(1), h: n.z };
}

/**
 * Triplanar sample for cliffs and gorge walls. Returns the blended colour/height and a world-space
 * normal perturbation (UDN blend) to add to the geometric normal.
 */
export function triplanar(s: Surf, P: N, nrm: N, sharp = 6): { c: N; h: N; dn: N } {
  const w0: N = pow(abs(nrm), vec3(sharp));
  const w: N = w0.div(w0.x.add(w0.y).add(w0.z));
  const a = planar1(s, P.zy), b = planar1(s, P.xz), c = planar1(s, P.xy);
  const col: N = a.c.mul(w.x).add(b.c.mul(w.y)).add(c.c.mul(w.z));
  const h: N = a.h.mul(w.x).add(b.h.mul(w.y)).add(c.h.mul(w.z));
  const dn: N = vec3(0, a.t.y, a.t.x).mul(w.x).add(vec3(b.t.x, 0, b.t.y).mul(w.y)).add(vec3(c.t.x, c.t.y, 0).mul(w.z));
  return { c: col, h, dn };
}

/** The same for things drawn every frame. A side that lends less than a tenth is left out, and only the others are read: one picture instead of
 *  three on most faces of a broken rock. */
export function triplanarLean(s: Surf, P: N, nrm: N, sharp = 6, /** where this is 0 the slope is not read */ near: N = float(1)): { c: N; dn: N } {
  // colour and slope each on their own: three works them out at different stages, and the slope decides the normal that the colour's stage sees
  const read = (t: THREE.Texture, lay: ((v: N) => N)[], on: N): N => (Fn(([P_, face, on_]: N[]) => {
    const w0: N = pow(abs(face), vec3(sharp)), w1: N = w0.div(w0.x.add(w0.y).add(w0.z)).sub(0.1).max(0), w: N = w1.div(w1.x.add(w1.y).add(w1.z)).toVar();
    const at: N = P_.div(s.size).toVar(), dx: N = dFdx(at).toVar(), dy: N = dFdy(at).toVar(), sum: N = vec3(0).toVar();
    [w.x, w.y, w.z].forEach((k: N, i) => { const uv = (p: N): N => [p.zy, p.xz, p.xy][i]; If(k.mul(on_).greaterThan(0), () => { sum.addAssign(lay[i]((texture(t, uv(at)) as N).grad(uv(dx), uv(dy))).mul(k)); }); });
    return sum;
  }) as N)(P, nrm, on);
  const rgb = (v: N): N => v.rgb, way = (v: N): N => v.xy.mul(2).sub(1);
  return { c: read(s.c, [rgb, rgb, rgb], float(1)), dn: read(s.n, [(v) => vec3(0, way(v).y, way(v).x), (v) => vec3(way(v).x, 0, way(v).y), (v) => vec3(way(v), 0)], near) };
}

/** saturation / value grade toward a biome tint (keeps every scan in one palette) */
export function grade(c: N, tint: N, sat: number, gain: number): N {
  const l: N = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return mix(vec3(l), c, sat).mul(tint).mul(gain);
}

/** height-aware blend: mask t (0..1) between layer a (height ha) and b (hb); crisp at the transition */
export function hblend(t: N, ha: N, hb: N, crisp = 0.12): N {
  const x: N = t.mul(1.6).sub(0.3).add(hb.sub(ha).mul(0.9));
  return ss(0.5 - crisp, 0.5 + crisp, x);
}

export { normalize, float };
