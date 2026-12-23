// Monsters are solid bodies (src/sim/crowd.ts). Overlap is measured on drawn sizes (tools/horde/crowdstats.mts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateMap, pathPoint } from '../src/sim/map';
import { World } from '../src/sim/world';
import { ENEMY_INDEX, type EnemyKind } from '../src/sim/enemies';
import { planWave, launchWave } from '../src/sim/waves';
import { overlap } from '../tools/horde/crowdstats.mts';

const DT = 1 / 40;
function field(on = true, seed = 3, layout?: number): any {
  const w = new World(generateMap(seed, 'barrows', layout), seed) as any;
  w.crowd.on = on; w.lastStandUsed = true; w.lives = w.maxLives = 1e9; w.falls = 0; w.snaps = 0;
  const kill = w.kill.bind(w), snap = w.enemyUnstick.bind(w);
  w.kill = (...a: any[]) => { if (a[4]) w.falls++; kill(...a); };
  w.enemyUnstick = (...a: any[]) => { w.snaps++; snap(...a); };
  return w;
}
/** put a foe on road `path`, `s` metres in, `lane` metres off the middle */
function put(w: any, kind: EnemyKind, path: number, s: number, lane: number): number {
  const i = w.spawn(ENEMY_INDEX[kind], path, 0, 1, s), P = { x: 0, z: 0, tx: 0, tz: 0 };
  pathPoint(w.map.paths[path], s, P);
  w.eLane[i] = lane; w.eX[i] = P.x - P.tz * lane; w.eZ[i] = P.z + P.tx * lane;
  return i;
}
const run = (w: any, sec: number, each?: () => void) => { for (let t = 0; t < sec; t += DT) { w.tick(DT); w.drain(); each?.(); } };
const lateral = (w: any, i: number) => {
  const p = w.map.paths[w.ePath[i]], P = { x: 0, z: 0, tx: 0, tz: 0 }; let best = 1e9;
  for (let s = Math.max(0, w.eS[i] - 10); s < Math.min(p.length, w.eS[i] + 10); s += 0.5) { pathPoint(p, s, P); best = Math.min(best, Math.hypot(P.x - w.eX[i], P.z - w.eZ[i])); }
  return best;
};

test('a packed column pulls apart into separate bodies', () => {
  const o = [false, true].map((on) => {
    const w = field(on);
    for (let k = 0; k < 150; k++) put(w, 'goblin', 0, 20 + (k % 50) * 0.8, ((k * 7) % 11) * 0.4 - 2);
    run(w, 4);
    return overlap(w);
  });
  assert.ok(o[0].d30 > 0.5, `they do overlap without it: ${o[0].d30}`);
  assert.ok(o[1].d30 < 0.03, `sunk over 30% into another: ${o[1].d30}`);
});

test('a knot of bodies bursts apart smoothly: no step faster than a brisk walk', () => {
  const w = field(), ids = Array.from({ length: 60 }, (_, k) => put(w, 'goblin', 0, 40 + (k % 8) * 0.01, (k % 7) * 0.01));
  let fastest = 0;
  const px = ids.map((i) => w.eX[i]), pz = ids.map((i) => w.eZ[i]);
  run(w, 3, () => ids.forEach((i, k) => { fastest = Math.max(fastest, Math.hypot(w.eX[i] - px[k], w.eZ[i] - pz[k]) / DT); px[k] = w.eX[i]; pz[k] = w.eZ[i]; }));
  assert.ok(fastest < 13, `${fastest} m/s`);
  assert.ok(overlap(w).d50 < 0.05);
});

test('goblins part round an ogre: they pass it, never through it, and it barely budges', () => {
  const w = field(), P = { x: 0, z: 0, tx: 0, tz: 0 };
  const ogre = put(w, 'ogre', 0, 46, 0);
  const gang = Array.from({ length: 40 }, (_, k) => put(w, 'goblin', 0, 24 + (k >> 2) * 1.6, (k & 3) * 1.3 - 2));
  let closest = 9, drift = 0;
  run(w, 14, () => {
    for (const i of gang) if (w.eAlive[i]) closest = Math.min(closest, Math.hypot(w.eX[i] - w.eX[ogre], w.eZ[i] - w.eZ[ogre]) / (1.2 * w.eScale[ogre] + 0.6 * w.eScale[i]));
    drift = Math.max(drift, lateral(w, ogre));
  });
  assert.ok(closest > 0.6, `closest a goblin came: ${closest.toFixed(2)} of full spacing`);
  assert.ok(gang.every((i) => w.eS[i] > w.eS[ogre] + 2), 'all of them got past');
  assert.ok(drift < 1.2, `ogre pushed ${drift.toFixed(2)} m aside`);
});

test('full waves on every layout: everyone arrives, nobody falls, snaps back or leaves the road, and heavies stay clear', () => {
  for (let L = 0; L < 8; L++) {
    const w = field(true, 5, L), plan = planWave(13, 5);
    w.beginWave(5, 13); w.waveNo = 13; launchWave(w, plan);
    const n = w.spawnQueue.length;
    let t = 0, off = 0, heavy = 0, looks = 0;
    while (w.waveActive() && t < 420) {
      w.tick(DT); w.drain(); t += DT;
      if (Math.round(t / DT) % 200 === 0) {
        const o = overlap(w); if (o.heavies) { heavy += o.heavy; looks++; }
        for (let i = 0; i < w.eCount; i++) if (w.eAlive[i] && w.ePath[i] >= 0 && !w.eAir[i]) off = Math.max(off, lateral(w, i));
      }
    }
    assert.ok(!w.waveActive(), `layout ${L}: ${w.aliveCount} still out`);
    assert.ok(w.stats.leaked >= n, `layout ${L}: ${w.stats.leaked} of ${n} arrived`);
    assert.equal(w.falls, 0, `layout ${L}: fell`);
    assert.ok(w.snaps <= 1, `layout ${L}: watchdog fired ${w.snaps}`);
    assert.ok(off < 4.3, `layout ${L}: ${off.toFixed(1)} m from the middle of the road`);
    if (looks) assert.ok(heavy / looks < 0.2, `layout ${L}: heavies overlapped ${heavy / looks}`);
  }
});

