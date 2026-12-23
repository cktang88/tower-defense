// Frame-budget scheduler: deferred work runs in small slices, a few milliseconds per frame.
//
//   jobs.add('rock meshes', function* () { for (const r of rocks) { build(r); yield; } }, { priority: PRI.soon });
//   jobs.frame(mode)      // once per frame, from the game loop
//   await task.done       // the value, or undefined when it was cancelled or failed (task.state says which)
//
// A job is a plain function (one slice), a generator that yields between slices, or an async function.
// `yield promise` parks a generator until the promise settles, and hands it the value. Never touch sim state from a job: when a
// slice runs depends on the player's machine, and the sim has to stay deterministic.
import { perf } from './monitor';

/** What the player is doing, which sets how much of a frame deferred work may take. */
export type Mode = 'combat' | 'build' | 'menu' | 'loading';
/** Milliseconds of deferred work per frame. */
export const BUDGET: Record<Mode, number> = { combat: 2.5, build: 6, menu: 8, loading: 14 };
/** The budget after a frame that took `gap` ms: a tenth of it when that is more. On a slow graphics card the processor mostly waits, and loading would otherwise take minutes. */
export const budgetFor = (mode: Mode, gap: number): number => Math.max(BUDGET[mode], Math.min(200, gap * 0.1));

/** Lower runs first. Jobs of equal priority take turns in the order they were added. */
export const PRI = { now: 0, soon: 10, normal: 20, idle: 30 } as const;

export type Job<T> = () => T | Promise<T> | Generator<unknown, T, any>;
export interface JobOptions {
  priority?: number;
  /** 'calm': never during combat (for slices that can't be made small). Default 'any'. */
  when?: 'any' | 'calm';
  /** jobs that share a lane run strictly one after another, also while the first is waiting on a promise */
  lane?: string;
  /** cancels the job when aborted */
  signal?: AbortSignal;
}
export type JobState = 'queued' | 'waiting' | 'done' | 'failed' | 'cancelled';

export interface Task<T = unknown> {
  readonly name: string;
  readonly state: JobState;
  readonly error: unknown;
  /** never rejects: undefined when cancelled or failed */
  readonly done: Promise<T | undefined>;
  /** longest slice so far, ms */
  readonly worst: number;
  priority: number;
  cancel(): void;
}

const isPromise = (v: unknown): v is Promise<unknown> => !!v && typeof (v as Promise<unknown>).then === 'function';
const isGen = (v: unknown): v is Generator<unknown, unknown, unknown> => !!v && typeof (v as Generator).next === 'function' && typeof (v as Generator).return === 'function';

class TaskImpl<T> implements Task<T> {
  state: JobState = 'queued';
  error: unknown = undefined;
  worst = 0;
  priority: number;
  readonly done: Promise<T | undefined>;
  readonly when: 'any' | 'calm';
  readonly lane: string | undefined;
  /** recent slice cost: a slice that would not fit in what is left of the budget waits for the next frame */
  est = 0;
  seq = 0;
  started = false;
  private gen: Generator<unknown, unknown, unknown> | null = null;
  private send: unknown = undefined;
  private fail: { e: unknown } | null = null;
  private settle!: (v: T | undefined) => void;
  constructor(readonly name: string, private job: Job<T>, o: JobOptions, private owner: Scheduler) {
    this.priority = o.priority ?? PRI.normal;
    this.when = o.when ?? 'any';
    this.lane = o.lane;
    this.done = new Promise((r) => { this.settle = r; });
    if (o.signal) { if (o.signal.aborted) this.cancel(); else o.signal.addEventListener('abort', () => this.cancel(), { once: true }); }
  }
  get ended(): boolean { return this.state === 'done' || this.state === 'failed' || this.state === 'cancelled'; }
  cancel(): void {
    if (this.ended) return;
    try { this.gen?.return(undefined); } catch (e) { console.warn(`[jobs] ${this.name}: cleanup failed`, e); }
    this.end('cancelled', undefined);
  }
  private end(state: JobState, v: T | undefined): void {
    this.state = state; this.gen = null;
    this.owner.drop(this);
    this.settle(v);
  }
  private park(p: Promise<unknown>, then: (v: unknown) => void): void {
    this.state = 'waiting';
    p.then((v) => { then(v); this.owner.rouse(); }, (e) => { if (this.ended) return; if (this.gen) { this.fail = { e }; this.state = 'queued'; } else this.failed(e); this.owner.rouse(); });
  }
  private failed(e: unknown): void {
    this.error = e;
    console.warn(`[jobs] ${this.name} failed:`, e);
    this.end('failed', undefined);
  }
  /** run one slice */
  step(): void {
    try {
      if (!this.started) {
        this.started = true;
        const r = this.job();
        if (isPromise(r)) { this.park(r, (v) => { if (!this.ended) this.end('done', v as T); }); return; }
        if (!isGen(r)) { this.end('done', r as T); return; }
        this.gen = r;
      }
      const g = this.gen!, f = this.fail, v = this.send;
      this.fail = null; this.send = undefined;
      const r = f ? g.throw(f.e) : g.next(v);
      if (this.ended) return; // cancelled itself
      if (r.done) this.end('done', r.value as T);
      else if (isPromise(r.value)) this.park(r.value, (x) => { if (!this.ended) { this.send = x; this.state = 'queued'; } });
    } catch (e) { if (!this.ended) this.failed(e); }
  }
}

