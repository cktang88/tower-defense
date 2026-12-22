// Monster inspector: picking maths, damage ledgers, warbands and the lore table.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateMap } from '../src/sim/map';
import { ENEMY_INDEX, ENEMY_TYPES, AFFIX } from '../src/sim/enemies';
import { World } from '../src/sim/world';
import { VERB } from '../src/sim/surface';
import { ALL_ELEMENTS } from '../src/sim/components';
import { planWave, launchWave } from '../src/sim/waves';
import { pickEnemy, pickTower, rayToSegment, kin, damageTaken, resistances, silence, statuses, vitals, notableEnemies, visualSize, type Ray } from '../src/game/inspect';

const fresh = (seed = 3) => new World(generateMap(seed), seed);
/** a ray from (ox, oy, oz) through world point (x, y, z) */
function rayAt(ox: number, oy: number, oz: number, x: number, y: number, z: number): Ray {
  const dx = x - ox, dy = y - oy, dz = z - oz, l = Math.hypot(dx, dy, dz);
  return { ox, oy, oz, dx: dx / l, dy: dy / l, dz: dz / l };
}
function place(w: World, type: number, x: number, z: number, affix = 0) {
  const i = w.spawn(type, 0, affix);
  w.eX[i] = x; w.eZ[i] = z; w.eY[i] = 0; w.eBuried[i] = 0;
  return i;
}

test('rayToSegment: perpendicular miss distance and clamping to the segment ends', () => {
  const r: Ray = { ox: -10, oy: 1, oz: 0, dx: 1, dy: 0, dz: 0 };
  assert.ok(Math.abs(rayToSegment(r, 0, 0, 2, 0.5).d - 0.5) < 1e-6);
  assert.ok(Math.abs(rayToSegment(r, 0, 0, 2, 0.5).t - 10) < 1e-6);
  // above the top of the segment: distance to the end cap
  const above: Ray = { ox: -10, oy: 5, oz: 0, dx: 1, dy: 0, dz: 0 };
  assert.ok(Math.abs(rayToSegment(above, 0, 0, 2, 0).d - 3) < 1e-6);
  // a unit behind the camera is never closer than the origin
  assert.ok(rayToSegment(r, -20, 0, 2, 0).t === 0);
});

test('pickEnemy: hits the unit under the cursor, misses empty ground, prefers the elite in a crowd', () => {
  const w = fresh();
  const g = ENEMY_INDEX.goblin, o = ENEMY_INDEX.ogre;
  const a = place(w, g, 0, 0), b = place(w, g, 6, 0);
  const cam = [0, 60, 40] as const;
  const v = visualSize(w, a);
  assert.equal(pickEnemy(w, rayAt(...cam, 0, v.h * 0.6, 0)), a);
  assert.equal(pickEnemy(w, rayAt(...cam, 6, v.h * 0.6, 0)), b);
  assert.equal(pickEnemy(w, rayAt(...cam, 3, 0, -9)), -1);
  // a champion ogre standing in the same spot as a goblin wins the click
  const c = place(w, o, 0.4, 0.2, AFFIX.champion);
  assert.equal(pickEnemy(w, rayAt(...cam, 0.1, 1, 0.1)), c);
  // buried burrowers cannot be picked
  const bu = place(w, ENEMY_INDEX.burrower, -20, 10); w.eBuried[bu] = 1;
  assert.equal(pickEnemy(w, rayAt(...cam, -20, 0.6, 10)), -1);
  // the ground hit caps the ray: nothing beyond a ridge is picked
  assert.equal(pickEnemy(w, rayAt(...cam, 6, 0.6, 0), 5), -1);
});

test('pickEnemy: a far goblin is still clickable within ~10 px of slack', () => {
  const w = fresh();
  const i = place(w, ENEMY_INDEX.goblin, 0, -80);
  const v = visualSize(w, i);
  // 150 m away, aim 1.2 m to the side (about 8 px at 720p, 38° fov)
  assert.equal(pickEnemy(w, rayAt(0, 80, 60, v.r + 1.2, v.h * 0.5, -80)), i);
});

