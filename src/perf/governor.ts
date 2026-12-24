// Keeps the frame rate steady by trading picture detail, never the battle: it does not touch the sim, the number of foes, or
// their size and colours. Two ladders, because the graphics card and the processor run out for different reasons:
//   picture  first the dear parts of the battle paintings' look (rock relief, how near trees and rock go simple, stones and tufts on the ground,
//            contact shading and the glare pass), then how often shadows are redrawn, at the very end the pass that keeps edges from crawling (post/steady.ts) and, last of all, resolution (never under 0.7 pixels per CSS pixel)
//   load     effect particles, how early the crowd switches to its simpler meshes, and how many triangles it may use
// Nothing on the ladders rebuilds a shader (that would be a stutter of its own): only sizes, rates and counts change.
//
// It steps down after a second of missed frames. It steps up only after a long steady stretch, one rung as a trial, and
// after a failed trial it waits twice as long before the next, so it settles instead of flickering between two rungs.

import type { Thrift } from './ease';

export type QualityId = 'auto' | 'low' | 'medium' | 'high' | 'ultra';
export const QUALITIES: readonly QualityId[] = ['auto', 'low', 'medium', 'high', 'ultra'];

export interface Rung extends Thrift { /** resolution */ scale: number; steady: boolean; /** frames between two shadow maps, and between two looks for large bright places */ shadowEvery: number; glareEvery: number }
const ALL: Rung = { relief: 1, near: 0, ground: 1, ao: 1, scale: 1, steady: true, shadowEvery: 2, glareEvery: 1 };
const SPARE: Rung = { ...ALL, relief: 0, near: 34, ground: 0.35, ao: 0, glareEvery: 4 };
/** rung 0 is the full picture. Each step eases in (ease.ts). Resolution goes last: fewer pixels make thin, far things shimmer. */
export const PICTURE: readonly Rung[] = [
  { ...ALL, shadowEvery: 1 },
  { ...ALL },
  { ...ALL, relief: 0 },
  { ...ALL, relief: 0, near: 34 },
  { ...ALL, relief: 0, near: 34, ground: 0.35 },
  { ...SPARE }, // the land has given what it can: now the passes over the finished picture
  { ...SPARE, shadowEvery: 3 },
  { ...SPARE, shadowEvery: 5 },
  { ...SPARE, shadowEvery: 5, scale: 0.85 },
  { ...SPARE, shadowEvery: 6, scale: 0.7, steady: false },
];
/** the last rung that takes only what is extra, and the deepest that still draws every pixel */
export const EXTRAS = 5, FULL_RES = 7;
export const LOAD = [
  { particles: 1, far: 1, crowd: 1 },
  { particles: 0.6, far: 1.6, crowd: 0.5 },
  { particles: 0.35, far: 2.6, crowd: 0.25 },
] as const;
/** Ultra's crowd: how many times the triangles (horde/levels.ts), and full bodies from this share of the usual size */
export const LAVISH = { crowd: 4, near: 0.5 };

/** where each setting starts, and how far Auto may go */
export const START: Record<QualityId, { picture: number; load: number }> = {
  auto: { picture: 1, load: 0 }, low: { picture: 8, load: 2 }, medium: { picture: 5, load: 1 }, high: { picture: 1, load: 0 }, ultra: { picture: 0, load: 0 },
};

/** a frame this long missed a 60 Hz beat */
const LATE = 19.5;
/** half the speed and less: do not rest between two steps down */
const CRAWL = 32;
/** more late frames than this and there is no room to go up, though it is not slow */
const TIGHT = 0.05;
/** main-thread work above this leaves the processor to blame */
const CPU_BUSY = 13;
const WINDOW = 1; // seconds per verdict
const FIRST_TRIAL = 14, LONGEST_WAIT = 240;

