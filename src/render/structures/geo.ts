// Procedural geometry kit for structures: chamfered stone blocks, crystals, shingled roofs, glyphs…
// Everything is accumulated into one `GeoBuilder` per static part and merged into a single
// BufferGeometry with per-vertex material channels (see materials.ts):
//   color (vec3, linear albedo) · mat (vec4: roughness, metalness, emissive strength, heat mask)
//   ecol (vec4: emissive colour rgb, sway weight for cloth)
import * as THREE from 'three/webgpu';
import { runNow } from '../../perf/scheduler';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';

export interface Paint {
  c: number; // albedo (sRGB hex)
  r?: number; // roughness (default 0.85)
  m?: number; // metalness (default 0)
  e?: number; // emissive strength (default 0)
  ec?: number; // emissive colour (sRGB hex), defaults to albedo
  h?: number; // heat mask 0..1 (glows red-hot with tower heat)
  s?: number; // cloth sway (weight is multiplied by distance below the anchor; see `swayFrom`)
  j?: number; // per-face colour jitter amount (0..1), default 0.06
  smooth?: boolean; // keep the geometry's normals instead of flat facets
  vc?: boolean; // use the geometry's baked vertex colours (kit pieces), tinted by `c`
}

/** Small deterministic RNG (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

/** Compose a transform: position, euler rotation (XYZ... applied as 'YXZ' for intuitive yaw), scale. */
export function T(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx): THREE.Matrix4 {
  _e.set(rx, ry, rz, 'YXZ');
  _q.setFromEuler(_e);
  _p.set(x, y, z);
  _s.set(sx, sy, sz);
  return new THREE.Matrix4().compose(_p, _q, _s);
}

const _c = new THREE.Color();
const _tri = new Float64Array(9);
const _nm = new THREE.Matrix3();

