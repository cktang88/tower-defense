// Fetch the baked manifest + per-type bone-matrix textures (browser; Node tools read the files directly).
import type * as THREE from 'three/webgpu';
import type { AnimManifest, TypeAnim } from './format';
import { makeAnimTexture } from './skin';

export interface LoadedAnim { manifest: AnimManifest; textures: Record<string, THREE.DataTexture> }

export async function loadHordeAnim(base = './assets/anim/'): Promise<LoadedAnim> {
  const manifest = (await (await fetch(`${base}manifest.json`)).json()) as AnimManifest;
  const textures: Record<string, THREE.DataTexture> = {};
  await Promise.all(Object.entries(manifest.types).map(async ([kind, ta]: [string, TypeAnim]) => {
    const buf = await (await fetch(`${base}${ta.bin}`)).arrayBuffer();
    textures[kind] = makeAnimTexture(ta.rows, ta.width, new Uint16Array(buf));
  }));
  return { manifest, textures };
}
