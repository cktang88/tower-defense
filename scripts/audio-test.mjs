// Offline sound check: node scripts/audio-test.mjs <port> [wavDir]      (serve with `npx vite --port <port>`)
// Renders the soundtrack through the game's own mixer in headless Chromium, alone and under a fight, and measures loudness (needs ffmpeg).
import { createRequire } from 'node:module';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
const require = createRequire(import.meta.url), { chromium } = require('playwright');
const [port = '5199', dir = mkdtempSync(`${tmpdir()}/sound-`), only = ''] = process.argv.slice(2);
const browser = await chromium.launch(), page = await browser.newPage(), logs = [];
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`)); page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
const ready = () => page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
await page.goto(`http://localhost:${port}/tools/preview-audio.html`); await ready();
const cases = [
  ...['title', 'barrows', 'frost', 'inferno', 'light', 'heavy', 'last', 'boss', 'warlord', 'victory', 'defeat', 'map', 'guide'].map((s) => [s, [{ at: 0, scene: s }], 60]),
  ['fight', [{ at: 0, scene: 'heavy' }], 30, 12], ['fight-without-music', [{ at: 0, scene: 'heavy' }], 30, 12, true],
  ['run', [{ at: 0, scene: 'title' }, { at: 12, scene: 'barrows' }, { at: 40, scene: 'light' }, { at: 65, scene: 'heavy' }, { at: 90, scene: 'last' }, { at: 96, scene: 'barrows' }, { at: 125, scene: 'warlord' }, { at: 150, quiet: true }, { at: 155, quiet: false }, { at: 165, scene: 'victory' }], 230],
  ['loop', [{ at: 0, scene: 'warlord' }], 150],
].filter((c) => !only || only.split(',').includes(c[0]));
let bad = 0;
if (!only) for (const id of ['title', 'broken', 'vow']) { const g = await page.evaluate((q) => window.__gapless(q, 60), id); if (g.worst > 0.002) bad++; console.log(`stretches of ${id}: loudest difference to the whole file ${g.worst.toFixed(5)}`); }
for (const [name, plan, sec, shots = 0, mute = false] of cases) {
  let r; for (let n = 0; !r; n++) try { r = await page.evaluate((a) => window.__render(...a), [plan, sec, shots, mute]); } catch (e) { if (n > 3) throw e; await ready(); } // vite reloads when files change
  const wav = `${dir}/${name}.wav`; writeFileSync(wav, Buffer.from(r.wav, 'base64'));
  const t = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', wav, '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' }).stderr, s = t.slice(t.lastIndexOf('Summary'));
  const lufs = +/I:\s+(-?[\d.]+)/.exec(s)?.[1], peak = +(/Peak:\s+(-?[\d.]+)/.exec(s)?.[1] ?? -99);
  if (r.errors.length || peak > -0.4 || lufs < -45) bad++;
  console.log(`${name.padEnd(20)} ${lufs.toFixed(1)} LUFS  peak ${peak.toFixed(1)}  ${r.log.map((l) => `${l.t.toFixed(1)}:${l.part}@${l.from.toFixed(0)}`).join('  ')} ${r.errors.slice(0, 2).join(' | ')}`);
}
console.log(logs.filter((l) => !/\[debug\]/.test(l)).slice(-10).join('\n'), `\nWAVs in ${dir}`);
await browser.close(); process.exit(bad ? 1 : 0);
