// The land's rows behind the edge of the picture are left out of its one draw (src/render/environment/rows.ts): nothing in view may ever go with them.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { generateMap, MAP_HALF } from '../src/sim/map';
import { computeLayout } from '../src/render/environment/layout';
import { buildTerrainGeometry, buildSkirtGeometry } from '../src/render/environment/terrain';
import { RowCull } from '../src/render/environment/rows';
import { BIOMES } from '../src/render/environment/biomes';

test('every triangle in view is drawn, from any place and turn of the camera, and near the ground most are not', () => {
  const map = generateMap(3, 'barrows', 6), L = computeLayout(map), ground = new THREE.Mesh(buildTerrainGeometry(L)), rim = new THREE.Mesh(buildSkirtGeometry(L, map, BIOMES.barrows)), rows = new RowCull();
  rows.add(ground, MAP_HALF); rows.add(rim, 460, MAP_HALF - 8);
  const cam = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 2000), v = new THREE.Vector3(); let hidden = 0;
  for (const [zoom, pitch, yaw, x, z] of [[62, 0.98, 0, 0, 20], [120, 0.98, 0, 0, 20], [40, 0.5, 0.8, 30, 40], [10, 0.06, 0.8, 0, -20], [62, 0.98, 1.57, -70, 60], [200, 1.2, 3, 0, 0], [30, 0.3, 4, 60, -70]]) {
    cam.position.set(x + Math.sin(yaw) * Math.cos(pitch) * zoom, 4 + Math.sin(pitch) * zoom, z + Math.cos(yaw) * Math.cos(pitch) * zoom); cam.lookAt(x, 4, z); cam.updateMatrixWorld(); rows.look(cam);
    for (const m of [ground, rim]) {
      const g = m.geometry, I = g.index!, p = g.attributes.position, { start, count } = g.drawRange;
      for (let t = 0; t < I.count; t += 3) {
        if (m.visible && t >= start && t < start + count) continue;
        for (let k = 0; k < 3; k++) { v.fromBufferAttribute(p, I.getX(t + k)).project(cam); assert.ok(!(v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1), `${m === rim ? 'rim' : 'ground'} at zoom ${zoom}, yaw ${yaw}`); }
        hidden++;
      }
    }
    if (zoom === 62 && !yaw) assert.ok(!rim.visible && ground.geometry.drawRange.count < ground.geometry.index!.count * 0.6, 'the usual view leaves out the rim and near half of the ground');
  }
  assert.ok(hidden > 200000);
});
