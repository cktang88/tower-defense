// The carved landmarks (tools/landmarks/sculpt.mts): small meshes with baked shade, and the one material all landmarks and town walls share.
// aKind says what a corner is made of: 0 stone, 1 a dark hollow, 2 steel, 3 bronze, 4 leather, 5 rust, 6 rock, 8 masonry (courses drawn by the material), 9 quarry face (drill marks).
import * as THREE from 'three/webgpu';
import { attribute, float, floor, fract, fwidth, mix, normalWorld, positionWorld, sin, cos, atan, vec2, vec3, vec4, cameraViewMatrix, cameraPosition, length, vertexColor, hash } from 'three/tsl';
import { fetchBytes } from '../../load/net';
import type { BiomeStyle } from './biomes';
import { hex, mixRGB, scaleRGB, type RGB } from './geo';
import { propMaterial } from './propMat';
import { nz, ss, type N } from './tsl';

export type Carving = 'king' | 'sword' | 'skull';
export const MASONRY = 8, FACE = 9;
const cache = new Map<Carving, Promise<ArrayBuffer | null>>();
const BASE = (import.meta as any).env?.BASE_URL ?? '/';
/** headless renders hand the bytes over themselves */
export function provideCarving(name: Carving, buf: ArrayBuffer): void { cache.set(name, Promise.resolve(buf)); }
export function carving(name: Carving): Promise<ArrayBuffer | null> {
  let p = cache.get(name);
  if (!p) { p = typeof location === 'undefined' ? Promise.resolve(null) : fetchBytes(`${BASE}assets/models/env/landmark-${name}.bin`).catch(() => null); cache.set(name, p); }
  return p;
}

/** what each material looks like in this land; index = kind */
export function carvedLook(S: BiomeStyle, stone: RGB, bone = stone): (name: Carving) => RGB[] {
  const hot = S.id === 'inferno', rock = scaleRGB(hex(hot ? 0x7d5a45 : S.id === 'frost' ? 0x5d6470 : 0x6d6658), 1);
  return (name) => { const st = name === 'skull' ? scaleRGB(mixRGB(bone, hex(0x94702f), 0.42), 0.66) : stone; /* as old as the ribs beside it, which are not carved */ return [st, scaleRGB(st, 0.12), hex(hot ? 0x6f6964 : 0x858d94), hex(hot ? 0x66502f : 0x574a30), hex(0x3b291e), hex(0x57402f), rock]; };
}

