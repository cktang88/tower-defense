// TSL material for one enemy type: per-vertex bone animation, per-instance transform/tumble/sink,
// hit rim kick, elite outline, faction rim and dissolve. Statuses are never drawn on the body: flames, ice spikes,
// drips and arcs are sprites (statusfx.ts).
import * as THREE from 'three/webgpu';
import {
  Fn, If, attribute, positionGeometry, vec2, fract, exp2, normalGeometry, normalLocal, vec3, vec4, float, sin, cos, abs, step, max, mix, smoothstep,
  clamp, floor, mx_noise_float, cross, dFdx, dFdy, normalView, normalViewGeometry, normalWorld, positionView, pow, dot, normalize, saturate, sign, color, uniform, mrt, output, renderGroup } from 'three/tsl';
import type { AnimSpec } from './spec';
import { ss } from '../fx/tslutil';

type N = any; // TSL node (typings are loose; keep the shader code readable)

export const rotX = (v: N, a: N): N => { const c = cos(a), s = sin(a); return vec3(v.x, v.y.mul(c).sub(v.z.mul(s)), v.y.mul(s).add(v.z.mul(c))); };
export const rotY = (v: N, a: N): N => { const c = cos(a), s = sin(a); return vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s))); };
export const rotZ = (v: N, a: N): N => { const c = cos(a), s = sin(a); return vec3(v.x.mul(c).sub(v.y.mul(s)), v.x.mul(s).add(v.y.mul(c)), v.z); };

/** shared horde clock (seconds; set by HordeRenderer.update) */
export const hordeTime = uniform(0).setGroup(renderGroup);
/** 0..1: blend of the faction rim toward a cool cyan-white edge (set per biome by HordeRenderer.setBiome) */
export const hordeRimCool = uniform(0.15);
/** distance value-lift (albedo-tinted, no fresnel so no shimmer): strongest on dark biomes */
export const hordeFill = uniform(0.08);
/** albedo value scale at game zoom: < 1 on bright (snow) ground so the crowd reads dark-on-light there */
export const hordeValue = uniform(1);
/** how far the crowd's own light is turned down under the hour's film (crowdlight.ts, exposeCrowd) */
export const crowdGain = uniform(1);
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
  // the low sun and blue sky (biomes.ts) light a foe twice as strongly as the old noon did, so the lift for dark hides is
  // smaller: from 0.5 up iron and hide come out as chalk whatever their paint, below 0.3 dark beasts sink into the road
  barrows: { rimCool: 0.1, fill: 0.4, value: 1.1, rimK: 1.2, rimSharp: 0.4, band: 0.12 },
  frost: { rimCool: 0.3, fill: 0.38, value: 1.12, rimK: 1.3, rimSharp: 0.4, band: 0.12 },
  inferno: { rimCool: 0.45, fill: 0.4, value: 1.1, rimK: 1.2, rimSharp: 0.4, band: 0.12 },
};
export function applyHordeBiome(biome: string): void {
  const v = HORDE_BIOME_VIEW[biome] ?? HORDE_BIOME_VIEW.barrows;
  hordeRimCool.value = v.rimCool; hordeFill.value = v.fill; hordeValue.value = v.value; hordeRimK.value = v.rimK;
  hordeRimSharp.value = v.rimSharp ?? 0; hordeRimWarm.value = v.rimWarm ?? 0; hordeBand.value = v.band ?? 1; hordeTopLift.value = v.topLift ?? 0;
}
/** The light edge that lifts a foe off the ground: plain daylight on its outline, most on the side turned to the sky. It adds
 *  light and no hue, so skins keep their colours. ndv: 1 facing the camera .. 0 on the outline; ny: the normal's height */
/** its colour: neutral, or the low sun's behind the scene (crowdlight.ts) */
export const crowdEdgeTint = uniform(new THREE.Color().setRGB(0.94, 0.97, 1));
export const crowdEdge = (ndv: N, ny: N): N => (crowdEdgeTint as N).mul(pow(saturate(float(1).sub(ndv)), 2.5)).mul(saturate(ny.mul(0.6).add(0.5))).mul(crowdGain as N).mul(0.42);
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
 *  iSt   = hit rim kick (0..1, capped on heavies), seed (0..1), elite strength, dissolve (0..1)
 *  iElite= elite rgb, unused
 *  iX    = attack weight (0..1, near the gate), alt-variant (0/1), affix bits, low-ground lift (0..1)
 */
