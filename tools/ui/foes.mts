// Foe portraits for the wave panel and the Codex: the inspector's textured close-up models, cut out (transparent).
//   TEXDIR=<folder with the hero maps as <kind>_{c,n,m}.png> node --import tsx tools/ui/foes.mts <out-dir> [kind,...]
//   then FOES=<out-dir> python3 tools/ui/bake.py foes
import { installGlobals, fakeCanvas } from '../lightrender/env.mts';
import { aces } from '../lightrender/aces.mts';
import { PNG } from 'pngjs';
import fs from 'node:fs';

installGlobals();
const [dir = '/tmp/foes', ks] = process.argv.slice(2), S = Number(process.env.SIZE ?? 640);
fs.mkdirSync(dir, { recursive: true });
Object.assign(process.env, { LOD: 'hero', ASPECT: '1', CREST: '1', YAW: process.env.YAW ?? '0.35' });
const THREE = await import('three/webgpu');
const { ENEMY_TYPES } = await import('../../src/sim/enemies.ts');
const kinds = ks ? ks.split(',') : ENEMY_TYPES.map((d) => d.kind);
process.env.KIND = kinds.join();
const { scene, camera, frames } = await (await import('../monsters/portrait.mts')).default(THREE);
scene.background = null; scene.fog = null; scene.fogNode = null;
for (const o of [...scene.children]) { const m = o as InstanceType<typeof THREE.Mesh>; if (m.isMesh && m.geometry.type === 'PlaneGeometry') scene.remove(o); }
const rim = new THREE.DirectionalLight(0x9fd0ff, 5); rim.position.set(30, 25, -40); scene.add(rim);
const key = new THREE.DirectionalLight(0xfff0d8, 2); key.position.set(-30, 40, 50); scene.add(key);
const renderer = new THREE.WebGPURenderer({ canvas: fakeCanvas(S, S), antialias: false });
(await import('../../src/render/lamps.ts')).useLampField(renderer);
await renderer.init();
const rt = new THREE.RenderTarget(S, S, { type: THREE.HalfFloatType }), half = THREE.DataUtils.fromHalfFloat, c = [0, 0, 0];
for (let i = 0; i < kinds.length; i++) {
  frames[i].before();
  renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.render(scene, camera);
  const px = await renderer.readRenderTargetPixelsAsync(rt, 0, 0, S, S) as Uint16Array, stride = px.length === S * S * 4 ? S * 4 : Math.ceil(S * 8 / 256) * 128;
  const png = new PNG({ width: S, height: S });
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const o = y * stride + x * 4, q = (y * S + x) * 4;
    aces(half(px[o]), half(px[o + 1]), half(px[o + 2]), 1.1, c); png.data[q] = c[0]; png.data[q + 1] = c[1]; png.data[q + 2] = c[2]; png.data[q + 3] = Math.min(255, half(px[o + 3]) * 255);
  }
  fs.writeFileSync(`${dir}/${kinds[i]}.png`, PNG.sync.write(png));
}
process.exit(0);
