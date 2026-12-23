// The simpler shape of a tower: far fewer triangles for the shadow map, the same outline, and gone when its tower is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals } from '../tools/lightrender/env.mts';
import * as THREE from 'three/webgpu';
import { designTower } from '../src/render/structures/design';
import { instantiate, plainJob, addPlain } from '../src/render/structures/towers';
import { SHADOW_ONLY } from '../src/render/far';
import { runNow } from '../src/perf/scheduler';
import { shadowEvery } from '../src/perf/governor';

installGlobals();
const tris = (g: THREE.BufferGeometry): number => (g.index ? g.index.count : g.attributes.position.count) / 3;

test('towers cast their shadow from a simpler shape with the same outline', () => {
  let full = 0, plain = 0;
  for (const delivery of ['bolt', 'cannon', 'beam', 'harpoon', 'arc'] as const) {
    const design = designTower({ delivery, element: 'fire', mods: [] } as never, 5), inst = instantiate(design);
    const casts = inst.meshes.filter((m) => m.castShadow);
    runNow(plainJob(casts.map((m) => m.geometry), design.scale)); addPlain(inst);
    for (const m of casts) full += tris(m.geometry);
    for (const m of inst.meshes) if (m.castShadow) plain += tris(m.geometry);
    for (const { mesh, far } of inst.far!) {
      assert.ok(!mesh.castShadow && far.castShadow && far.layers.mask === 1 << SHADOW_ONLY, 'one of the two casts, and the camera sees the full one');
      const a = new THREE.Box3().setFromBufferAttribute(mesh.geometry.attributes.position as THREE.BufferAttribute), b = new THREE.Box3().setFromBufferAttribute(far.geometry.attributes.position as THREE.BufferAttribute);
      assert.ok(a.min.distanceTo(b.min) < 0.45 && a.max.distanceTo(b.max) < 0.45, `${delivery}: the outline moved`);
    }
  }
  assert.ok(plain < full * 0.6, `${plain} of ${full} triangles`);
});

test('from the play camera the shadow map is redrawn every second frame at most, close up as the setting says', () => {
  assert.equal(shadowEvery(1, 20), 1); assert.equal(shadowEvery(1, 52), 2); assert.equal(shadowEvery(5, 52), 5);
});
