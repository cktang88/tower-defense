// Choosing a rune is never paying for it: one button pays, a second click lets go, a tower click only opens the panel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ load: (url, ctx, next) => (url.endsWith('.css') ? { format: 'module', source: '', shortCircuit: true } : next(url, ctx)) });
const store: Record<string, string> = {};
(globalThis as any).localStorage ??= { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
const { Game } = await import('../src/game/game');
const R = await import('../src/ui/runes');
const F = await import('../src/ui/forge');

function withTower(mods: string[]) {
  const g = new Game(); g.newRun(11); g.world.gold = 2000; R.runeState.slot = R.runeState.pick = null; R.runeState.offer = null; g.fresh = null;
  for (const m of ['split', 'chain', 'rapid', 'pierce']) g.run.unlocked.add(`mod:${m}`);
  const r = { delivery: 'bolt', element: 'fire', mods, when: 'none', what: 'nova' } as any;
  for (let x = -40; x < 40; x += 3) for (let z = -40; z < 40; z += 3) if (g.canPlace(x, z)) { const t = g.placeTower(r, x, z); if (t) { g.world.gold = 1000; return { g, t }; } }
  throw new Error('no ground');
}

test('a click on a rune picks it, a second lets it go; only the button pays, and its list stays open', () => {
  const { g, t } = withTower(['pierce']);
  R.runeAct(g, 'slot', 'mod:1', t.id); R.runeAct(g, 'pickrune', 'mod:chain', t.id);
  assert.equal(g.world.gold, 1000); assert.deepEqual(t.recipe.mods, ['pierce']); assert.match(R.pickerHTML(g, t)!, /data-arg="mod:1\|mod:chain" >Put in/);
  R.runeAct(g, 'pickrune', 'mod:chain', t.id); assert.match(R.pickerHTML(g, t)!, /disabled>Choose a rune/);
  R.runeAct(g, 'fitin', 'mod:1|', t.id); assert.equal(g.world.gold, 1000, 'nothing picked, nothing paid');
  R.runeAct(g, 'fitin', 'mod:1|mod:chain', t.id); assert.deepEqual(t.recipe.mods, ['pierce', 'chain']); assert.ok(g.world.gold < 1000);
  assert.equal(R.runeState.slot, 'mod:1'); assert.match(R.pickerHTML(g, t)!, /In this slot/);
  R.runeAct(g, 'pickrune', 'none', t.id); assert.equal(t.recipe.mods.length, 2, 'Take out asks first'); assert.match(R.pickerHTML(g, t)!, />Take out <span class="pk-nm">Conductor</);
});

test('a click on a tower with a won rune opens its panel with the rune picked, and pays nothing', () => {
  const { g, t } = withTower(['pierce']); g.fresh = 'mod:chain';
  R.offerFresh(g, t); R.settleSlot(true, t.id);
  assert.equal(g.world.gold, 1000); assert.deepEqual(t.recipe.mods, ['pierce']); assert.equal(R.runeState.slot, 'mod:1'); assert.equal(R.runeState.pick, 'mod:chain');
  R.settleSlot(true, null); assert.equal(R.runeState.slot, null); assert.equal(g.fresh, 'mod:chain', 'still in the hand');
});

test('a full tower asks in its panel which rune makes room, and the slot opens with the won one picked', () => {
  const { g, t } = withTower(['pierce']); while (R.slotFor(g, t, 'mod:chain')) t.recipe.mods.push('split');
  g.fresh = 'mod:chain'; assert.equal(R.swapsIn(g, t), 'mod:chain'); R.offerFresh(g, t); R.settleSlot(true, t.id);
  assert.equal(R.runeState.slot, null); assert.match(R.socketRowHTML(g, t), /Click the rune that makes room for <b>Conductor/);
  R.runeAct(g, 'slot', 'mod:0', t.id); assert.equal(R.runeState.pick, 'mod:chain'); assert.doesNotMatch(R.socketRowHTML(g, t), /makes room/); assert.equal(g.world.gold, 1000);
});

test('the Forge: a second click takes a rune out, +1 puts in another, filling the last slot does not change the step, Undo goes back', () => {
  const { g, t } = withTower([]); const f = F.openForge(g, { kind: 'tower', id: t.id }); f.walk = true; f.tab = 'mod'; f.reach = 9;
  F.forgeAct(g, f, 'pick', 'mod:chain'); assert.deepEqual(f.recipe.mods, ['chain']);
  F.forgeAct(g, f, 'pick', 'mod:chain'); assert.deepEqual(f.recipe.mods, []);
  F.forgeAct(g, f, 'forge-undo', ''); assert.deepEqual(f.recipe.mods, ['chain']);
  for (let i = 0; i < 6; i++) F.forgeAct(g, f, 'again', 'mod:chain');
  assert.equal(f.tab, 'mod'); assert.ok(f.recipe.mods.length >= 1);
});

test('the second click of a double click reaches nothing new and takes no choice back; fast clicks on one button count', async () => {
  const { strayClick } = await import('../src/ui/twice');
  assert.equal(strayClick(1, 'pick'), false); assert.equal(strayClick(2, 'pick'), true, 'the card of the next step');
  assert.equal(strayClick(1, 'draft'), false); assert.equal(strayClick(2, 'start'), true, 'the button behind the reward');
  assert.equal(strayClick(1, 'level'), false); assert.equal(strayClick(2, 'level'), false); assert.equal(strayClick(3, 'level'), false);
  assert.equal(strayClick(1, 'pickrune'), false); assert.equal(strayClick(2, 'pickrune'), true); assert.equal(strayClick(1, 'pickrune'), false, 'a second click a little later lets go');
  assert.equal(strayClick(0, 'pick'), false, 'keyboard');
});

test('taking back a rune just won puts it in the hand again; one from the satchel stays there', () => {
  const { g, t } = withTower(['pierce']);
  g.fresh = 'mod:chain'; R.runeAct(g, 'fitin', 'mod:1|mod:chain', t.id); assert.equal(g.fresh, null);
  R.runeAct(g, 'unfit', '', t.id); assert.deepEqual(t.recipe.mods, ['pierce']); assert.equal(g.fresh, 'mod:chain');
  g.fresh = null; R.runeAct(g, 'fitin', 'mod:1|mod:rapid', t.id); R.runeAct(g, 'unfit', '', t.id);
  assert.deepEqual(t.recipe.mods, ['pierce']); assert.equal(g.fresh, null);
});
