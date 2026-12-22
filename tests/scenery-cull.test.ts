import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { SceneryCull, coarse } from '../src/render/environment/cull';

const cam = (d: number) => { const c = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 900); c.position.set(0, Math.sin(0.98) * d, Math.cos(0.98) * d); c.lookAt(0, 0, 0); return c; };

test('only scenery in view is drawn, all of it comes back, and cleared pieces stay gone', () => {
  const mesh = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 4, 8), new THREE.MeshBasicMaterial(), 1100), m = new THREE.Matrix4();
  for (let i = 0; i < 1100; i++) mesh.setMatrixAt(i, m.makeTranslation(((i * 37) % 180) - 90, 0, ((i * 59) % 180) - 90));
  const C = new SceneryCull(); C.add(mesh);
  C.update(cam(62)); const near = mesh.count;
  C.update(cam(400)); assert.equal(mesh.count, 1100);
  C.update(cam(62)); assert.equal(mesh.count, near); assert.ok(near > 60 && near < 700, `${near}`);
  C.matrices(mesh)!.fill(0, 0, 16 * 100); C.touch(); C.update(cam(400)); assert.equal(mesh.count, 1000);
});

test('the coarse shape keeps the size, the layout and far fewer triangles', () => {
  const g = new THREE.SphereGeometry(2, 48, 32), f = coarse(g)!;
  assert.ok(f.index!.count < g.index!.count * 0.5);
  assert.deepEqual(Object.keys(f.attributes), Object.keys(g.attributes));
  f.computeBoundingSphere(); g.computeBoundingSphere();
  assert.ok(Math.abs(f.boundingSphere!.radius / g.boundingSphere!.radius - 1) < 0.05);
});
