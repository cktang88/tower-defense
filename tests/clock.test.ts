import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateMap } from '../src/sim/map';
import { World, STEP_PARTS } from '../src/sim/world';
import { planWave, launchWave } from '../src/sim/waves';
import { Blend, StepClock, STEP } from '../src/game/clock';
import { Game } from '../src/game/game';

const battle = () => {
  const map = generateMap(5), w = new World(map, 5);
  w.lives = w.maxLives = 1e9; w.lastStandUsed = true;
  const p = map.paths[1].pts;
  for (const [k, element] of [[60, 'arcane'], [90, 'lightning'], [120, 'frost'], [150, 'gravity']] as const)
    w.placeTower({ delivery: k === 60 ? 'beam' : k === 120 ? 'nova' : 'bolt', element, mods: [], when: 'none', what: 'nova' } as any, p[k * 2] + 6, p[k * 2 + 1] + 4);
  launchWave(w, planWave(9, 5));
  return w;
};
const bits = (a: Float32Array, n: number) => Buffer.from(a.buffer.slice(0, n * 4)).toString('hex');
const state = (w: World) => JSON.stringify([w.aliveCount, w.gold, w.stats.kills, w.stats.damage, w.beams, w.towers.map((t) => [t.aimYaw, t.aimPitch, t.orbitAngle]), w.projectiles.map((p) => [p.x, p.y, p.z, p.px, p.py, p.pz])])
  + [w.eX, w.eY, w.eZ, w.eYaw, w.eAnim, w.eSpin, w.eHp].map((a) => bits(a, w.eCount)).join();

test('drawing between steps never changes the battle', () => {
  const a = battle(), b = battle(), B = new Blend();
  for (let k = 0; k < 1600; k++) {
    a.tick(STEP); a.drain();
    B.before(b); b.tick(STEP); b.drain();
    if (k % 3) for (const f of [0.1, 0.6]) { B.begin(b, f); B.end(); }
  }
  assert.ok(a.stats.kills > 0);
  assert.equal(state(a), state(b));
});

test('walkers glide, jumps snap, and a beam leaves the turret as it is drawn', () => {
  const w = battle(), B = new Blend();
  for (let k = 0; k < 800; k++) { w.tick(STEP); w.drain(); } // the horde is in the beam's range
  let glided = 0, beams = 0;
  for (let k = 0; k < 300; k++) {
    const x0 = w.eX.slice(), z0 = w.eZ.slice(), s0 = w.eSerial.slice(), rew = w.eRewound.slice(), bur = w.eBuried.slice(), n0 = w.eCount;
    B.before(w); w.tick(STEP); w.drain();
    const x1 = w.eX.slice(), z1 = w.eZ.slice(), beam = w.beams.map((b) => ({ ...b })), shots = w.projectiles.map((p) => [p.x, p.px]);
    B.begin(w, 0.5);
    for (let i = 0; i < w.eCount; i++) {
      if (!w.eAlive[i]) continue;
      if (i >= n0 || s0[i] !== w.eSerial[i] || rew[i] !== w.eRewound[i] || bur[i] !== w.eBuried[i] || Math.hypot(x1[i] - x0[i], z1[i] - z0[i]) > 3) assert.equal(w.eX[i], x1[i], 'moved, spawned or surfaced: no slide');
      else { assert.ok(Math.abs(w.eX[i] - (x0[i] + x1[i]) / 2) < 1e-3); if (x0[i] !== x1[i]) glided++; }
    }
    w.projectiles.forEach((p, i) => assert.ok(Math.abs(p.x - (shots[i][0] + shots[i][1]) / 2) < 1e-6, 'a shot starts its step at the muzzle and slides'));
    w.beams.forEach((b, i) => { beams++; assert.ok(Math.hypot(b.x0 - beam[i].x0, b.y0 - beam[i].y0, b.z0 - beam[i].z0) < 0.8); });
    B.end();
    assert.deepEqual(w.beams, beam);
  }
  assert.ok(glided > 1000 && beams > 20, `${glided} ${beams}`);
});

