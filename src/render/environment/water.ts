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
  const pos: number[] = [], deep: number[] = [], nor: number[] = [], idx: number[] = [], id = new Map<number, number>();
  const v = (i: number, j: number) => { const k = j * (n + 1) + i; let q = id.get(k); if (q === undefined) { id.set(k, (q = deep.length)); pos.push(at(i), level, at(j)); nor.push(0, 1, 0); deep.push(level - h[k]); } return q; };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (on[j * n + i]) { const a = v(i, j), b = v(i + 1, j), c = v(i, j + 1), d = v(i + 1, j + 1); idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aDeep', new THREE.Float32BufferAttribute(deep, 1));
  g.setIndex(idx); if (pos.length) g.computeBoundingSphere();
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
  const open: N = mix(mix(col(0x123c46), col(0x0b2836), ss(0.35, 0.65, nz(P.xz, 40, 0.7).x)), col(0x3c7a74), shore.mul(0.8));
  const ring: N = ss(1.5, 0.7, deep).mul(ss(0.2, 0.5, sin(deep.mul(5).add(t.mul(1.1)).add(wave.mul(4)))));
  let c: N = open.mul(wave.mul(0.35).add(1)), rough: N = float(0.72);
  c = mix(c, vec3(0.62, 0.68, 0.66), ring.mul(0.5));
  if (S.snow > 0) { // floes with dark seams between, the middle still open
    const q: N = nz(P.xz, 14, 0.9), ice: N = ss(0.42, 0.52, nz(P.xz, 46, 2.3).x.add(shore.mul(0.35))).mul(ss(0.03, 0.07, q.y));
    c = mix(c, mix(col(0x9fc0d2), col(S.snowColor), q.x), ice); rough = mix(rough, float(0.7), ice);
  }
  m.colorNode = c; m.roughnessNode = rough;
  const e = 0.7, h = (o: N): N => nz(P.xz.add(o).add(vec2(t.mul(0.35), t.mul(0.2))), 9, 0.3).x, h0 = h(vec2(0, 0)), near: N = ss(170, 40, length(cameraPosition.sub(P)));
  const n: N = vec3(h0.sub(h(vec2(e, 0))), float(e).mul(1.6), h0.sub(h(vec2(0, e)))).normalize();
  m.normalNode = cameraViewMatrix.mul(vec4(mix(vec3(0, 1, 0), n, near.mul(0.4)).normalize(), 0)).xyz.normalize();
  return m;
}
