// Corpse Strata (docs/design/new-dimension.md): the dead pile up, the pile holds the horde back, then it bursts.
// PROTOTYPE: off by default (World.strata.on). Mass lives in Surface.corpse, one byte per 2 m cell; this file owns the
// rules that read it. Everything is integer mass and fixed order, with no random rolls.
import { ENEMY_TYPES, ENEMY_INDEX, type EnemyDef } from './enemies';
import { pathPoint } from './map';
import { CORPSE_UNIT, SURF } from './surface';
import type { World } from './world';

// tuning runs only: override a number from the environment (removed once the gate passes)
const T = (k: string, d: number) => { const v = (globalThis as { process?: { env?: Record<string, string> } }).process?.env?.['STRATA_' + k]; return v ? +v : d; };
export const STRATA = {
  /** metres of road per station, and mass across one station that makes a full Barrow, about twice an orc's height */
  step: 2, full: 640, maxH: 5,
  mound: 1.2, barrow: 3,
  /** seconds a low and a full Barrow hold the horde */
  holdLow: 4 * T('HOLD', 1), holdFull: 8 * T('HOLD', 1),
  /** no dam within this many metres of the gate or of a palisade: there a pile is only a ramp */
  clear: 30,
  /** after a burst: share that stays, share that lands `creep` stations nearer the gate; the rest is trampled away */
  keep: T('KEEP', 0.35), carry: 0.4, creep: 5,
  /** between waves: a quarter rots, the rest slumps this many stations toward the gate */
  decay: 0.25, slump: T('SLUMP', 6),
  /** a pile inside the clear zone is a ramp: foes flood down it, and one against the gate lets each foe over it cost up to this much more */
  rampLeak: T('RAMP', 0.5),
  /** burning eats this much mass a second from a cell: a full one takes about 15 s of fire */
  burn: T('BURN', 10),
  /** bodies shoulder to shoulder in each 0.9 m of a packed column */
  pack: 14,
  /** the break travels back through the crowd at this speed (m/s); within `toss` metres it throws, beyond that they flood through at `flood` times their pace */
  breakV: 18, toss: 11, flood: 1.7, floodTime: 3.5,
  /** a full Barrow (three stations deep) raises this share of the road's host when the undead reach it: nothing in act 1, half in act 2 */
  raise: (wave: number) => (wave < 8 ? 0 : wave < 15 ? 0.07 : 0.14), raiseEvery: 0.25,
  /** mass a whole road's dead leave behind in one wave, however many marched: later waves are longer, so they build more */
  roadMass: (wave: number) => 900 + 300 * wave,
  /** bodies tumble onto the tallest heap within this many stations, so a kill zone builds one hill and not a carpet */
  gather: 5,
  /** one body never leaves more than this (bosses, and early waves of a few big foes) */
  bodyCap: 70,
} as const;

export interface Dam { id: number; path: number; k: number; s: number; h: number; hold: number; t: number; held: number }

export class Strata {
  on = false;
  dams: Dam[] = [];
  /** units per half unit of enemy mass, set per wave so every wave builds a comparable pile */
  scale = 1;
  bursts = 0; surged = 0; raisedN = 0; biggest = 0;
  /** which dam holds each foe (0: none), and whether a pile raised it (no gold, no body) */
  private mark: Int32Array;
  raised: Uint8Array;
  /** seconds of flood left: a burst dam's crowd runs at `flood` speed */
  rush: Float32Array;
  /** foes a burst is about to throw: the break runs back through the crowd from the crest */
  private wave: { i: number; serial: number; at: number; gap: number }[] = [];
  private now = 0;
  private st: Int32Array[] = []; // four cells per station, -1 padded
  private cool: Float32Array[] = [];
  private frac = 0; private clock = 0; private nextId = 1;
  private hosts: number[] = []; private waveNo = 1;
  private wake: { path: number; k: number; hpMul: number }[] = [];

  constructor(private w: World, cap: number) {
    this.mark = new Int32Array(cap); this.raised = new Uint8Array(cap); this.rush = new Float32Array(cap);
    const p = { x: 0, z: 0, tx: 0, tz: 0 };
    for (const path of w.map.paths) {
      const n = Math.floor(path.length / STRATA.step), a = new Int32Array(n * 4).fill(-1);
      for (let k = 0; k < n; k++) {
        pathPoint(path, (k + 0.5) * STRATA.step, p);
        const seen: number[] = [];
        for (const u of [0, -1.5, 1.5, -3, 3]) {
          const c = w.surface.cell(p.x - p.tz * u, p.z + p.tx * u);
          if (c >= 0 && !w.surface.pit[c] && !seen.includes(c) && seen.length < 4) seen.push(c);
        }
        seen.forEach((c, j) => { a[k * 4 + j] = c; });
      }
      this.st.push(a); this.cool.push(new Float32Array(n));
    }
  }

