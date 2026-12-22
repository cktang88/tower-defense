// Tower stats: the ledger's rows add up to the health the horde really lost, and each effect is credited to its tower.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateMap, canBuild } from '../src/sim/map';
import { World } from '../src/sim/world';
import { COL, dealtBy } from '../src/sim/ledger';
import { ENEMY_INDEX } from '../src/sim/enemies';
import { mulberry32 } from '../src/sim/rng';
import { ALL_DELIVERIES, ALL_ELEMENTS, ALL_MODS, ALL_WHAT, ALL_WHEN, type Recipe } from '../src/sim/components';
import { adviceFor, groupsOf, headline, isSupport, reportOf, reportFor } from '../src/game/towerstats';
import { Game } from '../src/game/game';

type Any = any;
const R = (delivery: string, element: string, mods: string[] = [], when = 'none', what = 'nova') => ({ delivery, element, mods, when, what }) as Recipe;
const spots = (w: World, n: number, seed = 1) => {
  const rnd = mulberry32(seed), out: { x: number; z: number }[] = [];
  for (let k = 0; out.length < n && k < 20000; k++) {
    const x = rnd() * 130 - 65, z = rnd() * 130 - 65;
    if (canBuild(w.map, x, z) && out.every((q) => Math.hypot(q.x - x, q.z - z) > 4)) out.push({ x, z });
  }
  return out;
};
const all = (w: World) => w.led.live(1, w.towers).rows.reduce((s, a) => s + dealtBy(a), 0);

test('the rows add up to all the health the horde lost, whatever took it', () => {
  for (const seed of [2, 5]) {
    const w = new World(generateMap(seed), seed) as Any, rnd = mulberry32(seed + 40), pick = <T>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
    let born = 0, away = 0;
    const spawn = w.spawn.bind(w), leak = w.leak.bind(w);
    w.spawn = (...a: Any[]) => { const i = spawn(...a); if (i >= 0) born += w.eHp[i]; return i; };
    w.leak = (i: number) => { away += w.eHp[i]; leak(i); };
    spots(w, 18, seed).forEach((p, n) => {
      const t = w.placeTower(R(ALL_DELIVERIES[n % ALL_DELIVERIES.length], ALL_ELEMENTS[n % 7], [pick(ALL_MODS), pick(ALL_MODS), pick(ALL_MODS)], pick(ALL_WHEN), pick(ALL_WHAT)), p.x, p.z);
      t.level = 5; w.recompile(t);
    });
    w.waveNo = 5; w.lives = w.maxLives = 1e9; w.lastStandUsed = true;
    w.relics.chainReaction = true; w.relics.shatterglass = true;
    // shields, splitting, gear; no Vampiric, because healing would have to be counted too
    for (let k = 0; k < 420; k++) w.spawn(k % 10 === 7 ? 0 : k % 10, k % w.map.paths.length, [0, 0, 1, 2, 8, 16][k % 6], 2, (k * 7) % 90, k % 5 === 0 ? 1 + (k % 7) : 0);
    for (let t = 0; t < 700; t++) { w.tick(1 / 30); w.events.length = 0; w.numbers.length = 0; if (t === 300) w.removeTower(w.towers[1].id); }
    let left = 0; for (let i = 0; i < w.eCount; i++) if (w.eAlive[i]) left += w.eHp[i];
    const lost = born - away - left, got = all(w), rows = w.led.live(1, w.towers).rows as number[][];
    console.log(`seed ${seed}: horde lost ${lost.toFixed(1)} health, rows add up to ${got.toFixed(1)} (${((got / lost - 1) * 100).toFixed(4)}%), not towers ${((dealtBy(rows[0]) / got) * 100).toFixed(1)}%`);
    assert.ok(lost > 1e4, `the towers did something (${lost})`);
    assert.ok(Math.abs(got - lost) <= lost * 1e-3, `ledger ${got.toFixed(1)}, horde lost ${lost.toFixed(1)}`);
    assert.equal(rows.reduce((s, a) => s + a[COL.kills], 0), w.stats.kills);
    // most of it belongs to towers: only the golem, bridges and the like may stay on row 0
    assert.ok(dealtBy(rows[0]) < got * 0.2, `row 0 has ${dealtBy(rows[0])}`);
  }
});

