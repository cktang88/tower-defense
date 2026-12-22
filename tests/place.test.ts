import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world';
import { generateMap } from '../src/sim/map';
import { ENEMY_TYPES } from '../src/sim/enemies';
import { launchWave, planWave } from '../src/sim/waves';
import { drawnX, drawnZ } from '../src/render/horde/place';
import { pickEnemy } from '../src/game/inspect';

test('foes are drawn a step off the sim grid, and the cursor finds them where they are drawn', () => {
  const w = new World(generateMap(3), 3); launchWave(w, planWave(13, 3)); for (let k = 0; k < 400; k++) w.tick(1 / 40);
  let n = 0, far = 0, hit = 0;
  for (let i = 0; i < w.eCount; i++) {
    if (!w.eAlive[i] || w.eBuried[i]) continue;
    const d = ENEMY_TYPES[w.eType[i]], x = drawnX(w, i), z = drawnZ(w, i), off = Math.hypot(x - w.eX[i], z - w.eZ[i]);
    assert.ok(off <= d.radius * 1.21, `${d.kind} is drawn ${off.toFixed(2)} m off`);
    n++; if (off > d.radius * 0.3) far++;
    const p = pickEnemy(w, { ox: x, oy: w.eY[i] + 40, oz: z, dx: 0, dy: -1, dz: 0 });
    if (p >= 0 && Math.hypot(drawnX(w, p) - x, drawnZ(w, p) - z) < 1) hit++;
  }
  assert.ok(n > 100 && far > n * 0.6, `${far} of ${n} step out of line`); assert.ok(hit > n * 0.95, `${hit} of ${n} picked`);
});
