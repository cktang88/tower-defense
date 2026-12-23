// One instanced draw for every short-lived or attached element sign that is not a mesh: coin glints, the pile timer,
// the rewind glyph and dial, the shove wave, the jolt collar, spores, the guard spark, the Furious aura and the
// reaction rings. Refilled every frame (begin / add / commit); the CPU passes the age, all shapes are closed-form.
//
// Shape language, so the elements never read alike: gold = round and four-pointed; arcane = dials, ticks and beads;
// gravity = dark crescents and chevrons; lightning = zigzags; venom = blobs and spores; fury = ragged upward teeth.
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { InstPool } from '../horde/pool';
import { getNoiseTexture } from '../environment/noiseTex';
import { ss, addGain, pane, rim, PAD } from '../fx/tslutil';
import { flameHeat, flipOn } from '../fx/flame';
import { elementTime } from './ground';

type N = any;
const {
  Fn, If, attribute, positionGeometry, cameraPosition, cameraWorldMatrix, uv, vec2, vec3, vec4, float, sin, cos, fract, floor, abs, max, min, pow, exp,
  length, atan, normalize, cross, mix, step, texture, saturate,
} = TSL as N;
const TAU = Math.PI * 2;

export const MARK = {
  GLINT: 0, TIMER: 1, GLYPH: 2, FURY: 3, FURYRING: 4, WAVE: 5, COLLAR: 6, DIAL: 7, LINK: 8, CHEVRON: 9, SPORE: 10, GUARD: 11, SLAM: 12, WIRE: 13, FLARE: 14, PUFF: 15, BROW: 16, VEIL: 17, HUSH: 18, UNSEEN: 19, RESIST: 20,
} as const;
/** most marks in one frame; the signs added last lose out */
export const MARK_CAP = 1200;
const FLAT: number[] = [MARK.TIMER, MARK.FURYRING, MARK.WAVE, MARK.COLLAR, MARK.DIAL, MARK.SLAM, MARK.WIRE, MARK.FLARE, MARK.HUSH];

/** the seven element symbols, in ELEMENT_INDEX order, as rough signed distances: q in -0.5..0.5, negative inside */
function symbol(q: N, el: N): N {
  const d: N = float(1).toVar(), x: N = q.x, y: N = q.y, r: N = length(q).toVar(), ang: N = atan(y, x).toVar();
  const box = (cx: number, cy: number, hx: number, hy: number): N => max(abs(x.sub(cx)).sub(hx), abs(y.sub(cy)).sub(hy));
  const el_ = (k: number): N => abs(el.sub(k)).lessThan(0.5);
  // flame: three tongues and a hollow heart
  const tongue = (cx: number, wd: number, foot: number, tip: number, lean: number): N => {
    const t = saturate(y.sub(foot).div(tip - foot)).toVar();
    return max(abs(x.sub(cx).sub(t.mul(t).mul(lean))).sub(pow(t.add(0.001), 0.5).mul(float(1).sub(t)).mul(2.6 * wd)), max(y.sub(tip), float(foot).sub(y)));
  };
  If(el_(0), () => { d.assign(max(min(tongue(0.02, 0.27, -0.48, 0.5, -0.06), min(tongue(-0.2, 0.17, -0.44, 0.2, -0.12), tongue(0.21, 0.17, -0.44, 0.3, 0.1))), tongue(0.02, 0.1, -0.5, 0.02, 0.05).negate())); });
  // snowflake
  If(el_(1), () => {
    const f = abs(fract(ang.div(TAU / 6).add(0.0)).sub(0.5)).mul(TAU / 6), qx = r.mul(cos(f)), qy = r.mul(sin(f));
    d.assign(min(max(qy.sub(0.05), qx.sub(0.5)), max(abs(qx.sub(0.23).sub(qy)).mul(0.7071).sub(0.05), qy.sub(0.17))));
  });
  // bolt: two slabs that overlap in the middle
  If(el_(2), () => {
    const up = max(abs(x.sub(y.mul(0.4)).add(0.06)).sub(0.15), abs(y.sub(0.21)).sub(0.29));
    const lo = max(max(x.sub(y.mul(0.72)).sub(0.23), y.mul(0.2).sub(0.07).sub(x).sub(0.0)), max(y.sub(0.05), float(-0.52).sub(y)));
    d.assign(min(up, lo));
  });
  // whirl
  If(el_(3), () => { d.assign(max(max(cos(ang.mul(3).sub(r.mul(11))).negate().mul(r).mul(0.3).sub(0.01), r.sub(0.5)), float(0.09).sub(r))); });
  // skull
  If(el_(4), () => {
    const skull = min(length(q.sub(vec2(0, 0.1))).sub(0.37), box(0, -0.3, 0.21, 0.18)), eyes = length(vec2(abs(x).sub(0.155), y.sub(0.04))).sub(0.105);
    d.assign(max(skull, max(eyes.negate(), max(float(0.028).sub(abs(abs(x).sub(0.075))), y.add(0.3)).negate())));
  });
  // prism: a hollow triangle with a ray through it
  If(el_(5), () => {
    const tri = max(abs(x).mul(0.87).add(y.mul(0.5)).sub(0.23), y.negate().sub(0.36));
    d.assign(min(abs(tri.add(0.05)).sub(0.055), max(abs(y.sub(x.mul(0.35)).add(0.05)).sub(0.045), abs(x).sub(0.5))));
  });
  // coin with a square hole
  If(el_(6), () => { d.assign(max(max(r.sub(0.44), float(0.026).sub(abs(r.sub(0.33)))), box(0, 0, 0.1, 0.1).negate())); });
  return d;
}

