// What a click on a monster costs, in a real browser: every main-thread block over 30 ms after the click, and the functions in it.
//   npx vite build --minify false --outDir <dist> && npx vite preview --outDir <dist> --port 4392 --strictPort --bypass-lock &
//   node tools/perf/clicktrace.mjs http://localhost:4392/ [--wait 4000] [--shot out.png]
// Three clicks in a wave: a first monster, another kind, the first kind again. Pixels are switched off (see below): only
// script blocks mean something. --wait: how long the wave runs before the first click.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2], arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: +arg('w', 1280), height: +arg('h', 720) } });
const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page);
page.on('pageerror', (e) => console.log('pageerror', e.message));
await page.addInitScript(() => { window.__long = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push([e.startTime, e.duration]); }).observe({ type: 'longtask', buffered: true }); });
// no pixels until a picture is wanted: in software they would take minutes and hide the script time
await page.addInitScript(() => { window.__pixels = false; const P = WebGL2RenderingContext.prototype; for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'blitFramebuffer', 'clear', 'clearBufferfv', 'generateMipmap']) { const f = P[k]; P[k] = function (...a) { if (window.__pixels) f.apply(this, a); }; } });
await page.goto(`${url}?seed=3`);
await page.waitForFunction(() => window.__ready, null, { timeout: 900000, polling: 50 });
await page.evaluate((w) => { window.__ready = false; const a = window.app; a.frames = 0; a.beginRun({ seed: 11 }); a.game.run.wave = w; }, +arg('wave', 4));
await page.waitForFunction(() => window.__ready, null, { timeout: 900000, polling: 50 });
// let the loading that belongs to the quiet time before a wave finish, or it would be counted as the click's
const quiet = Date.now(); while (Date.now() - quiet < +arg('settle', 60000) && await page.evaluate(() => (window.app.warmer.inFlight || window.app.jobs?.pending.length || 0) > 0)) await page.waitForTimeout(500);
console.log(`settled after ${Math.round((Date.now() - quiet) / 1000)} s`);
// name every shader written from here on
await page.evaluate(() => {
  const n = window.app.engine.renderer._nodes, f = n.getForRender, seen = new WeakSet(); window.__wrote = [];
  n.getForRender = function (ro, ...a) { const t = performance.now(), out = f.call(this, ro, ...a), d = performance.now() - t; if (!seen.has(ro) && d > 1) window.__wrote.push([Math.round(t), Math.round(d), ro.object?.name || ro.material?.name || ro.material?.type, ro.camera?.type === 'PerspectiveCamera' ? (ro.camera === window.app.inspectView.portraitCam ? 'portrait' : 'view') : 'shadow']); seen.add(ro); return out; };
});
if (process.argv.includes('--rungs')) { // the automatic quality may never rebuild a shader: every rung, down and up again
  for (const r of [1, 0, 1, 2, 3, 4, 5, 6, 5, 2, 1]) {
    const n = await page.evaluate(async (r) => {
      const a = window.app, G = a.quality.governor; G.auto; G.frame = () => {}; window.__wrote.length = 0; G.picture = r; G.onChange();
      for (let i = 0; i < 6; i++) await new Promise((go) => requestAnimationFrame(go));
      const C = a.engine.renderer._renderContexts._renderContexts;
      return { shaders: window.__wrote.length, ms: window.__wrote.reduce((q, w) => q + w[1], 0), some: window.__wrote.slice(0, 5).map((w) => w[2] + ':' + w[3]), contexts: Object.keys(C) };
    }, r);
    console.log('rung', r, JSON.stringify(n));
  }
  await browser.close(); process.exit(0);
}
await page.evaluate(() => window.app.game.startWave());
await page.waitForTimeout(+arg('wait', 4000));
await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
const click = async (name, kind) => {
  await cdp.send('Profiler.start');
  const at = await page.evaluate((kind) => {
    const a = window.app, w = a.game.world; window.__kinds ??= [];
    let i = -1; for (let k = 0; k < w.eAlive.length; k++) if (w.eAlive[k] && (kind < 0 ? !window.__kinds.includes(w.eType[k]) : w.eType[k] === window.__kinds[kind])) { i = k; break; }
    if (i < 0) return null;
    if (kind < 0) window.__kinds.push(w.eType[i]);
    const t = performance.now(); a.inspectFoe(i, true); const took = performance.now() - t;
    window.__live = new Promise((done) => { const t0 = performance.now(), f = () => { const el = document.querySelector('.insp-portrait'); if ((el && el.classList.contains('live')) || performance.now() - t0 > 25000) done(performance.now() - t0); else requestAnimationFrame(f); }; f(); });
    return { t, took, type: w.eType[i] };
  }, kind);
  if (!at) { console.log(name, 'no such monster on the field'); await cdp.send('Profiler.stop'); return; }
  const live = await page.evaluate(() => window.__live);
  await page.waitForTimeout(2500);
  const { profile } = await cdp.send('Profiler.stop');
  const long = await page.evaluate((t) => window.__long.filter((l) => l[0] + l[1] > t).map((l) => [Math.round(l[0] - t), Math.round(l[1])]), at.t);
  console.log(`\n${name} (kind ${at.type}): the click itself ${at.took.toFixed(1)} ms, picture live after ${Math.round(live)} ms, worst block ${Math.max(0, ...long.map((l) => l[1]))} ms`);
  console.log('  blocks [after click, length]:', JSON.stringify(long.sort((a, b) => b[1] - a[1]).slice(0, 12)));
  console.log('  shaders written in a frame [after click, ms, what, for]:', JSON.stringify((await page.evaluate((t) => window.__wrote.splice(0).filter((w) => w[0] >= t - 1).map((w) => [Math.round(w[0] - t), ...w.slice(1)]), at.t)).sort((a, b) => b[1] - a[1]).slice(0, 16)));
  const by = new Map(profile.nodes.map((n) => [n.id, n])), up = new Map(); for (const n of profile.nodes) for (const c of n.children ?? []) up.set(c, n.id);
  const sum = new Map();
  profile.samples.forEach((s, i) => { const d = profile.timeDeltas[i] / 1000, seen = new Set(); for (let k = s; k; k = up.get(k)) { const f = by.get(k).callFrame.functionName; if (f && !seen.has(f)) { seen.add(f); sum.set(f, (sum.get(f) ?? 0) + d); } } });
  console.log('  ' + [...sum].filter(([f]) => !['(root)', '(idle)', '(program)'].includes(f)).sort((a, b) => b[1] - a[1]).slice(0, +arg('top', 45)).map(([f, t]) => `${f} ${Math.round(t)}`).join(', '));
};
await click('first click', -1);
if (arg('shot')) { await page.evaluate(() => { window.__pixels = true; }); await page.setViewportSize({ width: 1280, height: 720 }); await page.waitForTimeout(3000); await page.screenshot({ path: arg('shot'), timeout: 200000 }); await page.evaluate(() => { window.__pixels = false; }); await page.setViewportSize({ width: 1280, height: 720 }); }
await click('another kind', -1);
await click('the first kind again', 0);
await browser.close();
