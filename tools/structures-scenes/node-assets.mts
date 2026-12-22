// Plain-Node asset hooks for the structures renderer (tools/lightrender has no HTTP and no image decoder):
// kit glbs are read from public/ (they carry baked vertex colour, see tools/structures-bake.py) and the
// PBR detail atlas is decoded once by Pillow into a raw RGBA cache.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import type * as T from 'three/webgpu';

const ROOT = path.resolve(import.meta.dirname, '../..');
export async function useNodeAssets(THREE: typeof T) {
  const { setKitFetch, loadKit, KIT_IDS } = await import('../../src/render/structures/kit.ts');
  const { setDetailTexture } = await import('../../src/render/structures/materials.ts');
  setKitFetch(async (p) => { const b = fs.readFileSync(path.join(ROOT, 'public', p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); });
  const src = path.join(ROOT, 'public/assets/textures/structures/detail.webp');
  const raw = path.join(os.tmpdir(), `structures-detail-${fs.statSync(src).mtimeMs | 0}.rgba`);
  if (!fs.existsSync(raw)) execFileSync('python3', ['-I', '-c', 'import sys;from PIL import Image;im=Image.open(sys.argv[1]).convert("RGBA");open(sys.argv[2],"wb").write(im.size[0].to_bytes(4,"little")+im.size[1].to_bytes(4,"little")+im.transpose(Image.FLIP_TOP_BOTTOM).tobytes())', src, raw]);
  const buf = fs.readFileSync(raw);
  const tex = new THREE.DataTexture(new Uint8Array(buf.buffer, buf.byteOffset + 8, buf.byteLength - 8), buf.readUInt32LE(0), buf.readUInt32LE(4), THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
  setDetailTexture(tex);
  await loadKit(KIT_IDS);
}

/** Lit stage like the game's: hemisphere + warm sun, dark ground. */
export function stage(THREE: typeof T, size = 120) {
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x2c3038);
  scene.add(new THREE.HemisphereLight(0xc8d6ff, 0x3a2e22, 1.1));
  const sun = new THREE.DirectionalLight(0xffe6c4, 3.0); sun.position.set(30, 50, 25); scene.add(sun);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshStandardNodeMaterial({ color: 0x4a4436, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; scene.add(ground);
  return scene;
}
