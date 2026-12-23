// The hours of the day the battles are fought at (src/render/environment/hours.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { HOURS, atHour, hourOf } from '../src/render/environment/hours';
import { BIOMES } from '../src/render/environment/biomes';
import { sunDirection } from '../src/render/environment/sky';
import { SceneryCull } from '../src/render/environment/cull';
import { LEVELS } from '../src/game/levels';
import type { BiomeId } from '../src/sim/map';

const lum = (c: number): number => { const k = new THREE.Color(c); return 0.2126 * k.r + 0.7152 * k.g + 0.0722 * k.b; };

test('the sun stands behind the scene, low but not so low that hills shade the whole land, and shines warmer than the sky', () => {
  for (const [id, h] of Object.entries(HOURS)) for (const b of Object.keys(BIOMES) as BiomeId[]) {
    const S = atHour(BIOMES[b], h), d = sunDirection(S), sun = new THREE.Color(h.sunColor), sky = new THREE.Color(h.sky);
    assert.ok(d.z < -0.5, `${id}: behind the scene, towards the Foundry`); assert.ok(d.y > 0.33 && d.y < 0.6, `${id}: ${d.y.toFixed(2)} high`);
    assert.ok(sun.r / sun.b > sky.r / sky.b, `${id}: warm light, cool shade`);
  }
});
test('no hour is dark or blood red', () => {
  for (const [id, h] of Object.entries(HOURS)) {
    assert.ok(lum(h.low) > 0.3, `${id}: a bright horizon`);
    for (const k of ['low', 'cool', 'warm'] as const) { const c = new THREE.Color(h[k]); assert.ok(c.g > c.r * 0.35, `${id} ${k} is no maroon`); }
  }
  assert.ok(lum(HOURS.warlord.low) > 0.45);
});
test('every map and land has its hour, and the plain light is left alone without one', () => {
  for (const L of LEVELS) assert.ok(hourOf(L.biome, L.layout), L.id);
  assert.equal(atHour(BIOMES.barrows, null), BIOMES.barrows);
});
test('a tree out of view whose long shadow falls into the picture is still drawn', () => {
  const m = new THREE.InstancedMesh(new THREE.BoxGeometry(2, 14, 2).translate(0, 7, 0), new THREE.MeshBasicMaterial(), 1), C = new SceneryCull(); C.add(m);
  const cam = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 900); cam.position.set(0, 60, 0.01); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
  C.matrices(m)!.set(new THREE.Matrix4().makeTranslation(0, 0, -62).elements); C.touch(); C.update(cam); assert.equal(m.count, 0);
  C.sun = new THREE.Vector3(0, 0.37, -0.93); C.update(cam); assert.equal(m.count, 1);
  C.sun = new THREE.Vector3(0, 0.37, 0.93); C.update(cam); assert.equal(m.count, 0, 'its shadow falls the other way');
});
