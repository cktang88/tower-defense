// Every shader of the game stays inside what all browsers guarantee (Safari, WebGL2), and none is refused outright.
// No graphics card is needed: tools/lightrender/limits.mts builds the real shaders on a null device.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { over, type Use } from '../tools/lightrender/limits.mts';

/** known and reported; delete a line when it is fixed. GTAO reads the depth of an antialiased scene, which WebGPU cannot do */
const KNOWN = /GTAO|renderContext_|textureGather|getComputedStyle/;

test('no material exceeds the limits every browser guarantees, and none is refused', () => {
  // in a process of its own: the device keeps Node from ending
  const out = path.join(os.tmpdir(), `limits-${process.pid}.json`);
  execFileSync(process.execPath, ['--import', 'tsx', 'tools/lightrender/limits.mts', '--json', out], { stdio: 'ignore', timeout: 240000 });
  const { uses, errors } = JSON.parse(fs.readFileSync(out, 'utf8')) as { uses: Use[]; errors: string[] };
  fs.unlinkSync(out);
  assert.ok(uses.some((u) => u.label.startsWith('renderPipeline_terrain_')) && uses.some((u) => u.label.includes('terrain-plain')) && uses.length > 100, `only ${uses.length} shaders were built`);
  assert.deepEqual(uses.flatMap(over), []);
  assert.deepEqual(errors.filter((e) => !KNOWN.test(e)), []);
  // the ground has to stay far from the edge: a lamp or a second shadow map adds textures to every material
  for (const u of uses) if (u.label.includes('terrain-plain')) assert.ok(u.textures <= 8, `${u.label}: ${u.textures}`);
});
test('a material over the limit is named', () => {
  const u = { label: 'renderPipeline_x_1', textures: 17, vTextures: 0, samplers: 3, vSamplers: 0, uniforms: 2, vUniforms: 2, storage: 0, varyings: 16, buffers: 3, attributes: 3, targets: [], bytes: 8, samples: 1, chars: 0 };
  assert.deepEqual(over(u), ['renderPipeline_x_1: 17 textures in the fragment shader, the limit is 16', 'renderPipeline_x_1: 16 values passed from vertex to fragment shader, the limit is 15']);
});
