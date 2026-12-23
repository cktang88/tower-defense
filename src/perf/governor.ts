// Keeps the frame rate steady by trading picture detail, never the battle: it does not touch the sim, the number of foes, or
// their size and colours. Two ladders, because the graphics card and the processor run out for different reasons:
//   picture  how often shadows are redrawn, contact shading, at the very end the pass that keeps edges from crawling (post/steady.ts) and, last of all, resolution (never under 0.7 pixels per CSS pixel)
//   load     effect particles, and how early the crowd switches to its far mesh
// Nothing on the ladders rebuilds a shader (that would be a stutter of its own): only sizes, rates and counts change.
//
// It steps down after a second of missed frames. It steps up only after a long steady stretch, one rung as a trial, and
// after a failed trial it waits twice as long before the next, so it settles instead of flickering between two rungs.

export type QualityId = 'auto' | 'low' | 'medium' | 'high' | 'ultra';
export const QUALITIES: readonly QualityId[] = ['auto', 'low', 'medium', 'high', 'ultra'];

/** rung 0 is the full picture. Resolution goes last: fewer pixels make thin, far things shimmer. */
export const PICTURE = [
  { scale: 1, ao: true, steady: true, shadowEvery: 1 },
  { scale: 1, ao: true, steady: true, shadowEvery: 2 },
  { scale: 1, ao: false, steady: true, shadowEvery: 2 }, // contact shading is the first thing to go: it is extra, the rest is the picture itself
  { scale: 1, ao: false, steady: true, shadowEvery: 3 },
  { scale: 1, ao: false, steady: true, shadowEvery: 5 },
  { scale: 0.85, ao: false, steady: true, shadowEvery: 5 },
  { scale: 0.7, ao: false, steady: false, shadowEvery: 6 },
] as const;
/** the deepest rung that still draws every pixel */
const FULL_RES = 4;
export const LOAD = [
  { particles: 1, far: 1 },
  { particles: 0.6, far: 1.3 },
  { particles: 0.35, far: 1.7 },
] as const;

/** where each setting starts, and how far Auto may go */
export const START: Record<QualityId, { picture: number; load: number }> = {
  auto: { picture: 1, load: 0 }, low: { picture: 5, load: 2 }, medium: { picture: 2, load: 1 }, high: { picture: 1, load: 0 }, ultra: { picture: 0, load: 0 },
};

/** a frame this long missed a 60 Hz beat */
const LATE = 19.5;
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
    const slow = this.late / this.n > 0.2, work1 = this.work / this.n, dt = this.t;
    this.n = this.late = this.t = this.work = 0;
    if (slow) {
      this.steady = 0;
      if (this.trial) { // it did not hold: back, and be slower to try again
        this[this.trial]++; this.trial = null; this.bad = 0;
        this.wait = Math.min(LONGEST_WAIT, this.wait * 2);
        this.onChange();
        return;
      }
      if (++this.bad < 2) return;
      this.bad = 0;
      const cpu = work1 > CPU_BUSY;
      const canLoad = this.load < LOAD.length - 1, canPicture = this.picture < this.deepest;
      if (!canLoad && !canPicture) return; // nothing left to give
      // processor: effects and crowd detail first. Graphics card: shadow rate, then effects, then shading, resolution last
      const pick = canLoad && (cpu || this.picture >= 2 || !canPicture) ? 'load' : canPicture ? 'picture' : 'load';
      this[pick]++;
      this.onChange();
      return;
    }
    this.bad = 0; this.steady += dt;
    if (this.trial) { this.trialT += dt; if (this.trialT > 6) { this.trial = null; this.wait = Math.max(FIRST_TRIAL, this.wait / 2); } return; }
    if (this.steady < this.wait) return;
    // crowd and effects first: they are what the player looks at
    const up = this.load > 0 && work1 < CPU_BUSY - 3 ? 'load' : this.picture > START.auto.picture ? 'picture' : null;
    if (!up) return;
    this[up]--; this.trial = up; this.trialT = 0; this.steady = 0;
    this.onChange();
  }
  get label(): string {
    const p = PICTURE[this.picture], l = LOAD[this.load];
    return `${this.quality} · resolution ${(p.scale * 100).toFixed(0)}%${p.ao ? '' : ', no soft shading'}, shadows every ${p.shadowEvery === 1 ? 'frame' : `${p.shadowEvery} frames`}, effects ${(l.particles * 100).toFixed(0)}%`;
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
