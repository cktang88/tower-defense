// Juggernaut: a living siege beast, "a walking battering ram". A hunched, hide-covered brute carried head-down:
// a ram skull grown over its face, with curled ridged horns, thrust well in front of the chest (≥ 0.3 of the body
// length); a muscle hump rising far above the hips, armoured by a riveted ridge of overlapping iron plates with
// spikes from the loins to the neck; long, knuckle-dragging arms with iron bracers; pillar legs (≥ 0.18 H thick)
// on split hooves with bevelled greaves.
import { humanoid } from '../rig.mjs';
import { P, Part, mat, arm, hand, leg, foot, chain, add, sub, norm, mul, eul, frameY, DISP, fbm, noise3, smooth, tint, tatter, mx, bez3, roll, lerp3 } from './_kit.mjs';

/** Bezier through any number of control points (de Casteljau). */
const bezN = (cp, n) => Array.from({ length: n + 1 }, (_, i) => { let q = cp.map((p) => [...p]); const t = i / n; while (q.length > 1) q = q.slice(1).map((p, k) => p.map((v, j) => q[k][j] + (v - q[k][j]) * t)); return q[0]; });

export default function juggernaut(opt = {}) {
  const L = {
    pelvis: [0, 1.46, -0.28], spine01: [0, 1.69, -0.22], spine02: [0, 2.04, -0.08], spine03: [0, 2.34, 0.12],
    neck: [0, 2.32, 0.5], head: [0, 2.16, 0.86],
    clav: [0.16, 2.36, 0.36], shoulder: [0.7, 2.34, 0.32], elbow: [1.36, 2.34, 0.3], wrist: [1.98, 2.34, 0.34],
    hip: [0.38, 1.4, -0.24], knee: [0.44, 0.84, 0.02], ankle: [0.46, 0.2, -0.14], ball: [0.48, 0.05, 0.16],
  };
  const rig = humanoid(L);
  // hide: burnt umber like a wet rhino (the sky's blue light turns any grey hide pale), near black down the spine, lighter where the yoke and chest catch the sun
  const hide = mat(opt.hero ? 0x54402c : 0x46341f, { id: 'hide',
    r: 0.75, name: 'skin', mottle: 0.2, paint: (x, y, z, c) => {
      const back = smooth(0.1, -0.35, z - 0.35 * (y - 2.04)), n = fbm(x * 3 + 2, y * 3, z * 3, 3);
      const bands = smooth(0.55, 0.85, 0.5 + 0.5 * Math.sin(y * 9 + Math.abs(x) * 5 + 2 * fbm(x * 2, y * 2, z * 2, 2)));
      let o = tint(c, 0x141212, back * (0.45 + 0.3 * bands));
      o = tint(o, 0x6a4e2c, smooth(2.2, 2.6, y) * smooth(-0.1, 0.2, z) * 0.45); // sunlit yoke and nape
      o = tint(o, 0x584430, smooth(0.25, 0.65, z - 0.2 * (2.34 - y)) * smooth(2.44, 1.64, y) * 0.45); // belly / chest
      o = tint(o, 0x3a342e, smooth(0.0, 0.45, n) * 0.6); // broad dark blotches
      o = tint(o, 0x7a4636, smooth(0.2, 0.5, fbm(x * 2.4 + 9, y * 2.4, z * 2.4, 2)) * 0.35); // chafed raw round the plates
      return tint(o, 0x2a2018, smooth(1.1, 0.1, y) * 0.75); // mud to the knees
    },
  });
  const bone = mat(0xe6d8b2, { id: 'bone', r: 0.6, wear: 0.4, dirt: 1.2, paint: (x, y, z, c) => tint(c, 0x8a7a5e, smooth(0.2, 0.7, fbm(x * 9, y * 9, z * 9, 3)) * 0.4) });
  const horn = mat(0x221d1a, { id: 'claw', r: 0.5 }), ramHorn = mat(opt.hero ? 0x5a4c38 : 0xb3a27a, { id: 'horn', r: 0.5, wear: opt.hero ? 1.2 : 0.6, dirt: 1.2, paint: (x, y, z, c) => tint(c, 0x6a5a44, smooth(0.3, 0.8, fbm(x * 12, y * 12, z * 12, 2)) * 0.3) });
  const iron = mat(opt.hero ? 0x2a2b30 : 0x50545c, { id: 'iron', r: 0.45, m: 0.7, wear: opt.hero ? 1.5 : 0.9, dirt: 1, paint: (x, y, z, c) => tint(c, 0x6a3a1c, smooth(0.3, 0.7, fbm(x * 7, y * 7, z * 7, 2)) * 0.6) }); // dark forged iron against the pale hide
  const ironDk = mat(opt.hero ? 0x303238 : 0x6a6e76, { id: 'ironDk', r: 0.45, m: 0.75, wear: 1 });
  // spikes: black iron, bare only at the point; pale ones drown among skeletons
  const spikeM = opt.hero ? ironDk : mat(0x26272b, { id: 'spike', r: 0.85, m: 0.05, wear: 0.05 });
  const brass = mat(opt.hero ? 0x9a7030 : 0x4a3a22, { id: 'brass' + (opt.hero ? '' : 'Dk'), r: 0.6, m: 0.5 });
  const eyeM = mat(0xff5a18, { id: 'eyeM', e: 2.8, r: 0.3 });
  const ember = mat(0xff6a1c, { id: 'ember', e: 2.4, r: 0.4 });
  const dark = mat(0x160c0a, { id: 'dark', r: 0.85 });
  const mouth = mat(0x4a1a16, { id: 'mouth', r: 0.6 });
  const leather = mat(0x5a3a22, { id: 'leather', r: 0.8, wear: 0.6 });
  const rag = mat(0xa02818, { id: 'rag', r: 0.92, rag: true, paint: (x, y, z, c) => tint(c, 0x3a0c06, smooth(0.2, 0.7, fbm(x * 5, y * 8, z * 5, 2))) });
  const chainM = mat(0x6a6e76, { id: 'chainM', r: 0.45, m: 0.8, wear: 1 });

  // ---------------- body: pelvis low and back, hump high, chest and shoulders thrust forward
  const body = new Part('body', { smooth: 40 });
  const fl = { mat: hide, disp: DISP.sum(DISP.hide(0.01, 12), DISP.flesh(0.014, 3.5)), dispAmp: 0.024 };
  body.add(P.ell([0, 1.52, -0.3], [0.5, 0.34, 0.4], eul(-0.2, 0, 0), { bone: 'pelvis', ...fl }));
  body.add(P.ell([0, 1.8, -0.12], [0.52, 0.42, 0.46], eul(0.35, 0, 0), { bone: 'spine_01', ...fl, k: 0.12 })); // belly
  body.add(P.ell([0, 2.12, 0.08], [0.64, 0.46, 0.52], eul(0.4, 0, 0), { bone: 'spine_02', ...fl, k: 0.14 })); // ribcage
  body.add(P.ell([0, 2.5, -0.06], [0.5, 0.38, 0.5], eul(0.7, 0, 0), { bone: 'spine_03', ...fl, k: 0.16 })); // hump
  body.add(P.ell([0, 2.4, 0.3], [0.8, 0.3, 0.34], eul(0.2, 0, 0), { bone: 'spine_03', ...fl, k: 0.14 })); // yoke of shoulder muscle
  body.pair((s) => P.ell([s * 0.4, 2.5, 0.12], [0.34, 0.22, 0.3], eul(0.4, 0, s * -0.45), { bone: 'spine_03', ...fl, k: 0.1 })); // traps
  body.pair((s) => P.ell([s * 0.3, 2.14, 0.56], [0.32, 0.26, 0.16], eul(-0.3, s * 0.3, 0), { bone: 'spine_03', ...fl, k: 0.1 })); // pecs
  body.pair((s) => P.ell([s * 0.26, 1.84, 0.38], [0.2, 0.3, 0.12], eul(-0.4, s * 0.2, 0), { bone: 'spine_01', ...fl, k: 0.08 })); // flank/obliques
  body.add(P.cap([0, 2.42, 0.32], [0, 2.24, 0.78], 0.32, 0.22, { bone: 'neck_01', ...fl, k: 0.12 })); // bull neck, thrust forward
  body.add(P.ell([0, 2.44, 0.52], [0.24, 0.16, 0.26], eul(0.4, 0, 0), { bone: 'neck_01', ...fl, k: 0.1 })); // nape muscle

  // ---------------- head: a bare ram skull (no flesh, no wool): long bony face with a nasal cavity, deep sockets
  // with ember eyes, upper teeth and a hinged jaw; an iron battering cap riveted over the brow; keeled horns.
  const hb = { bone: 'Head' };
  const hc = [0, 2.2, 0.92];
  const h = (p) => add(hc, p);
  body.add(P.ell(h([0, -0.02, -0.04]), [0.2, 0.19, 0.2], null, { ...hb, ...fl, k: 0.08 })); // flesh where skull meets neck
  body.add(P.ell(h([0, 0.04, 0.02]), [0.2, 0.17, 0.2], eul(-0.2, 0, 0), { ...hb, mat: bone, k: 0.03 })); // braincase
  if (!opt.hero) {
    body.add(P.box(h([0, -0.03, 0.27]), [0.085, 0.075, 0.2], eul(0.32, 0, 0), 0.04, { ...hb, mat: bone, k: 0.035 })); // long face
    body.pair((s) => P.box(h([s * 0.1, -0.02, 0.14]), [0.05, 0.08, 0.09], eul(0.2, s * 0.35, 0), 0.02, { ...hb, mat: bone, k: 0.02 })); // cheek plates
    body.pair((s) => P.ell(h([s * 0.105, 0.03, 0.19]), [0.05, 0.048, 0.06], null, { op: 'sub', ...hb, mat: dark, k: 0.01 })); // sockets
    body.pair((s) => P.sphere(h([s * 0.1, 0.025, 0.165]), 0.024, { ...hb, mat: eyeM }));
    body.add(P.ell(h([0, -0.04, 0.44]), [0.045, 0.06, 0.05], eul(0.3, 0, 0), { op: 'sub', ...hb, mat: dark, k: 0.01 })); // nasal cavity
    for (let i = -2; i <= 2; i++) body.add(P.box(h([i * 0.026, -0.13, 0.4 - Math.abs(i) * 0.03]), [0.011, 0.024, 0.012], null, 0.004, { ...hb, mat: bone, k: 0.004 })); // teeth
    body.add(P.box(h([0, -0.2, 0.22]), [0.075, 0.035, 0.16], eul(0.12, 0, 0), 0.025, { ...hb, mat: bone, k: 0.02 })); // jaw
    body.add(P.box(h([0, -0.1, 0.35]), [0.06, 0.025, 0.1], eul(0.2, 0, 0), 0.01, { op: 'sub', ...hb, mat: mouth, k: 0.008 })); // gap between jaws
    // iron battering cap over the brow and down the face, riveted, with a ramming boss
    const helm = mat(0x8a8f98, { id: 'helm', r: 0.7, m: 0.35, wear: 0.6, dirt: 0.5 });
    body.add(P.ell(h([0, 0.13, 0.08]), [0.27, 0.16, 0.27], eul(-0.25, 0, 0), { ...hb, mat: helm, k: 0.004 }));
    body.add(P.box(h([0, 0.12, 0.3]), [0.2, 0.045, 0.05], eul(0.5, 0, 0), 0.02, { ...hb, mat: ember, k: 0.002 })); // the visor burns, and shows from above
    body.add(P.box(h([0, 0.05, 0.42]), [0.075, 0.03, 0.12], eul(0.42, 0, 0), 0.02, { ...hb, mat: helm, k: 0.006 }));
    for (let i = 0; i < 7; i++) { const a = (i / 6 - 0.5) * 2.4; body.add(P.sphere(h([Math.sin(a) * 0.17, 0.12 + Math.cos(a) * 0.03, 0.08 + Math.cos(a) * 0.13]), 0.02, { ...hb, mat: brass })); }
  } else {
    // the ram skull up close: tapering face, flared brow over deep sockets, arched cheekbones, hinged jaw with both rows
    // of teeth, and the battering cap as three riveted lames down the nose
    const bn = { ...hb, mat: bone }, tooth = mat(0xe8dcbc, { id: 'tooth', r: 0.45, wear: 0.4 });
    body.add(P.cap(h([0, 0.0, 0.08]), h([0, -0.07, 0.4]), 0.135, 0.07, { ...bn, k: 0.03 }));
    body.add(P.cap(h([0, 0.075, 0.12]), h([0, -0.015, 0.47]), 0.06, 0.036, { ...bn, k: 0.03 })); // nasal bone
    body.pair((s) => P.cap(h([s * 0.042, -0.08, 0.38]), h([s * 0.022, -0.125, 0.55]), 0.042, 0.022, { ...bn, k: 0.015 })); // premaxilla, forked at the tip
    body.pair((s) => P.ell(h([s * 0.026, -0.05, 0.5]), [0.024, 0.04, 0.075], eul(0.25, s * -0.2, 0), { op: 'sub', ...hb, mat: dark, k: 0.008 })); // nasal cavity, split by the septum
    body.pair((s) => P.ell(h([s * 0.118, 0.012, 0.19]), [0.046, 0.042, 0.085], eul(0, 0, s * 0.35), { op: 'sub', ...hb, mat: dark, k: 0.012 })); // sockets
    body.pair((s) => P.sphere(h([s * 0.106, 0.008, 0.135]), 0.031, { ...hb, mat: eyeM }));
    body.pair((s) => roll([h([s * 0.045, 0.04, 0.27]), h([s * 0.125, 0.095, 0.23]), h([s * 0.2, 0.05, 0.08])], 0.024, 0.026, { mat: bone, k: 0.014 })); // brow shelf
    body.pair((s) => roll([h([s * 0.085, -0.055, 0.29]), h([s * 0.185, -0.06, 0.2]), h([s * 0.19, -0.015, -0.02])], 0.022, 0.024, { mat: bone, k: 0.01 })); // cheekbone arch
    body.pair((s) => P.ell(h([s * 0.112, -0.1, 0.19]), [0.03, 0.035, 0.085], null, { op: 'sub', ...hb, mat: dark, k: 0.02 })); // hollow under it
    body.add(P.ell(h([0, -0.15, 0.24]), [0.055, 0.035, 0.2], eul(0.2, 0, 0), { ...hb, mat: mouth }));
    body.pair((s) => roll([h([s * 0.165, -0.05, -0.02]), h([s * 0.16, -0.3, 0.1]), h([s * 0.038, -0.255, 0.5])], 0.046, 0.026, { mat: bone, k: 0.012 })); // jaw, from the hinge to the chin
    body.add(P.ell(h([0, -0.255, 0.485]), [0.052, 0.026, 0.05], null, { ...bn, k: 0.02 }));
    body.pair((s) => Array.from({ length: 6 }, (_, i) => { const z = 0.2 + i * 0.046, x = s * (0.082 - i * 0.0075), y = -0.105 - i * 0.008; return P.cap(h([x, y, z]), h([x, y - 0.042, z + 0.004]), 0.0185, 0.0125, { ...hb, mat: tooth, k: 0.003 }); }));
    body.pair((s) => Array.from({ length: 6 }, (_, i) => { const z = 0.2 + i * 0.05, x = s * (0.098 - i * 0.0105), y = -0.225 - i * 0.004; return P.cap(h([x, y, z]), h([x, y + 0.042, z + 0.006]), 0.018, 0.0115, { ...hb, mat: tooth, k: 0.003 }); }));
    body.pair((s) => P.cap(h([s * 0.03, -0.13, 0.54]), h([s * 0.036, -0.205, 0.56]), 0.017, 0.003, { ...hb, mat: tooth, k: 0.004 })); // fangs
    body.add(P.ell(h([0, 0.13, 0.08]), [0.185, 0.085, 0.18], eul(-0.35, 0, 0), { ...hb, mat: iron, k: 0.004 }));
    [[0.108, 0.24, 0.085], [0.062, 0.345, 0.068], [0.018, 0.435, 0.052]].forEach(([y, z, w]) => { // lames, each tucked under the one above
      body.add(P.ell(h([0, y, z]), [w, 0.03, 0.078], eul(0.38, 0, 0), { ...hb, mat: iron, k: 0.002 }));
      body.pair((s) => P.sphere(h([s * w * 0.72, y + 0.016, z - 0.01]), 0.0125, { ...hb, mat: brass }));
    });
    body.add(P.ell(h([0, 0.165, 0.235]), [0.062, 0.05, 0.055], eul(0.4, 0, 0), { ...hb, mat: ironDk, k: 0.01 })); // ramming boss
    for (let i = 0; i < 9; i++) { const a = (i / 8 - 0.5) * 2.7; body.add(P.sphere(h([Math.sin(a) * 0.168, 0.135 + Math.cos(a) * 0.012, 0.08 + Math.cos(a) * 0.145]), 0.0145, { ...hb, mat: brass })); }
  }
  // horns: keratin, keeled and ringed in a few sharp steps, sweeping back, out, down and forward; iron-capped tips
  body.pair((s) => {
    const pts = bezN([h([s * 0.15, 0.1, 0.0]), h([s * 0.6, 0.42, -0.2]), h([s * 0.98, 0.0, -0.06]), h([s * 0.86, -0.22, 0.34]), h([s * 0.6, -0.04, 0.6])], 14);
    return [
      chain(pts, 0.125, 0.04, { ...hb, mat: ramHorn, k: 0.02, disp: (x, y, z) => 0.01 * Math.max(0, Math.sin((x * 3 + y * 2 + z * 3) * 11)) ** 4, dispAmp: 0.01 }),
      P.cap(pts[12], add(pts[14], mul(norm(sub(pts[14], pts[12])), 0.04)), 0.045, 0.012, { ...hb, mat: iron, k: 0.01 }),
    ];
  });

  // ---------------- limbs
  body.pair((s, sd) => arm(s, sd, L, { delt: 0.3, upper: 0.2, fore: 0.22, wrist: 0.15 }, { mat: hide, k: 0.07, kTorso: 0.16 }));
  body.pair((s, sd) => hand(s, sd, L.wrist, { len: 0.22, palm: 0.15, fing: 0.058, flen: 0.22, grip: 0.75, claw: 0.07 }, { mat: hide, claw: horn }));
  body.pair((s, sd) => leg(s, sd, L, { thigh: 0.37, knee: 0.27, calf: 0.31, ankle: 0.2 }, { mat: hide, k: 0.07, kHip: 0.16 }));
  // split hooves
  body.pair((s, sd) => foot(s, sd, L, { heel: 0.17, instep: 0.17, ball: 0.17, toes: 2, toe: 0.11, tl: 0.13, splay: 0.35 }, { mat: hide, claw: horn }));

  // ---------------- armour: riveted dorsal ridge, bracers, greaves, knee caps
  const plates = new Part('plates', { smooth: 25, share: 1.8, share1: 1.6 });
  // dorsal ridge: stations swept from the loins over the hump to the nape, each pushed out along its own direction
  // until it leaves the body's distance field, so the plates sit on the skin rather than inside it
  const N = 9, surf = [];
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1);
    const c0 = t < 0.6 ? [0, 1.56 + t / 0.6 * 0.88, -0.3 + t / 0.6 * 0.24] : [0, 2.44 - (t - 0.6) / 0.4 * 0.1, -0.06 + (t - 0.6) / 0.4 * 0.5];
    const a = (150 - t * 95) * Math.PI / 180; // direction angle from +Z: back-up at the loins, up over the hump, up-forward at the nape
    const d = [0, Math.sin(a), Math.cos(a)];
    let q = 0; while (q < 1.5 && body.dist(c0[0] + d[0] * q, c0[1] + d[1] * q, c0[2] + d[2] * q) < 0) q += 0.01;
    surf.push({ p: add(c0, mul(d, q)), n: d });
  }
  // one plate's paint: worn steel, a bright worn edge all round and brightest towards the neck, soot under the plate before it.
  // This, not a shader, is what makes him stand out on a dark road: light edges, black gaps, fire below
  const forged = (id, base, c0, R, a, b, upK) => (opt.hero ? iron : mat(base, { id, r: 0.85, m: 0.1, wear: 0.25, dirt: 0.6, paint: (x, y, z, c) => {
    const d = [x - c0[0], y - c0[1], z - c0[2]], u = (R[0] * d[0] + R[3] * d[1] + R[6] * d[2]) / a, v = (R[upK] * d[0] + R[upK + 3] * d[1] + R[upK + 6] * d[2]) / b, q = Math.hypot(u, v);
    let o = tint(c, 0x6e4022, smooth(0.25, 0.6, fbm(x * 6, y * 6, z * 6, 2)) * 0.5); // rust in patches
    o = tint(o, 0x2a2724, smooth(-0.35, -0.75, v) * 0.7);
    return tint(o, 0xdadee4, smooth(0.76, 0.86, q) * (0.55 + 0.45 * smooth(-0.6, 0.5, v)) * smooth(-0.95, -0.55, v));
  } }));
  for (const i of [0, 2, 4, 6, 8]) {
    const { p, n } = surf[i];
    const tg = norm(sub(surf[Math.min(N - 1, i + 1)].p, surf[Math.max(0, i - 1)].p)); // along the spine, loins -> nape
    const up = norm(sub(n, mul(tg, n[1] * tg[1] + n[2] * tg[2])));
    const bn = i < 2 ? 'pelvis' : i < 4 ? 'spine_01' : i < 6 ? 'spine_02' : 'spine_03';
    const mid = 1 - Math.abs(i - 4) / 4; // biggest plates on the hump; narrower than the shoulders, or he reads as a beetle from above
    const w = i > 7 ? 0.3 : 0.44 + 0.14 * mid, ln = i > 7 ? 0.24 : 0.33 + 0.05 * mid;
    // shingled like a pangolin: each plate's tail-ward edge lifts over the next. One arched body per plate, bent down round the
    // back: few and thick, because many thin ones crumple like foil when the mesh is reduced
    const along = norm(sub(tg, mul(up, 0.34))), R = frameY(along, up); // x across the back, y along the spine, z out of the skin
    const c = add(p, mul(up, 0.05)), bend = 0.75, loc = (x, y, z) => { const d = [x - c[0], y - c[1], z - c[2]], X = R[0] * d[0] + R[3] * d[1] + R[6] * d[2]; return [X, R[1] * d[0] + R[4] * d[1] + R[7] * d[2], R[2] * d[0] + R[5] * d[1] + R[8] * d[2] + bend * X * X]; };
    const slab = (x, y, z) => { const q = loc(x, y, z), e = (Math.hypot(q[0] / w, q[1] / ln) - 1) * ln; const r = 1 + e / ln; return Math.max(e, Math.abs(q[2]) - 0.035 - 0.04 * smooth(0.76, 0.84, r) - 0.03 * smooth(0.16, 0.05, Math.abs(q[0]) / w)) * 0.6; };
    const m = w + 0.1; plates.add(P.fn(slab, [c[0] - m, c[1] - m, c[2] - m, c[0] + m, c[1] + m, c[2] + m], { bone: bn, mat: forged(`ridge${i}`, 0x24262a, c, R, w * 1.02, ln * 1.02, 1), k: 0 }));
    plates.add(P.cap(add(c, mul(up, 0.03)), add(add(c, mul(up, 0.36 + 0.26 * mid)), mul(tg, -0.24)), 0.12, 0.015, { bone: bn, mat: spikeM, k: 0.03 })); // spike, raked back
  }
  // a fire burns under the ridge: it shows in the gaps between the plates over the hump, nowhere else but the eyes
  const seams = new Part('seams', { smooth: 0, share: 0.3, share1: 0.35 });
  for (const i of [2, 3, 4, 5, 6]) {
    const a = add(surf[i].p, mul(surf[i].n, -0.03)), b = add(surf[i + 1].p, mul(surf[i + 1].n, -0.03));
    if (!opt.hero) { const mid = lerp3(a, b, 0.5), b0 = i < 4 ? 'spine_01' : i < 6 ? 'spine_02' : 'spine_03'; for (const e of [-1, 1]) seams.add(P.cap(add(mid, mul(surf[i].n, 0.05)), add(add(mid, [e * 0.34, 0, 0]), mul(surf[i].n, -0.06)), 0.11, 0.08, { bone: b0, mat: ember })); }
    seams.add(P.cap(lerp3(a, b, 0.2), lerp3(a, b, 0.8), opt.hero ? 0.085 : 0.115, opt.hero ? 0.075 : 0.1, { bone: i < 4 ? 'spine_01' : i < 6 ? 'spine_02' : 'spine_03', mat: ember }));
  }
  if (!opt.hero) seams.pair((s, sd) => [P.torus(mx([1.33, 2.34, 0.3], s), 1, 0.05, eul(0, 0, Math.PI / 2), { bone: `lowerarm_${sd}`, mat: ember }, [0.2, 0.2]), P.torus(mx([0.44, 0.98, 0.02], s), 1, 0.05, null, { bone: `calf_${sd}`, mat: ember }, [0.22, 0.22])]); // the same fire at elbows and knees
  // hide folds sculpted into the body field itself (smooth-unioned ridges, not separate shards): forearm creases,
  // nape rolls and lower-back folds
  const onSkin = (c, d) => { let q = 0; while (q < 1 && body.dist(c[0] + d[0] * q, c[1] + d[1] * q, c[2] + d[2] * q) < 0) q += 0.004; return add(c, mul(d, q)); };
  // ring(centre, axis, arc, n, radius, bone, tilt): a fold of hide round a limb or the trunk; `tilt` slants it
  // along the axis (diagonal creases), radius swells and thins along the arc so no two folds look stamped
  const ring = (cx, axis, a0, a1, n, r, bone, tilt = 0, seed = 0) => {
    const pts = [], ax = axis === 'x' ? [1, 0, 0] : axis === 'y' ? [0, 1, 0] : [0, 0, 1];
    for (let k = 0; k <= n; k++) {
      const an = a0 + (a1 - a0) * (k / n);
      const d = axis === 'x' ? [0, Math.cos(an), Math.sin(an)] : axis === 'y' ? [Math.sin(an), 0, Math.cos(an)] : [Math.sin(an), Math.cos(an), 0];
      const c = add(cx, mul(ax, tilt * Math.sin(an) + 0.02 * Math.sin(an * 3 + seed)));
      pts.push(add(onSkin(c, d), mul(d, -0.012)));
    }
    return chain(pts, r, r * 0.55, { bone, mat: hide, k: 0.035 });
  };
  const folds = [];
  for (let sgn of [1, -1]) for (const [x, a0, a1, r, t, sd] of [[1.47, -0.1, 2.6, 0.07, 0.09, 1], [1.6, 0.6, 3.6, 0.055, -0.07, 2], [1.7, -0.6, 1.4, 0.05, 0.05, 3]])
    folds.push(ring(mx([x, 2.34, 0.32], sgn), 'x', a0, a1, 12, r, `lowerarm_${sgn > 0 ? 'l' : 'r'}`, t * sgn, sd)); // forearm: slanted, partial, uneven
  for (let sgn of [1, -1]) for (const [y, a0, a1, r, t, sd] of [[1.22, -1.6, 1.2, 0.07, 0.1, 4], [1.04, -0.6, 2.0, 0.055, -0.08, 5]])
    folds.push(ring([sgn * 0.4, y, -0.12 + (1.22 - y) * 0.2], 'y', a0 * sgn, a1 * sgn, 12, r, `thigh_${sgn > 0 ? 'l' : 'r'}`, t, sd)); // thigh: diagonal rolls
  folds.push(ring([0, 2.44, 0.56], 'z', -1.2, 0.8, 12, 0.065, 'neck_01', 0.08, 6));
  folds.push(ring([0, 2.36, 0.66], 'z', -0.5, 1.3, 10, 0.05, 'neck_01', -0.06, 7));
  folds.push(ring([0, 1.84, -0.25], 'z', -1.1, 0.7, 12, 0.06, 'spine_01', 0.1, 8));
  for (const f of folds) body.add(f);
  // riveted plates on the shoulders and flanks: domed iron plates pressed onto the hide, a dark forged rim and a
  // rivet ring, all in their own part (a conforming |dist| shell shredded under decimation)
  const bolted = new Part('bolted', { smooth: 20, share: 1.6, share1: 1 });
  const padM = mat(opt.hero ? 0x2e3036 : 0x1e1f24, { id: 'iron', r: 0.42, m: 0.7, wear: opt.hero ? 1.5 : 0.9, dirt: 0.8, paint: (x, y, z, c) => tint(c, 0x5a3a24, smooth(0.3, 0.7, fbm(x * 7, y * 7, z * 7, 2)) * 0.45) }); // a shade above the ridge plates, with a brass rim
  const boltPlate = (c0, dir, a, b, roll, bone) => {
    const d = norm(dir), c = add(onSkin(c0, d), mul(d, -0.03));
    const R = frameY(d, [Math.cos(roll), 0, Math.sin(roll)]);
    const t1 = [R[0], R[3], R[6]], t2 = [R[2], R[5], R[8]];
    const steel = opt.hero ? padM : forged(`pad${bone}`, 0x282a2f, c, R, a, b, 2);
    const out = [P.torus(add(c, mul(d, 0.02)), 1, 0.03, R, { bone, mat: brass }, [a * 0.97, b * 0.97]), P.ell(c, [a, 0.075, b], R, { bone, mat: steel, disp: DISP.flesh(0.006, 3), dispAmp: 0.006 })];
    for (let k = 0; k < 8; k++) {
      const an = (k / 8) * Math.PI * 2, u = Math.cos(an) * 0.8, v = Math.sin(an) * 0.8;
      const lift = 0.075 * Math.sqrt(Math.max(0, 1 - u * u - v * v));
      out.push(P.sphere(add(c, add(add(mul(t1, u * a), mul(t2, v * b)), mul(d, lift))), 0.026, { bone, mat: brass }));
    }
    return out;
  };
  bolted.pair((s, sd) => boltPlate(mx([0.72, 2.42, 0.2], s), mx([0.45, 1, 0.05], s), 0.5, 0.5, 0.2 * s, `clavicle_${sd}`)); // shoulder: the widest thing on him
  bolted.pair((s, sd) => [[0.78, 0.42, 1.28, 0.62], [0.95, 0.12, 1.55, 0.1], [0.78, -0.12, 1.24, -0.42]].map(([x, z, X, Z]) => P.cap(mx([x, 2.62, z], s), mx([X, 3.0, Z], s), 0.13, 0.015, { bone: `clavicle_${sd}`, mat: spikeM, k: 0.03 }))); // three spikes, raked outward
  bolted.pair((s, sd) => boltPlate(mx([1.02, 2.34, 0.3], s), mx([0.25, 1, 0], s), 0.34, 0.33, 0, `upperarm_${sd}`)); // upper arm: the mantle runs on down the arm
  bolted.pair((s) => boltPlate(mx([0.3, 2.05, 0.0], s), mx([1, 0.15, 0.05], s), 0.32, 0.25, 0, 'spine_02')); // flank
  // bracers: faceted iron cuffs with banding, on the lower forearm
  plates.pair((s, sd) => {
    const a = mx([1.6, 2.34, 0.33], s), b = mx([1.92, 2.34, 0.34], s);
    return [
      P.box(mx([1.76, 2.34, 0.335], s), [0.17, 0.2, 0.2], eul(0.785, 0, 0), 0.05, { bone: `lowerarm_${sd}`, mat: ironDk, k: 0.01 }),
      P.torus(a, 1, 0.03, eul(0, 0, Math.PI / 2), { bone: `lowerarm_${sd}`, mat: iron }, [0.23, 0.23]),
      P.torus(b, 1, 0.03, eul(0, 0, Math.PI / 2), { bone: `lowerarm_${sd}`, mat: iron }, [0.21, 0.21]),
      ...[0, 1, 2, 3].map((k) => P.sphere(add(mx([1.76, 2.34, 0.335], s), [0, Math.sin(k * 1.571) * 0.24, Math.cos(k * 1.571) * 0.24]), 0.026, { bone: `lowerarm_${sd}`, mat: brass })),
    ];
  });
  // greaves: bevelled shin plates with a central keel, and domed knee cops
  plates.pair((s, sd) => [
    P.box(mx([0.455, 0.5, 0.1], s), [0.2, 0.26, 0.07], eul(-0.24, 0, 0), 0.05, { bone: `calf_${sd}`, mat: iron }),
    P.box(mx([0.455, 0.51, 0.17], s), [0.03, 0.24, 0.03], eul(-0.24, 0, 0.785), 0.01, { bone: `calf_${sd}`, mat: iron, k: 0.02 }),
    P.ell(mx([0.44, 0.86, 0.24], s), [0.17, 0.16, 0.1], eul(0.2, 0, 0), { bone: `calf_${sd}`, mat: iron }),
    P.cap(mx([0.44, 0.86, 0.32], s), mx([0.44, 0.92, 0.44], s), 0.04, 0.008, { bone: `calf_${sd}`, mat: ironDk }),
    ...[-1, 1].map((k) => P.sphere(mx([0.455 + k * 0.15, 0.66, 0.14], s), 0.022, { bone: `calf_${sd}`, mat: brass })),
  ]);
  if (opt.hero) plates.pair((s, sd) => { // knee cops up close: a banded rim, a raised cross and rivets
    const c = mx([0.44, 0.86, 0.24], s), Rk = eul(0.2, 0, 0), b0 = { bone: `calf_${sd}`, mat: iron }, on = (u, v, l = 0) => { const w = Math.sqrt(Math.max(0, 1 - u * u - v * v)), q = [u * (0.17 + l), v * (0.16 + l), w * (0.1 + l)]; return add(c, [q[0], Rk[4] * q[1] + Rk[5] * q[2], Rk[7] * q[1] + Rk[8] * q[2]]); };
    const ring = Array.from({ length: 25 }, (_, i) => { const a = (i / 24) * Math.PI * 2; return on(Math.cos(a) * 0.93, Math.sin(a) * 0.93); }), bar = (f) => chain(Array.from({ length: 9 }, (_, i) => f((i / 8 - 0.5) * 1.7)), 0.0125, 0.0125, { ...b0, k: 0.006 });
    return [chain(ring, 0.019, 0.019, { ...b0, mat: padM, k: 0.004 }), bar((t) => on(t, 0)), bar((t) => on(0, t)), ...Array.from({ length: 10 }, (_, i) => { const a = ((i + 0.5) / 10) * Math.PI * 2; return P.sphere(on(Math.cos(a) * 0.72, Math.sin(a) * 0.72, 0.003), 0.0135, { ...b0, mat: brass }); })];
  });
  // war girth: leather belt with iron rings, chain swag across the belly
  plates.add(P.torus([0, 1.6, -0.2], 1, 0.06, eul(-0.25, 0, 0), { bone: 'pelvis', mat: leather }, [0.54, 0.48]));
  plates.pair((s) => P.torus([s * 0.4, 1.59, 0.18], 1, 0.025, eul(0, s * 0.6, 0), { bone: 'pelvis', mat: iron }, [0.08, 0.08]));
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    plates.add(P.torus([-0.4 + t * 0.8, 1.42 - Math.sin(t * Math.PI) * 0.18, 0.28 + Math.sin(t * Math.PI) * 0.1], 1, 0.022, eul(0, 0, (i % 2) * 1.57 + 0.5), { bone: 'pelvis', mat: chainM }, [0.06, 0.06]));
  }
  // siege hammer in the right fist: a head of iron as big as his own
  const G = add(L.wrist, [0.2, -0.05, 0]).map((v, e) => (e === 0 ? -v : v)), hammer = new Part('hammer', { smooth: 0, share: 0.6, share1: 0.6, pose: { pivot: G, rot: [0, 0.55, 0] } }), hd = { bone: 'hand_r', kit: 0b1111 }, haft = mat(0x6a4a2c, { id: 'wood', r: 0.85 }), block = mat(0x34363b, { id: 'block', r: 0.85, m: 0.1, wear: 0.6 });
  hammer.add(P.cap(add(G, [0, 0, -0.4]), add(G, [0, 0, 1.35]), 0.07, 0.07, { ...hd, mat: haft, bar: 0.075 }));
  hammer.add(P.box(add(G, [0, 0, 1.4]), [0.4, 0.23, 0.23], null, 0.05, { ...hd, mat: block }));
  for (const e of [-1, 1]) hammer.add(P.box(add(G, [e * 0.36, 0, 1.4]), [0.05, 0.27, 0.27], null, 0.02, { ...hd, mat: ironDk }));
  hammer.add(P.cap(add(G, [0, 0, 1.6]), add(G, [0, 0, 2.0]), 0.09, 0.01, { ...hd, mat: ironDk }));
  const loin = new Part('loin', { smooth: 10, share1: 0.3 });
  loin.add(P.box([0, 1.26, 0.2], [0.26, 0.3, 0.025], eul(-0.15, 0, 0), 0.015, { bone: 'pelvis', mat: rag, disp: DISP.folds(0.012, 14), dispAmp: 0.012 }));
  loin.add(tatter(0.98, 0.12, 9, { bone: 'pelvis' }));
  return {
    kind: 'juggernaut', height: 4.2, rig, voxel: 0.011,
    parts: [body, plates, bolted, seams, hammer, loin],
    refHeight: 3.3111,
    hero: { pupil: 'none', wrinkle: 0, tris: 18000 }, // close-up maps (hero-paint.mjs)
    lod0: 9500, lod1: 1300, gradLo: 0.6, gradTop: 0.85,
    anim: { walk: { crouch: 0.04, lean: 0.3 } },
  };
}
