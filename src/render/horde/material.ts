// TSL material for one enemy type: per-vertex bone animation, per-instance transform/tumble/sink,
// status tints (hit flash, chill, frozen, burning, poison), elite glow, faction rim and dissolve.
import * as THREE from 'three/webgpu';
import {
  Fn, attribute, positionGeometry, normalGeometry, normalLocal, vec3, vec4, float, sin, cos, abs, step, max, mix, smoothstep,
  clamp, floor, mx_noise_float, normalView, positionView, pow, dot, normalize, saturate, sign, color, uniform,
} from 'three/tsl';
import type { AnimSpec } from './spec';

type N = any; // TSL node (typings are loose; keep the shader code readable)

export const rotX = (v: N, a: N): N => { const c = cos(a), s = sin(a); return vec3(v.x, v.y.mul(c).sub(v.z.mul(s)), v.y.mul(s).add(v.z.mul(c))); };
export const rotY = (v: N, a: N): N => { const c = cos(a), s = sin(a); return vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s))); };
export const rotZ = (v: N, a: N): N => { const c = cos(a), s = sin(a); return vec3(v.x.mul(c).sub(v.y.mul(s)), v.x.mul(s).add(v.y.mul(c)), v.z); };

/** shared horde clock (seconds; set by HordeRenderer.update) */
export const hordeTime = uniform(0);

export interface TypeMaterialOpts {
  spec: AnimSpec;
  height: number;
  /** drive phase/clock from time instead of instance attributes (codex preview) */
  preview?: boolean;
}

/**
 * Instance attributes (InstancedBufferAttribute, vec4 each):
 *  iPos  = x, y, z, yaw
 *  iMot  = scale, tumble angle, walk phase, anim clock
 *  iSt   = hit flash, frozen (0/1), burning (0..1), dissolve (0..1)
 *  iTint = chill (0..1), poison (0..1), seed (0..1), elite strength
 *  iElite= elite rgb, shield (unused here)
 */
