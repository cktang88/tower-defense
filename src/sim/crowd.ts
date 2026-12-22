// Bodies that don't walk through each other. Each foe is a circle as wide as it is drawn; once a tick, touching
// circles push each other apart (position only, weighted by mass), found through a uniform grid.
//  - Soft: small foes may squeeze to CROWD.squeeze of full spacing when the road is packed; heavies keep nearly all of it.
//  - Pushes are equal and opposite, so a crowd never slows itself down on average and can't jam.
//  - A faster foe slides sideways round a slower one, and keeps the lane it was pushed into.
//  - A push never moves a foe off the road, over a ledge, through a barricade or onto a fallen bridge.
// Velocity and yaw are left alone, so facing doesn't flicker; the walk cycle is matched to distance travelled.
// Deterministic (no randomness, slot order only) and free of per-tick allocations.
import { ENEMY_TYPES, type EnemyKind } from './enemies';
import { MAX_ENEMIES } from './types';
import { MAP_HALF, CHASM_FLOOR, heightAt, type MapData } from './map';
import type { World } from './world';

export const CROWD = {
  /** below this share of full spacing a pair is pushed apart hard; above it, gently */
  squeeze: 0.85, squeezeHeavy: 0.92, squeezeHeld: 0.4,
  /** share of the overlap undone per second: gentle, and hard (which climbs with the square of how tight it gets, up to `steep`,
   * so a crush spreads out evenly instead of clumping) */
  soft: 5, hard: 60, steep: 5, firm: 1.6,
  /** ceiling on the share of its overlap a foe undoes per second, all neighbours together: lower is calmer, higher stiffer */
  calm: 20,
  /** neighbour stiffness at which a heavy's shove is halved */
  wedge: 6,
  /** how fast a new push takes hold, per second */
  ease: 36,
  /** sideways slide, as a share of the closing speed */
  slide: 0.6,
  /** fastest a foe can be pushed: this many m/s on top of its own speed */
  maxPush: 2.5,
  /** foes looked at per foe and grid row (each pair is met once) */
  cap: 16,
  /** small foes that look around in one tick */
  perTick: 2500,
  /** half-width of road a body may be pushed out to: this minus its radius, plus the verge away from bridges, where nobody goes past `deck` */
  road: 3.2, verge: 0.8, deck: 2.35,
} as const;

/** drawn body radius in metres at eScale 1: footprint seen from above, arms and weapons left out (tools/horde/footprint.mts) */
export const BODY_RADIUS: Record<EnemyKind, number> = {
  goblin: 0.6, orc: 0.69, skeleton: 0.45, imp: 0.65, ogre: 1.2, burrower: 0.9, shaman: 0.48, boss: 1.8, wraith: 0.55, juggernaut: 1.2,
};
const RADIUS = Float32Array.from(ENEMY_TYPES, (d) => BODY_RADIUS[d.kind]);
/** how readily each kind gives way: mass^-2, so an ogre moves under 2% of the way when it meets a goblin */
const YIELD = Float32Array.from(ENEMY_TYPES, (d) => d.mass ** -2);

/** bodies up to this radius live in the fine grid; the rest in a coarse one */
const SMALL = 0.75;
const DIRS = Float32Array.from({ length: 32 }, (_, i) => (i & 1 ? Math.sin : Math.cos)(((i >> 1) + 0.5) * Math.PI / 8));

