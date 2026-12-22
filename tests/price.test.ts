import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recipeCost, modMul } from '../src/sim/recipe';
import { ALL_MODS, DELIVERIES, ELEMENTS, MODS, type ModId } from '../src/sim/components';

const r = (...mods: ModId[]) => ({ delivery: 'bolt' as const, element: 'fire' as const, mods, when: 'none' as const, what: 'nova' as const });
const bare = DELIVERIES.bolt.cost + ELEMENTS.fire.cost;

test('a bare tower and a single modifier cost what the parts say', () => {
  assert.equal(recipeCost(r()), bare);
  for (const m of ALL_MODS) assert.equal(recipeCost(r(m)), bare + Math.round(MODS[m].cost / 5) * 5);
});
test('each further modifier is dearer than the one before, whatever the order', () => {
  const step = (n: number) => recipeCost(r(...Array<ModId>(n).fill('split'))) - recipeCost(r(...Array<ModId>(n - 1).fill('split')));
  for (let n = 2; n <= 8; n++) assert.ok(step(n) > step(n - 1), `modifier ${n} costs ${step(n)}, the one before ${step(n - 1)}`);
  assert.equal(recipeCost(r('split', 'explosive', 'homing')), recipeCost(r('homing', 'split', 'explosive')));
  assert.ok(Math.abs(modMul(5) - 2.2) < 1e-9);
});
