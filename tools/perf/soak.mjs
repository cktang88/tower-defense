// Does anything creep up over a long siege? A bot plays one in a real page at normal speed and every minute this counts, after a forced
// clean-up, what is held: heap, page elements, sound nodes, buffers, textures and shaders on the card, and how long our frames take.
//   npx vite build --minify false --outDir <dist> && npx vite preview --outDir <dist> --port 4391 --strictPort &
//   node tools/perf/soak.mjs "http://localhost:4391/?webgl=1&seed=3&quality=high" --minutes 60 [--rest 20] [--speed 1] [--look 20] [--json out.json] [--probe ask.js: evaluated in both pages at the end]
// At the end the same save is opened in a fresh page: what the old page holds beyond that has piled up, the rest is the size of the battle.
// Nothing is drawn (as in loadtrace --nocard), so frame times are our code only and the card's own time is missing.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { buildSync } from 'esbuild';
const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2], arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const bot = buildSync({ entryPoints: [new URL('soak-bot.ts', import.meta.url).pathname], bundle: true, write: false, format: 'iife', target: 'es2022', logLevel: 'error', define: { 'process.env': '{}' } }).outputFiles[0].text;
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 640, height: 360 } });
await ctx.addInitScript(() => {
  const P = WebGL2RenderingContext.prototype, n = (window.__gl = {});
  for (const f of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements', 'generateMipmap', 'blitFramebuffer']) P[f] = () => {};
  P.clientWaitSync = () => 0x911a;
  for (const k of ['Buffer', 'Texture', 'Program', 'Shader', 'VertexArray', 'Framebuffer', 'Renderbuffer']) {
    n[k] = 0; const live = new WeakSet(), make = P[`create${k}`], drop = P[`delete${k}`];
    P[`create${k}`] = function (...a) { const o = make.apply(this, a); if (o) { live.add(o); n[k]++; } return o; };
    P[`delete${k}`] = function (o) { if (o && live.delete(o)) n[k]--; return drop.call(this, o); };
  }
});
async function open(continues) {
  const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page);
  const told = new Set(); page.on('pageerror', (e) => { if (!told.has(e.message)) { told.add(e.message); console.log('pageerror', (e.stack ?? e.message).slice(0, 600)); } });
  await cdp.send('Performance.enable'); await cdp.send('HeapProfiler.enable');
  const ready = () => page.waitForFunction(() => window.__ready === true, null, { timeout: 500000 });
  await page.goto(url); await ready();
  await page.evaluate((c) => { window.__ready = false; const a = window.app; a.frames = 0; a.beginRun(c ? { continue: true } : { seed: 3 }); }, continues);
  await ready(); await page.mouse.click(320, 20); // sound starts with the first click
  await page.evaluate(() => { const a = window.app, f = a.frame.bind(a), L = (window.__ms = []); a.game.paused = false; a.frame = (t) => { const b = performance.now(); f(t); L.push([performance.now() - b, a.game.world.aliveCount, a.game.run.phase === 'wave' ? 1 : 0]); }; });
  await page.evaluate(bot);
  return { page, cdp };
}
const med = (x, p = 0.5) => { x.sort((a, b) => a - b); return x.length ? +x[Math.min(x.length - 1, Math.floor(x.length * p))].toFixed(1) : null; };
async function count({ page, cdp }, name) {
  for (let i = 0; i < 2; i++) await cdp.send('HeapProfiler.collectGarbage');
  const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((q) => [q.name, q.value])), heap = await cdp.send('Runtime.getHeapUsage');
  const s = await page.evaluate(() => { const a = window.app, w = a.game.world, i = a.engine.renderer.info.memory, L = window.__ms.splice(0); return { L, gl: { ...window.__gl }, geometries: i.geometries, textures: i.textures, wave: a.game.run.wave, phase: a.game.run.phase, foes: w.aliveCount, towers: w.towers.length, biome: a.game.biome, looks: window.soak.looks, done: window.soak.done }; });
  const { L, ...rest } = s, all = L.map((q) => q[0]);
  const row = { name, ...rest, heapMB: +(heap.usedSize / 1e6).toFixed(1), buffersMB: +((heap.backingStorageSize ?? 0) / 1e6).toFixed(1), nodes: m.Nodes, listeners: m.JSEventListeners, sounds: m.AudioHandlers, frames: L.length,
    calm: med(L.filter((q) => !q[2]).map((q) => q[0])), wave50: med(L.filter((q) => q[2]).map((q) => q[0])), p99: med(all, 0.99), foesMean: Math.round(L.reduce((x, q) => x + q[1], 0) / Math.max(1, L.length)) };
  console.log(`${name} w${row.wave} ${row.biome} foes ${row.foesMean} towers ${row.towers} | heap ${row.heapMB} + ${row.buffersMB} MB | dom ${row.nodes} on ${row.listeners} snd ${row.sounds} | geo ${row.geometries} tex ${row.textures} gl ${Object.values(row.gl).join('/')} | ms calm ${row.calm} wave ${row.wave50} p99 ${row.p99} (${row.frames})`);
  return row;
}
/** ten quiet seconds under the profiler: ms per frame by function, everything it calls included */
async function profile({ page, cdp }) {
  await cdp.send('Profiler.enable'); await page.evaluate(() => { window.__ms.length = 0; });
  await cdp.send('Profiler.start'); await page.waitForTimeout(10000);
  const { profile: p } = await cdp.send('Profiler.stop'), frames = await page.evaluate(() => window.__ms.length), at = new Map(p.nodes.map((n) => [n.id, n])), up = new Map(), out = {};
  for (const n of p.nodes) for (const c of n.children ?? []) up.set(c, n.id);
  p.samples.forEach((id, i) => { const seen = new Set(); for (let q = id; q !== undefined; q = up.get(q)) { const c = at.get(q).callFrame, f = `${c.functionName}:${c.lineNumber}`; if (!seen.has(f)) { seen.add(f); out[f] = (out[f] ?? 0) + p.timeDeltas[i] / 1000 / frames; } } });
  return out;
}
const lists = (o) => o.page.evaluate(() => window.soak.lists());
const old = await open(false), rows = [], t0 = Date.now(), end = +arg('minutes', 60);
await old.page.evaluate(([r, l, s]) => { window.app.game.speed = s; window.soak.play(r, l); }, [+arg('rest', 20), +arg('look', 20) * 2, +arg('speed', 1)]);
console.log('gl =', 'Buffer/Texture/Program/Shader/VertexArray/Framebuffer/Renderbuffer');
const held = [];
for (let k = 1; k <= end; k++) {
  await old.page.waitForTimeout(Math.max(0, t0 + k * 60000 - Date.now()));
  rows.push(await count(old, `${k} min`));
  if (k === 5 || k % 15 === 0) held.push(await lists(old));
  if (arg('json')) writeFileSync(arg('json'), JSON.stringify({ rows, held }));
  if (rows.at(-1).done) break;
}
// the same battle in a page that has not lived through the siege
await old.page.waitForFunction(() => window.app.game.run.phase !== 'wave' || window.soak.done, null, { timeout: 900000 }).catch(() => {});
await old.page.evaluate(() => { window.soak.done = true; const a = window.app; a.ui.state.selected = null; a.inspector.close(); a.game.autosave(); });
// both pages look at the same place at normal speed, or the frame times say nothing
const look = (o) => o.page.evaluate(() => { window.app.game.speed = 1; const r = window.app.rig; r.glide = null; r.target.set(0, 0, 0); r.dist = r.wantDist = 80; r.yaw = 0; });
await look(old);
await old.page.waitForTimeout(15000); await old.page.evaluate(() => { window.__ms.length = 0; }); await old.page.waitForTimeout(15000);
const was = await count(old, 'old page, same break'), a = await lists(old), aHeld = await old.page.evaluate(() => window.soak.held()), aCost = await profile(old), aCalm = await old.page.evaluate(() => window.soak.calm());
if (arg('probe')) console.log('probe old', JSON.stringify(await old.page.evaluate(readFileSync(arg('probe'), 'utf8')), null, 1));
await old.page.close();
const fresh = await open(true); await fresh.page.evaluate(() => { window.soak.done = true; }); await look(fresh);
await fresh.page.waitForTimeout(40000); await fresh.page.evaluate(() => { window.__ms.length = 0; }); await fresh.page.waitForTimeout(15000);
const now = await count(fresh, 'fresh page, same save'), b = await lists(fresh), bHeld = await fresh.page.evaluate(() => window.soak.held()), bCost = await profile(fresh), bCalm = await fresh.page.evaluate(() => window.soak.calm());
if (arg('probe')) console.log('probe fresh', JSON.stringify(await fresh.page.evaluate(readFileSync(arg('probe'), 'utf8')), null, 1));
const more = (x, y, least, n, f = (v) => v) => Object.entries(x).map(([k, v]) => [k, v, y[k] ?? 0]).filter(([, v, w]) => v - w >= least).sort((p, q) => q[1] - q[2] - p[1] + p[2]).slice(0, n).forEach(([k, v, w]) => console.log(`  ${f(v)} (fresh ${f(w)})  ${k}`));
console.log('held by the card, more in the old page:'); more(aHeld, bHeld, 1, 60); console.log('  all of it, MB:', Object.entries(aHeld).filter(([k]) => k.startsWith('MB ')).sort((p, q) => q[1] - p[1]).slice(0, 12).map(([k, v]) => `${k.slice(3)} ${v} (${bHeld[k] ?? 0})`).join(', '));
console.log(`draws a frame ${aCalm['all draws']} (fresh ${bCalm['all draws']}), uploads ${aCalm.uploads} (${bCalm.uploads}), paused ${aCalm.paused} (${bCalm.paused}); drawn more in the old page:`); more(aCalm, bCalm, 0.2, 40);
console.log('ms a frame, more in the old page:'); more(aCost, bCost, 0.08, 45, (v) => v.toFixed(2));
console.log('lists longer in the old page:');
more(a, b, 40, 40);
if (arg('json')) writeFileSync(arg('json'), JSON.stringify({ rows, held, was, now, a, b, aHeld, bHeld, aCost, bCost, aCalm, bCalm }));
await browser.close();
console.log('END');
