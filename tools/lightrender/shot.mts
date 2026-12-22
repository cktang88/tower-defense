// Lightweight single-part renders without Chromium.
//   node --import tsx tools/lightrender/shot.mts <scene-module.mts> <out.png> [W] [H]
// The scene module default-exports `async (THREE, TSL) => ({ scene, camera, frames? })`.
// `frames` (optional) is a list of { t, before?(t) } to render an animation strip side by side.
import { installGlobals, fakeCanvas } from './env.mts';
import { aces } from './aces.mts';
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
(await import('../../src/render/lamps.ts')).useLampField(renderer);
await renderer.init();
renderer.toneMapping = THREE.ACESFilmicToneMapping;
// LR_ACES=1: the game's ACES curve, applied at readback. Judge brightness of lit things with it: without it anything
// above 1 clips, and bright greens and reds bleach differently from the game
const ACES = !!process.env.LR_ACES && process.env.LR_ACES !== '0';
const rt = new THREE.RenderTarget(W, H, { type: ACES ? THREE.HalfFloatType : THREE.UnsignedByteType });
const list: { t: number; before?: (t: number, renderer?: unknown) => void }[] = frames ?? [{ t: 0 }];
const png = new PNG({ width: W * list.length, height: H });
// render targets hold linear colour (no output transform): encode to sRGB on readback
const SRGB = new Uint8Array(256).map((_, i) => { const v = i / 255; return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); });
const t0 = performance.now();
for (let f = 0; f < list.length; f++) {
  list[f].before?.(list[f].t, renderer);
  renderer.setRenderTarget(rt);
  renderer.render(scene, camera);
  const px = await renderer.readRenderTargetPixelsAsync(rt, 0, 0, W, H) as Uint8Array | Uint16Array;
  const row = ACES ? W * 8 : W * 4, unit = ACES ? 2 : 1; // WebGPU pads rows to 256 bytes (not the last)
  const stride = (px.length === W * H * 4 ? row : Math.ceil(row / 256) * 256) / unit;
  if (process.env.LR_DEBUG) console.log("values", px.length, "expected", W * H * 4, "stride", stride);
  const c = [0, 0, 0], half = THREE.DataUtils.fromHalfFloat;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = y * stride + x * 4, q = (y * W * list.length + f * W + x) * 4;
    if (ACES) aces(half(px[o]), half(px[o + 1]), half(px[o + 2]), Number(process.env.LR_EXPOSURE ?? 1), c); else for (let k = 0; k < 3; k++) c[k] = SRGB[px[o + k]];
    png.data[q] = c[0]; png.data[q + 1] = c[1]; png.data[q + 2] = c[2]; png.data[q + 3] = 255;
  }
}
fs.writeFileSync(out, PNG.sync.write(png));
console.log(`[lightrender] ${out} ${W * list.length}x${H} in ${(performance.now() - t0).toFixed(0)} ms (${renderer.backend.constructor.name})`);
process.exit(0);
