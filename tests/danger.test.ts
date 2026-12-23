// Danger, the one ladder of harder runs (src/game/danger.ts): what each step does, how steps open, and that saves of the
// two systems before it, Ascension and Pacts, lose nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
const D = await import('../src/game/danger');
const meta = await import('../src/game/meta');
const G = await import('../src/game/goals');
const { loadMeta, saveMeta } = await import('../src/game/run');
const { Game } = await import('../src/game/game');
const { dangerHTML } = await import('../src/ui/danger');
const META = 'cataclysm-foundry-meta-v1';
const wipe = () => { for (const k in store) delete store[k]; };
const run = (m: ReturnType<typeof loadMeta>, danger: number, waves: number, win = false) =>
  meta.recordRun(m, { wave: waves + 1, win, danger, master: 'engineer', keystones: 0, laws: 0, tally: { ...G.blankTally(), waves, win, danger } }, 0);
/** a save as the game wrote it before the ladder: with deeds, both systems in use */
const old = (o: { ascension?: number; asc?: number; won?: number; held?: number; pacts?: string[]; levels?: Record<string, number>; rules?: string[]; waiting?: string[]; open?: unknown }) => {
  const deeds: any = { ...G.blankDeeds(), ascension: o.won ?? 0, danger: o.held ?? 0 }; delete deeds.topWin;
  store[META] = JSON.stringify({ essence: 10, runs: 9, wins: 3, bestWave: 21, ascension: o.ascension ?? 0, asc: o.asc ?? 0, prog: { v: 1, master: 'engineer', masters: ['engineer'], pacts: o.pacts ?? [], rules: o.rules ?? [], deeds, levels: o.levels ?? {}, waiting: o.waiting ?? [], openings: o.waiting ? 1 : 0, open: o.open ?? null } });
};

test('every step adds one hardship, keeps those before it and pays more', () => {
  assert.equal(D.MAX_DANGER, 16); assert.equal(new Set(D.LADDER.map((x) => x.id)).size, 16);
  assert.deepEqual(D.hardRules([]), D.hardRules(D.hardshipsAt(0)));
  for (let n = 1; n <= 16; n++) {
    assert.deepEqual(D.hardshipsAt(n).slice(0, -1), D.hardshipsAt(n - 1));
    assert.notDeepEqual(D.hardRules(D.hardshipsAt(n)), D.hardRules(D.hardshipsAt(n - 1)), D.LADDER[n - 1].name);
    assert.ok(D.dangerEssence(n) > D.dangerEssence(n - 1));
  }
  assert.ok(D.LADDER.every((x, i) => !i || !(x.does.hp && D.LADDER[i - 1].does.hp)), 'never more health twice in a row');
  assert.ok(D.LADDER.every((x) => (x.does.hp ?? 1) <= 1.3 && (x.does.count ?? 1) <= 1.3), 'no step is a cliff');
  const g = new Game(); g.newRun(5); assert.deepEqual([g.run.danger, g.run.hard, g.world.diff.speed, g.world.diff.leak, g.world.diff.adapt], [0, [], 1, 1, 1], 'Danger 0 is the normal game');
  // the two rules that work through the Game itself: prices of levels, and no lives back
  g.world.gold = 9999; const at = { level: 3 } as any, cost = g.levelCost(at); g.run.hard = ['dear']; assert.ok(Math.abs(g.levelCost(at) / cost - 1.2) < 0.02);
  const after = (hard: string[]) => { g.newRun(5, { hard }); g.startWave(); const pay = g.world.waveGoldMul; g.world.lives = 50; (g as any).finishWave(true); return [g.world.lives, pay]; };
  const [mended, pay] = after([]), [open] = after(['wound']), [, less] = after(['miser']); assert.deepEqual([mended, open], [52, 50]); assert.ok(Math.abs(less / pay - 0.8) < 1e-6);
  g.newRun(5, { danger: 99 }); assert.equal(g.run.danger, 16);
  g.newRun(5, { danger: 3, daily: '2026-01-01' }); assert.equal(meta.dangerPick(g.meta), 0);
});

