import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateMap, pathPoint } from '../src/sim/map.ts';
import { World } from '../src/sim/world.ts';
import { ENEMY_INDEX } from '../src/sim/enemies.ts';

// Regression: the Last Stand bone shield used to re-arm every ~5 s like the Shielded affix, so a boss in
// phase 3 never lost health; rapid lightning also stun-locked it in place.
test('Last Stand shield is granted once and can be worn down', () => {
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
  for (let k = 0; k < 60 * 30 && w.eAlive[b]; k++) w.tick(1 / 30);
  assert.equal(w.ePhase[b], 2, 'boss reached Last Stand');
  assert.ok(!w.eAlive[b] || w.eHp[b] < w.eMaxHp[b] * 0.3, `boss health must fall after the shield breaks (hp ${(w.eHp[b] / w.eMaxHp[b]).toFixed(3)})`);
});

// He may be slowed, jolted, frozen and tugged at, but never kept: the user once had a Warlord stand frozen for good.
type Six = (k: number) => Parameters<World['placeTower']>[0];
function march(six: Six | null, secs = 20) {
  const map = generateMap(3), w = new World(map, 3), p = map.paths[0], from = 22; // clear of the bridges: shelling breaks them, and then he falls
  const P = { x: 0, y: 0, z: 0, tx: 0, tz: 0 } as Parameters<typeof pathPoint>[2];
  w.heroEnabled = false;
  const b = w.spawn(ENEMY_INDEX.boss, 0, 0, 1e6, from), hp = w.eMaxHp[b] * 0.29;
  w.ePhase[b] = 2; // the Last Stand, where it happened
  if (six) for (let k = 0; k < 6; k++) {
    pathPoint(p, from + 14 + (k - 2.5) * 6, P);
    const off = 7 * (k % 2 ? 1 : -1), t = w.placeTower(six(k), P.x - P.tz * off, P.z + P.tx * off);
    t.hp = 1e12;
  }
  let stunned = 0, frozen = 0, n = 0, hits = 0;
  for (let k = 0; k < secs * 40; k++) { w.eHp[b] = hp; w.eShield[b] = 0; w.tick(1 / 40); w.drain(); n++; if (w.eHp[b] < hp) hits++; if (w.eStun[b] > 0) stunned++; if (w.eFrozen[b] > 0) frozen++; }
  assert.ok(!w.eAir[b] && (!six || hits > 50), `on his feet and under fire: ${hits} ticks`);
  return { far: w.eS[b] - from, stunned: stunned / n, frozen: frozen / n };
}
const free = march(null).far;
const keepsWalking = (name: string, six: Six) => test(`the Warlord keeps walking under six ${name}`, () => {
  const m = march(six);
  assert.ok(m.far >= free * 0.6, `covered ${m.far.toFixed(1)} m of ${free.toFixed(1)}`);
  assert.ok(m.stunned < 0.2 && m.frozen < 0.2, `stunned ${(m.stunned * 100).toFixed(0)}% and frozen ${(m.frozen * 100).toFixed(0)}% of the time`);
});
const rapid = { when: 'none', what: 'nova' } as const;
keepsWalking('rapid lightning and frost towers', (k) => ({ ...rapid, mods: ['rapid', 'rapid'], delivery: k % 2 ? 'arc' : 'bolt', element: k % 3 ? 'lightning' : 'frost' }));
keepsWalking('void towers that pull', (k) => ({ ...rapid, mods: ['rapid', 'vortex'], delivery: k % 2 ? 'cannon' : 'bolt', element: 'gravity' }));
