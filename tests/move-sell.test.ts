import { test } from 'node:test';
import assert from 'node:assert/strict';
const store: Record<string, string> = {};
(globalThis as any).localStorage ??= { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
const { Game } = await import('../src/game/game');

function setup() {
  const g = new Game(); g.newRun(3); g.toast = () => {}; g.world.gold = 5000;
  const spots: [number, number][] = [];
  for (let x = -80; x <= 80 && spots.length < 3; x += 9) for (let z = -80; z <= 80 && spots.length < 3; z += 9) if (g.canPlace(x, z)) spots.push([x, z]);
  return { g, spots, t: g.placeTower(g.run.blueprints[0], ...spots[0])! };
}
test('a sold tower pays half of everything spent on it, upgrades included, in a wave as well', () => {
  const { g, t } = setup();
  const before = g.world.gold; g.buyLevel(t.id); g.buyLevel(t.id);
  const spent = g.invested(t), up = before - g.world.gold;
  assert.ok(up > 0 && spent > up);
  g.run.phase = 'wave';
  const gold = g.world.gold; g.sellTower(t.id);
  assert.equal(g.world.gold - gold, Math.floor(spent / 2));
});
test('a moved tower is the same tower somewhere else, for a small fee', () => {
  const { g, spots, t } = setup();
  g.buyLevel(t.id); t.kills = 42; t.damageDealt = 999; t.mutation = 'x'; t.cores = ['c'] as any;
  const keep = () => JSON.stringify([t.id, t.level, t.xp, t.kills, t.damageDealt, t.mutation, t.cores, t.recipe, t.targetMode, g.invested(t)]);
  const was = keep(), worth = g.sellValue(t), fee = g.moveCost(t), gold = g.world.gold;
  assert.ok(fee > 0 && fee < worth);
  assert.ok(g.moveTower(t.id, ...spots[1]));
  assert.deepEqual([t.x, t.z], spots[1]);
  assert.equal(keep(), was); assert.equal(g.world.gold, gold - fee); assert.equal(g.sellValue(t), worth);
  assert.ok(g.canPlace(...spots[0]), 'its old spot is free again');
});
test('no move during a wave, onto another tower, or without the gold; a nudge past its own footprint is fine', () => {
  const { g, spots, t } = setup(); g.placeTower(g.run.blueprints[0], ...spots[1]);
  assert.equal(g.moveTower(t.id, ...spots[1]), false);
  g.run.phase = 'wave'; assert.equal(g.moveTower(t.id, ...spots[2]), false); g.run.phase = 'build';
  const gold = g.world.gold; g.world.gold = 0; assert.equal(g.moveTower(t.id, ...spots[2]), false); g.world.gold = gold;
  assert.ok(g.canPlace(t.x + 0.01, t.z, t.id) && !g.canPlace(t.x + 0.01, t.z));
});
test('moving costs a quarter of what the tower is worth, upgrades included', () => {
  const { g, t } = setup(); g.buyLevel(t.id);
  assert.ok(Math.abs(g.moveCost(t) - g.invested(t) / 4) <= 2.5);
});
test('Keystones come back when their tower is sold, and are kept or returned when it is absorbed', () => {
  const { g, spots, t } = setup(), b = g.placeTower(g.run.blueprints[0], ...spots[1])!;
  t.cores = ['k1']; b.cores = ['k2', 'k3'];
  assert.ok(g.graft(t.id, b.id));
  assert.deepEqual(t.cores, ['k1', 'k2']); assert.equal(g.run.cores.k3, 1);
  g.sellTower(t.id);
  assert.deepEqual([g.run.cores.k1, g.run.cores.k2, g.run.cores.k3], [1, 1, 1]);
});
test('sold, moved or absorbed at the very moment a wave begins or ends, the books stay straight', () => {
  for (const what of ['sell', 'move', 'absorb'] as const) for (const when of ['begins', 'ends'] as const) for (const side of ['before', 'after'] as const) {
    const { g, spots, t } = setup(), w = g.world, b = g.placeTower(g.run.blueprints[1], ...spots[1])!, name = `${what} just ${side} the wave ${when}`;
    const act = () => {
      const gold = w.gold, x = t.x, z = t.z;
      if (what === 'sell') { const v = g.sellValue(t); g.sellTower(t.id); assert.equal(w.gold - gold, v, name); g.sellTower(t.id); assert.equal(w.gold - gold, v, `${name}, twice`); }
      else if (what === 'move') { const may = g.run.phase === 'build', fee = g.moveCost(t); assert.equal(g.moveTower(t.id, ...spots[2]), may, name); assert.equal(gold - w.gold, may ? fee : 0, name); assert.equal(t.x !== x || t.z !== z, may, name); }
      else { assert.equal(g.graft(t.id, b.id), true, name); assert.equal(g.graft(t.id, b.id), false, `${name}, twice`); }
    };
    if (when === 'begins') { if (side === 'before') act(); g.startWave(); if (side === 'after') act(); }
    else {
      g.startWave(); w.spawnQueue.length = 0; w.lives = w.maxLives = 1e6;
      for (let i = 0; i < w.eCount; i++) if (w.eAlive[i]) w.eHp[i] = 0.001;
      if (side === 'before') act();
      for (let k = 0; k < 9000 && g.run.phase === 'wave'; k++) { g.update(1 / 40); w.spawnQueue.length = 0; for (let i = 0; i < w.eCount; i++) if (w.eAlive[i]) w.eHp[i] = 0.001; }
      assert.notEqual(g.run.phase, 'wave', `${name}: the wave never ends`);
      if (side === 'after') act();
    }
    for (let k = 0; k < 80; k++) g.update(1 / 40);
    assert.equal(w.towers.length, what === 'move' ? 2 : 1, name); assert.ok(Number.isFinite(w.gold) && w.gold >= 0, name);
  }
});
test('the price of a rune goes from the screen as soon as it no longer matters', () => {
  const n = new Game().notifier;
  n.push('It costs 105 gold', 'bad', 'feedback', 0, 'runecost'); assert.equal(n.pump(10).length, 1); n.drop('runecost'); assert.equal(n.pump(20).length, 0);
});
