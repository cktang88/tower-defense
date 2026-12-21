// Procedural modelling kit for the horde: every helper returns a NON-INDEXED geometry with only
// `position` + `normal`; ModelBuilder stamps colour/material/bone/pivot attributes and merges.
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type V3 = [number, number, number];
const _v = new THREE.Vector3();
const _c = new THREE.Color();

/** Bone ids written to the `bone` vertex attribute and animated in the TSL vertex stage. */
export const BONE = {
  body: 0, head: 1, armL: 2, armR: 3, legL: 4, legR: 5, wing: 6, weapon: 7, tail: 8, jaw: 9, shinL: 10, shinR: 11,
  /** rigid: no body lean / bob (ground-anchored bits) */
  fixed: 12,
} as const;

export interface Mat { c: number; r?: number; m?: number; e?: number }

function clean(g: THREE.BufferGeometry): THREE.BufferGeometry {
  let out = g.index ? g.toNonIndexed() : g;
  if (out !== g) g.dispose();
  for (const k of Object.keys(out.attributes)) if (k !== 'position' && k !== 'normal') out.deleteAttribute(k);
  if (!out.attributes.normal) out.computeVertexNormals();
  out.morphAttributes = {};
  out.clearGroups();
  return out;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();

/** place: translate, euler rotate (radians, XYZ), scale */
export function xf(g: THREE.BufferGeometry, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scl: V3 | number = 1): THREE.BufferGeometry {
  _e.set(rot[0], rot[1], rot[2], 'XYZ');
  _q.setFromEuler(_e);
  if (typeof scl === 'number') _s.set(scl, scl, scl); else _s.set(scl[0], scl[1], scl[2]);
  _m.compose(_p.set(pos[0], pos[1], pos[2]), _q, _s);
  g.applyMatrix4(_m);
  return g;
}

/** Chamfered box (extruded rounded rect) centred on origin. */
export function box(w: number, h: number, d: number, bevel = Math.min(w, h, d) * 0.12): THREE.BufferGeometry {
  bevel = Math.min(bevel, w * 0.45, h * 0.45, d * 0.45);
  const iw = w - 2 * bevel, ih = h - 2 * bevel;
  const s = new THREE.Shape();
  s.moveTo(-iw / 2, -ih / 2); s.lineTo(iw / 2, -ih / 2); s.lineTo(iw / 2, ih / 2); s.lineTo(-iw / 2, ih / 2); s.lineTo(-iw / 2, -ih / 2);
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(1e-4, d - 2 * bevel), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, steps: 1, curveSegments: 1 });
  g.translate(0, 0, -(d - 2 * bevel) / 2);
  return clean(g);
}

/** Extrude a 2D outline (in XY) by depth along Z, centred in Z. */
export function extrude(pts: [number, number][], depth: number, bevel = 0, holes: [number, number][][] = []): THREE.BufferGeometry {
  const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const h of holes) s.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(1e-4, depth - 2 * bevel), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, steps: 1, curveSegments: 4 });
  g.translate(0, 0, -(depth - 2 * bevel) / 2);
  return clean(g);
}

/** Revolve [radius, y] profile around Y. */
export function lathe(profile: [number, number][], seg = 10, phiStart = 0, phiLen = Math.PI * 2): THREE.BufferGeometry {
  return clean(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(r, 1e-4), y)), seg, phiStart, phiLen));
}

export function ellip(rx: number, ry: number, rz: number, ws = 10, hs = 7, thetaStart = 0, thetaLen = Math.PI): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, ws, hs, 0, Math.PI * 2, thetaStart, thetaLen);
  g.scale(rx, ry, rz);
  return clean(g);
}

export function cone(r: number, h: number, seg = 6, open = false): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(r, h, seg, 1, open);
  g.translate(0, h / 2, 0); // base at y=0, tip at y=h
  return clean(g);
}

export function cyl(r0: number, r1: number, h: number, seg = 8, open = false): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r1, r0, h, seg, 1, open);
  g.translate(0, h / 2, 0);
  return clean(g);
}

export function torus(R: number, r: number, rs = 6, ts = 14, arc = Math.PI * 2): THREE.BufferGeometry {
  return clean(new THREE.TorusGeometry(R, r, rs, ts, arc));
}

