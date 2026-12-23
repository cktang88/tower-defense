// What a run counts, pays and keeps: found by playing at random and by reloading in awkward places.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
const { Game } = await import('../src/game/game');
const { prog } = await import('../src/game/meta');
const { saveMeta } = await import('../src/game/run');
const { PATHS } = await import('../src/sim/paths');
const { specsForTier } = await import('../src/sim/specs');
const { ALL_DELIVERIES } = await import('../src/sim/components');
const { LAYOUTS, canBuild, pathPoint } = await import('../src/sim/map');
type G = InstanceType<typeof Game>;

const fresh = (seed = 5) => { for (const k in store) delete store[k]; const g = new Game(); g.newRun(seed); return g; };
/** everything on the field dies, whoever is still to come never does */
const clear = (g: G) => {
  const w = g.world;
  for (let r = 0; r < 60 && w.waveActive(); r++) {
    w.spawnQueue.length = 0;
    for (let i = 0; i < w.eCount; i++) if (w.eAlive[i]) { w.eBuried[i] = 0; w.eShield[i] = 0; w.hurt(i, 1e15, 'arcane', 0, false, 9); }
    g.update(0.05);
  }
};
const at = (g: G, wave: number) => { g.run.wave = wave - 1; g.run.plan = g.planFor(wave, g.run.seed); g.world.lives = g.world.maxLives = 1e6; g.startWave(); };
const allIn = (g: G) => { while (g.world.spawnQueue.length && g.run.phase === 'wave') g.update(0.05); };

test('the last wave cannot be called away from: the siege is won when both Warlords are dead', () => {
  const g = fresh();
  at(g, 21); g.world.spawnQueue = g.world.spawnQueue.filter((o) => o.type === 7); allIn(g);
  assert.ok(g.world.aliveCount > 0);
  g.callEarly();
  assert.equal(g.run.phase, 'wave'); assert.equal(g.meta.wins, 0);
  clear(g);
  assert.equal(g.run.phase, 'victory');
  g.continueEndless(); g.startWave(); g.world.spawnQueue.length = 0;
  assert.ok(g.canCallEarly(), 'endless waves can be');
});

test('a Warlord counts as slain when it dies: not when it walks through the gate, and also when the next wave was called over it', () => {
  const g = fresh(), w = g.world;
  const bossOnly = (n: number) => { at(g, n); w.spawnQueue = w.spawnQueue.filter((o) => o.type === 7 || o.lord); allIn(g); };
  bossOnly(7);
  for (let i = 0; i < w.eCount; i++) if (w.eAlive[i]) (w as any).leak(i);
  while (g.run.phase === 'wave') g.update(0.05);
  assert.equal(g.tally().warlords, 0, 'it got through');
  g.run.phase = 'build'; g.run.draft = null;
  bossOnly(14); // act 2 ends with a juggernaut
  assert.equal(w.aliveCount, 1);
  g.callEarly();
  assert.equal(g.run.wave, 15); assert.equal(g.tally().warlords, 0, 'it still walks');
  clear(g);
  assert.equal(g.tally().warlords, 1);
  g.run.phase = 'build'; g.run.draft = null;
  bossOnly(21); clear(g);
  assert.equal(g.tally().warlords, 3);
});

/** the same run, as it comes back after closing the tab */
const reload = (): G => { const g = new Game(); assert.ok(g.loadSave()); return g; };

test('a run that is closed and continued keeps its champions, kills by kind, stored echoes and reroll price', () => {
  const g = fresh(3), w = g.world;
  at(g, 9); while (w.spawnQueue.length) g.update(0.05);
  clear(g);
  const champions = g.tally().champions, byKind = [...w.killsByType];
  assert.ok(champions > 0 && byKind.reduce((a, b) => a + b, 0) === w.stats.kills);
  g.run.phase = 'draft'; g.run.draft = [{ kind: 'gold', amount: 5 }];
  const spot = (() => { for (let x = -60; x < 60; x += 3) for (let z = -60; z < 60; z += 3) if (g.canPlace(x, z)) return [x, z]; throw new Error('no room'); })();
  w.gold = 1000;
  const prism = g.placeTower({ delivery: 'prism', element: 'fire', mods: [], when: 'none', what: 'nova' }, spot[0], spot[1])!;
  prism.charge = 7;
  const cards = (g.run.draft = [{ kind: 'gold', amount: 5 }]) && JSON.stringify(g.run.draft);
  g.reroll();
  const gold = w.gold, next = g.rerollCost(), b = reload();
  assert.equal(b.world.gold, gold, 'the reroll stays paid');
  assert.equal(b.rerollCost(), next);
  assert.equal(JSON.stringify(b.run.draft), JSON.stringify(g.run.draft)); assert.notEqual(JSON.stringify(b.run.draft), cards);
  assert.equal(b.tally().champions, champions);
  assert.deepEqual([...b.world.killsByType], byKind);
  assert.equal(b.world.towers[0].charge, 7);
  b.skipDraft();
  assert.equal(reload().run.phase, 'build', 'gold taken instead of a card stays taken');
});

