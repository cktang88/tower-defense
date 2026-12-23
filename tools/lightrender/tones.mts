// How bright and how red every battlefield is from the play camera: all eight maps in all three lands at zoom 120, drawn without the last pass, in small.
//   node --import tsx tools/lightrender/tones.mts [out-prefix] [maps=0,1,..,7] [lands=barrows,frost,inferno]      W=384 H=216  LR_DIST=120
// Prints: mean brightness of the picture (0..1, as shown), the share of it darker than 0.1, and the road's middle colour with its red over its blue.
import { installGlobals, fakeCanvas } from './env.mts';
installGlobals();
import { PNG } from 'pngjs';
import fs from 'node:fs';
const [out = '', maps = '0,1,2,3,4,5,6,7', lands = 'barrows,frost,inferno'] = process.argv.slice(2), W = Number(process.env.W ?? 384), H = Number(process.env.H ?? 216);
(globalThis as any).location = { search: process.env.MOOD ? '?mood=' + process.env.MOOD : '' };
const THREE = await import('three/webgpu'), { aces } = await import('./aces.mts'), { heightAt, pathPoint } = await import('../../src/sim/map.ts'), { BIOMES } = await import('../../src/render/environment/biomes.ts');
const make = (await import('./examples/environment.mts')).default, v = new THREE.Vector3(), half = THREE.DataUtils.fromHalfFloat;
process.env.LR_DIST ??= '120'; process.env.LR_SEED ??= '7';
const r = new THREE.WebGPURenderer({ canvas: fakeCanvas(W, H), antialias: false }); await r.init();
(await import('../../src/render/lamps.ts')).useLampField(r);
const rt = new THREE.RenderTarget(W, H, { type: THREE.HalfFloatType });
for (const land of lands.split(',')) for (const n of maps.split(',').map(Number)) {
  process.env.LR_BIOME = land; process.env.LR_LAYOUT = String(n); delete process.env.LR_FILM;
  const { scene, camera, map, env } = await make(THREE) as any; camera.fov = 38; camera.updateProjectionMatrix();
  r.setRenderTarget(rt); r.render(scene, camera);
  const px = await r.readRenderTargetPixelsAsync(rt, 0, 0, W, H) as Uint16Array, stride = px.length === W * H * 4 ? W * 4 : Math.ceil(W * 8 / 256) * 128, png = new PNG({ width: W, height: H }), c = [0, 0, 0];
  let sum = 0, dark = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = y * stride + x * 4, q = (y * W + x) * 4; aces(half(px[o]), half(px[o + 1]), half(px[o + 2]), (BIOMES as any)[land].exposure, c);
    const l = (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255; sum += l; if (l < 0.1) dark++; for (let k = 0; k < 3; k++) png.data[q + k] = c[k]; png.data[q + 3] = 255;
  }
  const road: number[][] = [], p = { x: 0, z: 0, tx: 0, tz: 0 };
  for (const path of map.paths) for (let s = 10; s < path.length - 20; s += 1.5) { pathPoint(path, s, p); v.set(p.x, heightAt(map, p.x, p.z), p.z).project(camera); const X = Math.round((v.x * 0.5 + 0.5) * W), Y = Math.round((0.5 - v.y * 0.5) * H); if (X > 1 && Y > 1 && X < W - 2 && Y < H - 2) road.push([0, 1, 2].map((k) => png.data[(Y * W + X) * 4 + k])); }
  const mid = [0, 1, 2].map((k) => road.map((q) => q[k]).sort((a, b) => a - b)[road.length >> 1]);
  console.log(`${land.padEnd(8)} ${map.layout} mean ${(sum / W / H).toFixed(3)} dark ${(dark / W / H).toFixed(2)} road ${mid.join(',')} red/blue ${(mid[0] / mid[2]).toFixed(2)}`);
  if (out) fs.writeFileSync(`${out}-${land}-${n}.png`, PNG.sync.write(png));
  env.dispose?.(); scene.traverse((o: any) => o.geometry?.dispose?.());
}
process.exit(0);