/** a uniform grid over the map with its bodies stored cell by cell; ground, air and the second storey are separate layers */
class Tier {
  readonly n: number; readonly start: Int32Array; readonly inv: number;
  count = 0;
  readonly raw = new Int32Array(MAX_ENEMIES); readonly rawCell = new Int32Array(MAX_ENEMIES);
  readonly id = new Int32Array(MAX_ENEMIES); readonly cell = new Int32Array(MAX_ENEMIES);
  readonly x = new Float32Array(MAX_ENEMIES); readonly z = new Float32Array(MAX_ENEMIES); readonly r = new Float32Array(MAX_ENEMIES);
  readonly vx = new Float32Array(MAX_ENEMIES); readonly vz = new Float32Array(MAX_ENEMIES);
  readonly give = new Float32Array(MAX_ENEMIES); readonly wait = new Float32Array(MAX_ENEMIES);
  /** this tick's push so far, and how stiffly it is being pushed (how fast that push grows as it is squeezed) */
  readonly ax = new Float32Array(MAX_ENEMIES); readonly az = new Float32Array(MAX_ENEMIES); readonly stiff = new Float32Array(MAX_ENEMIES);
  /** push from heavies, applied in full */
  readonly hx = new Float32Array(MAX_ENEMIES); readonly hz = new Float32Array(MAX_ENEMIES);
  /** 1 while it stands at something: a wall, a fire line, militia, a broken bridge */
  readonly halt = new Uint8Array(MAX_ENEMIES);
  /** 1 while gravity is packing it in */
  readonly held = new Uint8Array(MAX_ENEMIES);
  constructor(size: number) {
    this.n = Math.ceil((MAP_HALF * 2) / size) + 2; this.inv = 1 / size;
    this.start = new Int32Array(this.n * this.n * 3 + 2);
  }
  /** the inner cells are 1..n-2, so a neighbour lookup never needs a bounds check */
  axis(v: number): number { const c = 1 + (((v + MAP_HALF) * this.inv) | 0); return c < 1 ? 1 : c > this.n - 2 ? this.n - 2 : c; }
  /** the first and last cell with a body in it: outside of them there is nothing to add up */
  lo = 0; hi = 0;
  clear() { this.count = 0; this.start.fill(0); this.lo = this.start.length - 2; this.hi = 0; }
  /** layer 0 the ground, 1 the air, 2 the second storey (World.eLvl) */
  add(i: number, x: number, z: number, layer: number) {
    const c = (this.axis(z) + layer * this.n) * this.n + this.axis(x), m = this.count++;
    this.raw[m] = i; this.rawCell[m] = c; this.start[c + 1]++;
    if (c < this.lo) this.lo = c; if (c > this.hi) this.hi = c;
  }
}

export class Crowd {
  /** off: foes walk through each other as they used to (for comparisons) */
  on = true;
  private small = new Tier(SMALL * 2);
  private big = new Tier(5.4);
  /** seconds a foe still counts as queueing behind something that is held (barricade, fire line, broken bridge) */
  private wait = new Float32Array(MAX_ENEMIES);
  /** last tick's push of each foe: a new one eases in, so taking turns doesn't show as a shiver */
  private lastX = new Float32Array(MAX_ENEMIES); private lastZ = new Float32Array(MAX_ENEMIES);
  private ease = 1;
  /** per road, per segment: the half-width a crowd may use on top of CROWD.road */
  private verge: Float32Array[] = [];
  private vergeOf: MapData | null = null;
  // per-tick constants of the pair push
  private kSoft = 0; private kHard = 0; private dt = 0;

  constructor(private w: World) {}

  private tick = 0;

  reset() { this.wait.fill(0); this.tick = 0; this.lastX.fill(0); this.lastZ.fill(0); }

  step(dt: number) {
    if (!this.on || dt <= 0) return;
    if (this.w.aliveCount < 2) return;
    if (this.vergeOf !== this.w.map) this.measure(this.w.map);
    this.dt = dt; this.kSoft = 1 - Math.exp(-CROWD.soft * dt); this.kHard = 1 - Math.exp(-CROWD.hard * dt);
    this.gather(dt);
    this.fill(this.small); this.fill(this.big);
    this.sweepSmall();
    if (this.big.count) { this.sweepBig(); this.sweepBigSmall(); }
    this.apply(this.small); this.apply(this.big);
  }