test('going on after the win does not pay the same Essence again', () => {
  const g = fresh(); g.run.essence = 100;
  at(g, 21); clear(g);
  assert.equal(g.run.phase, 'victory'); const won = g.meta.essence;
  assert.ok(won >= 150);
  g.continueEndless(); g.startWave(); g.world.lives = 0; g.update(0.05);
  assert.equal(g.run.phase, 'defeat'); assert.equal(g.meta.essence, won);
});

test('the world behind the title and a run coming back use up nothing', () => {
  const g = fresh(), p = prog(g.meta);
  p.keepsakes = ['locket']; p.equipped = ['locket']; p.keystones.push('usury'); p.fresh = ['usury']; const seen = [...p.seenKeystones];
  g.newRun(9, { idle: true });
  assert.deepEqual(p.fresh, ['usury']); assert.deepEqual(p.seenKeystones, seen);
  g.newRun(9);
  assert.ok(g.run.keystoneOffer!.includes('usury')); assert.deepEqual(p.fresh, []);
});

test('the Pact of the Horde is kept: its Greed cannot be taken off after the mana is paid', () => {
  const g = fresh(); g.run.mana = 0;
  g.setGreed(2);
  g.run.phase = 'draft'; g.run.draft = [{ kind: 'event', id: 'pact' }]; g.chooseDraft(0);
  assert.equal(g.run.mana, 100); assert.equal(g.run.greed, 5);
  g.setGreed(0); assert.equal(g.run.greed, 3);
  g.autosave(); const b = reload(); b.setGreed(0); assert.equal(b.run.greed, 3);
  g.setGreed(6); assert.equal(g.run.greed, 6, 'and more on top is still a choice');
  g.startWave(); g.world.lives = 1e6; clear(g);
  g.run.phase = 'build'; g.setGreed(0); assert.equal(g.run.greed, 0);
});

test('a damaged save is refused or mended, never half loaded', (t) => {
  t.mock.method(console, 'warn', () => {});
  const RUN = 'cataclysm-foundry-run-v1', META = 'cataclysm-foundry-meta-v1';
  const g = fresh(); g.world.gold = 500; g.autosave(); const good = JSON.parse(store[RUN]);
  for (const k of ['wave', 'mana', 'essence', 'gold', 'lives', 'maxLives', 'towers', 'unlocked', 'relics', 'blueprints']) for (const v of [undefined, null]) {
    store[RUN] = JSON.stringify({ ...good, [k]: v });
    assert.equal(new Game().loadSave(), false, `${k} ${v}`);
  }
  store[RUN] = JSON.stringify({ ...good, essence: 40, danger: 2, towers: null }); // the run is over, its Essence is paid and the player is told
  const lost = new Game(), had = lost.meta.essence, said: string[] = []; lost.toast = (text) => { said.push(text); };
  assert.equal(lost.loadSave(), false); assert.equal(lost.meta.essence - had, 52); assert.equal(new Game().meta.essence - had, 52);
  lost.newRun(5); assert.deepEqual(said.filter((x) => x.includes('saved run')), ['Your saved run could not be opened. You keep its 52 Essence']);
  assert.equal(lost.loadSave(), false); assert.equal(lost.meta.essence - had, 52, 'and paid once');
  store[RUN] = JSON.stringify({ ...good, phase: 'draft', draft: null });
  assert.equal(reload().run.phase, 'build', 'no cards to choose: on with the run');
  saveMeta(g.meta); const m = JSON.parse(store[META]);
  for (const k of Object.keys(m)) { store[META] = JSON.stringify({ ...m, [k]: null }); new Game().newRun(5); }
  for (const k of Object.keys(m.prog)) { store[META] = JSON.stringify({ ...m, prog: { ...m.prog, [k]: null } }); new Game().newRun(5); }
  store[META] = JSON.stringify({ ...m, essence: null });
  assert.equal(new Game().meta.essence, 0);
});

const { spoilOf } = await import('../src/game/run');
test('a wave called away from still pays its road, its cards and its Hollow gold at the next break; only the interest is gone', () => {
  const g = fresh(3), w = g.world, toasts: string[] = []; g.toast = (t: string) => { toasts.push(t); };
  at(g, 6); w.gold = 1000; allIn(g);
  const said: number[][] = [], seen: string[] = [], gold = w.gold, bonus = g.earlyGold;
  g.callEarly(); assert.equal(g.run.wave, 7); assert.equal(w.gold, gold + bonus, 'no interest');
  allIn(g); g.callEarly(); assert.equal(g.run.wave, 8);
  clear(g);
  while (g.run.phase === 'draft') {
    seen.push(`${g.run.spoilWave}:${g.run.draft![0].kind === 'road' ? 'road' : 'cards'}`);
    // the screen says which rewards follow: exactly those that will
    said.push(g.stillOwed());
    // a reload at any of them goes on with the rest
    const h = new Game(); assert.ok(h.loadSave()); assert.deepEqual([h.run.draft, h.run.owed, h.run.spoilWave], [g.run.draft, g.run.owed, g.run.spoilWave]);
    if (g.run.draft![0].kind === 'road') g.chooseDraft(0); else g.skipDraft();
  }
  assert.deepEqual(seen, [6, 7, 8].filter((n) => spoilOf(n) !== 'keystone').map((n) => `${n}:${spoilOf(n) === 'road' ? 'road' : 'cards'}`));
  assert.deepEqual(said, seen.map((_, k) => seen.slice(k + 1).map(parseFloat)));
  assert.ok(g.run.road, 'the oath of the act was offered'); assert.deepEqual([g.run.phase, g.run.owed], ['build', []]);
});