interface Block { n: number; room: number; pos: Float32Array; nor: Float32Array; col: Float32Array; mat: Float32Array; ecol: Float32Array }
const block = (room: number): Block => ({ n: 0, room, pos: new Float32Array(room * 3), nor: new Float32Array(room * 3), col: new Float32Array(room * 3), mat: new Float32Array(room * 4), ecol: new Float32Array(room * 4) });
/** the numbers of an attribute as a plain list, three to a corner */
const flatOf = (a: THREE.BufferAttribute): ArrayLike<number> => {
  if (a.array instanceof Float32Array && a.itemSize === 3 && !(a as unknown as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute) return a.array;
  const out = new Float64Array(a.count * 3); for (let i = 0; i < a.count; i++) { out[i * 3] = a.getX(i); out[i * 3 + 1] = a.getY(i); out[i * 3 + 2] = a.getZ(i); } return out;
};

export class GeoBuilder {
  /** corners so far, in blocks: written straight into typed arrays that never move (lists of half a million numbers were slow, and all garbage later) */
  private blocks: Block[] = [];
  /** world-space-ish (builder-local) ambient occlusion: darken near this ground height */
  aoBase = 0;
  aoHeight = 1.4;
  /** cloth sway anchor height: sway weight = s * max(0, anchorY - y) */
  swayFrom = 0;
  /** stack of transforms applied after each part's own matrix */
  private stack: THREE.Matrix4[] = [];
  private rand: () => number;

  constructor(seed = 1) {
    this.rand = rng(seed);
  }

  r() { return this.rand(); }

  push(m: THREE.Matrix4) {
    const top = this.stack.length ? this.stack[this.stack.length - 1].clone().multiply(m) : m.clone();
    this.stack.push(top);
  }
  pop() { this.stack.pop(); }
  top(): THREE.Matrix4 { return this.stack.length ? this.stack[this.stack.length - 1] : new THREE.Matrix4(); }

  add(geo: THREE.BufferGeometry, m: THREE.Matrix4 | null, p: Paint): this {
    let g = geo.index ? geo.toNonIndexed() : geo;
    const full = this.stack.length ? this.stack[this.stack.length - 1].clone() : new THREE.Matrix4();
    if (m) full.multiply(m);
    const posA = g.getAttribute('position') as THREE.BufferAttribute;
    const norA = g.getAttribute('normal') as THREE.BufferAttribute | undefined;
    const colA = p.vc ? (g.getAttribute('color') as THREE.BufferAttribute | undefined) : undefined;
    const n = posA.count;
    _nm.getNormalMatrix(full);
    const base = _c.setHex(p.c);
    const br = base.r, bg = base.g, bb = base.b;
    _c.setHex(p.ec ?? p.c);
    const er = _c.r, eg = _c.g, eb = _c.b;
    const rough = p.r ?? 0.85, metal = p.m ?? 0, emis = p.e ?? 0, heat = p.h ?? 0, sway = p.s ?? 0;
    const jit = p.j ?? 0.06;
    const flat = !p.smooth || !norA;
    const P = flatOf(posA), Q = flat ? null : flatOf(norA!), C = colA ? flatOf(colA) : null, m4 = full.elements, m3 = _nm.elements, t = _tri;
    let to = this.blocks[this.blocks.length - 1];
    if (!to || to.n + n > to.room) this.blocks.push(to = block(Math.max(n, Math.min(16384, to ? to.room * 2 : 128))));
    const { pos, nor, col, mat, ecol } = to;
    let at = to.n, nx = 0, ny = 0, nz = 0;
    for (let i = 0; i < n; i += 3) {
      for (let k = 0; k < 9; k += 3) {
        const x = P[i * 3 + k], y = P[i * 3 + k + 1], z = P[i * 3 + k + 2];
        t[k] = m4[0] * x + m4[4] * y + m4[8] * z + m4[12]; t[k + 1] = m4[1] * x + m4[5] * y + m4[9] * z + m4[13]; t[k + 2] = m4[2] * x + m4[6] * y + m4[10] * z + m4[14];
      }
      if (flat) {
        const ax = t[3] - t[0], ay = t[4] - t[1], az = t[5] - t[2], bx = t[6] - t[0], by = t[7] - t[1], bz = t[8] - t[2];
        nx = ay * bz - az * by; ny = az * bx - ax * bz; nz = ax * by - ay * bx;
        const l = nx * nx + ny * ny + nz * nz;
        if (l < 1e-14) continue; // degenerate
        const k = 1 / Math.sqrt(l); nx *= k; ny *= k; nz *= k;
      }
      const f = 1 + (this.rand() - 0.5) * 2 * jit;
      for (let k = 0; k < 3; k++, at++) {
        const o = (i + k) * 3, v = at * 3, w = at * 4, y = t[k * 3 + 1];
        if (Q) {
          const x = Q[o], yy = Q[o + 1], z = Q[o + 2];
          nx = m3[0] * x + m3[3] * yy + m3[6] * z; ny = m3[1] * x + m3[4] * yy + m3[7] * z; nz = m3[2] * x + m3[5] * yy + m3[8] * z;
          const l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1); nx *= l; ny *= l; nz *= l;
        }
        pos[v] = t[k * 3]; pos[v + 1] = y; pos[v + 2] = t[k * 3 + 2];
        nor[v] = nx; nor[v + 1] = ny; nor[v + 2] = nz;
        // painterly bake: contact darkening near the ground, cavity under overhangs, sky-facing lift
        const hgt = Math.min(1, Math.max(0, (y - this.aoBase) / this.aoHeight));
        const ao = 0.62 + 0.38 * hgt * hgt * (3 - 2 * hgt);
        const face = ny < -0.3 ? 0.62 : ny > 0.5 ? 1.08 : 1;
        const k2 = emis > 0.5 ? 1 : f * ao * face;
        if (C) { col[v] = C[o] * br * k2; col[v + 1] = C[o + 1] * bg * k2; col[v + 2] = C[o + 2] * bb * k2; }
        else { col[v] = br * k2; col[v + 1] = bg * k2; col[v + 2] = bb * k2; }
        mat[w] = rough; mat[w + 1] = metal; mat[w + 2] = emis; mat[w + 3] = heat;
        ecol[w] = er; ecol[w + 1] = eg; ecol[w + 2] = eb; ecol[w + 3] = sway > 0 ? sway * Math.max(0, this.swayFrom - y) : 0;
      }
    }
    to.n = at;
    if (g !== geo) g.dispose();
    return this;
  }

  get vertexCount() { let n = 0; for (const b of this.blocks) n += b.n; return n; }

  build(): THREE.BufferGeometry { return runNow(this.buildJob()); }
  /** the same, an attribute at a time: the fortress has half a million numbers in each */
  *buildJob(): Generator<void, THREE.BufferGeometry> {
    const g = new THREE.BufferGeometry();
    const n = this.vertexCount;
    for (const [name, key, size] of [['position', 'pos', 3], ['normal', 'nor', 3], ['color', 'col', 3], ['mat', 'mat', 4], ['ecol', 'ecol', 4]] as const) {
      const all = new Float32Array(n * size); let at = 0;
      for (const b of this.blocks) { all.set(b[key].subarray(0, b.n * size), at); at += b.n * size; }
      g.setAttribute(name, new THREE.BufferAttribute(all, size));
      yield;
    }
    // what three's computeBoundingBox and computeBoundingSphere give, without a function call for every number
    const p = g.getAttribute('position').array, b = (g.boundingBox = new THREE.Box3()), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < p.length; i++) { const k = i % 3, v = p[i]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
    b.min.fromArray(lo); b.max.fromArray(hi);
    const c = new THREE.Vector3(); b.getCenter(c);
    let far = 0; for (let i = 0; i < p.length; i += 3) { const x = c.x - p[i], y = c.y - p[i + 1], z = c.z - p[i + 2], d = x * x + y * y + z * z; if (d > far) far = d; }
    g.boundingSphere = new THREE.Sphere(c, Math.sqrt(far));
    return g;
  }
}

