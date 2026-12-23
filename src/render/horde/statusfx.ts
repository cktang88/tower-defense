// Status VFX attached to horde units: flame tongues, embers and smoke (burn), frost breath and glints (chill),
// lightning arcs and sparks (shock), drips, bubbles and vapour (poison), orbiting debris and a swirl (gravity),
// ground sigils (vulnerable, enraged), blood drips (bleed), a hex mark over the head (curse). One instanced draw; every sprite's motion is a closed-form function of
// the horde clock, so the CPU only re-writes anchors each frame.
//
// Nothing is painted on the body itself (user rule): these sprites carry every status alone, so each has a cue
// that is at least a few pixels wide at the gameplay camera (`mn` in emit).
//
// Level of detail: the FULL_UNITS units that are biggest on screen get the full set, with the sprite count
// scaled by the unit's height (a warlord gets more flame points, not bigger ones). Every other unit with a
// status gets one or two cue sprites while the budget lasts, biggest on screen first come first served.
import { hypot } from '../fx/hypot';
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { noise } from '../fx/noise';
import { MAX_ENEMIES, type HordeView } from '../../sim/types';
import { InstPool } from './pool';
import { crowd } from './crowd';
import { hordeTime } from './material';
import { flameColour, flameHeat, flipOn } from '../fx/flame';
import { ss, addGain, pane, rim, PAD } from '../fx/tslutil';
import { puffTexture } from '../fx/puffs';
import { BOIL, BoilPool } from '../fx/boil';
import { Cover, seen } from '../fx/view';
import { CALM, might, mightOf, wildly } from '../fx/might';
import { crowdSun } from './crowdlight';

type N = any;
// TSL typings are loose for this many mixed swizzles: use the untyped namespace
const {
  Fn, If, attribute, positionGeometry, cameraPosition, cameraWorldMatrix, uv, vec2, vec3, vec4, float, sin, cos, fract, floor, abs, max, pow, exp,
  length, atan, normalize, cross, mix, step, min, texture, dot, clamp,
} = TSL as N;

export const SFX = { FLAME: 0, EMBER: 1, SMOKE: 2, BREATH: 3, GLINT: 4, DRIP: 5, VAPOUR: 6, ARC: 8, SPARK: 9, DEBRIS: 10, SWIRL: 11, SIGIL: 12, BLOOD: 13, HEX: 14, SPLAT: 15, CRYSTAL: 16, SHEET: 17, TONGUE: 18, BEAM: 19, BUBBLE: 20, PULL: 21 } as const;

/** units that get the full effect set (biggest on screen first) */
export const FULL_UNITS = 40;
/** units beyond the full set that still get one cue sprite per status */
export const CUE_UNITS = 640;
/** hard cap on status sprites per frame */
export const SPRITE_CAP = 3072;
const WIDE = new Set<number>([SFX.FLAME, SFX.SHEET, SFX.VAPOUR, SFX.BREATH, SFX.SPLAT, SFX.SWIRL, SFX.ARC]);
/** bubbles swelling out of poisoned bodies */
export const BUBBLE_CAP = 320;

const hash2 = (a: number, b: number): number => {
  let x = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35);
  x ^= x >>> 15; x = Math.imul(x, 0x2c1b3c6d); x ^= x >>> 12;
  return (x >>> 0) / 4294967296;
};

