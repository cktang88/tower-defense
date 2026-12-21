// Corpse Strata prototype (src/sim/strata.ts): mass, the dam, the burst, the undead, and that it is off by default.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateMap } from '../src/sim/map';
import { World } from '../src/sim/world';
import { ENEMY_INDEX } from '../src/sim/enemies';
import { STRATA } from '../src/sim/strata';

const PATH = 0;
function world(on = true, wave = 5) {
  const w = new World(generateMap(1), 1);
  w.strata.on = on; w.heroEnabled = false; w.lives = w.maxLives = 1e6;
  w.beginWave(1, wave); w.strata.beginWave(wave, Array.from({ length: 100 }, () => ({ type: ENEMY_INDEX.orc, path: PATH })));
  return w;
}
/** lay a pile across the road at `s` metres, `fill` of a full Barrow */
function pile(w: World, s: number, fill: number) {
  const st = (w.strata as unknown as { st: Int32Array[] }).st[PATH], k0 = Math.floor(s / STRATA.step);
  for (let k = k0 - 1; k <= k0 + 1; k++) for (let j = 0; j < 4; j++) { const c = st[k * 4 + j]; if (c >= 0) w.surface.corpse[c] = Math.round((fill * STRATA.full) / 4); }
}
const run = (w: World, sec: number, each?: () => void) => { for (let t = 0; t < sec; t += 1 / 30) { w.tick(1 / 30); w.drain(); each?.(); } };

test('off by default: a pile changes nothing', () => {
  const go = (fill: number) => {
    const w = world(false);
    for (let i = 0; i < 20; i++) w.spawn(ENEMY_INDEX.orc, PATH, 0, 1, 40 + i * 0.3);
    if (fill) pile(w, 60, fill);
    run(w, 8);
    return Array.from(w.eS.subarray(0, w.eCount));
  };
  assert.deepEqual(go(1), go(0));
});

test('a Barrow holds the column, then bursts and throws it forward', () => {
  const w = world();
  pile(w, 60, 1);
  const ids = Array.from({ length: 24 }, (_, i) => w.spawn(ENEMY_INDEX.orc, PATH, 0, 50, 50 + (i % 8) * 0.4));
  let front = 0, seen = false;
  run(w, 5, () => { if (!w.strata.bursts) front = Math.max(front, ...ids.map((i) => w.eS[i])); seen ||= w.strata.dams.some((d) => d.held >= 20); });
  assert.ok(seen, 'the column packs behind the pile');
  assert.ok(front < 63, `nobody passes while it holds (${front.toFixed(1)} m)`);
  run(w, 10);
  assert.equal(w.strata.bursts, 1);
  assert.ok(w.strata.biggest >= 20, `they come through together (${w.strata.biggest})`);
  assert.ok(ids.every((i) => w.eS[i] > 63), 'and march on');
});

test('no dam near the gate or a palisade; the pile there is a ramp over the wall', () => {
  const w = world(), L = w.map.paths[PATH].length;
  pile(w, L - 20, 1); run(w, 1);
  assert.equal(w.strata.dams.length, 0);
});

test('the undead raise the pile instead of waiting behind it; the raised pay nothing and leave nothing', () => {
  const early = world();
  pile(early, 60, 1); early.spawn(ENEMY_INDEX.skeleton, PATH, 0, 1, 55); run(early, 6);
  assert.equal(early.strata.raisedN, 0, 'not in act 1');
  const w = world(true, 16);
  pile(w, 60, 1);
  w.spawn(ENEMY_INDEX.skeleton, PATH, 0, 1, 55);
  run(w, 6);
  assert.ok(w.strata.raisedN >= 5, `raised ${w.strata.raisedN}`);
  assert.equal(w.strata.bursts, 0);
  const i = w.strata.raised.indexOf(1), gold = w.gold, before = w.surface.corpse.reduce((a, b) => a + b, 0);
  w.hurt(i, 1e9, 'arcane', -1, false);
  assert.equal(w.gold, gold);
  assert.ok(w.surface.corpse.reduce((a, b) => a + b, 0) <= before);
});

test('piles outlast a wave, a quarter lighter and nearer the gate', () => {
  const w = world();
  pile(w, 60, 0.8);
  const m = () => w.surface.corpse.reduce((a, b) => a + b, 0), m0 = m();
  w.beginWave(1, 6); w.strata.beginWave(6, []);
  assert.ok(Math.abs(m() / m0 - 0.75) < 0.05, `${m0} -> ${m()}`);
  const to = 60 + STRATA.slump * STRATA.step;
  assert.ok(w.strata.heightAt(PATH, to) > 1 && w.strata.heightAt(PATH, 58) < 0.5, 'it slumped down the road');
});

test('piles are in the save', () => {
  const w = world();
  pile(w, 60, 0.8); pile(w, 90, 0.4);
  const s = JSON.parse(JSON.stringify(w.snapshot()));
  const v = world(); v.restore(s);
  assert.deepEqual(Array.from(v.surface.corpse), Array.from(w.surface.corpse));
});

test('a pile standing on the road costs little: 6,000 walkers', () => {
  const time = (on: boolean) => {
    const w = world(on);
    pile(w, 60, 1); pile(w, 100, 1);
    for (let i = 0; i < 6000; i++) w.spawn(ENEMY_INDEX.orc, PATH, 0, 1e4, (i % 700) * 0.2);
    run(w, 1);
    const t = performance.now(); run(w, 2); return (performance.now() - t) / 60;
  };
  const off = time(false), on = time(true);
  assert.ok(on < off * 2 + 3, `${off.toFixed(2)} -> ${on.toFixed(2)} ms a tick`);
});
