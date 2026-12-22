// Texel painter for the close-up monsters (hero.mjs): evaluates the sculpt's distance field at one surface point and
// returns colour, tangent normal, occlusion, roughness, metal and emissive bytes.
//
// Layers, from large to small: the crowd paint (same materials as build.mjs, so a unit keeps its colours when it is
// inspected), painted light and shadow from the field's curvature at three scales, occlusion, then a recipe per
// material class (skin, bone, metal, leather, cloth, hair, wood, chitin) that supplies both relief and paint, and the face:
// eyes with iris, pupil and catchlight, brow and nose folds, flushed skin.
import { baseColour, loadType } from './build.mjs';
import { Part, clamp, smooth, fbm, noise3, worley, norm, dot } from './sdf.mjs';

/** Head centre and radius per type (sculpt metres): sets the texel focus, the detail scale and the portrait framing. */
export const HEAD = {
  goblin: { c: [0, 0.895, 0.26], r: 0.1 }, orc: { c: [0, 1.58, 0.25], r: 0.125 }, skeleton: { c: [0, 1.62, 0.07], r: 0.115 },
  imp: { c: [0, 0.87, 0.17], r: 0.085 }, ogre: { c: [0, 2.92, 0.55], r: 0.3 }, burrower: { c: [0, 0.6, 0.6], r: 0.17 },
  shaman: { c: [0, 1.6, 0.27], r: 0.14 }, boss: { c: [0, 2.12, 0.13], r: 0.17 }, wraith: { c: [0, 1.62, 0.16], r: 0.15 }, juggernaut: { c: [0, 2.14, 1.05], r: 0.32 },
};

