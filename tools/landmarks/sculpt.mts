// The carved landmarks: solid forms put together from distance functions, chipped and cracked, meshed, simplified and shaded once.
//   node --import tsx tools/landmarks/sculpt.mts [king|sword|skull ...]      writes public/assets/models/env/landmark-<name>.bin (own work, CC0)
// File: 'LMK1', u32 vertices, u32 indices, f32 lo[3], f32 size[3], then u16 xyz (4 to the vertex, w: material), i8 normal xyz + u8 shade, u16 index.
// Materials: 0 stone, 1 dark (eyes, hollows), 2 steel, 3 bronze, 4 leather, 5 rust, 6 the rock of the place.
import fs from 'node:fs';
import { MeshoptSimplifier } from 'meshoptimizer';
await MeshoptSimplifier.ready;

type P = readonly [number, number, number];
const { min, max, abs, hypot, sin, cos, sqrt, floor, PI, atan2, exp } = Math;
const clamp = (v: number, a = 0, b = 1) => min(b, max(a, v)), mixn = (a: number, b: number, t: number) => a + (b - a) * t, sm = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const smin = (a: number, b: number, k: number) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; }, smax = (a: number, b: number, k: number) => -smin(-a, -b, k);
const hash = (x: number, y: number, z: number) => { let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const noise = (x: number, y: number, z: number) => {
  const X = floor(x), Y = floor(y), Z = floor(z), f = (t: number) => t * t * (3 - 2 * t), u = f(x - X), v = f(y - Y), w = f(z - Z), h = (a: number, b: number, c: number) => hash(X + a, Y + b, Z + c);
  return mixn(mixn(mixn(h(0, 0, 0), h(1, 0, 0), u), mixn(h(0, 1, 0), h(1, 1, 0), u), v), mixn(mixn(h(0, 0, 1), h(1, 0, 1), u), mixn(h(0, 1, 1), h(1, 1, 1), u), v), w) * 2 - 1;
};
const fbm = (x: number, y: number, z: number) => noise(x, y, z) * 0.55 + noise(x * 2.1 + 7, y * 2.1, z * 2.1) * 0.3 + noise(x * 4.3, y * 4.3 + 3, z * 4.3) * 0.15;
const ell = (x: number, y: number, z: number, a: number, b: number, c: number) => { const k = hypot(x / a, y / b, z / c), q = hypot(x / a / a, y / b / b, z / c / c); return k < 1e-4 ? -min(a, b, c) : k * (k - 1) / q; };
const box = (x: number, y: number, z: number, a: number, b: number, c: number, r = 0.1) => { const X = abs(x) - a + r, Y = abs(y) - b + r, Z = abs(z) - c + r; return hypot(max(X, 0), max(Y, 0), max(Z, 0)) + min(max(X, Y, Z), 0) - r; };
const cap = (x: number, y: number, z: number, a: P, b: P, r0: number, r1 = r0) => { const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2], t = clamp((px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz)); return hypot(px - dx * t, py - dy * t, pz - dz * t) - mixn(r0, r1, t); };
const chain = (x: number, y: number, z: number, p: P[], r: number[], k = 0.3) => { let d = 1e9; for (let i = 1; i < p.length; i++) d = smin(d, cap(x, y, z, p[i - 1], p[i], r[i - 1], r[i]), k); return d; };
const torus = (x: number, y: number, z: number, R: number, r: number) => hypot(hypot(x, z) - R, y) - r;
/** ridge pattern of cloth: sharp valleys, round backs */
const fold = (t: number) => 1 - abs(sin(t)) ** 0.7;
/** thin crack surfaces along the zero lines of a slow noise */
const crack = (x: number, y: number, z: number, s: number, w: number, seed: number) => { const n = abs(noise(x * s + seed, y * s * 0.6, z * s - seed)); return (w - n) / s; };

interface Form { lo: P; hi: P; step: number; tris: number; f(x: number, y: number, z: number): number; m(x: number, y: number, z: number): number }

