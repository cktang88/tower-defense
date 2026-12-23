// Gutter Goblin (1.1 m): wiry, hunched, feral kobold / Fallen read. Forward S-curve spine with the head at
// shoulder height, ropey long arms (fingertips at the knee), oversized clawed hands, long sideways ears,
// knobbly spine and ribs, long splayed feet. Red rag loincloth (team cloth), rusty cleaver or spear.
import { humanoid } from '../rig.mjs';
import { P, Part, mat, arm, hand, leg, foot, eye, ear, chain, bez, add, mx, eul, frameY, DISP, fbm, noise3, smooth, clamp, tint, tatter, lerpC, hexLin, lids, roll, teeth } from './_kit.mjs';

export default function goblin(opt = {}) {
  const H = 1.1;
  const L = {
    pelvis: [0, 0.56, -0.02], spine01: [0, 0.63, -0.005], spine02: [0, 0.71, 0.03], spine03: [0, 0.79, 0.085],
    neck: [0, 0.845, 0.16], head: [0, 0.875, 0.2],
    clav: [0.025, 0.835, 0.12], shoulder: [0.13, 0.845, 0.09], elbow: [0.345, 0.845, 0.085], wrist: [0.57, 0.845, 0.085],
    hip: [0.085, 0.53, -0.01], knee: [0.09, 0.3, 0.035], ankle: [0.095, 0.095, -0.025], ball: [0.1, 0.022, 0.115],
  };
  const rig = humanoid(L);
  // ---- materials
  const skinC = hexLin(0xa6aa52);
  const jerkinC = hexLin(opt.hero ? 0x46301f : 0x3a291c);
  const skin = mat(opt.hero ? 0xa6aa52 : 0x858c4c, { id: 'skin',
    r: 0.62, name: 'skin', paint: (x, y, z, c) => {
      // paler ochre belly and inner limbs, darker olive back, dark mottled blotches
      let o = c;
      // pale ochre belly / chest front and throat
      const front = smooth(0.02, 0.1, z - 0.6 * (y - 0.6)) * smooth(0.56, 0.64, y) * smooth(0.9, 0.84, y) * smooth(0.11, 0.05, Math.abs(x));
      o = tint(o, 0xc2ad68, front * 0.75);
      // dark olive back stripe and shoulders from above
      const back = smooth(0.0, -0.08, z - 0.6 * (y - 0.62));
      o = tint(o, opt.hero ? 0x3c4620 : 0x2c3216, back * (opt.hero ? 0.5 : 0.85));
      // extremities darken (hands, feet), ears / nose flush red-brown
      const ext = Math.max(smooth(0.45, 0.62, Math.abs(x)), smooth(0.14, 0.04, y));
      o = tint(o, 0x4a4a22, ext * 0.55);
      o = tint(o, 0x3e3a1c, smooth(0.36, 0.12, y) * 0.6); // dark shins and feet
      o = tint(o, 0xd2c472, smooth(0.0, 0.06, z - 0.6 * (y - 0.62) + 0.04) * smooth(0.7, 0.85, y) * 0.35); // sunlit yellow shoulders
      const flush = Math.max(smooth(0.13, 0.2, Math.abs(x)) * smooth(0.9, 0.95, y), smooth(0.35, 0.38, z) * smooth(0.86, 0.9, y));
      o = tint(o, 0x8a4a32, flush * 0.6);
      // a jerkin of dark leather, laced down the front, frayed at the shoulder and below the belt
      const cut = 0.015 * noise3(x * 30, y * 30, z * 30), jerkin = smooth(0.185, 0.17, Math.abs(x) + cut) * smooth(0.5, 0.515, y + cut) * smooth(0.875, 0.86, y + 0.4 * Math.max(0, z - 0.1) + cut) * (1 - smooth(0.034, 0.024, Math.abs(x) + cut) * smooth(0.05, 0.07, z - 0.6 * (y - 0.6)));
      // blotches
      const bl = smooth(0.15, 0.5, fbm(x * 24, y * 24, z * 24, 2));
      o = tint(o, 0x2c3614, bl * 0.75);
      o = tint(o, 0x5a3a1c, smooth(0.3, 0.6, fbm(x * 9 + 5, y * 9, z * 9, 2)) * 0.45); // big warts / grime patches (read at game zoom)
      // dark grime caked on the belly and the limbs (hands, forearms, shins), in broad patches
      const limb = Math.max(smooth(0.3, 0.5, Math.abs(x)), smooth(0.4, 0.2, y));
      const belly = smooth(0.03, 0.08, z - 0.6 * (y - 0.6)) * smooth(0.58, 0.64, y) * smooth(0.74, 0.68, y);
      o = tint(o, 0x24200e, Math.max(limb * 0.55, belly * 0.5) * smooth(0.0, 0.4, fbm(x * 7 + 1, y * 7, z * 7, 2) + 0.25));
      o = tint(o, 0xdcd27e, smooth(0.15, 0.22, z) * smooth(0.84, 0.89, y) * smooth(0.12, 0.08, Math.abs(x)) * 0.5); // light head against the dark back: each goblin separates in a pack
      return jerkin > 0 ? lerpC(o, tint(jerkinC, 0x1c120b, smooth(0.1, 0.5, fbm(x * 22, y * 22, z * 22, 2)) * 0.6), jerkin) : o;
    },
  });
  const skinDk = mat(0x55602c, { id: 'skinDk', r: 0.65 });
  const nail = mat(0x2a231c, { id: 'nail', r: 0.45, wear: 0.6 });
  const mouth = mat(0x3a0e0c, { id: 'mouth', r: 0.8, dirt: 0 });
  const tooth = mat(0xd8c9a0, { id: 'tooth', r: 0.5 });
  const eyeM = mat(0xffc21a, { id: 'eyeM', e: 1.8, r: 0.3 });
  const earIn = mat(0x9a5a48, { id: 'earIn', r: 0.6 });
  const rag = mat(opt.hero ? 0x8e2416 : 0x5b4129, { id: 'rag', r: 0.92, rag: true, paint: (x, y, z, c) => tint(c, 0x4a120a, smooth(0.2, 0.7, fbm(x * 14, y * 30, z * 14, 2))) });
  const leather = mat(0x5a3b24, { id: 'leather', r: 0.8 });
  const leatherDk = mat(0x352214, { id: 'leatherDk', r: 0.85 });
  const bone = mat(0xd9cba8, { id: 'bone', r: 0.6, wear: 0.4 });
  const rust = mat(0x6d4a30, { id: 'rust', r: 0.7, m: 0.55, paint: (x, y, z, c) => tint(c, 0x8a8c94, smooth(0.1, 0.5, fbm(x * 40, y * 40, z * 40, 2)) * 0.6) });
  const rustDk = mat(0x3e2c22, { id: 'rust', r: 0.75, m: 0.5, wear: 0.15 }), honed = mat(0x6e6660, { id: 'honed', r: 0.5, m: 0.6, wear: 0.15 }); // blades: dark iron, only the cutting edge worn bare
  const wood = mat(0x4a3424, { id: 'wood', r: 0.85 });
  const ash = mat(0x9c7c50, { id: 'wood', r: 0.85 }); // pale ash: a dark shaft vanishes on a dark road and its head floats

  const k = 0.022;
  const body = new Part('body', { smooth: 40 });
  // ---- torso: small pelvis, pinched waist, ribcage pitched forward, rising traps, hunched upper back
  body.add(P.ell([0, 0.555, -0.015], [0.085, 0.065, 0.068], null, { bone: 'pelvis', mat: skin }));
  body.add(P.ell([0, 0.53, -0.055], [0.07, 0.05, 0.045], null, { bone: 'pelvis', mat: skin, k })); // glutes
  body.add(P.cap([0, 0.58, 0.0], [0, 0.67, 0.02], 0.058, 0.064, { bone: 'spine_01', mat: skin, k: 0.03 }));
  // ribs: arcs that slope down toward the front, as real ribs do (level grooves read as bandages)
  const _ribsUnused = DISP.mask((x, y, z) => smooth(0.03, 0.06, Math.abs(x)) * smooth(0.64, 0.7, y) * smooth(0.82, 0.76, y), (x, y, z) => -0.006 * Math.max(0, Math.sin((y - 0.02 * Math.abs(x)) * 190)));
  body.add(P.ell([0, 0.735, 0.06], [0.098, 0.088, 0.078], eul(0.55, 0, 0), { bone: 'spine_02', mat: skin, k: 0.02 }));
  for (let i = 0; i < 5; i++) body.pair((s) => chain(bez([s * 0.033, 0.745 - i * 0.024, 0.122 - i * 0.007], [s * 0.1, 0.765 - i * 0.024, 0.07], [s * 0.089, 0.787 - i * 0.024, -0.01], 6), 0.0095, 0.0075, { bone: 'spine_02', mat: skin, k: 0.004 })); // stark ribs
  body.add(P.ell([0, 0.66, 0.05], [0.06, 0.05, 0.04], null, { bone: 'spine_01', mat: skin, k: 0.02 })); // pot belly (small)
  body.add(P.ell([0, 0.805, 0.065], [0.115, 0.055, 0.075], eul(0.5, 0, 0), { bone: 'spine_03', mat: skin, k: 0.03 })); // traps / hunched shoulders
  body.pair((s) => P.ell([s * 0.055, 0.775, 0.03], [0.05, 0.065, 0.025], eul(0.6, 0, s * 0.2), { bone: 'spine_03', mat: skin, k: 0.02 })); // shoulder blades
  for (let i = 0; i < 7; i++) { // spine knobs down the curved back
    const t = i / 6;
    const p = [0, 0.6 + t * 0.235, -0.07 + t * t * 0.12 + t * 0.0];
    body.add(P.sphere(p, 0.017 - t * 0.003, { bone: i < 2 ? 'spine_01' : i < 4 ? 'spine_02' : 'spine_03', mat: skin, k: 0.01 }));
  }
  body.pair((s) => P.ell([s * 0.045, 0.775, 0.115], [0.045, 0.03, 0.022], eul(0.5, 0, 0), { bone: 'spine_03', mat: skin, k: 0.015 })); // stringy pecs
  // neck: forward-thrust, ropey
  body.add(P.cap([0, 0.81, 0.12], [0, 0.86, 0.2], 0.038, 0.034, { bone: 'neck_01', mat: skin, k: 0.025 }));
  // ---- head (cranium + jaw 0.23 m = H/4.8): low sloped cranium, heavy brow, long hooked nose, underbite jaw
  const hb = { bone: 'Head' };
  body.add(P.ell([0, 0.925, 0.215], [0.068, 0.07, 0.085], eul(-0.25, 0, 0), { ...hb, mat: skin, k: 0.03 }));
  body.add(P.ell([0, 0.94, 0.17], [0.06, 0.055, 0.06], null, { ...hb, mat: skin, k: 0.03 })); // back of skull
  body.add(P.ell([0, 0.925, 0.272], [0.064, 0.018, 0.03], eul(0.2, 0, 0), { ...hb, mat: skinDk, k: 0.015 })); // brow ridge
  body.pair((s) => P.ell([s * 0.045, 0.892, 0.268], [0.022, 0.018, 0.03], null, { ...hb, mat: skin, k: 0.015 })); // cheekbones
  body.add(P.ell([0, 0.875, 0.3], [0.042, 0.035, 0.055], eul(0.15, 0, 0), { ...hb, mat: skin, k: 0.02 })); // muzzle
  body.add(chain(bez([0, 0.915, 0.3], [0, 0.912, 0.36], [0, 0.872, 0.372], 4), 0.016, 0.008, { ...hb, mat: skin, k: 0.012 })); // hooked nose
  body.add(P.ell([0, 0.838, 0.285], [0.05, 0.022, 0.052], eul(-0.15, 0, 0), { ...hb, mat: skin, k: 0.018 })); // jutting jaw
  body.add(P.ell([0, 0.858, 0.322], [0.034, 0.008, 0.028], null, { op: 'sub', ...hb, mat: mouth, k: 0.006 })); // mouth slit
  body.pair((s) => chain([[s * 0.026, 0.845, 0.32], [s * 0.03, 0.872, 0.33]], 0.006, 0.0015, { ...hb, mat: tooth })); // tusks
  body.add(P.box([0, 0.854, 0.322], [0.02, 0.004, 0.004], null, 0.002, { ...hb, mat: tooth }));
  body.pair((s) => eye([s * 0.029, 0.902, 0.281], 0.0155, { bone: 'Head', socket: mouth, eye: eyeM }));
  if (opt.hero) { // close-up face: lids, brow, nostrils, lips, a row of bad teeth, warts
    body.pair((s) => lids([s * 0.029, 0.902, 0.281], 0.0155, s, { mat: skin }));
    body.pair((s) => roll([[s * 0.004, 0.917, 0.31], [s * 0.032, 0.928, 0.302], [s * 0.062, 0.935, 0.262]], 0.0085, 0.006, { mat: skin, k: 0.007 }));
    body.pair((s) => P.ell([s * 0.0135, 0.876, 0.35], [0.0085, 0.0095, 0.013], eul(0.4, 0, 0), { ...hb, mat: skin, k: 0.005 })); // nose wings
    body.pair((s) => P.sphere([s * 0.012, 0.867, 0.36], 0.0055, { op: 'sub', ...hb, mat: mouth, k: 0.003 }));
    body.pair((s) => roll([[s * 0.017, 0.886, 0.338], [s * 0.04, 0.876, 0.326], [s * 0.046, 0.85, 0.3]], 0.0055, 0.004, { mat: skin, k: 0.005 })); // snarl folds
    body.add(roll([[-0.04, 0.861, 0.305], [0, 0.871, 0.372], [0.04, 0.861, 0.305]], 0.0055, 0.0055, { mat: skinDk, k: 0.004 }));
    body.add(roll([[-0.041, 0.853, 0.302], [0, 0.835, 0.368], [0.041, 0.853, 0.302]], 0.0065, 0.0065, { mat: skinDk, k: 0.005 }));
    body.add(teeth([0, 0.846, 0.337], 7, 0.028, 0.02, 0.014, 0.0036, { mat: tooth }));
    body.pair((s) => P.ell([s * 0.05, 0.878, 0.262], [0.012, 0.02, 0.026], eul(0, 0, s * 0.3), { op: 'sub', ...hb, k: 0.012 })); // hollow cheeks
    for (const [x, y, z, r] of [[0.012, 0.905, 0.345, 0.0045], [-0.044, 0.872, 0.292, 0.0055], [0.03, 0.955, 0.275, 0.005], [-0.02, 0.832, 0.33, 0.004]]) body.add(P.sphere([x, y, z], r, { ...hb, mat: skin, k: 0.003 }));
  }
  // ears: long leaves swept out and back, notched
  body.pair((s) => ear([s * 0.055, 0.92, 0.205], [s * 1, 0.3, -0.45], 0.2, 0.04, 0.009, { bone: 'Head', mat: skin, inner: earIn, up: [0, 0.5, 1], k: 0.012 }));
  body.pair((s) => P.sphere([s * 0.15, 0.965, 0.12], 0.011, { op: 'sub', bone: 'Head', k: 0.003 })); // notch
  // ---- limbs
  body.pair((s, sd) => arm(s, sd, L, { delt: 0.036, upper: 0.028, fore: 0.032, wrist: 0.02 }, { mat: skin, k: 0.014, kTorso: 0.03 }));
  body.pair((s, sd) => hand(s, sd, L.wrist, { len: 0.095, palm: 0.05, fing: 0.015, flen: 0.125, grip: sd === 'r' ? 0.85 : 0.25, claw: 0.046 }, { mat: skin, claw: nail })); // oversized clawed hands
  // stringy tendons: two cords down each forearm, neck cords from behind the jaw to the collarbone, knuckle ridge
  body.pair((s, sd) => [0.012, -0.012].map((dz) => P.cap(mx([0.37, 0.852, 0.085 + dz], s), mx([0.555, 0.85, 0.085 + dz * 0.6], s), 0.0085, 0.006, { bone: `lowerarm_${sd}`, mat: skin, k: 0.006 })));
  body.pair((s) => P.cap([s * 0.03, 0.86, 0.225], [s * 0.022, 0.8, 0.155], 0.009, 0.007, { bone: 'neck_01', mat: skin, k: 0.008 }));
  body.pair((s, sd) => P.cap(mx([0.625, 0.862, 0.065], s), mx([0.625, 0.862, 0.105], s), 0.008, 0.008, { bone: `hand_${sd}`, mat: skinDk, k: 0.006 })); // knuckle ridge
  body.pair((s, sd) => leg(s, sd, L, { thigh: 0.045, knee: 0.03, calf: 0.032, ankle: 0.02 }, { mat: skin, k: 0.016, kHip: 0.035 }));
  body.pair((s, sd) => foot(s, sd, L, { heel: 0.024, instep: 0.022, ball: 0.024, toes: 3, toe: 0.011, tl: 0.055, splay: 0.6 }, { mat: skin, claw: nail }));

  // ---- gear: rope belt, red rag loincloth (front + back), chest strap, bone pauldron on the left shoulder
  const gear = new Part('gear', { smooth: 10 });
  gear.add(P.torus([0, 0.585, 0.0], 1, 0.015, eul(0.12, 0, 0), { bone: 'pelvis', mat: leather }, [0.072, 0.068]));
  gear.add(P.box([0.05, 0.575, 0.06], [0.022, 0.026, 0.016], eul(0, 0.6, 0), 0.006, { bone: 'pelvis', mat: leatherDk })); // pouch
  const cloth = new Part('loincloth', { smooth: 6 });
  cloth.add(P.box([0, 0.47, 0.088], [0.05, 0.11, 0.008], eul(-0.18, 0, 0), 0.005, { bone: 'pelvis', mat: rag, disp: DISP.folds(0.004, 90), dispAmp: 0.005 }));
  cloth.add(P.box([0, 0.47, -0.095], [0.07, 0.115, 0.008], eul(0.2, 0, 0), 0.005, { bone: 'pelvis', mat: rag, disp: DISP.folds(0.004, 80), dispAmp: 0.005 }));
  // ragged red shoulder cape tied across the hunched back: the team colour reads from the top-down camera
  cloth.add(tatter(0.37, 0.07, 45, { bone: 'pelvis' }));
  // ragged red shoulder cape tied across the hunched back: the team colour reads from the top-down camera
  const cape = new Part('cape', { smooth: 8 });
  cape.add(P.ell([0, 0.8, -0.035], [0.12, 0.11, 0.018], eul(-0.75, 0, 0), { bone: 'spine_03', mat: rag, disp: DISP.folds(0.003, 60), dispAmp: 0.004 }));
  cape.add(P.ell([0, 0.8, 0.05], [0.13, 0.12, 0.09], eul(-0.75, 0, 0), { op: 'sub', bone: 'spine_03', k: 0.004 }));
  cape.add(P.fn((x, y, z) => y - (0.69 + 0.05 * (0.5 + 0.5 * noise3(x * 50, 3.3, 0))), [-1, 0, -1, 1, 0.8, 1], { op: 'sub', bone: 'spine_03' }));
  gear.add(P.box([0, 0.735, 0.06], [0.11, 0.012, 0.008], frameY([0.9, -0.55, 0.0], [0, 0.4, 1]), 0.004, { bone: 'spine_02', mat: leatherDk }));
  // bone pauldron: a skull-plate with two spikes over the left deltoid
  gear.add(P.ell([0.135, 0.875, 0.085], [0.065, 0.035, 0.06], eul(0, 0, -0.45), { bone: 'clavicle_l', mat: bone, disp: DISP.stone(0.002, 60), dispAmp: 0.002 }));
  gear.add(chain([[0.13, 0.9, 0.07], [0.15, 0.95, 0.05]], 0.009, 0.002, { bone: 'clavicle_l', mat: bone, k: 0.004 }));
  gear.add(chain([[0.16, 0.89, 0.1], [0.2, 0.93, 0.1]], 0.008, 0.002, { bone: 'clavicle_l', mat: bone, k: 0.004 }));
  gear.add(P.torus([0.39, 0.845, 0.085], 1, 0.008, eul(0, 0, Math.PI / 2), { bone: 'lowerarm_l', mat: leatherDk }, [0.03, 0.03])); // arm wrap
  gear.pair((s, sd) => P.torus([s * 0.095, 0.17, 0.0], 1, 0.008, null, { bone: `calf_${sd}`, mat: leatherDk }, [0.03, 0.03])); // shin wraps

  // ---- weapons in the right fist (grip axis along Z through the fist): kit bits pick one per instance
  const G = [-(L.wrist[0] + 0.07 * 0.85), L.wrist[1] - 0.009, L.wrist[2]];
  const cleaverP = new Part('cleaver', { smooth: 0, share: 0.35, pose: { pivot: G, rot: [-0.2, 0.73, 0] } });
  cleaverP.add(P.cap(add(G, [0, 0, -0.07]), add(G, [0, 0, 0.06]), 0.011, 0.01, { bone: 'hand_r', mat: wood, kit: 0b0011 }));
  // chipped butcher's cleaver: a hooked tip, a belly towards the honed side, dark rusty iron
  cleaverP.add(P.blade(G, [[-0.014, 0.05], [-0.024, 0.3], [0.014, 0.39, 1], [0.088, 0.24, 1], [0.05, 0.08]], [0.012, 0.2], 0.009, 'x', { bone: 'hand_r', mat: rustDk, edge: honed, kit: 0b0011 }));
  const spear = new Part('spear', { smooth: 0, share: 0.35, pose: { pivot: G, rot: [-0.2, 0.73, 0] } });
  spear.add(P.cap(add(G, [0, 0, -0.32]), add(G, [0, 0, 0.42]), 0.015, 0.014, { bone: 'hand_r', mat: ash, kit: 0b0100, bar: 0.033 }));
  spear.add(P.blade(G, [[-0.016, 0.41], [-0.036, 0.47, 1], [0, 0.62, 1], [0.036, 0.47, 1], [0.016, 0.41]], [0, 0.48], 0.012, 'y', { bone: 'hand_r', mat: rustDk, edge: honed, kit: 0b0100 }));
  spear.add(P.torus(add(G, [0, 0, 0.41]), 1, 0.006, eul(Math.PI / 2, 0, 0), { bone: 'hand_r', mat: leatherDk, kit: 0b0100 }, [0.018, 0.018]));
  const club = new Part('club', { smooth: 0, share: 0.35, pose: { pivot: G, rot: [-0.2, 0.73, 0] } });
  club.add(P.cap(add(G, [0, 0, -0.06]), add(G, [0, 0.03, 0.3]), 0.012, 0.03, { bone: 'hand_r', mat: wood, kit: 0b1000, disp: DISP.stone(0.004, 40), dispAmp: 0.004 }));
  for (let i = 0; i < 4; i++) club.add(chain([add(G, [Math.cos(i * 1.6) * 0.03, 0.03 + Math.sin(i * 1.6) * 0.03, 0.24 + i * 0.015]), add(G, [Math.cos(i * 1.6) * 0.06, 0.03 + Math.sin(i * 1.6) * 0.06, 0.25 + i * 0.015])], 0.006, 0.001, { bone: 'hand_r', mat: rust, kit: 0b1000 }));
  // the rarer kits: a plank shield on the left arm beside the cleaver, a torch, the band's banner
  const F = [L.wrist[0] - 0.1, L.wrist[1], L.wrist[2]], shield = new Part('shield', { smooth: 0, share: 0.05, pose: { pivot: F, rot: [0.1, 0, 0.55] } });
  shield.add(P.ell(add(F, [0, 0.075, 0]), [0.17, 0.022, 0.17], null, { bone: 'lowerarm_l', mat: mat(0x6a4a2c, { id: 'plank', r: 0.8, paint: (x, y, z, c) => (x > F[0] ? hexLin(0x54432f) : tint(c, 0x2a1a0e, smooth(0.8, 1, Math.abs(Math.sin(z * 48))) * 0.8)) }), kit: 0b000010 }));
  shield.add(P.ell(add(F, [0, 0.095, 0]), [0.045, 0.03, 0.045], null, { bone: 'lowerarm_l', mat: honed, kit: 0b000010 }));
  const held = { pivot: G, rot: [-0.2, 0.73, 0] }, torch = new Part('torch', { smooth: 0, share: 0.05, pose: held }), flame = mat(0xffa030, { id: 'flame', e: 2, r: 0.5 });
  torch.add(P.cap(add(G, [0, 0, -0.1]), add(G, [0, 0, 0.36]), 0.013, 0.017, { bone: 'hand_r', mat: wood, kit: 0b010000 }));
  torch.add(P.cap(add(G, [0, 0, 0.33]), add(G, [0, 0, 0.41]), 0.03, 0.034, { bone: 'hand_r', mat: leatherDk, kit: 0b010000 }));
  for (const [x, y, z, r] of [[0, 0, 0.6, 0.03], [0.03, 0.015, 0.53, 0.02], [-0.03, 0.01, 0.51, 0.02]]) torch.add(chain([add(G, [x * 0.5, y * 0.5, 0.43]), add(G, [x, y, z])], r, 0.003, { bone: 'hand_r', mat: flame, kit: 0b010000 }));
  const banner = new Part('banner', { smooth: 0, share: 0.05, pose: held });
  banner.add(P.cap(add(G, [0, 0, -0.3]), add(G, [0, 0, 1.25]), 0.013, 0.011, { bone: 'hand_r', mat: ash, kit: 0b100000 }));
  banner.add(P.box(add(G, [0.2, 0, 0.92]), [0.2, 0.006, 0.28], null, 0.004, { bone: 'hand_r', mat: rag, kit: 0b100000, disp: DISP.folds(0.008, 24), dispAmp: 0.008 }));
  banner.add(P.box(add(G, [0.36, 0, 0.62]), [0.13, 0.05, 0.13], eul(0, 0.7, 0), 0.004, { op: 'sub', bone: 'hand_r', kit: 0b100000 })); // torn corner

  return {
    kind: 'goblin', height: H, rig, voxel: 0.0034,
    parts: [body, gear, cloth, cape, cleaverP, spear, club, shield, torch, banner],
    refHeight: 0.9983,
    mass: { y: [0.62, 0.92], z: 0.45, top: 1.1, bottom: 0.5, tint: [0x83983a, 0], gear: 0.9, body: /^(skin|skinDk|earIn|tooth|bone)$/ },
    hero: { pupil: 'slit', flush: 0x9a3a24, eyePitch: -0.15 },
    lod0: 3000, lod1: 505, gradLo: 0.55, gradTop: 0.9, cavCool: 1, // cool blue-grey shadow in the creases
    anim: { walk: { strideK: 0.66 }, run: { strideK: 0.66 } }, // short skittering steps
  };
}