const lin = (h) => [16, 8, 0].map((s) => { const c = ((h >> s) & 255) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const srgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mulc = (a, b) => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const lumi = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];

/**
 * The close-up sculpt: the type with its extra face detail, and the eyeballs split off as a fine part of their own (inside
 * the body part they decimate to faceted lumps).
 */
export async function loadHero(kind) {
  const T = await loadType(kind, { hero: true });
  const eyes = new Part('eyes', { voxel: Math.max(T.voxel * 0.3, HEAD[kind].r * 0.012), smooth: 0, share: 1, tris: 700 });
  for (const p of T.parts) p.prims = p.prims.filter((q) => { const e = q.op === 'add' && q.bone === 'Head' && q.mat?.e > 0 && /^eye/.test(q.mat.id); if (e) eyes.add(q); return !e; });
  if (eyes.prims.length) T.parts.push(eyes);
  return T;
}

/** Material class from the material's id (the variable name in the type file). */
export function classOf(m) {
  if (m.e > 0) return 'glow';
  if (m.id === 'plume') return 'hair';
  if (m.rag || /^(robe|cape|rag)$/.test(m.id)) return 'cloth';
  if (/^(skin|skinDk|hide|belly|earIn|membrane)$/.test(m.id)) return 'skin';
  if (/^(bone|boneM|tusk|tooth|horn|nail|claw|wingBone|bladeM)$/.test(m.id)) return 'bone';
  if (/^chitin$/.test(m.id)) return 'chitin';
  if (/^(hair|fur)$/.test(m.id)) return 'hair';
  if (/^leather/.test(m.id)) return 'leather';
  if (m.id === 'wood') return 'wood';
  if (/^(mouth|lips|dark)$/.test(m.id)) return 'wet';
  if (m.m > 0.3 || /^(iron|scutum)/.test(m.id)) return 'metal';
  return 'plain';
}

/** Distance field with per-cell primitive lists: exact within `reach` of the cell, far cheaper than the full list. */
class Field {
  constructor(part, cell, reach) { this.part = part; this.cell = cell; this.m = cell * 0.87 * 1.6 + reach; this.map = new Map(); }
  list(x, y, z) {
    const s = this.cell, i = Math.floor(x / s), j = Math.floor(y / s), k = Math.floor(z / s), key = (i + 4096) * 67108864 + (j + 4096) * 8192 + (k + 4096);
    let L = this.map.get(key);
    if (!L) {
      const c = [(i + 0.5) * s, (j + 0.5) * s, (k + 0.5) * s];
      L = this.part.prims.filter((p) => {
        if (p.op === 'int') return true;
        const e = this.m + p.k + Math.abs(p.dispAmp) + (p.matK ?? 0), b = p.bounds;
        return !(b[0] - e > c[0] || b[3] + e < c[0] || b[1] - e > c[1] || b[4] + e < c[1] || b[2] - e > c[2] || b[5] + e < c[2]);
      });
      this.map.set(key, L);
    }
    return L;
  }
  d(x, y, z) { return this.part.dist(x, y, z, this.list(x, y, z)); }
  attrs(x, y, z) { return this.part.attrs.call({ prims: this.list(x, y, z) }, x, y, z); }
}

export function makeShader(kind, T) {
  const H = T.height, hr = HEAD[kind].r, vx = T.voxel;
  const near = T.parts.map((p) => new Field(p, vx * 12, hr * 0.3));
  const wide = T.parts.map((p) => new Field(p, vx * 24, H * 0.075));
  // eyes: glowing primitives on the head; every face feature is placed from them
  const eyes = [];
  for (const p of T.parts) for (const q of p.prims) if (q.bone === 'Head' && q.mat?.e > 0 && /^eye/.test(q.mat.id)) {
    const b = q.bounds, c = [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2];
    eyes.push({ c, r: (b[3] - b[0]) / 2, e: q.kind === 'ell' ? [q.radii[0], q.radii[1], q.radii[2]] : [1, 1, 1], col: q.mat.c, round: q.kind === 'sphere', s: Math.sign(c[0]) || 1 });
  }
  let face = null;
  if (eyes.length === 2) face = { m: [0, (eyes[0].c[1] + eyes[1].c[1]) / 2, (eyes[0].c[2] + eyes[1].c[2]) / 2], half: Math.abs(eyes[0].c[0]), r: eyes[0].r };
  return { kind, T, H, hr, vx, near, wide, eyes, face, look: { pupil: 'round', wrinkle: 1, blotch: 1, flush: 0x8a3a28, ...(T.hero ?? {}) }, cls: new Map() };
}

/** How strongly a detail of period `per` survives at `ts` metres per texel (0 below two texels, 1 from four up). */
const keep = (per, ts) => smooth(1.6, 3.6, per / ts);

/** Face folds: brow lines, crow's feet and nose wrinkles, as a height (outward positive, units of head radius). */
function folds(S, x, y, z, ts) {
  const F = S.face; if (!F || S.look.wrinkle <= 0) return 0;
  const u = S.hr, dy = (y - F.m[1]) / u, ax = Math.abs(x) / u, dz = (z - F.m[2]) / u;
  if (dy > 1.3 || dy < -0.9 || dz < -0.9) return 0;
  const w = 0.16 * noise3(x / u * 2.4 + 5, y / u * 2.4, z / u * 2.4);
  // broad soft-shouldered creases: each fades out in places and none is drawn finer than the texture can carry
  const vary = clamp(0.62 + 0.9 * noise3(x / u * 2.1, y / u * 3.3 + 7, z / u * 2.1), 0, 1);
  const line = (t, f, per = 1 / f) => { const s = Math.abs((((t * f) % 1) + 1) % 1 - 0.5) * 2; return -(smooth(0.45, 1, s) ** 1.6) * vary * keep(per * u * 0.45, ts); };
  let h = 0;
  // forehead: broken horizontal furrows above the brow
  h += line(dy - 0.18 * ax * ax + w, 4.6) * smooth(0.22, 0.42, dy) * smooth(1.15, 0.75, dy) * smooth(0.75, 0.45, ax) * (0.6 + 0.6 * noise3(x / u * 4, dy * 5, 3));
  // glabella / nose bridge: V-shaped snarl creases
  h += line(dy + 0.9 * ax + w, 5.2) * smooth(0.34, 0.1, ax) * smooth(-0.38, -0.12, dy) * smooth(0.32, 0.12, dy) * 0.9;
  // crow's feet and eye bags, circling each eye
  for (const e of S.eyes) {
    const ex = (x - e.c[0]) / e.r, ey = (y - e.c[1]) / e.r, d = Math.hypot(ex, ey), a = Math.atan2(ey, ex * e.s);
    h += line(d + 0.25 * noise3(ex, ey, 7), 1.2, (e.r / u) / 1.2) * smooth(1.25, 1.6, d) * smooth(3.4, 2.2, d) * smooth(0.1, -0.5, ey) * 0.8;
    h += line(a + w, 1.9, (e.r * d) / u / 1.9) * smooth(1.5, 2, d) * smooth(4.2, 2.8, d) * smooth(0.75, 0.3, Math.abs(a)) * 0.8;
  }
  return h * 0.028 * S.look.wrinkle;
}

/** the cracked-hide network fades out over the forehead and scalp */
const scalp = (S, y) => (S.face ? 1 - 0.8 * smooth(0.15, 0.6, (y - S.face.m[1]) / S.hr) : 1);

/** Relief of one material class (outward positive, metres); `ts` fades what the texture cannot hold. */
function relief(S, cls, m, x, y, z, ts) {
  const u = S.hr, X = x / u, Y = y / u, Z = z / u;
  switch (cls) {
    case 'skin': {
      let h = 0.02 * fbm(X * 3.2, Y * 3.2, Z * 3.2, 2);
      const kc = keep(0.17 * u, ts), kp = keep(0.07 * u, ts);
      if (kc > 0) { const w = worley(X * 5.6 + 0.35 * noise3(X * 7, Y * 7, Z * 7), Y * 7.5, Z * 5.6); h -= 0.008 * kc * smooth(0.2, 0, w[1] - w[0]) * smooth(-0.25, 0.45, noise3(X * 1.6 + 9, Y * 1.6, Z * 1.6)) * scalp(S, y); }
      if (kp > 0) { const w = worley(X * 14, Y * 14, Z * 14); h += 0.003 * kp * smooth(0.55, 0.1, w[0]) - 0.002 * kp * smooth(0.14, 0, w[1] - w[0]); }
      if (S.look.warts) { const w = worley(X * 2.1 + 3, Y * 2.1, Z * 2.1); if (w[2] < S.look.warts) h += 0.035 * smooth(0.2, 0.06, w[0]); }
      if (m.id === 'membrane') h -= 0.02 * smooth(0.07, 0, Math.abs(noise3(X * 2.2, Y * 2.2, Z * 2.2)));
      return (h + folds(S, x, y, z, ts)) * u;
    }
    case 'chitin': { const w = worley(X * 2.6, Y * 2.6, Z * 2.6); return u * (-0.018 * smooth(0.09, 0, w[1] - w[0]) + 0.006 * keep(0.12 * u, ts) * noise3(X * 11, Y * 11, Z * 11) + 0.01 * noise3(X * 4, Y * 18, Z * 4) * keep(0.06 * u, ts)); }
    case 'bone': {
      const g = noise3(X * 13, Y * 3.2, Z * 13), c = Math.abs(noise3(X * 2.6 + 11, Y * 1.7, Z * 2.6)), w = worley(X * 9, Y * 9, Z * 9);
      return u * (0.007 * g * keep(0.08 * u, ts) - 0.026 * smooth(0.035, 0, c) * smooth(-0.1, 0.35, noise3(X * 1.3, Y * 1.3, Z * 1.3 + 4)) - 0.009 * keep(0.12 * u, ts) * smooth(0.22, 0.05, w[0]));
    }
    case 'metal': {
      if (/^(trim|brass)$/.test(m.id)) return u * (-0.02 * engrave(X, Y, Z) * keep(0.11 * u, ts) + 0.008 * fbm(X * 3, Y * 3, Z * 3, 2) - 0.01 * scratch(X, Y, Z));
      return u * (0.014 * fbm(X * 1.7, Y * 1.7, Z * 1.7, 2) - 0.01 * scratch(X, Y, Z) * keep(0.05 * u, ts) - 0.01 * pits(X, Y, Z) * keep(0.08 * u, ts)); // beaten plate
    }
    case 'leather': { const w = worley(X * 11, Y * 11, Z * 11); return u * (0.012 * fbm(X * 4, Y * 4, Z * 4, 2) - 0.007 * keep(0.09 * u, ts) * smooth(0.16, 0, w[1] - w[0]) - 0.014 * smooth(0.05, 0, Math.abs(noise3(X * 2.4, Y * 5, Z * 2.4)))); }
    case 'cloth': { const k = keep(0.06 * u, ts), f = 52; return u * (0.016 * fbm(X * 3.5, Y * 1.4, Z * 3.5, 2) + 0.005 * k * (S.look.weave ?? 1) * (Math.sin((X + Z * 0.8) * f * 2) * Math.sin(Y * f * 2))); }
    case 'hair': { const k = keep(0.045 * u, ts); return u * (0.03 * Math.abs(noise3(X * 9, Y * 2.2, Z * 9)) + 0.014 * k * noise3(X * 24, Y * 4, Z * 24)); }
    case 'wood': return u * (0.014 * noise3(X * 12, Y * 12, Z * 2.2) - 0.02 * smooth(0.06, 0, Math.abs(noise3(X * 6, Y * 6, Z * 1.1 + 3))));
    default: return 0;
  }
}
/** a few long straight scratches: one random segment in some of the cells of a coarse grid */
const h1 = (a, b, c, k) => { const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7 + k * 53.3) * 43758.5453; return v - Math.floor(v); };
function scratch(X, Y, Z) {
  const f = 1.5, x = X * f, y = Y * f, z = Z * f, i0 = Math.floor(x - 0.5), j0 = Math.floor(y - 0.5), k0 = Math.floor(z - 0.5);
  let v = 0;
  for (let i = i0; i < i0 + 2; i++) for (let j = j0; j < j0 + 2; j++) for (let k = k0; k < k0 + 2; k++) {
    if (h1(i, j, k, 0) > 0.8) continue;
    const c = [i + 0.3 + 0.4 * h1(i, j, k, 1), j + 0.3 + 0.4 * h1(i, j, k, 2), k + 0.3 + 0.4 * h1(i, j, k, 3)], d = norm([h1(i, j, k, 4) - 0.5, h1(i, j, k, 5) - 0.5, h1(i, j, k, 6) - 0.5]);
    const p = [x - c[0], y - c[1], z - c[2]], L = 0.25 + 0.4 * h1(i, j, k, 7), t = clamp(dot(p, d), -L, L);
    v = Math.max(v, smooth(0.045, 0.012, Math.hypot(p[0] - d[0] * t, p[1] - d[1] * t, p[2] - d[2] * t) + 0.02 * Math.abs(t / L) ** 3));
  }
  return v;
}
/** engraved ornament on gold and bronze: chevrons between two border lines */
function engrave(X, Y, Z) {
  const a = (X + Z) * 3.4, b = Y * 3.4, tri = Math.abs((((a % 1) + 1) % 1) - 0.5) * 2, v = Math.abs((((b + tri * 0.5) * 2 % 1) + 1) % 1 - 0.5) * 2;
  return smooth(0.62, 0.9, v);
}
const pits = (X, Y, Z) => { const w = worley(X * 8, Y * 8, Z * 8); return w[2] < 0.1 ? smooth(0.3, 0.1, w[0]) : 0; };

