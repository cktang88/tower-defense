// The heights of the land as a small picture, uploaded once per map, for pieces that lie on it: each corner reads its own
// height, so a ring over a crest or a road's shoulder is not cut off by the ground.
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { GRID, MAP_HALF, heightAt, type MapData } from '../../sim/map';
import { drawnHeights } from '../environment/ledges';

type N = any;
const { textureLoad, ivec2, float, floor, fract, mix, clamp } = TSL as N;
const W = GRID + 1;
const pic = new THREE.DataTexture(new Float32Array(W * W), W, W, THREE.RedFormat, THREE.FloatType);
pic.needsUpdate = true;

export const land: { map: MapData | null } = { map: null };
export function setLand(map: MapData): void { land.map = map; (pic.image.data as Float32Array).set(drawnHeights(map)); pic.needsUpdate = true; }

/** height of the land at x, z (nodes), for a vertex shader; the ground as it is drawn */
export function landHeight(x: N, z: N): N {
  const at = (v: N): N => clamp(v.add(MAP_HALF).mul(GRID / (MAP_HALF * 2)), 0, GRID - 0.001).toVar();
  const u = at(x), v = at(z), i = floor(u).toInt().toVar(), j = floor(v).toInt().toVar(), a = fract(u), b = fract(v);
  const h = (p: number, q: number): N => textureLoad(pic, ivec2(i.add(p), j.add(q))).x;
  return mix(mix(h(0, 0), h(1, 0), a), mix(h(0, 1), h(1, 1), a), b);
}

/** how a piece at x, y, z lies: [how far up or down it may follow the land, height of the land at its middle]. 0 stays level */
export function follows(x: number, y: number, z: number, radius: number, T: Float32Array, o: number): void {
  const h = land.map ? heightAt(land.map, x, z) : 0;
  T[o] = !land.map || Math.abs(y - h) > 1.2 ? 0 : Math.min(6, 1 + radius); T[o + 1] = h; // in the air, on a bridge or a roof: level
}
/** what to add to the piece's own height at x, z; T from follows() */
export const drape = (T: N, x: N, z: N): N => T.x.greaterThan(0).select(clamp(landHeight(x, z).sub(T.y), T.x.negate(), T.x), float(0));
