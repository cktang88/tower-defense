// One node material for every vertex-coloured prop family (stone, wood, foliage, iron):
// world-space grain, moss / snow / ash on upward faces, flickering emissive attribute, optional wind sway.
import { shine } from '../lamps';
import * as THREE from 'three/webgpu';
import {
  float, vec3, vec4, attribute, length, cameraViewMatrix, cameraPosition, mix, sin, positionWorld, positionLocal, normalWorld, vertexColor, max, fwidth, Fn, If, dFdx, dFdy, uniform,
} from 'three/tsl';
import type { BiomeStyle } from './biomes';
import { nz, nzGrad, col, envTime, ss, bumpNormal, type N } from './tsl';
import { blown } from './wind';
import { placed } from '../instances';
import { surf, triplanarLean, MEAN, type SetId } from './surfaces';

export interface PropMatOpts {
  sway?: number; // metres of wind bend at sway weight 1
  coverage?: number; // multiplier for moss/snow/ash on top faces
  drifts?: boolean; // snow as it lies on the ground: bluer where it is thin, uneven, with a broken edge
  grain?: number; // stone grain/bump strength
  rough?: number;
  side?: THREE.Side;
  instanced?: boolean; // drawn as a ScatterMesh
  emberCracks?: boolean; // aEmissive shows only inside thin world-space fissures (obsidian)
  metal?: number;
  /** photoscanned surface (triplanar, world space) instead of procedural grain; vertex colour = baked AO */
  scan?: { id: SetId; size: number; tint?: number; contrast?: number };
}

/** 0..1: how far things have gone plain, one mean colour without the scan, its relief or patches of moss. At 1 the far copy of a
 *  material (farOf) looks the same, so the two change places unseen (plain.ts) */
export const plain: N = uniform(0);
/** 0..1: how much of a scan's relief is shown (the picture setting: perf/quality.ts) */
export const relief: N = uniform(1);
const twins = new WeakMap<THREE.Material, THREE.Material>();
/** what draws the same things from afar: one picture read and simple light, against up to a dozen reads and gloss */
export const farOf = (m: THREE.Material): THREE.Material | null => twins.get(m) ?? null;

