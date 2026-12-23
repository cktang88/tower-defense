import test from 'node:test';
import assert from 'node:assert/strict';
import { FORTRESS, generateMap } from '../src/sim/map';
import { BIOMES } from '../src/render/environment/biomes';
import { computeLayout } from '../src/render/environment/layout';
import { buildSkirtGeometry } from '../src/render/environment/terrain';

test('seen from low down on the field, no mountain behind the castle stands higher than its towers', () => {
  const TIP = 32; // the second highest spire; the leading one is a little higher
  let least = 9, most = 0;
  for (const biome of ['barrows', 'frost', 'inferno'] as const) for (const seed of [3, 11, 29]) {
    const map = generateMap(seed, biome), p = buildSkirtGeometry(computeLayout(map), map, BIOMES[biome]).getAttribute('position');
    for (const [ey, ez] of [[8, 0], [12, 40], [18, 60]]) {
      const tower = (TIP - ey) / (ez - FORTRESS.z); let top = -9;
      for (let i = 0; i < p.count; i++) { const dz = ez - p.getZ(i), x = p.getX(i); if (p.getZ(i) > FORTRESS.z - 15 || Math.abs(x) > dz * 0.25) continue; top = Math.max(top, (p.getY(i) - ey) / Math.hypot(x, dz)); }
      assert.ok(top < tower * 0.92, `${biome} ${seed}, eye ${ey} m up: the range reaches ${top.toFixed(3)}, the towers ${tower.toFixed(3)}`);
      least = Math.min(least, top / tower); most = Math.max(most, top / tower);
    }
  }
  assert.ok(most > 0.35, 'and there still is a range behind it');
  if (process.env.SHOW) console.log(least.toFixed(2), most.toFixed(2));
});
