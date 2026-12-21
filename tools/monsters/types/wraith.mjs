// Wraith (1.8 m): hooded, legless spectre. A deep cowl with cold eye-lights under a crown of ice shards, a
// narrow tattered robe that thins into long trailing strips (weighted to the legs, which the float bake trails
// behind: the comet tail), and long skeletal arms reaching out of ragged sleeves with hooked claws.
import { humanoid } from '../rig.mjs';
import { P, Part, mat, hand, chain, bez, add, eul, DISP, fbm, noise3, smooth, tint, mx, lerp3 } from './_kit.mjs';

export default function wraith() {
  const L = {
    pelvis: [0, 1.0, -0.02], spine01: [0, 1.1, -0.02], spine02: [0, 1.25, 0.0], spine03: [0, 1.4, 0.03],
    neck: [0, 1.52, 0.08], head: [0, 1.58, 0.11],
    clav: [0.04, 1.49, 0.05], shoulder: [0.17, 1.48, 0.02], elbow: [0.47, 1.48, 0.0], wrist: [0.76, 1.48, 0.02],
    hip: [0.08, 0.96, 0.0], knee: [0.09, 0.58, 0.02], ankle: [0.09, 0.22, 0.0], ball: [0.09, 0.16, 0.08],
  };
  const rig = humanoid(L);
  const robe = mat(0x2c3a4a, {
    r: 0.9, name: 'robe', paint: (x, y, z, c) => tint(tint(c, 0x6e8aa4, smooth(1.0, 1.55, y) * 0.55), 0x101820, smooth(0.25, 0.7, fbm(x * 8, y * 14, z * 8, 2)) * 0.5),
  });
  const dark = mat(0x05080c, { r: 1 });
  const eyeM = mat(0x8af0ff, { e: 3, r: 0.3 });
  const ice = mat(0xbfefff, { e: 1.4, r: 0.2 });
  const boneM = mat(0xb8c4c8, { r: 0.55, wear: 0.5, dirt: 0.8 });
  const claw = mat(0x20262c, { r: 0.4 });
  const chainM = mat(0x5a6470, { r: 0.45, m: 0.7, wear: 0.8 });

  const body = new Part('body', { smooth: 30 });
  // narrow robed torso, cowl over the shoulders
  body.add(P.ell([0, 1.3, 0.0], [0.17, 0.22, 0.13], null, { bone: 'spine_02', mat: robe, k: 0.04, disp: DISP.folds(0.008, 25), dispAmp: 0.008 }));
  body.add(P.ell([0, 1.47, 0.0], [0.26, 0.09, 0.15], null, { bone: 'spine_03', mat: robe, k: 0.05 }));
  body.add(P.cap([0, 1.06, -0.01], [0, 1.22, 0.0], 0.12, 0.15, { bone: 'spine_01', mat: robe, k: 0.05, disp: DISP.folds(0.008, 22), dispAmp: 0.008 }));
  // hood: shell with a deep dark opening, peak pulled forward
  const hb = { bone: 'Head' }, hc = [0, 1.62, 0.12];
  const h = (p) => add(hc, p);
  body.add(P.ell(h([0, 0.0, -0.02]), [0.13, 0.15, 0.15], eul(-0.25, 0, 0), { ...hb, mat: robe, k: 0.04 }));
  body.add(chain(bez(h([0, 0.12, 0.02]), h([0, 0.13, 0.12]), h([0, 0.06, 0.18]), 3), 0.05, 0.015, { ...hb, mat: robe, k: 0.03 })); // peak
  body.add(P.ell(h([0, -0.03, 0.12]), [0.085, 0.11, 0.09], eul(-0.15, 0, 0), { op: 'sub', ...hb, mat: dark, k: 0.02 })); // the void
  body.add(P.ell(h([0, -0.04, 0.04]), [0.07, 0.09, 0.05], null, { ...hb, mat: dark, k: 0.01 })); // dark face plane at the back of the void
  body.pair((s) => P.ell(h([s * 0.032, -0.02, 0.09]), [0.016, 0.009, 0.006], eul(0, 0, s * -0.25), { ...hb, mat: eyeM })); // cold eyes
  // ice-shard crown around the hood
  for (let i = 0; i < 9; i++) {
    const a = (i / 8 - 0.5) * 2.6, r = 0.14;
    const base = h([Math.sin(a) * r, 0.1 - Math.abs(Math.sin(a)) * 0.03, Math.cos(a) * r * 0.9 - 0.03]);
    const ht = (i === 4 ? 0.2 : i % 2 ? 0.1 : 0.15) * (1 - Math.abs(i / 8 - 0.5) * 0.5);
    body.add(chain([base, add(base, [Math.sin(a) * 0.04, ht, Math.cos(a) * 0.02])], 0.022, 0.002, { ...hb, mat: ice, k: 0.006 }));
  }
  // chain clasp across the chest
  for (let i = 0; i <= 6; i++) body.add(P.torus([-0.12 + i * 0.04, 1.42 - Math.sin(i / 6 * Math.PI) * 0.05, 0.15], 1, 0.007, eul(0, 0, (i % 2) * 1.57 + 0.3), { bone: 'spine_03', mat: chainM }, [0.016, 0.016]));
  // skeletal arms in ragged sleeves; hooked claws
  body.pair((s, sd) => {
    const S = mx(L.shoulder, s), E = mx(L.elbow, s), W = mx(L.wrist, s);
    const ua = `upperarm_${sd}`, la = `lowerarm_${sd}`;
    return [
      P.cap(S, lerp3(S, E, 0.95), 0.075, 0.085, { bone: ua, mat: robe, k: 0.03, disp: DISP.folds(0.006, 30), dispAmp: 0.006 }), // sleeve
      P.cap(E, lerp3(E, W, 0.35), 0.1, 0.07, { bone: la, mat: robe, k: 0.02 }), // flared cuff
      P.cap(lerp3(E, W, 0.25), W, 0.016, 0.014, { bone: la, mat: boneM, k: 0.006 }),
      P.cap(add(lerp3(E, W, 0.25), [0, -0.014, 0.012]), add(W, [0, -0.01, 0.01]), 0.011, 0.01, { bone: la, mat: boneM, k: 0.005 }),
    ];
  });
  body.pair((s, sd) => hand(s, sd, L.wrist, { len: 0.07, palm: 0.035, fing: 0.0085, flen: 0.13, n: 4, grip: 0.35, claw: 0.05 }, { mat: boneM, claw }));
  // ---- the robe falls from the waist and tears into strips trailing to ~0.2 H; strips ride the leg bones
  const skirt = new Part('skirt', { smooth: 30, floor: false });
  skirt.pair((s, sd) => {
    const out = [];
    for (let j = 0; j < 4; j++) {
      const a = (j / 3) * Math.PI * 0.9 + 0.12, x0 = s * Math.sin(a) * 0.14, z0 = Math.cos(a) * 0.12;
      const len = 0.55 + ((j * 37 + (s > 0 ? 11 : 0)) % 7) * 0.05;
      const pts = bez([x0, 1.05, z0], [x0 * 1.25, 0.78, z0 * 1.2], [x0 * 1.1 + 0.02 * s, 1.05 - len - 0.25, z0 * 0.9 - 0.05], 6);
      const bones = [`thigh_${sd}`, `thigh_${sd}`, `thigh_${sd}`, `calf_${sd}`, `calf_${sd}`, `calf_${sd}`];
      for (let i = 0; i < pts.length - 1; i++) out.push(P.cap(pts[i], pts[i + 1], 0.075 - i * 0.011, 0.068 - i * 0.011, { bone: bones[i], mat: robe, k: 0.035, disp: DISP.folds(0.006, 30), dispAmp: 0.006 }));
    }
    return out;
  });
  skirt.add(P.cap([0, 0.92, 0.0], [0, 1.08, 0.0], 0.15, 0.13, { bone: 'pelvis', mat: robe, k: 0.05 }));
  return {
    kind: 'wraith', height: 1.8, rig, voxel: 0.0045,
    parts: [body, skirt],
    lod0: 4800, lod1: 600, gradLo: 0.5, gradTop: 0.9,
    anim: { float: { legs: 0.45, knee: 0.15, reach: 1.25 } },
  };
}
