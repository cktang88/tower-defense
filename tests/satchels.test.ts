// A long siege on trial begins without runes and with a choice of three satchels (src/game/satchels.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
const { SATCHELS, TRIOS, OLD_START, BIG_THREE, SURE_RUNES, rollSatchels } = await import('../src/game/satchels');
const { Game } = await import('../src/game/game');
const { INERT } = await import('../src/sim/inert');
const { ALL_DELIVERIES } = await import('../src/sim/components');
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
