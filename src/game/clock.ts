// The sim runs in fixed steps of 1/40 s (tools/balance/bot.mts steps with it too), whatever the frame rate, so the same seed and orders give
// the same battle on every computer. Frames fall between steps, so what is drawn is a blend of the last two.
//
// StepClock says how many steps a frame owes. Blend swaps the blended positions into the World while the renderers read it
// and puts the real ones back afterwards: every renderer (foes, shots, beams, turrets, portrait) sees the same moment, and
// the sim never sees a blended number.
import type { World } from '../sim/world';

export const STEP = 1 / 40;
/** a frame longer than this slows the battle down instead of making the next frame longer still */
const MAX_FRAME = 0.05;
/** sim milliseconds one frame may owe before the battle slows down instead (at least one step always runs) */
const MAX_SIM_MS = 14;

export class StepClock {
  private acc = 0;
  /** typical cost of one step, ms */
  cost = 0;
  /** seconds of battle dropped so far because the computer could not keep up */
  dropped = 0;
  /** battle time delivered / asked for over the last couple of seconds: below 1 the battle runs slow */
  pace = 1;
  /** where this frame falls between the last two steps, 0..1 */
  get alpha(): number { return Math.min(1, this.acc / STEP); }
  /** steps owed for a frame of `realDt` seconds at this game speed */
  owe(realDt: number, speed: number): number {
    const lost0 = this.dropped;
    if (realDt > MAX_FRAME) this.dropped += (realDt - MAX_FRAME) * speed;
    this.acc += Math.min(realDt, MAX_FRAME) * speed;
    let n = Math.floor(this.acc / STEP + 1e-6);
    const cap = Math.max(1, Math.min(Math.ceil((MAX_FRAME * speed) / STEP), this.cost > 0 ? Math.floor(MAX_SIM_MS / this.cost) : 99));
    this.acc = Math.max(0, this.acc - n * STEP);
    if (n > cap) { this.dropped += (n - cap) * STEP; n = cap; }
    if (realDt > 0 && speed > 0) this.pace += (1 - (this.dropped - lost0) / (realDt * speed) - this.pace) * Math.min(1, realDt / 1.5);
    return n;
  }
  /** report what a step took */
  took(ms: number): void { this.cost += (ms - this.cost) * 0.1; }
  reset(): void { this.acc = 0; }
}

/** the per-foe arrays that move smoothly; everything else (timers, health) may step at 40 Hz unseen */
const FIELDS = ['eX', 'eY', 'eZ', 'eAnim', 'eSpin'] as const;
/** a foe that moved further than this in one step was moved, it did not walk (blink, rewind); 120 m/s */
const JUMP2 = 3 * 3;
const TAU = Math.PI * 2;
const turn = (a: number, b: number, k: number): number => { let d = b - a; d -= TAU * Math.round(d / TAU); return a + d * k; };

interface TowerPose { yaw: number; pitch: number; orbit: number; realYaw: number; realPitch: number; realOrbit: number; seen: number }
interface WalkerPose { x: number; z: number; yaw: number; rx: number; rz: number; ryaw: number; seen: number }

export class Blend {
  private prev = FIELDS.map(() => new Float32Array(0));
  private draw = FIELDS.map(() => new Float32Array(0));
  private real = FIELDS.map(() => new Float32Array(0));
  private prevYaw = new Float32Array(0); private drawYaw = new Float32Array(0); private realYaw = new Float32Array(0);
  private serial = new Uint32Array(0); private flags = new Uint8Array(0);
  private n = 0;
  private world: World | null = null;
  private tick = 0;
  private towers = new Map<number, TowerPose>();
  private walkers = new Map<object, WalkerPose>();
  /** rolling stones: where each was, and where it really is */
  private stones = new Map<object, { was: number[]; real: number[]; seen: number }>();
  /** previous step's beams: x0..z1 each, and how many */
  private beams = new Float64Array(6 * 64); private nBeams = 0;
  private beamReal = new Float64Array(6 * 64);
  private shotReal = new Float64Array(0);
  private on = false;