const PATIENCE = 1000;

export class Scheduler {
  private tasks: TaskImpl<any>[] = [];
  private seq = 0;
  constructor(private now: () => number = () => performance.now(), private report: (name: string, ms: number) => void = () => {}) {}

  add<T>(name: string, job: Job<T>, o: JobOptions = {}): Task<T> {
    const t = new TaskImpl<T>(name, job, o, this);
    t.seq = this.seq++;
    if (!t.ended) { this.tasks.push(t); this.rouse(); }
    return t;
  }

  /** when something the player waits for last ran: should it be waiting for one of the others, they get their turn after PATIENCE */
  private needed = 0;
  private sleeper: (() => void) | null = null;
  /** ends rest() */
  rouse(): void { const f = this.sleeper; this.sleeper = null; f?.(); }
  /** nothing can run in this mode: resolves when a job is added, or gets what it was waiting for. Asking over and over instead kept a processor busy and left seconds of garbage to collect. */
  rest(mode: Mode): Promise<void> | null { return this.pick(mode, Infinity, true) ? null : new Promise((r) => { this.sleeper = r; setTimeout(() => { if (this.sleeper === r) this.rouse(); }, PATIENCE); }); }

  /** jobs not finished yet, waiting ones included */
  get pending(): readonly Task[] { return this.tasks; }
  /** @internal */
  drop(t: TaskImpl<any>): void { const i = this.tasks.indexOf(t); if (i >= 0) this.tasks.splice(i, 1); }

  cancelAll(match: (t: Task) => boolean = () => true): void { for (const t of [...this.tasks]) if (match(t)) t.cancel(); }

  private pick(mode: Mode, left: number, first: boolean): TaskImpl<any> | null {
    let best: TaskImpl<any> | null = null;
    for (const t of this.tasks) {
      if (t.state !== 'queued' || (mode === 'combat' && t.when === 'calm')) continue;
      // the player is waiting: only what they wait for. The rest used to run whenever the land waited for the card, a shader of 200 ms at a time
      if (mode === 'loading' && (t.priority >= PRI.idle || (t.priority >= PRI.normal && this.now() - this.needed < PATIENCE))) continue;
      if (!first && t.est > left) continue;
      if (t.lane && this.tasks.some((o) => o !== t && o.lane === t.lane && (o.started && !t.started))) continue;
      if (!best || t.priority < best.priority || (t.priority === best.priority && t.seq < best.seq)) best = t;
    }
    return best;
  }

  /**
   * Run slices until the budget is spent. At least one slice runs per call, so the queue always moves. Returns the ms used.
   * The budget is a promise about when slices START: a slice longer than the budget overruns, so keep slices short.
   */
  frame(mode: Mode, budget = BUDGET[mode]): number {
    if (budget <= 0 || !this.tasks.length) return 0;
    const t0 = this.now();
    let t = t0, first = true;
    while (t - t0 < budget) {
      const task = this.pick(mode, budget - (t - t0), first);
      if (!task) break;
      first = false;
      task.seq = this.seq++; // equal priorities take turns
      task.step();
      const e = this.now(), ms = e - t;
      t = e;
      task.est = Math.max(ms, task.est * 0.7);
      if (ms > task.worst) task.worst = ms;
      this.report(task.name, ms);
      if (task.priority < PRI.normal) this.needed = e;
    }
    return t - t0;
  }
}

/** Run a sliced builder to the end in one go (tests, tools, and code that is behind a loading screen anyway). */
export function runNow<T>(g: Generator<unknown, T, any>): T {
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
    if (isPromise(r.value)) throw new Error('runNow: this job waits on a promise');
  }
}

/** Run a sliced job from start to end without a frame budget, waiting for its promises (tools, and code without a game loop). */
export async function runAsync<T>(g: Generator<unknown, T, any>): Promise<T> {
  let v: unknown, r = g.next();
  while (!r.done) {
    if (isPromise(r.value)) { try { v = await r.value; } catch (e) { r = g.throw(e); continue; } } else v = undefined;
    r = g.next(v);
  }
  return r.value;
}

/** The game's shared queue. */
export const jobs = new Scheduler(undefined, (name, ms) => perf.add(`job: ${name}`, ms));
