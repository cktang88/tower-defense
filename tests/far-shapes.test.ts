import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { FarShapes, SHADOW_ONLY, clustered } from '../src/render/far';

const ball = (): THREE.BufferGeometry => { const g = new THREE.SphereGeometry(5, 96, 64).toNonIndexed(); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).map((_, i) => Math.floor(i / 9) % 7), 3)); return g; };

test('the simpler shape: a third of the triangles, corners moved by less than a step, every face with its own colour', () => {
  const g = ball(), f = clustered(g, 0.6)!, P = f.attributes.position, C = f.attributes.color;
  assert.ok(P.count < g.attributes.position.count * 0.4 && P.count > 300);
  assert.deepEqual(Object.keys(f.attributes), Object.keys(g.attributes)); assert.equal(f.index, null);
  for (let i = 0; i < P.count; i++) assert.ok(Math.abs(Math.hypot(P.getX(i), P.getY(i), P.getZ(i)) - 5) < 1e-3);
  for (let i = 0; i < C.count; i += 3) assert.ok(C.getX(i) === C.getX(i + 1) && C.getX(i) === C.getX(i + 2));
});

test('the camera sees one shape at a time, the sun always the simple one', () => {
  const mesh = new THREE.Mesh(ball(), new THREE.MeshBasicMaterial()), F = new FarShapes(0.6), sun = new THREE.Layers(); sun.enable(SHADOW_ONLY);
  mesh.castShadow = true; F.add(mesh);
  const far = mesh.children[0] as THREE.Mesh, cam = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 900);
  const at = (d: number): void => { cam.position.set(0, 0, d); cam.updateMatrixWorld(); F.look(cam, 1080); };
  const seen = (l: THREE.Layers): string => [mesh, far].map((o) => (o.layers.test(l) ? 1 : 0)).join('');
  at(20); assert.equal(seen(cam.layers), '10'); assert.ok(far.castShadow && !mesh.castShadow && far.layers.test(sun));
  at(600); assert.equal(seen(cam.layers), '01'); assert.ok(far.layers.test(sun));
  at(20); assert.equal(seen(cam.layers), '10');
  F.dispose(); assert.ok(mesh.castShadow && mesh.children.length === 0 && mesh.layers.mask === 1);
});

test('a third, coarser shape for the shadow alone: the camera never sees it, the sun sees only that', () => {
  const mesh = new THREE.Mesh(ball(), new THREE.MeshBasicMaterial()), F = new FarShapes(0.3, 0.9), sun = new THREE.Layers(), eye = new THREE.Layers(); sun.enable(SHADOW_ONLY);
  mesh.castShadow = true; F.add(mesh); const [cast, far] = ['shadow', 'far'].map((n) => mesh.children.find((c) => c.name.endsWith(n)) as THREE.Mesh);
  assert.ok(cast.geometry.attributes.position.count < far.geometry.attributes.position.count);
  const cam = new THREE.PerspectiveCamera(38, 1, 0.1, 5000);
  for (const d of [12, 3000]) { cam.position.set(0, 0, d); cam.updateMatrixWorld(); F.look(cam, 1080); assert.ok(!cast.layers.test(eye)); assert.equal([mesh, far].filter((m) => m.layers.test(eye)).length, 1); assert.deepEqual([mesh, far, cast].filter((m) => m.castShadow && m.layers.test(sun)), [cast]); }
  F.drop(mesh); assert.ok(mesh.castShadow && !mesh.children.length);
});
