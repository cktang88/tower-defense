// A long siege on trial begins without runes and with a choice of three satchels (src/game/satchels.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
const { SATCHELS, TRIOS, OLD_START, BIG_THREE, SURE_RUNES, rollSatchels, ONCE, TWO_RUNES } = await import('../src/game/satchels');
const { Game } = await import('../src/game/game');
const { INERT } = await import('../src/sim/inert');
const { ALL_DELIVERIES, ALL_MODS } = await import('../src/sim/components');
const { SEALED_PARTS } = await import('../src/game/meta');
const { enrol } = await import('../src/game/stages');
const { STARTER_PARTS } = await import('../src/game/run');
const KEY = 'cataclysm-foundry-run-v1', wipe = () => { for (const k in store) delete store[k]; };
const START = new Set(ALL_DELIVERIES.filter((d) => STARTER_PARTS.includes(`delivery:${d}`)));
const mods = (g: InstanceType<typeof Game>) => [...g.run.unlocked].filter((k) => k.startsWith('mod:')).map((k) => k.slice(4)).sort();
const begin = (seed: number, o: object = {}) => { SATCHELS.on = true; const g = new Game(); g.newRun(seed, { layout: 0, ...o }); return g; };

test('every trio works on its weapon, and none holds two of the runes that used to be on every tower', () => {
  for (const t of TRIOS) {
    assert.equal(new Set(t.mods).size, 3);
    for (const m of t.mods) assert.ok(!INERT[m]?.[t.d], `${m} does nothing on ${t.d}`);
    assert.ok(t.mods.filter((m) => BIG_THREE.includes(m)).length <= 1, t.mods.join('+'));
  }
  for (const m of ['bounce', 'return', 'catalyst'] as const) assert.ok(TRIOS.filter((t) => t.mods.includes(m)).length >= 2, m);
});

test('a satchel for the crowd holds a rune that alone makes its starting weapon a third stronger against a swarm', () => {
  const rows = JSON.parse(readFileSync(new URL('../docs/design/rune-search.json', import.meta.url), 'utf8'))['RUNES2, 7 m'] as { weapon: string; fight: string; element: string; alone: Record<string, number> }[];
  for (const t of TRIOS.filter((x) => x.crowd)) {
    assert.ok(START.has(t.d), `${t.d} is no starting weapon`);
    const alone = rows.find((r) => r.weapon === t.d && r.fight === 'swarm' && r.element === 'fire')!.alone;
    assert.ok(Math.max(...t.mods.map((m) => alone[m] ?? 0)) >= 1.33, `${t.d} ${t.mods.join('+')}`);
  }
});

test('a thousand runs: three different satchels, one of them for the crowd, and Volley in one at most', () => {
  const seen = new Set<string>(), sealed = new Set(SEALED_PARTS);
  for (const open of [false, true]) for (let seed = 1; seed <= 500; seed++) {
    const got = rollSatchels(seed, open ? new Set(ALL_DELIVERIES) : START, (m) => open || !sealed.has(`mod:${m}`));
    assert.equal(got.length, 3); assert.equal(new Set(got.map((t) => t.d)).size, 3, 'three weapons');
    assert.ok(got.some((t) => t.crowd), `seed ${seed}`);
    for (const m of BIG_THREE) assert.ok(got.filter((t) => t.mods.includes(m)).length <= 1, `${m} twice, seed ${seed}`);
    for (const a of got) for (const b of got) if (a !== b) assert.ok(a.mods.filter((m) => b.mods.includes(m)).length <= 1);
    got.forEach((t) => seen.add(t.mods.join('+')));
  }
  assert.ok(seen.size >= 30, `${seen.size} of ${TRIOS.length} turn up`);
});

test('a run begins with the choice, takes three runes and goes on; there is no way round it', () => {
  wipe(); const g = begin(5);
  assert.equal(g.run.phase, 'draft'); assert.deepEqual(g.run.draft!.map((c) => c.kind), ['satchel', 'satchel', 'satchel']); assert.deepEqual(mods(g), []);
  assert.ok(g.run.blueprints.every((b) => !b.mods.length)); assert.ok(g.run.blueprints.length >= 3);
  const gold = g.world.gold; g.skipDraft(); g.reroll(); assert.equal(g.run.phase, 'draft'); assert.equal(g.world.gold, gold);
  const want = (g.run.draft![1] as { id: string }).id.split('+').sort(); g.chooseDraft(1);
  assert.equal(g.run.phase, 'build'); assert.deepEqual(mods(g), want);
  assert.deepEqual((begin(5).run.draft), begin(5).run.draft, 'the same seed offers the same');
});

