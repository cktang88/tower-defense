// What a run counts, pays and keeps: found by playing at random and by reloading in awkward places.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
const { Game } = await import('../src/game/game');
type G = InstanceType<typeof Game>;

const fresh = (seed = 5) => { for (const k in store) delete store[k]; const g = new Game(); g.newRun(seed); return g; };
/** everything on the field dies, whoever is still to come never does */
const clear = (g: G) => {
  const w = g.world;
  for (let r = 0; r < 60 && w.waveActive(); r++) {
    w.spawnQueue.length = 0;
    for (let i = 0; i < w.eCount; i++) if (w.eAlive[i]) { w.eBuried[i] = 0; w.eShield[i] = 0; w.hurt(i, 1e15, 'arcane', 0, false, 9); }
    g.update(0.05);
  }
};
const at = (g: G, wave: number) => { g.run.wave = wave - 1; g.run.plan = g.planFor(wave, g.run.seed); g.world.lives = g.world.maxLives = 1e6; g.startWave(); };
const allIn = (g: G) => { while (g.world.spawnQueue.length && g.run.phase === 'wave') g.update(0.05); };

test('the last wave cannot be called away from: the siege is won when both Warlords are dead', () => {
  const g = fresh();
  at(g, 21); g.world.spawnQueue = g.world.spawnQueue.filter((o) => o.type === 7); allIn(g);
  assert.ok(g.world.aliveCount > 0);
  g.callEarly();
  assert.equal(g.run.phase, 'wave'); assert.equal(g.meta.wins, 0);
  clear(g);
  assert.equal(g.run.phase, 'victory');
  g.continueEndless(); g.startWave(); g.world.spawnQueue.length = 0;
  assert.ok(g.canCallEarly(), 'endless waves can be');
});

test('a Warlord counts as slain when it dies: not when it walks through the gate, and also when the next wave was called over it', () => {
  const g = fresh(), w = g.world;
  const bossOnly = (n: number) => { at(g, n); w.spawnQueue = w.spawnQueue.filter((o) => o.type === 7 || o.lord); allIn(g); };
  bossOnly(7);
  for (let i = 0; i < w.eCount; i++) if (w.eAlive[i]) (w as any).leak(i);
  while (g.run.phase === 'wave') g.update(0.05);
  assert.equal(g.tally().warlords, 0, 'it got through');
  g.run.phase = 'build'; g.run.draft = null;
  bossOnly(14); // act 2 ends with a juggernaut
  assert.equal(w.aliveCount, 1);
  g.callEarly();
  assert.equal(g.run.wave, 15); assert.equal(g.tally().warlords, 0, 'it still walks');
  clear(g);
  assert.equal(g.tally().warlords, 1);
  g.run.phase = 'build'; g.run.draft = null;
  bossOnly(21); clear(g);
  assert.equal(g.tally().warlords, 3);
});
