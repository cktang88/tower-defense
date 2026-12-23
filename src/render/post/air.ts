// The air of the battle paintings: mist that lies in low ground and thins with height, cool, and warm towards the sun. Worked out in the last
// pass from the depth, along the whole line of sight, so it costs a few sums and two reads a pixel however thick it is. Looking down
// from the usual height there is little of it in the way; looking level it is what makes far things far.
import * as THREE from 'three/webgpu';
import { exp, float, length, max, mix, select, uniform, vec2, vec4, clamp, abs, getViewPosition, texture } from 'three/tsl';
import type { LampField } from '../lamps';
import { MAP_HALF } from '../../sim/map';
import type { Hour } from '../environment/hours';
import { nz, envTime } from '../environment/tsl';

type N = any;
/** metres of height over which the mist thins to a third; how thick it is at the height of the roads, per metre */
const FALL = 9, THICK = 0.0062, FLOOR = 1;

/** how much of the light of fires, furnaces and magic hangs in the air before what it falls on */
const HANG = 0.022;

export interface Air { /** the lamp map whose light it shows */ lit(field: LampField | null): void; set(h: Hour | null, sun: THREE.Vector3): void; update(cam: THREE.PerspectiveCamera): void; on: N; over(c: N, st: N, d: N, hold: N): N }

export function air(): Air {
  const inv: N = uniform(new THREE.Matrix4()), world: N = uniform(new THREE.Matrix4()), eye: N = uniform(new THREE.Vector3()), sun: N = uniform(new THREE.Vector3(0, 0, -1));
  const cool: N = uniform(new THREE.Color()), warm: N = uniform(new THREE.Color()), thick: N = uniform(0), on: N = uniform(0);
  const dark = new THREE.DataTexture(new Uint16Array(4), 1, 1, THREE.RGBAFormat, THREE.HalfFloatType); dark.magFilter = dark.minFilter = THREE.LinearFilter; dark.needsUpdate = true;
  const map: N = texture(dark), gain: N = uniform(1); let field: LampField | null = null;
  return {
    lit(f) { field = f; map.value = f?.map ?? dark; }, on,
    set(h, s) { on.value = h ? 1 : 0; if (h) { cool.value.setHex(h.cool); warm.value.setHex(h.warm); thick.value = THICK * h.thick; sun.value.copy(s); } },
    update(cam) { if (field) gain.value = field.gain.value; inv.value.copy(cam.projectionMatrixInverse); world.value.copy(cam.matrixWorld); eye.value.setFromMatrixPosition(cam.matrixWorld); },
    /** the picture `c` with the air before it. hold: 0..1, how much of it to leave off (foes) */
    over(c, st, d, hold) {
      const v: N = getViewPosition(st, d, inv).toVar(), sky: N = d.greaterThan(0.99999), p: N = world.mul(vec4(v, 1)).xyz.toVar(), ray: N = p.sub(eye).toVar(), L: N = length(ray).toVar(), dir: N = ray.div(L).toVar();
      const far: N = select(sky, float(1600), L).toVar(), drop: N = clamp(dir.y.mul(far).div(FALL), -6, 60).toVar();
      const along: N = select(abs(drop).lessThan(0.02), float(1), exp(drop.negate()).oneMinus().div(drop)); // how the mist on the way compares with the mist at the eye
      // drifting banks, not a curtain
      const foot: N = p.xz.add(vec2(envTime.mul(0.55), envTime.mul(0.2))), bank: N = nz(foot, 83).x.mul(0.65).add(nz(foot, 31, 0.8).x.mul(0.35)).sub(0.5).mul(2.6).add(1).clamp(0.25, 1.9);
      const deep: N = thick.mul(exp(clamp(eye.y.sub(FLOOR).div(-FALL), -12, 3))).mul(along).mul(far).mul(select(sky, float(1), bank)).add(select(sky, float(0), max(L.sub(90), 0).mul(thick.mul(0.36)))).min(2.6); // and far land pales, however high it stands
      const g: N = exp(length(dir.sub(sun)).mul(-2.6)).toVar(), light: N = mix(cool, warm, g).mul(g.mul(0.5).add(0.72));
      const lit: N = map.sample(p.xz.div(MAP_HALF * 2).add(0.5)).level(0).toVar(), y: N = abs(p.y.sub(lit.a)).div(10).oneMinus().clamp(0, 1); // not down in the gorge, nor on far hills
      return mix(c, light, exp(deep.negate()).oneMinus().mul(hold.oneMinus())).add(lit.rgb.mul(gain).mul(y.mul(select(sky, float(0), float(HANG))).mul(hold.oneMinus())));
    },
  };
}
