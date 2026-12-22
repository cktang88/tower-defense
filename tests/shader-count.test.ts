// How many shaders have to be written before the title can be shown. Each costs script time on the player's computer and a
// wait for the graphics driver; once it was 122. No renderer here: three keys a shader on material, layout and (for its own
// InstancedMesh) the object, and so does Warmer.pending. tools/perf/shaderaudit.mjs counts the real ones in a browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const g = globalThis as any; // eslint-disable-line @typescript-eslint/no-explicit-any
const ctx = new Proxy({}, { get: (o: any, k) => (k in o ? o[k] : () => ({ width: 0 })), set: (o: any, k, v) => { o[k] = v; return true; } }); // eslint-disable-line @typescript-eslint/no-explicit-any
const el = () => ({ width: 1, height: 1, style: {}, getContext: () => ctx, appendChild() {}, remove() {}, addEventListener() {}, removeEventListener() {} });
g.document ??= { createElement: el, createElementNS: el, body: el(), addEventListener() {} };
g.window ??= g; g.self ??= g; g.addEventListener ??= () => {}; g.innerWidth ??= 1280; g.innerHeight ??= 720; g.devicePixelRatio ??= 1;
g.getComputedStyle ??= () => ({ position: 'relative' });

const THREE = await import('three/webgpu');
const { generateMap, FORTRESS } = await import('../src/sim/map');
const { Warmer } = await import('../src/render/warm');
const { Sleeper } = await import('../src/render/sleep');
const { buildEnvironment } = await import('../src/render/environment');
const { TowerRenderer, buildFortress } = await import('../src/render/structures');
const { HordeRenderer } = await import('../src/render/horde');
const { HeroRenderer } = await import('../src/render/hero');
const { MilitiaRenderer } = await import('../src/render/militia');
const { EconomyRenderer } = await import('../src/render/economy');
const { BarricadeRenderer } = await import('../src/render/barricades');
const { AimRenderer } = await import('../src/render/aim');
const { MarkerRenderer } = await import('../src/render/markers');
const { FxRenderer } = await import('../src/render/fx');
const { ElementFx } = await import('../src/render/elements');

/** raise it on purpose only: every one is 20 to 100 ms on a slow computer (docs/design/loading.md) */
const LIMIT = 36;

for (const biome of ['barrows', 'frost', 'inferno'] as const) test(`shaders before the title: at most ${LIMIT} (${biome})`, () => {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  const renderer = { shadowMap: { enabled: true }, domElement: el(), getPixelRatio: () => 1, backend: {}, hasFeature: () => false };
  const engine = { renderer, scene, camera, fx: null, post: null, quality: 'high', time: { value: 0 }, setWorld() {}, render() {}, resize() {} } as any; // eslint-disable-line @typescript-eslint/no-explicit-any
  buildEnvironment(engine, generateMap(3, biome));
  scene.add(buildFortress(engine, FORTRESS.x, FORTRESS.h, FORTRESS.z).group);
  new HordeRenderer(engine, { lazy: true }); new TowerRenderer(engine); new HeroRenderer(engine); new BarricadeRenderer(engine);
  new MilitiaRenderer(engine, false); new EconomyRenderer(engine); new AimRenderer(engine); new MarkerRenderer(scene); new FxRenderer(engine); new ElementFx(engine);
  const warmer = new Warmer(engine), list = warmer.pending(scene, false);
  const name = (o: any): string => (!o || o === scene ? '' : `${name(o.parent)}/${o.name || o.type}`); // eslint-disable-line @typescript-eslint/no-explicit-any
  assert.ok(list.length > 15, 'the scene was built');
  assert.ok(list.length <= LIMIT, `${list.length} shaders:\n${list.map(name).join('\n')}`);
});

test('an empty pool is out of the picture and comes back when it fills', () => {
  const scene = new THREE.Scene(), pool = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 10);
  pool.count = 0; scene.add(pool);
  let asked = 0;
  const warmer = new Warmer({ scene, renderer: {} } as any), s = new Sleeper(scene, warmer, () => { asked++; }); // eslint-disable-line @typescript-eslint/no-explicit-any
  s.frame(true); assert.equal(pool.layers.mask, 0);
  pool.count = 3; s.frame(true); assert.equal(pool.layers.mask, 0, 'its shader is not there yet'); assert.equal(asked, 1);
  s.frame(false); assert.equal(pool.layers.mask, 1);
  pool.count = 0; s.frame(true); assert.equal(pool.layers.mask, 0);
  pool.count = 1; s.frame(true); assert.equal(pool.layers.mask, 1, 'seen before: never held back again');
});
