// The flipbook pictures for tools that run in Node, which cannot unpack AVIF itself (Python with Pillow does it, once per version).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const DIR = path.resolve(import.meta.dirname, '../../public/assets/textures/fx');
export async function flipPictures(THREE: any): Promise<any[]> {
  return ['a', 'b', 'm'].map((n) => {
    const f = path.join(DIR, `flip-${n}.avif`), s = fs.statSync(f), raw = path.join(os.tmpdir(), `flip-${n}-${s.size}-${Math.round(s.mtimeMs)}.raw`);
    if (!fs.existsSync(raw)) execFileSync('python3', ['-c', 'import sys;from PIL import Image;open(sys.argv[2],"wb").write(Image.open(sys.argv[1]).convert("RGBA").tobytes())', f, raw]);
    const d = new Uint8Array(fs.readFileSync(raw)), w = Math.sqrt(d.length / 4); return new THREE.DataTexture(d, w, w);
  });
}
/** for a drawing tool: every fire on the way burns with the recorded pictures */
export async function lightFires(THREE: any): Promise<void> { const { FlipPool } = await import('../../src/render/fx/flip.ts'); new FlipPool().use(await flipPictures(THREE)); }
