// The end of a run says one thing (src/ui/end.ts): who got through, what was won, one orange button. No DOM.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ load: (url, ctx, next) => (url.endsWith('.css') ? { format: 'module', source: '', shortCircuit: true } : next(url, ctx)) });
const store: Record<string, string> = {};
(globalThis as any).localStorage ??= { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
const { Game } = await import('../src/game/game');
const { endHTML, unlockWords, whoGotThrough } = await import('../src/ui/end');
const { prog, recordRun, mapRecord, keepsakeInReach } = await import('../src/game/meta');
const { goalState, handleGoalAct } = await import('../src/ui/goals');
const { giftChoices, rewardKey } = await import('../src/game/goals');
const { ENEMY_INDEX } = await import('../src/sim/enemies');
const { LEVELS, SIEGE_AFTER, winLevel } = await import('../src/game/levels');
const { siegeOver } = await import('../src/game/stages');
const { foundryHTML, metaState } = await import('../src/ui/meta');
const text = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('enemies that reach the gate are counted by kind, and a new wave starts the count again', () => {
  const g = new Game(); g.newRun(3); g.startWave();
  const w = g.world as any; for (let t = 0; t < 20 && !w.eCount; t += 0.05) g.update(0.05);
  const lives = w.lives, i = w.eAlive.findIndex((a: number) => a); w.leak(i);
  assert.equal(whoGotThrough(g).foes.reduce((n, f) => n + f.n, 0), 1); assert.equal(whoGotThrough(g).foes[0].lives, lives - w.lives);
  w.beginWave(3, 2); assert.equal(whoGotThrough(g).foes.length, 0);
});
test('defeat: who got through, and Try again is the one orange button; the rest waits behind Details', () => {
  const g = new Game(); g.newRun(3); g.run.phase = 'defeat'; g.run.wave = 7;
  g.world.through = [{ type: ENEMY_INDEX.skeleton, path: 0, n: 3, lives: 6 }, { type: ENEMY_INDEX.goblin, path: 0, n: 14, lives: 14 }];
  const h = endHTML(g, false); assert.match(text(h), /14 Gutter Goblins 14 lives lost.*3 Bone Legionaries 6 lives lost/);
  for (const d of [false, true]) assert.deepEqual([...endHTML(g, d).matchAll(/btn primary" data-act="(\w+)"/g)].map((m) => m[1]), ['retry']);
  assert.doesNotMatch(text(h), /Biggest hit|Seed/); assert.match(text(endHTML(g, true)), /Seed 3/);
});
test('victory leads on: the next Danger when one is open, else a new run', () => {
  const g = new Game(); g.newRun(3); g.run.phase = 'victory'; prog(g.meta).rules.push('pacts');
  assert.match(endHTML(g, false), /btn primary" data-act="nextdanger">Next: Danger 1</);
  g.run.danger = 1; assert.match(endHTML(g, false), /btn primary" data-act="newrun"/);
});
test('what was won is counted in words', () => {
  assert.equal(unlockWords([{ kind: 'part', id: 'a' }, { kind: 'part', id: 'b' }, { kind: 'master', id: 'c' }] as any), '1 Master and 2 runes');
});

/** a lost run that reached `wave`, added to the lifetime of `g` */
const lose = (g: any, wave: number, won = false, danger = 0) => recordRun(g.meta, { wave, win: won, danger, master: 'engineer', keystones: 0, laws: 0, tally: { ...g.tally(won, wave - 1), waves: wave - 1, kills: wave * 400, danger, layout: '2' } } as any, 10);
test('after a first siege one thing is proposed: the next battle and the tool it gives. No gifts, no Goals, nothing locked in the Foundry', () => {
  const g = new Game(), p = prog(g.meta); p.steps = []; for (const l of LEVELS.slice(0, SIEGE_AFTER)) winLevel(g.meta, l, 12);
  g.newRun(3); g.run.phase = 'defeat'; g.run.wave = 9; g.run.recap = lose(g, 9); siegeOver(g.meta, false);
  const h = endHTML(g, false); assert.match(text(h), /Try this next: a short battle Lean Years Win it, and you have the Smelter in your next siege/);
  for (const d of [false, true]) assert.deepEqual([...endHTML(g, d).matchAll(/btn primary" data-act="([\w-]+)"/g)].map((m) => m[1]), ['level-go']);
  assert.doesNotMatch(h, /data-act="gift"|gm-end|data-act="newrun"/); assert.match(h, /data-act="retry"/);
  for (const t of ['masters', 'runes'] as const) { metaState.foundryTab = t; assert.doesNotMatch(foundryHTML(g), /st-locked/); }
  siegeOver(g.meta, false); assert.match(endHTML(g, false), /btn primary" data-act="retry"/); assert.match(foundryHTML(g), /st-locked/); metaState.foundryTab = 'masters';
  for (const k of Object.keys(store)) delete store[k];
});
test('the end says how the run compares with the best before it, and nothing after the first run', () => {
  const g = new Game(); g.newRun(3); g.run.phase = 'defeat'; g.run.wave = 5; g.run.recap = lose(g, 5);
  assert.doesNotMatch(text(endHTML(g, false)), /Your best(?! tower)/);
  g.run.wave = 7; g.run.recap = lose(g, 7); assert.match(text(endHTML(g, false)), /wave reached Your best yet, was 5/);
  g.run.wave = 6; g.run.recap = lose(g, 6); assert.match(text(endHTML(g, false)), /wave reached Your best: 7/);
});
test('a gift is chosen on the first page; a new Master can be taken into the next run from there', () => {
  const g = new Game(); g.newRun(3); g.run.phase = 'defeat'; g.run.wave = 7; const p = prog(g.meta);
  p.waiting = ['master:pyre', 'part:mod:vortex']; p.openings = 1; goalState.got = '';
  assert.equal([...endHTML(g, false).matchAll(/data-act="gift"/g)].length, giftChoices(p).length);
  assert.ok(handleGoalAct(g.meta, 'gift', rewardKey({ kind: 'master', id: 'pyre' })));
  assert.match(endHTML(g, false), /data-act="master" data-arg="pyre"/); assert.doesNotMatch(endHTML(g, false), /data-act="gift"/);
  p.master = 'pyre'; assert.match(text(endHTML(g, false)), /Plays your next run.*Try again .*Pyrewright/); goalState.got = '';
});
test('Essence that pays for a Keepsake says so', () => {
  const g = new Game(); g.newRun(3); g.meta.essence = 49; assert.equal(keepsakeInReach(g.meta), undefined);
  g.meta.essence = 55; assert.equal(keepsakeInReach(g.meta)?.id, 'scale');
  prog(g.meta).keepsakes.push('scale'); assert.equal(keepsakeInReach(g.meta), undefined);
});
test('each battlefield keeps its own record; an older save knows only where the first act was held', () => {
  const g = new Game(); g.newRun(3); assert.equal(mapRecord(g.meta, 2), '');
  prog(g.meta).deeds.layouts = ['2', '4']; assert.equal(mapRecord(g.meta, 4), 'First act held');
  lose(g, 9); lose(g, 6); assert.equal(mapRecord(g.meta, 2), 'Best: wave 9'); assert.equal(mapRecord(g.meta, 1), '');
  lose(g, 21, true); assert.equal(mapRecord(g.meta, 2), 'Won'); lose(g, 21, true, 3); lose(g, 21, true, 1); assert.equal(mapRecord(g.meta, 2), 'Won at Danger 3');
  const old = JSON.parse(JSON.stringify(g.meta)); delete old.prog.maps; assert.equal(mapRecord(old, 2), 'First act held');
});
test('every gift has one line of its own that fits its card', async () => {
  const { GIFT_LINE } = await import('../src/game/gifts'), { GOALS, isTool } = await import('../src/game/goals');
  for (const r of GOALS.flatMap((x) => x.rewards).filter(isTool)) { const l = GIFT_LINE[rewardKey(r)]; assert.ok(l && l.length <= 60, `${rewardKey(r)}: ${l}`); }
});
test('Try again keeps the land and brings another horde and other cards, also from a save', () => {
  const g = new Game(); g.newRun(3, { layout: 1 }); const land = JSON.stringify(g.map.paths), plan = JSON.stringify(g.run.plan);
  g.newRun(8, { layout: 1, land: 3 }); assert.equal(JSON.stringify(g.map.paths), land); assert.notEqual(JSON.stringify(g.run.plan), plan); assert.equal(g.run.seed, 8);
  g.autosave(); assert.equal(g.savedWorld()?.seed, 3); const h = new Game(); assert.ok(h.loadSave()); assert.equal(JSON.stringify(h.map.paths), land); assert.equal(h.run.seed, 8);
});
test('between waves the panel says what the last one cost and on which road; after few or none it says nothing', async () => {
  const { lostLine } = await import('../src/ui/wave');
  const g = new Game(); g.newRun(3); g.run.wave = 9; assert.equal(lostLine(g), '');
  g.world.through = [{ type: ENEMY_INDEX.goblin, path: 0, n: 2, lives: 2 }]; assert.equal(lostLine(g), '');
  g.world.through = [{ type: ENEMY_INDEX.goblin, path: 0, n: 14, lives: 14 }]; const road = whoGotThrough(g).road;
  assert.ok(road); assert.equal(text(lostLine(g)).trim(), `Wave 9 cost you 14 lives , mostly on the ${road} road .`);
  g.world.beginWave(3, 10); assert.equal(lostLine(g), '');
});

test('the first win is one moment: what it opens and one new tool; looks and tales go to the collection, marked new, and nothing is lost', async () => {
  const { goalsSeen, goalsTabHTML, goalPlaqueHTML } = await import('../src/ui/goals');
  for (const k of Object.keys(store)) delete store[k];
  const g = new Game(); g.newRun(3); g.run.phase = 'victory'; g.run.wave = 21; goalState.got = ''; goalState.fold = '';
  const tally = { ...g.tally(true, 21), waves: 21, gold: 18835, kills: 39708, damage: 39.8e6, champions: 4753, warlords: 4, keystones: 7, combos: 800, streak: 5, feats: ['few', 'crowd'] };
  const win = () => recordRun(g.meta, { wave: 21, win: true, danger: 0, master: 'engineer', keystones: 7, laws: 0, tally }, 150);
  const rc = g.run.recap = win(), p = prog(g.meta), h = endHTML(g, false), looks = rc.gains.filter((w) => ['title', 'banner', 'finish', 'page'].includes(w.reward.kind));
  assert.ok(rc.gains.length >= 9 && looks.length >= 6);
  assert.match(text(h), /for the first time.*Your win opens Danger 1/); assert.equal([...h.matchAll(/data-act="gift"/g)].length, 1);
  assert.doesNotMatch(h, /gm-aim|Your best tower/); assert.match(text(h), /more gifts? comes? in your next sieges/);
  assert.deepEqual([...p.newLooks!].sort(), looks.map((w) => rewardKey(w.reward)).sort());
  for (const w of rc.gains) assert.ok(p.looks.includes(rewardKey(w.reward)) || p.waiting.includes(rewardKey(w.reward)) || p.rules.includes(w.reward.id), rewardKey(w.reward));
  goalState.fold = 'looks'; assert.equal([...goalsTabHTML(g).matchAll(/<em>New<\/em>/g)].length >= looks.length, true); goalsSeen(g.meta); assert.equal(p.newLooks, undefined); goalState.fold = '';
  g.run.recap = win(); assert.match(endHTML(g, false), /gm-aim/); assert.doesNotMatch(text(endHTML(g, false)), /for the first time/);
  // in a battle only what brings a tool speaks up
  g.run.phase = 'wave'; g.run.news = [{ kind: 'goal', id: 'kills', level: 1 }]; assert.doesNotMatch(goalPlaqueHTML(g, 1e6), /Goal reached/);
  g.run.news = [{ kind: 'goal', id: 'waves', level: 1 }]; assert.match(goalPlaqueHTML(g, 2e6), /Goal reached/);
});
