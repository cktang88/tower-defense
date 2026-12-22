// Absorb: the preview is the result, to the last figure; nothing happens unseen, and what is lost is said.
import { test } from 'node:test';
import assert from 'node:assert/strict';
const store: Record<string, string> = {};
(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
const { Game } = await import('../src/game/game');
const { previewAbsorb } = await import('../src/game/absorb');
const { stepBack, takePower, tidy, useOn } = await import('../src/game/hand');
const { powerState } = await import('../src/game/powers');
const { CORES, CORE_SLOTS } = await import('../src/sim/cores');
const { SPECS } = await import('../src/sim/specs');
import type { Hand } from '../src/game/hand';
import type { DeliveryId, ElementId, ModId } from '../src/sim/components';
import { mulberry32 } from '../src/sim/rng';

const make = () => { const g = new Game(); g.toast = () => {}; g.newRun(3); g.world.gold = 1e5; return g; };
const hand = (): Hand => ({ placing: null, selected: null, arming: null, grafting: null, routing: null });
const place = (g: InstanceType<typeof Game>, k: number, delivery: DeliveryId, element: ElementId, mods: ModId[] = [], when = 'none') => g.world.placeTower({ delivery, element, mods, when, what: 'nova' } as never, -20 + (k % 6) * 6, 10 + Math.floor(k / 6) * 6);
const deep = (v: unknown) => JSON.parse(JSON.stringify(v));

test('the preview is what you get: 60 pairs of random towers, with neighbours', () => {
  const rnd = mulberry32(7), of = <T,>(l: readonly T[]) => l[Math.floor(rnd() * l.length)];
  const D: DeliveryId[] = ['bolt', 'cannon', 'beam', 'arc', 'nova', 'prism', 'summon', 'mine'] as DeliveryId[], E: ElementId[] = ['fire', 'frost', 'lightning', 'gravity', 'poison', 'arcane', 'gold'];
  const M: ModId[] = ['split', 'chain', 'multishot', 'rapid', 'explosive', 'resonator', 'longshot', 'giant', 'pierce'] as ModId[], sockets = CORES.filter((c) => c.kind === 'socket');
  let lost = 0, back = 0, worse = 0;
  for (let k = 0; k < 60; k++) {
    const g = make(), w = g.world, t = Array.from({ length: 5 }, (_, i) => place(g, i, of(D), of(E), Array.from({ length: Math.floor(rnd() * 8) }, () => of(M)), rnd() < 0.3 ? 'hit' : 'none'));
    for (const q of t) { q.level = 1 + Math.floor(rnd() * 9); if (rnd() < 0.4) q.cores = Array.from({ length: 1 + Math.floor(rnd() * CORE_SLOTS) }, () => of(sockets).id); if (rnd() < 0.3) q.recipe.element2 = of(E); if (rnd() < 0.2) q.dmgMul = 1.5; if (rnd() < 0.3) q.specs = [of(SPECS).id]; }
    w.recompileAll();
    const [a, b] = t, was = deep({ a, b, towers: w.towers.map((q) => q.id), gold: w.gold, cores: g.run.cores });
    const p = previewAbsorb(g, a.id, b.id)!;
    assert.deepEqual(deep({ a, b, towers: w.towers.map((q) => q.id), gold: w.gold, cores: g.run.cores }), was, 'looking changes nothing');
    assert.equal(g.graft(a.id, b.id), true);
    assert.equal(w.towers.length, 4); assert.equal(w.gold, was.gold - p.cost);
    const now = { damage: a.stats.damage, dps: a.stats.dps * a.stats.rampMax, rate: a.stats.rate, range: w.effectiveRange(a), level: a.level };
    for (const f of Object.keys(now) as (keyof typeof now)[]) assert.ok(Math.abs(now[f] - p.after[f]) <= 1e-9 * Math.max(1, Math.abs(now[f])), `${f} in pair ${k}: promised ${p.after[f]}, got ${now[f]}`);
    assert.deepEqual(a.recipe, p.merge.recipe); assert.deepEqual(a.cores ?? [], p.merge.cores);
    // no Keystone disappears
    assert.equal((was.a.cores?.length ?? 0) + (was.b.cores?.length ?? 0), (a.cores?.length ?? 0) + Object.values(g.run.cores).reduce((x, y) => x + y, 0));
    // and no rune or element without a word
    for (const e of [was.a.recipe.element2, was.b.recipe.element, was.b.recipe.element2]) if (e && ![a.recipe.element, a.recipe.element2].includes(e)) assert.ok(p.losses.some((l) => /element is lost/.test(l)), 'the lost element is named');
    assert.equal(p.losses.some((l) => l.startsWith('No room')), was.a.recipe.mods.length + was.b.recipe.mods.length > a.recipe.mods.length);
    lost += p.merge.lost.length; back += p.merge.back.length; if (p.after.dps < p.before.dps * 0.99) worse++;
  }
  assert.ok(lost > 5 && back > 5 && worse > 1, `the pairs cover the bad cases: ${lost} runes lost, ${back} Keystones back, ${worse} worse`);
});

test('two clicks, one step back, and never without the preview', () => {
  const g = make(), h = hand();
  const a = place(g, 0, 'bolt', 'fire');
  assert.equal(powerState(g, 'absorb').kind, 'blocked'); assert.equal(takePower(g, h, 'absorb').did, 'refused');
  const b = place(g, 1, 'arc', 'lightning');
  assert.equal(takePower(g, h, 'absorb').did, 'took'); assert.equal(h.arming, 'absorb');
  assert.equal(useOn(g, h, null)!.did, 'refused');
  useOn(g, h, a.id); assert.deepEqual([h.grafting, h.arming], [a.id, null]);
  assert.equal(useOn(g, h, a.id)!.did, 'refused');
  const gold = g.world.gold;
  assert.equal(useOn(g, h, b.id)!.did, 'refused', 'not seen yet'); assert.equal(g.world.gold, gold); assert.equal(g.world.towers.length, 2); assert.equal(h.grafting, a.id);
  stepBack(h); assert.deepEqual([h.grafting, h.arming], [null, 'absorb']); stepBack(h); assert.equal(h.arming, null);
  h.selected = b.id; takePower(g, h, 'absorb'); assert.equal(h.grafting, b.id, 'the selected tower is the one that stays');
  takePower(g, h, 'absorb'); assert.equal(h.grafting, null, 'the same key puts it down');
  h.selected = b.id; takePower(g, h, 'absorb'); h.seen = a.id;
  assert.equal(useOn(g, h, a.id)!.did, 'absorbed'); assert.equal(g.world.gold, gold - 120); assert.deepEqual(g.world.towers.map((t) => t.id), [b.id]); assert.equal(h.selected, b.id); assert.equal(h.grafting, null);
  assert.equal(b.recipe.element2, 'fire');
});

test('the purse running dry, or a law, ends it with a reason', () => {
  const g = make(), h = hand(), a = place(g, 0, 'bolt', 'fire'); place(g, 1, 'arc', 'lightning');
  h.selected = a.id; takePower(g, h, 'absorb'); g.world.gold = 10;
  assert.equal(tidy(g, h, false)!.why, '110 more gold needed'); assert.equal(h.grafting, null);
  g.world.gold = 1000; g.run.banned.push('act:graft'); assert.match(powerState(g, 'absorb').why, /Purist/);
});
