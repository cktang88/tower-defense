// The opening levels (src/game/levels.ts): each needs the tool it teaches, and none of them touches the long game.
import test from 'node:test';
import assert from 'node:assert/strict';
const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } }; // eslint-disable-line @typescript-eslint/no-explicit-any
const { Game } = await import('../src/game/game');
const { LEVELS, LEVEL_BY_ID, SIEGE_AFTER, levelOpen, levelPartsOk, levelPlan, nextLevel, winLevel } = await import('../src/game/levels');
const { STEPS, enrol, met, open, unlockEverything } = await import('../src/game/stages');
const { prog } = await import('../src/game/meta');
const { coach } = await import('../src/game/coach');
const { playLevel } = await import('../tools/balance/levelbot.mts');
const { canBuild } = await import('../src/sim/map');
const { STEP } = await import('../src/game/clock');
const { ENEMY_INDEX } = await import('../src/sim/enemies');
const { ABILITIES } = await import('../src/game/run');
const newcomer = () => { for (const k in store) delete store[k]; const g = new Game(); enrol(g.meta, false); return g; };
const hand = () => ({ placing: null, selected: null, arming: null, grafting: null, routing: null, moving: null }) as never;

test('a level is sound: its runes exist, its spots can be built on, it says something at the start and when lost', () => {
  for (const l of LEVELS) {
    const g = newcomer(); g.newRun(1, { level: l.id });
    assert.ok(levelPartsOk(l), l.id); assert.equal(g.map.paths.length, l.roads.length);
    for (const [x, z] of l.sites ?? []) { assert.ok(canBuild(g.map, x, z), `${l.id} ${x},${z}`); assert.ok(g.canPlace(x + 1.5, z), 'a click near a spot means the spot'); }
    if (l.sites) for (let x = -60; x <= 60; x += 6) for (let z = -60; z <= 60; z += 6) { // open ground away from every spot is refused
      if (!canBuild(g.map, x, z) || l.sites.some((q) => Math.hypot(q[0] - x, q[1] - z) < 14)) continue;
      assert.ok(!g.canPlace(x, z), `${l.id} ${x},${z}`);
    }
    assert.ok(coach(g, hand()), l.id); assert.ok(l.lost.length > 20);
    assert.ok(l.gives.every((id) => STEPS[id])); assert.ok(STEPS[l.gives[0]].line || l.giftLine);
    l.waves.forEach((w, k) => { const p = levelPlan(l, k + 1); assert.equal(p.total, w.foes.reduce((s, f) => s + f[1], 0)); assert.equal(p.lanes.filter((q) => q.main).length, 1); });
  }
});
test('the first click of the game counts anywhere near the glowing spot, even on the road', () => {
  const g = newcomer(); g.newRun(1, { level: 'light' });
  assert.ok(g.canPlace(2, -31)); const t = g.placeTower(g.run.blueprints[0], 2, -31)!; assert.deepEqual([t.x, t.z], [-4, -26]);
  assert.ok(!g.canPlace(-2, -28), 'only the first one');
});
test('a level never touches the saved run, the run count, Essence or Goals', () => {
  const g = newcomer(); unlockEverything(g.meta); g.newRun(3, { layout: 0 }); g.autosave();
  const saved = JSON.stringify(g.savedWorld()), before = JSON.stringify({ ...g.meta, prog: { ...prog(g.meta), campaign: 0, found: 0 } });
  g.newRun(1, { level: 'light' });
  for (const [x, z] of [[-4, -26], [0, -38]]) g.placeTower(g.run.blueprints[0], x, z);
  while (g.run.phase === 'build') { g.startWave(); for (let t = 0; t < 200 && (g.run.phase as string) === 'wave'; t += STEP) g.runSteps(1, STEP); g.autosave(); }
  assert.equal(g.run.phase, 'victory'); assert.ok(prog(g.meta).campaign!.light >= 15);
  assert.equal(JSON.stringify({ ...g.meta, prog: { ...prog(g.meta), campaign: 0, found: 0 } }), before); assert.equal(JSON.stringify(g.savedWorld()), saved);
});
test('one level opens the next, the fourth opens the Long Siege, and what they gave is there', () => {
  const g = newcomer(), m = g.meta;
  assert.ok(levelOpen(m, 0) && !levelOpen(m, 1) && !met(m, 'siege'));
  LEVELS.forEach((l, k) => { assert.equal(nextLevel(m)!.id, l.id); assert.ok(levelOpen(m, k)); assert.ok(!met(m, 'siege') || k >= SIEGE_AFTER); winLevel(m, l, 12); });
  assert.ok(met(m, 'siege'));
  g.newRun(3); assert.ok(open(g, 'frost') && open(g, 'barricade') && !open(g, 'goals'));
  assert.ok(g.run.blueprints.some((b) => b.element === 'lightning'));
});
test('in a level only its own tools exist, whatever the player has', () => {
  const g = newcomer(); unlockEverything(g.meta); g.newRun(1, { level: 'hand' });
  assert.ok(!open(g, 'barricade') && !open(g, 'smelter'));
});
test('the tool decides the level', () => {
  for (const l of LEVELS) assert.ok(playLevel(l, 1, { tool: true }).win, `${l.id} with its tool`);
  for (const l of LEVELS.slice(1, -1)) assert.ok(!playLevel(l, 1, { tool: false }).win, `${l.id} without`); // the Warlord asks for any combination instead
});
/** a level played with only these towers, or without these tools */
const told = (id: string, o: { rack?: string[]; no?: string[] }, dice = 1) => playLevel(LEVELS.find((l) => l.id === id)!, dice, { tool: true, ...o });
test('the lessons: seen where they are taught, a wrong partner does less, and neither half is enough alone', () => {
  for (const id of ['shelf', 'hand', 'tide', 'winter']) assert.ok(LEVELS.find((l) => l.id === id)!.show, id);
  assert.ok(LEVELS.slice(0, SIEGE_AFTER).filter((l) => l.show).length >= 2, 'combinations are met before the siege');
  for (const r of ['arc:lightning', 'bolt:frost']) assert.ok(!told('hand', { rack: [r] }).win, `The Old Mine with ${r} alone`);
  assert.ok(told('winter', { rack: ['cannon:lightning'] }).win); assert.ok(!told('winter', { rack: ['bolt:fire'] }).win); assert.ok(!told('winter', { rack: ['bolt:frost'] }).win);
  assert.ok(!told('fronts', { no: ['prism'] }).win, 'spearmen alone'); assert.ok(!told('fronts', { no: ['militia'] }).win, 'a Prism alone');
});
test('once done, a lesson is not told again: not later in the wave, and not on the next try', () => {
  const g = newcomer(), say = () => coach(g, hand())?.text ?? '';
  const watch = () => { const heard: string[] = []; g.placeTower(g.run.blueprints[2], 8, -36); g.world.gold = 0; g.startWave(); while (g.run.phase === 'wave') { g.runSteps(6, STEP); const t = say(); if (t && g.run.phase === 'wave' && heard[heard.length - 1] !== t) heard.push(t); } return heard; };
  g.newRun(1, { level: 'winter' }); const one = watch(); assert.equal(one.length, 2, one.join(' | ')); assert.match(one[0], /Watch/); assert.match(one[1], /breaks/); assert.ok(prog(g.meta).found.includes('shatter'));
  g.newRun(1, { level: 'winter' }); assert.deepEqual(watch(), []);
});
test('the Warlord falls to more than one combination, and lightning or frost alone does not bring him down', () => {
  // best of three battles: one shot more or less must not decide what the level teaches
  const beats = (rack: string[], no: string[]) => { let won = 0, lost = 0; for (let d = 1; won < 2 && lost < 2; d++) if (told('warlord', { rack, no }, d).win) won++; else lost++; return won > lost; };
  const alone = ['barricade'], fire = 'bolt:fire', orb = 'cannon:fire';
  assert.ok(beats([fire], []), 'a wall and fire'); assert.ok(beats([orb], []), 'a wall and blasts');
  // without a wall: the weapon for one tough enemy beside any weapon for crowds, and never by itself
  for (const crowd of [orb, fire]) assert.ok(beats([crowd, 'harpoon:fire'], alone), `Harpoon Gun and ${crowd}`);
  assert.ok(!beats(['harpoon:fire'], alone), 'Harpoon Guns alone');
  for (const el of ['lightning', 'frost']) assert.ok(!beats([`bolt:${el}`], alone), el);
});
test('the Warlord raises a ward that soaks up at most 80%; one meteor breaks it, and there is mana for that', () => {
  const g = newcomer(); unlockEverything(g.meta); g.newRun(1, { level: 'warlord' }); const w = g.world;
  g.world.gold = 1e5; g.placeTower(g.run.blueprints[0], -8, -30); g.run.wave = 2; g.run.steps.push('meteorstorm'); g.run.plan = g.planFor(3, 1); g.startWave();
  const ward = () => /soaks up/.test(coach(g, hand())?.text ?? '');
  let i = -1; for (let k = 0; k < 900 && i < 0; k++) { g.runSteps(6, STEP); for (let e = 0; e < w.eCount; e++) if (w.eAlive[e] && w.eType[e] === ENEMY_INDEX.boss) i = e; }
  assert.ok(i >= 0); assert.ok(!g.warded()); g.run.mana = 0;
  w.eHp[i] = w.eMaxHp[i] * 0.3; for (let k = 0; k < 20 && !g.warded(); k++) g.runSteps(1, STEP);
  assert.ok(w.eShield[i] > w.eMaxHp[i] * 3 && w.eShield[i] <= w.eMaxHp[i] * 4); g.runSteps(1, STEP); assert.ok(g.run.mana >= 100); assert.ok(ward());
  g.castAbility(ABILITIES.find((a) => a.id === 'meteorstorm')!, w.eX[i], w.eZ[i]);
  for (let k = 0; k < 400 && g.warded(); k++) g.runSteps(1, STEP);
  assert.ok(!g.warded(), 'broken'); assert.ok(!ward()); g.run.mana = 0; for (let k = 0; k < 10; k++) g.runSteps(1, STEP); assert.ok(g.run.mana < 100, 'given once');
});

