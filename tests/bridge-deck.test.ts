// A bridge deck with nothing on it must look exactly as if the element ground did not exist. It once drew black: the
// layer read its input colour inside the branch that only runs on live ground. One 32 x 32 render in Node, no browser.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { installGlobals, fakeCanvas } from '../tools/lightrender/env.mts';

let passed = false;
installGlobals();
after(() => { setTimeout(() => process.exit(passed ? 0 : 1), 300); }); // Dawn keeps the event loop alive
const THREE = await import('three/webgpu');
const { propMaterial } = await import('../src/render/environment/propMat');
const { applyBridgeDamage } = await import('../src/render/environment/bridgeDamage');
const { BIOMES } = await import('../src/render/environment/biomes');
const { layElementsOnDeck, GroundLayers } = await import('../src/render/elements/ground');
const { generateMap } = await import('../src/sim/map');
const { Surface } = await import('../src/sim/surface');

test('a bare deck renders the same with and without the element ground, also while another cell burns', { timeout: 120000 }, async (t) => {
  const renderer = new THREE.WebGPURenderer({ canvas: fakeCanvas(32, 32), antialias: false });
  await renderer.init().catch(() => {});
  if (!(renderer.backend as any).isWebGPUBackend || !(renderer.backend as any).device) { passed = true; return t.skip('no WebGPU adapter here'); }
  const map = generateMap(3, 'barrows'), br = map.bridges[0];
  const geo = new THREE.PlaneGeometry(4, 4); geo.rotateX(-Math.PI / 2);
  const n = geo.attributes.position.count, fill = (k: number, v: number[]) => new THREE.BufferAttribute(new Float32Array(Array.from({ length: n }, () => v).flat()), k);
  geo.setAttribute('color', fill(3, [0.5, 0.48, 0.42])); geo.setAttribute('aEmissive', fill(3, [0, 0, 0])); geo.setAttribute('aBridge', fill(2, [0, 0.5]));
  const deck = (elements: boolean) => {
    const m = propMaterial(BIOMES.barrows, { grain: 1, coverage: 0.8, scan: { id: 'Rock023', size: 1.8, contrast: 0.75 } });
    applyBridgeDamage(m, BIOMES.barrows);
    if (elements) layElementsOnDeck(m);
    return new THREE.Mesh(geo, m);
  };
  const scene = new THREE.Scene(); scene.add(new THREE.HemisphereLight(0xffffff, 0x666666, 2));
  const cam = new THREE.PerspectiveCamera(40, 1, 0.1, 50), rt = new THREE.RenderTarget(32, 32, { type: THREE.UnsignedByteType });
  cam.position.set(br.x, 6, br.z + 0.01); cam.lookAt(br.x, 1, br.z); cam.updateMatrixWorld();
  const mean = async (mesh: InstanceType<typeof THREE.Mesh>) => {
    mesh.position.set(br.x, 1, br.z); scene.add(mesh);
    renderer.setRenderTarget(rt); renderer.render(scene, cam);
    const px = await renderer.readRenderTargetPixelsAsync(rt, 0, 0, 32, 32) as Uint8Array; scene.remove(mesh);
    return [0, 1, 2].map((c) => { let s = 0, q = 0; for (let y = 8; y < 24; y++) for (let x = 8; x < 24; x++) { s += px[y * 256 + x * 4 + c]; q++; } return s / q; }); // rows are padded to 256 bytes
  };
  const plain = await mean(deck(false));
  assert.ok(plain[0] > 20, `the plain deck is lit: ${plain}`);
  const g = new GroundLayers(), S = new Surface(map);
  const same = (a: number[], what: string) => a.forEach((v, c) => assert.ok(Math.abs(v - plain[c]) < 3, `${what}: ${a.map(Math.round)} against ${plain.map(Math.round)}`));
  same(await mean(deck(true)), 'nothing on the ground');
  S.ignite(S.cell(60, 60), 5, 1); g.update(S, 1, 1);
  same(await mean(deck(true)), 'a fire far away');
  const k = S.cell(br.x, br.z);
  for (const q of [k, k + 1, k - 1, k + 100, k - 100, k + 99, k + 101, k - 99, k - 101]) S.glaze(q, 1);
  g.update(S, 1, 1);
  const ice = await mean(deck(true));
  assert.ok(ice[2] - ice[0] > plain[2] - plain[0] + 15, `and ice on this deck does show: ${ice.map(Math.round)}`);
  passed = true;
});
