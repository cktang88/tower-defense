// The fortress and bridges stay out of the shadow map while their shadow is out of the picture (sky.ts, ShadowReach).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { ShadowReach, shadowBoxes } from '../src/render/environment/sky';
import { TILT, ZOOM } from '../src/render/camera';
import { runNow } from '../src/perf/scheduler';
import { generateMap, heightAt } from '../src/sim/map';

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

test('with the low sun the castle is left out of the shadow map whenever its shadow lies out of the picture, and only then', () => {
  const low = new THREE.Vector3(-0.48, 0.37, -0.8).normalize(), map = generateMap(3, 'barrows', 0), ground = (x: number, z: number): number => heightAt(map, x, z);
  const part = (w: number, h: number, d: number): THREE.Mesh => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d, 4, 8, 4)); m.position.set(0, h / 2, -78); m.updateMatrixWorld(); return m; };
  const parts = [part(28, 10, 28), part(5, 35, 5)], falls = runNow(shadowBoxes(parts, low, ground)), reach = new ShadowReach(low), whole = new THREE.Box3(), p = new THREE.Vector3(), q = new THREE.Vector3();
  const lies: THREE.Vector3[] = []; // on the ground, and 5 m up for whoever walks there
  for (const m of parts) { whole.union(new THREE.Box3().setFromObject(m)); const P = m.geometry.attributes.position; for (let i = 0; i < P.count; i++) for (let s = 0; s < 120; s++) {
    p.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld).addScaledVector(low, -s); const g = ground(p.x, p.z); if (p.y < g) break; if (p.y < g + 5) lies.push(p.clone());
  } }
  let old = 0, now = 0;
  for (let x = -60; x <= 60; x += 15) for (let z = -60; z <= 80; z += 14) for (const zoom of [40, 62, 120]) for (const yaw of [0, 2]) {
    const cam = view(x, z, yaw, 0.98, zoom); reach.look(cam); if (zoom < 100 && !yaw && reach.sees(whole)) old++;
    if (falls.some((b) => reach.sees(b, 0))) { if (zoom < 100 && !yaw) now++; continue; }
    for (const l of lies) { q.copy(l).project(cam); assert.ok(!(Math.abs(q.x) < 1 && Math.abs(q.y) < 1 && q.z < 1), `the shadow at ${l.x.toFixed(0)}, ${l.z.toFixed(0)} is missing at zoom ${zoom}`); }
  }
  assert.ok(now < old * 0.95, `${now} views draw it, ${old} by the old rule`);
});
