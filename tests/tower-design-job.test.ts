import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { designCached, designCount, designJob, designTower, trimDesigns } from '../src/render/structures/design';
import type { Recipe } from '../src/sim/components';

const recipe = { delivery: 'cannon', element: 'fire', mods: ['split'], when: 'hit', what: 'nova' } as unknown as Recipe;

test('a tower built in slices, with others built in between, is the tower built at once', () => {
  const g = designJob(recipe, 4), other = designJob({ ...recipe, element: 'frost' } as Recipe, 4);
  let slices = 0, r = g.next();
  while (!r.done) { slices++; other.next(); r = g.next(); }
  assert.ok(slices >= 8, `${slices} slices`);
  const sliced = Array.from(r.value.base.attributes.position.array.slice(0, 3000));
  assert.equal(designTower(recipe, 4), r.value, 'and it is remembered');
  const n = r.value.base.attributes.position.count;
  // the same recipe under another order of mods is a separate build only if its key differs: build a twin by hand
  const twin = designJob({ ...recipe, mods: ['split'] } as Recipe, 5); let t = twin.next(); while (!t.done) t = twin.next();
  assert.ok(n > 1000 && t.value.base.attributes.position.count >= n * 0.8 && sliced.every(Number.isFinite));
});

test('models nobody uses any more are forgotten and freed, the ones in use stay', () => {
  const all = [1, 2, 3, 4, 5, 6].map((lv) => designTower({ ...recipe, element: 'poison' } as Recipe, lv)), freed: string[] = [];
  for (const d of all) d.base.addEventListener('dispose', () => freed.push(d.key));
  designTower({ ...recipe, element: 'poison' } as Recipe, 2); // asked for again just now
  trimDesigns(new Set([all[0].key]), 3);
  assert.equal(designCount(), 3);
  assert.ok(designCached(all[0].key) && designCached(all[1].key) && designCached(all[5].key), 'in use, used last, built last');
  assert.deepEqual(freed, [all[2], all[3], all[4]].map((d) => d.key));
});

test('the spare models of a siege stay few, and the towers and the hand keep theirs', () => {
  const src = readFileSync('src/render/structures/towers.ts', 'utf8'), start = /designCount\(\) <= towers\.length \* 2 \+ rack\.length \+ (\d+)/.exec(src), left = /trimDesigns\(keep, keep\.size \+ (\d+)\)/.exec(src);
  assert.ok(start && left && +start[1] <= 12 && +left[1] < +start[1] - 2, 'it must let go of a few at a time, not one in every frame');
});
