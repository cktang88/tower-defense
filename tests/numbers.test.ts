import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';

const drawn: { text: string; px: number }[] = [];
const ctx = { font: '', setTransform() {}, clearRect() { drawn.length = 0; }, strokeText() {}, fillText(text: string) { drawn.push({ text, px: parseFloat(this.font.split(' ')[1]) }); } };
const G = globalThis as Record<string, any>;
G.document ??= { createElement: () => ({ style: {}, clientWidth: 1280, clientHeight: 720, getContext: () => ctx, remove() {} }) };
G.getComputedStyle ??= () => ({ position: 'relative' }); G.devicePixelRatio ??= 1;
const { DamageNumbers } = await import('../src/render/fx/numbers');
const cam = new THREE.PerspectiveCamera(45, 1280 / 720, 0.5, 1000);
cam.position.set(0, 60, 40); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();

test('a crowd shows a few large sums, not a number for every enemy', () => {
  const N = new DamageNumbers({ style: {}, appendChild() {} } as unknown as HTMLElement); N.crowded = true;
  for (let f = 0; f < 30; f++) { // three groups of forty, hit thirty times
    for (let i = 0; i < 40; i++) for (const [x, z] of [[-25, 0], [0, 0], [25, -5]]) N.spawn(x + (i % 8) * 0.4, 1, z + Math.floor(i / 8) * 0.4, 10, i % 9 === 0, 'fire');
    N.frame(1 / 60, cam);
  }
  assert.equal(drawn.length, 3); assert.deepEqual(drawn.map((d) => d.text), ['12k', '12k', '12k'], 'every hit is in a sum');
  assert.ok(drawn.every((d) => d.px >= 20), `large: ${drawn.map((d) => d.px)}`);
  for (let i = 0; i < 400; i++) N.spawn((i % 20) * 12 - 120, 1, Math.floor(i / 20) * 12 - 120, 10 + i, false, 'frost');
  N.frame(1 / 60, cam); assert.ok(drawn.length <= DamageNumbers.MAX_SUMS);
  for (let f = 0; f < 150; f++) N.frame(1 / 60, cam);
  assert.equal(drawn.length, 0, 'they go when the fighting stops');
});
test('a few enemies keep a number each', () => {
  const N = new DamageNumbers({ style: {}, appendChild() {} } as unknown as HTMLElement);
  for (const x of [-8, 0, 8]) N.spawn(x, 1, 0, 50, x === 0, 'fire');
  N.frame(1 / 60, cam); assert.deepEqual(drawn.map((d) => d.text).sort(), ['50', '50', '50!']);
});
