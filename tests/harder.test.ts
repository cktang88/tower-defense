// The harder horde and the smaller Heart are for sieges begun with them: a run under way keeps its 100 lives and its old horde,
// and so does a player's first siege.
import test from 'node:test';
import assert from 'node:assert/strict';
const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
const { PUSH } = await import('../src/sim/waves');
const { Game } = await import('../src/game/game');
const { enrol } = await import('../src/game/stages');
const { ENEMY_INDEX } = await import('../src/sim/enemies');
const KEY = 'cataclysm-foundry-run-v1', was = { ...PUSH }; assert.ok(was.on);
const LIVE = was;
const horde = (g: InstanceType<typeof Game>) => [5, 7, 12, 14, 20, 21].map((n) => { const p = g.planFor(n, 5); return [p.total, p.hpMul, p.march, p.lord, p.groups.map((q) => [q.kind, q.count, q.start, q.interval, q.hpMul])]; });

test('a run begun before keeps its Heart, its horde and its battlefield; a new siege has the new ones', () => {
  Object.assign(PUSH, was, { on: false });
  let g = new Game(); g.newRun(5, { layout: 7 }); const before = horde(g), hp = g.world.diff.hp; g.world.lives = 88; g.autosave();
  const s = JSON.parse(store[KEY]); delete s.harder; store[KEY] = JSON.stringify(s); // as the game saved it then
  Object.assign(PUSH, LIVE);
  g = new Game(); assert.ok(g.loadSave());
  assert.deepEqual([g.world.lives, g.world.maxLives, g.run.harder], [88, 100, false]); assert.deepEqual(horde(g), before);
  g.autosave(); g = new Game(); assert.ok(g.loadSave()); assert.equal(g.run.harder, false, 'and after another save');
  g.newRun(5, { layout: 7 }); assert.deepEqual([g.world.lives, g.world.maxLives, g.run.harder], [70, 70, true]); assert.notDeepEqual(horde(g), before); assert.ok(g.world.diff.hp < hp, 'The Braid is softer');
  g.autosave(); g = new Game(); assert.ok(g.loadSave()); assert.deepEqual([g.run.harder, g.world.maxLives], [true, 70]);
});

test('a first siege has 100 lives and none of the harder horde', () => {
  Object.assign(PUSH, was, { on: false }); for (const k in store) delete store[k];
  const fresh = () => { const g = new Game(); enrol(g.meta, false); g.newRun(5, { layout: 0 }); return g; };
  const before = horde(fresh()); Object.assign(PUSH, LIVE);
  const g = fresh(); assert.equal(g.world.maxLives, 100); assert.deepEqual(horde(g), before);
});

test('the Warlord of wave 7 walks a quarter slower than he would', () => {
  Object.assign(PUSH, LIVE); for (const k in store) delete store[k];
  const g = new Game(); g.newRun(5, { layout: 0 });
  assert.deepEqual([7, 21].map((n) => g.planFor(n, 5).lord), [0.75, 1]);
  const w = g.world, pace = (m: number) => { w.lordMarch = m; let v = 0; for (let k = 0; k < 40; k++) v += w.eSpeed[w.spawn(ENEMY_INDEX.boss, 0)]; return v / 40; };
  assert.ok(Math.abs(pace(0.75) / pace(1) - 0.75) < 0.06); w.lordMarch = 1;
});

test("What's new is shown once, to players who were here before, and never to a new one", async () => {
  const { newsDue, newsRead, newsHTML } = await import('../src/ui/news'), { loadMeta, saveMeta } = await import('../src/game/run');
  for (const k in store) delete store[k];
  const m = loadMeta(); assert.equal(newsDue(m), false); m.runs = 1; saveMeta(m); assert.equal(newsDue(loadMeta()), false, 'whoever began with these rules');
  delete m.news; saveMeta(m); const back = loadMeta(); assert.equal(newsDue(back), true); newsRead(back); assert.equal(newsDue(loadMeta()), false);
  assert.equal(newsHTML().match(/<li>/g)!.length, 5);
});
