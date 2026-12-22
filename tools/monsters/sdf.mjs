// Signed-distance sculpting kit for the horde monsters (Node, no dependencies).
//
// A model is a list of PARTS; each part is an ordered list of primitives combined with smooth CSG. Every
// primitive carries a bone (for skinning) and a material (for vertex paint); both are blended across smooth
// unions exactly like the distance (smooth-min mixes the attributes), so a forearm melting into a hand gets
// a soft weight transition and a skin colour that grades into the glove.
//
// Coordinates: metres, Y up, +Z forward (the face), +X = the character's LEFT (glTF / UAL convention).
// Parts are polygonised on their own (surface nets, ./mesh.mjs), so hard props (pauldrons, blades) can sit
// over skin without being merged into it.

// ------------------------------------------------------------------ small vector helpers
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** Rotation matrix (row-major 3×3) from XYZ euler radians (three.js 'XYZ' order). */
export function eul(rx = 0, ry = 0, rz = 0) {
  const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
  return [
    cy * cz, -cy * sz, sy,
    cx * sz + sx * sy * cz, cx * cz - sx * sy * sz, -sx * cy,
    sx * sz - cx * sy * cz, sx * cz + cx * sy * sz, cx * cy,
  ];
}
export const mm = (A, B) => {
  const o = new Array(9);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c];
  return o;
};
/** Rotation whose local +Y maps to d; `up` hint fixes the roll (local +Z points toward it). */
export function frameY(d, up = [0, 0, 1]) {
  const y = norm(d);
  let z = sub(up, mul(y, dot(up, y)));
  if (len(z) < 1e-6) z = Math.abs(y[0]) < 0.9 ? cross([1, 0, 0], y) : cross([0, 0, 1], y);
  z = norm(z);
  const x = cross(y, z);
  // columns are the local axes in world space
  return [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]];
}
export const mv = (R, p) => [R[0] * p[0] + R[1] * p[1] + R[2] * p[2], R[3] * p[0] + R[4] * p[1] + R[5] * p[2], R[6] * p[0] + R[7] * p[1] + R[8] * p[2]];
export const mtv = (R, p) => [R[0] * p[0] + R[3] * p[1] + R[6] * p[2], R[1] * p[0] + R[4] * p[1] + R[7] * p[2], R[2] * p[0] + R[5] * p[1] + R[8] * p[2]];

// ------------------------------------------------------------------ noise
const PERM = new Uint8Array(512);
{ let s = 1337; const p = Array.from({ length: 256 }, (_, i) => i); for (let i = 255; i > 0; i--) { s = (s * 16807) % 2147483647; const j = s % (i + 1); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) PERM[i] = p[i & 255]; }
const GX = [1, -1, 1, -1, 1, -1, 1, -1, 0, 0, 0, 0], GY = [1, 1, -1, -1, 0, 0, 0, 0, 1, -1, 1, -1], GZ = [0, 0, 0, 0, 1, 1, -1, -1, 1, 1, -1, -1];
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const gd = (h, a, b, c) => { h %= 12; return GX[h] * a + GY[h] * b + GZ[h] * c; };
/** Perlin gradient noise, about [-1, 1]. */
export function noise3(x, y, z) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
  x -= X; y -= Y; z -= Z;
  const xi = X & 255, yi = Y & 255, zi = Z & 255;
  const u = fade(x), v = fade(y), w = fade(z);
  const A = PERM[xi] + yi, AA = PERM[A] + zi, AB = PERM[A + 1] + zi, B = PERM[xi + 1] + yi, BA = PERM[B] + zi, BB = PERM[B + 1] + zi;
  const l = (a, b, t) => a + (b - a) * t;
  return l(
    l(l(gd(PERM[AA], x, y, z), gd(PERM[BA], x - 1, y, z), u), l(gd(PERM[AB], x, y - 1, z), gd(PERM[BB], x - 1, y - 1, z), u), v),
    l(l(gd(PERM[AA + 1], x, y, z - 1), gd(PERM[BA + 1], x - 1, y, z - 1), u), l(gd(PERM[AB + 1], x, y - 1, z - 1), gd(PERM[BB + 1], x - 1, y - 1, z - 1), u), v),
    w);
}
export function fbm(x, y, z, oct = 3) {
  let s = 0, a = 1, f = 1, n = 0;
  for (let o = 0; o < oct; o++) { s += a * noise3(x * f + o * 31.7, y * f, z * f); n += a; a *= 0.5; f *= 2.03; }
  return s / n;
}
export const hash3 = (x, y, z) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** Worley: [F1, F2, cell hash] at p (cell size 1). */
export function worley(x, y, z) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
  let f1 = 9, f2 = 9, id = 0;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
    const cx = X + i, cy = Y + j, cz = Z + k;
    const px = cx + hash3(cx + 17, cy, cz), py = cy + hash3(cx, cy + 31, cz), pz = cz + hash3(cx, cy, cz + 47);
    const dx = px - x, dy = py - y, dz = pz - z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d < f1) { f2 = f1; f1 = d; id = hash3(cx, cy, cz); } else if (d < f2) f2 = d;
  }
  return [f1, f2, id];
}

