// Shared anatomy and prop builders for the sculpted horde (T-pose, +X = left, +Z = forward).
import { P, Part, plate, mat, chain, bez, bez3, add, sub, mul, norm, len, lerp3, frameY, eul, DISP, fbm, noise3, worley, smooth, clamp, hexLin, cross, dot } from '../sdf.mjs';
export { P, Part, plate, mat, chain, bez, bez3, add, sub, mul, norm, len, lerp3, frameY, eul, DISP, fbm, noise3, worley, smooth, clamp, hexLin, cross, dot };

export const mx = (p, s) => [p[0] * s, p[1], p[2]];
export const lerpC = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Paint helper: blend base colour toward `to` (sRGB hex) by w(x,y,z) in 0..1, plus fbm mottling. */
export const paint = (fn) => (x, y, z, c) => fn(x, y, z, c);
export const tint = (c, hex, w) => lerpC(c, hexLin(hex), clamp(w, 0, 1));

/**
 * Arm along +X in T-pose (side s = +1 left / -1 right). Muscled: deltoid, biceps, triceps, forearm flexor
 * mass near the elbow, elbow knob. Radii in metres; o.mat skin, o.k blend.
 */
export function arm(s, sd, j, r, o) {
  const { shoulder, elbow, wrist } = j;
  const S = mx(shoulder, s), E = mx(elbow, s), W = mx(wrist, s);
  const ua = `upperarm_${sd}`, la = `lowerarm_${sd}`;
  const k = o.k ?? r.upper * 0.5;
  const out = [];
  const ul = len(sub(E, S)), fl = len(sub(W, E));
  // deltoid cap
  out.push(P.ell(add(S, [s * ul * 0.12, r.delt * 0.15, 0]), [r.delt * 1.15, r.delt, r.delt * 1.05], null, { bone: ua, mat: o.mat, k: o.kTorso ?? k * 1.5 }));
  out.push(P.cap(S, E, r.upper, r.upper * 0.78, { bone: ua, mat: o.mat, k }));
  // biceps (front, +Z) and triceps (back) bulges
  out.push(P.ell(lerp3(S, E, 0.5).map((v, i) => v + [0, r.upper * 0.15, r.upper * 0.45][i]), [ul * 0.3, r.upper * 0.7, r.upper * 0.65], null, { bone: ua, mat: o.mat, k: k * 0.8 }));
  out.push(P.ell(lerp3(S, E, 0.45).map((v, i) => v + [0, r.upper * 0.1, -r.upper * 0.4][i]), [ul * 0.32, r.upper * 0.72, r.upper * 0.6], null, { bone: ua, mat: o.mat, k: k * 0.8 }));
  // elbow knob
  out.push(P.sphere(add(E, [0, 0, -r.fore * 0.45]), r.fore * 0.62, { bone: la, mat: o.mat, k: k * 0.6 }));
  // forearm: thick near the elbow (flexor mass), tapering to the wrist
  out.push(P.cap(E, W, r.fore, r.wrist, { bone: la, mat: o.mat, k }));
  out.push(P.ell(lerp3(E, W, 0.25).map((v, i) => v + [0, r.fore * 0.25, r.fore * 0.1][i]), [fl * 0.3, r.fore * 0.95, r.fore * 0.9], null, { bone: la, mat: o.mat, k: k * 0.8 }));
  return out;
}

/**
 * Hand at the wrist, fingers along s·X, palm down. grip: 0 open claw .. 1 fist around a Z-axis haft.
 * r.palm half-width (Z), r.len palm length, r.fing finger radius, r.flen finger length, claw (mat or null).
 */
