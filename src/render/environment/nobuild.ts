// Where nothing can stand: a quiet hatch on road, steep ground and what else is taken, round the pointer, while a tower is
// in hand. One small picture of the whole board (0.5 m a dot, sim/map.ts canBuild), read once per ground pixel near the
// pointer and not at all while the hand is empty. The picture is filled a few rows a frame, those round the pointer first.
import * as THREE from 'three/webgpu';
import { If, Fn, abs, dot, float, fract, fwidth, length, mix, positionWorld, smoothstep, texture, uniform, vec3 } from 'three/tsl';
import { canBuild, MAP_HALF, type MapData } from '../../sim/map';
import { ss } from '../fx/tslutil';

type N = any; // TSL nodes
export const N_DOTS = 400, REACH = 25;
const ROWS = 24, HATCH = 1.7;
const taken = new Uint8Array(N_DOTS * N_DOTS);
const tex = new THREE.DataTexture(taken, N_DOTS, N_DOTS, THREE.RedFormat, THREE.UnsignedByteType);
tex.name = 'no-build'; tex.minFilter = tex.magFilter = THREE.LinearFilter;
/** x and z of the pointer, and how much of the hatch shows */
const spot = uniform(new THREE.Vector3());
let from: MapData | null = null, left = 0; const done = new Uint8Array(N_DOTS);
const at = (k: number) => ((k + 0.5) / N_DOTS * 2 - 1) * MAP_HALF;

/** for tests: 0 where a tower can stand, 255 where not */
export const noBuildPicture = (): Uint8Array => taken;
/** every frame; `on`: something that stands on the ground is in hand and the pointer is over the ground */
export function showNoBuild(map: MapData, x: number, z: number, on: boolean, dt: number): void {
  const u = spot.value as THREE.Vector3;
  u.z = on ? Math.min(1, u.z + dt * 7) : Math.max(0, u.z - dt * 7);
  if (!on) return;
  u.x = x; u.y = z;
  if (from !== map) { from = map; left = N_DOTS; done.fill(0); taken.fill(0); }
  if (!left) return;
  const mid = Math.max(0, Math.min(N_DOTS - 1, Math.round((z / MAP_HALF + 1) / 2 * N_DOTS)));
  for (let d = 0, n = 0; d < N_DOTS && n < ROWS; d++) for (const j of d ? [mid - d, mid + d] : [mid]) {
    if (j < 0 || j >= N_DOTS || done[j]) continue;
    done[j] = 1; left--; n++;
    for (let i = 0; i < N_DOTS; i++) taken[j * N_DOTS + i] = canBuild(map, at(i), at(j)) ? 0 : 255;
  }
  tex.needsUpdate = true;
}
/** the finished colour of the ground with the hatch over it */
export function noBuildOver(rgb: N): N {
  return (Fn as N)(() => {
    const c: N = vec3(rgb).toVar(), show: N = (spot as N).z;
    If(show.greaterThan(0), () => { // the same for every pixel, so fwidth is allowed inside, and an empty hand costs nothing
      const xz: N = positionWorld.xz, w: N = xz.x.add(xz.y).div(HATCH).toVar(), wide: N = fwidth(w).toVar();
      const near: N = ss(REACH, REACH * 0.55, length(xz.sub((spot as N).xy))).mul(show).toVar();
      If(near.greaterThan(0.003).and(abs(xz.x).max(abs(xz.y)).lessThan(MAP_HALF)), () => {
        const no: N = smoothstep(0.35, 0.65, (texture(tex, xz.div(MAP_HALF * 2).add(0.5)) as N).level(0).r).mul(near);
        // the line keeps to a fifth of the gap; far away, where lines would flicker, they melt into one even shade
        const line: N = mix(ss(float(0.12).add(wide), float(0.12), abs(fract(w).sub(0.5))), float(0.24), smoothstep(0.25, 0.7, wide));
        const pale: N = ss(0.05, 0.015, dot(c, vec3(0.21, 0.72, 0.07))); // dark lines on ground with light in it, pale ones on black rock
        c.assign(mix(c, mix(c.mul(0.48), c.mul(1.4).add(0.025), pale), line.mul(no)).mul(no.mul(-0.1).add(1)));
      });
    });
    return c;
  })();
}