// ------------------------------------------------------------------ smooth CSG (polynomial, with mix factor)
/** smooth min; returns d and writes the weight of b into H[0] */
const H = [0];
export function smin(a, b, k) {
  if (k <= 0) { H[0] = a < b ? 0 : 1; return a < b ? a : b; }
  const h = clamp(0.5 + (0.5 * (a - b)) / k, 0, 1);
  H[0] = h;
  return b + (a - b) * (1 - h) - k * h * (1 - h);
}
export function smax(a, b, k) {
  if (k <= 0) { H[0] = a > b ? 0 : 1; return a > b ? a : b; }
  const h = clamp(0.5 - (0.5 * (a - b)) / k, 0, 1);
  H[0] = h;
  return b + (a - b) * (1 - h) + k * h * (1 - h);
}

// ------------------------------------------------------------------ primitive distance functions (local space)
function roundCone(px, py, pz, a, b, r1, r2, ba, l2, rr, a2, il2) {
  const pax = px - a[0], pay = py - a[1], paz = pz - a[2];
  const y = pax * ba[0] + pay * ba[1] + paz * ba[2], z = y - l2;
  const xx = pax * l2 - ba[0] * y, xy = pay * l2 - ba[1] * y, xz = paz * l2 - ba[2] * y;
  const x2 = xx * xx + xy * xy + xz * xz, y2 = y * y * l2, z2 = z * z * l2;
  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
  if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
  return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
}
function ellipsoid(x, y, z, r) {
  const k0 = Math.hypot(x / r[0], y / r[1], z / r[2]);
  const k1 = Math.hypot(x / (r[0] * r[0]), y / (r[1] * r[1]), z / (r[2] * r[2]));
  return k1 > 1e-12 ? (k0 * (k0 - 1)) / k1 : -Math.min(r[0], r[1], r[2]);
}
function roundBox(x, y, z, b, r) {
  const qx = Math.abs(x) - b[0] + r, qy = Math.abs(y) - b[1] + r, qz = Math.abs(z) - b[2] + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
}

// ------------------------------------------------------------------ displacement presets (fn(p) -> metres, positive = inward)
export const DISP = {
  /** lumpy flesh */
  flesh: (amp, freq) => (x, y, z) => amp * fbm(x * freq, y * freq, z * freq, 2),
  /** warts / pustules: raised worley bumps */
  warts: (amp, freq) => (x, y, z) => { const f1 = worley(x * freq, y * freq, z * freq)[0]; const t = Math.max(0, 1 - f1 * 2.4); return -amp * t * t; },
  /** rough stone / hammered iron: cell plates with cracks */
  stone: (amp, freq) => (x, y, z) => { const w = worley(x * freq, y * freq, z * freq); return amp * Math.max(0, 0.15 - (w[1] - w[0])) * 6 + amp * 0.35 * fbm(x * freq * 2.2, y * freq * 2.2, z * freq * 2.2, 2); },
  /** fur / shag: streaks running down Y */
  fur: (amp, freq) => (x, y, z) => -amp * Math.abs(noise3(x * freq, y * freq * 0.22, z * freq)) - amp * 0.4 * noise3(x * freq * 2.7, y * freq * 0.5, z * freq * 2.7),
  /** scales / chitin plates (raised cells) */
  scales: (amp, freq) => (x, y, z) => { const w = worley(x * freq, y * freq, z * freq); return amp * (1 - Math.min(1, (w[1] - w[0]) * 5)); },
  /** cloth folds hanging down Y */
  folds: (amp, freq) => (x, y, z) => amp * (Math.sin((x + z * 0.7) * freq + 2.0 * noise3(x * 4, y * 1.5, z * 4)) * 0.6 + 0.4 * noise3(x * freq * 0.6, y * freq * 0.15, z * freq * 0.6)),
  /** wrinkled hide: fine anisotropic noise */
  hide: (amp, freq) => (x, y, z) => amp * (Math.abs(noise3(x * freq, y * freq * 2.2, z * freq)) - 0.25),
  sum: (...fs) => (x, y, z) => { let s = 0; for (const f of fs) s += f(x, y, z); return s; },
  scale: (k, f) => (x, y, z) => k * f(x, y, z),
  /** fade a displacement by a function of position (e.g. only below the waist) */
  mask: (m, f) => (x, y, z) => { const w = m(x, y, z); return w > 0 ? w * f(x, y, z) : 0; },
};

