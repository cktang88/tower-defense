// A won rune goes straight into a tower that already stands: right price, right recipe, honest comparison, undo.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const store: Record<string, string> = {};
(globalThis as any).localStorage ??= { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
(globalThis as any).localStorage.clear ??= () => { for (const k of Object.keys(store)) delete store[k]; };
const { Game } = await import('../src/game/game');
const F = await import('../src/game/fitting');
const { MODS, RUNES } = await import('../src/sim/components');
const { compileRecipe, recipeCost } = await import('../src/sim/recipe');
const { SPECS, SIGNATURE_SPECS, pendingSpecTier } = await import('../src/sim/specs');
const { CORES } = await import('../src/sim/cores');

function withTower(recipe: Record<string, unknown> = {}) {
  const g = new Game(); g.newRun(11); g.world.gold = 2000;
  const r = { delivery: 'bolt', element: 'fire', mods: ['pierce'], when: 'none', what: 'nova', ...recipe } as any;
  for (let x = -40; x < 40; x += 3) for (let z = -40; z < 40; z += 3) if (g.canPlace(x, z)) { const t = g.placeTower(r, x, z); if (t) { g.world.gold = 1000; return { g, t }; } }
  throw new Error('no ground');
}

test('win a rune, click a tower: two clicks, the shown price is taken and the recipe changes', () => {
  const { g, t } = withTower();
  g.run.unlocked.delete('mod:explosive'); g.run.phase = 'draft'; g.run.draft = [{ kind: 'part', id: 'mod:explosive' }] as any;
  g.chooseDraft(0); // click 1: the card
  assert.equal(g.fresh, 'mod:explosive', 'the game remembers what was just won, so the UI can offer to fit it');
  const [best] = F.towersFor(g, g.fresh!);
  assert.equal(best.t, t);
  const price = recipeCost({ ...t.recipe, mods: ['pierce', 'explosive'] } as any) - recipeCost(t.recipe) + 15; // the price rule lives in recipeCost alone
  assert.equal(best.fit.cost, price);
  F.applyFit(g, best.t, best.fit); // click 2: the tower
  assert.deepEqual(t.recipe.mods, ['pierce', 'explosive']);
  assert.equal(g.world.gold, 1000 - price);
});

test('the sockets: fill the empty one, swap a filled one, take one out; each at the price it showed', () => {
  const { g, t } = withTower();
  g.run.unlocked.add('mod:rapid'); g.run.unlocked.add('mod:multishot');
  const go = (f: any) => { const gold = g.world.gold; assert.ok(F.applyFit(g, t, f)); assert.equal(g.world.gold, gold - f.cost + f.back); };
  assert.equal(F.slotsOf(t), t.stats.slots);
  go(F.optionsFor(g, t, 'mod:1').find((f) => f.key === 'mod:rapid')); assert.deepEqual(t.recipe.mods, ['pierce', 'rapid']);
  go(F.fitInSlot(g, t, 'mod:0', 'mod:multishot')); assert.deepEqual(t.recipe.mods, ['multishot', 'rapid']);
  go(F.takeOut(g, t, 'mod:0')); assert.deepEqual(t.recipe.mods, ['rapid']);
});

test('options are only what you own, in a fixed order, and what cannot go in says why', () => {
  const { g, t } = withTower({ delivery: 'arc', mods: [] });
  for (const m of ['rapid', 'pierce', 'explosive', 'homing', 'giant']) g.run.unlocked.add(`mod:${m}`);
  const o = F.optionsFor(g, t, 'mod:0');
  assert.ok(o.every((f) => g.run.unlocked.has(f.key)));
  assert.ok(o.some((f) => f.why), 'something has no effect on a Tesla Coil');
  assert.ok(o.findIndex((f) => f.why) >= o.filter((f) => !f.why).length, 'those come last');
  // the order never says which is best: another tower, with other numbers, lists them the same way
  const keys = (d: string) => F.optionsFor(g, Object.assign(t, { recipe: { ...t.recipe, delivery: d } }), 'mod:0').filter((f) => !f.why).map((f) => f.key), a = keys('bolt'), b = keys('cannon');
  assert.deepEqual(a.filter((k) => b.includes(k)), b.filter((k) => a.includes(k)));
});

test('trying a rune on changes nothing, and the promised damage is what you get', () => {
  const { g, t } = withTower();
  g.run.unlocked.add('mod:rapid');
  const before = JSON.stringify([t.recipe, t.stats, g.world.gold]), f = F.fitRune(g, t, 'mod:rapid');
  assert.equal(JSON.stringify([t.recipe, t.stats, g.world.gold]), before);
  const dps = t.stats.dps; F.applyFit(g, t, f);
  assert.ok(Math.abs(t.stats.dps / dps - f.dps) < 1e-6);
});

test('a rune that makes the tower weaker is known to', () => {
  const { g, t } = withTower(); g.run.unlocked.add('mod:resonator');
  const own = F.fitRune(g, t, 'mod:resonator').dps; // under the new rules the Crystal costs its own tower nothing
  assert.ok(RUNES.resonance ? Math.abs(own - 1) < 0.01 : own < 0.99, `x${own}`);
});

test('a full tower is not marked: the player says which modifier goes', () => {
  const { g, t } = withTower({ mods: ['pierce', 'homing', 'rapid'] });
  assert.equal(t.stats.slots, compileRecipe(t.recipe, 1, g.world.bonuses).slots);
  g.run.unlocked.add('mod:multishot');
  assert.match(F.fitRune(g, t, 'mod:multishot').why, /slots are full/); assert.equal(F.towersFor(g, 'mod:multishot').length, 0);
  const f = F.optionsFor(g, t, 'mod:1').find((x) => x.key === 'mod:multishot')!; assert.equal(f.out, 'homing'); assert.ok(f.next!.damage > 0);
});

test('a swap needs only the gold it really takes', () => {
  const { g, t } = withTower({ mods: ['rapid'] }), f = F.takeOut(g, t, 'mod:0')!, due = f.cost - f.back;
  g.world.gold = Math.max(0, due); assert.ok(F.applyFit(g, t, f)); assert.equal(g.world.gold, Math.max(0, due) - due);
});

test('a bonus spell needs both halves, and says so', () => {
  const { g, t } = withTower();
  for (const k of [...g.run.unlocked]) if (k.startsWith('when:') || k.startsWith('what:')) g.run.unlocked.delete(k);
  g.run.unlocked.add('what:meteor');
  assert.match(F.fitRune(g, t, 'what:meteor').why, /Trigger/);
  g.run.unlocked.add('when:kill');
  assert.equal(F.fitRune(g, t, 'what:meteor').recipe!.when, 'kill');
});

test('undo gives everything back while the build phase lasts, not after', () => {
  const { g, t } = withTower(); g.run.unlocked.add('mod:rapid');
  const was = recipeCost(t.recipe), u = F.applyFit(g, t, F.fitRune(g, t, 'mod:rapid'))!;
  assert.ok(F.undoFit(g, u)); assert.equal(g.world.gold, 1000); assert.equal(recipeCost(t.recipe), was); assert.equal(g.invested(t), was);
  const v = F.applyFit(g, t, F.fitRune(g, t, 'mod:rapid'))!; g.startWave();
  assert.equal(F.undoFit(g, v), false);
});

test('undo in battle: ten seconds of play, whatever the speed; one per swap; a pause does not use them up', () => {
  const { g, t } = withTower(); g.run.unlocked.add('mod:rapid'); g.startWave(); g.world.gold = 1000;
  const swap = () => F.applyFit(g, t, F.fitRune(g, t, 'mod:rapid'))!, play = (s: number) => { for (let i = 0; i < s * 20; i++) g.update(0.05); };
  const was = recipeCost(t.recipe); let u = swap(); assert.ok(g.world.gold < 1000); g.speed = 3; play(9); assert.equal(g.run.phase, 'wave');
  let gold = g.world.gold; assert.ok(F.undoFit(g, u)); assert.equal(g.world.gold, gold + u.paid); assert.equal(recipeCost(t.recipe), was);
  assert.equal(F.undoFit(g, u), false, 'once'); g.world.gold = 1000;
  u = swap(); g.paused = true; play(30); assert.ok(F.undoLeft(g, u) === F.UNDO_SECONDS); g.paused = false; g.speed = 1; play(10.2); assert.equal(g.run.phase, 'wave');
  gold = g.world.gold; assert.equal(F.undoFit(g, u), false); assert.equal(g.world.gold, gold);
});

test('undo never leaves a debt, a tower worth less than was paid, or an older recipe', () => {
  const { g, t } = withTower({ mods: ['split', 'chain'] }); g.run.unlocked.add('mod:rapid');
  const u = F.applyFit(g, t, F.takeOut(g, t, 'mod:0')!)!; // gives gold back
  assert.ok(u.paid < 0);
  g.world.gold = 0; assert.equal(F.undoFit(g, u), false); assert.equal(g.world.gold, 0);
  g.world.gold = 1000;
  const v = F.applyFit(g, t, F.fitRune(g, t, 'mod:rapid'))!, before = g.invested(t), c = g.levelCost(t);
  g.buyLevel(t.id); assert.ok(F.undoFit(g, v)); assert.equal(g.invested(t), before - v.added + c, 'the level bought in between is still paid for');
  const x = F.applyFit(g, t, F.fitRune(g, t, 'mod:rapid'))!;
  g.mutate(t.id); const mods = t.recipe.mods.length;
  assert.equal(F.undoFit(g, x), false); assert.equal(t.recipe.mods.length, mods, 'the mutation is not taken with it');
});

test('Keystones take the same road: only towers they fit, never one with both sockets full', () => {
  const { g, t } = withTower(); g.run.cores = { overdrive: 3 } as any;
  assert.equal(F.towersFor(g, 'core:overdrive').length, 1);
  F.applyFit(g, t, F.fitRune(g, t, 'core:overdrive')); F.applyFit(g, t, F.fitRune(g, t, 'core:overdrive'));
  assert.equal(t.cores!.length, 2); assert.match(F.fitRune(g, t, 'core:overdrive').why, /full/);
});

test('the surcharge line follows recipeCost, whatever the rule is', () => {
  const r = { delivery: 'bolt', element: 'fire', mods: ['split', 'chain'], when: 'none', what: 'nova' } as any;
  const base = recipeCost({ ...r, mods: [] }), withOne = recipeCost({ ...r, mods: ['split', 'chain', 'pierce'] });
  const list = [...r.mods, 'pierce'].reduce((n: number, m: string) => n + MODS[m as 'pierce'].cost, 0);
  assert.ok(Math.abs(list * (1 + F.nextSurcharge(r) / 100) - (withOne - base)) <= list * 0.03 + 5);
});

test('a new weapon keeps no path and no Keystone of the old one, and Undo brings both back', () => {
  const { g, t } = withTower({ mods: [] }); g.world.gold = 5000; t.level = 6;
  const sig = SIGNATURE_SPECS.find((s) => s.delivery === 'bolt' && s.tier === 0)!, plain = SPECS.find((s) => s.tier === 1)!, only = CORES.find((c) => c.fits && c.kind === 'socket' && c.fits(t.recipe) && !c.fits({ ...t.recipe, delivery: 'arc' }))!;
  g.chooseSpec(t.id, sig.id); g.chooseSpec(t.id, plain.id); g.run.cores[only.id] = 1; g.socketCore(t.id, only.id);
  g.reforge(t.id, { ...t.recipe, delivery: 'arc' });
  assert.deepEqual([t.specs, t.cores, g.run.cores[only.id]], [[plain.id], [], 1]);
  assert.equal(pendingSpecTier(t.level, t.specs), 0, 'the lost path may be chosen again, the other stays');
  // the same through one slot: a fire Keystone leaves with the fire
  let b!: typeof t; for (let x = -40; x < 40 && !b; x += 3) for (let z = -40; z < 40 && !b; z += 3) if (g.canPlace(x, z)) b = g.placeTower({ delivery: 'bolt', element: 'fire', mods: [], when: 'none', what: 'nova' }, x, z)!;
  const fire = CORES.find((c) => c.kind === 'socket' && c.fits && c.fits(b.recipe) && !c.fits({ ...b.recipe, element: 'frost' }))!;
  g.run.cores[fire.id] = 1; g.socketCore(b.id, fire.id); g.run.unlocked.add('element:frost');
  const f = F.fitInSlot(g, b, 'element', 'element:frost'), u = F.applyFit(g, b, f)!;
  assert.deepEqual([b.cores, g.run.cores[fire.id]], [[], 1]); assert.ok(Math.abs(b.stats.damage - f.next!.damage) < 1e-9, 'the card already said so');
  assert.ok(F.undoFit(g, u)); assert.deepEqual([b.cores, g.run.cores[fire.id]], [[fire.id], 0]);
});

test('a rune that trades one strong shot for several weak ones says so: the number of shots stands beside the damage', async () => {
  await import('./css-stub.mjs'); const { changes } = await import('../src/ui/runes');
  const { g, t } = withTower(); g.run.unlocked.add('mod:multishot');
  const say = changes(g, t, F.fitRune(g, t, 'mod:multishot')); assert.match(say[0], /^Damage \d+(\.\d)? → \d+(\.\d)? ×3$/, say.join());
  assert.ok(!changes(g, t, F.fitRune(g, t, 'mod:rapid')).join().includes('×'), 'one shot needs no count');
});

test('undo of a rune leaves alone whom the tower aims at and where it sends its shots, when that was changed since', () => {
  const { g, t } = withTower(); g.run.unlocked.add('mod:rapid');
  const u = F.applyFit(g, t, F.fitRune(g, t, 'mod:rapid'))!; assert.ok(u);
  const prism = [...Array(400)].map((_, i) => [t.x + (i % 20) - 10, t.z + Math.floor(i / 20) - 10]).filter(([x, z]) => g.canPlace(x, z)).map(([x, z]) => g.placeTower({ delivery: 'prism', element: 'fire', mods: [], when: 'none', what: 'nova' } as any, x, z)).find(Boolean)!;
  g.world.gold = 1000; assert.ok(g.routeTower(t.id, prism.id)); t.targetMode = 'toughest' as any;
  assert.equal(t.link, prism.id);
  assert.ok(F.undoFit(g, u)); assert.deepEqual(t.recipe.mods, ['pierce']);
  assert.equal(t.link, prism.id); assert.equal(t.targetMode, 'toughest');
});