function markMaterial(): THREE.NodeMaterial {
  const iPos: N = attribute('iPos', 'vec4'), iSz: N = attribute('iSz', 'vec4'), iDir: N = attribute('iDir', 'vec4'), T: N = elementTime;
  const m = new THREE.NodeMaterial();
  m.transparent = true; m.depthWrite = false; m.side = THREE.DoubleSide; m.forceSinglePass = true;
  m.blending = THREE.CustomBlending; // premultiplied: alpha 0 adds, alpha 1 covers
  m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor;
  m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  const P: N = iPos.xyz, seed: N = iPos.w, w: N = iSz.x, h: N = iSz.y, kind: N = iSz.z, k: N = iSz.w, D: N = iDir.xyz, age: N = iDir.w;
  const is = (...ks: number[]): N => ks.map((q) => step(abs(kind.sub(q)), 0.5)).reduce((a: N, b: N) => a.add(b)).greaterThan(0.5);

  m.positionNode = Fn(() => {
    const c: N = positionGeometry.xy.mul(PAD).toVar();
    const toCam: N = normalize(cameraPosition.sub(P)).toVar();
    const R: N = cameraWorldMatrix.mul(vec4(1, 0, 0, 0)).xyz.toVar(), U: N = cameraWorldMatrix.mul(vec4(0, 1, 0, 0)).xyz.toVar();
    const out: N = P.add(toCam.mul(w.mul(0.2))).add(R.mul(c.x.mul(w))).add(U.mul(c.y.mul(h))).toVar(); // billboard
    If(is(...FLAT), () => {
      // flat on the ground; local y points along D (0,0 = no turn)
      const fz = normalize(vec2(D.x, D.z).add(vec2(0, 1e-5)));
      out.assign(P.add(vec3(fz.y.mul(c.x).add(fz.x.mul(c.y)), 0, fz.y.mul(c.y).sub(fz.x.mul(c.x))).mul(w)));
    });
    // the aura stands behind the body as the camera sees it, so it only ever shows as a rim round the silhouette
    If(is(MARK.FURY), () => { out.assign(P.sub(vec3(toCam.x, 0, toCam.z).normalize().mul(D.x)).add(R.mul(c.x.mul(w))).add(normalize(vec3(0, 0.7, 0).add(U)).mul(c.y.add(0.42).mul(h)))); });
    If(is(MARK.LINK), () => {
      const along = D.sub(P), side = normalize(cross(along, toCam));
      const u = c.y.add(0.5);
      out.assign(P.add(along.mul(u)).add(vec3(0, sin(u.mul(Math.PI)).mul(h), 0)).add(side.mul(c.x.mul(w))));
    });
    return out;
  })();

  m.fragmentNode = Fn(() => {
    const q0: N = uv().sub(0.5).toVar(), c: N = q0.mul(PAD).toVar(), r: N = length(c).mul(2).toVar(), ang: N = atan(c.y, c.x).toVar();
    const rgb: N = vec3(0).toVar(), a: N = float(0).toVar();
    const nz = (p: N): N => texture(getNoiseTexture(), p).level(1);
    const band = (d: N, wd: N | number): N => { const q = d.div(wd); return exp(q.mul(q).negate()); };
    const outFade: N = float(1).sub(age).toVar();
    const blaze: N = flameHeat(c.x, c.y.add(0.5), seed, T).toVar(); // outside of any If: it needs to know how large it is
    If(is(MARK.GLINT), () => {
      const tw = pow(max(sin(T.mul(3.2).add(seed.mul(60))), 0), 8);
      const rays = pow(abs(cos(ang.mul(2))), 36).mul(max(float(1).sub(r), 0)).mul(1.5).add(exp(r.mul(r).mul(-45)).mul(1.4));
      rgb.assign(vec3(1.7, 1.15, 0.35).mul(rays).mul(tw).mul(addGain));
    });
    If(is(MARK.TIMER), () => {
      // time left on a pile: a thin gold arc on a dark groove
      const lit = step(abs(ang).div(Math.PI), age);
      const line = ss(0.045, 0.025, abs(r.sub(0.88)));
      a.assign(line.mul(0.7)); rgb.assign(mix(vec3(0.05, 0.03, 0.01), vec3(1.3, 0.8, 0.14), lit).mul(line).mul(0.9));
    });
    If(is(MARK.GLYPH), () => {
      // a small hourglass in a dark lozenge: this foe has spent its rewind
      const loz = abs(c.x).add(abs(c.y)).mul(2);
      const disc = ss(1, 0.9, loz), rim = ss(0.08, 0.03, abs(loz.sub(0.87)));
      const gl = ss(0.03, 0, abs(c.x).sub(abs(c.y).mul(0.62).add(0.025))).mul(ss(0.235, 0.215, abs(c.y)));
      a.assign(disc.mul(0.88)); rgb.assign(vec3(0.05, 0.012, 0.1).mul(a).add(vec3(1.0, 0.4, 1.75).mul(max(gl, rim)).mul(disc)));
    });
    // Furious: the same recorded fire as everything that burns, in crimson: a dark smoking tip, a bright root
    If(is(MARK.FURY, MARK.BROW), () => {
      const y = c.y.add(0.5), n = nz(vec2(c.x.mul(0.5).add(seed), y.mul(0.35).sub(T.mul(0.5)))).toVar(), foot = ss(0, 0.16, y.sub(c.x.mul(c.x).mul(0.8)));
      const plain = ss(0, 0.5, float(0.95).sub(y).sub(abs(c.x).mul(1.5)).add(n.x.sub(0.5).mul(0.7))).mul(ss(0.5, 0.3, abs(c.x))); // until the pictures are in
      const h = mix(plain, blaze, flipOn).mul(foot).toVar(), cover = ss(0.03, 0.35, h), hot = ss(0.14, 0.6, h).mul(ss(0.7, 0.05, y));
      const smoke = ss(0.35, 0.75, y).mul(ss(1.02, 0.8, y)).mul(ss(0.42, 0.62, n.x)).mul(ss(0.36, 0.1, abs(c.x))).mul(cover.oneMinus());
      rgb.assign(mix(vec3(0.5, 0.0, 0.025), vec3(1.9, 0.1, 0.07), ss(0.04, 0.3, h)).add(vec3(0.5, 0.85, 0.32).mul(hot)).mul(cover).mul(mix(float(1), addGain, 0.7)).mul(mix(float(1), float(0.55), y)).add(vec3(0.02, 0.006, 0.008).mul(smoke)));
      a.assign(cover.mul(0.7).add(smoke.mul(0.45)));
    });
    If(is(MARK.FURYRING), () => { // coals glowing round the feet, licking outward
      const n = nz(vec2(c.x.mul(0.55).add(seed), c.y.mul(0.55).sub(T.mul(0.12)))).toVar(), rr = r.add(n.x.sub(0.5).mul(0.7));
      const inside = ss(0.3, 0.66, rr).mul(ss(1, 0.62, rr)).mul(ss(1, 0.85, r)).toVar(), coal = ss(0.5, 0.78, nz(vec2(c.y.mul(1.7).sub(T.mul(0.16)), c.x.mul(1.7).add(seed))).x);
      a.assign(inside.mul(0.38)); rgb.assign(vec3(0.3, 0.004, 0.012).mul(inside).add(vec3(1.5, 0.16, 0.06).mul(coal).mul(inside).mul(inside)));
    });
    If(is(MARK.WAVE), () => {
      // gravity's shove: three dark crescents racing along the throw, lit violet on the leading edge
      const q = vec2(c.x, c.y.add(0.28)).mul(2), rr = length(q), fwd = ss(0.15, 0.75, q.y.div(max(rr, 0.001)));
      const sum: N = float(0).toVar(), lead: N = float(0).toVar();
      for (let i = 0; i < 3; i++) {
        const f = saturate(age.mul(1.35).sub(i * 0.16)), R0 = f.mul(1.25).add(0.12);
        const on = ss(0, 0.08, f).mul(ss(1, 0.6, f));
        sum.addAssign(ss(0.15, 0.02, abs(rr.sub(R0))).mul(on)); lead.addAssign(band(rr.sub(R0.add(0.09)), 0.035).mul(on));
      }
      a.assign(saturate(sum).mul(fwd).mul(0.85)); rgb.assign(vec3(0.03, 0.005, 0.08).mul(a).add(vec3(0.75, 0.35, 1.9).mul(lead).mul(fwd)));
    });
    If(is(MARK.COLLAR), () => {
      // lightning gathering in a tower: a jagged hoop that re-cuts itself nine times a second
      const tq = floor(T.mul(9).add(seed.mul(7)));
      const j = nz(vec2(ang.mul(3 / TAU).add(tq.mul(0.37)), tq.mul(0.211).add(seed))).toVar(), zig = abs(fract(ang.mul(9 / TAU).add(tq.mul(0.31))).sub(0.5));
      const d = abs(r.sub(float(0.78).add(j.x.sub(0.5).mul(0.3)).add(zig.sub(0.25).mul(0.22))));
      const core = band(d, 0.028), halo = band(d, 0.11);
      a.assign(halo.mul(0.85)); rgb.assign(vec3(2.1, 1.7, 0.35).mul(core).add(vec3(0.5, 0.42, 1.2).mul(halo).mul(0.45)));
    });
    If(is(MARK.DIAL), () => {
      // a clock face on the ground, hands sweeping backwards
      const tick = step(abs(fract(ang.mul(12 / TAU)).sub(0.5)), 0.09), long = step(abs(fract(ang.mul(4 / TAU).add(0.5)).sub(0.5)), 0.05);
      const hand = (t0: N, len: number, wd: number): N => { const dx = cos(t0), dy = sin(t0); const al = c.x.mul(dx).add(c.y.mul(dy)), ac = abs(c.x.mul(dy).sub(c.y.mul(dx))); return ss(wd, wd * 0.5, ac).mul(step(0, al)).mul(ss(len, len - 0.03, al)); };
      const sweep = float(1).sub(age).mul(float(1).sub(age)).mul(9);
      const ring = band(r.sub(0.92), 0.03).add(band(r.sub(0.62), 0.018).mul(0.7));
      const ink = max(ring, max(tick.mul(ss(0.7, 0.74, r)).mul(ss(0.88, 0.84, r)), long.mul(ss(0.66, 0.7, r)).mul(ss(0.9, 0.86, r)))).add(hand(sweep, 0.42, 0.02)).add(hand(sweep.mul(0.35).add(1), 0.27, 0.03));
      a.assign(ss(1, 0.94, r).mul(0.45)); rgb.assign(vec3(0.045, 0.01, 0.1).mul(a).add(vec3(1.05, 0.4, 1.9).mul(saturate(ink)).mul(ss(1.02, 0.97, r))));
    });
    If(is(MARK.LINK), () => {
      // beads running back along the way it is sent
      const u = c.y.add(0.5), x = abs(c.x.mul(2)), bead = fract(u.mul(h.mul(0).add(9)).sub(T.mul(3.2)));
      const b = ss(1, 0.35, length(vec2(x, bead.sub(0.5).mul(2.2)))), line = band(x, 0.16);
      a.assign(max(line, b).mul(0.8)); rgb.assign(vec3(1.05, 0.42, 1.9).mul(b.mul(1.1).add(line.mul(0.5))));
      const ends = ss(0, 0.05, u).mul(ss(1, 0.95, u)); a.mulAssign(ends); rgb.mulAssign(ends);
    });
    If(is(MARK.CHEVRON), () => {
      // three chevrons falling: held down
      const y = c.y.add(0.5).add(T.mul(0.9)), v = fract(y.mul(3).sub(abs(c.x).mul(1.5)));
      const bar = ss(0.12, 0.2, v).mul(ss(0.56, 0.48, v)).mul(ss(0.42, 0.37, abs(c.x))).mul(ss(0, 0.15, c.y.add(0.5))).mul(ss(1, 0.8, c.y.add(0.5)));
      a.assign(bar.mul(0.9)); rgb.assign(mix(vec3(0.06, 0.02, 0.16), vec3(0.75, 0.4, 1.8), ss(0.3, 0.5, v)).mul(bar));
    });
    If(is(MARK.SPORE), () => {
      // a sac bursting: seven spores thrown out of a sour puff
      const gr = float(1).sub(outFade.mul(outFade));
      const sec = ang.mul(7 / TAU).add(seed.mul(3)), id = floor(sec), fr = fract(sec).sub(0.5);
      const rr = gr.mul(float(0.55).add(fract(id.mul(0.618).add(seed)).mul(0.35))).add(0.05);
      const spore = ss(0.1, 0.06, length(vec2(fr.mul(r).mul(0.9), r.sub(rr))));
      const puff = ss(1, 0.1, r.add(nz(c.mul(0.4).add(seed)).x.sub(0.5).mul(1.2)).div(gr.mul(0.8).add(0.15))).mul(0.55);
      a.assign(max(spore.mul(0.95), puff).mul(outFade)); rgb.assign(mix(vec3(0.16, 0.22, 0.01), vec3(0.75, 0.95, 0.12), spore).mul(a));
    });
    If(is(MARK.GUARD), () => {
      // a blow caught on a shield: a small steel escutcheon struck bright, with a hard cross-spark
      const sx = abs(c.x), bot = ss(0.02, 0, c.y.negate().sub(float(0.3).sub(sx.mul(sx).mul(4.2)))), body = ss(0.23, 0.21, sx).mul(ss(0.26, 0.24, c.y)).mul(bot);
      const inner = ss(0.17, 0.15, sx).mul(ss(0.2, 0.18, c.y)).mul(ss(0.02, 0, c.y.negate().sub(float(0.22).sub(sx.mul(sx).mul(5)))));
      const spark = pow(abs(cos(ang.mul(2).add(0.6))), 60).mul(max(float(1).sub(r), 0)).mul(outFade).mul(2);
      a.assign(body.mul(outFade)); rgb.assign(mix(vec3(1.1, 0.95, 0.7), vec3(0.1, 0.16, 0.28), inner).mul(body).mul(outFade).add(vec3(1.8, 1.5, 0.9).mul(spark)));
    });
    If(is(MARK.SLAM), () => {
      // dragged to earth: spikes driven inwards to a dark hub
      const sp = abs(fract(ang.mul(10 / TAU).add(seed)).sub(0.5)).mul(2), inR = age.mul(0.75).add(0.1);
      const spike = ss(0, 0.25, sp.sub(r.sub(inR).div(0.62).oneMinus().clamp(0, 1).mul(0.85))).mul(ss(inR, inR.add(0.06), r)).mul(ss(1, 0.9, r)).toVar();
      const hub = ss(0.4, 0.1, r).mul(0.8);
      a.assign(max(spike.mul(0.9), hub).mul(ss(1, 0.6, age))); rgb.assign(mix(vec3(0.03, 0.005, 0.09), vec3(0.72, 0.38, 1.8), spike.mul(ss(0.35, 0.95, r))).mul(a));
    });
    If(is(MARK.WIRE), () => {
      // current earthing itself: forked bolts crawling out over the ground
      const tq = floor(T.mul(9)), sec = ang.mul(6 / TAU), id = floor(sec);
      const off = nz(vec2(r.mul(0.3).add(id.mul(0.37)), tq.mul(0.13).add(id.mul(0.71)).add(seed))).x.sub(0.5).mul(1.5);
      const d = abs(fract(sec).sub(0.5).sub(off.mul(ss(0, 0.3, r)))).mul(r);
      const reach = ss(0, 0.45, age).mul(0.95).add(0.05), on = ss(reach, reach.sub(0.12), r).mul(ss(1, 0.55, age));
      const core = band(d, 0.022).mul(on), halo = band(d, 0.085).mul(on);
      a.assign(halo.mul(0.5)); rgb.assign(vec3(2.0, 1.8, 0.7).mul(core).add(vec3(0.3, 0.45, 1.7).mul(halo).mul(0.6)));
    });
    If(is(MARK.FLARE), () => {
      // plague going up: a green rim chased by fire
      const e = float(1).sub(outFade.mul(outFade)).mul(0.9), n = nz(vec2(ang.mul(3 / TAU), T.mul(0.3).add(seed))).x.sub(0.5).mul(0.22);
      const fr2 = band(r.sub(e).add(n), 0.05), fire = ss(e.sub(0.42), e.sub(0.02), r.add(n)).mul(ss(e, e.sub(0.04), r.add(n)));
      a.assign(max(fr2, fire).mul(0.6).mul(ss(1, 0.6, age))); rgb.assign(vec3(1.0, 1.35, 0.1).mul(fr2).add(mix(vec3(0.7, 0.08, 0.01), vec3(1.9, 0.8, 0.1), fire).mul(fire)).mul(ss(1, 0.6, age)));
    });
    If(is(MARK.PUFF), () => {
      const gr = float(1).sub(outFade.mul(outFade));
      const n = nz(c.mul(0.35).add(vec2(seed.mul(3), seed))).x, d = ss(1, 0.2, r.add(n.sub(0.5).mul(1.4)).div(gr.mul(0.7).add(0.3))).mul(outFade);
      a.assign(d.mul(0.7)); rgb.assign(mix(D, vec3(1), saturate(c.y.add(0.2)).mul(0.4)).mul(a)); // D is the colour
    });
    If(is(MARK.VEIL), () => {
      // one roll of censer smoke: grey violet, thin enough to count heads through. prm turns it
      const s1 = sin(age), c1 = cos(age), q = vec2(c.x.mul(c1).sub(c.y.mul(s1)), c.x.mul(s1).add(c.y.mul(c1)));
      const n = nz(q.mul(0.3).add(vec2(seed.mul(3.3), seed.mul(1.7).add(T.mul(0.02))))).x, d = ss(1, 0.25, r.add(n.sub(0.5).mul(1.5))).mul(ss(1, 0.7, r));
      a.assign(d.mul(0.4)); rgb.assign(mix(vec3(0.1, 0.08, 0.17), vec3(0.52, 0.45, 0.72), saturate(n.mul(1.6).sub(0.3).add(c.y.mul(0.6)))).mul(a));
    });
    If(is(MARK.HUSH), () => {
      // the hem of the smoke snapping shut
      const R0 = outFade.mul(outFade).mul(0.92), ring = band(r.sub(R0), 0.05).mul(ss(1, 0.8, age));
      a.assign(ring.mul(0.8)); rgb.assign(vec3(0.62, 0.5, 0.95).mul(ring));
    });
    If(is(MARK.UNSEEN), () => {
      // an eye struck through: towers far away cannot see in here
      const lid = float(0.2).sub(c.x.mul(c.x).mul(1.15)), eye = ss(0.035, 0.012, abs(abs(c.y).sub(lid))).mul(ss(0.42, 0.4, abs(c.x)));
      const pupil = ss(0.1, 0.075, length(c)), sl = abs(c.x.sub(c.y)).mul(0.7071), slash = ss(0.045, 0.025, sl).mul(ss(0.46, 0.43, r.mul(0.5))), gapS = ss(0.085, 0.07, sl);
      const ink = max(max(eye, pupil).mul(float(1).sub(gapS)), slash), back = ss(0.5, 0.4, length(c.mul(vec2(1, 1.35)))).mul(0.55);
      a.assign(max(ink, back)); rgb.assign(vec3(0.05, 0.04, 0.09).mul(back).mul(float(1).sub(ink)).add(vec3(0.8, 0.72, 1.05).mul(ink)));
    });
    If(is(MARK.RESIST), () => {
      // geared against this element (resist.ts): its symbol lands on an iron cap, cracks and falls off in two. seed = element, D = its colour
      const hit = 0.15, f = saturate(age.div(hit)), t = saturate(age.sub(hit + 0.07).div(1 - hit - 0.07)).toVar(); // it lies whole for a moment
      const zig = (y: N): N => abs(fract(y.mul(5)).sub(0.5)).sub(0.25).mul(0.13);
      const S = 0.52, p = c.sub(vec2(0, float(0.19).sub(f.mul(f).mul(0.09)))).div(S).toVar();
      const fly = float(1).sub(float(1).sub(t).mul(float(1).sub(t)));
      // unequal on purpose (two mirrored halves read as a pair of eyes): the right one is flicked up and away, the left one slides off the cap
      const side = step(zig(p.y), p.x).mul(2).sub(1).toVar(), R = side.mul(0.5).add(0.5), jolt = step(0.001, t).mul(0.06);
      const ox = mix(fly.mul(-0.3).sub(jolt), fly.mul(0.36).add(jolt), R), oy = mix(t.mul(t).mul(-0.62), t.mul(1.05).sub(t.mul(t).mul(0.9)), R);
      const o = p.sub(vec2(ox, oy)), an = mix(fly.mul(-0.75), fly.mul(1.9), R), s1 = sin(an), c1 = cos(an);
      const q = vec2(o.x.mul(c1).sub(o.y.mul(s1)), o.x.mul(s1).add(o.y.mul(c1))).toVar();
      const cut = side.mul(q.x.sub(zig(q.y))).negate().sub(float(0.5).mul(step(t, 0.001))); // whole until it lands
      const d = max(symbol(q, seed), cut), on = ss(1, 0.62, age);
      const ink = ss(0.02, -0.02, d).mul(on), line = ss(0.1, 0.06, d).mul(on);
      const ash = ss(0.35, 0.9, t);
      // the cap: a thick iron arc, struck pale for an instant
      const e = c.sub(vec2(0, float(-0.86).sub(ss(0.12, 0.2, age).mul(ss(0.45, 0.2, age)).mul(0.035)))), er = length(e), ea = abs(e.x).div(max(e.y, 0.01));
      const cd = max(abs(er.sub(0.62)).sub(0.04), ea.sub(0.62).mul(0.5)), con = ss(0, 0.06, age).mul(ss(1, 0.6, age));
      const cap = ss(0.01, -0.01, cd).mul(con), cline = ss(0.035, 0.02, cd).mul(con), pale = ss(0.1, hit, age).mul(ss(0.5, 0.2, age));
      const iron = mix(vec3(0.13, 0.135, 0.15), vec3(0.62, 0.63, 0.66), pale).mul(ss(0.56, 0.66, er).mul(0.7).add(0.45));
      const dark = vec3(0.012, 0.012, 0.016);
      rgb.assign(mix(dark.mul(cline), iron, cap)); a.assign(cline);
      rgb.assign(mix(rgb.mul(float(1).sub(line)).add(dark.mul(line)), mix(D.mul(0.95).add(0.02), vec3(0.16, 0.155, 0.15), ash), ink)); a.assign(max(a, line));
    });
    // clouds and waves thin out before the border, drawn signs keep their strength up to it
    return vec4(rgb, a).mul(k).mul(is(MARK.PUFF, MARK.VEIL, MARK.SPORE, MARK.WAVE).select(rim(max(abs(q0.x), abs(q0.y)).mul(2)), pane(q0)));
  })();
  return m;
}

