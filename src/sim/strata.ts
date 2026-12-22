// Corpse Strata (docs/design/new-dimension.md): your kills build a dam, and you choose when it breaks.
// The dead pile into a hill, the hill holds the horde, and when its time is up it bursts and they flood through. Before
// that you may blow it into the crowd packed against it. On an undead road the hill gets up and marches instead.
// PROTOTYPE: off by default (World.strata.on). Mass lives in Surface.corpse, one byte per 2 m cell; this file owns the
// rules that read it. Everything is integer mass and fixed order, with no random rolls.
import { ENEMY_TYPES, ENEMY_INDEX, type EnemyDef } from './enemies';
import { pathPoint } from './map';
import { CORPSE_UNIT, SURF } from './surface';
import { ALL_ELEMENTS, ELEMENT_INDEX, type ElementId } from './components';
import type { World } from './world';

// tuning runs only: override a number from the environment (removed once the gate passes)
const T = (k: string, d: number) => { const v = (globalThis as { process?: { env?: Record<string, string> } }).process?.env?.['STRATA_' + k]; return v ? +v : d; };
export const STRATA = {
  /** metres of road per station, and mass across one station that makes a full Barrow, about twice an orc's height */
  step: 2, full: 640, maxH: 5,
  mound: 1.2, barrow: T('BARROW', 2.2),
  /** seconds a low and a full Barrow hold the horde */
  holdLow: T('HOLD', 6), holdFull: 8,
  /** no dam within this many metres of the gate or of a palisade: there a hill holds nobody */
  clear: 30,
  /** after a burst: share that stays, share that slides `creep` stations down the road over `slide` seconds; the rest is trampled away */
  keep: T('KEEP', 0.45), carry: 0.4, creep: 5, slide: 0.7,
  /** between waves a quarter rots */
  decay: 0.25,
  /** torches a wave, shared by every road: burn one road's hills before the wave, or keep the torch and blow one during it. Free blowing
   *  made "blow every hill at once" the best play everywhere (leaks 0.5 -> 0.13), which is no choice at all */
  torches: T('TORCHES', 1),
  /** blowing a hill: reach (m) at no and full height, share of its own max hp a foe at the crest loses at no and full height,
   *  what is left of that at the rim, for a foe standing alone rather than in a crush of `crush`, and for heavies and bosses */
  blast: { r0: T('R0', 10), r1: T('R1', 16), dmg0: T('BLOW0', 1), dmg1: T('BLOW1', 2), rim: 0.35, alone: 0.4, crush: 4, heavy: 0.35, boss: 0.1, rubble: 0.15 },
  /** fire eats this much mass a second from a cell */
  burn: T('BURN', 10),
  /** solid bodies in each 0.9 m of a packed column (goblins and orcs, src/sim/crowd.ts) */
  pack: 7,
  /** the break travels back through the crowd at this speed (m/s); within `toss` metres it throws, beyond that they flood through at `flood` times their pace */
  breakV: 18, toss: 11, flood: T('FLOOD', 1.35), floodTime: 3.5,
  /** a full Barrow (three stations deep) raises this share of the road's host when the undead reach it: nothing in act 1, half in act 2 */
  raise: (wave: number) => (wave < 8 ? 0 : wave < 15 ? T('RAISE', 0.24) : 2 * T('RAISE', 0.24)), raiseEvery: 0.25,
  /** mass a whole road's dead leave behind in one wave, however many marched: later waves are longer, so they build more */
  roadMass: (wave: number) => (900 + 300 * wave) * T('MASS', 3),
  /** bodies tumble onto the tallest heap within this many stations, so a kill zone builds one hill and not a carpet */
  gather: 5,
  /** a full hill's flanks reach this many stations either side of its crest */
  flank: 4,
  /** one body never leaves more than this (bosses, and early waves of a few big foes) */
  bodyCap: 70,
} as const;

/** one hill: stations k0..k1 with its crest at k, `h` metres high */
export interface Hill { path: number; k: number; k0: number; k1: number; s: number; h: number }
export interface Dam { id: number; path: number; k: number; s: number; h: number; hold: number; t: number; held: number }

