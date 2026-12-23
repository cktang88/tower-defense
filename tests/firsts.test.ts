// First meetings (src/game/firsts.ts) and the line after a lost run (src/game/nudge.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } }; // eslint-disable-line @typescript-eslint/no-explicit-any
const { Game } = await import('../src/game/game');
const { FIRSTS, firstMeeting } = await import('../src/game/firsts');
const { pageOf } = await import('../src/ui/book-pages');
const { nudge } = await import('../src/game/nudge');
const { enrol, unlockEverything } = await import('../src/game/stages');
const { ENEMY_INDEX } = await import('../src/sim/enemies');
const { speak, FOUND_MS } = await import('../src/ui/voice');
import type { ElementId } from '../src/sim/components';
import type { TowerRow } from '../src/game/towerstats';
const plain = (h: string) => h.replace(/<[^>]+>/g, '');
const siege = () => { for (const k in store) delete store[k]; const g = new Game(); enrol(g.meta, false); g.newRun(3, { layout: 0 }); g.placeTower(g.run.blueprints[0], -14, -36) ?? g.placeTower(g.run.blueprints[0], 8, -36); g.world.towers.length || assert.fail('no tower'); g.startWave(); return g; };

test('every line is short', () => { for (const f of FIRSTS) assert.ok(plain(f.text).split(/\s+/).length <= 14, f.id); for (const f of FIRSTS) assert.ok(pageOf(f.page), f.page); assert.equal(new Set(FIRSTS.map((f) => f.id)).size, FIRSTS.length); });
test('a shaman on the road is met once in a lifetime, one line a wave, and only by someone who is learning', () => {
  const g = siege(), w = g.world, at = (k: 'shaman' | 'ogre') => w.spawn(ENEMY_INDEX[k], 0, 0, 1, 40);
  assert.equal(firstMeeting(g), null, 'nothing new yet');
  at('shaman'); at('ogre'); g.runSteps(1, 1 / 60);
  const meet = () => (g as unknown as { meet(): void }).meet();
  meet(); assert.match(g.first!.text, /shaman/);
  const say = (now: number) => speak(g, now, { reading: false, busy: false, refusal: '', card: '', tip: '', plaque: () => '' });
  g.notifier.visible = []; g.notifier.queue = []; g.found = null;
  assert.match(say(1000)!.html, /shaman/); assert.doesNotMatch(say(1000 + FOUND_MS + 1)?.html ?? '', /shaman/);
  g.first = null; meet(); assert.equal(g.first, null, 'one a wave'); g.run.wave++; meet(); assert.match(g.first!.text, /Armour/);
  g.first = null; g.run.wave++; meet(); assert.equal(g.first, null, 'and never again');
  const old = siege(); unlockEverything(old.meta); old.world.spawn(ENEMY_INDEX.shaman, 0, 0, 1, 40); assert.equal(firstMeeting(old), null);
});
test('what is newer than most players is told to old hands too, once; what never had its turn may come again', () => {
  for (const k in store) delete store[k];
  const g = new Game(); unlockEverything(g.meta); g.meta.runs = 9; g.newRun(3, { layout: 1 });
  const meet = () => (g as unknown as { meet(): void }).meet(), w = g.world;
  assert.ok(w.gate >= 0); meet(); assert.match(g.first!.text, /change over/, 'before the first tower');
  g.run.phase = 'wave'; meet(); assert.equal(g.first, null, 'the gates are fixed now, and nobody has read it');
  g.run.phase = 'build'; meet(); assert.match(g.first!.text, /change over/); g.first!.at = 1; g.first = null;
  w.gold = 9999; for (let x = -40, n = 0; x < 40 && !n; x += 3) for (let z = -60; z < 0 && !n; z += 3) { const t = g.canPlace(x, z) ? g.placeTower({ delivery: 'spring', element: 'fire', mods: [], when: 'none', what: 'nova' }, x, z) : null; if (t) { if (w.plates.waysOf(t).length > 1) n++; else g.sellTower(t.id); } }
  g.run.wave++; meet(); assert.match(g.first!.text, /Spring Plate/); g.first = null; g.run.wave++; meet(); assert.equal(g.first, null, 'once');
  g.run.phase = 'wave'; w.stats.fellToDeath = 1; meet(); assert.match(g.first!.text, /chasm/); g.first = null; g.run.wave++;
  g.run.mana = 100; w.eShield[w.spawn(ENEMY_INDEX.boss, 0, 0, 1, 40)] = 50; meet(); assert.match(g.first!.text, /ward/);
});
test('after a lost run one line at most, about what never happened, and no recipe', () => {
  const g = siege(); g.run.wave = 6;
  const row = (delivery: string, element: ElementId, dealt: number, frozen = 0) => ({ dealt, frozen, info: { recipe: { delivery, element, mods: [], when: 'none', what: 'nova' } } }) as unknown as TowerRow;
  const lines = [nudge(g, [row('bolt', 'frost', 5, 400), row('bolt', 'fire', 9)]), nudge(g, [row('cannon', 'fire', 9), row('bolt', 'arcane', 5)]), nudge(g, [row('bolt', 'fire', 9), row('bolt', 'fire', 5)]), nudge(g, [row('bolt', 'fire', 9), row('bolt', 'arcane', 5)])];
  assert.equal(new Set(lines).size, 4);
  for (const l of lines) { assert.ok(l && l.split(/\s+/).length <= 20, l); assert.doesNotMatch(l, /\b(fire|frost|gravity|lightning|siege orb|barricade|prism|rune|shatter)\b/i); }
  g.world.led.waves.push({ wave: 1, rows: [], spent: [], foe: [], roads: [], combos: [['anvil', 40, 900, 0, 1], ['marked', 40, 900, 1, 2]] });
  assert.equal(nudge(g, [row('cannon', 'fire', 9), row('bolt', 'arcane', 5)]), '', 'who combined well hears nothing');
  g.run.wave = 2; assert.equal(nudge(g, [row('bolt', 'fire', 9), row('bolt', 'fire', 5)]), '');
});