test('the choice and the run survive saving; a run from before keeps its six runes', () => {
  wipe(); let g = begin(5); const offer = g.run.draft; g.autosave(); g = new Game(); assert.ok(g.loadSave()); assert.deepEqual(g.run.draft, offer);
  g.chooseDraft(0); const has = mods(g); g = new Game(); assert.ok(g.loadSave()); assert.deepEqual([g.run.phase, mods(g), g.run.satchel], ['build', has, true]);
  SATCHELS.on = false; g = new Game(); g.newRun(5, { layout: 0 }); g.autosave(); const s = JSON.parse(store[KEY]); delete s.satchel; store[KEY] = JSON.stringify(s);
  SATCHELS.on = true; g = new Game(); assert.ok(g.loadSave());
  assert.deepEqual([g.run.phase, mods(g), g.run.satchel], ['build', [...OLD_START].sort(), false]);
});

test('the daily siege offers everyone the same, whatever they have unlocked', () => {
  wipe(); const plain = begin(77, { daily: '2026-12-23' }).run.draft;
  const g = new Game(); g.meta.unlocked.push('mod:vortex', 'mod:duplicate', 'mod:giant', 'delivery:beam'); g.newRun(77, { layout: 0, daily: '2026-12-23' });
  assert.deepEqual(g.run.draft, plain);
});

test('the first rewards always show a new rune that works on a weapon at hand', () => {
  wipe(); let later = 0; const N = 60;
  for (let seed = 1; seed <= N; seed++) {
    const g = begin(seed) as any; g.chooseDraft(0);
    const shows = () => g.rollSpoils(0).some((c: any) => c.kind === 'part' && c.id.startsWith('mod:') && !g.run.unlocked.has(c.id) && ALL_DELIVERIES.some((d) => g.run.unlocked.has(`delivery:${d}`) && !INERT[c.id.slice(4) as 'split']?.[d]));
    for (let n = 1; n <= SURE_RUNES; n++) { g.run.spoilWave = n; assert.ok(shows(), `seed ${seed} wave ${n}`); }
    g.run.spoilWave = 6; later += +shows();
  }
  assert.ok(later > 0.65 * N && later < N, `${later} of ${N}`);
});

test('a new player and a level begin as before', () => {
  wipe(); SATCHELS.on = true; const g = new Game(); enrol(g.meta, false); g.newRun(5, { layout: 0 });
  assert.deepEqual([g.run.phase, g.run.satchel], ['build', false]); SATCHELS.on = false;
});

const buy = (...m: string[]) => { wipe(); SATCHELS.on = true; const g = new Game(); g.meta.unlocked.push(...m.map((x) => `mod:${x}`)); return g; };
const offered = (g: InstanceType<typeof Game>) => g.run.draft!.map((c) => (c as { id: string }).id.split('+'));

test('bought runes are not simply there: one of them goes into the satchel, the last one taken lies ready', () => {
  const g = buy('giant', 'hex', 'spinup'); g.newRun(5, { layout: 0 });
  assert.deepEqual(mods(g), []); assert.ok(g.run.own && g.ownRunes().includes(g.run.own)); assert.equal(g.ownRunes().length, 3, 'a few bought runes can all be added');
  const other = g.ownRunes().find((m) => m !== g.run.own)!; assert.ok(other); g.pickOwn('vortex'); assert.notEqual(g.run.own, 'vortex', 'not bought'); g.pickOwn(other); assert.equal(g.run.own, other);
  const h = new Game(); h.meta.unlocked = g.meta.unlocked; assert.ok(h.loadSave()); assert.equal(h.run.own, other, 'the choice survives saving');
  const want = [...offered(g)[2], other].sort(); g.chooseDraft(2); assert.deepEqual(mods(g), want); assert.equal(g.run.own, null); assert.deepEqual(g.ownRunes(), []);
  for (let seed = 1; seed <= 20; seed++) { g.newRun(seed, { layout: 0 }); assert.equal(g.run.own, other, `seed ${seed}`); }
});

test('whatever was bought: three satchels, always one to add, never one that lies in a satchel too', () => {
  const all = ALL_MODS.filter((m) => !OLD_START.includes(m));
  for (const set of [...all.map((m) => [m]), all, all.slice(0, 5), all.slice(-4)]) {
    const g = buy(...set);
    for (let seed = 1; seed <= 4; seed++) {
      g.newRun(seed, { layout: 0 }); const lie = offered(g).flat();
      assert.equal(g.run.draft!.length, 3); if (g.run.banned.length) continue;
      assert.ok(g.run.own, `${set} seed ${seed}`); assert.ok(g.ownRunes().every((m) => !lie.includes(m)));
      assert.ok(offered(g).some((t) => TRIOS.some((x) => x.crowd && x.mods.join() === t.join())), 'one for the crowd');
    }
  }
});