// ------------------------------------------------------------------ materials
/**
 * Material: base colour (sRGB hex), roughness r, metalness m, emissive e, optional paint(x,y,z,base)->linear rgb,
 * wear (convex edge highlight), dirt (cavity darkening), sss (warm translucency tint in thin areas).
 */
export function mat(hex, o = {}) {
  return { c: hexLin(hex), r: o.r ?? 0.7, m: o.m ?? 0, e: o.e ?? 0, paint: o.paint ?? null, wear: o.wear ?? (o.m ? 0.7 : 0.25), dirt: o.dirt ?? 0.7, name: o.name ?? '', id: o.id ?? '', rag: !!o.rag };
}
export function hexLin(h) {
  const s = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return [s((h >> 16) & 255), s((h >> 8) & 255), s(h & 255)];
}

// ------------------------------------------------------------------ primitives
/**
 * Common options:
 *   bone   joint name the surface is skinned to
 *   mat    material (from mat())
 *   k      blend radius with what came before (0 = hard union)
 *   op     'add' (default) | 'sub' | 'int'
 *   disp   displacement fn(x,y,z) -> metres (positive = inward); dispAmp bounds it
 *   kit    instance kit mask (1..15): shown only on instances whose kit bit is set
 *   bar    (caps) a thin shaft: decimation breaks it, so both crowd meshes get a plain four-sided bar this wide instead
 *   P.blade / Part crowd: thin plates with an exact outline, which both crowd meshes keep corner by corner (build.mjs, addBars)
 *   matK   colour blend radius when it should differ from k (sharp paint line on a soft shape)
 */
function prim(kind, dist, bounds, o) {
  if (o.op && o.op !== 'add' && o.disp && !o.dispAmp) o.dispAmp = 0.02;
  return { kind, dist, bounds, bone: o.bone ?? 'pelvis', mat: o.mat ?? null, k: o.k ?? 0, op: o.op ?? 'add', disp: o.disp ?? null, dispAmp: o.dispAmp ?? 0, kit: o.kit ?? 0, matK: o.matK, bar: o.bar ?? 0 };
}
const bS = (c, r) => [c[0] - r, c[1] - r, c[2] - r, c[0] + r, c[1] + r, c[2] + r];

/** An exact plate for the crowd meshes: outline corners (one material each) and its two middles, front and back. */
export const plate = (pts, hubs, mats, hubMat, o) => ({ pts, hubs, mats, hubMat, bone: o.bone, kit: o.kit ?? 0 });

