// Burrower: Nerubian spider-crab. Low armoured cephalothorax and a swollen segmented abdomen (body ~2x its
// height), six three-segment legs splayed high at the knee, two mantis scythes longer than the body raised in
// front, crushing mandibles and a ring of glowing eyes. Chitin plates ridged and spiked, pale at the edges.
// Rig: the humanoid chain laid out as an insect. The middle legs are the thigh/calf/foot chains; the front and
// rear legs ride the opposite side's leg bones (a tripod gait); the scythes are the arms (forearm forward, blade
// sculpted toward the body so it stands up when the arm hangs).
import { humanoid } from '../rig.mjs';
import { P, Part, mat, chain, bez, add, eul, DISP, fbm, noise3, smooth, tint, mx, lerp3 } from './_kit.mjs';

export default function burrower() {
  const L = {
    pelvis: [0, 0.5, -0.15], spine01: [0, 0.52, -0.02], spine02: [0, 0.55, 0.12], spine03: [0, 0.58, 0.26],
    neck: [0, 0.58, 0.42], head: [0, 0.58, 0.5],
    clav: [0.08, 0.62, 0.36], shoulder: [0.2, 0.66, 0.38], elbow: [0.42, 0.7, 0.42], wrist: [0.44, 0.74, 0.72],
    hip: [0.16, 0.5, 0.05], knee: [0.44, 0.78, 0.06], ankle: [0.66, 0.03, 0.08], ball: [0.69, 0.0, 0.1],
  };
  // six real legs (hip and knee each), driven by the bake as an alternating tripod (config key `hexapod`)
  const LEG = {
    f: { hip: [0.17, 0.55, 0.32], knee: [0.42, 0.8, 0.5], ankle: [0.58, 0.18, 0.68], tip: [0.6, 0.0, 0.72], on: 'pelvis' },
    m: { hip: L.hip, knee: L.knee, ankle: lerp3(L.knee, L.ankle, 0.82), tip: L.ball, on: 'pelvis' },
    r: { hip: [0.16, 0.5, -0.2], knee: [0.42, 0.76, -0.36], ankle: [0.58, 0.16, -0.55], tip: [0.6, 0.0, -0.6], on: 'pelvis' },
  };
  L.extra = ['f', 'm', 'r'].flatMap((k) => [['l', 1], ['r', -1]].flatMap(([sd, s]) => [{ name: `leg_${k}_${sd}`, parent: LEG[k].on, pos: mx(LEG[k].hip, s) }, { name: `shin_${k}_${sd}`, parent: `leg_${k}_${sd}`, pos: mx(LEG[k].knee, s) }]));
  const rig = humanoid(L);
  // rust-brown shell like a desert scorpion: near-black below and in the seams, red clouds on the plates, dust on the crowns (a blue shell turned lilac under the blue sky)
  const chitin = mat(0x7a5230, { id: 'chitin',
    r: 0.3, m: 0.15, wear: 2.4, dirt: 1.8, mottle: 0.2, name: 'chitin', // bright edge sheen on the plate rims, dark seams between
    paint: (x, y, z, c) => {
      const ax = Math.abs(x), n = fbm(x * 9, y * 9, z * 9, 3), top = smooth(0.6, 0.74, y) * smooth(0.36, 0.2, ax);
      let o = tint(c, 0x1c1612, smooth(0.62, 0.36, y) * 0.8);
      o = tint(o, 0x8e3a1c, smooth(0.0, 0.4, n) * 0.6 * smooth(0.45, 0.65, y)); // red-brown clouds over the plates
      o = tint(o, 0xc89c50, top * smooth(-0.1, 0.35, fbm(x * 16 + 3, y * 16, z * 16, 2)) * 0.75); // dust caked on the crown
      o = tint(o, 0x14100e, smooth(0.6, 0.95, Math.abs(Math.sin(z * 26))) * 0.6 * smooth(0.5, 0.62, y) * smooth(0.36, 0.28, ax)); // seams between the segments
      return tint(o, 0xb88c54, smooth(0.36, 0.44, ax) * smooth(0.6, 0.8, y) * 0.5); // the raised knees catch the light
    },
  });
  const belly = mat(0xb06038, { id: 'belly', r: 0.6, paint: (x, y, z, c) => tint(c, 0x5a2a1a, smooth(0.2, 0.6, fbm(x * 20, y * 20, z * 20, 2)) * 0.5) });
  const bladeM = mat(0xd8d0c0, { id: 'bladeM', r: 0.35, wear: 1, dirt: 0.6, paint: (x, y, z, c) => tint(c, 0x6a5a4a, smooth(0.6, 0.9, y) * 0.0 + smooth(0.2, 0.6, fbm(x * 30, y * 30, z * 30, 2)) * 0.3) });
  const eyeM = mat(0x6affd8, { id: 'eyeM', e: 2.6, r: 0.2 });
  const dark = mat(0x140c14, { id: 'dark', r: 0.7 });
  const rag = mat(0x9c2a18, { id: 'rag', r: 0.92, rag: true });

  const body = new Part('body', { smooth: 25 });
  // cephalothorax and head
  body.add(P.ell([0, 0.6, 0.27], [0.27, 0.15, 0.3], null, { bone: 'spine_03', mat: chitin }));
  body.add(P.ell([0, 0.52, 0.27], [0.22, 0.09, 0.26], null, { bone: 'spine_03', mat: belly, k: 0.03 }));
  body.add(P.ell([0, 0.6, 0.56], [0.16, 0.1, 0.13], null, { bone: 'Head', mat: chitin, k: 0.04 }));
  for (let i = 0; i < 3; i++) body.add(P.box([0, 0.73 - i * 0.005, 0.12 + i * 0.13], [0.02, 0.025, 0.06], eul(0.2, 0, 0), 0.01, { bone: 'spine_03', mat: chitin, k: 0.015 })); // dorsal ridge
  for (let i = 0; i < 3; i++) body.pair((s) => P.ell([s * 0.17, 0.7 - i * 0.02, 0.4 - i * 0.13], [0.14, 0.05, 0.1], eul(0.1, 0, s * -0.5), { bone: 'spine_03', mat: chitin, k: 0.01 })); // overlapping carapace plates
  // ring of eyes across the brow
  for (let i = 0; i < 8; i++) {
    const a = (i / 7 - 0.5) * 2.2;
    body.add(P.sphere([Math.sin(a) * 0.12, 0.66 + (i % 2) * 0.025, 0.56 + Math.cos(a) * 0.1], i === 3 || i === 4 ? 0.024 : 0.016, { bone: 'Head', mat: eyeM }));
  }
  // mandibles: curved hooks closing in front of the mouth
  body.pair((s) => chain(bez([s * 0.07, 0.55, 0.64], [s * 0.12, 0.52, 0.76], [s * 0.03, 0.5, 0.84], 5), 0.03, 0.006, { bone: 'Head', mat: bladeM, k: 0.012 }));
  body.add(P.ell([0, 0.53, 0.66], [0.06, 0.035, 0.03], null, { op: 'sub', bone: 'Head', mat: dark, k: 0.01 }));
  // segmented abdomen: overlapping ridged bands, spines along the top
  for (let i = 0; i < 5; i++) {
    const t = i / 4, z = -0.0 - t * 0.6, r = 0.3 - Math.abs(t - 0.35) * 0.22;
    body.add(P.ell([0, 0.55 + Math.sin(t * Math.PI) * 0.05, z], [r, r * 0.75, 0.13], null, { bone: 'pelvis', mat: chitin, k: 0.03 }));
    body.add(chain([[0, 0.55 + Math.sin(t * Math.PI) * 0.05 + r * 0.7, z], [0, 0.6 + Math.sin(t * Math.PI) * 0.05 + r * 0.75 + 0.06, z - 0.05]], 0.03, 0.004, { bone: 'pelvis', mat: bladeM, k: 0.01 }));
  }
  body.add(P.ell([0, 0.46, -0.3], [0.2, 0.12, 0.35], null, { bone: 'pelvis', mat: belly, k: 0.04 }));
  body.add(P.box([0, 0.62, -0.05], [0.12, 0.1, 0.01], eul(0.3, 0, 0), 0.006, { bone: 'pelvis', mat: rag, disp: DISP.folds(0.004, 40), dispAmp: 0.004 })); // team rag tied on

  // ---- six legs (three segments each: femur up to a high knee, tibia down, tarsus claw)
  const legs = new Part('legs', { smooth: 6, share1: 1.7, fat1: 0.014 });
  const legGeo = (root, knee, ankle, tip, bones) => {
    const mid = lerp3(knee, ankle, 0.5);
    return [
      P.sphere(root, 0.055, { bone: bones[0], mat: chitin, k: 0.02 }), // coxa
      P.cap(root, knee, 0.058, 0.03, { bone: bones[0], mat: chitin, k: 0.012 }), // femur, tapering
      P.torus(knee, 1, 0.012, null, { bone: bones[1], mat: dark }, [0.028, 0.028]), // dark joint membrane
      P.sphere(knee, 0.033, { bone: bones[1], mat: chitin, k: 0.006 }),
      chain([knee, add(knee, [0, 0.09, -0.01])], 0.018, 0.002, { bone: bones[1], mat: bladeM }), // knee spur
      P.cap(knee, mid, 0.034, 0.02, { bone: bones[1], mat: chitin, k: 0.006 }), // tibia
      P.sphere(mid, 0.028, { bone: bones[1], mat: chitin, k: 0.004 }), // knuckle
      P.torus(mid, 1, 0.009, null, { bone: bones[1], mat: dark }, [0.022, 0.022]),
      P.sphere(ankle, 0.019, { bone: bones[2], mat: chitin, k: 0.003 }), // tarsal knuckle
      P.cap(mid, ankle, 0.022, 0.011, { bone: bones[1], mat: chitin, k: 0.004 }), // metatarsus
      P.cap(ankle, tip, 0.014, 0.003, { bone: bones[2], mat: bladeM, k: 0.004 }), // tarsal claw
    ];
  };
  legs.pair((s, sd) => ['f', 'm', 'r'].flatMap((k) => legGeo(mx(LEG[k].hip, s), mx(LEG[k].knee, s), mx(LEG[k].ankle, s), mx(LEG[k].tip, s), [`leg_${k}_${sd}`, `shin_${k}_${sd}`, `shin_${k}_${sd}`])));
  // ---- scythes on the arms: coxa + femur out to the elbow, forearm forward, long curved blade
  const scythes = new Part('scythes', { smooth: 10, share: 0.8 });
  scythes.pair((s, sd) => {
    const S = mx(L.shoulder, s), E = mx(L.elbow, s), W = mx(L.wrist, s);
    const ua = `upperarm_${sd}`, la = `lowerarm_${sd}`, hb = `hand_${sd}`;
    const out = [
      P.cap(S, E, 0.06, 0.05, { bone: ua, mat: chitin, k: 0.02 }),
      P.sphere(E, 0.05, { bone: la, mat: chitin, k: 0.015 }),
      P.cap(E, W, 0.05, 0.04, { bone: la, mat: chitin, k: 0.015 }),
      ...[0.3, 0.55, 0.8].map((t) => chain([lerp3(E, W, t), add(lerp3(E, W, t), [-s * 0.06, 0.02, 0])], 0.014, 0.003, { bone: la, mat: bladeM })), // inner spines
    ];
    // blade: a flat crescent from the wrist, curving up when the arm hangs and leaning far out from the body: raised like open sickles either side of the face
    out.push(P.fn((x, y, z) => {
      const qx = (x - W[0]) * -s, qy = y - W[1], pz = z - W[2] + 0.27, px = qx * 0.45 + qy * 0.893, py = qy * 0.45 - qx * 0.893;
      const R = 0.38, cx = 0.0, cz = R * 0.55;
      const r = Math.hypot(px - cx, pz - cz * 0 + 0) ; // distance in the blade plane (x-z)
      const ring = Math.abs(Math.hypot(px - 0.0, pz - 0.0 + 0) - 0) ;
      const arc = Math.hypot(px - R * 0.5, pz + 0.05) - R; // outer edge
      const inner = R * 0.92 - Math.hypot(px - R * 0.5, pz + 0.13); // carve to a crescent
      const half = -px; // only the side toward the tip
      const end = px - R * 1.45;
      // bevelled: thick along the spine, ground down over the last 7 cm to a thin cutting edge
      // concave inner edge is the cutting edge: thick ridged spine along the outer curve, ground thin to the inner edge
      const th = 0.007 + 0.03 * smooth(0.0, 0.06, -inner) * (0.6 + 0.4 * smooth(0.0, 0.02, -arc));
      return Math.max(arc, inner, half, end, Math.abs(py) - th);
    }, [Math.min(W[0], W[0] - s * 0.6) - 0.05, W[1] - 0.05, W[2] - 0.72, Math.max(W[0], W[0] - s * 0.6) + 0.05, W[1] + 0.6, W[2] + 0.2], { bone: hb, mat: bladeM }));
    return out;
  });
  return {
    kind: 'burrower', height: 1.4, rig, voxel: 0.0045,
    parts: [body, legs, scythes],
    hero: { pupil: 'none', wrinkle: 0 }, // close-up maps (hero-paint.mjs)
    refHeight: 0.9118, // the body's scale: the raised blades must not shrink it
    lod0: 5000, lod1: 860, gradLo: 0.55, gradTop: 0.9,
    anim: { walk: { replace: true, src: 'cmu:35_01', window: [0.5, 2.8], loop: 'mocap', kMax: 1.2, crouch: 0, hexapod: true } },
  };
}