export function hand(s, sd, wrist, r, o) {
  const W = mx(wrist, s);
  const hb = `hand_${sd}`;
  const out = [];
  const pl = r.len, pw = r.palm, ft = r.fing;
  const palmC = add(W, [s * pl * 0.5, 0, 0]);
  out.push(P.box(palmC, [pl * 0.5, ft * 1.15, pw], null, ft * 0.9, { bone: hb, mat: o.mat, k: ft * 0.8 }));
  const nf = r.n ?? 4;
  const grip = r.grip ?? 0.2;
  for (let f = 0; f < nf; f++) {
    const zf = (nf === 1 ? 0 : (f / (nf - 1) - 0.5) * 2) * pw * 0.78;
    const L = r.flen * (f === 0 || f === nf - 1 ? 0.85 : 1);
    const base = add(W, [s * pl, 0, zf]);
    // curl: segments rotate downward (-Y) and back toward the palm for a fist
    const a1 = 0.25 + grip * 1.3, a2 = a1 + 0.3 + grip * 1.2;
    const k1 = add(base, [s * Math.cos(a1 * 0.5) * L * 0.45, -Math.sin(a1 * 0.5) * L * 0.45, 0]);
    const k2 = add(k1, [s * Math.cos(a1) * L * 0.33, -Math.sin(a1) * L * 0.33, 0]);
    const tip = add(k2, [s * Math.cos(a2) * L * 0.26, -Math.sin(a2) * L * 0.26, 0]);
    out.push(P.sphere(base, ft * 1.05, { bone: hb, mat: o.mat, k: ft * 0.5 })); // knuckle
    out.push(P.cap(base, k1, ft, ft * 0.92, { bone: hb, mat: o.mat, k: ft * 0.5 }));
    out.push(P.cap(k1, k2, ft * 0.92, ft * 0.85, { bone: hb, mat: o.mat, k: ft * 0.4 }));
    out.push(P.cap(k2, tip, ft * 0.85, ft * 0.75, { bone: hb, mat: o.mat, k: ft * 0.4 }));
    if (o.claw) {
      const dir = norm(sub(tip, k2));
      const ct = add(tip, mul(add(dir, [0, -0.35, 0]), r.claw ?? L * 0.4));
      out.push(P.cap(add(tip, mul(dir, -ft * 0.3)), ct, ft * 0.72, ft * 0.12, { bone: hb, mat: o.claw, k: ft * 0.25 }));
    }
  }
  // thumb toward +Z (forward), curling down
  const tb = add(W, [s * pl * 0.25, -ft * 0.3, pw * 0.9]);
  const tm = add(tb, [s * r.flen * 0.25, -ft * 0.6 - grip * r.flen * 0.25, r.flen * 0.3]);
  const tt = add(tm, [s * r.flen * (0.25 - grip * 0.15), -grip * r.flen * 0.25, r.flen * (0.25 - grip * 0.25)]);
  out.push(P.cap(tb, tm, ft * 1.2, ft, { bone: hb, mat: o.mat, k: ft * 0.8 }));
  out.push(P.cap(tm, tt, ft, ft * 0.8, { bone: hb, mat: o.mat, k: ft * 0.4 }));
  if (o.claw) out.push(P.cap(tt, add(tt, mul(norm(sub(tt, tm)), r.claw ?? r.flen * 0.3)), ft * 0.65, ft * 0.1, { bone: hb, mat: o.claw, k: ft * 0.2 }));
  return out;
}

/** Leg: thigh, knee, calf, ankle (straight down in T-pose). r: thigh, knee, calf, ankle radii. */
export function leg(s, sd, j, r, o) {
  const Hh = mx(j.hip, s), K = mx(j.knee, s), A = mx(j.ankle, s);
  const th = `thigh_${sd}`, ca = `calf_${sd}`;
  const k = o.k ?? r.thigh * 0.4;
  const tl = len(sub(K, Hh)), cl = len(sub(A, K));
  const out = [];
  out.push(P.cap(Hh, K, r.thigh, r.knee, { bone: th, mat: o.mat, k: o.kHip ?? k * 1.6 }));
  // quadriceps (front) and hamstring (back)
  out.push(P.ell(add(lerp3(Hh, K, 0.45), [s * r.thigh * 0.1, 0, r.thigh * 0.3]), [r.thigh * 0.85, tl * 0.33, r.thigh * 0.8], null, { bone: th, mat: o.mat, k: k }));
  out.push(P.ell(add(lerp3(Hh, K, 0.35), [0, 0, -r.thigh * 0.25]), [r.thigh * 0.85, tl * 0.3, r.thigh * 0.75], null, { bone: th, mat: o.mat, k: k }));
  // kneecap
  out.push(P.ell(add(K, [0, r.knee * 0.15, r.knee * 0.55]), [r.knee * 0.72, r.knee * 0.8, r.knee * 0.55], null, { bone: ca, mat: o.mat, k: k * 0.5 }));
  out.push(P.cap(K, A, r.knee * 0.95, r.ankle, { bone: ca, mat: o.mat, k }));
  // calf muscle (back, upper shin)
  out.push(P.ell(add(lerp3(K, A, 0.3), [0, 0, -r.calf * 0.45]), [r.calf * 0.85, cl * 0.24, r.calf * 0.75], null, { bone: ca, mat: o.mat, k }));
  // ankle bones
  out.push(P.sphere(add(A, [s * r.ankle * 0.55, 0, 0]), r.ankle * 0.5, { bone: ca, mat: o.mat, k: r.ankle * 0.4 }));
  out.push(P.sphere(add(A, [-s * r.ankle * 0.5, r.ankle * 0.2, 0]), r.ankle * 0.5, { bone: ca, mat: o.mat, k: r.ankle * 0.4 }));
  return out;
}

