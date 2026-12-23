// Simulation regressions found by tools/fuzz/fuzz.mts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateMap, pathPoint } from '../src/sim/map';
import { ENEMY_INDEX, AFFIX } from '../src/sim/enemies';
import { World } from '../src/sim/world';
import type { Recipe } from '../src/sim/components';

const familiars = (w: World) => w.projectiles.filter((p) => p.active && p.kind === 'familiar').length;

test('recycling the oldest projectile at the pool cap keeps the familiar count honest', () => {
  const w = new World(generateMap(3), 3);
  const t = w.placeTower({ delivery: 'summon', element: 'fire', mods: [], when: 'none', what: 'nova' } as Recipe, 0, 0);
  const W = w as any;
  for (let k = 0; k < 6000; k++) {
    const p = W.newProj(t, 0, 50, 0, 0, 0, 0, 0);
    if (k < 300) { p.kind = 'familiar'; p.life = 1e9; W.familiarCount++; } else p.life = 1e9;
  }
  assert.equal(W.familiarCount, 300);
  for (let k = 0; k < 400; k++) W.newProj(t, 0, 50, 0, 0, 0, 0, 0); // pool full: the 300 familiars are retired first
  w.tick(1 / 30);
  assert.equal(W.familiarCount, familiars(w), 'counter matches the familiars actually flying');
  assert.ok(w.projectiles.length <= 6000);
});

test('a kill inside a black hole does not redirect the fling to the corpse\'s neighbours', () => {
  const w = new World(generateMap(3), 3);
  const ids: number[] = [];
  // a ring of sturdy goblins 6 m out, and one burning, fragile goblin at the core
  const cx = 20, cz = -20;
  const core = w.spawn(ENEMY_INDEX.goblin, 0, 0, 0.01, 30);
  w.eX[core] = cx; w.eZ[core] = cz; w.eBurn[core] = 5; w.eBurnDps[core] = 0;
  for (let k = 0; k < 10; k++) {
    const i = w.spawn(ENEMY_INDEX.goblin, 0, 0, 1000, 30);
    w.eX[i] = cx + Math.cos(k) * 6; w.eZ[i] = cz + Math.sin(k) * 6; ids.push(i);
  }
  w.singularity(cx, 3, cz, 8, 0.001, 1, 0);
  for (let i = 0; i < w.eCount; i++) w.eStun[i] = 10; // hold still
  (w as any).rebuildGrid();
  (w as any).updateFields(1 / 30);
  assert.equal(w.eAlive[core], 0, 'the core goblin died in the fling');
  for (const i of ids) assert.equal(w.eAir[i], 1, `goblin ${i} was flung too`);
});

test('champion warlords keep their summon rhythm (affix timer is separate from the summon timer)', () => {
  const w = new World(generateMap(3), 3);
  const b = w.spawn(ENEMY_INDEX.boss, 0, AFFIX.champion | AFFIX.shielded, 100, 20);
  const s = w.spawn(ENEMY_INDEX.shaman, 1, AFFIX.champion | AFFIX.hasted, 100, 20);
  w.eStun[b] = w.eStun[s] = 1e9;
  const serial0 = (w as any).serialNext;
  let wards = 0;
  for (let k = 0; k < 30 * 30; k++) {
    w.tick(1 / 30);
    wards += w.drain().events.filter((e) => e.t === 'nova' && e.radius === 6).length;
  }
  const summoned = (w as any).serialNext - serial0;
  assert.ok(summoned >= 54 && summoned <= 66, `a goblin pack every 3 s: ${summoned} goblins in 30 s`);
  assert.ok(wards >= 6 && wards <= 8, `a ward every 4 s: ${wards} in 30 s`);
});

test('a silenced or wrecked tower casts no bonus spells from kills its shots land', () => {
  const w = new World(generateMap(3), 3);
  const t = w.placeTower({ delivery: 'bolt', element: 'fire', mods: [], when: 'kill', what: 'nova' } as Recipe, 0, 0);
  (w as any).triggerBudget = 100;
  const kill = () => { const i = w.spawn(ENEMY_INDEX.goblin, 0, 0, 1, 30); w.hurt(i, 1e6, 'fire', t.id, false, 0); };
  kill();
  assert.equal(w.stats.triggers, 1, 'a working tower triggers');
  t.disabled = 3.5; // War Cry
  kill();
  w.wreckTower(t);
  kill();
  assert.equal(w.stats.triggers, 1, 'silenced / wrecked towers stay silent');
});

test('a rebuilt bridge holds long enough to cross: constant blasts cannot stall a wave forever', () => {
  const map = generateMap(7);
  const w = new World(map, 7);
  const br = map.bridges[0], p = map.paths[0];
  const P = { x: 0, z: 0, tx: 0, tz: 0 };
  let sOn = 0;
  for (let s = 0; s < p.length; s += 0.5) { pathPoint(p, s, P); if (w.bridgeAt(P.x, P.z) === 0) { sOn = s; break; } }
  const orc = w.spawn(ENEMY_INDEX.orc, 0, 0, 100, Math.max(0, sOn - 10));
  // the towers keep shelling the crossing, as they do when a warlord waits at the edge
  for (let k = 0; k < 90 * 30; k++) { for (let b = 0; b < 30; b++) w.explode(br.x, 0, br.z, 5, 0, 'fire', 0, 1, 0, false); w.tick(1 / 30); }
  assert.ok(!w.eAlive[orc] || w.eS[orc] > sOn + 24, `the orc crossed (or fell) instead of waiting forever at s=${w.eS[orc].toFixed(1)} (bridge at ${sOn})`);
});

test('back-to-back black holes cannot pin a heavy forever (hold has a break-free window like freeze)', () => {
  const w = new World(generateMap(3), 3);
  const j = w.spawn(ENEMY_INDEX.juggernaut, 2, AFFIX.shielded, 1, 40);
  const s0 = w.eS[j];
  for (let k = 0; k < 30 * 30; k++) {
    if (k % 15 === 0) w.singularity(w.eX[j], w.eY[j] + 2, w.eZ[j], 5.5, 3, 1, 0); // a vortex bolt firing on it
    w.tick(1 / 30);
  }
  assert.ok(w.eS[j] > s0 + 10, `the juggernaut kept marching (s ${s0.toFixed(1)} -> ${w.eS[j].toFixed(1)})`);
});

test('militia cannot hold a lone enemy for ever: a wave that no tower can end still ends', async () => {
  const { World } = await import('../src/sim/world'), { generateMap, pathPoint, heightAt } = await import('../src/sim/map'), { ENEMY_INDEX } = await import('../src/sim/enemies');
  const map = generateMap(3, 'barrows', 0), w = new World(map, 3), P = { x: 0, z: 0, tx: 0, tz: 0 };
  pathPoint(map.paths[0], 60, P); w.waveNo = 15; w.placePost(P.x, P.z, 946, 96, heightAt(map, P.x, P.z));
  const i = w.spawn(ENEMY_INDEX.ogre, 0, 0, 1e4, 45); let held = 0;
  for (let k = 0; k < 30 * 400 && w.eAlive[i]; k++) { const s = w.eS[i]; w.tick(1 / 30); w.events.length = 0; if (Math.abs(w.eS[i] - s) < 0.01) held += 1 / 30; }
  assert.ok(!w.eAlive[i], 'it gets through'); assert.ok(held > 45, `and they held it for ${held.toFixed(0)} s`);
});