export function makeTypeMaterial(o: TypeMaterialOpts): THREE.MeshStandardNodeMaterial {
  const S = o.spec;
  const H = o.height;
  const mat = new THREE.MeshStandardNodeMaterial({ side: THREE.FrontSide });
  const iPos = attribute('iPos', 'vec4') as N;
  const iMot = attribute('iMot', 'vec4') as N;
  const iSt = attribute('iSt', 'vec4') as N;
  const iElite = attribute('iElite', 'vec4') as N;
  const iX = attribute('iX', 'vec4') as N;
  const vflag = attribute('variant', 'float') as N;
  const bone = attribute('bone', 'float') as N;
  const pivot0 = attribute('pivot', 'vec3') as N;
  const vcol = attribute('color', 'vec3') as N;
  const vmat = attribute('mat', 'vec3') as N;
  const T = hordeTime as N;

  const seed = iSt.y;
  const kitId = kitOf(S, seed); // gear kit (see ModelBuilder kit variants)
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

  hordeFragment(mat, { S, H, T, iSt, iElite, iX, vcol, vmat, seed, alt, molten });
  return mat;
}


/** Attribute nodes the shared horde fragment reads (procedural and skinned materials alike). */
export interface HordeFragCtx { S: AnimSpec; H: number; T: N; iSt: N; iElite: N; iX: N; vcol: N; vmat: N; seed: N; alt: N; molten: N; /** textured close-up model: edges from the smooth surface normal, neutral edge light */ closeUp?: boolean; /** world height, to know how large it stands on screen */ tall?: number }

/** Goblins are born in three skins (painted olive, grey-green, ochre): a factor per individual, only where the paint is olive, so
 *  blades, bone, leather and rags keep theirs. Paint, not a state: it never changes in a foe's life. */
export function goblinSkin(col: N, seed: N): N {
  const olive = smoothstep(1.8, 2.8, col.g.div(max(col.b, 0.002))).mul(smoothstep(0.6, 0.8, col.g.div(max(col.r, 0.002))));
  const i = floor(fract(seed.mul(41.3)).mul(3));
  const f = mix(mix(vec3(1, 1, 1), vec3(0.78, 0.92, 1.45), step(0.5, i)), vec3(1.22, 0.9, 0.86), step(1.5, i));
  return col.mul(mix(vec3(1, 1, 1), f, olive));
}
/** which gear an individual carries: a kit number. Four in equal parts, or the kind's own shares (spec.kits, rising to 1) */
export function kitOf(S: AnimSpec, seed: N): N {
  const u = fract(seed.mul(7.31));
  return S.kits ? S.kits.slice(0, -1).reduce((k: N, cut) => k.add(step(cut, u)), float(0)) : floor(u.mul(4));
}
/** Red rags in four dyes, one per individual. */
export function ragDye(col: N, vcol: N, vmat: N, seed: N): N {
  const rag = step(0.84, vmat.x).mul(step(vcol.g.mul(3.0), vcol.r)).mul(float(1).sub(step(0.5, vmat.z))), i = floor(fract(seed.mul(3.17)).mul(4));
  const f = mix(mix(vec3(1, 1, 1), vec3(0.95, 3.2, 1.6), step(0.5, i)), mix(vec3(0.55, 0.6, 1.6), vec3(0.6, 2.2, 2.8), step(2.5, i)), step(1.5, i));
  return col.mul(mix(vec3(1, 1, 1), f, rag));
}

/** Weather, as on the paintings (tools/keyart/lib.py, monster_mat): dirt in blotches and specks, mud to the knees, quieter skin,
 *  wine-red cloth, skin and iron that shine in patches. Worked out from the body's own coordinates: no texture, no second draw.
 *  Only on detailed bodies (over 60 px tall): it comes in from there and is full at 110 px, so a full battle does not pay for it. */