/** Foot from ankle to ball and toes (n toes, toe radius rt, toe length tl), optional claw material. */
export function foot(s, sd, j, r, o) {
  const A = mx(j.ankle, s), Bl = mx(j.ball, s);
  const fb = `foot_${sd}`, bb = `ball_${sd}`;
  const out = [];
  // heel
  out.push(P.sphere(add(A, [0, -r.heel * 0.45, -r.heel * 0.35]), r.heel, { bone: fb, mat: o.mat, k: r.heel * 0.5 }));
  out.push(P.cap(A, Bl, r.instep, r.ball, { bone: fb, mat: o.mat, k: r.heel * 0.6 }));
  out.push(P.ell(add(lerp3(A, Bl, 0.55), [0, -r.ball * 0.3, 0]), [r.ball * 1.25, r.ball * 0.7, len(sub(Bl, A)) * 0.5], null, { bone: fb, mat: o.mat, k: r.ball * 0.5 }));
  const n = r.toes ?? 4;
  for (let t = 0; t < n; t++) {
    const xo = (n === 1 ? 0 : (t / (n - 1) - 0.5) * 2) * r.ball * 0.95 * s;
    const sp = (n === 1 ? 0 : (t / (n - 1) - 0.5)) * (r.splay ?? 0.25) * s;
    const b0 = add(Bl, [xo, 0, 0]);
    const tip = add(b0, [Math.sin(sp) * r.tl, -r.ball * 0.4, Math.cos(sp) * r.tl]);
    out.push(P.cap(b0, tip, r.toe, r.toe * 0.8, { bone: bb, mat: o.mat, k: r.toe * 0.6 }));
    if (o.claw) out.push(P.cap(tip, add(tip, [Math.sin(sp) * r.tl * 0.45, -r.toe * 0.6, Math.cos(sp) * r.tl * 0.45]), r.toe * 0.7, r.toe * 0.12, { bone: bb, mat: o.claw, k: r.toe * 0.2 }));
  }
  return out;
}

/** Glowing eye with a carved socket and brow shading. c = eye centre, r = eye radius. */
export function eye(c, r, o) {
  return [
    P.sphere(add(c, [0, 0, r * 0.2]), r * 1.25, { op: 'sub', bone: o.bone, mat: o.socket, k: r * 0.6 }),
    P.sphere(c, r, { bone: o.bone, mat: o.eye, k: 0 }),
  ];
}

