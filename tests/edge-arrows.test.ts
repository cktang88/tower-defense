import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { unseen, place, type Box } from '../src/ui/edge';
import type { World } from '../src/sim/world';

const cam = new THREE.PerspectiveCamera(45, 1280 / 720, 0.5, 1000);
cam.position.set(0, 60, 40); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
const m = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements;
/** [road, kind, x, z] */
const world = (foes: [number, number, number, number][]) => ({
  eCount: foes.length, eAlive: foes.map(() => 1), ePath: foes.map((f) => f[0]), eRift: foes.map((f) => f[0]), eType: foes.map((f) => f[1]), eX: foes.map((f) => f[2]), eY: foes.map(() => 0), eZ: foes.map((f) => f[3]),
}) as unknown as World;
const half = { w: 48, h: 34 }, clear = (p: { x: number; y: number }, b: Box) => p.x + half.w <= b.l || p.x - half.w >= b.r || p.y + half.h <= b.t || p.y - half.h >= b.b;

test('a road whose enemies are all out of view gets an arrow with their number and the biggest group', () => {
  const g = unseen(world([[0, 0, -200, 0], [0, 0, -201, 1], [0, 2, -150, 3], [1, 0, 0, 0], [1, 0, 300, 0], [-1, 3, 0, -400]]), m, 2);
  assert.deepEqual(g.map((q) => [q.road, q.n, q.type]), [[-1, 1, 3], [0, 3, 0]], 'road 1 has one in view, so it needs none; flyers count apart');
  assert.ok(g[1].x < -190, 'a click leads to the thickest knot');
});

test('the arrow stands at the edge they are behind, points at them and stays off the panels', () => {
  const at = (x: number, z: number, taken: Box[] = []) => place({ x, y: 0, z }, m, 1280, 720, half, taken)!;
  assert.ok(at(-300, 0).x < 80 && Math.cos(at(-300, 0).turn) < -0.7);
  assert.ok(at(300, 0).x > 1200 && Math.cos(at(300, 0).turn) > 0.7);
  assert.ok(at(0, -300).y < 60 && Math.sin(at(0, -300).turn) < -0.9);
  assert.ok(at(0, 120).y > 650 && Math.sin(at(0, 120).turn) > 0.9, 'behind the camera is below');
  const left: Box = { l: 0, t: 0, r: 190, b: 470 }, top: Box = { l: 400, t: 0, r: 900, b: 140 };
  for (const p of [at(-300, 0, [left, top]), at(0, -300, [left, top]), at(-300, -300, [left, top])]) assert.ok(clear(p, left) && clear(p, top) && p.x > 48 && p.y > 34);
});
