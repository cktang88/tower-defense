import { test } from 'node:test';
import assert from 'node:assert/strict';
const store: Record<string, string> = {};
(globalThis as any).localStorage ??= { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
const { Game, COPY_STEP, REFORGE_FEE } = await import('../src/game/game');
const { recipeCost } = await import('../src/sim/recipe');
import type { ElementId, ModId, Recipe } from '../src/sim/components';

const R = (element: ElementId, ...mods: ModId[]): Recipe => ({ delivery: 'bolt', element, mods, when: 'none', what: 'nova' });
function setup() {
  const g = new Game(); g.newRun(3); g.toast = () => {}; g.world.gold = 1e5;
  const spots: [number, number][] = [];
  for (let x = -80; x <= 80 && spots.length < 8; x += 6) for (let z = -80; z <= 80 && spots.length < 8; z += 6) if (g.canPlace(x, z)) spots.push([x, z]);
  const paid = (f: () => unknown) => { const was = g.world.gold; f(); return was - g.world.gold; };
  return { g, paid, put: (r: Recipe) => g.placeTower(r, ...spots[g.world.towers.length])! };
}
test('every tower of a kind makes the next one dearer; other kinds are not touched, and selling lowers it again', () => {
  const { g, paid, put } = setup(), r = R('gravity', 'rapid'), base = recipeCost(r);
  assert.equal(g.towerPrice(r), base);
  for (let n = 0; n < 4; n++) { const ask = g.towerPrice(r); assert.ok(Math.abs(ask - base * (1 + COPY_STEP * n)) <= 2.5); assert.equal(paid(() => put(r)), ask); }
  assert.equal(g.towerPrice(R('fire', 'rapid')), recipeCost(R('fire', 'rapid')));
  const four = g.towerPrice(r); g.sellTower(g.world.towers[0].id); assert.ok(g.towerPrice(r) < four);
});
test('another modifier, or reworking a cheap tower into the crowded kind, does not dodge the price', () => {
  const { g, paid, put } = setup(), r = R('gravity', 'rapid', 'pierce', 'multishot');
  for (let n = 0; n < 4; n++) put(R('gravity', 'rapid'));
  assert.ok(g.towerPrice(r) > recipeCost(r) * 1.3);
  const bareAsk = g.towerPrice(R('gravity')), t = put(R('gravity')), ask = recipeCost(r) * (1 + 4 * COPY_STEP);
  assert.ok(Math.abs(bareAsk + paid(() => g.reforge(t.id, r)) - REFORGE_FEE - ask) <= 5, 'bare first, parts later');
  const f = put(R('fire')), whole = g.towerPrice(r);
  assert.ok(Math.abs(recipeCost(R('fire')) + paid(() => g.reforge(f.id, r)) - REFORGE_FEE - whole) <= 5, 'another element first');
});
test('no chain of building, reworking and selling earns gold', () => {
  const kinds = [R('gravity'), R('gravity', 'rapid', 'pierce', 'multishot'), R('fire', 'split'), R('fire')];
  for (const a of kinds) for (const b of kinds) for (const c of kinds) {
    const { g, put } = setup(), start = g.world.gold;
    const first = put(a); for (let n = 0; n < 3; n++) put(a);
    g.reforge(first.id, b); g.reforge(first.id, c); g.reforge(first.id, b);
    for (const t of [...g.world.towers]) g.sellTower(t.id);
    assert.ok(g.world.gold <= start, `${a.mods} > ${b.mods} > ${c.mods} earned ${g.world.gold - start}`);
  }
});
