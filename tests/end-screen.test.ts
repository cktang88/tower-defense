// The end of a run says one thing (src/ui/end.ts): who got through, what was won, one orange button. No DOM.
import test from 'node:test';
import assert from 'node:assert/strict';
const store: Record<string, string> = {};
(globalThis as any).localStorage ??= { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
const { Game } = await import('../src/game/game');
const { endHTML, unlockWords, whoGotThrough } = await import('../src/ui/end');
const { prog } = await import('../src/game/meta');
const { ENEMY_INDEX } = await import('../src/sim/enemies');
const text = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('enemies that reach the gate are counted by kind, and a new wave starts the count again', () => {
  const g = new Game(); g.newRun(3); g.startWave();
  const w = g.world as any; for (let t = 0; t < 20 && !w.eCount; t += 0.05) g.update(0.05);
  const lives = w.lives, i = w.eAlive.findIndex((a: number) => a); w.leak(i);
  assert.equal(whoGotThrough(g).foes.reduce((n, f) => n + f.n, 0), 1); assert.equal(whoGotThrough(g).foes[0].lives, lives - w.lives);
  w.beginWave(3, 2); assert.equal(whoGotThrough(g).foes.length, 0);
});
test('defeat: who got through, and Try again is the one orange button; the rest waits behind Details', () => {
  const g = new Game(); g.newRun(3); g.run.phase = 'defeat'; g.run.wave = 7;
  g.world.through = [{ type: ENEMY_INDEX.skeleton, path: 0, n: 3, lives: 6 }, { type: ENEMY_INDEX.goblin, path: 0, n: 14, lives: 14 }];
  const h = endHTML(g, false); assert.match(text(h), /14 Gutter Goblins 14 lives lost.*3 Bone Legionaries 6 lives lost/);
  for (const d of [false, true]) assert.deepEqual([...endHTML(g, d).matchAll(/btn primary" data-act="(\w+)"/g)].map((m) => m[1]), ['retry']);
  assert.doesNotMatch(text(h), /Biggest hit|Seed/); assert.match(text(endHTML(g, true)), /Seed 3/);
});
test('victory leads on: the next Danger when one is open, else a new run', () => {
  const g = new Game(); g.newRun(3); g.run.phase = 'victory'; prog(g.meta).rules.push('pacts');
  assert.match(endHTML(g, false), /btn primary" data-act="nextdanger">Next: Danger 1</);
  g.run.danger = 1; assert.match(endHTML(g, false), /btn primary" data-act="newrun"/);
});
test('what was won is counted in words', () => {
  assert.equal(unlockWords([{ kind: 'part', id: 'a' }, { kind: 'part', id: 'b' }, { kind: 'master', id: 'c' }] as any), '1 Master and 2 runes');
});
