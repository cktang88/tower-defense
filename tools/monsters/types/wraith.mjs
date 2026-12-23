// Wraith (1.8 m): hooded, legless spectre of ice. A deep cowl with a black void and cold eye-lights under a crown
// of ice shards; a pale frost-white shroud, darker and denser at the core, that narrows below the waist into one
// fluted, fraying wisp trailing behind (translucent toward the tip, see the ghost material); long bony forearms
// with oversized hooked claws reaching out of torn sleeves.
import { humanoid } from '../rig.mjs';
import { P, Part, mat, hand, chain, bez, add, eul, DISP, fbm, noise3, smooth, tint, mx, lerp3, roll, teeth } from './_kit.mjs';

export default function wraith(opt = {}) {
  const L = {
    pelvis: [0, 1.0, -0.02], spine01: [0, 1.1, -0.02], spine02: [0, 1.25, 0.0], spine03: [0, 1.4, 0.03],
    neck: [0, 1.52, 0.08], head: [0, 1.58, 0.11],
    clav: [0.04, 1.49, 0.05], shoulder: [0.17, 1.48, 0.02], elbow: [0.5, 1.48, 0.0], wrist: [0.9, 1.48, 0.02],
    hip: [0.08, 0.96, 0.0], knee: [0.09, 0.58, 0.02], ankle: [0.09, 0.22, 0.0], ball: [0.09, 0.16, 0.08],
  };
  const rig = humanoid(L);
  // pale ice shroud: cold blue shadow in the folds and at the core, frost-white toward the tips and the hood
  const robe = mat(opt.hero ? 0x5f8fc0 : 0x182a4c, { id: 'robe',
    r: 0.85, name: 'robe', paint: (x, y, z, c) => {
      const core = smooth(0.3, 0.05, Math.hypot(x, z * 1.3)) * smooth(0.6, 1.2, y) * smooth(1.55, 1.3, y);
      let o = tint(c, opt.hero ? 0x486682 : 0x0e1a32, core * 0.6 + smooth(0.0, 0.5, fbm(x * 8, y * 14, z * 8, 2)) * 0.6);
      o = tint(o, 0xe4f2fa, smooth(1.5, 1.72, y) * (opt.hero ? 0.6 : 0.85)); // rime on the cowl: the head is the brightest part
      return tint(o, opt.hero ? 0xa8c4da : 0x263e62, smooth(0.7, 0.2, y) * (opt.hero ? 0.5 : 0.35)); // frosted tips, kept mid-value so the fuller hem holds on snow
    },
  });
  const dark = mat(0x05080c, { id: 'dark', r: 1 });
  const eyeM = mat(0x8af0ff, { id: 'eyeM', e: 3, r: 0.3 });
  const ice = mat(0xbfefff, { id: 'ice', e: 1.4, r: 0.2 });
  const boneM = mat(opt.hero ? 0x9cc4e4 : 0x9aa8b2, { id: 'boneM', r: 0.5, wear: 0.6, dirt: 1.2 });
  const claw = mat(0x1a2a3a, { id: 'claw', r: 0.3, paint: (x, y, z, c) => tint(c, 0x9fe8ff, 0.25) });
  const chainM = mat(0x5a6470, { id: 'chainM', r: 0.45, m: 0.7, wear: 0.8 });

  const body = new Part('body', { smooth: 30, share1: 1.5, fat1: 0.021 }); // bone arms are half a pixel wide at zoom 62 without it
  // cowl and torn mantle over the shoulders and upper chest only; below it the body is bare bone: a slim ribcage
  // and a spine column that thins into tattered strips (no robed belly)
  body.add(P.ell([0, 1.48, -0.01], [0.13, 0.06, 0.1], null, { bone: 'spine_03', mat: robe, k: 0.04 })); // narrow cowl collar
  body.add(P.ell([0, 1.4, -0.06], [0.12, 0.11, 0.06], null, { bone: 'spine_03', mat: robe, k: 0.03, disp: DISP.folds(0.008, 25), dispAmp: 0.008 })); // cowl falling down the back only
  for (let i = 0; i < 6; i++) { // ragged mantle hem: points hanging off the mantle
    const a = Math.PI + (i / 5 - 0.5) * 1.8, p0 = [Math.sin(a) * 0.11, 1.33, Math.cos(a) * 0.06 - 0.06]; // hem only behind
    body.add(chain([p0, add(p0, [Math.sin(a) * 0.02, -0.07 - (i % 2) * 0.04, -0.01])], 0.032, 0.012, { bone: 'spine_03', mat: robe, k: 0.02 }));
  }
  for (let i = 0; i < 5; i++) { // ribs: arcs from the spine round to the sternum, shrinking downward
    const y = 1.31 - i * 0.042, w = 0.13 - i * 0.012;
    body.pair((s2) => chain(bez([s2 * 0.02, y + 0.02, -0.06], [s2 * w * 1.15, y, -0.02], [s2 * 0.03, y - 0.05, 0.08], 5), 0.011, 0.008, { bone: 'spine_02', mat: boneM, k: 0.006 }));
  }
  body.add(P.cap([0, 1.33, 0.08], [0, 1.17, 0.075], 0.016, 0.012, { bone: 'spine_02', mat: boneM, k: 0.006 })); // sternum
  for (let i = 0; i < 9; i++) { // vertebrae, thinning toward the waist
    const y = 1.34 - i * 0.04, r = 0.03 - i * 0.0022;
    body.add(P.ell([0, y, -0.065], [r, r * 0.65, r], null, { bone: i < 4 ? 'spine_02' : 'spine_01', mat: boneM, k: 0.004 }));
  }
  // hood: shell with a deep dark opening, peak pulled forward
  const hb = { bone: 'Head' }, hc = [0, 1.62, 0.12];
  const h = (p) => add(hc, p);
  body.add(P.ell(h([0, 0.0, -0.02]), [0.13, 0.15, 0.15], eul(-0.25, 0, 0), { ...hb, mat: robe, k: 0.04 }));
  body.add(P.ell(h([0, 0.03, -0.06]), [0.125, 0.135, 0.125], null, { ...hb, mat: robe, k: 0.04 })); // full crown: the thin back of the hood opened up when decimated
  body.add(chain(bez(h([0, 0.12, 0.02]), h([0, 0.13, 0.12]), h([0, 0.06, 0.18]), 3), 0.05, 0.015, { ...hb, mat: robe, k: 0.03 })); // peak
  const hood = new Part('hood'); hood.prims = body.prims.slice(); // before the face is carved out
  body.add(P.ell(h([0, -0.03, 0.12]), [0.085, 0.11, 0.09], eul(-0.15, 0, 0), { op: 'sub', ...hb, mat: dark, k: 0.02 })); // the void
  if (!opt.hero) {
    body.add(P.ell(h([0, -0.04, 0.04]), [0.07, 0.09, 0.05], null, { ...hb, mat: dark, k: 0.01 })); // dark face plane at the back of the void
    body.pair((s) => P.ell(h([s * 0.032, -0.02, 0.09]), [0.016, 0.009, 0.006], eul(0, 0, s * -0.25), { ...hb, mat: eyeM })); // cold eyes
  } else { // deep in the cowl, a screaming skull of old ice and bone
    body.add(P.ell(h([0, -0.04, 0.035]), [0.075, 0.1, 0.05], null, { ...hb, mat: dark, k: 0.01 }));
    body.add(P.ell(h([0, 0.024, 0.066]), [0.058, 0.06, 0.055], null, { ...hb, mat: boneM }));
    body.add(P.ell(h([0, -0.036, 0.092]), [0.035, 0.034, 0.036], null, { ...hb, mat: boneM, k: 0.014 }));
    body.pair((s) => P.ell(h([s * 0.047, -0.03, 0.095]), [0.014, 0.026, 0.026], eul(0, s * 0.3, 0), { op: 'sub', ...hb, mat: dark, k: 0.012 })); // sunken cheeks
    body.pair((s) => P.ell(h([s * 0.0245, 0.004, 0.124]), [0.0195, 0.0165, 0.032], eul(0, 0, s * -0.25), { op: 'sub', ...hb, mat: dark, k: 0.005 }));
    body.pair((s) => P.ell(h([s * 0.0245, 0.002, 0.103]), [0.0095, 0.0075, 0.008], eul(0, 0, s * 0.25), { ...hb, mat: eyeM }));
    body.pair((s) => roll([h([s * 0.003, 0.012, 0.133]), h([s * 0.027, 0.03, 0.129]), h([s * 0.054, 0.018, 0.095])], 0.006, 0.0045, { mat: boneM, k: 0.012 }));
    body.pair((s) => roll([h([s * 0.02, -0.018, 0.129]), h([s * 0.047, -0.02, 0.116]), h([s * 0.057, -0.004, 0.07])], 0.0055, 0.004, { mat: boneM, k: 0.012 }));
    body.pair((s) => P.ell(h([s * 0.0062, -0.026, 0.133]), [0.0052, 0.0115, 0.012], eul(0, 0, s * 0.2), { op: 'sub', ...hb, mat: dark, k: 0.002 }));
    body.pair((s) => roll([h([s * 0.052, -0.02, 0.06]), h([s * 0.054, -0.125, 0.072]), h([s * 0.01, -0.13, 0.128])], 0.0105, 0.0072, { mat: boneM, k: 0.012 })); // jaw dropped wide
    body.add(teeth(h([0, -0.062, 0.124]), 7, 0.026, 0.02, -0.013, 0.0038, { mat: boneM }), teeth(h([0, -0.128, 0.128]), 7, 0.024, 0.02, 0.013, 0.0036, { mat: boneM }));
    for (let i = 0; i < 5; i++) body.add(P.cap(h([(i - 2) * 0.011, -0.134, 0.126 - Math.abs(i - 2) * 0.007]), h([(i - 2) * 0.012, -0.17 - ((i * 7) % 3) * 0.016, 0.13 - Math.abs(i - 2) * 0.006]), 0.0045, 0.0008, { ...hb, mat: ice })); // rime hanging from the chin
    // heavy rolled hem of the cowl round the opening, dipping to a point over the brow
    // hem of the cowl: a thin rolled edge lying on the hood's own surface round the opening
    const hoodZ = (x, y) => { let z = 0.32; while (z > 0 && hood.dist(x, y, z) > 0) z -= 0.002; return z; };
    const rim = Array.from({ length: 33 }, (_, i) => { const a = (i / 32) * Math.PI * 2, n = 1 + 0.05 * noise3(i * 0.8, 1, 2), x = Math.sin(a) * 0.09 * n, y = hc[1] - 0.03 + Math.cos(a) * 0.115 * n; return [x, y, hoodZ(x, y) - 0.002]; });
    body.add(chain(rim, 0.0085, 0.0085, { ...hb, mat: robe, k: 0.012, kc: 0.003 }));
  }
  body.add(P.ell(h([0, -0.1, -0.075]), [0.115, 0.13, 0.085], eul(0.2, 0, 0), { ...hb, mat: robe, k: 0.035 })); // nape of the hood, closed down to the cowl
  body.add(P.ell([0, 1.24, -0.085], [0.105, 0.16, 0.035], eul(0.08, 0, 0), { bone: 'spine_02', mat: robe, k: 0.03, disp: DISP.folds(0.005, 30), dispAmp: 0.005 })); // cloth over the lower back: bare vertebrae showed there as specks
  // ice-shard crown around the hood
  for (let i = 0; i < 9; i++) {
    const a = (i / 8 - 0.5) * 2.6, r = 0.14;
    const base = h([Math.sin(a) * r, 0.1 - Math.abs(Math.sin(a)) * 0.03, Math.cos(a) * r * 0.9 - 0.03]);
    const ht = (i === 4 ? 0.2 : i % 2 ? 0.1 : 0.15) * (1 - Math.abs(i / 8 - 0.5) * 0.5);
    body.add(chain([base, add(base, [Math.sin(a) * 0.04, ht, Math.cos(a) * 0.02])], 0.022, 0.002, { ...hb, mat: ice, k: 0.006 }));
  }
  // chain clasp across the chest
  if (!opt.hero) for (let i = 0; i <= 6; i++) body.add(P.torus([-0.12 + i * 0.04, 1.42 - Math.sin(i / 6 * Math.PI) * 0.05, 0.15], 1, 0.007, eul(0, 0, (i % 2) * 1.57 + 0.3), { bone: 'spine_03', mat: chainM }, [0.016, 0.016]));
  // skeletal arms in ragged sleeves; hooked claws
  body.pair((s, sd) => {
    const S = mx(L.shoulder, s), E = mx(L.elbow, s), W = mx(L.wrist, s);
    const ua = `upperarm_${sd}`, la = `lowerarm_${sd}`;
    return [
      P.cap([s * 0.05, 1.475, -0.02], S, 0.062, 0.05, { bone: `clavicle_${sd}`, mat: robe, k: 0.04, disp: DISP.folds(0.005, 30), dispAmp: 0.005 }), // mantle runs out over the shoulder: the arm grows from it
      P.cap(S, lerp3(S, E, 0.42), 0.052, 0.034, { bone: ua, mat: robe, k: 0.03, disp: DISP.folds(0.005, 30), dispAmp: 0.005 }), // torn sleeve
      P.sphere(S, 0.035, { bone: ua, mat: boneM, k: 0.008 }), // shoulder ball
      P.cap(S, E, 0.022, 0.018, { bone: ua, mat: boneM, k: 0.006 }), // humerus
      chain([add(S, [0, -0.01, 0]), add(lerp3(S, E, 0.5), [0, -0.06, -0.01]), add(lerp3(S, E, 0.7), [0, -0.12, -0.03])], 0.03, 0.006, { bone: ua, mat: robe, k: 0.01 }), // a rag of sleeve hanging off the arm
      P.sphere(add(E, [s * 0.02, 0, -0.02]), 0.03, { bone: la, mat: boneM, k: 0.008 }), // elbow knob
      P.cap(lerp3(E, W, 0.15), W, 0.022, 0.018, { bone: la, mat: boneM, k: 0.006 }), // radius
      P.cap(add(lerp3(E, W, 0.15), [0, -0.02, 0.016]), add(W, [0, -0.014, 0.014]), 0.016, 0.013, { bone: la, mat: boneM, k: 0.005 }), // ulna
      P.sphere(W, 0.026, { bone: la, mat: boneM, k: 0.006 }), // wrist knob
    ];
  });
  body.pair((s, sd) => hand(s, sd, L.wrist, { len: 0.09, palm: 0.045, fing: 0.012, flen: 0.18, n: 4, grip: 0.3, claw: 0.09 }, { mat: boneM, claw }));
  // ---- below the ribs: tattered strips hanging from a ring under the mantle and the spine's end, sweeping back and
  // fraying to points (translucent toward the tips, see the ghost material). Each strip is a thin curved ribbon,
  // split into overlapping lengths on the pelvis / thigh_l / calf_l chain, which the float bake trails behind.
  const shroud = new Part('shroud', { smooth: 30, floor: false, share: 1.6, share1: 1.3 }); // thin ribbons need budget or decimation shatters them
  const sweep = (y) => -0.55 * smooth(1.15, 0.1, y) ** 1.5; // a long trail streaming behind
  const strips = [];
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + 0.2, top = i % 2 ? 1.28 : 1.2, end = 0.12 + ((i * 37) % 11) * 0.035 + (Math.cos(a) > 0.3 ? 0.15 : 0);
    strips.push({ a, top, end, w: 0.1 + (i % 3) * 0.024 }); // broad rags: enough area to read at game zoom
  }
  strips.push({ a: Math.PI, top: 1.0, end: 0.2, w: 0.045, spine: true }); // the spine's own trailing rag
  const segsB = [[1.35, 0.78, 'pelvis'], [0.84, 0.44, 'thigh_l'], [0.5, 0.0, 'calf_l']];
  // up close every ribbon is a clean strip of cloth (hero.mjs), with more of them, and rags over the shoulders and arms
  const locks = [];
  if (opt.hero) {
    const bonesAt = (y) => { const a = smooth(0.92, 0.72, y), b = smooth(0.54, 0.34, y); return [['pelvis', 1 - a], ['thigh_l', a * (1 - b)], ['calf_l', a * b]].filter((q) => q[1] > 0.001); };
    let id = 0;
    for (const layer of [0, 1]) for (const st of strips.filter((q) => !q.spine)) {
      const a0 = st.a + layer * 0.22, top = st.top + 0.03 - layer * 0.02, end = Math.max(0.02, st.end + layer * 0.09), r = (y) => (0.125 - layer * 0.03) * (0.8 + 1.5 * smooth(1.15, 0.35, y)), n = 16;
      locks.push({ seed: id++, mat: robe, path: Array.from({ length: n + 1 }, (_, i) => {
        const t = i / n, y = top + (end - top) * t, lo = smooth(1.15, 0.4, y), a = a0 + 0.55 * Math.sin(y * 6 + a0 * 3) * lo;
        return { p: [Math.sin(a) * r(y), y, Math.cos(a) * r(y) + sweep(y)], n: [Math.sin(a + 0.4 * Math.sin(y * 3.2 + a0 * 2) * lo), 0.12, Math.cos(a + 0.4 * Math.sin(y * 3.2 + a0 * 2) * lo)], w: Math.max(0.0015, st.w * 0.66 * (1 - 0.75 * t ** 2.2) * (1 - 0.28 * Math.abs(Math.sin(y * 31 + a0 * 7)) * smooth(0.25, 0.8, t)) * smooth(1.02, 0.9, t)), bones: bonesAt(y) };
      }) });
    }
    const rag = (p, n, L, w, bone, d = [0, -1, 0]) => locks.push({ seed: id++, mat: robe, path: Array.from({ length: 8 }, (_, i) => { const t = i / 7, j = 0.02 * noise3(id * 1.7, t * 3, 0.5); return { p: add(p, [d[0] * L * t + n[0] * (0.02 * Math.sin(t * 3) + j), d[1] * L * t, d[2] * L * t + n[2] * (0.02 * Math.sin(t * 3) + j)]), n, w: Math.max(0.0012, w * (1 - 0.7 * t * t) * (1 - 0.3 * Math.abs(Math.sin(t * 17 + id))) * smooth(1.03, 0.85, t)), bones: [[bone, 1]] }; }) });
    for (let i = 0; i < 22; i++) { const a = (i / 22) * Math.PI * 2, r = [0.135, 0.105]; rag([Math.sin(a) * r[0], 1.465 + 0.012 * Math.cos(i * 2.3), Math.cos(a) * r[1] - 0.012], [Math.sin(a), 0.25, Math.cos(a)], 0.17 + 0.1 * Math.abs(noise3(i * 1.3, 2, 5)), 0.034, 'spine_03'); }
    for (const [s2, sd] of [[1, 'l'], [-1, 'r']]) for (let i = 0; i < 7; i++) { const t = 0.02 + i * 0.09, c = lerp3(mx(L.shoulder, s2), mx(L.elbow, s2), t); for (const f of [1, -1]) rag(add(c, [0, 0.03 - t * 0.02, f * 0.034]), [0, 0.2, f], 0.15 + 0.09 * Math.abs(noise3(i * 2.1, f, 3)), 0.026, `upperarm_${sd}`); }
  }
  for (const st of opt.hero ? [] : strips) {
    const rr = (y) => (st.spine ? 0.07 : 0.12) * (0.8 + 1.5 * smooth(1.15, 0.35, y)); // narrow under the ribs, flaring into a full hem
    const fn = (x, y, z) => {
      const lo = smooth(1.15, 0.4, y); // motion grows toward the hem
      const aa = st.a + 0.7 * Math.sin(y * 6 + st.a * 3) * lo; // sideways wave round the body
      const tw = 0.45 * Math.sin(y * 3.2 + st.a * 2) * lo; // ribbon twist
      const cx = Math.sin(aa) * rr(y), cz = Math.cos(aa) * rr(y) + sweep(y);
      const dx = x - cx, dz = z - cz;
      const r0 = dx * Math.sin(aa) + dz * Math.cos(aa), t0 = dx * Math.cos(aa) - dz * Math.sin(aa);
      const dr = r0 * Math.cos(tw) - t0 * Math.sin(tw), dt = r0 * Math.sin(tw) + t0 * Math.cos(tw);
      const u = smooth(st.top, st.end, y); // 0 at the top, 1 at the tip
      const w = st.w * (1 - 0.45 * u * u) * (1 - 0.2 * Math.abs(Math.sin(y * 23 + st.a * 7))); // soft taper, ragged edge // tapering, ragged edges
      return Math.max(Math.abs(dr) - 0.008, Math.abs(dt) - w * 0.5, y - st.top, st.end - y) * 0.8;
    };
    for (const [y0, y1, bone] of segsB) {
      const hi = Math.min(y0, st.top), lo = Math.max(y1, st.end);
      if (hi <= lo) continue;
      shroud.add(P.fn((x, y, z) => Math.max(fn(x, y, z), y - hi, lo - y), [-0.3, lo - 0.02, -0.6, 0.3, hi + 0.02, 0.3], { bone, mat: robe, k: 0 }));
    }
  }
  return {
    kind: 'wraith', height: 1.8, rig, voxel: 0.0045,
    parts: opt.hero ? [body] : [body, shroud], locks,
    hero: { pupil: 'none', wrinkle: 0, weave: 0, cold: true, tris: 15000 }, // close-up maps (hero-paint.mjs)
    refHeight: 1.9219, // the baked clips know this height
    lod0: 7200, lod1: 1350, gradLo: 0.5, gradTop: 0.9,
    anim: { float: { legs: 0.4, knee: 0.22, reach: 1.3, spread: -0.15, trail: 0.2, sway: 0.09 } },
  };
}
