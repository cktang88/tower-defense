// Foundry militiaman (1.9 m to the top of his helmet, 7.4 heads): a grown man in issued kit. Quilted gambeson under a short
// mail shirt, the Foundry's blue surcoat, steel knees, hose and boots. Three kits: spear and heater shield under a kettle hat;
// halberd and nasal helmet with the shield slung on his back; spear with a pennon and a kettle hat.
// The weapon and the shield have joints of their own (weapon_r, shield_l), aimed by tools/anim/militia.mjs: they are
// modelled upright, blade up and face forward, at the fist that holds them.
import { humanoid } from '../rig.mjs';
import { P, Part, mat, arm, hand, leg, foot, chain, add, eul, DISP, fbm, noise3, smooth, tint, mx, tatter } from './_kit.mjs';

const BLUE = 0x3f6088, CREAM = 0xdfc896;
const K1 = 0b0010, K02 = 0b1101; // halberdier; spearmen

export default function militia() {
  const L = {
    pelvis: [0, 0.98, 0.0], spine01: [0, 1.08, -0.005], spine02: [0, 1.22, -0.01], spine03: [0, 1.37, -0.01],
    neck: [0, 1.52, -0.005], head: [0, 1.59, 0.01],
    clav: [0.04, 1.47, 0.0], shoulder: [0.185, 1.465, -0.01], elbow: [0.475, 1.465, -0.015], wrist: [0.735, 1.465, 0.0],
    hip: [0.095, 0.94, 0.0], knee: [0.11, 0.51, 0.02], ankle: [0.115, 0.09, -0.02], ball: [0.125, 0.025, 0.115],
  };
  const GR = [-(L.wrist[0] + 0.062), L.wrist[1] - 0.012, L.wrist[2]], GL = mx(GR, -1);
  L.extra = [{ name: 'weapon_r', parent: 'hand_r', pos: GR }, { name: 'shield_l', parent: 'hand_l', pos: GL }];
  const rig = humanoid(L);

  const grime = (x, y, z, c, k = 1) => tint(tint(c, 0x4a3a28, smooth(0.75, 0.3, y) * 0.55 * k), 0x3a3026, smooth(0.15, 0.7, fbm(x * 8, y * 8, z * 8, 2)) * 0.35 * k);
  const skin = mat(0xc28a66, { id: 'skin', r: 0.6, wear: 0.1, paint: (x, y, z, c) => tint(tint(c, 0x4a3222, smooth(1.652, 1.622, y) * 0.75), 0xa85a44, smooth(0.03, 0.0, Math.abs(y - 1.675)) * 0.3) }); // stubbled jaw, ruddy cheeks
  const dark = mat(0x1c1512, { id: 'dark', r: 0.9, dirt: 0 });
  const quilt = mat(0xc0a274, { id: 'quilt', r: 0.8, wear: 0.4, dirt: 1.1, paint: (x, y, z, c) => { // stitched channels run round the sleeve
    const q = Math.abs(((Math.abs(x) * 22) % 1) - 0.5) * 2;
    return grime(x, y, z, tint(c, 0x5a4628, smooth(0.72, 1.0, q) * 0.7), 0.7);
  } });
  const mail = mat(0x8e949c, { id: 'mail', r: 0.5, m: 0.6, wear: 0.5, dirt: 1, paint: (x, y, z, c) => {
    const w = Math.sin(x * 210 + Math.sin(y * 160) * 1.2) * Math.sin(y * 190) * Math.cos(z * 200);
    return tint(tint(c, 0x34373c, smooth(-0.1, 0.5, w) * 0.65), 0x5a4030, smooth(0.25, 0.6, fbm(x * 14, y * 14, z * 14, 2)) * 0.4);
  } });
  const steel = mat(0xc2c8d0, { id: 'steel', r: 0.36, m: 0.72, wear: 0.9, dirt: 0.8, paint: (x, y, z, c) => tint(tint(c, 0x6a7078, smooth(0.0, 0.6, fbm(x * 17, y * 17, z * 17, 2)) * 0.55), 0x6a4630, smooth(0.35, 0.65, fbm(x * 31, y * 31, z * 31, 2)) * 0.5) });
  const iron = mat(0x62666e, { id: 'iron', r: 0.5, m: 0.65, wear: 0.8 });
  const cloth = mat(BLUE, { id: 'cloth', r: 0.82, wear: 0.35, dirt: 0.9, mottle: 0.2, paint: (x, y, z, c) => {
    const trim = y < 0.69 ? 0.75 : 0; // cream hem
    return grime(x, y, z, tint(c, CREAM, trim), 0.75);
  } });
  const hose = mat(0x8a765a, { id: 'hose', r: 0.8, dirt: 1, paint: (x, y, z, c) => grime(x, y, z, c, 1) });
  const leather = mat(0x6e4a2c, { id: 'leather', r: 0.72, wear: 0.7, dirt: 0.8 });
  const boot = mat(0x6b4a31, { id: 'boot', r: 0.75, wear: 0.6, dirt: 1, paint: (x, y, z, c) => tint(c, 0x6a573e, smooth(0.12, 0.0, y) * 0.6) });
  const brass = mat(0xb08a42, { id: 'brass', r: 0.4, m: 0.7, wear: 0.8 });
  const ash = mat(0x8a6a44, { id: 'ash', r: 0.8, wear: 0.4 });

  // ---- under everything: legs, sleeves, hands, face
  const body = new Part('body', { smooth: 30, share: 0.9 });
  body.add(P.ell([0, 0.96, -0.01], [0.145, 0.1, 0.11], null, { bone: 'pelvis', mat: hose }));
  body.pair((s, sd) => leg(s, sd, L, { thigh: 0.088, knee: 0.056, calf: 0.064, ankle: 0.045 }, { mat: hose, k: 0.025, kHip: 0.05 }));
  body.pair((s, sd) => [ // boots to mid calf, turned at the top, on a sole
    P.cap(mx([0.112, 0.33, 0.005], s), mx([0.115, 0.1, -0.02], s), 0.068, 0.056, { bone: `calf_${sd}`, mat: boot, k: 0.01 }),
    P.torus(mx([0.112, 0.335, 0.005], s), 1, 0.013, eul(0.08, 0, 0), { bone: `calf_${sd}`, mat: leather, k: 0.004 }, [0.066, 0.07]),
    P.cap(mx([0.115, 0.075, -0.03], s), mx([0.124, 0.05, 0.1], s), 0.052, 0.045, { bone: `foot_${sd}`, mat: boot, k: 0.02 }),
    P.ell(mx([0.126, 0.042, 0.145], s), [0.046, 0.034, 0.06], null, { bone: `ball_${sd}`, mat: boot, k: 0.02 }),
    P.box(mx([0.121, 0.012, 0.05], s), [0.043, 0.012, 0.135], eul(0, s * 0.06, 0), 0.01, { bone: `foot_${sd}`, mat: boot, k: 0.006 }),
  ]);
  body.pair((s, sd) => arm(s, sd, L, { delt: 0.078, upper: 0.063, fore: 0.053, wrist: 0.04 }, { mat: quilt, k: 0.025, kTorso: 0.04 }));
  body.pair((s, sd) => Array.from({ length: 5 }, (_, i) => P.torus(mx([0.36 + i * 0.045 + (i > 2 ? 0.03 : 0), 1.465, -0.013], s), 1, 0.012, eul(0, 0, Math.PI / 2), { bone: i < 3 ? `upperarm_${sd}` : `lowerarm_${sd}`, mat: quilt, k: 0.018 }, [0.054 - i * 0.002, 0.054 - i * 0.002]))); // padded rolls
  body.pair((s, sd) => hand(s, sd, L.wrist, { len: 0.08, palm: 0.043, fing: 0.0135, flen: 0.085, grip: 0.95 }, { mat: leather }));
  // head: 0.255 m from chin to crown
  const hb = { bone: 'Head' }, H = [0, 1.7, 0.012], h = (p) => add(H, p);
  body.add(P.cap([0, 1.47, -0.01], [0, 1.6, 0.005], 0.062, 0.058, { bone: 'neck_01', mat: skin }));
  body.add(P.ell(h([0, 0.012, 0.0]), [0.075, 0.095, 0.094], null, { ...hb, mat: skin, k: 0.02 }));
  body.add(P.ell(h([0, -0.07, 0.036]), [0.052, 0.05, 0.05], null, { ...hb, mat: skin, k: 0.03 })); // jaw
  body.add(P.ell(h([0, 0.014, 0.076]), [0.056, 0.013, 0.02], null, { ...hb, mat: skin, k: 0.012 })); // brow
  body.pair((s) => P.ell(h([s * 0.03, -0.006, 0.09]), [0.017, 0.011, 0.014], null, { op: 'sub', ...hb, mat: dark, k: 0.01 })); // eyes in shadow
  body.add(P.cap(h([0, 0.0, 0.092]), h([0, -0.034, 0.112]), 0.009, 0.0135, { ...hb, mat: skin, k: 0.01 })); // nose
  body.add(P.ell(h([0, -0.06, 0.09]), [0.024, 0.004, 0.012], null, { op: 'sub', ...hb, mat: dark, k: 0.006 }));

  // ---- mail: hood round the face, short sleeves, a skirt that shows under the surcoat
  const chainm = new Part('mail', { smooth: 25, share: 0.8, share1: 0.5 });
  chainm.add(P.ell(h([0, 0.0, -0.012]), [0.09, 0.118, 0.102], null, { ...hb, mat: mail }));
  chainm.add(P.cap(h([0, -0.09, -0.005]), [0, 1.5, -0.005], 0.086, 0.115, { bone: 'neck_01', mat: mail, k: 0.03 }));
  chainm.add(P.ell([0, 1.485, 0.0], [0.17, 0.05, 0.13], null, { bone: 'spine_03', mat: mail, k: 0.03 })); // cape of the hood over the shoulders
  chainm.add(P.ell(h([0, -0.012, 0.1]), [0.055, 0.083, 0.07], null, { op: 'sub', ...hb, mat: mail, k: 0.008 })); // face opening
  chainm.pair((s, sd) => P.cap(mx([0.17, 1.462, -0.01], s), mx([0.245, 1.465, -0.012], s), 0.084, 0.08, { bone: `upperarm_${sd}`, mat: mail, k: 0.02 })); // it ends below the spaulder; the quilted sleeve shows
  const skirt = (part, y0, y1, a0, a1, th, m, o = {}) => { // an open cone of cloth in two halves, each following its thigh
    const cone = (x, y, z) => { const t = (y0 - y) / (y0 - y1), rx = a0[0] + (a1[0] - a0[0]) * t, rz = a0[1] + (a1[1] - a0[1]) * t, r = Math.hypot(x / rx, (z + 0.01) / rz) || 1e-3; return (r - 1) * Math.min(rx, rz) * 0.9; };
    const fold = (x, y, z) => (o.fold ?? 0) * Math.sin(Math.atan2(x, z) * 9 + noise3(x * 5, y * 2, z * 5) * 2) * smooth(y0, y1, y);
    const slab = (lo, hi, side) => (x, y, z) => Math.max(Math.abs(cone(x, y, z) + fold(x, y, z)) - th, lo - y, y - hi, side ? -side * x : -1, (o.slit ?? 0) - (Math.abs(x) + (y - y1) * 0.12) * 1);
    const B = (lo, hi) => [-0.3, lo - 0.02, -0.3, 0.3, hi + 0.02, 0.3], mid = y0 - (y0 - y1) * 0.35;
    part.add(P.fn(slab(mid - 0.03, y0, 0), B(mid - 0.03, y0), { bone: 'pelvis', mat: m }));
    part.pair((s, sd) => P.fn(slab(y1, mid, s), B(y1, mid), { bone: `thigh_${sd}`, mat: m, k: 0.012 }));
  };
  const hem = new Part('mailskirt', { smooth: 45, share: 0.55, share1: 0.35 });
  skirt(hem, 1.0, 0.6, [0.155, 0.125], [0.185, 0.165], 0.011, mail, { slit: 0.02 });

  // ---- surcoat: a loose sleeveless coat, belted
  const coat = new Part('surcoat', { smooth: 30, share: 1.25, share1: 1.15 });
  const cl = { mat: cloth, disp: DISP.folds(0.0045, 34), dispAmp: 0.005 };
  coat.add(P.ell([0, 1.345, 0.0], [0.178, 0.155, 0.14], null, { bone: 'spine_03', ...cl }));
  coat.add(P.ell([0, 1.2, -0.005], [0.155, 0.16, 0.128], null, { bone: 'spine_02', ...cl, k: 0.06 }));
  coat.add(P.cap([0, 1.0, -0.005], [0, 1.08, -0.005], 0.128, 0.126, { bone: 'pelvis', ...cl, k: 0.05 }));
  coat.pair((s, sd) => P.cap(mx([0.08, 1.462, -0.005], s), mx([0.135, 1.455, -0.01], s), 0.076, 0.07, { bone: `clavicle_${sd}`, ...cl, k: 0.04 })); // over the shoulders: the blue seen from above
  coat.add(P.ell([0, 1.53, 0.045], [0.085, 0.07, 0.1], null, { op: 'sub', bone: 'spine_03', mat: cloth, k: 0.015 })); // neck
  const tails = new Part('tails', { smooth: 45, share: 1.0, share1: 0.9 });
  skirt(tails, 1.07, 0.64, [0.15, 0.132], [0.225, 0.2], 0.0085, cloth, { fold: 0.012, slit: 0.028 });
  tails.add(tatter(0.62, 0.035, 26, { bone: 'pelvis' }));

  // ---- belt, pouch, knife; steel knees and forearms
  const gear = new Part('gear', { smooth: 10, share: 0.95, share1: 0.35 });
  gear.add(P.torus([0, 1.055, -0.005], 1, 0.0165, null, { bone: 'pelvis', mat: leather }, [0.152, 0.138]), P.torus([0, 1.035, -0.005], 1, 0.0155, null, { bone: 'pelvis', mat: leather, k: 0.01 }, [0.152, 0.138]));
  gear.add(P.box([0, 1.046, 0.148], [0.025, 0.024, 0.007], null, 0.005, { bone: 'pelvis', mat: brass }));
  gear.add(P.box([0.135, 0.985, 0.075], [0.042, 0.05, 0.026], eul(0, 0.7, 0), 0.016, { bone: 'pelvis', mat: leather }));
  gear.add(P.cap([-0.155, 1.02, 0.06], [-0.185, 0.82, 0.02], 0.015, 0.011, { bone: 'pelvis', mat: boot }), P.cap([-0.152, 1.04, 0.064], [-0.14, 1.12, 0.08], 0.0125, 0.0145, { bone: 'pelvis', mat: ash }));
  gear.pair((s, sd) => [0, 1, 2].map((i) => P.fn((x, y, z) => { // spaulder: a cap and two lames down the arm
    const X = s * x - (0.2 + i * 0.045), R = 0.112 - i * 0.009, r = Math.hypot(X, y - 1.462, z + 0.01);
    return Math.max(r - R, 1.45 - i * 0.014 - y, -X - (i ? 0 : 0.07));
  }, s > 0 ? [0.08, 1.4, -0.14, 0.42, 1.6, 0.12] : [-0.42, 1.4, -0.14, -0.08, 1.6, 0.12], { bone: `upperarm_${sd}`, mat: steel })));
  gear.pair((s, sd) => [
    P.ell(mx([0.111, 0.52, 0.06], s), [0.052, 0.07, 0.054], null, { bone: `calf_${sd}`, mat: steel }),
    P.fn((x, y, z) => { const r = Math.hypot(y - 1.467, z); return Math.max(Math.abs(r - (0.066 - (Math.abs(x) - 0.52) * 0.07)) - 0.006, 0.575 - Math.abs(x), Math.abs(x) - 0.715, x * s < 0 ? 1 : -1); }, s > 0 ? [0.52, 1.37, -0.1, 0.73, 1.56, 0.1] : [-0.73, 1.37, -0.1, -0.52, 1.56, 0.1], { bone: `lowerarm_${sd}`, mat: steel }), // vambrace
  ]);

  // ---- helmets
  const kettle = new Part('kettle', { smooth: 5, share: 1.1, share1: 1.1 });
  const kh = { ...hb, mat: steel, kit: K02 };
  kettle.add(P.fn((x, y, z) => { const c = h([0, 0.03, -0.006]), t = Math.max(0, (y - c[1]) / 0.158), e = Math.hypot((x - c[0]) / 0.108, (z - c[2]) / 0.122); return Math.max((e - Math.sqrt(Math.max(0, 1 - t ** 2.6))) * 0.09, c[1] - 0.004 - y); }, [-0.13, 1.71, -0.15, 0.13, 1.9, 0.15], kh));
  kettle.add(P.fn((x, y, z) => { // the brim: a wide sloping plate
    const px = x, pz = (z - H[2] + 0.006) / 1.09, r = Math.hypot(px, pz), top = H[1] + 0.04 - Math.max(0, r - 0.1) * 0.62;
    return Math.max(Math.abs(y - top) - 0.0065, r - 0.163) * 0.8;
  }, [-0.2, 1.68, -0.22, 0.2, 1.78, 0.24], { ...kh, k: 0.012 }));
  kettle.add(P.fn((x, y, z) => { const c = h([0, 0.03, -0.006]), t = Math.max(0, (y - c[1]) / 0.166), e = Math.abs(z - c[2]) / 0.131; return Math.max(Math.abs(x) - 0.011, (e - Math.sqrt(Math.max(0, 1 - t ** 2.6))) * 0.09, c[1] - y); }, [-0.02, 1.72, -0.15, 0.02, 1.91, 0.16], { ...kh, k: 0.008 })); // comb
  kettle.add(P.torus(h([0, 0.048, -0.006]), 1, 0.009, null, { ...hb, mat: iron, kit: K02 }, [0.109, 0.123]));
  const nasal = new Part('nasal', { smooth: 5, share: 0.75, share1: 0.7 });
  const nh = { ...hb, mat: steel, kit: K1 };
  nasal.add(P.fn((x, y, z) => { const c = h([0, 0.03, -0.006]), t = Math.max(0, (y - c[1]) / 0.165), k = Math.sqrt(Math.max(0, 1 - t ** 1.7)); return Math.max((Math.hypot(x / 0.103, (z - c[2]) / 0.117) - k) * 0.09, c[1] - y); }, [-0.13, 1.72, -0.15, 0.13, 1.9, 0.15], nh)); // peaked skull
  nasal.add(P.torus(h([0, 0.036, -0.006]), 1, 0.0115, null, { ...hb, mat: iron, kit: K1 }, [0.104, 0.118]));
  nasal.add(P.box(h([0, -0.004, 0.115]), [0.0115, 0.046, 0.0055], eul(-0.06, 0, 0), 0.004, nh));
  nasal.add(P.fn((x, y, z) => { const c = h([0, 0.03, -0.006]), t = Math.max(0, (y - c[1]) / 0.17), k = Math.sqrt(Math.max(0, 1 - t ** 1.7)); const r = Math.hypot(x / 0.108, (z - c[2]) / 0.122); return Math.max((r - k) * 0.09, Math.min(Math.abs(x), Math.abs(z - c[2])) - 0.011, c[1] - y); }, [-0.13, 1.72, -0.15, 0.13, 1.91, 0.15], { ...hb, mat: iron, kit: K1 })); // bands

  // ---- heater shield. (u, v) = across and up from its middle, face towards +n
  const board = (c, fwd, bone, kit, tilt = 0) => {
    const W = 0.285, Ht = 0.37, cs = Math.cos(tilt), sn = Math.sin(tilt);
    const uv = (x, y, z) => { const a = x - c[0], b = y - c[1]; return [(a * cs + b * sn) * fwd, b * cs - a * sn, (z - c[2]) * fwd]; };
    const edge = (u, v) => { // straight top, sides curving to a point
      const t = Math.max(0, (0.1 - v) / (Ht + 0.1)), w = W * Math.sqrt(Math.max(0, 1 - t ** 2.1));
      return Math.max(Math.abs(u) - w, v - Ht, -v - Ht) * 0.8;
    };
    const face = (u, n) => n + u * u * 0.85; // bowed round the bearer
    const paint = mat(BLUE, { id: `shield${kit}`, r: 0.75, wear: 0.25, dirt: 0.5, mottle: 0.05, paint: (x, y, z, col) => {
      const [u, v, n] = uv(x, y, z);
      if (face(u, n) < 0) return tint(col, 0x6a4a2c, 1); // bare boards behind
      return tint(col, 0x4a3a28, smooth(-0.1, -0.37, v) * 0.45);
    } });
    const chev = mat(CREAM, { id: `chevron${kit}`, r: 0.75, wear: 0.15, dirt: 0.4 });
    const bd = [c[0] - 0.42, c[1] - 0.44, c[2] - 0.16, c[0] + 0.42, c[1] + 0.44, c[2] + 0.16];
    return [
      P.fn((x, y, z) => { const [u, v, n] = uv(x, y, z); return Math.max(Math.abs(face(u, n)) - 0.0115, edge(u, v)); }, bd, { bone, mat: paint, kit }),
      P.fn((x, y, z) => { const [u, v, n] = uv(x, y, z), e = edge(u, v); return Math.max(Math.abs(face(u, n) - 0.001) - 0.0165, e - 0.004, -e - 0.021); }, bd, { bone, mat: iron, kit }),
      P.fn((x, y, z) => { const [u, v, n] = uv(x, y, z); return Math.max(Math.abs(face(u, n) - 0.009) - 0.0085, edge(u, v) + 0.012, (Math.abs(v - 0.06 + Math.abs(u) * 0.75) - 0.062) * 0.8); }, bd, { bone, mat: chev, kit }),
    ];
  };
  const shield = new Part('shield', { smooth: 0, share: 1.2, share1: 1.5 });
  shield.add(board([GL[0], GL[1], GL[2] + 0.07], 1, 'shield_l', K02));
  const slung = new Part('slung', { smooth: 0, share: 0.9, share1: 1.2 });
  slung.add(board([0.02, 1.25, -0.205], -1, 'spine_03', K1, 0.28));
  slung.add(chain([[0.16, 1.5, -0.12], [0.13, 1.55, 0.0], [0.05, 1.42, 0.135], [-0.08, 1.24, 0.137], [-0.16, 1.12, 0.03]], 0.0135, 0.0135, { bone: 'spine_03', mat: leather, kit: K1 }));

  // ---- weapons, standing upright in the fist
  const at = (dx, dy, dz) => add(GR, [dx, dy, dz]), W = { bone: 'weapon_r' };
  const haft = new Part('haft', { smooth: 0, share: 0.7, share1: 1.2, fat1: 0.006 });
  haft.add(P.cap(at(0, -1.12, 0), at(0, 1.1, 0), 0.0225, 0.0205, { ...W, mat: ash }), P.cap(at(0, -1.13, 0), at(0, -1.02, 0), 0.0255, 0.026, { ...W, mat: iron }));
  haft.add(P.cap(at(0, -0.13, 0), at(0, 0.13, 0), 0.0255, 0.0255, { ...W, mat: leather, k: 0.004 }));
  const leaf = new Part('spearhead', { smooth: 0, share: 0.7, share1: 1.6, fat1: 0.006 });
  leaf.add(P.cap(at(0, 0.98, 0), at(0, 1.16, 0), 0.031, 0.024, { ...W, mat: iron, kit: K02 }));
  leaf.add(P.fn((x, y, z) => { const py = y - GR[1] - 1.13, t = Math.min(1, Math.max(0, py / 0.34)), w = 0.066 * (t < 0.28 ? 0.3 + 0.7 * Math.sin((t / 0.28) * Math.PI / 2) : Math.cos(((t - 0.28) / 0.72) * Math.PI / 2) ** 0.8), a = Math.abs(z - GR[2]), b = Math.abs(x - GR[0]);
    return Math.max(a - w, b - 0.016 * (1 - (a / Math.max(w, 0.004)) * 0.75), -py, py - 0.34) * 0.8; }, [GR[0] - 0.03, GR[1] + 1.1, GR[2] - 0.07, GR[0] + 0.03, GR[1] + 1.5, GR[2] + 0.07], { ...W, mat: steel, kit: K02 }));
  const pennon = new Part('pennon', { smooth: 0, share: 0.6, share1: 1.2, fat1: 0.004 });
  pennon.add(P.fn((x, y, z) => { const v = y - GR[1] - 0.86, u = -(z - GR[2]), w = 0.095 * (1 - u / 0.46); return Math.max(Math.abs(x - GR[0] - 0.02 * Math.sin(u * 13)) - 0.0065, Math.abs(v + u * 0.22) - w, -u, u - 0.42) * 0.8; }, [GR[0] - 0.05, GR[1] + 0.6, GR[2] - 0.48, GR[0] + 0.05, GR[1] + 1.0, GR[2] + 0.02], { ...W, mat: mat(BLUE, { id: 'pennon', r: 0.82, paint: (x, y, z, c) => tint(c, CREAM, Math.abs(y - GR[1] - 0.86 - (z - GR[2]) * 0.22) < 0.022 ? 0.9 : 0) }), kit: 0b0100 }));
  const axe = new Part('halberd', { smooth: 0, share: 1.5, share1: 1.8, fat1: 0.006 });
  axe.add(P.cap(at(0, 0.72, 0), at(0, 1.18, 0), 0.031, 0.027, { ...W, mat: iron, kit: K1 }));
  axe.add(P.cap(at(0, 1.15, 0), at(0, 1.55, 0), 0.026, 0.008, { ...W, mat: steel, kit: K1 })); // top spike
  axe.add(P.fn((x, y, z) => { // blade towards +z, its edge bowed, the lower horn long
    const u = (z - GR[2]) / 1.25, v = (y - GR[1] - 0.98) / 1.25, half = 0.055 + 0.105 * smooth(0.02, 0.2, u) + 0.0 * v, lo = half * 1.25;
    const e = Math.max(u - 0.215 + v * v * 1.4, 0.0 - u, v - half, -v - lo);
    return Math.max(e * 1.2, Math.abs(x - GR[0]) - 0.019 + 0.013 * smooth(0.06, 0.21, u)) * 0.8;
  }, [GR[0] - 0.03, GR[1] + 0.68, GR[2] - 0.02, GR[0] + 0.03, GR[1] + 1.24, GR[2] + 0.3], { ...W, mat: steel, kit: K1 }));
  axe.add(chain([at(0, 1.0, -0.01), at(0, 1.0, -0.09), at(0, 0.94, -0.185)], 0.03, 0.009, { ...W, mat: steel, kit: K1 })); // back hook

  return {
    kind: 'militia', height: 1.9, refHeight: 1.9, rig, voxel: 0.0045, creases: 0.6,
    parts: [body, chainm, hem, coat, tails, gear, kettle, nasal, shield, slung, haft, leaf, pennon, axe],
    lod0: 6900, lod1: 720, gradLo: 0.74, gradTop: 0.85,
  };
}
