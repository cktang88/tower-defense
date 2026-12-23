import test from 'node:test';
import assert from 'node:assert/strict';
import { generateMap, mapAhead } from '../src/sim/map';

test('a map made in slices is the same map, is handed out once, and only for the same question', () => {
  for (const [seed, layout, roads] of [[7, 0, [2]], [11, undefined, undefined], [5, 8, undefined]] as [number, number | undefined, number[] | undefined][]) {
    const plain = generateMap(seed, 'barrows', layout, roads);
    let slices = 0; for (const g = mapAhead(seed, 'barrows', layout, roads); !g.next().done;) slices++;
    assert.ok(slices > 5);
    const other = generateMap(seed + 1, 'barrows', layout, roads), ahead = generateMap(seed, 'barrows', layout, roads);
    assert.notDeepEqual(other.heights, plain.heights); assert.deepEqual(ahead.heights, plain.heights); assert.deepEqual(ahead.roadMask, plain.roadMask); assert.equal(JSON.stringify(ahead), JSON.stringify(plain));
    assert.notEqual(generateMap(seed, 'barrows', layout, roads), ahead, 'the next run gets its own');
  }
});
