// The heatmap's marks, and the report after a wave: when it opens, what it holds back, which keys it takes.
import './css-stub.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateMap } from '../src/sim/map';
import { heatColour } from '../src/game/heatscale';
import type { Report } from '../src/game/towerstats';

type Any = any;
const g = globalThis as Any, store = new Map<string, string>();
g.localStorage ??= { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) };
const el = (): Any => ({ style: { setProperty() {} }, innerHTML: '', appendChild() {}, querySelector: () => null, querySelectorAll: () => [], addEventListener() {} });
g.document ??= { createElement: el };
const { heatMarkers, Heatmap, heatOf } = await import('../src/render/heat');
const { Game } = await import('../src/game/game');
const { Summary } = await import('../src/ui/summary');
const { jobs } = await import('../src/perf/scheduler');

const row = (id: number, dealt: number, perGold: number, rank: number) => ({ id, dealt, perGold, rank });
const rep = { wave: 1, total: 1000, other: 0, gone: 0, rows: [row(1, 700, 2, 1), row(2, 200, 9, 2), row(3, 0, 0, 3)] } as unknown as Report;
const at = (id: number) => (id === 3 ? null : { x: id * 10, y: 0, z: 0, top: 5 });

test('every standing tower gets a glow and a number; the best is hottest; deaths and leaks are on the road', () => {
  const map = generateMap(3), rec = { wave: 1, rows: [], spent: [], foe: [], roads: [[4, 0, 0, 50, 10], [0], [0]] } as Any;
  const m = heatMarkers(rep, rec, 'damage', map, [], at), v = heatMarkers(rep, rec, 'value', map, [], at);
  assert.deepEqual(m.filter((q) => q.look === 'badge').map((q) => q.text), ['4', '70%', '20%']);
  assert.deepEqual(v.filter((q) => q.look === 'badge').map((q) => q.text), ['4', '#1', '#2']);
  assert.equal(m.filter((q) => q.look === 'spot').length, 2); assert.equal(m.filter((q) => q.look === 'disc').length, 2);
  assert.deepEqual(m.find((q) => q.look === 'disc' && q.x === 10)!.colour, heatColour(1)); assert.deepEqual(v.find((q) => q.look === 'disc' && q.x === 20)!.colour, heatColour(1));
  assert.ok(heatOf(0, 0) === 0 && heatOf(5, 5) === 1);
});

test('no mesh, texture or shader until the heatmap is asked for, and nothing drawn once it is off', () => {
  const added: Any[] = [], h = new Heatmap({ add: (m: Any) => added.push(m) } as Any, () => null), cam = { fov: 38 } as Any;
  let made = 0; const make = () => { made++; return []; }, f = (on: boolean) => h.frame(on, on ? 'a' : '', make, cam, 720, 0.1);
  for (let i = 0; i < 5; i++) f(false);
  assert.equal(added.length, 0); assert.equal(jobs.pending.length, 0);
  f(true); while (jobs.pending.length) jobs.frame('menu', 100);
  for (let i = 0; i < 40; i++) f(true);
  assert.equal(added.length, 1); assert.equal(made, 1, 'filled once'); assert.ok(added[0].visible);
  for (let i = 0; i < 60; i++) f(false);
  assert.equal(added[0].visible, false);
});

const fought = () => {
  const G = new Game() as Any; G.newRun(3); G.world.gold = 1e5; G.run.wave = 1; G.run.plan = G.planFor(2, 3); // the first wave pays no cards
  const S = new Summary(G, el()) as Any; S.render(true);
  const put: Any[] = [];
  for (let z = -40; z < 40 && put.length < 3; z += 6) for (let x = -40; x < 40 && put.length < 3; x += 6) if (G.canPlace(x, z)) put.push(G.placeTower(G.run.blueprints[0], x, z));
  G.startWave(); S.render(true);
  const i = G.world.spawn(0, 0, 0, 100, 20); G.world.rebuildGrid(); G.world.hurt(i, 70, 'arcane', put[1].id, false, 0);
  for (let k = 0; k < 5; k++) G.world.tick(1 / 30);
  return { G, S, put, end: () => { G.finishWave(); S.render(true); } };
};