export const P = {
  sphere: (c, r, o = {}) => prim('sphere', (x, y, z) => Math.hypot(x - c[0], y - c[1], z - c[2]) - r, bS(c, r), o),
  /** round cone / capsule from a (radius ra) to b (radius rb) */
  cap: (a, b, ra, rb = ra, o = {}) => {
    const L = len(sub(b, a));
    if (Math.abs(ra - rb) >= L * 0.98) { if (ra > rb) rb = ra - L * 0.98; else ra = rb - L * 0.98; }
    const ba = sub(b, a), l2 = dot(ba, ba), rr = ra - rb, a2 = l2 - rr * rr, il2 = 1 / l2;
    const r = Math.max(ra, rb);
    const q = prim('cap', (x, y, z) => roundCone(x, y, z, a, b, ra, rb, ba, l2, rr, a2, il2),
      [Math.min(a[0], b[0]) - r, Math.min(a[1], b[1]) - r, Math.min(a[2], b[2]) - r, Math.max(a[0], b[0]) + r, Math.max(a[1], b[1]) + r, Math.max(a[2], b[2]) + r], o);
    if (q.bar) q.axis = [a, b];
    return q;
  },
  /** ellipsoid at c, radii r, rotation R (from eul / frameY) */
  ell: (c, r, R = null, o = {}) => {
    const m = Math.max(...r);
    if (o.mat?.e > 0) return Object.assign(P.ell_(c, r, R, m, o), { radii: r }); // glowing eyes: the close-up painter needs the shape
    return P.ell_(c, r, R, m, o);
  },
  ell_: (c, r, R, m, o) => {
    if (!R) return prim('ell', (x, y, z) => ellipsoid(x - c[0], y - c[1], z - c[2], r), bS(c, m), o);
    return prim('ell', (x, y, z) => { const dx = x - c[0], dy = y - c[1], dz = z - c[2]; return ellipsoid(R[0] * dx + R[3] * dy + R[6] * dz, R[1] * dx + R[4] * dy + R[7] * dz, R[2] * dx + R[5] * dy + R[8] * dz, r); }, bS(c, m), o);
  },
  /** rounded box at c, half extents b, rotation R, corner radius rr */
  box: (c, b, R = null, rr = 0.01, o = {}) => {
    const m = Math.hypot(...b);
    if (!R) return prim('box', (x, y, z) => roundBox(x - c[0], y - c[1], z - c[2], b, rr), bS(c, m), o);
    return prim('box', (x, y, z) => { const dx = x - c[0], dy = y - c[1], dz = z - c[2]; return roundBox(R[0] * dx + R[3] * dy + R[6] * dz, R[1] * dx + R[4] * dy + R[7] * dz, R[2] * dx + R[5] * dy + R[8] * dz, b, rr); }, bS(c, m), o);
  },
  /** torus around local Y at c (rotation R), ring radius Rr, tube r; sq = [sx, sz] ring squash */
  torus: (c, Rr, r, R = null, o = {}, sq = [1, 1]) => {
    const m = Rr * Math.max(sq[0], sq[1]) + r * 1.5;
    const s = Math.min(sq[0], sq[1]);
    return prim('torus', (x, y, z) => {
      let dx = x - c[0], dy = y - c[1], dz = z - c[2];
      if (R) { const lx = R[0] * dx + R[3] * dy + R[6] * dz, ly = R[1] * dx + R[4] * dy + R[7] * dz, lz = R[2] * dx + R[5] * dy + R[8] * dz; dx = lx; dy = ly; dz = lz; }
      const q = (Math.hypot(dx / sq[0], dz / sq[1]) - Rr) * s;
      return Math.hypot(q, dy) - r;
    }, bS(c, m), o);
  },
  /** thin blade with the outline pts ([across, along, honed?] from c, star-shaped around hub [across, along]), flat in the
   *  XZ plane (flat 'y') or the YZ plane (flat 'x'), half as thick as th at its rim. o.edge: material of the honed corners */
  blade: (c, pts, hub, th, flat, o = {}) => {
    const at = (w, l, n) => (flat === 'y' ? [c[0] + w, c[1] + n, c[2] + l] : [c[0] + n, c[1] + w, c[2] + l]), W = pts.map((p) => p[0]), Z = pts.map((p) => p[1]);
    const lo = at(Math.min(...W), Math.min(...Z), -th), hi = at(Math.max(...W), Math.max(...Z), th);
    const q = prim('fn', (x, y, z) => {
      const w = flat === 'y' ? x - c[0] : y - c[1], n = flat === 'y' ? y - c[1] : x - c[0], l = z - c[2];
      let d = Infinity, inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [ax, ay] = pts[i], ex = pts[j][0] - ax, ey = pts[j][1] - ay, t = clamp(((w - ax) * ex + (l - ay) * ey) / (ex * ex + ey * ey), 0, 1);
        d = Math.min(d, Math.hypot(w - ax - ex * t, l - ay - ey * t));
        if (ay > l !== pts[j][1] > l && w < (ex * (l - ay)) / ey + ax) inside = !inside;
      }
      return Math.max(inside ? -d : d, Math.abs(n) - th * (inside ? 0.5 + 0.5 * Math.min(1, d / (th * 3)) : 0.5));
    }, [...lo, ...hi], o);
    q.plate = plate(pts.map(([w, l]) => at(w, l, 0)), [at(...hub, th), at(...hub, -th)], pts.map((p) => (p[2] && o.edge) || o.mat), o.mat, o);
    return q;
  },
  /** half-space: inside where dot(p - c, n) < 0. Use op:'int' to clip, 'sub' to carve. */
  plane: (c, n, o = {}) => { const nn = norm(n); return prim('plane', (x, y, z) => (x - c[0]) * nn[0] + (y - c[1]) * nn[1] + (z - c[2]) * nn[2], [-1e3, -1e3, -1e3, 1e3, 1e3, 1e3], o); },
  /** custom distance; bounds required */
  fn: (f, bounds, o = {}) => prim('fn', f, bounds, o),
};