export function makeTypeMaterial(o: TypeMaterialOpts): THREE.MeshStandardNodeMaterial {
  const S = o.spec;
  const H = o.height;
  const mat = new THREE.MeshStandardNodeMaterial({ side: THREE.FrontSide });
  const iPos = attribute('iPos', 'vec4') as N;
  const iMot = attribute('iMot', 'vec4') as N;
  const iSt = attribute('iSt', 'vec4') as N;
  const iTint = attribute('iTint', 'vec4') as N;
  const iElite = attribute('iElite', 'vec4') as N;
  const bone = attribute('bone', 'float') as N;
  const pivot = attribute('pivot', 'vec3') as N;
  const vcol = attribute('color', 'vec3') as N;
  const vmat = attribute('mat', 'vec3') as N;
  const T = hordeTime as N;

  const seed = iTint.z;
  let ph: N = o.preview ? T.mul(4.2) : iMot.z;
  let clk: N = o.preview ? T : iMot.w;
  if (S.jerky > 0) { ph = floor(ph.mul(S.jerky)).div(S.jerky); clk = floor(clk.mul(10)).div(10); }

  const w = (k: number): N => float(1).sub(step(0.5, abs(bone.sub(k))));

  mat.positionNode = Fn(() => {
    const p0 = positionGeometry as N;
    const n0 = normalGeometry as N;
    const s = sin(ph), c = cos(ph);
    const clkS = clk.add(seed.mul(13.0));

    // --- per-bone local angles
    let legL: N, legR: N, kneeL: N, kneeR: N;
    if (S.mode === 'quad') {
      legL = s.mul(S.leg); legR = s.negate().mul(S.leg);
      kneeL = float(0); kneeR = float(0);
    } else if (S.mode === 'fly' || S.mode === 'float') {
      legL = sin(clkS.mul(2.1)).mul(S.leg).add(0.25); legR = sin(clkS.mul(2.1).add(1.3)).mul(S.leg).add(0.3);
      kneeL = float(S.knee); kneeR = float(S.knee);
    } else {
      legL = s.mul(S.leg); legR = s.negate().mul(S.leg);
      kneeL = max(c.negate(), 0).mul(S.knee).add(0.08); kneeR = max(c, 0).mul(S.knee).add(0.08);
    }
    const armBase = S.mode === 'float' ? sin(clkS.mul(1.3)).mul(S.arm) : s.mul(S.arm);
    const armL = armBase.negate();
    const armR = S.mode === 'float' ? sin(clkS.mul(1.3).add(1.0)).mul(S.arm) : armBase;
    const nod = sin(ph.mul(2)).mul(S.nod);
    const look = sin(clkS.mul(0.37)).mul(sin(clkS.mul(0.23).add(1))).mul(S.look);
    const wpn = sin(clkS.mul(S.weaponHz)).mul(S.weapon);
    const flap = S.wing > 0 ? sin(clkS.mul(S.wingHz)).mul(S.wing) : float(0);
    const tailSw = sin(clkS.mul(S.tailHz)).mul(S.tail);
    const tailFl = sin(clkS.mul(S.tailHz * 2.3).add(p0.y.mul(3))).mul(S.tail * 0.5).add(s.mul(S.tail * 0.6));
    const jaw = S.jaw > 0 ? max(sin(clkS.mul(1.7)), 0).mul(S.jaw) : float(0);

    const wL4 = w(4), wL5 = w(5), w10 = w(10), w11 = w(11), w2 = w(2), w3 = w(3), w7 = w(7), w1 = w(1), w9 = w(9), w6 = w(6), w8 = w(8), w12 = w(12);

    const aX = wL4.mul(legL).add(wL5.mul(legR)).add(w10.mul(kneeL)).add(w11.mul(kneeR))
      .add(w2.mul(armL)).add(w3.mul(armR)).add(w7.mul(wpn)).add(w1.mul(nod)).add(w9.mul(jaw))
      .add(S.mode === 'worm' ? float(0) : w8.mul(tailFl));
    const side = sign(pivot.x.add(1e-4));
    const aZ = w6.mul(flap).mul(side)
      .add(S.mode === 'worm' ? float(0) : w8.mul(sin(clkS.mul(S.tailHz * 1.7).add(p0.x.mul(4))).mul(S.tail * 0.4)))
      .add(w2.mul(0.06).sub(w3.mul(0.06)));
    const aY = w1.mul(look).add(S.mode === 'worm' ? float(0) : w8.mul(tailSw)).add(w6.mul(flap).mul(side).mul(-0.25));

    // A: own pivot
    let p: N = p0.sub(pivot); let n: N = n0;
    p = rotX(p, aX); n = rotX(n, aX);
    p = rotZ(p, aZ); n = rotZ(n, aZ);
    p = rotY(p, aY); n = rotY(n, aY);
    p = p.add(pivot);

    // B: parent pivots (shin->hip, weapon->shoulder, jaw->neck)
    const isShin = w10.add(w11);
    const parY = isShin.mul(S.hip[0]).add(w7.mul(S.shoulder[0])).add(w9.mul(S.neck[0]));
    const parZ = isShin.mul(S.hip[1]).add(w7.mul(S.shoulder[1])).add(w9.mul(S.neck[1]));
    const bA = w10.mul(legL).add(w11.mul(legR)).add(w7.mul(armR)).add(w9.mul(nod));
    const par = vec3(0, parY, parZ);
    p = rotX(p.sub(par), bA).add(par); n = rotX(n, bA);

    // C: body lean / sway / twist for everything but legs and fixed parts
    const bodyW = float(1).sub(wL4).sub(wL5).sub(isShin).sub(w12);
    const hipP = vec3(0, S.hip[0], S.hip[1]);
    let lean: N = float(S.lean);
    let roll: N = s.mul(S.sway);
    let twist: N = s.mul(S.twist);
    if (S.mode === 'float') { lean = float(S.lean).add(sin(clkS.mul(0.9)).mul(0.05)); roll = sin(clkS.mul(0.7)).mul(S.sway); twist = sin(clkS.mul(0.5)).mul(S.twist); }
    if (S.mode === 'fly') { lean = float(S.lean).add(cos(clkS.mul(S.wingHz)).mul(0.06)); roll = sin(clkS.mul(0.8)).mul(S.sway); twist = float(0); }
    const lA = lean.mul(bodyW), rA = roll.mul(bodyW), tA = twist.mul(bodyW);
    p = p.sub(hipP);
    p = rotX(p, lA); n = rotX(n, lA);
    p = rotZ(p, rA); n = rotZ(n, rA);
    p = rotY(p, tA); n = rotY(n, tA);
    p = p.add(hipP);

    // worm undulation: tail segments (bone 8) snake behind the head
    if (S.mode === 'worm') {
      const back = clamp(p0.z.negate().div(2.2), 0, 1);
      const wave = sin(ph.mul(1.0).add(p0.z.mul(2.6))).mul(back).mul(S.tail);
      p = vec3(p.x.add(wave.mul(w8.add(w12.mul(0.0)))), p.y.add(sin(ph.add(p0.z.mul(2.6)).add(1.4)).mul(back).mul(0.05).mul(w8)), p.z);
      // bend normals roughly with the wave slope
      const slope = cos(ph.add(p0.z.mul(2.6))).mul(back).mul(S.tail * 2.6).mul(w8);
      n = normalize(vec3(n.x.sub(n.z.mul(slope)), n.y, n.z.add(n.x.mul(slope))));
    }

    // bob / hover
    let bob: N;
    if (S.mode === 'fly') bob = cos(clkS.mul(S.wingHz)).mul(S.bob).add(sin(clkS.mul(0.9)).mul(0.12));
    else if (S.mode === 'float') bob = sin(clkS.mul(1.6)).mul(S.bob);
    else bob = abs(c).mul(S.bob);
    p = vec3(p.x, p.y.add(bob.mul(float(1).sub(w12))), p.z);

    // instance: scale, tumble (airborne), yaw, sink while dying
    const scl = iMot.x;
    p = p.mul(scl);
    const tum = iMot.y;
    const mid = vec3(0, H * 0.5, 0).mul(scl);
    p = rotX(p.sub(mid), tum).add(mid); n = rotX(n, tum);
    p = rotZ(p.sub(mid), tum.mul(0.6)).add(mid); n = rotZ(n, tum.mul(0.6));
    p = rotY(p, iPos.w); n = rotY(n, iPos.w);
    const sink = iSt.w.mul(iSt.w).mul(H * 0.35).mul(scl);
    normalLocal.assign(n);
    return vec3(iPos.x, iPos.y.add(S.hover).sub(sink), iPos.z).add(p);
  })();

  // ---- fragment
  const lp = positionGeometry as N;
  const flash = iSt.x, frozen = iSt.y, burn = iSt.z, dissolve = iSt.w;
  const chill = iTint.x, poison = iTint.y;
  const ao = mix(float(0.62), float(1.0), smoothstep(0.0, H * 0.45, lp.y));
  let col: N = vcol.mul(ao).mul(float(0.92).add(seed.mul(0.16)));
  const lum = dot(col, vec3(0.3, 0.55, 0.15));
  col = mix(col, vec3(0.16, 0.42, 0.05).mul(lum.mul(2.2).add(0.12)), poison.mul(0.7));
  col = mix(col, vec3(0.25, 0.5, 0.85).mul(lum.mul(1.8).add(0.1)), chill.mul(0.65));
  col = mix(col, vec3(0.55, 0.78, 0.95), frozen.mul(0.55));
  col = mix(col, vec3(1, 1, 1), flash.mul(0.25));
  mat.colorNode = vec4(col, 1);
  mat.roughnessNode = mix(vmat.x, float(0.15), frozen);
  mat.metalnessNode = vmat.y.mul(0.65).mul(float(1).sub(frozen));

  const V = normalize(positionView.negate());
  const fres = pow(float(1).sub(saturate(dot(normalView, V))), 4);
  const flick = mx_noise_float(lp.mul(vec3(4, 2.5, 4).div(Math.max(0.6, H / 1.6))).sub(vec3(0, T.mul(3.5), 0))).mul(0.5).add(0.5);
  const fire = smoothstep(0.45, 0.85, flick).mul(burn).mul(float(0.75).add(sin(T.mul(23).add(seed.mul(40))).mul(0.25)));
  const eliteK = iTint.w.mul(float(0.75).add(sin(T.mul(3.0).add(seed.mul(6))).mul(0.25)));
  const nd = mx_noise_float(lp.mul(6.0 / Math.max(1, H * 0.5)).add(seed.mul(17))).mul(0.5).add(0.5);
  const thr = dissolve.mul(1.15);
  const edge = smoothstep(thr.add(0.09), thr, nd).mul(step(0.001, dissolve));

  let emis: N = vcol.mul(vmat.z).mul(float(1).sub(frozen.mul(0.6)));
  emis = emis.add(vec3(1, 0.96, 0.9).mul(flash.mul(0.55)));
  emis = emis.add(vec3(2.4, 0.75, 0.12).mul(fire)).add(vec3(0.5, 0.12, 0.02).mul(burn.mul(fres)));
  emis = emis.add(color(S.rim).mul(fres.mul(S.rimK * 0.55)));
  emis = emis.add(iElite.xyz.mul(fres.mul(1.4).add(0.025)).mul(eliteK));
  emis = emis.add(vec3(0.25, 0.6, 0.9).mul(frozen.mul(fres.mul(0.8).add(0.06))));
  emis = emis.add(vec3(0.3, 0.8, 0.05).mul(poison.mul(fres.mul(0.9).add(0.04))));
  emis = emis.add(vec3(0.1, 0.3, 0.6).mul(chill.mul(fres.mul(0.8).add(0.02))));
  emis = emis.add(vec3(3.0, 1.0, 0.25).mul(edge));
  mat.emissiveNode = emis;
  mat.maskNode = nd.greaterThan(thr);

  if (S.ghost) {
    mat.transparent = true;
    mat.depthWrite = false;
    mat.opacityNode = mix(float(0.25), float(0.92), smoothstep(0.0, H * 0.55, lp.y)).mul(float(1).sub(dissolve));
  }
  return mat;
}
