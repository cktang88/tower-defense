// Names what a slow frame spent its time on. Cheap enough to leave on: a few timer reads per frame.
//
//   perf.time('horde', () => horde.update(...))     // or perf.begin('horde') ... perf.end()
//   perf.add('job: rocks', 3.1)                     // time measured elsewhere
// Spans nest: a parent's own time excludes its children, so the biggest number names the real cause.

export interface Hitch {
  /** seconds since the page opened */
  at: number;
  /** time between this frame and the one before it, ms */
  gap: number;
  /** main-thread time inside the frame, ms */
  work: number;
  /** what the player was doing */
  where: string;
  /** biggest costs, ms, largest first */
  parts: [string, number][];
}

/** a frame this late is a stutter (two missed frames at 60 Hz) */
export const HITCH_MS = 50;

export class PerfMonitor {
  /** say where the player is, e.g. "wave 3, combat" */
  where: () => string = () => '';
  /** last frame's own time per part, ms */
  parts = new Map<string, number>();
  /** the same, averaged over the last second or so */
  readonly mean = new Map<string, number>();
  readonly hitches: Hitch[] = [];
  worst: Hitch | null = null;
  frames = 0;
  /** ring of the last 240 frame gaps and work times, ms */
  readonly gaps = new Float32Array(240);
  readonly works = new Float32Array(240);
  private open: { name: string; t: number; child: number }[] = [];
  private cur = new Map<string, number>();
  private t0 = -1;
  private work = 0;
  constructor(private now: () => number = () => performance.now()) {}

  /** the frame being measured now (or just finished): own time per part */
  get current(): ReadonlyMap<string, number> { return this.cur; }
  begin(name: string): void { this.open.push({ name, t: this.now(), child: 0 }); }
  end(): void {
    const s = this.open.pop();
    if (!s) return;
    const ms = this.now() - s.t;
    this.put(s.name, ms - s.child);
    if (this.open.length) this.open[this.open.length - 1].child += ms;
  }
  time<T>(name: string, f: () => T): T { this.begin(name); try { return f(); } finally { this.end(); } }
  /** time measured elsewhere; counts as a child of the open span */
  add(name: string, ms: number): void { this.put(name, ms); if (this.open.length) this.open[this.open.length - 1].child += ms; }
  private put(name: string, ms: number): void { this.cur.set(name, (this.cur.get(name) ?? 0) + ms); }

  /** Closes the last frame: it lasted until now, so work done between frames counts towards it too. */
  frameStart(): void {
    const now = this.now(), t0 = this.t0;
    this.open.length = 0;
    this.t0 = now;
    for (const [k, m] of this.mean) { const v = m * 0.97 + (this.cur.get(k) ?? 0) * 0.03; if (v < 0.002) this.mean.delete(k); else this.mean.set(k, v); }
    for (const [k, ms] of this.cur) if (!this.mean.has(k)) this.mean.set(k, ms * 0.03);
    const done = this.cur; this.cur = this.parts; this.parts = done; this.cur.clear();
    if (t0 < 0) return;
    const gap = now - t0, i = this.frames++ % this.gaps.length;
    this.gaps[i] = gap; this.works[i] = this.work;
    if (gap < HITCH_MS) return;
    let claimed = 0;
    for (const ms of done.values()) claimed += ms;
    const parts: [string, number][] = [...done];
    if (gap - claimed > 4) parts.push(['outside the game code (browser, graphics card)', gap - claimed]);
    parts.sort((a, b) => b[1] - a[1]);
    const h: Hitch = { at: t0 / 1000, gap, work: this.work, where: this.where(), parts: parts.slice(0, 4) };
    this.hitches.push(h);
    if (this.hitches.length > 40) this.hitches.shift();
    if (!this.worst || gap > this.worst.gap) this.worst = h;
  }
  frameEnd(): void { this.work = this.now() - this.t0; }
  /** the time until the next frame is not a stutter (the tab was hidden, a loading screen was up) */
  skip(): void { this.t0 = -1; }
  /** forget every stutter so far */
  reset(): void { this.skip(); this.hitches.length = 0; this.mean.clear(); this.worst = null; }
}

export const perf = new PerfMonitor();
export const describe = (h: Hitch): string =>
  `${h.gap.toFixed(0)} ms at ${h.at.toFixed(1)} s${h.where ? ` (${h.where})` : ''}: ${h.parts.length ? h.parts.map(([n, ms]) => `${n} ${ms.toFixed(0)} ms`).join(', ') : 'not in game code'}`;