test('closing the page after calling early loses neither the waves won nor the enemies still on the road', () => {
  const g = fresh(3), w = g.world;
  at(g, 9); allIn(g);
  const hurt = w.eAlive.findIndex((a, i) => a && !w.eBuried[i]); w.hurt(hurt, 5, 'arcane', 0, false, 0);
  g.callEarly();
  const h = new Game(); assert.ok(h.loadSave());
  assert.deepEqual([h.run.phase, h.run.wave, h.world.aliveCount, h.world.spawnQueue.length], ['wave', 10, w.aliveCount, w.spawnQueue.length]);
  const who = (q: G) => { const n = [0, 0, 0, 0]; for (let i = 0; i < q.world.eCount; i++) if (q.world.eAlive[i]) [q.world.eType[i], q.world.eAffix[i], q.world.eHp[i], q.world.eS[i]].forEach((v, k) => { n[k] += v; }); return n; };
  const same = (q: G) => who(q).forEach((v, k) => assert.ok(Math.abs(v - who(g)[k]) <= 0.01 * w.aliveCount, `${who(q)} is not ${who(g)}`));
  same(h);
  assert.ok(h.resumed, 'the battle waits for the player'); h.update(0.05); assert.ok(!h.resumed); h.newRun(3); assert.ok(!h.resumed);
  h.loadSave();
  const k = new Game(); assert.ok(k.loadSave(), 'and closing it again'); same(k);
  clear(h); assert.notEqual(h.run.phase, 'wave');
});

test('an Evolution is discovered once a tower with it has fought, not by fitting and undoing', () => {
  const g = fresh(3), steam = { delivery: 'arc', element: 'lightning', mods: [], when: 'kill', what: 'chain' } as const, had = g.meta.evolutions.length;
  g.world.gold = 5000;
  let t: ReturnType<G['placeTower']> = null; const p = g.map.paths[0].pts;
  for (let k = 40; k < 200 && !t; k += 4) for (const d of [6, 8, -6, -8]) t ??= g.canPlace(p[k * 2] + d, p[k * 2 + 1]) ? g.placeTower({ ...steam, mods: [] }, p[k * 2] + d, p[k * 2 + 1]) : null;
  assert.ok(t!.evolution, 'it has its name and its power at once');
  for (let k = 0; k < 40; k++) g.update(0.05);
  assert.equal(g.meta.evolutions.length, had);
  at(g, 3); for (let k = 0; k < 1200 && !t!.damageDealt; k++) g.update(0.05);
  for (let k = 0; k < 8; k++) g.update(0.05);
  assert.equal(g.meta.evolutions.length, had + 1);
});

test('damage counts what enemies lost, not what was left over', () => {
  const g = fresh(), w = g.world, i = w.spawn(0, 0, 0, 1, 20), hp = w.eHp[i]; w.eShield[i] = 0;
  w.hurt(i, 1e6, 'arcane', 0, false, 0);
  assert.ok(Math.abs(w.stats.damage - hp) < 1e-3 && Math.abs(w.stats.damageByElement.arcane - hp) < 1e-3, `${w.stats.damage} of ${hp}`);
});