export function decodeCarving(buf: ArrayBuffer, look: RGB[], M: THREE.Matrix4): THREE.BufferGeometry {
  const d = new DataView(buf), nv = d.getUint32(4, true), ni = d.getUint32(8, true), lo = [0, 1, 2].map((c) => d.getFloat32(12 + c * 4, true)), sz = [0, 1, 2].map((c) => d.getFloat32(24 + c * 4, true));
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), kind = new Float32Array(nv);
  for (let i = 0; i < nv; i++) {
    const o = 36 + i * 12, k = d.getUint16(o + 6, true), shade = d.getUint8(o + 11) / 255, c = look[k] ?? look[0], tone = shade ** 2.1 * 1.4;
    for (let a = 0; a < 3; a++) { pos[i * 3 + a] = lo[a] + (d.getUint16(o + a * 2, true) / 65535) * sz[a]; nor[i * 3 + a] = d.getInt8(o + 8 + a) / 127; col[i * 3 + a] = c[a] * tone; }
    kind[i] = k === 5 ? 2.4 : k; // rust lies on steel: no other material between them
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aEmissive', new THREE.BufferAttribute(new Float32Array(nv * 3), 3)); g.setAttribute('aKind', new THREE.BufferAttribute(kind, 1));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf.slice(36 + nv * 12, 36 + nv * 12 + ni * 2)), 1)); g.applyMatrix4(M); g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}

/** rock scan, moss or snow or ash on top, and what aKind asks for */
export function landmarkMaterial(S: BiomeStyle): THREE.MeshStandardNodeMaterial {
  const cold = S.id === 'frost', m = propMaterial(S, { grain: 1, coverage: cold ? 0.6 : 0.7, scan: { id: 'Rock023', size: 3.4, contrast: 0.8 } });
  const P: N = positionWorld, n: N = normalWorld, kind: N = attribute('aKind', 'float'), is = (k: number): N => float(1).sub(kind.sub(k).abs().mul(2)).clamp(0, 1), base: N = m.colorNode, vc: N = vertexColor();
  const far: N = length(cameraPosition.sub(P)), wall: N = float(1).sub(ss(0.5, 0.75, n.y.abs()));
  // courses of cut stone: the wall is taken in sixteen directions, so that round towers get flat facets of their own
  const dir: N = floor(atan(n.x, n.z).div(Math.PI / 8).add(0.5)).mul(Math.PI / 8), side: N = P.x.mul(cos(dir)).sub(P.z.mul(sin(dir))), ROW = 0.95;
  const wob: N = nz(P.xz.add(P.y.mul(0.6)), 9, 0.4).x.sub(0.5).mul(0.35), y: N = P.y.add(wob).div(ROW), row: N = floor(y), len: N = hash(row.add(311)).mul(0.9).add(1.35), x: N = side.div(len).add(hash(row.add(97)).mul(7)), id: N = floor(x), q: N = vec2(fract(x), fract(y));
  const dx: N = q.x.min(q.x.oneMinus()).mul(len), dy: N = q.y.min(q.y.oneMinus()).mul(ROW), aa: N = fwidth(P.y).add(fwidth(side)).clamp(0.01, 0.6), joint: N = ss(aa.mul(0.8).add(0.09), 0.02, dx.min(dy)).mul(float(0.13).div(aa.add(0.09)).clamp(0.35, 1));
  const tone: N = hash(id.mul(17.13).add(row.mul(57.7)).add(1000)), mas: N = is(MASONRY).mul(wall);
  let c: N = base.mul(mix(float(1), tone.mul(0.55).add(0.72).mul(joint.mul(0.46).oneMinus()), mas));
  // quarry faces: drill marks down the cut, damp streaks from the ledges
  const face: N = is(FACE).mul(wall), drill: N = ss(0.16, 0.05, fract(side.div(0.8)).sub(0.5).abs()).mul(ss(0.3, 0.62, nz(vec2(floor(side.div(6.4)), P.y.mul(0.15)), 1.7, 0.2).x)).mul(ss(90, 40, far).mul(0.7).add(0.3));
  c = c.mul(mix(float(1), float(1).sub(drill.mul(0.3)).mul(nz(vec2(side, P.y.mul(0.12)), 5, 0.7).x.mul(0.5).add(0.76)), face));
  // metal: long scratches down the blade, no rock grain; rust stays rough
  const metal: N = is(2).add(is(3)).clamp(0, 1), soft: N = metal.add(is(4)).add(ss(0.55, 0.4, kind.sub(2.4).abs()).mul(0.8)).clamp(0, 1), scr: N = nz(vec2(P.x.add(P.z).mul(4), P.y.mul(0.35)), 6, 0.3).x, fine: N = nz(P.xy.add(P.zz), 2.2, 1.4).x;
  const top: N = ss(0.72, 0.9, n.y.add(fine.sub(0.5).mul(0.3))); // moss or snow lies on metal too, but only where it is flat
  c = mix(c, vc.mul(scr.mul(0.5).add(fine.mul(0.35)).add(0.6)), soft.mul(0.85).mul(float(1).sub(top)));
  m.colorNode = c; m.roughnessNode = mix(float(0.88), scr.mul(0.25).add(0.36), metal); m.metalnessNode = metal.mul(0.35);
  // every stone is a little cushion: its rim turns to the joint
  const t: N = vec3(cos(dir), 0, sin(dir).negate()), bx: N = ss(0.3, 0.04, dx).mul(q.x.sub(0.5).sign()), by: N = ss(0.28, 0.04, dy).mul(q.y.sub(0.5).sign()), bend: N = t.mul(bx).add(vec3(0, 1, 0).mul(by)).add(t.mul(tone.sub(0.5).mul(0.35))).mul(mas).mul(ss(130, 60, far).mul(0.7).add(0.15)).mul(0.6);
  const plain: N = cameraViewMatrix.mul(vec4(n.add(vec3(scr.sub(0.5).mul(0.14), 0, scr.sub(0.5).mul(0.1))), 0)).xyz;
  m.normalNode = mix(m.normalNode as N, plain, soft.mul(0.85)).add(cameraViewMatrix.mul(vec4(bend, 0)).xyz).normalize();
  return m;
}