  private measure(map: MapData) {
    this.vergeOf = map;
    this.verge = map.paths.map((p) => {
      const n = p.cum.length, out = new Float32Array(n);
      for (let k = 0; k < n; k++) {
        let near = 1e9;
        for (const b of map.bridges) near = Math.min(near, Math.hypot(p.pts[k * 2] - b.x, p.pts[k * 2 + 1] - b.z) - b.halfLength - 5);
        // heading change over the 8 m around here: 1 rad is a bend of 8 m radius
        const a = Math.max(0, k - 4), b = Math.min(n - 1, k + 4), t = (i: number) => Math.atan2(p.pts[i * 2 + 2] - p.pts[i * 2], p.pts[i * 2 + 3] - p.pts[i * 2 + 1]);
        const turn = b - 1 > a ? Math.abs(Math.atan2(Math.sin(t(b - 1) - t(a)), Math.cos(t(b - 1) - t(a)))) : 0;
        // the column narrows on its way to a bridge and in tight bends
        if (map.over) for (let q = Math.max(0, k - 6); q <= Math.min(n - 1, k + 6); q++) if (p.lvl[q]) near = 0; // no verge on a deck or in a tunnel
        out[k] = CROWD.verge * Math.max(0, Math.min(1, near / 6, (0.8 - turn) / 0.4));
      }
      return out;
    });
  }

  private gather(dt: number) {
    const w = this.w, n = w.eCount, S = this.small, B = this.big;
    const { eAlive, eAir, eBuried, eType, eScale, eX, eZ, ePath, eGround, eLvl } = w, wait = this.wait;
    S.clear(); B.clear();
    for (let i = 0; i < n; i++) {
      if (eAlive[i] === 0) continue;
      if (wait[i] > 0) wait[i] -= dt;
      if (eAir[i] !== 0 || eBuried[i] !== 0) continue;
      (RADIUS[eType[i]] * eScale[i] > SMALL ? B : S).add(i, eX[i], eZ[i], ePath[i] < 0 && eGround[i] <= 0 ? 1 : eLvl[i] << 1);
    }
  }

  private fill(T: Tier) {
    const w = this.w, { eType, eScale, eX, eZ, eVx, eVz, eFrozen, eStun, eStatue, eHeld, eGrav } = w, wait = this.wait;
    const { start, raw, rawCell, id, cell, x, z, r, vx, vz, give, held } = T, m = T.count, { lo, hi } = T;
    if (!m) return;
    for (let c = lo + 2; c <= hi + 1; c++) start[c] += start[c - 1];
    // start[c] is the end of cell c-1; filling backwards leaves start[c] at the start of cell c
    for (let q = m - 1; q >= 0; q--) {
      const i = raw[q], c = rawCell[q], k = --start[c + 1], t = eType[i];
      id[k] = i; cell[k] = c; x[k] = eX[i]; z[k] = eZ[i]; r[k] = RADIUS[t] * eScale[i];
      T.ax[k] = 0; T.az[k] = 0; T.stiff[k] = 0; T.hx[k] = 0; T.hz[k] = 0;
      vx[k] = eVx[i]; vz[k] = eVz[i]; held[k] = eHeld[i] > 0 || eGrav[i] > 0 ? 1 : 0;
      let g = YIELD[t];
      const frozen = eFrozen[i] > 0, still = vx[k] * vx[k] + vz[k] * vz[k] < 0.02;
      T.halt[k] = still && !frozen && eStun[i] <= 0 ? 1 : 0;
      if (frozen || eStun[i] > 0 || still) {
        g *= eStatue[i] ? 0 : frozen ? 0.1 : 0.3; // ice stands; the stunned and those at a wall mostly hold their ground
        wait[i] = 2;
      }
      give[k] = g; T.wait[k] = wait[i];
    }
    for (let c = lo; c <= hi; c++) start[c] = start[c + 1];
    start.fill(m, hi + 1);
  }