// ---------------------------------------------------------------- primitives

let chamferTpl: Float32Array | null = null;
/** Chamfered (bevelled) box, flat-shaded, centred at origin. */
export function chamferBox(w: number, h: number, d: number, bevel = 0.08): THREE.BufferGeometry {
  if (!chamferTpl) {
    const pts: THREE.Vector3[] = [];
    const a = 0.5, b = 0.4;
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      pts.push(new THREE.Vector3(sx * a, sy * b, sz * b));
      pts.push(new THREE.Vector3(sx * b, sy * a, sz * b));
      pts.push(new THREE.Vector3(sx * b, sy * b, sz * a));
    }
    const cg = new ConvexGeometry(pts);
    chamferTpl = (cg.getAttribute('position').array as Float32Array).slice();
    cg.dispose();
  }
  const bv = Math.min(bevel, w * 0.45, h * 0.45, d * 0.45);
  const hx = w / 2, hy = h / 2, hz = d / 2;
  const out = new Float32Array(chamferTpl.length);
  for (let i = 0; i < chamferTpl.length; i += 3) {
    const x = chamferTpl[i], y = chamferTpl[i + 1], z = chamferTpl[i + 2];
    out[i] = Math.sign(x) * (Math.abs(x) > 0.45 ? hx : hx - bv);
    out[i + 1] = Math.sign(y) * (Math.abs(y) > 0.45 ? hy : hy - bv);
    out[i + 2] = Math.sign(z) * (Math.abs(z) > 0.45 ? hz : hz - bv);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(out, 3));
  return g;
}

export const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
export const cyl = (rt: number, rb: number, h: number, seg = 12, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);
export const cone = (r: number, h: number, seg = 12) => new THREE.ConeGeometry(r, h, seg);
export const sphere = (r: number, detail = 1) => new THREE.IcosahedronGeometry(r, detail);
export const torus = (r: number, tube: number, rs = 6, ts = 16, arc = Math.PI * 2) => new THREE.TorusGeometry(r, tube, rs, ts, arc);
export const octa = (r: number) => new THREE.OctahedronGeometry(r, 0);

/** Lathe from (radius, y) pairs. */
export function lathe(profile: [number, number][], seg = 12, phi = 0, len = Math.PI * 2): THREE.BufferGeometry {
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(r, 0.0001), y)), seg, phi, len);
}

/** Hexagonal crystal with pointed tip (and short base point), base at y=0. */
export function crystal(r: number, h: number, seg = 6, tip = 0.3): THREE.BufferGeometry {
  return lathe([[0, -h * 0.08], [r * 0.85, 0], [r, h * (1 - tip) * 0.45], [r * 0.92, h * (1 - tip)], [0, h]], seg);
}