/** Flat pointed ear / fin / leaf from base along dir: tapering flattened ellipsoids, with a carved inner bowl. */
export function ear(base, dir, L, w, th, o) {
  const d = norm(dir);
  const R = frameY(d, o.up ?? [0, 0, 1]);
  const out = [];
  const W = o.taper ?? [1, 0.9, 0.6, 0.28];
  for (let i = 0; i < W.length; i++) {
    const t = (i + 0.5) / W.length;
    const c = add(base, mul(d, L * t));
    out.push(P.ell(c, [w * W[i], (L / W.length) * 0.75, th * (1 - t * 0.5)], R, { bone: o.bone, mat: o.mat, k: i === 0 ? (o.k ?? th * 2) : w * 0.35, disp: o.disp, dispAmp: o.dispAmp }));
  }
  if (o.inner) {
    const nz = [R[2], R[5], R[8]];
    for (let i = 0; i < W.length - 1; i++) {
      const t = (i + 0.6) / W.length;
      out.push(P.ell(add(add(base, mul(d, L * t)), mul(nz, th * 0.95)), [w * W[i] * 0.6, (L / W.length) * 0.6, th * 0.6], R, { op: 'sub', bone: o.bone, mat: o.inner, k: th * 0.5 }));
    }
  }
  return out;
}

/** Tattered edge: subtract noise-shaped bites from the hem of cloth below y = hemY. */
export function tatter(hemY, depth, freq, o = {}) {
  return P.fn((x, y, z) => {
    const n = 0.5 + 0.5 * noise3(x * freq, 0.3, z * freq) + 0.25 * noise3(x * freq * 3.1, 1.7, z * freq * 3.1);
    return y - (hemY + depth * n); // negative below the jagged hem line -> carved away
  }, [-50, -1, -50, 50, hemY + depth * 2, 50], { op: 'sub', k: o.k ?? 0, bone: o.bone });
}

/** Belt torus around a vertical axis, squashed into an ellipse (rx, rz). */
export function belt(c, rx, rz, th, h, o) {
  return P.torus(c, 1, th, null, o, [rx, rz]);
}

/** Hard crude blade along +Z from grip at g (for the right hand: cleaver/machete). */
export function cleaver(g, L, W, T, o) {
  const out = [];
  // handle
  out.push(P.cap(add(g, [0, 0, -L * 0.18]), add(g, [0, 0, L * 0.12]), T * 2.2, T * 2.0, { bone: o.bone, mat: o.wood }));
  out.push(P.sphere(add(g, [0, 0, -L * 0.2]), T * 2.8, { bone: o.bone, mat: o.metal }));
  // blade (rounded slab, wider toward the tip), notched edge
  const bc = add(g, [0, W * 0.25, L * 0.55]);
  out.push(P.box(bc, [T, W * 0.5, L * 0.42], eul(0.08, 0, 0), T * 0.8, { bone: o.bone, mat: o.metal, k: 0 }));
  out.push(P.plane(add(bc, [0, W * 0.5, L * 0.42]), [0, 0.6, 0.8], { op: 'int', bone: o.bone }));
  for (let i = 0; i < 3; i++) out.push(P.sphere(add(bc, [0, W * 0.55, -L * 0.25 + i * L * 0.22]), W * 0.12, { op: 'sub', bone: o.bone }));
  return out;
}

// ------------------------------------------------------------------ close-up faces (hero models only, see ../hero.mjs)
/** Angry eyelids over an eye ball: a heavy upper lid slanting down to the nose, a softer lower lid. s = side. */
export function lids(c, r, s, o) {
  const t = (o.tilt ?? 0.32) * s, op = o.open ?? 0.55, b = { bone: 'Head', mat: o.mat, k: r * 0.28 };
  return [
    P.ell(add(c, [s * r * 0.05, r * (0.62 + op * 0.5), r * 0.1]), [r * 1.6, r * 0.62, r * 1.18], eul(0.25, 0, t), b),
    P.ell(add(c, [0, -r * (0.62 + op * 0.45), r * 0.02]), [r * 1.5, r * 0.5, r * 1.1], eul(-0.2, 0, t * 0.5), b),
    P.cap(add(c, [-s * r * 1.2, r * (1.0 - 1.1 * Math.abs(t)), r * 1.0]), add(c, [s * r * 1.9, r * (1.5 + 1.6 * Math.abs(t)), r * 0.25]), r * 0.55, r * 0.4, { ...b, k: r * 0.5 }), // brow fold
  ];
}
/** Roll of flesh along points (lips, nasolabial folds, eye bags). */
export const roll = (pts, r0, r1, o) => chain(bez(pts[0], pts[1], pts[2], 6), r0, r1, { bone: 'Head', ...o });
/** Uneven teeth along an arc: n pegs, half width w, centre c, depth falloff dz at the corners, length l (sign = direction). */
export function teeth(c, n, w, dz, l, r, o) {
  return Array.from({ length: n }, (_, i) => {
    const t = n === 1 ? 0 : (i / (n - 1) - 0.5) * 2, j = noise3(i * 1.7, 3.1, w * 90), L = l * (1 + 0.55 * j);
    const b = add(c, [t * w, 0, -dz * t * t]);
    return P.cap(b, add(b, [j * r * 0.8, L, r * 0.4]), r * (1 + 0.2 * j), r * 0.35, { bone: 'Head', ...o });
  });
}