  /**
   * Small foes against each other: the hot loop, so part() is written out here on local arrays and the foe being
   * looked at stays in registers until its row is done.
   */
  private sweepSmall() {
    const T = this.small, { id, start, cell, x, z, r, vx, vz, give, wait, held, ax, az, stiff } = T, m = T.count, N = T.n, cap = CROWD.cap;
    // a big horde takes turns: each foe looks around every 2nd, 3rd... tick and pushes that much harder
    const turns = Math.ceil(m / CROWD.perTick) || 1, turn = this.tick++ % turns, dt = this.dt * turns;
    this.ease = (1 - Math.exp(-CROWD.ease * this.dt)) / turns;
    const kSoft = 1 - Math.exp(-CROWD.soft * dt), kHard = 1 - Math.exp(-CROWD.hard * dt), slide = CROWD.slide * dt;
    for (let k = 0; k < m; k++) {
      if (turns > 1 && id[k] % turns !== turn) continue;
      const c = cell[k], rk = r[k], gk = give[k], vxk = vx[k], vzk = vz[k], xk = x[k], zk = z[k];
      let wk = wait[k], sx = 0, sz = 0, st = 0;
      // the rest of this cell and the one to the right, then the three cells of the next row: each pair once
      for (let row = 0; row < 2; row++) {
        let a = row === 0 ? k + 1 : start[c + N - 1], by = 1;
        const b = row === 0 ? start[c + 2] : start[c + N + 2];
        // too many to look at: sample them evenly, or a crush would only feel the few that come first in the list
        if (b - a > cap) { by = Math.ceil((b - a) / cap); a += (k + this.tick) % by; }
        for (let j = a; j < b; j += by) {
          const dx = xk - x[j], dz = zk - z[j], rr = rk + r[j], d2 = dx * dx + dz * dz;
          if (d2 >= rr * rr) continue;
          const gj = give[j], sum = gk + gj;
          if (sum <= 0) continue;
          if (d2 < 1e-6) { this.part(T, k, T, j); continue; }
          const wj = wait[j];
          if (wk > wj + 0.03) wait[j] = wk - 0.03; else if (wj > wk + 0.03) wk = wj - 0.03;
          const d = Math.sqrt(d2), inv = 1 / d, nx = dx * inv, nz = dz * inv, packed = held[k] !== 0 && held[j] !== 0;
          const tight = rr * (packed ? CROWD.squeezeHeld : CROWD.squeeze);
          let push = 0, stf = 0, s = 0;
          if (!packed) {
            push = (rr - d) * kSoft; stf = kSoft;
            const rvx = vxk - vx[j], rvz = vzk - vz[j], closing = -(rvx * nx + rvz * nz);
            if (closing > 0) { const u = (rvz * nx - rvx * nz) * 4; s = (u > closing ? closing : u < -closing ? -closing : u) * slide; }
          }
          if (d < tight && gk !== 0 && gj !== 0) { const q = Math.min(CROWD.steep, tight * inv), h = kHard * q * q; push += (tight - d) * h; stf += h * (q < CROWD.firm ? 2 * q - 1 : 2 * CROWD.firm - 1); }
          const pk = gk / sum, pj = gj / sum, px = nx * push - nz * s, pz = nz * push + nx * s;
          sx += px * pk; sz += pz * pk; st += stf * pk;
          ax[j] -= px * pj; az[j] -= pz * pj; stiff[j] += stf * pj;
        }
      }
      ax[k] += sx; az[k] += sz; stiff[k] += st; wait[k] = wk;
    }
  }

  private sweepBig() {
    const T = this.big, { start, cell, x, z, r } = T, m = T.count, N = T.n;
    for (let k = 0; k < m; k++) for (let row = 0; row < 2; row++) {
      const c = cell[k], b = row ? start[c + N + 2] : start[c + 2];
      for (let j = row ? start[c + N - 1] : k + 1; j < b; j++) {
        const dx = x[k] - x[j], dz = z[k] - z[j], rr = r[k] + r[j], d2 = dx * dx + dz * dz;
        if (d2 < rr * rr) this.part(T, k, T, j);
      }
    }
  }

  private sweepBigSmall() {
    const B = this.big, S = this.small, { start, x, z, r } = S, N = S.n;
    if (!S.count) return;
    for (let k = 0; k < B.count; k++) {
      const reach = B.r[k] + SMALL, air = Math.floor(B.cell[k] / (B.n * B.n)) * N;
      const x0 = S.axis(B.x[k] - reach), x1 = S.axis(B.x[k] + reach), z0 = S.axis(B.z[k] - reach), z1 = S.axis(B.z[k] + reach);
      for (let cz = z0; cz <= z1; cz++) {
        const o = (cz + air) * N, b = start[o + x1 + 1];
        for (let j = start[o + x0]; j < b; j++) {
          const dx = B.x[k] - x[j], dz = B.z[k] - z[j], rr = B.r[k] + r[j], d2 = dx * dx + dz * dz;
          if (d2 < rr * rr) this.part(B, k, S, j);
        }
      }
    }
  }