export function statusFxMaterial(clock: N = hordeTime): THREE.NodeMaterial {
  const iPos = attribute('iPos', 'vec4') as N, iSz = attribute('iSz', 'vec4') as N, iDir = attribute('iDir', 'vec4') as N;
  const T = clock;
  const m = new THREE.NodeMaterial();
  m.transparent = true; m.depthWrite = false; m.side = THREE.DoubleSide; m.forceSinglePass = true;
  // premultiplied "over": alpha 0 adds (fire, sparks, glints), alpha > 0 covers (smoke, drips, debris)
  m.blending = THREE.CustomBlending;
  m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor;
  m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  const kind = iSz.z, seed = iPos.w, w = iSz.x, h = iSz.y, P = iPos.xyz as N, D = iDir.xyz as N, prm = iDir.w;
  const isKf = (k: number): N => step(abs(kind.sub(k)), 0.5);
  const isK = (...ks: number[]): N => ks.map(isKf).reduce((x: N, y: N) => x.add(y)).greaterThan(0.5);
  const phase = (rate: number, mul: number): N => fract(T.mul(rate).add(seed.mul(mul)));

  m.positionNode = Fn(() => {
    // shared terms as vars: a node first used inside one If would be declared in that branch's scope only
    const c: N = (positionGeometry as N).xy.mul(PAD).toVar();
    const toCam: N = normalize((cameraPosition as N).sub(P)).toVar();
    const R: N = normalize(cross(vec3(0, 1, 0) as N, toCam)).toVar();
    const U: N = cross(toCam, R).toVar();
    const UP = vec3(0, 1, 0);
    const out = vec3(0, -9999, 0).toVar();
    // spherical billboard of size s about a centre
    const bb = (ctr: N, s: N): N => ctr.add(R.mul(c.x.mul(s))).add(U.mul(c.y.mul(s)));
    If(isK(SFX.FLAME), () => {
      const y = c.y.add(0.5);
      const flick = float(0.85).add(sin(T.mul(9).add(seed.mul(40))).mul(0.2)).add(sin(T.mul(23).add(seed.mul(13))).mul(0.08));
      const sway = sin(T.mul(4).add(seed.mul(9))).mul(0.14).mul(y.mul(y));
      out.assign(P.add(R.mul(c.x.add(sway).mul(w))).add(UP.mul(y.mul(h).mul(flick))));
    });
    // a bubble that swells, bursts and comes back: w its radius, h bursts a second, D the way it goes meanwhile (fx/boil.ts, but flat)
    If(isK(SFX.BUBBLE), () => {
      const ph = fract(T.mul(h).add(seed.mul(7.31))), grow = pow(ss(0, 0.7, ph), 0.75), burst = ss(0.7, 0.86, ph);
      out.assign(bb(P.add(D.mul(ph)), w.mul(2.1).mul(grow).mul(burst.mul(0.8).add(1)).mul(step(ph, 0.86))));
    });
    // rooted on the ground, leaning towards screen-up: from above they keep their height
    If(isK(SFX.SHEET, SFX.TONGUE, SFX.BEAM), () => {
      const up = normalize(vec3(0, 0.75, 0).add(cameraWorldMatrix.mul(vec4(0, 1, 0, 0)).xyz)), y = c.y.add(0.5), sway = sin(T.mul(2.1).add(seed.mul(30))).mul(0.1).mul(y.mul(y)).mul(isK(SFX.BEAM).select(0, 1));
      out.assign(P.add(cameraWorldMatrix.mul(vec4(1, 0, 0, 0)).xyz.mul(c.x.add(sway).mul(w))).add(up.mul(y.mul(h))));
    });
    If(isK(SFX.EMBER), () => {
      const ph = phase(0.6, 3.7);
      const ctr = P.add(vec3(sin(seed.mul(50).add(T.mul(1.7))).mul(0.25).mul(h), ph.mul(h), cos(seed.mul(31).add(T.mul(1.3))).mul(0.25).mul(h)));
      out.assign(bb(ctr, w));
    });
    If(isK(SFX.SMOKE, SFX.VAPOUR), () => {
      const ph = phase(0.28, 2.1);
      const ctr = P.add(vec3(sin(seed.mul(20).add(ph.mul(3))).mul(0.25).mul(h), ph.mul(h), cos(seed.mul(17).add(ph.mul(2))).mul(0.2).mul(h))).add(D.mul(ph)); // left behind by whoever walks
      out.assign(bb(ctr, w.mul(ph.mul(1.2).add(0.5))));
    });
    If(isK(SFX.BREATH), () => {
      const ph = phase(0.5, 1.3);
      out.assign(bb(P.add(D.mul(ph.mul(h))).add(vec3(0, ph.mul(h).mul(0.25), 0)), w.mul(ph.mul(1.3).add(0.35))));
    });
    If(isK(SFX.GLINT, SFX.HEX), () => { out.assign(bb(P.add(toCam.mul(w.mul(0.3))), w)); });
    If(isK(SFX.DRIP, SFX.BLOOD), () => {
      const ph = phase(0.7, 2.9);
      const fall = max(ph.sub(0.3), 0).div(0.7);
      const ctr = P.sub(vec3(0, fall.mul(fall).mul(h), 0));
      out.assign(ctr.add(R.mul(c.x.mul(w).mul(0.55))).add(UP.mul(c.y.mul(w).mul(fall.mul(1.6).add(1)))));
    });
    If(isK(SFX.ARC, SFX.PULL), () => {
      const along = D.sub(P);
      const side = normalize(cross(along, toCam));
      out.assign(P.add(along.mul(c.y.add(0.5))).add(side.mul(c.x.mul(w))));
    });
    If(isK(SFX.CRYSTAL), () => {
      // rooted at P, growing along D (length h, width w)
      const side = normalize(cross(D, toCam));
      out.assign(P.add(D.mul(c.y.add(0.5).mul(h))).add(side.mul(c.x.mul(w))));
    });
    If(isK(SFX.SPARK), () => {
      const ph = phase(2.3, 5.1);
      out.assign(bb(P.add(D.mul(ph.mul(h))).sub(vec3(0, ph.mul(ph).mul(h).mul(0.5), 0)), w.mul(float(1).sub(ph.mul(0.7)))));
    });
    If(isK(SFX.DEBRIS), () => {
      const a = T.mul(prm).add(seed.mul(6.283));
      const ctr = P.add(vec3(cos(a).mul(D.x), sin(T.mul(1.7).add(seed.mul(11))).mul(D.y), sin(a).mul(D.x)));
      out.assign(bb(ctr, w));
    });
    If(isK(SFX.SWIRL, SFX.SIGIL, SFX.SPLAT), () => { out.assign(P.add(vec3(c.x.mul(w), 0, c.y.negate().mul(w)))); });
    return out;
  })();

  m.fragmentNode = Fn(() => {
    const q = (uv() as N).sub(0.5).toVar(), c = q.mul(PAD).toVar();
    const r = length(c).mul(2).toVar();
    const ang = atan(c.y, c.x).toVar();
    const rgb = vec3(0).toVar();
    const a = float(0).toVar();
    const k = iSz.w.toVar();
    const burn = flameHeat(c.x, c.y.add(0.5), seed, T).toVar();
    const wall = flameHeat(c.x, c.y.add(0.5), seed, T, 'sheet').mul(ss(0, 0.2, c.y.add(0.5).sub(c.x.mul(c.x).mul(1.1)))).toVar(); // its foot is a bow, not a line
    If(isK(SFX.FLAME, SFX.TONGUE, SFX.SHEET).and(flipOn.greaterThan(0.5)), () => { 
      const y = c.y.add(0.5), h = mix(burn.mul(ss(0, 0.2, y.sub(c.x.mul(c.x).mul(1.2)))), wall, isKf(SFX.SHEET)).toVar(), f = flameColour(h), up = isKf(SFX.FLAME); // a round root, never a line
      // small ones: the root glows, the tip goes out in smoke
      const soot = ss(0.4, 0.72, y).mul(ss(1.02, 0.78, y)).mul(ss(0.4, 0.12, abs(c.x))).mul(ss(-0.15, 0.35, noise(vec3(c.x.mul(5), y.mul(4).sub(T.mul(2.2)), seed.mul(19))))).mul(up).toVar();
      rgb.assign(f.rgb.mul(k).mul(addGain).mul(mix(float(1), mix(float(1.35), float(0.45), y), up)).add(vec3(0.02, 0.016, 0.014).mul(soot).mul(k)));
      a.assign(max(f.a, soot.mul(0.55)).mul(k));
    });
    If(isK(SFX.FLAME, SFX.TONGUE, SFX.SHEET).and(flipOn.lessThan(0.5)), () => {
      const y = c.y.add(0.5);
      const n = noise(vec3(c.x.mul(2.6), y.mul(1.8).sub(T.mul(3.0)), seed.mul(17)));
      const n2 = noise(vec3(c.x.mul(6), y.mul(4.5).sub(T.mul(5.5)), seed.mul(5)));
      // licking tongue: wide soft base, a wavering, forked tip eaten by scrolling noise
      const wid = mix(float(0.42), float(0.07), pow(y, 0.65));
      const xo = abs(c.x.add(n.mul(0.2).mul(y)));
      const foot = ss(1, 0.35, length(vec2(c.x.div(0.4), max(float(0.3).sub(y), 0).div(0.3)))); // a rounded base, not a block
      const shape = foot.mul(ss(wid, wid.mul(0.15), xo.add(n2.mul(0.08)))).mul(ss(0, 0.22, y)).mul(ss(1.02, 0.5, y.add(n2.mul(0.3)).add(n.mul(0.2))));
      const heat = shape.mul(float(1).sub(y.mul(0.75)));
      const col = mix(mix(vec3(0.7, 0.1, 0.02), vec3(1.7, 0.5, 0.06), ss(0.08, 0.45, heat)), vec3(2.0, 1.45, 0.55), ss(0.5, 0.9, heat));
      rgb.assign(col.mul(shape).mul(k).mul(addGain));
      a.assign(ss(0.15, 0.6, shape).mul(0.6).mul(k)); // covers a little, so fire keeps its colour on snow
    });
    If(isK(SFX.BUBBLE), () => {
      const ph = fract(T.mul(h).add(seed.mul(7.31))), burst = ss(0.7, 0.86, ph), n = vec3(c.x.mul(2), c.y.mul(2), 0), z = float(1).sub(r.mul(r)).max(0).sqrt();
      const skin = ss(1, 0.9, r).mul(mix(float(1), ss(0.55, 0.85, r).mul(burst.oneMinus()), step(0.001, burst))), edge = pow(float(1).sub(z), 1.8), foot = ss(0.1, -0.8, n.y), spot = ss(0.34, 0.1, length(c.sub(vec2(-0.13, 0.19))).mul(2)).mul(burst.oneMinus());
      a.assign(skin.mul(mix(float(0.24), float(0.92), edge.add(foot.mul(0.3)).min(1))).mul(k));
      rgb.assign(mix(vec3(0.02, 0.07, 0.003), vec3(0.62, 1.05, 0.05), edge.add(foot.mul(0.35)).min(1)).mul(a).add(vec3(0.75, 0.95, 0.6).mul(spot).mul(skin).mul(k).mul(0.8)));
    });
    If(isK(SFX.BEAM), () => { // a curtain of light, brightest at its foot, with threads that climb. Its colour is iDir
      const y = c.y.add(0.5), thread = sin(c.x.mul(31).add(seed.mul(40)).add(sin(y.mul(5).sub(T.mul(2)).add(seed.mul(9))).mul(1.1))).mul(0.5).add(0.5), wave = noise(vec3(c.x.mul(3), y.mul(2.2).sub(T.mul(0.9)), seed.mul(17))).mul(0.6).add(0.6);
      const v = pow(float(1).sub(y).max(0), 1.7).mul(ss(0, 0.04, y)).mul(ss(1, 0.35, abs(c.x).mul(2))).mul(pow(thread, 3).mul(0.8).add(0.35)).mul(wave).mul(k).toVar();
      rgb.assign(D.mul(v).mul(1.5).mul(addGain)); a.assign(v.mul(0.35).min(0.5));
    });
    If(isK(SFX.EMBER), () => {
      const ph = phase(0.6, 3.7);
      const fl = sin(T.mul(21).add(seed.mul(60))).mul(0.3).add(0.75);
      rgb.assign(vec3(2.2, 0.75, 0.12).mul(exp(r.mul(r).mul(-28)).mul(1.2).add(exp(r.mul(-7)).mul(0.12))).mul(sin(ph.mul(Math.PI))).mul(fl).mul(k).mul(addGain));
    });
    If(isK(SFX.VAPOUR), () => { // a lit, heavy billow (fx/puffs.ts)
      const ph = phase(0.28, 2.1), an = seed.mul(6.283), ca = cos(an), sa = sin(an), qv = vec2(c.x.mul(ca).sub(c.y.mul(sa)), c.x.mul(sa).add(c.y.mul(ca)));
      const t4 = texture(puffTexture(), qv.mul(0.33).add(vec2(seed.mul(5.1), seed.mul(3.7).add(T.mul(0.03))))).level(2).toVar();
      const gx = t4.y.sub(0.5).mul(ca).add(t4.z.sub(0.5).mul(sa)), gy = t4.z.sub(0.5).mul(ca).sub(t4.y.sub(0.5).mul(sa));
      const ball = t4.x.mul(0.55).add(ss(1, 0, r).mul(0.75)), dens = ss(0.42, 0.72, ball).mul(ss(1, 0.6, r)).mul(ss(1, 0.45, ph)).mul(ss(0, 0.12, ph));
      const n = normalize(vec3(c.x.mul(1.5).sub(gx.mul(2)), c.y.mul(1.5).sub(gy.mul(2)).add(0.35), 0.8)), sun: N = crowdSun.dir, day = clamp(n.x.mul(sun.x).add(n.y.mul(sun.y)).mul(0.7).add(0.35), 0, 1), fold = ss(0.15, 0.7, t4.x);
      const lamp = crowdSun.sun.mul(day.mul(1.1)).add(mix(crowdSun.earth, crowdSun.sky, n.y.mul(0.5).add(0.5))).mul(fold.mul(0.6).add(0.4)).div(Math.PI);
      a.assign(dens.mul(0.72).mul(k));
      const smoke = ss(1.5, 1.6, prm), cold = ss(0.5, 0.6, prm).mul(smoke.oneMinus()); // prm 0 poison, 1 cold, 2 smoke
      rgb.assign(mix(mix(mix(vec3(0.008, 0.02, 0.004), vec3(0.05, 0.1, 0.15), cold), vec3(0.008, 0.006, 0.005), smoke), mix(mix(vec3(0.2, 0.26, 0.08), vec3(0.42, 0.55, 0.66), cold), vec3(0.1, 0.09, 0.085), smoke), fold).mul(lamp).mul(a));
    });
    If(isK(SFX.SMOKE, SFX.BREATH), () => {
      const isB = isK(SFX.BREATH);
      const ph = isB.select(phase(0.5, 1.3), phase(0.28, 2.1));
      const n = noise(vec3(c.x.mul(3), c.y.mul(3), seed.mul(17).add(T.mul(0.4))));
      const dens = ss(1, 0.1, r.add(n.mul(0.45))).mul(float(1).sub(ph)).mul(ss(0, 0.15, ph));
      a.assign(dens.mul(isB.select(float(0.6), float(0.42))).mul(k));
      rgb.assign(isB.select(vec3(0.82, 0.9, 1.0), vec3(0.06, 0.055, 0.05)).mul(a));
    });
    If(isK(SFX.GLINT), () => {
      const tw = pow(max(sin(T.mul(7).add(seed.mul(60))), 0), 6);
      const rays = pow(abs(cos(ang.mul(2))), 30).mul(max(float(1).sub(r), 0)).mul(1.4).add(exp(r.mul(r).mul(-40)).mul(1.3));
      rgb.assign(vec3(0.75, 0.95, 1.4).mul(rays).mul(tw.mul(0.85).add(0.15)).mul(k).mul(addGain));
    });
    If(isK(SFX.DRIP, SFX.BLOOD), () => {
      const ph = phase(0.7, 2.9);
      const blood = isKf(SFX.BLOOD);
      const d = length(vec2(c.x.mul(2), c.y.mul(2).add(c.y.lessThan(0).select(float(0), c.y.mul(1.4)))));
      const inside = ss(1, 0.8, d);
      const hl = exp(length(c.sub(vec2(-0.1, 0.05))).mul(length(c.sub(vec2(-0.1, 0.05)))).mul(-120));
      a.assign(inside.mul(0.92).mul(ss(1, 0.9, ph)).mul(k));
      rgb.assign(mix(vec3(0.09, 0.26, 0.01), vec3(0.85, 0.015, 0.02), blood).add(hl.mul(0.8)).mul(a).add(mix(vec3(0.05, 0.16, 0), vec3(0.14, 0, 0), blood).mul(inside)));
    });
    If(isK(SFX.ARC), () => {
      const u = c.y.add(0.5), v = c.x;
      const tq = floor(T.mul(CALM ? 1.5 : 9).add(seed.mul(11)));
      const env = sin(u.mul(Math.PI));
      const off = noise(vec3(u.mul(5), tq.mul(1.7), seed.mul(9))).mul(0.3).add(noise(vec3(u.mul(14), tq.mul(2.9), seed.mul(3))).mul(0.1)).mul(env);
      const d = abs(v.sub(off));
      const core = exp(d.div(0.05).mul(d.div(0.045)).negate());
      const halo = exp(d.div(0.16).mul(d.div(0.16)).negate()).mul(0.35);
      // never blinks off: the bolt only changes shape and breathes a little
      const live = fract(sin(tq.mul(12.9898).add(seed.mul(78.2))).mul(43758.5)).mul(0.35).add(0.65).mul(ss(0, 0.06, u)).mul(ss(1, 0.94, u));
      rgb.assign(mix(vec3(0.3, 0.5, 1.7), vec3(1.7, 1.8, 2.1), core).mul(core.add(halo)).mul(live).mul(k).mul(addGain));
      a.assign(halo.mul(1.5).mul(live).mul(k)); // a dark blue sheath keeps it readable on snow
    });
    If(isK(SFX.PULL), () => { // a bent streak of violet that runs down to the ground
      // a needle, gone to nothing at both ends; the light in it falls, faster and longer the lower it gets
      const u = c.y.add(0.5).toVar(), thin = pow(sin(u.mul(Math.PI)).max(0), 0.8).mul(0.085).add(0.004), bow = sin(u.mul(Math.PI)).mul(seed.sub(0.5)).mul(0.5), d = abs(c.x.sub(bow)).div(thin), run = fract(pow(u.max(0), 0.5).mul(1.7).sub(T.mul(CALM ? 0.35 : 1.5)).add(seed.mul(9))), v = exp(d.mul(d).negate()).mul(ss(0, 0.85, run).mul(ss(1, 0.9, run)).mul(0.9).add(0.1)).mul(ss(0, 0.35, u)).mul(ss(1, 0.6, u)).mul(k).toVar();
      rgb.assign(vec3(0.55, 0.22, 1.5).mul(v).mul(1.6).mul(addGain)); a.assign(v.mul(0.45));
    });
    If(isK(SFX.SPARK), () => {
      const ph = phase(2.3, 5.1);
      rgb.assign(vec3(1.2, 1.5, 2.4).mul(exp(r.mul(r).mul(-25))).mul(ss(0.55, 0.2, ph)).mul(k).mul(addGain));
    });
    If(isK(SFX.DEBRIS), () => {
      // a broken stone that tumbles: a five-sided lump with flat faces, lit by the sun, its edge lit by what holds it up
      const turn = ang.add(seed.mul(40)).add(T.mul(seed.sub(0.5)).mul(3)).toVar(), side5 = Math.PI * 0.4, near5 = turn.div(side5).add(0.5).floor().toVar(), cut = fract(sin(near5.mod(5).add(seed.mul(17)).mul(12.9)).mul(4375.8)).toVar();
      const edge = r.mul(cos(turn.sub(near5.mul(side5)))).div(cut.mul(0.3).add(0.6)).toVar(), inside = ss(1, 0.9, edge), face = cos(near5.mul(side5).sub(turn).add(ang).sub(0.9)).mul(0.5).add(0.5);
      a.assign(inside.mul(k));
      rgb.assign(mix(vec3(0.035, 0.03, 0.035), vec3(0.3, 0.26, 0.24), face.mul(ss(0.25, 0.4, edge)).add(ss(0.4, 0.25, edge).mul(0.6))).add(mix(vec3(0.5, 0.2, 0.95), vec3(0.35, 0.6, 1.6), h.min(1)).mul(ss(0.72, 0.95, edge))).mul(a));
    });
    If(isK(SFX.SWIRL), () => {
      const spiral = sin(ang.mul(3).add(r.mul(9)).sub(T.mul(5))).mul(0.5).add(0.5);
      const band = ss(1, 0.6, r).mul(ss(0.1, 0.35, r));
      a.assign(pow(spiral, 3).mul(band).mul(0.3).mul(k));
      rgb.assign(vec3(0.3, 0.1, 0.55).mul(a).add(vec3(0.45, 0.18, 1.0).mul(pow(spiral, 6)).mul(band).mul(0.3).mul(k).mul(addGain)));
    });
    If(isK(SFX.SPLAT), () => {
      // on the ground under the foe, steady. prm 0 blood, 1 frost, 2 venom
      const n = noise(vec3(c.x.mul(7), c.y.mul(7), seed.mul(29)));
      const n2 = noise(vec3(c.x.mul(19), c.y.mul(19), seed.mul(11)));
      const fr = step(0.5, prm).mul(step(prm, 1.5)), ve = step(1.5, prm);
      const slow = noise(vec3(c.x.mul(3.2), c.y.mul(3.2), seed.mul(23))); // slime runs in round lobes
      const m = ss(0.8, 0.62, r.add(mix(n.mul(0.55), slow.mul(0.5), ve)).add(n2.mul(0.25).mul(fr)));
      a.assign(m.mul(0.85).mul(k));
      const frost = mix(vec3(0.012, 0.04, 0.07), vec3(0.6, 0.72, 0.8), ss(0.4, 0.85, r.add(n2.mul(0.5)))); // dark ice, white where it ends
      const goo = mix(vec3(0.004, 0.012, 0.003), vec3(0.3, 0.55, 0.02), ss(0.58, 0.8, r.add(slow.mul(0.5))).mul(0.8));
      rgb.assign(mix(mix(vec3(0.24, 0.005, 0.008), frost, fr), goo, ve).mul(a));
    });
    If(isK(SFX.CRYSTAL), () => {
      // a cut ice spike: one lit facet, one deep one, a white ridge and a dark outline
      const u = c.y.add(0.5), v = c.x.mul(2);
      const wid = min(u.mul(2.2).add(0.42), float(1).sub(u).mul(1.25)).max(0.0001);
      const e = abs(v).div(wid);
      const inside = ss(1, 0.9, e);
      const facet = ss(-0.04, 0.04, v.add(seed.sub(0.5).mul(0.3)));
      const body = mix(vec3(0.5, 0.82, 1.05), vec3(0.06, 0.26, 0.55), facet).mul(u.mul(0.5).add(0.7));
      const ridge = ss(0.09, 0.02, abs(v.add(seed.sub(0.5).mul(0.3))));
      const col = mix(mix(body, vec3(1.1, 1.25, 1.35), ridge.mul(0.8)), vec3(0.03, 0.1, 0.18), ss(0.78, 0.92, e).mul(0.75));
      a.assign(inside.mul(0.95).mul(k));
      rgb.assign(col.mul(a));
    });
    If(isK(SFX.HEX), () => {
      // curse mark: a bright violet ring round an inverted triangle on a dark disc (reads on snow and on ash);
      // prm = share of the full stack, drawn as the arc of the ring that is lit. Steady: no flicker.
      const tri = max(c.y.negate().mul(0.5).add(abs(c.x).mul(0.866)), c.y).mul(2); // inverted equilateral distance
      const line = (d: N, w0: number): N => ss(w0, w0 * 0.55, abs(d));
      const triL = line(tri.sub(0.27), 0.12);
      const lit = step(abs(atan(c.x, c.y)).div(Math.PI), prm);
      const ring = line(r.sub(0.82), 0.15).mul(lit.mul(0.75).add(0.25));
      const eye = ss(0.17, 0.1, r);
      const ink = max(max(triL, ring), eye);
      const disc = ss(1, 0.94, r);
      a.assign(disc.mul(0.8).mul(k));
      rgb.assign(vec3(0.05, 0.005, 0.09).mul(a).add(vec3(1.15, 0.2, 1.9).mul(ink).mul(disc).mul(k)));
    });
    If(isK(SFX.SIGIL), () => {
      // 0 vulnerable: cracked amber rune ring with inward fangs; 1 enraged: red flame-tooth ring
      const enr = step(0.5, prm);
      const T1 = T.mul(mix(float(0.25), float(-0.6), enr));
      const sa = ang.add(T1);
      const sec = fract(sa.mul(6 / (Math.PI * 2)));
      const outerR = float(0.86).add(enr.mul(sin(sa.mul(14).add(T.mul(4))).mul(0.05)));
      const ring = exp(r.sub(outerR).div(0.035).mul(r.sub(outerR).div(0.035)).negate()).mul(mix(step(0.08, sec).mul(step(sec, 0.92)), float(1), enr));
      const inner = exp(r.sub(0.62).div(0.025).mul(r.sub(0.62).div(0.025)).negate()).mul(step(0.5, fract(sa.mul(12 / (Math.PI * 2)))));
      const fang = ss(0.08, 0.0, abs(sec.sub(0.5)).sub(r.sub(0.62).mul(0.5)).max(0)).mul(ss(0.62, 0.66, r)).mul(ss(0.82, 0.78, r)).mul(float(1).sub(enr));
      const glow = ring.add(inner.mul(0.7)).add(fang).mul(sin(T.mul(mix(float(3), float(6), enr))).mul(0.2).add(0.8));
      const halo = exp(r.sub(0.8).div(0.2).mul(r.sub(0.8).div(0.2)).negate()).mul(ss(1, 0.86, r)).mul(0.3);
      a.assign(halo.mul(k));
      rgb.assign(mix(vec3(2.1, 0.75, 0.12), vec3(2.6, 0.22, 0.08), enr).mul(glow).mul(k).mul(addGain).add(vec3(0.02, 0.01, 0.01).mul(a)));
    });
    // smoke and flames thin out well before the border, drawn shapes keep their strength up to it
    return vec4(rgb, a).mul(isK(SFX.FLAME, SFX.TONGUE, SFX.SHEET, SFX.BEAM, SFX.SMOKE, SFX.VAPOUR, SFX.BREATH, SFX.ARC, SFX.PULL, SFX.SPLAT).select(rim(max(abs(q.x), abs(q.y)).mul(2)), pane(q)));
  })();
  return m;
}

