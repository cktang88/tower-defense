// Battlefield environment in plain Node (no browser). Env vars:
//   LR_BIOME=barrows|frost|inferno   LR_SEED=3   LR_CAM=x,y,z,tx,ty,tz (default: gameplay camera on the map centre)
//   LR_CASTLE=1 puts the castle in its place
//   LR_DIST=60 (gameplay camera distance when LR_CAM is unset)   LR_TARGET=x,z
// Surface scans are decoded with Python/PIL (WebP) and injected before the materials are built.
import type * as T from 'three/webgpu';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TEX = path.resolve('public/assets/textures/env');

function decode(THREE: typeof T, file: string, srgb: boolean): T.Texture {
  const tmp = path.join(os.tmpdir(), `lr-${process.pid}-${file}.rgba`);
  const dims = execFileSync('python3', ['-c', `
import sys
from PIL import Image
im = Image.open(sys.argv[1]).convert('RGBA')
open(sys.argv[2], 'wb').write(im.tobytes())
print(im.width, im.height)`, path.join(TEX, file), tmp]).toString().trim().split(' ').map(Number);
  const data = new Uint8Array(fs.readFileSync(tmp));
  fs.unlinkSync(tmp);
  const t = new THREE.DataTexture(data, dims[0], dims[1], THREE.RGBAFormat);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** hand the ground its scans */
export async function surfaces(THREE: typeof T): Promise<void> {
  const { provideSurface } = await import('../../../src/render/environment/surfaces.ts');
  for (const f of fs.readdirSync(TEX)) if (f.endsWith('.webp')) provideSurface(f, decode(THREE, f, f.endsWith('_c.webp')));
}

export default async (THREE: typeof T, given?: any) => { // `given`: a real engine (tools/perf/pixelbench.mts)
  const biome = (process.env.LR_BIOME || 'barrows') as 'barrows' | 'frost' | 'inferno';
  const seed = Number(process.env.LR_SEED || 3);
  await surfaces(THREE);
  const { provideRockShapes, rockShapes } = await import('../../../src/render/environment/models.ts');
  const glb = fs.readFileSync(new URL('../../../public/assets/models/env/rocks.glb', import.meta.url));
  provideRockShapes(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength));
  const { provideCarving } = await import('../../../src/render/environment/carved.ts');
  for (const n of ['king', 'sword', 'skull'] as const) { const b = fs.readFileSync(new URL(`../../../public/assets/models/env/landmark-${n}.bin`, import.meta.url)); provideCarving(n, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); }
  const { generateMap } = await import('../../../src/sim/map.ts');
  const { buildEnvironment } = await import('../../../src/render/environment/index.ts');
  const { gameplayCamera } = await import('../metrics.mts');
  const scene = new THREE.Scene();
  let camera: T.PerspectiveCamera;
  if (process.env.LR_CAM) {
    const v = process.env.LR_CAM.split(',').map(Number);
    camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 2000);
    camera.position.set(v[0], v[1], v[2]);
    camera.lookAt(v[3], v[4], v[5]);
  } else {
    const tg = (process.env.LR_TARGET || '0,0').split(',').map(Number);
    camera = gameplayCamera(new THREE.Vector3(tg[0], 0, tg[1]), Number(process.env.LR_DIST || 60)) as T.PerspectiveCamera;
  }
  camera.updateMatrixWorld();
  const engine = given?.renderer ? given : { scene, camera, quality: 'low', renderer: { shadowMap: { enabled: false }, toneMappingExposure: 1 } } as any;
  const map = generateMap(seed, biome, process.env.LR_LAYOUT !== undefined ? Number(process.env.LR_LAYOUT) : undefined);
  // LR_TERRAIN=full: the ground worked out live, as tools that hand over no renderer always get it
  const bake = !!given?.renderer && process.env.LR_TERRAIN !== 'full';
  const env = bake ? await (await import('../../../src/perf/scheduler.ts')).runAsync((await import('../../../src/render/environment/index.ts')).environmentJob(engine, map, true)) : buildEnvironment(engine, map);
  if (map.gates) env.setGate(Number(process.env.LR_GATE ?? 1)); // which way is shut (The Two Gates)
  if (bake) env.enter();
  if (process.env.LR_CASTLE) { await (await import('../../structures-scenes/node-assets.mts')).useNodeAssets(THREE); const { FORTRESS: F } = await import('../../../src/sim/map.ts'); (await import('../../../src/render/structures/fortress.ts')).buildFortress(engine, F.x, F.h, F.z).update(0.05, 10, 1); }
  await rockShapes();
  await new Promise((r) => setTimeout(r, 0)); // let the props swap in the scanned rock geometry
  env.update(0.016, 4);
  { const { hourOf, lookingDown, opened } = await import('../../../src/render/environment/hours.ts'), h = hourOf(map.biome, map.layout); if (h) process.env.LR_FILM = String(opened(h, lookingDown(camera.matrixWorld.elements[9]))); }
  return { scene, camera, engine, env, map };
};