/** Cluster of crystals radiating from the origin (upwards). */
export function crystalCluster(b: GeoBuilder, m: THREE.Matrix4, size: number, count: number, p: Paint, seed = 1) {
  const r = rng(seed);
  b.push(m);
  b.add(crystal(size * 0.32, size * 1.6), T(0, 0, 0, 0, r() * 3), p);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + r() * 0.6;
    const tilt = 0.35 + r() * 0.5;
    const s = 0.45 + r() * 0.45;
    b.add(crystal(size * 0.22 * s + 0.02, size * 1.25 * s), T(Math.sin(a) * size * 0.18, 0, Math.cos(a) * size * 0.18, tilt * Math.cos(a), 0, -tilt * Math.sin(a)), p);
  }
  b.pop();
}

/**
 * Ring of masonry: courses of chamfered blocks laid on a cylinder (radius r at y0, tapering to rTop),
 * with a dark mortar core behind them. Staggered courses + per-block size/colour jitter.
 */
export function stoneRing(b: GeoBuilder, o: {
  r: number; rTop?: number; y0: number; h: number; courses: number; blocks: number; depth?: number;
  stone: number; stone2?: number; mortar?: number; jitter?: number; rough?: number; sides?: number; skip?: (course: number, i: number, ang: number) => boolean;
}) {
  const rTop = o.rTop ?? o.r;
  const depth = o.depth ?? 0.32;
  const ch = o.h / o.courses;
  const mortar = o.mortar ?? darken(o.stone2 ?? o.stone, 0.55);
  const sides = o.sides ?? 0;
  // mortar core
  b.add(cyl(rTop - depth * 0.35, o.r - depth * 0.35, o.h, sides || Math.max(8, o.blocks)), T(0, o.y0 + o.h / 2, 0, 0, sides ? Math.PI / sides : 0), { c: mortar, r: 0.95, j: 0.02 });
  const c2 = o.stone2 ?? o.stone;
  for (let c = 0; c < o.courses; c++) {
    const y = o.y0 + ch * (c + 0.5);
    const rr = o.r + (rTop - o.r) * ((c + 0.5) / o.courses);
    const off = (c % 2) * 0.5;
    for (let i = 0; i < o.blocks; i++) {
      const ang = ((i + off) / o.blocks) * Math.PI * 2;
      if (o.skip && o.skip(c, i, ang)) continue;
      const chord = 2 * rr * Math.sin(Math.PI / o.blocks);
      const w = chord * (0.9 + b.r() * 0.08);
      const hh = ch * (0.86 + b.r() * 0.08);
      const dd = depth * (0.85 + b.r() * 0.3);
      const col = b.r() < 0.5 ? o.stone : c2;
      b.add(chamferBox(w, hh, dd, Math.min(0.07, hh * 0.18)),
        T(Math.sin(ang) * (rr - dd * 0.5 + 0.02 * b.r()), y, Math.cos(ang) * (rr - dd * 0.5 + 0.02 * b.r()), (b.r() - 0.5) * 0.04, ang, (b.r() - 0.5) * 0.04),
        { c: col, r: o.rough ?? 0.88, j: o.jitter ?? 0.08 });
    }
  }
}

/** Straight masonry wall face along local x, centred, facing +z, from y0 up h; blocks on both faces. */
export function stoneWall(b: GeoBuilder, m: THREE.Matrix4, o: {
  len: number; h: number; thick: number; courses: number; blockLen?: number; stone: number; stone2?: number; mortar?: number; faces?: 1 | 2;
}) {
  b.push(m);
  const mortar = o.mortar ?? darken(o.stone2 ?? o.stone, 0.55);
  b.add(box(o.len, o.h, o.thick * 0.86), T(0, o.h / 2, 0), { c: mortar, r: 0.95, j: 0.03 });
  const ch = o.h / o.courses;
  const bl = o.blockLen ?? ch * 1.9;
  const faces = o.faces ?? 2;
  for (let f = 0; f < faces; f++) {
    const zf = (f === 0 ? 1 : -1) * (o.thick / 2 - 0.12);
    for (let c = 0; c < o.courses; c++) {
      const y = ch * (c + 0.5);
      let x = -o.len / 2 + ((c % 2) ? -bl * 0.5 : 0) + b.r() * 0.2 * bl;
      while (x < o.len / 2) {
        const w = bl * (0.75 + b.r() * 0.5);
        const x0 = Math.max(x, -o.len / 2), x1 = Math.min(x + w, o.len / 2);
        if (x1 - x0 > 0.15) {
          const col = b.r() < 0.5 ? o.stone : (o.stone2 ?? o.stone);
          // bevelled ashlar with a little size / proud-ness variation so walls aren't a flat grid
          const hh = ch * (0.82 + b.r() * 0.12);
          b.add(chamferBox(x1 - x0 - 0.06, hh, 0.3, Math.min(0.12, hh * 0.24)),
            T((x0 + x1) / 2, y + (b.r() - 0.5) * 0.05, zf + (f === 0 ? 1 : -1) * (b.r() - 0.4) * 0.08, 0, (b.r() - 0.5) * 0.04, (b.r() - 0.5) * 0.03), { c: col, r: 0.88, j: 0.16 });
        }
        x += w;
      }
    }
  }
  b.pop();
}