function weather(col: N, vcol: N, vmat: N, seed: N, H: number, closeUp: boolean, tall: number): { col: N; rough: N; normal: N | null } {
  const q = (positionGeometry as N).div(H).add(vec3(seed.mul(9), seed, 0)), size = float(tall * 100).div((positionView as N).z.negate().max(0.1)); // metres per 100 m of distance: 4 are 63 px of 1080 (levels.ts)
  const near = closeUp ? float(1) : smoothstep(4, 7, size), close = closeUp ? float(1) : smoothstep(5, 9, size);
  const blot = mx_noise_float(q.mul(5)).add(mx_noise_float(q.mul(13)).mul(0.5)).mul(0.5).add(0.5).toVar() as N, spot = mx_noise_float(q.mul(34)).mul(0.5).add(0.5).toVar() as N;
  const plain = float(1).sub(step(0.5, vmat.z)), metal = step(0.3, vmat.y), rag = step(0.8, vmat.x).mul(step(vcol.g.mul(3), vcol.r)), skin = float(1).sub(metal).mul(float(1).sub(rag));
  const lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  let c: N = mix(col, vec3(lum), skin.mul(closeUp ? 0.3 : 0.08)); // the close-up's skin was painted for a duller lamp
  // the crowd's limbs are painted dark so that heads stand out from afar; near the lens they come back up to the paintings' skin
  if (!closeUp) c = c.mul(mix(float(1), pow(float(0.2).div(max(lum, 0.02)), 0.5).clamp(1, 1.9), skin.mul(step(vcol.r.mul(1.05), vcol.g)).mul(close)));
  c = mix(c, vec3(2.5, 0.42, 0.6).mul(lum), rag.mul(0.8));
  c = c.mul(mix(vec3(0.58, 0.54, 0.43), vec3(1.12, 1.06, 0.92), smoothstep(0.34, 0.62, blot)));
  const speck = smoothstep(0.56, 0.72, spot).toVar() as N;
  c = mix(c, vec3(0.03, 0.022, 0.013), speck.mul(0.45));
  const mud = ss(0.36, 0.06, (positionGeometry as N).y.div(H).add(blot.sub(0.5).mul(0.35)));
  c = mix(c, vec3(0.034, 0.025, 0.016), mud.mul(0.8));
  const k = near.mul(plain), sheen = smoothstep(0.45, 0.7, blot).mul(float(1).sub(mud)); // damp where the dirt is not
  const rough = vmat.x.sub(sheen.mul(mix(float(0.2), float(0.08), metal)).mul(float(1).sub(rag))).add(speck.add(mud).mul(0.25)).clamp(0.28, 1);
  if (closeUp) return { col: mix(col, c, k), rough: mix(vmat.x, rough, k), normal: null }; // it has a normal map
  // grain: the slope of one noise, read from the neighbouring pixels; on dull skin, bone and cloth only, a shine would show the pixels
  const h = mx_noise_float(q.mul(70)).mul(0.6).add(spot).mul(H * 0.0035).mul(close).mul(smoothstep(0.45, 0.62, vmat.x)).mul(float(1).sub(metal)).toVar() as N, n0 = normalViewGeometry as N, dx = dFdx(positionView as N), dy = dFdy(positionView as N);
  const x3 = cross as N, r1 = x3(dy, n0), r2 = x3(n0, dx), det = (dot as N)(dx, r1), grad = r1.mul(dFdx(h)).add(r2.mul(dFdy(h))).mul(sign(det));
  return { col: mix(col, c, k), rough: mix(vmat.x, rough, k), normal: normalize(n0.mul(abs(det)).sub(grad)) };
}

