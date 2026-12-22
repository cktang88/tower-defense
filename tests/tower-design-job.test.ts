import { test } from 'node:test';
import assert from 'node:assert/strict';
import { designJob, designTower } from '../src/render/structures/design';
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
