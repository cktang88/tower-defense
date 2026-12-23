// Shared TSL helpers for the environment materials.
import * as THREE from 'three/webgpu';
import { renderGroup, smoothstep as _ss, Fn, float, vec2, vec3, texture, positionView, normalView, faceDirection, uniform, mat2, color } from 'three/tsl';
import { getNoiseTexture } from './noiseTex';
import type { BiomeStyle } from './biomes';
import type { ChasmShape } from '../../sim/map';

type N = any; // TSL node (the shipped typings are too loose to be worth fighting here)

/** shared time uniform for every environment shader (driven by EnvironmentHandle.update) */
export const envTime: N = uniform(0).setGroup(renderGroup);

export function noiseTex(): THREE.DataTexture {
  return getNoiseTexture();
}

/** the same inside a branch, where the slopes of p2 have to be brought along */
export function nzGrad(p2: N, metresPerTile: number, rot: number, dx: N, dy: N): N {
  const c = Math.cos(rot) / metresPerTile, s = Math.sin(rot) / metresPerTile, turn = (v: N): N => mat2(c, -s, s, c).mul(v);
  return (texture(noiseTex(), turn(p2)) as N).grad(turn(dx), turn(dy));
}
/** sample the shared noise texture at world-space 2D coords / scale (metres per tile) */
export function nz(p2: N, metresPerTile: number, rot = 0): N {
  let q = p2.div(metresPerTile);
  if (rot !== 0) {
    const c = Math.cos(rot), s = Math.sin(rot);
    q = mat2(c, -s, s, c).mul(q);
  }
  return texture(noiseTex(), q);
}

/** linear colour node from an sRGB hex */
export function col(h: number): N {
  return color(new THREE.Color(h));
}

/**
 * Bump mapping from an arbitrary scalar height node (metres), Mikkelsen's surface-gradient method
 * (unnormalised so the height keeps its world-space meaning). Returns a view-space normal.
 */
export const bumpNormal = Fn(([h, strength]: [N, N]) => {
  const p = positionView;
  const dpdx = p.dFdx(), dpdy = p.dFdy();
  const n = normalView;
  const r1 = dpdy.cross(n);
  const r2 = n.cross(dpdx);
  const det = dpdx.dot(r1).mul(faceDirection);
  const hx = h.dFdx(), hy = h.dFdy();
  // derivative-aware: derivatives are per 2x2 quad, so once a pixel covers more than ~1.5 cm the
  // detail turns into dither. Fade the bump towards 15% as the footprint grows past ~5 cm.
  const fp = dpdx.length().max(dpdy.length());
  const aa = float(1).sub(fp.sub(0.012).div(0.04).clamp(0, 1)).mul(0.85).add(0.15);
  const grad = det.sign().mul(hx.mul(r1).add(hy.mul(r2))).mul(strength).mul(aa);
  return det.abs().mul(n).sub(grad).normalize();
});

/** world-space chasm centreline, mirrored from MapData.chasm (sim/map.ts chasmZ) */
export function chasmZNode(x: N, c: ChasmShape): N {
  return float(c.z0).add(x.mul(c.tilt)).add(x.mul(c.f1).add(c.phase).sin().mul(c.a1)).add(x.mul(c.f2).sin().mul(c.a2));
}

export { vec2, vec3, float };
export type { N, BiomeStyle };

/** smoothstep that accepts reversed edges (GLSL leaves edge0 > edge1 undefined) */
export function ss(a: number, b: number, x: N): N {
  return a < b ? _ss(a, b, x) : float(1).sub(_ss(b, a, x));
}
