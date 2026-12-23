// Nothing on a map may stand, hang or sink where the rules say otherwise. The measuring itself is in tools/maps/audit.mts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LAYOUTS, canBuild, floorOf, generateMap, heightAt, pathPoint } from '../src/sim/map';
import { World } from '../src/sim/world';
import { ENEMY_INDEX } from '../src/sim/enemies';
import { build, faults } from '../tools/maps/audit.mts';
import { computeLayout } from '../src/render/environment/layout';

const P = { x: 0, z: 0, tx: 0, tz: 0 };
test('over every bridge the road runs down its middle and lies on its stones', () => {
  let bridges = 0;
  for (const seed of [3, 7, 11, 20]) for (let l = 0; l < LAYOUTS.length; l++) {
    const map = generateMap(seed, 'barrows', l), L = computeLayout(map); bridges += L.bridges.length;
    for (const b of L.bridges) for (const p of map.paths) for (let s = 0; s < p.length; s += 0.5) {
      pathPoint(p, s, P); const t = (P.x - b.x) * b.dx + (P.z - b.z) * b.dz, off = (P.x - b.x) * b.dz - (P.z - b.z) * b.dx;
      if (Math.abs(P.z - map.chasmZ(P.x)) > map.chasmHalfWidth(P.x) || Math.abs(off) > 6 || t < b.t0 || t > b.t1 || p.lvl[Math.round(s / p.length * (p.lvl.length - 1))]) continue;
      assert.ok(Math.abs(off) < 0.9, `${LAYOUTS[l].name}, seed ${seed}: ${off.toFixed(1)} m beside the middle at ${P.x.toFixed()}, ${P.z.toFixed()}`);
      for (const u of [-2.3, 0, 2.3]) { const up = heightAt(map, P.x + b.dz * u, P.z - b.dx * u) - b.deckY(t); assert.ok(Math.abs(up) < 0.3, `${LAYOUTS[l].name}, seed ${seed}: feet ${up.toFixed(2)} m off the stones at ${P.x.toFixed()}, ${P.z.toFixed()}`); }
    }
  }
  assert.ok(bridges > 40);
});

test('nothing stands in a road or where a tower can stand, no feet hang or sink, nobody flies into a hill', () => {
  for (let l = 0; l < LAYOUTS.length; l++) {
    const b = build(l, (['barrows', 'frost', 'inferno'] as const)[l % 3]); // the ground and the roads are the same in every land
    // n counts quarter square metres: a stone's edge or a lamp's foot over the border of a lane is no fault
    const bad = faults(b).filter((f) => !/leaves/.test(f.who) && (/ground/.test(f.what) || f.n > (/feet/.test(f.what) ? 3 : 12)));
    assert.deepEqual(bad.map((f) => `${f.what}: ${f.who} ${f.n}x, ${f.at}`), [], LAYOUTS[l].name);
  }
});

test('a shot clears the edge of the hill its own tower stands on', () => {
  for (const [l, x, z] of [[0, -72, 56], [7, 32, 60], [0, -36, -56]]) {
    const w = new World(generateMap(3, 'barrows', l), 5); assert.ok(canBuild(w.map, x, z)); const t = w.placeTower({ delivery: 'bolt', element: 'fire', mods: [], when: 'none', what: 'nova' }, x, z);
    for (let k = 0; k < 30; k++) w.spawn(ENEMY_INDEX.goblin, k % w.map.paths.length, k * 0.5, 1e5);
    for (let k = 0; k < 60 * 90; k++) { w.tick(1 / 60); w.events.length = 0; }
    assert.ok(t.shotCounter > 40 && t.damageDealt > t.shotCounter * 8, `${LAYOUTS[l].name}: ${t.shotCounter} shots did ${Math.round(t.damageDealt)}`);
  }
});

test('a tower on a slope is built up to it: the hill behind never stands higher than its plinth', () => {
  const map = generateMap(3, 'barrows', 0); let raised = 0, n = 0;
  for (let x = -85; x < 86; x += 3) for (let z = -85; z < 86; z += 3) if (canBuild(map, x, z)) {
    const y = floorOf(map, x, z); n++; if (y > heightAt(map, x, z) + 0.3) raised++;
    for (let a = 0; a < 12; a++) assert.ok(heightAt(map, x + Math.cos(a * Math.PI / 6) * 1.5, z + Math.sin(a * Math.PI / 6) * 1.5) < y + 0.7);
  }
  assert.ok(raised > n * 0.1 && raised < n * 0.5, `${raised} of ${n}`);
});
