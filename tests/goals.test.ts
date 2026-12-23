// Goals: the tables, how a run counts, old saves, gifts. Calibration numbers: docs/goals.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; }, clear: () => { for (const k in store) delete store[k]; } };
const { loadMeta, saveMeta, partInfo } = await import('../src/game/run');
const meta = await import('../src/game/meta');
const G = await import('../src/game/goals');
const { Game } = await import('../src/game/game');
const { CORES, CORE_BY_ID } = await import('../src/sim/cores');
const wipe = () => { for (const k in store) delete store[k]; };
const run = (o: Partial<import('../src/game/goals').Tally>) => ({ ...G.blankTally(), layout: '0', ...o });
const record = (m: ReturnType<typeof loadMeta>, o: Partial<import('../src/game/goals').Tally>, more = {}) => meta.recordRun(m, { wave: 21, win: !!o.win, heat: o.danger ?? 0, master: o.master ?? 'engineer', keystones: 0, laws: 0, tally: run(o), ...more }, 0);
/** a bot's win on today's balance, and the player's own first win: 35.9k gold, 45k slain, 32.7M damage, 478 shatters */
const BOT = { win: true, waves: 21, warlords: 4, gold: 13645, kills: 32478, damage: 14.1e6, fell: 100, combos: 1955, champions: 1560, keystones: 6, streak: 7 };
const PLAYER = { ...BOT, gold: 35900, kills: 44992, damage: 32.7e6, shatters: 478 };

test('tables: marks climb, every reward exists, nothing is given twice, every sealed thing has a goal', () => {
  const seen = new Set<string>();
  for (const g of G.GOALS) {
    assert.equal(g.rewards.length, g.marks.length, g.id);
    assert.ok(g.marks.length === 5 || g.marks.length === 1, g.id);
    for (let k = 1; k < g.marks.length; k++) assert.ok(g.marks[k] > g.marks[k - 1], g.id);
    for (const [k, r] of g.rewards.entries()) {
      if (r.kind === 'essence') continue;
      const key = G.rewardKey(r);
      assert.ok(!seen.has(key), `${key} twice`); seen.add(key);
      if (G.isTool(r)) assert.ok(k < 3, `${key}: new tools sit on levels I to III`);
      if (r.kind === 'part') assert.ok(partInfo(r.id), key);
      if (r.kind === 'keystone') assert.ok(CORE_BY_ID[r.id], key);
      if (r.kind === 'master') assert.ok(meta.MASTER_BY_ID[r.id], key);
      if (r.kind === 'title') assert.ok(G.TITLES[r.id], key);
      if (r.kind === 'banner') assert.ok(G.BANNERS[r.id], key);
      if (r.kind === 'finish') assert.ok(G.FINISHES[r.id], key);
      if (r.kind === 'page') assert.ok(G.PAGES[r.id], key);
      assert.ok(meta.rewardInfo(r).name && meta.rewardInfo(r).text, key);
    }
  }
  for (const p of meta.SEALED_PARTS) assert.ok(seen.has(`part:${p}`), `${p} has no goal`);
  for (const c of CORES) if (c.sealed) assert.ok(seen.has(`keystone:${c.id}`), `${c.id} has no goal`);
  for (const x of meta.MASTERS) if (x.id !== 'engineer') assert.ok(seen.has(`master:${x.id}`), `${x.id} has no goal`);
  for (const k of ['rule:pacts', 'rule:keepsakes', 'keepsake:crucible']) assert.ok(seen.has(k), k);
  for (const t in G.TITLES) assert.ok(seen.has(`title:${t}`), `title ${t} cannot be won`);
  for (const t in G.PAGES) assert.ok(seen.has(`page:${t}`), `page ${t} cannot be won`);
  for (const t in G.BANNERS) if (t !== 'oxblood') assert.ok(seen.has(`banner:${t}`), `banner ${t} cannot be won`);
  for (const t in G.FINISHES) if (t !== 'forged') assert.ok(seen.has(`finish:${t}`), `finish ${t} cannot be won`);
});

test('a first full win: level I on about half the ladders, nothing above, one new tool to open', () => {
  for (const t of [BOT, PLAYER]) {
    wipe();
    const m = loadMeta(), rc = record(m, t), p = meta.prog(m), ladders = G.LADDERS.map((g) => p.levels[g.id] ?? 0);
    assert.ok(Math.max(...ladders) === 1, 'one level a run at most');
    const n = ladders.filter(Boolean).length;
    assert.ok(n >= 8 && n <= 12, `${n} ladders at level I`);
    assert.ok(p.waiting.length >= 1 && p.waiting.length <= 3, `tools won: ${p.waiting}`);
    assert.equal(p.openings, 1);
    assert.ok(rc.gains[0].tool, 'the best comes first');
    assert.ok(G.openGift(m, p.waiting[0]) && !G.openGift(m, p.waiting[0] ?? ''), 'one gift a run');
  }
});

