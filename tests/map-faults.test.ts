// Nothing on a map may stand, hang or sink where the rules say otherwise. The measuring itself is in tools/maps/audit.mts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LAYOUTS, generateMap, heightAt, pathPoint } from '../src/sim/map';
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
