// Standing water in a gorge that is filled up (MapData.chasm.water): a lake, a moat; half frozen in the frost, lava in the last act.
// Opaque, so that nobody sees the bottom and nothing has to be sorted: the shore is told by how deep it is there.
import * as THREE from 'three/webgpu';
import { float, vec2, vec3, attribute, mix, sin, cameraViewMatrix, vec4, positionWorld, length, cameraPosition } from 'three/tsl';
import { MAP_HALF, CHASM_FLOOR } from '../../sim/map';
import type { Layout } from './layout';
import type { BiomeStyle } from './biomes';
import { nz, col, envTime, ss, type N } from './tsl';

const STEP = 1.5;
/** every cell of the gorge whose ground lies below the water, out to the shore */
export function waterGeo(L: Pick<Layout, 'hAt'>, level: number): THREE.BufferGeometry {
  const n = Math.round((MAP_HALF * 2 - 2) / STEP), at = (i: number) => i * STEP - MAP_HALF + 1, h = new Float32Array((n + 1) ** 2), on = new Uint8Array(n * n), todo: number[] = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) h[j * (n + 1) + i] = L.hAt(at(i), at(j));
  const low = (i: number, j: number) => Math.min(h[j * (n + 1) + i], h[j * (n + 1) + i + 1], h[(j + 1) * (n + 1) + i], h[(j + 1) * (n + 1) + i + 1]);
  const add = (i: number, j: number) => { if (i >= 0 && j >= 0 && i < n && j < n && !on[j * n + i] && low(i, j) < level) { on[j * n + i] = 1; todo.push(j * n + i); } };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (low(i, j) < CHASM_FLOOR + 10) add(i, j);
  while (todo.length) { const k = todo.pop()!, i = k % n, j = (k - i) / n; add(i - 1, j); add(i + 1, j); add(i, j - 1); add(i, j + 1); }
  const north = new Float32Array((n + 1) ** 2); for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) { const k = j * (n + 1) + i; north[k] = h[k] >= level ? 0 : j ? Math.min(30, north[k - n - 1] + STEP) : 30; } // how far it is to the bank across, away from the camera
  const pos: number[] = [], far: number[] = [], deep: number[] = [], nor: number[] = [], idx: number[] = [], id = new Map<number, number>();
  const v = (i: number, j: number) => { const k = j * (n + 1) + i; let q = id.get(k); if (q === undefined) { id.set(k, (q = deep.length)); pos.push(at(i), level, at(j)); nor.push(0, 1, 0); deep.push(level - h[k]); far.push(north[k]); } return q; };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (on[j * n + i]) { const a = v(i, j), b = v(i + 1, j), c = v(i, j + 1), d = v(i + 1, j + 1); idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aDeep', new THREE.Float32BufferAttribute(deep, 1));
  g.setAttribute('aFar', new THREE.Float32BufferAttribute(far, 1)); g.setIndex(idx); if (pos.length) g.computeBoundingSphere();
  return g;
}

