// Stones and long grass beside the roads (props.ts): there on High, not on Low, never on a road, and everything else stays where it was.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { buildProps } from '../src/render/environment/props';
import { computeLayout } from '../src/render/environment/layout';
import { generateMap } from '../src/sim/map';
import { BIOMES } from '../src/render/environment/biomes';
import { atHour, hourOf } from '../src/render/environment/hours';
import { cobblesGeo, dryGeo } from '../src/render/environment/propGeo';

test('High has them along the roads, Low has none, and the woods do not move', () => {
  const map = generateMap(3, 'barrows', 0), L = computeLayout(map), S = atHour(BIOMES.barrows, hourOf('barrows', 0));
  const by = (shadows: boolean): Map<string, Float32Array> => new Map(buildProps(L, map, S, [], shadows).objects.filter((o) => 'instanceMatrix' in o).map((o) => [o.name, ((o as THREE.InstancedMesh).instanceMatrix.array as Float32Array).slice()]));
  const high = by(true), low = by(false), M = high.get('cobbles')!; let n = 0;
  for (let i = 0; i < M.length; i += 16) if (M[i + 15] && M[i + 5]) { n++; assert.ok(L.roadDistAt(M[i + 12], M[i + 14]) >= 3.8); }
  assert.ok(n > 200 && n <= 900, `${n} heaps of stones`); assert.ok(high.has('tufts')); assert.ok(!low.has('cobbles') && !low.has('tufts'));
  for (const name of ['pines', 'grass', 'boulders']) if (low.has(name)) assert.deepEqual(high.get(name), low.get(name), name);
  assert.ok(cobblesGeo(S, 1).getAttribute('position').count / 3 <= 190); assert.ok(dryGeo(1).getAttribute('position').count / 3 <= 45);
});
