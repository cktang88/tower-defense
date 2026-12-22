// Flat pieces on the land: foot shadows and shock rings follow it, so no half of them is cut off inside a slope.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { packLean, LEAN, LEAN_ROW } from '../src/render/horde/lean';
import { follows, setLand } from '../src/render/fx/land';
import { generateMap, heightAt } from '../src/sim/map';

const map = generateMap(3, 'barrows');
test('a foot shadow stays with the land under its rim', () => {
  let flat = 0, lean = 0, n = 0;
  for (let x = -70; x <= 70; x += 7) for (let z = -70; z <= 70; z += 7) {
    const y = heightAt(map, x, z), w = Math.fround(packLean(map, x, y, z)); if (y < 0) continue;
    const row = Math.round(w / LEAN_ROW), sx = row / LEAN, sz = (w - row * LEAN_ROW) / LEAN;
    assert.ok(Math.abs(sx) <= 1.2 && Math.abs(sz) <= 1.2);
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const h = heightAt(map, x + a, z + b); if (Math.abs(h - y) > 1.5) continue; n++; flat += Math.abs(h - y); lean += Math.abs(h - y - sx * a - sz * b); }
  }
  assert.ok(n > 300); assert.ok(lean < flat * 0.4, `off by ${(lean / n).toFixed(3)} m on average, level by ${(flat / n).toFixed(3)} m`);
  assert.equal(packLean(null, 0, 0, 0), 0); assert.equal(packLean(map, 0, heightAt(map, 0, 0) + 5, 0), 0, 'level on a bridge');
});
test('a shock ring follows the land, but stays level on a bridge, on a roof and before there is a map', () => {
  const T = new Float32Array(2), y = heightAt(map, 30, -52);
  follows(30, y, -52, 6, T, 0); assert.equal(T[0], 0);
  setLand(map); follows(30, y + 0.1, -52, 6, T, 0);
  assert.ok(T[0] >= 6 && Math.abs(T[1] - y) < 1e-3);
  follows(30, y + 5, -52, 6, T, 0); assert.equal(T[0], 0);
});
