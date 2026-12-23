// Node-side loader for the horde CC0 models + baked animation (the browser path fetches the same files).
//   const { models, anim } = await loadHordeAssetsNode(); horde.useAssets(models, anim);
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

/** WebP -> RGBA; without Python's Pillow the crowd shows its corner colours, as in a browser that cannot decode it */
function pixels(webp: Uint8Array): Uint8Array | null {
  try { return new Uint8Array(execFileSync('python3', ['-I', '-c', 'import sys, io\nfrom PIL import Image\nsys.stdout.buffer.write(Image.open(io.BytesIO(sys.stdin.buffer.read())).convert("RGBA").tobytes())'], { input: webp, maxBuffer: 1 << 24, stdio: ['pipe', 'pipe', 'ignore'] })); } catch { return null; }
}

export async function loadHordeAssetsNode(root = path.resolve(import.meta.dirname, '../..')) {
  const { parseHordeGlb, crowdPaint } = await import('../../src/render/horde/skinned.ts'), THREE = await import('three/webgpu');
  const { makeAnimTexture } = await import('../../src/render/horde/anim/skin.ts');
  const { ENEMY_TYPES } = await import('../../src/sim/enemies.ts');
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'public/assets/anim/manifest.json'), 'utf8'));
  const textures: Record<string, any> = {};
  for (const [k, ta] of Object.entries<any>(manifest.types)) {
    const b = fs.readFileSync(path.join(root, 'public/assets/anim', ta.bin));
    textures[k] = makeAnimTexture(ta.rows, ta.width, new Uint16Array(b.buffer, b.byteOffset, b.byteLength / 2));
  }
  const models: Record<string, any> = {};
  for (const d of ENEMY_TYPES) {
    const b = fs.readFileSync(path.join(root, `public/assets/models/horde/${d.kind}.glb`));
    models[d.kind] = parseHordeGlb(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, d.kind);
    const m = models[d.kind]; if (m.picture) { const p = pixels(m.picture); if (p) m.paint = crowdPaint(new THREE.DataTexture(p, 256, 256, THREE.RGBAFormat)); delete m.picture; }
  }
  return { models, anim: { manifest, textures } };
}
