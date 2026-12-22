import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hypot2 } from '../src/sim/fmath';
import { generateMap, pathPoint, pathPointHint } from '../src/sim/map';

/** how hypot2 was first written: V8's own way, scaled by the larger one */
function plain(a: number, b: number): number {
  a = Math.abs(a); b = Math.abs(b);
  if (a === Infinity || b === Infinity) return Infinity;
  if (a !== a || b !== b) return NaN;
  const m = a > b ? a : b;
  if (m === 0) return 0;
  const x = a / m, y = b / m;
  return Math.sqrt(x * x + y * y) * m;
}

test('hypot2 gives the same bits as the plain way, for ordinary and for odd numbers', () => {
  const odd = [0, -0, 1, -1, 1e-320, -5e-324, 1e-160, 1e160, 1.7e308, -1.7e308, Infinity, -Infinity, NaN, 3, 4];
  for (const a of odd) for (const b of odd) assert.ok(Object.is(hypot2(a, b), plain(a, b)), `${a}, ${b}: ${hypot2(a, b)} for ${plain(a, b)}`);
  let s = 12345;
  const rnd = (): number => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return s / 4294967296; };
  for (let k = 0; k < 200000; k++) {
    const a = (rnd() - 0.5) * 10 ** (rnd() * 12 - 6), b = (rnd() - 0.5) * 10 ** (rnd() * 12 - 6);
    if (!Object.is(hypot2(a, b), plain(a, b))) assert.fail(`${a}, ${b}`);
  }
});

test('the stored direction of a road is the one worked out from its points', () => {
  for (const seed of [3, 4, 5]) for (const p of generateMap(seed).paths) {
    const a = { x: 0, z: 0, tx: 0, tz: 0 }, b = { x: 0, z: 0, tx: 0, tz: 0 };
    for (let s = -2, g = 0; s < p.length + 2; s += 0.37) {
      pathPoint(p, s, a); g = pathPointHint(p, s, b, g);
      assert.deepEqual(a, b);
      assert.ok(p.dir[g * 2] === a.tx && p.dir[g * 2 + 1] === a.tz);
    }
  }
});