/** Tapered chain of round cones through points (horn, tusk, claw, tail, finger). */
export function chain(pts, r0, r1, o = {}) {
  const out = [];
  const n = pts.length - 1;
  for (let i = 0; i < n; i++) {
    const ra = r0 + (r1 - r0) * (i / n), rb = r0 + (r1 - r0) * ((i + 1) / n);
    out.push(P.cap(pts[i], pts[i + 1], ra, rb, { ...o, k: i === 0 ? (o.k ?? 0) : (o.kc ?? Math.min(ra, rb) * 0.3) }));
  }
  return out;
}
/** Quadratic Bezier points */
export function bez(a, b, c, n = 6) { const o = []; for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; o.push([u * u * a[0] + 2 * u * t * b[0] + t * t * c[0], u * u * a[1] + 2 * u * t * b[1] + t * t * c[1], u * u * a[2] + 2 * u * t * b[2] + t * t * c[2]]); } return o; }
/** Cubic Bezier points */
export function bez3(a, b, c, d, n = 8) { const o = []; for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; o.push([0, 1, 2].map((k) => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k])); } return o; }

// ------------------------------------------------------------------ parts
/**
 * A part: ordered primitives, polygonised as one surface.
 * Options: voxel (m), smooth (weight smoothing passes), share (fraction of the LOD budget), floor (clip y < 0),
 *          rigid: bone (every vertex weight 1 to it), ghostFade (alpha by height for robes).
 */
export class Part {
  constructor(name, o = {}) { this.name = name; this.prims = []; this.o = o; }
  add(...ps) { for (const p of ps.flat(4)) if (p) this.prims.push(p); return this; }
  /** mirrored add: f(s, side) with s = +1 left (+X, '_l') and -1 right ('_r') */
  pair(f) { this.add(f(1, 'l')); this.add(f(-1, 'r')); return this; }
  bounds() {
    const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (const p of this.prims) {
      if (p.op !== 'add') continue;
      const m = p.k + Math.abs(p.dispAmp) + 0.002;
      for (let c = 0; c < 3; c++) { b[c] = Math.min(b[c], p.bounds[c] - m); b[c + 3] = Math.max(b[c + 3], p.bounds[c + 3] + m); }
    }
    if (this.o.floor !== false) b[1] = Math.max(b[1], -0.01);
    return b;
  }
  /** distance only, over a culled primitive list */
  dist(x, y, z, list = this.prims) {
    let d = 1e9;
    for (let i = 0; i < list.length; i++) {
      const q = list[i];
      let di = q.dist(x, y, z);
      if (q.disp) di += q.disp(x, y, z);
      if (q.op === 'add') d = q.k > 0 ? smin(d, di, q.k) : (di < d ? di : d);
      else if (q.op === 'sub') d = q.k > 0 ? smax(d, -di, q.k) : (-di > d ? -di : d);
      else d = q.k > 0 ? smax(d, di, q.k) : (di > d ? di : d);
    }
    if (this.o.floor !== false) d = Math.max(d, -y); // nothing below the ground
    return d;
  }
  /**
   * Distance + blended attributes at a point: bone weights (Map name -> w), material weights (Map mat -> w), kit.
   * Carving primitives with a material paint the carved surface (eye sockets, mouths).
   */
  attrs(x, y, z) {
    let d = 1e9, first = true;
    const bones = new Map(), mats = new Map();
    let kit = 0, kitW = 0;
    const blend = (map, key, h) => {
      if (h <= 0) return;
      for (const [k, w] of map) map.set(k, w * (1 - h));
      map.set(key, (map.get(key) ?? 0) + h);
    };
    for (const q of this.prims) {
      let di = q.dist(x, y, z);
      if (q.disp) di += q.disp(x, y, z);
      const prev = d;
      let h;
      if (q.op === 'add') { d = q.k > 0 ? smin(d, di, q.k) : Math.min(d, di); h = q.k > 0 ? H[0] : (di < prev ? 1 : 0); }
      else if (q.op === 'sub') { d = q.k > 0 ? smax(d, -di, q.k) : Math.max(d, -di); h = q.k > 0 ? H[0] : (-di > prev ? 1 : 0); }
      else { d = q.k > 0 ? smax(d, di, q.k) : Math.max(d, di); h = 0; }
      if (first && q.op === 'add') { h = 1; first = false; }
      let hm = h;
      if (q.matK !== undefined) hm = q.op === 'add' ? clamp(0.5 + (0.5 * (prev - di)) / Math.max(1e-6, q.matK), 0, 1) : clamp(0.5 + (0.5 * (-di - prev)) / Math.max(1e-6, q.matK), 0, 1);
      if (q.mat) blend(mats, q.mat, hm);
      if (q.op === 'add') {
        blend(bones, q.bone, h);
        kitW = kitW * (1 - h) + h; if (h > 0.5) kit = q.kit;
      }
    }
    return { d, bones, mats, kit };
  }
}
