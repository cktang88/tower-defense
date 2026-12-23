// A tower in the hand slides off the road and off steep ground to the nearest place that takes it (Game.spotNear).
import test from 'node:test';
import assert from 'node:assert/strict';
const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } }; // eslint-disable-line @typescript-eslint/no-explicit-any
const { Game } = await import('../src/game/game');
const { heightAt } = await import('../src/sim/map');

test('beside every road a refused place finds one near by, at the same height, and free ground stays where it is', () => {
  let bad = 0, saved = 0;
  for (let layout = 0; layout < 8; layout++) {
    const g = new Game(); g.newRun(3, { layout });
    for (let x = -60; x <= 60; x += 3) for (let z = -60; z <= 40; z += 3) {
      const at = g.spotNear(x, z);
      if (g.canPlace(x, z)) { assert.deepEqual(at, [x, z]); continue; }
      bad++;
      if (!at) continue;
      saved++;
      assert.ok(g.canPlace(...at) && Math.hypot(at[0] - x, at[1] - z) <= 3.001 && Math.abs(heightAt(g.map, ...at) - heightAt(g.map, x, z)) < 3);
    }
  }
  console.log(`# ${saved} of ${bad} refused places find one`);
  assert.ok(saved > bad * 0.15);
});

test('next to a tower the next one slides to its side, and in a level only its own spots count', () => {
  const g = new Game(); g.newRun(3, { layout: 2 }); g.world.gold = 1e4;
  const [x, z] = [6, -39]; assert.ok(g.placeTower(g.run.blueprints[0], x, z));
  assert.equal(g.canPlace(x + 2, z), false);
  const at = g.spotNear(x + 2, z)!; assert.ok(Math.hypot(at[0] - x, at[1] - z) >= 3.6);
  const l = new Game(); l.newRun(1, { level: 'drop' }); assert.equal(l.spotNear(40, 40), null);
});
