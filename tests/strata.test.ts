// Corpse Strata prototype (src/sim/strata.ts): mass, the dam, the burst, the undead, and that it is off by default.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateMap } from '../src/sim/map';
import { World } from '../src/sim/world';
import { ENEMY_INDEX } from '../src/sim/enemies';
import { STRATA } from '../src/sim/strata';

const PATH = 0;
function world(on = true, wave = 5, host: 'orc' | 'skeleton' | 'mixed' = 'orc') {
  const w = new World(generateMap(1), 1);
  w.strata.on = on; w.heroEnabled = false; w.lives = w.maxLives = 1e6;
  w.beginWave(1, wave); w.strata.beginWave(wave, Array.from({ length: 100 }, (_, i) => ({ type: ENEMY_INDEX[host === 'mixed' ? (i % 3 ? 'orc' : 'skeleton') : host], path: PATH })));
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

test('no dam near the gate', () => {
  const w = world(), L = w.map.paths[PATH].length;
  pile(w, L - 20, 1); run(w, 1);
  assert.equal(w.strata.dams.length, 0);
});

test('an undead road raises the hill instead of waiting behind it; the raised pay nothing and leave nothing', () => {
  const early = world(true, 5, 'skeleton');
  pile(early, 60, 1); early.spawn(ENEMY_INDEX.skeleton, PATH, 0, 1, 55); run(early, 6);
  assert.equal(early.strata.raisedN, 0, 'not in act 1');
  const w = world(true, 16, 'skeleton');
  w.spawn(ENEMY_INDEX.skeleton, PATH, 0, 1, 55); pile(w, 60, 1); run(w, 6);
  assert.equal(w.strata.raisedN, 0, 'its own fresh dead stay down');
  w.strata.beginWave(16, Array.from({ length: 100 }, () => ({ type: ENEMY_INDEX.skeleton, path: PATH })));
  const guess = w.strata.willRaise(PATH, 16, 100);
  w.spawn(ENEMY_INDEX.skeleton, PATH, 0, 1, 55);
  run(w, 6);
  assert.ok(w.strata.raisedN >= 5, `raised ${w.strata.raisedN}`);
  assert.ok(Math.abs(w.strata.raisedN - guess) <= guess * 0.35, `the preview said ${guess}, ${w.strata.raisedN} rose`);
  assert.equal(w.strata.bursts, 0);
  const i = w.strata.raised.indexOf(1), gold = w.gold, before = w.surface.corpse.reduce((a, b) => a + b, 0);
  w.hurt(i, 1e9, 'arcane', -1, false);
  assert.equal(w.gold, gold);
  assert.ok(w.surface.corpse.reduce((a, b) => a + b, 0) <= before);
});

test('a mixed road raises nothing, and its skeletons wait with the rest', () => {
  const w = world(true, 16, 'mixed');
  pile(w, 60, 1);
  const i = w.spawn(ENEMY_INDEX.skeleton, PATH, 0, 50, 55);
  run(w, 4);
  assert.equal(w.strata.raisedN, 0);
  assert.ok(w.eS[i] < 63 && w.strata.dams[0].held === 1);
});

const pack = (w: World, n: number, kind: 'orc' | 'goblin' = 'orc') => Array.from({ length: n }, (_, i) => w.spawn(ENEMY_INDEX[kind], PATH, 0, 50, 54 + (i % 8) * 0.4));
const total = (w: World) => w.surface.corpse.reduce((a, b) => a + b, 0);

test('blowing a hill: hits a crush harder than a straggler, a high hill harder than a low one, and opens the road', () => {
  const go = (n: number, fill: number) => {
    const w = world(); w.strata.beginWave(5, Array.from({ length: 3000 }, () => ({ type: ENEMY_INDEX.orc, path: PATH }))); pile(w, 60, fill);
    const ids = pack(w, n);
    run(w, 1);
    const m = total(w), h = w.strata.hills(PATH)[0];
    assert.ok(w.strata.blow(h));
    const lost = ids.reduce((a, i) => a + (w.eAlive[i] ? 1 - w.eHp[i] / w.eMaxHp[i] : 1), 0) / n;
    assert.ok(total(w) < m * 0.25, 'the hill is spent'); assert.equal(w.strata.dams.length, 0);
    return { lost, w, ids };
  };
  const after = go(24, 0.6); run(after.w, 12);
  assert.ok(after.ids.every((i) => !after.w.eAlive[i] || after.w.eS[i] > 66), 'whoever lives marches on');
  const full = go(24, 1), alone = go(1, 1), low = go(24, 0.6);
  assert.ok(full.lost > alone.lost * 1.25, `${full.lost.toFixed(2)} in a crush, ${alone.lost.toFixed(2)} alone`);
  assert.ok(full.lost > low.lost * 1.08, `${full.lost.toFixed(2)} high, ${low.lost.toFixed(2)} low`);
});

test('a hill goes up in the element most of its dead died to', () => {
  const w = world();
  for (let k = 0; k < 40; k++) w.strata.bury(w.spawn(ENEMY_INDEX.orc, PATH, 0, 1, 60), 6, k % 4 ? 'poison' : 'fire');
  const v = pack(w, 6); run(w, 0.1);
  const h = w.strata.hills(PATH)[0];
  assert.ok(w.strata.blow(h));
  const ev = w.drain().events.find((e) => e.t === 'explode' && e.radius >= STRATA.blast.r0);
  assert.equal(ev && 'element' in ev ? ev.element : '', 'poison');
  assert.ok(v.some((i) => w.eAlive[i] && w.ePoison[i] > 0));
});

test('one torch a wave: burn a road between waves, or blow a hill during; a new one when the wave ends', () => {
  const w = world();
  pile(w, 60, 1); pile(w, 90, 1);
  assert.equal(w.strata.hills(PATH).length, 2);
  assert.ok(w.strata.torch(PATH));
  assert.equal(w.strata.hills(PATH).length, 0);
  pile(w, 60, 1);
  assert.ok(!w.strata.torch(PATH));
  w.strata.endWave(); w.spawn(ENEMY_INDEX.orc, PATH);
  assert.ok(!w.strata.torch(PATH), 'not while they march');
  pile(w, 60, 1);
  assert.ok(w.strata.blow(w.strata.hills(PATH)[0]) && !w.strata.blow(w.strata.hills(PATH)[0]), 'the torch is spent');
});

test('hills stay where they are between waves, a quarter lighter', () => {
  const w = world();
  pile(w, 60, 0.8);
  const m0 = total(w), at = w.strata.hills(PATH)[0].k;
  w.strata.endWave(); w.beginWave(1, 6); w.strata.beginWave(6, []);
  assert.ok(Math.abs(total(w) / m0 - 0.75) < 0.05, `${m0} -> ${total(w)}`);
  assert.equal(w.strata.hills(PATH)[0].k, at);
});

test('a burst hill slides down the road over about 0.7 s and carries its bodies with it', () => {
  const w = world();
  pile(w, 60, 1); pack(w, 30);
  let t = 0;
  while (!w.strata.bursts && t < 15) { w.tick(1 / 30); w.drain(); t += 1 / 30; }
  const kept = total(w), h0 = w.strata.heightAt(PATH, 70);
  run(w, 0.35); const half = w.strata.heightAt(PATH, 70);
  run(w, 0.45);
  assert.ok(h0 < 0.3 && w.strata.heightAt(PATH, 70) > 1.2, `${h0.toFixed(1)} -> ${half.toFixed(1)} -> ${w.strata.heightAt(PATH, 70).toFixed(1)} m`);
  assert.ok(Math.abs(total(w) - kept) <= 8);
});

test('piles are in the save', () => {
  const w = world();
  pile(w, 60, 0.8); pile(w, 90, 0.4); w.strata.torches = 0; w.surface.corpse.forEach((m, c) => { if (m) w.strata.hue[c] = c % 7; });
  const s = JSON.parse(JSON.stringify(w.snapshot()));
  const v = world(); v.restore(s);
  assert.deepEqual(Array.from(v.surface.corpse), Array.from(w.surface.corpse));
  assert.deepEqual(Array.from(v.strata.hue), Array.from(w.strata.hue)); assert.equal(v.strata.torches, 0);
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
