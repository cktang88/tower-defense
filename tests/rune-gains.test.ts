// Every rune on every weapon that takes it, against the enemies its card is for (tests/rune-contracts.ts): the same small fight with and without it.
// It has to add at least 5% against one of them. The wide table, every enemy and three levels: docs/design/rune-audit.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALL_DELIVERIES, ALL_MODS, type DeliveryId, type ModId } from '../src/sim/components';
import { CONTRACTS } from './rune-contracts';
import { gain, meantFor, worksOn, type Result } from '../tools/balance/contracts.mts';

/** too weak today, and why. Whoever mends one takes it off the list. */
const KNOWN: Partial<Record<ModId, Partial<Record<DeliveryId, string>>>> = {
  explosive: { nova: 'a pulse already hits everything round it; the wider blast is eaten by the limit on crowds', summon: 'familiars strike apart from each other, their small blasts catch few' },
  split: { meteor: 'the pieces of a meteor add 3% at most, over ten fights each; found on 23 December 2026 while balance work was paused' },
};

const hard = new Map<string, number>(), base = new Map<string, Result[]>();
for (const m of ALL_MODS) test(`${m} is worth its slot`, () => {
  const weak: string[] = [];
  for (const d of ALL_DELIVERIES) if (worksOn(m, d) && !KNOWN[m]?.[d]) {
    let best = 0;
    for (const e of [...(CONTRACTS[m].elements ?? ['arcane', 'fire'] as const)].slice(0, 2)) for (const foe of meantFor(m, d)) {
      if (best >= 1.05) break;
      const r = gain(m, d, e, 5, false, foe, CONTRACTS[m].gain === 'group', 2, hard, base);
      best = Math.max(best, CONTRACTS[m].gain === 'hold' && r.way <= -3 ? 1.05 : r.x);
    }
    if (best < 1.05) weak.push(`${d}: x${best.toFixed(2)}`);
  }
  assert.deepEqual(weak, []);
});