/** Shared horde surface: value/hue jitter, cloth palette, status tints, faction rim, fill, glow (MRT split), dissolve. */
export function hordeFragment(mat: THREE.MeshStandardNodeMaterial, c: HordeFragCtx): void {
  const { S, H, T, iSt, iElite, iX, vcol, vmat, seed, alt, molten } = c;
  // ---- fragment
  const lp = positionGeometry as N;
  const dissolve = iSt.w;
  // statuses are never painted on the body: statusfx.ts and render/elements carry them as sprites and meshes
  const ao = mix(float(0.62), float(1.0), smoothstep(0.0, H * 0.45, lp.y));
  let col: N = vcol.mul(c.closeUp ? 1 : S.tone ?? 1).mul(ao).mul(float(0.88).add(fract(seed.mul(17.3)).mul(0.24)));
  // per-instance hue drift (skin, leather) and a cloth palette swap for the red team rags
  const hj = fract(seed.mul(5.7)).sub(0.5).mul(0.2);
  col = mix(col, mix(col.zxy, col.yzx, step(0, hj)), abs(hj));
  col = ragDye(col, vcol, vmat, seed);
  if (S.skins) col = goblinSkin(col, seed);
  if (S.scarf !== undefined && !c.closeUp) col = mix(col, vec3(4.2, 0.62, 0.95).mul(dot(col, vec3(0.2126, 0.7152, 0.0722))), step(0.9, vmat.x).mul(step(abs(kitOf(S, seed).sub(S.scarf)), 0.5)).mul(float(1).sub(step(0.5, vmat.z))));
  const skinMask = step(vmat.x, 0.66).mul(step(vmat.y, 0.3)).mul(float(1).sub(step(0.5, vmat.z))); // hide/skin only (cloth is rough, armour metallic)
  if (S.cracks) col = mix(col, col.mul(vec3(0.3, 0.26, 0.34)), alt.mul(skinMask)); // ash-black hide
  const worn = S.weather ? weather(col, vcol, vmat, seed, H, !!c.closeUp, c.tall ?? H) : null;
  if (worn) { col = worn.col; if (worn.normal) mat.normalNode = worn.normal; }
  mat.roughnessNode = worn ? worn.rough : S.dim && !c.closeUp ? max(vmat.x, 0.68) : vmat.x;
  mat.metalnessNode = vmat.y.mul(0.65);

  const V = normalize(positionView.negate());
  // abs, not a clamp at 0: on the crowd meshes many facing triangles carry normals that point away, and clamped they were
  // all "edge", so whole plates of the warlord and juggernaut wore the full rim light and looked like plaster
  const ndv = saturate(abs(dot(c.closeUp || worn ? normalViewGeometry : normalView, V))); // bumps must not each catch their own rim
  const fres = pow(float(1).sub(ndv), 4);
  const eliteK = iSt.z.mul(float(0.8).add(sin(T.mul(3.0).add(seed.mul(6))).mul(0.2)));
  const nd = mx_noise_float(lp.mul(6.0 / Math.max(1, H * 0.5)).add(seed.mul(17))).mul(0.5).add(0.5);
  const thr = dissolve.mul(1.15);
  const edge = smoothstep(thr.add(0.09), thr, nd).mul(step(0.001, dissolve));
  // glowing cracks: molten affix on anything, alt look on the act-3 warlord
  const crackOn = (S.cracks ? max(molten, alt) : molten).mul(skinMask);
  const cn = abs(mx_noise_float(lp.mul(3.2 / Math.max(0.5, H * 0.32)).add(seed.mul(5))));
  const crack = smoothstep(S.cracks ? 0.04 : 0.075, 0.01, cn).mul(crackOn).mul(float(0.7).add(sin(T.mul(4).add(lp.y.mul(3))).mul(0.3)));

  // value separation: a darker silhouette band just inside a bright faction rim (reads on any ground)
  const band = smoothstep(0.35, 0.75, float(1).sub(ndv)).mul(float(1).sub(step(0.5, vmat.z))).mul(mix(float(0.3), float(1.0), smoothstep(14, 60, (positionView as N).z.negate())));
  // readability aids ramp up with camera distance: subtle in close-ups, strong at game zoom
  const far = smoothstep(14, 60, (positionView as N).z.negate());
  // the lift is for dark hides and iron; pale things (bone, cloth, light skin) are bright enough and would go chalky
  const dark = float(1).sub(ss(0.2, 0.6, dot(col, vec3(0.2126, 0.7152, 0.0722)))).mul(0.85).add(0.15).toVar();
  // snow: darken the crowd, but let top-facing surfaces keep part of the type's colour (shoulders, heads, backs)
  const keepTop = S.ghost ? float(0) : saturate((normalWorld as N).y).mul(hordeTopLift as N); // the pale ghost keeps the dark read everywhere
  col = col.mul(mix(float(1), mix(mix(float(1), hordeValue as N, dark), float(1), keepTop), far.mul(float(1).sub(step(0.5, vmat.z)))));
  if (S.ghost) col = col.mul(mix(float(1), float(0.3), saturate(float(1).sub(hordeValue as N)).mul(far))); // icy-pale on white: go darker still
  mat.colorNode = vec4(col.mul(float(1).sub(band.mul(0.45).mul(hordeBand as N))).mul(float(1).sub(crack.mul(0.6))), 1);
  if (S.ghost) mat.colorNode = vec4(col.mul(mix(float(0.35), float(1), smoothstep(0.45, 0.9, float(1).sub(ndv)))), 1); // cold and dark within, only its edge catches light
  const rim = pow(float(1).sub(ndv), float(3).add((hordeRimSharp as N).mul(far))).mul(mix(float(0.35), float(1.0), far));

  const off = (bit: number): N => float(1).sub(floor((hordeDbg as N).div(bit)).mod(2));
  // Two emissive budgets. `light` is fake lighting (faction rim, fill lift, hit flash, warm under-light): it
  // brightens the lit colour but must NOT feed the bloom/glow MRT. A huge body (the warlord) covers so many
  // pixels that bloom on its fill/rim washed it pale and ghostly. `glow` is real self-illumination
  // (gems, fire, cracks, elite aura, status glints, dissolve edge) and is the only part written to the
  // post stack's emissive target.
  let glow: N = vcol.mul(vmat.z).mul(off(64));
  // a hit never lights or tints the skin: under steady fire it stayed white. Sparks, the flinch and the squash show it
  let light: N = vec3(0);
  const rimCol = mix(S.warmRim ? color(S.rim) : mix(color(S.rim), vec3(0.75, 0.95, 1.25), hordeRimCool as N), vec3(1.15, 0.62, 0.26), hordeRimWarm as N);
  if (c.closeUp) light = light.add(vec3(0.8, 0.86, 0.95).mul(pow(float(1).sub(ndv), 3)).mul(hordeCloseRim as N).mul(smoothstep(-0.3, 0.05, dot(normalViewGeometry, V))).add(col.mul(0.05)).mul(off(1)));
  else {
    const edges = rimCol.mul(rim.mul(S.rimK * 0.8)).mul(mix(float(1), hordeRimK as N, far)).mul(off(1)).add(crowdEdge(ndv, (normalWorld as N).y).mul(far).mul(S.ghost ? 0.4 : 1));
    // thin limbs are all edge: most of this light deepens the paint's own colour, or skin and iron alike fade to chalk;
    // big tilted plates (dim) even more so: black iron must stay a dark mass among pale skeletons
    light = light.add(S.ghost ? edges : edges.mul(S.dim ? 0.05 : 0.22).add(col.mul(edges.g).mul(1.6)));
  }
  if (S.ghost) light = light.mul(c.closeUp ? 0.3 : 0.4).add(vec3(0.3, 0.62, 0.95).mul(pow(float(1).sub(ndv), 3)).mul(c.closeUp ? 0.25 : 1.2));
  // flat value lift at game zoom: separates units from dark ground without edge sparkle
  // (low ground takes the same lift up close; the two are never added, or road crowds bleach white under ACES)
  if (!S.ghost) light = light.add(col.mul(dark).mul(crowdGain as N).mul((hordeFill as N).mul(max(far, iX.w.mul(0.9))).add(iX.w.mul(0.05))).mul(off(8)));
  if (S.ghost) light = light.mul(mix(float(1), float(0.35), saturate(float(1).sub(hordeValue as N)).mul(far))); // the cold rim/fill lift paled the ghost on snow
  if (S.cracks) {
    // warlord: warm under-light (hellfire from below) + warm rim in every biome
    const under = saturate((normalGeometry as N).y.negate().mul(0.9).add(0.02)); // only faces turned down: a constant term browned the dark plate
    light = light.add(vec3(0.55, 0.2, 0.05).mul(under).mul(c.closeUp ? 0.08 : 0.35).mul(off(2)));
    light = light.add(vec3(1.0, 0.42, 0.12).mul(pow(float(1).sub(ndv), float(3.5).add((hordeRimSharp as N).mul(far))).mul(c.closeUp ? 0.1 : 0.25)).mul(mix(float(1), hordeRimK as N, far)).mul(off(2)));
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
    mat.depthWrite = !!c.closeUp; // one ghost alone in the portrait: its own cloth and bone must hide each other
    // on snow the see-through hem shows white ground: thicken the shroud there so the dark read holds
    const solid = saturate(float(1).sub(hordeValue as N)).mul(far), hem = smoothstep(0.0, H * 0.55, lp.y), within = c.closeUp ? float(1) : smoothstep(0.3, 0.85, float(1).sub(ndv));
    mat.opacityNode = mix(mix(float(0.3), float(0.97), solid), mix(mix(float(0.7), float(1), within), float(1), solid), hem).mul(float(1).sub(dissolve));
  }
}