/**
 * Shaggy pelt for close-ups: flat tapering locks that lie along a surface like shingles, as ready-made strips (hero.mjs
 * meshes them directly: sculpted locks this thin are shredded by decimation). roots: [{ p, n, L }] = point, outward
 * normal, length; each lock flows downhill, lifts a little and droops at the tip. w = half width.
 */
export function shag(roots, w, o) {
  return roots.map(({ p, n, L }, i) => {
    const j = noise3(i * 1.73, 2.1, 0.4), j2 = noise3(i * 2.91, 7.7, 3.2), nn = norm(n);
    let d = add([0.5 * j, -1, 0.5 * j2], mul(nn, nn[1])); if (len(d) < 0.25) d = add(d, [nn[0] + 0.3 * j, 0, nn[2] - 0.6]);
    d = norm(add(norm(d), mul(nn, 0.2 + 0.18 * j2)));
    const l = L * (1 + 0.7 * j), p0 = add(p, mul(nn, -w * 0.25)), p1 = add(p0, mul(d, l * 0.55)), d2 = norm(add(d, [0.4 * j2, -0.6, 0.4 * j]));
    return { pts: [p0, p1, add(p1, mul(d2, l * 0.55))], n: nn, w: w * (1 + 0.5 * j2), seed: i, bone: o.bone, mat: o.mat };
  });
}
/** Lock roots scattered over an ellipsoid (rotation R), rows from the top down to `lo` (−1..1), staggered. */
export function ellRoots(c, r, R, rows, n, L, o = {}) {
  const out = [];
  for (let k = 0; k < rows; k++) {
    const v = (o.hi ?? 0.85) + ((o.lo ?? -0.6) - (o.hi ?? 0.85)) * (k / Math.max(1, rows - 1)), ring = Math.sqrt(Math.max(0.05, 1 - v * v)), m = Math.max(6, Math.round(n * ring));
    for (let i = 0; i < m; i++) {
      const a = ((i + (k % 2) * 0.5 + 0.35 * noise3(i * 3.1, k * 2.3, 1.1)) / m) * Math.PI * 2, u = [Math.cos(a) * ring, v, Math.sin(a) * ring];
      const q = [u[0] * r[0], u[1] * r[1], u[2] * r[2]], g = [u[0] / r[0], u[1] / r[1], u[2] / r[2]], M = R ?? [1, 0, 0, 0, 1, 0, 0, 0, 1];
      const mvq = (x) => [M[0] * x[0] + M[1] * x[1] + M[2] * x[2], M[3] * x[0] + M[4] * x[1] + M[5] * x[2], M[6] * x[0] + M[7] * x[1] + M[8] * x[2]];
      const p = add(c, mvq(q)), nn = norm(mvq(g));
      if (!o.keep || o.keep(p, nn)) out.push({ p, n: nn, L });
    }
  }
  return out;
}

/** A primitive enlarged by k about c (distance field, bounds, blends and all). */
export function scaled(q, c, k) {
  const b = q.bounds.map((v, i) => c[i % 3] + (v - c[i % 3]) * k), at = (f) => (x, y, z) => f(c[0] + (x - c[0]) / k, c[1] + (y - c[1]) / k, c[2] + (z - c[2]) / k) * k;
  return { ...q, dist: at(q.dist), disp: q.disp ? at(q.disp) : null, bounds: b, k: q.k * k, dispAmp: q.dispAmp * k, ...(q.radii ? { radii: q.radii.map((r) => r * k) } : {}) };
}
