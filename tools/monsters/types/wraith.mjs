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
  const robe = mat(0xc4d6e4, {
    r: 0.85, name: 'robe', paint: (x, y, z, c) => {
      const core = smooth(0.3, 0.05, Math.hypot(x, z * 1.3)) * smooth(0.6, 1.2, y) * smooth(1.55, 1.3, y);
      let o = tint(c, 0x5a7894, core * 0.6 + smooth(0.25, 0.7, fbm(x * 8, y * 14, z * 8, 2)) * 0.35);
      return tint(o, 0xf2f8ff, smooth(0.7, 0.2, y) * 0.6); // frosted, whitening tips
    },
  });
  const dark = mat(0x05080c, { r: 1 });
  const eyeM = mat(0x8af0ff, { e: 3, r: 0.3 });
  const ice = mat(0xbfefff, { e: 1.4, r: 0.2 });
  const boneM = mat(0x9aa8b2, { r: 0.5, wear: 0.6, dirt: 1.2 });
  const claw = mat(0x1a2a3a, { r: 0.3, paint: (x, y, z, c) => tint(c, 0x9fe8ff, 0.25) });
  const chainM = mat(0x5a6470, { r: 0.45, m: 0.7, wear: 0.8 });

  const body = new Part('body', { smooth: 30 });
  // narrow robed torso, cowl over the shoulders
  body.add(P.ell([0, 1.3, 0.0], [0.17, 0.22, 0.13], null, { bone: 'spine_02', mat: robe, k: 0.04, disp: DISP.folds(0.008, 25), dispAmp: 0.008 }));
  body.add(P.ell([0, 1.47, 0.0], [0.26, 0.09, 0.15], null, { bone: 'spine_03', mat: robe, k: 0.05 }));
  body.add(P.cap([0, 1.06, -0.01], [0, 1.22, 0.0], 0.12, 0.15, { bone: 'spine_01', mat: robe, k: 0.05, disp: DISP.folds(0.008, 22), dispAmp: 0.008 }));
  // hood: shell with a deep dark opening, peak pulled forward
  const hb = { bone: 'Head' }, hc = [0, 1.62, 0.12];
  const h = (p) => add(hc, p);
  body.add(P.ell(h([0, 0.0, -0.02]), [0.13, 0.15, 0.15], eul(-0.25, 0, 0), { ...hb, mat: robe, k: 0.04 }));
  body.add(chain(bez(h([0, 0.12, 0.02]), h([0, 0.13, 0.12]), h([0, 0.06, 0.18]), 3), 0.05, 0.015, { ...hb, mat: robe, k: 0.03 })); // peak
  body.add(P.ell(h([0, -0.03, 0.12]), [0.085, 0.11, 0.09], eul(-0.15, 0, 0), { op: 'sub', ...hb, mat: dark, k: 0.02 })); // the void
  body.add(P.ell(h([0, -0.04, 0.04]), [0.07, 0.09, 0.05], null, { ...hb, mat: dark, k: 0.01 })); // dark face plane at the back of the void
  body.pair((s) => P.ell(h([s * 0.032, -0.02, 0.09]), [0.016, 0.009, 0.006], eul(0, 0, s * -0.25), { ...hb, mat: eyeM })); // cold eyes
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
      P.cap(S, lerp3(S, E, 0.95), 0.07, 0.085, { bone: ua, mat: robe, k: 0.03, disp: DISP.folds(0.006, 30), dispAmp: 0.006 }), // sleeve
      P.cap(E, lerp3(E, W, 0.22), 0.1, 0.08, { bone: la, mat: robe, k: 0.02, disp: DISP.folds(0.008, 26), dispAmp: 0.008 }), // torn cuff
      P.sphere(add(E, [s * 0.02, 0, -0.02]), 0.03, { bone: la, mat: boneM, k: 0.008 }), // elbow knob
      P.cap(lerp3(E, W, 0.15), W, 0.022, 0.018, { bone: la, mat: boneM, k: 0.006 }), // radius
      P.cap(add(lerp3(E, W, 0.15), [0, -0.02, 0.016]), add(W, [0, -0.014, 0.014]), 0.016, 0.013, { bone: la, mat: boneM, k: 0.005 }), // ulna
      P.sphere(W, 0.026, { bone: la, mat: boneM, k: 0.006 }), // wrist knob
    ];
  });
  body.pair((s, sd) => hand(s, sd, L.wrist, { len: 0.09, palm: 0.045, fing: 0.012, flen: 0.18, n: 4, grip: 0.3, claw: 0.09 }, { mat: boneM, claw }));
  // ---- below the waist: one shroud cone, fluted into fraying strips that merge again into a single trailing wisp
  // (no separate leg strips). Upper part on the pelvis, lower on one leg chain, which the float bake trails behind.
  const shroud = new Part('shroud', { smooth: 30, floor: false });
  const axis = (y) => [0, y, -0.32 * smooth(1.0, 0.15, y) ** 1.6]; // sweeps back toward the tip
  const rad = (y) => 0.2 * Math.pow(Math.max(0, (y - 0.12) / 0.9), 0.8) * (1 - 0.42 * smooth(0.82, 1.1, y)) + 0.008; // narrows into the waist
  const bands = [[1.08, 0.78, 'pelvis'], [0.88, 0.46, 'thigh_l'], [0.56, 0.1, 'calf_l']]; // overlapping, so no ledges at the joins
  for (const [y0, y1, bone] of bands)
    shroud.add(P.fn((x, y, z) => {
      const c = axis(y), dx = x - c[0], dz = z - c[2];
      const a = Math.atan2(dx, dz);
      const fray = smooth(0.85, 0.35, y); // flutes deepen toward the tip
      const r = rad(y) * (1 - 0.35 * fray * Math.abs(Math.sin(a * 3.5 + y * 4)));
      return Math.max(Math.hypot(dx, dz) - r, y - y0, y1 - y) * 0.8;
    }, [-0.26, y1 - 0.02, -0.6, 0.26, y0 + 0.02, 0.28], { bone, mat: robe, k: bone === 'pelvis' ? 0.05 : 0, disp: DISP.folds(0.007, 22), dispAmp: 0.007 })); // k 0 below: a smooth union of coincident bands bulges into rings
  shroud.add(P.cap([0, 1.0, 0.0], [0, 1.12, 0.0], 0.16, 0.14, { bone: 'pelvis', mat: robe, k: 0 }));
  return {
    kind: 'wraith', height: 1.8, rig, voxel: 0.0045,
    parts: [body, shroud],
    lod0: 4800, lod1: 600, gradLo: 0.5, gradTop: 0.9,
    anim: { float: { legs: 0.3, knee: 0.1, reach: 1.3, spread: -0.15 } },
  };
}
