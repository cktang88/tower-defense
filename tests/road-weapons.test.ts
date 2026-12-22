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

test('a cradle or a plate is never placed, moved or reforged to where it could do nothing, and what the hand shows is what it does', () => {
  for (const d of ['boulder', 'spring'] as const) for (const layout of [0, 6]) {
    const g = make(layout), w = g.world, t = build(g, R(d, d === 'spring' ? ['multishot'] : [])), gold = () => w.gold;
    let no = 0, yes = 0;
    for (let k = 0; k < 500 && (no < 8 || yes < 8); k++) {
      const [x, z] = at(k + 900), h = hand({ selected: t.id }), had = gold(), from = [t.x, t.z], cost = g.moveCost(t);
      if (!g.canPlace(x, z, t.id)) continue;
      takeMove(g, h);
      const y = heightAt(g.map, x, z), way = handWays(g, h, x, y, z)?.on, row = handThrow(g, h, x, y, z);
      const did = useAt(g, h, x, z, false)?.did;
      if (did !== 'built') { no++; assert.deepEqual([t.x, t.z, gold()], [...from, had], 'a refusal costs nothing'); continue; }
      yes++;
      assert.equal(had - gold(), cost); assert.ok(works(g, t), `${d} moved to ${x}, ${z} does nothing`);
      if (row) assert.deepEqual(w.plates.platesOf(t), row.plates); else assert.equal(w.boulders.courseOf(t)?.key, way?.key);
    }
    assert.ok(no >= 8 && yes >= 8, `${d}: ${no} refused, ${yes} moved`);
    for (let k = 0, n = 0; k < 400 && n < 12; k++) { // the same for a gun that is made into one
      if (!g.canPlace(...at(k))) continue;
      const c = g.placeTower(R('cannon'), ...at(k))!, had = gold(); n++;
      if (!g.reforge(c.id, R(d))) { assert.equal(gold(), had); assert.equal(c.recipe.delivery, 'cannon'); } else { assert.ok(works(g, c)); if (d === 'spring') assert.equal(w.plates.throwOf(c), w.plates.waysOf(c)[0]); }
      g.sellTower(c.id);
    }
  }
});

test('a cradle reforged to a Spring Plate throws the best way, not the way its boulders went', () => {
  const g = make(), t = build(g, R('boulder'));
  for (const way of [1001, 1002, 1003, 1005]) {
    t.way = way;
    if (!g.reforge(t.id, R('spring'))) continue;
    assert.equal(g.world.plates.throwOf(t), g.world.plates.waysOf(t)[0]);
    assert.ok(g.reforge(t.id, R('boulder')));
  }
});
