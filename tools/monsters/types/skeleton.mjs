// Skeleton legionary (1.75 m): anatomically read skeleton (skull 1/6.5, open ribcage with gaps, vertebral column,
// iliac pelvis, paired forearm and shin bones) in the rotten kit of a legion: iron galea with a red crest, red
// tunic rags, curved scutum with a brass boss, spear (or gladius). Cold green eye-lights.
import { humanoid } from '../rig.mjs';
import { P, Part, mat, hand, foot, chain, bez, add, eul, DISP, fbm, noise3, smooth, tint, tatter, mx, lerp3 } from './_kit.mjs';

export default function skeleton(opt = {}) {
  const L = {
    pelvis: [0, 0.98, 0.0], spine01: [0, 1.08, -0.03], spine02: [0, 1.22, -0.04], spine03: [0, 1.36, -0.02],
    neck: [0, 1.49, 0.0], head: [0, 1.55, 0.02],
    clav: [0.04, 1.44, 0.02], shoulder: [0.19, 1.43, -0.01], elbow: [0.47, 1.43, -0.02], wrist: [0.72, 1.43, 0.0],
    hip: [0.09, 0.94, 0.0], knee: [0.1, 0.51, 0.02], ankle: [0.1, 0.09, -0.02], ball: [0.11, 0.02, 0.1],
  };
  const rig = humanoid(L);
  const JOINTS = ['elbow', 'knee', 'wrist', 'ankle', 'shoulder', 'hip'].map((n) => L[n]);
  const boneM = mat(opt.hero ? 0xa2957b : 0xc4b698, { id: 'boneM',
    r: 0.6, wear: 0.7, dirt: 1.8, name: 'bone',
    paint: (x, y, z, c) => {
      let o = tint(tint(c, 0x6a5a3a, smooth(0.1, 0.6, fbm(x * 18, y * 18, z * 18, 3)) * 0.75), 0x3e3424, smooth(0.5, 0.05, y) * 0.5);
      o = tint(o, 0x5a4a30, smooth(0.2, 0.5, fbm(x * 7, y * 7, z * 7, 2)) * 0.35); // broad grave-stain blotches (read at game zoom)
      const crack = smooth(0.035, 0.0, Math.abs(noise3(x * 30, y * 9, z * 30))) * smooth(0.0, 0.4, fbm(x * 5 + 3, y * 5, z * 5, 2) + 0.2);
      o = tint(o, 0x1e160c, crack * 0.85); // hairline cracks
      // grimy joints: dark where bones meet (knees, elbows, wrists, ankles, shoulders, hips)
      let jd = 1;
      for (const j of JOINTS) jd = Math.min(jd, Math.hypot(Math.abs(x) - j[0], y - j[1], z - j[2]));
      return tint(o, 0x2a2014, smooth(0.075, 0.025, jd) * 0.6);
    },
  });
  const dark = mat(0x140f0c, { id: 'dark', r: 0.9, dirt: 0 });
  const eyeM = mat(0x5affc0, { id: 'eyeM', e: 2.4, r: 0.3 });
  const iron = mat(0x2c2a2a, { id: 'iron', r: 0.6, m: 0.5, wear: opt.hero ? 1.2 : 0.2, dirt: 1.4, paint: (x, y, z, c) => tint(tint(c, 0x7a3a14, smooth(-0.1, 0.4, fbm(x * 20, y * 20, z * 20, 2)) * (opt.hero ? 0.9 : 0.3)), 0x4a2208, smooth(0.2, 0.5, fbm(x * 6, y * 6, z * 6, 2)) * 0.6) }); // heavy rust
  const brass = mat(opt.hero ? 0x9a7a34 : 0x5a5446, { id: 'brass', r: 0.4, m: 0.8, wear: 0.8, paint: (x, y, z, c) => tint(c, 0x3c6a50, smooth(0.2, 0.7, fbm(x * 25, y * 25, z * 25, 2)) * 0.6) });
  const rag = mat(opt.hero ? 0x9c2a18 : 0x54432f, { id: 'rag', r: 0.92, rag: true, paint: (x, y, z, c) => tint(c, 0x3a0c06, smooth(0.15, 0.65, fbm(x * 9, y * 20, z * 9, 2))) });
  const leather = mat(0x4a3020, { id: 'leather', r: 0.85 });
  const wood = mat(0x5a3d26, { id: 'wood', r: 0.85 });
  const ash = mat(opt.hero ? 0x7d6340 : 0x5c5040, { id: 'wood', r: 0.85 }); // pale ash: a dark shaft vanishes on a dark road and its head floats
  const steel = mat(0x8a8c90, { id: 'steel', r: 0.45, m: 0.8, wear: 0.6 });
  const steelDk = mat(0x46423e, { id: 'steel', r: 0.55, m: 0.6, wear: 0.15, paint: (x, y, z, c) => tint(c, 0x5a3018, smooth(0.0, 0.5, fbm(x * 14, y * 14, z * 14, 2)) * 0.6) }), honed = mat(0x8a8680, { id: 'honed', r: 0.45, m: 0.7, wear: 0.15 });
  const b = (bone) => ({ bone, mat: boneM });

  const body = new Part('body', { fat1: 0.013, share1: 1.25, smooth: 25 });
  // ---- spine, pelvis
  for (let i = 0; i <= 11; i++) {
    const t = i / 11, p = [0, 0.99 + t * 0.5, -0.05 + Math.sin(t * Math.PI) * -0.03 + t * 0.04];
    const bn = t < 0.2 ? 'pelvis' : t < 0.4 ? 'spine_01' : t < 0.65 ? 'spine_02' : t < 0.9 ? 'spine_03' : 'neck_01';
    body.add(P.ell(p, [0.026 - t * 0.008, 0.016, 0.022], null, { ...b(bn), k: 0.012 })); // vertebral bodies
    body.add(chain([add(p, [0, 0, -0.01]), add(p, [0, -0.01, -0.045])], 0.009, 0.005, { ...b(bn), k: 0.006 })); // spinous processes
  }
  body.pair((s) => P.ell([s * 0.085, 1.0, -0.02], [0.07, 0.06, 0.025], eul(0.2, s * 0.6, s * 0.3), { ...b('pelvis'), k: 0.015 })); // iliac wings
  body.add(P.ell([0, 0.97, -0.06], [0.04, 0.06, 0.02], null, { ...b('pelvis'), k: 0.015 })); // sacrum
  body.add(P.torus([0, 0.9, 0.03], 1, 0.012, eul(1.2, 0, 0), { ...b('pelvis'), k: 0.012 }, [0.06, 0.04])); // pubic arch
  body.pair((s) => P.sphere([s * 0.09, 0.94, 0.0], 0.03, { ...b('pelvis'), k: 0.012 })); // hip sockets
  // ---- ribcage (separate part so the sternum gap can be carved), clavicles, scapulae
  body.add(P.ell([0, 1.27, 0.08], [0.018, 0.09, 0.01], eul(-0.25, 0, 0), { ...b('spine_02'), k: 0.004 })); // sternum
  body.pair((s) => chain([[s * 0.02, 1.43, 0.07], [s * 0.1, 1.45, 0.04], [s * 0.18, 1.45, -0.01]], 0.012, 0.012, { ...b('spine_03'), k: 0.006 })); // clavicles
  body.pair((s) => P.ell([s * 0.11, 1.35, -0.09], [0.045, 0.06, 0.01], eul(0.2, s * -0.3, 0), { ...b('spine_03'), k: 0.006 })); // scapulae
  // ---- skull (cranium + mandible = H/6.5)
  const hb = 'Head', hc = [0, 1.64, 0.04];
  const h = (p) => add(hc, p);
  body.add(chain([[0, 1.48, 0.0], [0, 1.56, 0.02]], 0.018, 0.018, { ...b('neck_01'), k: 0.01 }));
  body.add(P.ell(h([0, 0.04, -0.01]), [0.078, 0.09, 0.1], null, { ...b(hb) }));
  body.add(P.ell(h([0, -0.03, 0.05]), [0.065, 0.06, 0.06], null, { ...b(hb), k: 0.02 })); // face
  body.pair((s) => P.ell(h([s * 0.055, -0.03, 0.06]), [0.025, 0.02, 0.03], null, { ...b(hb), k: 0.01 })); // cheekbones
  body.add(P.ell(h([0, 0.02, 0.086]), opt.hero ? [0.066, 0.02, 0.022] : [0.07, 0.016, 0.02], null, { ...b(hb), k: opt.hero ? 0.024 : 0.01 })); // brow ridge
  body.pair((s) => P.ell(h([s * 0.032, -0.01, 0.1]), [0.026, 0.026, 0.034], null, { op: 'sub', bone: hb, mat: dark, k: 0.008 })); // orbits
  body.pair((s) => P.sphere(h([s * 0.032, -0.012, 0.085]), opt.hero ? 0.0088 : 0.007, { bone: hb, mat: eyeM })); // eye-lights
  body.add(P.ell(h([0, -0.045, 0.11]), [0.01, 0.016, 0.02], eul(0.3, 0, 0), { op: 'sub', bone: hb, mat: dark, k: 0.005 })); // nasal cavity
  body.add(P.ell(h([0, -0.08, 0.075]), [0.045, 0.014, 0.03], null, { ...b(hb), k: 0.01 })); // maxilla / upper teeth
  for (let i = -3; i <= 3; i++) body.add(P.box(h([i * 0.0115, -0.092, 0.098 - Math.abs(i) * 0.004]), [0.0045, 0.009, 0.005], null, 0.002, { ...b(hb), k: 0.0015 }));
  body.add(P.torus(h([0, -0.11, 0.045]), 1, 0.012, eul(0.15, 0, 0), { ...b(hb), k: 0.008 }, [0.045, 0.05])); // mandible arch
  body.pair((s) => chain([h([s * 0.05, -0.11, 0.02]), h([s * 0.06, -0.05, -0.02])], 0.011, 0.011, { ...b(hb), k: 0.006 })); // rami
  for (let i = -3; i <= 3; i++) body.add(P.box(h([i * 0.011, -0.104, 0.095 - Math.abs(i) * 0.004]), [0.0045, 0.008, 0.005], null, 0.002, { ...b(hb), k: 0.0015 }));
  // ---- limbs: humerus, radius + ulna, femur, tibia + fibula with knobbly epiphyses
  body.pair((s, sd) => {
    const S = mx(L.shoulder, s), E = mx(L.elbow, s), W = mx(L.wrist, s);
    const H_ = mx(L.hip, s), K = mx(L.knee, s), A = mx(L.ankle, s);
    const ua = `upperarm_${sd}`, la = `lowerarm_${sd}`, th = `thigh_${sd}`, ca = `calf_${sd}`;
    return [
      P.sphere(S, 0.039, { ...b(ua), k: 0.01 }), P.cap(S, E, 0.0221, 0.0182, { ...b(ua), k: 0.01 }),
      P.ell(add(E, [s * -0.01, 0, 0]), [0.03, 0.0429, 0.0624], null, { ...b(la), k: 0.01 }),
      P.cap(add(E, [0, 0.0065, 0.0156]), add(W, [0, 0, 0.0156]), 0.0215, 0.0156, { ...b(la), k: 0.006 }),
      P.cap(add(E, [0, -0.005, -0.014]), add(W, [0, 0, -0.01]), 0.0234, 0.0117, { ...b(la), k: 0.006 }),
      P.ell(H_, [0.039, 0.0585, 0.0507], null, { ...b(th), k: 0.01 }),
      P.cap(add(H_, [s * 0.02, -0.03, 0]), K, 0.026, 0.0234, { ...b(th), k: 0.01 }),
      P.ell(add(K, [0, 0.0195, 0]), [0.054, 0.0488, 0.0585], null, { ...b(th), k: 0.01 }),
      P.ell(add(K, [0, 0.013, 0.0455]), [0.027, 0.0429, 0.0195], null, { ...b(ca), k: 0.006 }), // patella
      P.ell(add(K, [0, -0.03, 0]), [0.048, 0.039, 0.0585], null, { ...b(ca), k: 0.01 }),
      P.cap(add(K, [0, -0.03, 0.0065]), A, 0.0221, 0.0182, { ...b(ca), k: 0.008 }),
      P.cap(add(K, [s * 0.025, -0.04, -0.01]), add(A, [s * 0.02, 0.013, -0.005]), 0.0156, 0.0091, { ...b(ca), k: 0.004 }),
      P.ell(A, [0.039, 0.039, 0.0468], null, { ...b(ca), k: 0.01 }),
    ];
  });
  body.pair((s, sd) => hand(s, sd, L.wrist, { len: 0.075, palm: 0.035, fing: 0.0095, flen: 0.085, grip: sd === 'r' ? 0.85 : 0.4 }, { mat: boneM }));
  body.pair((s, sd) => foot(s, sd, L, { heel: 0.024, instep: 0.016, ball: 0.016, toes: 4, toe: 0.007, tl: 0.05, splay: 0.15 }, { mat: boneM }));

  const ribs = new Part('ribs', { fat1: 0.011, share1: 0.8, smooth: 15 });
  for (let i = 0; i < 7; i++) {
    const y = 1.41 - i * 0.042, rx = 0.08 + Math.sin(((i + 1) / 8) * Math.PI * 0.9) * 0.06, rz = 0.075 + i * 0.006;
    ribs.add(P.torus([0, y - 0.02, 0.0], 1, 0.0085, eul(-0.38, 0, 0), { bone: i < 3 ? 'spine_03' : 'spine_02', mat: boneM, k: 0.004 }, [rx, rz]));
  }
  ribs.add(P.box([0, 1.24, 0.11], [0.022, 0.2, 0.08], null, 0.01, { op: 'sub', bone: 'spine_02', k: 0.006 })); // costal gap at the front
  ribs.add(P.ell([0, 1.27, 0.08], [0.018, 0.09, 0.01], eul(-0.25, 0, 0), { bone: 'spine_02', mat: boneM, k: 0.012 }));

  // ---- kit: galea helm with crest, tunic rags, belt
  const helm = new Part('helm', { smooth: 10 });
  helm.add(P.ell(h([0, 0.045, -0.01]), [0.092, 0.1, 0.112], null, { bone: hb, mat: iron }));
  helm.add(P.plane(h([0, 0.0, 0.0]), [0, -1, 0.35], { op: 'int', bone: hb }));
  helm.add(P.torus(h([0, 0.0, -0.01]), 1, 0.009, eul(-0.33, 0, 0), { bone: hb, mat: brass }, [0.094, 0.113]));
  helm.add(P.box(h([0, -0.04, -0.1]), [0.09, 0.03, 0.012], eul(0.5, 0, 0), 0.006, { bone: hb, mat: iron })); // neck guard
  helm.pair((s) => P.box(h([s * 0.085, -0.05, 0.035]), [0.006, 0.045, 0.035], eul(0, 0, s * 0.12), 0.006, { bone: hb, mat: iron })); // cheek guards
  const crest = new Part('crest', { smooth: 0, share: 0.5, tris: 3600 });
  if (opt.hero) { // horsehair plume: separate tufts fanned along the comb, over a brass-bound ridge
    const plume = mat(0x74281a, { id: 'plume', r: 0.92, rag: true });
    const at = (a, r, x = 0) => [x, hc[1] + 0.04 + Math.sin(a) * r, hc[2] - 0.01 + Math.cos(a) * r];
    crest.add(chain(Array.from({ length: 9 }, (_, i) => at(0.32 + (i / 8) * 2.35, 0.113)), 0.0085, 0.0085, { bone: hb, mat: leather }));
    for (let i = 0; i < 26; i++) for (const s of [-1, 0, 1]) {
      const j = noise3(i * 1.9, s * 3.3, 0.7), k = noise3(i * 2.7 + 5, s * 1.3, 4.2), a = 0.3 + ((i + s * 0.33) / 25) * 2.35, r1 = 0.182 + 0.026 * j;
      crest.add(chain(bez(at(a, 0.108, s * 0.003), at(a + 0.03, 0.15, s * 0.009), at(a + 0.13 + 0.12 * k, r1, s * (0.014 + 0.012 * k)), 3), 0.0125, 0.0045, { bone: hb, mat: plume, kit: 0b1000, k: 0.003 }));
    }
    // neck: a stack of vertebrae, wings and spines, from the shoulders to the skull
    for (let i = 0; i < 6; i++) {
      const t = i / 5, c = [0, 1.455 + t * 0.125, -0.012 + t * 0.028], b0 = { bone: t > 0.75 ? hb : 'neck_01', mat: boneM };
      body.add(P.ell(c, [0.026 - t * 0.003, 0.0105, 0.023], eul(0.15, 0, 0), b0), P.cap(add(c, [0, 0, -0.012]), add(c, [0, -0.008, -0.045]), 0.0075, 0.004, { ...b0, k: 0.004 }));
      body.pair((s) => P.cap(add(c, [s * 0.015, 0, -0.006]), add(c, [s * 0.036, -0.004, -0.014]), 0.007, 0.0045, { ...b0, k: 0.004 }));
    }
  } else crest.add(P.fn((x, y, z) => {
    const px = x - hc[0], py = y - hc[1], pz = z - hc[2];
    const r = Math.hypot(py - 0.04, pz + 0.01);
    return Math.max(Math.abs(px) - 0.014, r - 0.175, 0.105 - r, -(py - 0.08));
  }, [-0.02, hc[1] + 0.08, hc[2] - 0.2, 0.02, hc[1] + 0.23, hc[2] + 0.2], { bone: hb, mat: rag, disp: DISP.fur(0.003, 150), dispAmp: 0.003 }));
  const cloth = new Part('cloth', { smooth: 10 });
  cloth.add(P.torus([0, 1.04, 0.0], 1, 0.02, null, { bone: 'pelvis', mat: leather }, [0.12, 0.1]));
  cloth.add(P.box([0, 0.86, 0.1], [0.1, 0.17, 0.008], eul(-0.08, 0, 0), 0.006, { bone: 'pelvis', mat: rag, disp: DISP.folds(0.005, 50), dispAmp: 0.005 }));
  cloth.add(P.box([0, 0.86, -0.1], [0.12, 0.17, 0.008], eul(0.1, 0, 0), 0.006, { bone: 'pelvis', mat: rag, disp: DISP.folds(0.005, 50), dispAmp: 0.005 }));
  for (let i = -2; i <= 2; i++) cloth.add(P.box([i * 0.035, 0.94, 0.125], [0.012, 0.09, 0.004], null, 0.003, { bone: 'pelvis', mat: leather })); // pteruges
  cloth.add(tatter(0.7, 0.07, 30, { bone: 'pelvis' }));
  // ---- weapons: scutum on the left forearm (face toward +Y in the T-pose = outward when the arm hangs), spear, gladius
  // scutum: a curved board wrapped around the forearm, painted legion red with a brass rim, spine and domed boss
  const scutum = mat(opt.hero ? 0x4a3c32 : 0x433a34, { id: 'scutum', r: 0.7, wear: opt.hero ? 0.9 : 0, dirt: opt.hero ? 1.1 : 0.2, paint: !opt.hero ? null : (x, y, z, c) => {
    const ln = Math.abs(Math.abs(z) - 0.12) < 0.012 || Math.abs(Math.abs(x - 0.6) - 0.2) < 0.012; // painted wing lines
    return tint(tint(c, 0xa08850, ln ? 0.6 : 0), 0x2e1e14, smooth(0.2, 0.7, fbm(x * 12, y * 12, z * 12, 2)) * 0.35);
  } });
  const rimM = opt.hero ? mat(0xf0e4c0, { id: 'bone', r: 0.55, wear: 0.4, dirt: 0.4 }) : mat(0x6e5a34, { id: 'bone', r: 0.55, wear: 0.2, dirt: 0.4 }); // tarnished brass: in the far mesh a pale rim smeared over the whole board as a white slab
  const shield = new Part('shield', { smooth: 0, share: 0.55, share1: 0.9 });
  const sc = (x, y, z) => Math.hypot(y - 1.5 + 0.3, z) - 0.3; // radial offset from the curved board (axis along X): deep curve
  shield.add(P.fn((x, y, z) => Math.max(Math.abs(sc(x, y, z)) - 0.016, Math.abs(x - 0.6) - 0.3, Math.abs(z) - 0.21),
    [0.28, 1.3, -0.25, 0.92, 1.53, 0.25], { bone: 'lowerarm_l', mat: scutum, kit: 0b0111 }));
  shield.add(P.fn((x, y, z) => { // brass rim: a thicker band round the edge
    const ex = Math.abs(x - 0.6) - 0.3, ez = Math.abs(z) - 0.21;
    return Math.max(Math.abs(sc(x, y, z) - 0.004) - 0.02, ex + 0.004, ez + 0.004, -Math.max(ex + 0.045, ez + 0.045));
  }, [0.28, 1.3, -0.25, 0.92, 1.55, 0.25], { bone: 'lowerarm_l', mat: rimM, kit: 0b0111 }));
  if (opt.hero) shield.add(P.fn((x, y, z) => Math.max(Math.abs(sc(x, y, z) - 0.01) - 0.008, Math.abs(z) - 0.022, Math.abs(x - 0.6) - 0.29),
    [0.29, 1.47, -0.04, 0.91, 1.53, 0.04], { bone: 'lowerarm_l', mat: brass, kit: 0b0111 })); // spina
  shield.add(P.ell([0.6, 1.512, 0.0], [0.075, 0.05, 0.075], null, { bone: 'lowerarm_l', mat: brass, kit: 0b0111 })); // umbo
  shield.add(P.ell([0.6, 1.512, 0.0], [0.09, 0.02, 0.09], null, { bone: 'lowerarm_l', mat: brass, kit: 0b0111, k: 0.01 })); // boss plate
  const G = [-(L.wrist[0] + 0.065), L.wrist[1] - 0.008, L.wrist[2]];
  const spear = new Part('spear', { smooth: 0, share: 0.4, pose: { pivot: G, rot: [0, 0.78, 0] } });
  spear.add(P.cap(add(G, [0, 0, -0.55]), add(G, [0, 0, 1.15]), 0.014, 0.013, { bone: 'hand_r', mat: ash, kit: 0b0010, bar: 0.064 }));
  spear.add(P.blade(G, [[-0.03, 1.13], [-0.05, 1.24, 1], [0, 1.48, 1], [0.05, 1.24, 1], [0.03, 1.13]], [0, 1.26], 0.014, 'y', { bone: 'hand_r', mat: steelDk, edge: honed, kit: 0b0010 }));
  const gladius = new Part('gladius', { smooth: 0, share: 0.3, pose: { pivot: G, rot: [0, 0.6, 0] } });
  gladius.add(P.cap(add(G, [0, 0, -0.06]), add(G, [0, 0, 0.06]), 0.014, 0.014, { bone: 'hand_r', mat: wood, kit: 0b1000 }));
  gladius.add(P.box(add(G, [0, 0, 0.075]), [0.04, 0.015, 0.012], null, 0.006, { bone: 'hand_r', mat: brass, kit: 0b1000 }));
  gladius.add(P.blade(G, [[-0.028, 0.08], [-0.03, 0.46, 1], [0, 0.6, 1], [0.03, 0.46, 1], [0.028, 0.08]], [0, 0.4], 0.008, 'y', { bone: 'hand_r', mat: steelDk, edge: honed, kit: 0b1000 }));
  return {
    kind: 'skeleton', height: 1.75, rig, voxel: 0.0032,
    parts: [body, ribs, helm, crest, cloth, shield, spear, gladius],
    mass: { y: [0.85, 1.35], z: 0, top: 1.4, bottom: 0.55, tint: [0xa89b82, 0.7], gear: 1, body: /^boneM$/ },
    hero: { pupil: 'none', wrinkle: 0 }, // close-up maps (hero-paint.mjs)
    lod0: 5500, lod1: 860, gradLo: 0.55, gradTop: 0.9,
    anim: {
      walk: { replace: true, src: 'cmu:35_01', window: [0.5, 2.8], loop: 'mocap', strideK: 0.9, crouch: 0.05 }, // marching legionary; jerk quantises it
      run: { replace: true, src: 'cmu:35_17', window: [0.05, 1.38], loop: 'mocap' },
      idle: { replace: true, src: 'kk:Idle', loop: true },
    },
  };
}
