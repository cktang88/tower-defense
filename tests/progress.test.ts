// The loading bar: monotonic, no step worth more than its share, and no step so big that the bar seems stuck.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Progress, paced } from '../src/load/progress';
import { say, about } from '../src/load/loader';
import { bootSteps, runSteps } from '../src/load/steps';

const shares = (steps: { id: string; cost: number }[]) => { const p = new Progress(steps); return steps.map((s) => ({ id: s.id, share: p.shareOf(s.id) })); };

test('the bar never goes back, whatever a step reports, and ends full', () => {
  const p = new Progress([{ id: 'a', cost: 1 }, { id: 'b', cost: 3 }]);
  let last = 0;
  for (const [id, f] of [['a', 0.5], ['a', 0.2], ['b', 0.4], ['a', 1], ['b', 0.1], ['b', 7], ['nobody', 1]] as const) { const v = p.set(id, f); assert.ok(v >= last && v <= 1, `${id} ${f}: ${v}`); last = v; }
  assert.ok(Math.abs(last - 1) < 1e-9);
});

test('a step cannot move the bar by more than its share', () => {
  const steps = [{ id: 'a', cost: 100 }, { id: 'b', cost: 300 }, { id: 'c', cost: 100 }], p = new Progress(steps);
  let was = 0;
  for (const s of steps) { for (let i = 1; i <= 10; i++) p.set(s.id, i / 5); assert.ok(p.value - was <= p.shareOf(s.id) + 1e-9); was = p.value; }
});

test('the real steps: unique, every one with a cost, none more than half of the bar', () => {
  for (const [name, steps] of [['title', bootSteps({} as never, [], false)], ['straight to a run', bootSteps({} as never, [], true)], ['new run', runSteps({} as never)]] as const) {
    assert.equal(new Set(steps.map((s) => s.id)).size, steps.length, name);
    const all = shares(steps);
    assert.ok(Math.abs(all.reduce((a, s) => a + s.share, 0) - 1) < 1e-9);
    for (const s of all) assert.ok(s.share > 0 && s.share <= 0.5, `${name}: ${s.id} is ${(s.share * 100).toFixed(0)}%`);
    for (const s of steps) assert.ok(s.label.length > 5 && s.label.length < 40, s.label);
  }
});

test('counted work reports what it counts; estimated work slows down but never claims to be finished', () => {
  assert.deepEqual(say(4, 10, 'Monster models'), { frac: 0.4, detail: 'Monster models, 4 of 10' });
  let last = 0;
  for (let n = 1; n < 3000; n += 7) { const f = about(n, 400, '').frac; assert.ok(f >= last && f < 1.3); last = f; }
  assert.ok(about(200, 400, '').frac > 0.5 && about(400, 400, '').frac <= 0.98);
});

test('the pace is learned from the last load on this computer, within limits', () => {
  const steps = [{ id: 'a', cost: 100 }, { id: 'b', cost: 100 }];
  assert.deepEqual(paced(steps, {}).map((s) => s.cost), [100, 100]);
  const p = paced(steps, { a: 300, b: 100 }); // same total work, `a` takes three times as long here
  assert.ok(p[0].cost > p[1].cost * 2);
  const wild = paced(steps, { a: 1e9, b: 0 });
  assert.ok(wild[1].cost > 0 && wild[0].cost / wild[1].cost <= 16.01);
});
