import test from 'node:test';
import assert from 'node:assert/strict';
import { Scheduler, PRI, runNow, budgetFor } from '../src/perf/scheduler';
import { PerfMonitor } from '../src/perf/monitor';

const rig = () => { const c = { t: 0 }; const log: string[] = []; return { c, log, s: new Scheduler(() => c.t, (n) => log.push(n)) }; };
const tick = () => new Promise((r) => setImmediate(r));

test('slices stop at the budget, and a slice that would not fit waits', () => {
  const { c, s } = rig();
  let n = 0;
  s.add('a', function* () { for (let i = 0; i < 20; i++) { c.t += 1; n++; yield; } });
  assert.ok(s.frame('combat', 3) <= 3); assert.equal(n, 3);
  s.frame('combat', 3); assert.equal(n, 6);
  const r = rig(); let m = 0;
  r.s.add('b', function* () { for (;;) { r.c.t += 2; m++; yield; } });
  assert.equal(r.s.frame('combat', 3), 2); assert.equal(m, 1); // a second 2 ms slice would overrun 3 ms
});

test('a job bigger than the budget still gets one slice a frame', () => {
  const { c, s } = rig(); let n = 0;
  s.add('big', function* () { for (;;) { c.t += 9; n++; yield; } });
  s.frame('combat', 2); s.frame('combat', 2);
  assert.equal(n, 2);
});

test('priority first, equal priorities take turns, bumping works', () => {
  const { c, log, s } = rig();
  const g = function* () { for (let i = 0; i < 2; i++) { c.t += 1; yield; } };
  s.add('idle', g, { priority: PRI.idle }); s.add('x', g); s.add('y', g); const z = s.add('z', g, { priority: PRI.idle });
  z.priority = PRI.now;
  s.frame('build', 100);
  assert.deepEqual(log, ['z', 'z', 'z', 'x', 'y', 'x', 'y', 'x', 'y', 'idle', 'idle', 'idle']);
});

test('calm jobs never run in combat', () => {
  const { s, log } = rig();
  s.add('calm', () => 1, { when: 'calm' });
  s.frame('combat', 5); assert.deepEqual(log, []);
  s.frame('build', 5); assert.deepEqual(log, ['calm']);
});

test('a lane runs one job at a time, also across awaits', async () => {
  const { s } = rig(); const seen: string[] = []; let go!: () => void;
  s.add('one', function* () { seen.push('1a'); yield new Promise<void>((r) => { go = r; }); seen.push('1b'); }, { lane: 'gpu' });
  s.add('two', () => { seen.push('2'); }, { lane: 'gpu' });
  s.add('free', () => { seen.push('free'); });
  s.frame('build', 5);
  assert.deepEqual(seen, ['1a', 'free']);
  go(); await tick(); s.frame('build', 5);
  assert.deepEqual(seen, ['1a', 'free', '1b', '2']);
});

test('cancel stops the work, runs cleanup and settles', async () => {
  const { s } = rig(); let n = 0, clean = false;
  const ac = new AbortController();
  const t = s.add('a', function* () { try { for (;;) { n++; yield; } } finally { clean = true; } }, { signal: ac.signal });
  s.frame('build', 0);
  assert.equal(n, 0); // no budget, no work
  s.add('stop', () => ac.abort());
  s.frame('build', 1);
  assert.ok(clean); assert.equal(n, 1); assert.equal(t.state, 'cancelled'); assert.equal(await t.done, undefined);
  assert.equal(s.pending.length, 0);
});

test('cancelling while a promise is pending drops its result', async () => {
  const { s } = rig(); let after = false, go!: () => void;
  const t = s.add('a', function* () { yield new Promise<void>((r) => { go = r; }); after = true; });
  s.frame('build', 5); assert.equal(t.state, 'waiting');
  t.cancel(); go(); await tick(); s.frame('build', 5);
  assert.equal(after, false); assert.equal(s.pending.length, 0);
});

test('one failing job never stops the others, and done never rejects', async () => {
  const { s } = rig(); const warn = console.warn; console.warn = () => {};
  try {
    const bad = s.add('bad', () => { throw new Error('x'); }), rej = s.add('rej', async () => { throw new Error('y'); });
    const caught = s.add('caught', function* () { try { yield Promise.reject(new Error('z')); } catch { return 'fallback'; } return 'no'; });
    const ok = s.add('ok', () => 7);
    s.frame('build', 5); await tick(); s.frame('build', 5);
    assert.equal(bad.state, 'failed'); assert.equal(await rej.done, undefined); assert.equal(rej.state, 'failed');
    assert.equal(await caught.done, 'fallback'); assert.equal(await ok.done, 7);
  } finally { console.warn = warn; }
});

test('values: async result, yielded promise, runNow', async () => {
  const { s } = rig();
  const t = s.add('a', function* (): Generator<unknown, number, number> { return (yield Promise.resolve(4)) + 1; });
  s.frame('build', 5); await tick(); s.frame('build', 5);
  assert.equal(await t.done, 5);
  assert.equal(runNow((function* () { yield; return 3; })()), 3);
  assert.throws(() => runNow((function* () { yield Promise.resolve(); })()), /waits on a promise/);
});

test('the monitor blames a stutter on its biggest own cost', () => {
  const c = { t: 0 }, m = new PerfMonitor(() => c.t);
  m.where = () => 'wave 2';
  m.frameStart(); m.begin('render'); c.t += 5; m.add('shader: orc', 40); c.t += 40; m.end(); m.frameEnd(); c.t += 15;
  m.frameStart(); c.t += 16; m.frameEnd(); m.frameStart();
  assert.equal(m.hitches.length, 1);
  assert.equal(m.worst!.gap, 60);
  assert.deepEqual(m.worst!.parts, [['shader: orc', 40], ['outside the game code (browser, graphics card)', 15], ['render', 5]]);
  m.skip(); c.t += 5000; m.frameStart(); m.frameEnd();
  assert.equal(m.hitches.length, 1);
});

test('the budget grows with slow frames but never past a tenth of one', () => {
  assert.equal(budgetFor('combat', 16), 2.5);
  assert.equal(budgetFor('combat', 60), 6);
  assert.equal(budgetFor('build', -1e9), 6);
  assert.equal(budgetFor('combat', 90000), 200);
});

test('idle work waits while a loading screen is up', () => {
  const { s, log } = rig();
  s.add('idle', () => 1, { priority: PRI.idle }); s.add('needed', () => 1, { priority: PRI.soon });
  s.frame('loading', 5); assert.deepEqual(log, ['needed']);
  s.frame('menu', 5); assert.deepEqual(log, ['needed', 'idle']);
});

test('behind a loading screen the others wait too, unless the player is waiting for one of them', async () => {
  let t = 5000; const s = new Scheduler(() => t), ran: string[] = [];
  s.add('shader of an effect', () => { ran.push('effect'); }, { priority: PRI.normal });
  s.add('land', () => { ran.push('land'); }, { priority: PRI.now });
  s.frame('loading', 5); assert.deepEqual(ran, ['land']);
  assert.ok(s.rest('loading'), 'nothing to do for now');
  t += 2000; s.frame('loading', 5); assert.deepEqual(ran, ['land', 'effect']);
  const rest = s.rest('loading'); assert.ok(rest);
  s.add('download', () => {}, { priority: PRI.soon }); await rest; assert.equal(s.rest('loading'), null);
});