/** Octahedral gem / shard, height h along +Y from 0. */
export function shard(r: number, h: number, seg = 4, mid = 0.35): THREE.BufferGeometry {
  return lathe([[0, 0], [r, h * mid], [0, h]], seg);
}

/** Tapered capsule from a to b. */
export function limb(a: V3, b: V3, r0: number, r1: number, radial = 8, capSeg = 2): THREE.BufferGeometry {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const L = A.distanceTo(B);
  const prof: [number, number][] = [];
  for (let i = 0; i <= capSeg; i++) { const t = (-Math.PI / 2) + (i / capSeg) * (Math.PI / 2); prof.push([Math.cos(t) * r0, Math.sin(t) * r0]); }
  for (let i = 0; i <= capSeg; i++) { const t = (i / capSeg) * (Math.PI / 2); prof.push([Math.cos(t) * r1, L + Math.sin(t) * r1]); }
  const g = lathe(prof, radial);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  g.applyQuaternion(q);
  g.translate(A.x, A.y, A.z);
  return g;
}

/** Tube along a Catmull-Rom spline through pts with radius lerped r0 -> r1 (horns, tusks, tails, staffs). */
export function horn(pts: V3[], r0: number, r1: number, seg = 8, radial = 6, closeEnds = true): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const frames = curve.computeFrenetFrames(seg, false);
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const P = curve.getPointAt(t);
    const N = frames.normals[i], Bn = frames.binormals[i];
    const r = r0 + (r1 - r0) * t;
    for (let j = 0; j < radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const cx = Math.cos(a), sx = Math.sin(a);
      pos.push(P.x + r * (cx * N.x + sx * Bn.x), P.y + r * (cx * N.y + sx * Bn.y), P.z + r * (cx * N.z + sx * Bn.z));
    }
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < radial; j++) {
    const a = i * radial + j, b = i * radial + ((j + 1) % radial), c = (i + 1) * radial + j, d = (i + 1) * radial + ((j + 1) % radial);
    idx.push(a, c, b, b, c, d);
  }
  if (closeEnds) {
    const s0 = curve.getPointAt(0), s1 = curve.getPointAt(1);
    const c0 = pos.length / 3; pos.push(s0.x, s0.y, s0.z);
    const c1 = c0 + 1; pos.push(s1.x, s1.y, s1.z);
    for (let j = 0; j < radial; j++) {
      idx.push(c0, j, (j + 1) % radial);
      idx.push(c1, seg * radial + ((j + 1) % radial), seg * radial + j);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return clean(g);
}

/** A flat, slightly bowed cloth panel hanging down from (0,0,0): width w, length h, with ragged hem. */
export function cloth(w: number, h: number, bow = 0.05, cols = 4, rows = 3, ragged = 0.25, seed = 1, thick = 0.015): THREE.BufferGeometry {
  const pos: number[] = []; const idx: number[] = [];
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const hem: number[] = [];
  for (let i = 0; i <= cols; i++) hem.push(1 - ragged * rnd() * (i % 2 ? 1 : 0.4));
  for (let side = 0; side < 2; side++) {
    const off = side ? -thick : 0;
    for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
      const u = c / cols, v = r / rows;
      const x = (u - 0.5) * w * (1 + v * 0.15);
      const y = -v * h * hem[c];
      const z = Math.sin(u * Math.PI) * bow * (0.4 + v) + off;
      pos.push(x, y, z);
    }
    const base = side * (rows + 1) * (cols + 1);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const a = base + r * (cols + 1) + c, b = a + 1, cc = a + cols + 1, d = cc + 1;
      if (side) idx.push(a, cc, b, b, cc, d); else idx.push(a, b, cc, b, d, cc);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return clean(g);
}

/** Mirror a geometry across X (flips winding). */
export function mirrorX(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const m = g.clone();
  m.scale(-1, 1, 1);
  const p = m.attributes.position as THREE.BufferAttribute, n = m.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i += 3) {
    for (const a of [p, n]) {
      const x = a.getX(i + 1), y = a.getY(i + 1), z = a.getZ(i + 1);
      a.setXYZ(i + 1, a.getX(i + 2), a.getY(i + 2), a.getZ(i + 2));
      a.setXYZ(i + 2, x, y, z);
    }
  }
  return m;
}