  /** two bodies overlap: k in A, j in B (indices only: fractions passed as arguments would each be boxed on the heap) */
  private part(A: Tier, k: number, B: Tier, j: number) {
    const gk = A.give[k], gj = B.give[j], sum = gk + gj;
    if (sum <= 0) return;
    // whoever touches a queue is in the queue
    const wk = A.wait[k], wj = B.wait[j];
    if (wk > wj + 0.03) B.wait[j] = wk - 0.03; else if (wj > wk + 0.03) A.wait[k] = wj - 0.03;
    const dx = A.x[k] - B.x[j], dz = A.z[k] - B.z[j], rr = A.r[k] + B.r[j];
    let d = Math.sqrt(dx * dx + dz * dz), nx: number, nz: number;
    if (d > 1e-3) { nx = dx / d; nz = dz / d; }
    else { const q = ((A.id[k] * 7 + B.id[j] * 3) & 15) * 2; nx = DIRS[q]; nz = DIRS[q + 1]; d = 0; }
    const packed = A.held[k] !== 0 && B.held[j] !== 0, heavy = A === this.big && gk < 0.02; // ogres and up, not every wide body: a crowd wedged between walls knots up
    const tight = rr * (packed ? CROWD.squeezeHeld : heavy ? CROWD.squeezeHeavy : CROWD.squeeze);
    let push = 0, stf = 0, s = 0;
    if (!packed) {
      push = (rr - d) * this.kSoft; stf = this.kSoft;
      // slide past: the closing speed turns into a sidestep, to the side it is already on
      const rvx = A.vx[k] - B.vx[j], rvz = A.vz[k] - B.vz[j], closing = -(rvx * nx + rvz * nz);
      if (closing > 0) { const u = (rvz * nx - rvx * nz) * 4; s = Math.max(-closing, Math.min(closing, u)) * CROWD.slide * this.dt; }
    }
    // a statue only nudges: a road walled off with ice must still let a crowd shove through
    if (d < tight && gk !== 0 && gj !== 0) { const q = d * CROWD.steep > tight ? tight / d : CROWD.steep, h = this.kHard * q * q; push += (tight - d) * h; stf += h * (q < CROWD.firm ? 2 * q - 1 : 2 * CROWD.firm - 1); }
    const a = gk / sum, b = gj / sum;
    if (heavy && d < tight && !packed && gj !== 0) {
      // a heavy is a wall on legs: the crowd's calming doesn't soften it
      const e = (tight - d) * this.kHard * b;
      B.hx[j] -= nx * e; B.hz[j] -= nz * e;
    }
    const px = nx * push - nz * s, pz = nz * push + nx * s;
    A.ax[k] += px * a; A.az[k] += pz * a; A.stiff[k] += stf * a;
    B.ax[j] -= px * b; B.az[j] -= pz * b; B.stiff[j] += stf * b;
  }