/** cells a side of the grid that finds packs of sick ones, and from how many within about 8 m on they are one */
const PG = 64, PACK = 40;
const packCell = (x: number, z: number): number => Math.min(PG - 2, Math.max(1, Math.floor(z / 4 + PG / 2))) * PG + Math.min(PG - 2, Math.max(1, Math.floor(x / 4 + PG / 2)));

/** Per-frame builder: the horde renderer calls begin(), consider() for each unit with a status, then end(). */
export class StatusFx {
  readonly pool: InstPool;
  readonly boil = new BoilPool(hordeTime, 'horde-boil', BUBBLE_CAP, true);
  /** 1 at the moment something takes hold of a foe, gone in a third of a second */
  readonly flare = new Float32Array(MAX_ENEMIES); private had = new Uint8Array(MAX_ENEMIES);
  /** shocked foes drawn so far this frame: arcs jump between them */
  private cover = new Cover(0.05); private first = true;
  private lit = new Int32Array(FULL_UNITS + CUE_UNITS); private litN = 0;
  /** rime height (0..1) per slot: follows the chill stacks with a little lag */
  readonly rime = new Float32Array(MAX_ENEMIES);
  /** last frame: units given the full set / a cue sprite, sprites written */
  readonly stats = { full: 0, cue: 0, sprites: 0, ms: 0 };
  /** of each unit with a status: x, y (feet + hover), z, rendered height and radius, yaw, and its height over its distance */
  readonly px = new Float32Array(MAX_ENEMIES); readonly py = new Float32Array(MAX_ENEMIES); readonly pz = new Float32Array(MAX_ENEMIES);
  readonly ph = new Float32Array(MAX_ENEMIES); readonly pr = new Float32Array(MAX_ENEMIES); readonly yawA = new Float32Array(MAX_ENEMIES);
  readonly score = new Float32Array(MAX_ENEMIES);
  private cand = new Int32Array(MAX_ENEMIES); private candN = 0;
  private heap = new Int32Array(FULL_UNITS); private heapN = 0;
  private fullAt = new Uint32Array(MAX_ENEMIES); private frame = 0;
  private cx = 0; private cz = 0;
  /** where many sick ones stand together they share their fire, cloud or arcs: how many of each kind stand in a 4 m cell, and where */
  private packN = new Float32Array(PG * PG * 5); private packAt = new Float32Array(PG * PG * 4); private packK = new Float32Array(PG * PG); private packs: number[] = [];
  private readonly pt = [0.5, 0.5, 0.5]; // doubles from the start: V8 then keeps them unboxed