test('a queue at a broken bridge packs up without anyone going over the edge', () => {
  const w = field(true, 3, 0);
  const b = w.map.bridges[0], road = w.map.paths.findIndex((p: any) => { for (let k = 0; k < p.pts.length; k += 2) if (Math.hypot(p.pts[k] - b.x, p.pts[k + 1] - b.z) < 2) return true; return false; });
  const p = w.map.paths[road]; let at = 0; for (let k = 0; k < p.pts.length / 2; k++) if (Math.hypot(p.pts[k * 2] - b.x, p.pts[k * 2 + 1] - b.z) < 2) { at = p.cum[k]; break; }
  for (let k = 0; k < 150; k++) put(w, 'goblin', road, at - 18 - (k / 4) * 1.0, (k & 3) * 1.3 - 2);
  w.collapseBridge(0);
  run(w, 15);
  assert.equal(w.falls, 0); assert.equal(w.snaps, 0); assert.equal(w.aliveCount, 150);
});

test('flyers mind only flyers, buried foes nobody', () => {
  const w = field();
  const g = put(w, 'goblin', 0, 40, 0), m = put(w, 'burrower', 0, 40, 0), f = w.spawn(ENEMY_INDEX.imp, 0), x = w.eX[g], z = w.eZ[g];
  w.eX[f] = w.eX[m] = x; w.eZ[f] = w.eZ[m] = z; w.eBuried[m] = 1;
  w.crowd.step(DT);
  assert.ok(w.eX[g] === x && w.eZ[g] === z, 'the goblin was left alone');
  w.eBuried[m] = 0; w.crowd.step(DT);
  assert.ok(w.eX[g] !== x || w.eZ[g] !== z, 'the burrower came up under it');
});

test('a marching crowd holds still inside: no shiver, and facing follows the road', () => {
  const w = field(true, 3);
  w.beginWave(3, 14); w.waveNo = 14; launchWave(w, planWave(14, 3)); run(w, 30);
  const n = w.eCount, px = w.eX.slice(), pz = w.eZ.slice(), py = w.eYaw.slice(), ser = w.eSerial.slice(), vx = new Float32Array(n), vz = new Float32Array(n), vy = new Float32Array(n);
  let steps = 0, back = 0, flips = 0, seen = false;
  run(w, 8, () => {
    for (let i = 0; i < n; i++) {
      if (!w.eAlive[i] || w.eSerial[i] !== ser[i]) continue;
      const dx = w.eX[i] - px[i], dz = w.eZ[i] - pz[i], dy = w.eYaw[i] - py[i];
      if (seen) { steps++; if (dx * vx[i] + dz * vz[i] < 0 && Math.hypot(dx, dz) > 0.01) back++; if (dy * vy[i] < 0 && Math.abs(dy) > 0.03 && Math.abs(vy[i]) > 0.03) flips++; }
      vx[i] = dx; vz[i] = dz; vy[i] = dy; px[i] = w.eX[i]; pz[i] = w.eZ[i]; py[i] = w.eYaw[i];
    }
    seen = true;
  });
  assert.ok(back / steps < 0.003, `steps that reverse: ${back / steps}`);
  assert.ok(flips / steps < 0.001, `facing flips: ${flips / steps}`);
});

test('the same seed plays out the same, crowd and all', () => {
  const go = () => { const w = field(true, 9); w.beginWave(9, 14); w.waveNo = 14; launchWave(w, planWave(14, 9)); run(w, 40); return [w.aliveCount, ...w.eX.slice(0, w.eCount), ...w.eZ.slice(0, w.eCount)]; };
  assert.deepEqual(go(), go());
});

test('a step leaves next to nothing for the garbage collector', () => {
  const w = field(true, 3);
  w.beginWave(3, 19); w.waveNo = 19; for (const s of [3, 4, 5]) launchWave(w, planWave(19, s)); run(w, 30); // one wave alone no longer packs 3,000
  assert.ok(w.aliveCount > 3000);
  for (let k = 0; k < 200; k++) w.crowd.step(DT); // let it compile
  let least = Infinity; // a collection in between makes a sample negative: skip those
  for (let k = 0; k < 40; k++) {
    const a = process.memoryUsage().heapUsed;
    for (let q = 0; q < 10; q++) w.crowd.step(DT);
    const kb = (process.memoryUsage().heapUsed - a) / 10240;
    if (kb >= 0) least = Math.min(least, kb);
  }
  assert.ok(least < 4 * w.aliveCount / 1000, // four bytes a foe: the harder horde packs three times as many as the 40 KB were meant for
    `${least.toFixed(0)} KB a step, for ${w.aliveCount} foes`);
});

test('cheap: 10,000 packed foes in a few milliseconds even on a busy machine', () => {
  const w = field(true, 3);
  for (let k = 0; k < 10000; k++) put(w, k % 40 ? 'goblin' : 'ogre', k % 3, 5 + ((k * 0.618) % 1) * 150, ((k * 7) % 23) * 0.2 - 2.2);
  const ms: number[] = [];
  for (let k = 0; k < 120; k++) { const a = performance.now(); w.crowd.step(DT); ms.push(performance.now() - a); }
  ms.sort((a, b) => a - b);
  assert.ok(ms[12] < 8, `${ms[12].toFixed(2)} ms`);
});
