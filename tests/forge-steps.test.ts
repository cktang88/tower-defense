// The Forge asks one question at a time (src/ui/forge.ts). Clicks and keys only, no DOM.
import test from 'node:test';
import assert from 'node:assert/strict';
const store: Record<string, string> = {};
(globalThis as any).localStorage ??= { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
const { Game } = await import('../src/game/game');
const F = await import('../src/ui/forge');
const game = () => { const g = new Game(); g.newRun({ seed: 3 } as any); g.world.gold = 5000; return g; };
const primary = (html: string) => [...html.matchAll(/class="btn primary"[^>]*>(.*?)<\/button>/gs)].map((m) => m[1].replace(/<[^>]+>/g, '').trim());
function spot(g: InstanceType<typeof Game>): [number, number] { for (let x = -40; x < 40; x += 3) for (let z = -40; z < 40; z += 3) if (g.canPlace(x, z)) return [x, z]; throw new Error('no room'); }

test('a new tower starts at the weapon, a pick moves on by itself, and there is always one orange button', () => {
  const g = game(), f = F.openForge(g, { kind: 'blueprint', index: 0 });
  f.recipe.mods = []; f.recipe.when = 'none';
  assert.equal(f.tab, 'delivery');
  assert.match(F.forgeHTML(g, f), /How should it attack\?/); assert.deepEqual(primary(F.forgeHTML(g, f)), ['Next: Element']);
  F.forgeAct(g, f, 'pick', 'delivery:cannon'); assert.equal(f.tab, 'element'); assert.equal(f.recipe.delivery, 'cannon');
  assert.match(F.forgeHTML(g, f), /data-act="forge-save"/, 'a weapon and an element are enough to build');
  F.forgeAct(g, f, 'pick', 'element:fire'); assert.equal(f.tab, 'mod');
  assert.deepEqual(primary(F.forgeHTML(g, f)), ['Skip to Bonus']);
  F.forgeAct(g, f, 'forge-next', ''); assert.equal(f.tab, 'trigger', 'aim is not part of the walk'); assert.doesNotMatch(F.forgeHTML(g, f), /data-arg="target"/);
  assert.match(primary(F.forgeHTML(g, f))[0], /^Build it/);
  F.forgeAct(g, f, 'forge-back', ''); assert.equal(f.tab, 'mod');
});
test('nothing names or praises the tower before it has an element', () => {
  const g = game(), f = F.openForge(g, { kind: 'blueprint', index: 0 });
  assert.doesNotMatch(F.forgeHTML(g, f), /fg-title|fg-calls|forge-random/); F.forgeAct(g, f, 'pick', 'delivery:bolt');
  assert.doesNotMatch(F.forgeHTML(g, f), /fg-title/); F.forgeAct(g, f, 'pick', 'element:fire'); assert.match(F.forgeHTML(g, f), /fg-title/);
});
test('a bonus asks when first, and what only then; nothing that costs gold is called free', () => {
  const g = game(), f = F.openForge(g, { kind: 'tower', id: g.placeTower({ ...g.run.blueprints[0], mods: [], when: 'none' }, ...spot(g))!.id });
  g.run.unlocked.add('when:kill'); g.run.unlocked.add('what:nova'); f.tab = 'trigger';
  assert.doesNotMatch(F.forgeHTML(g, f), /data-arg="what:/); assert.doesNotMatch(F.forgeHTML(g, f), /\bfree\b/);
  F.forgeAct(g, f, 'pick', 'when:kill'); assert.match(F.forgeHTML(g, f), /data-arg="what:nova"/);
});
test('each step explains itself once', () => {
  const g = game(); g.meta.settings = { ...g.meta.settings, forgeSeen: '' } as any; let f = F.openForge(g, { kind: 'blueprint', index: 0 });
  assert.match(F.forgeHTML(g, f), /how many enemies it hits/); F.forgeAct(g, f, 'forge-next', '');
  f = F.openForge(g, { kind: 'blueprint', index: 0 }); assert.doesNotMatch(F.forgeHTML(g, f), /how many enemies it hits/);
});
test('jumping to a later step ends the walk; a pick then goes back to all five parts', () => {
  const g = game(), f = F.openForge(g, { kind: 'blueprint', index: 0 });
  F.forgeAct(g, f, 'forge-tab', 'trigger'); assert.equal(f.walk, false);
  F.forgeAct(g, f, 'forge-tab', 'element'); F.forgeAct(g, f, 'pick', 'element:frost'); assert.equal(f.tab, 'all');
  assert.match(F.forgeHTML(g, f), /What would you like to change\?/);
});
test('a tower that stands opens on its slots when a modifier was just won, and leaving it as it is costs nothing', () => {
  const g = game(), t = g.placeTower({ ...g.run.blueprints[0], mods: [] }, ...spot(g))!; g.unseen.add('mod:rapid'); g.run.unlocked.add('mod:rapid');
  const f = F.openForge(g, { kind: 'tower', id: t.id });
  assert.equal(f.tab, 'mod'); assert.ok(F.unchanged(g, f)); assert.deepEqual(primary(F.forgeHTML(g, f)), ['Done']);
  f.recipe.target = 'strong'; assert.ok(F.unchanged(g, f), 'aiming elsewhere is free');
  F.forgeAct(g, f, 'pick', 'mod:rapid'); assert.match(primary(F.forgeHTML(g, f))[0], /^Rebuild it/);
});
test('a Prism has three steps; the page marks what is new but never says what goes well together', () => {
  const g = game(), f = F.openForge(g, { kind: 'blueprint', index: 0 });
  assert.deepEqual(F.forgeSteps(g, { ...f.recipe, delivery: 'prism' }), ['delivery', 'element', 'mod']);
  g.unseen.clear(); assert.equal(F.suggest(g, f.recipe, 'mod').size, 0);
  g.run.unlocked.add('mod:rapid'); g.unseen.add('mod:rapid'); assert.deepEqual([...F.suggest(g, f.recipe, 'mod')], [['mod:rapid', 'New']]);
});
test('keys: numbers pick, Enter is the orange button, Backspace goes back', () => {
  assert.equal(F.forgeKey('2'), '.fg-card[data-no="2"]'); assert.match(F.forgeKey('enter')!, /primary/); assert.match(F.forgeKey('backspace')!, /forge-back/); assert.equal(F.forgeKey('g'), null);
});