export class Governor {
  picture: number; load: number;
  /** called when a rung changes */
  onChange: () => void = () => {};
  private n = 0; private late = 0; private t = 0; private work = 0;
  private bad = 0; private steady = 0;
  private wait = FIRST_TRIAL;
  private trial: 'picture' | 'load' | null = null; private trialT = 0;
  constructor(public quality: QualityId, saved: { picture: number; load: number } | null = null) {
    const s = quality === 'auto' && saved ? saved : START[quality];
    this.picture = clamp(s.picture, PICTURE.length); this.load = clamp(s.load, LOAD.length);
  }
  /** can the resolution be lowered at all on this screen? */
  canShrink: () => boolean = () => true;
  private get deepest(): number { return this.canShrink() ? PICTURE.length - 1 : FULL_RES; }
  get auto(): boolean { return this.quality === 'auto'; }
  set(q: QualityId): void { this.quality = q; this.picture = START[q].picture; this.load = START[q].load; this.reset(); this.wait = FIRST_TRIAL; this.onChange(); }
  /** forget the running measurement (a loading screen, a hidden tab) */
  reset(): void { this.n = this.late = this.t = this.work = this.bad = this.steady = 0; this.trial = null; }

  /**
   * One drawn frame: the gap since the last one and the main-thread work in it, ms. `calm`: no battle is running.
   * A single hitch (loading, garbage collection) is not a reason to change anything.
   */
  frame(gap: number, work: number): void {
    if (!this.auto) return;
    if (gap > 250) { this.reset(); return; }
    this.n++; this.t += gap / 1000; this.work += work;
    if (gap > LATE) this.late++;
    if (this.t < WINDOW) return;
    const share = this.late / this.n, slow = share > 0.2, crawls = (this.t / this.n) * 1000 > CRAWL, work1 = this.work / this.n, dt = this.t;
    this.n = this.late = this.t = this.work = 0;
    if (slow) {
      this.steady = 0;
      if (this.trial) { // it did not hold: back, and be slower to try again
        this[this.trial]++; this.trial = null; this.bad = 0;
        this.wait = Math.min(LONGEST_WAIT, this.wait * 2);
        this.onChange();
        return;
      }
      if (++this.bad < 2 && !crawls) return; // a second to see what the last step brought
      this.bad = 0;
      const cpu = work1 > CPU_BUSY;
      const canLoad = this.load < LOAD.length - 1, canPicture = this.picture < this.deepest;
      if (!canLoad && !canPicture) return; // nothing left to give
      // processor: effects and crowd detail first. Graphics card: the extras, then effects, then shadow rate, resolution last
      const pick = canLoad && (cpu || this.picture >= EXTRAS || !canPicture) ? 'load' : canPicture ? 'picture' : 'load';
      this[pick]++;
      this.onChange();
      return;
    }
    this.bad = 0; this.steady += dt;
    if (this.trial) { this.trialT += dt; if (this.trialT > 6) { this.trial = null; this.wait = Math.max(FIRST_TRIAL, this.wait / 2); } return; }
    if (share > TIGHT) { this.steady = 0; return; } // it holds, but with nothing to spare
    if (this.steady < this.wait) return;
    // crowd and effects first: they are what the player looks at
    const up = this.load > 0 && work1 < CPU_BUSY - 3 ? 'load' : this.picture > START.auto.picture ? 'picture' : null;
    if (!up) return;
    this[up]--; this.trial = up; this.trialT = 0; this.steady = 0;
    this.onChange();
  }
  get label(): string {
    const p = PICTURE[this.picture], l = LOAD[this.load];
    return `${this.quality} · resolution ${(p.scale * 100).toFixed(0)}%${p.relief ? '' : p.near ? ', plain rock' : ', no rock relief'}${p.ground < 1 ? ', bare ground' : ''}${p.ao ? '' : ', no soft shading'}, shadows every ${p.shadowEvery === 1 ? 'frame' : `${p.shadowEvery} frames`}, effects ${(l.particles * 100).toFixed(0)}%`;
  }
}
const clamp = (v: number, n: number): number => Math.max(0, Math.min(n - 1, Math.round(Number.isFinite(v) ? v : 0)));

/** When to redraw the shadow map: every `every` frames, and rather on a frame that runs no sim step, so heavy work never piles up. */
/** The shadow map is redrawn every so many frames: from the play camera at least every second one. A foe walks 5 cm in between,
 *  about a pixel there, and less than one dot of the map */
export const shadowEvery = (rung: number, eye: number): number => Math.max(rung, eye > 45 ? 2 : 1);

export class ShadowBeat {
  private since = 99;
  due(every: number, simRan: boolean): boolean {
    this.since++;
    if (this.since < every || (every > 1 && simRan && this.since < every + 1)) return false;
    this.since = 0;
    return true;
  }
}
