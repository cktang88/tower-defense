// The weather over burning, frozen, poisoned ... ground (src/render/fx/air.ts): what it covers is what works, and it is cheap.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Air, AIR } from '../src/render/fx/air';
import { boilGeometry } from '../src/render/fx/boil';

const SIDE = 200, HALF = 100;
let seed = 5; const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
/** metres inside, as the shader reads it: between the four texels round a place */
function depth(a: Air, kind: number, x: number, z: number): number {
  const u = x + HALF - 0.5, v = z + HALF - 0.5, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, at = (p: number, q: number): number => a.bytes[((kind * SIDE + q) * SIDE + p) * 2];
  return (((at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g) / 255) * 6 - 1;
}
const covered = (a: Air): Set<string> => { const s = new Set<string>(), D = a.pool.data; for (let k = 0; k < a.pool.count; k++) s.add(`${D[k * 8 + 3]} ${D[k * 8]} ${D[k * 8 + 2]}`); return s; };

test('the weather ends where the ground stops working, also where fields run together', () => {
  const a = new Air(); a.begin(0);
  const F = [[0, 0, 3.4], [4, 1, 3], [30.3, 12.7, 2.5]]; for (const [x, z, r] of F) a.disc(AIR.VENOM, x, 0, z, r, 1);
  a.end();
  for (const [x, z, r] of F) for (let k = 0; k < 40; k++) {
    const w = k * 0.157, px = x + Math.cos(w) * r, pz = z + Math.sin(w) * r; if (F.some(([X, Z, R]) => (X !== x || Z !== z) && Math.hypot(px - X, pz - Z) < R + 1)) continue;
    assert.ok(Math.abs(depth(a, AIR.VENOM, px, pz)) < 0.2, `${depth(a, AIR.VENOM, px, pz).toFixed(2)} m off at the border`);
  }
  assert.ok(depth(a, AIR.VENOM, 2, 0.5) > 1.2, 'no seam where two meet');
});

test('a tile lies wherever something shows, so no straight edge of a tile can', () => {
  const a = new Air(); a.begin(0); const F = Array.from({ length: 40 }, () => [rnd() * 150 - 75, rnd() * 150 - 75, 2 + rnd() * 3]);
  for (const [x, z, r] of F) a.disc(AIR.VENOM, x, 0, z, r, 0.4 + rnd() * 0.6); a.end();
  const tiles = covered(a); let shown = 0;
  for (let x = -80; x < 80; x += 0.37) for (let z = -80; z < 80; z += 0.41) if (depth(a, AIR.VENOM, x, z) > -0.45) { shown++; assert.ok(tiles.has(`${AIR.VENOM} ${Math.floor(x / 2) * 2} ${Math.floor(z / 2) * 2}`), `nothing lies at ${x}, ${z}`); }
  assert.ok(shown > 1000);
});

test('it dies from the border inwards, and nothing is left behind', () => {
  const a = new Air(), at = (env: number): number => { a.begin(0); a.disc(AIR.VENOM, 0, 0, 0, 3, env); a.end(); return depth(a, AIR.VENOM, 2, 0); };
  assert.ok(at(1) > at(0.6) && at(0.6) > at(0.3) && at(0.3) < 0);
  a.begin(1); a.end(); assert.equal(a.pool.count, 0); assert.ok(a.bytes.every((b) => b === 0));
});

test('sixty fields cost little: one draw, a millisecond or two of work', () => {
  const a = new Air(), F = Array.from({ length: 60 }, () => [rnd() * 60 - 30, rnd() * 60 - 30, 3]); let ms = Infinity;
  for (let n = 0; n < 20; n++) { const t = process.cpuUsage(); a.begin(n); for (const [x, z, r] of F) a.disc(AIR.VENOM, x, 0, z, r, 1); a.end(); ms = Math.min(ms, process.cpuUsage(t).user / 1000); }
  console.log(`# 60 fields: ${ms.toFixed(2)} ms, ${a.pool.count} tiles of 8 triangles; a bubble has ${boilGeometry().index!.count / 3}`);
  assert.ok(ms < 4); assert.ok(a.pool.count * 8 < 40000);
});
