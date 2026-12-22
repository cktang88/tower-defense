// Imp (1.0 m): gaunt gremlin flyer. Big gaunt skull of a head (~1/3.7 H) with swept horns, starved ribcage, wiry
// arms cupping fire in both hands, digitigrade legs, a whip tail ending in a spade, and finger-boned bat membrane
// wings spanning ~1.4 H on their own bones (flapped by the flight bake).
import { humanoid } from '../rig.mjs';
import { P, Part, mat, arm, hand, leg, chain, bez, add, sub, mul, dot, cross, eul, DISP, fbm, noise3, smooth, tint, mx, lids, roll, teeth, clamp } from './_kit.mjs';

/** unsigned distance to triangle abc (Inigo Quilez) */
function udTri(p, a, b, c) {
  const ba = sub(b, a), pa = sub(p, a), cb = sub(c, b), pb = sub(p, b), ac = sub(a, c), pc = sub(p, c);
  const nor = cross(ba, ac);
  const sgn = (v) => (v > 0 ? 1 : v < 0 ? -1 : 0);
  const d2 = (v) => dot(v, v);
  const cl = (x) => Math.max(0, Math.min(1, x));
  const inside = sgn(dot(cross(ba, nor), pa)) + sgn(dot(cross(cb, nor), pb)) + sgn(dot(cross(ac, nor), pc)) < 2;
  const r = inside
    ? Math.min(d2(sub(mul(ba, cl(dot(ba, pa) / d2(ba))), pa)), d2(sub(mul(cb, cl(dot(cb, pb) / d2(cb))), pb)), d2(sub(mul(ac, cl(dot(ac, pc) / d2(ac))), pc)))
    : (dot(nor, pa) * dot(nor, pa)) / d2(nor);
  return Math.sqrt(r);
}

