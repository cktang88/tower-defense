// Tusk Brute (1.9 m): heroic inverted triangle. Traps rise to the ear line so the head sits low and forward,
// massive forearms and fists, heavy brow, underbite with tusks. Asymmetric armour: one big spiked pauldron
// with a fur collar, leather harness, iron bracers, red war-kilt (team cloth); two-handed axe or cleaver + shield.
import { humanoid } from '../rig.mjs';
import { P, Part, mat, arm, hand, leg, foot, eye, ear, chain, bez, add, eul, frameY, DISP, fbm, noise3, smooth, tint, tatter, mx, lids, roll, teeth, shag } from './_kit.mjs';

export default function orc(opt = {}) {
  const L = {
    pelvis: [0, 0.93, -0.02], spine01: [0, 1.03, -0.005], spine02: [0, 1.17, 0.02], spine03: [0, 1.32, 0.05],
    neck: [0, 1.45, 0.14], head: [0, 1.5, 0.2],
    clav: [0.06, 1.44, 0.08], shoulder: [0.31, 1.44, 0.02], elbow: [0.62, 1.44, 0.0], wrist: [0.88, 1.44, 0.02],
    hip: [0.12, 0.89, 0.0], knee: [0.135, 0.49, 0.05], ankle: [0.14, 0.11, -0.03], ball: [0.15, 0.03, 0.14],
  };
  const rig = humanoid(L);
  const skin = mat(0x7ba548, { id: 'skin',
    r: 0.6, name: 'skin', mottle: 0.3, paint: (x, y, z, c) => {
      let o = c;
      o = tint(o, 0x3c5222, smooth(0.0, -0.1, z - 0.3 * (y - 1.2)) * 0.5); // darker back
      o = tint(o, 0x2e3a1a, smooth(0.6, 0.2, y) * 0.5); // dark shins
      o = tint(o, 0xa8c070, smooth(1.3, 1.6, y) * smooth(-0.05, 0.1, z) * 0.35); // sunlit shoulders and head
      o = tint(o, 0x7f9450, smooth(0.08, 0.16, z) * smooth(1.1, 1.25, y) * 0.45); // lit pec planes
      o = tint(o, 0x2c3c16, smooth(-0.3, 0.7, fbm(x * 12, y * 12, z * 12, 2)) * 0.45); // soft mottle (hard-edged blotches read as camouflage)
      o = tint(o, 0x8a6a3a, smooth(0.0, 0.8, fbm(x * 5 + 3, y * 5, z * 5, 2)) * 0.22); // warm scar / dirt patches
      // white war-paint hand print on the right pec and stripes on the forearms
      const hp = Math.hypot(x + 0.1, y - 1.3) < 0.055 && z > 0.1 ? 1 : 0;
      o = tint(o, 0xd8d0c0, hp * 0.8);
      return o;
    },
  });
  const earIn = mat(0x6a5a34, { id: 'earIn', r: 0.7 }); // inner ear: skin, not the wet mouth
  const lips = mat(0x2a1a12, { id: 'lips', r: 0.7, dirt: 0 });
  const tusk = mat(0xe6d8b4, { id: 'tusk', r: 0.45, wear: 0.4 });
  const eyeM = mat(0xff3a10, { id: 'eyeM', e: 2, r: 0.3 });
  const hair = mat(0x15110e, { id: 'hair', r: 0.9, wear: 0.1 });
  const iron = mat(0x9ca6b4, { id: 'iron', r: 0.36, m: 0.8, wear: 1, dirt: 0.8, name: 'iron', paint: (x, y, z, c) => tint(c, 0x5a3a24, smooth(0.3, 0.7, fbm(x * 25, y * 25, z * 25, 2)) * 0.5) });
  const ironDk = mat(0x34363c, { id: 'ironDk', r: 0.45, m: 0.7, wear: 1 });
  const fur = mat(0xa08a6a, { id: 'fur', r: 0.95, wear: 0.3, dirt: 0.6, paint: (x, y, z, c) => tint(c, 0x5e4a36, smooth(0.1, 0.6, noise3(x * 30, y * 30, z * 30)) * 0.6) });
  const leather = mat(0x8e5a2e, { id: 'leather', r: 0.75, wear: 0.6, dirt: 0.6 });
  const leatherDk = mat(0x2e1c10, { id: 'leatherDk', r: 0.85 });
  const rag = mat(0x9c2a18, { id: 'rag', r: 0.92, rag: true, paint: (x, y, z, c) => tint(c, 0x4a120a, smooth(0.25, 0.7, fbm(x * 9, y * 20, z * 9, 2))) });
  const wood = mat(0x4a3020, { id: 'wood', r: 0.85 });
  const bone = mat(0xd9cba8, { id: 'bone', r: 0.6 });
  const steel = mat(0x8a8c90, { id: 'steel', r: 0.45, m: 0.85, paint: (x, y, z, c) => tint(c, 0x5a3a24, smooth(0.25, 0.6, fbm(x * 30, y * 30, z * 30, 2)) * 0.6) });

  const body = new Part('body', { smooth: 40 });
  const k = 0.04;
  // pelvis / waist (narrow relative to the shoulders), lats flare into a wide ribcage
  body.add(P.ell([0, 0.95, -0.01], [0.17, 0.12, 0.13], null, { bone: 'pelvis', mat: skin }));
  body.add(P.ell([0, 0.92, -0.08], [0.14, 0.1, 0.08], null, { bone: 'pelvis', mat: skin, k }));
  body.add(P.cap([0, 1.0, 0.0], [0, 1.14, 0.02], 0.13, 0.15, { bone: 'spine_01', mat: skin, k: 0.06 })); // narrow waist
  body.add(P.ell([0, 1.06, 0.085], [0.1, 0.1, 0.05], null, { bone: 'spine_01', mat: skin, k: 0.04, disp: (x, y, z) => -0.007 * Math.max(0, Math.cos(y * 75) * Math.cos(x * 60)), dispAmp: 0.007 })); // abs
  body.add(P.ell([0, 1.29, 0.02], [0.25, 0.17, 0.165], null, { bone: 'spine_02', mat: skin, k: 0.045 })); // ribcage, widest at the top
  body.pair((s) => P.cap([s * 0.22, 1.33, -0.05], [s * 0.11, 1.06, -0.02], 0.11, 0.06, { bone: 'spine_02', mat: skin, k: 0.06 })); // lats: V taper
  body.pair((s) => P.ell([s * 0.12, 1.37, 0.13], [0.15, 0.1, 0.08], eul(-0.2, 0, s * -0.12), { bone: 'spine_03', mat: skin, k: 0.05 })); // slab pecs
  body.add(P.ell([0, 1.45, 0.0], [0.31, 0.11, 0.15], null, { bone: 'spine_03', mat: skin, k: 0.06 })); // shoulder girdle
  body.pair((s) => P.ell([s * 0.15, 1.555, 0.02], [0.15, 0.1, 0.11], eul(0, 0, s * -0.4), { bone: 'spine_03', mat: skin, k: 0.045 })); // traps up to the ear line
  body.pair((s) => P.ell([s * 0.13, 1.34, -0.11], [0.1, 0.13, 0.05], eul(0.2, 0, 0), { bone: 'spine_03', mat: skin, k: 0.04 })); // shoulder blades
  body.add(P.cap([0, 1.45, 0.08], [0, 1.53, 0.2], 0.09, 0.08, { bone: 'neck_01', mat: skin, k: 0.06 })); // thick short neck, thrust forward
  // ---- head (cranium + jaw ~0.32 m = H/5.9), low and forward between the traps
  const hb = { bone: 'Head' };
  // the whole head built at 85 % about the jaw hinge (was ~H/4.8 tall; reference orcs run H/5.5-6)
  const HC = [0, 1.5, 0.24], hs = (p) => [p[0] * 0.85, HC[1] + (p[1] - HC[1]) * 0.85, HC[2] + (p[2] - HC[2]) * 0.85];
  body.add(P.ell(hs([0, 1.606, 0.205]), [0.09, 0.078, 0.102], eul(-0.2, 0, 0), { ...hb, mat: skin, k: 0.04 }));
  body.add(P.ell(hs([0, 1.625, 0.295]), [0.0892, 0.0255, 0.0382], eul(0.25, 0, 0), { ...hb, mat: skin, k: 0.02 })); // heavy brow
  body.add(P.sphere(hs([0, 1.595, 0.320]), 0.028, { op: 'sub', ...hb, mat: lips, k: 0.02 })); // brow furrow between the eyes
  body.pair((s) => P.ell(hs([s * 0.06, 1.555, 0.280]), [0.034, 0.0298, 0.034], null, { ...hb, mat: skin, k: 0.025 })); // cheekbones
  body.add(P.ell(hs([0, 1.558, 0.333]), [0.036, 0.024, 0.0298], eul(0.3, 0, 0), { ...hb, mat: skin, k: 0.02 })); // flat broad nose
  body.pair((s) => P.sphere(hs([s * 0.018, 1.545, 0.355]), 0.008, { op: 'sub', ...hb, mat: lips, k: 0.004 })); // nostrils
  body.add(P.ell(hs([0, 1.485, 0.275]), [0.085, 0.0467, 0.0723], eul(-0.15, 0, 0), { ...hb, mat: skin, k: 0.03 })); // massive underbite jaw
  body.add(P.ell(hs([0, 1.515, 0.345]), [0.051, 0.0068, 0.017], null, { op: 'sub', ...hb, mat: lips, k: 0.008 })); // mouth line
  body.pair((s) => chain(bez(hs([s * 0.045, 1.500, 0.330]), hs([s * 0.05, 1.540, 0.350]), hs([s * 0.07, 1.580, 0.330]), 3), 0.014, 0.004, { ...hb, mat: tusk, k: 0.004 })); // tusks
  body.pair((s) => eye(hs([s * 0.04, 1.590, 0.305]), 0.014, { bone: 'Head', socket: lips, eye: eyeM }));
  if (opt.hero) {
    body.pair((s) => lids(hs([s * 0.04, 1.590, 0.305]), 0.014, s, { mat: skin }));
    body.pair((s) => roll([hs([s * 0.008, 1.606, 0.338]), hs([s * 0.045, 1.622, 0.338]), hs([s * 0.09, 1.632, 0.285])], 0.0125, 0.008, { mat: skin, k: 0.008 })); // knotted brow
    body.add(P.ell(hs([0, 1.6, 0.326]), [0.022, 0.02, 0.022], null, { ...hb, mat: skin, k: 0.014 })); // the brows meet over the nose
    body.add(P.cap(hs([0, 1.588, 0.333]), hs([0, 1.562, 0.358]), 0.012, 0.015, { ...hb, mat: skin, k: 0.012 })); // short bridge
    body.add(P.ell(hs([0, 1.553, 0.358]), [0.021, 0.0155, 0.015], null, { ...hb, mat: skin, k: 0.009 })); // blunt tip
    body.pair((s) => P.ell(hs([s * 0.03, 1.55, 0.346]), [0.0155, 0.014, 0.017], null, { ...hb, mat: skin, k: 0.007 })); // flared wings
    body.pair((s) => P.ell(hs([s * 0.0185, 1.541, 0.363]), [0.0095, 0.0062, 0.0095], eul(0.3, 0, s * 0.25), { op: 'sub', ...hb, mat: lips, k: 0.003 })); // two nostrils
    body.pair((s) => roll([hs([s * 0.035, 1.562, 0.338]), hs([s * 0.066, 1.55, 0.322]), hs([s * 0.075, 1.505, 0.31])], 0.007, 0.005, { mat: skin, k: 0.007 }));
    body.add(roll([hs([-0.062, 1.522, 0.31]), hs([0, 1.534, 0.375]), hs([0.062, 1.522, 0.31])], 0.0068, 0.0068, { mat: skin, k: 0.004 }));
    body.add(roll([hs([-0.064, 1.511, 0.31]), hs([0, 1.492, 0.378]), hs([0.064, 1.511, 0.31])], 0.0095, 0.0095, { mat: skin, k: 0.006 }));
    body.add(teeth(hs([0, 1.505, 0.345]), 6, 0.03, 0.012, 0.013, 0.0042, { mat: tusk }));
    body.pair((s) => P.ell(hs([s * 0.022, 1.45, 0.335]), [0.02, 0.016, 0.014], null, { ...hb, mat: skin, k: 0.01 })); // cleft chin
    for (const [x, y0, z0, y1, z1] of [[0.07, 1.6, 0.31, 1.54, 0.315]]) body.add(P.cap(hs([x, y0, z0]), hs([x - 0.02, y1, z1]), 0.0035, 0.002, { op: 'sub', ...hb, mat: lips, k: 0.004 })); // scar across the cheek
  }
  body.pair((s) => ear(hs([s * 0.09, 1.600, 0.210]), [s * 1, 0.25, -0.6], 0.11, 0.03, 0.01, { bone: 'Head', mat: skin, inner: earIn, up: [0, 0.425, 0.85], k: 0.015 }));
  // topknot: shaved skull with a black braided crest running back
  body.add(chain(bez(hs([0, 1.690, 0.175]), hs([0, 1.735, 0.075]), hs([0, 1.610, -0.030]), 5), 0.027, 0.018, { ...hb, mat: hair, k: 0.008, disp: DISP.fur(0.004, 120), dispAmp: 0.004 }));
  // ---- limbs: heavy arms, big fists, thick legs
  body.pair((s, sd) => arm(s, sd, L, { delt: 0.125, upper: 0.085, fore: 0.095, wrist: 0.058 }, { mat: skin, k: 0.03, kTorso: 0.06 }));
  body.pair((s, sd) => hand(s, sd, L.wrist, { len: 0.13, palm: 0.076, fing: 0.028, flen: 0.15, grip: sd === 'r' ? 0.85 : 0.6 }, { mat: skin }));
  body.pair((s, sd) => leg(s, sd, L, { thigh: 0.17, knee: 0.092, calf: 0.105, ankle: 0.06 }, { mat: skin, k: 0.03, kHip: 0.06 }));
  body.pair((s, sd) => foot(s, sd, L, { heel: 0.05, instep: 0.05, ball: 0.05, toes: 4, toe: 0.02, tl: 0.07, splay: 0.3 }, { mat: skin }));

  // ---- armour and gear
  const gear = new Part('gear', { smooth: 15, share: 1.5 });
  // big spiked pauldron on the left shoulder over a fur collar
  const gear2 = new Part('pauldron', { smooth: 10, share: 0.6, ...(opt.hero ? { tris: 3400, dens: 0.8 } : {}) });
  gear2.add(P.ell([0.35, 1.56, 0.02], [0.21, 0.11, 0.21], eul(0, 0, -0.35), { bone: 'clavicle_l', mat: iron, disp: DISP.flesh(0.004, 7), dispAmp: 0.004 })); // hammered
  gear2.add(P.torus([0.37, 1.5, 0.02], 1, 0.02, eul(0, 0, -0.35), { bone: 'clavicle_l', mat: ironDk }, [0.19, 0.19]));
  gear2.add(P.ell([0.45, 1.43, 0.02], [0.15, 0.07, 0.17], eul(0, 0, -0.75), { bone: 'clavicle_l', mat: iron }));
  gear2.add(P.ell([0.45, 1.43, 0.02], [0.13, 0.06, 0.15], eul(0, 0, -0.75), { op: 'sub', bone: 'clavicle_l', k: 0.004 }));
  for (const [dx, dz] of [[0.0, 0.0], [0.08, 0.08], [0.08, -0.08]]) gear2.add(chain([[0.33 + dx, 1.62, dz], [0.36 + dx * 1.3, 1.8, dz * 1.2]], 0.035, 0.004, { bone: 'clavicle_l', mat: iron, k: 0.012 }));
  for (let i = 0; i < 6; i++) { const a = -1.2 + i * 0.5; gear2.add(P.sphere([0.37 + Math.cos(a) * 0.17 * 0.94, 1.5 + Math.cos(a) * 0.17 * 0.34 + 0.02, Math.sin(a) * 0.17], 0.014, { bone: 'clavicle_l', mat: iron })); }
  gear.add(P.torus([0.04, 1.52, 0.03], 1, 0.085, eul(0.2, 0, -0.15), { bone: 'spine_03', mat: fur, disp: DISP.fur(0.01, 45), dispAmp: 0.01 }, [0.22, 0.17])); // fur collar
  if (opt.hero) { // the shoulder plate up close: rolled rim, a raised spine band and a row of rivets
    const pc = [0.35, 1.56, 0.02], pr = [0.21, 0.11, 0.21], Rp = eul(0, 0, -0.35), on = (u, v, lift) => { const r = Math.sqrt(1 - v * v), q = [Math.cos(u) * r * (pr[0] + lift), v * (pr[1] + lift), Math.sin(u) * r * (pr[2] + lift)]; return add(pc, [Rp[0] * q[0] + Rp[1] * q[1] + Rp[2] * q[2], Rp[3] * q[0] + Rp[4] * q[1] + Rp[5] * q[2], Rp[6] * q[0] + Rp[7] * q[1] + Rp[8] * q[2]]); };
    const o = { bone: 'clavicle_l', mat: iron }, ringP = (v, r, lift) => Array.from({ length: 33 }, (_, k) => on((k / 32) * Math.PI * 2, v, lift));
    gear2.add(chain(ringP(-0.06, 0, 0.004), 0.0125, 0.0125, { ...o, k: 0.003 }), chain(ringP(0.34, 0, 0.001), 0.0055, 0.0055, { ...o, mat: ironDk, k: 0.002 }));
    for (let k = 0; k < 18; k++) gear2.add(P.sphere(on(((k + 0.5) / 18) * Math.PI * 2, 0.15, 0.003), 0.0105, { ...o, mat: steel }));
  }
  let locks = [];
  if (opt.hero) { // the collar as overlapping tufts with a ragged edge
    const c0 = [0.04, 1.52, 0.03], Rc = eul(0.2, 0, -0.15), roots = [], rot = (q) => [Rc[0] * q[0] + Rc[1] * q[1] + Rc[2] * q[2], Rc[3] * q[0] + Rc[4] * q[1] + Rc[5] * q[2], Rc[6] * q[0] + Rc[7] * q[1] + Rc[8] * q[2]];
    [[1.35, 0.055], [0.85, 0.062], [0.35, 0.07], [-0.15, 0.078], [-0.65, 0.085]].forEach(([phi, L], row) => {
      for (let i = 0, N = 54; i < N; i++) {
        const a = ((i + (row % 2) * 0.5 + 0.3 * noise3(i * 2.3, row * 3.1, 0.7)) / N) * Math.PI * 2, n = [Math.cos(a) * Math.cos(phi), Math.sin(phi), Math.sin(a) * Math.cos(phi)];
        roots.push({ p: add(c0, rot([Math.cos(a) * 0.22 + n[0] * 0.082, n[1] * 0.082, Math.sin(a) * 0.17 + n[2] * 0.082])), n: rot(n), L });
      }
    });
    locks = shag(roots, 0.0145, { bone: 'spine_03', mat: fur });
  }
  // harness: two straps crossing the chest, iron ring at the sternum
  // straps and belt follow the skin: each point is pushed out from inside the body along its direction until it
  // leaves the body's distance field (the thicker build buried the old fixed-position straps)
  const onSkin = (c, d, lift) => { let q = 0; while (q < 0.6 && body.dist(c[0] + d[0] * q, c[1] + d[1] * q, c[2] + d[2] * q) < 0) q += 0.004; return add(c, d.map((v) => v * (q + lift))); };
  // hard planes on the soft body: abdominal blocks and a flat quadriceps plane on each thigh
  for (const y of [1.02, 1.1, 1.18]) body.pair((s) => P.box(onSkin([s * 0.05, y, 0], [0, 0, 1], -0.022), [0.045, 0.034, 0.03], null, 0.02, { bone: 'spine_01', mat: skin, k: 0.03 }));
  body.pair((s, sd) => P.box(onSkin([s * 0.135, 0.7, 0.02], [0, 0, 1], -0.03), [0.075, 0.13, 0.04], eul(-0.05, 0, 0), 0.03, { bone: `thigh_${sd}`, mat: skin, k: 0.04 }));
  // muscle separation so arms and thighs stop reading as putty: biceps / triceps / forearm extensor bellies and
  // the outer and teardrop quads, each pressed into the skin with a tight blend; knuckle ridge on each fist
  const mus = (c, dir, r, rot, bone) => P.ell(onSkin(c, dir, -Math.min(...r) * 0.75), r, rot, { bone, mat: skin, k: 0.018 });
  body.pair((s, sd) => [
    mus(mx([0.47, 1.44, 0.0], s), [0, 0.3, 1], [0.1, 0.055, 0.05], null, `upperarm_${sd}`), // biceps
    mus(mx([0.45, 1.43, 0.0], s), [0, 0.2, -1], [0.11, 0.06, 0.05], null, `upperarm_${sd}`), // triceps
    mus(mx([0.69, 1.44, 0.0], s), [0, 1, 0.3], [0.09, 0.045, 0.055], null, `lowerarm_${sd}`), // forearm extensors
    mus(mx([0.135, 0.72, 0.0], s), mx([1, 0, 0.3], s), [0.05, 0.14, 0.07], null, `thigh_${sd}`), // vastus lateralis
    mus(mx([0.12, 0.58, 0.0], s), mx([-0.6, 0, 1], s), [0.045, 0.06, 0.045], null, `thigh_${sd}`), // teardrop above the knee
    P.cap(mx([0.965, 1.47, -0.035], s), mx([0.965, 1.47, 0.06], s), 0.016, 0.016, { bone: `hand_${sd}`, mat: skin, k: 0.01 }), // knuckles
  ]);
  // separation grooves cut after the muscle bellies: deltoid / biceps, biceps / triceps, and between the quads
  body.pair((s, sd) => [
    P.cap(onSkin(mx([0.39, 1.47, 0], s), [0, 0.35, 1], -0.004), onSkin(mx([0.45, 1.39, 0], s), [0, -0.2, 1], 0.003), 0.009, 0.008, { op: 'sub', bone: `upperarm_${sd}`, mat: skin, k: 0.014 }),
    P.cap(onSkin(mx([0.42, 1.44, 0], s), mx([0, 0, 1], s).map((v, i) => (i === 0 ? 0 : v)).map((v, i) => (i === 1 ? -1 : 0)), -0.004), onSkin(mx([0.58, 1.44, 0], s), [0, -1, 0], 0.003), 0.008, 0.007, { op: 'sub', bone: `upperarm_${sd}`, mat: skin, k: 0.013 }),
    P.cap(onSkin(mx([0.165, 0.83, 0], s), [0, 0, 1], -0.004), onSkin(mx([0.15, 0.6, 0], s), [0, 0, 1], 0.002), 0.01, 0.009, { op: 'sub', bone: `thigh_${sd}`, mat: skin, k: 0.014 }),
  ]);
  const strap = (pts, r, o) => chain(pts, r, r, o);
  // own part: in the gear part the fur collar took nearly the whole decimation budget and the straps vanished
  const harness = new Part('harness', { smooth: 10, share: 2.5, share1: 0.35 });
  for (const fz of [1, -1]) {
    const pts = [];
    for (let i = 0; i <= 10; i++) { const t = i / 10, x = -0.2 + t * 0.4, y = 1.45 - t * 0.38; pts.push(onSkin([x * 0.3, y, 0], [x * 1.2, 0, fz], 0.022)); }
    harness.add(strap(pts, 0.028, { bone: 'spine_02', mat: leather, k: 0.006 }));
  }
  harness.add(P.torus(onSkin([0, 1.26, 0], [0, 0, 1], 0.03), 1, 0.014, eul(Math.PI / 2, 0, 0), { bone: 'spine_02', mat: iron }, [0.04, 0.04]));
  // breastplate: an iron shell a couple of cm off the chest (from the body's distance field), trimmed to a
  // shield-shaped footprint over the left pectoral, rivets round the edge, hung from the harness
  {
    const c = onSkin([0.1, 1.38, 0], [0.25, 0.1, 1], 0), a = 0.14, b = 0.13;
    // (a conforming |dist|-shell shredded the whole part: a domed plate pressed onto the skin reads cleaner)
    const pc = onSkin([0.1, 1.38, 0], [0.25, 0.1, 1], -0.012);
    harness.add(P.ell(pc, [a * 1.08, b * 1.08, 0.042], eul(-0.1, 0.24, 0), { bone: 'spine_03', mat: iron, disp: DISP.flesh(0.003, 7), dispAmp: 0.003 }));
    harness.add(P.torus(onSkin([0.1, 1.38, 0], [0.25, 0.1, 1], -0.004), 1, 0.012, eul(Math.PI / 2 - 0.1, 0.24, 0), { bone: 'spine_03', mat: ironDk }, [a * 1.06, b * 1.06]));
    for (let k = 0; k < 7; k++) { const an = (k / 7) * Math.PI * 2; harness.add(P.sphere(onSkin([c[0] + Math.cos(an) * a * 0.82, c[1] + Math.sin(an) * b * 0.82, 0], [0.25, 0.1, 1], 0.05), 0.013, { bone: 'spine_03', mat: ironDk })); }
  }
  // wide belt with a skull buckle
  for (const by of [0.955, 0.99, 1.025]) { // flat band: three close rows of a thin round strap
    const belt = [];
    for (let i = 0; i <= 28; i++) { const a = (i / 28) * Math.PI * 2; belt.push(onSkin([0, by, 0], [Math.sin(a), 0, Math.cos(a)], 0.012)); }
    harness.add(strap(belt, 0.026, { bone: 'pelvis', mat: leather, k: 0.012 }));
  }
  const buckle = onSkin([0, 0.99, 0], [0, 0, 1], 0.04);
  harness.add(P.ell(buckle, [0.055, 0.06, 0.03], null, { bone: 'pelvis', mat: bone, disp: DISP.stone(0.003, 40), dispAmp: 0.003 }));
  harness.pair((s) => P.sphere(add(buckle, [s * 0.022, 0.01, 0.025]), 0.012, { op: 'sub', bone: 'pelvis', k: 0.004 }));
  // iron bracers + knuckle wraps, knee wraps, boots
  // bracers sized from the forearm's actual skin radius (the fixed radii sat inside the thicker forearm), in the
  // harness part so they get their own triangle budget
  harness.pair((s, sd) => {
    const rAt = (x, y, z) => { let q = 0; while (q < 0.3 && body.dist(x, y + q, z) < 0) q += 0.002; let w = 0; while (w < 0.3 && body.dist(x, y, z + w) < 0) w += 0.002; return Math.max(q, w); };
    const a = mx([0.74, 1.43, 0.01], s), b = mx([0.85, 1.43, 0.02], s);
    const ra = rAt(...a) + 0.011, rb = rAt(...b) + 0.01;
    const o = { bone: `lowerarm_${sd}`, mat: s > 0 ? iron : leather };
    const cuff = P.cap(a, b, ra, rb); // starts a cuff's radius below the elbow: any higher and its rim swings into the biceps when the arm bends
    return [
      P.fn((x, y, z) => Math.max(cuff.dist(x, y, z), 0.725 - Math.abs(x)), cuff.bounds, { ...o, disp: DISP.flesh(0.002, 9), dispAmp: 0.002 }),
      P.torus(a, 1, 0.012, eul(0, 0, Math.PI / 2), { ...o, mat: s > 0 ? ironDk : leatherDk }, [ra + 0.004, ra + 0.004]),
      P.torus(b, 1, 0.011, eul(0, 0, Math.PI / 2), { ...o, mat: s > 0 ? ironDk : leatherDk }, [rb + 0.004, rb + 0.004]),
    ];
  });
  gear.pair((s, sd) => P.cap(mx([0.135, 0.1, -0.01], s), mx([0.14, 0.27, 0.0], s), 0.068, 0.06, { bone: `calf_${sd}`, mat: leatherDk }));
  gear.pair((s, sd) => P.torus(mx([0.135, 0.33, 0.02], s), 1, 0.014, null, { bone: `calf_${sd}`, mat: fur }, [0.065, 0.065]));
  // war kilt: red cloth front + back panels with leather tassets on the hips
  const kilt = new Part('kilt', { smooth: 10 });
  kilt.add(P.box([0, 0.78, 0.15], [0.12, 0.2, 0.012], eul(-0.12, 0, 0), 0.008, { bone: 'pelvis', mat: rag, disp: DISP.folds(0.006, 50), dispAmp: 0.007 }));
  kilt.add(P.box([0, 0.78, -0.14], [0.15, 0.2, 0.012], eul(0.15, 0, 0), 0.008, { bone: 'pelvis', mat: rag, disp: DISP.folds(0.006, 45), dispAmp: 0.007 }));
  kilt.pair((s) => P.box([s * 0.19, 0.86, 0.0], [0.012, 0.11, 0.12], eul(0, 0, s * -0.2), 0.008, { bone: 'pelvis', mat: leather, disp: DISP.stone(0.002, 30), dispAmp: 0.002 }));
  kilt.add(tatter(0.6, 0.08, 25, { bone: 'pelvis' }));
  // ---- weapons (right fist grips along +Z)
  const G = [-(L.wrist[0] + 0.115 * 0.85), L.wrist[1] - 0.02, L.wrist[2]];
  const axe = new Part('axe', { smooth: 0, share: 0.5, pose: { pivot: G, rot: [0, 0.3, 0] } });
  axe.add(P.cap(add(G, [0, 0, -0.35]), add(G, [0, 0, 0.75]), 0.022, 0.02, { bone: 'hand_r', mat: wood, kit: 0b0111 }));
  axe.add(P.torus(add(G, [0, 0, 0.58]), 1, 0.012, eul(Math.PI / 2, 0, 0), { bone: 'hand_r', mat: leatherDk, kit: 0b0111 }, [0.026, 0.026]));
  // bearded crescent blade at the head; blade toward +X of the right hand (= up when the arm hangs)
  axe.add(P.fn((x, y, z) => {
    const px = x - G[0], py = y - G[1], pz = z - (G[2] + 0.62);
    const r = Math.hypot(px - 0.05, pz) - 0.21; // outer arc
    const slab = Math.abs(py) - 0.014 + 0.01 * Math.min(1, Math.max(0, (Math.hypot(px, pz) - 0.08) / 0.15));
    const half = -px + 0.015;
    const inner = 0.13 - Math.hypot(px - 0.21, pz + 0.12); // carve the beard curve below
    const inner2 = 0.13 - Math.hypot(px - 0.21, pz - 0.14);
    return Math.max(r, slab, half, inner, inner2);
  }, [G[0] - 0.05, G[1] - 0.05, G[2] + 0.35, G[0] + 0.3, G[1] + 0.05, G[2] + 0.9], { bone: 'hand_r', mat: steel, kit: 0b0111 }));
  axe.add(chain([add(G, [-0.01, 0, 0.62]), add(G, [-0.15, 0, 0.6])], 0.03, 0.004, { bone: 'hand_r', mat: iron, kit: 0b0111 }));
  const cleaver = new Part('cleaver', { smooth: 0, share: 0.4 });
  cleaver.add(P.cap(add(G, [0, 0, -0.12]), add(G, [0, 0, 0.12]), 0.024, 0.022, { bone: 'hand_r', mat: wood, kit: 0b1000 }));
  cleaver.add(P.box(add(G, [0.06, 0, 0.45]), [0.1, 0.01, 0.3], null, 0.006, { bone: 'hand_r', mat: steel, kit: 0b1000 }));
  cleaver.add(P.plane(add(G, [0.16, 0, 0.75]), [0.55, 0, 0.83], { op: 'int', bone: 'hand_r' }));
  const shield = new Part('shield', { smooth: 0, share: 0.4 });
  // round shield strapped to the outer forearm (back of the arm faces +Y in the T-pose)
  shield.add(P.cap([0.68, 1.5, 0.0], [0.68, 1.54, 0.0], 0.33, 0.3, { bone: 'lowerarm_l', mat: wood, kit: 0b1000, disp: DISP.hide(0.004, 30), dispAmp: 0.004 }));
  shield.add(P.torus([0.68, 1.52, 0.0], 1, 0.025, null, { bone: 'lowerarm_l', mat: iron, kit: 0b1000 }, [0.32, 0.32]));
  shield.add(P.sphere([0.68, 1.55, 0.0], 0.07, { bone: 'lowerarm_l', mat: steel, kit: 0b1000 }));
  return {
    kind: 'orc', height: 1.9, rig, voxel: 0.0055,
    parts: [body, gear, harness, gear2, kilt, axe, cleaver, shield], locks,
    hero: { pupil: 'round', flush: 0x7a3a28, size: 1280 }, // close-up maps (hero-paint.mjs)
    lod0: 7200, lod1: 650, gradLo: 0.55, gradTop: 0.9,
  };
}