test('a first loss at wave 8 opens a Master and moves other goals', () => {
  wipe();
  const m = loadMeta(), rc = record(m, { waves: 7, warlords: 1, gold: 1500, kills: 3000, damage: 4e5, champions: 60, keystones: 2, streak: 4 }), p = meta.prog(m);
  assert.deepEqual(rc.gains.map((g) => g.id).sort(), ['warlords', 'waves']);
  assert.ok(p.waiting.includes('master:pyre') && p.waiting.includes('rule:pacts'));
  assert.equal(meta.dangerOpen(m), 0); G.openGift(m, 'rule:pacts'); assert.equal(meta.dangerOpen(m), 1);
});

test('a win opens Danger at once, however many gifts wait; a loss leaves it among them', () => {
  wipe();
  const m = loadMeta(), p = meta.prog(m);
  record(m, { waves: 7, warlords: 1 }); assert.ok(p.waiting.includes('rule:pacts')); assert.equal(meta.dangerOpen(m), 0);
  const rc = record(m, BOT); assert.equal(rc.opened, 1); assert.equal(meta.dangerOpen(m), 1); assert.ok(!p.waiting.includes('rule:pacts'));
  assert.equal(record(m, BOT).opened, 0, 'said once');
});

test('level V takes many runs: ten wins like the first do not finish a counted ladder', () => {
  wipe();
  const m = loadMeta();
  for (let k = 0; k < 5; k++) record(m, BOT);
  const p = meta.prog(m);
  for (const id of ['gold', 'kills', 'champions', 'combos', 'waves', 'warlords', 'wins', 'keystones']) assert.ok(p.levels[id] >= 2 && p.levels[id] < 5, `${id} is at ${p.levels[id]} after 5 wins`);
  assert.equal(p.levels.damage, 1, 'the best single run does not add up');
});

test('an old save keeps every unlock, counts what is known, and asks for nothing twice', () => {
  wipe();
  const prog = {
    v: 1, master: 'rime', masters: ['engineer', 'pyre', 'rime', 'usurer', 'voidwright', 'tinker'], keepsakes: ['die', 'crucible'], equipped: ['die', 'crucible'], pacts: ['hide'],
    parts: ['delivery:meteor', 'element:gold', 'delivery:summon', 'mod:vortex', 'what:singularity', 'when:shatter'], keystones: ['siegelaw', 'horizon', 'gambler', 'regress', 'purist', 'usury', 'broodlaw'],
    goals: ['reach4', 'reach8', 'keystone4', 'law1', 'shatter', 'hoard', 'graves', 'reach12', 'reach15', 'heat3', 'masters3', 'victory'], lore: 3, seenKeystones: [], takenKeystones: 17, lawsSworn: 2, mastersPlayed: ['engineer', 'rime', 'pyre'],
    best: { wave: 21, shatters: 478, gold: 35900, heatWave: 9, kills: 44992, refractions: 0 }, bestiary: [], inspected: [], homelands: [], taughtRoutes: true,
  };
  store['cataclysm-foundry-meta-v1'] = JSON.stringify({ essence: 7001, runs: 6, wins: 1, bestWave: 21, totalKills: 51000, ascension: 1, evolutions: ['stormgun'], achievements: ['Mind the Gap'], prog });
  const m = loadMeta(), p = meta.prog(m);
  for (const k of prog.parts) assert.ok(meta.partKnown(m, k), k);
  for (const k of prog.keystones) assert.ok(meta.keystonePool(m).includes(k), k);
  assert.deepEqual(p.masters, prog.masters);
  assert.equal(meta.dangerOpen(m), 3); assert.equal(p.danger, 1, 'the Pact it had chosen');
  assert.equal(meta.keepsakeSlots(m), 2); assert.deepEqual(p.equipped, prog.equipped);
  assert.ok(meta.keepsakeAvailable(m, 'crucible'));
  assert.equal(p.master, 'rime'); assert.ok(m.essence >= 7001);
  assert.equal(p.deeds.kills, 51000); assert.equal(p.deeds.gold, 35900); assert.equal(p.deeds.keystones, 17); assert.equal(p.deeds.waves, 21); assert.equal(p.deeds.warlords, 4); assert.equal(p.deeds.danger, 2);
  assert.equal(p.levels.wins, 1); assert.equal(p.levels.keystones, 2); assert.equal(p.levels.kills, 1);
  for (const w of p.waiting) assert.ok(!G.owned(m, p, G.rewardOf(w)), `${w} is owned already`);
  assert.ok(p.looks.length > 0 && !p.newLooks, 'what an old save has is not called new');
  const before = JSON.stringify(p.levels), essence = m.essence;
  saveMeta(m);
  const again = loadMeta();
  assert.equal(JSON.stringify(meta.prog(again).levels), before, 'adopted once'); assert.equal(again.essence, essence);
});

test('a goal rises one level a run; what is over the mark counts next time', () => {
  wipe();
  const m = loadMeta(), p = meta.prog(m);
  record(m, { kills: 200e3, waves: 6 });
  assert.equal(p.levels.kills, 1);
  assert.ok(meta.standings(m).find((s) => s.goal.id === 'kills')!.due);
  record(m, { waves: 1 });
  assert.equal(p.levels.kills, 2);
});

