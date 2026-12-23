import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BUDGET, LOD0_SIZE_PER_100M, ration } from '../src/render/horde/levels';

/** n foes of `tris` triangles, their sizes spread from 3 to 12: how many are drawn in detail once it has settled */
const settle = (n: number, tris: number): number => {
  const strict = [1, 1, 1]; let near = 0;
  for (let f = 0; f < 600; f++) { near = 0; for (let i = 0; i < n; i++) if (3 + (9 * (i + 0.5)) / n > LOD0_SIZE_PER_100M * strict[0]) near++; ration(strict, [near * tris, 0, 0]); }
  return near;
};
test('a handful of foes are all drawn in detail; of a horde as many as the triangles allow', () => {
  assert.equal(settle(20, 6000), 18, 'all that are large enough');
  const k = settle(2000, 6000);
  assert.ok(k * 6000 <= BUDGET[0] * 1.15 && k * 6000 > BUDGET[0] * 0.6, `${k} foes`);
});
