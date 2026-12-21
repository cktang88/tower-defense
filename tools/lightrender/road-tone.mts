// How bright the real road and its verges are as players see them (ACES and exposure on), and one picture of them:
//   BIOME=barrows node --import tsx tools/lightrender/road-tone.mts [out.png]      env: SEED=3 S=70 DIST=62
// Prints the median sRGB colour and luminance of the road, the kerb and the ground beside it. tools/monsters/biome.mts
// draws its flat ground in the road's colour (BIOME_ROAD there): update that when the road changes.
import { installGlobals, fakeCanvas } from './env.mts';
installGlobals();
const THREE = await import('three/webgpu');
const { aces } = await import('./aces.mts');
const { generateMap, pathPoint, heightAt } = await import('../../src/sim/map.ts');
const biome = (process.env.BIOME ?? 'barrows') as 'barrows', seed = Number(process.env.SEED ?? 3), at = Number(process.env.S ?? 70), W = 960, H = 540;
const map = generateMap(seed, biome), p = { x: 0, z: 0, tx: 0, tz: 0 }; pathPoint(map.paths[0], at, p);
Object.assign(process.env, { LR_BIOME: biome, LR_SEED: String(seed), LR_CAM: undefined, LR_TARGET: `${p.x},${p.z}`, LR_DIST: process.env.DIST ?? '62' }); delete process.env.LR_CAM;
const { scene, camera } = await ((await import('./examples/environment.mts')).default as any)(THREE);
camera.fov = 38; camera.updateProjectionMatrix();
const { BIOMES } = await import('../../src/render/environment/biomes.ts');
const r = new THREE.WebGPURenderer({ canvas: fakeCanvas(W, H), antialias: false }); await r.init();
const rt = new THREE.RenderTarget(W, H, { type: THREE.HalfFloatType });
r.setRenderTarget(rt); r.render(scene, camera);
const px = await r.readRenderTargetPixelsAsync(rt, 0, 0, W, H) as Uint16Array, stride = Math.ceil((W * 8) / 256) * 128, half = THREE.DataUtils.fromHalfFloat;
const rgb = (x: number, y: number) => { const o = y * stride + x * 4, c = [0, 0, 0]; aces(half(px[o]), half(px[o + 1]), half(px[o + 2]), BIOMES[biome].exposure, c); return c; };
const lin = (c: number) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4), L = (c: number[]) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
const v = new THREE.Vector3();
for (const [name, lanes] of [['road', [-2, -1, 0, 1, 2]], ['kerb', [-3.1, 3.1]], ['verge', [-6, -5, 5, 6]], ['ground', [-11, -9, 9, 11]]] as [string, number[]][]) {
  const out: number[][] = [];
  for (let s = at - 24; s < at + 24; s += 0.5) for (const u of lanes) {
    pathPoint(map.paths[0], s, p); const x = p.x - p.tz * u, z = p.z + p.tx * u;
    v.set(x, heightAt(map, x, z), z).project(camera); const X = Math.round((v.x * 0.5 + 0.5) * W), Y = Math.round((0.5 - v.y * 0.5) * H);
    if (X > 1 && Y > 1 && X < W - 2 && Y < H - 2) out.push(rgb(X, Y));
  }
  const ls = out.map(L).sort((a, b) => a - b), med = [0, 1, 2].map((c) => out.map((q) => q[c]).sort((a, b) => a - b)[out.length >> 1]);
  console.log(`${biome} ${name.padEnd(6)} #${med.map((q) => q.toString(16).padStart(2, '0')).join('')}  L ${ls[ls.length >> 1].toFixed(3)}  (10% ${ls[Math.floor(ls.length * 0.1)].toFixed(3)}, 90% ${ls[Math.floor(ls.length * 0.9)].toFixed(3)})`);
}
if (process.argv[2]) {
  const { PNG } = await import('pngjs'), fs = await import('node:fs'), g = new PNG({ width: W, height: H });
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) g.data.set([...rgb(x, y), 255], (y * W + x) * 4);
  fs.writeFileSync(process.argv[2], PNG.sync.write(g));
}
process.exit(0);
