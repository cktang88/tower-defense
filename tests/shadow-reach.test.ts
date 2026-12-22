// The fortress and bridges stay out of the shadow map while their shadow is out of the picture (sky.ts, ShadowReach).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { ShadowReach } from '../src/render/environment/sky';
import { TILT, ZOOM } from '../src/render/camera';

const sun = new THREE.Vector3(0.45, 0.7, 0.35).normalize(), box = new THREE.Box3(new THREE.Vector3(-14, 0, -75), new THREE.Vector3(14, 40, -47));
const view = (x: number, z: number, yaw: number, pitch: number, dist: number): THREE.PerspectiveCamera => {
  const c = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 900);
  c.position.set(x + Math.sin(yaw) * Math.cos(pitch) * dist, 1.6 + Math.sin(pitch) * dist, z + Math.cos(yaw) * Math.cos(pitch) * dist);
  c.lookAt(x, 1.6, z); c.updateMatrixWorld(); return c;
};

test('a shadow that is in the picture is always drawn, at any turn, tilt and zoom', () => {
  let seed = 7; const r = (a = 0, b = 1): number => { seed = (seed * 16807) % 2147483647; return a + (seed / 2147483647) * (b - a); };
  const reach = new ShadowReach(sun), p = new THREE.Vector3(); let shown = 0, left = 0;
  for (let k = 0; k < 1500; k++) {
    const cam = view(r(-80, 80), r(-80, 80), r(0, 6.3), k % 3 ? r(TILT.min, TILT.max) : TILT.min, r(ZOOM.min, ZOOM.max));
    reach.look(cam);
    if (reach.sees(box)) { shown++; continue; }
    left++;
    for (let i = 0; i < 300; i++) {
      p.set(r(box.min.x, box.max.x), r(box.min.y, box.max.y), r(box.min.z, box.max.z)); p.addScaledVector(sun, -r(0, (p.y + 22) / sun.y));
      p.project(cam);
      assert.ok(!(Math.abs(p.x) < 1 && Math.abs(p.y) < 1 && p.z > 0 && p.z < 1), `view ${k}: a shadow in the picture was left out`);
    }
  }
  assert.ok(shown > 100 && left > 300, `${shown} drawn, ${left} left out`);
});
