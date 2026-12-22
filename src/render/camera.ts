// The game camera: a look-at point on the ground, a turn, a tilt and a distance. Everything eases over real time with
// exact exponentials, so 30, 60 and 144 fps show the same move, and nothing here jumps: walls and ridges push the camera
// through eased, continuous amounts.
import * as THREE from 'three/webgpu';
import { FORTRESS, MAP_HALF } from '../sim/map';

/** share of the way covered in dt seconds at `rate` per second */
const ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);
/** how fast a held key gets up to speed and stops again (per second) */
const KEY_RATE = 14;

const COS8 = Array.from({ length: 8 }, (_, k) => Math.cos((k * Math.PI) / 4)), SIN8 = Array.from({ length: 8 }, (_, k) => Math.sin((k * Math.PI) / 4));

/** a value that follows its goal like a critically damped spring: no jump in place or in speed, exact for any dt */
class Follow {
  x = 0; private v = 0;
  to(goal: number, w: number, dt: number): number {
    const d = this.x - goal, q = (this.v + w * d) * dt, e = Math.exp(-w * dt);
    this.v = (this.v - w * q) * e;
    return (this.x = goal + (d + q) * e);
  }
}

export class CameraRig {
  target = new THREE.Vector3(0, 0, -20);
  yaw = 0; // radians around Y; 0 = looking toward -z from +z side
  pitch = 0.98; // ~56°
  dist = 120;
  wantDist = 120;
  keys = new Set<string>();
  shake = 0;
  /** terrain height sampler: keeps the look-at point on the ground and the camera above ridges */
  ground: ((x: number, z: number) => number) | null = null;
  /** animated yaw target for the rotate buttons (null = free) */
  yawGoal: number | null = null;
  /** where the camera is gliding to (inspector jumps and follow); any manual pan cancels it */
  glide: { x: number; z: number } | null = null;
  /** a pan by key or drag this frame: the inspector drops its follow */
  panned = false;
  /** look-at height above the ground (title screen raises it to frame the spires) */
  yOff = 0;
  /** ground point that stays put on screen while zooming in (the one under the cursor when the wheel turned) */
  private anchor: { x: number; z: number } | null = null;
  private vx = 0; private vz = 0; private vyaw = 0;
  private rise = new Follow(); private lift = new Follow(); private push = new Follow(); private t = 0;
  constructor(public cam: THREE.PerspectiveCamera) {}

  /** one wheel notch or button press: factor < 1 zooms in, towards `at` when given */
  zoom(factor: number, at: { x: number; z: number } | null = null): void {
    this.wantDist = THREE.MathUtils.clamp(this.wantDist * factor, 24, 200);
    this.anchor = factor < 1 && at ? { x: at.x, z: at.z } : null;
  }

  /** no ridge or tower of the fortress between target and camera at this pitch */
  private clearance(p: number): boolean {
    const g = this.ground!, sp = Math.sin(p) * this.dist, ch = Math.cos(p) * this.dist, sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    for (let k = 1; k <= 16; k++) {
      const f = k / 16, x = this.target.x + sy * ch * f, z = this.target.z + cy * ch * f, y = this.target.y + sp * f;
      if (g(x, z) + 4 > y) return false;
      // the fortress keep and spires rise ~30 m: never look through them
      if (y < FORTRESS.h + 32 && (x - FORTRESS.x) ** 2 + (z - FORTRESS.z) ** 2 < (FORTRESS.r + 6) ** 2) return false;
    }
    return true;
  }
  /** extra pitch needed for a clear view, to a thousandth: a coarse step here showed as a shiver */
  private needLift(): number {
    const top = Math.max(0, 1.45 - this.pitch);
    if (this.clearance(Math.min(1.45, this.pitch))) return 0;
    let a = 0, b = 0;
    while (b < top && !this.clearance(Math.min(1.45, this.pitch + b))) { a = b; b += 0.1; }
    for (let k = 0; k < 7; k++) { const m = (a + b) / 2; if (this.clearance(Math.min(1.45, this.pitch + m))) b = m; else a = m; }
    return Math.min(b, top);
  }
  /**
   * Lowest the camera may be at this spot: above the ground here, and on the way up to whatever stands within 24 m (cliffs
   * are vertical, so looking only straight down would throw the camera up in one frame).
   */
  private floorAt(x: number, z: number): number {
    const g = this.ground!;
    let y = g(x, z);
    for (let r = 6; r <= 24; r += 6) for (let k = 0; k < 8; k++) { const h = g(x + COS8[k] * r, z + SIN8[k] * r) - (r - 3) * 0.7; if (h > y) y = h; }
    y += 7;
    const fd = Math.sqrt((x - FORTRESS.x) ** 2 + (z - FORTRESS.z) ** 2), k = THREE.MathUtils.smoothstep(FORTRESS.r + 48 - fd, 0, 40);
    return k > 0 ? Math.max(y, y + (FORTRESS.h + 36 - y) * k) : y;
  }

