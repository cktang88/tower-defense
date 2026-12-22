// The Two Gates: one way round the fork is shut, after every wave the other one (docs/design/maps.md).
import test from 'node:test';
import assert from 'node:assert/strict';
const kept = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } };
const { Game } = await import('../src/game/game');
const { LAYOUTS, generateMap } = await import('../src/sim/map');
const { World } = await import('../src/sim/world');
const { planWave, launchWave } = await import('../src/sim/waves');
const GATES = LAYOUTS.findIndex((l) => l.gates), PIT = LAYOUTS.findIndex((l) => l.name === 'The Quarry');
const game = (layout = GATES) => { const g = new Game(); g.newRun(3, { layout }); g.world.gold = 1000; return g; };

test('whoever walks takes the open way, all of them, and nobody goes through the shut gate', () => {
  for (const shut of [0, 1]) {
    const m = generateMap(3, 'barrows', GATES), w = new World(m, 3), seen = [0, 0]; w.setGate(shut); w.waveNo = 5; w.lives = w.maxLives = 1e6;
    launchWave(w, planWave(5, 7, 0, m.rifts, m.sharedRoad));
    for (let k = 0; k < 80 * 30; k++) {
      w.tick(1 / 30); w.drain();
      if (k % 15 === 0) for (let i = 0; i < w.eCount; i++) if (w.eAlive[i] && w.ePath[i] >= 0) { const f = m.forks.find((q) => q.routes.includes(w.ePath[i]))!; if (w.eS[i] > f.s + 20 && w.eS[i] < f.s + 120) seen[f.routes.indexOf(w.ePath[i])]++; }
    }
    assert.ok(seen[1 - shut] > 100, `${seen}`); assert.equal(seen[shut], 0, `gate ${shut}: ${seen}`);
  }
});

test('a wall across the open way does not open the shut one: they break through', () => {
  const m = generateMap(3, 'barrows', GATES), w = new World(m, 3); w.setGate(1); const p = m.paths[0], f = m.forks[0];
  let at = -1; for (let s = f.s + 30; s < p.length - 60 && at < 0; s += 2) { let k = 0; while (p.cum[k] < s) k++; if (w.canBarricade(p.pts[k * 2], p.pts[k * 2 + 1], p.y[k] + 1)) { w.placeBarricade(p.pts[k * 2], p.pts[k * 2 + 1], 50, p.y[k] + 1); at = s; } }
  assert.ok(at > 0); w.waveNo = 3; w.lives = w.maxLives = 1e6; launchWave(w, planWave(3, 7, 0, m.rifts, m.sharedRoad)); let past = 0;
  for (let k = 0; k < 110 * 30; k++) { w.tick(1 / 30); w.drain(); if (k % 30 === 0) for (let i = 0; i < w.eCount; i++) if (w.eAlive[i] && w.ePath[i] >= 0) { const q = m.forks.find((r) => r.routes.includes(w.ePath[i]))!; if (w.eS[i] > q.s + 20 && w.eS[i] < q.s + 150) assert.equal(q.routes.indexOf(w.ePath[i]), 0); if (w.eS[i] > at + 12) past++; } }
  assert.ok(past > 0, 'nobody got past the wall');
});

test('the gates change over after a wave; swinging them costs gold, back again gives it back', () => {
  const g = game(), w = g.world, first = w.gate; assert.ok(first >= 0);
  const c = g.gateCost(); assert.ok(g.swingGates()); assert.equal(w.gate, 1 - first); assert.equal(w.gold, 1000 - c); assert.ok(g.swingGates()); assert.equal(w.gate, first); assert.equal(w.gold, 1000);
  g.swingGates(); g.startWave(); assert.equal(w.gate, 1 - first); assert.ok(!g.swingGates(), 'not in battle');
  w.lives = w.maxLives = 1e6; for (let k = 0; k < 400 * 30 && g.run.phase === 'wave'; k++) g.update(1 / 30);
  assert.notEqual(g.run.phase, 'wave'); assert.equal(w.gate, first, 'over again after the wave'); assert.ok(!g.run.swung);
});

test('a saved run remembers which gate is shut and whether it was swung', () => {
  const g = game(); g.swingGates(); g.autosave(); const gate = g.world.gate;
  const h = new Game(); assert.ok(h.loadSave()); assert.equal(h.world.gate, gate); assert.ok(h.run.swung); h.swingGates(); assert.equal(h.world.gate, 1 - gate);
});

test('maps without gates never shut anything', () => { LAYOUTS.forEach((l, i) => { if (!l.gates) { const w = new World(generateMap(3, 'barrows', i), 3); w.setGate(1); assert.equal(w.gate, -1); assert.ok(!w.shut.some((v) => v)); } }); });

test('a run saved on the old Funnel, foes of its third road still about, goes on in The Quarry', () => {
  const g = game(PIT); g.startWave(); for (let k = 0; k < 20 * 30; k++) g.update(1 / 30);
  g.run.phase = 'build'; g.autosave(); const key = [...kept.keys()].find((k) => kept.get(k)!.includes('"horde"'))!, s = JSON.parse(kept.get(key)!);
  assert.ok(s.horde.length > 3); s.rev = 0; s.horde.forEach((h: number[], i: number) => { h[1] = i % 3; }); kept.set(key, JSON.stringify(s));
  const h = new Game(); assert.ok(h.loadSave()); assert.ok(h.world.aliveCount > 3); for (let k = 0; k < 300; k++) h.update(1 / 30);
});
