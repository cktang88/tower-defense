import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateMap } from '../src/sim/map';
import { World } from '../src/sim/world';
import { planWave, launchWave } from '../src/sim/waves';
import { Blend, StepClock, STEP } from '../src/game/clock';
import { Game } from '../src/game/game';

const battle = () => {
  const map = generateMap(5), w = new World(map, 5);
  w.lives = w.maxLives = 1e9; w.lastStandUsed = true;
  const p = map.paths[1].pts;
  for (const [k, element] of [[60, 'arcane'], [90, 'lightning'], [120, 'frost'], [150, 'gravity']] as const)
    w.placeTower({ delivery: k === 60 ? 'beam' : k === 120 ? 'nova' : 'bolt', element, mods: [], when: 'none', what: 'nova' } as any, p[k * 2] + 6, p[k * 2 + 1] + 4);
  for (const t of w.towers) t.hp = t.maxHp = 1e9; // the beam must outlive the horde it is watched on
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
  for (let k = 0; k < 380; k++) { w.tick(STEP); w.drain(); } // the horde is in the beam's range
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
