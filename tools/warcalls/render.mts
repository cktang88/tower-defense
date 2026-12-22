// Writes calls as WAV files, made by the game's own code in a headless browser: node --import tsx tools/warcalls/render.mts <out dir> [host...]
// Per host: three variants for a large wave, one small, the short sign, and one through the game's bus with music. A JSON beside them holds the scores.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { build } from 'esbuild';
import { score, sign } from '../../src/warcall/score';
import type { Call } from '../../src/warcall/plan';
import type { EnemyKind } from '../../src/sim/enemies';

const { chromium } = createRequire(import.meta.url)('playwright'), root = path.resolve(import.meta.dirname, '../..');
const [out, ...only] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const js = (await build({ entryPoints: [`${root}/tools/warcalls/page.ts`], bundle: true, write: false, format: 'iife', target: 'es2022', define: { 'import.meta.env': '{}' } })).outputFiles[0].text;
const server = http.createServer((q, r) => { const f = path.join(root, 'public', path.normalize(q.url!)); if (q.url === '/') { r.setHeader('content-type', 'text/html'); r.end(`<!doctype html><script>${js.replaceAll('</script', '<\\/script')}</script>`); } else if (fs.existsSync(f) && fs.statSync(f).isFile()) r.end(fs.readFileSync(f)); else { r.statusCode = 404; r.end(); } });
await new Promise<void>((d) => server.listen(0, '127.0.0.1', d));
const browser = await chromium.launch(), page = await browser.newPage(); page.on('pageerror', (e: Error) => console.log(e.message)); await page.goto(`http://127.0.0.1:${(server.address() as { port: number }).port}/`);
const HOSTS: EnemyKind[] = ['goblin', 'orc', 'skeleton', 'imp', 'ogre', 'burrower', 'shaman', 'wraith', 'juggernaut', 'boss'];
const SECOND: Partial<Record<EnemyKind, EnemyKind>> = { goblin: 'orc', orc: 'shaman', skeleton: 'wraith', imp: 'goblin', ogre: 'orc', burrower: 'skeleton', shaman: 'skeleton', wraith: 'imp', juggernaut: 'goblin' };
const make = (host: EnemyKind, o: Partial<Call>): Call => ({ host, second: null, road: 0, road2: 0, bars: host === 'boss' ? 5 : 4, size: 0.75, variant: 0, marks: 0, first: true, boss: host === 'boss', seed: 7, ...o });
const all: Record<string, unknown> = {};
async function put(name: string, c: Call, how: 'alone' | 'ingame', short = false, ...more: number[]) {
  const r = await page.evaluate(([h, a, s, m]: [string, Call, boolean, number[]]) => (window as unknown as Record<string, (...x: unknown[]) => unknown>)[h](a, s, ...m), [`__${how}`, c, short, more]) as { pcm: string; rate: number; end: number; hits: number[] };
  const pcm = Buffer.from(r.pcm, 'base64'), h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(r.rate, 24); h.writeUInt32LE(r.rate * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  fs.writeFileSync(`${out}/${name}.wav`, Buffer.concat([h, pcm])); all[name] = { host: c.host, end: r.end, hits: r.hits, notes: (short ? sign(c) : score(c)).notes };
}
for (const h of HOSTS) if (!only.length || only.includes(h)) {
  for (const v of [0, 1, 2] as const) await put(`${h}-${v + 1}`, make(h, { variant: v, seed: 7 + v, second: v === 1 ? SECOND[h] ?? null : null, marks: v === 2 ? 3 : 0 }), 'alone');
  if (h !== 'boss') await put(`${h}-small`, make(h, { bars: 2, size: 0.1, seed: 21 }), 'alone');
  await put(`${h}-sign`, make(h, { seed: 5 }), 'alone', true); await put(`${h}-game`, make(h, {}), 'ingame'); await put(`${h}-bus`, make(h, { size: 1 }), 'ingame', false, 0.6, 0);
}
fs.writeFileSync(`${out}/scores.json`, JSON.stringify(all)); await browser.close(); server.close();
