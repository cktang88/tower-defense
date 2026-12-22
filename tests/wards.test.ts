import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WardRings } from '../src/render/horde/wards';

test('a warband of shamans shares a few ward rings, a lone one keeps its own, and rings do not hop about', () => {
  const W = new WardRings(), pack = Array.from({ length: 48 }, (_, i) => [(i % 8) * 1.3, Math.floor(i / 8) * 1.3]);
  let last = '', changes = 0;
  for (let f = 0; f < 120; f++) {
    W.begin(); const on: number[] = [];
    pack.forEach(([x, z], i) => { if (W.show(i, x + f * 0.03 + Math.sin(f * 0.2 + i) * 0.2, z)) on.push(i); });
    if (W.show(99, 60, 0)) on.push(99);
    assert.ok(on.length <= 6 && on.includes(99), `${on.length} rings`);
    if (f > 0 && String(on) !== last) changes++;
    last = String(on);
  }
  assert.ok(changes < 6, `${changes} changes in two seconds`);
});
