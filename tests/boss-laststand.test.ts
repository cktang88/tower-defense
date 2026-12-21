import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateMap, pathPoint } from '../src/sim/map.ts';
import { World } from '../src/sim/world.ts';
import { ENEMY_INDEX } from '../src/sim/enemies.ts';

// Regression: the Last Stand bone shield used to re-arm every ~5 s like the Shielded affix, so a boss in
// phase 3 never lost health; rapid lightning also stun-locked it in place.
test('Last Stand shield is granted once and can be worn down; lightning does not stun-lock bosses', () => {
  const map = generateMap(3);
  const w = new World(map, 3);
  const p = map.paths[0];
  const P = { x: 0, y: 0, z: 0, tx: 0, tz: 0 } as Parameters<typeof pathPoint>[2];
  const b = w.spawn(ENEMY_INDEX.boss, 0, 0, 0.15, p.length * 0.5);
  w.eHp[b] = w.eMaxHp[b] * 0.32;
  w.ePhase[b] = 1;
  for (let k = 0; k < 6; k++) {
    pathPoint(p, p.length * 0.5 + (k - 3) * 6, P);
    const off = 7 * (k % 2 ? 1 : -1);
    w.placeTower({ delivery: k % 2 ? 'arc' : 'bolt', element: k % 3 ? 'lightning' : 'frost', mods: ['rapid', 'rapid'], when: 'none', what: 'nova' }, P.x - P.tz * off, P.z + P.tx * off);
  }
  let maxStun = 0;
  for (let k = 0; k < 60 * 30 && w.eAlive[b]; k++) { w.tick(1 / 30); if (w.eAlive[b]) maxStun = Math.max(maxStun, w.eStun[b]); }
  assert.equal(w.ePhase[b], 2, 'boss reached Last Stand');
  assert.ok(!w.eAlive[b] || w.eHp[b] < w.eMaxHp[b] * 0.3, `boss health must fall after the shield breaks (hp ${(w.eHp[b] / w.eMaxHp[b]).toFixed(3)})`);
  assert.ok(maxStun < 0.01, `no lightning micro-stun on bosses (max ${maxStun})`);
});
