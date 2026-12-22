// ?perf=1: the worst frame and what caused it, on screen, with a button that copies a report to paste into a message.
import { perf, describe } from './monitor';
import { jobs } from './scheduler';
import { BUILD } from '../build';
import { health } from '../render/health';

type Row = () => string;
const rows: Row[] = [];
/** Add a line to the readout (steady-state counters, draw calls...). Returns a remover. */
export function perfRow(row: Row): () => void { rows.push(row); return () => { const i = rows.indexOf(row); if (i >= 0) rows.splice(i, 1); }; }

const stats = (): string => {
  const n = Math.min(perf.frames, perf.gaps.length);
  if (!n) return 'waiting for frames';
  const g = Array.from(perf.gaps.subarray(0, n)).sort((a, b) => a - b);
  const mean = g.reduce((a, b) => a + b, 0) / n;
  return `${(1000 / mean).toFixed(0)} fps (1% low ${(1000 / g[Math.min(n - 1, Math.floor(n * 0.99))]).toFixed(0)}) · frame typical ${g[n >> 1].toFixed(1)} ms, 95% under ${g[Math.min(n - 1, Math.floor(n * 0.95))].toFixed(1)}, worst ${g[n - 1].toFixed(0)}`;
};

export function report(): string {
  return [
    `Cataclysm Foundry performance report`, `build ${BUILD.commit.slice(0, 8)}, ${BUILD.time}`,
    navigator.userAgent, `${innerWidth}x${innerHeight} @${devicePixelRatio}`, location.search,
    stats(), ...rows.map((r) => r()),
    ...health.report(),
    `Stutters (${perf.hitches.length}):`, ...perf.hitches.map(describe),
  ].join('\n');
}

export function mountPerf(): void {
  const el = document.createElement('div');
  el.id = 'perf';
  el.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:200;max-width:min(560px,90vw);padding:8px 10px;background:rgba(12,9,7,.86);color:#e9dcc0;font:12px/1.45 ui-monospace,monospace;border:1px solid #6b5432;white-space:pre-wrap;pointer-events:none';
  const text = document.createElement('div'), copy = document.createElement('button');
  copy.textContent = 'Copy report';
  copy.style.cssText = 'pointer-events:auto;margin-top:6px;font:inherit;color:inherit;background:#3a2c1a;border:1px solid #6b5432;padding:2px 8px;cursor:pointer';
  copy.onclick = () => { const r = report(); navigator.clipboard?.writeText(r).then(() => { copy.textContent = 'Copied'; }, () => { console.log(r); copy.textContent = 'In the console'; }); setTimeout(() => { copy.textContent = 'Copy report'; }, 1500); };
  el.append(text, copy);
  document.body.appendChild(el);
  document.addEventListener('visibilitychange', () => perf.skip());
  setInterval(() => {
    const q = jobs.pending, recent = perf.hitches.slice(-3).reverse();
    text.textContent = [
      `build ${BUILD.commit.slice(0, 8)}, ${BUILD.time}`,
      stats(), ...rows.map((r) => r()),
      ...health.facts.slice(0, 1), `Looked: ${health.seen}`, ...(health.problems.length ? [`GRAPHICS PROBLEMS ${health.problems.length}: ${health.problems[0].slice(0, 220)}`] : []),
      `Worst: ${perf.worst ? describe(perf.worst) : 'no stutters over 50 ms yet'}`,
      ...recent.filter((h) => h !== perf.worst).map((h) => `  ${describe(h)}`),
      q.length ? `Loading quietly: ${q.length} jobs, next ${[...q].sort((a, b) => a.priority - b.priority)[0].name}` : 'Nothing left to load',
    ].join('\n');
  }, 500);
}
