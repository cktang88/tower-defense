// The short version of tools/fuzz/player.mts: random play through the interface's own functions, twice, once with the tab
// closed and the run continued in between. Longer: node --import tsx tools/fuzz/player.mts 20 260
import { test } from 'node:test';
import assert from 'node:assert/strict';
const { check } = await import('../tools/fuzz/player.mts');

for (const seed of [4, 7]) // seed 4 plays The Coil (decks), 7 The Braid (forks)
  test(`random play loses, doubles and breaks nothing, and a continued run is the same run (seed ${seed})`, () => {
  assert.deepEqual(check(seed, 90).errors, []);
});