/** Shingled cone roof (rows of slightly flared bands) with base radius r at y0, apex at y0+h. */
export function shingleRoof(b: GeoBuilder, m: THREE.Matrix4, o: { r: number; h: number; rows?: number; seg?: number; color: number; color2?: number; overhang?: number; rough?: number; flashing?: number }) {
  b.push(m);
  const rows = o.rows ?? 7;
  const seg = o.seg ?? 12;
  const oh = o.overhang ?? 0.12;
  for (let i = 0; i < rows; i++) {
    const t0 = i / rows, t1 = (i + 1) / rows;
    // slight concave curve (bell-cast eaves)
    const rad = (t: number) => o.r * (1 - t) * (1 - 0.18 * Math.sin(t * Math.PI));
    const ya = o.h * t0, yb = o.h * t1;
    const rb = rad(t0) + oh * (1 - t0 * 0.6), rt = rad(t1) * 0.98;
    const col = i % 2 ? o.color : (o.color2 ?? o.color);
    b.add(cyl(Math.max(rt, 0.01), rb, (yb - ya) * 1.12, seg, true), T(0, (ya + yb) / 2 - (yb - ya) * 0.06, 0, 0, (i % 2) * Math.PI / seg), { c: col, r: o.rough ?? 0.7, j: 0.16 });
  }
  // underside to close the cone
  b.add(cyl(0.01, o.r + oh, 0.02, seg), T(0, 0, 0), { c: 0x1a1714, r: 1 });
  if (o.flashing !== undefined) {
    // lead flashing: a lighter band at the eaves and a collar under the apex (reads the roof edge at distance)
    b.add(cyl(o.r + oh * 0.9, o.r + oh * 1.05, o.h * 0.035, seg, true), T(0, o.h * 0.01, 0), { c: o.flashing, r: 0.55, m: 0.3, j: 0.05 });
    b.add(cyl(o.r * 0.12, o.r * 0.16, o.h * 0.05, seg, true), T(0, o.h * 0.86, 0), { c: o.flashing, r: 0.55, m: 0.3, j: 0.05 });
  }
  b.pop();
}

/** Pyramid (4-sided) roof with tile rows. */
export function pyramidRoof(b: GeoBuilder, m: THREE.Matrix4, o: { w: number; h: number; rows?: number; color: number; color2?: number }) {
  shingleRoof(b, m.clone().multiply(T(0, 0, 0, 0, Math.PI / 4)), { r: o.w * 0.7071, h: o.h, rows: o.rows ?? 6, seg: 4, color: o.color, color2: o.color2, overhang: 0.18 });
}

/** Crenellated parapet ring: merlons around radius r. */
export function crenelRing(b: GeoBuilder, o: { r: number; y: number; count: number; mh: number; thick: number; stone: number; stone2?: number; wallH?: number }) {
  const wallH = o.wallH ?? o.mh * 0.5;
  b.add(cyl(o.r, o.r, wallH, Math.max(12, o.count * 2), true), T(0, o.y + wallH / 2, 0), { c: o.stone, r: 0.9 });
  b.add(cyl(o.r - o.thick, o.r - o.thick, wallH, Math.max(12, o.count * 2), true), T(0, o.y + wallH / 2, 0), { c: 0x3a3430, r: 0.9 });
  b.add(lathe([[o.r - o.thick, 0], [o.r, 0]], Math.max(12, o.count * 2)), T(0, o.y + wallH, 0), { c: o.stone2 ?? o.stone, r: 0.9 });
  for (let i = 0; i < o.count; i++) {
    const a = (i / o.count) * Math.PI * 2;
    const w = 2 * o.r * Math.sin(Math.PI / o.count) * 0.55;
    b.add(chamferBox(w, o.mh, o.thick, 0.05), T(Math.sin(a) * (o.r - o.thick / 2), o.y + wallH + o.mh / 2, Math.cos(a) * (o.r - o.thick / 2), 0, a), { c: b.r() < 0.5 ? o.stone : (o.stone2 ?? o.stone), r: 0.9, j: 0.1 });
  }
}