  /** the host marching this wave: bodies' mass and count per road, so a wave of 60 and one of 6,000 both build */
  beginWave(wave: number, orders: { type: number; path: number }[]) {
    if (!this.on) return;
    const mass = this.st.map(() => 0); this.hosts = this.st.map(() => 0);
    for (const o of orders) { const d = ENEMY_TYPES[o.type]; if (d.flying) continue; mass[o.path % mass.length] += d.mass / CORPSE_UNIT; this.hosts[o.path % mass.length]++; }
    this.waveNo = wave;
    this.scale = STRATA.roadMass(wave) / Math.max(1, ...mass);
    // the wave between: a quarter rots away and the rest slumps toward the gate
    const C = this.w.surface.corpse, next = new Uint16Array(C.length);
    for (let k = 0; k < C.length; k++) next[k] = Math.floor(C[k] * (1 - STRATA.decay));
    C.fill(0);
    for (const a of this.st) for (let k = a.length / 4 - 1; k >= 0; k--) for (let j = 0; j < 4; j++) {
      const c = a[k * 4 + j]; if (c < 0 || !next[c]) continue;
      const t = a[Math.min(a.length / 4 - 1, k + STRATA.slump) * 4 + j], m = next[c]; next[c] = 0;
      this.add(t >= 0 ? t : c, m);
    }
    for (let k = 0; k < C.length; k++) if (next[k]) this.add(k, next[k]);
    this.dams.length = 0; this.wave.length = 0; this.mark.fill(0); this.frac = 0; this.clock = 0;
    for (const c of this.cool) c.fill(0);
  }

  private add(c: number, m: number) { const C = this.w.surface.corpse; C[c] = Math.min(255, C[c] + m); }

  spawned(i: number) { this.mark[i] = 0; this.raised[i] = 0; this.rush[i] = 0; }

  /** mass a foe leaves (whole units; the remainder carries over to the next body) */
  units(i: number, mass: number): number {
    if (this.raised[i]) return 0;
    this.frac += Math.min(STRATA.bodyCap, (mass / CORPSE_UNIT) * this.scale);
    const n = Math.floor(this.frac); this.frac -= n;
    return n;
  }

  /** a foe died on the road: its body goes to the top of the nearest heap, or starts one where it fell */
  bury(i: number, mass: number) {
    const n = this.units(i, mass), path = this.w.ePath[i];
    if (!n || path < 0) return;
    const a = this.st[path], N = a.length / 4, C = this.w.surface.corpse, k0 = Math.max(0, Math.min(N - 1, Math.floor(this.w.eS[i] / STRATA.step)));
    let k = k0, best = STRATA.full * 0.1;
    for (let q = Math.max(0, k0 - STRATA.gather); q <= Math.min(N - 1, k0 + STRATA.gather); q++) { const m = this.sum(path, q); if (m > best) { best = m; k = q; } }
    if (best >= STRATA.full) k += k0 < k ? -1 : k0 > k ? 1 : 0; // the top is full: it widens toward where they are dying
    let c = -1, low = 256;
    for (let j = 0; j < 4; j++) { const t = a[k * 4 + j]; if (t >= 0 && C[t] < low) { low = C[t]; c = t; } }
    if (c >= 0) this.add(c, n);
  }

  private sum(path: number, k: number): number {
    const a = this.st[path], C = this.w.surface.corpse;
    if (k < 0 || k * 4 >= a.length) return 0;
    let m = 0;
    for (let j = 0; j < 4; j++) { const c = a[k * 4 + j]; if (c >= 0) m += C[c]; }
    return m;
  }
  /** pile height at a station, smoothed over its neighbours */
  height(path: number, k: number): number {
    return STRATA.maxH * Math.min(1, (this.sum(path, k - 1) + 2 * this.sum(path, k) + this.sum(path, k + 1)) / (4 * STRATA.full));
  }
  heightAt(path: number, s: number) { return this.height(path, Math.floor(s / STRATA.step)); }

  private clearZone(path: number, s: number): boolean {
    if (s > this.w.map.paths[path].length - STRATA.clear) return true;
    if (this.w.barricades.length) {
      const p = { x: 0, z: 0, tx: 0, tz: 0 }; pathPoint(this.w.map.paths[path], s, p);
      for (const b of this.w.barricades) if ((b.x - p.x) ** 2 + (b.z - p.z) ** 2 < STRATA.clear ** 2) return true;
    }
    return false;
  }

  /** a palisade with a pile as tall as itself against it no longer stops anyone */
  overtopped(path: number, s: number) { return path >= 0 && this.heightAt(path, s) >= 2.2; }

