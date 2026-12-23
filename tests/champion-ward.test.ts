// A champion's ward must not be a stalemate: it grows back only after 4 s without any hit, and twice at most. And the
// two warnings that go with dear enemies (src/game/warnings.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ load: (url, ctx, next) => (url.endsWith('.css') ? { format: 'module', source: '', shortCircuit: true } : next(url, ctx)) });
const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } }; // eslint-disable-line @typescript-eslint/no-explicit-any
const { Game } = await import('../src/game/game');
const { generateMap } = await import('../src/sim/map');
const { World, WARD } = await import('../src/sim/world');
const { AFFIX, ENEMY_INDEX } = await import('../src/sim/enemies');
const { wardStalls, ogreAtGate, livesOf, STALL } = await import('../src/game/warnings');
const { wavePanelHTML } = await import('../src/ui/wave');
const { wayWords } = await import('../src/sim/spring');

const field = () => { const map = generateMap(3), w = new World(map, 3), i = w.spawn(ENEMY_INDEX.ogre, 0, AFFIX.champion | AFFIX.shielded, 5, 30); w.eSpeed[i] = 0.01; return { w, i, hp: w.eMaxHp[i] }; };
const run = (w: InstanceType<typeof World>, secs: number, each = () => {}) => { for (let t = 0; t < secs * 30; t++) { if (t % 15 === 0) each(); w.tick(1 / 30); } };