/** Eye: iris with streaks and a dark rim, pupil by look (slit | round), bloodshot sclera, painted catchlight. */
function eyePaint(S, x, y, z, base) {
  let e = null, bd = 1e9;
  for (const q of S.eyes) { const d = Math.hypot(x - q.c[0], y - q.c[1], z - q.c[2]); if (d < bd) { bd = d; e = q; } }
  if (!e || bd > e.r * 1.8) return null;
  if (S.look.pupil === 'none') { // an ember, not a ball: white-hot heart, saturated body, dark limb
    const fw = norm([e.s * 0.15, 0, 1]), q = norm([(x - e.c[0]) / e.e[0], (y - e.c[1]) / e.e[1], (z - e.c[2]) / e.e[2]]), t = clamp(dot(q, fw), 0, 1), hot = scale(base, 1 / Math.max(...base));
    return { c: mix(scale(hot, 0.12 + 0.88 * smooth(0.25, 0.85, t)), [1, 1, 1], smooth(0.78, 0.98, t) * 0.8), em: 0.1 + 0.9 * smooth(0.3, 0.9, t), rough: 0.6 };
  }
  const hot = scale(base, 1 / Math.max(...base));
  // look slightly outward and level; a, b are screen-like coordinates on the ball in units of its radius
  const f = norm([e.s * 0.2, S.look.eyePitch ?? 0, 1]), rt = norm([f[2], 0, -f[0]]), up = [f[1] * rt[2] - f[2] * rt[1], f[2] * rt[0] - f[0] * rt[2], f[0] * rt[1] - f[1] * rt[0]];
  const q = [(x - e.c[0]) / e.r, (y - e.c[1]) / e.r, (z - e.c[2]) / e.r];
  const a = dot(q, rt), b = dot(q, up), d = Math.hypot(a, b), ang = Math.atan2(b, a);
  const iris = 0.8;
  const streak = 0.5 + 0.5 * noise3(ang * 6, d * 1.4, e.s * 3) + 0.3 * noise3(ang * 14, d * 2, 5);
  let c = mix(scale(hot, 1.0), scale(mulc(hot, [0.75, 0.42, 0.35]), 0.55), smooth(0.25, iris, d));
  c = scale(c, 0.55 + 0.6 * streak);
  let em = 0.62 * smooth(iris, 0.3, d) + 0.16;
  const rim = smooth(iris - 0.16, iris - 0.02, d); // limbal ring
  c = mix(c, [0.012, 0.008, 0.006], rim * 0.92); em *= 1 - rim * 0.9;
  if (d > iris) { const v = smooth(0.09, 0, Math.abs(noise3(ang * 3.5, d * 5, e.s * 7))); c = mix(mix(lin(0xb8a47c), lin(0x6a4a34), smooth(iris, 1.1, d)), lin(0x7a1c12), v * 0.7); em = 0; }
  const pd = S.look.pupil === 'slit' ? Math.hypot(a / 0.13, b / 0.62) : d / 0.27;
  const pu = smooth(1.1, 0.8, pd); c = mix(c, [0.003, 0.002, 0.002], pu); em *= 1 - pu;
  const cl = smooth(0.17, 0.09, Math.hypot(a + 0.28 * 1, b - 0.34)); // catchlight, upper left of the viewer in both eyes
  c = mix(c, [1, 0.97, 0.9], cl); em = Math.max(em, cl * 0.75);
  return { c, em, rough: 0.12 };
}