  /** what a leak costs over a pile heaped against the gate: 1 with none, up to 1 + rampLeak at full height */
  leakMul(path: number): number {
    if (!this.on || path < 0) return 1;
    const N = this.st[path].length / 4;
    let h = 0;
    for (let k = N - 6; k < N - 1; k++) h = Math.max(h, this.height(path, k));
    return 1 + STRATA.rampLeak * (h / STRATA.maxH);
  }

  /** Per walker, per tick, before it moves. True: the pile holds it still this tick. */
  hold(i: number, def: EnemyDef, dt: number): boolean {
    const w = this.w, path = w.ePath[i], s = w.eS[i], m = this.mark[i];
    if (w.eBuried[i]) return false;
    if (this.rush[i] <= 0 && s > w.map.paths[path].length - STRATA.clear && this.heightAt(path, s) >= STRATA.mound) this.rush[i] = 0.3; // down the ramp
    if (def.kind === 'skeleton' || def.kind === 'shaman') {
      const k = Math.floor(s / STRATA.step);
      if (!this.raised[i] && STRATA.raise(this.waveNo) > 0 && this.sum(path, k) >= STRATA.full * 0.2 && !this.wake.some((q) => q.path === path && q.k === k)) this.wake.push({ path, k, hpMul: w.eMaxHp[i] / (def.hp * w.diff.hp * (w.eAffix[i] & 1 ? 3 : 1)) });
      return false; // the undead walk over their own kind
    }
    if (def.mass >= 6) { // heavies plough: the pile goes ahead of them
      const k = Math.floor(s / STRATA.step), a = this.st[path], C = w.surface.corpse;
      if (k >= 0 && (k + 2) * 4 < a.length) for (let j = 0; j < 4; j++) { const c = a[k * 4 + j], t = a[(k + 1) * 4 + j]; if (c >= 0 && t >= 0 && c !== t && C[c] > 40) { const mv = Math.min(C[c] - 40, 255 - C[t]); C[c] -= mv; C[t] += mv; } }
      return false;
    }
    if (m && !this.dams.some((d) => d.id === m)) { w.eVx[i] *= 0.6; w.eVz[i] *= 0.6; w.eStuck[i] = 0; return true; } // the break has not reached it yet
    for (const d of this.dams) {
      if (d.path !== path) continue;
      const mine = m === d.id, gap = d.s - s;
      if (!mine && (gap < 0 || gap > 1.2 + (d.held / STRATA.pack) * 0.9)) continue;
      if (!w.delay(i, dt)) { this.mark[i] = 0; return false; } // out of patience: over the top at once
      if (!mine) { this.mark[i] = d.id; d.held++; }
      w.eVx[i] *= 0.6; w.eVz[i] *= 0.6; w.eStuck[i] = 0; w.eAnim[i] += dt * 1.5;
      return true;
    }
    return false;
  }

  private burst(d: Dam) {
    const w = this.w;
    let n = 0;
    for (let i = 0; i < w.eCount; i++) {
      if (!w.eAlive[i] || this.mark[i] !== d.id) continue;
      const gap = Math.max(0, d.s - w.eS[i]);
      this.wave.push({ i, serial: w.eSerial[i], at: this.now + gap / STRATA.breakV, gap });
      n++;
    }
    const a = this.st[d.path], C = w.surface.corpse, N = a.length / 4;
    // the whole hill goes, not just its near face; from the far end back, so nothing is thrown twice
    let k0 = d.k, k1 = d.k;
    while (k0 > 0 && d.k - k0 < 4 && this.height(d.path, k0 - 1) >= STRATA.mound) k0--;
    while (k1 < N - 1 && k1 - d.k < 9 && this.height(d.path, k1 + 1) >= STRATA.mound) k1++;
    for (let k = k1; k >= k0; k--) for (let j = 0; j < 4; j++) {
      const c = a[k * 4 + j]; if (c < 0) continue;
      const m = C[c], t = a[Math.min(N - 1, k + STRATA.creep) * 4 + j];
      C[c] = Math.floor(m * STRATA.keep);
      if (t >= 0) this.add(t, Math.floor(m * STRATA.carry));
    }
    // nothing dams this stretch again until the flood is through
    for (let k = Math.max(0, d.k - 6); k <= Math.min(N - 1, d.k + 6); k++) this.cool[d.path][k] = 8;
    this.bursts++; this.surged += n; this.biggest = Math.max(this.biggest, n);
  }

