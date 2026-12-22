// The militia's model and moves from disk, for scenes drawn in Node. MILITIA_DIR: a folder with militia.{glb,json,bin}
import fs from 'node:fs';
import path from 'node:path';

export async function loadMilitiaNode(): Promise<void> {
  const { useMilitia } = await import('../../src/render/militia.ts');
  const dir = process.env.MILITIA_DIR ?? path.resolve(import.meta.dirname, '../../public/assets/models/units');
  const get = (e: string): Buffer => fs.readFileSync(path.join(dir, `militia.${e}`));
  const buf = (b: Buffer): ArrayBuffer => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  useMilitia(buf(get('glb')), JSON.parse(get('json').toString()), new Uint16Array(buf(get('bin'))));
}