  constructor() {
    this.pool = new InstPool(new THREE.PlaneGeometry(1, 1), ['iPos', 'iSz', 'iDir'], statusFxMaterial(), 512);
    this.pool.mesh.name = 'horde-status-fx';
    this.pool.mesh.renderOrder = 6;
    this.pool.mesh.add(this.boil.pool.mesh); // goes wherever the sprites go
  }

  /** a slot was (re)spawned */
  reset(i: number): void { this.rime[i] = this.flare[i] = this.had[i] = 0; }

  /** per-frame state for every live unit */
  step(v: HordeView, i: number, dt: number): void { this.due[0] = dt; this.stepDue(v, i); }
  /** the time for stepDue(): as an argument it would be boxed, for every foe */
  readonly due = new Float64Array(1);
  stepDue(v: HordeView, i: number): void {
    const dt = this.due[0];
    const target = v.eFrozen[i] > 0 ? 1 : Math.min(1, v.eChill[i] / 5);
    this.rime[i] += (target - this.rime[i]) * Math.min(1, dt * 2.5);
    const has = (v.eBurn[i] > 0 ? 1 : 0) | (v.eChill[i] > 0.4 ? 2 : 0) | (v.ePoison[i] > 0 ? 4 : 0) | ((v.eShock?.[i] ?? 0) > 0 ? 8 : 0) | ((v.eGrav?.[i] ?? 0) > 0 ? 16 : 0);
    this.flare[i] = has & ~this.had[i] ? 1 : Math.max(0, this.flare[i] - dt * 3); this.had[i] = has;
  }

  active(v: HordeView, i: number): boolean {
    return v.eBurn[i] > 0 || v.eChill[i] > 0.4 || v.eFrozen[i] > 0 || v.ePoison[i] > 0
      || (v.eShock?.[i] ?? 0) > 0 || (v.eGrav?.[i] ?? 0) > 0 || (v.eVuln?.[i] ?? 0) > 0 || (v.ePhase?.[i] ?? 0) > 0
      || (v.eBleedN?.[i] ?? 0) > 0 || (v.eCurse?.[i] ?? 0) > 0;
  }

  begin(camX: number, camZ: number): void {
    this.cover.cap = 0.35 - 0.326 * Math.min(1, Math.max(0, (this.candN - 60) / 190)); this.candN = 0; this.heapN = 0; this.litN = 0; this.cover.begin(); this.frame++; this.pool.count = 0; this.boil.begin();
    this.cx = camX; this.cz = camZ;
    this.stats.full = this.stats.cue = 0;
  }

  /** a live unit with a status: x, y (feet + hover), z, yaw, rendered height and radius, camera distance */
  consider(i: number, x: number, y: number, z: number, yaw: number, Hh: number, R: number, dist: number): void {
    this.px[i] = x; this.py[i] = y; this.pz[i] = z; this.yawA[i] = yaw; this.ph[i] = Hh; this.pr[i] = R; this.score[i] = Hh / Math.max(1, dist); this.take(i);
  }
  /** the same for the loop over all foes, which has written px .. score itself: eight fractions as arguments would each be boxed */
  take(i: number): void {
    const s = this.score[i];
    this.cand[this.candN++] = i;
    // min-heap of the FULL_UNITS biggest-on-screen units
    const H = this.heap, sc = this.score;
    if (this.heapN < FULL_UNITS) {
      let k = this.heapN++;
      while (k > 0) { const p = (k - 1) >> 1; if (sc[H[p]] <= s) break; H[k] = H[p]; k = p; }
      H[k] = i;
    } else if (s > sc[H[0]]) {
      let k = 0;
      for (;;) {
        const l = k * 2 + 1; if (l >= FULL_UNITS) break;
        const rr = l + 1, m = rr < FULL_UNITS && sc[H[rr]] < sc[H[l]] ? rr : l;
        if (sc[H[m]] >= s) break;
        H[k] = H[m]; k = m;
      }
      H[k] = i;
    }
  }

