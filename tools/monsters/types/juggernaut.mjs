// Juggernaut: stitched siege abomination. A pale, stitched hulk of grafted flesh driven head-down like a battering
// ram: an iron ram-skull helm with curled horns thrust far in front of the body, a hump rising above the head and
// crested with a ridge of bolted plates, massive pillar legs (~0.2 H thick), iron-banded fists, chains and a red
// war banner on a pole lashed to the back.
import { humanoid } from '../rig.mjs';
import { P, Part, mat, arm, hand, leg, foot, eye, chain, bez, add, eul, DISP, fbm, noise3, smooth, tint, tatter, mx } from './_kit.mjs';

export default function juggernaut() {
  const L = {
    pelvis: [0, 1.28, -0.1], spine01: [0, 1.45, -0.08], spine02: [0, 1.75, 0.0], spine03: [0, 2.05, 0.18],
    neck: [0, 2.12, 0.5], head: [0, 2.12, 0.66],
    clav: [0.14, 2.12, 0.3], shoulder: [0.62, 2.12, 0.2], elbow: [1.22, 2.12, 0.16], wrist: [1.76, 2.12, 0.2],
    hip: [0.32, 1.22, -0.06], knee: [0.38, 0.7, 0.1], ankle: [0.4, 0.17, -0.04], ball: [0.42, 0.04, 0.24],
  };
  const rig = humanoid(L);
  // pale grafted flesh with darker patches, purple stitch seams
  const seam = (x, y, z) => {
    const a = Math.abs(Math.sin(x * 4.1 + z * 2.3) + 0.6 * Math.sin(y * 3.3 - x * 1.7));
    return a < 0.06 ? 1 : 0;
  };
  const flesh = mat(0xc9b39e, {
    r: 0.6, name: 'skin', paint: (x, y, z, c) => {
      let o = tint(c, 0x8a6a62, smooth(0.0, -0.3, z - 0.25 * (y - 1.8)) * 0.5);
      o = tint(o, 0x5c4a48, smooth(0.6, 0.15, y) * 0.6);
      o = tint(o, 0x9a8878, smooth(0.15, 0.6, fbm(x * 3, y * 3, z * 3, 3)) * 0.6); // grafted patches
      o = tint(o, 0x7a8a6a, smooth(0.4, 0.8, fbm(x * 2 + 9, y * 2, z * 2, 2)) * 0.35);
      return tint(o, 0x3a1830, seam(x, y, z) * 0.9);
    },
  });
  const iron = mat(0x6e7278, { r: 0.42, m: 0.75, wear: 1.3, dirt: 0.9, paint: (x, y, z, c) => tint(c, 0x6a3a1c, smooth(0.25, 0.65, fbm(x * 8, y * 8, z * 8, 2)) * 0.7) });
  const ironDk = mat(0x2e3034, { r: 0.5, m: 0.7, wear: 1 });
  const bolt = mat(0xa8aab0, { r: 0.3, m: 0.9 });
  const horn = mat(0x3a3028, { r: 0.55, wear: 0.6, paint: (x, y, z, c) => tint(c, 0xc8b898, smooth(0.0, 0.5, noise3(x * 30, y * 30, z * 30)) * 0.5) });
  const eyeM = mat(0xff4020, { e: 2.6, r: 0.3 });
  const dark = mat(0x140c0c, { r: 0.8 });
  const rag = mat(0xa02818, { r: 0.92, rag: true, paint: (x, y, z, c) => tint(c, 0x3a0c06, smooth(0.2, 0.7, fbm(x * 5, y * 8, z * 5, 2))) });
  const leather = mat(0x4a3020, { r: 0.8, wear: 0.5 });
  const wood = mat(0x5a3d26, { r: 0.85 });
  const chainM = mat(0x55585e, { r: 0.45, m: 0.8, wear: 1 });

  const body = new Part('body', { smooth: 40 });
  body.add(P.ell([0, 1.3, -0.1], [0.42, 0.26, 0.32], null, { bone: 'pelvis', mat: flesh }));
  body.add(P.ell([0, 1.55, 0.08], [0.44, 0.3, 0.36], eul(0.25, 0, 0), { bone: 'spine_01', mat: flesh, k: 0.1 }));
  body.add(P.ell([0, 1.85, 0.12], [0.58, 0.36, 0.44], null, { bone: 'spine_02', mat: flesh, k: 0.12 }));
  body.add(P.ell([0, 2.25, -0.08], [0.5, 0.34, 0.42], eul(0.5, 0, 0), { bone: 'spine_03', mat: flesh, k: 0.14 })); // great hump, above the head
  body.add(P.ell([0, 2.1, 0.22], [0.66, 0.2, 0.32], null, { bone: 'spine_03', mat: flesh, k: 0.1 }));
  body.pair((s) => P.ell([s * 0.33, 2.25, 0.2], [0.3, 0.18, 0.24], eul(0.3, 0, s * -0.5), { bone: 'spine_03', mat: flesh, k: 0.1 })); // traps
  body.pair((s) => P.box([s * 0.26, 2.0, 0.48], [0.22, 0.14, 0.08], eul(-0.5, s * 0.25, 0), 0.08, { bone: 'spine_03', mat: flesh, k: 0.08 })); // chest shelf
  body.add(P.cap([0, 2.1, 0.36], [0, 2.12, 0.56], 0.22, 0.2, { bone: 'neck_01', mat: flesh, k: 0.08 })); // bull neck, thrust forward
  // ---- ram-skull helm projecting far forward (~0.3 of the body length)
  const hb = { bone: 'Head' }, hc = [0, 2.08, 0.78];
  const h = (p) => add(hc, p);
  body.add(P.ell(h([0, 0.04, -0.06]), [0.2, 0.18, 0.2], eul(-0.4, 0, 0), { ...hb, mat: iron, k: 0.03 }));
  body.add(P.cap(h([0, 0.04, 0.0]), h([0, -0.06, 0.34]), 0.17, 0.12, { ...hb, mat: iron, k: 0.04 })); // battering snout
  body.add(P.box(h([0, -0.07, 0.4]), [0.14, 0.11, 0.06], eul(0.2, 0, 0), 0.03, { ...hb, mat: ironDk, k: 0.02 })); // ram face
  body.add(P.box(h([0, 0.12, 0.12]), [0.03, 0.05, 0.25], eul(0.3, 0, 0), 0.01, { ...hb, mat: ironDk, k: 0.015 })); // crest
  body.pair((s) => P.ell(h([s * 0.09, 0.02, 0.2]), [0.04, 0.025, 0.03], null, { op: 'sub', ...hb, mat: dark, k: 0.01 }));
  body.pair((s) => P.sphere(h([s * 0.09, 0.02, 0.19]), 0.02, { ...hb, mat: eyeM }));
  body.pair((s) => chain(bez3w(h([s * 0.16, 0.08, -0.04]), h([s * 0.4, 0.2, -0.2]), h([s * 0.46, -0.16, -0.1]), h([s * 0.3, -0.16, 0.14]), 10), 0.09, 0.03, { ...hb, mat: horn, k: 0.03, disp: (x, y, z) => 0.006 * Math.sin((x + y) * 80), dispAmp: 0.006 })); // curled ram horns
  // ---- arms and legs: thick, iron-banded fists; pillar legs ~0.2 H
  body.pair((s, sd) => arm(s, sd, L, { delt: 0.26, upper: 0.17, fore: 0.19, wrist: 0.13 }, { mat: flesh, k: 0.06, kTorso: 0.14 }));
  body.pair((s, sd) => hand(s, sd, L.wrist, { len: 0.2, palm: 0.13, fing: 0.05, flen: 0.2, grip: 0.95 }, { mat: flesh }));
  body.pair((s, sd) => leg(s, sd, L, { thigh: 0.3, knee: 0.2, calf: 0.24, ankle: 0.16 }, { mat: flesh, k: 0.06, kHip: 0.14 }));
  body.pair((s, sd) => foot(s, sd, L, { heel: 0.15, instep: 0.15, ball: 0.15, toes: 3, toe: 0.06, tl: 0.1, splay: 0.3 }, { mat: flesh }));

  // ---- bolted plates: dorsal crest of overlapping plates up the hump, shoulder slabs, gauntlets, greaves
  const plates = new Part('plates', { smooth: 15 });
  for (let i = 0; i < 6; i++) {
    const t = i / 5, y = 1.6 + t * 0.85, z = -0.38 + t * 0.12 - Math.sin(t * Math.PI) * 0.1;
    const bn = t < 0.3 ? 'spine_01' : t < 0.6 ? 'spine_02' : 'spine_03';
    plates.add(P.box([0, y, z], [0.26 - t * 0.04, 0.12, 0.03], eul(-0.9 + t * 0.6, 0, 0), 0.02, { bone: bn, mat: iron }));
    plates.add(chain([[0, y + 0.06, z - 0.03], [0, y + 0.26, z - 0.16]], 0.05, 0.006, { bone: bn, mat: ironDk, k: 0.01 })); // crest blades
    plates.pair((s) => P.sphere([s * (0.2 - t * 0.03), y, z - 0.03], 0.025, { bone: bn, mat: bolt }));
  }
  plates.pair((s, sd) => P.box(mx([0.62, 2.34, 0.18], s), [0.32, 0.06, 0.3], eul(0, 0, s * -0.35), 0.03, { bone: `clavicle_${sd}`, mat: iron }));
  plates.pair((s, sd) => [0, 1, 2, 3].map((i) => P.sphere(mx([0.42 + i * 0.12, 2.42 - i * 0.042, 0.47], s), 0.03, { bone: `clavicle_${sd}`, mat: bolt })));
  plates.pair((s, sd) => P.cap(mx([1.55, 2.12, 0.2], s), mx([1.78, 2.12, 0.2], s), 0.2, 0.18, { bone: `lowerarm_${sd}`, mat: ironDk }));
  plates.pair((s, sd) => P.torus(mx([1.6, 2.12, 0.2], s), 1, 0.03, eul(0, 0, Math.PI / 2), { bone: `lowerarm_${sd}`, mat: bolt }, [0.2, 0.2]));
  plates.pair((s, sd) => P.box(mx([0.4, 0.42, 0.14], s), [0.2, 0.28, 0.08], eul(-0.05, 0, 0), 0.04, { bone: `calf_${sd}`, mat: iron }));
  plates.pair((s, sd) => P.ell(mx([0.38, 0.72, 0.24], s), [0.15, 0.14, 0.08], null, { bone: `calf_${sd}`, mat: iron }));
  plates.add(P.torus([0, 1.42, 0.0], 1, 0.06, eul(0.15, 0, 0), { bone: 'pelvis', mat: leather }, [0.46, 0.4]));
  // hanging chains across the belly
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    plates.add(P.torus([-0.42 + t * 0.84, 1.62 - Math.sin(t * Math.PI) * 0.22, 0.45 + Math.sin(t * Math.PI) * 0.08], 1, 0.022, eul(0, 0, (i % 2) * 1.57 + 0.5), { bone: 'spine_01', mat: chainM }, [0.06, 0.06]));
  }
  const loin = new Part('loin', { smooth: 10 });
  loin.add(P.box([0, 1.08, 0.32], [0.26, 0.32, 0.02], eul(-0.15, 0, 0), 0.015, { bone: 'pelvis', mat: rag, disp: DISP.folds(0.01, 15), dispAmp: 0.01 }));
  loin.add(tatter(0.78, 0.12, 9, { bone: 'pelvis' }));
  // war banner on a pole lashed to the hump
  const banner = new Part('banner', { smooth: 0, share: 0.5 });
  banner.add(P.cap([0.22, 1.7, -0.5], [0.3, 3.3, -0.7], 0.04, 0.035, { bone: 'spine_03', mat: wood }));
  banner.add(P.fn((x, y, z) => {
    const u = (x - 0.3), v = y - 3.25;
    const wave = 0.04 * Math.sin(v * 6 + u * 4);
    return Math.max(Math.abs(z + 0.72 + wave) - 0.012, -u + 0.0, u - 0.55, v, -v - 0.75 - 0.1 * Math.abs(Math.sin(u * 14)));
  }, [0.28, 2.3, -0.85, 0.88, 3.27, -0.58], { bone: 'spine_03', mat: rag }));
  banner.add(P.cap([0.3, 3.25, -0.72], [0.88, 3.27, -0.72], 0.02, 0.02, { bone: 'spine_03', mat: wood }));
  return {
    kind: 'juggernaut', height: 4.2, rig, voxel: 0.011,
    parts: [body, plates, loin, banner],
    lod0: 9500, lod1: 1300, gradLo: 0.55, gradTop: 0.9,
    anim: { walk: { crouch: 0.07, lean: 0.25 } },
  };
}

function bez3w(a, b, c, d, n) {
  const o = [];
  for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; o.push([0, 1, 2].map((k) => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k])); }
  return o;
}
