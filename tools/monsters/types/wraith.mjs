// Wraith (1.8 m): hooded, legless spectre of ice. A deep cowl with a black void and cold eye-lights under a crown
// of ice shards; a pale frost-white shroud, darker and denser at the core, that narrows below the waist into one
// fluted, fraying wisp trailing behind (translucent toward the tip, see the ghost material); long bony forearms
// with oversized hooked claws reaching out of torn sleeves.
import { humanoid } from '../rig.mjs';
import { P, Part, mat, hand, chain, bez, add, eul, DISP, fbm, noise3, smooth, tint, mx, lerp3 } from './_kit.mjs';

export default function wraith() {
  const L = {
    pelvis: [0, 1.0, -0.02], spine01: [0, 1.1, -0.02], spine02: [0, 1.25, 0.0], spine03: [0, 1.4, 0.03],
    neck: [0, 1.52, 0.08], head: [0, 1.58, 0.11],
    clav: [0.04, 1.49, 0.05], shoulder: [0.17, 1.48, 0.02], elbow: [0.5, 1.48, 0.0], wrist: [0.9, 1.48, 0.02],
    hip: [0.08, 0.96, 0.0], knee: [0.09, 0.58, 0.02], ankle: [0.09, 0.22, 0.0], ball: [0.09, 0.16, 0.08],
  };
  const rig = humanoid(L);
  // pale ice shroud: cold blue shadow in the folds and at the core, frost-white toward the tips and the hood
  const robe = mat(0xc4d6e4, { id: 'robe',
    r: 0.85, name: 'robe', paint: (x, y, z, c) => {
      const core = smooth(0.3, 0.05, Math.hypot(x, z * 1.3)) * smooth(0.6, 1.2, y) * smooth(1.55, 1.3, y);
      let o = tint(c, 0x5a7894, core * 0.6 + smooth(0.25, 0.7, fbm(x * 8, y * 14, z * 8, 2)) * 0.35);
      return tint(o, 0xa8c4da, smooth(0.7, 0.2, y) * 0.4); // frosted tips, kept mid-value so the fuller hem holds on snow
    },
  });
  const dark = mat(0x05080c, { id: 'dark', r: 1 });
  const eyeM = mat(0x8af0ff, { id: 'eyeM', e: 3, r: 0.3 });
  const ice = mat(0xbfefff, { id: 'ice', e: 1.4, r: 0.2 });
  const boneM = mat(0x9aa8b2, { id: 'boneM', r: 0.5, wear: 0.6, dirt: 1.2 });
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
  body.add(P.ell(h([0, -0.03, 0.12]), [0.085, 0.11, 0.09], eul(-0.15, 0, 0), { op: 'sub', ...hb, mat: dark, k: 0.02 })); // the void
  body.add(P.ell(h([0, -0.04, 0.04]), [0.07, 0.09, 0.05], null, { ...hb, mat: dark, k: 0.01 })); // dark face plane at the back of the void
  body.pair((s) => P.ell(h([s * 0.032, -0.02, 0.09]), [0.016, 0.009, 0.006], eul(0, 0, s * -0.25), { ...hb, mat: eyeM })); // cold eyes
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
  for (let i = 0; i <= 6; i++) body.add(P.torus([-0.12 + i * 0.04, 1.42 - Math.sin(i / 6 * Math.PI) * 0.05, 0.15], 1, 0.007, eul(0, 0, (i % 2) * 1.57 + 0.3), { bone: 'spine_03', mat: chainM }, [0.016, 0.016]));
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
  for (const st of strips) {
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
    parts: [body, shroud],
    hero: { pupil: 'none', wrinkle: 0 }, // close-up maps (hero-paint.mjs)
    lod0: 7200, lod1: 1350, gradLo: 0.5, gradTop: 0.9,
    anim: { float: { legs: 0.4, knee: 0.22, reach: 1.3, spread: -0.15, trail: 0.2, sway: 0.09 } },
  };
}
