import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { KEPT, trimGltf } from '../tools/gltf-trim.mjs';

test('no model needs a loader extension that the build leaves out', () => {
  const files = (fs.readdirSync('public', { recursive: true }) as string[]).filter((f) => /\.gl(b|tf)$/.test(f));
  assert.ok(files.length > 50);
  for (const f of files) {
    const b = fs.readFileSync(path.join('public', f)), j = JSON.parse(b.toString('latin1', 0, 4) === 'glTF' ? b.toString('utf8', 20, 20 + b.readUInt32LE(12)) : b.toString());
    for (const e of j.extensionsUsed ?? []) assert.ok(KEPT.includes(e), `${f} uses ${e}: keep it in tools/gltf-trim.mjs`);
  }
});

test("three's loader is still written the way the cut expects", () => {
  const src = fs.readFileSync('node_modules/three/examples/jsm/loaders/GLTFLoader.js', 'utf8'), out = trimGltf(src);
  assert.ok(out.length < src.length);
  for (const k of ['GLTFTextureTransformExtension()', 'GLTFMeshQuantizationExtension()']) assert.ok(out.includes(k));
  assert.throws(() => trimGltf('class GLTFLoader {}'));
});