test('steps depend on battle time, not on the frame rate, and a slow machine never snowballs', () => {
  const run = (fps: number, speed: number, sec: number) => { const c = new StepClock(); let n = 0; for (let k = 0; k < fps * sec; k++) n += c.owe(1 / fps, speed); return n; };
  for (const fps of [30, 60, 75, 144]) for (const speed of [0.5, 1, 2, 3]) assert.ok(Math.abs(run(fps, speed, 10) - 400 * speed) <= 1, `${fps} fps x${speed}: ${run(fps, speed, 10)}`);
  const c = new StepClock();
  for (let k = 0; k < 60; k++) c.took(9); // 9 ms steps: never two in a frame
  for (let k = 0; k < 60; k++) assert.ok(c.owe(0.25, 3) <= 1);
  assert.ok(c.dropped > 0 && c.alpha <= 1 && c.pace < 0.2, `pace ${c.pace}`);
  const ok = new StepClock(); for (let k = 0; k < 120; k++) ok.owe(1 / 60, 2);
  assert.equal(ok.pace, 1);
});

test('the same run played at 30, 60 and 144 fps ends the same', () => {
  const play = (fps: number, speed: number) => {
    const g = new Game();
    g.newRun(4); g.speed = speed;
    const p = g.map.paths[1].pts;
    g.world.gold = 5000;
    for (let k = 20; k < p.length / 2 && g.world.towers.length < 5; k += 6) if (g.canPlace(p[k * 2] + 6, p[k * 2 + 1])) g.placeTower(g.run.blueprints[0], p[k * 2] + 6, p[k * 2 + 1]);
    g.startWave();
    g.clock.took = () => {}; // this machine's speed must not enter the test
    for (let k = 0; k < fps * 200 && g.run.phase === 'wave'; k++) { g.frame(1 / fps); g.blend.begin(g.world, g.clock.alpha); g.world.drain(); g.blend.end(); }
    return JSON.stringify([g.run.phase, g.world.lives, g.world.stats, g.world.towers.map((t) => [t.damageDealt, t.kills])]);
  };
  const a = play(60, 1);
  assert.equal(play(30, 1), a);
  assert.equal(play(144, 3), a);
});

test('a step done in parts, with drawing in between, ends as the whole step does, and nothing half done is drawn', () => {
  const a = battle(), b = battle(), B = new Blend();
  let middle = 0;
  for (let k = 0; k < 1600; k++) {
    a.tick(STEP); a.drain();
    const x0 = b.eX.slice(), s0 = b.eSerial.slice(), r0 = b.eRewound.slice(), u0 = b.eBuried.slice(), n0 = b.eCount;
    B.foes(b);
    for (let j = 0; j < STEP_PARTS; j++) {
      if (j === STEP_PARTS - 1) B.rest(b);
      b.part(j, STEP);
      if (j === STEP_PARTS - 1) break;
      B.begin(b, 1); // the end of the last finished step
      for (let i = 0; i < Math.min(n0, b.eCount); i++) if (b.eAlive[i] && b.eSerial[i] === s0[i] && b.eRewound[i] === r0[i] && b.eBuried[i] === u0[i]) { assert.equal(b.eX[i], x0[i]); middle++; }
      B.end();
    }
    B.done(); b.drain();
    if (k % 3) { B.begin(b, 0.4); B.end(); }
  }
  assert.ok(a.stats.kills > 0 && middle > 10000);
  assert.equal(state(a), state(b));
});

test('a battle big enough to be spread over frames ends the same at every frame rate', () => {
  const play = (fps: number, speed: number) => {
    const g = new Game();
    g.newRun(4); g.speed = speed; g.world.lives = g.world.maxLives = 1e6;
    g.startWave();
    for (let k = 0; k < 1400; k++) g.world.spawn(0, k % g.map.paths.length, 0, 1, (k * 7) % 90);
    g.clock.took = () => {};
    let between = 0;
    for (let t = 0; t < 400; ) { const t0 = g.world.time; g.frame(1 / fps); g.blend.begin(g.world, g.clock.alpha); g.world.drain(); g.blend.end(); if (g.world.time !== t0) t = Math.round(g.world.time / STEP); if ((g as any).partsDone) between++; }
    while ((g as any).partsDone) g.frame(1 / fps / 7);
    return { end: state(g.world), at: g.world.time, between };
  };
  const a = play(60, 1), b = play(144, 1), c = play(40, 1);
  assert.ok(a.between > 100 && b.between > 100, `${a.between} ${b.between} ${c.between}`);
  for (const o of [b, c]) if (o.at === a.at) assert.equal(o.end, a.end);
  assert.equal(b.at, a.at);
});
