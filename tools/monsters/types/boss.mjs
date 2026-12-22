// Warlord (boss): heroic 7.5-head giant in blackened gunmetal plate: a sculpted cuirass with a medial ridge and a
// tapered waist, faceted (octagonal) plate over every limb segment, no muscle forms under the plate. Long legs (~47 %), narrow armoured waist under a huge
// chest, pauldrons rising above the helm line, horned great-helm with burning eye slits and a crown of flame,
// red war cape, a cleaver longer than his torso with a molten edge. Glow lives only in cracks, eyes and the edge.
import { humanoid } from '../rig.mjs';
import { P, Part, mat, hand, foot, chain, bez, add, sub, mul, dot, norm, len, eul, frameY, DISP, fbm, noise3, smooth, tint, tatter, mx, roll, shag, ellRoots, bez3, scaled } from './_kit.mjs';

/** Faceted plate tube: octagonal cross-section tapering from radius ra at a to rb at b (flat-faced, sharp edges). */
export function oct(a, b, ra, rb, o) {
  const d = sub(b, a), L = len(d), u = norm(d);
  const R = frameY(u, Math.abs(u[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1]); // columns: x, y (= u), z
  const ex = [R[0], R[3], R[6]], ez = [R[2], R[5], R[8]];
  const m = Math.max(ra, rb) + 0.02;
  const lo = [0, 1, 2].map((k) => Math.min(a[k], b[k]) - m), hi = [0, 1, 2].map((k) => Math.max(a[k], b[k]) + m);
  return P.fn((x, y, z) => {
    const q = [x - a[0], y - a[1], z - a[2]];
    const t = dot(q, u), px = dot(q, ex), pz = dot(q, ez);
    const r = ra + (rb - ra) * Math.max(0, Math.min(1, t / L));
    const ax = Math.abs(px), az = Math.abs(pz);
    const sec = Math.max(ax, az, (ax + az) * 0.7071) - r;
    return Math.max(sec, -t, t - L);
  }, [...lo, ...hi], o);
}

export default function boss(opt = {}) {
  const L = {
    pelvis: [0, 1.2, -0.02], spine01: [0, 1.32, -0.01], spine02: [0, 1.52, 0.01], spine03: [0, 1.74, 0.03],
    neck: [0, 1.96, 0.07], head: [0, 2.04, 0.09],
    clav: [0.07, 1.94, 0.05], shoulder: [0.38, 1.94, 0.0], elbow: [0.78, 1.94, -0.02], wrist: [1.14, 1.94, 0.0],
    hip: [0.15, 1.16, 0.0], knee: [0.17, 0.64, 0.05], ankle: [0.18, 0.12, -0.03], ball: [0.19, 0.03, 0.15],
  };
  const rig = humanoid(L);
  const skin = mat(0x6e2418, { id: 'skin', r: 0.6, name: 'skin', paint: (x, y, z, c) => tint(c, 0x3a2420, smooth(0.2, 0.6, fbm(x * 15, y * 15, z * 15, 2)) * 0.5) });
  // blackened plate with a cold steel sheen on the top planes and rust/soot in the low ones
  const plate = mat(0x40352a, { id: 'plate',
    r: 0.38, m: 0.4, wear: 1.8, dirt: 0.7, mottle: 0.25, name: 'plate',
    paint: (x, y, z, c) => tint(tint(c, 0x464a54, smooth(0.0, 0.5, noise3(x * 9, y * 9, z * 9)) * 0.6), 0x3a2418, smooth(0.3, 0.7, fbm(x * 20, y * 20, z * 20, 2)) * 0.22),
  });
  const trim = mat(0x8a6a2a, { id: 'trim', r: 0.4, m: 0.9, wear: 0.8 }); // tarnished brass trim
  const ember = mat(0xff5a10, { id: 'ember', e: 2.4, r: 0.4 });
  const flame = mat(0xffa020, { id: 'flame', e: 3, r: 0.4 });
  const horn = mat(0x2a2420, { id: 'horn', r: 0.55, paint: (x, y, z, c) => tint(c, 0xc8b898, smooth(2.35, 2.75, y) * 0.85) });
  const leather = mat(0x3a2618, { id: 'leather', r: 0.8 });
  const chainM = mat(0x55555c, { id: 'chainM', r: 0.5, m: 0.8, paint: (x, y, z, c) => tint(c, 0x1c1c1e, Math.abs(Math.sin(x * 160) * Math.sin(y * 160)) * 0.6) });
  const cape = mat(0xc8221a, { id: 'cape', r: 0.8, mottle: 0.06, dirt: 0.3, paint: (x, y, z, c) => tint(tint(c, 0x3a0a06, smooth(1.2, 0.3, y) * 0.3), 0x4a0806, smooth(0.3, 0.7, fbm(x * 6, y * 10, z * 6, 2)) * 0.35) });
  const voidM = mat(0x0a0505, { id: 'dark', r: 0.9 });
  const eyeM = mat(0xff6a14, { id: 'eyeM', e: 3, r: 0.4 });
  const mane = mat(0x2c2320, { id: 'fur', r: 0.8, paint: (x, y, z, c) => tint(c, 0x5a4636, smooth(0.1, 0.6, noise3(x * 14, y * 14, z * 14)) * 0.5) });
  const steel = mat(0x807868, { id: 'steel', r: 0.35, m: 0.9 });
  const blademat = mat(opt.hero ? 0x4c463e : 0x262220, { id: 'blademat', r: 0.4, m: 0.8, wear: opt.hero ? 2 : 0.3, dirt: 0.5, paint: (x, y, z, c) => tint(c, 0x2a1c18, smooth(0.3, 0.7, fbm(x * 12, y * 12, z * 12, 2)) * 0.5) });

  const body = new Part('body', { smooth: 40 });
  const P_ = { mat: plate };
  const flames = new Part('flames', { smooth: 0, tris: 3400 });
  // ---- core: mail at the waist and hips; the cuirass is its own part (its ridge cuts must not touch the body)
  body.add(P.ell([0, 1.22, -0.01], [0.19, 0.12, 0.14], null, { bone: 'pelvis', mat: chainM }));
  body.add(P.cap([0, 1.24, 0.0], [0, 1.5, 0.01], 0.14, 0.16, { bone: 'spine_01', mat: chainM, k: 0.05 }));
  body.add(P.ell([0, 1.7, -0.02], [0.26, 0.2, 0.15], null, { bone: 'spine_02', ...P_, k: 0.04 })); // back plate mass
  body.add(P.ell([0, 1.9, -0.01], [0.32, 0.1, 0.16], null, { bone: 'spine_03', ...P_, k: 0.05 }));
  body.add(P.cap([0, 1.88, 0.03], [0, 2.02, 0.08], 0.1, 0.09, { bone: 'neck_01', ...P_, k: 0.04 })); // gorget
  body.add(P.torus([0, 1.95, 0.04], 1, 0.035, eul(0.1, 0, 0), { bone: 'neck_01', mat: trim, k: 0.01 }, [0.16, 0.13]));
  // ---- horned great-helm (1/7.5 H), burning slit visor, crown of flame
  const hb = { bone: 'Head' };
  const hc = [0, 2.17, 0.1];
  const h = (p) => add(hc, p);
  if (!opt.hero) {
    body.add(P.ell(h([0, 0.02, 0]), [0.125, 0.155, 0.14], null, { ...hb, ...P_, k: 0.03 }));
    body.add(P.ell(h([0, -0.06, 0.07]), [0.11, 0.09, 0.09], eul(0.2, 0, 0), { ...hb, ...P_, k: 0.03 })); // jaw guard
    body.add(P.box(h([0, 0.0, 0.135]), [0.012, 0.13, 0.03], null, 0.008, { ...hb, mat: trim, k: 0.01 })); // nasal ridge
    body.add(P.box(h([0, 0.015, 0.14]), [0.09, 0.011, 0.06], eul(0, 0, 0), 0.004, { op: 'sub', ...hb, mat: ember, k: 0.006 })); // eye slit
    body.pair((s) => P.box(h([s * 0.035, -0.07, 0.13]), [0.006, 0.04, 0.05], null, 0.003, { op: 'sub', ...hb, mat: ember, k: 0.003 })); // breath slots
  } else {
    // the helm up close: a snarling iron face. Angled brow over two deep slits with burning eyes set far back, cheek
    // plates drawn to points, a fanged grille with fire behind it, and a jaw guard that juts past the nose
    const pl = { ...hb, ...P_ };
    body.add(P.ell(h([0, 0.035, -0.005]), [0.12, 0.142, 0.14], null, { ...pl, k: 0.03 }));
    body.add(P.ell(h([0, -0.055, 0.085]), [0.082, 0.085, 0.085], eul(0.15, 0, 0), { ...pl, k: 0.02 })); // muzzle
    body.pair((s) => P.ell(h([s * 0.05, 0.006, 0.15]), [0.046, 0.0155, 0.085], eul(0, 0, s * 0.3), { op: 'sub', ...hb, mat: voidM, k: 0.006 })); // eye slits
    body.pair((s) => P.ell(h([s * 0.05, 0.005, 0.098]), [0.0205, 0.0145, 0.016], eul(0, 0, s * 0.3), { ...hb, mat: eyeM })); // eyes, deep inside
    body.pair((s) => roll([h([s * 0.002, 0.012, 0.172]), h([s * 0.062, 0.034, 0.166]), h([s * 0.122, 0.088, 0.06])], 0.024, 0.015, { ...P_, k: 0.022 })); // brow: a V over the eyes
    body.pair((s) => P.ell(h([s * 0.088, -0.04, 0.075]), [0.036, 0.07, 0.072], eul(0.1, s * 0.45, s * 0.12), { ...pl, k: 0.005 })); // cheek plates
    body.pair((s) => P.cap(h([s * 0.088, -0.085, 0.11]), h([s * 0.052, -0.175, 0.168]), 0.024, 0.006, { ...pl, k: 0.01 })); // drawn to points beside the jaw
    body.pair((s) => roll([h([s * 0.104, 0.015, 0.105]), h([s * 0.112, -0.05, 0.125]), h([s * 0.055, -0.172, 0.172])], 0.0055, 0.004, { mat: trim, k: 0.002 })); // gold edge
    for (let i = -2; i <= 2; i++) body.add(P.box(h([i * 0.0205, -0.078 + Math.abs(i) * 0.006, 0.165]), [0.0055, 0.026, 0.055], null, 0.003, { op: 'sub', ...hb, mat: voidM, k: 0.003 })); // grille
    body.add(P.ell(h([0, -0.08, 0.098]), [0.05, 0.03, 0.022], null, { ...hb, mat: ember })); // fire behind it
    for (let i = -2; i <= 3; i++) body.add(P.cap(h([(i - 0.5) * 0.0205, -0.05, 0.166 - Math.abs(i - 0.5) * 0.006]), h([(i - 0.5) * 0.0205, -0.079, 0.185 - Math.abs(i - 0.5) * 0.008]), 0.0082, 0.0015, { ...hb, mat: steel, k: 0.002 })); // upper fangs
    body.add(roll([h([-0.078, -0.118, 0.085]), h([0, -0.142, 0.235]), h([0.078, -0.118, 0.085])], 0.02, 0.02, { ...P_, k: 0.01 })); // jaw guard
    body.add(P.ell(h([0, -0.15, 0.12]), [0.05, 0.03, 0.05], null, { ...pl, k: 0.015 }));
    body.pair((s) => chain(bez(h([s * 0.043, -0.125, 0.148]), h([s * 0.052, -0.095, 0.182]), h([s * 0.056, -0.052, 0.172]), 4), 0.0125, 0.002, { ...hb, mat: horn, k: 0.003 })); // tusks
    body.add(chain(bez(h([0, -0.035, 0.172]), h([0, 0.1, 0.2]), h([0, 0.165, 0.02]), 10), 0.0105, 0.0085, { ...hb, mat: trim, k: 0.003 })); // crest from the nose over the skull
    body.pair((s) => [0.25, 0.5, 0.75, 0.95].map((t) => P.sphere(h([s * (0.016 + 0.108 * t), 0.036 + 0.062 * t * t, 0.171 - 0.075 * t * t]), 0.0055, { ...hb, mat: steel }))); // rivets on the brow
  }
  body.pair((s) => chain(bez(h([s * 0.1, 0.06, -0.01]), h([s * 0.42, 0.1, -0.06]), h([s * 0.46, 0.58, 0.08]), 9), 0.08, 0.01, { ...hb, mat: horn, k: 0.02, disp: (x, y, z) => 0.002 * Math.sin(y * 140), dispAmp: 0.002 })); // great horns
  if (!opt.hero) for (let i = 0; i < 7; i++) {
    const a = ((i - 3) / 3) * 1.25, bx = Math.sin(a) * 0.1, bz = Math.cos(a) * 0.1 - 0.02;
    const t = 0.1 + (i === 3 ? 0.06 : i % 2 ? 0.0 : 0.03);
    body.add(chain([h([bx, 0.14, bz]), h([bx * 1.15, 0.2 + t, bz * 1.1])], 0.022, 0.003, { ...hb, mat: trim, k: 0.008 })); // crown spikes
    body.add(chain(bez(h([bx * 1.1, 0.2 + t * 0.5, bz]), h([bx * 1.3, 0.26 + t, bz * 1.2 - 0.03]), h([bx * 1.1, 0.34 + t * 1.3, bz - 0.06]), 3), 0.02, 0.002, { ...hb, mat: flame, k: 0.01 })); // flame licks
  }
  else { // a crown of iron tines, with fire licking up between them in thin curling tongues
    const cr = (a, r, y) => h([Math.sin(a) * r, y, Math.cos(a) * r - 0.012]);
    body.add(chain(Array.from({ length: 15 }, (_, i) => cr(((i - 7) / 7) * 1.75, 0.119, 0.092)), 0.0125, 0.0125, { ...hb, mat: trim, k: 0.004 }));
    for (let i = 0; i < 9; i++) {
      const a = ((i - 4) / 4) * 1.6, t = i === 4 ? 0.13 : i % 2 ? 0.075 : 0.1;
      body.add(chain(bez(cr(a, 0.118, 0.095), cr(a, 0.138, 0.13 + t * 0.4), cr(a, 0.126, 0.12 + t), 4), 0.0135, 0.0022, { ...hb, mat: steel, k: 0.004 }));
    }
    for (let i = 0; i < 15; i++) {
      const j1 = noise3(i * 1.9, 0.4, 2.2), j2 = noise3(i * 2.7, 5.1, 0.3), a = ((i - 7) / 7) * 1.6 + 0.12 * j1, L = 0.12 + 0.16 * Math.max(-0.4, j1 + j2) + 0.08 * Math.cos(a);
      flames.add(chain(bez3(cr(a, 0.103, 0.1), cr(a + 0.14 * j2, 0.115, 0.12 + L * 0.35), cr(a - 0.2 * j2, 0.085 + 0.03 * j1, 0.12 + L * 0.7), cr(a + 0.16 * j1, 0.085, 0.12 + L * 1.05), 6), 0.0125, 0.0014, { ...hb, mat: flame, k: 0 }));
    }
  }
  // ---- limbs in plate
  // slim under-layers (mail and padding): the plate shells below give the limbs their shape
  body.pair((s, sd) => [
    P.cap(mx(L.shoulder, s), mx(L.elbow, s), 0.105, 0.075, { bone: `upperarm_${sd}`, mat: skin, k: 0.03, disp: DISP.hide(0.004, 16), dispAmp: 0.005 }), // bare demon hide
    P.cap(mx(L.elbow, s), mx(L.wrist, s), 0.062, 0.05, { bone: `lowerarm_${sd}`, mat: chainM, k: 0.02 }),
    P.cap(mx(L.hip, s), mx(L.knee, s), 0.125, 0.085, { bone: `thigh_${sd}`, mat: skin, k: 0.04, disp: DISP.hide(0.004, 16), dispAmp: 0.005 }), // bare hide above the cuisse
    P.cap(mx(L.knee, s), mx(L.ankle, s), 0.072, 0.055, { bone: `calf_${sd}`, mat: chainM, k: 0.02 }),
  ]);
  body.pair((s, sd) => hand(s, sd, L.wrist, { len: 0.15, palm: 0.088, fing: 0.035, flen: 0.17, grip: sd === 'r' ? 0.85 : 0.5 }, { mat: plate }));
  body.pair((s, sd) => foot(s, sd, L, { heel: 0.065, instep: 0.065, ball: 0.065, toes: 1, toe: 0.06, tl: 0.1, splay: 0 }, { mat: plate }));

  const armour = new Part('armour', { smooth: 15, share1: 1.3 }); // a bigger crowd-LOD share: the faceted plate shattered at LOD1
  // tiered pauldrons that rise above the helm line, each with a rank of spikes
  armour.pair((s, sd) => [
    // curved overlapping lames: four arched plate shells stepping down and out over the shoulder, each a slice of a
    // cylinder round the arm axis (rounded like forged steel, not flat cardboard), lower lames tucked under
    ...[0, 1, 2, 3].map((i) => {
      const th = 0.36 + i * 0.2, dir = [s * Math.cos(th), -Math.sin(th), 0], up = [s * Math.sin(th), Math.cos(th), 0];
      const C = [s * (0.38 + i * 0.075), 1.99 - i * 0.065, -0.01], R = 0.25 - i * 0.025, Ln = 0.17 - i * 0.015, t = 0.022;
      return P.fn((x, y, z) => {
        const q = [x - C[0], y - C[1], z - C[2]];
        const u = q[0] * dir[0] + q[1] * dir[1], a = q[0] * up[0] + q[1] * up[1];
        const r = Math.hypot(a, q[2]);
        return Math.max(Math.abs(r - R) - t, Math.abs(u) - Ln / 2, -(a + R * 0.3));
      }, [C[0] - R - 0.1, C[1] - R - 0.1, C[2] - R - 0.05, C[0] + R + 0.1, C[1] + R + 0.1, C[2] + R + 0.05], { bone: `clavicle_${sd}`, ...P_ });
    }),
    ...(opt.hero ? [] : [0, 1, 2, 3]).map((i) => { // brass edge on each lame's lower rim
      const th = 0.36 + i * 0.2, dir = [s * Math.cos(th), -Math.sin(th), 0], up = [s * Math.sin(th), Math.cos(th), 0];
      const C = [s * (0.38 + i * 0.075), 1.99 - i * 0.065, -0.01], R = 0.25 - i * 0.025, Ln = 0.17 - i * 0.015;
      return P.fn((x, y, z) => {
        const q = [x - C[0], y - C[1], z - C[2]];
        const u = q[0] * dir[0] + q[1] * dir[1], a = q[0] * up[0] + q[1] * up[1];
        return Math.max(Math.abs(Math.hypot(a, q[2]) - R - 0.006) - 0.02, Math.abs(u - Ln / 2 + 0.012) - 0.012, -(a + R * 0.3));
      }, [C[0] - R - 0.1, C[1] - R - 0.1, C[2] - R - 0.05, C[0] + R + 0.1, C[1] + R + 0.1, C[2] + R + 0.05], { bone: `clavicle_${sd}`, mat: trim });
    }),
    ...[[-0.1, 0], [0.0, 0.0], [0.1, 0]].map(([dz], i) => chain([mx([0.36 + i * 0.05, 2.16, dz], s), mx([0.3 + i * 0.06, 2.5 - i * 0.06, dz * 1.4], s)], 0.04, 0.005, { bone: `clavicle_${sd}`, mat: steel, k: 0.012 })),
  ]);
  const rims = new Part('rims', { smooth: 10, tris: 4200, dens: 0.9 });
  if (opt.hero) rims.pair((s, sd) => [0, 1, 2, 3].map((i) => { // rolled gold band standing proud of each lame's lower rim
    const th = 0.36 + i * 0.2, dir = [s * Math.cos(th), -Math.sin(th), 0], up = [s * Math.sin(th), Math.cos(th), 0];
    const C = [s * (0.38 + i * 0.075), 1.99 - i * 0.065, -0.01], R = 0.25 - i * 0.025, Ln = 0.17 - i * 0.015;
    return P.fn((x, y, z) => {
      const q = [x - C[0], y - C[1], z - C[2]], u = q[0] * dir[0] + q[1] * dir[1], a = q[0] * up[0] + q[1] * up[1];
      const dr = Math.abs(Math.hypot(a, q[2]) - R) - 0.022, du = Math.abs(u - Ln / 2 + 0.008) - 0.009;
      return Math.max(Math.hypot(Math.max(dr, 0), Math.max(du, 0)) + Math.min(Math.max(dr, du), 0) - 0.009, -(a + R * 0.28));
    }, [C[0] - R - 0.1, C[1] - R - 0.1, C[2] - R - 0.05, C[0] + R + 0.1, C[1] + R + 0.1, C[2] + R + 0.05], { bone: `clavicle_${sd}`, mat: trim });
  }));
  // faceted plate: rerebrace, couter with a spike, vambrace flaring into the gauntlet cuff, cuisse, knee cop, greave
  armour.pair((s, sd) => {
    const S = mx(L.shoulder, s), E = mx(L.elbow, s), W = mx(L.wrist, s), Hh = mx(L.hip, s), K = mx(L.knee, s), A = mx(L.ankle, s);
    const at = (p, q, t) => add(p, mul(sub(q, p), t));
    return [
      oct(at(S, E, 0.58), at(S, E, 0.92), 0.098, 0.09, { bone: `upperarm_${sd}`, ...P_ }),
      oct(at(S, E, 0.9), at(S, E, 0.97), 0.1, 0.1, { bone: `upperarm_${sd}`, mat: trim }), // banded edge
      P.ell(add(E, [0, 0, -0.04]), [0.085, 0.09, 0.08], null, { bone: `lowerarm_${sd}`, ...P_ }), // couter
      chain([add(E, [0, 0, -0.09]), add(E, [s * 0.02, 0, -0.22])], 0.03, 0.004, { bone: `lowerarm_${sd}`, mat: steel, k: 0.008 }),
      oct(at(E, W, 0.12), at(E, W, 0.78), 0.082, 0.078, { bone: `lowerarm_${sd}`, ...P_ }),
      oct(at(E, W, 0.76), at(E, W, 1.0), 0.088, 0.112, { bone: `lowerarm_${sd}`, ...P_ }), // flared cuff
      oct(at(E, W, 0.74), at(E, W, 0.8), 0.094, 0.094, { bone: `lowerarm_${sd}`, mat: trim }),
      oct(at(Hh, K, 0.4), at(Hh, K, 0.86), 0.125, 0.105, { bone: `thigh_${sd}`, ...P_ }), // cuisse (lower thigh: hide shows above)
      oct(at(Hh, K, 0.84), at(Hh, K, 0.9), 0.112, 0.112, { bone: `thigh_${sd}`, mat: trim }),
      P.ell(add(K, [0, 0.01, 0.05]), [0.1, 0.095, 0.075], null, { bone: `calf_${sd}`, ...P_ }), // knee cop
      chain([add(K, [0, 0.01, 0.11]), add(K, [0, 0.08, 0.2])], 0.03, 0.004, { bone: `calf_${sd}`, mat: steel, k: 0.008 }),
      oct(at(K, A, 0.12), at(K, A, 0.88), 0.098, 0.082, { bone: `calf_${sd}`, ...P_ }), // greave
      oct(at(K, A, 0.86), at(K, A, 0.95), 0.092, 0.1, { bone: `calf_${sd}`, ...P_ }), // flared foot of the greave
    ];
  });
  armour.pair((s, sd) => P.box(mx([0.19, 0.05, 0.07], s), [0.085, 0.05, 0.14], eul(-0.15, 0, 0), 0.025, { bone: `foot_${sd}`, ...P_ })); // sabatons
  armour.pair((s, sd) => P.box(mx([0.19, 0.09, 0.15], s), [0.07, 0.02, 0.05], eul(-0.35, 0, 0), 0.01, { bone: `foot_${sd}`, ...P_ })); // toe lame
  // belt with a skull-faced buckle and tassets (fauld plates) over the hips
  armour.add(P.torus([0, 1.3, 0.0], 1, 0.035, null, { bone: 'pelvis', mat: leather }, [0.21, 0.17]));
  armour.add(P.ell([0, 1.3, 0.18], [0.08, 0.07, 0.04], null, { bone: 'pelvis', mat: trim }));
  armour.pair((s) => P.sphere([s * 0.028, 1.31, 0.215], 0.014, { op: 'sub', bone: 'pelvis', mat: ember, k: 0.004 }));
  // cuirass: barrel narrowing to a wasp waist, a medial ridge down the front, flared at the chest, waist lames
  const cuirass = new Part('cuirass', { smooth: 10, share: 1.4 });
  const cz = (y) => { const t = Math.max(0, Math.min(1, (y - 1.36) / 0.52)); return { t, ex: 0.17 + 0.17 * Math.sin(t * Math.PI * 0.62), ez: 0.15 + 0.06 * t, zc: 0.03 + 0.02 * t }; };
  cuirass.add(P.fn((x, y, z) => {
    const { ex, ez, zc } = cz(y);
    let d = (Math.hypot(x / ex, (z - zc) / ez) - 1) * Math.min(ex, ez);
    d = Math.max(d, Math.abs(x) * 0.62 + (z - zc) * 0.78 - ez * 0.8); // two planes meeting in a ridge at the front
    d = Math.max(d, Math.abs(x) * 0.9 + (z - zc) * 0.44 - ex * 0.86); // flanks bevelled back
    return Math.max(d, Math.abs(y - 1.65) - 0.28);
  }, [-0.4, 1.34, -0.2, 0.4, 1.96, 0.3], { bone: 'spine_02', ...P_ }));
  cuirass.add(P.fn((x, y, z) => { // raised ridge line in brass
    const { ez, zc } = cz(y);
    return Math.max(Math.abs(x) - 0.012, z - (zc + ez * 0.8 / 0.78 + 0.012), -(z - zc - ez * 0.6), Math.abs(y - 1.66) - 0.24);
  }, [-0.03, 1.4, 0.0, 0.03, 1.92, 0.3], { bone: 'spine_02', mat: trim }));
  for (const [y, w, zf] of [[1.33, 0.2, 0.17], [1.27, 0.21, 0.17], [1.21, 0.22, 0.165]]) // waist lames
    cuirass.add(P.fn((x, yy, z) => Math.max((Math.hypot(x / w, (z - 0.02) / zf) - 1) * 0.16, Math.abs(yy - y) - 0.032), [-w - 0.02, y - 0.04, -0.2, w + 0.02, y + 0.04, 0.22], { bone: y > 1.3 ? 'spine_01' : 'pelvis', ...P_ }));
  // (no carved molten cracks: on the few vertices of the flat plate their ember colour bled over the whole chest)
  // anatomical cuirass: hammered pectoral and abdominal planes raised from the shell (sculpted, not a studded panel)
  cuirass.pair((s) => P.box([s * 0.105, 1.77, 0.15], [0.1, 0.075, 0.05], eul(-0.15, s * 0.35, s * 0.1), 0.04, { bone: 'spine_02', ...P_, k: 0.035 })); // pectorals
  for (const [y, w] of [[1.6, 0.06], [1.51, 0.055], [1.43, 0.05]]) cuirass.pair((s) => P.box([s * 0.06, y, 0.165 - (1.6 - y) * 0.12], [w, 0.035, 0.03], eul(-0.1, s * 0.3, 0), 0.02, { bone: 'spine_02', ...P_, k: 0.02 })); // abdominal plates
  cuirass.pair((s) => P.sphere([s * 0.3, 1.86, 0.1], 0.016, { bone: 'spine_02', mat: trim })); // two strap rivets only
  if (opt.hero) { // the breastplate up close: gold hems on the neck and pectorals, a horned skull for his crest, rivets
    const on = (x, y, lift = 0) => { let z = 0.42; while (z > 0 && cuirass.dist(x, y, z) > 0) z -= 0.002; return [x, y, z + lift]; };
    const lay = (pts, r, o = {}) => chain(pts.map(([x, y]) => on(x, y, r * 0.35)), r, r, { bone: 'spine_02', mat: trim, k: 0.002, ...o });
    const arc = (a, b, c, n = 10) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, u = 1 - t; return [u * u * a[0] + 2 * u * t * b[0] + t * t * c[0], u * u * a[1] + 2 * u * t * b[1] + t * t * c[1]]; });
    const add_ = [];
    for (const s of [1, -1]) {
      add_.push(lay(arc([0, 1.845], [s * 0.1, 1.85], [s * 0.225, 1.9]), 0.0105)); // neck hem
      add_.push(lay(arc([s * 0.045, 1.655], [s * 0.16, 1.655], [s * 0.235, 1.77]), 0.009)); // under the pectoral
      add_.push(lay(arc([s * 0.235, 1.77], [s * 0.25, 1.84], [s * 0.225, 1.9], 6), 0.009));
      for (let i = 0; i < 6; i++) { const q = arc([s * 0.06, 1.675], [s * 0.155, 1.675], [s * 0.218, 1.775], 5)[i]; add_.push(P.sphere(on(q[0], q[1], 0.002), 0.0075, { bone: 'spine_02', mat: steel })); }
      // crest: horns sweeping out and up from the skull, cheekbone, fang
      add_.push(chain(arc([s * 0.026, 1.79], [s * 0.115, 1.765], [s * 0.125, 1.865], 8).map(([x, y]) => on(x, y, 0.008)), 0.0165, 0.003, { bone: 'spine_02', mat: trim, k: 0.004 }));
      add_.push(P.cap(on(s * 0.03, 1.752, 0.008), on(s * 0.012, 1.688, 0.008), 0.0125, 0.007, { bone: 'spine_02', mat: trim, k: 0.006 }));
    }
    const sk = on(0, 1.765, 0.006);
    add_.push(P.ell(sk, [0.042, 0.04, 0.026], null, { bone: 'spine_02', mat: trim, k: 0.006 }));
    for (const s of [1, -1]) add_.push(P.ell(add(sk, [s * 0.0165, -0.006, 0.02]), [0.0115, 0.008, 0.02], eul(0, 0, s * 0.35), { op: 'sub', bone: 'spine_02', mat: ember, k: 0.002 }));
    for (let i = -1; i <= 1; i++) add_.push(P.cap(on(i * 0.0115, 1.722, 0.014), on(i * 0.0125, 1.694, 0.012), 0.0062, 0.0015, { bone: 'spine_02', mat: steel, k: 0.001 }));
    cuirass.add(add_);
  }
  const embers = new Part('embers', { smooth: 0, share: 0.45, share1: 0.3 });
  if (!opt.hero) embers.pair((s, sd) => { // molten veins in the bare upper-arm hide
    const S = mx(L.shoulder, s), E = mx(L.elbow, s);
    const at = (t, o) => add(add(S, mul(sub(E, S), t)), o);
    const Hh = mx(L.hip, s), K = mx(L.knee, s), tk = (t, o) => add(add(Hh, mul(sub(K, Hh), t)), o);
    return [chain([at(0.12, [0, 0.1, 0.04]), at(0.32, [0, 0.07, 0.085]), at(0.55, [0, 0.03, 0.09])], 0.016, 0.009, { bone: `upperarm_${sd}`, mat: ember }),
      chain([at(0.22, [0, -0.03, 0.105]), at(0.45, [0, -0.07, 0.07])], 0.014, 0.008, { bone: `upperarm_${sd}`, mat: ember }),
      chain([tk(0.08, [s * 0.04, 0, 0.115]), tk(0.22, [s * 0.01, 0, 0.125]), tk(0.38, [s * 0.05, 0, 0.11])], 0.016, 0.01, { bone: `thigh_${sd}`, mat: ember })];
  });
  for (const y of [1.3, 1.24]) embers.add(P.fn((x, yy, z) => Math.max((Math.hypot(x / 0.205, (z - 0.02) / 0.168) - 1) * 0.16, Math.abs(yy - y) - 0.006), [-0.23, y - 0.01, -0.2, 0.23, y + 0.01, 0.21], { bone: 'pelvis', mat: ember }));
  const fauld = new Part('fauld', { smooth: 10 });
  fauld.pair((s) => [
    P.box([s * 0.15, 1.12, 0.07], [0.12, 0.14, 0.015], eul(-0.15, s * 0.5, s * -0.12), 0.01, { bone: 'pelvis', ...P_ }),
    P.box([s * 0.17, 1.02, 0.05], [0.12, 0.1, 0.015], eul(-0.2, s * 0.6, s * -0.15), 0.01, { bone: 'pelvis', ...P_ }),
  ]);
  fauld.pair((s) => P.box([s * 0.08, 1.06, 0.15], [0.07, 0.13, 0.012], eul(-0.2, s * 0.15, 0), 0.008, { bone: 'pelvis', ...P_ }));
  fauld.add(P.box([0, 1.07, -0.15], [0.17, 0.13, 0.012], eul(0.22, 0, 0), 0.008, { bone: 'pelvis', ...P_ }));
  fauld.add(P.box([0, 1.0, 0.17], [0.09, 0.22, 0.012], eul(-0.06, 0, 0), 0.008, { bone: 'pelvis', mat: cape, disp: DISP.folds(0.004, 40), dispAmp: 0.004 })); // tabard flap
  fauld.add(tatter(0.78, 0.05, 30, { bone: 'pelvis' }));
  // ---- war cape from the shoulders to the calves
  const capeP = new Part('cape', { smooth: 10 });
  capeP.add(P.fn((x, y, z) => {
    const zz = -0.2 - 0.07 * (1.95 - y) - (0.012 + 0.035 * smooth(1.9, 0.9, y)) * Math.sin(x * 16 + Math.sin(y * 2) * 1.5); // drapes back, deep vertical folds opening toward the hem
    const half = 0.3 + (1.95 - y) * 0.07;
    const slab = (Math.abs(z - zz) - 0.014) * 0.7; // (fold slope: keep the field conservative)
    const side = Math.abs(x) - half;
    const top = y - 1.96;
    const hem = 0.42 + 0.07 * noise3(x * 12, 0, 1.3) + 0.04 * Math.abs(Math.sin(x * 22)) - y;
    return Math.max(slab, side, top, hem);
  }, [-0.7, 0.3, -0.5, 0.7, 2.0, -0.12], { bone: 'spine_03', mat: cape }));
  let locks = [];
  if (opt.hero) { // the cape hangs from a mantle of dark fur, pinned with two bosses
    const mc = [0, 1.955, -0.085], mr = [0.3, 0.085, 0.17];
    capeP.add(P.ell(mc, mr, null, { bone: 'spine_03', mat: mane, k: 0.02 }));
    locks = shag(ellRoots(mc, mr, null, 5, 52, 0.12, { lo: -0.35, keep: (p) => p[2] < 0.03 }), 0.021, { bone: 'spine_03', mat: mane });
    capeP.pair((s) => P.ell([s * 0.19, 1.95, 0.05], [0.034, 0.034, 0.018], null, { bone: 'spine_03', mat: trim }));
  } else capeP.add(P.fn((x, y, z) => Math.max(Math.hypot(x, (z + 0.13) * 1.6) - 0.3, Math.abs(y - 1.97) - 0.03), [-0.33, 1.93, -0.35, 0.33, 2.01, 0.05], { bone: 'spine_03', mat: cape, k: 0.02 })); // collar over the shoulders
  // ---- cleaver longer than the torso: heavy chopper with a molten edge and a hooked back spike
  const G = [-(L.wrist[0] + 0.11), L.wrist[1] - 0.025, L.wrist[2]];
  const blade = new Part('cleaver', { smooth: 0, share: 0.6, pose: { pivot: G, rot: [0, -0.3, 0] } });
  blade.add(P.cap(add(G, [0, 0, -0.22]), add(G, [0, 0, 0.18]), 0.03, 0.028, { bone: 'hand_r', mat: leather }));
  blade.add(P.sphere(add(G, [0, 0, -0.25]), 0.045, { bone: 'hand_r', mat: trim }));
  blade.add(P.box(add(G, [0, 0, 0.2]), [0.09, 0.03, 0.03], null, 0.01, { bone: 'hand_r', mat: trim })); // guard
  blade.add(P.fn((x, y, z) => {
    const px = x - G[0], py = y - G[1], pz = z - G[2];
    const u = pz - 0.2; // along the blade
    const w0 = 0.07 + u * 0.12; // widening toward the tip
    const body_ = Math.max(Math.abs(px - w0 * 0.25) - w0, -u, u - 1.15);
    const tip = (pz - 1.35) + (px + 0.07) * 0.9; // chisel tip angled back
    const toEdge = (w0 * 1.25) - px; // distance from the cutting edge (+X side)
    const th = Math.abs(py) - (0.004 + 0.03 * Math.min(1, Math.max(0, toEdge / 0.15))); // bevel
    return Math.max(body_, tip, th);
  }, [G[0] - 0.4, G[1] - 0.03, G[2] + 0.18, G[0] + 0.4, G[1] + 0.03, G[2] + 1.4], { bone: 'hand_r', mat: blademat }));
  // molten edge on the cutting side (-X = down when the blade is raised overhead; reads as the bright rim)
  blade.add(P.fn((x, y, z) => {
    const px = x - G[0], py = y - G[1], pz = z - G[2];
    const u = pz - 0.2, w0 = 0.07 + u * 0.12;
    return Math.max(Math.abs(px - (w0 * 0.25 + w0) + 0.012) - 0.014, -u + 0.05, u - 1.12, Math.abs(py) - 0.016);
  }, [G[0] - 0.1, G[1] - 0.03, G[2] + 0.2, G[0] + 0.4, G[1] + 0.03, G[2] + 1.4], { bone: 'hand_r', mat: ember, k: 0.004 }));
  blade.add(chain([add(G, [-0.12, 0, 0.9]), add(G, [-0.26, 0, 1.02])], 0.035, 0.004, { bone: 'hand_r', mat: steel, k: 0.01 }));
  // the head and all it carries, 10 % larger about the neck: it was lost between the shoulders
  const parts = opt.hero ? [body, cuirass, embers, armour, fauld, capeP, blade, flames, rims] : [body, cuirass, embers, armour, fauld, capeP, blade];
  for (const p of parts) p.prims = p.prims.map((q) => (q.bone === 'Head' ? scaled(q, [0, 2.02, 0.08], 1.1) : q));
  return {
    refHeight: 2.7534, // the body's scale stays: only the head grew
    kind: 'boss', height: 2.5, rig, voxel: 0.006,
    parts, locks,
    hero: { pupil: 'none', wrinkle: 0, size: 1280, tris: 20000, flame: [2.27, 2.62], cracks: true, fires: [[0, 2.097, 0.205, 0.05]] }, // close-up maps (hero-paint.mjs)
    lod0: 14000, lod1: 2600, gradLo: 0.55, gradTop: 0.9,
    anim: { walk: { crouch: 0.02, lean: 0.06, wide: 0.08, bobMin: 1.5, strideK: 0.95 } }, // tall straight-legged stride (no sitting crouch)
  };
}
