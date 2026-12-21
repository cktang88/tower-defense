// What a leak costs: a multiplier of 1.5 costs 1.5 lives a goblin on average, not 2.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateMap } from '../src/sim/map';
import { World } from '../src/sim/world';
import { ENEMY_INDEX } from '../src/sim/enemies';

for (const [mul, want] of [[1, 20], [1.1, 22], [1.5, 30]] as const) test(`20 goblins at leak x${mul} cost ${want} lives`, () => {
  const w = new World(generateMap(1), 1);
  w.heroEnabled = false; w.lives = w.maxLives = 1000; w.diff.leak = mul; w.beginWave(1, 1);
  const L = w.map.paths[0].length;
  for (let i = 0; i < 20; i++) w.spawn(ENEMY_INDEX.goblin, 0, 0, 1e6, L - 6);
  for (let t = 0; t < 10; t += 1 / 30) { w.tick(1 / 30); w.drain(); }
  assert.equal(w.stats.leaked, 20);
  assert.equal(1000 - w.lives, want);
});