export function propMaterial(S: BiomeStyle, o: PropMatOpts = {}): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial({ side: o.side ?? THREE.FrontSide });
  const P: N = positionWorld;
  const n: N = normalWorld;
  const vc: N = vertexColor();
  const g1: N = nz(P.xz.add(P.y.mul(0.7)), 4.5, 0.3).x;
  const g2: N = nz(P.xy.add(P.zz), 3.6, 1.2).x; // smooth fbm (ridged channel dithered at gameplay distance)
  const grain = o.grain ?? 1;
  let c: N = vc.mul(g1.mul(0.35 * grain).add(1 - 0.17 * grain)).mul(g2.mul(0.25 * grain).add(1 - 0.12 * grain));
  const away: N = length(cameraPosition.sub(P)), near: N = float(1).sub(ss(92, 108, away)); // beyond that the scan's relief is not read
  let scanDn: N | null = null, far: N = o.scan?.tint !== undefined ? col(o.scan.tint).mul(vc.pow(vec3(1.3))).mul(g1.mul(0.8).add(0.6)) : o.scan ? vc : vc.mul(g1.mul(0.35 * grain).add(1 - 0.17 * grain));
  if (o.scan) {
    const t = triplanarLean(surf(o.scan.id, o.scan.size), P, n, 5, near.mul(relief));
    const mean = MEAN[o.scan.id];
    const detail: N = mix(vec3(1), t.c.div(vec3(mean[0], mean[1], mean[2])), o.scan.contrast ?? 0.85);
    // baked AO lives in the vertex colour; keep it soft at the top, deep in crevices and at the base
    // with a tint the vertex colour is baked AO (scanned rocks); without, it is the modelled stone colour
    c = o.scan.tint !== undefined ? col(o.scan.tint).mul(detail).mul(vc.pow(vec3(1.3))) : vc.mul(detail);
    scanDn = t.dn;
  }
  const up: N = ss(0.35, 0.85, n.y.add(g1.sub(0.5).mul(0.6)));
  const cov = o.coverage ?? 1;
  // the same coats with the mean of what else is read
  if (S.snow > 0 || S.peakSnow > 0.9) far = mix(far, o.drifts ? col(S.snowColor).mul(mix(vec3(0.6, 0.72, 0.9), vec3(0.88, 0.92, 0.97), ss(0.5, 0.95, n.y.add(g1.sub(0.5).mul(0.7))).mul(0.8))) : col(S.snowColor), (o.drifts ? ss(0.4, 1, n.y.add(g1.sub(0.5).mul(0.7))) : up).mul(Math.min(1, S.snow * 1.1) * cov));
  else if (S.ash > 0) far = mix(far, col(S.ashColor).mul(0.8), up.mul(S.ash * 0.6 * cov));
  else far = mix(far, col(S.moss).mul(1.1), up.mul(ss(0.42, 0.62, g1)).mul(0.62 * 0.7 * cov));
  if (S.snow > 0 || S.peakSnow > 0.9) {
    const thick: N = o.drifts ? ss(0.5, 0.95, n.y.add(g1.sub(0.5).mul(0.7)).add(g2.sub(0.5).mul(0.5))) : up;
    c = mix(c, o.drifts ? col(S.snowColor).mul(mix(vec3(0.6, 0.72, 0.9), vec3(0.88, 0.92, 0.97), thick.mul(g2.mul(0.7).add(0.45)).min(1))) : col(S.snowColor), thick.mul(Math.min(1, S.snow * 1.1) * cov));
  } else if (S.ash > 0) {
    c = mix(c, col(S.ashColor).mul(0.8), up.mul(S.ash * 0.6 * cov));
  } else {
    // moss from two unrelated world-space scales (no short-period repeat across a bridge deck)
    const at1: N = P.xz, at2: N = P.xz.add(P.y);
    const moss: N = (Fn(([up_, g_, p, q]: N[]) => {
      const m: N = float(0).toVar(), a: N = dFdx(p).toVar(), b: N = dFdy(p).toVar(), d: N = dFdx(q).toVar(), e: N = dFdy(q).toVar();
      If(up_.greaterThan(0.01), () => { m.assign(up_.mul(ss(0.45, 0.72, g_.mul(0.45).add(nzGrad(p, 23, 2.1, a, b).x.mul(0.65)).add(nzGrad(q, 7.3, 0.9, d, e).w.mul(0.2)).sub(0.12)))); }); // nothing grows on a wall: nothing is read there
      return m;
    }) as N)(up, g1, at1, at2);
    c = mix(c, col(S.moss).mul(1.1), moss.mul(0.7 * cov));
  }
  // only what has a far copy: bridges and walls keep their stone
  const pl: N = o.instanced && !o.emberCracks ? plain : float(0);
  m.colorNode = o.instanced && !o.emberCracks ? mix(c, far, plain) : c;
  m.roughnessNode = pl === plain ? mix(float(o.rough ?? 0.86), 1, plain) : float(o.rough ?? 0.86);
  m.metalnessNode = float(o.metal ?? 0);
  // low-frequency relief only; the bump helper also fades it with the pixel footprint
  const gb: N = nz(P.xz.add(P.y.mul(0.9)), 6.5, 0.7).x;
  if (scanDn) {
    const fade: N = near.mul(relief).mul(float(1).sub(pl)).mul(float(1).sub(ss(30, 110, away).mul(0.7)));
    m.normalNode = cameraViewMatrix.mul(vec4(n.add(scanDn.mul(fade).mul(1.1)).normalize(), 0)).xyz.normalize();
  } else if (grain > 0) m.normalNode = bumpNormal(gb.mul(0.05 * grain).add(g1.mul(0.03 * grain)), float(1).sub(ss(25, 70, length(cameraPosition.sub(P))).mul(0.95)).mul(float(1).sub(pl)));
  const emi: N = attribute('aEmissive', 'vec3');
  const flick: N = sin(envTime.mul(9.0).add(P.x.mul(3.1)).add(P.z.mul(1.7))).mul(0.12)
    .add(sin(envTime.mul(23.0).add(P.z.mul(5.0))).mul(0.08)).add(0.9);
  if (o.emberCracks) {
    // thin glowing fissures: worley edges on two projections, faded where thinner than a pixel
    const fa: N = nz(P.xy.add(P.zz.mul(0.7)), 2.4, 0.6).y, fb: N = nz(P.zy.add(P.xx.mul(0.7)), 2.9, 1.7).y;
    const fe: N = fa.min(fb);
    const wdt = 0.035;
    const aa: N = float(wdt).div(fwidth(fe).max(1e-4)).clamp(0, 1);
    const crackM: N = ss(wdt, 0.0, fe).mul(aa).mul(ss(0.3, 0.6, nz(P.xz.add(P.y), 6, 2.4).x));
    m.emissiveNode = emi.mul(shine as N).mul(crackM).mul(9).mul(flick);
  } else m.emissiveNode = emi.mul(shine as N).mul(flick);
  if (o.sway) {
    const p: N = positionLocal;
    m.positionNode = p.add(blown(p, attribute('aSway', 'float'), o.sway));
  }
  void max;
  if (!o.instanced) return m;
  placed(m);
  if (o.emberCracks) return m;
  const f = new THREE.MeshLambertNodeMaterial({ side: m.side }) as N; twins.set(m, f);
  f.colorNode = far.mul(attribute('iTint', 'vec3')); f.emissiveNode = m.emissiveNode;
  f.positionNode = m.positionNode; f.setupPosition = m.setupPosition; // the very same, so that the shadow map needs no shader of its own for it
  m.addEventListener('dispose', () => f.dispose());
  return m;
}
