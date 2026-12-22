// The pictures of simulated fire and smoke, shared by everything that burns (fx/flip.ts loads them and plays the big ones), and
// the burning tongue that braziers, burning monsters and burning ground draw from them: one look-up where noise was mixed before.
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { FLIPS } from './flips';

type N = any;
const { float, floor, mix, mod, step, fract, texture, uniform, vec2, dFdx, dFdy } = TSL as N;

/** filtered like the pictures that take its place: three writes a shader without a sampler for an unfiltered one, and that shader stays */
const blank = (r: number, g: number, b: number, a: number): THREE.DataTexture => {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
};
/** light from three sides and cover; light from the other three and heat; movement */
export const flipPics: N[] = [texture(blank(128, 128, 128, 0)), texture(blank(128, 128, 128, 0)), texture(blank(128, 128, 128, 255))];
/** 1 as soon as the pictures are in; until then fires are drawn as they were before */
export const flipOn: N = uniform(0);
/** the brightest heat and the furthest movement the pictures can hold (tools/fxbake/bake.py) */
export const HEAT = 1.6, MOVE = 0.125;

/**
 * How hot the recorded fire is, 0 to about 1.2, at x (-0.5..0.5 across) and y (0 the root, 1 the tip of the highest tongue). No two seeds
 * burn alike. `sheet`: a wall of fire about twice as wide as it is tall, burning along its whole root. Call it outside of any If(): it needs to know how large it is on screen.
 */
export function flameHeat(x: N, y: N, seed: N, time: N, name: 'fire' | 'sheet' = 'fire'): N {
  const f = FLIPS[name], wide = name === 'sheet' ? 0.96 : 0.6, tall = name === 'sheet' ? 0.62 : 1.01 - f.ground, s = fract(float(seed).mul(7.13)), at = floor(mod(time.mul(f.frames / f.life * 0.9).add(s.mul(f.frames)), f.frames)), row = floor(at.add(0.5).div(f.cols));
  const p = vec2(float(0.5).add(x.mul(mix(-1, 1, step(0.5, fract(s.mul(13.7))))).mul(wide)), float(1 - f.ground + 0.07).sub(y.mul(tall))).toVar(), cell = f.cell;
  const h = flipPics[1].sample(vec2(f.x, f.y).add(vec2(at.sub(row.mul(f.cols)), row).add(p.clamp(0.02, 0.98)).mul(cell))).grad(dFdx(p).mul(cell), dFdy(p).mul(cell)).w;
  return h.mul(h).mul(HEAT);
}
/** its colours: a deep red rim, orange, a pale heart. Light and how much it covers, so that fire keeps its colour on snow */
export function flameColour(h: N): { rgb: N; a: N } {
  const s = (a: number, b: number): N => { const t = h.sub(a).div(b - a).clamp(0, 1); return t.mul(t).mul(float(3).sub(t.mul(2))); };
  return { rgb: mix(mix(TSL.vec3(0.55, 0.05, 0.006), TSL.vec3(1.6, 0.42, 0.04), s(0.05, 0.36)), TSL.vec3(1.95, 1.3, 0.45), s(0.42, 1)).mul(s(0.01, 0.2)), a: s(0.04, 0.45).mul(0.62) };
}