  update(dt: number): void {
    const T = this.target, K = this.keys;
    this.t += dt;
    if (!Number.isFinite(T.x + T.z + this.dist + this.yaw + this.pitch + this.vx + this.vz + this.vyaw)) { T.set(0, 0, -10); this.dist = this.wantDist = 85; this.yaw = 0; this.pitch = 0.98; this.vx = this.vz = this.vyaw = 0; }
    // ---- keys: a wanted speed, reached and left smoothly; the distance covered is the exact integral
    const sp = this.dist * 0.9 + 20, fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    let mx = 0, mz = 0;
    if (K.has('w') || K.has('arrowup')) { mx -= fx; mz -= fz; }
    if (K.has('s') || K.has('arrowdown')) { mx += fx; mz += fz; }
    if (K.has('a') || K.has('arrowleft')) { mx -= fz; mz += fx; }
    if (K.has('d') || K.has('arrowright')) { mx += fz; mz -= fx; }
    if (mx || mz) { this.glide = null; this.anchor = null; this.panned = true; }
    const l = Math.sqrt(mx * mx + mz * mz) || 1, wx = (mx / l) * sp, wz = (mz / l) * sp, e = ease(KEY_RATE, dt), s = e / KEY_RATE;
    T.x += wx * dt + (this.vx - wx) * s; T.z += wz * dt + (this.vz - wz) * s;
    this.vx += (wx - this.vx) * e; this.vz += (wz - this.vz) * e;
    const turn = ((K.has('q') ? 1 : 0) - (K.has('e') ? 1 : 0)) * 1.6;
    if (turn) this.yawGoal = null;
    this.yaw += turn * dt + (this.vyaw - turn) * s; this.vyaw += (turn - this.vyaw) * e;
    if (this.yawGoal !== null) {
      const d = this.yawGoal - this.yaw;
      this.yaw += d * ease(7, dt);
      if (Math.abs(d) < 0.0005) { this.yaw = this.yawGoal; this.yawGoal = null; }
    }
    if (this.glide) {
      const k = ease(5, dt), g = this.glide;
      this.anchor = null;
      T.x += (g.x - T.x) * k; T.z += (g.z - T.z) * k;
      if (Math.hypot(g.x - T.x, g.z - T.z) < 0.05) this.glide = null;
    }
    // ---- zoom, in proportion; the point under the cursor stays under it
    if (this.dist !== this.wantDist) {
      const was = this.dist;
      this.dist = was * Math.exp(Math.log(this.wantDist / was) * ease(9, dt));
      if (Math.abs(this.dist / this.wantDist - 1) < 0.0005) this.dist = this.wantDist;
      const k = this.dist / was, A = this.anchor;
      if (A && k < 1) { T.x = A.x + (T.x - A.x) * k; T.z = A.z + (T.z - A.z) * k; }
    } else this.anchor = null;
    T.x = THREE.MathUtils.clamp(T.x, -MAP_HALF + 10, MAP_HALF - 10);
    T.z = THREE.MathUtils.clamp(T.z, -MAP_HALF + 10, MAP_HALF - 10);
    // ---- ground and obstacles
    if (this.ground) {
      this.rise.x = T.y;
      T.y = this.rise.to(Math.max(-4, this.ground(T.x, T.z)) + this.yOff, 6, dt);
      const need = this.needLift();
      this.lift.to(need, need > this.lift.x ? 8 : 2.5, dt);
    }
    const p = Math.min(1.45, this.pitch + Math.max(0, this.lift.x)), ch = Math.cos(p) * this.dist, C = this.cam.position;
    C.set(T.x + Math.sin(this.yaw) * ch, T.y + Math.sin(p) * this.dist, T.z + Math.cos(this.yaw) * ch);
    if (this.ground) {
      // never slice into a ridge or the fortress: floorAt() sees them coming, so there is time to rise
      const want = Math.max(0, this.floorAt(C.x, C.z) - C.y);
      C.y += Math.max(0, this.push.to(want, want > this.push.x ? 14 : 4, dt));
    }
    this.cam.lookAt(T);
    if (this.shake > 0.001) {
      // a rumble, not noise: the same at any frame rate
      const a = this.shake * 0.3, t = this.t;
      C.x += a * (Math.sin(t * 71) * 0.6 + Math.sin(t * 113 + 1) * 0.4);
      C.y += a * (Math.sin(t * 83 + 2) * 0.6 + Math.sin(t * 127 + 3) * 0.4);
      C.z += a * (Math.sin(t * 67 + 4) * 0.6 + Math.sin(t * 109 + 5) * 0.4);
    }
  }
}
