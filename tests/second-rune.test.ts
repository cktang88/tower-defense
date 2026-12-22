// Every rune card brings a second rune (CARDS.second, on trial): seeded, works on a weapon the player owns, both are won.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const store: Record<string, string> = {};
(globalThis as any).localStorage ??= { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
const { Game } = await import('../src/game/game');
const { CARDS, addSeconds, rollDraft, partKey } = await import('../src/game/run');
const { ALL_DELIVERIES } = await import('../src/sim/components');
const { INERT } = await import('../src/sim/inert');

const owned = () => { const g = new Game(); g.newRun(5); return g.run.unlocked; };

test('it is new, on no other card, does something on a weapon in hand, and the same seed gives the same one', () => {
  const have = owned(), guns = ALL_DELIVERIES.filter((d) => have.has(partKey('delivery', d))); let n = 0;
  for (let seed = 1; seed < 200; seed++) for (const wave of [1, 9, 16]) {
    const roll = () => { const c = rollDraft(seed, wave, have, [], 0, 0, 'rune'); addSeconds(c, seed, wave, 0, have, have); return c; };
    const cards = roll(), all = cards.flatMap((c) => (c.kind === 'part' ? [c.id, c.also!] : []));
    assert.deepEqual(cards, roll());
    assert.equal(new Set(all).size, all.length, `seed ${seed}, wave ${wave}: ${all}`);
    for (const c of cards) if (c.kind === 'part') {
      n++; assert.ok(c.also?.startsWith('mod:') && !have.has(c.also));
      assert.ok(guns.some((d) => !(INERT as any)[c.also!.slice(4)]?.[d]), `${c.also} does nothing here`);
    }
  }
  assert.ok(n > 800);
});

test('off, nothing changes; on, the card gives both runes', () => {
  const g = new Game(); g.newRun(5);
  const offer = () => { g.run.phase = 'draft'; g.run.spoilWave = 4; return (g as any).rollSpoils(0) as any[]; };
  assert.ok(offer().every((c) => c.also === undefined));
  CARDS.second = true;
  try {
    const cards = offer(), i = cards.findIndex((c) => c.kind === 'part'); assert.ok(i >= 0);
    g.run.draft = cards; g.chooseDraft(i);
    assert.ok(g.run.unlocked.has(cards[i].id) && g.run.unlocked.has(cards[i].also));
    assert.equal(g.fresh, cards[i].id);
  } finally { CARDS.second = false; }
});
