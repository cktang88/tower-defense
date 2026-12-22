import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Governor, PICTURE, LOAD, START, ShadowBeat } from '../src/perf/governor';

/** a computer: ms per frame at each rung, then vsync */
const play = (g: Governor, sec: number, cost: (g: Governor) => { gpu: number; cpu: number }) => {
  let changes = 0; const was = g.onChange; g.onChange = () => { changes++; was(); };
  for (let t = 0; t < sec;) { const c = cost(g), ms = Math.max(c.gpu, c.cpu), gap = Math.ceil(ms / 16.67 - 0.02) * 16.67; g.frame(gap, c.cpu); t += gap / 1000; }
  g.onChange = was; return changes;
};
const px = (g: Governor) => PICTURE[g.picture].scale ** 2 * (PICTURE[g.picture].ao ? 1 : 0.85) * (1 - 0.03 * PICTURE[g.picture].shadowEvery) * (1 - 0.04 * g.load);

test('a fast computer keeps the full picture', () => {
  const g = new Governor('auto');
  assert.equal(play(g, 120, () => ({ gpu: 8, cpu: 5 })), 0);
  assert.deepEqual([g.picture, g.load], [START.auto.picture, 0]);
});

test('a slow graphics card settles on a lower resolution and stays there', () => {
  const g = new Governor('auto'), cost = () => ({ gpu: 24 * px(g), cpu: 5 });
  play(g, 60, cost);
  assert.ok(cost().gpu <= 16.7, `${cost().gpu}`);
  const late = play(g, 600, cost);
  assert.ok(late <= 14, `${late} changes in ten minutes`); // each failed trial is two, ever further apart
});

test('a slow processor drops effects and crowd detail before resolution', () => {
  const g = new Governor('auto');
  play(g, 12, () => ({ gpu: 6, cpu: 22 - g.load * 4 }));
  assert.ok(g.load >= 2, `load ${g.load}`);
});

test('single hitches and hidden tabs change nothing, and it climbs back when the load goes away', () => {
  const g = new Governor('auto');
  for (let k = 0; k < 2000; k++) g.frame(k % 97 === 0 ? 120 : k % 500 === 0 ? 4000 : 16.7, 6);
  assert.equal(g.picture, START.auto.picture);
  play(g, 20, () => ({ gpu: 60, cpu: 5 })); assert.ok(g.picture > 2);
  play(g, 400, () => ({ gpu: 6, cpu: 5 })); assert.equal(g.picture, START.auto.picture);
});

test('resolution goes last, and not at all where a pixel is already a CSS pixel', () => {
  const g = new Governor('auto'), seen: number[] = []; g.onChange = () => seen.push(PICTURE[g.picture].scale);
  play(g, 40, () => ({ gpu: 90, cpu: 5 }));
  assert.ok(seen.slice(0, 4).every((s) => s === 1) && seen[seen.length - 1] < 1, String(seen));
  const h = new Governor('auto'); h.canShrink = () => false;
  play(h, 60, () => ({ gpu: 90, cpu: 5 }));
  assert.equal(PICTURE[h.picture].scale, 1); assert.equal(h.load, LOAD.length - 1);
});

test('contact shading is the first thing a slow graphics card loses', () => {
  const g = new Governor('auto'), first = PICTURE[g.picture]; let next: (typeof PICTURE)[number] | null = null;
  g.onChange = () => { next ??= PICTURE[g.picture]; };
  play(g, 40, () => ({ gpu: 60, cpu: 5 }));
  assert.ok(first.ao); assert.deepEqual(next, { ...first, ao: false });
});

test('a chosen quality is left alone', () => {
  const g = new Governor('high'); assert.equal(play(g, 30, () => ({ gpu: 60, cpu: 5 })), 0);
  assert.ok(LOAD.length && PICTURE.every((p, i) => !i || p.scale <= PICTURE[i - 1].scale));
});

test('shadow redraws avoid the frames that run a sim step', () => {
  const B = new ShadowBeat(); let both = 0, n = 0;
  for (let f = 0, acc = 0; f < 600; f++) { acc += 1 / 60; const sim = acc >= 0.025; if (sim) acc -= 0.025; if (B.due(2, sim)) { n++; if (sim) both++; } }
  assert.ok(n >= 190 && n <= 300, `${n}`); assert.ok(both < n * 0.1, `${both} of ${n}`);
});
