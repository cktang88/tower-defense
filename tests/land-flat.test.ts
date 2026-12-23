// What lies on the ground ends where the drawn land turns into a bank: fire must not hang down a cliff (render/fx/land.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateMap, floorAt, pathPoint, GRID, MAP_HALF } from '../src/sim/map';
import { flatAt, levelWith, setLand } from '../src/render/fx/land';
import { drawnHeights } from '../src/render/environment/ledges';

for (const biome of ['barrows', 'frost', 'inferno'] as const) test(`${biome}: roads and bridges hold ground effects, banks do not`, () => {
  for (const layout of [0, 1, 2]) {
    const map = generateMap(3, biome, layout), P = { x: 0, z: 0, tx: 0, tz: 0 }; setLand(map);
    for (const path of map.paths) for (let s = 4; s < path.length - 4; s += 1.5) { pathPoint(path, s, P); assert.ok(flatAt(P.x, P.z) > 0.9, `layout ${layout}: the middle of a road at ${P.x.toFixed(0)}, ${P.z.toFixed(0)}`); }
    const H = drawnHeights(map), run = (MAP_HALF * 2) / GRID; let banks = 0, held = 0;
    for (let j = 1; j < GRID; j++) for (let i = 1; i < GRID; i++) {
      const k = j * (GRID + 1) + i, x = i * run - MAP_HALF, z = j * run - MAP_HALF; if (Math.abs(H[k] - H[k + 1]) < run * 1.2 || map.roadMask[k] > 0.2 || floorAt(map, x, z) > map.heights[k] + 0.05) continue;
      banks++; if (flatAt(x, z) > 0.05) held++;
    }
    assert.ok(banks > 50, 'there are banks'); assert.equal(held, 0, `${held} of ${banks} steep places would still burn`);
  }
});
test('a field reaches along a ramp, not over a drop', () => {
  assert.equal(levelWith(0.4, 0), 1); assert.equal(levelWith(-1, 2.5), 1); assert.equal(levelWith(-2, 1), 0);
});