/** A king of stone, 43 m from his feet to the tip of his crown (y = 0 at the feet, +z in front), one arm gone, his hand on his sword */
const king = (): Form => {
  const BIG = 1.32, tilt = 0.42, ct = cos(tilt), st = sin(tilt);
  const headSpace = (x: number, y: number, z: number): P => { const X = x / BIG, Y = (y - 32.2) / BIG, Z = (z - 0.4) / BIG; return [X * cos(0.1) - Z * sin(0.1), Y * ct + Z * st * -1, (Z * ct + Y * st) * cos(0.1) + X * sin(0.1)]; };
  const parts = (x: number, y: number, z: number): [number, number] => {
    const ax = abs(x), a = atan2(x, z);
    let d = 1e9, mat = 0;
    // robe: a column that spreads to the ground, hung in deep folds
    { const t = clamp(y / 21.5), rx = mixn(5.7, 3.35, t ** 0.8), rz = mixn(4.5, 2.35, t ** 0.8), deep = mixn(0.75, 0.16, t), w = a * 7 + 0.7 * noise(a * 1.4, y * 0.09, 3) * 2.2 + sin(y * 0.16 + a * 2) * 0.5;
      const r = hypot(x / rx, z / rz), e = (r - 1) * min(rx, rz) * 0.92 + deep * fold(w) + 0.25 * deep * fold(w * 2.3 + 1);
      d = smax(e, y - 22, 1.2); }
    // cloak behind and at the sides, open in front
    { const t = clamp(y / 30.5), rx = mixn(7.0, 4.6, t), rz = mixn(5.4, 2.9, t), w = a * 5 + noise(a * 1.2, y * 0.07, 9) * 1.8, r = hypot(x / rx, (z + 0.9) / rz), out = (r - 1) * min(rx, rz) * 0.92 + mixn(0.95, 0.2, t) * fold(w);
      const front = (z - mixn(1.6, 0.6, t)) * 0.9 + 0.35 * sin(y * 0.33 + (x > 0 ? 1 : 0)); // where it opens
      d = min(d, smax(smax(out, front, 0.7), y - 31, 1)); }
    // chest, belly, belt with a buckle, a mantle hem hanging over the belt
    d = smin(d, ell(x, y - 26.6, z + 0.1, 3.9, 5.4, 2.65) + 0.1 * fold(x * 1.7 + 0.8) * sm(27, 23, y), 0.9);
    d = min(d, torus(x / 1.42, y - 21.9 + abs(x) * -0.03, z, 2.52, 0.42) * 0.95); d = min(d, box(x, y - 21.8, z - 2.72, 0.8, 0.75, 0.3, 0.12));
    // shoulders: three plates over each other, fur collar
    for (let k = 0; k < 3; k++) { const e = ell(ax - 4.05 - k * 0.42, y - 30.2 + k * 0.95, z, 1.75 - k * 0.1, 1.25, 2.0 - k * 0.1); d = min(d, max(e, -(y - 29.3 + k * 0.95))); }
    { const h = hypot(x / 1.35, z - 0.1); d = smin(d, hypot(h - 2.0, (y - 30.6 - 0.3 * cos(a)) * 0.9) - 0.95 - 0.16 * sin(a * 17 + sin(y * 5)) , 0.35); }
    // his right arm (our left): sleeve, forearm, hand on the hilt; the other broken off above the elbow
    d = smin(d, chain(x, y, z, [[-4.7, 29.4, 0], [-5.5, 24.6, 1.5], [-3.6, 23.4, 3.7]], [1.35, 1.25, 1.5]) + 0.13 * fold(y * 2 + x), 0.5);
    d = min(d, chain(x, y, z, [[-3.8, 23.4, 3.6], [-1.0, 24.1, 4.75]], [0.85, 0.65]));
    { const stump = cap(x, y, z, [4.7, 29.4, 0], [5.7, 25.6, 1.0], 1.3, 1.2) + 0.12 * fold(y * 2), cut = -(y - 27.1 - 0.5 * noise(x * 1.7, 5, z * 1.7) - (x - 5) * 0.45); d = min(d, smax(stump, cut, 0.12)); }
    for (let k = 0; k < 4; k++) d = min(d, chain(x, y, z, [[-1.1, 24.65 - k * 0.48, 4.6], [-0.2, 24.75 - k * 0.48, 5.55], [0.75, 24.6 - k * 0.48, 4.95]], [0.34, 0.32, 0.26], 0.15)); // fingers round the grip
    // what is left of the other hand, still on the pommel
    d = min(d, smin(ell(x - 0.2, y - 26.0, z - 4.75, 0.95, 0.5, 0.85), cap(x, y, z, [0.6, 26.0, 4.7], [1.5, 26.1, 4.2], 0.5, 0.42), 0.3));
    // his sword before him, point down
    { const w = mixn(0.75, 1.15, clamp(y / 20)), zz = z - 4.85, bl = max(abs(x) * 0.42 + abs(zz) - w * 0.5, abs(x) - w, y - 21.6, 0.5 - y) * 0.88; d = min(d, max(bl, -(hypot(x, abs(zz) - 0.62) - 0.24)));
      d = min(d, box(x, y - 21.9 + x * x * 0.02, zz, 2.7, 0.38, 0.42, 0.14)); for (const s of [-1, 1]) d = min(d, ell(x - s * 2.8, y - 21.75, zz, 0.55, 0.55, 0.55)); d = min(d, cap(x, y, z, [0, 22, 4.85], [0, 25.6, 4.85], 0.42)); }
    // neck, head
    d = smin(d, cap(x, y, z, [0, 29.5, 0], [0, 32.5, 0.4], 1.35, 1.3), 0.5);
    const [hx, hy, hz] = headSpace(x, y, z), hax = abs(hx);
    let h = ell(hx, hy - 1.9, hz, 1.95, 2.55, 2.1); h = smin(h, ell(hx, hy - 0.6, hz - 0.55, 1.45, 1.4, 1.5), 0.6);
    h = smax(h, -ell(hax - 0.72, hy - 1.95, hz - 2.25, 0.52, 0.36, 0.55), 0.18); // eye hollows
    h = smin(h, ell(hax - 0.7, hy - 1.9, hz - 1.58, 0.36, 0.24, 0.34), 0.08); // lids
    h = smin(h, chain(hax, hy, hz, [[0.1, 2.42, 2.02], [0.85, 2.62, 1.9], [1.5, 2.3, 1.35]], [0.24, 0.3, 0.16]), 0.2); // brows
    h = smin(h, chain(hx, hy, hz, [[0, 2.35, 1.95], [0, 1.6, 2.35], [0, 1.25, 2.6]], [0.22, 0.27, 0.38]), 0.16); h = smin(h, ell(hax - 0.3, hy - 1.2, hz - 2.22, 0.24, 0.2, 0.26), 0.1); // nose
    h = smin(h, ell(hax - 1.02, hy - 1.3, hz - 1.5, 0.5, 0.42, 0.45), 0.3); // cheeks
    { const strand = (q: number, e = 0.13) => e * sin(q); // moustache, beard to the chest in locks, hair to the shoulders
      const mo = chain(hax, hy, hz, [[0.1, 0.92, 2.42], [0.75, 0.6, 2.25], [1.25, -0.25, 1.9]], [0.26, 0.32, 0.14]) + strand(hax * 7 + hy * 9, 0.05); h = smin(h, mo, 0.1);
      const by = clamp((0.6 - hy) / 6.2), bw = mixn(1.75, 0.7, by ** 1.2), bz = mixn(1.25, 1.75, by), wave = sin(hy * 1.5) * 0.16 * by;
      const be = max(ell(hx - wave, 0, hz - bz, bw, 9, mixn(1.15, 0.8, by)), hy - 0.75, -5.7 - 0.25 * sin(hx * 6) - hy) + strand(hx * 6.5 + sin(hy * 1.3 + hx) * 1.6 + hy * 0.7, 0.15) * sm(0.6, -0.4, hy); h = smin(h, be, 0.14);
      const ha = chain(hax, hy, hz, [[1.75, 2.6, 0.1], [2.15, 0.6, 0.1], [2.3, -1.6, 0.5]], [0.62, 0.72, 0.5]) + strand(hz * 6 + hy * 1.2, 0.12); h = smin(h, ha, 0.16);
      h = smin(h, ell(hx, hy - 0.9, hz + 0.9, 2.15, 3.1, 1.75) + strand(atan2(hx, hz) * 12, 0.1), 0.2); }
    // crown: a band with rims, a stone in front, eight points of which two are broken
    { const ty = hy - 3.35 - hz * 0.05, R = hypot(hx / 1.0, hz * 0.95), ca = atan2(hx, hz), k = Math.round(ca / (PI / 4)), da = ca - k * (PI / 4), broken = k === 2 || k === -1;
      let c = max(abs(R - 2.12) - 0.2, abs(ty) - 0.55); c = min(c, hypot(R - 2.18, abs(ty) - 0.5) - 0.17);
      const top = broken ? 0.75 + 0.3 * sin(da * 20) : 2.5, w = 0.62 * clamp(1 - (ty - 0.4) / 2.4); c = min(c, max(abs(R - 2.12 - ty * 0.05) - 0.17, (abs(da * 2.12) - w) * 0.8, ty - top, -ty)); if (!broken) c = min(c, hypot(da * 2.12, ty - 2.35, R - 2.2) - 0.24);
      c = min(c, box(hx, ty - 0.05, hz - 2.3, 0.34, 0.42, 0.2, 0.1)); h = min(h, c * 0.9); }
    d = smin(d, h * BIG, 0.25);
    return [d, mat];
  };
  return {
    lo: [-9, -0.5, -7.5], hi: [9, 43.5, 9], step: 0.17, tris: 11500,
    f(x, y, z) {
      if (hypot(x / 9.5, (z - 0.4) / 8.6) > 1.05) return 1;
      let [d] = parts(x, y, z); if (d > 0.9) return d;
      const low = sm(26, 2, y);
      d += (y > 31 ? 0.02 : 0.05) * fbm(x * 1.6, y * 1.6, z * 1.6) + 0.22 * low * fbm(x * 0.7, y * 0.7, z * 0.7); // weather, worst below
      if (y < 29) d = max(d, crack(x, y, z, 0.16, 0.012 + 0.012 * low, 4.7) * 0.6); // long cracks
      const chip = noise(x * 0.55 + 9, y * 0.55, z * 0.55); d = max(d, (chip - 0.66) * 1.1 - 0.05 + d * 0.2 - 0.0 > 0 ? d + min(0.35, (chip - 0.6) * 1.6) : d); // pieces that fell off
      return d * 0.85;
    },
    m(x, y, z) { const [hx, hy, hz] = headSpace(x, y, z); return ell(abs(hx) - 0.72, hy - 1.95, hz - 2.0, 0.42, 0.2, 0.5) < 0 && hypot(abs(hx) - 0.7, hy - 1.9) > 0.3 ? 1 : 0; },
  };
};

