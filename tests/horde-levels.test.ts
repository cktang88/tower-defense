import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BUDGET, LOD0_SIZE_PER_100M, LOD2_SIZE_PER_100M, QUAD_SIZE_PER_100M, ration } from '../src/render/horde/levels';
import { LAVISH, LOAD, START } from '../src/perf/governor';

/** n foes of `tris` triangles, their sizes spread from 3 to 12: how many are drawn in detail once it has settled */
const settle = (n: number, tris: number, share = 1): number => {
  const strict = [1, 1, 1]; let near = 0;
  for (let f = 0; f < 600; f++) { near = 0; for (let i = 0; i < n; i++) if (3 + (9 * (i + 0.5)) / n > LOD0_SIZE_PER_100M * strict[0]) near++; ration(strict, [near * tris, 0, 0], share); }
  return near;
};
test('a handful of foes are all drawn in detail; of a horde as many as the triangles allow', () => {
  assert.equal(settle(20, 6000), 20, 'all that are large enough');
  const k = settle(2000, 6000);
  assert.ok(k * 6000 <= BUDGET[0] * 1.15 && k * 6000 > BUDGET[0] * 0.6, `${k} foes`);
});
test('the crowd gets triangles by the picture setting, Ultra by far the most', () => {
  const share = (q: 'low' | 'medium' | 'high' | 'ultra'): number => LOAD[START[q].load].crowd * (q === 'ultra' ? LAVISH.crowd : 1);
  const n = (['low', 'medium', 'high', 'ultra'] as const).map((q) => settle(5000, 6000, share(q)));
  assert.ok(n[0] < n[1] && n[1] < n[2] && n[3] > n[2] * 3, n.join(' '));
});
test('up to a thousand foes nobody is a flat picture on High, at any zoom', () => {
  const tall = 1.3, crowdMesh = 440; // the smallest foe; the triangles of a common one in the crowd mesh
  assert.ok((tall * 100) / 200 > QUAD_SIZE_PER_100M, 'large enough for a body at the furthest zoom');
  assert.ok(1000 * crowdMesh <= BUDGET[1] && (2 * 100) / 180 > LOD2_SIZE_PER_100M, 'and the triangles last');
});