  /** call before the last step of a frame: remembers where everything stood */
  before(w: World): void {
    if (w !== this.world) { this.world = w; this.towers.clear(); this.walkers.clear(); this.stones.clear(); }
    const cap = w.eX.length;
    if (this.serial.length !== cap) {
      for (let f = 0; f < FIELDS.length; f++) { this.prev[f] = new Float32Array(cap); this.draw[f] = new Float32Array(cap); }
      this.prevYaw = new Float32Array(cap); this.drawYaw = new Float32Array(cap); this.serial = new Uint32Array(cap); this.flags = new Uint8Array(cap);
    }
    const n = (this.n = w.eCount);
    this.tick++;
    for (let f = 0; f < FIELDS.length; f++) { const a = w[FIELDS[f]], p = this.prev[f]; for (let i = 0; i < n; i++) p[i] = a[i]; }
    for (let i = 0; i < n; i++) { this.prevYaw[i] = w.eYaw[i]; this.serial[i] = w.eSerial[i]; this.flags[i] = marks(w, i); }
    for (const t of w.towers) {
      let p = this.towers.get(t.id);
      if (!p) this.towers.set(t.id, (p = { yaw: 0, pitch: 0, orbit: 0, realYaw: 0, realPitch: 0, realOrbit: 0, seen: 0 }));
      p.yaw = t.aimYaw; p.pitch = t.aimPitch; p.orbit = t.orbitAngle; p.seen = this.tick;
    }
    if (this.towers.size > w.towers.length) for (const [id, p] of this.towers) if (p.seen !== this.tick) this.towers.delete(id);
    this.walker(w.hero);
    for (const p of w.posts) for (const so of p.soldiers) this.walker(so);
    if (this.walkers.size > 1) for (const [k, p] of this.walkers) if (p.seen !== this.tick) this.walkers.delete(k);
    for (const s of w.boulders.stones) { const p = this.stones.get(s); if (p) { p.was = [s.x, s.y, s.z]; p.seen = this.tick; } else this.stones.set(s, { was: [s.x, s.y, s.z], real: [s.x, s.y, s.z], seen: this.tick }); }
    if (this.stones.size > w.boulders.stones.length) for (const [k, p] of this.stones) if (p.seen !== this.tick) this.stones.delete(k);
    const B = w.beams;
    if (this.beams.length < B.length * 6) { this.beams = new Float64Array(B.length * 12); }
    this.nBeams = B.length;
    for (let i = 0; i < B.length; i++) { const b = B[i], o = i * 6, P = this.beams; P[o] = b.x0; P[o + 1] = b.y0; P[o + 2] = b.z0; P[o + 3] = b.x1; P[o + 4] = b.y1; P[o + 5] = b.z1; }
  }
  private walker(h: { x: number; z: number; yaw: number }): void {
    let p = this.walkers.get(h);
    if (!p) this.walkers.set(h, (p = { x: 0, z: 0, yaw: 0, rx: 0, rz: 0, ryaw: 0, seen: 0 }));
    p.x = h.x; p.z = h.z; p.yaw = h.yaw; p.seen = this.tick;
  }