/** A giant's sword stuck in a crag, 41 m: worn steel, a deep fuller, nicks, bronze and leather (y = 0 where it meets the rock) */
const sword = (): Form => {
  const LEAN = 0.46, BACK = 0.2; // it leans, so that the blade is seen from above
  const steel = (x: number, y: number, z: number): number => {
    const w = mixn(2.35, 2.0, clamp(y / 25)), nick = (at: number, s: number, r: number) => hypot(x - s * (w + r * 0.35), y - at, z * 0.7) - r;
    let d = max((abs(x) * 0.3 + abs(z) - w * 0.3) * 0.96, abs(x) - w, y - 24.6, -6 - y);
    d = smax(d, -(hypot(x, abs(z) - 0.98) - 0.6 - 0.12 * sm(4, 24, y)), 0.08); // the fuller
    for (const [at, s, r] of [[4.2, 1, 0.55], [9.6, 1, 0.9], [10.7, 1, 0.45], [15.2, 1, 0.4], [6.7, -1, 0.75], [13.0, -1, 0.5], [18.9, -1, 0.95], [21.5, 1, 0.5]] as const) d = max(d, -nick(at, s, r));
    return d + 0.03 * fbm(x * 2, y * 0.8, z * 2) + 0.05 * max(0, noise(x * 1.2, y * 0.5, z * 1.2) - 0.2);
  };
  const bronze = (x: number, y: number, z: number): number => {
    const ax = abs(x), gy = y - 25.6 + ax * ax * 0.022; // the guard: bent toward the blade, thicker to its ends, its right end broken
    let d = box(x, gy, z, 6.6, mixn(0.62, 0.95, clamp((ax - 2) / 4.5)), mixn(1.05, 0.8, clamp(ax / 6)), 0.28); d = max(d, -(abs(gy) - 0.12) * 0.7 - 0.0 < 0 ? d : d);
    d = smax(d, -(abs(abs(gy) - 0.33) - 0.06 + (abs(z) < 0.6 ? 1 : 0)), 0.03); // two grooves along the face
    d = smin(d, max(hypot(ax - 6.7, gy) - 1.2, abs(z) - 0.85), 0.25); d = max(d, -(hypot(ax - 6.7, gy) - 0.45)); // rings at the ends
    d = max(d, (x - 5.6 - 0.5 * noise(3, y * 1.6, z * 1.6)) * 0.8);
    d = smin(d, max(abs(x) * 0.8 + abs(y - 25.2) * 0.62 - 1.6, abs(z) - 1.25), 0.2); // the shield in the middle
    for (const q of [26.55, 34.2]) d = min(d, torus(x, y - q, z, 0.9, 0.24)); // rings round the grip
    const px = x, py = y - 36.2; let p = max(hypot(px, py) - 1.95, abs(z) - 0.72); p = min(p, hypot(hypot(px, py) - 1.75, abs(z) - 0.62) - 0.26); p = max(p, -(hypot(px, py, abs(z) - 1.35) - 0.95)); p = min(p, hypot(px, py, z * 0.8) - 0.75); // a wheel with a boss
    return min(d, p) + 0.03 * fbm(x * 2.4, y * 2.4, z * 2.4);
  };
  const leather = (x: number, y: number, z: number): number => { const a = atan2(z, x), t = (y * 1.35 + a / (2 * PI)) % 1; const bulge = 0.13 * sqrt(max(0, 1 - (2 * abs(t - 0.5)) ** 3)); return max(hypot(x, z * 1.12) - 0.78 - bulge - 0.1 * sin((y - 26.5) / 7.6 * PI) + (noise(x * 0.8, y * 0.5, z * 0.8) > 0.42 ? 0.16 : 0), abs(y - 30.4) - 3.9) * 0.85; };
  const rock = (x: number, y: number, z: number): number => {
    const r = hypot(x, z * 1.05), a = atan2(z, x), q = r - (4.6 - y * (y > -5 ? 0.5 : 0.5 * (5 / -y) ** 0.5) + 1.1 * noise(cos(a) * 1.4, y * 0.16, sin(a) * 1.4 + 5));
    let d = max(q * 0.75, y - 0.3 - 1.1 * noise(x * 0.4, 2, z * 0.4)); d += 0.55 * abs(noise(x * 0.45, y * 0.35, z * 0.45)) + 0.2 * fbm(x, y * 0.7, z);
    for (let k = 0; k < 6; k++) { const b = k * 1.05 + 0.35 + 0.18 * noise(r * 0.5, k * 7, 1), side = abs(sin(a - b)) * r, on = cos(a - b) > 0; if (on) d = max(d, min(0.28 * clamp(1.4 - r / 6.5) + 0.05 - side, y + 4.5)); } // cracked where it went in
    for (const [bx, by, bz, br] of [[4.6, -1.6, 3.2, 1.5], [-4.9, -1.9, 2.4, 1.7], [2.9, -0.2, 3.9, 0.9], [-2.7, 0.2, 3.3, 1.0], [-3.6, -0.4, -2.8, 1.3], [5.6, -3.0, -0.8, 1.6], [0.6, -0.4, 4.9, 0.7], [-6.2, -3.6, 0.2, 1.4]]) { const X = x - bx, Y = y - by, Z = z - bz; d = min(d, max(box(X * 0.86 + Y * 0.5, Y * 0.86 - X * 0.5, Z, br, br * 0.7, br * 0.85, 0.15), (X + Y + Z) * 0.577 - br * 0.9) + 0.12 * noise(x, y, z)); }
    return d * 0.8;
  };
  const sp = (x: number, y: number, z: number): P => [(x - y * LEAN) * 0.93, y, (z + y * BACK) * 0.98];
  return {
    lo: [-11.5, -17, -11], hi: [22, 38.8, 11], step: 0.18, tris: 10500,
    f(x, y, z) { const [X, Y, Z] = sp(x, y, z); let d = y < 3 ? rock(x, y, z) : max(1, abs(X) - 9); if (y > -6 && abs(Z) < 3 && abs(X) < 8.6) { d = min(d, Y < 25 ? steel(X, Y, Z) : 9, Y > 22 ? bronze(X, Y, Z) : 9, Y > 26 && Y < 35 ? leather(X, Y, Z) : 9); } return d; },
    m(x, y, z) {
      const [X, Y, Z] = sp(x, y, z), s = Y < 25 && Y > -6 ? steel(X, Y, Z) : 9, b = Y > 22 ? bronze(X, Y, Z) : 9, l = Y > 26 && Y < 35 ? leather(X, Y, Z) : 9, r = y < 3 ? rock(x, y, z) : 9, q = min(s, b, l, r);
      if (q === r) return 6; if (q === b) return 3; if (q === l) return 4;
      return fbm(X * 0.5, Y * 0.16, Z * 0.5 + 8) + sm(7, 0, Y) * 0.45 + sm(21, 24.5, Y) * 0.3 + (abs(X) < 0.75 ? 0.12 : 0) > 0.42 ? 5 : 2;
    },
  };
};

