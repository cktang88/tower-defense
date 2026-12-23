// Loading timeline in a real browser: requests, bytes, and every main-thread block over 50 ms with what caused it.
//   npx vite build --minify false --outDir <dist> && npx vite preview --outDir <dist> --port 4391 --strictPort &
//   node tools/perf/loadtrace.mjs "http://localhost:4391/?seed=3&fast=1" [--play] [--waves 2] [--kbps 1600] [--cpu 4] [--shots dir] [--json out.json] [--warm]
// --play starts a run from the title and follows it to the first playable frame; --waves N then plays N waves.
// --runs N then starts N more runs and reports what stays in memory. The window is tiny (--w, --h) so that software pixels
// don't drown the script time. Rendering here is software: GPU and shader-driver times mean nothing, script blocks and bytes do.
// --nocard leaves the drawing out: then normal quality can be measured too, and the times are those of a machine with a quick card.
// --level light starts that battle instead of a free run; leave ?seed= out then, or the title shows another land.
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
if (arg('cpu')) await cdp.send('Emulation.setCPUThrottlingRate', { rate: +arg('cpu') }); // --cpu 4: a processor four times slower
await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 1000 });
await cdp.send('Profiler.start');
t0 = Date.now();
const mark = async (name) => { console.error(`${Math.round((Date.now() - t0) / 1000)} s  ${name}`); phases.push({ name, at: Date.now() - t0, heap: await page.evaluate(() => { const a = window.app, m = a?.engine?.renderer?.info?.memory; return m ? { geometries: m.geometries, textures: m.textures, heapMB: Math.round(performance.memory.usedJSHeapSize / 1e6) } : null; }) }); };
await page.addInitScript(() => { window.__long = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push([e.startTime, e.duration]); }).observe({ type: 'longtask', buffered: true }); });
await cdp.send('Performance.enable');
// --nocard: nothing is drawn and the card is always done at once, so what is left is the network, our code and shader building
if (has('nocard')) await page.addInitScript(() => { const P = WebGL2RenderingContext.prototype;
  for (const f of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements', 'generateMipmap', 'blitFramebuffer']) P[f] = () => {};
  P.clientWaitSync = () => 0x911a; });
const shots = arg('shots'); let shooting = !!shots, n = 0;
if (shots) mkdirSync(shots, { recursive: true });
const shooter = (async () => { while (shooting) { await page.screenshot({ path: `${shots}/${String(n++).padStart(2, '0')}-${Date.now() - t0}.png`, timeout: 60000 }).catch(() => {}); await new Promise((r) => setTimeout(r, +arg('every', 700))); } })();
await page.goto(url, { waitUntil: 'commit' });
await page.waitForFunction(() => window.__ready === true, null, { timeout: 400000, polling: 50 });
await mark('title');
if (has('play')) {
  await page.waitForTimeout(3000); await mark('title + 3 s');
  await page.evaluate((level) => { window.__ready = false; const a = window.app; a.frames = 0; a.beginRun(level ? { level } : { seed: 11 }); }, arg('level', ''));
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 400000, polling: 50 });
  await mark('first playable frame');
}
for (let w = 0; w < +arg('waves', 0); w++) {
  await page.evaluate(() => { const g = window.app.game; if (g.run.phase === 'draft') g.chooseDraft(0); g.startWave(); });
  await page.waitForTimeout(+arg('waveMs', 6000)); await mark(`wave ${w + 1}`);
  await page.evaluate(() => { const g = window.app.game; for (let i = 0; i < 20000 && g.run.phase === 'wave'; i++) { g.update(1 / 30); g.world.drain(); } });
  await page.waitForTimeout(1500);
}
// --acts: the next two lands, prepared during quiet waves and then swapped in
if (has('acts')) for (const [wave, biome] of [[6, 'frost'], [13, 'inferno']]) {
  await page.evaluate((w) => { const a = window.app, r = a.game.run; r.phase = 'build'; r.wave = w; }, wave);
  const t = Date.now();
  await page.waitForFunction(() => window.app.env.landReady, null, { timeout: 400000, polling: 100 });
  await mark(`${biome} prepared (took ${Date.now() - t} ms)`);
  const gap = await page.evaluate((b) => new Promise((done) => { const a = window.app; a.game.biome = b; const t = performance.now(); let n = 0, worst = 0, last = t; const f = () => { const q = performance.now(); worst = Math.max(worst, q - last); last = q; if (++n > 4) done({ worst: Math.round(worst), lastBiome: a.lastBiome }); else requestAnimationFrame(f); }; requestAnimationFrame(f); }), biome);
  await page.waitForTimeout(4000); await mark(`${biome} shown (worst frame of the swap ${gap.worst} ms, now ${gap.lastBiome})`);
}
for (let r = 0; r < +arg('runs', 0); r++) {
  await page.evaluate((seed) => { window.__ready = false; const a = window.app; a.frames = 0; a.beginRun({ seed, layout: seed % 5 }); }, 20 + r);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 400000, polling: 50 });
  await page.waitForTimeout(4000); await mark(`new run ${r + 1}`);
}
shooting = false; await shooter;
const tasks = await page.evaluate(() => window.__long);
const nav = (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'NavigationStart').value * 1000;
const { profile } = await cdp.send('Profiler.stop');
const steps = await page.evaluate(() => window.app?.loadTimes?.steps ?? null).catch(() => null);
await browser.close();
// --- main-thread tasks over 50 ms (the browser's own list) and what the profiler saw inside each
const nodes = new Map(profile.nodes.map((x) => [x.id, x])), parent = new Map();
for (const x of profile.nodes) for (const c of x.children ?? []) parent.set(c, x.id);
const nm = (x) => `${x.callFrame.functionName || 'anon'}`;
const long = tasks.map(([at, ms]) => ({ at: Math.round(at), ms: Math.round(ms), script: 0, cost: new Map() }));
for (const q of steps ?? []) { q.script = 0; q.cost = new Map(); }
let t = profile.startTime / 1000 - nav, k = 0;
profile.samples.forEach((id, i) => {
  const ms = profile.timeDeltas[i] / 1000; t += ms;
  while (k < long.length && t > long[k].at + long[k].ms) k++;
  const name = nm(nodes.get(id));
  if (name === '(idle)' || name === '(root)') return;
  for (const b of [long[k], steps?.find((q) => q.at !== undefined && t >= q.at && t < q.at + q.ms)]) {
    if (!b || t < b.at) continue;
    if (name !== '(program)') b.script += ms;
    const seen = new Set();
    for (let q = id; q !== undefined; q = parent.get(q)) { const f = nm(nodes.get(q)); if (!seen.has(f)) { seen.add(f); b.cost.set(f, (b.cost.get(f) ?? 0) + ms); } }
  }
});
for (const b of [...long, ...(steps ?? []).filter((q) => q.cost)]) { b.script = Math.round(b.script); b.top = [...b.cost].filter(([f]) => !['(root)', '(program)', 'anon'].includes(f)).sort((a, c) => c[1] - a[1]).slice(0, +arg('depth', 9)).map(([f, v]) => `${f} ${Math.round(v)}`); delete b.cost; }
const R = [...reqs.values()];
const before = (ms) => R.filter((r) => r.end && r.end <= ms).reduce((a, r) => a + r.bytes, 0);
console.log('phases:'); for (const p of phases) console.log(`  ${p.name}: ${p.at} ms, ${R.filter((r) => r.start <= p.at).length} requests, ${(before(p.at) / 1e6).toFixed(2)} MB`, JSON.stringify(p.heap));
if (steps) { console.log('steps:'); for (const q of steps) console.log(`  ${q.id}: ${Math.round(q.ms)} ms, script ${q.script}, longest slice ${Math.round(q.worst)} ms, ${q.slices} slices: ${(q.top ?? []).join(' > ')}`); }
const worst = Math.max(0, ...long.map((b) => b.script));
console.log(`main-thread tasks over 50 ms: ${long.length}, worst script time ${worst} ms, total ${long.reduce((a, b) => a + b.ms, 0)} ms (${long.reduce((a, b) => a + b.script, 0)} ms script, the rest browser and software GPU)`);
for (const b of long.filter((q) => q.ms >= +arg('min', 50))) console.log(`  @${b.at} ${b.ms} ms (script ${b.script}): ${b.top.join(' > ')}`);
if (arg('json')) writeFileSync(arg('json'), JSON.stringify({ phases, long, reqs: R, steps }, null, 1));
