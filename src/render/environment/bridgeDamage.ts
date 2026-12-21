// Bridge damage / collapse: per-bridge uniforms drive glowing deck fissures and a discarded centre span.
import * as THREE from 'three/webgpu';
import { smoothstep as _ss, Fn, If, Discard, float, vec3, attribute, uniformArray, positionWorld, mix, abs, sin } from 'three/tsl';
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
  const f: N = nz(P.xz, 11, 0.9);
  const f2: N = nz(P.xz, 4.3, 2.2);
  const nearBreak: N = ss(0.45, 0.14, abs(ab.y.sub(0.5))); // cracks spread out from mid-span
  const spread: N = nz(P.xz, 17, 0.3).x.add(nearBreak.mul(0.35)).add(crack.mul(0.45));
  const cover: N = ss(0.72, 0.9, spread);
  const main: N = _ss(0.0, crack.mul(0.24).add(0.001), f.y).oneMinus();
  const sec: N = _ss(0.0, crack.mul(0.12).add(0.001), f2.y).oneMinus().mul(ss(0.5, 0.9, crack)).mul(0.6);
  const fiss: N = main.max(sec).mul(cover).mul(ss(0.0, 0.2, crack));
  m.colorNode = Fn(() => {
    If(broken.greaterThan(0.0).and(gone), () => { Discard(); });
    return baseColor.mul(float(1).sub(fiss.mul(0.7)));
  })();
  const pulse: N = sin(envTime.mul(3.0).add(P.x)).mul(0.2).add(0.9);
  const hot: N = mix(col(S.lava ? 0xff4a10 : S.abyssB), col(0xffd080), ss(0.6, 1.0, crack).mul(0.4));
  m.emissiveNode = baseEmissive.add(hot.mul(fiss).mul(crack.mul(3.0).add(0.6)).mul(pulse).mul(mix(float(1), float(0.2), broken.greaterThan(0.0).select(float(1), float(0)))));
  return {
    setState(i, b, c) {
      if (i < 0 || i >= MAX_BRIDGES) return;
      uBroken.array[i] = b > 0 ? 1 : 0;
      uCrack.array[i] = Math.max(0, Math.min(1, c));
    },
  };
}
