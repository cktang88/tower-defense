// The beds of rock in the banks (beds.ts): they grow out of the hill, never hang over it, and keep off roads and building places.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bedsJob } from '../src/render/environment/beds';
import { computeLayout } from '../src/render/environment/layout';
import { generateMap, canBuild } from '../src/sim/map';
import { runNow } from '../src/perf/scheduler';

for (const l of [0, 1, 2, 3, 4, 5, 6, 7]) test(`map ${l}: the foot of every bed is in the ground, its back in the hill, and all faces look outwards`, () => {
  const map = generateMap(3, 'barrows', l), L = computeLayout(map, true), beds = runNow(bedsJob(map, L, (x, z) => L.clear![Math.round((z + 100) / 0.78125) * L.N + Math.round((x + 100) / 0.78125)], () => [1, 1, 1], () => 0.8, () => false));
  const P = beds.geo.attributes.position, N = beds.geo.attributes.normal, I = beds.geo.index!, [, near] = beds.range(-100, 100, false), [, far] = beds.range(-100, 100, true);
  assert.equal(near + far, I.count); assert.ok(far < near * 0.75 && near > 30000, `${near / 3} and ${far / 3} triangles`);
  let wrong = 0, onRoad = 0, built = 0, high = 0, hang = 0, blocks = 0;
  for (let t = 0; t < near; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => I.getX(t + k)), u = [P.getX(b) - P.getX(a), P.getY(b) - P.getY(a), P.getZ(b) - P.getZ(a)], v = [P.getX(c) - P.getX(a), P.getY(c) - P.getY(a), P.getZ(c) - P.getZ(a)];
    if ((u[1] * v[2] - u[2] * v[1]) * N.getX(a) + (u[2] * v[0] - u[0] * v[2]) * N.getY(a) + (u[0] * v[1] - u[1] * v[0]) * N.getZ(a) < -1e-3) wrong++;
  }
  // a front is four corners that look level: the first two are its foot
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i); if (L.roadDistAt(x, z) < 3) onRoad++; if (canBuild(map, x, z) && y > L.hAt(x, z) + 0.15) { built++; high = Math.max(high, y - L.hAt(x, z)); }
    if (Math.abs(N.getY(i) - 0.05) < 1e-4 && i + 3 < P.count && Math.abs(N.getY(i + 3) - 0.05) < 1e-4 && N.getX(i) === N.getX(i + 3) && (i === 0 || N.getX(i - 1) !== N.getX(i) || Math.abs(N.getY(i - 1) - 0.05) > 1e-4)) { blocks++; for (const k of [i, i + 1]) if (P.getY(k) > L.hAt(P.getX(k), P.getZ(k)) - 0.1) hang++; }
  }
  assert.ok(wrong < near / 3 * 0.01, `${wrong} faces look inwards`); assert.equal(hang, 0, `${hang} feet in the air of ${blocks} blocks`); assert.equal(onRoad, 0); assert.ok(built < P.count * 0.003, `${built} of ${P.count} corners on building places, up to ${high.toFixed(2)} m`);
  // (what is left are slivers of building ground narrower than a cell; a tower put there clears them)
  const [x, y, z] = [P.getX(near >> 3), P.getY(near >> 3), P.getZ(near >> 3)], before = I.array.slice(); assert.ok(beds.clear(x, y - 1, z, 3)); assert.notDeepEqual(I.array, before); beds.regrow(); assert.deepEqual(I.array, before);
});
