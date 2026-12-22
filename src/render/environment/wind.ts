// One wind for everything that grows. Gusts are broad fronts that travel over the land, so neighbours bend one after the other and
// the eye can follow a gust across a meadow. What it moves is told by weight: trunks lean slowly, boughs swing, leaves shiver.
// All in the vertex stage, from a few sines; `breeze` fades it out when the camera is far away.
import { dot, float, sin, uniform, vec2, vec3 } from 'three/tsl';
import { envTime, type N } from './tsl';

/** downwind (the Frost's drifts lie across it, terrain.ts) */
export const WIND: readonly [number, number] = [0.8, 0.6];
/** 1 close by, 0 from far away: set from the camera's distance (environment/index.ts) */
export const breeze = uniform(1);

/** 0..1: how hard a gust blows at a place on the ground, now. Fronts are some 70 m apart and travel about 14 m a second */
export function gustAt(xz: N): N {
  const along: N = dot(xz, vec2(...WIND)), across: N = xz.y.mul(WIND[0]).sub(xz.x.mul(WIND[1]));
  const front: N = sin(along.mul(0.09).sub(envTime.mul(1.25)).add(sin(across.mul(0.055).add(envTime.mul(0.11))).mul(1.4))).mul(0.5).add(0.5);
  return front.mul(front).mul(front).mul(sin(along.mul(0.023).add(across.mul(0.017)).sub(envTime.mul(0.37))).mul(0.35).add(0.65));
}

/**
 * How far the wind moves a corner at `p` (metres, world). `w`: 0 at the root, 1 at the top; `reach`: metres the top leans in a full
 * gust; `loose`: 0..1, how far out on its bough or leaf the corner is.
 */
export function blown(p: N, w: N, reach: number, loose: N = float(0)): N {
  const g: N = gustAt(p.xz).toVar(), ph: N = p.x.mul(0.21).add(p.z.mul(0.17));
  const lean: N = g.add(0.15).add(sin(envTime.mul(1.35).add(ph)).mul(g.mul(0.18).add(0.1))).mul(w.mul(w));
  const swing: N = sin(envTime.mul(2.7).add(p.x.mul(0.9)).add(p.z.mul(0.7)).add(p.y.mul(0.8))).mul(g.mul(0.24).add(0.06)).mul(loose);
  const shiver: N = sin(envTime.mul(8.3).add(p.x.mul(3.1)).add(p.y.mul(4.3)).add(p.z.mul(2.7))).mul(g.mul(0.08).add(0.012)).mul(loose);
  return vec3(lean.mul(WIND[0]).add(shiver), lean.mul(lean).mul(-0.12).add(swing.mul(0.7)).add(shiver), lean.mul(WIND[1]).sub(shiver)).mul(breeze.mul(reach));
}
