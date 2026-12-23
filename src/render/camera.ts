// The game camera: a look-at point on the ground, a turn, a tilt and a distance. Everything eases over real time with
// exact exponentials, so 30, 60 and 144 fps show the same move, and nothing here jumps.
// The turn and the tilt belong to the player: nothing in this file changes them. When the camera itself would be inside a
// hill or the fortress it slides in along its own line of sight, and slides back out when there is room. A ridge that only
// blocks the view is left alone.
import * as THREE from 'three/webgpu';
import { FORTRESS, MAP_HALF } from '../sim/map';

/** share of the way covered in dt seconds at `rate` per second */
const ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);
/** tilt the player may choose: level with the monsters up to straight down */
export const TILT = { min: 0.06, max: 1.5 } as const;
export const ZOOM = { min: 10, max: 200 } as const;
/** closest the camera is pushed towards what it looks at */
const NEAREST = 8;
/** how fast a held key gets up to speed and stops again (per second) */
const KEY_RATE = 14;

/**
 * How far one wheel event zooms. A mouse sends one big event a notch, a trackpad dozens of small ones a second, so the step
 * goes by the distance scrolled and not by the number of events: a notch (100 px) is 8%, a light swipe about a third.
 * `mode` is the event's deltaMode (0 pixels, 1 lines, 2 pages); `pinch` is a trackpad's two fingers, which count in small numbers.
 */
