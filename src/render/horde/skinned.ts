// Real character models for the horde: CC0 KayKit meshes baked by tools/horde/bake-models.mjs into
// public/assets/models/horde/<kind>.glb, skinned in the vertex shader from the baked bone-matrix
// animation texture (./anim, owned by the animation pass) and drawn as one instanced mesh per type and LOD.
import * as THREE from 'three/webgpu';
import { Fn, attribute, fract, floor, exp2, step, float, max, vec3, normalLocal, normalMap, texture, uv, varyingProperty, positionGeometry, mix, smoothstep, normalize, cameraPosition, saturate, abs, dot, pow, color, vec4, mrt, output } from 'three/tsl';
import { animSkin, animSkinFar } from './anim/skin';
import { crowdEdge, goblinSkin, hordeFragment, kitOf, ragDye, hordeRimK, hordeTime, rotX, rotY, rotZ } from './material';
import { crowdLit } from './crowdlight';
import type { AnimSpec } from './spec';

type N = any;

export interface HordeModelLod { geom: THREE.BufferGeometry; tris: number }
export interface HordeModel { kind: string; height: number; lods: HordeModelLod[]; sources: string[]; /** the painted picture of the crowd and far mesh as it lies in the file (tools/monsters/crowd-paint.mjs) */ picture?: Uint8Array<ArrayBuffer>; /** the same, decoded */ paint?: THREE.Texture }

const NC: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const ARR: Record<number, any> = { 5120: Int8Array, 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
// glTF attribute name -> three attribute name
const NAME: Record<string, string> = { POSITION: 'position', NORMAL: 'normal', COLOR_0: 'color', JOINTS_0: 'skinIndex', WEIGHTS_0: 'skinWeight', _MAT: 'mat', _VARIANT: 'variant', TEXCOORD_0: 'uv' };

const SIZE: Record<string, number> = { color: 3, mat: 3, variant: 1, skinWeight: 4 };
const s2l = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
/** Byte attributes -> float (normalized ints scaled to 0..1; padded vec4 colour/material trimmed back). */
function toFloat(a: THREE.BufferAttribute, name: string, srgb: boolean): THREE.BufferAttribute {
  const src = a.array as ArrayLike<number>, n = a.count, isz = a.itemSize, osz = SIZE[name] ?? isz;
  const k = a.normalized ? 1 / (src instanceof Int8Array ? 127 : src instanceof Uint8Array ? 255 : 65535) : 1;
  const out = new Float32Array(n * osz);
  for (let i = 0; i < n; i++) for (let c = 0; c < osz; c++) {
    const v = src[i * isz + c] * k;
    out[i * osz + c] = name === 'color' && srgb ? s2l(v) : v;
  }
  return new THREE.BufferAttribute(out, osz);
}

/** Parse a horde glb (written by tools/horde/glb.mjs: one primitive per mesh, one mesh per LOD). */
export function parseHordeGlb(buf: ArrayBuffer, kind: string): HordeModel {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error(`${kind}: not a glb`);
  const jl = dv.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jl)));
  const binOff = 20 + jl + 8;
  const acc = (i: number): THREE.BufferAttribute => {
    const a = json.accessors[i], bv = json.bufferViews[a.bufferView];
    const T = ARR[a.componentType], n = NC[a.type], es = T.BYTES_PER_ELEMENT;
    const s = binOff + (bv.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const stride = bv.byteStride ?? n * es;
    if (stride === n * es) return new THREE.BufferAttribute(new T(buf.slice(s, s + a.count * n * es)), n, !!a.normalized);
    // interleaved view (gltf-transform output): gather element by element
    const out = new T(a.count * n);
    const get = es === 4 ? (T === Float32Array ? (o: number) => dv.getFloat32(o, true) : (o: number) => dv.getUint32(o, true)) : es === 2 ? (o: number) => dv.getUint16(o, true) : (o: number) => dv.getUint8(o); // an Int8Array wraps it to its sign
    for (let e = 0; e < a.count; e++) for (let c = 0; c < n; c++) out[e * n + c] = get(s + e * stride + c * es);
    return new THREE.BufferAttribute(out, n, !!a.normalized);
  };
  const lods: HordeModelLod[] = json.meshes.map((m: N) => {
    const p = m.primitives[0];
    const g = new THREE.BufferGeometry();
    for (const [k, i] of Object.entries(p.attributes)) {
      const name = NAME[k] ?? k.toLowerCase();
      let a = acc(i as number);
      if (name !== 'skinIndex' && !(a.array instanceof Float32Array)) a = toFloat(a, name, json.extras?.colorEncoding === 'srgb');
      g.setAttribute(name, a);
    }
    const idx = acc(p.indices);
    g.setIndex(idx);
    return { geom: interleave(g), tris: idx.count / 3 };
  });
  const img = json.images && json.bufferViews[json.images[0].bufferView];
  return { kind, height: json.extras?.height ?? 2.2, lods, sources: json.extras?.sources ?? [], ...(img ? { picture: new Uint8Array(buf.slice(binOff + img.byteOffset, binOff + img.byteOffset + img.byteLength)) } : {}) };
}