const { GOALS, LADDERS, FEATS, blankDeeds, FEAT } = await import('../src/game/goals');
test('every total counts each run once, through reloads, an abandoned run, a win, endless play and a defeat', () => {
  let g = fresh(9); g.meta.evolutions = []; const sums = { ...blankDeeds() } as any, KEYS = ['gold', 'kills', 'fell', 'combos', 'champions', 'warlords', 'waves', 'melee'] as const, best = { damage: 0, shatters: 0 };
  const reload = () => { g.autosave(); const h = new Game(); assert.ok(h.loadSave()); g = h; };
  const stand = (q: typeof g) => { for (let x = -60; x < 60; x += 2) for (let z = -60; z < 60; z += 2) if (q.world.canPost(x, z)) { q.world.placePost(x, z, 1e6, 1); return; } };
  const wave = (n: number) => { while (g.run.phase === 'draft') { if (g.run.draft![0].kind === 'road') g.chooseDraft(0); else g.skipDraft(); } if (g.run.keystoneOffer) g.chooseKeystone(-1); at(g, n); for (let k = 0; k < 40; k++) g.update(0.05); if (!g.world.posts.length) stand(g); g.world.posts[0].soldiers[0].kills += 3; clear(g); };
  const end = () => { const t = g.tally(); for (const k of KEYS) sums[k] += t[k]; best.damage = Math.max(best.damage, t.damage); best.shatters = Math.max(best.shatters, t.shatters); };
  wave(1); reload(); wave(2); reload(); reload(); end(); // then abandoned for another run
  g.newRun(10); wave(1); reload();
  wave(21); assert.equal(g.run.phase, 'victory'); g.continueEndless(); reload(); wave(22); reload(); wave(23);
  while (g.run.phase === 'draft') g.skipDraft(); g.startWave(); g.world.lives = 0; g.update(0.05); assert.equal(g.run.phase, 'defeat'); end();
  const d = prog(g.meta).deeds as any;
  for (const k of KEYS) assert.ok(Math.abs(d[k] - sums[k]) <= 3, `${k}: ${d[k]} counted, ${sums[k]} done`);
  assert.equal(d.wins, 1); assert.ok(d.damage >= best.damage - 1 && d.damage <= best.damage + 1);
  assert.deepEqual([LADDERS.length, FEATS.length, new Set(GOALS.map((q) => q.id)).size], [18, 12, 30]);
});

test('One Trade and The Few also see the towers built while a wave runs', () => {
  const g = fresh(9), w = g.world; w.gold = 1e6;
  at(g, 14); let n = 0;
  for (let x = -70; x < 70 && n <= FEAT.few; x += 5) for (let z = -70; z < 70 && n <= FEAT.few; z += 5) if (g.canPlace(x, z)) { g.placeTower({ delivery: n ? 'bolt' : 'arc', element: 'fire', mods: [], when: 'none', what: 'nova' }, x, z); n++; }
  for (const t of [...w.towers]) g.sellTower(t.id);
  clear(g);
  assert.deepEqual([...g.run.deed.weapons].sort(), ['arc', 'bolt']); assert.ok(!g.run.deed.feats.includes('few'));
});

test('a save from when there was a golem loads and plays on, and what he slew stays counted', () => {
  const RUN = 'cataclysm-foundry-run-v1', META = 'cataclysm-foundry-meta-v1', deeds = { held: 40, thrown: 9, fell: 2, saved: 5, kills: 30 };
  const g = fresh(9), p = prog(g.meta); p.steps = ['upgrade', 'move', 'siege', 'barricade', 'militia', 'golem', 'slam'] as never; p.deeds.melee = 1700; saveMeta(g.meta);
  at(g, 3); clear(g); while (g.run.phase === 'draft') g.skipDraft();
  g.autosave();
  const s = JSON.parse(store[RUN]);
  s.world.hero = { x: 4, y: 1, z: 50, tx: 4, tz: 50, route: [4, 50], px: 4, pz: 50, chase: 7, think: 0.2, yaw: 1, hp: 300, maxHp: 420, slamCd: 0, slamAnim: 0, respawn: 3, walking: true, engaged: 2, cdShatter: 5, cdHold: 9, hold: 3, wallYaw: 0, element: 'fire', round: deeds, run: deeds };
  s.free = ['hero', 'barricade']; store[RUN] = JSON.stringify(s);
  for (const rev of [s.rev, -1]) { // as it was, and on a battlefield that was rebuilt since
    store[RUN] = JSON.stringify({ ...s, rev });
    const h = new Game(); assert.ok(h.loadSave()); assert.equal(prog(h.meta).deeds.melee, 1700); assert.ok(store[META].includes('golem'), 'an unknown step does no harm');
    assert.ok(!('hero' in h.world.snapshot())); h.startWave(); for (let k = 0; k < 200; k++) h.update(0.05); h.autosave(); assert.ok(new Game().loadSave());
  }
});

