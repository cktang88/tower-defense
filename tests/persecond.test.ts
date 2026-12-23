// Sparks, smoke, bolts and marks go by the time that passes in the battle, not by the picture: a screen of 144 pictures a second showed
// more than twice the light of one of 60, and a battle that stood still turned white. tools/perf/persecond.mts says who breaks the rule.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { battle, sum } from '../tools/perf/persecond.mts';
import { due } from '../src/render/fx/due';

test('the same second of battle lets off as much at 30, 60, 144 and 240 pictures a second, and nothing while it stands still', () => {
  const runs = [30, 60, 144, 240].map((f) => battle(f, 2.5)), all = runs.map((r) => sum(r.moving));
  assert.ok(all[0] > 5000, `a real battle, not ${all[0]}`);
  assert.ok(Math.max(...all) < 1.1 * Math.min(...all), `in all: ${all.join(', ')}`);
  for (const k of runs[3].moving.keys()) { const slow = runs[1].moving.get(k) ?? 0, fast = runs[3].moving.get(k)!; assert.ok(fast < 60 || fast < 2 * slow, `${k}: ${slow} at 60 pictures a second, ${fast} at 240`); }
  for (const r of runs) assert.deepEqual([...r.still], []);
});
test('a hitch lets off a tenth of a second at most', () => { let n = 0; for (let k = 0; k < 400; k++) n += due(0.5, 30); assert.equal(n, 400 * 3); assert.equal(due(9, 0), 0); });