export class Strata {
  on = false;
  dams: Dam[] = [];
  /** units per half unit of enemy mass, set per wave so every wave builds a comparable pile */
  scale = 1;
  bursts = 0; surged = 0; raisedN = 0; biggest = 0; blown = 0; blownHits = 0; torched = 0;
  /** torches left until the wave after this one is over */
  torches: number = STRATA.torches;
  /** roads whose host this wave is undead: only they raise what lies there */
  undead: boolean[] = [];
  /** how many more each road may raise this wave: what lay there when it began. A legion does not raise its own fresh dead */
  private risers: number[] = [];
  /** element of the last body laid in each cell: a blown hill goes up in the element most of it died to */
  readonly hue: Uint8Array;
  /** parts of a burst hill still sliding down the road */
  private slides: { path: number; k: number; j: number; m: number; left: number; at: number }[] = [];
  /** which dam holds each foe (0: none), and whether a pile raised it (no gold, no body) */
  private mark: Int32Array;
  raised: Uint8Array;
  /** seconds of flood left: a burst dam's crowd runs at `flood` speed */
  rush: Float32Array;
  /** foes a burst is about to throw: the break runs back through the crowd from the crest */
  private wave: { i: number; serial: number; at: number; gap: number; f: number }[] = [];
  private now = 0;
  private st: Int32Array[] = []; // four cells per station, -1 padded
  private cool: Float32Array[] = [];
  private frac = 0; private clock = 0; private nextId = 1;
  private hosts: number[] = []; private waveNo = 1;
  private wake: { path: number; k: number; hpMul: number }[] = [];

  constructor(private w: World, cap: number) {
    this.hue = new Uint8Array(w.surface.corpse.length); this.mark = new Int32Array(cap); this.raised = new Uint8Array(cap); this.rush = new Float32Array(cap);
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
    const n = this.st.length, mass = this.st.map(() => 0), dead = this.st.map(() => 0); this.hosts = this.st.map(() => 0);
    for (const o of orders) {
      const d = ENEMY_TYPES[o.type], p = o.path % n;
      if (d.flying) continue;
      mass[p] += d.mass / CORPSE_UNIT; this.hosts[p]++; if (raiser(d)) dead[p]++;
    }
    this.waveNo = wave;
    this.undead = dead.map((d, p) => d > 0 && d >= this.hosts[p] * 0.5);
    this.risers = this.st.map((_, p) => (this.undead[p] ? this.willRaise(p, wave, this.hosts[p]) : 0));
    this.scale = STRATA.roadMass(wave) / Math.max(1, ...mass);
    this.frac = 0; this.clock = 0;
    if (this.w.aliveCount) return; // called early: the hills on the road still hold
    this.dams.length = 0; this.wave.length = 0; this.slides.length = 0; this.mark.fill(0);
    for (const c of this.cool) c.fill(0);
  }

  /** the road is quiet: a quarter rots away, and there is a new torch */
  endWave() {
    if (!this.on) return;
    const C = this.w.surface.corpse;
    for (let k = 0; k < C.length; k++) if (C[k]) C[k] = Math.floor(C[k] * (1 - STRATA.decay));
    this.torches = STRATA.torches;
  }

