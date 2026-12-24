// The air of the battle paintings: wisps of mist drifting over low ground, with clear air between, cool, and warm towards the sun. Worked out in the last
// pass from the depth, along the whole line of sight, so it costs a few sums and seven reads a pixel however thick it is. Looking down
// from the usual height there is little of it in the way; looking level it is what makes far things far.
import * as THREE from 'three/webgpu';
import { exp, float, smoothstep, length, max, mix, select, uniform, vec2, vec4, clamp, abs, getViewPosition, texture } from 'three/tsl';
import type { LampField } from '../lamps';
import { ss } from '../fx/tslutil';
import { MAP_HALF } from '../../sim/map';
import type { Hour } from '../environment/hours';
import { nz, envTime } from '../environment/tsl';

type N = any;
/** metres of height over which the mist thins to a third; how thick it is at the height of the roads, per metre */
const FALL = 9, THICK = 0.0062, FLOOR = 1;

/** how much one wisp hides at its thickest, and how much of the even mist is left between them */
const WISP = 0.45, CLEAR = 0.15;
/** the heights wisps hang at (roads lie near 0), and how their pattern is turned */
const LAYERS: readonly [number, number][] = [[2, 0], [5.5, 1.1]];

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
      // wisps: drawn out along the wind, in loose groups with clear air between. They hang at a few heights over the low ground, each met where
      // the line of sight passes it, so they float before things instead of lying on them, and thin out softly where they touch something
      const wind: N = vec2(envTime.mul(0.55), envTime.mul(0.2)), low: N = select(abs(dir.y).lessThan(0.01), float(0.01), dir.y).toVar(); let clear: N = float(1);
      LAYERS.forEach(([h, rot], k) => {
        const t: N = float(h).sub(eye.y).div(low).toVar(), at: N = eye.xz.add(dir.xz.mul(t)).add(wind.mul(1 + k * 0.35)).toVar();
        const bent: N = nz(at, 190, rot + 0.7).x.toVar(), fray: N = nz(vec2(at.x.mul(0.55), at.y), 23, rot + 0.35).x.sub(0.5).mul(0.3); // red only: the other channels hold stones
        const w: N = smoothstep(0.5, 0.85, nz(vec2(at.x.mul(0.25).add(at.y.mul(0.06)), at.y.add(bent.sub(0.5).mul(30))), 80, rot * 0.4).x.add(fray)).mul(smoothstep(0.42, 0.6, bent));
        const seen: N = smoothstep(0, 4, far.sub(t)).mul(smoothstep(8, 26, t)).mul(ss(260, 150, t)); // behind things, right before the eye, far off
        clear = clear.mul(w.mul(seen).mul(thick.div(THICK)).mul(WISP).oneMinus());
      });
      const deep: N = thick.mul(exp(clamp(eye.y.sub(FLOOR).div(-FALL), -12, 3))).mul(along).mul(far).mul(CLEAR).add(select(sky, float(0), max(L.sub(90), 0).mul(thick.mul(0.2)).mul(smoothstep(0.35, 0.75, dir.y.negate()).oneMinus()))).min(2.6); // and far land pales, however high it stands; not the field below when one looks down on all of it
      const g: N = exp(length(dir.sub(sun)).mul(-2.6)).toVar(), light: N = mix(cool, warm, g).mul(g.mul(0.5).add(0.72));
      const lit: N = map.sample(p.xz.div(MAP_HALF * 2).add(0.5)).level(0).toVar(), y: N = abs(p.y.sub(lit.a)).div(10).oneMinus().clamp(0, 1); // not down in the gorge, nor on far hills
      return mix(c, light, exp(deep.negate()).mul(clear).oneMinus().mul(hold.oneMinus())).add(lit.rgb.mul(gain).mul(y.mul(select(sky, float(0), float(HANG))).mul(hold.oneMinus())));
    },
  };
}
