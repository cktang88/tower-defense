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
const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _nm = new THREE.Matrix3();

export class GeoBuilder {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];
  mat: number[] = [];
  ecol: number[] = [];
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
    const tri: THREE.Vector3[] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const ab = new THREE.Vector3(), ac = new THREE.Vector3(), fn = new THREE.Vector3();
    for (let i = 0; i < n; i += 3) {
      for (let k = 0; k < 3; k++) tri[k].fromBufferAttribute(posA, i + k).applyMatrix4(full);
      if (flat) {
        ab.subVectors(tri[1], tri[0]);
        ac.subVectors(tri[2], tri[0]);
        fn.crossVectors(ab, ac);
        if (fn.lengthSq() < 1e-14) continue; // degenerate
        fn.normalize();
      }
      const f = 1 + (this.rand() - 0.5) * 2 * jit;
      for (let k = 0; k < 3; k++) {
        const v = tri[k];
        if (flat) _n.copy(fn);
        else _n.fromBufferAttribute(norA!, i + k).applyMatrix3(_nm).normalize();
        this.pos.push(v.x, v.y, v.z);
        this.nor.push(_n.x, _n.y, _n.z);
        // painterly bake: contact darkening near the ground, cavity under overhangs, sky-facing lift
        const hgt = Math.min(1, Math.max(0, (v.y - this.aoBase) / this.aoHeight));
        const ao = 0.62 + 0.38 * hgt * hgt * (3 - 2 * hgt);
        const face = _n.y < -0.3 ? 0.62 : _n.y > 0.5 ? 1.08 : 1;
        const k2 = emis > 0.5 ? 1 : f * ao * face;
        if (colA) this.col.push(colA.getX(i + k) * br * k2, colA.getY(i + k) * bg * k2, colA.getZ(i + k) * bb * k2);
        else this.col.push(br * k2, bg * k2, bb * k2);
        this.mat.push(rough, metal, emis, heat);
        const sw = sway > 0 ? sway * Math.max(0, this.swayFrom - v.y) : 0;
        this.ecol.push(er, eg, eb, sw);
      }
    }
    if (g !== geo) g.dispose();
    return this;
  }

  get vertexCount() { return this.pos.length / 3; }

  build(): THREE.BufferGeometry { return runNow(this.buildJob()); }
  /** the same, an attribute at a time: the fortress has half a million numbers in each */
  *buildJob(): Generator<void, THREE.BufferGeometry> {
    const g = new THREE.BufferGeometry();
    for (const [name, data, size] of [['position', this.pos, 3], ['normal', this.nor, 3], ['color', this.col, 3], ['mat', this.mat, 4], ['ecol', this.ecol, 4]] as const) {
      g.setAttribute(name, new THREE.Float32BufferAttribute(data as number[], size));
      yield;
    }
    g.computeBoundingSphere();
    g.computeBoundingBox();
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