test('a run begun on the ladder before the harder horde keeps its own numbers', () => {
  const r = D.hardRules(['thick', 'swell', 'iron', 'anger', 'stone', 'march2', 'end']);
  assert.ok(Math.abs(r.hp - 1.2 * 1.25 ** 4) < 1e-9 && Math.abs(r.count - 1.25 ** 2) < 1e-9);
  const now = D.hardRules(D.hardshipsAt(16)); assert.ok(Math.abs(now.hp - 1.15 ** 5) < 1e-9 && Math.abs(now.count - 1.15 ** 2) < 1e-9);
});

test('steps open one a run, by holding the first act at the highest one, won or lost', () => {
  wipe(); const m = loadMeta(), p = meta.prog(m);
  assert.equal(meta.dangerOpen(m), 0); assert.equal(dangerHTML(m), '', 'nothing to see before it is won');
  run(m, 0, 7); p.openings = 1; assert.ok(p.waiting.includes('rule:pacts') || G.LADDERS.find((g) => g.id === 'warlords')!.rewards[0].id === 'pacts');
  p.rules.push('pacts'); assert.equal(meta.dangerOpen(m), 1);
  meta.chooseDanger(m, 9); assert.equal(meta.dangerPick(m), 1, 'a closed step cannot be chosen');
  assert.equal(run(m, 1, 6).opened, 0, 'the first act was not held'); assert.equal(meta.dangerOpen(m), 1);
  assert.equal(run(m, 1, 7).opened, 2); assert.equal(run(m, 1, 21, true).opened, 0, 'below the highest step nothing opens');
  for (let n = 2; n <= 16; n++) assert.equal(run(m, n, 7).opened, n < 16 ? n + 1 : 0);
  assert.equal(meta.dangerOpen(m), 16);
  assert.equal((dangerHTML(m).match(/dg-step /g) ?? []).length, 17);
});

test('holding the first act at Danger 1 wins the Spring Plate; both goals double', () => {
  wipe(); const m = loadMeta(), hold = G.GOAL_BY_ID.danger, win = G.GOAL_BY_ID.ascension;
  assert.deepEqual(hold.marks, [1, 2, 4, 8, 16]); assert.deepEqual(win.marks, [1, 2, 4, 8, 16]);
  assert.equal(hold.rewards[0].id, 'delivery:spring');
  meta.prog(m).rules.push('pacts');
  run(m, 0, 21, true); assert.ok(!meta.prog(m).waiting.includes('part:delivery:spring'));
  run(m, 1, 7); assert.ok(meta.prog(m).waiting.includes('part:delivery:spring'));
  meta.prog(m).openings = 1; assert.ok(G.openGift(m, 'part:delivery:spring')); assert.ok(meta.partKnown(m, 'delivery:spring'));
});

test('an old save: each Ascension becomes its step', () => {
  assert.deepEqual([...Array(11).keys()].map(D.stepOfAscension), [0, 1, 2, 3, 4, 5, 7, 8, 11, 13, 16]);
  for (let tier = 1; tier <= 10; tier++) {
    old({ ascension: tier, asc: tier, won: tier - 1 });
    const m = loadMeta(), p = meta.prog(m);
    assert.ok(meta.dangerOpen(m) >= D.stepOfAscension(tier), `tier ${tier} stays open`);
    assert.equal(meta.dangerPick(m), D.stepOfAscension(tier), 'and chosen'); assert.equal(p.deeds.topWin, D.stepOfAscension(tier - 1));
  }
});