test('a run left on a battlefield that was rebuilt since goes on there: towers on good ground, and the enemies on the new roads, none at the gate', () => {
  const RUN = 'cataclysm-foundry-run-v1';
  for (let layout = 0; layout < LAYOUTS.length; layout++) if (LAYOUTS[layout].rev) {
    const g = new Game(); g.toast = () => {}; g.newRun(5, { layout, startWave: 6 }); g.world.gold = 5000; g.world.lives = g.world.maxLives = 1e5;
    while (g.run.phase === 'draft') g.skipDraft(); while (g.run.keystoneOffer) g.chooseKeystone(-1);
    for (let k = 0, n = 0; k < 900 && n < 6; k++) if (g.placeTower({ delivery: 'bolt', element: 'fire', mods: [], when: 'none', what: 'nova' }, ((k * 37) % 150) - 75, ((k * 53) % 140) - 60)) n++;
    g.placeBarricade(...((p) => [p[80], p[81]] as [number, number])(g.map.paths[0].pts));
    g.startWave(); for (let k = 0; k < 6000 && !g.canCallEarly(); k++) g.update(0.05);
    g.callEarly();
    const s = JSON.parse(store[RUN]), towers = s.towers.length; assert.ok(s.horde.length > 5);
    s.rev = -1; for (const t of s.towers) { t.x += 9; t.z -= 14; } // as if the hills and roads had been elsewhere, and one road more
    for (const e of s.horde) { if (e[1] >= 0) e[1] += 1; e[7] += 400; e[11] = 40; e[12] = 40; }
    for (const b of s.world.barricades) b.yaw += 1;
    store[RUN] = JSON.stringify(s);
    const h = new Game(); h.toast = () => {}; assert.ok(h.loadSave(), `${LAYOUTS[layout].name} opens`);
    const w = h.world, P = { x: 0, z: 0, tx: 0, tz: 0 }; assert.equal(h.run.essence, s.essence); assert.equal(w.towers.length, towers); assert.equal(w.aliveCount, s.horde.length);
    for (const t of w.towers) assert.ok(canBuild(h.map, t.x, t.z));
    for (const b of w.barricades) assert.equal(b.yaw, w.roadYaw(b.x, b.z, b.y));
    for (let i = 0; i < w.eCount; i++) if (w.eAlive[i] && w.ePath[i] >= 0) { pathPoint(h.map.paths[w.ePath[i]], w.eS[i], P); assert.ok(Math.hypot(P.x - w.eX[i], P.z - w.eZ[i]) < 1); }
    const leaked = w.stats.leaked; for (let k = 0; k < 40; k++) h.update(0.05);
    assert.equal(w.stats.leaked, leaked, 'nobody is at the gate at once');
  }
});

test('closing the page and going on changes nothing in the next waves: not whose turn it is to aim, not a tower’s health, not when the last ones start to run', () => {
  const build = () => {
    const g = fresh(5); g.world.gold = 1e5; g.world.lives = g.world.maxLives = 1e5;
    for (let k = 0, n = 0; k < 4000 && n < 5; k++) { const x = ((k * 37) % 120) - 60, z = ((k * 53) % 120) - 60; if (canBuild(g.map, x, z) && g.placeTower({ delivery: n % 2 ? 'harpoon' : 'bolt', element: 'fire', mods: [], when: 'none', what: 'nova' } as never, x, z)) n++; }
    return g;
  };
  const wave = (g: G) => { while (g.run.phase === 'draft') g.skipDraft(); g.startWave(); for (let k = 0; k < 20 * 400 && g.run.phase === 'wave'; k++) { g.update(0.05); g.world.events.length = 0; } };
  const sign = (g: G) => JSON.stringify([g.world.gold, g.world.lives, g.world.time, g.world.towers.map((t) => [t.kills, t.damageDealt])]);
  const live = build(); wave(live); while (live.run.phase === 'draft') live.skipDraft();
  for (const t of live.world.towers) live.buyLevel(t.id);
  assert.ok(live.world.towers[0].level > 1);
  live.autosave(); const back = new Game(); assert.ok(back.loadSave());
  for (const t of back.world.towers) assert.equal(t.hp, back.world.towerMaxHp(t), 'whole, as it was');
  for (let n = 0; n < 3; n++) { wave(live); wave(back); assert.equal(sign(back), sign(live), `wave ${n + 2}`); }
  const w = live.world as unknown as { host: number; aimScan: number }; w.host = 5000; w.aimScan = 77; live.world.beginWave(5, 9); assert.deepEqual([w.host, w.aimScan], [0, 0]);
});

test('a Prism takes only its own paths: a general one would be gone after closing the page', () => {
  const g = fresh(5); g.world.gold = 1e5; let t = null as ReturnType<G['placeTower']>;
  for (let k = 0; k < 4000 && !t; k++) t = g.placeTower({ delivery: 'prism', element: 'fire', mods: [], when: 'none', what: 'nova' } as never, ((k * 37) % 120) - 60, ((k * 53) % 120) - 60);
  while (t!.level < 3) g.buyLevel(t!.id);
  g.chooseSpec(t!.id, 'sharpshooter'); assert.deepEqual(t!.specs ?? [], []);
  g.chooseSpec(t!.id, 'beamsplitter'); assert.deepEqual(t!.specs, ['beamsplitter']);
});

test('a Prism is as strong after closing the page as before, also when other towers were sold before it was built', () => {
  const g = fresh(5); g.world.gold = 1e6; const made: number[] = [];
  const put = (delivery: string, mods: string[] = []) => { for (let k = 0; k < 4000; k++) { const t = g.placeTower({ delivery, element: 'fire', mods, when: 'none', what: 'nova' } as never, ((k * 37) % 120) - 60, ((k * 53) % 120) - 60); if (t) { made.push(t.id); return t; } } throw new Error('no room'); };
  put('bolt'); put('bolt'); const p = put('prism', ['overcharge']), q = put('prism'); g.sellTower(made[0]); g.sellTower(made[1]);
  while (p.level < 9) g.buyLevel(p.id);
  for (const id of ['beamsplitter', 'whitelight', 'spectrumcrown', 'choir']) g.chooseSpec(p.id, id);
  assert.ok(p.specs!.length);
  const lens = (x: G, id: number) => { const w = x.world as unknown as { lensFor(t: unknown): unknown }; return w.lensFor(x.world.towerById(id)); };
  g.autosave(); const back = new Game(); assert.ok(back.loadSave());
  for (const t of [p, q]) assert.deepEqual(lens(back, t.id), lens(g, t.id), `Prism ${t.id}`);
});

