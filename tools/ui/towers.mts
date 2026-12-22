// Tower portraits for the build bar, the forge and the tower panel: the game's own models, one per weapon and element.
//   node --import tsx tools/ui/towers.mts <out-dir> [delivery,...] [element,...]      then   python3 tools/ui/bake.py portraits
// Writes <delivery>-<element>.png (transparent, 320 px). bake.py outlines, trims and packs them into public/assets/ui/towers.webp.
import { installGlobals, fakeCanvas } from '../lightrender/env.mts';
import { aces } from '../lightrender/aces.mts';
import { PNG } from 'pngjs';
import fs from 'node:fs';

installGlobals();
const [dir = '/tmp/towers', ds, es] = process.argv.slice(2), S = 320;
fs.mkdirSync(dir, { recursive: true });
const THREE = await import('three/webgpu');
const { useNodeAssets } = await import('../structures-scenes/node-assets.mts');
await useNodeAssets(THREE);
const { ALL_DELIVERIES, ALL_ELEMENTS } = await import('../../src/sim/components.ts');
const { buildTowerPreview } = await import('../../src/render/structures/towers.ts');
const renderer = new THREE.WebGPURenderer({ canvas: fakeCanvas(S, S), antialias: false });
(await import('../../src/render/lamps.ts')).useLampField(renderer);
await renderer.init();
const rt = new THREE.RenderTarget(S, S, { type: THREE.HalfFloatType });
const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight(0xe8f0ff, 0x6a5a58, 1.5));
const light = (c: number, i: number, x: number, y: number, z: number) => { const l = new THREE.DirectionalLight(c, i); l.position.set(x, y, z); scene.add(l); };
light(0xfff0d8, 3, -5, 7, 8); light(0x9fd0ff, 4, 6, 4, -7); // warm key from the upper left, cool rim from behind
const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 200);
// what to frame, as a share of the tower's height: the weapon, with enough of the body to stand on
const FROM: Record<string, number> = { bolt: 0.56, cannon: 0.42, beam: 0.56, arc: 0.36, nova: 0.6, mine: 0.12, summon: 0.06, meteor: 0.5, prism: 0.42 };
const YAW: Record<string, number> = { bolt: 1.25, cannon: 0.85, beam: 0.9 };
const half = THREE.DataUtils.fromHalfFloat, c = [0, 0, 0];
for (const d of ALL_DELIVERIES) for (const e of ALL_ELEMENTS) {
  if ((ds && !ds.split(',').includes(d)) || (es && !es.split(',').includes(e))) continue;
  const t = buildTowerPreview({ delivery: d, element: e, mods: [], when: 'none', what: 'nova' } as never, 4);
  scene.add(t); t.rotation.y = YAW[d] ?? 0.6; t.userData.update(1 / 30, 0.6); t.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(t), h = b.max.y - b.min.y, y0 = b.min.y + h * (FROM[d] ?? 0.3), sz = Math.max(b.max.y - y0, Number(process.env.WIDE ?? 0.62) * Math.min(b.max.x - b.min.x, b.max.z - b.min.z));
  const at = new THREE.Vector3((b.min.x + b.max.x) / 2, (y0 + b.max.y) / 2, (b.min.z + b.max.z) / 2), D = sz * 2.45, p = d === 'bolt' ? 0.3 : 0.42;
  camera.position.set(at.x, at.y + Math.sin(p) * D, at.z + Math.cos(p) * D); camera.lookAt(at); camera.updateMatrixWorld();
  renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.render(scene, camera);
  const px = await renderer.readRenderTargetPixelsAsync(rt, 0, 0, S, S) as Uint16Array, stride = px.length === S * S * 4 ? S * 4 : Math.ceil(S * 8 / 256) * 128;
  const png = new PNG({ width: S, height: S });
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const o = y * stride + x * 4, q = (y * S + x) * 4;
    aces(half(px[o]), half(px[o + 1]), half(px[o + 2]), 0.9, c); png.data[q] = c[0]; png.data[q + 1] = c[1]; png.data[q + 2] = c[2]; png.data[q + 3] = Math.min(255, half(px[o + 3]) * 255);
  }
  fs.writeFileSync(`${dir}/${d}-${e}.png`, PNG.sync.write(png)); scene.remove(t);
  console.log(d, e, h.toFixed(1));
}
process.exit(0);
