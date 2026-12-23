// A rune reward keeps its word: at least one card on it is a rune, weapon or element the player can use at once.
import test from 'node:test';
import assert from 'node:assert/strict';
const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
const { Game } = await import('../src/game/game');
const { SATCHELS } = await import('../src/game/satchels');
const { spoilOf } = await import('../src/game/run');
const { INERT } = await import('../src/sim/inert');
const { ALL_DELIVERIES, ALL_ELEMENTS, ALL_MODS } = await import('../src/sim/components');
const RUNE_WAVES = Array.from({ length: 30 }, (_, k) => k + 1).filter((n) => spoilOf(n) === 'rune');
const usable = (g: any, c: any) => {
  if (c.kind !== 'part') return false;
  const [cat, id] = c.id.split(':'), has = (k: string) => [...g.run.unlocked].some((x: any) => x.startsWith(k) && x !== 'when:none');
  return cat === 'mod' ? ALL_DELIVERIES.some((d) => g.run.unlocked.has(`delivery:${d}`) && !INERT[id as 'split']?.[d]) : cat === 'when' ? has('what:') : cat === 'what' ? has('when:') : true;
};
const start = (seed: number, satchel: boolean) => { for (const k in store) delete store[k]; SATCHELS.on = satchel; const g = new Game() as any; g.newRun(seed, { layout: 0 }); if (satchel) g.chooseDraft(0); return g; };

for (const satchel of [false, true]) test(`150 sieges${satchel ? ' with satchels' : ''}: every rune reward and its rerolls hold a part the player can use`, () => {
  for (let seed = 1; seed <= 150; seed++) {
    const g = start(seed, satchel);
    for (const n of RUNE_WAVES) for (const again of [0, 1]) { g.run.spoilWave = n; const c = g.rollSpoils(again); assert.ok(c.some((x: any) => usable(g, x)), `seed ${seed} wave ${n}: ${JSON.stringify(c)}`); }
  }
});

test('when runes run out it is an element or a weapon, and when everything is won the reward still comes', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const g = start(seed, false); for (const m of ALL_MODS) g.run.unlocked.add(`mod:${m}`);
    g.run.spoilWave = 4; assert.ok(g.rollSpoils(0).some((x: any) => usable(g, x)), `seed ${seed}`);
    for (const e of ALL_ELEMENTS) g.run.unlocked.add(`element:${e}`); for (const d of ALL_DELIVERIES) g.run.unlocked.add(`delivery:${d}`);
    assert.ok(g.rollSpoils(0).length);
  }
});
