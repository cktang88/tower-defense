// TSL bone-texture skinning for instanced horde meshes (two clips, two frames each, four weights).
//
// Geometry needs the glTF `skinIndex` (uvec4) and `skinWeight` (vec4) attributes, in the glb's bind space
// (rigid attachments such as helmets: pre-transform to model space and weight 1 to their parent joint).
// Per instance the renderer supplies an instanced vec4 attribute (default name `iAnim`):
//   x = float row of clip A (format.clipRow), y = float row of clip B, z = blend weight of B (0..1), w = free
// Usage:
//   const tex = makeAnimTexture(type.rows, type.width, halfData);
//   const sk = animSkin(tex);   // material.positionNode = sk.position (then your instance transform); normalNode = sk.normal
import * as THREE from 'three/webgpu';
import { attribute, int, ivec2, vec3, vec4, floor, fract, mix, texture } from 'three/tsl';

type N = any; // TSL node (the shipped typings are too loose to be worth fighting here)

export function makeAnimTexture(rows: number, width: number, data: Uint16Array): THREE.DataTexture {
  const t = new THREE.DataTexture(data, width, rows, THREE.RGBAFormat, THREE.HalfFloatType);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false; t.flipY = false;
  t.needsUpdate = true;
  return t;
}

/**
 * Skinned position/normal nodes (model space of the glb, before the renderer's height normalisation).
 * Cost per vertex: 4 weights × (1 or 2 clips) × 2 frames × 3 texel loads. With `twoClips = false` clip B is
 * ignored (snap crossfades) and the cost halves.
 */
/**
 * The far crowd's skinning: the vertex follows its strongest joint only (kept first by tools/monsters/far.mjs), blended
 * between two baked frames so far walkers do not step from pose to pose. 6 texel loads per vertex instead of 24.
 */
export function animSkinFar(tex: THREE.Texture, animAttr = 'iAnim'): { position: N; normal: N } {
  const T: N = texture(tex), row = (attribute(animAttr, 'vec4') as N).x, y = int(floor(row)).toVar(), f = fract(row), x = int((attribute('skinIndex', 'uvec4') as N).x).mul(3).toVar();
  const at = (k: number): N => mix(T.load(ivec2(x.add(k), y)), T.load(ivec2(x.add(k), y.add(1))), f).toVar(), R0 = at(0), R1 = at(1), R2 = at(2);
  const p = vec4(attribute('position', 'vec3'), 1), n: N = attribute('normal', 'vec3');
  return { position: vec3(R0.dot(p), R1.dot(p), R2.dot(p)), normal: vec3(R0.xyz.dot(n), R1.xyz.dot(n), R2.xyz.dot(n)).normalize() };
}

export function animSkin(tex: THREE.Texture, animAttr = 'iAnim', twoClips = true): { position: N; normal: N; rows: [N, N, N] } {
  const T: N = texture(tex);
  const sIdx: N = attribute('skinIndex', 'uvec4');
  const sW: N = attribute('skinWeight', 'vec4');
  const ia: N = attribute(animAttr, 'vec4');
  const fa = floor(ia.x), ta = fract(ia.x), ya0 = int(fa).toVar(), ya1 = ya0.add(1);
  const fb = floor(ia.y), tb = fract(ia.y), yb0 = int(fb).toVar(), yb1 = yb0.add(1);
  const blend = ia.z.clamp(0, 1);
  const load = (x: N, y: N): N => T.load(ivec2(x, y));
  const jointRows = (j: N): N[] => {
    const x = int(j).mul(3).toVar();
    const out: N[] = [];
    for (let k = 0; k < 3; k++) {
      const a = mix(load(x.add(k), ya0), load(x.add(k), ya1), ta);
      out.push(twoClips ? mix(a, mix(load(x.add(k), yb0), load(x.add(k), yb1), tb), blend) : a);
    }
    return out;
  };
  const ws = [sW.x, sW.y, sW.z, sW.w];
  const is = [sIdx.x, sIdx.y, sIdx.z, sIdx.w];
  let r0: N = vec4(0, 0, 0, 0), r1: N = vec4(0, 0, 0, 0), r2: N = vec4(0, 0, 0, 0);
  for (let k = 0; k < 4; k++) {
    const [a, b, c] = jointRows(is[k]);
    r0 = r0.add(a.mul(ws[k])); r1 = r1.add(b.mul(ws[k])); r2 = r2.add(c.mul(ws[k]));
  }
  const R0 = r0.toVar(), R1 = r1.toVar(), R2 = r2.toVar();
  const p = vec4(attribute('position', 'vec3'), 1); // raw bind-space attribute (not positionLocal: instancing may already be applied)
  const position = vec3(R0.dot(p), R1.dot(p), R2.dot(p));
  const n: N = attribute('normal', 'vec3');
  const normal = vec3(R0.xyz.dot(n), R1.xyz.dot(n), R2.xyz.dot(n)).normalize();
  return { position, normal, rows: [R0, R1, R2] };
}