test('pickTower: a click anywhere on a tower finds it, from its foot to its top, and the nearer of two', () => {
  const w = fresh(), R = (delivery: 'arc' | 'cannon') => ({ delivery, element: 'fire' as const, mods: [], when: 'none' as const, what: 'nova' as const });
  const a = w.placeTower(R('arc'), 0, 60), b = w.placeTower(R('cannon'), 0, 54);
  a.y = b.y = 0;
  const cam = [0, 75, 110] as const;
  for (const y of [0.5, 2, 4, 5]) assert.equal(pickTower(w.towers, rayAt(...cam, 0, y, 60))?.id, a.id, `height ${y}`);
  assert.equal(pickTower(w.towers, rayAt(...cam, 0, 4, 54))?.id, b.id);
  assert.equal(pickTower(w.towers, rayAt(...cam, 4, 0, 60)), null, 'open ground beside it');
  assert.equal(pickTower(w.towers, rayAt(...cam, 0, 2, 60), 20), null, 'behind a ridge');
});

test('damage ledger: totals, per-element split, biggest hit and top tower match what was dealt', () => {
  const w = fresh();
  const i = place(w, ENEMY_INDEX.ogre, 0, 0);
  w.eHp[i] = w.eMaxHp[i] = 1e6; w.eShield[i] = 0;
  w.inspect(i);
  const by = w.placeTower({ delivery: 'bolt', element: 'fire', mods: [], when: 'none', what: 'nova' }, 0, 60).id; // spells pass armour, towers do not
  let dealt = 0;
  dealt += w.hurt(i, 300, 'fire', by, false, 0);
  dealt += w.hurt(i, 40, 'frost', by, false, 0);
  const big = w.hurt(i, 1800, 'arcane', by, false, 0); dealt += big;
  const d = damageTaken(w, i);
  assert.ok(Math.abs(d.total - dealt) < 1e-3);
  assert.equal(d.byEl[0].el, 'arcane');
  assert.ok(Math.abs(d.biggest - big) < 1e-3 && big > 800, 'arcane meets no resistance, only armour');
  assert.ok(d.watch && Math.abs(d.watch.dealt - dealt) < 1e-3);
  assert.ok(d.watch!.raw >= dealt, 'raw damage includes what armour ate');
  const W = d.watch!; assert.ok(W.armour > 0 && W.skin === 0 && W.gear === 0); assert.ok(Math.abs(W.raw - W.armour - dealt) < 1e-3, 'what is missing was stopped by its armour');
  w.eTrait[i] = 1; w.hurt(i, 1000, 'fire', 0, false, 0); assert.ok(W.gear > 0 && W.skin === 0, 'gear against fire is named as gear');
  // the ogre's hide shaved the frost hit: mitigation is visible
  assert.ok(d.byEl.find((e) => e.el === 'frost')!.v < 40);
});

test('top tower: the Misra-Gries counter names the tower that did most of the damage', () => {
  const w = fresh();
  const i = place(w, ENEMY_INDEX.ogre, 0, 0);
  w.eHp[i] = w.eMaxHp[i] = 1e6;
  for (let k = 0; k < 30; k++) { w.hurt(i, 100, 'arcane', 7, false, 0); if (k % 3 === 0) w.hurt(i, 100, 'arcane', 9, false, 0); }
  assert.equal(w.eTopTower[i], 7);
  assert.equal(damageTaken(w, i).top, 7);
});

test('watch: records the killer, and stops tallying a reused slot', () => {
  const w = fresh();
  const i = place(w, ENEMY_INDEX.goblin, 0, 0);
  w.inspect(i);
  const serial = w.eSerial[i];
  w.hurt(i, 1e5, 'fire', 0, false, 0);
  assert.equal(w.eAlive[i], 0);
  assert.equal(w.watch.serial, serial);
  assert.equal(w.watch.killEl, 'fire');
  assert.equal(w.killsByType[ENEMY_INDEX.goblin], 1);
  const j = place(w, ENEMY_INDEX.goblin, 0, 0);
  w.hurt(j, 5, 'fire', 0, false, 0);
  assert.notEqual(w.eSerial[j], serial);
  assert.equal(damageTaken(w, j).watch, null);
});

