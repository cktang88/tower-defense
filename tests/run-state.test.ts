// What a run counts, pays and keeps: found by playing at random and by reloading in awkward places.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
const { Game } = await import('../src/game/game');
const { prog } = await import('../src/game/meta');
const { saveMeta } = await import('../src/game/run');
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

/** the same run, as it comes back after closing the tab */
const reload = (): G => { const g = new Game(); assert.ok(g.loadSave()); return g; };

test('a run that is closed and continued keeps its champions, kills by kind, stored echoes and reroll price', () => {
  const g = fresh(3), w = g.world;
  at(g, 9); while (w.spawnQueue.length) g.update(0.05);
  clear(g);
  const champions = g.tally().champions, byKind = [...w.killsByType];
  assert.ok(champions > 0 && byKind.reduce((a, b) => a + b, 0) === w.stats.kills);
  g.run.phase = 'draft'; g.run.draft = [{ kind: 'gold', amount: 5 }];
  const spot = (() => { for (let x = -60; x < 60; x += 3) for (let z = -60; z < 60; z += 3) if (g.canPlace(x, z)) return [x, z]; throw new Error('no room'); })();
  w.gold = 1000;
  const prism = g.placeTower({ delivery: 'prism', element: 'fire', mods: [], when: 'none', what: 'nova' }, spot[0], spot[1])!;
  prism.charge = 7;
  const cards = (g.run.draft = [{ kind: 'gold', amount: 5 }]) && JSON.stringify(g.run.draft);
  g.reroll();
  const gold = w.gold, next = g.rerollCost(), b = reload();
  assert.equal(b.world.gold, gold, 'the reroll stays paid');
  assert.equal(b.rerollCost(), next);
  assert.equal(JSON.stringify(b.run.draft), JSON.stringify(g.run.draft)); assert.notEqual(JSON.stringify(b.run.draft), cards);
  assert.equal(b.tally().champions, champions);
  assert.deepEqual([...b.world.killsByType], byKind);
  assert.equal(b.world.towers[0].charge, 7);
  b.skipDraft();
  assert.equal(reload().run.phase, 'build', 'gold taken instead of a card stays taken');
});

test('going on after the win does not pay the same Essence again', () => {
  const g = fresh(); g.run.essence = 100;
  at(g, 21); clear(g);
  assert.equal(g.run.phase, 'victory'); const won = g.meta.essence;
  assert.ok(won >= 150);
  g.continueEndless(); g.startWave(); g.world.lives = 0; g.update(0.05);
  assert.equal(g.run.phase, 'defeat'); assert.equal(g.meta.essence, won);
});

test('the world behind the title and a run coming back use up nothing', () => {
  const g = fresh(), p = prog(g.meta);
  p.keepsakes = ['locket']; p.equipped = ['locket']; p.keystones.push('usury'); p.fresh = ['usury']; const seen = [...p.seenKeystones];
  g.newRun(9, { idle: true });
  assert.deepEqual(p.fresh, ['usury']); assert.deepEqual(p.seenKeystones, seen);
  g.newRun(9);
  assert.ok(g.run.keystoneOffer!.includes('usury')); assert.deepEqual(p.fresh, []);
});

test('the Pact of the Horde is kept: its Greed cannot be taken off after the mana is paid', () => {
  const g = fresh(); g.run.mana = 0;
  g.setGreed(2);
  g.run.phase = 'draft'; g.run.draft = [{ kind: 'event', id: 'pact' }]; g.chooseDraft(0);
  assert.equal(g.run.mana, 100); assert.equal(g.run.greed, 5);
  g.setGreed(0); assert.equal(g.run.greed, 3);
  g.autosave(); const b = reload(); b.setGreed(0); assert.equal(b.run.greed, 3);
  g.setGreed(6); assert.equal(g.run.greed, 6, 'and more on top is still a choice');
  g.startWave(); g.world.lives = 1e6; clear(g);
  g.run.phase = 'build'; g.setGreed(0); assert.equal(g.run.greed, 0);
});

test('a damaged save is refused or mended, never half loaded', (t) => {
  t.mock.method(console, 'warn', () => {});
  const RUN = 'cataclysm-foundry-run-v1', META = 'cataclysm-foundry-meta-v1';
  const g = fresh(); g.world.gold = 500; g.autosave(); const good = JSON.parse(store[RUN]);
  for (const k of ['wave', 'mana', 'essence', 'gold', 'lives', 'maxLives', 'towers', 'unlocked', 'relics', 'blueprints']) for (const v of [undefined, null]) {
    store[RUN] = JSON.stringify({ ...good, [k]: v });
    assert.equal(new Game().loadSave(), false, `${k} ${v}`);
  }
  store[RUN] = JSON.stringify({ ...good, phase: 'draft', draft: null });
  assert.equal(reload().run.phase, 'build', 'no cards to choose: on with the run');
  saveMeta(g.meta); const m = JSON.parse(store[META]);
  for (const k of Object.keys(m)) { store[META] = JSON.stringify({ ...m, [k]: null }); new Game().newRun(5); }
  for (const k of Object.keys(m.prog)) { store[META] = JSON.stringify({ ...m, prog: { ...m.prog, [k]: null } }); new Game().newRun(5); }
  store[META] = JSON.stringify({ ...m, essence: null });
  assert.equal(new Game().meta.essence, 0);
});
