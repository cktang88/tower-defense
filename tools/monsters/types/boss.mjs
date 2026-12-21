// Warlord (boss): heroic 7.5-head giant in blackened plate. Long legs (~47 %), narrow armoured waist under a huge
// chest, pauldrons rising above the helm line, horned great-helm with burning eye slits and a crown of flame,
// red war cape, a cleaver longer than his torso with a molten edge. Glow lives only in cracks, eyes and the edge.
import { humanoid } from '../rig.mjs';
import { P, Part, mat, arm, hand, leg, foot, chain, bez, add, eul, frameY, DISP, fbm, noise3, smooth, tint, tatter, mx } from './_kit.mjs';

export default function boss() {
  const L = {
    pelvis: [0, 1.2, -0.02], spine01: [0, 1.32, -0.01], spine02: [0, 1.52, 0.01], spine03: [0, 1.74, 0.03],
    neck: [0, 1.96, 0.07], head: [0, 2.04, 0.09],
    clav: [0.07, 1.94, 0.05], shoulder: [0.38, 1.94, 0.0], elbow: [0.78, 1.94, -0.02], wrist: [1.14, 1.94, 0.0],
    hip: [0.15, 1.16, 0.0], knee: [0.17, 0.64, 0.05], ankle: [0.18, 0.12, -0.03], ball: [0.19, 0.03, 0.15],
  };
  const rig = humanoid(L);
  const skin = mat(0x6e2418, { r: 0.6, name: 'skin', paint: (x, y, z, c) => tint(c, 0x3a2420, smooth(0.2, 0.6, fbm(x * 15, y * 15, z * 15, 2)) * 0.5) });
  // blackened plate with a cold steel sheen on the top planes and rust/soot in the low ones
  const plate = mat(0x2a2c33, {
    r: 0.36, m: 0.6, wear: 1.6, dirt: 0.7, mottle: 0.25, name: 'plate',
    paint: (x, y, z, c) => tint(tint(c, 0x464a54, smooth(0.0, 0.5, noise3(x * 9, y * 9, z * 9)) * 0.6), 0x3a2418, smooth(0.3, 0.7, fbm(x * 20, y * 20, z * 20, 2)) * 0.5),
  });
  const trim = mat(0x8a6a2a, { r: 0.4, m: 0.9, wear: 0.8 }); // tarnished brass trim
  const ember = mat(0xff5a10, { e: 2.4, r: 0.4 });
  const flame = mat(0xffa020, { e: 3, r: 0.4 });
  const horn = mat(0x2a2420, { r: 0.55, paint: (x, y, z, c) => tint(c, 0xc8b898, smooth(2.35, 2.75, y) * 0.85) });
  const leather = mat(0x3a2618, { r: 0.8 });
  const chainM = mat(0x55555c, { r: 0.5, m: 0.8, paint: (x, y, z, c) => tint(c, 0x1c1c1e, Math.abs(Math.sin(x * 160) * Math.sin(y * 160)) * 0.6) });
  const cape = mat(0xb81a14, { r: 0.8, paint: (x, y, z, c) => tint(tint(c, 0x3a0a06, smooth(1.2, 0.3, y) * 0.45), 0x4a0806, smooth(0.25, 0.7, fbm(x * 6, y * 10, z * 6, 2)) * 0.6) });
  const steel = mat(0x9a9ca2, { r: 0.35, m: 0.9 });
  const blademat = mat(0x5a5e66, { r: 0.3, m: 0.8, wear: 2, dirt: 0.5, paint: (x, y, z, c) => tint(c, 0x2a1c18, smooth(0.3, 0.7, fbm(x * 12, y * 12, z * 12, 2)) * 0.5) });

  const body = new Part('body', { smooth: 40 });
  const P_ = { mat: plate };
  // ---- core: chain hauberk under a sculpted breastplate, narrow waist, wide chest
  body.add(P.ell([0, 1.22, -0.01], [0.2, 0.13, 0.15], null, { bone: 'pelvis', mat: chainM }));
  body.add(P.cap([0, 1.26, 0.0], [0, 1.46, 0.02], 0.155, 0.18, { bone: 'spine_01', mat: chainM, k: 0.06 }));
  body.add(P.ell([0, 1.66, 0.0], [0.27, 0.22, 0.17], null, { bone: 'spine_02', ...P_, k: 0.04 })); // core under the plates
  body.pair((s) => P.box([s * 0.13, 1.72, 0.1], [0.15, 0.17, 0.1], eul(-0.12, s * 0.42, s * -0.08), 0.012, { bone: 'spine_03', ...P_, k: 0.006 })); // faceted chest planes meeting in a ridge
  body.pair((s) => P.box([s * 0.11, 1.5, 0.09], [0.12, 0.09, 0.08], eul(0.12, s * 0.35, 0), 0.01, { bone: 'spine_02', ...P_, k: 0.006 })); // lower plackart facets
  body.add(P.box([0, 1.66, 0.22], [0.012, 0.22, 0.04], eul(-0.12, 0, 0), 0.01, { bone: 'spine_02', mat: trim, k: 0.015 })); // keel ridge
  body.add(P.ell([0, 1.9, 0.0], [0.34, 0.11, 0.17], null, { bone: 'spine_03', ...P_, k: 0.05 }));
  // molten cracks in the breastplate (carved, painted with ember)
  for (const [a, b] of [[[-0.12, 1.78, 0.21], [-0.05, 1.62, 0.24]], [[-0.05, 1.62, 0.24], [-0.1, 1.5, 0.2]], [[0.08, 1.74, 0.22], [0.16, 1.58, 0.18]]])
    body.add(P.cap(a, b, 0.009, 0.006, { op: 'sub', bone: 'spine_02', mat: ember, k: 0.004 }));
  body.add(P.cap([0, 1.88, 0.03], [0, 2.02, 0.08], 0.1, 0.09, { bone: 'neck_01', ...P_, k: 0.04 })); // gorget
  body.add(P.torus([0, 1.95, 0.04], 1, 0.035, eul(0.1, 0, 0), { bone: 'neck_01', mat: trim, k: 0.01 }, [0.16, 0.13]));
  // ---- horned great-helm (1/7.5 H), burning slit visor, crown of flame
  const hb = { bone: 'Head' };
  const hc = [0, 2.17, 0.1];
  const h = (p) => add(hc, p);
  body.add(P.ell(h([0, 0.02, 0]), [0.125, 0.155, 0.14], null, { ...hb, ...P_, k: 0.03 }));
  body.add(P.ell(h([0, -0.06, 0.07]), [0.11, 0.09, 0.09], eul(0.2, 0, 0), { ...hb, ...P_, k: 0.03 })); // jaw guard
  body.add(P.box(h([0, 0.0, 0.135]), [0.012, 0.13, 0.03], null, 0.008, { ...hb, mat: trim, k: 0.01 })); // nasal ridge
  body.add(P.box(h([0, 0.015, 0.14]), [0.09, 0.011, 0.06], eul(0, 0, 0), 0.004, { op: 'sub', ...hb, mat: ember, k: 0.006 })); // eye slit
  body.pair((s) => P.box(h([s * 0.035, -0.07, 0.13]), [0.006, 0.04, 0.05], null, 0.003, { op: 'sub', ...hb, mat: ember, k: 0.003 })); // breath slots
  body.pair((s) => chain(bez(h([s * 0.1, 0.07, 0.0]), h([s * 0.3, 0.14, -0.02]), h([s * 0.34, 0.42, 0.06]), 7), 0.055, 0.008, { ...hb, mat: horn, k: 0.02, disp: (x, y, z) => 0.002 * Math.sin(y * 140), dispAmp: 0.002 })); // great horns
  for (let i = 0; i < 7; i++) {
    const a = ((i - 3) / 3) * 1.25, bx = Math.sin(a) * 0.1, bz = Math.cos(a) * 0.1 - 0.02;
    const t = 0.1 + (i === 3 ? 0.06 : i % 2 ? 0.0 : 0.03);
    body.add(chain([h([bx, 0.14, bz]), h([bx * 1.15, 0.2 + t, bz * 1.1])], 0.022, 0.003, { ...hb, mat: trim, k: 0.008 })); // crown spikes
    body.add(chain(bez(h([bx * 1.1, 0.2 + t * 0.5, bz]), h([bx * 1.3, 0.26 + t, bz * 1.2 - 0.03]), h([bx * 1.1, 0.34 + t * 1.3, bz - 0.06]), 3), 0.02, 0.002, { ...hb, mat: flame, k: 0.01 })); // flame licks
  }
  // ---- limbs in plate
  body.pair((s, sd) => arm(s, sd, L, { delt: 0.14, upper: 0.095, fore: 0.1, wrist: 0.07 }, { mat: plate, k: 0.025, kTorso: 0.05 }));
  body.pair((s, sd) => hand(s, sd, L.wrist, { len: 0.13, palm: 0.075, fing: 0.029, flen: 0.145, grip: sd === 'r' ? 0.85 : 0.5 }, { mat: plate }));
  body.pair((s, sd) => leg(s, sd, L, { thigh: 0.15, knee: 0.1, calf: 0.11, ankle: 0.07 }, { mat: plate, k: 0.03, kHip: 0.05 }));
  body.pair((s, sd) => foot(s, sd, L, { heel: 0.065, instep: 0.065, ball: 0.065, toes: 1, toe: 0.06, tl: 0.1, splay: 0 }, { mat: plate }));

  const armour = new Part('armour', { smooth: 15 });
  // tiered pauldrons that rise above the helm line, each with a rank of spikes
  armour.pair((s, sd) => [
    P.ell(mx([0.42, 2.06, 0.0], s), [0.25, 0.16, 0.22], eul(0, 0, s * -0.4), { bone: `clavicle_${sd}`, ...P_, disp: DISP.stone(0.002, 14), dispAmp: 0.003 }),
    P.ell(mx([0.52, 1.93, 0.0], s), [0.2, 0.09, 0.2], eul(0, 0, s * -0.7), { bone: `clavicle_${sd}`, ...P_, k: 0.006 }),
    P.torus(mx([0.42, 2.03, 0.0], s), 1, 0.02, eul(0, 0, s * -0.4), { bone: `clavicle_${sd}`, mat: trim, k: 0.005 }, [0.25, 0.22]),
    ...[[-0.1, 0], [0.0, 0.0], [0.1, 0]].map(([dz], i) => chain([mx([0.36 + i * 0.05, 2.16, dz], s), mx([0.3 + i * 0.06, 2.5 - i * 0.06, dz * 1.4], s)], 0.04, 0.005, { bone: `clavicle_${sd}`, mat: steel, k: 0.012 })),
  ]);
  // gauntlet cuffs, knee cops, greave ridges
  armour.pair((s, sd) => P.box(mx([1.0, 1.94, 0.0], s), [0.13, 0.085, 0.085], eul(0.785, 0, 0), 0.012, { bone: `lowerarm_${sd}`, ...P_ })); // square-section vambrace
  armour.pair((s, sd) => P.torus(mx([0.97, 1.94, 0.0], s), 1, 0.016, eul(0, 0, Math.PI / 2), { bone: `lowerarm_${sd}`, mat: trim }, [0.1, 0.1]));
  armour.pair((s, sd) => P.ell(mx([0.17, 0.65, 0.1], s), [0.09, 0.09, 0.06], null, { bone: `calf_${sd}`, ...P_, k: 0.01 }));
  armour.pair((s, sd) => chain([mx([0.17, 0.65, 0.15], s), mx([0.17, 0.72, 0.22], s)], 0.03, 0.004, { bone: `calf_${sd}`, mat: steel, k: 0.008 }));
  armour.pair((s, sd) => P.box(mx([0.18, 0.38, 0.1], s), [0.015, 0.2, 0.025], null, 0.01, { bone: `calf_${sd}`, mat: trim, k: 0.01 }));
  // plate over the limbs: rerebraces, couters with spikes, cuisses, flared greaves, sabatons, waist lames
  armour.pair((s, sd) => P.cap(mx([0.5, 1.94, 0.0], s), mx([0.72, 1.94, -0.01], s), 0.108, 0.096, { bone: `upperarm_${sd}`, ...P_ }));
  armour.pair((s, sd) => P.torus(mx([0.71, 1.94, -0.01], s), 1, 0.014, eul(0, 0, Math.PI / 2), { bone: `upperarm_${sd}`, mat: trim }, [0.1, 0.1]));
  armour.pair((s, sd) => P.ell(mx([0.78, 1.94, -0.05], s), [0.08, 0.085, 0.075], null, { bone: `lowerarm_${sd}`, ...P_ }));
  armour.pair((s, sd) => chain([mx([0.78, 1.94, -0.1], s), mx([0.8, 1.94, -0.22], s)], 0.03, 0.004, { bone: `lowerarm_${sd}`, mat: steel, k: 0.008 }));
  armour.pair((s, sd) => P.ell(mx([0.16, 0.92, 0.05], s), [0.17, 0.26, 0.15], eul(0.05, 0, 0), { bone: `thigh_${sd}`, ...P_ }));
  armour.pair((s, sd) => P.box(mx([0.178, 0.36, 0.02], s), [0.1, 0.22, 0.09], eul(0.08, s * 0.785, 0), 0.015, { bone: `calf_${sd}`, ...P_ })); // diamond-section greave
  armour.pair((s, sd) => P.box(mx([0.178, 0.36, 0.13], s), [0.02, 0.2, 0.03], eul(0.08, 0, 0), 0.006, { bone: `calf_${sd}`, ...P_ })); // greave ridge
  armour.pair((s, sd) => P.box(mx([0.19, 0.05, 0.07], s), [0.08, 0.05, 0.13], eul(-0.15, 0, 0), 0.03, { bone: `foot_${sd}`, ...P_ }));
  for (const [y, w] of [[1.34, 0.17], [1.41, 0.19]]) armour.add(P.box([0, y, 0.12], [w, 0.04, 0.05], eul(-0.1, 0, 0), 0.01, { bone: 'spine_01', ...P_ })); // abdomen lames
  // belt with a skull-faced buckle and tassets (fauld plates) over the hips
  armour.add(P.torus([0, 1.3, 0.0], 1, 0.035, null, { bone: 'pelvis', mat: leather }, [0.21, 0.17]));
  armour.add(P.ell([0, 1.3, 0.18], [0.08, 0.07, 0.04], null, { bone: 'pelvis', mat: trim }));
  armour.pair((s) => P.sphere([s * 0.028, 1.31, 0.215], 0.014, { op: 'sub', bone: 'pelvis', mat: ember, k: 0.004 }));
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
    const zz = -0.2 - 0.07 * (1.95 - y) - 0.02 * Math.sin(x * 14 + y * 3); // drapes back and out as it falls
    const half = 0.3 + (1.95 - y) * 0.07;
    const slab = Math.abs(z - zz) - 0.014;
    const side = Math.abs(x) - half;
    const top = y - 1.96;
    const hem = 0.42 + 0.07 * noise3(x * 12, 0, 1.3) + 0.04 * Math.abs(Math.sin(x * 22)) - y;
    return Math.max(slab, side, top, hem);
  }, [-0.7, 0.3, -0.5, 0.7, 2.0, -0.12], { bone: 'spine_03', mat: cape }));
  capeP.add(P.fn((x, y, z) => Math.max(Math.hypot(x, (z + 0.13) * 1.6) - 0.3, Math.abs(y - 1.97) - 0.03), [-0.33, 1.93, -0.35, 0.33, 2.01, 0.05], { bone: 'spine_03', mat: cape, k: 0.02 })); // collar over the shoulders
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
    const th = Math.abs(py) - (0.006 + 0.022 * Math.min(1, Math.max(0, toEdge / 0.09))); // bevel
    return Math.max(body_, tip, th);
  }, [G[0] - 0.4, G[1] - 0.03, G[2] + 0.18, G[0] + 0.4, G[1] + 0.03, G[2] + 1.4], { bone: 'hand_r', mat: blademat }));
  // molten edge on the cutting side (-X = down when the blade is raised overhead; reads as the bright rim)
  blade.add(P.fn((x, y, z) => {
    const px = x - G[0], py = y - G[1], pz = z - G[2];
    const u = pz - 0.2, w0 = 0.07 + u * 0.12;
    return Math.max(Math.abs(px - (w0 * 0.25 + w0) + 0.012) - 0.014, -u + 0.05, u - 1.12, Math.abs(py) - 0.016);
  }, [G[0] - 0.1, G[1] - 0.03, G[2] + 0.2, G[0] + 0.4, G[1] + 0.03, G[2] + 1.4], { bone: 'hand_r', mat: ember, k: 0.004 }));
  blade.add(chain([add(G, [-0.12, 0, 0.9]), add(G, [-0.26, 0, 1.02])], 0.035, 0.004, { bone: 'hand_r', mat: steel, k: 0.01 }));
  return {
    kind: 'boss', height: 2.5, rig, voxel: 0.006,
    parts: [body, armour, fauld, capeP, blade],
    lod0: 14000, lod1: 2200, gradLo: 0.55, gradTop: 0.9,
    anim: { walk: { crouch: 0.1, lean: 0.06 } },
  };
}