/** Corbel ring (machicolation brackets) under a parapet. */
export function corbelRing(b: GeoBuilder, o: { r: number; y: number; count: number; size: number; stone: number }) {
  for (let i = 0; i < o.count; i++) {
    const a = (i / o.count) * Math.PI * 2;
    b.add(chamferBox(o.size * 0.6, o.size * 1.3, o.size, 0.04), T(Math.sin(a) * o.r, o.y, Math.cos(a) * o.r, -0.25, a), { c: o.stone, r: 0.9 });
  }
}

/** An emissive rune glyph built from strokes in a 3x3 grid, lying in the local XY plane (facing +z). */
export function glyph(b: GeoBuilder, m: THREE.Matrix4, size: number, seed: number, p: Paint, ring = false) {
  const r = rng(seed);
  b.push(m);
  const nodes: [number, number][] = [];
  for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) nodes.push([(x - 1) * size * 0.4, (y - 1) * size * 0.4]);
  const strokes = 3 + Math.floor(r() * 3);
  let cur = 4;
  const th = size * 0.09;
  for (let s = 0; s < strokes; s++) {
    let nx = Math.floor(r() * 9);
    if (nx === cur) nx = (nx + 3) % 9;
    const [x0, y0] = nodes[cur], [x1, y1] = nodes[nx];
    const len = Math.hypot(x1 - x0, y1 - y0);
    b.add(box(len + th, th, th * 0.6), T((x0 + x1) / 2, (y0 + y1) / 2, 0, 0, 0, Math.atan2(y1 - y0, x1 - x0)), p);
    cur = nx;
  }
  if (ring) b.add(torus(size * 0.55, th * 0.45, 3, 14), null, p);
  b.pop();
}

/** Ring of glyphs around a cylinder of radius r at height y (facing outward). */
export function runeBand(b: GeoBuilder, o: { r: number; y: number; count: number; size: number; seed: number; p: Paint }) {
  for (let i = 0; i < o.count; i++) {
    const a = (i / o.count) * Math.PI * 2;
    glyph(b, T(Math.sin(a) * o.r, o.y, Math.cos(a) * o.r, 0, a), o.size, o.seed + i * 17, o.p);
  }
}