export class Marks {
  readonly pool = new InstPool(new THREE.PlaneGeometry(1, 1), ['iPos', 'iSz', 'iDir'], markMaterial(), 256);
  constructor(scene: THREE.Object3D) { this.pool.mesh.name = 'element-marks'; this.pool.mesh.renderOrder = 7; scene.add(this.pool.mesh); }
  /** signs worn by foes leave this much room for the short scenes added after them */
  private limit = MARK_CAP;
  begin() { this.pool.count = 0; this.limit = MARK_CAP - 300; }
  /** call once the foes are done */
  open() { this.limit = MARK_CAP; }
  /** w, h: size in metres (flat marks use w); k: strength; d: direction, end point or colour; prm: age 0..1 or a level */
  add(kind: number, x: number, y: number, z: number, seed: number, w: number, h: number, k: number, dx = 0, dy = 0, dz = 1, prm = 0) {
    const n = this.pool.count;
    if (n >= this.limit || !this.pool.ensure(n)) return;
    this.pool.count++;
    const A = this.pool.data, o = n * 12;
    A[o] = x; A[o + 1] = y; A[o + 2] = z; A[o + 3] = seed; A[o + 4] = w; A[o + 5] = h; A[o + 6] = kind; A[o + 7] = k; A[o + 8] = dx; A[o + 9] = dy; A[o + 10] = dz; A[o + 11] = prm;
  }
  commit() { this.pool.commit(); }
}
