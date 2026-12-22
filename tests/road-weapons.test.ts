// The weapons that need a road beside them (Boulder Cradle, Spring Plate) under everything a player can do to them: placed, moved, reforged, walled in, saved.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
const { Game } = await import('../src/game/game');
const { handThrow, handWays, takeMove, useAt } = await import('../src/game/hand');
const { unlockEverything } = await import('../src/game/stages');
const { heightAt } = await import('../src/sim/map');
type G = InstanceType<typeof Game>;
type Recipe = import('../src/sim/components').Recipe;
type Tower = import('../src/sim/types').Tower;
type Hand = import('../src/game/hand').Hand;

const quiet = (g: G) => { g.toast = () => {}; return g; };
function make(layout = 0) { const g = quiet(new Game()); unlockEverything(g.meta); g.newRun(5, { layout }); g.world.gold = 1e5; return g; }
const hand = (o: Partial<Hand> = {}): Hand => ({ placing: null, selected: null, arming: null, grafting: null, routing: null, moving: null, ...o });
const R = (delivery: Recipe['delivery'], mods: Recipe['mods'] = []): Recipe => ({ delivery, element: 'fire', mods, when: 'none', what: 'nova' });
const at = (k: number): [number, number] => [((k * 37) % 150) - 75, ((k * 53) % 140) - 60];
/** through the hand, at the first of many spots that takes it */
function build(g: G, r: Recipe, from = 0): Tower {
  g.run.blueprints[0] = r;
  for (let k = from; k < from + 600; k++) if (useAt(g, hand({ placing: 0 }), ...at(k), false)?.did === 'built') return g.world.towers.at(-1)!;
  throw new Error('no such spot');
}
const works = (g: G, t: Tower) => t.recipe.delivery === 'spring' ? g.world.plates.platesOf(t).length > 0 : t.recipe.delivery === 'boulder' ? !!g.world.boulders.courseOf(t) : true;

test('every plate of a row lies where it did after closing and continuing, with a palisade built on it as well', () => {
  let rows = 0;
  for (const layout of [0, 4]) for (const from of [0, 60, 120]) {
    const g = make(layout), w = g.world, a = build(g, R('spring', ['multishot', 'multishot']), from), b = build(g, R('spring', ['multishot']), from + 30);
    const lie = (q: G) => q.world.towers.map((t) => q.world.plates.platesOf(t).map((p) => [p.x, p.z, p.dx, p.dz].map((v) => v.toFixed(2)).join()));
    const free = lie(g);
    for (const p of [...w.plates.platesOf(a).slice(1), ...w.plates.platesOf(b).slice(1)]) g.placeBarricade(p.x, p.z);
    if (!w.barricades.length) continue;
    const walled = lie(g);
    assert.ok(walled.flat().length < free.flat().length, 'no plate lies under a palisade');
    g.autosave();
    const c = quiet(new Game()); assert.ok(c.loadSave());
    assert.deepEqual(lie(c), walled);
    w.barricades.length = 0;
    assert.deepEqual(lie(g), free, 'and it comes back when the palisade is gone');
    g.sellTower(a.id); g.autosave();
    const d = quiet(new Game()); assert.ok(d.loadSave());
    assert.deepEqual(lie(d), lie(g), 'a neighbour was sold');
    rows++;
  }
  assert.ok(rows >= 3, `${rows} rows walled in`);
});