/** the skull of a dragon, 10 m, looking to +x; jaw apart */
const skull = (): Form => ({
  lo: [-9.5, -4.5, -5], hi: [8.2, 6.5, 5], step: 0.12, tris: 5200,
  f(x, y, z) {
    const az = abs(z), t = clamp((x + 1) / 8);
    let d = ell(x + 0.6, y - 1.1, z, 2.7, 1.75, 2.15); // brain case
    d = smin(d, box(x - 3.6, y - 0.75 + t * 0.55, z, 4.0, mixn(1.05, 0.55, t), mixn(1.5, 0.72, t), 0.45), 0.7); // snout
    d = smin(d, chain(x, y, az, [[-1, 2.3, 1.5], [1.6, 2.35, 1.55], [3.4, 1.4, 1.05]], [0.35, 0.5, 0.2]), 0.3); // brow ridges
    d = smin(d, chain(x, y, z, [[0.5, 2.2, 0], [4, 1.35, 0], [6.9, 0.95, 0]], [0.3, 0.26, 0.42]), 0.4); // ridge of the nose
    d = smin(d, chain(x, y, az, [[-2.4, 0.2, 1.8], [0.4, -0.2, 2.3], [2.6, -0.2, 1.6]], [0.4, 0.42, 0.25]), 0.25); // cheek bones
    d = smax(d, -ell(x - 1.1, y - 1.35, az - 1.95, 0.95, 0.72, 0.9), 0.15); d = smax(d, -ell(x + 1.6, y - 0.9, az - 2.2, 0.75, 0.55, 0.6), 0.15); d = smax(d, -ell(x - 6.7, y - 0.65, az - 0.62, 0.62, 0.3, 0.4), 0.1); // eyes, temples, nostrils
    d = smax(d, -box(x - 3.2, y + 0.75, z, 4.2, 0.5, 0.75, 0.3), 0.2);
    const jx = x * 0.94 - (y + 1.4) * 0.34, jy = (y + 1.6) * 0.94 + x * 0.34; { const w = mixn(1.75, 0.55, clamp((jx + 1) / 8)); d = min(d, max(hypot(max(abs(az - w) - 0.12, 0), jy + 0.5) - 0.5, jx - 7.0, -2.4 - jx)); d = min(d, box(jx - 6.4, jy + 0.45, z, 0.7, 0.42, 0.75, 0.3));
      for (let k = 0; k < 7; k++) d = min(d, cap(jx, jy, az, [1.0 + k * 0.85, -0.2, mixn(1.75, 0.55, clamp((2 + k * 0.85) / 8))], [0.9 + k * 0.85, 0.75 + (k === 5 ? 0.5 : 0), mixn(1.75, 0.55, clamp((2 + k * 0.85) / 8))], 0.2, 0.03)); }
    for (let k = 0; k < 8; k++) { if (k === 3) continue; const X = 0.9 + k * 0.86, w = mixn(1.45, 0.62, clamp((X + 1) / 8)); d = min(d, cap(x, y, az, [X, -0.25, w], [X - 0.12, -1.15 - (k === 6 ? 0.55 : (k % 2) * 0.2), w + 0.05], 0.22, 0.03)); }
    const horn = (p: P[], r: number[]) => { const e = chain(x, y, z, p, r); return e + 0.05 * sin(x * 5.5); };
    d = smin(d, horn([[-1.6, 2.0, 1.5], [-3.6, 3.7, 2.5], [-6.2, 4.7, 2.9], [-8.7, 4.6, 2.3]], [0.75, 0.58, 0.36, 0.08]), 0.25); d = smin(d, horn([[-1.6, 2.0, -1.5], [-3.6, 3.7, -2.5], [-5.4, 4.5, -2.9]], [0.75, 0.58, 0.44]), 0.25);
    d = smin(d, chain(x, y, az, [[-2.0, 0.6, 1.9], [-4.0, 0.9, 2.9]], [0.45, 0.08]), 0.2);
    return max(d + 0.05 * fbm(x * 1.4, y * 1.4, z * 1.4), crack(x, y, z, 0.28, 0.016, 2) * 0.5) * 0.85;
  },
  m(x, y, z) { const az = abs(z); return ell(x - 1.1, y - 1.35, az - 1.6, 0.8, 0.6, 0.8) < 0 ? 1 : 0; },
});