test('an old save: Danger from Pacts, goal levels and gifts stay', () => {
  for (const [k, was] of [1, 3, 5, 8, 11].entries()) {
    old({ rules: ['pacts', 'keepsakes'], held: was, levels: { danger: k + 1, ascension: 0, wins: 2 }, pacts: ['hide'] });
    const m = loadMeta(), p = meta.prog(m), mark = G.GOAL_BY_ID.danger.marks[k];
    assert.equal(p.deeds.danger, mark, 'mark goes to mark'); assert.equal(p.levels.danger, k + 1); assert.equal(meta.dangerOpen(m), Math.min(16, mark + 1)); assert.equal(meta.dangerPick(m), 1);
    assert.equal(meta.keepsakeSlots(m), 2); assert.ok(p.looks.includes('page:morning'), 'what the first win gives now');
    // read once: a second load changes nothing
    const now = JSON.stringify(p); saveMeta(m); assert.equal(JSON.stringify(meta.prog(loadMeta())), now);
  }
  // both systems: the better counts, and a choice of both adds up
  old({ ascension: 6, asc: 2, won: 5, held: 3, rules: ['pacts'], pacts: ['hide', 'lean'] });
  let m = loadMeta(); assert.deepEqual([meta.prog(m).deeds.danger, meta.prog(m).deeds.topWin, meta.dangerOpen(m), meta.dangerPick(m)], [6, 5, 7, 4]);
  // Ascension was open while the gift of the Pacts still waited: Danger is open, and the gift is not offered again
  old({ ascension: 1, waiting: ['rule:pacts'] });
  m = loadMeta(); assert.equal(meta.dangerOpen(m), 1); assert.deepEqual([meta.prog(m).waiting, meta.prog(m).openings], [[], 0]);
  // neither: nothing opens by itself
  old({}); m = loadMeta(); assert.equal(meta.dangerOpen(m), 0); assert.equal(meta.dangerPick(m), 0);
  // a run that was left: its first act still counts, in steps
  old({ rules: ['pacts'], open: { run: 'x', tally: { ...G.blankTally(), waves: 9, ascension: 0, danger: 5 }, booked: null, paid: [] } });
  m = loadMeta(); meta.prog(m); meta.bankAbandoned(m, 'y'); assert.equal(meta.prog(m).deeds.danger, 4);
});

/** the two systems as they were, written out again */
const was = (a: number, pacts: string[], ramp: number) => { const on = (id: string) => pacts.includes(id), l = (v: number) => 1 + (v - 1) * ramp; return {
  hp: l((a >= 1 ? 1.3 : 1) * (a >= 8 ? 1.6 : 1) * (a >= 10 ? 1.6 : 1)) * (on('hide') ? 1.2 : 1), count: l((a >= 2 ? 1.15 : 1) * (a >= 10 ? 1.4 : 1)), speed: l((a >= 5 ? 1.1 : 1) * (a >= 10 ? 1.1 : 1)) * (on('march') ? 1.1 : 1), leak: l(a >= 4 ? 1.5 : 1),
  startGold: a >= 3 ? 0.8 : 1, adapt: a >= 6 ? 2 : 1, lives: on('brittle') ? -15 : 0 /* 25 until the Heart held 70; a run under way keeps the lives it was saved with */, cards: (a >= 7 ? -1 : 0) + (on('lean') ? -1 : 0), bounty: on('tithe') ? 2 : 0, choices: on('dim') ? -1 : 0, noSmelter: on('cold'), noReroll: on('fate'), noInterest: a >= 9 }; };
test('a run begun under the old rules keeps exactly those rules', () => {
  const sets = [[], ['hide'], ['march', 'lean'], ['brittle', 'cold', 'fate'], ['hide', 'march', 'brittle', 'cold', 'fate', 'lean', 'tithe', 'dim']];
  for (let a = 0; a <= 10; a++) for (const pacts of sets) for (const ramp of [0, 0.5, 1]) {
    const now = D.hardRules(D.oldHardships(a, pacts), ramp) as Record<string, unknown>;
    for (const [k, v] of Object.entries(was(a, pacts, ramp))) assert.ok(typeof v === 'number' ? Math.abs(v - (now[k] as number)) < 1e-9 : v === now[k], `Ascension ${a}, ${pacts}, ${k}: ${v} is now ${now[k]}`);
  }
  wipe(); const g = new Game(); g.newRun(7, { layout: 0 }); g.autosave();
  const key = Object.keys(store).find((k) => store[k].includes('"towers"'))!, s = JSON.parse(store[key]);
  delete s.danger; delete s.hard; s.ascension = 3; s.pacts = ['hide', 'cold']; store[key] = JSON.stringify(s);
  const h = new Game(); assert.ok(h.loadSave());
  assert.deepEqual(h.run.hard, ['blood', 'ranks', 'coffers', 'hide', 'cold']); assert.equal(h.run.danger, 4);
  assert.equal(h.world.gold, s.gold, 'the gold is not cut a second time'); assert.equal(h.world.lives, s.lives);
  h.autosave(); const again = new Game(); assert.ok(again.loadSave()); assert.deepEqual([again.run.hard, again.run.danger], [h.run.hard, 4]);
});
