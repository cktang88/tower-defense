// Run-layer regressions: act/wave counters after the run ends, autosave semantics, save round-trips.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const store: Record<string, string> = {};
(globalThis as any).localStorage ??= { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
(globalThis as any).localStorage.clear ??= () => { for (const k of Object.keys(store)) delete store[k]; };
const { Game } = await import('../src/game/game');
const { TOTAL_WAVES } = await import('../src/sim/waves');

const SAVE_KEY = 'cataclysm-foundry-run-v1';
function fresh(seed = 11) {
  localStorage.removeItem(SAVE_KEY);
  const g = new Game();
  g.toast = () => {};
  g.newRun(seed);
  return g;
}

test('defeat on the final wave does not advance the act or wave counters', () => {
  const g = fresh();
  g.run.wave = TOTAL_WAVES - 1;
  g.startWave();
  assert.equal(g.run.wave, TOTAL_WAVES);
  g.world.lives = 0;
  g.update(0.05);
  assert.equal(g.run.phase, 'defeat');
  assert.equal(g.act, 3, 'still Act III, not ∞');
  assert.equal(g.run.wave, TOTAL_WAVES);
});

test('going to the menu after the run ended does not resurrect it as a save', () => {
  const g = fresh();
  g.startWave();
  g.world.lives = 0;
  g.update(0.05);
  assert.equal(g.run.phase, 'defeat');
  assert.equal(g.hasSave(), false);
  g.autosave(); // ui.onMenu / Esc
  assert.equal(g.hasSave(), false, 'a finished run cannot be continued');
});

test('saving mid-wave does not count the wave as survived', () => {
  const g = fresh();
  g.world.gold = 0;
  g.startWave();
  for (let k = 0; k < 40; k++) g.update(0.05);
  g.autosave(); // Esc mid-wave
  const g2 = new Game();
  g2.toast = () => {};
  assert.ok(g2.loadSave());
  assert.equal(g2.run.wave, 0, 'wave 1 must be replayed');
  assert.equal(g2.run.phase, 'build');
});

test('a posted bounty and a sealed pact survive save and load', () => {
  const g = fresh();
  g.run.wave = 3;
  g.run.phase = 'draft';
  g.run.draft = [{ kind: 'event', id: 'bounty' }];
  g.chooseDraft(0);
  const elites = g.run.plan.elites;
  const g2 = new Game(); g2.toast = () => {};
  assert.ok(g2.loadSave());
  assert.equal(g2.run.bounty, 6);
  assert.equal(g2.run.plan.elites, elites);
  g.run.phase = 'draft';
  g.run.draft = [{ kind: 'event', id: 'pact' }];
  g.chooseDraft(0);
  const g3 = new Game(); g3.toast = () => {};
  assert.ok(g3.loadSave());
  assert.equal(g3.run.greed, 3);
});

test('continuing into endless plans wave 22, not the Twin Warlords again', () => {
  const g = fresh();
  g.run.wave = TOTAL_WAVES - 1;
  g.startWave();
  g.world.spawnQueue.length = 0;
  for (let i = 0; i < g.world.eCount; i++) if (g.world.eAlive[i]) g.world.hurt(i, 1e12, 'arcane', 0, false, 9);
  g.update(0.05);
  assert.equal(g.run.phase, 'victory');
  assert.equal(g.act, 3);
  g.continueEndless();
  assert.equal(g.run.plan.number, TOTAL_WAVES + 1);
  assert.equal(g.run.plan.boss, false);
});

test('on the Hollow Road a cleared wave returns to the build phase (once)', () => {
  const g = fresh();
  g.run.road = 'hollow';
  g.run.wave = 8;
  g.startWave();
  g.world.spawnQueue.length = 0;
  for (let i = 0; i < g.world.eCount; i++) if (g.world.eAlive[i]) g.world.hurt(i, 1e12, 'arcane', 0, false, 9);
  g.update(0.05);
  const gold = g.world.gold, lives = g.world.lives;
  assert.equal(g.run.phase, 'build');
  for (let k = 0; k < 20; k++) g.update(0.05);
  assert.equal(g.world.gold, gold, 'the wave is not re-finished every frame');
  assert.equal(g.world.lives, lives);
});