test('a run in the Game: waves are kept as they are won, an abandoned run counts once, a resumed one is not doubled', () => {
  wipe();
  const g = new Game(); g.toast = () => {};
  const win = (n: number) => { while (g.run.wave < n) { if (g.run.phase === 'draft') g.skipDraft(); g.startWave(); g.world.stats.kills += 100; g.world.spawnQueue.length = 0; for (let i = 0; i < g.world.eCount; i++) g.world.eAlive[i] = 0; (g.world as any).aliveCount = 0; (g as any).finishWave(); } };
  g.newRun(5); win(2);
  const p = meta.prog(g.meta), kept = p.open!;
  assert.equal(kept.tally.waves, 2); assert.equal(p.deeds.waves, 0, 'not counted before the run is over');
  g.skipDraft(); g.autosave();
  g.newRun(9); // the title screen builds a world of its own: nothing is counted for that
  assert.equal(p.deeds.waves, 0);
  assert.ok(g.loadSave()); assert.equal(g.run.deed.id, kept.run);
  win(3); assert.equal(p.open!.tally.waves, 3); assert.equal(p.deeds.waves, 0);
  g.newRun(6); win(1); // the first run is left for good
  assert.equal(p.deeds.waves, 3); assert.equal(p.open!.tally.waves, 1);
  // the opening levels are lessons
  g.newRun(7); (g.run as any).level = { id: 1 }; const open = JSON.stringify(p.open);
  win(1); assert.equal(JSON.stringify(p.open), open);
});

test('endless play after a win adds only what is new', () => {
  const d = G.withTally(G.blankDeeds(), run(BOT)), e = G.withTally(d, run({ ...BOT, win: false, kills: 40000, waves: 25 }), run(BOT));
  assert.equal(e.wins, 1); assert.equal(e.kills, 40000); assert.equal(e.waves, 25);
});

test('an opened rune is in the next draft; the second gift comes after wave 3', () => {
  wipe();
  const g = new Game(); g.toast = () => {};
  const p = meta.prog(g.meta);
  p.waiting = ['part:delivery:meteor', 'part:mod:vortex']; p.openings = 1;
  assert.ok(G.openGift(g.meta, 'part:delivery:meteor')); assert.ok(meta.partKnown(g.meta, 'delivery:meteor'));
  g.newRun(5);
  const cards = (g as any).rollSpoils(0) as { kind: string; id?: string }[];
  assert.ok(cards.some((c) => c.id === 'delivery:meteor')); assert.deepEqual(p.fresh, []);
  g.run.wave = 2; g.startWave(); (g as any).finishWave();
  assert.ok(p.parts.includes('mod:vortex')); assert.ok(g.run.news.some((n) => n.kind === 'gift'));
});

test('goal news: each goal once a run, never the same twice', () => {
  wipe();
  const g = new Game(); g.toast = () => {}; g.newRun(5); g.startWave();
  g.world.stats.goldEarned = 50e3;
  for (let k = 0; k < 5; k++) (g as any).announceGoals();
  assert.equal(g.run.news.filter((n) => n.kind === 'goal' && n.id === 'gold').length, 1);
});

test('"Unlock everything" opens all that goals and Essence give, once, and claims no goal', async () => {
  wipe();
  const { unlockAll, everything } = await import('../src/game/stages');
  const { MAX_DANGER } = await import('../src/game/danger');
  const { ALL_PART_IDS, metaCost } = await import('../src/game/run');
  const m = loadMeta(), p = meta.prog(m); p.steps = [];
  assert.equal(meta.allRewards(m), false);
  const levels = JSON.stringify(p.levels), deeds = JSON.stringify(p.deeds);
  unlockAll(m);
  assert.ok(everything(m) && meta.allRewards(m));
  for (const g of G.GOALS) for (const r of g.rewards) if (r.kind !== 'essence') assert.ok(G.owned(m, p, r), `${r.kind}:${r.id} is still shut`);
  assert.equal(meta.knownParts(m).length, ALL_PART_IDS.length);
  assert.equal(meta.keystonePool(m).length, CORES.length);
  assert.equal(meta.dangerOpen(m), MAX_DANGER);
  assert.equal(p.masters.length, meta.MASTERS.length); assert.equal(p.keepsakes.length, meta.KEEPSAKES.length);
  assert.ok(m.essence >= ALL_PART_IDS.filter((k) => !m.unlocked.includes(k)).reduce((a, k) => a + metaCost(k), 0), 'every starting rune can be bought');
  assert.equal(JSON.stringify(p.levels), levels); assert.equal(JSON.stringify(p.deeds), deeds, 'no goal is claimed');
  // it survives the save, and a finished run finds nothing left to hand out twice
  const back = loadMeta(); assert.ok(meta.allRewards(back) && everything(back)); assert.equal(meta.dangerOpen(back), MAX_DANGER);
  record(back, BOT); assert.equal(meta.prog(back).waiting.length, 0);
});