const pair = (a: Recipe, b: Recipe) => {
  const w = new World(generateMap(3), 3) as Any, [p, q] = spots(w, 2, 3);
  const A = w.placeTower(a, p.x, p.z), B = w.placeTower(b, q.x, q.z);
  w.towers.forEach((t: Any) => { t.disabled = 1e9; }); // they only do what the test makes them do
  w.heroEnabled = false;
  return { w, A, B, a: w.led.row(A.id), b: w.led.row(B.id), of: (r: number, c: number) => w.led.cur[(r << 5) + c], dealt: (r: number) => dealtBy(Array.from(w.led.cur.subarray(r << 5, (r << 5) + 7)) as number[]) };
};

test('a burn belongs to the tower that lit it, not to the last one that hit', () => {
  const { w, B, a, b, dealt } = pair(R('bolt', 'fire'), R('bolt', 'arcane'));
  const i = w.spawn(ENEMY_INDEX.goblin, 0, 0, 100, 20); w.rebuildGrid();
  w.applyStatus(i, 'fire', 40, a); w.hurt(i, 1, 'arcane', B.id, false, 0);
  assert.ok(Math.abs(dealt(b) - 1) < 1e-6);
  for (let t = 0; t < 30; t++) w.tick(1 / 30);
  assert.ok(dealt(a) > 15, `burn credited ${dealt(a)}`); assert.ok(dealt(b) < 1.01);
});

test('venom goes to whoever put in most, and spreads under the same name', () => {
  const { w, a, b } = pair(R('bolt', 'poison'), R('nova', 'poison'));
  const i = w.spawn(ENEMY_INDEX.goblin, 0, 0, 3, 20), j = w.spawn(ENEMY_INDEX.goblin, 0, 0, 100, 20);
  w.eX[j] = w.eX[i] + 0.5; w.eZ[j] = w.eZ[i]; w.rebuildGrid();
  w.applyStatus(i, 'poison', 100, a); w.applyStatus(i, 'poison', 20, b);
  assert.equal(w.led.venomBy[i], a);
  w.kill(i, 'poison', 0, 0, false, b);
  assert.equal(w.led.venomBy[j], a);
});

test('a fall belongs to whoever pushed; the extra on frozen enemies counts as help for the freezer', () => {
  const { w, B, a, b, of, dealt } = pair(R('bolt', 'gravity'), R('bolt', 'arcane'));
  const i = w.spawn(ENEMY_INDEX.goblin, 0, 0, 10, 20); w.rebuildGrid();
  w.hurt(i, 1, 'arcane', B.id, false, 0);
  w.hurl(i, 1, 0, a); w.eY[i] = -999; const hp = w.eHp[i];
  w.enemyAirborne(i, 1 / 30);
  assert.equal(w.eAlive[i], 0);
  assert.ok(Math.abs(dealt(a) - hp) < 0.1); assert.equal(of(a, COL.kills), 1); assert.equal(of(a, COL.shoved), 1);
  const j = w.spawn(ENEMY_INDEX.goblin, 0, 0, 100, 20); w.rebuildGrid();
  w.eFrozen[j] = 1; w.led.iceBy[j] = a;
  const was = dealt(b);
  w.hurt(j, 30, 'arcane', B.id, false, 0);
  assert.ok(Math.abs(dealt(b) - was - 45) < 0.1); assert.ok(Math.abs(of(a, COL.help) - 15) < 0.1);
});

test('a statue: the blows it held go back to who struck them, breaking it to who broke it', () => {
  const { w, B, a, b, of, dealt } = pair(R('nova', 'frost'), R('bolt', 'arcane'));
  const i = w.spawn(ENEMY_INDEX.goblin, 0, 0, 100, 20); w.rebuildGrid(); w.countCrowd(0);
  for (let h = 0; h < 5; h++) w.applyStatus(i, 'frost', 1, a);
  assert.equal(w.eStatue[i], 1); assert.equal(of(a, COL.frozen), 1);
  w.hurt(i, 50, 'arcane', B.id, false, 0);
  assert.equal(dealt(b), 0);
  w.thaw(i); assert.ok(Math.abs(dealt(b) - 50) < 0.1, `thaw ${dealt(b)}`);
  w.eStatue[i] = 1; const hp = w.eHp[i];
  w.shatterStatue(i, B.id, 1);
  assert.ok(Math.abs(dealt(b) - 50 - hp) < 0.5); assert.ok(Math.abs(of(a, COL.help) - hp) < 0.5, 'the freezer helped');
});

