// Element mechanics: one test per rule (docs/design/elements.md).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateMap } from '../src/sim/map';
import { ENEMY_INDEX } from '../src/sim/enemies';
import { World } from '../src/sim/world';
import { adaptResistances } from '../src/sim/waves';
import type { ElementId } from '../src/sim/components';

type Any = any;
const mk = (seed = 3) => new World(generateMap(seed), seed);

test('venom: stacks stop at the per-foe cap, and a dying crowd never overflows the damage ledger', () => {
  const w = mk() as Any;
  const ids: number[] = [];
  for (let k = 0; k < 60; k++) ids.push(w.spawn(ENEMY_INDEX.orc, 0, 0, 1, 30));
  w.rebuildGrid();
  // the old runaway: huge venom, then every death hands half its stacks to four neighbours
  for (const i of ids) for (let h = 0; h < 50; h++) w.applyStatus(i, 'poison', 1e5);
  for (const i of ids) assert.ok(w.ePoison[i] <= w.venomCap(i) + 1e-3, `stacks ${w.ePoison[i]} over cap`);
  for (let t = 0; t < 400; t++) w.tick(0.05);
  assert.ok(Number.isFinite(w.stats.damageByElement.poison) && w.stats.damageByElement.poison > 0);
  assert.ok(Number.isFinite(w.waveDamage.poison) && Number.isFinite(w.stats.damage));
});

test('ledger: an infinite hit still kills and the accounting stays finite', () => {
  const w = mk() as Any;
  const i = w.spawn(ENEMY_INDEX.ogre, 0, 0, 1, 30);
  w.rebuildGrid();
  w.hurt(i, Infinity, 'fire', 0, false, 1);
  assert.equal(w.eAlive[i], 0);
  assert.ok(Number.isFinite(w.stats.damage) && Number.isFinite(w.waveDamage.fire));
});

test('adaptation: non-finite damage shares still count (venom used to escape adaptation through NaN)', () => {
  for (const bad of [Infinity, NaN]) {
    const w = mk();
    w.waveDamage.poison = bad; w.waveDamage.fire = 100;
    const got: ElementId | null = adaptResistances(w);
    assert.equal(got, bad === Infinity ? 'poison' : 'fire');
    for (const v of w.adaptive) assert.ok(Number.isFinite(v));
  }
});
