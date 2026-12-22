// Loading timeline in a real browser: requests, bytes, and every main-thread block over 50 ms with what caused it.
//   npx vite build --minify false --outDir <dist> && npx vite preview --outDir <dist> --port 4391 --strictPort &
//   node tools/perf/loadtrace.mjs "http://localhost:4391/?seed=3&fast=1" [--play] [--waves 2] [--kbps 1600] [--shots dir] [--json out.json] [--warm]
// --play starts a run from the title and follows it to the first playable frame; --waves N then plays N waves.
// --runs N then starts N more runs and reports what stays in memory. The window is tiny (--w, --h) so that software pixels
// don't drown the script time. Rendering here is software: GPU and shader-driver times mean nothing, script blocks and bytes do.
import { createRequire } from 'node:module';
import { writeFileSync, mkdirSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const url = process.argv[2], arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; }, has = (k) => process.argv.includes(`--${k}`);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: +arg('w', 192), height: +arg('h', 108) } });
const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page);
const reqs = new Map(); let t0 = 0; const phases = [];
await cdp.send('Network.enable');
cdp.on('Network.requestWillBeSent', (e) => reqs.set(e.requestId, { url: e.request.url.replace(/^https?:\/\/[^/]+/, ''), start: Date.now() - t0, bytes: 0, end: 0 }));
cdp.on('Network.loadingFinished', (e) => { const r = reqs.get(e.requestId); if (r) { r.bytes = e.encodedDataLength; r.end = Date.now() - t0; } });
page.on('pageerror', (e) => console.log('pageerror', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.log('console', m.text().slice(0, 300)); });
if (has('warm')) { await page.goto(url); await page.waitForFunction(() => window.__ready, null, { timeout: 300000 }); await page.goto('about:blank'); reqs.clear(); }
if (arg('kbps')) await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: arg('kbps') * 128, uploadThroughput: 1e5 });
await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 1000 });
await cdp.send('Profiler.start');
t0 = Date.now();
const mark = async (name) => { phases.push({ name, at: Date.now() - t0, heap: await page.evaluate(() => { const a = window.app, m = a?.engine?.renderer?.info?.memory; return m ? { geometries: m.geometries, textures: m.textures, heapMB: Math.round(performance.memory.usedJSHeapSize / 1e6) } : null; }) }); };
const shots = arg('shots'); let shooting = !!shots, n = 0;
if (shots) mkdirSync(shots, { recursive: true });
const shooter = (async () => { while (shooting) { await page.screenshot({ path: `${shots}/${String(n++).padStart(2, '0')}-${Date.now() - t0}.png`, timeout: 60000 }).catch(() => {}); await new Promise((r) => setTimeout(r, +arg('every', 700))); } })();
await page.goto(url, { waitUntil: 'commit' });
await page.waitForFunction(() => window.__ready === true, null, { timeout: 400000, polling: 50 });
await mark('title');
if (has('play')) {
  await page.waitForTimeout(3000); await mark('title + 3 s');
  await page.evaluate(() => { window.__ready = false; const a = window.app; a.frames = 0; a.beginRun({ seed: 11 }); });
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 400000, polling: 50 });
  await mark('first playable frame');
}
for (let w = 0; w < +arg('waves', 0); w++) {
  await page.evaluate(() => { const g = window.app.game; if (g.run.phase === 'draft') g.chooseDraft(0); g.startWave(); });
  await page.waitForTimeout(+arg('waveMs', 6000)); await mark(`wave ${w + 1}`);
  await page.evaluate(() => { const g = window.app.game; for (let i = 0; i < 20000 && g.run.phase === 'wave'; i++) { g.update(1 / 30); g.world.drain(); } });
  await page.waitForTimeout(1500);
}
for (let r = 0; r < +arg('runs', 0); r++) {
  await page.evaluate((seed) => { window.__ready = false; const a = window.app; a.frames = 0; a.beginRun({ seed, layout: seed % 5 }); }, 20 + r);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 400000, polling: 50 });
  await page.waitForTimeout(4000); await mark(`new run ${r + 1}`);
}
shooting = false; await shooter;
const { profile } = await cdp.send('Profiler.stop');
const perfLog = await page.evaluate(() => window.app?.perfLog?.() ?? null).catch(() => null);
await browser.close();
// --- blocks: runs of samples with no idle gap over 4 ms
const nodes = new Map(profile.nodes.map((x) => [x.id, x])), parent = new Map();
for (const x of profile.nodes) for (const c of x.children ?? []) parent.set(c, x.id);
const nm = (x) => `${x.callFrame.functionName || 'anon'}`;
let t = 0; const blocks = []; let cur = null;
profile.samples.forEach((id, i) => {
  t += profile.timeDeltas[i] / 1000;
  const name = nm(nodes.get(id));
  if (name === '(idle)' || name === '(root)') { if (cur && t - cur.end > 4) { blocks.push(cur); cur = null; } return; }
  if (!cur) cur = { start: t, end: t, script: 0, cost: new Map() };
  const ms = profile.timeDeltas[i] / 1000; cur.end = t; if (name !== '(program)') cur.script += ms;
  const seen = new Set();
  for (let k = id; k !== undefined; k = parent.get(k)) { const f = nm(nodes.get(k)); if (!seen.has(f)) { seen.add(f); cur.cost.set(f, (cur.cost.get(f) ?? 0) + ms); } }
});
if (cur) blocks.push(cur);
const long = blocks.filter((b) => b.end - b.start > 50).map((b) => ({ at: Math.round(b.start), ms: Math.round(b.end - b.start), script: Math.round(b.script), top: [...b.cost].filter(([k]) => !['(root)', '(program)', 'anon'].includes(k)).sort((a, c) => c[1] - a[1]).slice(0, +arg('depth', 9)).map(([k, v]) => `${k} ${Math.round(v)}`) }));
const R = [...reqs.values()];
const before = (ms) => R.filter((r) => r.end && r.end <= ms).reduce((a, r) => a + r.bytes, 0);
console.log('phases:'); for (const p of phases) console.log(`  ${p.name}: ${p.at} ms, ${R.filter((r) => r.start <= p.at).length} requests, ${(before(p.at) / 1e6).toFixed(2)} MB`, JSON.stringify(p.heap));
console.log(`blocks over 50 ms: ${long.length}, total ${long.reduce((a, b) => a + b.ms, 0)} ms (${long.reduce((a, b) => a + b.script, 0)} ms script, the rest browser and software GPU)`);
for (const b of long) console.log(`  @${b.at} ${b.ms} ms (script ${b.script}): ${b.top.join(' > ')}`);
if (arg('json')) writeFileSync(arg('json'), JSON.stringify({ phases, long, reqs: R, perfLog }, null, 1));
