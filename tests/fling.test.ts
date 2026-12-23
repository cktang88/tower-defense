// World.fling: the one way anything throws a body (Siege Orb, Boulder Cradle).
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world';
import { generateMap, pathPoint, CHASM_FLOOR, heightAt } from '../src/sim/map';
import { ENEMY_INDEX, type EnemyKind } from '../src/sim/enemies';

const map = generateMap(7, 'barrows');
const P = { x: 0, z: 0, tx: 0, tz: 0 };
function stand(kind: EnemyKind, s = 40, hpMul = 50) {
  const w = new World(map, 1), i = w.spawn(ENEMY_INDEX[kind], 0, 0, hpMul, s);
  w.eBuried[i] = 0; pathPoint(map.paths[0], s, P); w.eX[i] = P.x; w.eZ[i] = P.z;
  return { w, i };
}
/** tosses it once, straight along the road, and reports how high and how far it went and whether it walks on */
function toss(kind: EnemyKind, out = 9, up = 11) {
  const { w, i } = stand(kind), x = w.eX[i], z = w.eZ[i], y0 = w.eY[i];
  const flew = w.fling(i, -P.tx, -P.tz, out, up, 0);
  let high = 0, t = 0;
  while (t < 4 && (t < 0.1 || w.eAir[i])) { w.tick(1 / 60); t += 1 / 60; high = Math.max(high, w.eY[i] - y0); }
  const far = Math.hypot(w.eX[i] - x, w.eZ[i] - z), s = w.eS[i];
  for (let k = 0; k < 240; k++) w.tick(1 / 60);
  return { flew, high, far, on: w.eAlive[i] === 1 && w.eS[i] > s + 3 };
}

test('the lighter the body, the higher and further it flies; all of them walk on', () => {
  const g = toss('goblin'), o = toss('orc'), b = toss('burrower');
  assert.ok(g.flew && o.flew && b.flew);
  assert.ok(g.high > 1.8 && g.high < 3, `goblin ${g.high}`);
  assert.ok(g.high > o.high * 2 && o.high > b.high && b.high > 0.3, `${g.high} ${o.high} ${b.high}`);
  assert.ok(g.far > o.far && o.far > b.far);
  assert.ok(g.on && o.on && b.on, 'on their way again');
});
test('ogres and bosses give a step but never leave the ground, flyers are out of reach', () => {
  for (const k of ['ogre', 'juggernaut', 'boss'] as const) { const r = toss(k); assert.ok(!r.flew && r.high < 0.7, k); }
  const { w, i } = stand('imp');
  assert.equal(w.fling(i, 1, 0, 9, 11, 0), false);
});
test('nobody is juggled for ever: the delay limit ends it', () => {
  const { w, i } = stand('goblin', 40, 1e6);
  let n = 0, last = 0;
  for (let k = 0; k < 60 * 20; k++) { if (w.fling(i, 1, 0, 0, 11, 0)) n++; else if (!w.eAir[i] && w.eFury[i] > 0) last = 1; w.tick(1 / 60); }
  assert.ok(last === 1 && n < 16, `${n} throws in 20s`);
});
test('over the edge of the gorge it is gone', () => {
  const p = map.paths[0], br = map.bridges[0];
  let s = 0; for (let q = 0, bd = 1e9; q < p.length; q++) { pathPoint(p, q, P); const d = Math.hypot(P.x - br.x, P.z - br.z); if (d < bd) { bd = d; s = q; } }
  const { w, i } = stand('orc', s); w.eX[i] -= P.tz * 1.5; w.eZ[i] += P.tx * 1.5; // by the parapet
  assert.ok(heightAt(map, w.eX[i] - P.tz * 6, w.eZ[i] + P.tx * 6) < CHASM_FLOOR + 8, 'beside the bridge is the gorge');
  assert.ok(w.fling(i, -P.tz, P.tx, 14, 9, 0));
  for (let k = 0; k < 200 && w.eAlive[i]; k++) w.tick(1 / 60);
  assert.equal(w.eAlive[i], 0);
  assert.equal(w.stats.fellToDeath, 1);
});
