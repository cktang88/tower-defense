// Tiny procedural geometry builder: flat-shaded chamfered blocks, lathes, tubes, noisy blobs.
// Everything is emitted non-indexed with per-vertex colour, emissive (rgb) and a "sway" weight
// (0 at the base of a plant, 1 at the tip) so one node material can render a whole prop family.
import * as THREE from 'three/webgpu';

const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _n = new THREE.Vector3();

export type RGB = [number, number, number];

export function hex(h: number): RGB {
  const c = new THREE.Color(h); // three converts sRGB hex -> linear working space
  return [c.r, c.g, c.b];
}
export function mixRGB(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
export function scaleRGB(a: RGB, s: number): RGB {
  return [a[0] * s, a[1] * s, a[2] * s];
}

/** a list of numbers that grows without boxing them: a land pushes millions */
class Floats {
  a = new Float64Array(360); length = 0;
  room(n: number): void { if (this.length + n > this.a.length) { const b = new Float64Array(Math.max(this.a.length * 2, this.length + n)); b.set(this.a); this.a = b; } }
  push(x: number, y: number, z: number): void { this.room(3); const a = this.a, n = this.length; a[n] = x; a[n + 1] = y; a[n + 2] = z; this.length = n + 3; }
  add(o: Floats): void { this.room(o.length); this.a.set(o.a.subarray(0, o.length), this.length); this.length += o.length; }
  attribute(size: number): THREE.BufferAttribute { return new THREE.BufferAttribute(new Float32Array(this.a.subarray(0, this.length)), size); }
}

export class GeoBuilder {
  pos = new Floats(); nor = new Floats(); col = new Floats(); emi = new Floats(); sway = new Floats();
  /** current state applied to added vertices */
  color: RGB = [1, 1, 1];
  emissive: RGB = [0, 0, 0];
  swayBase = 0; // sway weight at y=0 of the local part
  swayPerY = 0; // added sway per metre of (pre-transform) height
  matrix = new THREE.Matrix4();
  private nmat = new THREE.Matrix3();

  setMatrix(m: THREE.Matrix4) {
    this.matrix.copy(m);
    this.nmat.getNormalMatrix(m);
    return this;
  }
  identity() {
    return this.setMatrix(new THREE.Matrix4());
  }

  get vertexCount() {
    return this.pos.length / 3;
  }

  /** world-space vertex push (no transform) */
  private pushRaw(p: THREE.Vector3, n: THREE.Vector3, localY: number, col?: RGB) {
    this.pos.push(p.x, p.y, p.z);
    this.nor.push(n.x, n.y, n.z);
    const c = col || this.color;
    this.col.push(c[0], c[1], c[2]);
    this.emi.push(this.emissive[0], this.emissive[1], this.emissive[2]);
    this.sway.room(1); this.sway.a[this.sway.length++] = Math.max(0, this.swayBase + this.swayPerY * localY);
  }

  /** Triangle in local coords (transformed by current matrix). Flat normal if none given. */
  tri(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, na?: THREE.Vector3, nb?: THREE.Vector3, nc?: THREE.Vector3, cols?: [RGB, RGB, RGB]) {
    const ay = a.y, by = b.y, cy = c.y;
    _a.copy(a).applyMatrix4(this.matrix);
    _b.copy(b).applyMatrix4(this.matrix);
    _c.copy(c).applyMatrix4(this.matrix);
    if (!na) {
      _n.subVectors(_c, _b).cross(_v.subVectors(_a, _b)).normalize();
      this.pushRaw(_a, _n, ay, cols?.[0]);
      this.pushRaw(_b, _n, by, cols?.[1]);
      this.pushRaw(_c, _n, cy, cols?.[2]);
    } else {
      _n.copy(na).applyMatrix3(this.nmat).normalize();
      this.pushRaw(_a, _n, ay, cols?.[0]);
      _n.copy(nb!).applyMatrix3(this.nmat).normalize();
      this.pushRaw(_b, _n, by, cols?.[1]);
      _n.copy(nc!).applyMatrix3(this.nmat).normalize();
      this.pushRaw(_c, _n, cy, cols?.[2]);
    }
  }

  quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }

  /** Convex polygon fan, auto-oriented so its normal points away from `center`. */
  private orientedFan(pts: THREE.Vector3[], center: THREE.Vector3) {
    const n = new THREE.Vector3().subVectors(pts[2], pts[1]).cross(new THREE.Vector3().subVectors(pts[0], pts[1]));
    const cen = new THREE.Vector3();
    for (const p of pts) cen.add(p);
    cen.multiplyScalar(1 / pts.length).sub(center);
    if (n.dot(cen) < 0) pts = pts.slice().reverse();
    for (let i = 1; i < pts.length - 1; i++) this.tri(pts[0], pts[i], pts[i + 1]);
  }

  /**
   * Chamfered (bevelled) box centred at the local origin of the current matrix with half extents hx,hy,hz.
   * `jitter` moves corners randomly for a hand-cut look; `rnd` makes it deterministic.
   */
  box(hx: number, hy: number, hz: number, bevel = 0.06, jitter = 0, rnd: () => number = Math.random, taper = 1) {
    const e = Math.min(bevel, hx * 0.45, hy * 0.45, hz * 0.45);
    const P: Record<string, THREE.Vector3> = {};
    const key = (f: string, sx: number, sy: number, sz: number) => f + sx + sy + sz;
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      const t = sy > 0 ? taper : 1;
      const j = () => (rnd() - 0.5) * 2 * jitter;
      const jx = j(), jy = j(), jz = j();
      P[key('x', sx, sy, sz)] = new THREE.Vector3(sx * hx * t + jx, sy * (hy - e) + jy, sz * (hz - e) * t + jz);
      P[key('y', sx, sy, sz)] = new THREE.Vector3(sx * (hx - e) * t + jx, sy * hy + jy, sz * (hz - e) * t + jz);
      P[key('z', sx, sy, sz)] = new THREE.Vector3(sx * (hx - e) * t + jx, sy * (hy - e) + jy, sz * hz * t + jz);
    }
    const O = new THREE.Vector3();
    const g = (f: string, sx: number, sy: number, sz: number) => P[key(f, sx, sy, sz)];
    // 6 faces
    for (const s of [-1, 1]) {
      this.orientedFan([g('x', s, -1, -1), g('x', s, 1, -1), g('x', s, 1, 1), g('x', s, -1, 1)], O);
      this.orientedFan([g('y', -1, s, -1), g('y', 1, s, -1), g('y', 1, s, 1), g('y', -1, s, 1)], O);
      this.orientedFan([g('z', -1, -1, s), g('z', 1, -1, s), g('z', 1, 1, s), g('z', -1, 1, s)], O);
    }
    if (e > 0) {
      // 12 edges
      for (const a of [-1, 1]) for (const b of [-1, 1]) {
        // along z: between x-face and y-face
        this.orientedFan([g('x', a, b, -1), g('x', a, b, 1), g('y', a, b, 1), g('y', a, b, -1)], O);
        // along x: between y-face and z-face
        this.orientedFan([g('y', -1, a, b), g('y', 1, a, b), g('z', 1, a, b), g('z', -1, a, b)], O);
        // along y: between x-face and z-face
        this.orientedFan([g('x', a, -1, b), g('x', a, 1, b), g('z', a, 1, b), g('z', a, -1, b)], O);
      }
      // 8 corners
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1])
        this.orientedFan([g('x', sx, sy, sz), g('y', sx, sy, sz), g('z', sx, sy, sz)], O);
    }
  }

  /**
   * Lathe around local +Y: profile is [radius, y] pairs bottom->top. Smooth normals around, flat-ish along.
   * radiusFn can perturb radius per (angle index, ring index).
   */
  lathe(profile: [number, number][], seg = 8, radiusFn?: (ai: number, ri: number, r: number) => number, cap = true, colorFn?: (ri: number, ai: number) => RGB) {
    const rings: THREE.Vector3[][] = [];
    for (let ri = 0; ri < profile.length; ri++) {
      const [r0, y] = profile[ri];
      const ring: THREE.Vector3[] = [];
      for (let ai = 0; ai < seg; ai++) {
        const a = (ai / seg) * Math.PI * 2;
        const r = radiusFn ? radiusFn(ai, ri, r0) : r0;
        ring.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
      }
      rings.push(ring);
    }
    const save = this.color;
    for (let ri = 0; ri < rings.length - 1; ri++) {
      if (colorFn) this.color = colorFn(ri, 0);
      for (let ai = 0; ai < seg; ai++) {
        const a0 = rings[ri][ai], a1 = rings[ri][(ai + 1) % seg];
        const b0 = rings[ri + 1][ai], b1 = rings[ri + 1][(ai + 1) % seg];
        // smooth-ish normals: radial direction blended with slope
        const n0 = radialNormal(a0, b0), n1 = radialNormal(a1, b1);
        this.tri(a0, b0, b1, n0, n0, n1);
        this.tri(a0, b1, a1, n0, n1, n1);
      }
    }
    this.color = save;
    if (cap) {
      const top = rings[rings.length - 1];
      const ty = profile[profile.length - 1][1];
      if (profile[profile.length - 1][0] > 0.001) {
        const c = new THREE.Vector3(0, ty, 0), up = new THREE.Vector3(0, 1, 0);
        for (let ai = 0; ai < seg; ai++) this.tri(c, top[(ai + 1) % seg], top[ai], up, up, up);
      }
    }
  }

  /** Tapered tube along a polyline (for branches/trunks). radii per point. */
  tube(pts: THREE.Vector3[], radii: number[], seg = 6, colorFn?: (i: number) => RGB) {
    const frames: THREE.Vector3[][] = [];
    let prevSide = new THREE.Vector3(1, 0, 0);
    for (let i = 0; i < pts.length; i++) {
      const t = new THREE.Vector3();
      if (i === 0) t.subVectors(pts[1], pts[0]);
      else if (i === pts.length - 1) t.subVectors(pts[i], pts[i - 1]);
      else t.subVectors(pts[i + 1], pts[i - 1]);
      t.normalize();
      let side = prevSide.clone().sub(t.clone().multiplyScalar(prevSide.dot(t)));
      if (side.lengthSq() < 1e-4) side = new THREE.Vector3(0, 0, 1).cross(t);
      side.normalize();
      prevSide = side;
      const up = new THREE.Vector3().crossVectors(side, t).normalize();
      const ring: THREE.Vector3[] = [];
      for (let k = 0; k < seg; k++) {
        const a = (k / seg) * Math.PI * 2;
        ring.push(pts[i].clone().addScaledVector(side, Math.cos(a) * radii[i]).addScaledVector(up, Math.sin(a) * radii[i]));
      }
      frames.push(ring);
    }
    const save = this.color;
    for (let i = 0; i < frames.length - 1; i++) {
      if (colorFn) this.color = colorFn(i);
      for (let k = 0; k < seg; k++) {
        const a0 = frames[i][k], a1 = frames[i][(k + 1) % seg], b0 = frames[i + 1][k], b1 = frames[i + 1][(k + 1) % seg];
        const n0 = _v.subVectors(a0, pts[i]).normalize().clone();
        const n1 = _v.subVectors(a1, pts[i]).normalize().clone();
        const m0 = _v.subVectors(b0, pts[i + 1]).normalize().clone();
        const m1 = _v.subVectors(b1, pts[i + 1]).normalize().clone();
        this.tri(a0, b0, b1, n0, m0, m1);
        this.tri(a0, b1, a1, n0, m1, n1);
      }
    }
    this.color = save;
  }

  /** Noisy blob (displaced icosahedron), flat shaded: rocks, foliage clumps. */
  blob(radius: number, detail: number, rough: number, rnd: () => number, squashY = 1, flat = true) {
    const ico = new THREE.IcosahedronGeometry(1, detail);
    const p = ico.attributes.position;
    // weld identical vertices so displacement keeps the surface closed
    const map = new Map<string, THREE.Vector3>();
    const vs: THREE.Vector3[] = [];
    const ph = [rnd() * 10, rnd() * 10, rnd() * 10];
    for (let i = 0; i < p.count; i++) {
      const k = `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`;
      let v = map.get(k);
      if (!v) {
        v = new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i));
        const d = 1 + rough * (Math.sin(v.x * 3.1 + ph[0]) * Math.sin(v.y * 2.7 + ph[1]) * Math.sin(v.z * 3.3 + ph[2]) + (rnd() - 0.5) * 0.6);
        v.multiplyScalar(radius * d);
        v.y *= squashY;
        map.set(k, v);
      }
      vs.push(v);
    }
    for (let i = 0; i < vs.length; i += 3) {
      if (flat) this.tri(vs[i], vs[i + 1], vs[i + 2]);
      else {
        const na = vs[i].clone().normalize(), nb = vs[i + 1].clone().normalize(), nc = vs[i + 2].clone().normalize();
        this.tri(vs[i], vs[i + 1], vs[i + 2], na, nb, nc);
      }
    }
    ico.dispose();
  }

  append(o: GeoBuilder) {
    this.pos.add(o.pos);
    this.nor.add(o.nor);
    this.col.add(o.col);
    this.emi.add(o.emi);
    this.sway.add(o.sway);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', this.pos.attribute(3));
    g.setAttribute('normal', this.nor.attribute(3));
    g.setAttribute('color', this.col.attribute(3));
    g.setAttribute('aEmissive', this.emi.attribute(3));
    g.setAttribute('aSway', this.sway.attribute(1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

function radialNormal(a: THREE.Vector3, b: THREE.Vector3): THREE.Vector3 {
  const r = new THREE.Vector3(a.x, 0, a.z);
  const len = r.length() || 1;
  r.multiplyScalar(1 / len);
  // slope: dr/dy
  const rb = Math.hypot(b.x, b.z);
  const dy = b.y - a.y || 1e-4;
  const slope = (len - rb) / dy;
  return new THREE.Vector3(r.x, slope, r.z).normalize();
}

/** Compose a TRS matrix quickly. */
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
export function trs(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, s: number | [number, number, number] = 1, out = new THREE.Matrix4()) {
  _e.set(rx, ry, rz, 'YXZ');
  _q.setFromEuler(_e);
  const sv = Array.isArray(s) ? new THREE.Vector3(s[0], s[1], s[2]) : new THREE.Vector3(s, s, s);
  return out.compose(new THREE.Vector3(x, y, z), _q, sv);
}
