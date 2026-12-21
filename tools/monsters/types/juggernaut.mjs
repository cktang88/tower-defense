// Juggernaut: a living siege beast, "a walking battering ram". A hunched, hide-covered brute carried head-down:
// a ram skull grown over its face, with curled ridged horns, thrust well in front of the chest (≥ 0.3 of the body
// length); a muscle hump rising far above the hips, armoured by a riveted ridge of overlapping iron plates with
// spikes from the loins to the neck; long, knuckle-dragging arms with iron bracers; pillar legs (≥ 0.18 H thick)
// on split hooves with bevelled greaves.
import { humanoid } from '../rig.mjs';
import { P, Part, mat, arm, hand, leg, foot, chain, add, sub, norm, mul, eul, frameY, DISP, fbm, noise3, smooth, tint, tatter, mx, bez3 } from './_kit.mjs';

/** Bezier through any number of control points (de Casteljau). */
const bezN = (cp, n) => Array.from({ length: n + 1 }, (_, i) => { let q = cp.map((p) => [...p]); const t = i / n; while (q.length > 1) q = q.slice(1).map((p, k) => p.map((v, j) => q[k][j] + (v - q[k][j]) * t)); return q[0]; });

export default function juggernaut() {
  const L = {
    pelvis: [0, 1.46, -0.28], spine01: [0, 1.69, -0.22], spine02: [0, 2.04, -0.08], spine03: [0, 2.34, 0.12],
    neck: [0, 2.32, 0.5], head: [0, 2.16, 0.86],
    clav: [0.16, 2.36, 0.36], shoulder: [0.7, 2.34, 0.32], elbow: [1.36, 2.34, 0.3], wrist: [1.98, 2.34, 0.34],
    hip: [0.38, 1.4, -0.24], knee: [0.44, 0.84, 0.02], ankle: [0.46, 0.2, -0.14], ball: [0.48, 0.05, 0.16],
  };
  const rig = humanoid(L);
  // hide: cool slate grey like rhino or elephant hide, darker bands down the back, lighter belly, warm dust low down
  const hide = mat(0x9fa5aa, {
    r: 0.72, name: 'skin', paint: (x, y, z, c) => {
      const back = smooth(0.1, -0.35, z - 0.35 * (y - 2.04)); // dorsal side
      const bands = smooth(0.55, 0.85, 0.5 + 0.5 * Math.sin(y * 9 + Math.abs(x) * 5 + 2 * fbm(x * 2, y * 2, z * 2, 2)));
      let o = tint(c, 0x585e66, back * (0.3 + 0.55 * bands));
      o = tint(o, 0xb4b6b0, smooth(0.25, 0.65, z - 0.2 * (2.34 - y)) * smooth(2.44, 1.64, y) * 0.5); // belly / chest
      o = tint(o, 0x5e6268, smooth(0.2, 0.7, fbm(x * 4, y * 4, z * 4, 3)) * 0.35);
      return tint(o, 0x4a3a2c, smooth(0.7, 0.0, y) * 0.55); // dusty lower legs
    },
  });
  const bone = mat(0xd8ccb0, { r: 0.6, wear: 0.4, dirt: 1.2, paint: (x, y, z, c) => tint(c, 0x8a7a5e, smooth(0.2, 0.7, fbm(x * 9, y * 9, z * 9, 3)) * 0.6) });
  const horn = mat(0x4a3c30, { r: 0.55, wear: 0.8, paint: (x, y, z, c) => tint(c, 0xb8a680, (0.5 + 0.5 * Math.sin((x * x + y * y) ** 0.5 * 90)) * 0.35) });
  const iron = mat(0x8c9098, { r: 0.4, m: 0.8, wear: 1.4, dirt: 1, paint: (x, y, z, c) => tint(c, 0x6a3a1c, smooth(0.3, 0.7, fbm(x * 7, y * 7, z * 7, 2)) * 0.6) });
  const ironDk = mat(0x3a3c42, { r: 0.45, m: 0.75, wear: 1.2 });
  const brass = mat(0xc0903a, { r: 0.35, m: 0.9, wear: 0.6 });
  const eyeM = mat(0xff5a18, { e: 2.8, r: 0.3 });
  const dark = mat(0x160c0a, { r: 0.85 });
  const mouth = mat(0x4a1a16, { r: 0.6 });
  const leather = mat(0x5a3a22, { r: 0.8, wear: 0.6 });
  const rag = mat(0xa02818, { r: 0.92, rag: true, paint: (x, y, z, c) => tint(c, 0x3a0c06, smooth(0.2, 0.7, fbm(x * 5, y * 8, z * 5, 2))) });
  const chainM = mat(0x6a6e76, { r: 0.45, m: 0.8, wear: 1 });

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

  // ---------------- head: fleshy muzzle under a grown-on ram skull, ridged curled horns, tusked jaw
  const hb = { bone: 'Head' };
  const hc = [0, 2.2, 0.92];
  const h = (p) => add(hc, p);
  body.add(P.ell(h([0, 0, 0]), [0.22, 0.2, 0.22], null, { ...hb, ...fl, k: 0.06 })); // cranium
  body.add(P.cap(h([0, -0.04, 0.08]), h([0, -0.14, 0.42]), 0.17, 0.12, { ...hb, ...fl, k: 0.05 })); // muzzle
  body.pair((s) => P.ell(h([s * 0.08, -0.16, 0.44]), [0.06, 0.05, 0.05], null, { ...hb, ...fl, k: 0.03 })); // nostril pads
  body.pair((s) => P.sphere(h([s * 0.06, -0.15, 0.49]), 0.022, { op: 'sub', ...hb, mat: dark, k: 0.01 }));
  body.add(P.cap(h([0, -0.16, 0.0]), h([0, -0.24, 0.32]), 0.14, 0.08, { ...hb, ...fl, k: 0.04 })); // heavy lower jaw
  body.add(P.ell(h([0, -0.2, 0.3]), [0.09, 0.02, 0.1], null, { op: 'sub', ...hb, mat: mouth, k: 0.01 })); // mouth line
  body.pair((s) => P.cap(h([s * 0.1, -0.2, 0.26]), h([s * 0.15, -0.04, 0.34]), 0.03, 0.008, { ...hb, mat: bone, k: 0.008 })); // tusks
  // skull plate over brow and snout: bone, with eye sockets cut through to glowing eyes
  body.add(P.ell(h([0, 0.06, 0.06]), [0.23, 0.16, 0.22], eul(-0.25, 0, 0), { ...hb, mat: bone, k: 0.02 }));
  body.add(P.box(h([0, -0.02, 0.3]), [0.1, 0.07, 0.16], eul(0.3, 0, 0), 0.05, { ...hb, mat: bone, k: 0.02 }));
  body.add(P.box(h([0, 0.08, 0.2]), [0.025, 0.04, 0.18], eul(0.3, 0, 0), 0.015, { ...hb, mat: bone, k: 0.015 })); // brow keel
  body.pair((s) => P.ell(h([s * 0.1, 0.02, 0.2]), [0.055, 0.045, 0.06], null, { op: 'sub', ...hb, mat: dark, k: 0.012 }));
  body.pair((s) => P.sphere(h([s * 0.1, 0.02, 0.18]), 0.028, { ...hb, mat: eyeM }));
  body.add(P.torus(h([0, -0.2, 0.47]), 1, 0.014, eul(0.3, 0, 0), { ...hb, mat: brass }, [0.05, 0.05])); // nose ring
  // horns: thick roots on the skull, sweeping back, out, down and forward again; ridged, iron-capped tips
  body.pair((s) => {
    const pts = bezN([h([s * 0.15, 0.12, 0.0]), h([s * 0.5, 0.34, -0.22]), h([s * 0.7, -0.06, -0.12]), h([s * 0.56, -0.24, 0.2]), h([s * 0.4, -0.12, 0.36])], 14);
    return [
      chain(pts, 0.11, 0.035, { ...hb, mat: horn, k: 0.03, disp: (x, y, z) => 0.008 * Math.sin((x * 3 + y * 2 + z * 3) * 30), dispAmp: 0.008 }),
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
  const plates = new Part('plates', { smooth: 12, share1: 0.6 });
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
  for (let i = 0; i < N; i++) {
    const { p, n } = surf[i];
    const tg = norm(sub(surf[Math.min(N - 1, i + 1)].p, surf[Math.max(0, i - 1)].p)); // along the spine, loins -> nape
    const up = norm(sub(n, mul(tg, n[1] * tg[1] + n[2] * tg[2])));
    const bn = i < 2 ? 'pelvis' : i < 4 ? 'spine_01' : i < 6 ? 'spine_02' : 'spine_03';
    const mid = 1 - Math.abs(i - 5) / 5; // biggest plates on the hump
    const w = 0.26 + 0.14 * mid, ln = 0.19 + 0.05 * mid;
    // shingled like a pangolin: each plate's tail-ward edge lifts over the next (a carve would bite the neighbours,
    // since a part's carves act on everything added before them)
    const R = frameY(norm(sub(tg, mul(up, 0.3))), [1, 0, 0]);
    const c = add(p, mul(up, 0.025));
    plates.add(P.ell(c, [0.07, ln, w], R, { bone: bn, mat: iron, k: 0.0 })); // plate: y along the spine, z across
    plates.add(P.ell(add(c, mul(up, 0.05)), [0.035, ln * 0.9, 0.04], R, { bone: bn, mat: iron, k: 0.02 })); // raised keel
    plates.add(P.cap(add(c, mul(up, 0.05)), add(add(c, mul(up, 0.2 + 0.16 * mid)), mul(tg, -0.1)), 0.055, 0.01, { bone: bn, mat: ironDk, k: 0.01 })); // spike, raked back
    plates.pair((s) => P.sphere(add(add(c, [s * w * 0.8, 0, 0]), mul(up, 0.03 - 0.06 * (w * 0.8 / w) ** 2)), 0.024, { bone: bn, mat: brass }));
    plates.pair((s) => P.sphere(add(add(c, [s * w * 0.45, 0, 0]), add(mul(up, 0.06), mul(tg, ln * 0.55))), 0.02, { bone: bn, mat: brass }));
  }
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
  // war girth: leather belt with iron rings, chain swag across the belly
  plates.add(P.torus([0, 1.6, -0.2], 1, 0.06, eul(-0.25, 0, 0), { bone: 'pelvis', mat: leather }, [0.54, 0.48]));
  plates.pair((s) => P.torus([s * 0.4, 1.59, 0.18], 1, 0.025, eul(0, s * 0.6, 0), { bone: 'pelvis', mat: iron }, [0.08, 0.08]));
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    plates.add(P.torus([-0.4 + t * 0.8, 1.42 - Math.sin(t * Math.PI) * 0.18, 0.28 + Math.sin(t * Math.PI) * 0.1], 1, 0.022, eul(0, 0, (i % 2) * 1.57 + 0.5), { bone: 'pelvis', mat: chainM }, [0.06, 0.06]));
  }
  const loin = new Part('loin', { smooth: 10, share1: 0.3 });
  loin.add(P.box([0, 1.26, 0.2], [0.26, 0.3, 0.025], eul(-0.15, 0, 0), 0.015, { bone: 'pelvis', mat: rag, disp: DISP.folds(0.012, 14), dispAmp: 0.012 }));
  loin.add(tatter(0.98, 0.12, 9, { bone: 'pelvis' }));
  return {
    kind: 'juggernaut', height: 4.2, rig, voxel: 0.011,
    parts: [body, plates, loin],
    lod0: 9500, lod1: 1300, gradLo: 0.6, gradTop: 0.85,
    anim: { walk: { crouch: 0.04, lean: 0.3 } },
  };
}