  /** the signs of the small ones as they were drawn last, in both pools, and their share of the screen */
  private kept = [new Float32Array(0), new Float32Array(0)]; private keptN = [0, 0]; private keptShare = 0; private keptAt = -1;
  private keep(k: number, p: InstPool, from: number): void {
    const n = p.count - from, s = p.stride; if (this.kept[k].length < n * s) this.kept[k] = new Float32Array(p.cap * s);
    this.kept[k].set(p.data.subarray(from * s, p.count * s)); this.keptN[k] = n;
  }
  private again(k: number, p: InstPool): void {
    const n = this.keptN[k], s = p.stride; if (!n || !p.ensure(p.count + n - 1)) return;
    p.data.set(this.kept[k].subarray(0, n * s), p.count * s); p.count += n;
  }

  end(v: HordeView, time: number): void {
    const t0 = performance.now();
    if (!(this.candN > 150 && time > this.keptAt && time - this.keptAt < 0.025)) this.gather(v);
    for (let k = 0; k < this.heapN; k++) { this.fullAt[this.heap[k]] = this.frame; this.emit(v, this.heap[k], time, true); this.stats.full++; } // the big ones never lose out to the cap
    const P = this.pool, Q = this.boil.pool;
    // the small ones are written every other frame and shown twice: in a sixtieth of a second none of them walks a pixel
    if (this.candN > 150 && time > this.keptAt && time - this.keptAt < 0.025) {
      this.again(0, P); this.again(1, Q); this.cover.also(this.keptShare); this.keptAt = -1; this.done(t0); return;
    }
    const from = P.count, fromQ = Q.count, asked = this.cover.asked;
    // more foes than cues: an even, stable sample of the whole lane carries them, not whoever spawned first
    const share = (CUE_UNITS * 0.95) / Math.max(CUE_UNITS * 0.95, this.candN - this.heapN);
    for (let c = 0; c < this.candN; c++) {
      const i = this.cand[c];
      if (this.fullAt[i] === this.frame || hash2(i, 3) > share) continue;
      if (this.stats.cue < CUE_UNITS && this.score[i] > 0.015 && this.pool.count < SPRITE_CAP - 64) { this.emit(v, i, time, false); this.stats.cue++; }
    }
    for (const c of this.packs) if (this.packK[c] > 0.03) this.pack(c, time);
    if (this.candN > 150) { this.keep(0, P, from); this.keep(1, Q, fromQ); this.keptShare = this.cover.asked - asked; this.keptAt = time; } else this.keptAt = -1;
    this.done(t0);
  }
  private done(t0: number): void {
    this.stats.sprites = this.pool.count;
    this.pool.commit(); this.boil.end();
    if (this.boil.pool.count) this.pool.mesh.visible = true;
    this.stats.ms = performance.now() - t0;
  }

  /** counts the sick small ones per cell; a pack takes over from its members in a third of a second and gives them back as slowly */
  private gather(v: HordeView): void {
    const N = this.packN, A = this.packAt, K = this.packK, L = this.packs, shock = v.eShock, grav = v.eGrav;
    for (const c of L) { for (let e = 0; e < 5; e++) N[c * 5 + e] = 0; for (let e = 0; e < 4; e++) A[c * 4 + e] = 0; }
    if (this.candN > PACK * 0.7) for (let q = 0; q < this.candN; q++) {
      const i = this.cand[q]; if (this.ph[i] > 4.5 || v.aloft?.(i)) continue;
      const c = packCell(this.px[i], this.pz[i]), a = c * 4, n = c * 5; let any = 0;
      if (v.eBurn[i] > 0) { N[n]++; any = 1; }
      if (v.eChill[i] > 0.4 && v.eFrozen[i] <= 0) { N[n + 1]++; any = 1; }
      if (v.ePoison[i] > 0) { N[n + 2]++; any = 1; }
      if (shock && shock[i] > 0) { N[n + 3]++; any = 1; }
      if (grav && grav[i] > 0) { N[n + 4]++; any = 1; }
      if (!any) continue;
      if (A[a]++ === 0 && K[c] === 0) { L.push(c); K[c] = 1e-3; }
      A[a + 1] += this.px[i]; A[a + 2] += this.py[i]; A[a + 3] += this.pz[i];
    }
    let w = 0;
    for (const c of L) {
      let n = 0; for (let dz = -PG; dz <= PG; dz += PG) for (let dx = -1; dx <= 1; dx++) n += A[(c + dz + dx) * 4];
      const goal = n > PACK * (K[c] > 0.5 ? 0.55 : 0.72) ? 1 : 0; // nine cells are a little less than a circle of 8 m
      K[c] += Math.sign(goal - K[c]) * Math.min(Math.abs(goal - K[c]), 0.06);
      if (K[c] > 0 || A[c * 4] > 0) { if (K[c] <= 0) K[c] = 1e-3; L[w++] = c; } else K[c] = 0;
    }
    L.length = w;
  }
  /** what a pack wears: one or two tall pieces for a cell of 4 m, behind its middle, so that heads and blades stand dark before them. They heave as a wave that runs through the crowd */
  private pack(c: number, time: number): void {
    const A = this.packAt, n = A[c * 4]; if (n < 1) return;
    const N = this.packN, h = hash2(c, 5), h2 = hash2(c, 6), h3 = hash2(c, 7), t = time * (CALM ? 0.4 : 1), bx = this.cx - A[c * 4 + 1] / n, bz = this.cz - A[c * 4 + 3] / n, bl = hypot(bx, bz) || 1;
    const x = A[c * 4 + 1] / n - bx / bl * 0.9 + h - 0.5, z = A[c * 4 + 3] / n - bz / bl * 0.9 + h2 - 0.5, y = A[c * 4 + 2] / n, wave = 0.5 + 0.5 * Math.sin(t * 1.9 - x * 0.55 - z * 0.4 + h * 0.8), size = this.packK[c] * Math.min(1, 0.45 + n / 9);
    let one = 0, two = -1; for (let e = 1; e < 5; e++) if (N[c * 5 + e] > N[c * 5 + one]) one = e;
    for (let e = 0; e < 5; e++) if (e !== one && N[c * 5 + e] > 2 && (two < 0 || N[c * 5 + e] > N[c * 5 + two])) two = e;
    for (const e of two < 0 ? [one] : [one, two]) {
      this.first = e === one;
      if (e === 0) {
        this.put(SFX.SHEET, x, y - 0.2, z, h * 9, (3 + 1.4 * h2) * size, (1.9 + 2.1 * wave + 0.7 * h3) * size, 1);
        if (h3 < 0.55) this.put(SFX.TONGUE, x + (h2 - 0.5) * 2, y - 0.1, z + (h - 0.5) * 2, h2 * 9, (1.9 + wave) * size, (3 + 2.4 * wave) * size, 1);
        if (h < 0.5) this.put(SFX.VAPOUR, x, y + 2.4, z, h3, 1.7 * size, 2.6, 0.7, 0, 0, 0, 2);
      } else if (e === 1) {
        if (h2 < 0.5) this.put(SFX.VAPOUR, x, y + 0.3 + 0.3 * wave, z, h, (1.8 + 0.7 * wave) * size, 0.5, 0.45, Math.cos(h * 6.3) * 2.2, 0, Math.sin(h * 6.3) * 2.2, 1);
        for (let g = 0; g < 3; g++) { const a = (h + g * 0.37) * 6.283, r = 0.7 + 1.1 * hash2(c, 20 + g), q = 0.25 + 0.3 * hash2(c, 30 + g), l = 1 / hypot(1, q); this.put(SFX.CRYSTAL, x + Math.cos(a) * r, y - 0.1, z + Math.sin(a) * r, hash2(c, 40 + g), 0.38 * size, (0.6 + 0.4 * hash2(c, 50 + g)) * size, 1, Math.cos(a) * q * l, l, Math.sin(a) * q * l); }
      } else if (e === 2) {
        // acid light stands up behind it, brighter as the wave comes by
        this.put(SFX.BEAM, x, y - 0.1, z, h3, 3.4 * size, (2.2 + 2 * wave) * size, 0.55 + 0.45 * wave, 0.3, 0.72, 0.015);
        if (h2 < 0.5) this.put(SFX.VAPOUR, x, y + 0.2, z, h, (1.7 + 0.7 * wave) * size, 1.2 + wave, 0.55, Math.cos(h2 * 6.3) * 1.6, 0, Math.sin(h2 * 6.3) * 1.6);
        for (let g = 0; g < 3; g++) this.put(SFX.BUBBLE, x + (hash2(c, 20 + g) - 0.5) * 3, y + 0.8, z + (hash2(c, 30 + g) - 0.5) * 3, hash2(c, 40 + g), (0.28 + 0.3 * hash2(c, 50 + g)) * size, 0.32 + 0.2 * hash2(c, 60 + g), 1, 0, 2.2 + wave, 0);
      } else if (e === 3) {
        const id = Math.floor(t * 5 + h * 9); // bolts leap from cell to cell high over the heads
        for (let g = 0; g < 2; g++) { const s = id * 7 + g * 31 + c, a = hash2(s, 1) * 6.283, l = 2.2 + 2.6 * hash2(s, 2), mx = x + Math.cos(a) * l * 0.5, mz = z + Math.sin(a) * l * 0.5, my = y + 2.6 + 1.6 * hash2(s, 3); this.put(SFX.ARC, x, y + 1, z, hash2(s, 4), 1.05 * size, 0, 1, mx, my, mz); this.put(SFX.ARC, mx, my, mz, hash2(s, 5), 1.05 * size, 0, 1, x + Math.cos(a) * l, y + 0.6, z + Math.sin(a) * l); }
      } else {
        this.put(SFX.SWIRL, x, y + 0.1, z, h, 3.8 * size, 0, 1);
        for (let g = 0; g < 2; g++) this.put(SFX.DEBRIS, x, y + 1.6 + 1.2 * g + 0.5 * wave, z, hash2(c, 20 + g), (0.3 + 0.2 * hash2(c, 30 + g)) * size, 0, 1, 0.9 + hash2(c, 40 + g), 0.4, 0, g ? 1.3 : -1);
      }
    }
  }

