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

/** A king of stone, 43 m from his feet to the tip of his crown (y = 0 at the feet, +z in front), one arm gone, his hand on his sword.
 *  Cut in few large planes with deep shade between them, and looking up: he has to read as a king from high above and far away */
const king = (): Form => {
  const BIG = 1.5, tilt = 0.5, ct = cos(tilt), st = sin(tilt);
  const headSpace = (x: number, y: number, z: number): P => { const X = x / BIG, Y = (y - 32.6) / BIG, Z = (z - 0.2) / BIG; return [X * cos(0.1) - Z * sin(0.1), Y * ct - Z * st, (Z * ct + Y * st) * cos(0.1) + X * sin(0.1)]; };
  /** a slab: centre, half sizes, turned about z by `rz` and about x by `rx` */
  const slab = (x: number, y: number, z: number, c: P, h: P, rz = 0, rx = 0, r = 0.12) => { const X = x - c[0], Y = y - c[1], Z = z - c[2], a = X * cos(rz) + Y * sin(rz), b = Y * cos(rz) - X * sin(rz); return box(a, b * cos(rx) + Z * sin(rx), Z * cos(rx) - b * sin(rx), h[0], h[1], h[2], r); };
  const parts = (x: number, y: number, z: number): number => {
    const ax = abs(x), a = atan2(x, z), left = x < 0 ? 1 : 0;
    let d = 1e9;
    // robe: a column with a few deep folds, spreading to the ground
    { const t = clamp(y / 21.5), rx = mixn(5.6, 3.3, t ** 0.8), rz = mixn(4.4, 2.3, t ** 0.8), deep = mixn(1.15, 0.45, t), w = a * 5 + 0.7 + noise(a * 1.1, y * 0.06, 3) * 0.9;
      d = max((hypot(x / rx, z / rz) - 1) * min(rx, rz) * 0.92 + deep * fold(w), y - 22); }
    // cloak: hangs from the shoulders behind him and stands off at both sides
    { const t = clamp(y / 30), rx = mixn(8.2, 6.4, t), rz = mixn(5.6, 3.2, t), out = (hypot(x / rx, (z + 1.2) / rz) - 1) * min(rx, rz) * 0.92 + mixn(1.1, 0.4, t) * fold(a * 4 + noise(a, y * 0.05, 9));
      d = min(d, max(out, z - mixn(0.6, -0.5, t) - 0.3 * sin(y * 0.3 + left), y - 30.4)); }
    // chest in two planes that meet in a ridge, belt, buckle, a tabard's edge below
    d = min(d, max(ax * 0.5 + z * 0.86 - 2.75, ax - 3.7, -z - 2.2, y - 31, 21 - y, (y - 27) * 0.25 + z - 3.05));
    d = min(d, box(x, y - 21.9, z, 3.75, 0.62, 2.75, 0.25)); d = min(d, box(x, y - 21.9, z - 2.9, 0.95, 0.95, 0.3, 0.1));
    // shoulders, far wider than the crown: a great plate each side, sloping outwards, a second one under it with a gap of shade
    for (const s of [-1, 1]) { const X = x * s; d = min(d, slab(X, y, z, [5.5, 30.3, 0.1], [2.55, 0.62, 2.7], -0.32, 0, 0.18)); d = min(d, slab(X, y, z, [7.75, 29.6, 0.1], [0.32, 0.95, 2.9], -0.32, 0, 0.1)); d = min(d, slab(X, y, z, [5.5, 30.85, 0.1], [2.4, 0.34, 0.36], -0.32, 0, 0.1)); d = min(d, slab(X, y, z, [6.6, 28.7, 0.2], [1.75, 0.5, 2.25], -0.5, 0, 0.15)); d = min(d, slab(X, y, z, [3.4, 31.4, -0.2], [0.42, 0.95, 2.5], 0.18, 0, 0.1)); }
    d = min(d, slab(x, y, z, [0, 30.4, -0.3], [4.2, 0.9, 2.1])); // what they rest on
    // his right arm (our left), clear of the body: upper arm, forearm with a cuff, a fist on the grip
    d = min(d, cap(x, y, z, [-6.7, 28.6, 0.2], [-7.4, 24.0, 2.0], 1.35, 1.2)); d = min(d, cap(x, y, z, [-7.4, 24.0, 2.0], [-1.9, 24.7, 6.2], 1.25, 0.85)); { const t = [-3.6, 24.5, 4.9] as const, q = hypot(x - t[0], (y - t[1]) * 1.0, z - t[2]); d = min(d, max(q - 1.55, abs((x - t[0]) * 0.95 + (z - t[2]) * 0.22 + (y - t[1]) * 0.12) - 0.55)); }
    d = min(d, box(x + 0.35, y - 24.75, z - 6.45, 1.15, 1.0, 1.0, 0.3)); for (let k = 0; k < 3; k++) d = max(d, -box(x + 0.35, y - 24.27 - k * 0.48, z - 7.5, 1.3, 0.07, 0.3, 0.02)); // the fingers
    // the other broken off above the elbow, the break rough and slanting
    d = min(d, max(cap(x, y, z, [6.7, 28.6, 0.2], [7.3, 24.6, 1.4], 1.4, 1.3), 26.4 + 0.6 * noise(x * 1.5, 5, z * 1.5) + (x - 6.7) * 0.5 - y));
    // the sword before him, point down: broad, with a ridge, clear of the robe
    { const zz = z - 6.35, w = mixn(1.0, 1.55, clamp(y / 20)); d = min(d, max(ax * 0.45 + abs(zz) - w * 0.52, ax - w, y - 21.6, 0.2 - y) * 0.9);
      d = min(d, slab(ax, y, zz, [1.9, 21.9, 0], [2.2, 0.55, 0.62], 0.1, 0, 0.1)); d = min(d, box(ax - 4.0, y - 22.1, zz, 0.5, 0.85, 0.75, 0.12)); d = min(d, cap(x, y, zz, [0, 22, 0], [0, 26.6, 0], 0.5)); d = min(d, max(ax * 0.7 + abs(y - 27.2) * 0.7, abs(zz) * 0.7 + abs(y - 27.2) * 0.7) - 0.85); }
    // neck, head
    d = min(d, cap(x, y, z, [0, 30, 0], [0, 33, 0.3], 1.9, 1.7));
    const [hx, hy, hz] = headSpace(x, y, z), hax = abs(hx);
    let h = max(ell(hx, hy - 1.7, hz, 1.95, 2.6, 2.0), hax * 0.62 + hz * 0.78 - 1.95); // the face in two planes
    h = max(h, -slab(hax, hy, hz, [0.82, 1.82, 2.1], [0.6, 0.36, 0.75], -0.12, 0, 0.1)); // deep eye hollows
    h = min(h, slab(hax, hy, hz, [0.85, 2.42, 1.45], [0.95, 0.27, 0.72], -0.16, 0.12, 0.08)); // one hard brow
    h = min(h, max(hax * 0.8 + (hz - 2.5 + (hy - 0.95) * 0.32) * 0.6, 0.85 - hy, hy - 2.6, 1.2 - hz) - 0.02); // nose: a wedge
    h = min(h, slab(hax, hy, hz, [1.12, 1.12, 1.25], [0.42, 0.34, 0.55], 0.35, 0, 0.12)); // cheek bones
    h = min(h, slab(hax, hy, hz, [0.7, 0.5, 2.0], [0.82, 0.24, 0.5], -0.5, 0, 0.12)); // moustache
    { const by = clamp((0.5 - hy) / 4.6), w = mixn(1.75, 0.45, by), front = 2.45 - by * 0.75; // beard: one wedge that hangs straight down (his head is thrown back), cut by grooves that begin below the mouth
      const g = 0.26 * sm(0.12, 0.35, by) * max(0, 1 - abs(((hx / max(w, 0.3)) * 2.2 + 10.5 + 0.12 * sin(hy * 2)) % 1 - 0.5) * 5); h = min(h, max(hax - w, hz + hax * 0.45 - front + g, -0.6 - by * 1.2 - hz, hy - 0.5, -4.5 - hy + hax * 0.8) * 0.85); }
    h = min(h, max(slab(hax, hy, hz, [2.05, 0.3, 0.0], [0.42, 2.5, 0.95], 0.07, 0, 0.15), -(abs(hz + 0.1) - 0.1) * 0.5 - 0.03 + 0 * hy - (hax > 2.3 ? 0 : 9))); // hair, a straight fall beside the face
    // helmet with a crown round it: a band standing off the brow, five strong points of which one is broken
    { const ty = hy - 3.0 - hz * 0.02, R = hypot(hx, hz * 0.97), ca = atan2(hx, hz), k = Math.round(ca / (PI * 2 / 7)), da = ca - k * (PI * 2 / 7), top = k === 2 ? 0.95 : k === 0 ? 3.3 : 2.5;
      let c = max(R - 2.0, -ty, hy - 3.6); c = min(c, ell(hx, hy - 3.4, hz, 1.95, 1.35, 1.95)); c = min(c, max(abs(R - 2.3) - 0.26, abs(ty) - 0.6)); c = min(c, max(abs(R - 2.5) - 0.24, abs(ty + 0.42) - 0.16));
      c = min(c, max(abs(R - 2.3 - ty * 0.07) - 0.24, abs(da * 2.3) * 0.94 + (ty - top) * 0.33, ty - top + (k === 2 ? 0.4 * sin(da * 14) : 0), -ty)); c = min(c, max(hax * 0.8 + abs(ty) * 0.6, abs(hz - 2.5) + hax * 0.4) - 0.42); h = min(h, c * 0.9); }
    return min(d, h * BIG);
  };
  return {
    lo: [-9.8, -0.5, -8], hi: [9.8, 45, 9.6], step: 0.17, tris: 11000,
    f(x, y, z) {
      if (hypot(x / 10.4, z / 9.6) > 1.08) return 1;
      let d = parts(x, y, z); if (d > 0.9) return d;
      const low = sm(26, 2, y);
      d += (y > 30 ? 0.015 : 0.035) * fbm(x * 1.6, y * 1.6, z * 1.6) + 0.18 * low * fbm(x * 0.7, y * 0.7, z * 0.7); // weather, worst below
      if (y < 20) d = max(d, crack(x, y, z, 0.16, 0.012 + 0.012 * low, 4.7) * 0.6); // long cracks
      const chip = noise(x * 0.55 + 9, y * 0.55, z * 0.55); if (y < 22 && chip > 0.62) d += min(0.4, (chip - 0.62) * 1.8); // pieces that fell off
      return d * 0.85;
    },
    m(x, y, z) { const [hx, hy, hz] = headSpace(x, y, z), q = abs(hx); return hy > 1.5 && hy < 2.14 && q > 0.3 && q < 1.4 && hz > 0.9 && hz < 1.75 ? 1 : 0; },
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
    const px = x, py = y - 36.2; let p = max(hypot(px, py) - 1.95, abs(z) - 0.72); p = min(p, hypot(hypot(px, py) - 1.75, abs(z) - 0.62) - 0.26); p = max(p, -(hypot(px, py, abs(z) - 1.35) - 0.95)); { const q = abs(z) - 0.45, k = atan2(py, px), f = abs(((k / (PI / 3)) % 1 + 1) % 1 - 0.5); p = min(p, max(hypot(px, py) * (1 - 0.1 * f) - 1.15, hypot(px, py) * 0.62 + q * 0.78 - 1.08)); for (let c = 0; c < 4; c++) { const e = c * PI / 2 + PI / 4; p = min(p, cap(px, py, abs(z), [cos(e) * 1.7, sin(e) * 1.7, 0.7], [cos(e) * 0.72, sin(e) * 0.72, 1.45], 0.3, 0.13)); } } // a wheel; in it a cut stone held by four claws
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
    lo: [-11.5, -17, -11], hi: [22, 38.8, 11], step: 0.18, tris: 8000,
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