  /** every hill on a road (or on all of them): stretches over a tenth full with a crest of at least a mound */
  hills(path = -1): Hill[] {
    const out: Hill[] = [];
    for (let p = path < 0 ? 0 : path; p < (path < 0 ? this.st.length : path + 1); p++) {
      const N = this.st[p].length / 4;
      for (let k = 0; k < N; k++) {
        if (this.sum(p, k) < STRATA.full * 0.1) continue;
        const k0 = k; let best = k, h = 0;
        for (; k < N && this.sum(p, k) >= STRATA.full * 0.1; k++) { const q = this.height(p, k); if (q > h) { h = q; best = k; } }
        if (h >= STRATA.mound) out.push({ path: p, k: best, k0, k1: k - 1, s: (best + 0.5) * STRATA.step, h });
      }
    }
    return out;
  }
  /** the hill nearest to a point on the ground, within `r` metres of its crest */
  hillNear(x: number, z: number, r = 8): Hill | null {
    const p = { x: 0, z: 0, tx: 0, tz: 0 };
    let best: Hill | null = null, bd = r * r;
    for (const h of this.hills()) { pathPoint(this.w.map.paths[h.path], h.s, p); const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; best = h; } }
    return best;
  }

  /** about how many skeletons a road's hills would raise for an undead host of this size */
  willRaise(path: number, wave: number, host: number): number {
    const cost = this.raiseCost(wave, host);
    if (cost === Infinity) return 0;
    let n = 0;
    for (let k = 0; k < this.st[path].length / 4; k++) { const m = this.sum(path, k); if (m >= STRATA.full * 0.2) n += Math.floor(m / cost); }
    return n;
  }
  private raiseCost(wave: number, host: number) { const r = STRATA.raise(wave); return r > 0 ? (3 * STRATA.full) / Math.max(4, r * (host || 20)) : Infinity; }

  /** between waves: burn the dead of one road, every hill and heap on it */
  torch(path: number): boolean {
    if (!this.on || this.torches <= 0 || this.w.waveActive()) return false;
    this.torches--; this.torched++;
    const C = this.w.surface.corpse;
    for (const c of this.st[path]) if (c >= 0) C[c] = 0;
    return true;
  }

  /**
   * During a wave: blow the hill into whoever stands near it. The higher the hill and the tighter they are packed, the
   * harder it hits; light foes are thrown back up the road. It goes up in the element most of its dead died to.
   */
  blow(h: Hill): boolean {
    const w = this.w;
    if (!this.on || this.torches <= 0 || !w.waveActive()) return false;
    this.torches--;
    const a = this.st[h.path], C = w.surface.corpse, tally = new Float64Array(8), f = h.h / STRATA.maxH, B = STRATA.blast;
    const p = { x: 0, z: 0, tx: 0, tz: 0 };
    pathPoint(w.map.paths[h.path], h.s, p);
    for (let k = h.k0; k <= h.k1; k++) for (let j = 0; j < 4; j++) {
      const c = a[k * 4 + j]; if (c < 0) continue;
      tally[this.hue[c]] += C[c]; C[c] = Math.floor(C[c] * B.rubble);
    }
    if (this.risers[h.path] > 0) this.risers[h.path] = Math.min(this.risers[h.path], this.willRaise(h.path, this.waveNo, this.hosts[h.path]));
    let el = 0; for (let e = 1; e < ALL_ELEMENTS.length; e++) if (tally[e] > tally[el]) el = e;
    for (let q = this.dams.length - 1; q >= 0; q--) {
      const d = this.dams[q];
      if (d.path !== h.path || d.k < h.k0 - 1 || d.k > h.k1 + 1) continue;
      for (let i = 0; i < w.eCount; i++) if (this.mark[i] === d.id) this.mark[i] = 0; // the road is open: whoever lives marches on
      this.dams.splice(q, 1);
    }
    for (let k = Math.max(0, h.k - 6); k <= Math.min(a.length / 4 - 1, h.k + 6); k++) this.cool[h.path][k] = 8;
    this.blown++;
    this.blownHits += w.hillBlast(p, B.r0 + (B.r1 - B.r0) * f, B.dmg0 + (B.dmg1 - B.dmg0) * f, ALL_ELEMENTS[el], B);
    return true;
  }

  hueSave(): number[] { const C = this.w.surface.corpse, out: number[] = []; for (let c = 0; c < C.length; c++) if (C[c]) out.push(this.hue[c]); return out; }
  /** after loadCorpses: hues in the same cell order */
  hueLoad(a: number[]) { const C = this.w.surface.corpse; for (let c = 0, q = 0; c < C.length; c++) if (C[c]) this.hue[c] = a[q++] ?? 0; }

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
  bury(i: number, mass: number, element: ElementId) {
    const n = this.units(i, mass), path = this.w.ePath[i];
    if (!n || path < 0) return;
    const a = this.st[path], N = a.length / 4, C = this.w.surface.corpse, k0 = Math.max(0, Math.min(N - 1, Math.floor(this.w.eS[i] / STRATA.step)));
    let k = k0, best = STRATA.full * 0.1;
    for (let q = Math.max(0, k0 - STRATA.gather); q <= Math.min(N - 1, k0 + STRATA.gather); q++) { const m = this.sum(path, q); if (m > best) { best = m; k = q; } }
    if (best >= STRATA.full) { // the top is full: the sides fill to a cone, nearest where they are dying; what a whole hill cannot take is trampled
      const c = k, way = k0 < k ? -1 : 1;
      k = -1;
      for (let q = 1; q <= STRATA.flank && k < 0; q++) for (const t of [c + q * way, c - q * way]) if (t >= 0 && t < N && this.sum(path, t) < STRATA.full * (1 - q / (STRATA.flank + 1))) { k = t; break; }
      if (k < 0) return;
    }
    let c = -1, low = 256;
    for (let j = 0; j < 4; j++) { const t = a[k * 4 + j]; if (t >= 0 && C[t] < low) { low = C[t]; c = t; } }
    if (c >= 0) { this.add(c, n); this.hue[c] = ELEMENT_INDEX[element]; }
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

  /** how high a hill lifts someone standing on it */
  lift(path: number, s: number, across: number): number {
    const q = s / STRATA.step - 0.5, k = Math.floor(q), f = q - k, u = Math.min(1, Math.abs(across) / 5.2);
    return (this.height(path, Math.max(0, k)) * (1 - f) + this.height(path, k + 1) * f) * (1 - u * u * u);
  }

  private clearZone(path: number, s: number): boolean {
    if (s > this.w.map.paths[path].length - STRATA.clear) return true;
    if (this.w.barricades.length) {
      const p = { x: 0, z: 0, tx: 0, tz: 0 }; pathPoint(this.w.map.paths[path], s, p);
      for (const b of this.w.barricades) if ((b.x - p.x) ** 2 + (b.z - p.z) ** 2 < STRATA.clear ** 2) return true;
    }
    return false;
  }

  /** Per walker, per tick, before it moves. True: the pile holds it still this tick. */
  hold(i: number, def: EnemyDef, dt: number): boolean {
    const w = this.w, path = w.ePath[i], s = w.eS[i], m = this.mark[i];
    if (w.eBuried[i]) return false;
    if (this.undead[path] && raiser(def)) {
      const k = Math.floor(s / STRATA.step);
      if (this.risers[path] > 0 && !this.raised[i] && this.sum(path, k) >= STRATA.full * 0.2 && !this.wake.some((q) => q.path === path && q.k === k)) this.wake.push({ path, k, hpMul: w.eMaxHp[i] / (def.hp * w.diff.hp * (w.eAffix[i] & 1 ? 3 : 1)) });
      return false; // a legion walks over its own kind and calls it up
    }
    if (def.mass >= 6) return false; // heavies wade through
    if (m && !this.dams.some((d) => d.id === m)) { w.eVx[i] *= 0.6; w.eVz[i] *= 0.6; w.eStuck[i] = 0; return true; } // the break has not reached it yet
    for (const d of this.dams) {
      if (d.path !== path) continue;
      const mine = m === d.id, gap = d.s - s;
      if (!mine && (gap < 0 || gap > 1.2 + (d.held / STRATA.pack) * 0.9)) continue;
      if (!w.delay(i, dt)) { this.mark[i] = 0; return false; } // out of patience: over the top at once
      if (!mine) { this.mark[i] = d.id; d.held++; }
      w.eVx[i] *= 0.6; w.eVz[i] *= 0.6; w.eStuck[i] = 0;
      if (d.hold - d.t > 0.6) w.eAnim[i] += dt * 1.5; // just before it goes they stop shoving: a short silence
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
      this.wave.push({ i, serial: w.eSerial[i], at: this.now + gap / STRATA.breakV, gap, f: Math.min(1, 0.45 + d.held / 90) });
      n++;
    }
    const a = this.st[d.path], C = w.surface.corpse, N = a.length / 4;
    // the whole hill goes, not just its near face; from the far end back, so nothing is thrown twice
    let k0 = d.k, k1 = d.k;
    while (k0 > 0 && d.k - k0 < 4 && this.height(d.path, k0 - 1) >= STRATA.mound) k0--;
    while (k1 < N - 1 && k1 - d.k < 9 && this.height(d.path, k1 + 1) >= STRATA.mound) k1++;
    for (let k = k1; k >= k0; k--) for (let j = 0; j < 4; j++) {
      const c = a[k * 4 + j]; if (c < 0 || !C[c]) continue;
      const m = C[c], go = Math.floor(m * STRATA.carry);
      C[c] = Math.floor(m * STRATA.keep) + go;
      if (go > 0) this.slides.push({ path: d.path, k, j, m: go, left: STRATA.creep, at: this.now + STRATA.slide / STRATA.creep });
    }
    // nothing dams this stretch again until the flood is through
    for (let k = Math.max(0, d.k - 6); k <= Math.min(N - 1, d.k + 6); k++) this.cool[d.path][k] = 8;
    this.bursts++; this.surged += n; this.biggest = Math.max(this.biggest, n);
  }

  /** one foe is let go: near the crest it is thrown and tumbles for a second, further back it floods through. A bigger crowd breaks through harder */
  private release(i: number, gap: number, force: number) {
    const w = this.w, p = { x: 0, z: 0, tx: 0, tz: 0 };
    this.mark[i] = 0;
    this.rush[i] = STRATA.floodTime;
    if (gap > STRATA.toss * force || w.ePath[i] < 0) return;
    const f = (1 - gap / (STRATA.toss * force)) * force, j = (i * 7) % 8;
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
        if (o.at <= this.now) this.release(o.i, o.gap, o.f); else this.wave[q++] = o;
      }
      this.wave.length = q;
    }
    if (this.slides.length) { // the landslide: a station every slide/creep seconds, furthest part first
      const C = this.w.surface.corpse;
      let q = 0;
      for (const o of this.slides) {
        while (o.left > 0 && o.at <= this.now) {
          const a = this.st[o.path], c = a[o.k * 4 + o.j], t = o.k * 4 + 7 < a.length ? a[o.k * 4 + 4 + o.j] : -1;
          if (t < 0) { o.left = 0; break; }
          const mv = Math.min(o.m, C[c], 255 - C[t]);
          if (t !== c && mv > 0) { C[c] -= mv; C[t] += mv; this.hue[t] = this.hue[c]; o.m = mv; }
          o.k++; o.left--; o.at += STRATA.slide / STRATA.creep;
        }
        if (o.left > 0) this.slides[q++] = o;
      }
      this.slides.length = q;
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
          if (best >= 0) { const mv = (C[c] - low) >> 1; C[c] -= mv; C[best] += mv; this.hue[best] = this.hue[c]; }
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
      const cost = this.raiseCost(this.waveNo, this.hosts[q.path]);
      const a = this.st[q.path];
      let left = this.sum(q.path, q.k);
      while (left >= cost && this.risers[q.path] > 0) {
        let need = cost;
        for (let j = 0; j < 4 && need > 0; j++) { const c = a[q.k * 4 + j]; if (c < 0) continue; const t = Math.min(C[c], Math.ceil(need)); C[c] -= t; need -= t; }
        left -= cost;
        const e = w.spawn(ENEMY_INDEX.skeleton, q.path, 0, q.hpMul, (q.k + 0.5) * STRATA.step);
        if (e < 0) break;
        this.risers[q.path]--; this.raised[e] = 1; w.eGoldMul[e] = 0; w.eStun[e] = 0.8; this.raisedN++;
      }
    }
    this.wake.length = 0;
  }

  holdFor(h: number) { return STRATA.holdLow + (STRATA.holdFull - STRATA.holdLow) * Math.max(0, (h - STRATA.barrow) / (STRATA.maxH - STRATA.barrow)); }
}

const raiser = (d: EnemyDef) => d.kind === 'skeleton' || d.kind === 'shaman';