/** Hanging banner: cloth plane with swallow-tail, from a crossbar at (0,0,0) hanging down -y, facing +z. */
export function banner(b: GeoBuilder, m: THREE.Matrix4, o: { w: number; h: number; cloth: number; trim: number; emblem?: Paint; pole: number }) {
  b.push(m);
  const prev = b.swayFrom;
  // world anchor: the builder-local y of the crossbar = matrix translation y
  b.swayFrom = b.top().elements[13];
  const shape = new THREE.Shape();
  shape.moveTo(-o.w / 2, 0);
  shape.lineTo(o.w / 2, 0);
  shape.lineTo(o.w / 2, -o.h);
  shape.lineTo(0, -o.h * 0.8);
  shape.lineTo(-o.w / 2, -o.h);
  shape.closePath();
  const sg = new THREE.ShapeGeometry(shape, 1);
  // subdivide vertically for smooth sway: build as strips instead
  const strips = 6;
  for (let i = 0; i < strips; i++) {
    const y0 = -o.h * (i / strips), y1 = -o.h * ((i + 1) / strips);
    const tail = (y: number) => Math.max(0, (-y - o.h * 0.8) / (o.h * 0.2));
    const s = new THREE.Shape();
    const notch = (y: number) => (-y > o.h * 0.8 ? o.w * 0.5 * tail(y) : 0);
    // left half and right half quads, carving the swallow-tail notch in the centre
    s.moveTo(-o.w / 2, y0); s.lineTo(-notch(y0), y0); s.lineTo(-notch(y1), y1); s.lineTo(-o.w / 2, y1); s.closePath();
    const s2 = new THREE.Shape();
    s2.moveTo(notch(y0), y0); s2.lineTo(o.w / 2, y0); s2.lineTo(o.w / 2, y1); s2.lineTo(notch(y1), y1); s2.closePath();
    const g1 = new THREE.ShapeGeometry([s, s2]);
    b.add(g1, T(0, 0, 0.01), { c: o.cloth, r: 0.95, s: 0.12, j: 0.04 });
    b.add(g1.clone(), T(0, 0, -0.01, 0, Math.PI), { c: o.cloth, r: 0.95, s: 0.12, j: 0.04 });
  }
  sg.dispose();
  // side trims
  b.add(box(0.06, o.h * 0.8, 0.03), T(-o.w / 2 + 0.03, -o.h * 0.4, 0.02), { c: o.trim, r: 0.5, m: 0.8, s: 0.12 });
  b.add(box(0.06, o.h * 0.8, 0.03), T(o.w / 2 - 0.03, -o.h * 0.4, 0.02), { c: o.trim, r: 0.5, m: 0.8, s: 0.12 });
  b.add(box(o.w, 0.08, 0.03), T(0, -0.12, 0.02), { c: o.trim, r: 0.5, m: 0.8, s: 0.12 });
  if (o.emblem) {
    b.add(octa(o.w * 0.2), T(0, -o.h * 0.42, 0.03, 0, 0, 0, 1, 1.3, 0.2), { ...o.emblem, s: 0.12 });
  }
  b.swayFrom = prev;
  // crossbar + finials
  b.add(cyl(0.035, 0.035, o.w + 0.25, 6), T(0, 0, 0, 0, 0, Math.PI / 2), { c: o.pole, r: 0.5, m: 0.7 });
  b.add(sphere(0.06, 0), T(-o.w / 2 - 0.14, 0, 0), { c: o.trim, r: 0.4, m: 0.9 });
  b.add(sphere(0.06, 0), T(o.w / 2 + 0.14, 0, 0), { c: o.trim, r: 0.4, m: 0.9 });
  b.pop();
}

/** Simple chain of torus links hanging from a to b (catenary-ish sag). */
export function chain(b: GeoBuilder, a: THREE.Vector3, c: THREE.Vector3, sag: number, link: number, p: Paint) {
  const len = a.distanceTo(c);
  const n = Math.max(3, Math.round(len / (link * 1.5)));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const x = a.x + (c.x - a.x) * t, z = a.z + (c.z - a.z) * t;
    const y = a.y + (c.y - a.y) * t - sag * 4 * t * (1 - t);
    const yaw = Math.atan2(c.x - a.x, c.z - a.z);
    b.add(torus(link * 0.5, link * 0.14, 4, 8), T(x, y, z, 0, yaw + (i % 2) * Math.PI / 2, 0, 1, 1, 1), p);
  }
}

/** Cog wheel in the XY plane. */
export function cog(r: number, teeth: number, thick: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  for (let i = 0; i < teeth * 2; i++) {
    const a0 = (i / (teeth * 2)) * Math.PI * 2, a1 = ((i + 1) / (teeth * 2)) * Math.PI * 2;
    const rr = i % 2 ? r * 0.8 : r;
    if (i === 0) s.moveTo(Math.cos(a0) * rr, Math.sin(a0) * rr);
    else s.lineTo(Math.cos(a0) * rr, Math.sin(a0) * rr);
    s.lineTo(Math.cos(a1) * rr, Math.sin(a1) * rr);
  }
  const hole = new THREE.Path();
  hole.absarc(0, 0, r * 0.3, 0, Math.PI * 2, true);
  s.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false, curveSegments: 6 });
  g.translate(0, 0, -thick / 2);
  return g;
}

export function darken(hex: number, k: number): number {
  const r = ((hex >> 16) & 255) * k, g = ((hex >> 8) & 255) * k, b = (hex & 255) * k;
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
}

export function v3(x: number, y: number, z: number) { return new THREE.Vector3(x, y, z); }