  /** show the World as it was `k` of the way (0..1) through its last step. Always pair with end(). */
  begin(w: World, k: number): void {
    if (this.on || w !== this.world) return;
    this.on = true;
    const n = w.eCount, m = Math.min(n, this.n), inv = 1 - k;
    // a slot that is new, reused, blinked, was rewound or went under (or came up) is drawn where it is: serial 0 marks it
    const X = w.eX, Z = w.eZ, pX = this.prev[0], pZ = this.prev[2], S = this.serial;
    for (let i = 0; i < m; i++) {
      const dx = X[i] - pX[i], dz = Z[i] - pZ[i];
      if (S[i] !== w.eSerial[i] || dx * dx + dz * dz > JUMP2 || this.flags[i] !== marks(w, i)) S[i] = 0;
    }
    for (let f = 0; f < FIELDS.length; f++) {
      const a = w[FIELDS[f]], p = this.prev[f], d = this.draw[f];
      for (let i = 0; i < m; i++) d[i] = S[i] === 0 ? a[i] : p[i] * inv + a[i] * k;
      for (let i = m; i < n; i++) d[i] = a[i];
      this.real[f] = a;
      w[FIELDS[f]] = d;
    }
    const Y = (this.realYaw = w.eYaw), pY = this.prevYaw, dY = this.drawYaw;
    for (let i = 0; i < n; i++) dY[i] = i >= m || S[i] === 0 || Y[i] === pY[i] ? Y[i] : turn(pY[i], Y[i], k);
    w.eYaw = dY;
    for (const t of w.towers) {
      const p = this.towers.get(t.id);
      if (!p) continue;
      p.realYaw = t.aimYaw; p.realPitch = t.aimPitch; p.realOrbit = t.orbitAngle;
      t.aimYaw = turn(p.yaw, t.aimYaw, k); t.aimPitch = p.pitch * inv + t.aimPitch * k; t.orbitAngle = turn(p.orbit, t.orbitAngle, k);
    }
    this.show(w.hero, k);
    for (const p of w.posts) for (const so of p.soldiers) this.show(so, k);
    for (const s of w.boulders.stones) { const p = this.stones.get(s); if (!p) continue; p.real = [s.x, s.y, s.z]; s.x = p.was[0] * inv + s.x * k; s.y = p.was[1] * inv + s.y * k; s.z = p.was[2] * inv + s.z * k; }
    // shots remember where the step started (px..pz): slide along that, keeping px..pz the same distance behind for the trail
    const P = w.projectiles;
    if (this.shotReal.length < P.length * 6) this.shotReal = new Float64Array(P.length * 12);
    const R = this.shotReal;
    for (let i = 0; i < P.length; i++) {
      const p = P[i], o = i * 6;
      R[o] = p.x; R[o + 1] = p.y; R[o + 2] = p.z; R[o + 3] = p.px; R[o + 4] = p.py; R[o + 5] = p.pz;
      const dx = p.x - p.px, dy = p.y - p.py, dz = p.z - p.pz;
      p.x -= dx * inv; p.y -= dy * inv; p.z -= dz * inv;
      p.px = p.x - dx; p.py = p.y - dy; p.pz = p.z - dz;
    }
    // beams have no identity: a beam that starts near where one started a step ago is that beam, and keeps its order
    const B = w.beams, Q = this.beams;
    if (this.beamReal.length < B.length * 6) this.beamReal = new Float64Array(B.length * 12);
    const BR = this.beamReal;
    let at = 0;
    for (let i = 0; i < B.length; i++) {
      const b = B[i], o = i * 6;
      BR[o] = b.x0; BR[o + 1] = b.y0; BR[o + 2] = b.z0; BR[o + 3] = b.x1; BR[o + 4] = b.y1; BR[o + 5] = b.z1;
      for (let j = at; j < this.nBeams && j < at + 8; j++) {
        const q = j * 6;
        if (near(b.x0 - Q[q], b.y0 - Q[q + 1], b.z0 - Q[q + 2]) && near(b.x1 - Q[q + 3], b.y1 - Q[q + 4], b.z1 - Q[q + 5])) {
          b.x0 = Q[q] * inv + b.x0 * k; b.y0 = Q[q + 1] * inv + b.y0 * k; b.z0 = Q[q + 2] * inv + b.z0 * k;
          b.x1 = Q[q + 3] * inv + b.x1 * k; b.y1 = Q[q + 4] * inv + b.y1 * k; b.z1 = Q[q + 5] * inv + b.z1 * k;
          at = j + 1;
          break;
        }
      }
    }
  }
  private show(h: { x: number; z: number; yaw: number }, k: number): void {
    const p = this.walkers.get(h);
    if (!p) return;
    p.rx = h.x; p.rz = h.z; p.ryaw = h.yaw;
    if ((h.x - p.x) ** 2 + (h.z - p.z) ** 2 > JUMP2) return;
    h.x = p.x + (h.x - p.x) * k; h.z = p.z + (h.z - p.z) * k; h.yaw = turn(p.yaw, h.yaw, k);
  }
  private hide(h: { x: number; z: number; yaw: number }): void {
    const p = this.walkers.get(h);
    if (p) { h.x = p.rx; h.z = p.rz; h.yaw = p.ryaw; }
  }

  /** put the sim's own numbers back, bit for bit */
  end(): void {
    const w = this.world;
    if (!this.on || !w) return;
    this.on = false;
    for (let f = 0; f < FIELDS.length; f++) w[FIELDS[f]] = this.real[f];
    w.eYaw = this.realYaw;
    for (const t of w.towers) { const p = this.towers.get(t.id); if (p) { t.aimYaw = p.realYaw; t.aimPitch = p.realPitch; t.orbitAngle = p.realOrbit; } }
    this.hide(w.hero);
    for (const p of w.posts) for (const so of p.soldiers) this.hide(so);
    for (const s of w.boulders.stones) { const p = this.stones.get(s); if (p) { s.x = p.real[0]; s.y = p.real[1]; s.z = p.real[2]; } }
    const P = w.projectiles, R = this.shotReal;
    for (let i = 0; i < P.length; i++) { const p = P[i], o = i * 6; p.x = R[o]; p.y = R[o + 1]; p.z = R[o + 2]; p.px = R[o + 3]; p.py = R[o + 4]; p.pz = R[o + 5]; }
    const B = w.beams, BR = this.beamReal;
    for (let i = 0; i < B.length; i++) { const b = B[i], o = i * 6; b.x0 = BR[o]; b.y0 = BR[o + 1]; b.z0 = BR[o + 2]; b.x1 = BR[o + 3]; b.y1 = BR[o + 4]; b.z1 = BR[o + 5]; }
  }
}

const near = (x: number, y: number, z: number): boolean => x * x + y * y + z * z < 2.25;
/** changes when a foe is rewound or goes under or comes up: the drawn place must jump with it */
const marks = (w: World, i: number): number => (w.eRewound[i] ? 1 : 0) | (w.eBuried[i] ? 2 : 0);
