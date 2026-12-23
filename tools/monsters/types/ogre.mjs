// Ogre (3.8 m): olive, weather-beaten brute, gorilla-heavy. Hunched mountain of shoulder and trapezius with the small,
// low-browed head slung forward under it, barrel chest over a hanging gut, short bowed legs (~40 %), arms long enough
// that the knuckles hang at knee height. Iron plate strapped to one shoulder, chain + skull trophies, red loin rag,
// tree-trunk club with iron bands (or a stone maul).
import { humanoid } from '../rig.mjs';
import { P, Part, mat, arm, hand, leg, foot, eye, ear, chain, bez, add, eul, frameY, DISP, fbm, noise3, smooth, tint, tatter, mx, lids, roll, teeth, norm, sub, mul, shag, ellRoots } from './_kit.mjs';

export default function ogre(opt = {}) {
  const L = {
    pelvis: [0, 1.56, -0.05], spine01: [0, 1.78, -0.04], spine02: [0, 2.12, 0.0], spine03: [0, 2.48, 0.1],
    neck: [0, 2.78, 0.34], head: [0, 2.88, 0.46],
    clav: [0.12, 2.74, 0.2], shoulder: [0.68, 2.74, 0.08], elbow: [1.4, 2.74, 0.04], wrist: [2.04, 2.74, 0.08],
    hip: [0.3, 1.5, -0.02], knee: [0.37, 0.84, 0.12], ankle: [0.38, 0.2, -0.05], ball: [0.4, 0.05, 0.27],
  };
  // leg-length warp: thighs compressed (hip 1.5 -> 1.25), everything above shifted down 0.25 m
  const wy = (y) => (y >= 1.5 ? y - 0.25 : y <= 0.84 ? y : 0.84 + (y - 0.84) * (0.41 / 0.66));
  const W = (p) => [p[0], wy(p[1]), p[2]];
  for (const k of Object.keys(L)) L[k] = W(L[k]);
  const Pw = { ...P, sphere: (c, ...r) => P.sphere(W(c), ...r), cap: (a, b, ...r) => P.cap(W(a), W(b), ...r), ell: (c, ...r) => P.ell(W(c), ...r), box: (c, ...r) => P.box(W(c), ...r), torus: (c, ...r) => P.torus(W(c), ...r), plane: (c, ...r) => P.plane(W(c), ...r) };
  const chainW = (pts, ...r) => chain(pts.map(W), ...r);
  const rig = humanoid(L);
  const skin = mat(opt.hero ? 0x56562f : 0x676440, { id: 'skin',
    r: 0.72, name: 'skin', mottle: 0.2, paint: (x, y, z, c) => {
      // weathered olive hide: bark-dark back and legs, a tanned gut, the light kept for shoulders, brow and knuckles
      const n = fbm(x * 4, y * 4, z * 4, 3), n2 = fbm(x * 2.2 + 7, y * 2.2, z * 2.2, 3), ax = Math.abs(x);
      let o = c;
      o = tint(o, 0x33301f, smooth(0.0, -0.25, z - 0.25 * (y - 2.3)) * 0.6); // darker back and flanks
      o = tint(o, 0x86754f, smooth(1.3, 1.55, y) * smooth(2.0, 1.75, y) * smooth(0.2, 0.45, z) * 0.7); // tanned gut
      o = tint(o, opt.hero ? 0x757044 : 0x908a60, smooth(2.35, 2.62, y) * smooth(-0.25, 0.1, z) * 0.55); // sun on shoulders, traps and brow
      o = tint(o, 0x7a4a3a, smooth(0.15, 0.55, n2) * 0.5); // raw, wind-burnt patches
      o = tint(o, 0x33331f, smooth(0.05, 0.4, n) * 0.75); // broad moss-dark blotches
      o = tint(o, 0x2c251a, smooth(1.0, 0.15, y) * 0.75); // mud to the knees
      o = tint(o, 0x2e281c, smooth(1.55, 2.05, ax) * smooth(0.0, 0.4, n + 0.25) * 0.65); // filthy forearms and fists
      // long healed cuts: three across the gut, two over each shoulder and forearm, pale and pink
      const cut = (u, v, w) => smooth(w, w * 0.35, Math.abs(u + 0.03 * Math.sin(v * 9))) * smooth(0.05, 0.12, Math.abs(((v * 1.3 + 9) % 1) - 0.0));
      const gut = z > 0.3 && ax < 0.38 && y < 2.1 && y > 1.35 ? Math.max(cut(y - 1.72 - 0.45 * x, x, 0.028), cut(y - 1.55 - 0.5 * x, x + 0.3, 0.022)) : 0;
      const arm = ax > 0.45 && ax < 1.75 ? Math.max(cut(x - 0.95 + 0.5 * z, z, 0.03), cut(x + 0.72 - 0.6 * z, z, 0.03), cut(x - 1.5 - 0.4 * z, z, 0.026)) : 0;
      return tint(o, 0xb07a62, Math.max(gut, arm) * 0.75);
    },
  });
  const earIn = mat(0x8a5a44, { id: 'earIn', r: 0.7 });
  const lips = mat(0x2a1c18, { id: 'lips', r: 0.75 });
  const tusk = mat(0xe8dcb8, { id: 'tusk', r: 0.45, wear: 0.4 });
  const eyeM = mat(0xffb020, { id: 'eyeM', e: 2.2, r: 0.3 });
  const nail = mat(0x2c2620, { id: 'nail', r: 0.6 });
  const iron = mat(opt.hero ? 0x3e3b38 : 0x58544e, { id: 'iron', r: 0.5, m: 0.7, wear: 1, dirt: 0.8, paint: (x, y, z, c) => tint(c, 0x6e3a1c, smooth(0.1, 0.55, fbm(x * 10, y * 10, z * 10, 2)) * 0.75) });
  const steel = mat(0x74767c, { id: 'steel', r: 0.45, m: 0.85 });
  // forged plate: dark blued iron, bright worn edges (no stony displacement: that read as rock)
  const forged = mat(0x46423e, { id: 'forged', r: 0.72, m: 0.45, wear: 1.4, dirt: 1.0, mottle: 0.2, paint: (x, y, z, c) => tint(c, 0x6e3a1c, smooth(0.3, 0.7, fbm(x * 12, y * 12, z * 12, 2)) * 0.4) }); // matte hammered iron (a glossy dome read as a wok)
  const leather = mat(0x5a3b24, { id: 'leather', r: 0.8 });
  const leatherDk = mat(0x2e1c10, { id: 'leatherDk', r: 0.85 });
  const rag = mat(0x9c2a18, { id: 'rag', r: 0.92, rag: true, paint: (x, y, z, c) => tint(c, 0x4a120a, smooth(0.25, 0.7, fbm(x * 4, y * 9, z * 4, 2))) });
  const wood = mat(0x5a3d26, { id: 'wood', r: 0.9, paint: (x, y, z, c) => tint(c, 0x2e1d12, smooth(-0.2, 0.5, noise3(x * 30, y * 2, z * 30)) * 0.7) });
  const bone = mat(0xd9cba8, { id: 'bone', r: 0.6 });
  const stone = mat(0x544c40, { id: 'stone', r: 0.85, wear: 0.4, paint: (x, y, z, c) => tint(c, 0x2c2620, smooth(0.0, 0.6, fbm(x * 8, y * 8, z * 8, 3))) });
  const hair = mat(0x3a2414, { id: 'hair', r: 0.9 });

  const body = new Part('body', { smooth: 40 });
  const warts = { disp: DISP.warts(0.006, 9), dispAmp: 0.008 };
  // pelvis + gut: the belly hangs but stays narrower than the chest
  body.add(Pw.ell([0, 1.58, -0.04], [0.42, 0.26, 0.32], null, { bone: 'pelvis', mat: skin }));
  body.add(Pw.ell([0, 1.82, 0.12], [0.43, 0.36, 0.36], eul(0.2, 0, 0), { bone: 'spine_01', mat: skin, k: 0.12 })); // gut
  body.add(Pw.ell([0, 1.55, -0.22], [0.36, 0.2, 0.16], null, { bone: 'pelvis', mat: skin, k: 0.1 })); // glutes
  // barrel chest and the great hump of trapezius / rhomboids the head hangs in front of
  body.add(Pw.ell([0, 2.3, 0.08], [0.56, 0.36, 0.42], null, { bone: 'spine_02', mat: skin, k: 0.14, ...warts }));
  body.pair((s) => Pw.box([s * 0.24, 2.52, 0.38], [0.24, 0.13, 0.08], eul(-0.35, s * 0.25, s * -0.12), 0.1, { bone: 'spine_03', mat: skin, k: 0.1 })); // flat heavy pec shelf
  body.add(Pw.ell([0, 2.72, 0.06], [0.66, 0.22, 0.34], null, { bone: 'spine_03', mat: skin, k: 0.12 })); // shoulder girdle
  body.add(Pw.ell([0, 2.86, -0.06], [0.42, 0.26, 0.34], eul(0.35, 0, 0), { bone: 'spine_03', mat: skin, k: 0.14, ...warts })); // hump
  body.pair((s) => Pw.ell([s * 0.3, 2.9, 0.12], [0.3, 0.17, 0.22], eul(0.2, 0, s * -0.45), { bone: 'spine_03', mat: skin, k: 0.12 })); // traps
  body.pair((s) => Pw.cap([s * 0.42, 2.6, -0.15], [s * 0.25, 1.95, -0.05], 0.22, 0.12, { bone: 'spine_02', mat: skin, k: 0.12 })); // lats
  body.pair((s) => Pw.box([s * 0.3, 2.55, -0.3], [0.17, 0.2, 0.04], eul(0.45, s * -0.45, 0), 0.04, { bone: 'spine_03', mat: skin, k: 0.06 })); // scapulae
  for (let i = 0; i < 8; i++) body.add(Pw.sphere([0, 1.75 + i * 0.13, -0.28 - Math.sin(i / 7 * Math.PI) * 0.08 + (i > 5 ? 0.05 : 0)], 0.035, { bone: i < 3 ? 'spine_01' : i < 6 ? 'spine_02' : 'spine_03', mat: skin, k: 0.07 })); // spine knobs
  body.add(Pw.cap([0, 2.74, 0.24], [0, 2.86, 0.44], 0.2, 0.18, { bone: 'neck_01', mat: skin, k: 0.1 }));
  // ---- head (cranium + jaw ~0.56 m = H/6.8): small sloped skull, huge jaw, deep-set eyes
  const hb = { bone: 'Head' };
  const hc = [0, 2.98, 0.5];
  const h = (p) => add(hc, p);
  body.add(Pw.ell(h([0, 0.06, -0.05]), [0.18, 0.14, 0.22], eul(-0.45, 0, 0), { ...hb, mat: skin, k: 0.06 })); // low sloped cranium
  body.pair((s) => Pw.ell(h([s * 0.098, 0.082, 0.135]), [0.112, 0.05, 0.078], eul(0.2, s * 0.42, s * 0.2), { ...hb, mat: skin, k: 0.045, ...warts })); // brow: two heavy lobes with a notch between, running back into the temples
  body.add(Pw.sphere(h([0, 0.04, 0.2]), 0.045, { op: 'sub', ...hb, mat: lips, k: 0.03 }));
  body.pair((s) => Pw.ell(h([s * 0.12, -0.02, 0.13]), [0.07, 0.06, 0.07], null, { ...hb, mat: skin, k: 0.04 })); // cheeks
  body.add(Pw.ell(h([0, -0.02, 0.2]), [0.065, 0.06, 0.06], eul(0.4, 0, 0), { ...hb, mat: skin, k: 0.03, ...warts })); // broad pug nose
  body.pair((s) => Pw.sphere(h([s * 0.032, -0.05, 0.25]), 0.014, { op: 'sub', ...hb, mat: lips, k: 0.008 }));
  body.add(Pw.ell(h([0, -0.17, 0.12]), [0.22, 0.11, 0.15], eul(-0.15, 0, 0), { ...hb, mat: skin, k: 0.05 })); // massive jaw
  body.pair((s) => Pw.ell(h([s * 0.17, -0.12, 0.0]), [0.07, 0.11, 0.09], null, { ...hb, mat: skin, k: 0.06 })); // jowls
  body.add(Pw.ell(h([0, -0.11, 0.25]), [0.12, 0.012, 0.04], null, { op: 'sub', ...hb, mat: lips, k: 0.012 })); // mouth
  body.pair((s) => chainW(bez(h([s * 0.095, -0.15, 0.22]), h([s * 0.15, -0.09, 0.3]), h([s * 0.165, 0.05, 0.25]), 4), 0.036, 0.006, { ...hb, mat: tusk, k: 0.006 })); // tusks
  body.pair((s) => eye(W(h([s * 0.075, 0.025, 0.17])), 0.019, { bone: 'Head', socket: lips, eye: eyeM }));
  if (opt.hero) {
    body.add(P.ell(W(h([0, 0.082, 0.165])), [0.05, 0.03, 0.045], null, { ...hb, mat: skin, k: 0.03 })); // the notch between the brows is a crease, not a hole
    body.pair((s) => lids(W(h([s * 0.075, 0.025, 0.17])), 0.019, s, { mat: skin, tilt: 0.2 }));
    body.pair((s) => roll([W(h([s * 0.012, 0.062, 0.215])), W(h([s * 0.08, 0.085, 0.235])), W(h([s * 0.17, 0.08, 0.14]))], 0.024, 0.015, { mat: skin, k: 0.018 }));
    body.pair((s) => P.ell(W(h([s * 0.05, -0.035, 0.235])), [0.026, 0.024, 0.03], null, { ...hb, mat: skin, k: 0.014 }));
    body.pair((s) => P.ell(W(h([s * 0.03, -0.052, 0.262])), [0.014, 0.011, 0.016], null, { op: 'sub', ...hb, mat: lips, k: 0.006 }));
    body.pair((s) => roll([W(h([s * 0.065, -0.02, 0.215])), W(h([s * 0.13, -0.05, 0.2])), W(h([s * 0.15, -0.14, 0.17]))], 0.016, 0.011, { mat: skin, k: 0.016 }));
    body.pair((s) => roll([W(h([s * 0.035, -0.012, 0.18])), W(h([s * 0.085, -0.032, 0.2])), W(h([s * 0.13, 0.0, 0.15]))], 0.01, 0.006, { mat: skin, k: 0.01 })); // eye bags
    body.add(roll([W(h([-0.13, -0.095, 0.17])), W(h([0, -0.075, 0.3])), W(h([0.13, -0.095, 0.17]))], 0.014, 0.014, { mat: skin, k: 0.01 }));
    body.add(roll([W(h([-0.135, -0.118, 0.17])), W(h([0, -0.15, 0.31])), W(h([0.135, -0.118, 0.17]))], 0.021, 0.021, { mat: skin, k: 0.012 }));
    body.add(teeth(W(h([0, -0.125, 0.235])), 7, 0.07, 0.03, 0.03, 0.0095, { mat: tusk }));
  }
  body.pair((s) => ear(W(h([s * 0.17, 0.02, -0.02])), [s, 0.0, -0.5], 0.12, 0.05, 0.015, { bone: 'Head', mat: skin, inner: earIn, up: [0, 1, 0], k: 0.02 }));
  body.add(chainW(bez(h([0, 0.17, -0.12]), h([0, 0.24, -0.26]), h([0, 0.02, -0.38]), 4), 0.065, 0.03, { ...hb, mat: hair, k: 0.03, disp: DISP.fur(0.006, 60), dispAmp: 0.006 })); // greasy mane from under the cap
  // black beard: a wedge of hair off the jaw in three clumps, the middle one bound with an iron ring
  body.add(chainW(bez(h([0, -0.21, 0.19]), h([0, -0.33, 0.27]), h([0, -0.52, 0.24]), 4), 0.085, 0.022, { ...hb, mat: hair, k: 0.03, disp: DISP.fur(0.008, 55), dispAmp: 0.008 }));
  body.pair((s) => chainW(bez(h([s * 0.13, -0.17, 0.12]), h([s * 0.17, -0.3, 0.2]), h([s * 0.1, -0.42, 0.24]), 4), 0.068, 0.018, { ...hb, mat: hair, k: 0.03, disp: DISP.fur(0.008, 55), dispAmp: 0.008 }));
  body.add(Pw.torus(h([0, -0.42, 0.262]), 1, 0.014, eul(0.1, 0, 0), { ...hb, mat: iron }, [0.045, 0.045]));
  // ---- limbs: gorilla arms with Popeye forearms, huge fists, short pillar legs
  if (opt.hero) { // three old cuts healed proud across the bare left shoulder
    const scar = mat(0xa8745e, { id: 'skinDk', r: 0.5 });
    const on = (x, y, z) => { const c = W([0.62, 2.72, 0.06]), d = norm(sub(W([x, y, z]), c)); let q = 0; while (q < 0.8 && body.dist(c[0] + d[0] * q, c[1] + d[1] * q, c[2] + d[2] * q) < 0) q += 0.004; return add(c, mul(d, q - 0.002)); };
    for (const k of [0, 1, 2]) body.add(chain(Array.from({ length: 7 }, (_, i) => on(0.52 + i * 0.05 + k * 0.05, 2.98 - i * 0.055 + k * 0.012, 0.3 + k * 0.075 - i * 0.012)), 0.0085, 0.006, { bone: 'clavicle_l', mat: scar, k: 0.012 }));
  }
  // hard planes on the soft mass: a flat lower-belly shelf and a crease under the chest
  body.add(Pw.ell([0, 1.76, 0.24], [0.4, 0.31, 0.34], eul(0.25, 0, 0), { bone: 'spine_01', mat: skin, k: 0.1 })); // round, heavy gut hanging over the belt
  body.add(Pw.ell([0, 1.62, 0.36], [0.3, 0.14, 0.2], eul(0.3, 0, 0), { bone: 'spine_01', mat: skin, k: 0.09 })); // its sagging underside
  body.add(Pw.box([0, 2.04, 0.46], [0.34, 0.025, 0.12], eul(0.25, 0, 0), 0.012, { op: 'sub', bone: 'spine_02', mat: skin, k: 0.03 })); // deep crease under the chest
  body.add(Pw.sphere([0, 1.74, 0.6], 0.03, { op: 'sub', bone: 'spine_01', mat: skin, k: 0.02 })); // navel
  body.pair((s, sd) => arm(s, sd, L, { delt: 0.27, upper: 0.17, fore: 0.2, wrist: 0.12 }, { mat: skin, k: 0.06, kTorso: 0.14 }));
  body.pair((s, sd) => hand(s, sd, L.wrist, { len: 0.2, palm: 0.13, fing: 0.046, flen: 0.22, claw: 0.04, grip: sd === 'r' ? 0.85 : 0.55 }, { mat: skin, claw: nail }));
  body.pair((s, sd) => leg(s, sd, L, { thigh: 0.26, knee: 0.17, calf: 0.19, ankle: 0.12 }, { mat: skin, k: 0.1, kHip: 0.14 }));  // high blend: one muscled mass, not stacked lumps
  // hard planes after the soft leg mass: a flat quadriceps plane down the front of each thigh, flat-faced kneecaps,
  // a shin plane and tibial crest
  body.pair((s, sd) => Pw.box([s * 0.35, 1.18, 0.21], [0.15, 0.22, 0.05], eul(-0.12, 0, 0), 0.04, { bone: `thigh_${sd}`, mat: skin, k: 0.06 }));
  body.pair((s, sd) => Pw.box([s * 0.52, 1.15, 0.05], [0.04, 0.2, 0.13], eul(0, 0, s * -0.1), 0.03, { bone: `thigh_${sd}`, mat: skin, k: 0.05 })); // outer thigh plane
  body.pair((s, sd) => Pw.ell([s * 0.39, 0.62, -0.06], [0.15, 0.17, 0.1], null, { bone: `calf_${sd}`, mat: skin, k: 0.06 })); // calf belly behind the flat shin
  body.pair((s, sd) => Pw.box([s * 0.47, 0.58, 0.05], [0.035, 0.18, 0.1], eul(0, 0, s * -0.05), 0.025, { bone: `calf_${sd}`, mat: skin, k: 0.04 })); // outer calf plane
  body.pair((s, sd) => Pw.box([s * 0.37, 0.86, 0.29], [0.085, 0.095, 0.04], eul(0.1, 0, 0), 0.035, { bone: `calf_${sd}`, mat: skin, k: 0.02 })); // kneecaps: broad, flat-faced
  body.pair((s, sd) => Pw.box([s * 0.378, 0.52, 0.2], [0.07, 0.24, 0.035], eul(0.26, 0, 0), 0.012, { bone: `calf_${sd}`, mat: skin, k: 0.015 })); // shin: a flat bony plane down the front
  body.pair((s, sd) => Pw.box([s * 0.378, 0.52, 0.225], [0.012, 0.22, 0.02], eul(0.26, 0, 0.785), 0.006, { bone: `calf_${sd}`, mat: skin, k: 0.012 })); // tibial crest
  body.pair((s, sd) => foot(s, sd, L, { heel: 0.12, instep: 0.12, ball: 0.12, toes: 3, toe: 0.05, tl: 0.12, splay: 0.35 }, { mat: skin, claw: nail }));

  // ---- gear
  const gear = new Part('gear', { smooth: 15 });
  // riveted iron plate strapped to the right shoulder, held by a chest strap
  gear.add(Pw.ell([-0.72, 2.88, 0.06], [0.36, 0.14, 0.36], eul(0, 0, 0.35), { bone: 'clavicle_r', mat: forged, disp: (x, y, z) => -0.004 * Math.max(0, Math.sin(x * 55 + Math.sin(z * 40) * 2) * Math.sin(z * 55 + Math.sin(x * 37) * 2)) ** 2, dispAmp: 0.004 })); // hammer dents
  { // strap following the dome, front to back
    const c = Math.cos(0.35), sn = Math.sin(0.35), pts = [];
    for (let i = 0; i <= 10; i++) { const lz = -0.34 + i * 0.068, ly = 0.14 * Math.sqrt(Math.max(0, 1 - (lz / 0.36) ** 2)) + 0.012, lx = 0.03; pts.push(W([-0.72 + lx * c - ly * sn, 2.88 + lx * sn + ly * c, 0.06 + lz])); }
    gear.add(chain(pts, 0.026, 0.026, { bone: 'clavicle_r', mat: leather, k: 0.006 }));
  }
  gear.add(Pw.box([-0.7, 2.97, 0.3], [0.045, 0.04, 0.02], eul(0, 0, 0.35), 0.006, { bone: 'clavicle_r', mat: iron, k: 0.004 })); // buckle
  gear.add(Pw.box([-0.72, 2.99, 0.06], [0.3, 0.025, 0.02], eul(0, 0, 0.35), 0.012, { bone: 'clavicle_r', mat: forged, k: 0.02 })); // raised ridge
  gear.add(Pw.torus([-0.72, 2.83, 0.06], 1, 0.028, eul(0, 0, 0.35), { bone: 'clavicle_r', mat: iron }, [0.37, 0.37])); // forged rolled edge
  for (let i = 0; i < 12; i++) { // rivet ring on the dome (ellipse point at 0.8 radius, rotated with the plate)
    const a = (i / 12) * Math.PI * 2, lx = Math.cos(a) * 0.29, ly = 0.14 * 0.6 - 0.008, c = Math.cos(0.35), sn = Math.sin(0.35);
    gear.add(Pw.sphere(add([-0.72, 2.88, 0.06], [lx * c - ly * sn, lx * sn + ly * c, Math.sin(a) * 0.29]), 0.022, { bone: 'clavicle_r', mat: steel }));
  }
  gear.add(Pw.ell([-0.88, 2.74, 0.06], [0.28, 0.12, 0.32], eul(0, 0, 0.65), { bone: 'clavicle_r', mat: iron, k: 0.01 }));
  for (let i = 0; i < 5; i++) gear.add(Pw.sphere([-0.48 - i * 0.1, 3.0 - i * 0.04 - (i > 2 ? 0.05 : 0), 0.38], 0.025, { bone: 'clavicle_r', mat: steel }));
  // iron cap hammered onto the skull: a dome with a rolled rim, a ridge and a nose bar, one horn whole and one snapped off
  const cap = new Part('cap', { smooth: 8, share: 0.9, share1: 0.9 }), cb = { bone: 'Head' };
  cap.add(Pw.ell(h([0, 0.115, -0.05]), [0.2, 0.135, 0.225], eul(-0.35, 0, 0), { ...cb, mat: forged }));
  cap.add(Pw.box(h([0, -0.02, 0.0]), [0.4, 0.085, 0.4], eul(-0.35, 0, 0), 0.01, { op: 'sub', ...cb, mat: forged }));
  cap.add(Pw.torus(h([0, 0.09, -0.045]), 1, 0.017, eul(-0.35, 0, 0), { ...cb, mat: iron }, [0.198, 0.222]));
  cap.add(chainW(bez(h([0, 0.13, 0.165]), h([0, 0.29, 0.02]), h([0, 0.2, -0.24]), 6), 0.02, 0.02, { ...cb, mat: iron, k: 0.01 }));
  cap.add(chainW([h([0, 0.15, 0.165]), h([0, 0.075, 0.235]), h([0, 0.02, 0.262])], 0.022, 0.017, { ...cb, mat: iron, k: 0.006 }));
  cap.add(chainW(bez(h([0.17, 0.13, -0.06]), h([0.36, 0.17, -0.06]), h([0.34, 0.38, 0.0]), 5), 0.055, 0.008, { ...cb, mat: tusk, k: 0.01 }));
  cap.add(chainW([h([-0.17, 0.13, -0.06]), h([-0.255, 0.155, -0.06])], 0.055, 0.045, { ...cb, mat: tusk, k: 0.01 }));
  // gut plate: a round iron boss strapped over the belly, the mark of the clan's biggest eater
  const plate = new Part('gutplate', { smooth: 8, share: 0.9, share1: 0.9 }), Rg = eul(1.35, 0, 0), gc = [0, 1.8, 0.545], gb = { bone: 'spine_01' };
  plate.add(Pw.ell(gc, [0.27, 0.085, 0.27], Rg, { ...gb, mat: forged }), Pw.torus(gc, 1, 0.028, Rg, { ...gb, mat: iron }, [0.27, 0.27]));
  plate.add(chainW([add(gc, [0, 0.0, 0.06]), add(gc, [0, 0.02, 0.2])], 0.055, 0.006, { ...gb, mat: steel, k: 0.02 }));
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + 0.39; plate.add(Pw.sphere(add(gc, [Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0.05 - Math.sin(a) * 0.04]), 0.02, { ...gb, mat: steel })); }
  plate.pair((s) => chainW(bez(add(gc, [s * 0.25, 0.04, -0.03]), add(gc, [s * 0.44, 0.03, -0.22]), add(gc, [s * 0.44, 0.0, -0.5]), 4), 0.03, 0.03, { ...gb, mat: leatherDk }));
  // a bear pelt slung over the back with its strap: breaks the bare slab the gameplay camera looks down on
  const pelt = new Part('pelt', { smooth: 15, share: 0.6, share1: 0.75 });
  const bear = mat(0x553620, { id: 'fur', r: 0.8, wear: 0, paint: (x, y, z, c) => tint(c, 0x8a6036, smooth(0.0, 0.6, noise3(x * 12, y * 5, z * 12)) * 0.5) });
  const locks = [];
  const outOf = (p, d, lift) => { const n = norm(d); let q = 0; while (q < 1.2 && body.dist(p[0] + n[0] * q, p[1] + n[1] * q, p[2] + n[2] * q) < 0) q += 0.01; return add(p, mul(n, q + lift)); };
  for (const [x, up, w, hh] of [[-0.12, 1, 0.26, 0.3], [0.2, 1.1, 0.25, 0.28], [0.02, 0.35, 0.28, 0.3], [0.1, -0.15, 0.22, 0.28], [-0.3, 0.7, 0.18, 0.24]]) { // from the top of the shoulders down the spine
    const d = norm([x * 0.9, up, -0.3]), c = outOf([x * 0.7, 2.18, 0.08], d, 0.0), Rp = frameY(d, [0, -0.6, -1]);
    if (opt.hero) locks.push(...shag(ellRoots(c, [w, 0.075, hh], Rp, 5, 15, 0.21, { hi: 0.95, lo: 0.05 }), 0.05, { bone: up > 0.2 ? 'spine_03' : 'spine_02', mat: bear }));
    pelt.add(P.ell(c, [w, 0.075, hh], Rp, { bone: up > 0.2 ? 'spine_03' : 'spine_02', mat: bear, k: 0.07, disp: DISP.fur(0.018, 22), dispAmp: 0.018 }));
  }
  gear.add(chain(Array.from({ length: 9 }, (_, i) => { const t = i / 8, x = -0.5 + t * 0.98; return outOf([x * 0.55, 2.3 - t * 0.6, 0], [x * 0.9, 1.1 - t * 1.1, -1], 0.06); }), 0.045, 0.045, { bone: 'spine_02', mat: leatherDk, k: 0.01 }));
  gear.add(Pw.box([0, 2.35, 0.0], [0.75, 0.05, 0.03], frameY([0.75, -0.66, 0.0], [0, 0, 1]), 0.015, { bone: 'spine_02', mat: leatherDk, k: 0 }));
  gear.add(Pw.torus([-0.72, 2.86, 0.06], 1, 0.035, eul(0, 0, 0.35), { bone: 'clavicle_r', mat: leatherDk }, [0.35, 0.35])); // rolled rim
  // chain bandolier with skull trophies on the other diagonal
  for (let i = 0; i <= 12; i++) {
    const t = i / 12, p = [0.55 - t * 1.0, 2.75 - t * 0.95, 0.56 + Math.sin(t * Math.PI) * 0.06 - Math.sin(t * Math.PI) * 0.02 - (t > 0.6 ? (t - 0.6) * 0.3 : 0)];
    gear.add(Pw.torus(p, 1, 0.016, eul(0, 0, (i % 2) * 1.57 + 0.85), { bone: 'spine_02', mat: iron }, [0.05, 0.05]));
  }
  for (const t of [0.35, 0.65]) {
    const p = [0.55 - t * 1.0, 2.66 - t * 0.95, 0.66];
    gear.add(Pw.ell(p, [0.07, 0.08, 0.075], null, { bone: 'spine_02', mat: bone }));
    gear.pair((s) => Pw.sphere(add(p, [s * 0.028, 0.0, 0.07]), 0.02, { op: 'sub', bone: 'spine_02', k: 0.006 }));
  }
  // rope belt, hide wraps on the forearms and shins
  gear.add(Pw.torus([0, 1.7, 0.02], 1, 0.05, eul(0.12, 0, 0), { bone: 'pelvis', mat: leather }, [0.44, 0.4]));
  gear.pair((s, sd) => Pw.cap(mx([1.75, 2.74, 0.06], s), mx([2.0, 2.74, 0.08], s), 0.17, 0.14, { bone: `lowerarm_${sd}`, mat: leatherDk, disp: DISP.folds(0.004, 20), dispAmp: 0.004 }));
  gear.pair((s, sd) => Pw.cap(mx([0.38, 0.2, -0.045], s), mx([0.378, 0.32, -0.02], s), 0.145, 0.15, { bone: `calf_${sd}`, mat: leather, disp: DISP.folds(0.004, 18), dispAmp: 0.004 }));
  const loin = new Part('loin', { smooth: 10 });
  loin.add(Pw.box([0, 1.32, 0.32], [0.24, 0.36, 0.02], eul(-0.12, 0, 0), 0.015, { bone: 'pelvis', mat: rag, disp: DISP.folds(0.01, 18), dispAmp: 0.012 }));
  loin.add(Pw.box([0, 1.3, -0.33], [0.3, 0.36, 0.02], eul(0.14, 0, 0), 0.015, { bone: 'pelvis', mat: rag, disp: DISP.folds(0.01, 16), dispAmp: 0.012 }));
  loin.add(tatter(1.02, 0.14, 9, { bone: 'pelvis' }));
  // ---- weapons (right fist grips along +Z; "up" when the arm hangs is +X)
  const G = [-(L.wrist[0] + 0.17), L.wrist[1] - 0.04, L.wrist[2]];
  const club = new Part('club', { smooth: 0, share: 0.5, pose: { pivot: G, rot: [0, 0.55, 0] } });
  // gnarled trunk thickening toward the head, iron bands, spikes
  club.add(chain(bez(add(G, [0, 0, -0.3]), add(G, [0.04, 0, 0.6]), add(G, [-0.02, 0.02, 1.35]), 5), 0.07, 0.17, { bone: 'hand_r', mat: wood, kit: 0b0111, kc: 0.02, disp: DISP.hide(0.008, 10), dispAmp: 0.01 }));
  for (const z of [0.95, 1.2]) club.add(P.torus(add(G, [0, 0.01, z]), 1, 0.025, eul(Math.PI / 2, 0, 0), { bone: 'hand_r', mat: iron, kit: 0b0111 }, [0.15, 0.15]));
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05, z = 1.07 + (i % 2) * 0.17;
    const d = [Math.cos(a), Math.sin(a), 0];
    club.add(chain([add(G, [d[0] * 0.12, d[1] * 0.12, z]), add(G, [d[0] * 0.28, d[1] * 0.28, z + 0.04])], 0.035, 0.005, { bone: 'hand_r', mat: steel, kit: 0b0111 }));
  }
  const maul = new Part('maul', { smooth: 0, share: 0.4, pose: { pivot: G, rot: [0, 0.55, 0] } });
  maul.add(P.cap(add(G, [0, 0, -0.25]), add(G, [0, 0, 1.1]), 0.05, 0.05, { bone: 'hand_r', mat: wood, kit: 0b1000 }));
  maul.add(P.box(add(G, [0, 0, 1.15]), [0.32, 0.2, 0.2], null, 0.06, { bone: 'hand_r', mat: stone, kit: 0b1000, disp: DISP.stone(0.012, 6), dispAmp: 0.015 }));
  maul.add(P.box(add(G, [0, 0, 1.15]), [0.08, 0.215, 0.215], null, 0.01, { bone: 'hand_r', mat: leatherDk, kit: 0b1000 }));
  return {
    kind: 'ogre', height: 3.8, rig, voxel: 0.011,
    parts: [body, gear, cap, plate, loin, club, maul, pelt], locks,
    hero: { pupil: 'round', warts: 0.22, size: 1280, flush: 0x9a4a34 }, // close-up maps (hero-paint.mjs)
    refHeight: 2.9923, // the baked clips know this height
    lod0: 8500, lod1: 1000, gradLo: 0.55, gradTop: 0.9,
    anim: { walk: { crouch: 0.06, lean: 0.2 } },
  };
}
