// Whoever is thrown, however hard and whichever way: he comes down on ground, walks on, and is never sooner at the gate than if nobody had thrown him.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world';
import { CHASM_FLOOR, LAYOUTS, MAP_HALF, floorAt, generateMap } from '../src/sim/map';
import { ENEMY_TYPES } from '../src/sim/enemies';
import { mulberry32 } from '../src/sim/rng';

// flyers among them, whom nothing throws
const KINDS = ENEMY_TYPES.flatMap((d, i) => (!d.burrows && d.mass < 6 ? [i] : [])), N = 26;
/** 26 of them spread over the roads, thrown at random; and the same ones left alone */
function round(layout: number, seed: number, r: number) {
  const map = generateMap(seed * 3 + 2, 'barrows', layout), rnd = mulberry32(seed * 1000 + r);
  const plan = Array.from({ length: N }, (_, k) => { const p = Math.floor(rnd() * map.paths.length); return { type: KINDS[Math.floor(rnd() * KINDS.length)], p, s: 6 + (map.paths[p].length - 40) * (k + rnd()) / N, t: 0.5 + rnd() * 2, a: rnd() * 6.283, out: 2 + rnd() * 16, up: 4 + rnd() * 16 }; });
  const go = (thrown: boolean) => {
    const w = new World(map, 5), ids = plan.map((q) => { const i = w.spawn(q.type, q.p, 0, 1e4, q.s); w.eShield[i] = 0; return i; }), at = ids.map(() => 0), flew = ids.map(() => false), tried = ids.map(() => false), off = ids.map(() => 0);
    for (let k = 0; k < 400 * 30 && at.includes(0); k++) {
      if (thrown) plan.forEach((q, n) => { const i = ids[n]; if (!tried[n] && k / 30 >= q.t && !at[n]) { tried[n] = true; w.eLastTower[i] = -1; flew[n] = w.fling(i, Math.cos(q.a), Math.sin(q.a), q.out, q.up, 0); } });
      w.tick(1 / 30); w.events.length = 0; w.numbers.length = 0;
      ids.forEach((i, n) => {
        if (at[n]) return;
        if (!w.eAlive[i]) { at[n] = w.eY[i] > CHASM_FLOOR + 9 ? k / 30 : -1; return; } // at the gate, or down in the chasm
        assert.ok(Math.max(Math.abs(w.eX[i]), Math.abs(w.eZ[i])) < MAP_HALF, 'on the map');
        off[n] = flew[n] && !w.eAir[i] && Math.abs(w.eY[i] - floorAt(map, w.eX[i], w.eZ[i], w.eY[i] + 1.5)) > 2.5 ? off[n] + 1 / 30 : 0;
        assert.ok(off[n] < 1, `${LAYOUTS[layout].name}: inside the ground or above it for a second`);
      });
    }
    return { at, flew };
  };
  const free = go(false), t = go(true); let n = 0;
  plan.forEach((q, k) => {
    if (!t.flew[k]) return;
    n++; assert.notEqual(t.at[k], 0, `${LAYOUTS[layout].name}: ${ENEMY_TYPES[q.type].kind} never arrives`);
    if (t.at[k] > 0 && free.at[k] > 0) assert.ok(t.at[k] > free.at[k] - 1.7, `${LAYOUTS[layout].name}: ${ENEMY_TYPES[q.type].kind} thrown at ${q.s.toFixed(0)} m is ${(free.at[k] - t.at[k]).toFixed(1)} s early`);
  });
  return n;
}
test('thrown at random on every map: nobody is stranded, in the rock, off the map or sooner at the gate', () => {
  for (let l = 0; l < LAYOUTS.length; l++) assert.ok(round(l, 1, 0) > 10);
});
test('who falls 170 m of road ahead, from the top of The Descent to its foot, runs back up until he is as late as he would have been', () => { assert.ok(round(6, 7, 26) > 10); });
test('who runs back from a fall that put him ahead still does so after a second throw, a shove or a fright', () => {
  const map = generateMap(23, 'barrows', 6), kind = ENEMY_TYPES.findIndex((d) => d.kind === 'goblin'), left = (w: World, i: number) => map.paths[w.ePath[i]].length - w.eS[i];
  /** seconds until he is at the gate, thrown off the road at `s` and disturbed on his way back */
  const run = (s: number, side: number, then?: (w: World, i: number) => void) => {
    const w = new World(map, 5), i = w.spawn(kind, 0, 0, 1e4, s); let k = 0;
    const go = (until: () => boolean) => { while (k < 9000 && w.eAlive[i] && !until()) { w.tick(1 / 30); w.events.length = 0; k++; } };
    go(() => k === 10); const was = left(w, i);
    if (side) {
      const yaw = Math.atan2(w.eVx[i], w.eVz[i]) + side * 1.57; w.fling(i, Math.sin(yaw), Math.cos(yaw), 17, 12, 0);
      go(() => w.eAir[i] === 0); if (was - left(w, i) < 80) return 0;
      go(() => k % 30 === 0); then?.(w, i);
    }
    go(() => false); return w.eY[i] > CHASM_FLOOR + 9 ? k / 30 : 0;
  };
  let seen = 0;
  for (let s = 40; s < 260 && seen < 2; s += 6) for (const side of [1, -1]) {
    if (!run(s, side)) continue;
    const free = run(s, 0); seen++;
    for (const [what, then] of [['thrown again', (w: World, i: number) => { w.fling(i, 0, 0, 0, 12, 0); }], ['frightened', (w: World, i: number) => { (w as any).paintGround(w.eX[i], w.eY[i], w.eZ[i], 3, 'fire', 1, 0); }]] as const) assert.ok(run(s, side, then) > free - 1.7, `${what} at ${s} m: ${run(s, side, then).toFixed(1)} s, walking ${free.toFixed(1)} s`);
  }
  assert.ok(seen, 'somebody fell far ahead');
});