test('the report opens when a wave ends, before the reward, and Enter goes on to the cards', () => {
  const { G, S, put, end } = fought(); assert.equal(S.open, false); end();
  assert.equal(G.run.phase, 'draft'); assert.ok(S.open && S.holds);
  assert.match(S.el.innerHTML, /Wave 2/); assert.equal((S.el.innerHTML.match(/data-act="rp-tower"/g) ?? []).length, 3);
  for (const v of ['value', 'blueprint', 'damage']) { S.act('rp-view', v); S.render(true); assert.ok(!/NaN|undefined|Infinity/.test(S.el.innerHTML), v); }
  assert.ok(S.key('1') && S.open, 'number keys do not pick a card behind it');
  assert.ok(S.key('enter')); S.render(true); assert.ok(!S.open && !S.holds); assert.equal(S.key('enter'), false);
  // a click on a row: the board is free, the cards wait behind a button
  let went = 0; S.onTower = (id: number) => { went = id; };
  S.act('rp-open', ''); S.act('rp-tower', String(put[1].id)); S.render(true);
  assert.equal(went, put[1].id); assert.ok(S.holds && !S.open); assert.match(S.el.innerHTML, /Choose your reward/);
  S.act('rp-reward', ''); assert.equal(S.holds, false);
  S.act('rp-map', ''); assert.ok(S.heatOn && S.holds);
});

test('"Don\'t show automatically" is kept, and a loaded run starts quietly', () => {
  const { G, S, end } = fought(); G.meta.settings.quietReport = true; end();
  assert.equal(S.open, false); assert.equal(S.holds, false);
  S.act('rp-open', ''); assert.ok(S.open, 'the button still opens it');
  delete G.meta.settings.quietReport; G.world.led = Object.create(G.world.led); S.render(true); assert.equal(S.open, false);
});

test('it opens in a real run too, where the panels are redrawn whenever the game has news', () => {
  store.clear();
  for (const wait of [false, true]) {
    const G = new Game() as Any, S = new Summary(G, el()) as Any; G.on(() => S.render(true)); G.newRun(3); S.render(true); G.world.gold = 1e5; G.run.wave = 1; G.run.plan = G.planFor(2, 3);
    let n = 0; for (let z = -30; z < 40 && n < 10; z += 7) for (let x = -36; x < 36 && n < 10; x += 9) if (G.canPlace(x, z) && G.placeTower(G.run.blueprints[n % 6], x, z)) n++;
    if (wait) S.render(true);
    G.startWave(); G.speed = 1; for (let k = 0; k < 8000 && G.run.phase === 'wave'; k++) G.update(0.05);
    S.render(true); assert.equal(G.run.phase, 'draft'); assert.ok(S.open); assert.equal(S.which, 2);
  }
});

test('it opens after the first wave of a first siege, with one tower; after a wave in which none did damage it stays away', async () => {
  const { prog } = await import('../src/game/meta');
  for (const hit of [true, false]) {
    store.clear(); const G = new Game() as Any; prog(G.meta).steps = []; G.newRun(3); G.world.gold = 1e5;
    const S = new Summary(G, el()) as Any; S.render(true); let t: Any = null;
    for (let z = -40; z < 40 && !t; z += 6) for (let x = -40; x < 40 && !t; x += 6) if (G.canPlace(x, z)) t = G.placeTower(G.run.blueprints[0], x, z);
    G.startWave(); S.render(true);
    if (hit) { const i = G.world.spawn(0, 0, 0, 100, 20); G.world.rebuildGrid(); G.world.hurt(i, 70, 'arcane', t.id, false, 0); }
    G.finishWave(); S.render(true); assert.equal(S.open, hit);
  }
  store.clear();
});
