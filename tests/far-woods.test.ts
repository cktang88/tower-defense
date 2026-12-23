import test from 'node:test';
import assert from 'node:assert/strict';
import { generateMap, LAYOUTS, MAP_HALF } from '../src/sim/map';
import { BIOMES } from '../src/render/environment/biomes';
import { computeLayout } from '../src/render/environment/layout';
import { buildSkirtGeometry } from '../src/render/environment/terrain';
import { farWoods } from '../src/render/environment/farWoods';

test('woods round the board: outside it, in one draw, under 45,000 triangles; none in the canyon', () => {
  for (const biome of ['barrows', 'frost'] as const) for (let l = 0; l < LAYOUTS.length; l += 3) {
    const map = generateMap(3, biome, l), w = farWoods(map, BIOMES[biome], buildSkirtGeometry(computeLayout(map), map, BIOMES[biome]), 460), g = w.mesh!.geometry, p = g.getAttribute('position');
    const t = (g.index?.count ?? p.count) / 3; assert.ok(t > 8000 && t < 45000, `${biome} ${l}: ${t} triangles`);
    for (let i = 0; i < p.count; i++) assert.ok(Math.max(Math.abs(p.getX(i)), Math.abs(p.getZ(i))) > MAP_HALF - 1 && Number.isFinite(p.getY(i)));
    if (process.env.SHOW) console.log(biome, l, t); w.dispose();
  }
  const m = generateMap(3, 'inferno', 0); assert.equal(farWoods(m, BIOMES.inferno, buildSkirtGeometry(computeLayout(m), m, BIOMES.inferno), 460).mesh, null);
});
