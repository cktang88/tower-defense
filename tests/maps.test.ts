// Map layouts: every layout's roads are valid, buildable, walkable and deterministic. Pure maths, no rendering.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateMap, canBuild, heightAt, pathPoint, pathSeg, LAYOUTS, LAYOUT_NAMES, layoutIndex, FORTRESS, MAP_HALF, type MapData } from '../src/sim/map';
import { World } from '../src/sim/world';
import { planWave, launchWave } from '../src/sim/waves';
import { AFFIX } from '../src/sim/enemies';

const SEEDS = [3, 11];
const GATE = { x: 0, z: -66 };
const fd = (x: number, z: number) => Math.hypot(x - FORTRESS.x, z - FORTRESS.z);
const nearBridge = (map: MapData, x: number, z: number, r = 14) => map.bridges.some((b) => Math.hypot(b.x - x, b.z - z) < r);

test('there are at least 7 named layouts and seeds pick among them', () => {
  assert.ok(LAYOUTS.length >= 7);
  assert.equal(LAYOUT_NAMES.length, LAYOUTS.length);
  for (const L of LAYOUTS) assert.ok(L.blurb.length > 20 && L.hpMul > 0.5 && L.hpMul < 2);
  const seen = new Set<number>();
  for (let s = 2; s < 400; s++) seen.add(layoutIndex(s));
  assert.equal(seen.size, LAYOUTS.length, 'every layout is reachable from a seed');
  assert.equal(generateMap(3, 'barrows', 4).layout, 4);
  assert.equal(generateMap(3, 'barrows', LAYOUTS.length + 1).layout, 1, 'out-of-range layouts wrap');
});

