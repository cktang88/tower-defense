// Which shaders are written while the page waits for them, and when: node tools/perf/shaderlog.mjs <url> [--play] [--wait 20000]
// "ahead" were built in advance (render/warm.ts); "in frame" held up the frame that first drew the object.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 160, height: 90 } });
p.on('pageerror', (e) => console.log('pageerror', e.message)); p.on('console', (m) => { if (m.type() === 'error') console.log('console', m.text().slice(0, 400)); });
await p.addInitScript(() => {
  window.__sh = []; window.__phase = 'start';
  const t = setInterval(() => {
    const n = window.app?.engine?.renderer?._nodes; if (!n) return; clearInterval(t);
    const mk = n._createNodeBuilder;
    n._createNodeBuilder = function (ro, m) {
      const nb = mk.call(this, ro, m), name = `${ro.object?.name || ro.object?.parent?.name || ro.object?.type}/${m.isShadowPassMaterial ? 'shadow' : m.type}`;
      const where = () => (document.querySelector('#loading:not(.gone) .ld-label')?.textContent ?? '') + '|' + window.__phase;
      for (const f of ['build', 'buildAsync']) { const o = nb[f]; nb[f] = function (...a) { const t0 = performance.now(), r = o.apply(this, a); if (f === 'buildAsync' || !nb.__async) window.__sh.push([where(), f === 'build' ? 'in frame' : 'ahead', name, Math.round(performance.now() - t0), ro.context?.id]); if (f === 'buildAsync') nb.__async = true; return r; }; }
      return nb;
    };
  }, 5);
});
await p.goto(process.argv[2]); const ready = () => p.waitForFunction(() => window.__ready === true, null, { timeout: 900000 });
await ready(); await p.evaluate(() => { window.__phase = 'title'; }); await p.waitForTimeout(+arg('wait', 20000));
if (process.argv.includes('--play')) {
  await p.evaluate(() => { window.__phase = 'new run'; window.app.beginRun({ seed: 11 }); }); await ready();
  await p.evaluate(() => { window.__phase = 'build phase'; }); await p.waitForTimeout(+arg('wait', 20000));
  await p.evaluate(() => { window.__phase = 'wave 1'; window.app.game.startWave(); }); await p.waitForTimeout(+arg('wait', 20000));
}
const log = await p.evaluate(() => window.__sh), sum = {};
for (const [w, k, n, ms, c] of log) { const s = (sum[`${w} ${k}`] ??= { n: 0, ms: 0, names: {} }); s.n++; s.ms += ms; const q = `${n}@${c}`; s.names[q] = (s.names[q] ?? 0) + 1; }
for (const [k, s] of Object.entries(sum)) console.log(`${k}: ${s.n} shaders, ${s.ms} ms\n   ${Object.entries(s.names).map(([a, c]) => (c > 1 ? `${a} x${c}` : a)).join(', ').slice(0, 1500)}`);
await b.close();
