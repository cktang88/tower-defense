// Renders war calls to WAV files outside the game:  node --import tsx tools/warcalls/render.mts <out folder> [host ...]
// Every host's three calls (a large wave), its small and mixed forms and its sign; then one line per file with what was measured.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { HOSTS, render, renderAnswer, type Rendered } from '../../src/warcall/score';
import { SR, loudness, type Bank } from '../../src/warcall/synth';
import type { Call } from '../../src/warcall/plan';
import type { EnemyKind } from '../../src/sim/enemies';

const dir = new URL('../../public/assets/warcalls/', import.meta.url).pathname;
/** the recordings as the game hears them: decoded, mono, cut to their first sound */
export function bank(): Bank {
  const out: Bank = {};
  for (const f of readdirSync(dir)) { const b = execFileSync('ffmpeg', ['-v', 'error', '-i', dir + f, '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 27 }), x = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); out[f.replace('.mp3', '')] = trim(x); }
  return out;
}
const trim = (x: Float32Array) => { let p = 0; for (const v of x) p = Math.max(p, Math.abs(v)); let i = 0; while (i < x.length && Math.abs(x[i]) < p * 0.02) i++; return x.subarray(Math.max(0, i - 32)); };
export function wav(r: Rendered): Buffer {
  const n = r.L.length, b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) { b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, r.L[i])) * 32767), 44 + i * 4); b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, r.R[i])) * 32767), 46 + i * 4); }
  return b;
}
export const call = (host: EnemyKind, o: Partial<Call> = {}): Call => ({ host, second: null, road: 0, road2: 0, bars: host === 'boss' || host === 'juggernaut' ? 5 : 4, size: 0.8, variant: 0, marks: 0, first: true, boss: host === 'boss', seed: 7, ...o });
if (process.argv[1]?.endsWith('render.mts')) {
  const [out, ...only] = process.argv.slice(2), B = bank(); mkdirSync(out, { recursive: true });
  const put = (name: string, f: () => Rendered) => { const t = performance.now(), r = f(), ms = performance.now() - t; let p = 0; for (const x of [r.L, r.R]) for (const v of x) p = Math.max(p, Math.abs(v)); writeFileSync(`${out}/${name}.wav`, wav(r)); console.log(`${name.padEnd(26)} ${(r.L.length / SR).toFixed(1)} s  peak ${p.toFixed(2)}  ${loudness(r.L, r.R).toFixed(1)} LUFS  ${ms.toFixed(0)} ms`); };
  const second: Record<EnemyKind, EnemyKind> = { goblin: 'orc', orc: 'shaman', skeleton: 'wraith', imp: 'goblin', ogre: 'orc', burrower: 'skeleton', shaman: 'skeleton', wraith: 'ogre', juggernaut: 'goblin', boss: 'imp' };
  for (const h of (only.length ? only : Object.keys(HOSTS)) as EnemyKind[]) {
    for (const v of [0, 1, 2] as const) put(`${h}-${v + 1}`, () => render(call(h, { variant: v, seed: 7 + v }), B));
    if (h !== 'boss' && h !== 'juggernaut') put(`${h}-small`, () => render(call(h, { bars: 2, size: 0.15, seed: 21 }), B));
    put(`${h}-mixed`, () => render(call(h, { second: second[h], road2: 1, bars: h === 'boss' || h === 'juggernaut' ? 5 : 4, size: 1, marks: 3, variant: 1, seed: 33 }), B, -0.8, 0.8));
    put(`${h}-answer`, () => renderAnswer(call(h, { seed: 5 }), B));
  }
}
