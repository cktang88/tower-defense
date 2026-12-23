// The light of towers and burning ground (fx/fieldlamps.ts, Lamp.hollow): it falls round a tower and not on it, and a field's light stays where the field is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { Lamp, LampField } from '../src/render/lamps';
import { FieldLamps } from '../src/render/fx/fieldlamps';
import { MAP_HALF } from '../src/sim/map';

const read = (f: LampField, x: number, z: number): number => { const S = f.map.image.width as number, D = f.map.image.data as Uint16Array, k = (Math.floor((z + MAP_HALF) / (MAP_HALF * 2) * S) * S + Math.floor((x + MAP_HALF) / (MAP_HALF * 2) * S)) * 4; return THREE.DataUtils.fromHalfFloat(D[k]); };

test('a hollow lamp leaves its own tower as it is and lights the ground beside it', () => {
  const scene = new THREE.Scene(), f = new LampField(), l = new Lamp(0xffffff, 25, 15, 1.7); l.hollow = 2.2; l.position.set(0.8, 3, 0.8); scene.add(f, l); scene.updateMatrixWorld(true);
  for (let i = 0; i < 4; i++) f.update(scene);
  assert.equal(read(f, 0.8, 0.8), 0); assert.ok(read(f, 5.6, 0.8) > 0.5); assert.ok(read(f, 20, 0.8) === 0);
});

test('fields share a few lamps, keep them while they lie, and leave no light behind', () => {
  const g = new THREE.Group(), F = new FieldLamps(g), fields = Array.from({ length: 30 }, (_, i) => ({ active: true, kind: 'burn', element: 'fire', x: i * 9 - 90, y: 0, z: 0, radius: 3, life: 5, maxLife: 5, towerId: 1 })) as never[];
  F.update(fields, 0.1); const lit = (g.children as Lamp[]).filter((l) => l.intensity > 0), at = lit.map((l) => l.position.x); assert.equal(lit.length, 10);
  for (let i = 0; i < 20; i++) { fields.unshift(fields.pop()!); F.update(fields, 0.1); } assert.deepEqual(lit.map((l) => l.position.x), at);
  for (const f of fields as { active: boolean }[]) f.active = false; for (let i = 0; i < 60; i++) F.update(fields, 0.1);
  assert.ok((g.children as Lamp[]).every((l) => l.intensity === 0));
});
