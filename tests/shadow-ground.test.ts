import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateMap, GRID, CELL, MAP_HALF } from '../src/sim/map';
import { layoutJob } from '../src/render/environment/layout';
import { buildTerrainGeometry, shadowGround } from '../src/render/environment/terrain';
import { runNow } from '../src/perf/scheduler';

test('the ground in the shadow map has a quarter of the triangles and is never above the real ground', () => {
  const L = runNow(layoutJob(generateMap(3, 'barrows'))), g = buildTerrainGeometry(L), f = shadowGround(L, g), P = f.attributes.position, n = GRID / 2 + 1;
  assert.equal(f.index!.count * 4, g.index!.count); assert.deepEqual(Object.keys(f.attributes), Object.keys(g.attributes));
  let above = 0, gap = 0;
  for (let z = 0; z <= GRID; z++) for (let x = 0; x <= GRID; x++) {
    const a = Math.floor(x / 2), b = Math.floor(z / 2), h = (i: number, j: number): number => P.getY(Math.min(n - 1, j) * n + Math.min(n - 1, i));
    const top = Math.max(h(a, b), x & 1 ? h(a + 1, b) : -99, z & 1 ? h(a, b + 1) : -99), real = L.heights[z * L.N + x];
    above = Math.max(above, top - real); gap += real - top;
  }
  assert.ok(above < 1e-4, `${above} m above`); assert.ok(gap / (GRID + 1) ** 2 < 1.2, `${gap / (GRID + 1) ** 2} m lower on average`);
  assert.equal(P.getX(1) - P.getX(0), CELL * 2); assert.equal(P.getX(0), -MAP_HALF);
});