test('a shot bent through a Prism is the gun\'s damage and the Prism\'s help', () => {
  const w = new World(generateMap(3), 3) as Any, [p] = spots(w, 1, 3);
  w.heroEnabled = false;
  const gun = w.placeTower(R('bolt', 'fire'), p.x, p.z), lens = w.placeTower(R('prism', 'frost'), p.x + 5, p.z);
  gun.link = lens.id;
  const i = w.spawn(ENEMY_INDEX.goblin, 0, 0, 1e6, 0);
  w.updateEnemies = () => {}; w.crowd.step = () => {};
  for (let t = 0; t < 90; t++) { w.eX[i] = p.x + 9; w.eZ[i] = p.z; w.eY[i] = lens.y; w.tick(1 / 30); }
  const rep = reportOf(w.led.info, w.led.live(1, w.towers)), g = rep.rows.find((r) => r.id === gun.id)!, l = rep.rows.find((r) => r.id === lens.id)!;
  assert.ok(w.stats.refractions > 0 && g.dealt > 0, `refractions ${w.stats.refractions}, dealt ${g.dealt}`);
  assert.equal(l.dealt, 0); assert.ok(l.help > 0 && l.help < g.dealt, `help ${l.help} of ${g.dealt}`);
  assert.ok(isSupport(l, rep));
});

test('Resonance Crystals get the extra damage of the towers they amplify, never as damage of their own', () => {
  const { w, A, a, b, dealt } = pair(R('bolt', 'arcane'), R('nova', 'arcane', ['resonator']));
  w.towers[1].x = A.x + 3; w.towers[1].z = A.z; w.recompileAll();
  assert.equal(A.resonance, 1);
  const i = w.spawn(ENEMY_INDEX.goblin, 0, 0, 100, 20); w.rebuildGrid();
  w.hurt(i, 132, 'arcane', A.id, false, 0);
  assert.ok(Math.abs(w.led.live(1, w.towers).rows[b][COL.help] - 32) < 0.1); assert.equal(dealt(b), 0); assert.ok(Math.abs(dealt(a) - 132) < 0.1);
});

test('advice: idle, resisted and knocked-out towers get a reason; helpers are never called weak', () => {
  const w = new World(generateMap(3), 3) as Any, ps = spots(w, 6, 3);
  const T = [R('cannon', 'fire'), R('cannon', 'fire'), R('bolt', 'fire'), R('bolt', 'arcane'), R('nova', 'frost'), R('arc', 'lightning')].map((r, k) => w.placeTower(r, ps[k].x, ps[k].z));
  const c = w.led.cur, row = (k: number) => w.led.row(T[k].id) << 5;
  T.forEach((t, k) => { w.led.spend(t.id, 100); c[row(k) + COL.live] = 100; c[row(k) + COL.busy] = 90; c[row(k) + COL.aimed] = 1000; c[row(k)] = 900 - k * 20; });
  c[row(1) + COL.busy] = 20; c[row(1)] = 60;
  c[row(2) + COL.lost] = 600; w.led.foe[row(2) >> 5] = 31 * 8;
  c[row(3) + COL.busy] = 40; c[row(3) + COL.down] = 50;
  c[row(4)] = 30; c[row(4) + COL.slowed] = 400; c[row(0) + COL.kills] = 500;
  const rep = reportOf(w.led.info, w.led.live(1, w.towers)), of = (k: number) => rep.rows.find((r) => r.id === T[k].id)!;
  assert.match(adviceFor(of(1), rep).text, /^Idle 80%/); assert.match(adviceFor(of(2), rep, ['fire', 'frost']).text, /Wet-hide.*try frost/); assert.match(adviceFor(of(3), rep).text, /Out of action for 50%/);
  assert.equal(adviceFor(of(4), rep).bad, false);
  const h = headline(rep); assert.equal(h.best!.id, T[0].id); assert.equal(h.tip!.tower.id, T[1].id);
  const gs = groupsOf(rep, [R('cannon', 'fire')]); assert.equal(gs[0].rows.length, 2); assert.equal(gs[0].slot, 0); assert.equal(gs.length, 5);
  assert.ok(Math.abs(rep.rows.reduce((s, r) => s + r.share, 0) - 1) < 1e-9);
});