const FORMS: Record<string, () => Form> = { king, sword, skull };

function mesh(F: Form): { pos: number[]; idx: number[] } {
  const n = [0, 1, 2].map((k) => Math.ceil((F.hi[k] - F.lo[k]) / F.step) + 1), [nx, ny, nz] = n, V = new Float32Array(nx * ny * nz), at = (i: number, j: number, k: number) => (k * ny + j) * nx + i;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const edge = i === 0 || j === 0 || k === 0 || i === nx - 1 || j === ny - 1 || k === nz - 1; const v = F.f(F.lo[0] + i * F.step, F.lo[1] + j * F.step, F.lo[2] + k * F.step); V[at(i, j, k)] = edge ? max(v, 0.01) : v; }
  const id = new Int32Array(V.length).fill(-1), pos: number[] = [], idx: number[] = [];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let c = 0, x = 0, y = 0, z = 0; const g = (a: number, b: number, d: number) => V[at(i + a, j + b, k + d)];
    for (const [a, b] of [[[0, 0, 0], [1, 0, 0]], [[0, 1, 0], [1, 1, 0]], [[0, 0, 1], [1, 0, 1]], [[0, 1, 1], [1, 1, 1]], [[0, 0, 0], [0, 1, 0]], [[1, 0, 0], [1, 1, 0]], [[0, 0, 1], [0, 1, 1]], [[1, 0, 1], [1, 1, 1]], [[0, 0, 0], [0, 0, 1]], [[1, 0, 0], [1, 0, 1]], [[0, 1, 0], [0, 1, 1]], [[1, 1, 0], [1, 1, 1]]]) { const p = g(a[0], a[1], a[2]), q = g(b[0], b[1], b[2]); if (p < 0 === q < 0) continue; const t = p / (p - q); x += a[0] + (b[0] - a[0]) * t; y += a[1] + (b[1] - a[1]) * t; z += a[2] + (b[2] - a[2]) * t; c++; }
    if (c) { id[at(i, j, k)] = pos.length / 3; pos.push(F.lo[0] + (i + x / c) * F.step, F.lo[1] + (j + y / c) * F.step, F.lo[2] + (k + z / c) * F.step); }
  }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => { if (min(a, b, c, d) < 0) return; if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const v = V[at(i, j, k)] < 0;
    if (v !== V[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !v);
    if (v !== V[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !v);
    if (v !== V[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !v);
  }
  return { pos, idx };
}

for (const name of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(FORMS)) {
  const t0 = performance.now(), F = FORMS[name](), full = mesh(F), P = new Float32Array(full.pos), I = new Uint32Array(full.idx);
  const [small] = MeshoptSimplifier.simplify(I, P, 3, F.tris * 3, 0.05, ['Prune']), [remap, count] = MeshoptSimplifier.compactMesh(small);
  const pos = new Float32Array(count * 3); for (let i = 0; i < remap.length; i++) if (remap[i] !== 0xffffffff) for (let c = 0; c < 3; c++) pos[remap[i] * 3 + c] = P[i * 3 + c];
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < count; i++) for (let c = 0; c < 3; c++) { lo[c] = min(lo[c], pos[i * 3 + c]); hi[c] = max(hi[c], pos[i * 3 + c]); }
  const buf = Buffer.alloc(36 + count * 12 + small.length * 2); buf.write('LMK1', 0, 'latin1'); buf.writeUInt32LE(count, 4); buf.writeUInt32LE(small.length, 8); for (let c = 0; c < 3; c++) { buf.writeFloatLE(lo[c], 12 + c * 4); buf.writeFloatLE(hi[c] - lo[c], 24 + c * 4); }
  const own = new Float64Array(count * 3); // the way the simplified faces themselves look: in a deep fold the form's own slope can point elsewhere
  for (let i = 0; i < small.length; i += 3) { const [a, b, c] = [small[i] * 3, small[i + 1] * 3, small[i + 2] * 3], u = [0, 1, 2].map((k) => pos[b + k] - pos[a + k]), v = [0, 1, 2].map((k) => pos[c + k] - pos[a + k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; for (const q of [a, b, c]) for (let k = 0; k < 3; k++) own[q + k] += n[k]; }
  const rays: P[] = Array.from({ length: 40 }, (_, k) => { const y = (k + 0.5) / 40, r = sqrt(1 - y * y), a = k * 2.39996; return [cos(a) * r, y, sin(a) * r]; });
  for (let i = 0; i < count; i++) {
    const p: P = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], e = F.step * 1.1, f = F.f, g = [f(p[0] + e, p[1], p[2]) - f(p[0] - e, p[1], p[2]), f(p[0], p[1] + e, p[2]) - f(p[0], p[1] - e, p[2]), f(p[0], p[1], p[2] + e) - f(p[0], p[1], p[2] - e)], l = hypot(g[0], g[1], g[2]) || 1, ol = hypot(own[i * 3], own[i * 3 + 1], own[i * 3 + 2]) || 1, on = [0, 1, 2].map((k) => own[i * 3 + k] / ol), agree = (g[0] * on[0] + g[1] * on[1] + g[2] * on[2]) / l, share = agree > 0.7 ? 0.65 : 0.1, bl = [0, 1, 2].map((k) => (g[k] / l) * share + on[k] * (1 - share)), bn = hypot(bl[0], bl[1], bl[2]) || 1, nn = bl.map((q) => q / bn);
    // open sky over the hemisphere, more weight from above; and how much of an edge or a hollow this is
    let sky = 0, all = 0; for (const r of rays) { const s = r[0] * nn[0] + r[1] * nn[1] + r[2] * nn[2], d = s < 0 ? [r[0] - 2 * s * nn[0], r[1] - 2 * s * nn[1], r[2] - 2 * s * nn[2]] : r, w = max(0.05, d[0] * nn[0] + d[1] * nn[1] + d[2] * nn[2]) * (0.6 + 0.4 * d[1]); let free = 1; for (let t = 0.35; t < 7; t *= 1.55) { const q = f(p[0] + nn[0] * 0.15 + d[0] * t, p[1] + nn[1] * 0.15 + d[1] * t, p[2] + nn[2] * 0.15 + d[2] * t); free = min(free, clamp(q / (t * 0.28))); if (free <= 0) break; } sky += w * free; all += w; }
    const curve = clamp((f(p[0] - nn[0] * 0.45, p[1] - nn[1] * 0.45, p[2] - nn[2] * 0.45) + 0.4) * 1.6 , -0.3, 0.45), shade = clamp((sky / all) ** 0.9 * 0.85 + 0.12 + curve * 0.35);
    for (let c = 0; c < 3; c++) { buf.writeUInt16LE(Math.round(((p[c] - lo[c]) / (hi[c] - lo[c])) * 65535), 36 + i * 12 + c * 2); buf.writeInt8(Math.round(clamp(nn[c], -1, 1) * 127), 36 + i * 12 + 8 + c); }
    buf.writeUInt16LE(F.m(p[0] - nn[0] * 0.03, p[1] - nn[1] * 0.03, p[2] - nn[2] * 0.03), 36 + i * 12 + 6); buf.writeUInt8(Math.round(shade * 255), 36 + i * 12 + 11);
  }
  for (let i = 0; i < small.length; i++) buf.writeUInt16LE(small[i], 36 + count * 12 + i * 2);
  const out = new URL(`../../public/assets/models/env/landmark-${name}.bin`, import.meta.url); fs.writeFileSync(out, buf);
  console.log(name, I.length / 3, '->', small.length / 3, 'triangles', count, 'vertices', (buf.length / 1024).toFixed(0), 'kB', ((performance.now() - t0) / 1000).toFixed(1), 's');
}
