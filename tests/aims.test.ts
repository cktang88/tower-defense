// What a siege is asked to try (game/aims.ts): goals that need another way of building, one at a time, and always possible.
import { test } from 'node:test';
import assert from 'node:assert/strict';
const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
const { loadMeta, saveMeta } = await import('../src/game/run');
const M = await import('../src/game/meta');
const G = await import('../src/game/goals');
const A = await import('../src/game/aims');
const { Game } = await import('../src/game/game');
const fresh = () => { for (const k in store) delete store[k]; const m = loadMeta(); M.prog(m).steps = ['all']; return m; };
const ids = (m: ReturnType<typeof loadMeta>) => A.aims(m).map((s) => s.goal.id);

test('the first proposals all bring a new tool, and none is a goal that fills by itself', () => {
  const m = fresh(), a = A.aims(m);
  for (const s of a.slice(0, 3)) assert.ok(G.isTool(s.goal.rewards[s.level]), s.goal.id);
  for (const id of ['waves', 'gold', 'kills', 'champions', 'warlords', 'keystones', 'damage', 'wins']) assert.ok(!ids(m).includes(id), id);
  for (const s of a) assert.ok(A.aimHow(m, s).endsWith('.'), s.goal.id);
});

test('nothing is proposed that the chosen Master forbids', () => {
  const m = fresh(), p = M.prog(m); p.masters.push('pyre', 'tinker');
  p.master = 'pyre'; assert.ok(!ids(m).includes('shatters') && !ids(m).includes('prisms'));
  assert.match(A.aimHow(m, A.aims(m).find((s) => s.goal.id === 'masters')!), /Pyrewright/);
  p.master = 'engineer'; assert.ok(ids(m).includes('shatters') && ids(m).includes('prisms'));
  assert.ok(!ids(m).includes('danger'), 'Danger is still shut'); p.rules.push('pacts'); assert.ok(ids(m).includes('danger'));
});

test('a mark that is passed already is nothing to aim for', () => {
  const m = fresh(); M.prog(m).deeds.refractions = 5000; M.prog(m).deeds.kills = 30e3;
  assert.ok(!ids(m).includes('prisms')); assert.ok(!M.nextGoals(m, 40).some((s) => s.due));
});

test('Something else goes round all of them; an ignored one makes room after the siege, a begun one stays', () => {
  const m = fresh(), all = ids(m), seen = new Set<string>();
  for (let k = 0; k < all.length; k++) { seen.add(A.aimOf(m)!.goal.id); A.nextAim(m); }
  assert.equal(seen.size, all.length);
  M.prog(m).aim = 'prisms'; const had = A.aimOf(m)!;
  A.turnAim(m, had, { ...G.blankTally(), refractions: 900 }); assert.equal(M.prog(m).aim, 'prisms');
  A.turnAim(m, had, G.blankTally()); assert.notEqual(M.prog(m).aim, 'prisms');
});

test('a save from before has none and gets one; a choice comes back with the save', () => {
  const m = fresh(); saveMeta(m); assert.equal(M.prog(loadMeta()).aim, undefined); assert.ok(A.aimOf(loadMeta()));
  M.prog(m).aim = 'shatters'; saveMeta(m); assert.equal(A.aimOf(loadMeta())!.goal.id, 'shatters');
  M.prog(m).aim = 'gone'; saveMeta(m); assert.ok(A.aimOf(loadMeta()), 'an unknown one is passed over');
});

test('a siege names it as it begins; the daily siege and a newcomer hear nothing', () => {
  fresh(); const g = new Game(); g.toast = () => {};
  M.prog(g.meta).steps = ['all']; g.newRun(5); assert.match(g.worth, /^Worth a try/);
  g.newRun(5, { daily: '2026-12-23' }); assert.equal(g.worth, ''); g.newRun(5, { idle: true }); assert.equal(g.worth, '');
  M.prog(g.meta).steps = []; g.newRun(6); assert.equal(g.worth, '');
});
