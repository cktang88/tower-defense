import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { Cover, seen, setFxView } from '../src/render/fx/view';
import { ParticlePool } from '../src/render/fx/particles';
import { fxNoiseTexture } from '../src/render/fx/noise';

const cam = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 900); cam.position.set(0, 52, 35); cam.lookAt(0, 0, 0);

test('effects out of view or under a pixel or two are left out, the rest report their share of the screen', () => {
  setFxView(cam);
  assert.equal(seen(400, 0, 0, 2), 0); assert.equal(seen(0, 0, 0, 0.002), 0);
  const a = seen(0, 0, 0, 1), b = seen(0, 0, 0, 2);
  assert.ok(a > 1e-4 && a < 0.01 && Math.abs(b / a - 4) < 0.01, `${a} ${b}`);
});

test('a layer over its share drops the same pieces every frame', () => {
  const C = new Cover(0.5); let a: boolean[] = [], b: boolean[] = [];
  for (let f = 0; f < 80; f++) { C.begin(); b = a; a = Array.from({ length: 200 }, (_, i) => C.take(0.01, i * 0.13)); }
  assert.deepEqual(a, b); const kept = a.filter(Boolean).length; assert.ok(kept > 30 && kept < 75, `${kept}`);
});

test('the particle ring stays as short as what is alive', () => {
  setFxView(cam);
  const P = new ParticlePool(8000, 'add'); let most = 0;
  const g = P.mesh.geometry as THREE.InstancedBufferGeometry;
  for (let f = 0; f < 1200; f++) { P.begin(f / 60); for (let i = 0; i < 6; i++) P.emit(0, 1, 0, 0, 1, 0, 0.5, 0.1, 0.05, 0, 1, 1, 1, 1, 1, 0); P.end(); for (const at of Object.values(g.attributes)) (at as THREE.BufferAttribute).clearUpdateRanges?.(); if (f > 300) most = Math.max(most, g.instanceCount); }
  assert.ok(most >= 180 && most < 500, `${most} slots drawn for about 180 live`);
  for (let f = 1200; f < 1300; f++) { P.begin(f / 60); P.end(); }
  assert.equal(g.instanceCount, 0); assert.equal(P.mesh.visible, false);
});

test('the noise texture is centred and uses its range', () => {
  const d = fxNoiseTexture().image.data as Uint8Array; let s = 0, lo = 255, hi = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) { s += d[i]; lo = Math.min(lo, d[i]); hi = Math.max(hi, d[i]); n++; }
  assert.ok(Math.abs(s / n - 128) < 6 && lo < 50 && hi > 205, `${s / n} ${lo} ${hi}`);
});