export function shadeTexel(S, pi, p0, n0, g, ts) {
  const { T, H, hr } = S, N = S.near[pi];
  let [x, y, z] = p0;
  // back onto the sculpted surface, then its true normal
  const h = Math.max(S.vx * 0.3, ts * 0.5);
  const grad = (e) => { const q = [N.d(x + e, y, z) - N.d(x - e, y, z), N.d(x, y + e, z) - N.d(x, y - e, z), N.d(x, y, z + e) - N.d(x, y, z - e)]; const l = Math.hypot(...q); return l > 1e-12 ? scale(q, 1 / l) : n0; };
  let n = n0;
  for (let i = 0; i < 2; i++) { const d = N.d(x, y, z); n = grad(h); const s = clamp(d, -S.vx * 1.5, S.vx * 1.5); x -= n[0] * s; y -= n[1] * s; z -= n[2] * s; }
  n = grad(h);
  if (dot(n, n0) < 0.1) n = n0; // thin sheets: never flip to the other side
  let a = N.attrs(x, y, z);
  if (!a.mats.size) a = T.parts[pi].attrs(...p0); // decimated far off the surface: ask the full list
  const bc = baseColour(a, x, y, z);
  const cls = new Map(); let ws = 0, main = null, mw = 0;
  for (const [m, w] of a.mats) { if (w < 0.02) continue; let c = S.cls.get(m); if (!c) S.cls.set(m, c = classOf(m)); const q = cls.get(c) ?? { w: 0, m }; q.w += w; cls.set(c, q); ws += w; if (w > mw) { mw = w; main = m; } }
  const W = (c) => (cls.get(c)?.w ?? 0) / (ws || 1);

  // ---- detail relief -> normal (forward differences along two tangents)
  const bump = (X, Y, Z) => { let s = 0; for (const [c, q] of cls) s += (q.w / ws) * relief(S, c, q.m, X, Y, Z, ts); return s; };
  const t1 = norm(Math.abs(n[1]) < 0.9 ? [n[2], 0, -n[0]] : [0, -n[2], n[1]]), t2 = [n[1] * t1[2] - n[2] * t1[1], n[2] * t1[0] - n[0] * t1[2], n[0] * t1[1] - n[1] * t1[0]];
  const e = Math.max(ts, hr * 0.006), b0 = bump(x, y, z);
  const s1 = clamp((bump(x + t1[0] * e, y + t1[1] * e, z + t1[2] * e) - b0) / e, -1.2, 1.2), s2 = clamp((bump(x + t2[0] * e, y + t2[1] * e, z + t2[2] * e) - b0) / e, -1.2, 1.2);
  const nd = norm([0, 1, 2].map((c) => n[c] - t1[c] * s1 - t2[c] * s2));

  // ---- painted light: curvature at three scales, occlusion from the whole figure
  const lap = (r) => (N.d(x + r, y, z) + N.d(x - r, y, z) + N.d(x, y + r, z) + N.d(x, y - r, z) + N.d(x, y, z + r) + N.d(x, y, z - r) - 6 * N.d(x, y, z)) / r;
  const l1 = lap(hr * 0.045), l2 = lap(hr * 0.13), l3 = lap(hr * 0.28);
  const cav = clamp(-l1 * 0.8, 0, 1) * 0.5 + clamp(-l2 * 0.8, 0, 1) * 0.45 + clamp(-l3 * 0.5, 0, 1) * 0.3;
  const ridge = clamp(l1 * 0.7 - 0.1, 0, 1) * 0.45 + clamp(l2 * 0.55 - 0.12, 0, 1) * 0.35;
  let occ = 0, os = 0; const ae = Math.max(S.vx, H * 0.004);
  for (let s = 1; s <= 5; s++) { const hh = ae * 1.6 * s * s * 0.5 + ae; let d = 1e9; for (const f of S.wide) d = Math.min(d, f.d(x + n[0] * hh, y + n[1] * hh, z + n[2] * hh)); const w = 1 / s; occ += w * clamp((hh - d) / hh, 0, 1); os += w; }
  const ao = clamp(1 - (occ / os) * 1.35, 0, 1);

  let c = bc.col, rough = bc.rough, metal = bc.metal, em = 0;
  const X = x / hr, Y = y / hr, Z = z / hr;
  const eye = bc.emis > 0 && main && /^eye/.test(main.id) ? eyePaint(S, x, y, z, main.c) : null;
  if (eye) { c = eye.c; em = eye.em; rough = eye.rough; metal = 0; } else if (bc.emis > 0) {
    // crystals, flame, embers: hot core, darker facets toward the edges
    const f = 0.6 + 0.5 * fbm(X * 3, Y * 3, Z * 3, 2) + ridge * 0.6 - cav * 0.3; c = scale(bc.col, clamp(f, 0.3, 1.25)); em = clamp(0.62 + 0.5 * (f - 0.6), 0.55, 1);
    c = mix(c, [1, 0.6, 0.16], smooth(0.35, 1, cav + (1 - ao) * 0.4) * 0.55); c = scale(c, 1 - 0.5 * smooth(0.2, 0.6, ridge)); // molten in the depth of a slit, cooler at its lips
    if (main.id === 'flame' && S.look.flame) { // tongues of fire: white-gold at the root, orange, then dying red at the tips
      const t = clamp((y - S.look.flame[0]) / (S.look.flame[1] - S.look.flame[0]) + 0.12 * noise3(X * 5, Y * 3, Z * 5), 0, 1);
      c = mix(mix([1, 0.5, 0.1], [0.95, 0.19, 0.02], smooth(0.05, 0.45, t)), [0.38, 0.03, 0.01], smooth(0.45, 1, t)); em = 0.8 - 0.55 * smooth(0.25, 1, t);
    }
  } else {
    const sk = W('skin'), bo = W('bone'), me = W('metal'), le = W('leather'), cl = W('cloth'), ha = W('hair'), wo = W('wood'), ch = W('chitin'), we = W('wet');
    const org = me > 0.5 ? 0 : 1;
    // broad value breakup, as on the crowd model
    c = scale(c, 1 + bc.mottle * (1 + org) * fbm((x * 9.9) / H, (y * 9.9) / H, (z * 9.9) / H, 2) + org * bc.mottle * 1.3 * fbm((x * 22) / H + 7, (y * 22) / H, (z * 22) / H, 2));
    if (sk > 0.02) {
      let s = c; const u = hr;
      const net = worley(X * 5.6 + 0.35 * noise3(X * 7, Y * 7, Z * 7), Y * 7.5, Z * 5.6), groove = smooth(0.2, 0, net[1] - net[0]) * keep(0.17 * u, ts) * smooth(-0.25, 0.45, noise3(X * 1.6 + 9, Y * 1.6, Z * 1.6)) * scalp(S, y);
      const blot = fbm(X * 1.9 + 4, Y * 1.9, Z * 1.9, 3);
      s = mix(s, mulc(s, [1.18, 0.86, 0.72]), smooth(0.05, 0.5, blot) * 0.6 * S.look.blotch); // blood under thin skin
      s = mix(s, mulc(s, [0.72, 0.86, 0.92]), smooth(-0.05, -0.5, blot) * 0.6 * S.look.blotch); // cold bruised zones
      const sp = worley(X * 6.5 + 2, Y * 6.5, Z * 6.5); if (sp[2] < 0.3) s = scale(s, 1 - 0.38 * smooth(0.26, 0.12, sp[0]) * keep(0.12 * u, ts)); // age spots
      s = mulc(s, mix([1, 1, 1], [0.66, 0.55, 0.52], groove * 0.55));
      const fo = -folds(S, x, y, z, ts) / 0.028; if (fo > 0) s = mulc(s, mix([1, 1, 1], [0.5, 0.36, 0.34], clamp(fo, 0, 1) * 0.65));
      if (S.look.warts) { const w = worley(X * 2.1 + 3, Y * 2.1, Z * 2.1); if (w[2] < S.look.warts) s = mix(s, mulc(s, [1.35, 0.95, 0.8]), smooth(0.22, 0.08, w[0]) * 0.8); }
      if (main.id === 'membrane') { const v = smooth(0.09, 0, Math.abs(noise3(X * 2.2, Y * 2.2, Z * 2.2))); s = mix(s, mulc(s, [0.35, 0.25, 0.3]), v * 0.8); }
      if (S.face) {
        const F = S.face, dy = (y - F.m[1]) / u, ax = Math.abs(x) / u, dz = (z - F.m[2]) / u;
        const inFace = smooth(-0.9, -0.35, dz) * smooth(1.6, 1.0, Math.abs(dy)) * smooth(1.2, 0.9, ax);
        // nose, cheeks and lips run red; the eye sockets sink into dark plum
        const nose = smooth(0.26, 0.1, ax) * smooth(-0.75, -0.4, dy) * smooth(0.05, -0.15, dy) * smooth(0.2, 0.6, dz);
        const cheek = Math.exp(-(((ax - 0.52) / 0.2) ** 2 + ((dy + 0.32) / 0.2) ** 2));
        s = mix(s, mix(mulc(s, [1.25, 0.72, 0.62]), lin(S.look.flush), 0.35), inFace * clamp(nose * 0.75 + cheek * 0.45, 0, 0.8));
        for (const q of S.eyes) { const d = Math.hypot((x - q.c[0]) * 0.85, (y - q.c[1]) * 1.15, (z - q.c[2]) * 0.6) / q.r; s = mulc(s, mix([1, 1, 1], [0.3, 0.2, 0.22], smooth(2.7, 1.15, d) * 0.85)); }
      }
      c = mix(c, s, sk); rough = rough * (1 - sk) + sk * clamp(rough - 0.14 * smooth(-0.1, 0.5, fbm(X * 2.5, Y * 2.5, Z * 2.5 + 8, 2)) + groove * 0.12, 0.38, 0.82);
    }
    if (bo > 0.02) {
      const crack = smooth(0.045, 0, Math.abs(noise3(X * 2.6 + 11, Y * 1.7, Z * 2.6))) * smooth(-0.1, 0.35, noise3(X * 1.3, Y * 1.3, Z * 1.3 + 4)), g = noise3(X * 13, Y * 3.2, Z * 13);
      let s = mix(c, mulc(c, S.look.cold ? [0.62, 0.74, 0.84] : [0.72, 0.52, 0.3]), smooth(-0.15, 0.45, fbm(X * 2.2, Y * 2.2, Z * 2.2, 3)) * 0.6); // old yellow stain
      s = scale(s, 1 + 0.14 * g); s = mulc(s, mix([1, 1, 1], S.look.cold ? [0.14, 0.18, 0.24] : [0.2, 0.13, 0.08], crack * 0.85));
      c = mix(c, s, bo); const tth = /^(tooth|tusk)$/.test(main.id); s = mix(s, mulc(s, S.look.cold ? [0.26, 0.33, 0.42] : [0.36, 0.26, 0.17]), clamp(cav * 1.5 + (1 - ao) * 0.9, 0, 0.85) * (tth ? 0.35 : 1)); if (tth) s = scale(s, 1.3); c = mix(c, s, bo); // grime between teeth and in every hollow
      rough = rough * (1 - bo) + bo * clamp(rough + 0.12 + 0.12 * g, 0.5, 0.9);
    }
    if (me > 0.02) {
      const sc = scratch(X, Y, Z), pt = pits(X, Y, Z), ru = smooth(0.16, 0.5, 0.75 * fbm(X * 2.4 + 6, Y * 2.4, Z * 2.4, 3) + cav * 1.1 + (1 - ao) * 0.35 - ridge * 0.5); // rust gathers in seams and round rivets
      let s = scale(c, 0.95 + 0.4 * fbm(X * 1.6, Y * 1.6, Z * 1.6, 2) + 0.14 * noise3(X * 9, Y * 1.6, Z * 9));
      s = mix(s, mix(lin(0x5e2f16), lin(0x2c170d), 0.5 + 0.5 * noise3(X * 7, Y * 7, Z * 7)), ru * 0.62 + pt * 0.3);
      s = mix(s, scale([0.62, 0.63, 0.66], 0.9), clamp(sc * 0.6 * (1 - ru) + smooth(0.12, 0.42, ridge + 0.12 * noise3(X * 7, Y * 7, Z * 7)) * (main.id === 'plate' ? 0.42 : 0.85), 0, 0.9)); // bright bare edges (blackened plate only greys)
      if (/^(trim|brass)$/.test(main.id)) s = mulc(s, mix([1, 1, 1], [0.3, 0.2, 0.12], engrave(X, Y, Z) * keep(0.11 * hr, ts) * 0.75)); // dark in the engraving
      c = mix(c, s, me); rough = rough * (1 - me) + me * clamp(rough + ru * 0.4 - sc * 0.1 - ridge * 0.15 + 0.12 * noise3(X * 5, Y * 5, Z * 5), 0.22, 0.82); metal *= 1 - 0.75 * ru * me;
    }
    if (le > 0.02) {
      const w = worley(X * 11, Y * 11, Z * 11), g = smooth(0.16, 0, w[1] - w[0]) * keep(0.09 * hr, ts), cr = smooth(0.06, 0, Math.abs(noise3(X * 2.4, Y * 5, Z * 2.4)));
      let s = mulc(c, mix([1, 1, 1], [0.5, 0.42, 0.38], g * 0.5 + cr * 0.5)); s = mix(s, mix(scale(s, 1.9), lin(0xa87a4c), 0.35), clamp(ridge * 1.3 + 0.35 * smooth(0.1, 0.5, noise3(X * 4, Y * 4, Z * 4)), 0, 0.7));
      c = mix(c, s, le); rough = rough * (1 - le) + le * clamp(rough - ridge * 0.25, 0.45, 0.82);
    }
    if (cl > 0.02) {
      const weave = (S.look.weave ?? 1) * Math.sin((X + Z * 0.8) * 104) * Math.sin(Y * 104) * keep(0.06 * hr, ts), st = smooth(0.05, 0.5, fbm(X * 1.7, Y * 1.7, Z * 1.7 + 2, 3));
      let s = scale(c, 1 + 0.13 * weave + 0.25 * fbm(X * 9, Y * 1.5, Z * 9, 2)); s = mulc(s, mix([1, 1, 1], [0.42, 0.38, 0.36], st * 0.6)); s = mix(s, scale(s, 1.7), ridge * 0.8);
      c = mix(c, s, cl);
      if (main.rag) { c[1] = Math.min(c[1], c[0] / 3.4); rough = 0.92; } // stays inside the shader's cloth-palette mask
    }
    if (ha > 0.02) { const g = noise3(X * 24, Y * 4, Z * 24) * keep(0.045 * hr, ts), l = Math.abs(noise3(X * 9, Y * 2.2, Z * 9)); let s = scale(c, main.id === 'fur' ? 0.78 + 0.5 * l + 0.35 * g : 0.55 + 0.9 * l + 0.45 * g); s = mix(s, scale(s, 2.2), smooth(0.35, 0.6, l) * 0.5); c = mix(c, s, ha); if (!main.rag) rough = Math.min(rough, 0.82); }
    if (wo > 0.02) { const g = noise3(X * 12, Y * 12, Z * 2.2), k = smooth(0.07, 0, Math.abs(noise3(X * 6, Y * 6, Z * 1.1 + 3))); const s = mulc(scale(c, 1 + 0.4 * g), mix([1, 1, 1], [0.3, 0.24, 0.2], k * 0.8)); c = mix(c, mix(s, scale(s, 1.7), ridge), wo); }
    if (ch > 0.02) {
      const w = worley(X * 2.6, Y * 2.6, Z * 2.6), seam = smooth(0.09, 0, w[1] - w[0]);
      let s = scale(c, 0.8 + 0.3 * w[2] + 0.2 * noise3(X * 4, Y * 18, Z * 4)); s = mulc(s, mix([1, 1, 1], [0.24, 0.22, 0.3], seam * 0.8)); s = mix(s, mulc(s, [0.7, 0.95, 1.35]), smooth(0, 0.5, noise3(X * 1.2, Y * 1.2, Z * 1.2)) * 0.6); s = mix(s, mix(scale(s, 1.6), [0.6, 0.62, 0.6], 0.25), ridge);
      c = mix(c, s, ch); rough = rough * (1 - ch) + ch * clamp(0.36 + seam * 0.35 + 0.15 * noise3(X * 6, Y * 6, Z * 6), 0.24, 0.8);
    }
    if (we > 0.02) { c = mix(c, scale(c, 0.8 + 0.5 * noise3(X * 8, Y * 8, Z * 8)), we); rough = rough * (1 - we) + we * 0.34; }
    if (main.rag) { c[1] = Math.min(c[1], c[0] / 3.4); rough = 0.92; }
    // hand-painted light: crevices sink into a warm (or cool) dark, planes that turn out catch a lighter, yellower stroke
    const dk = clamp(cav * bc.dirt * 1.05, 0, 0.8), dt = S.look.cold ? [0.26, 0.32, 0.42] : T.cavCool ? [0.36, 0.31, 0.32] : [0.36, 0.25, 0.21];
    c = mix(c, mulc(c, dt), dk);
    const lt = clamp(ridge * (0.35 + bc.wear) * (me > 0.5 ? 0.3 : 0.9), 0, 0.6), L = lumi(c);
    c = mix(c, [c[0] * 1.35 + L * 0.35 + 0.025, c[1] * 1.3 + L * 0.3 + 0.02, c[2] * 1.15 + L * 0.2 + 0.012], lt);
    const stroke = 1 + 0.1 * noise3(X * 6 + 2 * noise3(X * 2, Y * 2, Z * 2), Y * 2.2, Z * 6);
    const HC = HEAD[S.kind], lit = S.look.cold && bo > 0.5 && Math.hypot(x - HC.c[0], y - HC.c[1], z - HC.c[2]) < hr * 1.1; if (lit) c = scale(c, 1.7); // the skull shows in the depth of its cowl
    const clean = lit || main.id === 'tooth' || main.id === 'tusk', aoK = (clean ? 0.7 : 0.38) + (clean ? 0.3 : 0.62) * ao, gLo = Math.min(T.gradLo ?? 0.55, 0.45), gHi = Math.max(T.gradHi ?? 1.2, 1.25);
    const k = aoK * stroke * (gLo + (gHi - gLo) * smooth(0.02 * H, (T.gradTop ?? 0.85) * H, y)) * (1 + 0.16 * n[1]);
    c = [c[0] * k * (0.85 + 0.15 * aoK), c[1] * k, c[2] * k * (0.95 + 0.05 * aoK)];
  }
  if (!eye && S.look.pupil === 'none' && !(bc.emis > 0)) for (const q of S.eyes) { // the ember lights its own socket
    const d = Math.hypot(x - q.c[0], y - q.c[1], z - q.c[2]) / q.r, f = smooth(2.8, 0.9, d) ** 2 * clamp(0.35 - dot(n, norm([x - q.c[0], y - q.c[1], z - q.c[2]])) * 0.65, 0.1, 1);
    if (f > 0.01) { const hot = scale(q.col, 1 / Math.max(...q.col)); c = mix(c, hot, f * 0.4); em = Math.max(em, f * 0.26); }
  }
  // fires burning inside the figure light what stands round them: [x, y, z, radius]
  if (!(bc.emis > 0)) for (const [fx, fy, fz, fr] of S.look.fires ?? []) {
    const v = [x - fx, y - fy, z - fz], d = Math.hypot(...v) / fr, f = smooth(2.6, 0.7, d) * clamp(0.55 - dot(nd, norm(v)) * 0.75, 0.05, 1);
    if (f > 0.01) { c = mix(c, [1, 0.3, 0.05], f * 0.55); em = Math.max(em, f * 0.4); }
  }
  // molten cracks in demon hide: thin branching lines, white-gold in the core, scorched at the lips
  if (S.look.cracks && W('skin') > 0.5) {
    const q = Math.abs(noise3(X * 1.5 + 0.3 * noise3(X * 5, Y * 5, Z * 5), Y * 1.1, Z * 1.5)), on = smooth(-0.15, 0.2, noise3(X * 0.7 + 3, Y * 0.7, Z * 0.7)), core = smooth(0.035, 0.008, q) * on, lip = smooth(0.13, 0.03, q) * on;
    c = mix(c, scale(c, 0.25), lip * 0.8); c = mix(c, mix([1, 0.2, 0.02], [1, 0.62, 0.2], smooth(0.4, 1, core)), core); em = Math.max(em, core * 0.85, lip * 0.06);
  }
  return pack(c, nd, n0, g, ao, rough, metal, em);
}

