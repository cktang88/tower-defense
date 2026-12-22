// Troll shaman: lean, long-limbed, stooped. Teal skin painted with bone-white runes, long face with an upturned
// tusked underbite and hooked nose, swept-back blade ears; a wolf-skull headdress with a pelt down the back, bead
// and bone necklaces, ragged red robe skirt, and a gnarled staff (~1.25 H) crowned with a skull and a green flame.
import { humanoid } from '../rig.mjs';
import { P, Part, mat, arm, hand, leg, foot, eye, ear, chain, bez, add, eul, DISP, fbm, noise3, smooth, tint, tatter, mx, lids, roll, teeth, shag, ellRoots } from './_kit.mjs';

export default function shaman(opt = {}) {
  const L = {
    pelvis: [0, 1.0, -0.03], spine01: [0, 1.1, -0.02], spine02: [0, 1.25, 0.01], spine03: [0, 1.39, 0.06],
    neck: [0, 1.5, 0.15], head: [0, 1.55, 0.21],
    clav: [0.04, 1.48, 0.09], shoulder: [0.2, 1.48, 0.04], elbow: [0.5, 1.48, 0.02], wrist: [0.78, 1.48, 0.04],
    hip: [0.1, 0.96, 0.0], knee: [0.12, 0.54, 0.07], ankle: [0.12, 0.1, -0.03], ball: [0.13, 0.03, 0.13],
  };
  const rig = humanoid(L);
  const skin = mat(0x3f8a8a, { id: 'skin',
    r: 0.6, name: 'skin', paint: (x, y, z, c) => {
      let o = tint(c, 0x24555e, smooth(0.0, -0.12, z - 0.3 * (y - 1.2)) * 0.6);
      o = tint(o, 0x76b4a6, smooth(0.06, 0.14, z) * smooth(1.15, 1.35, y) * 0.35);
      o = tint(o, 0x1f4a50, smooth(0.25, 0.65, fbm(x * 14, y * 14, z * 14, 2)) * 0.4);
      // bone-white rune stripes: chevrons on the chest, bands on the upper arms
      // skin breakup: dark blotches, pale scar flecks
      o = tint(o, 0x0c2024, smooth(0.1, 0.45, fbm(x * 6 + 4, y * 6, z * 6, 2)) * 0.7); // big dark blotches
      o = tint(o, 0xa8c8b8, smooth(0.38, 0.52, fbm(x * 30, y * 30, z * 30, 2)) * 0.6);
      // bold bone-white war paint that reads at 25-40 px: two chest bands, arm bands at shoulder and forearm,
      // and stripes down the face over the eyes; red-ochre band across the belly
      const ax = Math.abs(x);
      const chest = (Math.abs(y - 1.3) < 0.022 || Math.abs(y - 1.22) < 0.018) && z > 0.0 && ax < 0.2;
      const arms = (Math.abs(ax - 0.34) < 0.022 || Math.abs(ax - 0.64) < 0.02) && y > 1.38;
      const face = Math.abs(ax - 0.04) < 0.012 && y > 1.56 && y < 1.7 && z > 0.28;
      o = tint(o, 0xeee4cc, chest || arms || face ? 0.92 : 0);
      o = tint(o, 0xa8301c, Math.abs(y - 1.1) < 0.025 && z > 0.02 ? 0.85 : 0);
      return o;
    },
  });
  const earIn = mat(0x4a5a66, { id: 'earIn', r: 0.7 });
  const lips = mat(0x1a2224, { id: 'lips', r: 0.7 });
  const tusk = mat(0xeadcb6, { id: 'tusk', r: 0.45, wear: 0.4 });
  const eyeM = mat(0x7dff6a, { id: 'eyeM', e: 2.2, r: 0.3 });
  const hair = mat(0xc8461c, { id: 'hair', r: 0.85 });
  const boneM = mat(0xd8c9a2, { id: 'boneM', r: 0.6, dirt: 0.8, wear: 0.4 });
  const fur = mat(0x5a4a3a, { id: 'fur', r: 0.95, paint: (x, y, z, c) => tint(c, 0x9a8668, smooth(0.0, 0.6, noise3(x * 45, y * 12, z * 45)) * 0.55) });
  const rag = mat(0x9c2a18, { id: 'rag', r: 0.92, rag: true, paint: (x, y, z, c) => tint(c, 0x3a0c06, smooth(0.2, 0.7, fbm(x * 9, y * 18, z * 9, 2))) });
  const leather = mat(0x4a3020, { id: 'leather', r: 0.85 });
  const wood = mat(0x4e3a28, { id: 'wood', r: 0.9, paint: (x, y, z, c) => tint(c, 0x2a1c12, smooth(-0.2, 0.5, noise3(x * 60, y * 6, z * 60)) * 0.7) });
  const bead = mat(0x2f7fb0, { id: 'bead', r: 0.4 });
  const glow = mat(0x8aff4a, { id: 'glow', e: 3, r: 0.3 });

  const body = new Part('body', { smooth: 40 });
  // lean, stooped torso: narrow waist, ribs showing, bony shoulders
  body.add(P.ell([0, 1.01, -0.02], [0.12, 0.1, 0.1], null, { bone: 'pelvis', mat: skin }));
  body.add(P.cap([0, 1.04, -0.01], [0, 1.2, 0.01], 0.1, 0.11, { bone: 'spine_01', mat: skin, k: 0.05 }));
  body.add(P.ell([0, 1.3, 0.03], [0.17, 0.13, 0.12], eul(0.25, 0, 0), { bone: 'spine_02', mat: skin, k: 0.05, disp: (x, y, z) => -0.004 * Math.max(0, Math.cos(y * 90)) * smooth(0.0, 0.08, Math.abs(x)), dispAmp: 0.004 }));
  body.pair((s) => P.ell([s * 0.08, 1.39, 0.1], [0.09, 0.06, 0.05], eul(-0.3, 0, s * -0.15), { bone: 'spine_03', mat: skin, k: 0.04 }));
  body.add(P.ell([0, 1.46, 0.03], [0.2, 0.07, 0.1], null, { bone: 'spine_03', mat: skin, k: 0.05 }));
  body.pair((s) => P.ell([s * 0.09, 1.51, 0.06], [0.09, 0.06, 0.07], eul(0.3, 0, s * -0.4), { bone: 'spine_03', mat: skin, k: 0.05 }));
  body.add(P.ell([0, 1.42, -0.05], [0.14, 0.1, 0.06], eul(0.5, 0, 0), { bone: 'spine_03', mat: skin, k: 0.05 })); // stooped upper back
  body.add(P.cap([0, 1.47, 0.09], [0, 1.54, 0.2], 0.05, 0.048, { bone: 'neck_01', mat: skin, k: 0.04 }));
  // ---- head: long face (cranium + jaw ~0.29 m = H/6), jutting jaw, upturned tusks, hooked nose
  const hb = { bone: 'Head' };
  const hc = [0, 1.61, 0.24];
  const h = (p) => add(hc, p);
  body.add(P.ell(h([0, 0.04, -0.03]), [0.075, 0.085, 0.095], eul(-0.3, 0, 0), { ...hb, mat: skin, k: 0.03 }));
  body.add(P.ell(h([0, 0.035, 0.055]), [0.075, 0.022, 0.035], eul(0.2, 0, 0), { ...hb, mat: skin, k: 0.015 })); // brow
  body.add(chain(bez(h([0, 0.02, 0.085]), h([0, -0.01, 0.135]), h([0, -0.055, 0.135]), 4), 0.02, 0.012, { ...hb, mat: skin, k: 0.015 })); // hooked nose
  body.pair((s) => P.ell(h([s * 0.045, -0.02, 0.06]), [0.03, 0.03, 0.035], null, { ...hb, mat: skin, k: 0.02 }));
  body.add(P.ell(h([0, -0.1, 0.06]), [0.065, 0.045, 0.075], eul(-0.35, 0, 0), { ...hb, mat: skin, k: 0.025 })); // long underbite jaw
  body.add(P.ell(h([0, -0.075, 0.12]), [0.045, 0.007, 0.02], null, { op: 'sub', ...hb, mat: lips, k: 0.006 }));
  body.pair((s) => chain(bez(h([s * 0.035, -0.095, 0.115]), h([s * 0.045, -0.04, 0.14]), h([s * 0.07, 0.02, 0.12]), 4), 0.012, 0.003, { ...hb, mat: tusk, k: 0.003 })); // upturned tusks
  body.pair((s) => eye(h([s * 0.03, 0.005, 0.085]), 0.011, { bone: 'Head', socket: lips, eye: eyeM }));
  if (opt.hero) {
    body.pair((s) => lids(h([s * 0.03, 0.005, 0.085]), 0.011, s, { mat: skin }));
    body.pair((s) => roll([h([s * 0.006, 0.022, 0.1]), h([s * 0.035, 0.033, 0.1]), h([s * 0.072, 0.036, 0.062])], 0.0085, 0.006, { mat: skin, k: 0.007 }));
    body.pair((s) => P.ell(h([s * 0.015, -0.047, 0.127]), [0.0095, 0.0095, 0.013], null, { ...hb, mat: skin, k: 0.006 }));
    body.pair((s) => P.sphere(h([s * 0.0125, -0.057, 0.136]), 0.0055, { op: 'sub', ...hb, mat: lips, k: 0.003 }));
    body.pair((s) => roll([h([s * 0.022, -0.035, 0.112]), h([s * 0.05, -0.045, 0.1]), h([s * 0.058, -0.09, 0.08])], 0.0055, 0.004, { mat: skin, k: 0.006 }));
    body.add(roll([h([-0.048, -0.072, 0.082]), h([0, -0.064, 0.148]), h([0.048, -0.072, 0.082])], 0.0052, 0.0052, { mat: skin, k: 0.004 }));
    body.add(roll([h([-0.05, -0.081, 0.08]), h([0, -0.096, 0.152]), h([0.05, -0.081, 0.08])], 0.007, 0.007, { mat: skin, k: 0.005 }));
    body.add(teeth(h([0, -0.085, 0.117]), 6, 0.026, 0.012, 0.012, 0.0036, { mat: tusk }));
  }
  body.pair((s) => ear(h([s * 0.065, 0.0, -0.01]), [s, 0.12, -0.55], 0.17, 0.035, 0.008, { bone: 'Head', mat: skin, inner: earIn, up: [0, 1, 0.3], k: 0.012 }));
  body.add(chain(bez(h([0, 0.1, 0.06]), h([0, 0.14, -0.06]), h([0, 0.0, -0.18]), 5), 0.02, 0.012, { ...hb, mat: hair, k: 0.012, disp: DISP.fur(0.004, 120), dispAmp: 0.004 })); // red mohawk
  // ---- long, sinewy limbs; knobbly joints; big two-toed feet
  body.pair((s, sd) => arm(s, sd, L, { delt: 0.068, upper: 0.046, fore: 0.05, wrist: 0.03 }, { mat: skin, k: 0.018, kTorso: 0.04 }));
  body.pair((s, sd) => hand(s, sd, L.wrist, { len: 0.075, palm: 0.035, fing: 0.012, flen: 0.1, n: 3, grip: sd === 'r' ? 0.85 : 0.3 }, { mat: skin, claw: lips }));
  body.pair((s, sd) => leg(s, sd, L, { thigh: 0.075, knee: 0.05, calf: 0.056, ankle: 0.03 }, { mat: skin, k: 0.02, kHip: 0.04 }));
  body.pair((s, sd) => foot(s, sd, L, { heel: 0.035, instep: 0.03, ball: 0.034, toes: 2, toe: 0.02, tl: 0.07, splay: 0.4 }, { mat: skin, claw: lips }));

  // ---- regalia: wolf-skull headdress + pelt, necklaces, bracers, robe skirt
  const regalia = new Part('regalia', { smooth: 15, share: 1.6, share1: 0.45 });
  // great horned beast skull worn as a hood: cranium over the head, long toothed snout jutting over the brow,
  // deep sockets, thick ridged horns sweeping up and back, and the beast's pelt hanging from it down the back
  regalia.add(P.ell(h([0, 0.09, -0.01]), [0.12, 0.075, 0.13], eul(-0.2, 0, 0), { ...hb, mat: boneM, k: 0.01 })); // cranium
  regalia.add(P.cap(h([0, 0.1, 0.06]), h([0, 0.06, 0.26]), 0.065, 0.035, { ...hb, mat: boneM, k: 0.02 })); // snout
  regalia.add(P.box(h([0, 0.04, 0.2]), [0.045, 0.012, 0.06], eul(-0.15, 0, 0), 0.008, { ...hb, mat: boneM, k: 0.01 })); // upper jaw
  for (let i = -2; i <= 2; i++) regalia.add(P.cap(h([i * 0.018, 0.035, 0.24 - Math.abs(i) * 0.012]), h([i * 0.018, 0.0, 0.245 - Math.abs(i) * 0.012]), 0.007, 0.002, { ...hb, mat: tusk }));
  regalia.pair((s) => P.ell(h([s * 0.05, 0.12, 0.1]), [0.03, 0.026, 0.03], null, { op: 'sub', ...hb, mat: lips, k: 0.006 })); // sockets
  regalia.pair((s) => P.ell(h([s * 0.012, 0.115, 0.25]), [0.008, 0.012, 0.012], null, { op: 'sub', ...hb, mat: lips, k: 0.003 })); // nostrils
  regalia.pair((s) => chain(bez(h([s * 0.08, 0.13, -0.02]), h([s * 0.34, 0.27, 0.0]), h([s * 0.3, 0.5, -0.16]), 7), 0.042, 0.007, { ...hb, mat: boneM, k: 0.01, disp: (x, y, z) => 0.003 * Math.sin((Math.abs(x) + y + z) * 160), dispAmp: 0.003 })); // horns
  regalia.add(P.ell(h([0, 0.02, -0.12]), [0.13, 0.1, 0.09], eul(0.5, 0, 0), { ...hb, mat: fur, disp: DISP.fur(0.008, 50), dispAmp: 0.008 })); // pelt hood behind the skull
  regalia.add(P.ell([0, 1.44, -0.09], [0.24, 0.11, 0.14], eul(0.4, 0, 0), { bone: 'spine_03', mat: fur, disp: DISP.fur(0.006, 60), dispAmp: 0.006 })); // pelt over the shoulders
  let locks = [];
  if (opt.hero) { // the beast's pelt in overlapping locks
    locks.push(...shag(ellRoots([0, 1.44, -0.09], [0.24, 0.11, 0.14], eul(0.4, 0, 0), 5, 40, 0.08), 0.0145, { bone: 'spine_03', mat: fur }));
    locks.push(...shag(ellRoots(h([0, 0.02, -0.12]), [0.13, 0.1, 0.09], eul(0.5, 0, 0), 4, 26, 0.065, { keep: (p) => p[2] < hc[2] - 0.05 }), 0.0125, { bone: 'Head', mat: fur }));
  }
  regalia.add(P.box([0, 1.24, -0.16], [0.16, 0.22, 0.025], eul(0.3, 0, 0), 0.015, { bone: 'spine_02', mat: fur, disp: DISP.fur(0.006, 60), dispAmp: 0.006 }));
  for (let i = 0; i < 9; i++) {
    const a = (i / 8 - 0.5) * 2.2, p = [Math.sin(a) * 0.14, 1.4 - Math.cos(a) * 0.03 - (1 - Math.abs(i / 8 - 0.5) * 2) * 0.06, 0.07 + Math.cos(a) * 0.08];
    regalia.add(i % 3 === 1 ? chain([p, add(p, [0, -0.04, 0.01])], 0.009, 0.003, { bone: 'spine_03', mat: tusk }) : P.sphere(p, 0.013, { bone: 'spine_03', mat: i % 2 ? bead : boneM }));
  }
  regalia.add(P.ell([0, 1.28, 0.16], [0.035, 0.04, 0.02], null, { bone: 'spine_02', mat: boneM })); // little skull pendant
  regalia.pair((s) => P.sphere([s * 0.014, 1.29, 0.175], 0.008, { op: 'sub', bone: 'spine_02', k: 0.002 }));
  regalia.pair((s, sd) => P.cap(mx([0.66, 1.48, 0.04], s), mx([0.77, 1.48, 0.04], s), 0.04, 0.035, { bone: `lowerarm_${sd}`, mat: leather }));
  regalia.add(P.torus([0, 1.08, 0.0], 1, 0.018, null, { bone: 'pelvis', mat: leather }, [0.12, 0.11]));
  // glowing rune paint: thin emissive strokes pressed onto the chest, belly and upper arms (read as green sigils at game zoom)
  const runes = new Part('runes', { smooth: 0, share: 0.5, share1: 0.25 });
  const onSkin = (c, d, lift) => { let q = 0; while (q < 0.5 && body.dist(c[0] + d[0] * q, c[1] + d[1] * q, c[2] + d[2] * q) < 0) q += 0.003; return add(c, d.map((v) => v * (q + lift))); };
  for (const [x0, y0, x1, y1] of [[-0.07, 1.34, 0, 1.24], [0.07, 1.34, 0, 1.24], [0, 1.24, 0, 1.1], [-0.05, 1.16, 0.05, 1.16], [-0.06, 1.06, 0.06, 1.06]]) {
    const a = onSkin([x0, y0, 0], [0, 0, 1], -0.002), b2 = onSkin([x1, y1, 0], [0, 0, 1], -0.002);
    runes.add(P.cap(a, b2, 0.009, 0.009, { bone: y0 > 1.2 ? 'spine_03' : 'spine_02', mat: glow }));
  }
  runes.pair((s2, sd) => [0.31, 0.35].map((xx) => P.torus(mx([xx, 1.48, 0.03], s2), 1, 0.006, eul(0, 0, Math.PI / 2), { bone: `upperarm_${sd}`, mat: glow }, [0.05, 0.05])));
  // charms on the belt: dangling teeth, bone tags and feather bundles (own part: the fur starved them of triangles)
  const charms = new Part('charms', { smooth: 6, share: 0.9, share1: 0.35 });
  for (let i = 0; i < 7; i++) {
    const a = -1.2 + i * 0.4, p0 = [Math.sin(a) * 0.13, 1.06, Math.cos(a) * 0.12], p1 = add(p0, [Math.sin(a) * 0.02, -0.09 - (i % 2) * 0.04, Math.cos(a) * 0.02]);
    charms.add(chain([p0, p1], 0.006, 0.006, { bone: 'pelvis', mat: leather }));
    charms.add(i % 3 === 0 ? P.ell(p1, [0.03, 0.045, 0.02], null, { bone: 'pelvis', mat: tusk }) : i % 3 === 1 ? P.cap(p1, add(p1, [0, -0.08, 0.008]), 0.015, 0.003, { bone: 'pelvis', mat: tusk }) : P.ell(add(p1, [0, -0.03, 0]), [0.02, 0.06, 0.009], null, { bone: 'pelvis', mat: hair }));
  }
  const robe = new Part('robe', { smooth: 10 });
  robe.add(P.box([0, 0.84, 0.11], [0.12, 0.22, 0.01], eul(-0.12, 0, 0), 0.008, { bone: 'pelvis', mat: rag, disp: DISP.folds(0.006, 40), dispAmp: 0.006 }));
  robe.add(P.box([0, 0.82, -0.11], [0.14, 0.25, 0.01], eul(0.16, 0, 0), 0.008, { bone: 'pelvis', mat: rag, disp: DISP.folds(0.006, 40), dispAmp: 0.006 }));
  robe.pair((s) => P.box([s * 0.13, 0.9, 0.0], [0.01, 0.15, 0.09], eul(0, 0, s * -0.15), 0.006, { bone: 'pelvis', mat: rag, disp: DISP.folds(0.005, 40), dispAmp: 0.005 }));
  robe.add(tatter(0.58, 0.1, 22, { bone: 'pelvis' }));
  // ---- staff: grip in the right fist, rotated so it stands upright when the arm hangs
  const G = [-(L.wrist[0] + 0.065), L.wrist[1] - 0.01, L.wrist[2]];
  const staff = new Part('staff', { smooth: 0, share: 0.6, share1: 1.7, fat1: 0.03, pose: { pivot: G, rot: [0, 1.5, 0] } });
  staff.add(chain(bez(add(G, [0, 0, -0.8]), add(G, [0.03, 0.02, 0.3]), add(G, [-0.02, 0, 1.25]), 6), 0.024, 0.034, { bone: 'hand_r', mat: wood, disp: DISP.hide(0.004, 25), dispAmp: 0.004 }));
  const top = add(G, [-0.02, 0, 1.32]);
  staff.add(P.ell(top, [0.05, 0.055, 0.06], null, { bone: 'hand_r', mat: boneM })); // skull finial (faces +Y = forward... rotated)
  staff.pair((s) => P.sphere(add(top, [0.0, s * 0.02, 0.03]), 0.014, { op: 'sub', bone: 'hand_r', mat: glow, k: 0.004 }));
  for (let i = 0; i < 4; i++) {
    const a = i * 1.57 + 0.4;
    staff.add(chain(bez(add(top, [Math.cos(a) * 0.03, Math.sin(a) * 0.03, 0.02]), add(top, [Math.cos(a) * 0.115, Math.sin(a) * 0.115, 0.08]), add(top, [Math.cos(a) * 0.085, Math.sin(a) * 0.085, 0.2]), 3), 0.014, 0.005, { bone: 'hand_r', mat: wood, k: 0.004 })); // root cage
  }
  staff.add(P.sphere(add(top, [0, 0, 0.13]), 0.066, { bone: 'hand_r', mat: glow })); // green flame orb: the unit's beacon at game zoom
  staff.add(chain(bez(add(top, [0, 0, 0.17]), add(top, [0.03, 0.02, 0.29]), add(top, [-0.02, 0, 0.42]), 4), 0.048, 0.005, { bone: 'hand_r', mat: glow }));
  for (let i = 0; i < 3; i++) staff.add(chain([add(G, [0, 0, 1.05 - i * 0.04]), add(G, [0.02 * i, 0.05, 0.9 - i * 0.05])], 0.008, 0.004, { bone: 'hand_r', mat: i === 1 ? hair : bead })); // dangling fetishes
  return {
    kind: 'shaman', height: 1.6, rig, voxel: 0.0034,
    parts: [body, regalia, runes, charms, robe, staff], locks,
    refHeight: 2.1125,
    hero: { pupil: 'slit', flush: 0x5a3450 }, // close-up maps (hero-paint.mjs)
    lod0: 5200, lod1: 760, gradLo: 0.55, gradTop: 0.9,
    anim: { attack: { sweep: 2.35 }, walk: { replace: true, src: 'cmu:35_01', window: [0.5, 2.8], loop: 'mocap', kMax: 1.1, lean: 0.25 } }, // slow stooped stalk
  };
}
