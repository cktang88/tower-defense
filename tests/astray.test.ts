// A shot that comes down on bare rock is a small thud: no blast, no puddle. On the road, or beside an enemy, it bursts as always.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world';
import { floorAt, generateMap, heightAt, LAYOUTS, pathPoint, roadAt } from '../src/sim/map';
import { LEVELS } from '../src/game/levels';
import { ENEMY_INDEX } from '../src/sim/enemies';
import type { Recipe } from '../src/sim/components';

const P = { x: 0, z: 0, tx: 0, tz: 0 };
const orb: Recipe = { delivery: 'cannon', element: 'poison', mods: ['lingering', 'split'], when: 'none', what: 'nova' };
/** the piece of ground furthest from any road */
function wild(map: any) {
  let best = { x: 0, z: 0, d: 0 };
  for (let x = -70; x <= 70; x += 7) for (let z = -70; z <= 70; z += 7) {
    let d = 1e9; for (let a = -40; a <= 40; a += 4) for (let b = -40; b <= 40; b += 4) if (roadAt(map, x + a, z + b) > 0) d = Math.min(d, Math.hypot(a, b));
    if (d > best.d && d < 1e8) best = { x, z, d };
  }
  return best;
}
const setup = () => { const map = generateMap(3), w = new World(map, 1) as any; pathPoint(map.paths[0], 60, P); const t = w.placeTower(orb, P.x - P.tz * 8, P.z + P.tx * 8); w.events.length = 0; return { map, w, t }; };
const drop = (w: any, t: any, x: number, y: number, z: number) => { w.events.length = 0; const p = w.newProj(t, x, y, z, 0, 0, 0, 0); p.lobbed = true; const f = w.fields.length; w.impact(p, t, -1); return { kinds: w.events.map((e: any) => e.t) as string[], fields: w.fields.length - f }; };

test('bare rock: a thud, no blast, no puddle; the road and an enemy: a blast and a puddle', () => {
  const { map, w, t } = setup(), a = wild(map); assert.ok(a.d > 14, `${a.d} m from the road`);
  const y = heightAt(map, a.x, a.z), off = drop(w, t, a.x, y, a.z);
  assert.ok(off.kinds.includes('thud') && !off.kinds.includes('explode') && off.fields === 0, JSON.stringify(off));
  const on = drop(w, t, P.x, heightAt(map, P.x, P.z), P.z);
  assert.ok(on.kinds.includes('explode') && !on.kinds.includes('thud') && on.fields === 1, JSON.stringify(on));
  const i = w.spawn(ENEMY_INDEX.goblin, 0, 0, 1e6, 60); w.eX[i] = a.x + 1; w.eZ[i] = a.z; w.eY[i] = y; w.rebuildGrid?.(); w.tick(0);
  w.eX[i] = a.x + 1; w.eZ[i] = a.z; w.eY[i] = y;
  assert.equal(w.astray(a.x, y, a.z, 0.5), true); // nobody that close
});

test('a cliff right above the road is not the road', () => {
  const { map, w } = setup(); let seen = 0;
  for (let s = 10; s < 200; s += 5) for (const side of [-1, 1]) {
    pathPoint(map.paths[0], s, P); const x = P.x - P.tz * 9 * side, z = P.z + P.tx * 9 * side, y = heightAt(map, x, z);
    if (y - heightAt(map, P.x, P.z) > 6 && roadAt(map, x, z) === 0) { seen++; assert.equal(w.astray(x, y, z, 4), true, `at ${s} m`); }
    assert.equal(w.astray(P.x, heightAt(map, P.x, P.z), P.z, 1), false, `the road at ${s} m`);
  }
  console.log(`# ${seen} cliffs tried`);
});

test('no road of any map counts as astray, across the full width enemies walk, on both storeys', () => {
  const maps: [string, any][] = LAYOUTS.flatMap((l, i) => [3, 11, 29].map((seed): [string, any] => [`${l.name}, seed ${seed}`, generateMap(seed, 'barrows', i)]));
  for (const l of LEVELS) maps.push([`level ${l.id}`, generateMap(l.seed, l.biome, l.layout, l.roads)]);
  let decks = 0;
  for (const [name, map] of maps) {
    const w = new World(map, 1) as any;
    for (const p of map.paths) for (let k = 0; k < p.cum.length; k++) {
      if (p.lvl[k]) decks++;
      pathPoint(p, p.cum[k], P);
      for (const o of [-2.3, -1.2, 0, 1.2, 2.3]) { // World.eLane: nobody walks further out than 2.3 m
        const x = P.x - P.tz * o, z = P.z + P.tx * o;
        assert.equal(w.astray(x, floorAt(map, x, z, p.y[k] + 1), z, 0.5), false, `${name}: road ${p.id}, ${p.cum[k].toFixed(0)} m along, ${o} m from its middle, storey ${p.lvl[k]}`);
      }
    }
  }
  assert.ok(decks > 100, 'upper storeys were among them');
});
