// The search for the road beside a place skips what cannot be nearer. It must find exactly what a look at every step finds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateMap, pathPoint, pathSeg, LEVEL_GAP } from '../src/sim/map';
import { World } from '../src/sim/world';
import { hypot2 } from '../src/sim/fmath';

test('roadNextTo finds what a look at every 1.5 m of road finds', () => {
  let decks = 0, turned = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const map = generateMap(seed), w = new World(map, seed) as any, P = { x: 0, z: 0, tx: 0, tz: 0 }, flat = map.over === null;
    if (!flat) decks++;
    let u = seed * 7919; const rnd = () => ((u = (u * 48271) % 2147483647) / 2147483647);
    for (let n = 0; n < 250; n++) {
      const own = Math.floor(rnd() * map.paths.length), road = map.paths[own], i = w.spawn(0, own, 0, 1, rnd() * (road.length - 1));
      if (i < 0) continue;
      const far = n % 5 === 0 ? 160 : 40, x = w.eX[i] + (rnd() - 0.5) * far, z = w.eZ[i] + (rnd() - 0.5) * far, y = w.eY[i] + (n % 3 ? 0 : (rnd() - 0.5) * 20), lvl = n % 4 ? w.eLvl[i] : 0;
      let bp = -1, bs = 0, bd = 1e9;
      map.paths.forEach((p, k) => {
        if (flat && k !== own) return;
        for (let s = 0; s < p.length; s += 1.5) {
          pathPoint(p, s, P); const g = pathSeg(p, s);
          if (!(flat || Math.abs(p.y[g] - y) <= LEVEL_GAP || (p.lvl[g] === lvl && p.lvl[g] !== 1))) continue;
          const d = hypot2(P.x - x, P.z - z) + (k === own ? 0 : 8) + (Math.abs(s - w.eS[i]) > 30 ? 3 : 0);
          if (d < bd) { bd = d; bp = k; bs = s; }
        }
      });
      assert.equal(w.roadNextTo(i, x, y, z, lvl), bp >= 0);
      assert.deepEqual([w.byRoad, w.byS], [bp, bs], `seed ${seed} try ${n}`);
      if (bp !== own || Math.abs(bs - w.eS[i]) > 30) turned++;
      w.eAlive[i] = 0;
    }
  }
  assert.ok(turned > 20, `another road or another turn was nearest ${turned} times`); assert.ok(decks > 0, 'a map with decks was among them');
});