export function waterMaterial(S: BiomeStyle): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial(), P: N = positionWorld, deep: N = attribute('aDeep', 'float'), t = envTime;
  const wave: N = nz(P.xz.add(vec2(t.mul(0.35), t.mul(0.2))), 7, 0.3).x.add(nz(P.xz.sub(vec2(t.mul(0.25), t.mul(-0.3))), 4.3, 1.4).x).sub(1);
  const shore: N = ss(4.5, 0.6, deep.add(wave.mul(1.6)));
  if (S.lava) {
    const flow: N = P.xz.add(vec2(t.mul(0.5), t.mul(0.15))), a: N = nz(flow, 26, 0.2), b: N = nz(flow.mul(0.6), 34, 1.1), seam: N = ss(0.17, 0.0, a.y).mul(0.85).add(ss(0.12, 0.0, b.y).mul(0.6)).add(shore.mul(0.7)).clamp(0, 1);
    m.colorNode = mix(col(0x2e1410), col(0x140a08), a.w).mul(float(1).sub(seam)); m.roughnessNode = float(0.75);
    m.emissiveNode = mix(col(0xff4a08), col(0xffd070), seam.pow(3)).mul(seam.pow(2).mul(2.6).add(0.1)).mul(sin(t.mul(1.7).add(a.z.mul(20))).mul(0.12).add(0.95));
    return m;
  }
  // the bed shows through where it is shallow, then green, then nearly black; no line along the shore, only a thin wet lap at the stones
  const bed: N = col(S.snow > 0 ? 0x5b6870 : 0x5a5240).mul(nz(P.xz, 3.1, 0.6).x.mul(0.5).add(0.7)), mid: N = col(0x2b5f58), deepC: N = mix(col(0x0e303a), col(0x091f2a), ss(0.35, 0.65, nz(P.xz, 40, 0.7).x));
  const d: N = deep.add(wave.mul(0.35)); let c: N = mix(mix(bed, mid, ss(0.1, 2.2, d)), deepC, ss(1.8, 8, d)), rough: N = float(0.62);
  // the wall on the far side stands in it upside down: dark rock, broken up by the ripples, gone a wall's height out
  const away: N = attribute('aFar', 'float'), ripple: N = nz(vec2(P.x.add(wave.mul(0.5)), P.z.mul(0.35).add(t.mul(0.12))), 5, 0.9).x, wall: N = ss(8.5, 1.0, away.add(ripple.sub(0.5).mul(6)));
  c = mix(c, mix(col(0x1c1b1a), col(0x3b342b), nz(vec2(P.x.add(wave.mul(1.5)), away.mul(0.35)), 6, 1.9).x), wall.mul(0.62).mul(ss(0, 0.5, deep)));
  c = c.mul(ss(2.2, 0.3, away).mul(0.45).oneMinus()); // no light line where it meets the wall: there the stone is wet and dark
  c = c.add(col(0x5c7484).mul(ss(6, 13, away)).mul(nz(vec2(P.x.mul(0.45).add(t.mul(0.15)), P.z.add(wave)), 8, 0.5).x.mul(0.5).add(0.25)).mul(0.26)); // and beyond it the sky
  const foam: N = ss(0.55, 0.1, deep.sub(sin(t.mul(0.9).add(P.x.mul(0.6))).mul(0.12)).abs()).mul(ss(0.5, 0.72, nz(P.xz.add(vec2(t.mul(0.1), 0)), 2.3, 1.2).x)); c = mix(c, vec3(0.5, 0.55, 0.53), foam.mul(0.55));
  // glints: small, short, only where the sun stands right
  const g1: N = nz(P.xz.add(vec2(t.mul(0.5), t.mul(0.25))), 2.6, 0.2).x, g2: N = nz(P.xz.sub(vec2(t.mul(0.3), t.mul(-0.45))), 3.7, 1.1).x; c = c.add(vec3(0.9, 0.82, 0.62).mul(ss(1.44, 1.52, g1.add(g2))).mul(ss(1.5, 4, deep)).mul(wall.oneMinus()).mul(0.3));
  if (S.snow > 0) { // floes with dark seams between, the middle still open
    const q: N = nz(P.xz, 14, 0.9), ice: N = ss(0.42, 0.52, nz(P.xz, 46, 2.3).x.add(shore.mul(0.35))).mul(ss(0.03, 0.07, q.y));
    c = mix(c, mix(col(0x9fc0d2), col(S.snowColor), q.x), ice); rough = mix(rough, float(0.7), ice);
  }
  m.colorNode = c; m.roughnessNode = rough.max(0.86); // a low sun on it spread into one wide brown sheen; the glints above are its light
  const e = 0.7, h = (o: N): N => nz(P.xz.add(o).add(vec2(t.mul(0.35), t.mul(0.2))), 9, 0.3).x, h0 = h(vec2(0, 0)), near: N = ss(170, 40, length(cameraPosition.sub(P)));
  const n: N = vec3(h0.sub(h(vec2(e, 0))), float(e).mul(1.6), h0.sub(h(vec2(0, e)))).normalize();
  m.normalNode = cameraViewMatrix.mul(vec4(mix(vec3(0, 1, 0), n, near.mul(0.14)).normalize(), 0)).xyz.normalize();
  return m;
}