test('a familiar that outlives the wave bites the new enemies who stand where those it had bitten were counted', async () => {
  const { World } = await import('../src/sim/world'), { generateMap } = await import('../src/sim/map');
  const map = generateMap(5, 'barrows', 0), w = new World(map, 5); let put = null as ReturnType<typeof w.placeTower> | null;
  for (let k = 0; k < 4000 && !put; k++) { const x = ((k * 37) % 120) - 60, z = ((k * 53) % 120) - 60; if (canBuild(map, x, z) && Array.from({ length: map.paths[0].pts.length >> 1 }, (_, i) => Math.hypot(map.paths[0].pts[i * 2] - x, map.paths[0].pts[i * 2 + 1] - z)).some((d) => d < 9)) put = w.placeTower({ delivery: 'summon', element: 'fire', mods: [], when: 'none', what: 'nova' }, x, z); }
  const P = { x: 0, z: 0, tx: 0, tz: 0 }, p = map.paths[0]; let s = 0, best = 1e9;
  for (let q = 10; q < p.length - 40; q += 2) { pathPoint(p, q, P); const d = Math.hypot(P.x - put!.x, P.z - put!.z); if (d < best) { best = d; s = q; } }
  w.beginWave(5, 1); for (let k = 0; k < 6; k++) w.spawn(0, 0, 0, 1e6, s + k);
  const bitten = () => w.projectiles.filter((q) => q.active && q.kind === 'familiar' && q.hitN > 0 && q.hit.some((i) => i >= 0));
  for (let k = 0; k < 30 * 60 && !bitten().length; k++) w.tick(1 / 30);
  assert.ok(bitten().length, 'one has bitten');
  for (let i = 0; i < w.eCount; i++) if (w.eAlive[i]) w.hurt(i, 1e15, 'arcane', 0, false, 9);
  assert.equal(w.aliveCount, 0); w.beginWave(5, 2);
  assert.equal(bitten().length, 0, 'it remembers nobody');
});

test('what lightning has banked in a tower is still there after closing the page', () => {
  const g = fresh(5); g.world.gold = 1e5; let t = null as ReturnType<G['placeTower']>;
  for (let k = 0; k < 4000 && !t; k++) t = g.placeTower({ delivery: 'bolt', element: 'fire', mods: [], when: 'none', what: 'nova' } as never, ((k * 37) % 120) - 60, ((k * 53) % 120) - 60);
  t!.bank = 0.7; t!.joltAt = 1.5; g.autosave(); const back = new Game(); assert.ok(back.loadSave());
  assert.deepEqual([back.world.towers[0].bank, back.world.towers[0].joltAt], [0.7, 1.5]);
});

test('the dice between two waves go on where they were after closing the page', () => {
  const g = fresh(5); for (let k = 0; k < 7; k++) g.world.rnd();
  g.autosave(); const back = new Game(); assert.ok(back.loadSave());
  assert.deepEqual([back.world.rnd(), back.world.rnd()], [g.world.rnd(), g.world.rnd()]);
});

test('with the new paths, no tower begins a wave with something a save does not hold', () => {
  const was = PATHS.on; PATHS.on = true;
  try {
    for (const first of [0, 1, 2]) {
      const g = fresh(5), D = ALL_DELIVERIES; g.world.gold = 1e7; g.world.lives = g.world.maxLives = 1e6;
      for (let k = 0, n = 0; k < 4000 && n < D.length; k++) {
        const t = g.placeTower({ delivery: D[n], element: 'frost', mods: ['multishot', 'return'], when: 'hit', what: 'nova' } as never, ((k * 37) % 120) - 60, ((k * 53) % 120) - 60); if (!t) continue; n++;
        while (t.level < 9) g.buyLevel(t.id); for (const tier of [0, 1, 2]) { const can = specsForTier(tier, t.recipe.delivery, t.specs); g.chooseSpec(t.id, can[(first + n + tier) % can.length].id); }
      }
      at(g, 12); for (let s = 0; s < 45 * 20 && g.run.phase === 'wave'; s++) { g.update(0.05); g.world.events.length = 0; }
      clear(g); assert.notEqual(g.run.phase, 'wave'); const w = g.world as any;
      if (g.run.phase === 'draft') g.skipDraft(); g.autosave(); const b = new Game(); assert.ok(b.loadSave());
      if (b.run.phase === 'draft') { b.skipDraft(); g.skipDraft(); } g.startWave(); b.startWave(); assert.equal(g.run.phase, 'wave');
      const seen = /^(invested|maxHp|hp|firing|aimTarget|beamTarget|hitT|murkT|blindT|force|ringOn|evolution|wrecked|xp|kills|stats|balls|hush|resonance|specs|cores|recipe)$/; // drawn only, or held by the game layer
      const tell = (t: object) => Object.fromEntries(Object.entries(t).filter(([q, v]) => !seen.test(q) && v !== undefined && v !== 0));
      g.world.towers.forEach((t, k) => assert.deepEqual(tell(t), tell(b.world.towers[k]), `${t.recipe.delivery} ${t.specs}`));
      const v = b.world as any; for (const q of ['rocks', 'craters', 'ties', 'hauls']) assert.deepEqual(w[q], v[q], q); for (const q of ['stuck', 'winched', 'arcTrigReady']) assert.equal(w[q].size, v[q].size, q);
    }
  } finally { PATHS.on = was; }
});

