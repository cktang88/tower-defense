import { test } from 'node:test';
import assert from 'node:assert/strict';
import { afterLoss, verdict, usable, nextAddress } from '../src/render/health';

const at = (o: object = {}) => ({ step: 0, plain: false, failed: 1, ...o });
test('a refused ground shader brings in the plain ground first, then the older graphics path, then a message', () => {
  assert.equal(verdict('terrain_12', at()), 'ground');
  assert.equal(verdict('terrain-plain_40', at({ plain: true })), 'step');
  assert.equal(verdict('terrain-plain_40', at({ plain: true, step: 1 })), 'step');
  assert.equal(verdict('terrain-plain_40', at({ plain: true, step: 2 })), 'message');
});
test('a full-screen pass that fails leaves no picture, so it steps down at once', () => assert.equal(verdict('RenderPipeline_3', at()), 'step'));
test('refused contact shading is switched off, not a reason to leave WebGPU', () => assert.equal(verdict('renderPipeline_ContactShading_128', at()), 'shading'));
test('one odd effect is only noted; many are not', () => {
  assert.equal(verdict('MeshBasicNodeMaterial_77', at()), 'note');
  assert.equal(verdict('MeshBasicNodeMaterial_77', at({ failed: 4 })), 'step');
});

test('a step down is forgotten after a browser update, a new version of the game, or a week', () => {
  const m = JSON.stringify({ step: 2, plain: true, build: 'a.js', ua: 'Safari 26.1', why: '', since: 1000 });
  assert.equal(usable(m, 'a.js', 'Safari 26.1', 2000)?.step, 2);
  assert.equal(usable(m, 'b.js', 'Safari 26.1', 2000), null);
  assert.equal(usable(m, 'a.js', 'Safari 26.2', 2000), null);
  assert.equal(usable(m, 'a.js', 'Safari 26.1', 1000 + 8 * 864e5), null);
  assert.equal(usable('{broken', 'a.js', 'Safari 26.1', 2000), null);
});
test('without storage the address carries the step, so every reload goes further down and none repeats', () => {
  const one = nextAddress('https://x.y/g/?seed=3&safe=0', 1, true, false), two = nextAddress(one, 2, true, false);
  assert.equal(one, 'https://x.y/g/?seed=3&safe=1&plainground=1');
  assert.equal(two, 'https://x.y/g/?seed=3&safe=2&plainground=1');
  assert.equal(nextAddress(two, 2, true, true), 'https://x.y/g/?seed=3');
});

test('a lost graphics card: WebGPU steps down at once, WebGL2 only the second time', () => {
  assert.equal(afterLoss({ webgl: false, drawn: false, again: false }), 'step');
  assert.equal(afterLoss({ webgl: false, drawn: true, again: false }), 'today');
  assert.equal(afterLoss({ webgl: false, drawn: true, again: true }), 'step');
  assert.equal(afterLoss({ webgl: true, drawn: true, again: false }), 'reload');
  assert.equal(afterLoss({ webgl: true, drawn: false, again: true }), 'step');
});
