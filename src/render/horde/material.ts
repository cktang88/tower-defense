// TSL material for one enemy type: per-vertex bone animation, per-instance transform/tumble/sink,
// localized status surfaces (hit rim kick, char and rime creeping up from the feet, poison patches, shock
// crackle), elite outline, faction rim and dissolve. The flames, drips, arcs and sigils are sprites (statusfx.ts).
import * as THREE from 'three/webgpu';
import {
  Fn, If, attribute, positionGeometry, vec2, fract, exp2, normalGeometry, normalLocal, vec3, vec4, float, sin, cos, abs, step, max, mix, smoothstep,
  clamp, floor, mx_noise_float, normalView, normalViewGeometry, normalWorld, positionView, pow, dot, normalize, saturate, sign, color, uniform, mrt, output,
} from 'three/tsl';
import type { AnimSpec } from './spec';
import { ss } from '../fx/tslutil';

type N = any; // TSL node (typings are loose; keep the shader code readable)

export const rotX = (v: N, a: N): N => { const c = cos(a), s = sin(a); return vec3(v.x, v.y.mul(c).sub(v.z.mul(s)), v.y.mul(s).add(v.z.mul(c))); };
export const rotY = (v: N, a: N): N => { const c = cos(a), s = sin(a); return vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s))); };
export const rotZ = (v: N, a: N): N => { const c = cos(a), s = sin(a); return vec3(v.x.mul(c).sub(v.y.mul(s)), v.x.mul(s).add(v.y.mul(c)), v.z); };

