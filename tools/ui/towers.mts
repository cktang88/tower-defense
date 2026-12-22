// Tower portraits for the build bar, the forge and the tower panel: the game's own models, one per weapon and element.
//   node --import tsx tools/ui/towers.mts <out-dir> [delivery,...] [element,...]      then   python3 tools/ui/bake.py portraits
// Writes <delivery>-<element>.png (transparent, 320 px). bake.py outlines, trims and packs them into public/assets/ui/towers.webp.
import { installGlobals, fakeCanvas } from '../lightrender/env.mts';
import { aces } from '../lightrender/aces.mts';
import { PNG } from 'pngjs';
import fs from 'node:fs';

installGlobals();
const [dir = '/tmp/towers', ds, es] = process.argv.slice(2), S = Number(process.env.SIZE ?? 320);
fs.mkdirSync(dir, { recursive: true });
const THREE = await import('three/webgpu');
const { useNodeAssets } = await import('../structures-scenes/node-assets.mts');
await useNodeAssets(THREE);
const { designTower } = await import('../../src/render/structures/design.ts');
const { ALL_DELIVERIES, ALL_ELEMENTS } = await import('../../src/sim/components.ts');
const { instantiate, animateInst } = await import('../../src/render/structures/towers.ts');
const renderer = new THREE.WebGPURenderer({ canvas: fakeCanvas(S, S), antialias: false });
(await import('../../src/render/lamps.ts')).useLampField(renderer);
await renderer.init();
const rt = new THREE.RenderTarget(S, S, { type: THREE.HalfFloatType });
const scene = new THREE.Scene();
const sky = new THREE.HemisphereLight(0xe8f0ff, 0x6a5a58, 1.5); scene.add(sky);
const light = (c: number, i: number, x: number, y: number, z: number) => { const l = new THREE.DirectionalLight(c, i); l.position.set(x, y, z); scene.add(l); };
light(0xfff0d8, 3, -5, 7, 8); light(0x9fd0ff, 4, 6, 4, -7); // warm key from the upper left, cool rim from behind
const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 200);
// what to frame, as a share of the tower's height: the weapon, with enough of the body to stand on
const FROM: Record<string, number> = { wrecker: 0.36, beam: 0.56, boulder: 0.1, spring: 0.12, arc: 0.36, nova: 0.6, mine: 0.12, summon: 0.06, meteor: 0.5, prism: 0.42 };
const YAW: Record<string, number> = { wrecker: 1.15, harpoon: 1.1, bolt: 1.2, 'bolt-long': 1.2, 'bolt-spin': 1.1, cannon: 0.95, beam: 0.9 };
const CAP: Record<string, number> = { nova: 8.8, meteor: 7.95 }; // some elements float a crown up there
const half = THREE.DataUtils.fromHalfFloat, c = [0, 0, 0];
// guns are framed by the gun alone (the stone base would fill the slot); the gatling's two long shapes get their own picture
const GUN = new Set(['harpoon', 'bolt', 'bolt-long', 'bolt-spin', 'cannon']);
const EXTRA: Record<string, string[]> = { 'bolt-long': ['longshot', 'rail'], 'bolt-spin': ['spinup'] };
for (const d of [...ALL_DELIVERIES, ...Object.keys(EXTRA)] as string[]) for (const e of ALL_ELEMENTS) {
  if ((ds && !ds.split(',').includes(d)) || (es && !es.split(',').includes(e))) continue;
  const inst = instantiate(designTower({ delivery: d.split('-')[0], element: e, mods: EXTRA[d] ?? [], when: 'none', what: 'nova' } as never, 4), undefined, false), t = inst.root, gun = GUN.has(d);
  inst.st.lv = 0.05; scene.add(t); t.rotation.y = YAW[d] ?? 0.6; animateInst(inst, 1 / 30, 0.6, 0, d === 'cannon' ? 0.5 : d === 'bolt-long' ? 0.42 : 0.14, 0, true);
  sky.intensity = gun ? 4.5 : 1.5; // gun metal is dark, and has no pale stone beside it
  if (gun) for (const c of t.children) if (c !== inst.head) c.visible = false;
  if (d === 'wrecker') { // the boom, the chain and the ball are drawn apart from the mast
    const { WreckerFx } = await import('../../src/render/fx/wrecker.ts'), { compileRecipe } = await import('../../src/sim/recipe.ts'), fx = new WreckerFx();
    const stats = compileRecipe({ delivery: 'wrecker', element: e, mods: ['giant', 'giant'], when: 'none', what: 'nova' } as never); // a big ball on a short chain: that is what one has to see at 64 px
    fx.frame(null as never, [], () => -1e3, 0, () => 1, { a: 0.42, chain: 3.6, line: { path: 0, s: 0, x: 0, y: 5.2, z: 4.6, tx: 0, tz: 1, dx: 0, dz: 1, key: 0, turn: 0, wide: 0.9, edge: false } as never, stats, x: 0, y: 0, z: 0, element: e as never });
    for (const o of fx.group.children as { computeBoundingBox?(): void }[]) o.computeBoundingBox?.(); t.add(fx.group);
  }
  t.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(gun ? inst.head! : t), h = Math.min(CAP[d] ?? 1e9, b.max.y - b.min.y), top = b.min.y + h, y0 = b.min.y + h * (gun ? 0 : FROM[d] ?? 0.3), sz = Math.max(top - y0, gun ? (b.max.x - b.min.x) * 1.2 : 0.62 * Math.min(b.max.x - b.min.x, b.max.z - b.min.z));
  const at = new THREE.Vector3((b.min.x + b.max.x) / 2, (y0 + top) / 2, (b.min.z + b.max.z) / 2), D = sz * 2.45, p = gun ? 0.3 : 0.42;
  camera.position.set(at.x, at.y + Math.sin(p) * D, at.z + Math.cos(p) * D); camera.lookAt(at); camera.updateMatrixWorld();
  renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.render(scene, camera);
  const px = await renderer.readRenderTargetPixelsAsync(rt, 0, 0, S, S) as Uint16Array, stride = px.length === S * S * 4 ? S * 4 : Math.ceil(S * 8 / 256) * 128;
  const png = new PNG({ width: S, height: S });
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const o = y * stride + x * 4, q = (y * S + x) * 4;
    aces(half(px[o]), half(px[o + 1]), half(px[o + 2]), 0.9, c); png.data[q] = c[0]; png.data[q + 1] = c[1]; png.data[q + 2] = c[2]; png.data[q + 3] = Math.min(255, half(px[o + 3]) * 255);
  }
  fs.writeFileSync(`${dir}/${d}-${e}.png`, PNG.sync.write(png)); scene.remove(t);
  console.log(d, e, h.toFixed(1), (b.max.x - b.min.x).toFixed(1));
}
process.exit(0);
