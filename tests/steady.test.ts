// The pass that keeps edges from crawling while the camera moves (src/render/post/steady.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { backInTime } from '../src/render/post/steady';
import { markQuick, quickOf } from '../src/render/post/ink';
import { PICTURE } from '../src/perf/governor';

test('a spot of the land is found where it was one frame ago, on both kinds of graphics interface', () => {
  for (const gl of [false, true]) {
    const cam = (x: number, y: number, yaw: number): THREE.Matrix4 => {
      const c = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 900); c.coordinateSystem = gl ? THREE.WebGLCoordinateSystem : THREE.WebGPUCoordinateSystem;
      c.position.set(x, y, 60); c.rotation.set(-0.98, yaw, 0, 'YXZ'); c.updateProjectionMatrix(); c.updateMatrixWorld();
      return new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    };
    const now = cam(3, 100, 0.02), was = cam(2.6, 101, 0), back = backInTime(now, was, gl);
    for (const at of [[0, 0, 5], [20, 4, -8], [-15, 0, 20]]) {
      const uv = (m: THREE.Matrix4) => { const p = new THREE.Vector3(...at as [number, number, number]).applyMatrix4(m); return [p.x * 0.5 + 0.5, 0.5 - p.y * 0.5, gl ? p.z * 0.5 + 0.5 : p.z]; };
      const a = uv(now), b = uv(was), q = new THREE.Vector4(a[0], a[1], a[2], 1).applyMatrix4(back);
      assert.ok(Math.hypot(q.x / q.w - b[0], q.y / q.w - b[1]) < 1e-5, `${q.x / q.w},${q.y / q.w} instead of ${b}`);
    }
  }
});

test('the governor keeps it to the last rung but one: it is cheap, and fewer pixels crawl more', () => {
  assert.deepEqual(PICTURE.map((p) => p.steady), PICTURE.map((_, i) => i < PICTURE.length - 1));
});

test('a shot, a flame or a thrown rock is quick, the mist of the land is not, and a solid foe is not', () => {
  const quick = (o: THREE.Object3D, clear: boolean): number => quickOf(o, clear ? 1 : 0), under = (tag?: boolean): THREE.Object3D => { const g = new THREE.Group(), m = new THREE.Mesh(); g.add(m); if (tag !== undefined) markQuick(g, tag); return m; };
  assert.equal(quick(under(), true), 1); assert.equal(quick(under(), false), 0);
  assert.equal(quick(under(true), false), 1); assert.equal(quick(under(false), true), 0);
});