/** settings every crowd picture shares */
export function crowdPaint<T extends THREE.Texture>(t: T): T {
  t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 2; t.name = 'crowd-paint'; t.needsUpdate = true;
  return t;
}
/** parse a model and decode its picture; without one it falls back on the colours at its corners */
export async function readHordeModel(buf: ArrayBuffer, kind: string): Promise<HordeModel> {
  const m = parseHordeGlb(buf, kind);
  if (m.picture && typeof createImageBitmap === 'function') {
    try { m.paint = crowdPaint(new THREE.Texture(await createImageBitmap(new Blob([m.picture], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))); }
    catch (e) { console.warn(`[horde] ${kind}: no crowd picture`, e); }
  }
  delete m.picture;
  return m;
}

/**
 * Pack the float vertex attributes into one interleaved buffer (WebGPU allows 8 vertex buffers per pipeline;
 * with the instance buffer and the integer joint indices this keeps the horde draw at 3).
 */
export function interleave(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const names = Object.keys(g.attributes).filter((k) => g.attributes[k].array instanceof Float32Array);
  const sizes = names.map((k) => g.attributes[k].itemSize);
  const stride = sizes.reduce((a, b) => a + b, 0);
  const n = g.attributes.position.count;
  const data = new Float32Array(n * stride);
  let off = 0;
  const out = new THREE.BufferGeometry();
  const ib = new THREE.InterleavedBuffer(data, stride);
  names.forEach((k, a) => {
    const src = g.attributes[k].array as Float32Array, sz = sizes[a];
    for (let i = 0; i < n; i++) for (let c = 0; c < sz; c++) data[i * stride + off + c] = src[i * sz + c];
    out.setAttribute(k, new THREE.InterleavedBufferAttribute(ib, sz, off));
    off += sz;
  });
  for (const k of Object.keys(g.attributes)) if (!names.includes(k)) out.setAttribute(k, g.attributes[k]);
  out.setIndex(g.index);
  return out;
}

export async function loadHordeModels(kinds: string[], base = './assets/models/horde/'): Promise<Record<string, HordeModel>> {
  const out: Record<string, HordeModel> = {};
  await Promise.all(kinds.map(async (k) => {
    const r = await fetch(`${base}${k}.glb`);
    if (!r.ok) throw new Error(`horde model ${k}: HTTP ${r.status}`);
    out[k] = await readHordeModel(await r.arrayBuffer(), k);
  }));
  return out;
}

/** Painted maps of a close-up model (tools/monsters/hero.mjs): colour; normal xy + occlusion; roughness, metal, emissive. */
export interface HeroMaps { color: THREE.Texture; normal: THREE.Texture; orm: THREE.Texture }

/** A close-up model and its maps, loaded only when a monster of that kind is inspected. */
export interface HeroModel { geom: THREE.BufferGeometry; height: number; maps: HeroMaps }

export async function loadHeroModel(kind: string, base = './assets/models/horde/hero/'): Promise<HeroModel> {
  const get = async (f: string): Promise<Response> => { const r = await fetch(base + f); if (!r.ok) throw new Error(`${f}: HTTP ${r.status}`); return r; };
  const map = async (s: string, srgb: boolean): Promise<THREE.Texture> => {
    const bmp = await createImageBitmap(await (await get(`${kind}_${s}.avif`)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const t = new THREE.Texture(bmp);
    t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
    return t;
  };
  const [glb, color, normal, orm] = await Promise.all([get(`${kind}.glb`).then((r) => r.arrayBuffer()), map('c', true), map('n', false), map('m', false)]);
  const m = parseHordeGlb(glb, kind);
  return { geom: m.lods[0].geom, height: m.height, maps: { color, normal, orm } };
}

export interface SkinnedMaterialOpts {
  spec: AnimSpec;
  /** geometry-space height of the baked model (glb extras.height) */
  modelHeight: number;
  /** world height at instance scale 1: the mesh is normalised to this */
  height: number;
  anim: THREE.Texture;
  /** LOD1 skips the second clip (crossfades snap) to halve the texture loads */
  twoClips: boolean;
  /** LOD2, the far crowd: one joint per vertex, nearest frame */
  far?: boolean;
  /** the crowd meshes: lit at the vertices by crowdlight.ts, one colour to interpolate, nothing to look up per pixel */
  cheap?: boolean;
  /** the crowd meshes: their painted picture; the vertex colours then only say what is skin and what is dyed cloth */
  paint?: THREE.Texture;
  /** close-up models: painted maps instead of vertex colours (the geometry then needs `uv`) */
  maps?: HeroMaps;
}

/**
 * Instance attributes: the procedural horde set (see material.ts) with two changes —
 *  iMot  = scale, tumble angle, body pitch (rad, + forward), body roll (rad, lean into turns)
 *  iAnim = anim row A, row B, blend, flinch (see ./anim/skin.ts and HordeAnimator)
 */
export function makeSkinnedMaterial(o: SkinnedMaterialOpts): THREE.NodeMaterial {
  const S = o.spec, Hm = o.modelHeight;
  const k = o.height / Hm;
  const mat = (o.cheap ? new THREE.MeshBasicNodeMaterial({ side: THREE.FrontSide }) : new THREE.MeshStandardNodeMaterial({ side: THREE.FrontSide })) as THREE.MeshStandardNodeMaterial;
  if (o.cheap) mat.userData.noEdge = true; // it has an edge light of its own; the lamps' one (lamps.ts) takes the unbent normals and lights up whole bodies
  const iPos = attribute('iPos', 'vec4') as N, iMot = attribute('iMot', 'vec4') as N, iSt = attribute('iSt', 'vec4') as N;
  const iElite = attribute('iElite', 'vec4') as N, iX = attribute('iX', 'vec4') as N;
  const M = o.maps;
  const vcol = (M ? texture(M.color, uv()).rgb : o.paint && !o.cheap ? texture(o.paint, uv()).rgb : attribute('color', 'vec3')) as N, vmat = (M ? texture(M.orm, uv()).rgb : attribute('mat', 'vec3')) as N;
  const vflag = attribute('variant', 'float') as N;
  const seed = iSt.y, alt = iX.y;
  const molten = floor(iX.z.div(128)).mod(2);
  const kitId = kitOf(S, seed);
  const sk = o.far ? animSkinFar(o.anim) : animSkin(o.anim, 'iAnim', o.twoClips);

  const lit = o.cheap ? (varyingProperty('vec3', 'vCrowd') as N) : null, edgeLit = o.cheap && o.paint ? (varyingProperty('vec3', 'vCrowdEdge') as N) : null;
  mat.positionNode = Fn(() => {
    let p: N = sk.position;
    let n: N = sk.normal;
    // gear kits: parts whose kit mask (variant - 10) lacks this instance's kit bit collapse to the origin
    const isKit = step(9.5, vflag);
    const kitOn = floor(vflag.sub(10).div(exp2(kitId))).mod(2);
    const vis = float(1).sub(isKit.mul(float(1).sub(kitOn)));
    // per-instance proportions (taller / stockier) so a crowd is not clones
    const pj = fract(seed.mul(13.7)).sub(0.5).mul(0.12);
    p = vec3(p.x.mul(float(1).sub(pj.mul(0.5))), p.y.mul(float(1).add(pj)), p.z.mul(float(1).sub(pj.mul(0.5)))).mul(vis);
    // hit: a slight squash (the renderer caps the kick on heavies, so a warlord only shudders)
    const sq = iSt.x.mul(0.05);
    p = vec3(p.x.mul(float(1).add(sq.mul(0.5))), p.y.mul(float(1).sub(sq)), p.z.mul(float(1).add(sq.mul(0.5))));
    const scl = (lit ? iMot.x.mul(float(1).sub(iSt.w.mul(iSt.w).mul(iSt.w).mul(0.9))) : iMot.x).mul(k); // the cheap mesh has no noise to dissolve in: it shrinks
    p = p.mul(scl);
    // whole-body lean about the feet (animator pitch / roll), airborne tumble about the middle
    p = rotX(p, iMot.z); n = rotX(n, iMot.z);
    p = rotZ(p, iMot.w); n = rotZ(n, iMot.w);
    const mid = vec3(0, Hm * 0.5, 0).mul(scl);
    p = rotX(p.sub(mid), iMot.y).add(mid); n = rotX(n, iMot.y);
    p = rotY(p, iPos.w); n = rotY(n, iPos.w);
    const sink = iSt.w.mul(iSt.w).mul(Hm * 0.25).mul(scl);
    const at = vec3(iPos.x, iPos.y.add(S.hover).sub(sink), iPos.z).add(p).toVar() as N;
    if (lit) {
      const y = (positionGeometry as N).y, foot = mix(float(0.62), float(1), smoothstep(0, Hm * 0.45, y));
      const own = ragDye(S.skins ? goblinSkin(vcol, seed) : vcol, vcol, vmat, seed);
      const base = own.mul(S.tone ?? 1).mul(foot).mul(float(0.88).add(fract(seed.mul(17.3)).mul(0.24)));
      const v = normalize((cameraPosition as N).sub(at)), edge = float(1).sub(saturate(abs(dot(n, v)))).toVar() as N;
      // edge light in the kind's colour, the affix colour on elites; its own glow stays on
      const rim = (color(S.rim) as N).mul(pow(edge, 4).mul(S.rimK * 0.16)).mul(hordeRimK as N).add(iElite.xyz.mul(pow(edge, 4).mul(0.8)).mul(iSt.z));
      const glow = step(0.5, vmat.z), edges = rim.add(crowdEdge(float(1).sub(edge), n.y));
      if (edgeLit) { // the light on it, as a factor on what is painted there
        // on a limb of five sides nearly every corner is an edge: most of the edge light deepens the paint's own colour, or it fades to mint
        lit.assign(mix(crowdLit(base, n).div(max(vcol, vec3(0.004))).mul(edges.g.mul(1.6).add(1)), vec3(1), glow));
        edgeLit.assign(edges.mul(0.22).mul(float(1).sub(glow)));
      } else lit.assign(mix(crowdLit(base, n).add(edges), vcol, glow));
    } else normalLocal.assign(n);
    return at;
  })();
  if (lit) {
    mat.colorNode = vec4(edgeLit ? (texture(o.paint!, uv()) as N).rgb.mul(lit).add(edgeLit) : lit, 1);
    const none = mrt({ output, emissive: vec4(0, 0, 0, 1) }), setup = (mat as N).setup.bind(mat);
    (mat as N).setup = (b: N) => { (mat as N).mrtNode = b.renderer?.getMRT?.() ? none : null; return setup(b); };
    return mat;
  }
  hordeFragment(mat, { S, H: Hm, T: hordeTime, iSt, iElite, iX, vcol, vmat, seed, alt, molten, closeUp: !!M, tall: o.height });
  if (M) {
    const nt = texture(M.normal, uv()) as N;
    const xy = nt.xy.mul(2).sub(1);
    mat.normalNode = normalMap(vec3(xy, float(1).sub(xy.dot(xy)).max(0.02).sqrt()).mul(0.5).add(0.5) as N) as N;
    mat.aoNode = nt.z;
  }
  return mat;
}

/** Animation donor while a type's baked clips are on another rig than the KayKit Rig_Medium models. */
const DONOR: Record<string, string> = { ogre: 'orc', boss: 'orc', juggernaut: 'orc', shaman: 'skeleton', burrower: 'orc', wraith: 'skeleton', imp: 'goblin' };

/** The manifest entry (and texture key) that drives `kind`: its own when baked on rig_medium, else a donor's. */
export function animSourceFor(types: Record<string, { rig: string }>, kind: string): string {
  // sculpted models are baked on their own rig (sculpt_<kind>)
  if (types[kind]?.rig === `sculpt_${kind}` || types[kind]?.rig === 'rig_medium') return kind;
  const d = DONOR[kind];
  if (d && types[d]?.rig === 'rig_medium') return d;
  return Object.keys(types).find((k) => types[k].rig === 'rig_medium') ?? kind;
}