  /** one foe is let go: near the crest it is thrown and tumbles for a second, further back it floods through */
  private release(i: number, gap: number) {
    const w = this.w, p = { x: 0, z: 0, tx: 0, tz: 0 };
    this.mark[i] = 0;
    this.rush[i] = STRATA.floodTime;
    if (gap > STRATA.toss || w.ePath[i] < 0) return;
    const f = 1 - gap / STRATA.toss, j = (i * 7) % 8;
    pathPoint(w.map.paths[w.ePath[i]], w.eS[i] + 2, p);
    const v = 5 + 6 * f + j * 0.35, side = (((i * 5) % 9) - 4) * 0.35;
    w.eAir[i] = 1; w.eVy[i] = 3.5 + 3.5 * f + (j % 4) * 0.5;
    w.eVx[i] = p.tx * v - p.tz * side; w.eVz[i] = p.tz * v + p.tx * side;
    w.eStun[i] = Math.max(w.eStun[i], 1);
  }

  update(dt: number) {
    if (!this.on) return;
    this.now += dt;
    if (this.wave.length) {
      let q = 0;
      for (const o of this.wave) {
        if (this.w.eSerial[o.i] !== o.serial || !this.w.eAlive[o.i]) continue;
        if (o.at <= this.now) this.release(o.i, o.gap); else this.wave[q++] = o;
      }
      this.wave.length = q;
    }
    for (let q = this.dams.length - 1; q >= 0; q--) {
      const d = this.dams[q];
      if (d.held > 0) d.t += dt;
      if (d.t >= d.hold) { this.dams.splice(q, 1); this.burst(d); }
    }
    this.clock += dt;
    if (this.clock < STRATA.raiseEvery) return;
    const step = this.clock; this.clock = 0;
    const w = this.w, S = w.surface, C = S.corpse;
    // fire eats a pile and lives on it; steep cells shed to their lowest neighbour
    for (const k of S.active) if (S.kind[k] === SURF.FIRE && C[k] > 0) C[k] = Math.max(0, C[k] - Math.ceil(STRATA.burn * step));
    for (let path = 0; path < this.st.length; path++) {
      const a = this.st[path], N = a.length / 4, cool = this.cool[path];
      for (let k = 1; k < N - 1; k++) {
        if (cool[k] > 0) cool[k] -= step;
        for (let j = 0; j < 4; j++) {
          const c = a[k * 4 + j]; if (c < 0 || C[c] <= 200) continue;
          let best = -1, low = C[c] - 20;
          for (const t of [a[k * 4 + ((j + 1) & 3)], a[k * 4 + ((j + 3) & 3)], a[(k - 1) * 4 + j], a[(k + 1) * 4 + j]]) if (t >= 0 && t !== c && C[t] < low) { low = C[t]; best = t; }
          if (best >= 0) { const mv = (C[c] - low) >> 1; C[c] -= mv; C[best] += mv; }
        }
      }
      for (let k = 1; k < N - 1; k++) {
        const s = (k + 0.5) * STRATA.step, h = this.height(path, k);
        const near = this.dams.find((d) => d.path === path && Math.abs(d.k - k) <= 4);
        if (near) { if (near.k === k && h > near.h) { near.h = h; near.hold = this.holdFor(h); } continue; }
        if (h < STRATA.barrow || h < this.height(path, k + 1) || cool[k] > 0 || this.clearZone(path, s)) continue;
        this.dams.push({ id: this.nextId++, path, k, s, h, hold: this.holdFor(h), t: 0, held: 0 });
      }
    }
    // the undead call up what lies in the piles they reach
    for (const q of this.wake) {
      const cost = (3 * STRATA.full) / Math.max(4, STRATA.raise(this.waveNo) * (this.hosts[q.path] || 20));
      const a = this.st[q.path];
      let left = this.sum(q.path, q.k);
      while (left >= cost) {
        let need = cost;
        for (let j = 0; j < 4 && need > 0; j++) { const c = a[q.k * 4 + j]; if (c < 0) continue; const t = Math.min(C[c], Math.ceil(need)); C[c] -= t; need -= t; }
        left -= cost;
        const e = w.spawn(ENEMY_INDEX.skeleton, q.path, 0, q.hpMul, (q.k + 0.5) * STRATA.step);
        if (e < 0) break;
        this.raised[e] = 1; w.eGoldMul[e] = 0; w.eStun[e] = 0.8; this.raisedN++;
      }
    }
    this.wake.length = 0;
  }

  private holdFor(h: number) { return STRATA.holdLow + (STRATA.holdFull - STRATA.holdLow) * Math.max(0, (h - STRATA.barrow) / (STRATA.maxH - STRATA.barrow)); }

  /** burn the piles on a road (every road: -1), or only those within `last` metres of the gate */
  burnAll(path = -1, last = Infinity) {
    const C = this.w.surface.corpse;
    if (path < 0) { C.fill(0); return; }
    const a = this.st[path], from = Math.max(0, Math.floor(a.length / 4 - last / STRATA.step));
    for (let k = from * 4; k < a.length; k++) if (a[k] >= 0) C[a[k]] = 0;
  }
}