test('a tower keeps no new path that would do nothing for its weapon: from an old save or by another weapon', () => {
  const was = PATHS.on; PATHS.on = false;
  const g = fresh(5); g.world.gold = 1e6; const put = (d: string) => { for (let k = 0; k < 4000; k++) { const t = g.placeTower({ delivery: d, element: 'fire', mods: [], when: 'none', what: 'nova' } as never, ((k * 37) % 120) - 60, ((k * 53) % 120) - 60); if (t) return t; } throw new Error('no room'); };
  for (const [d, ids] of [['boulder', ['sharpshooter', 'ruin']], ['nova', ['widepulse', 'resonantpulse', 'apotheosis']], ['bolt', ['sharpshooter']]] as const) { const t = put(d); t.level = 9; for (const id of ids) g.chooseSpec(t.id, id); assert.deepEqual(t.specs, ids); }
  const paid = g.world.towers.map((t) => g.invested(t)); g.autosave(); PATHS.on = true;
  try {
    const b = new Game(); assert.ok(b.loadSave()); const T = b.world.towers;
    assert.deepEqual(T.map((t) => t.specs), [['ruin'], ['widepulse', 'resonantpulse'], ['sharpshooter']]); assert.deepEqual(T.map((t) => b.invested(t)), paid); assert.equal(T[0].level, 9);
    b.chooseSpec(T[0].id, 'sharpshooter'); assert.deepEqual(T[0].specs, ['ruin']); b.chooseSpec(T[0].id, 'longchute'); T[1].level = 9; b.chooseSpec(T[1].id, 'apotheosis'); assert.deepEqual(T[1].specs, ['widepulse', 'resonantpulse'], 'nor beside a path it works against'); assert.deepEqual(T[0].specs, ['longchute', 'ruin'], 'and may choose again');
    b.world.gold = 1e6; assert.ok(b.reforge(T[2].id, { ...T[2].recipe, delivery: 'boulder' })); assert.deepEqual(T[2].specs ?? [], []);
  } finally { PATHS.on = was; }
});

test('ground that burns on after a wave does not touch the dice a save holds', () => {
  const g = fresh(5), w = g.world, S = w.surface; for (let k = 0; k < S.fuel.length; k++) S.fuel[k] = 1;
  S.ignite(S.cell(0, 0, 0), 50, 0); assert.equal(g.run.phase, 'build'); const at = w.rnd.at!(); let burnt = 0;
  for (let k = 0; k < 60; k++) { g.update(0.05); burnt = Math.max(burnt, S.kind.reduce((n: number, q: number) => n + Number(q !== 0), 0)); }
  assert.ok(burnt > 3, `the fire spreads: ${burnt}`); assert.equal(w.rnd.at!(), at);
});

test('shots a Choir has gathered are still in it after closing the page', () => {
  const g = fresh(5), w = g.world as any; g.world.gold = 1e6; const put = (d: string) => { for (let k = 0; k < 4000; k++) { const t = g.placeTower({ delivery: d, element: 'fire', mods: [], when: 'none', what: 'nova' } as never, ((k * 37) % 120) - 60, ((k * 53) % 120) - 60); if (t) return t; } throw new Error('no room'); };
  const L = put('prism'), t = put('bolt'); L.level = 9; L.specs = ['choir']; const shot = () => { const p = w.newProj(t, L.x, L.y + 3, L.z, 5, 0, 0, 0); p.route = L.id; return p; };
  shot(); const p = shot(), q = shot(); assert.equal(w.joins(p, t, L), false); assert.equal(w.joins(q, t, L), false); const sum = p.damage + q.damage; g.autosave();
  const b = new Game(); assert.ok(b.loadSave()); const c = (b.world as any).chords.get(L.id); assert.ok(c);
  assert.deepEqual([c.n, c.sum], [2, sum]); assert.ok(c.p.active && (b.world as any).projectiles.includes(c.p)); (b.world as any).time = c.until; const T = b.world.towers;
  assert.ok((b.world as any).joins(c.p, T[1], T[0])); assert.ok(c.p.damage > sum, 'and leave together');
});