  private put(kind: number, x: number, y: number, z: number, seed: number, w: number, h: number, k: number, dx = 0, dy = 0, dz = 0, prm = 0): void {
    // together they may cover a third of the picture, a twentieth when hundreds are sick; past that the large pieces thin out, but every foe that stands loose keeps one
    if (WIDE.has(kind)) { const s = seen(x, y, z, Math.sqrt((w * (kind === SFX.ARC ? hypot(dx - x, dy - y, dz - z) : h || w)) / Math.PI)); if (s === 0) return; if (this.first) this.first = false; else if (!this.cover.take(s, seed)) return; }
    const n = this.pool.count;
    if (n >= SPRITE_CAP || !this.pool.ensure(n)) return;
    this.pool.count++;
    const A = this.pool.data, o = n * 12;
    A[o] = x; A[o + 1] = y; A[o + 2] = z; A[o + 3] = seed;
    A[o + 4] = w; A[o + 5] = h; A[o + 6] = kind; A[o + 7] = k;
    A[o + 8] = dx; A[o + 9] = dy; A[o + 10] = dz; A[o + 11] = prm;
  }

  /** One that flies has no ground: what holds it streams behind its wings, or falls from it. Nothing lies, stands or turns under it. */
  private fly(v: HordeView, i: number, time: number, full: boolean): void {
    this.first = true; // the budget for large pieces never takes all its flames
    const mn = (this.ph[i] / Math.max(1e-4, this.score[i])) * 0.0145, x = this.px[i], y = this.py[i], z = this.pz[i], Hh = this.ph[i], yaw = this.yawA[i], sd = (salt: number): number => hash2(i * 7 + 3, salt);
    const fx = Math.sin(yaw), fz = Math.cos(yaw), span = Math.max(this.pr[i] * 1.35, Hh * 0.5), my = y + Hh * 0.55, t = time * (CALM ? 0.4 : 1), beat = Math.sin(t * 5 + i) * 0.12 * Hh, flare = 1 + 0.6 * this.flare[i], near = full || this.score[i] > 0.02;
    // a point: `s` across the wings (-1 .. 1), `b` metres behind, `h` metres above the middle of the body
    const wing = (kind: number, s: number, b: number, h: number, seed: number, w: number, hh: number, k: number, dx = 0, dy = 0, dz = 0, prm = 0): void => this.put(kind, x + fz * s * span - fx * b, my + h + Math.abs(s) * beat, z - fx * s * span - fz * b, seed, w, hh, k, dx, dy, dz, prm);
    if (v.eBurn[i] > 0) { // a comet: flames from the wings, smaller the further behind, embers that drop out of them
      const n = full ? 10 : near ? 7 : 3, hot = Math.min(1.4, 0.85 + v.eBurn[i] * 0.12) * flare, w = Math.max(mn, 0.75 + Hh * 0.38) * hot;
      for (let f = 0; f < n; f++) { // three streams, from both wings and the back, that run together behind it
        const u = Math.floor(f / 3) / Math.max(1, n / 3), s = (f % 3 - 1) * (0.62 - 0.42 * u), q = 1.1 - 0.55 * u;
        wing(SFX.FLAME, s + Math.sin(t * 6 + f * 2) * 0.1 * u, Hh * (0.08 + 1.05 * u + 0.1 * (f % 2)), -Hh * 0.38 + 0.1 * Hh * Math.sin(t * 4 + f) * u, sd(10 + f), w * q, w * 1.6 * q, 1 - 0.25 * u);
        if (near) wing(SFX.EMBER, s * 0.8, Hh * (0.6 + 1.3 * u), -Hh * 0.5, sd(40 + f), 0.16, 1, 1 - 0.5 * u);
      }
      if (near) wing(SFX.VAPOUR, 0, Hh * 1.5, 0, sd(60), Math.max(mn, 0.4 + Hh * 0.15), 0.6, 0.6, -fx * 1.6, 0.3, -fz * 1.6, 2);
    }
    const frozen = v.eFrozen[i] > 0;
    if (frozen || this.rime[i] > 0.08) { // rime along the edges of the wings, ice dust that falls from them; once frozen the lump of ice comes on top (elements/statues.ts)
      const k = frozen ? 1 : 0.4 + 0.6 * this.rime[i], n = full ? 6 : near ? 4 : 2, l = Math.max(mn * 0.45, Hh * 0.2) * (0.7 + 0.5 * k);
      for (let g = 0; g < n; g++) { const s = ((g >> 1) + 0.8) / (n / 2 + 0.3) * (g & 1 ? 1 : -1), q = 1 / hypot(1, 0.5); wing(SFX.CRYSTAL, s, Hh * 0.12, 0, sd(150 + g), l * 0.42, l * (0.75 + 0.5 * sd(160 + g)), 1, (-fx - fz * s * 0.4) * q, -0.5 * q, (-fz + fx * s * 0.4) * q); if (near) wing(SFX.GLINT, s, 0, 0.05, sd(90 + g), Math.max(mn * 0.7, 0.3), 0, 1); }
      for (let g = 0, m = near ? 3 : 1; g < m; g++) wing(SFX.BREATH, (g - 1) * 0.6, Hh * 0.3, -Hh * 0.2, sd(80 + g) + g * 0.37, Math.max(mn * 0.8, 0.35 + Hh * 0.1), 1.5 + Hh * 0.4, 0.75 * k, -fx * 0.4, -1.1, -fz * 0.4);
    }
    if (v.ePoison[i] > 0) { // it leaks: drops fall out of a line behind it
      const n = full ? 7 : near ? 5 : 2;
      for (let d = 0; d < n; d++) { const u = d / n; wing(SFX.DRIP, (sd(400 + d) - 0.5) * 1.1, Hh * 1.3 * u, -Hh * 0.2, sd(410 + d), Math.max(mn * 0.55, 0.3 + Hh * 0.04) * (1.1 - 0.4 * u), 1.6 + Hh * 0.6, 1 - 0.35 * u); }
      for (let d = 0, m = near ? 3 : 1; d < m; d++) wing(SFX.BUBBLE, (d - 1) * 0.35, Hh * 0.15, Hh * 0.1, sd(430 + d), Math.max(mn * 0.3, 0.12 + Hh * 0.06) * flare, 0.6 + 0.3 * d, 1, -fx * 0.5, 0.2, -fz * 0.5);
      if (near) wing(SFX.VAPOUR, 0, Hh * 0.7, -Hh * 0.2, sd(460), Math.max(mn, 0.5 + Hh * 0.2), 0.3, 0.55, -fx * 1.8, -0.6, -fz * 1.8);
    }
    const shock = v.eShock?.[i] ?? 0;
    if (shock > 0) { // arcs from wing tip to wing tip, over the back
      const tq = Math.floor(t * 6 + sd(5) * 7), w = Math.max(mn, 0.5 + Hh * 0.14) * flare, a = (s: number, h: number, b: number): [number, number, number] => [x + fz * s * span - fx * b, my + h + Math.abs(s) * beat, z - fx * s * span - fz * b];
      for (let q = 0, n = near ? 2 : 1; q < n; q++) { const L = a(-1.05, 0, 0.1 * q), M = a((hash2(i, tq * 3 + q) - 0.5) * 0.8, Hh * (q ? -0.15 : 0.55), Hh * 0.2 * q), Q = a(1.05, 0, 0.1 * q); this.put(SFX.ARC, L[0], L[1], L[2], sd(200 + q), w, 0, 1, M[0], M[1], M[2]); this.put(SFX.ARC, M[0], M[1], M[2], sd(210 + q), w, 0, 1, Q[0], Q[1], Q[2]); }
      if (near) for (let q = 0; q < 4; q++) wing(SFX.SPARK, q & 1 ? 1 : -1, 0, 0, sd(300 + q), 0.3, 1.2, 1, fz * (q & 1 ? 0.7 : -0.7), q > 1 ? 0.5 : -0.5, -fx * (q & 1 ? 0.7 : -0.7));
    }
    if ((v.eGrav?.[i] ?? 0) > 0) for (let q = 0, n = full ? 5 : near ? 4 : 2; q < n; q++) { // lines that bend down and pull
      const s = n < 2 ? 0 : (q / (n - 1)) * 2 - 1, l = 2.2 + Hh * (0.7 + 0.3 * sd(520 + q)), px = x + fz * s * span * 0.9, pz = z - fx * s * span * 0.9; this.put(SFX.PULL, px, my, pz, sd(500 + q), Math.max(mn * 1.1, 0.9), 0, 1, px * 0.75 + x * 0.25, my - l, pz * 0.75 + z * 0.25);
    }
    const bleed = v.eBleedN?.[i] ?? 0;
    if (bleed > 0) for (let d = 0, n = near ? Math.min(4, 1 + Math.round(bleed * 0.5)) : 1; d < n; d++) wing(SFX.BLOOD, (sd(600 + d) - 0.5) * 0.8, Hh * 0.2 * d, -Hh * 0.2, sd(610 + d), Math.max(mn * 0.5, 0.24), 1.8, 1);
    if ((v.eCurse?.[i] ?? 0) > 0 || (v.eVuln?.[i] ?? 0) > 0) { const w = Math.max(mn, 0.6 + Hh * 0.07); this.put(SFX.HEX, x, y + Hh * 1.04 + 0.4 + w * 0.5, z, sd(620), w, 0, 1, 0, 0, 0, Math.min(1, Math.max((v.eCurse?.[i] ?? 0) / 10, (v.eVuln?.[i] ?? 0) > 0 ? 1 : 0))); }
  }

