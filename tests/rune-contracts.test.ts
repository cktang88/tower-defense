// Every rune, path, Keystone, Law, relic and element has its promise written down (rune-contracts.ts, card-contracts.ts), so that it can be measured.
const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem() {}, removeItem() {} };
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALL_ELEMENTS, ALL_MODS } from '../src/sim/components';
import { SPEC_BY_ID } from '../src/sim/specs';
import { CORES } from '../src/sim/cores';
import { RELICS } from '../src/game/run';
import { CONTRACTS } from './rune-contracts';
import { CORE_CONTRACTS, ELEMENT_CONTRACTS, PATH_CONTRACTS, RELIC_CONTRACTS } from './card-contracts';

test('nothing can be chosen whose promise is not written down', () => {
  for (const [ids, book] of [[ALL_MODS, CONTRACTS], [Object.keys(SPEC_BY_ID), PATH_CONTRACTS], [CORES.map((c) => c.id), CORE_CONTRACTS], [RELICS.map((r) => r.id), RELIC_CONTRACTS], [ALL_ELEMENTS, ELEMENT_CONTRACTS]] as const) {
    const trial = Object.entries(book).filter(([id, c]) => 'd' in c && c.d === 'boulder' && !(ids as readonly string[]).includes(id)).map(([id]) => id); // the Boulder Cradle is not in every game yet
    assert.deepEqual(Object.keys(book).filter((id) => !trial.includes(id)).sort(), [...ids].sort());
    for (const [id, c] of Object.entries(book)) assert.ok(c.promise && (c.against.length > 0 || ('why' in c && c.why)), `${id}: against whom?`);
  }
});
