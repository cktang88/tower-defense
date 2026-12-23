// Runs loading steps in slices behind the loading screen (screen.ts), keeping the page able to paint in between.
import { jobs, PRI } from '../perf/scheduler';
import { Progress, paced, type StepDef } from './progress';
import type { LoadingScreen } from './screen';

export interface Step extends StepDef {
  /** in the game's voice: "Waking the goblins" */
  label: string;
  /** the real work, sliced. `yield say(done, of, 'Monster models')` reports progress; a bare yield is only a pause */
  run: () => Generator<unknown, unknown, any>;
}
export interface Report { frac: number; detail?: string }
export const say = (done: number, of: number, what: string): Report => ({ frac: of > 0 ? done / of : 1, detail: `${what}, ${Math.min(of, Math.round(done))} of ${of}` });
/** the same for things a player would not count: only what it is */
export const part = (done: number, of: number, what: string): Report => ({ frac: of > 0 ? Math.min(1, done / of) : 1, detail: what });
/** progress of work whose length is only known roughly: `n` slices of about `expect`, held below the end until it is over */
export const about = (n: number, expect: number, detail: string): Report => ({ frac: 0.97 * (1 - Math.exp(-1.6 * n / expect)) / (1 - Math.exp(-1.6)), detail });
const isReport = (v: unknown): v is Report => !!v && typeof (v as Report).frac === 'number';

/** Let the browser paint and handle input. A hidden tab gets no frames, so it only gives way to other tasks there. */
export const breathe = (): Promise<void> => new Promise((r) => {
  if (!line) { line = new MessageChannel(); line.port1.onmessage = () => { const all = waiting; waiting = []; for (const f of all) f(); }; }
  waiting.push(r);
  line.port2.postMessage(0);
});
let line: MessageChannel | null = null, waiting: (() => void)[] = [];

/** a sliced job on its own, letting the page breathe after every slice */
export async function inSlices(g: Generator<unknown, unknown>): Promise<void> { while (!g.next().done) await breathe(); }

const remembered = (kind: string): Record<string, number> => { try { const v = JSON.parse(localStorage.getItem(kind) ?? '{}'); return Object.fromEntries(Object.entries(v).filter(([, ms]) => typeof ms === 'number' && Number.isFinite(ms))) as Record<string, number>; } catch { return {}; } };

export interface StepTime { id: string; /** when it began, ms after the page */ at: number; ms: number; worst: number; slices: number }
/** what the last load cost, step by step (docs/design/loading.md is filled from this; window.app.loadTimes) */
export const stepTimes: StepTime[] = [];

export async function runSteps(steps: readonly Step[], screen: LoadingScreen, base = 0): Promise<void> {
  const show = (v: number, detail?: string): void => screen.progress(base + (1 - base) * v, detail);
  const kind = `foundry-load-${steps[0].id}`, last = remembered(kind), took: Record<string, number> = {};
  const p = new Progress(paced(steps, last));
  let running = true, said = '';
  // keep the shared queue moving: no frames are being drawn, and downloads arrive as jobs too
  const pump = (async () => { while (running) { jobs.frame('loading'); await breathe(); if (running) await jobs.rest('loading'); } })();
  try {
    for (const s of steps) {
      const t0 = performance.now();
      let slices = 0;
      if (s.label !== said) screen.say((said = s.label), '');
      const job = jobs.add(s.label, function* () {
        const g = s.run();
        let send: unknown;
        for (;;) {
          const r = g.next(send);
          slices++;
          if (r.done) return;
          send = undefined;
          if (isReport(r.value)) { show(p.set(s.id, Math.min(1, r.value.frac)), r.value.detail); yield; }
          else send = yield r.value;
        }
      }, { priority: PRI.now });
      await job.done; // a failed step was reported by the scheduler: every one of them has a stand-in, so carry on
      show(p.finish(s.id));
      took[s.id] = performance.now() - t0;
      stepTimes.push({ id: s.id, at: t0, ms: performance.now() - t0, worst: job.worst, slices });
    }
    if (!document.hidden) try { localStorage.setItem(kind, JSON.stringify(took)); } catch { /* the built-in pace will do */ }
  } finally { running = false; jobs.rouse(); await pump; }
}
