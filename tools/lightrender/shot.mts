// Lightweight single-part renders without Chromium.
//   node --import tsx tools/lightrender/shot.mts <scene-module.mts> <out.png> [W] [H]
// The scene module default-exports `async (THREE, TSL) => ({ scene, camera, frames? })`.
// `frames` (optional) is a list of { t, before?(t) } to render an animation strip side by side.
import { installGlobals, fakeCanvas } from './env.mts';
import { PNG } from 'pngjs';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

installGlobals();
const [modPath, out = 'lightrender.png', ws = '512', hs = '384'] = process.argv.slice(2);
if (!modPath) { console.error('usage: shot.mts <scene-module> <out.png> [W] [H]'); process.exit(2); }
const W = Number(ws), H = Number(hs);
const THREE = await import('three/webgpu');
const TSL = await import('three/tsl');
const mod = await import(pathToFileURL(path.resolve(modPath)).href);
const { scene, camera, frames } = await mod.default(THREE, TSL);
const renderer = new THREE.WebGPURenderer({ canvas: fakeCanvas(W, H), antialias: false });
await renderer.init();
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const rt = new THREE.RenderTarget(W, H, { type: THREE.UnsignedByteType });
const list: { t: number; before?: (t: number) => void }[] = frames ?? [{ t: 0 }];
const png = new PNG({ width: W * list.length, height: H });
// render targets hold linear colour (no output transform): encode to sRGB on readback
const SRGB = new Uint8Array(256).map((_, i) => { const v = i / 255; return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); });
const t0 = performance.now();
for (let f = 0; f < list.length; f++) {
  list[f].before?.(list[f].t);
  renderer.setRenderTarget(rt);
  renderer.render(scene, camera);
  const px = await renderer.readRenderTargetPixelsAsync(rt, 0, 0, W, H) as Uint8Array;
  const stride = px.length === W * H * 4 ? W * 4 : Math.ceil((W * 4) / 256) * 256; // WebGPU pads rows to 256 bytes (not the last)
  if (process.env.LR_DEBUG) console.log("bytes", px.length, "expected", W * H * 4, "stride", stride);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 4; c++)
    png.data[(y * W * list.length + f * W + x) * 4 + c] = c === 3 ? 255 : SRGB[px[(H - 1 - y) * stride + x * 4 + c]];
}
fs.writeFileSync(out, PNG.sync.write(png));
console.log(`[lightrender] ${out} ${W * list.length}x${H} in ${(performance.now() - t0).toFixed(0)} ms (${renderer.backend.constructor.name})`);
process.exit(0);