test('after closing the page a clicked mine still goes off, and nobody new is taken for an enemy of the last wave', () => {
  const g = fresh(5), w = g.world as any; g.world.gold = 1e6; let t: any = null; for (let k = 0; k < 4000 && !t; k++) t = g.placeTower({ delivery: 'mine', element: 'fire', mods: [], when: 'none', what: 'nova' } as never, ((k * 37) % 120) - 60, ((k * 53) % 120) - 60);
  const mine = () => { const p = w.newProj(t, t.x, t.y, t.z, 0, 0, 0, 0); p.kind = 'mine'; p.life = 30; return p; }, a = mine(), b = mine(), c = mine();
  const i = w.spawn(0, 0), j = w.spawn(0, 0); a.target = i; a.retarget = 0.1; b.hunt = i; b.huntS = w.eSerial[i]; b.prey = w.eSerial[i]; t.prey = [w.eSerial[i], w.eSerial[j]]; c.hunt = j; c.huntS = w.eSerial[j]; w.kill(i, 'fire', 0, 0, false);
  g.autosave(); const L = new Game(); assert.ok(L.loadSave()); const v = L.world as any, [A, B, C] = v.projectiles, k = [...v.eAlive].indexOf(1); // one enemy is still there, and is gone on with
  assert.equal(v.aliveCount, 1); assert.equal(B.hunt, undefined); assert.equal(B.prey, 0); assert.deepEqual([C.hunt, C.huntS], [k, v.eSerial[k]]); assert.deepEqual(v.towers[0].prey, [v.eSerial[k]]);
  assert.ok(A.target >= 0); for (let s = 0; s < 10; s++) v.tick(1 / 40); assert.ok(!A.active, 'it went off'); assert.ok(B.active);
});

test('a black hole throws nobody back by where it had hold of whoever had their place before them', () => {
  const thrown = (left: number) => {
    const g = fresh(5), w = g.world as any; w.eGripS.fill(left); w.eGripT.fill(-9); w.eChargeBy.fill(left); w.eWallT.fill(left);
    const i = w.spawn(1, 0, 60); w.castOut(i, 1, 0, 8, 9); return [w.eVx[i], w.eVy[i], w.eVz[i], w.eChargeBy[i], w.eWallT[i]];
  };
  assert.deepEqual(thrown(0), thrown(45));
});

test('fragments that pierce a packed horde do not break into more fragments without end', () => {
  const g = fresh(5), w = g.world as any; w.gold = 1e6; let t: any = null;
  for (let k = 0; k < 4000 && !t; k++) t = g.placeTower({ delivery: 'cannon', element: 'poison', mods: ['split', 'split', 'explosive', 'pierce'], when: 'none', what: 'nova' } as never, ((k * 37) % 120) - 60, ((k * 53) % 120) - 60);
  assert.ok(t); let most = 0;
  for (let k = 0; k < 1500; k++) { const i = w.spawn(1, 0, 60 + (k % 12)); if (i < 0) break; w.eHp[i] = w.eMaxHp[i] = 1e9; }
  w.tick(1 / 40); const at = w.eAlive.indexOf(1), born = w.newProj.bind(w); let n = 0; w.newProj = (...a: unknown[]) => { n++; return born(...a); };
  for (let k = 0; k < 40; k++) { const q = born(t, w.eX[at], w.eY[at] + 1, w.eZ[at], 0, -1, 0, 0); q.kind = 'orb'; q.damage = 10; q.aoe = 4; q.split = 6; q.splitDepth = 5; q.life = 3; }
  for (let s = 0; s < 30; s++) { n = 0; w.tick(1 / 40); most = Math.max(most, n); }
  console.log('most', most); assert.ok(most < 1000, `${most} in one step`);
});

test('an endless run can be gone on with from the moment it begins', () => {
  const g = fresh(5); at(g, 21); g.world.spawnQueue.length = 1; allIn(g); clear(g); assert.equal(g.run.phase, 'victory'); assert.ok(!g.hasSave());
  g.continueEndless(); const b = new Game(); assert.ok(b.loadSave()); assert.deepEqual([b.run.wave, b.run.endless], [21, true]);
});

test('with thousands of shots in the air a ring of shards is fewer and as much harder', () => {
  const g = fresh(5), w = g.world as any; w.gold = 1e6; let t: any = null;
  for (let k = 0; k < 4000 && !t; k++) t = g.placeTower({ delivery: 'bolt', element: 'poison', mods: [], when: 'none', what: 'nova' } as never, ((k * 37) % 120) - 60, ((k * 53) % 120) - 60);
  const ring = () => { const n = w.projectiles.length; w.ringShards(0, 9, 0, 10, 8, 'fire', t.id, 1); const now = w.projectiles.slice(n); return [now.length, now.reduce((s: number, p: any) => s + p.damage, 0)]; };
  assert.deepEqual(ring(), [10, 80]); while (w.projectiles.length < 3500) w.newProj(t, 0, 9, 0, 0, 0, 0, 0); assert.deepEqual(ring(), [3, 80]);
});
