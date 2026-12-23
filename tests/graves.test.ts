// Graves are dug where the ground is level: none hangs over a slope or sinks into rock.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { build } from '../tools/maps/audit.mts';
import { heightAt } from '../src/sim/map';

test('all stones of a grave group stand on the ground, on every map', () => {
  for (let l = 0; l < 8; l++) {
    const { objects, map } = build(l, 'barrows') as any, m = new THREE.Matrix4(); let n = 0;
    for (const o of objects) if (/^graves-/.test(o.name)) for (let i = 0; i < o.capacity; i++) {
      m.fromArray(o.instanceMatrix.array, i * 16); const e = m.elements, y = heightAt(map, e[12], e[14]); n++;
      for (const [x, z] of [[-1.6, -1], [1.6, -1], [-1.6, 1], [1.6, 1]]) { const p = new THREE.Vector3(x, 0, z).applyMatrix4(m), d = p.y - heightAt(map, p.x, p.z); assert.ok(Math.abs(d) < 0.7, `map ${l}: a stone at ${p.x.toFixed(0)}, ${p.z.toFixed(0)} is ${d.toFixed(2)} m off the ground (${y.toFixed(1)})`); }
    }
    assert.ok(n >= 5, `map ${l} has only ${n} grave groups`);
  }
});