/** Bytes of one texel. The normal goes into the frame the shader rebuilds from the UV derivatives (T, B in the plane of n0). */
function pack(c, nd, n0, g, ao, rough, metal, em) {
  const nz = dot(nd, n0), tt = dot(g.T, g.T), bb = dot(g.B, g.B), tb = dot(g.T, g.B), dT = dot(nd, g.T), dB = dot(nd, g.B), dd = tt * bb - tb * tb;
  let tx = 0, ty = 0;
  if (dd > 1e-6) { tx = (dT * bb - dB * tb) / dd; ty = (dB * tt - dT * tb) / dd; }
  const zz = Math.max(nz, 0.15), l = Math.hypot(tx, ty, zz) || 1;
  const B = (v) => Math.round(clamp(v, 0, 1) * 255);
  return [B(srgb(clamp(c[0], 0, 1))), B(srgb(clamp(c[1], 0, 1))), B(srgb(clamp(c[2], 0, 1))), B((tx / l) * 0.5 + 0.5), B((ty / l) * 0.5 + 0.5), B(ao), B(rough), B(metal), B(em)];
}

/** One texel of a fur lock: strands running down it, dark at the root and parted edges, sun-bleached toward the tip. */
export function shadeLock(S, p, n0, g) {
  const [u, v, id] = g.lk, sd = id * 7.31, m = S.T.locks[Math.round(id) - 1].mat, f = (x) => noise3(x * 5.5 + sd, v * 1.3 + sd, id) + 0.6 * noise3(x * 13 + sd, v * 2.1, id * 1.7);
  const h = f(u), sl = clamp((f(u + 0.03) - h) / 0.03, -9, 9) * 0.085;
  const nd = norm([0, 1, 2].map((c) => n0[c] - g.side[c] * sl));
  let c = scale(m.paint ? m.paint(p[0], p[1], p[2], m.c) : m.c, 1 + 0.3 * noise3(id * 1.9, 3.3, 0.5));
  if (classOf(m) === 'cloth') { // a torn ribbon of shroud: long soft folds, grime in streaks, bleached and thin at the frayed end
    const fold = (x) => noise3(x * 1.7 + sd, v * 1.1, id * 0.7) + 0.35 * noise3(x * 6 + sd, v * 9, id), h2 = fold(u), sl2 = clamp((fold(u + 0.04) - h2) / 0.04, -6, 6) * 0.16;
    c = scale(c, (0.74 + 0.45 * h2) * (0.72 + 0.4 * smooth(0, 0.35, v)));
    c = mix(c, mulc(c, [0.34, 0.4, 0.5]), smooth(0.05, 0.55, noise3(u * 2 + sd, v * 3.1 + 4, id * 1.3)) * 0.65);
    c = mix(c, scale([0.62, 0.8, 0.95], 0.6), smooth(0.6, 1, v) * 0.4 + 0.25 * smooth(0.75, 1, Math.abs(u)));
    return pack(c, norm([0, 1, 2].map((q) => n0[q] - g.side[q] * sl2)), n0, g, 0.6 + 0.4 * smooth(0, 0.4, v), 0.86, 0, 0);
  }
  c = scale(c, (0.72 + 0.42 * h) * (0.5 + 0.8 * smooth(0, 0.65, v)) * (1 - 0.3 * smooth(0.6, 1, Math.abs(u))));
  c = mix(c, mix(scale(c, 1.55), [0.5, 0.4, 0.27], 0.25), smooth(0.55, 1, v) * 0.55 + clamp(h, 0, 1) * 0.15);
  return pack(c, nd, n0, g, 0.45 + 0.55 * smooth(0, 0.5, v), 0.8, 0, 0);
}