test('ledger accumulators add no gameplay drift: same seed, same outcome', () => {
  const run = () => {
    const w = fresh(5);
    launchWave(w, planWave(3, 5));
    for (let k = 0; k < 30 * 40; k++) { w.tick(1 / 30); w.drain(); }
    return [w.stats.kills, w.lives, Math.round(w.gold)];
  };
  assert.deepEqual(run(), run());
});

test('warbands: units of one spawn order share a key; strangers and the solo elite do not', () => {
  const w = fresh();
  launchWave(w, planWave(8, 3));
  for (let k = 0; k < 30 * 30; k++) { w.tick(1 / 30); w.drain(); }
  let probe = -1;
  for (let i = 0; i < w.eCount; i++) if (w.eAlive[i] && !w.eAffix[i]) { probe = i; break; }
  assert.ok(probe >= 0);
  const k = kin(w, probe);
  assert.ok(k.sameType >= 1);
  for (const j of k.warband) {
    assert.equal(w.eGroup[j], w.eGroup[probe]);
    assert.equal(w.eType[j], w.eType[probe]);
  }
  assert.ok(k.near.every((n, q) => q === 0 || n.d >= k.near[q - 1].d), 'nearest allies sorted by distance');
  assert.ok(w.eRift[probe] >= 0 && w.eRift[probe] < w.map.paths.length);
  // Tab cycle: notables are elites and heavies, front first
  const n = notableEnemies(w);
  for (let q = 1; q < n.length; q++) assert.ok(w.eS[n[q - 1]] >= w.eS[n[q]]);
});

test('read-outs: resistances include the counter-trait and cap, statuses carry timers', () => {
  const w = fresh();
  const i = place(w, ENEMY_INDEX.skeleton, 0, 0);
  w.eTrait[i] = 2; // spiked against frost
  const res = resistances(w, i);
  assert.equal(res.find((r) => r.el === 'frost')!.total, VERB.traitResist);
  assert.equal(res.find((r) => r.el === 'arcane')!.total, 0);
  w.eBurn[i] = 2; w.eBurnDps[i] = 12; w.eChill[i] = 3; w.eVuln[i] = 1.5;
  const st = statuses(w, i).map((s) => s.id);
  assert.deepEqual(st.filter((s) => ['burn', 'chill', 'vuln'].includes(s)), ['burn', 'chill', 'vuln']);
  const v = vitals(w, i);
  assert.ok(v.speed < v.base, 'chill slows');
  assert.equal(v.threat, ENEMY_TYPES[ENEMY_INDEX.skeleton].lives);
});

test('the page of an enemy shows what the sim does, for every element, kind and gear', () => {
  const w = fresh(); w.gold = 0;
  for (let type = 0; type < ENEMY_TYPES.length; type++) for (let gear = 0; gear <= ALL_ELEMENTS.length; gear++) for (let k = 0; k < ALL_ELEMENTS.length; k++) {
    const i = place(w, type, 0, 0); w.eTrait[i] = gear; w.eHp[i] = 1e6; w.eShield[i] = 0; w.eAir[i] = 0;
    const r = resistances(w, i)[k];
    const got = w.hurt(i, 100, r.el, 0, false, 1, true);
    assert.ok(Math.abs(got - 100 * (1 - r.total)) < 0.5, `${ENEMY_TYPES[type].kind}, gear ${gear}, ${r.el}: takes ${got}, the page says ${r.total}`);
    w.eAlive[i] = 0;
  }
});

test('a silent tower says why, and for how long only when that ends by itself', () => {
  const w = fresh(), t = w.placeTower({ delivery: 'bolt', element: 'fire', mods: [], when: 'none', what: 'nova' }, 0, 0);
  assert.equal(silence(t), '');
  t.disabled = 8; t.hush = 'heat'; assert.equal(silence(t), 'Overheated: silent for 8s');
  t.disabled = 3.5; t.hush = 'cry'; assert.equal(silence(t), 'Silenced by a War Cry: silent for 4s');
  t.wrecked = true; t.disabled = 1e9; assert.match(silence(t), /^Wrecked: [^0-9]*$/);
});
