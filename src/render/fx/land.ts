// The heights of the land as a small picture, uploaded once per map, for pieces that lie on it: each corner reads its own
// height, so a ring over a crest or a road's shoulder is not cut off by the ground.
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { GRID, MAP_HALF, floorAt, heightAt, roadAt, type MapData } from '../../sim/map';
import { drawnHeights } from '../environment/ledges';

type N = any;
const { textureLoad, texture, vec2, ivec2, abs, float, floor, fract, mix, clamp } = TSL as N;
const W = GRID + 1;
const pic = new THREE.DataTexture(new Float32Array(W * W), W, W, THREE.RedFormat, THREE.FloatType);
pic.needsUpdate = true;

/** 1 where the drawn ground lies flat enough for something to lie on it, 0 on a bank or a cliff; then 1 where a bridge runs over it: 8 bits each, read smoothly */
const flat = new Uint8Array(W * W * 2).fill(255), flatPic = new THREE.DataTexture(flat, W, W, THREE.RGFormat);
flatPic.magFilter = flatPic.minFilter = THREE.LinearFilter; flatPic.needsUpdate = true;
/** slopes (rise over run) at which ground effects begin to fade and are gone; the steepest road has 0.45 */
export const BANK = [0.55, 0.85];
/** how far a field's ground may lie above or below its middle: this much, and a ramp's worth more for every metre away */
const DROP = 0.5, RAMP = 0.3, SOFT = 0.35;

export const land: { map: MapData | null } = { map: null };
export function setLand(map: MapData): void { land.map = map; const H = drawnHeights(map); (pic.image.data as Float32Array).set(H); pic.needsUpdate = true;
  const run = (MAP_HALF * 2) / GRID;
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { // the steepest of the four edges that meet here, so it is gone before the edge, not beyond it; a road and a bridge hold it to their border
    const k = j * W + i, h = H[k], s = Math.max(i ? Math.abs(h - H[k - 1]) : 0, i < GRID ? Math.abs(h - H[k + 1]) : 0, j ? Math.abs(h - H[k - W]) : 0, j < GRID ? Math.abs(h - H[k + W]) : 0) / run;
    const x = i * run - MAP_HALF, z = j * run - MAP_HALF, floor = floorAt(map, x, z), road = roadAt(map, x, z) > 0.4 || floor > heightAt(map, x, z) + 0.05; flat[k * 2 + 1] = road && floor > h + 0.6 ? 255 : 0; // the drawn land has the gorge under a bridge
    flat[k * 2] = road ? 255 : 255 * Math.max(0, Math.min(1, (BANK[1] - s) / (BANK[1] - BANK[0])));
  }
  flatPic.needsUpdate = true;
}
/** the same as landFlat(), for the processor: 1 lies flat .. 0 */
export function flatAt(x: number, z: number): number {
  const u = Math.max(0, Math.min(GRID, ((x + MAP_HALF) * GRID) / (MAP_HALF * 2))), v = Math.max(0, Math.min(GRID, ((z + MAP_HALF) * GRID) / (MAP_HALF * 2))), i = Math.min(GRID - 1, Math.floor(u)), j = Math.min(GRID - 1, Math.floor(v)), a = u - i, b = v - j, k = (j * W + i) * 2;
  return ((flat[k] * (1 - a) + flat[k + 2] * a) * (1 - b) + (flat[k + W * 2] * (1 - a) + flat[k + W * 2 + 2] * a) * b) / 255;
}
/** ... and how much of a field whose middle lies `far` metres off and `up` metres lower or higher reaches there */
export const levelWith = (up: number, far: number): number => Math.max(0, Math.min(1, (DROP + SOFT + RAMP * far - Math.abs(up)) / SOFT));
/** 1 flat ground .. 0 a bank; nodes, for any stage */
const flatTap = (x: N, z: N): N => texture(flatPic, vec2(x, z).add(MAP_HALF).mul(GRID / (MAP_HALF * 2)).add(0.5).div(W)).level(float(0));
export const landFlat = (x: N, z: N): N => flatTap(x, z).x;
export const levelNode = (up: N, far: N): N => clamp(float(DROP + SOFT).add(far.mul(RAMP)).sub(abs(up)).div(SOFT), 0, 1);

/** height of the land at x, z (nodes), for a vertex shader; the ground as it is drawn */
export function landHeight(x: N, z: N): N {
  const at = (v: N): N => clamp(v.add(MAP_HALF).mul(GRID / (MAP_HALF * 2)), 0, GRID - 0.001).toVar();
  const u = at(x), v = at(z), i = floor(u).toInt().toVar(), j = floor(v).toInt().toVar(), a = fract(u), b = fract(v);
  const h = (p: number, q: number): N => textureLoad(pic, ivec2(i.add(p), j.add(q))).x;
  return mix(mix(h(0, 0), h(1, 0), a), mix(h(0, 1), h(1, 1), a), b);
}

/** 1 where a line in the air at `at` has flat ground or a bridge right under it, 0 over a gorge or a bank; for a fragment */
export const landUnder = (at: N): N => { const f = flatTap(at.x, at.z).toVar(); return f.x.mul(f.y.max(levelNode(landHeight(at.x, at.z).sub(at.y), float(2)))); };

/** how a piece at x, y, z lies: [how far up or down it may follow the land, height of the land at its middle]. 0 stays level */
export function follows(x: number, y: number, z: number, radius: number, T: Float32Array, o: number): void {
  const h = land.map ? heightAt(land.map, x, z) : 0;
  T[o] = !land.map || Math.abs(y - h) > 1.2 ? 0 : Math.min(6, 1 + radius); T[o + 1] = h; // in the air, on a bridge or a roof: level
}
/** what to add to the piece's own height at x, z; T from follows() */
export const drape = (T: N, x: N, z: N): N => T.x.greaterThan(0).select(clamp(landHeight(x, z).sub(T.y), T.x.negate(), T.x), float(0));
