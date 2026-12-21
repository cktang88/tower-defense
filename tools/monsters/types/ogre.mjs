// Ogre (3.8 m): slate-skinned brute, gorilla-heavy. Hunched mountain of shoulder and trapezius with the small,
// low-browed head slung forward under it, barrel chest over a hanging gut, short bowed legs (~40 %), arms long enough
// that the knuckles hang at knee height. Iron plate strapped to one shoulder, chain + skull trophies, red loin rag,
// tree-trunk club with iron bands (or a stone maul).
import { humanoid } from '../rig.mjs';
import { P, Part, mat, arm, hand, leg, foot, eye, ear, chain, bez, add, eul, frameY, DISP, fbm, noise3, smooth, tint, tatter, mx } from './_kit.mjs';

export default function ogre() {
  const L = {
    pelvis: [0, 1.56, -0.05], spine01: [0, 1.78, -0.04], spine02: [0, 2.12, 0.0], spine03: [0, 2.48, 0.1],
    neck: [0, 2.78, 0.34], head: [0, 2.88, 0.46],
    clav: [0.12, 2.74, 0.2], shoulder: [0.68, 2.74, 0.08], elbow: [1.4, 2.74, 0.04], wrist: [2.04, 2.74, 0.08],
    hip: [0.3, 1.5, -0.02], knee: [0.37, 0.84, 0.12], ankle: [0.38, 0.2, -0.05], ball: [0.4, 0.05, 0.27],
  };
  const rig = humanoid(L);
  const skin = mat(0x75858c, {
    r: 0.62, name: 'skin', paint: (x, y, z, c) => {
      let o = c;
      o = tint(o, 0x4b5960, smooth(0.0, -0.25, z - 0.25 * (y - 2.3)) * 0.6); // darker back and flanks
      o = tint(o, 0xa7b2b0, smooth(0.15, 0.4, z) * smooth(2.0, 2.4, y) * 0.35); // lit chest planes
      o = tint(o, 0x8e8270, smooth(1.55, 1.75, y) * smooth(2.1, 1.85, y) * smooth(0.2, 0.45, z) * 0.6); // pale gut
      o = tint(o, 0x3c474e, smooth(0.25, 0.65, fbm(x * 4, y * 4, z * 4, 3)) * 0.45); // blotches
      // ochre war stripes across the chest
      const st = Math.abs(((y - 0.45 * Math.abs(x)) * 7.5) % 1 - 0.5) < 0.09 && y > 2.15 && y < 2.55 && z > 0.2 ? 1 : 0;
      return tint(o, 0xb5651d, st * 0.8);
    },
  });
  const lips = mat(0x2a1c18, { r: 0.75 });
  const tusk = mat(0xe8dcb8, { r: 0.45, wear: 0.4 });
  const eyeM = mat(0xffb020, { e: 2.2, r: 0.3 });
  const nail = mat(0x2c2620, { r: 0.6 });
  const iron = mat(0x3e3e44, { r: 0.55, m: 0.75, paint: (x, y, z, c) => tint(c, 0x6e3a1c, smooth(0.1, 0.55, fbm(x * 10, y * 10, z * 10, 2)) * 0.75) });
  const steel = mat(0x8a8c90, { r: 0.45, m: 0.85 });
  const leather = mat(0x5a3b24, { r: 0.8 });
  const leatherDk = mat(0x2e1c10, { r: 0.85 });
  const rag = mat(0x9c2a18, { r: 0.92, rag: true, paint: (x, y, z, c) => tint(c, 0x4a120a, smooth(0.25, 0.7, fbm(x * 4, y * 9, z * 4, 2))) });
  const wood = mat(0x5a3d26, { r: 0.9, paint: (x, y, z, c) => tint(c, 0x2e1d12, smooth(-0.2, 0.5, noise3(x * 30, y * 2, z * 30)) * 0.7) });
  const bone = mat(0xd9cba8, { r: 0.6 });
  const stone = mat(0x8c867a, { r: 0.85, paint: (x, y, z, c) => tint(c, 0x55504a, smooth(0.0, 0.6, fbm(x * 8, y * 8, z * 8, 3))) });
  const hair = mat(0x1a1410, { r: 0.9 });

  const body = new Part('body', { smooth: 40 });
  const warts = { disp: DISP.warts(0.006, 9), dispAmp: 0.008 };
  // pelvis + gut: the belly hangs but stays narrower than the chest
  body.add(P.ell([0, 1.58, -0.04], [0.42, 0.26, 0.32], null, { bone: 'pelvis', mat: skin }));
  body.add(P.ell([0, 1.82, 0.12], [0.43, 0.36, 0.36], eul(0.2, 0, 0), { bone: 'spine_01', mat: skin, k: 0.12 })); // gut
  body.add(P.ell([0, 1.55, -0.22], [0.36, 0.2, 0.16], null, { bone: 'pelvis', mat: skin, k: 0.1 })); // glutes
  // barrel chest and the great hump of trapezius / rhomboids the head hangs in front of
  body.add(P.ell([0, 2.3, 0.08], [0.56, 0.36, 0.42], null, { bone: 'spine_02', mat: skin, k: 0.14, ...warts }));
  body.pair((s) => P.ell([s * 0.25, 2.5, 0.36], [0.3, 0.18, 0.14], eul(-0.25, 0, s * -0.15), { bone: 'spine_03', mat: skin, k: 0.1 })); // pecs
  body.add(P.ell([0, 2.72, 0.06], [0.66, 0.22, 0.34], null, { bone: 'spine_03', mat: skin, k: 0.12 })); // shoulder girdle
  body.add(P.ell([0, 2.86, -0.06], [0.42, 0.26, 0.34], eul(0.35, 0, 0), { bone: 'spine_03', mat: skin, k: 0.14, ...warts })); // hump
  body.pair((s) => P.ell([s * 0.3, 2.9, 0.12], [0.3, 0.17, 0.22], eul(0.2, 0, s * -0.45), { bone: 'spine_03', mat: skin, k: 0.12 })); // traps
  body.pair((s) => P.cap([s * 0.42, 2.6, -0.15], [s * 0.25, 1.95, -0.05], 0.22, 0.12, { bone: 'spine_02', mat: skin, k: 0.12 })); // lats
  body.add(P.cap([0, 2.74, 0.24], [0, 2.86, 0.44], 0.2, 0.18, { bone: 'neck_01', mat: skin, k: 0.1 }));
  // ---- head (cranium + jaw ~0.56 m = H/6.8): small sloped skull, huge jaw, deep-set eyes
  const hb = { bone: 'Head' };
  const hc = [0, 2.98, 0.5];
  const h = (p) => add(hc, p);
  body.add(P.ell(h([0, 0.08, -0.04]), [0.19, 0.18, 0.21], eul(-0.4, 0, 0), { ...hb, mat: skin, k: 0.06 })); // low sloped cranium
  body.add(P.ell(h([0, 0.08, 0.14]), [0.2, 0.05, 0.07], eul(0.2, 0, 0), { ...hb, mat: skin, k: 0.03, ...warts })); // brow shelf
  body.add(P.sphere(h([0, 0.04, 0.2]), 0.045, { op: 'sub', ...hb, mat: lips, k: 0.03 }));
  body.pair((s) => P.ell(h([s * 0.12, -0.02, 0.13]), [0.07, 0.06, 0.07], null, { ...hb, mat: skin, k: 0.04 })); // cheeks
  body.add(P.ell(h([0, -0.02, 0.2]), [0.065, 0.06, 0.06], eul(0.4, 0, 0), { ...hb, mat: skin, k: 0.03, ...warts })); // broad pug nose
  body.pair((s) => P.sphere(h([s * 0.032, -0.05, 0.25]), 0.014, { op: 'sub', ...hb, mat: lips, k: 0.008 }));
  body.add(P.ell(h([0, -0.17, 0.12]), [0.22, 0.11, 0.15], eul(-0.15, 0, 0), { ...hb, mat: skin, k: 0.05 })); // massive jaw
  body.pair((s) => P.ell(h([s * 0.17, -0.12, 0.0]), [0.07, 0.11, 0.09], null, { ...hb, mat: skin, k: 0.06 })); // jowls
  body.add(P.ell(h([0, -0.11, 0.25]), [0.12, 0.012, 0.04], null, { op: 'sub', ...hb, mat: lips, k: 0.012 })); // mouth
  body.pair((s) => chain(bez(h([s * 0.09, -0.14, 0.22]), h([s * 0.1, -0.06, 0.26]), h([s * 0.13, 0.0, 0.22]), 3), 0.025, 0.007, { ...hb, mat: tusk, k: 0.006 })); // tusks
  body.pair((s) => eye(h([s * 0.075, 0.025, 0.17]), 0.019, { bone: 'Head', socket: lips, eye: eyeM }));
  body.pair((s) => ear(h([s * 0.17, 0.02, -0.02]), [s, 0.0, -0.5], 0.12, 0.05, 0.015, { bone: 'Head', mat: skin, inner: lips, up: [0, 1, 0], k: 0.02 }));
  body.add(chain(bez(h([0, 0.2, 0.02]), h([0, 0.22, -0.15]), h([0, 0.0, -0.3]), 4), 0.05, 0.03, { ...hb, mat: hair, k: 0.03, disp: DISP.fur(0.006, 60), dispAmp: 0.006 })); // greasy topknot
  // ---- limbs: gorilla arms with Popeye forearms, huge fists, short pillar legs
  body.pair((s, sd) => arm(s, sd, L, { delt: 0.27, upper: 0.17, fore: 0.2, wrist: 0.12 }, { mat: skin, k: 0.06, kTorso: 0.14 }));
  body.pair((s, sd) => hand(s, sd, L.wrist, { len: 0.2, palm: 0.13, fing: 0.046, flen: 0.22, claw: 0.04, grip: sd === 'r' ? 0.85 : 0.55 }, { mat: skin, claw: nail }));
  body.pair((s, sd) => leg(s, sd, L, { thigh: 0.26, knee: 0.17, calf: 0.19, ankle: 0.12 }, { mat: skin, k: 0.06, kHip: 0.14 }));
  body.pair((s, sd) => foot(s, sd, L, { heel: 0.12, instep: 0.12, ball: 0.12, toes: 3, toe: 0.05, tl: 0.12, splay: 0.35 }, { mat: skin, claw: nail }));

  // ---- gear
  const gear = new Part('gear', { smooth: 15 });
  // riveted iron plate strapped to the right shoulder, held by a chest strap
  gear.add(P.ell([-0.72, 2.9, 0.06], [0.36, 0.2, 0.36], eul(0, 0, 0.35), { bone: 'upperarm_r', mat: iron, disp: DISP.stone(0.006, 7), dispAmp: 0.008 }));
  gear.add(P.ell([-0.88, 2.74, 0.06], [0.28, 0.12, 0.32], eul(0, 0, 0.65), { bone: 'upperarm_r', mat: iron, k: 0.01 }));
  for (let i = 0; i < 5; i++) gear.add(P.sphere([-0.48 - i * 0.1, 3.0 - i * 0.04 - (i > 2 ? 0.05 : 0), 0.38], 0.025, { bone: 'upperarm_r', mat: steel }));
  gear.add(P.box([0, 2.35, 0.0], [0.75, 0.05, 0.03], frameY([0.75, -0.66, 0.0], [0, 0, 1]), 0.015, { bone: 'spine_02', mat: leatherDk, k: 0 }));
  // chain bandolier with skull trophies on the other diagonal
  for (let i = 0; i <= 12; i++) {
    const t = i / 12, p = [0.55 - t * 1.0, 2.75 - t * 0.95, 0.56 + Math.sin(t * Math.PI) * 0.06 - Math.sin(t * Math.PI) * 0.02 - (t > 0.6 ? (t - 0.6) * 0.3 : 0)];
    gear.add(P.torus(p, 1, 0.016, eul(0, 0, (i % 2) * 1.57 + 0.85), { bone: 'spine_02', mat: iron }, [0.05, 0.05]));
  }
  for (const t of [0.35, 0.65]) {
    const p = [0.55 - t * 1.0, 2.66 - t * 0.95, 0.66];
    gear.add(P.ell(p, [0.07, 0.08, 0.075], null, { bone: 'spine_02', mat: bone }));
    gear.pair((s) => P.sphere(add(p, [s * 0.028, 0.0, 0.07]), 0.02, { op: 'sub', bone: 'spine_02', k: 0.006 }));
  }
  // rope belt, hide wraps on the forearms and shins
  gear.add(P.torus([0, 1.7, 0.02], 1, 0.05, eul(0.12, 0, 0), { bone: 'pelvis', mat: leather }, [0.44, 0.4]));
  gear.pair((s, sd) => P.cap(mx([1.75, 2.74, 0.06], s), mx([2.0, 2.74, 0.08], s), 0.17, 0.14, { bone: `lowerarm_${sd}`, mat: leatherDk, disp: DISP.folds(0.004, 20), dispAmp: 0.004 }));
  gear.pair((s, sd) => P.cap(mx([0.38, 0.22, -0.04], s), mx([0.375, 0.5, 0.02], s), 0.15, 0.17, { bone: `calf_${sd}`, mat: leather, disp: DISP.folds(0.004, 18), dispAmp: 0.004 }));
  const loin = new Part('loin', { smooth: 10 });
  loin.add(P.box([0, 1.32, 0.32], [0.24, 0.36, 0.02], eul(-0.12, 0, 0), 0.015, { bone: 'pelvis', mat: rag, disp: DISP.folds(0.01, 18), dispAmp: 0.012 }));
  loin.add(P.box([0, 1.3, -0.33], [0.3, 0.36, 0.02], eul(0.14, 0, 0), 0.015, { bone: 'pelvis', mat: rag, disp: DISP.folds(0.01, 16), dispAmp: 0.012 }));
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
    parts: [body, gear, loin, club, maul],
    lod0: 8500, lod1: 1100, gradLo: 0.6, gradTop: 0.85,
    anim: { walk: { crouch: 0.06, lean: 0.2 } },
  };
}