export interface PartOpts { bone?: number; pivot?: V3; /** 0 always, 1 only base look, 2 only alt look (champion boss) */ variant?: number; /** vertical gradient: darken bottom of part by this */ grad?: number; /** colour jitter */ jit?: number }

/** Accumulates parts with per-vertex colour (linear), material (rough, metal, emissive), bone, pivot. */
export class ModelBuilder {
  parts: THREE.BufferGeometry[] = [];
  private seed = 7;
  rnd(): number { this.seed = (this.seed * 16807) % 2147483647; return (this.seed - 1) / 2147483646; }

  /** optional transform applied to every part added (see withFrame) */
  frame: THREE.Matrix4 | null = null;
  /** add parts built in a local frame (origin = pos, rotated by euler rot) */
  withFrame(pos: V3, rot: V3, fn: () => void): this {
    const prev = this.frame;
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2])), new THREE.Vector3(1, 1, 1));
    this.frame = prev ? prev.clone().multiply(m) : m;
    fn();
    this.frame = prev;
    return this;
  }

  /** default variant for parts added inside fn (see PartOpts.variant) */
  variant = 0;
  withVariant(v: number, fn: () => void): this {
    const prev = this.variant;
    this.variant = v;
    fn();
    this.variant = prev;
    return this;
  }

  add(g: THREE.BufferGeometry, mat: Mat, o: PartOpts = {}): this {
    if (this.frame) g.applyMatrix4(this.frame);
    const vr = o.variant ?? this.variant;
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3), mt = new Float32Array(n * 3), bone = new Float32Array(n), piv = new Float32Array(n * 3), vat = new Float32Array(n).fill(vr);
    _c.setHex(mat.c);
    const pos = g.attributes.position as THREE.BufferAttribute;
    let y0 = Infinity, y1 = -Infinity;
    if (o.grad) for (let i = 0; i < n; i++) { const y = pos.getY(i); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const jit = o.jit ?? 0.06;
    const pv = o.pivot ?? [0, 0, 0];
    for (let i = 0; i < n; i++) {
      let k = 1;
      if (o.grad && y1 > y0) k *= 1 - o.grad * (1 - (pos.getY(i) - y0) / (y1 - y0));
      if (i % 3 === 0) this._j = 1 + (this.rnd() - 0.5) * 2 * jit; // per-triangle jitter: painterly facet variation
      k *= this._j;
      col[i * 3] = _c.r * k; col[i * 3 + 1] = _c.g * k; col[i * 3 + 2] = _c.b * k;
      mt[i * 3] = mat.r ?? 0.7; mt[i * 3 + 1] = mat.m ?? 0; mt[i * 3 + 2] = mat.e ?? 0;
      bone[i] = o.bone ?? 0;
      piv[i * 3] = pv[0]; piv[i * 3 + 1] = pv[1]; piv[i * 3 + 2] = pv[2];
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('mat', new THREE.BufferAttribute(mt, 3));
    g.setAttribute('bone', new THREE.BufferAttribute(bone, 1));
    g.setAttribute('pivot', new THREE.BufferAttribute(piv, 3));
    g.setAttribute('variant', new THREE.BufferAttribute(vat, 1));
    this.parts.push(g);
    return this;
  }
  private _j = 1;

  /** add g (built on the model's LEFT, +X) and its X mirror; left bones (2,4,10) become right (3,5,11) */
  pair(g: THREE.BufferGeometry, mat: Mat, o: PartOpts = {}): this {
    const m = mirrorX(g);
    this.add(g, mat, o);
    const b = o.bone ?? 0;
    const rb = b === 2 ? 3 : b === 4 ? 5 : b === 10 ? 11 : b;
    const pv = o.pivot ? [-o.pivot[0], o.pivot[1], o.pivot[2]] as V3 : undefined;
    this.add(m, mat, { ...o, bone: rb, pivot: pv });
    return this;
  }

  build(): THREE.BufferGeometry {
    const g = mergeGeometries(this.parts, false)!;
    for (const p of this.parts) p.dispose();
    this.parts = [];
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

export function triCount(g: THREE.BufferGeometry): number {
  return (g.index ? g.index.count : g.attributes.position.count) / 3;
}

export { _v };
