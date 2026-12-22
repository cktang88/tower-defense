// A tower without runes, every weapon with every element: two of them were once cut to half by a change meant for something else, and nobody noticed.
// When a change here is meant, write the numbers anew: node --import tsx tools/balance/contracts.mts bare tests/bare-towers.json
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { ElementId } from '../src/sim/components';
import { bareTower, BARE_FOES, WEAPONS, type Bare } from '../tools/balance/contracts.mts';

const was = JSON.parse(readFileSync(new URL('./bare-towers.json', import.meta.url), 'utf8')) as Bare;

test('no weapon has gained or lost a third of its damage unnoticed, with any element', () => {
  const off: string[] = [];
  for (const d of WEAPONS) {
    if (!was[d]) { off.push(`${d} is not in tests/bare-towers.json`); continue; }
    for (const foe of BARE_FOES) for (const [e, v] of Object.entries(was[d][foe]!)) {
      const now = bareTower(d, foe, e as ElementId);
      if (now < v! * 0.67 || now > v! * 1.5) off.push(`${d}, ${e}, against ${foe}: ${v} before, ${now} now`);
    }
  }
  assert.deepEqual(off, []);
});
