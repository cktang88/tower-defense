import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { ViewCull } from '../src/render/horde/cull';

test('a foe is only skipped when no pixel of it, nor of its margin, can be on screen', () => {
  const cam = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 900), C = new ViewCull(), p = new THREE.Vector3();
  let seen = 0, skipped = 0;
  for (const [dist, yaw, pitch] of [[24, 0.3, 0.6], [62, 1.2, 0.98], [110, 4, 0.98], [200, 2.5, 1.4]]) {
    cam.position.set(Math.sin(yaw) * Math.cos(pitch) * dist, Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist);
    cam.lookAt(0, 0, 0); C.set(cam);
    for (let x = -120; x <= 120; x += 4) for (let z = -120; z <= 120; z += 4) {
      const hid = C.hidden(x, 1, z, 3.5);
      let on = false;
      for (const [ox, oy, oz] of [[0, 0, 0], [2, 0, 0], [-2, 0, 0], [0, 0, 2], [0, 0, -2], [0, 2, 0]]) { p.set(x + ox, 1 + oy, z + oz).project(cam); on ||= Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1 && p.z < 1; }
      if (on) { seen++; assert.ok(!hid, `${x},${z} is on screen from ${dist} m`); } else if (hid) skipped++;
    }
  }
  assert.ok(seen > 500 && skipped > 5000, `${seen} ${skipped}`);
});