export default function imp(opt = {}) {
  const L = {
    pelvis: [0, 0.5, -0.02], spine01: [0, 0.57, -0.01], spine02: [0, 0.645, 0.02], spine03: [0, 0.715, 0.05],
    neck: [0, 0.775, 0.1], head: [0, 0.8, 0.13],
    clav: [0.025, 0.755, 0.07], shoulder: [0.1, 0.755, 0.05], elbow: [0.27, 0.755, 0.04], wrist: [0.42, 0.755, 0.05],
    hip: [0.07, 0.47, 0.0], knee: [0.085, 0.31, 0.09], ankle: [0.09, 0.13, -0.05], ball: [0.1, 0.02, 0.07],
    extra: [
      { name: 'wing_l', parent: 'spine_03', pos: [0.05, 0.74, -0.06] }, { name: 'wing_r', parent: 'spine_03', pos: [-0.05, 0.74, -0.06] },
      { name: 'tail_01', parent: 'pelvis', pos: [0, 0.47, -0.08] }, { name: 'tail_02', parent: 'tail_01', pos: [0, 0.4, -0.2] },
      { name: 'tail_03', parent: 'tail_02', pos: [0, 0.36, -0.31] }, { name: 'tail_04', parent: 'tail_03', pos: [0, 0.34, -0.42] },
    ],
  };
  const rig = humanoid(L);
  const skin = mat(opt.hero ? 0x8e2818 : 0xc0482c, { id: 'skin',
    r: 0.55, name: 'skin', paint: (x, y, z, c) => {
      let o = tint(c, 0x5a160e, smooth(0.0, -0.08, z - 0.3 * (y - 0.6)) * 0.6);
      o = tint(o, 0xe8a070, smooth(0.04, 0.1, z) * smooth(0.6, 0.75, y) * (opt.hero ? 0.12 : 0.35));
      o = tint(o, 0x2a0a08, smooth(0.3, 0.08, y) * 0.6);
      o = tint(o, 0x6a1a10, smooth(0.25, 0.65, fbm(x * 30, y * 30, z * 30, 2)) * 0.5);
      // dark tiger-striping across the back, shoulders and thighs; pale belly scales (read at 25-40 px)
      // 3-4 broad near-black bands over the back, shoulders and thighs (fine stripes vanished at strip scale)
      const stripe = smooth(0.1, 0.45, Math.sin(y * 56 + Math.abs(x) * 14 + 1.2 * fbm(x * 4, y * 4, z * 4, 2)));
      const band = smooth(0.86, 0.8, y) * smooth(0.34, 0.26, Math.abs(x)) * smooth(0.12, 0.04, z - 0.3 * (y - 0.6)); // trunk and thighs, belly front spared
      o = tint(o, 0xd8683a, (1 - stripe) * band * 0.7); // bright hide between the bands (the base was already near-black)
      o = tint(o, 0x120302, stripe * band * 0.95);
      o = tint(o, 0xe8784a, smooth(0.79, 0.85, y) * smooth(0.13, 0.1, Math.abs(x)) * (opt.hero ? 0.12 : 0.6)); // bright face and horn roots over dark wings: each imp separates in a pack
      o = tint(o, 0x3a0e0a, smooth(0.2, 0.36, Math.abs(x)) * smooth(0.7, 0.74, y) * 0.75); // soot to the elbows: the fire in the hands stands out
      return tint(o, 0xf0b080, smooth(0.05, 0.1, z) * smooth(0.5, 0.58, y) * smooth(0.74, 0.66, y) * Math.max(0, Math.sin(y * 120)) * (opt.hero ? 0.25 : 0.5));
    },
  });
  const dark = mat(0x1a0806, { id: 'dark', r: 0.8 });
  const barb = mat(0x7a1c12, { id: 'claw', r: 0.45 });
  const horn = mat(0x2a201c, { id: 'horn', r: 0.5, paint: (x, y, z, c) => tint(c, 0xd8c8a8, smooth(0.86, 1.0, y) * 0.8) });
  const eyeM = mat(0xffe040, { id: 'eyeM', e: 2.6, r: 0.3 });
  const claw = mat(0x1c1410, { id: 'claw', r: 0.4 });
  const wingBone = mat(0xcfae86, { id: 'wingBone', r: 0.55, wear: 0.5, paint: (x, y, z, c) => tint(c, 0x6a4a34, smooth(0.25, 0.05, Math.abs(x) - 0.3) * 0.5) });
  const membrane = mat(0x6e2620, { id: 'membrane', r: 0.7, paint: (x, y, z, c) => tint(tint(c, 0x240a10, smooth(0.42, 0.1, Math.abs(x)) * 0.75), 0xa84a2c, smooth(-0.1, 0.5, fbm(x * 12, y * 12, z * 12, 2)) * 0.45) });
  const fire = mat(0xffa030, { id: 'fire', e: 3, r: 0.3 });
  const fireCore = mat(0xfff0a0, { id: 'fireCore', e: 3, r: 0.3 });
  const rag = mat(0x9c2a18, { id: 'rag', r: 0.92, rag: true });

  const body = new Part('body', { smooth: 30, fat1: 0.007 });
  // gaunt torso: starved ribcage, pot belly gone, spine knobs, sharp shoulder blades
  body.add(P.ell([0, 0.5, -0.02], [0.065, 0.05, 0.05], null, { bone: 'pelvis', mat: skin }));
  body.add(P.cap([0, 0.52, -0.01], [0, 0.62, 0.015], 0.04, 0.045, { bone: 'spine_01', mat: skin, k: 0.02 }));
  body.add(P.ell([0, 0.67, 0.035], [0.075, 0.07, 0.06], eul(0.4, 0, 0), { bone: 'spine_02', mat: skin, k: 0.02 }));
  for (let i = 0; i < 4; i++) body.pair((s) => chain(bez([s * 0.02, 0.7 - i * 0.025, 0.09], [s * 0.07, 0.69 - i * 0.025, 0.06], [s * 0.065, 0.68 - i * 0.025, 0.0], 3), 0.006, 0.005, { bone: 'spine_02', mat: skin, k: 0.006 }));
  body.add(P.ell([0, 0.735, 0.05], [0.105, 0.042, 0.058], null, { bone: 'spine_03', mat: skin, k: 0.02 }));
  body.pair((s) => P.box([s * 0.045, 0.71, -0.01], [0.035, 0.045, 0.008], eul(0.5, s * -0.3, 0), 0.008, { bone: 'spine_03', mat: skin, k: 0.01 }));
  for (let i = 0; i < 6; i++) body.add(P.sphere([0, 0.52 + i * 0.045, -0.045 + i * 0.012], 0.01, { bone: i < 2 ? 'spine_01' : i < 4 ? 'spine_02' : 'spine_03', mat: skin, k: 0.008 }));
  body.add(P.cap([0, 0.74, 0.07], [0, 0.79, 0.12], 0.025, 0.022, { bone: 'neck_01', mat: skin, k: 0.015 }));
  // ---- head (~0.27 m with horns excluded): gaunt skull, sunken cheeks, wide fanged grin, slit eyes
  const hb = { bone: 'Head' }, hc = [0, 0.86, 0.15];
  const h = (p) => add(hc, p);
  body.add(P.ell(h([0, 0.022, -0.02]), [0.058, 0.05, 0.085], eul(-0.35, 0, 0), { ...hb, mat: skin, k: 0.02 }));
  body.add(P.ell(h([0, 0.036, 0.05]), [0.03, 0.018, 0.034], eul(0.45, 0, 0), { ...hb, mat: skin, k: 0.012 })); // brow, running into the snout
  body.pair((s) => P.ell(h([s * 0.036, 0.04, 0.045]), [0.036, 0.013, 0.026], eul(0.3, s * 0.35, s * 0.42), { ...hb, mat: skin, k: 0.008 })); // two brow blades rising to the horns
  body.pair((s) => P.ell(h([s * 0.048, -0.004, 0.036]), [0.02, 0.013, 0.028], null, { ...hb, mat: skin, k: 0.01 })); // cheekbones
  body.pair((s) => P.sphere(h([s * 0.05, -0.034, 0.036]), 0.021, { op: 'sub', ...hb, mat: dark, k: 0.012 })); // sunken cheeks
  body.add(P.ell(h([0, -0.036, 0.056]), [0.037, 0.026, 0.052], eul(0.12, 0, 0), { ...hb, mat: skin, k: 0.015 })); // narrow muzzle and jaw
  body.add(P.ell(h([0, -0.03, 0.093]), [0.04, 0.007, 0.012], eul(0, 0, 0), { op: 'sub', ...hb, mat: dark, k: 0.004 })); // grin
  for (let i = -2; i <= 2; i++) body.add(chain([h([i * 0.014, -0.022, 0.092 - Math.abs(i) * 0.004]), h([i * 0.014, -0.034, 0.094 - Math.abs(i) * 0.004])], 0.0038, 0.001, { ...hb, mat: wingBone })); // fangs
  body.add(chain([h([0, 0.0, 0.075]), h([0, -0.012, 0.1])], 0.009, 0.004, { ...hb, mat: skin, k: 0.006 })); // nose ridge
  body.pair((s) => P.ell(h([s * 0.024, 0.016, 0.068]), [0.014, 0.006, 0.006], eul(0, 0, s * -0.35), { ...hb, mat: eyeM })); // slit eyes
  if (opt.hero) {
    body.pair((s) => roll([h([s * 0.0, 0.02, 0.085]), h([s * 0.028, 0.036, 0.088]), h([s * 0.056, 0.05, 0.05])], 0.0075, 0.005, { mat: skin, k: 0.009 })); // scowl
    body.pair((s) => P.ell(h([s * 0.024, 0.005, 0.064]), [0.018, 0.0045, 0.01], eul(-0.2, 0, s * -0.25), { ...hb, mat: skin, k: 0.003 })); // lower lids
    body.pair((s) => P.ell(h([s * 0.0075, -0.008, 0.097]), [0.0055, 0.0055, 0.009], null, { ...hb, mat: skin, k: 0.004 }));
    body.pair((s) => P.sphere(h([s * 0.0065, -0.013, 0.104]), 0.0032, { op: 'sub', ...hb, mat: dark, k: 0.002 }));
    body.pair((s) => roll([h([s * 0.013, -0.004, 0.088]), h([s * 0.034, -0.008, 0.082]), h([s * 0.044, -0.035, 0.062])], 0.0042, 0.003, { mat: skin, k: 0.004 }));
    body.add(roll([h([-0.043, -0.016, 0.066]), h([0, -0.026, 0.115]), h([0.043, -0.016, 0.066])], 0.0038, 0.0038, { mat: skin, k: 0.003 }));
    body.add(roll([h([-0.043, -0.026, 0.066]), h([0, -0.052, 0.112]), h([0.043, -0.026, 0.066])], 0.0048, 0.0048, { mat: skin, k: 0.004 }));
    body.add(teeth(h([0, -0.041, 0.088]), 8, 0.03, 0.014, 0.011, 0.0026, { mat: wingBone }));
    for (let i = 0; i < 5; i++) body.add(P.cap(h([0, 0.05 + i * 0.012, 0.072 - i * 0.014]), h([0, 0.062 + i * 0.013, 0.074 - i * 0.017]), 0.0055 - i * 0.0004, 0.0015, { ...hb, mat: horn, k: 0.003 })); // brow spines
    body.add(chain([h([0, -0.06, 0.08]), h([0, -0.082, 0.092])], 0.009, 0.002, { ...hb, mat: skin, k: 0.008 })); // barbed chin
  }
  body.pair((s) => chain(bez(h([s * 0.038, 0.055, 0.01]), h([s * 0.13, 0.13, 0.0]), h([s * 0.085, 0.22, -0.14]), 7), 0.025, 0.002, { ...hb, mat: horn, k: 0.006, disp: (x, y, z) => 0.0012 * Math.sin(y * 300), dispAmp: 0.0012 }));
  body.pair((s) => chain(bez(h([s * 0.055, 0.0, -0.015]), h([s * 0.11, 0.0, -0.05]), h([s * 0.155, 0.04, -0.1]), 3), 0.017, 0.002, { ...hb, mat: skin, k: 0.006 })); // pointed ears
  // ---- limbs: wiry arms, clawed hands; digitigrade legs (long raised hock)
  body.pair((s, sd) => arm(s, sd, L, { delt: 0.034, upper: 0.023, fore: 0.028, wrist: 0.016 }, { mat: skin, k: 0.01, kTorso: 0.02 }));
  body.pair((s, sd) => [ // bone spurs: two on the shoulder, one off the elbow
    chain([[s * 0.09, 0.775, 0.03], [s * 0.115, 0.825, 0.0], [s * 0.12, 0.86, -0.045]], 0.015, 0.0015, { bone: `clavicle_${sd}`, mat: horn, k: 0.005 }),
    chain([[s * 0.125, 0.77, 0.045], [s * 0.155, 0.805, 0.025], [s * 0.165, 0.83, -0.005]], 0.012, 0.0015, { bone: `upperarm_${sd}`, mat: horn, k: 0.005 }),
    chain([[s * 0.27, 0.76, 0.03], [s * 0.255, 0.77, -0.02], [s * 0.225, 0.785, -0.06]], 0.0135, 0.0015, { bone: `lowerarm_${sd}`, mat: horn, k: 0.005 }),
  ]);
  body.pair((s, sd) => hand(s, sd, L.wrist, { len: 0.045, palm: 0.028, fing: 0.0085, flen: 0.07, n: 3, grip: 0.45, claw: 0.038 }, { mat: skin, claw }));
  body.pair((s, sd) => leg(s, sd, L, { thigh: 0.042, knee: 0.023, calf: 0.023, ankle: 0.013 }, { mat: skin, k: 0.01, kHip: 0.025 }));
  body.pair((s, sd) => [
    // three-toed talons: a stout instep, splayed toes with knuckles, long hooked claws and a spur behind
    P.cap(mx(L.ankle, s), mx(L.ball, s), 0.0165, 0.019, { bone: `foot_${sd}`, mat: skin, k: 0.01 }),
    ...[-0.55, 0, 0.55].map((a) => { const b0 = mx(L.ball, s), k1 = add(b0, [s * Math.sin(a) * 0.045, 0.006, Math.cos(a) * 0.045]), t = add(b0, [s * Math.sin(a) * 0.075, -0.012, Math.cos(a) * 0.075]); return chain([b0, k1, t], 0.0135, 0.0095, { bone: `ball_${sd}`, mat: skin, k: 0.006 }); }),
    ...[-0.55, 0, 0.55].map((a) => { const b0 = mx(L.ball, s), t = add(b0, [s * Math.sin(a) * 0.073, -0.01, Math.cos(a) * 0.073]); return chain([t, add(t, [s * Math.sin(a) * 0.026, 0.002, Math.cos(a) * 0.026]), add(t, [s * Math.sin(a) * 0.045, -0.018, Math.cos(a) * 0.045])], 0.0088, 0.001, { bone: `ball_${sd}`, mat: horn }); }),
    chain([add(mx(L.ankle, s), [0, -0.004, -0.008]), add(mx(L.ankle, s), [0, -0.012, -0.04])], 0.0085, 0.0012, { bone: `foot_${sd}`, mat: horn, k: 0.003 }),
  ]);
  body.add(P.box([0, 0.44, 0.05], [0.04, 0.05, 0.006], eul(-0.2, 0, 0), 0.004, { bone: 'pelvis', mat: rag, disp: DISP.folds(0.003, 90), dispAmp: 0.003 })); // loin rag
  // ---- whip tail with a spade
  const tail = new Part('tail', { smooth: 20, share1: 1.1, fat1: 0.008 });
  const tp = [[0, 0.47, -0.06], [0, 0.4, -0.2], [0, 0.36, -0.31], [0, 0.34, -0.42], [0, 0.35, -0.5]];
  const tb = ['tail_01', 'tail_02', 'tail_03', 'tail_04'];
  for (let i = 0; i < 4; i++) tail.add(P.cap(tp[i], tp[i + 1], 0.03 - i * 0.005, 0.025 - i * 0.005, { bone: tb[i], mat: skin, k: 0.01 }));
  tail.add(P.fn((x, y, z) => {
    const px = x, py = y - 0.35, pz = z + 0.53;
const w = 0.046 * clamp((pz + 0.09) / 0.115, 0, 1); // arrowhead: point behind, two swept barbs in front
    const heart = Math.max(Math.abs(px) - w, pz - 0.02 - Math.abs(px) * 0.55 + 0.01, Math.abs(py) - 0.009) * 0.8;
    return heart;
  }, [-0.1, 0.33, -0.7, 0.1, 0.37, -0.44], { bone: 'tail_04', mat: barb, k: 0.006 }));
  // ---- fire cupped in both hands
  const flames = new Part('flames', { smooth: 0, share: 0.4 });
  flames.pair((s, sd) => {
    const c = add(mx(L.wrist, s), [s * 0.06, -0.035, 0.0]);
    return [
      P.sphere(c, 0.03, { bone: `hand_${sd}`, mat: fireCore }),
      P.ell(add(c, [s * 0.01, -0.03, 0]), [0.032, 0.045, 0.032], null, { bone: `hand_${sd}`, mat: fire, k: 0.01, disp: (x, y, z) => 0.008 * noise3(x * 60, y * 40, z * 60), dispAmp: 0.008 }),
    ];
  });
  // ---- membrane wings on their own bones: arm spar, three finger bones, membrane panels between
  const wing = new Part('wings', { smooth: 0, share: 0.9 });
  wing.pair((s, sd) => {
    const wb = { bone: `wing_${sd}` };
    const R = mx([0.05, 0.74, -0.06], s), E = mx([0.19, 0.87, -0.13], s), Wr = mx([0.26, 0.9, -0.15], s);
    const tips = [mx([0.5, 1.0, -0.2], s), mx([0.5, 0.7, -0.22], s), mx([0.41, 0.47, -0.21], s), mx([0.25, 0.4, -0.14], s)];
    const out = [
      P.cap(R, E, 0.016, 0.012, { ...wb, mat: wingBone }), P.cap(E, Wr, 0.012, 0.01, { ...wb, mat: wingBone }),
      P.sphere(E, 0.016, { ...wb, mat: wingBone }), P.sphere(Wr, 0.013, { ...wb, mat: wingBone }),
      chain([Wr, add(Wr, mx([0.03, 0.05, 0.0], s))], 0.007, 0.002, { ...wb, mat: claw }), // thumb hook
    ];
    // finger bones with a knuckle part-way, running a little past the membrane to hooked tips
    tips.slice(0, 3).forEach((t) => {
      const k = add(Wr, mul(sub(t, Wr), 0.45)), tt = add(Wr, mul(sub(t, Wr), 1.06));
      out.push(P.cap(Wr, k, 0.0095, 0.0075, { ...wb, mat: wingBone }), P.sphere(k, 0.009, { ...wb, mat: wingBone }), P.cap(k, tt, 0.0075, 0.0035, { ...wb, mat: wingBone }));
    });
    const fan = [tips[0], tips[1], tips[2], tips[3]];
    const bites = [[tips[0], tips[1]], [tips[1], tips[2]], [tips[2], tips[3]]];
    // slack membrane: pulled back (-z) between the finger bones in proportion to the distance from the nearest
    // bone, plus a gentle camber over the span, so it reads as stretched skin, not a flat board, from the side
    const segs = [[R, E], [E, Wr], ...tips.slice(0, 3).map((t) => [Wr, t])];
    const segD = (x, y, a, b) => { const ux = b[0] - a[0], uy = b[1] - a[1]; const t = Math.max(0, Math.min(1, ((x - a[0]) * ux + (y - a[1]) * uy) / (ux * ux + uy * uy))); return Math.hypot(x - a[0] - ux * t, y - a[1] - uy * t); };
    out.push(P.fn((x, y, z) => {
      let sd2 = 1; for (const [a, b] of segs) sd2 = Math.min(sd2, segD(x, y, a, b));
      const span = Math.abs(x) - 0.05;
      const p = [x, y, z + 0.55 * Math.min(sd2, 0.12) + 0.12 * span * span];
      let d = udTri(p, Wr, fan[0], fan[1]);
      d = Math.min(d, udTri(p, Wr, fan[1], fan[2]), udTri(p, Wr, fan[2], R), udTri(p, R, fan[2], fan[3]));
      d = d * 0.8 - 0.0035;
      // scalloped trailing edge: a round bite out of the membrane between each pair of finger tips
      for (const [a, b] of bites) {
        const m = mul(add(a, b), 0.5), L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        const out_ = sub(m, Wr), ol = Math.hypot(...out_) || 1;
        const c = add(m, mul(out_, (L * 0.42) / ol));
        d = Math.max(d, L * 0.55 - Math.hypot(x - c[0], y - c[1], z - c[2]));
      }
      return d;
    }, [Math.min(R[0], tips[0][0], tips[3][0]) - 0.02, 0.38, -0.36, Math.max(R[0], tips[0][0], tips[3][0]) + 0.02, 1.06, -0.04], { ...wb, mat: membrane }));
    return out;
  });
  return {
    kind: 'imp', height: 1.0, rig, voxel: 0.0026,
    parts: [body, tail, flames, wing],
    mass: { y: [0.42, 0.66], z: 0.3, top: 1.3, bottom: 0.45, tint: [0xe47038, 0.5], gear: 0.75, body: /^(skin|horn)$/ },
    refHeight: 1.0788,
    hero: { pupil: 'none', wrinkle: 0.7, flush: 0x6a1410 },
    lod0: 4800, lod1: 600, gradLo: 0.55, gradTop: 0.9,
    anim: { fly: { wing: 0.85, wingUp: 0.3, wingBias: 0.4, upper: [1, -0.35, 0.25], fore: [0.45, 0.12, 1] } }, // full downstroke, short upstroke: the wings never rise above the head as edge-on boards // shallower flap: at full stroke the wings went edge-on (flat boards from the side)
  };
}