test('while it is being hit a ward never grows back', () => {
  const { w, i, hp } = field();
  w.eShield[i] = hp * 0.01;
  run(w, 30, () => w.hurt(i, hp * 0.001, 'arcane', 0, false, 0));
  assert.equal(w.eShield[i], 0); assert.equal(w.eWardN[i], 0);
});
test('left alone for four seconds it grows back, twice in its life, and a saved wave remembers how often', () => {
  const { w, i, hp } = field(), strip = () => { w.hurt(i, 1, 'arcane', 0, false, 0); w.eShield[i] = 0; };
  for (let n = 1; n <= WARD.times; n++) {
    strip(); run(w, WARD.calm - 0.5); assert.equal(w.eShield[i], 0, 'too early');
    run(w, 1); assert.ok(Math.abs(w.eShield[i] / hp - WARD.back) < 1e-3, `ward ${n}`);
  }
  strip(); run(w, 12); assert.equal(w.eShield[i], 0, 'a third time');
  const v = new World(generateMap(3), 3); v.loadHorde(w.saveHorde());
  v.eShield[0] = 0; run(v, 12); assert.equal(v.eShield[0], 0, 'after loading');
});
test('a ward that stands for 15 s under fire is explained once, ever', () => {
  const g = new Game(); g.newRun(3, { layout: 2 }); g.run.phase = 'wave';
  const w = g.world, i = w.spawn(ENEMY_INDEX.ogre, 0, AFFIX.champion | AFFIX.shielded, 5, 30); w.eSpeed[i] = 0.01;
  run(w, 14); assert.equal(wardStalls(g), -1, 'nobody has touched it');
  w.hurt(i, 1, 'fire', 0, false, 0); run(w, 14); assert.equal(wardStalls(g), -1);
  run(w, 2); assert.equal(wardStalls(g), i); assert.equal(wardStalls(g), -1);
  assert.ok(STALL.text.replace(/<[^>]+>/g, '').split(' ').length <= 14);
});
test('an ogre is announced on the last fifth of its way, not before', () => {
  const { w, i } = field(); assert.equal(ogreAtGate(w), -1);
  w.eS[i] = w.map.paths[0].length * 0.79; assert.equal(ogreAtGate(w), -1);
  w.eS[i] = w.map.paths[0].length * 0.81; assert.equal(ogreAtGate(w), i);
});
test('the wave panel says what the dear ones cost, and only those', () => {
  const g = new Game(); g.newRun(3, { layout: 2 }); const w = g.world, q = g.run.plan.groups[0];
  g.run.plan.groups = [{ ...q, kind: 'goblin', count: 9, affix: 0 }, { ...q, kind: 'ogre', count: 2, affix: 0 }];
  const html = () => wavePanelHTML(g, { more: false, tab: false }).html;
  assert.equal(html().match(/<em>/g)?.length, 1); assert.match(html(), /costs 4 lives/);
  g.run.plan.groups.push({ ...q, kind: 'ogre', count: 1, affix: AFFIX.champion });
  assert.match(html(), /costs 4 to 8 lives/); assert.equal(livesOf(w, 'ogre', true), 8);
});
test('no two turns of a Spring Plate say the same', () => {
  for (const [tx, tz] of [[1, 0], [0, 1], [-0.6, 0.8], [0.6, 0.8], [0, -1]]) {
    const all = Array.from({ length: 8 }, (_, turn) => { const a = (turn * Math.PI) / 4, c = Math.cos(a), s = Math.sin(a); return wayWords({ turn, tx, tz, dx: -tx * c + tz * s, dz: -tz * c - tx * s }); });
    assert.equal(new Set(all).size, 8, all.join(' | '));
  }
});
test('flyers that no tower reaches are named in the open part of the wave panel, and so are lives lost to flyers', async () => {
  const { airGap, lostLine } = await import('../src/ui/wave');
  const g = new Game(); g.newRun(127278, { layout: 2 }); g.world.gold = 1e5;
  const plan = g.run.plan; plan.lanes = [{ ...plan.lanes[0], path: 0, fliers: 19 }, { ...plan.lanes[0], path: 1, fliers: 12 }];
  assert.equal(airGap(g, plan), '', 'nothing built yet');
  const T = (delivery: 'cannon' | 'arc', x: number, z: number, element: 'fire' | 'lightning' = 'lightning') => assert.ok(g.world.placeTower({ delivery, element, mods: [], when: 'none', what: 'nova' }, x, z));
  T('cannon', 6, -39, 'fire'); assert.match(airGap(g, plan), /31 of them fly/);
  T('arc', -17, -52.5); assert.match(airGap(g, plan), /12 flyers come from the east\. <b>No tower/);
  plan.lanes[1].fliers = 3; assert.equal(airGap(g, plan), '', 'a few get by the way');
  g.world.through = [{ type: ENEMY_INDEX.imp, path: -1, n: 10, lives: 10 }, { type: ENEMY_INDEX.orc, path: 0, n: 1, lives: 2 }];
  assert.match(lostLine(g), /12 lives<\/b>, mostly to <b>flyers/);
});
test('a swarm of flyers that no tower meets is announced one wave earlier', async () => {
  const { airSoon } = await import('../src/ui/wave');
  const g = new Game(); g.newRun(127278, { layout: 2 }); g.world.gold = 1e5;
  g.run.wave = 5; // wave 6 is next, and 7 always brings a flock, here from the west
  assert.equal(airSoon(g), '', 'nothing built yet');
  const T = (delivery: 'cannon' | 'arc', x: number, z: number) => assert.ok(g.world.placeTower({ delivery, element: delivery === 'arc' ? 'lightning' : 'fire', mods: [], when: 'none', what: 'nova' }, x, z));
  T('cannon', 6, -39); assert.match(airSoon(g), /Wave 7 brings about \d+ flyers from the west\. <b>None of your towers can hit flyers/);
  T('arc', 16, -46); assert.match(airSoon(g), /from the west\. <b>No tower of yours reaches them there yet/);
  T('arc', -17, -52.5); assert.equal(airSoon(g), '', 'they are met');
  g.world.towers.length = 1; g.run.phase = 'wave'; assert.equal(airSoon(g), '', 'not in battle');
});
test('a wave that comes mostly through the air is announced even when towers meet it, with what hurts it less', async () => {
  const { airSoon } = await import('../src/ui/wave');
  const g = new Game(); g.newRun(468841, { layout: 2 }); g.world.gold = 1e5; g.run.wave = 8; // 9 is next, 10 is a host of wraiths
  for (const [x, z] of [[-17, -52.5], [16, -46]]) assert.ok(g.world.placeTower({ delivery: 'arc', element: 'lightning', mods: [], when: 'none', what: 'nova' }, x, z));
  assert.match(airSoon(g), /Wave 10 comes through the air: about 2\d\d Rime Wraiths\. <b>Frost, Poison and Lightning hurt them less/);
  g.run.wave = 7; assert.equal(airSoon(g), '', 'wave 9 is on foot');
});