test('saves carry the ledger; a save from before it loads with an empty page', () => {
  const store = new Map<string, string>();
  (globalThis as Any).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) };
  const g = new Game() as Any; g.newRun(3);
  g.world.gold = 1e5;
  const ps = spots(g.world, 8, 3).filter((p) => g.canPlace(p.x, p.z));
  const t = g.placeTower(R('bolt', 'arcane'), ps[0].x, ps[0].z), u = g.placeTower(R('cannon', 'fire'), ps[1].x, ps[1].z);
  const cost = g.world.led.info[1].spent; assert.ok(cost > 0);
  g.buyLevel(t.id); assert.ok(g.world.led.info[1].spent > cost); assert.equal(g.world.led.info[1].spent, g.invested(t));
  g.startWave();
  const i = g.world.spawn(0, 0, 0, 100, 20); g.world.rebuildGrid(); g.world.hurt(i, 70, 'arcane', t.id, false, 0);
  g.finishWave(); g.run.phase = 'build'; g.run.draft = null; g.autosave();
  const h = new Game() as Any; assert.ok(h.loadSave());
  assert.deepEqual(h.world.led.waves, JSON.parse(JSON.stringify(g.world.led.waves)));
  assert.equal(h.world.led.row(t.id), 1); assert.equal(h.world.led.info[1].spent, g.world.led.info[1].spent);
  assert.ok(Math.abs(reportFor(h, 1)!.rows[0].dealt - 70) < 0.01); assert.ok(Math.abs(reportFor(h, -1)!.rows[0].dealt - 70) < 0.01);
  const key = [...store.keys()].find((k) => store.get(k)!.includes('"ledger"'))!, old = JSON.parse(store.get(key)!);
  delete old.world.ledger; store.set(key, JSON.stringify(old));
  const o = new Game() as Any; assert.ok(o.loadSave());
  assert.equal(o.world.led.waves.length, 0); assert.equal(o.world.led.from, 2);
  assert.ok(o.world.led.info[1].spent > 0 && o.world.led.row(u.id) === 2);
});

test('gold follows the tower: moving costs, undoing pays back, and an absorbed tower hands over its record', () => {
  const g = new Game() as Any; g.newRun(3); g.world.gold = 1e5;
  const ps = spots(g.world, 12, 3).filter((p) => g.canPlace(p.x, p.z)), L = g.world.led;
  const a = g.placeTower(R('bolt', 'arcane'), ps[0].x, ps[0].z), b = g.placeTower(R('cannon', 'fire'), ps[1].x, ps[1].z), spent = () => L.info[1].spent + (L.info[2].gone ? 0 : L.info[2].spent);
  let gold = 1e5; const paid = () => { const d = gold - g.world.gold; return d; };
  assert.equal(spent(), paid());
  const to = ps.slice(2).find((p) => g.canPlace(p.x, p.z, a.id))!;
  if (g.moveTower(a.id, to.x, to.z)) assert.equal(spent(), paid());
  const i = g.world.spawn(0, 0, 0, 100, 20); g.world.rebuildGrid();
  g.world.hurt(i, 30, 'arcane', a.id, false, 0); g.world.hurt(i, 20, 'fire', b.id, false, 0);
  assert.ok(g.graft(a.id, b.id)); assert.equal(spent(), paid());
  const rep = reportFor(g, -1)!; assert.equal(rep.rows.length, 1);
  assert.ok(Math.abs(rep.rows[0].dealt - dealtBy(L.run(0, g.world.towers).rows[1])) < 1e-9 && rep.rows[0].share === 1);
});