test('bought runes come up in rewards more often; in the daily siege they count for nothing', () => {
  const often = (g: any) => { let n = 0; for (let seed = 1; seed <= 120; seed++) { g.newRun(seed, { layout: 0 }); g.chooseDraft(0); g.run.unlocked.delete('mod:homing'); for (const w of [1, 3, 4]) { g.run.spoilWave = w; n += +g.rollSpoils(0).some((c: any) => c.id === 'mod:homing'); } } return n; };
  const plain = often(buy()), more = often(buy('homing')); assert.ok(more > 1.7 * plain, `${more} against ${plain}`);
  const g = buy('homing', 'giant'); g.newRun(77, { layout: 0, daily: '2026-12-23' }); assert.deepEqual([g.run.own, g.ownRunes()], [null, []]);
});

test('with ONCE a tower takes each rune once: when fitting, in the Forge, by Mutation and in saved blueprints', async () => {
  const { fitInSlot, fitRune, optionsFor } = await import('../src/game/fitting'), { previewRecipe } = await import('../src/ui/forge'), { randomRecipe } = await import('../src/game/run'), { mulberry32 } = await import('../src/sim/rng'), { mergeTowers } = await import('../src/game/absorb');
  SATCHELS.on = false; const g = new Game(); g.newRun(5, { layout: 0 }); g.world.gold = 9999;
  const t = g.world.placeTower({ delivery: 'bolt', element: 'fire', mods: ['multishot', 'split'], when: 'none', what: 'nova' }, 0, 0)!;
  t.stats.slots = 4; const twice = { ...t.recipe, mods: ['multishot', 'split', 'multishot'] as any };
  try {
    ONCE.on = false;
    assert.equal(fitInSlot(g, t, 'mod:2', 'mod:multishot').why, ''); assert.equal(g.sanitize(twice).mods.length, 3);
    ONCE.on = true;
    assert.match(fitInSlot(g, t, 'mod:2', 'mod:multishot').why, /Already/); assert.match(fitInSlot(g, t, 'mod:1', 'mod:multishot').why, /Already/);
    assert.match(fitRune(g, t, 'mod:split').why, /Already/); assert.equal(fitInSlot(g, t, 'mod:0', 'mod:rapid').why, '', 'another rune may still take its place');
    assert.ok(!optionsFor(g, t, 'mod:2').some((f) => f.key === 'mod:multishot'));
    assert.equal(previewRecipe(g, { ...t.recipe, mods: ['multishot'] }, 'mod:multishot'), null);
    assert.deepEqual(g.sanitize(twice).mods, ['multishot', 'split']);
    for (let i = 0; i < 200; i++) { const m = randomRecipe(mulberry32(i), g.run.unlocked, 5).mods; assert.equal(new Set(m).size, m.length); }
    assert.deepEqual(mergeTowers(t, t).recipe.mods, ['multishot', 'split']); assert.deepEqual(mergeTowers(t, t).lost, ['multishot', 'split']);
    g.mutate(t.id); assert.equal(new Set(t.recipe.mods).size, 3);
  } finally { ONCE.on = false; SATCHELS.on = true; }
});

test('the rune cards of waves 1, 3 and 4 bring a second rune, and choosing one wins both; without satchels none does', () => {
  for (const on of [true, false]) for (let seed = 1; seed <= 20; seed++) {
    wipe(); SATCHELS.on = on; const g = new Game() as any; g.newRun(seed, { layout: 0 }); if (on) g.chooseDraft(0);
    for (let n = 1; n <= 7; n++) {
      g.run.spoilWave = n; const parts = g.rollSpoils(0).filter((c: any) => c.kind === 'part');
      if (on && TWO_RUNES.includes(n)) assert.ok(parts.length, `wave ${n} has no rune card`);
      for (const c of parts) { const two = on && TWO_RUNES.includes(n); assert.equal(!!c.also, two, `wave ${n}`); if (two) assert.ok(c.also !== c.id && !g.run.unlocked.has(c.also)); }
    }
    if (on) { g.run.spoilWave = 1; g.run.draft = g.rollSpoils(0); g.run.phase = 'draft'; const i = g.run.draft.findIndex((c: any) => c.also), c = g.run.draft[i]; g.chooseDraft(i); assert.ok(g.run.unlocked.has(c.id) && g.run.unlocked.has(c.also)); }
  }
  SATCHELS.on = true;
});