  private emit(v: HordeView, i: number, time: number, full: boolean): void {
    this.first = this.ph[i] > 4.5 || hash2(i, 12) < crowd.share(this.px[i], this.pz[i], 3); // in a crowd one in a few is sure to carry the sign
    if (v.aloft?.(i)) return this.fly(v, i, time, full);
    const mn = (this.ph[i] / Math.max(1e-4, this.score[i])) * 0.0145; // about 13 px at 720p, whatever the zoom
    const x = this.px[i], y = this.py[i], z = this.pz[i], Hh = this.ph[i], R = this.pr[i], yaw = this.yawA[i];
    // effects sit on the camera-facing side of the body (the far side would be hidden by the body anyway)
    const camA = Math.atan2(this.cx - x, this.cz - z);
    const body = R * 0.42;
    const pt = this.pt;
    const at = (salt: number, hf: number, out = 1.0): number[] => {
      const a = camA + (hash2(i, salt) - 0.5) * 2.9;
      const rr = body * (1 - 0.35 * hf) * out;
      pt[0] = x + Math.sin(a) * rr; pt[1] = y + hf * Hh; pt[2] = z + Math.cos(a) * rr;
      return pt;
    };
    const sd = (salt: number): number => hash2(i * 7 + 3, salt);
    const big = Hh; // effect counts scale with the rendered height
    const pk = Hh < 4.5 ? crowd.packed(x, z) : 0, flare = this.flare[i], sum = v.eBurn[i] * 0.8 + v.eChill[i] * 0.4 + v.ePoison[i] * 0.3 + (v.eShock?.[i] ?? 0), kinds = +(v.eBurn[i] > 0) + +(v.eChill[i] > 0.4) + +(v.ePoison[i] > 0) + +((v.eShock?.[i] ?? 0) > 0) + +((v.eGrav?.[i] ?? 0) > 0), boom = wildly(mightOf(Math.max(0, sum - 1.5) / 5 + 0.25 * Math.max(0, kinds - 1))) * (1 + 0.8 * flare * flare); // it bursts out when it takes hold
    const rich = full || (this.candN < 260 && this.score[i] > 0.02);

    // ---- vulnerable / enraged: ground sigils (one sprite: always, at any LOD)
    if ((v.eVuln?.[i] ?? 0) > 0) this.put(SFX.SIGIL, x, v.eY[i] + 0.07, z, sd(1), R * 3.0, 0, 1, 0, 0, 0, 0);
    if ((v.ePhase?.[i] ?? 0) > 0) this.put(SFX.SIGIL, x, v.eY[i] + 0.08, z, sd(2), R * 3.8, 0, 1, 0, 0, 0, 1);

    const own = Hh >= 4.5 || v.eFrozen[i] > 0 || hash2(i, 77) >= this.packK[packCell(x, z)]; // in a pack the pack burns for it

    // ---- burn
    const burn = v.eBurn[i];
    if (burn > 0 && own) {
      const k = Math.min(1, 0.7 + burn * 0.15), hot = Math.min(1.45, 0.85 + burn * 0.12) * boom, share = Hh < 4.5 ? crowd.share(x, z, 3) : 1;
      const fw = Math.max(mn, Math.min(2.6, 0.75 + Hh * 0.2)) * hot, fh = fw * 1.9, n = full ? Math.max(5, Math.min(16, Math.round(3 + big * 1.5))) : rich ? 3 : 1;
      for (let f = 0; f < n; f++) {
        // all round the body from the feet to over the shoulders; two in three behind it, so that it stands dark in its own fire
        const hf = 0.02 + 0.78 * ((f + hash2(i, 50 + f) * 0.8) / n), ks = 1.15 - 0.35 * hf, front = f % 3 === 0;
        const a = camA + (front ? (hash2(i, 10 + f) - 0.5) * 2.6 : Math.PI + (hash2(i, 10 + f) - 0.5) * 3), rr = body * (front ? 1.35 : 1.2); pt[0] = x + Math.sin(a) * rr; pt[1] = y + hf * Hh; pt[2] = z + Math.cos(a) * rr;
        this.put(SFX.FLAME, pt[0], pt[1] - fh * 0.15, pt[2], sd(10 + f), fw * ks * (front ? 0.7 : 1), fh * ks * (front ? 0.7 : 1), k);
        if (rich && (f & 1) === 0) this.put(SFX.EMBER, pt[0], pt[1] + fh * 0.4, pt[2], sd(30 + f), 0.14 + Hh * 0.012, 1.5 + Hh * 0.6, k);
      }
      // a pack burns as one: every few foes carry a wall of fire for those round them
      if (Hh > 4.5 || (pk > 0.1 && hash2(i, 58) < share)) this.put(SFX.SHEET, x, y - 0.1, z, sd(59), (2.2 + Hh * 0.55) * hot, (1.2 + Hh * 0.42) * hot, k);
      if (rich && hash2(i, 57) < share) for (let s = 0, ns = Math.max(1, Math.round(big / 3)); s < ns; s++) { at(70 + s, 0.85, 0.5); this.put(SFX.VAPOUR, pt[0], pt[1] + 0.5, pt[2], sd(70 + s), Math.max(mn, 0.8 + Hh * 0.2), 1.6 + Hh * 0.6, 0.8, -Math.sin(yaw) * 2, 0, -Math.cos(yaw) * 2, 2); }
    }

    // ---- chill / frozen: frost breath and glints in the rime
    const rime = this.rime[i], frozen = v.eFrozen[i] > 0;
    if (own && (rime > 0.08 || frozen)) {
      if (!frozen) {
        const fx = Math.sin(yaw), fz = Math.cos(yaw);
        const hx = x + fx * R * 0.3, hy = y + Hh * 0.8, hz = z + fz * R * 0.3;
        const bw = 0.25 + Hh * 0.04, bh = 0.6 + Hh * 0.12;
        this.put(SFX.BREATH, hx, hy, hz, sd(80), bw, bh, Math.min(1, rime * 1.5), fx, -0.15, fz);
        if (full) this.put(SFX.BREATH, hx, hy, hz, sd(81) + 0.5, bw, bh, Math.min(1, rime * 1.5), fx, -0.15, fz);
      }
      if (!frozen) {
        // ice breaks out of the ground at its feet and grows as the chill stacks, never higher than its hips; in a crowd only some have it, and one shard each
        const cn = pk > 0.1 ? +(hash2(i, 145) < crowd.share(x, z, 2)) : full ? Math.min(9, Math.round(2 + big * 0.7)) : 3;
        const cl = Hh * (0.18 + 0.14 * rime) * Math.min(1.25, boom);
        for (let g = 0; g < cn; g++) {
          const a = camA + (g / cn - 0.5) * 5 + hash2(i, 140 + g) * 0.7, dx = Math.sin(a), dz = Math.cos(a), lift = 1.1 + 0.9 * hash2(i, 170 + g), q = 1 / hypot(1, lift), ls = Math.min(Hh * 0.45, cl * (0.8 + 0.5 * hash2(i, 190 + g)));
          this.put(SFX.CRYSTAL, x + dx * R * 0.6, y - 0.05, z + dz * R * 0.6, sd(150 + g), ls * 0.42, ls, 1, dx * q, lift * q, dz * q);
        }
        this.put(SFX.SPLAT, x, v.eY[i] + 0.06, z, sd(200), Math.max(mn * 2, R * (1.5 + 1.1 * rime)), 0, 0.9, 0, 0, 0, 1);
      }
      // cold pours off it and along the ground
      if (rich && hash2(i, 129) < (Hh < 4.5 ? crowd.share(x, z, 3) : 1)) for (let d = 0, m = full ? Math.min(4, Math.round(1 + big * 0.35)) : 1; d < m; d++) { at(130 + d, 0.12 + 0.3 * hash2(i, 134 + d), 1.2); this.put(SFX.VAPOUR, pt[0], pt[1], pt[2], sd(130 + d), Math.max(mn, 0.9 + Hh * 0.22) * boom, 0.5 + Hh * 0.1, 0.3 + 0.3 * rime, (pt[0] - x) * 2 - Math.sin(yaw) * 1.4, -0.3, (pt[2] - z) * 2 - Math.cos(yaw) * 1.4, 1); }
      const top = frozen ? 0.95 : Math.max(0.1, rime * 0.74);
      const n = full ? Math.round(2 + big * 0.9 * top) : 1;
      for (let g = 0; g < n; g++) { at(90 + g, top * hash2(i, 120 + g), 1.15); this.put(SFX.GLINT, pt[0], pt[1], pt[2], sd(90 + g), Math.max(mn * 0.8, 0.25 + Hh * 0.03), 0, 1); }
    }

    // ---- shock: arcs between body points, re-rolled ~12x a second, plus sparks
    const shock = v.eShock?.[i] ?? 0;
    if (shock > 0 && own) {
      const k = Math.min(1, 0.6 + shock * 1.5), tq = Math.floor(time * (CALM ? 1 : 6) + sd(5) * 7), n = full ? Math.max(5, Math.min(12, Math.round(4 + big * 0.9))) : rich ? 3 : 1, aw = Math.max(mn, 0.6 + Hh * 0.11) * boom;
      // a cage: arcs run round the body from one height to the next, held off it, in front and behind
      for (let a = 0; a < n; a++) {
        const s0 = (tq + a * 5) * 13 + a * 2, a0 = hash2(i, s0) * 6.283, h0 = 0.05 + 0.95 * ((a + hash2(i, s0 + 1)) / n), da = (0.9 + 0.9 * hash2(i, s0 + 2)) * (a & 1 ? 1 : -1), h1 = Math.min(1.15, Math.max(0.02, h0 + (hash2(i, s0 + 3) - 0.5) * 0.6)), rr = (R * 0.75 + 0.25) * (1.05 - 0.3 * h0);
        const x1 = x + Math.sin(a0 + da) * rr, y1 = y + h1 * Hh, z1 = z + Math.cos(a0 + da) * rr;
        this.put(SFX.ARC, x + Math.sin(a0) * rr, y + h0 * Hh, z + Math.cos(a0) * rr, sd(200 + a), aw, 0, k, x1, y1, z1);
        if (rich) this.put(SFX.SPARK, a & 1 ? x1 : x + Math.sin(a0) * R, a & 1 ? y1 : v.eY[i] + 0.1, a & 1 ? z1 : z + Math.cos(a0) * R, sd(300 + a), 0.24 + Hh * 0.02, 0.8 + Hh * 0.1, k, Math.sin(a0) * 0.8, 0.9, Math.cos(a0) * 0.8);
      }
      // and over to the shocked ones next to it
      let links = 0; const L = this.lit;
      for (let q = this.litN - 1; q >= 0 && q > this.litN - 26 && links < 2; q--) {
        const o = L[q], dx = this.px[o] - x, dz = this.pz[o] - z, d2 = dx * dx + dz * dz; if (d2 > 30 || d2 < 0.5 || hash2(i * 31 + o, tq >> 1) < 0.35) continue; links++;
        const mx = x + dx * 0.5, mz = z + dz * 0.5, my = Math.max(y + Hh * 0.6, this.py[o] + this.ph[o] * 0.6) + 0.5, w = Math.max(mn * 1.2, 0.75) * boom;
        this.put(SFX.ARC, x, y + Hh * 0.65, z, sd(330 + links), w, 0, k, mx, my, mz); this.put(SFX.ARC, mx, my, mz, sd(340 + links), w, 0, k, this.px[o], this.py[o] + this.ph[o] * 0.65, this.pz[o]);
      }
      if (this.litN < L.length) L[this.litN++] = i;
    }

    // ---- poison: the body boils. Thick bubbles swell out of it and burst, slime runs down, sour vapour rolls up over it
    if (v.ePoison[i] > 0 && own) {
      const sick = v.ePoison[i], lv = Math.min(1, sick / 5), wild = Math.min(1.6, 0.75 + sick * 0.07) * (0.6 + 0.4 * might), k = 0.6 + lv * 0.4;
      const near = this.score[i] > 0.02, n = Math.round((full ? Math.min(12, 4 + big) : near && rich ? 2 : 1) * wild);
      for (let d = 0; d < n; d++) {
        const h = hash2(i, 430 + d), hf = 0.18 + 0.78 * ((d + hash2(i, 440 + d)) / n); at(430 + d, hf, 1.0);
        const dx = pt[0] - x, dz = pt[2] - z, q = 1 / (hypot(dx, dz) || 1), r = Math.max(mn * 0.3, (0.15 + Hh * 0.045) * (0.6 + 0.8 * h)) * (0.7 + 0.3 * wild) * (1 + 0.6 * flare) * (h > 0.85 ? 1.5 : 1);
        if (r * 2 < mn * 1.7) this.put(SFX.BUBBLE, pt[0] + dx * q * r * 0.5, pt[1] + r * 0.4, pt[2] + dz * q * r * 0.5, sd(430 + d), r, 0.55 + 0.6 * h, 1, dx * q * r * 0.4, r * 0.4, dz * q * r * 0.4);
        else this.boil.add(BOIL.SKIN, pt[0], pt[1], pt[2], r, sd(430 + d), 0.55 + 0.6 * h, 1, dx * q * 0.8, 0.6, dz * q * 0.8);
      }
      for (let d = 0, m = full ? 3 : 1; d < m; d++) { at(400 + d, 0.3 + 0.35 * hash2(i, 410 + d), 1.1); this.put(SFX.DRIP, pt[0], pt[1], pt[2], sd(400 + d), Math.max(mn * 0.5, 0.2 + Hh * 0.03), pt[1] - v.eY[i], k); }
      // in a crowd every third one carries the cloud of its neighbours, and a wider one
      const share = crowd.share(x, z, 3), nv = full ? Math.min(5, Math.round(1 + big * 0.4)) : 1, w = (0.9 + Hh * 0.28) * (1 + 0.45 * (1 - share)) * (0.7 + 0.3 * wild);
      if (Hh > 4.5 || hash2(i, 459) < share) for (let d = 0; d < nv; d++) { at(460 + d, 0.05 + 0.25 * hash2(i, 470 + d), 1.1); this.put(SFX.VAPOUR, pt[0], pt[1], pt[2], sd(460 + d), Math.max(mn * 1.6, w), 0.6 + Hh * 0.25 * wild, 0.8 * k, -Math.sin(yaw) * 1.6, 0, -Math.cos(yaw) * 1.6); }
      this.put(SFX.SPLAT, x, v.eY[i] + 0.06, z, sd(480), Math.max(mn * 2, R * (1.5 + 0.8 * lv)), 0, 0.9, 0, 0, 0, 2);
    }

    // ---- bleed: dark drops running off the wounds, one more for every two stacks
    const bleed = v.eBleedN?.[i] ?? 0;
    if (bleed > 0) {
      const n = full ? Math.min(7, Math.round(1 + bleed * 0.5 + big * 0.12)) : 1;
      for (let d = 0; d < n; d++) {
        at(600 + d, 0.35 + 0.4 * hash2(i, 610 + d), 1.6);
        this.put(SFX.BLOOD, pt[0], pt[1], pt[2], sd(600 + d), Math.max(mn * 0.5, 0.24 + Hh * 0.02), pt[1] - v.eY[i], 1);
      }
      this.put(SFX.SPLAT, x + Math.sin(camA) * R * 0.6, v.eY[i] + 0.06, z + Math.cos(camA) * R * 0.6, sd(630), Math.min(2.6, R * (1.1 + 0.09 * bleed)), 0, 1);
    }

    // ---- curse: one small hex mark over the head, its ring filling as the stacks rise
    const curse = v.eCurse?.[i] ?? 0;
    if (curse > 0 && (pk === 0 || hash2(i, 9) < crowd.share(x, z, 12))) {
      const w = 0.62 + Hh * 0.07;
      this.put(SFX.HEX, x, y + Hh * 1.04 + 0.7 + w * 0.5, z, sd(620), w, 0, 1, 0, 0, 0, Math.min(1, curse / 10));
    }

    // ---- gravity: debris orbiting the waist, a dark swirl under it
    if ((v.eGrav?.[i] ?? 0) > 0 && own) {
      const n = pk > 0.3 ? +(hash2(i, 498) < crowd.share(x, z, 1)) : full ? Math.round(6 + big * 1.1) : rich ? 5 : 2, less = pk > 0.3 ? 0.65 : 1; // in a thick pack a few stones between them, or they would bury it
      for (let d = 0; d < n; d++) { // clods in three rings from the feet to over the head, turning against each other
        const h = hash2(i, 500 + d), ring = d % 3;
        this.put(SFX.DEBRIS, x, y + Hh * (0.08 + 0.42 * ring) + h * 0.4, z, sd(500 + d), Math.max(mn * 0.5, 0.2 + Hh * 0.04) * (0.6 + 0.8 * h) * boom * less, 0, 1, R * (1.35 - 0.2 * ring) + 0.3 + h * 0.3, Hh * 0.08, 0, (1.4 + h * 0.8) * (ring === 1 ? -1 : 1));
      }
      if (rich) this.put(SFX.SWIRL, x, v.eY[i] + 0.08, z, sd(520), R * 3.4 + 0.6, 0, 1);
    }
  }
}
