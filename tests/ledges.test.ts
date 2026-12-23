// The broken banks (ledges.ts) and the firs and outcrops by the roads (props.ts): only the drawn land changes, and never where somebody walks or builds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { buildProps } from '../src/render/environment/props';
import { computeLayout } from '../src/render/environment/layout';
import { shownOf } from '../src/render/environment/cull';
import { generateMap, canBuild } from '../src/sim/map';
import { BIOMES } from '../src/render/environment/biomes';
import { atHour, hourOf } from '../src/render/environment/hours';

test('roads and building places stay as the sim has them, and the sim keeps its own heights', () => {
  for (const l of [0, 5]) {
    const map = generateMap(3, 'barrows', l), before = map.heights.slice(), A = computeLayout(map), L = computeLayout(map, true); let moved = 0, bad = 0, places = 0;
    assert.deepEqual(map.heights, before); assert.equal(A.clear, null);
    for (let x = -97; x < 97; x += 0.7) for (let z = -97; z < 97; z += 0.7) {
      const d = Math.abs(L.hAt(x, z) - A.hAt(x, z)); if (d > 0.3) moved++; assert.ok(d < 1.3);
      if (L.roadDistAt(x, z) < 4) assert.ok(d < 0.05, `road ${x} ${z}: ${d}`);
      if (canBuild(map, x, z)) { places++; if (d > 0.1) bad++; }
    }
    assert.ok(moved > 3000, `${moved}`); assert.ok(bad <= places * 0.0002, `${bad} of ${places}`); // slivers narrower than a cell
  }
});

test('firs by the roads stand on no building place, and draw back when the camera looks past them at a road or a tower', () => {
  const map = generateMap(3, 'barrows', 0), S = atHour(BIOMES.barrows, hourOf('barrows', 0)), props = buildProps(computeLayout(map, true), map, S, [], true), firs = props.objects.find((o) => o.name === 'firs') as THREE.Mesh & { instanceMatrix: THREE.InstancedBufferAttribute };
  const M = firs.instanceMatrix.array.slice(), n = M.length / 16; assert.ok(n > 80, `${n}`);
  for (let i = 0; i < n; i++) assert.ok(!canBuild(map, M[i * 16 + 12], M[i * 16 + 14]));
  for (const name of ['outcrops-0', 'outcrops-1']) assert.ok(props.objects.some((o) => o.name === name));
  const cam = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 2000), count = (turn: number): number => { let all = 0; for (const [x, z] of [[-40, -30], [0, -30], [40, -30]]) { cam.position.set(x + Math.sin(turn) * 35, 60, z + Math.cos(turn) * 35); cam.lookAt(x, 5, z); cam.updateMatrixWorld(); props.see(cam); all += firs.visible ? shownOf(firs as never) : 0; } return all; };
  const front = count(0), back = count(Math.PI); assert.ok(front > 30 && back < front, `${front} from the front, ${back} from behind`);
  for (let i = 0; i < n; i += 4) props.clearArea(M[i * 16 + 12], M[i * 16 + 14] - 9, 2); const cleared = count(0); assert.ok(cleared < front); // towers behind every fourth
  props.regrow(); assert.equal(count(0), front);
  assert.ok(!buildProps(computeLayout(map), map, S, [], false).objects.some((o) => /^(firs|outcrops)/.test(o.name)), 'Low keeps the plain land');
});
