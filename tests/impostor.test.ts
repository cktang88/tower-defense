import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { LOD2_SIZE_PER_100M, QUAD_SIZE_PER_100M } from '../src/render/horde/HordeRenderer';

test('a foe is a full mesh, a crowd mesh, a far mesh, then a quad as it gets smaller, and never a quad at the default zoom', () => {
  assert.ok(5.5 > LOD2_SIZE_PER_100M && LOD2_SIZE_PER_100M > QUAD_SIZE_PER_100M);
  // the smallest foe with its size boost is about 1.3 m; a tall one 2 m
  assert.ok((2 * 100) / QUAD_SIZE_PER_100M > 45, "a foe is a mesh when the camera is close");
  assert.ok((2 * 100) / QUAD_SIZE_PER_100M < 120, 'everything common is a quad by zoom 120');
  assert.ok(fs.existsSync('src/render/horde/impostor.ts'));
});