export function wheelZoom(delta: number, mode = 0, pinch = false, speed = 1): number {
  const px = delta * (mode === 1 ? 33 : mode === 2 ? 400 : 1), most = pinch ? 12 : 120;
  return Math.exp(Math.max(-most, Math.min(most, px)) * (pinch ? 0.008 : 0.0008) * speed);
}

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
  /** the player's own setting: how fast keys move and turn the view (the ground under a drag always follows the hand) */
  speed = 1;
  shake = 0;
  /** terrain height sampler: keeps the look-at point on the ground and the camera above ridges */
  ground: ((x: number, z: number) => number) | null = null;
  /** animated yaw target for the rotate buttons (null = free) */
  yawGoal: number | null = null;
  /** where the camera is gliding to (inspector jumps and follow); any manual pan cancels it */
  glide: { x: number; z: number } | null = null;
  /** the player's own angle, kept while the title screen turns the camera */
  private own: { yaw: number; pitch: number } | null = null;
  /** a pan by key or drag this frame: the inspector drops its follow */
  panned = false;
  /** look-at height above the ground (title screen raises it to frame the spires) */
  yOff = 0;
  /** ground point that stays put on screen while zooming in (the one under the cursor when the wheel turned) */
  private anchor: { x: number; z: number } | null = null;
  private look = new THREE.Vector3();
  private vx = 0; private vz = 0; private vyaw = 0;
  private vtilt = 0; private rise = new Follow(); private pull = new Follow(); private t = 0;
  constructor(public cam: THREE.PerspectiveCamera) {}

  /** the title's slow turn: borrows the angle, giveBack() returns it */
  drift(dt: number, pitch: number): void {
    this.own ??= { yaw: this.yawGoal ?? this.yaw, pitch: this.pitch };
    this.yawGoal = null; this.yaw += dt * 0.03; this.pitch += (pitch - this.pitch) * Math.min(1, dt * 2);
  }
  /** a battle starts: seen from the angle the player last chose, or the usual one */
  giveBack(): void {
    if (!this.own) return;
    this.yaw = this.own.yaw; this.pitch = this.own.pitch; this.own = null; this.yawGoal = null; this.vyaw = this.vtilt = 0;
  }

  /** one wheel notch or button press: factor < 1 zooms in, towards `at` when given */
  zoom(factor: number, at: { x: number; z: number } | null = null): void {
    this.wantDist = THREE.MathUtils.clamp(this.wantDist * factor, ZOOM.min, ZOOM.max);
    this.anchor = factor < 1 && at ? { x: at.x, z: at.z } : null;
  }

  /** the lowest the camera may be here: above the ground, and a little above whatever stands close by, so a cliff is met gently */
  private floorAt(x: number, z: number): number {
    const g = this.ground!;
    let y = g(x, z);
    for (let r = 3; r <= 12; r += 3) for (let k = 0; k < 8; k++) { const h = g(x + COS8[k] * r, z + SIN8[k] * r) - r * 1.3; if (h > y) y = h; }
    y += 3;
    // the fortress is a cone here: 36 m at the walls, down to nothing 20 m further out
    const fd = Math.sqrt((x - FORTRESS.x) ** 2 + (z - FORTRESS.z) ** 2);
    return Math.max(y, g(FORTRESS.x, FORTRESS.z) + (FORTRESS.h + 30) * Math.min(1, (FORTRESS.r + 21 - fd) / 20));
  }
  /** how far back the camera can stand on this line of sight, up to the distance the player chose */
  private room(sp: number, ch: number, sy: number, cy: number): number {
    const T = this.target, open = (d: number): boolean => T.y + sp * d >= this.floorAt(T.x + sy * ch * d, T.z + cy * ch * d);
    if (open(this.dist)) return this.dist;
    let b = this.dist, a = b;
    while (a > NEAREST && !open(a)) { b = a; a -= 3; }
    if (a <= NEAREST) return this.dist; // no room at all on this line (hard against a wall): rise instead
    for (let k = 0; k < 7; k++) { const m = (a + b) / 2; if (open(m)) a = m; else b = m; }
    return a;
  }

  update(dt: number): void {
    const T = this.target, K = this.keys;
    this.t += dt;
    if (!Number.isFinite(T.x + T.z + this.dist + this.yaw + this.pitch + this.vx + this.vz + this.vyaw)) { T.set(0, 0, -10); this.dist = this.wantDist = 85; this.yaw = 0; this.pitch = 0.98; this.vx = this.vz = this.vyaw = 0; }
    // ---- keys: a wanted speed, reached and left smoothly; the distance covered is the exact integral
    const sp = (this.dist * 0.7 + 16) * this.speed, fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    let mx = 0, mz = 0;
    if (K.has('w') || K.has('arrowup')) { mx -= fx; mz -= fz; }
    if (K.has('s') || K.has('arrowdown')) { mx += fx; mz += fz; }
    if (K.has('a') || K.has('arrowleft')) { mx -= fz; mz += fx; }
    if (K.has('d') || K.has('arrowright')) { mx += fz; mz -= fx; }
    if (mx || mz) { this.glide = null; this.anchor = null; this.panned = true; }
    const l = Math.sqrt(mx * mx + mz * mz) || 1, wx = (mx / l) * sp, wz = (mz / l) * sp, e = ease(KEY_RATE, dt), s = e / KEY_RATE;
    T.x += wx * dt + (this.vx - wx) * s; T.z += wz * dt + (this.vz - wz) * s;
    this.vx += (wx - this.vx) * e; this.vz += (wz - this.vz) * e;
    const turn = ((K.has('q') ? 1 : 0) - (K.has('e') ? 1 : 0)) * 1.3 * this.speed;
    if (turn) this.yawGoal = null;
    this.yaw += turn * dt + (this.vyaw - turn) * s; this.vyaw += (turn - this.vyaw) * e;
    const tilt = ((K.has('pageup') ? 1 : 0) - (K.has('pagedown') ? 1 : 0)) * 0.7 * this.speed;
    this.pitch = THREE.MathUtils.clamp(this.pitch + tilt * dt + (this.vtilt - tilt) * s, TILT.min, TILT.max); this.vtilt += (tilt - this.vtilt) * e;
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
    }
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), sp1 = Math.sin(this.pitch), ch1 = Math.cos(this.pitch), C = this.cam.position;
    let d = this.dist;
    if (this.ground) {
      const pull = this.dist - this.room(sp1, ch1, sy, cy);
      d -= THREE.MathUtils.clamp(this.pull.to(pull, pull > this.pull.x ? 16 : 5, dt), 0, this.dist - Math.min(this.dist, NEAREST));
    }
    // near the ground, look at a monster's chest and not at its feet
    const eye = 1.6 * (1 - THREE.MathUtils.smoothstep(this.pitch, 0.15, 0.6));
    C.set(T.x + sy * ch1 * d, T.y + eye + sp1 * d, T.z + cy * ch1 * d);
    if (this.ground) { const low = this.floorAt(C.x, C.z) - 0.4; if (C.y < low) C.y = low; } // only while the slide above catches up, or against a wall
    this.look.set(T.x, T.y + eye, T.z);
    this.cam.lookAt(this.look);
    if (this.shake > 0.001) {
      // a rumble, not noise: the same at any frame rate
      const a = this.shake * 0.3, t = this.t;
      C.x += a * (Math.sin(t * 71) * 0.6 + Math.sin(t * 113 + 1) * 0.4);
      C.y += a * (Math.sin(t * 83 + 2) * 0.6 + Math.sin(t * 127 + 3) * 0.4);
      C.z += a * (Math.sin(t * 67 + 4) * 0.6 + Math.sin(t * 109 + 5) * 0.4);
    }
  }
}
