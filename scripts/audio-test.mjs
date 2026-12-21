// Offline audio check: node scripts/audio-test.mjs <port> [wavDir]
// Renders each music state (and an SFX storm) to an OfflineAudioContext in headless Chromium and reports levels.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const [port = '5199', wavDir = ''] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage();
const logs = [];
page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
await page.goto(`http://localhost:${port}/tools/preview-audio.html`);
await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
const cases = [
  ['menu', [{ state: 'menu', at: 0 }], 16, 0],
  ['build', [{ state: 'build', at: 0 }], 16, 0],
  ['wave-lo', [{ state: 'wave', intensity: 0.05, at: 0 }], 14, 0],
  ['wave-hi', [{ state: 'wave', intensity: 1, at: 0 }], 14, 0],
  ['boss', [{ state: 'boss', intensity: 1, at: 0 }], 14, 0],
  ['boss-lowlives', [{ state: 'boss', intensity: 1, lives: 0.1, at: 0 }], 10, 0],
  ['victory', [{ state: 'wave', intensity: 0.5, at: 0 }, { state: 'victory', at: 3 }], 14, 0],
  ['defeat', [{ state: 'wave', intensity: 0.5, at: 0 }, { state: 'defeat', at: 3 }], 14, 0],
  ['transitions', [{ state: 'build', at: 0 }, { state: 'wave', intensity: 0.4, at: 5 }, { state: 'boss', intensity: 0.9, at: 11 }, { state: 'build', at: 18 }], 24, 0],
  ['storm-5k', [{ state: 'wave', intensity: 1, at: 0 }], 10, 400],
];
let bad = 0;
for (const [name, plan, sec, storm] of cases) {
  let r;
  for (let attempt = 0; ; attempt++) { // vite HMR may reload the page while other files change: retry
    try { r = await page.evaluate(([p, s, st, w]) => window.__render(p, s, st, w), [plan, sec, storm, !!wavDir]); break; }
    catch (e) { if (attempt > 4) throw e; await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 }); }
  }
  const ok = r.peak < 0.95 && r.rms > 0.005 && r.errors.length === 0;
  if (!ok) bad++;
  console.log(`${ok ? 'OK ' : 'BAD'} ${name.padEnd(14)} peak ${r.peak.toFixed(3)} rms ${r.rms.toFixed(4)} minWin ${r.minWinRms.toFixed(4)} render ${Math.round(r.ms)}ms ${r.errors.slice(0, 2).join(' | ')}`);
  console.log('    rms/0.5s:', r.rmsWin.join(' '));
  if (wavDir) writeFileSync(`${wavDir}/music-${name}.wav`, Buffer.from(r.wav, 'base64'));
}
console.log(logs.slice(-10).join('\n'));
await browser.close();
process.exit(bad ? 1 : 0);
