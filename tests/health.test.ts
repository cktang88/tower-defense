import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verdict } from '../src/render/health';

const at = (o: object = {}) => ({ webgpu: true, step: 0, plain: false, failed: 1, ...o });
test('a refused ground shader brings in the plain ground first, then the older graphics path, then a message', () => {
  assert.equal(verdict('terrain_12', at()), 'ground');
  assert.equal(verdict('terrain-plain_40', at({ plain: true })), 'step');
  assert.equal(verdict('terrain-plain_40', at({ plain: true, step: 1 })), 'step');
  assert.equal(verdict('terrain-plain_40', at({ plain: true, step: 2 })), 'message');
});
test('a full-screen pass that fails leaves no picture, so it steps down at once', () => assert.equal(verdict('RenderPipeline_3', at()), 'step'));
test('refused contact shading is switched off, not a reason to leave WebGPU', () => assert.equal(verdict('GTAO_128', at()), 'shading'));
test('one odd effect is only noted; many are not', () => {
  assert.equal(verdict('MeshBasicNodeMaterial_77', at()), 'note');
  assert.equal(verdict('MeshBasicNodeMaterial_77', at({ failed: 4 })), 'step');
});