test('advice to try both towers is for whoever has only one of them', () => {
  const g = newcomer(); unlockEverything(g.meta); g.newRun(1, { level: 'hand' });
  const r = g.run, w = g.world, both = /Try <b>both<\/b>/, sites = g.level!.sites!;
  w.gold = 5000; assert.ok(g.placeTower(r.blueprints[0], ...sites[0])); r.wave = 1; r.phase = 'build';
  assert.match(coach(g, hand())!.text, both);
  assert.ok(g.placeTower(r.blueprints[1], ...sites[1]));
  assert.doesNotMatch(coach(g, hand())?.text ?? '', both);
});

test('The Drop asks for Collapse in every wave until it is cast, and The Warlord for meteors only once he is in the picture', () => {
  const g = newcomer(); g.newRun(1, { level: 'drop' });
  const l = LEVEL_BY_ID.drop;
  g.world.gold = 1e5; for (const [x, z] of l.sites!) g.placeTower(g.run.blueprints[0], x, z);
  const say = () => coach(g, hand())?.text ?? '';
  g.run.steps.push('singularity'); g.run.phase = 'wave'; g.run.mana = 1000;
  for (const wave of [2, 3, 4]) { g.run.wave = wave; assert.match(say(), /cross the bridge/); g.run.cast = true; g.run.castIn = wave; assert.doesNotMatch(say(), /cross the bridge/); }
  const w = LEVEL_BY_ID.warlord, [x, z] = w.look!, o = newcomer(); o.newRun(1, { level: 'warlord' });
  o.world.gold = 1e5; for (const [a, b] of w.sites!) o.placeTower(o.run.blueprints[0], a, b);
  o.run.steps.push('meteorstorm'); o.run.phase = 'wave'; o.run.wave = 3; o.run.mana = 1000;
  o.world.spawn(ENEMY_INDEX.boss, 0, 0);
  const boss = o.world.eCount - 1, tells = () => coach(o, hand())?.text ?? '';
  o.world.eX[boss] = x + 80; o.world.eZ[boss] = z; assert.doesNotMatch(tells(), /Meteors hurt/);
  o.world.eX[boss] = x + 10; assert.match(tells(), /Meteors hurt/);
});