/** shared horde clock (seconds; set by HordeRenderer.update) */
export const hordeTime = uniform(0);
/** 0..1: blend of the faction rim toward a cool cyan-white edge (set per biome by HordeRenderer.setBiome) */
export const hordeRimCool = uniform(0.15);
/** distance value-lift (albedo-tinted, no fresnel so no shimmer): strongest on dark biomes */
export const hordeFill = uniform(0.08);
/** albedo value scale at game zoom: < 1 on bright (snow) ground so the crowd reads dark-on-light there */
export const hordeValue = uniform(1);
/** faction-rim strength scale per biome (a bright rim on snow fights the dark-on-light read) */
export const hordeRimK = uniform(1);
/** extra fresnel exponent at game zoom: a thin rim line instead of a broad glow (snow wants an edge, not a wash) */
export const hordeRimSharp = uniform(0);
/** 0..1: blend of the faction rim toward a warm amber edge */
export const hordeRimWarm = uniform(0);
/** strength of the dark silhouette band inside the rim (helps on light ground, hurts on dark) */
export const hordeBand = uniform(1);
/** 0..1: how much of the type's own colour top-facing surfaces keep where hordeValue darkens the crowd (snow) */
export const hordeTopLift = uniform(0);
/** per-biome readability settings, applied by HordeRenderer.setBiome (and the lightrender biome scenes) */
export const HORDE_BIOME_VIEW: Record<string, { rimCool: number; fill: number; value: number; rimK: number; rimSharp?: number; rimWarm?: number; band?: number; topLift?: number }> = {
  barrows: { rimCool: 0.1, fill: 0.7, value: 1.3, rimK: 1, band: 0.3 },
  // snow: dark mid-values, and a thin warm rim to cut each silhouette off the white ground
  frost: { rimCool: 0.0, fill: 0.0, value: 0.2, rimK: 0.12, rimSharp: 7, rimWarm: 0.0, topLift: 0.5 },
  inferno: { rimCool: 0.45, fill: 0.42, value: 1, rimK: 1 },
};
export function applyHordeBiome(biome: string): void {
  const v = HORDE_BIOME_VIEW[biome] ?? HORDE_BIOME_VIEW.barrows;
  hordeRimCool.value = v.rimCool; hordeFill.value = v.fill; hordeValue.value = v.value; hordeRimK.value = v.rimK;
  hordeRimSharp.value = v.rimSharp ?? 0; hordeRimWarm.value = v.rimWarm ?? 0; hordeBand.value = v.band ?? 1; hordeTopLift.value = v.topLift ?? 0;
}
/** close-up models: strength of their neutral edge light (the crowd's coloured faction rim reads as fringes up close) */
export const hordeCloseRim = uniform(0.09);
/** debug: global emissive multiplier for the horde (HordeRenderer.debugEmissive) */
export const hordeEmisK = uniform(1);
/** debug: bitmask of emissive terms to switch off (see makeTypeMaterial) */
export const hordeDbg = uniform(0);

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
 *  iSt   = hit rim kick (0..1, capped on heavies), frozen (0/1), char height (0..1) + 2 while burning, dissolve (0..1)
 *  iTint = rime height (0..1), poison (0..1), seed (0..1), elite strength
 *  iElite= elite rgb, shock (0..1)
 *  iX    = attack weight (0..1, near the gate), alt-variant (0/1), affix bits, low-ground lift (0..1)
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
  const iX = attribute('iX', 'vec4') as N;
  const vflag = attribute('variant', 'float') as N;
  const bone = attribute('bone', 'float') as N;
  const pivot0 = attribute('pivot', 'vec3') as N;
  const vcol = attribute('color', 'vec3') as N;
  const vmat = attribute('mat', 'vec3') as N;
  const T = hordeTime as N;

  const seed = iTint.z;
  const kitId = floor(fract(seed.mul(7.31)).mul(4)); // gear kit (see ModelBuilder kit variants)
  const atkW = iX.x, alt = iX.y, aff = iX.z;
  const molten = floor(aff.div(128)).mod(2);
  const flinch = iSt.x.mul(iSt.x).mul(float(1).sub(iSt.w)); // hit flash doubles as flinch impulse
  let ph: N = o.preview ? T.mul(4.2) : iMot.z;
  let clk: N = o.preview ? T : iMot.w;
  if (S.jerky > 0) { ph = floor(ph.mul(S.jerky)).div(S.jerky); clk = floor(clk.mul(10)).div(10); }

  const w = (k: number): N => float(1).sub(step(0.5, abs(bone.sub(k))));

  mat.positionNode = Fn(() => {
    let p0 = positionGeometry as N;
    const n0 = normalGeometry as N;
    let pivot = pivot0;
    // readability: oversized heads (about the neck) and weapons (about the grip)
    if (S.headK !== 1) {
      const neckP = vec3(0, S.neck[0], S.neck[1]);
      const hk = float(1).add(w(1).add(w(9)).mul(S.headK - 1));
      p0 = p0.sub(neckP).mul(hk).add(neckP);
      pivot = pivot.sub(neckP).mul(hk).add(neckP);
    }
    if (S.weaponK !== 1) {
      const wk = float(1).add(w(7).mul(S.weaponK - 1));
      p0 = p0.sub(pivot).mul(wk).add(pivot);
    }
    // thicker weapons (shafts, hafts, blades) for readability: inflate along normals
    const fat = S.weaponFat ?? 0.006 * Math.max(1, H / 1.75);
    p0 = p0.add((n0 as N).mul(w(7).mul(fat)));
    const s = sin(ph), c = cos(ph);
    const clkS = clk.add(seed.mul(13.0));
    // gate assault cycle: wind-up (arm overhead, lean back), strike (snap down + lunge), recover
    const aT = fract(clkS.mul(S.atkHz));
    const aUp = smoothstep(0.0, 0.5, aT), aHit = smoothstep(0.5, 0.62, aT), aRec = smoothstep(0.68, 1.0, aT);
    const chop = mix(mix(float(0), float(-S.atk), aUp), float(-0.35), aHit).mul(float(1).sub(aRec)).mul(atkW);
    const lunge = aHit.mul(float(1).sub(aRec)).mul(atkW);
    const windBack = aUp.mul(float(1).sub(aHit)).mul(atkW);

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
    const armL = armBase.negate().mul(float(1).sub(atkW.mul(0.6))).add(chop.mul(0.35));
    const armR = (S.mode === 'float' ? sin(clkS.mul(1.3).add(1.0)).mul(S.arm) : armBase).mul(float(1).sub(atkW)).add(chop);
    const nod = sin(ph.mul(2)).mul(S.nod).sub(flinch.mul(0.45)).add(lunge.mul(0.15)).sub(windBack.mul(0.1));
    const look = sin(clkS.mul(0.37)).mul(sin(clkS.mul(0.23).add(1))).mul(S.look);
    const wpn = sin(clkS.mul(S.weaponHz)).mul(S.weapon).add(S.mode === 'quad' ? lunge.mul(-0.25) : chop.mul(0.25));
    const flap = S.wing > 0 ? sin(clkS.mul(S.wingHz)).mul(S.wing) : float(0);
    const tailSw = sin(clkS.mul(S.tailHz)).mul(S.tail);
    const tailFl = sin(clkS.mul(S.tailHz * 2.3).add(p0.y.mul(3))).mul(S.tail * 0.5).add(s.mul(S.tail * 0.6));
    const jaw = S.jaw > 0 ? max(sin(clkS.mul(1.7)), 0).mul(S.jaw).add(lunge.mul(S.jaw)) : float(0);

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
    lean = lean.add(lunge.mul(S.mode === 'quad' ? 0.06 : 0.32)).sub(windBack.mul(0.18)).sub(flinch.mul(0.38));
    twist = twist.add(windBack.mul(0.25)).sub(lunge.mul(0.2));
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
    p = vec3(p.x, p.y.add(bob.mul(float(1).sub(w12))), p.z.add(lunge.mul(H * 0.1)).sub(flinch.mul(H * 0.05)));
    // alternate-look parts: collapse the ones not shown (variant 1 = base only, 2 = alt only)
    // kit parts (variant >= 10): shown when this instance's kit bit (0..3, from its hash) is in (variant - 10)
    // banner parts (variant 30): carried by ~1 in 25 instances
    const isBanner = step(29.5, vflag);
    const bannerOn = step(fract(seed.mul(23.13)), 0.04);
    const isKit = step(9.5, vflag).mul(float(1).sub(isBanner));
    const kitOn = floor(vflag.sub(10).div(exp2(kitId))).mod(2);
    const isBase = step(0.5, vflag).mul(float(1).sub(step(1.5, vflag)));
    const isAlt = step(1.5, vflag).mul(float(1).sub(isKit));
    const vis = float(1).sub(isBase.mul(alt)).sub(isAlt.mul(float(1).sub(alt))).sub(isKit.mul(float(1).sub(kitOn))).sub(isBanner.mul(float(1).sub(bannerOn)));
    p = p.mul(vis);
    // proportion jitter (taller/stockier) so a crowd is not clones
    const pj = fract(seed.mul(13.7)).sub(0.5).mul(0.14);
    p = vec3(p.x.mul(float(1).sub(pj.mul(0.5))), p.y.mul(float(1).add(pj)), p.z.mul(float(1).sub(pj.mul(0.5))));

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

  hordeFragment(mat, { S, H, WH: H, T, iSt, iTint, iElite, iX, vcol, vmat, seed, alt, molten });
  return mat;
}


/** Attribute nodes the shared horde fragment reads (procedural and skinned materials alike). */
export interface HordeFragCtx { S: AnimSpec; H: number; /** world height at instance scale 1 (metres): status features keep a world size */ WH: number; T: N; iSt: N; iTint: N; iElite: N; iX: N; vcol: N; vmat: N; seed: N; alt: N; molten: N; /** textured close-up model: edges from the smooth surface normal, neutral edge light */ closeUp?: boolean }

/** Shared horde surface: value/hue jitter, cloth palette, status tints, faction rim, fill, glow (MRT split), dissolve. */
export function hordeFragment(mat: THREE.MeshStandardNodeMaterial, c: HordeFragCtx): void {
  const { S, H, WH, T, iSt, iTint, iElite, iX, vcol, vmat, seed, alt, molten } = c;
  // ---- fragment
  const lp = positionGeometry as N;
  const flash = iSt.x, frozen = iSt.y, dissolve = iSt.w;
  const burning = step(1.5, iSt.z), charL = iSt.z.sub(burning.mul(2));
  const rimeL = max(iTint.x, frozen), poison = iTint.y, shock = iElite.w;
  // status masks live in bind-pose space, in metres (so a 7.5 m warlord gets more patches, not bigger ones)
  const ao = mix(float(0.62), float(1.0), smoothstep(0.0, H * 0.45, lp.y));
  let col: N = vcol.mul(ao).mul(float(0.88).add(fract(seed.mul(17.3)).mul(0.24)));
  // per-instance hue drift (skin, leather) and a cloth palette swap for the red team rags
  const hj = fract(seed.mul(5.7)).sub(0.5).mul(0.2);
  col = mix(col, mix(col.zxy, col.yzx, step(0, hj)), abs(hj));
  const rag = step(0.84, vmat.x).mul(step(vcol.g.mul(3.0), vcol.r)).mul(float(1).sub(step(0.5, vmat.z)));
  const ci = floor(fract(seed.mul(3.17)).mul(4));
  const clothT = mix(mix(vec3(1, 1, 1), vec3(1.35, 6.5, 2.0), step(0.5, ci)), mix(vec3(0.55, 0.6, 1.6), vec3(0.75, 2.6, 3.2), step(2.5, ci)), step(1.5, ci));
  col = mix(col, col.mul(clothT), rag);
  // ---- status surfaces: local, physical marks instead of whole-body tints. Each one is branched off so the
  // untouched majority of the horde pays no noise for it; inputs are rebuilt per branch (a node first used
  // inside one If is declared in that branch's scope only; so no view-space nodes in here either: normalView or
  // positionView first built inside a branch would be undefined for the rest of the shader).
  const gated = (on: N, zero: N, f: () => N): N => Fn(() => { const o = zero.toVar(); If(on, () => { o.assign(f()); }); return o; })();
  const LPM = (): N => (positionGeometry as N).mul(WH / H);
  const HY = (): N => (positionGeometry as N).y.div(H);
  // char: soot creeps up from the feet with burn exposure, a ragged ember line at its front while burning
  const charFx = gated(charL.greaterThan(0.001), vec3(0), () => {
    const lpM = LPM();
    const nC = mx_noise_float(lpM.mul(1.7).add(seed.mul(31))).mul(0.5).add(0.5);
    const charFront = charL.mul(0.72);
    const charH = HY().add(nC.sub(0.5).mul(0.24));
    const m = ss(charFront.add(0.05), charFront.sub(0.05), charH);
    const line = saturate(float(1).sub(abs(charH.sub(charFront)).div(0.03))).mul(burning);
    const dots = ss(0.62, 0.8, mx_noise_float(lpM.mul(4.5).add(vec3(0, T.mul(0.7), seed.mul(9))))).mul(m).mul(burning);
    return vec3(m, line, dots);
  });
  const charM = charFx.x, emberLine = charFx.y, emberDots = charFx.z;
  col = mix(col, col.mul(vec3(0.13, 0.11, 0.1)).add(0.012), charM.mul(0.88));
  // rime: frost creeps up from the feet with chill stacks (all the way when frozen), crystalline and pale
  const rimeFx = gated(rimeL.greaterThan(0.001), vec3(0), () => {
    const lpM = LPM();
    const nR = mx_noise_float(lpM.mul(2.3).add(seed.mul(7))).mul(0.5).add(0.5);
    const rimeFront = rimeL.mul(0.5).add(frozen.mul(0.55)); // chill tops out at the waist; frozen is rimed head to toe
    const m = ss(rimeFront.add(0.05), rimeFront.sub(0.05), HY().add(nR.sub(0.5).mul(0.28)));
    const cr = mx_noise_float(lpM.mul(9.0)).mul(0.5).add(0.5);
    const gl = ss(0.78, 0.9, mx_noise_float(lpM.mul(13.0).add((normalGeometry as N).mul(2.5)).add(floor(T.mul(5)).mul(0.37)))).mul(m);
    return vec3(m, cr, gl);
  });
  const rimeM = rimeFx.x, crystal = rimeFx.y, glint = rimeFx.z;
  col = mix(col, vec3(0.72, 0.86, 0.98).mul(crystal.mul(0.4).add(0.68)), rimeM.mul(mix(float(0.4), float(0.9), crystal)));
  // poison: a few sickly, bubbling patches that spread with the dose
  const poisonFx = gated(poison.greaterThan(0.001), vec2(0), () => {
    const lpM = LPM();
    const nP = mx_noise_float(lpM.mul(1.15).add(seed.mul(13))).mul(0.5).add(0.5);
    const pThr = float(0.9).sub(poison.mul(0.24));
    const cl = ss(0.5, 0.72, mx_noise_float(lpM.mul(5.5).add(vec3(0, T.mul(-1.1), seed.mul(3)))));
    return vec2(ss(pThr, pThr.add(0.05), nP), cl);
  });
  const patch = poisonFx.x, cells = poisonFx.y;
  col = mix(col, vec3(0.16, 0.36, 0.04).mul(cells.mul(0.7).add(0.55)), patch.mul(0.85));
  // shock: thin crackle lines that jump across the body (re-rolled ~14x a second, flickering)
  const crackle = gated(shock.greaterThan(0.001), float(0), () => {
    const lpM = LPM();
    const tq = floor(T.mul(14).add(seed.mul(7)));
    const nS = mx_noise_float(lpM.mul(1.6).add(vec3(tq.mul(1.37), tq.mul(0.71), tq.mul(2.3))));
    const sparse = ss(0.05, 0.35, mx_noise_float(lpM.mul(0.55).add(tq.mul(0.53))));
    const gate = step(0.3, fract(sin(tq.mul(12.9898).add(seed.mul(78.2))).mul(43758.5)));
    return ss(float(0.06), float(0), abs(nS)).mul(sparse).mul(gate).mul(shock);
  });
  const skinMask = step(vmat.x, 0.66).mul(step(vmat.y, 0.3)).mul(float(1).sub(step(0.5, vmat.z))); // hide/skin only (cloth is rough, armour metallic)
  if (S.cracks) col = mix(col, col.mul(vec3(0.3, 0.26, 0.34)), alt.mul(skinMask)); // ash-black hide
  mat.roughnessNode = mix(mix(vmat.x, float(0.3), rimeM), float(0.95), charM.mul(0.7));
  mat.metalnessNode = vmat.y.mul(0.65).mul(float(1).sub(rimeM)).mul(float(1).sub(charM.mul(0.6)));

  const V = normalize(positionView.negate());
  const ndv = saturate(dot(c.closeUp ? normalViewGeometry : normalView, V)); // bumps must not each catch their own rim
  const fres = pow(float(1).sub(ndv), 4);
  const fireFlick = float(0.75).add(sin(T.mul(23).add(seed.mul(40))).mul(0.25));
  const eliteK = iTint.w.mul(float(0.8).add(sin(T.mul(3.0).add(seed.mul(6))).mul(0.2)));
  const nd = mx_noise_float(lp.mul(6.0 / Math.max(1, H * 0.5)).add(seed.mul(17))).mul(0.5).add(0.5);
  const thr = dissolve.mul(1.15);
  const edge = smoothstep(thr.add(0.09), thr, nd).mul(step(0.001, dissolve));
  // glowing cracks: molten affix on anything, alt look on the act-3 warlord
  const crackOn = (S.cracks ? max(molten, alt) : molten).mul(skinMask);
  const cn = abs(mx_noise_float(lp.mul(3.2 / Math.max(0.5, H * 0.32)).add(seed.mul(5))));
  const crack = smoothstep(S.cracks ? 0.04 : 0.075, 0.01, cn).mul(crackOn).mul(float(0.7).add(sin(T.mul(4).add(lp.y.mul(3))).mul(0.3))).mul(float(1).sub(frozen));

  // value separation: a darker silhouette band just inside a bright faction rim (reads on any ground)
  const band = smoothstep(0.35, 0.75, float(1).sub(ndv)).mul(float(1).sub(step(0.5, vmat.z))).mul(mix(float(0.3), float(1.0), smoothstep(14, 60, (positionView as N).z.negate())));
  // readability aids ramp up with camera distance: subtle in close-ups, strong at game zoom
  const far = smoothstep(14, 60, (positionView as N).z.negate());
  // snow: darken the crowd, but let top-facing surfaces keep part of the type's colour (shoulders, heads, backs)
  const keepTop = S.ghost ? float(0) : saturate((normalWorld as N).y).mul(hordeTopLift as N); // the pale ghost keeps the dark read everywhere
  col = col.mul(mix(float(1), mix(hordeValue as N, float(1), keepTop), far.mul(float(1).sub(step(0.5, vmat.z)))));
  if (S.ghost) col = col.mul(mix(float(1), float(0.3), saturate(float(1).sub(hordeValue as N)).mul(far))); // icy-pale on white: go darker still
  mat.colorNode = vec4(col.mul(float(1).sub(band.mul(0.45).mul(hordeBand as N))).mul(float(1).sub(crack.mul(0.6))), 1);
  const rim = pow(float(1).sub(ndv), float(3).add((hordeRimSharp as N).mul(far))).mul(mix(float(0.35), float(1.0), far));

  const off = (bit: number): N => float(1).sub(floor((hordeDbg as N).div(bit)).mod(2));
  // Two emissive budgets. `light` is fake lighting (faction rim, fill lift, hit flash, warm under-light): it
  // brightens the lit colour but must NOT feed the bloom/glow MRT. A huge body (the warlord) covers so many
  // pixels that bloom on its fill/rim washed it pale and ghostly. `glow` is real self-illumination
  // (gems, fire, cracks, elite aura, status glints, dissolve edge) and is the only part written to the
  // post stack's emissive target.
  let glow: N = vcol.mul(vmat.z).mul(float(1).sub(frozen.mul(0.6))).mul(off(64));
  // hit: a brief warm kick on the silhouette edge only (the impact spark is an FX burst), never an albedo wash
  let light: N = vec3(1.0, 0.86, 0.68).mul(pow(float(1).sub(ndv), 2).mul(1.3)).mul(flash).mul(off(32));
  // status glow: ember line and coals in the char, frost glints, poison bubbles, shock crackle
  glow = glow.add(vec3(2.4, 0.7, 0.1).mul(emberLine.mul(0.9).add(emberDots.mul(0.7))).mul(fireFlick).mul(off(16)));
  glow = glow.add(vec3(0.7, 0.95, 1.3).mul(glint.mul(1.6)).mul(off(512)));
  glow = glow.add(vec3(0.22, 0.6, 0.04).mul(patch.mul(cells.mul(0.45).add(0.1))).mul(off(512)));
  glow = glow.add(vec3(1.2, 1.6, 2.8).mul(crackle.mul(2.2)).mul(off(512)));
  const rimCol = mix(S.warmRim ? color(S.rim) : mix(color(S.rim), vec3(0.75, 0.95, 1.25), hordeRimCool as N), vec3(1.15, 0.62, 0.26), hordeRimWarm as N);
  if (c.closeUp) light = light.add(vec3(0.8, 0.86, 0.95).mul(pow(float(1).sub(ndv), 3)).mul(hordeCloseRim as N).add(col.mul(0.05)).mul(off(1)));
  else light = light.add(rimCol.mul(rim.mul(S.rimK * 0.8)).mul(mix(float(1), hordeRimK as N, far)).mul(off(1)));
  // flat value lift at game zoom: separates units from dark ground without edge sparkle
  light = light.add(col.mul((hordeFill as N).mul(far).add(iX.w.mul((hordeFill as N).mul(0.9).add(0.05)))).mul(off(8)));
  if (S.ghost) light = light.mul(mix(float(1), float(0.35), saturate(float(1).sub(hordeValue as N)).mul(far))); // the cold rim/fill lift paled the ghost on snow
  if (S.cracks) {
    // warlord: warm under-light (hellfire from below) + warm rim in every biome
    const under = saturate((normalGeometry as N).y.negate().mul(0.9).add(0.02)); // only faces turned down: a constant term browned the dark plate
    light = light.add(vec3(0.55, 0.2, 0.05).mul(under).mul(0.35).mul(off(2)));
    light = light.add(vec3(1.0, 0.42, 0.12).mul(pow(float(1).sub(ndv), 3.5).mul(0.55)).mul(mix(float(1), hordeRimK as N, far)).mul(off(2)));
  }
  // hairline cool edge: keeps red units off red ground (scaled down with the rim on snow)
  light = light.add(vec3(0.55, 0.7, 0.85).mul(pow(float(1).sub(ndv), 7).mul(0.15).mul(far)).mul(mix(float(1), hordeRimK as N, far)).mul(off(4)));
  // elite: a thin outline in the affix colour (the ground ring carries the rest), not a body glow
  glow = glow.add(iElite.xyz.mul(pow(float(1).sub(ndv), 6).mul(S.cracks ? 0.5 : 1.5)).mul(eliteK).mul(off(128)));
  glow = glow.add(vec3(2.2, 0.5, 0.06).mul(crack).mul(mix(float(1), float(0.45), far)).mul(off(256)));
  glow = glow.add(vec3(3.0, 1.0, 0.25).mul(edge).mul(off(1024)));
  glow = glow.mul(hordeEmisK as N);
  mat.emissiveNode = light.mul(hordeEmisK as N).add(glow);
  // only inside a pass with MRT (post stack): a plain render target must not get a material-only MRT
  const glowMRT = mrt({ output, emissive: glow });
  const setup = mat.setup.bind(mat);
  mat.setup = (builder: N) => { mat.mrtNode = builder.renderer?.getMRT?.() ? glowMRT : null; return setup(builder); };
  mat.maskNode = nd.greaterThan(thr);

  if (S.ghost) {
    mat.transparent = true;
    mat.depthWrite = false;
    // on snow the see-through hem shows white ground: thicken the shroud there so the dark read holds
    const lo = mix(float(0.25), float(0.97), saturate(float(1).sub(hordeValue as N)).mul(far));
    mat.opacityNode = mix(lo, mix(float(0.92), float(1), saturate(float(1).sub(hordeValue as N)).mul(far)), smoothstep(0.0, H * 0.55, lp.y)).mul(float(1).sub(dissolve));
  }
}