  /** move the foes, keeping them on the road, off the ledges and behind the walls, and their road progress in step */
  private apply(T: Tier) {
    const w = this.w, { eX, eZ, eVx, eVz, eS, ePath } = w, { wait, lastX, lastZ, ease } = this, m = T.count, dt = this.dt, calm = 1 - Math.exp(-CROWD.calm * dt), paths = w.map.paths;
    for (let k = 0; k < m; k++) {
      const i = T.id[k], q = T.wait[k];
      if (q > 0) { wait[i] = q; w.eStuck[i] = 0; }
      const x0 = eX[i], z0 = eZ[i];
      // everyone pushes at once; dividing by the total stiffness keeps a foe wedged between many from overshooting
      const f0 = T.stiff[k] > calm ? calm / T.stiff[k] : 1;
      // a heavy shoves less the harder the others press back, or whoever is caught between two would be crushed into a knot
      const wall = CROWD.wedge / (CROWD.wedge + T.stiff[k]);
      let mx = T.ax[k] * f0 + T.hx[k] * wall, mz = T.az[k] * f0 + T.hz[k] * wall;
      mx = lastX[i] += (mx - lastX[i]) * ease; mz = lastZ[i] += (mz - lastZ[i]) * ease;
      const m2 = mx * mx + mz * mz, lane = w.eLane[i];
      if (m2 < 1e-8 && lane < CROWD.deck && lane > -CROWD.deck) continue;
      const lim = (CROWD.maxPush + Math.sqrt(eVx[i] * eVx[i] + eVz[i] * eVz[i])) * dt;
      if (m2 > lim * lim) { const f = lim / Math.sqrt(m2); mx *= f; mz *= f; }
      const pi = ePath[i];
      if (pi < 0) { eX[i] = x0 + mx; eZ[i] = z0 + mz; continue; }
      const p = paths[pi], pts = p.pts, cum = p.cum, last = cum.length - 2;
      // nearest road segment: from the one its progress says it is on, one step along by the leftover
      let s = w.roadSeg(i);
      let l = cum[s + 1] - cum[s] || 1, tx = (pts[s * 2 + 2] - pts[s * 2]) / l, tz = (pts[s * 2 + 3] - pts[s * 2 + 1]) / l;
      const lon = (x0 - pts[s * 2]) * tx + (z0 - pts[s * 2 + 1]) * tz;
      if (lon < 0 || lon > l) {
        s += lon < -4 ? -4 : lon > 4 ? 4 : Math.floor(lon); if (s < 0) s = 0; else if (s > last) s = last;
        l = cum[s + 1] - cum[s] || 1; tx = (pts[s * 2 + 2] - pts[s * 2]) / l; tz = (pts[s * 2 + 3] - pts[s * 2 + 1]) / l;
      }
      const lat0 = (z0 - pts[s * 2 + 1]) * tx - (x0 - pts[s * 2]) * tz;
      let side = mz * tx - mx * tz, along = mx * tx + mz * tz;
      const deck = Math.min(CROWD.deck, Math.max(1.2, CROWD.road - T.r[k]));
      let edge = deck + this.verge[pi][s];
      // nobody is jostled out round the end of a militia line
      for (let n = 0; n < w.posts.length; n++) { const q = w.posts[n]; if ((q.x - x0) ** 2 + (q.z - z0) ** 2 < 81) edge = Math.min(edge, 1.7); }
      const out = Math.max(edge, Math.abs(lat0));
      if (lat0 + side > out) side = out - lat0; else if (lat0 + side < -out) side = -out - lat0;
      if (along < 0 && eS[i] < 4) along = 0; // a rift keeps pouring: nobody is held back in its mouth
      if (along > 0 && T.halt[k] !== 0) along = 0; // nor shoved through what it has stopped for
      mx = tx * along - tz * side; mz = tz * along + tx * side;
      for (let n = 0; n < w.barricades.length; n++) {
        const b = w.barricades[n];
        const bx = x0 - b.x, bz = z0 - b.z, v = bx * b.fx + bz * b.fz, f = mx * b.fx + mz * b.fz;
        if (w.map.over !== null && Math.abs(w.eY[i] - b.y) > 3) continue;
        if (f <= 0 || v > 0.4 || v + f < -0.6 || Math.abs(bx * b.fz - bz * b.fx) > 5.2) continue;
        const back = f - Math.max(0, -0.6 - v);
        mx -= b.fx * back; mz -= b.fz * back;
      }
      const x = x0 + mx, z = z0 + mz;
      if ((w.anyBridgeDown || Math.abs(lat0) > edge + 0.1) && w.eLvl[i] === 0 && w.groundH(x, z) < CHASM_FLOOR + 8 && w.groundH(x0, z0) >= CHASM_FLOOR + 8) continue;
      eX[i] = x; eZ[i] = z; eS[i] += mx * tx + mz * tz;
      if (lon < -1.5) eS[i] += (lon + 1.5) * Math.min(1, 3 * dt); // cutting a bend, its progress ran ahead of its feet
      // it keeps the lane it was pushed into, so it isn't fighting the crowd to get back
      const ln = lane + side;
      w.eLane[i] = ln > edge ? edge : ln < -edge ? -edge : ln;
      if (q > 0 && !w.eAir[i]) w.eY[i] = w.map.over === null ? heightAt(w.map, x, z) : w.foot(x, z, w.eY[i]); // walkers take their height next tick; those standing don't
    }
  }
}
