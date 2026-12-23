// Bridge damage / collapse: per-bridge uniforms drive glowing deck fissures and a discarded centre span.
import * as THREE from 'three/webgpu';
import { smoothstep as _ss, Fn, If, Discard, float, vec3, attribute, uniform, uniformArray, positionWorld, mix, abs, sin, fwidth } from 'three/tsl';
import type { BiomeStyle } from './biomes';
import { nz, col, envTime, ss, type N } from './tsl';

export const MAX_BRIDGES = 8;

export interface BridgeDamage {
  setState(index: number, broken: number, crack: number): void;
}

/** Wraps an existing prop material (bridge stone) with crack glow + collapse discard. */
export function applyBridgeDamage(m: THREE.MeshStandardNodeMaterial, S: BiomeStyle): BridgeDamage {
  const crackArr = new Array(MAX_BRIDGES).fill(0);
  const brokenArr = new Array(MAX_BRIDGES).fill(0);
  const uCrack: N = uniformArray(crackArr, 'float');
  const uBroken: N = uniformArray(brokenArr, 'float');
  const hurt: N = uniform(0); // 1 once any bridge has a crack: until then its five pictures are not read, and nothing would show
  const ab: N = attribute('aBridge', 'vec2');
  const idx: N = ab.x.add(0.5).toInt();
  const crack: N = uCrack.element(idx);
  const broken: N = uBroken.element(idx);
  const P: N = positionWorld;
  const baseColor: N = m.colorNode;
  const baseEmissive: N = m.emissiveNode;
  // jagged break line: centre third of the span (piers survive), edge perturbed by noise
  const jag: N = nz(P.xz.add(P.y), 2.2, 0.4).x.sub(0.5).mul(0.09).add(nz(P.xz, 0.7, 1.3).w.sub(0.5).mul(0.03));
  const gone: N = abs(ab.y.sub(0.5)).lessThan(float(0.16).add(jag));
  // fissures: worley edges thresholded by damage, wider and brighter as crack -> 1
  const cracks = (core: boolean): N => (Fn(() => { const out: N = float(0).toVar(); If(hurt.greaterThan(0), () => {
  const f: N = nz(P.xz, 11, 0.9);
  const f2: N = nz(P.xz, 4.3, 2.2);
  const nearBreak: N = ss(0.45, 0.14, abs(ab.y.sub(0.5))); // cracks spread out from mid-span
  const spread: N = nz(P.xz, 17, 0.3).x.add(nearBreak.mul(0.35)).add(crack.mul(0.45));
  const cover: N = ss(0.72, 0.9, spread);
  // thin dark fissures; each set fades out where it would be thinner than a pixel (no wireframe shimmer)
  const w1: N = crack.mul(0.11).add(0.001), w2: N = crack.mul(0.05).add(0.001);
  const aa1: N = w1.div(fwidth(f.y).max(1e-4)).clamp(0, 1), aa2: N = w2.div(fwidth(f2.y).max(1e-4)).clamp(0, 1);
  const main: N = _ss(0.0, w1, f.y).oneMinus().mul(aa1);
  const sec: N = _ss(0.0, w2, f2.y).oneMinus().mul(ss(0.5, 0.9, crack)).mul(0.6).mul(aa2);
  const fiss: N = main.max(sec).mul(cover).mul(ss(0.0, 0.2, crack));
  const fissCore: N = _ss(0.0, crack.mul(0.04).add(0.001), f.y).oneMinus().mul(aa1).mul(cover).mul(ss(0.3, 0.8, crack));
    out.assign(core ? fissCore : fiss); }); return out; }) as N)();
  (m as N).maskShadowNode = broken.greaterThan(0.0).and(gone).not(); // the gap lets the light through (shadowcut.ts)
  m.colorNode = Fn(() => {
    If(hurt.greaterThan(0), () => { If(broken.greaterThan(0.0).and(gone), () => { Discard(); }); });
    return baseColor.mul(float(1).sub(cracks(false).mul(0.85)));
  })();
  const pulse: N = sin(envTime.mul(3.0).add(P.x)).mul(0.2).add(0.9);
  const hot: N = mix(col(S.lava ? 0xff4a10 : S.abyssB), col(0xffd080), ss(0.6, 1.0, crack).mul(0.4));
  m.emissiveNode = baseEmissive.add(hot.mul(cracks(true)).mul(crack.mul(0.9).add(0.12)).mul(pulse).mul(mix(float(1), float(0.2), broken.greaterThan(0.0).select(float(1), float(0)))));
  return {
    setState(i, b, c) {
      if (i < 0 || i >= MAX_BRIDGES) return;
      uBroken.array[i] = b > 0 ? 1 : 0;
      uCrack.array[i] = Math.max(0, Math.min(1, c));
      hurt.value = crackArr.some((v) => v > 0) || brokenArr.some((v) => v > 0) ? 1 : 0;
    },
  };
}