for (let L = 0; L < LAYOUTS.length; L++) for (const seed of SEEDS) {
  const name = `${LAYOUT_NAMES[L]} (seed ${seed})`;

  test(`${name}: roads are finite, inside the board, start at the rim and end at the gate`, () => {
    const map = generateMap(seed, 'barrows', L);
    assert.ok(map.paths.length >= 2);
    for (const p of map.paths) {
      const n = p.pts.length / 2;
      for (let i = 0; i < n; i++) {
        const x = p.pts[i * 2], z = p.pts[i * 2 + 1];
        assert.ok(Number.isFinite(x) && Number.isFinite(z));
        assert.ok(Math.abs(x) <= MAP_HALF - 0.5 && Math.abs(z) <= MAP_HALF - 0.5, `inside board ${x},${z}`);
        if (i) assert.ok(p.cum[i] > p.cum[i - 1], 'arc length strictly increases');
        // only the last stretch may climb onto the fortress plateau, and only through the gate
        if (fd(x, z) < FORTRESS.r + 10) assert.ok(p.cum[i] > p.length - 20 && Math.abs(x) < 4, `path ${p.id} touches the plateau off the gate at ${x.toFixed(1)},${z.toFixed(1)}`);
      }
      assert.ok(Math.max(Math.abs(p.spawn.x), Math.abs(p.spawn.z)) >= 88, 'the rift opens at the map edge');
      assert.ok(Math.hypot(p.pts[n * 2 - 2] - GATE.x, p.pts[n * 2 - 1] - GATE.z) < 1, 'ends at the gate');
      assert.ok(p.length > 150 && p.length < 560, `length ${p.length.toFixed(0)}`);
    }
  });

  test(`${name}: roads are not too steep and every chasm crossing has a bridge`, () => {
    const map = generateMap(seed, 'barrows', L);
    const P = { x: 0, z: 0, tx: 0, tz: 0 };
    for (const p of map.paths) {
      let prev = heightAt(map, p.spawn.x, p.spawn.z);
      for (let s = 2; s < p.length - 16; s += 2) {
        pathPoint(p, s, P);
        const h = map.over ? p.y[pathSeg(p, s)] : heightAt(map, P.x, P.z); // of its own storey
        if (h < -10) assert.ok(nearBridge(map, P.x, P.z, 13), `path ${p.id} over the chasm without a bridge at s=${s}`);
        else if (!nearBridge(map, P.x, P.z)) assert.ok(Math.abs(h - prev) / 2 < 0.5, `path ${p.id} grade ${((h - prev) / 2).toFixed(2)} at s=${s} (${P.x.toFixed(0)},${P.z.toFixed(0)})`);
        prev = h;
      }
    }
  });

  test(`${name}: there is ground to build on along every road`, () => {
    const map = generateMap(seed, 'barrows', L);
    const P = { x: 0, z: 0, tx: 0, tz: 0 };
    for (const p of map.paths) {
      let ok = 0, all = 0;
      for (let s = 10; s < p.length - 20; s += 8) {
        pathPoint(p, s, P);
        if (nearBridge(map, P.x, P.z, 12) || (map.over && heightAt(map, P.x, P.z) < -10) || Math.max(Math.abs(P.x), Math.abs(P.z)) > 84) continue;
        all++;
        let found = false;
        for (let r = 5; r <= 13 && !found; r += 2) for (let a = 0; a < 16 && !found; a++) {
          if (canBuild(map, P.x + Math.cos(a * 0.3927) * r, P.z + Math.sin(a * 0.3927) * r)) found = true;
        }
        if (found) ok++;
      }
      assert.ok(ok / all > 0.85, `path ${p.id}: ${ok}/${all} road samples have a build spot within 13 m`);
    }
  });

  test(`${name}: a full wave marches along its roads to the gate with nobody stuck`, () => {
    const map = generateMap(seed, 'barrows', L);
    const w = new World(map, seed);
    w.heroEnabled = false;
    // nobody defends, so the Heart falls to 35% mid-wave; its Last Stand shockwave throws foes ~14 m
    // back up the road, which is not a marching fault. Keep it out so the 6 m limit binds everyone.
    w.lastStandUsed = true;
    const plan = planWave(4, seed);
    launchWave(w, plan);
    const P = { x: 0, z: 0, tx: 0, tz: 0 };
    let t = 0, maxOff = 0, snaps = 0;
    while (w.waveActive() && t < 400) {
      w.tick(1 / 20); w.drain(); t += 1 / 20;
      for (let i = 0; i < w.eCount; i++) {
        if (!w.eAlive[i] || w.ePath[i] < 0 || w.eAir[i]) continue;
        pathPoint(map.paths[w.ePath[i]], w.eS[i], P);
        maxOff = Math.max(maxOff, Math.hypot(P.x - w.eX[i], P.z - w.eZ[i]));
        if (w.eStuck[i] > 4) snaps++;
      }
    }
    assert.ok(!w.waveActive(), `wave finished (t=${t.toFixed(0)} s, alive ${w.aliveCount})`);
    // Splitter elites burst into 4 goblins when they die, so they can add up to 4 bodies each
    const splitters = plan.groups.filter((g) => g.affix & AFFIX.splitter).reduce((n, g) => n + g.count, 0);
    const seen = w.stats.leaked + w.stats.kills;
    assert.ok(seen >= plan.total && seen <= plan.total + 4 * splitters, `every enemy reached the gate or died (${seen} of ${plan.total} + ${splitters} splitters)`);
    assert.ok(maxOff < 6, `walkers stay on their road (max ${maxOff.toFixed(1)} m off)`);
    assert.equal(snaps, 0, 'nobody stalls for 4 s');
  });
}

test('layouts are deterministic per seed and layout', () => {
  for (let L = 0; L < LAYOUTS.length; L++) {
    const a = generateMap(5, 'barrows', L), b = generateMap(5, 'barrows', L);
    assert.deepEqual(a.heights, b.heights);
    assert.deepEqual(a.paths.map((p) => p.pts), b.paths.map((p) => p.pts));
    const run = () => {
      const w = new World(generateMap(5, 'barrows', L), 5);
      launchWave(w, planWave(2, 5));
      for (let k = 0; k < 600; k++) w.tick(1 / 30);
      return `${w.stats.leaked} ${w.aliveCount} ${Array.from(w.eX.slice(0, 40)).map((v) => v.toFixed(3)).join(',')}`;
    };
    assert.equal(run(), run());
  }
  // the default layout follows the seed
  assert.equal(generateMap(9).layout, layoutIndex(9));
});
