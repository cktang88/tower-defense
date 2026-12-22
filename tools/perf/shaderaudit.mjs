// Every shader built behind the loading screen: which object, what it cost to write and to compile, and which ones are the same.
//   npx vite build --minify false --outDir <dist> && npx vite preview --outDir <dist> --port 4391 --strictPort &
//   node tools/perf/shaderaudit.mjs "http://localhost:4391/?seed=3" [--gl] [--json out.json] [--idle seconds] [--shot out.png]
// Uses the browser's WebGPU on a software graphics card (--gl: WebGL2). Counts, bytes and script time are real; compile times are not a real card's.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const has = (k) => process.argv.includes(`--${k}`), arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const args = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
if (!has('gl')) args.push('--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader');
const b = await chromium.launch({ args }), p = await b.newPage({ viewport: { width: +arg('w', 192), height: +arg('h', 108) } });
p.on('pageerror', (e) => console.log('pageerror', e.message));
p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log(m.type(), m.text().slice(0, 300)); });
await p.addInitScript(() => {
  const A = (window.__audit = { builds: [], pipes: [], modules: [], long: [], steps: [], texts: [] });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) A.long.push([e.startTime, e.duration]); }).observe({ type: 'longtask', buffered: true });
  const step = () => (document.querySelector('#loading:not(.gone) .ld-label')?.textContent ?? 'after');
  // the title and detail lines as they change
  let seen = ''; setInterval(() => { const l = step(), d = document.querySelector('.ld-detail')?.textContent ?? ''; const t = `${l} | ${d.replace(/[\d.]+/g, '#')}`; if (t !== seen) { seen = t; A.texts.push([Math.round(performance.now()), l, d]); } }, 30);
  const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };
  const plain = (s) => { const ids = new Map(); return s.replace(/\/\/.*$/gm, '').replace(/([A-Za-z]+_?)(\d{2,})/g, (_, a, n) => { const k = a + n; if (!ids.has(k)) ids.set(k, a + '#' + ids.size); return ids.get(k); }); };
  // headless Chromium loses the graphics card when a WebGPU canvas is shown: draw to a plain texture instead
  const X = window.GPUCanvasContext?.prototype;
  if (X) { X.configure = function (c) { this.__c = c; this.__t = null; }; X.unconfigure = () => {}; X.getCurrentTexture = function () { const { width, height } = this.canvas; if (!this.__t || this.__t.width !== width || this.__t.height !== height) this.__t = this.__c.device.createTexture({ size: [width, height], format: this.__c.format, usage: 0x17 }); return this.__t; }; }
  // the software card falls over drawing the full picture; what is submitted does not change what is built
  if (window.GPUQueue && !location.hash.includes('draw')) GPUQueue.prototype.submit = function () {};
  const D = window.GPUDevice?.prototype;
  if (D) for (const f of ['createRenderPipeline', 'createRenderPipelineAsync']) { const o = D[f]; D[f] = function (d) { const t = performance.now(), r = o.call(this, d), q = { f, step: step(), label: d.label, at: t, js: performance.now() - t, wall: 0 }; A.pipes.push(q); if (r?.then) r.then(() => { q.wall = performance.now() - t; }, () => {}); else q.wall = q.js; return r; }; }
  const G = window.WebGL2RenderingContext?.prototype;
  if (G) { const o = G.linkProgram; G.linkProgram = function (x) { const t = performance.now(); o.call(this, x); A.pipes.push({ f: 'linkProgram', step: step(), at: t, js: performance.now() - t, wall: 0 }); }; }
  const t = setInterval(() => {
    const r = window.app?.engine?.renderer, n = r?._nodes; if (!n) return; clearInterval(t);
    const mk = n._createNodeBuilder;
    n._createNodeBuilder = function (ro, m) {
      const nb = mk.call(this, ro, m), o = ro.object, path = []; for (let q = o; q && path.length < 4; q = q.parent) path.unshift(q.name || q.type);
      const rec = { step: step(), path: path.join('/'), type: o.isInstancedMesh ? 'InstancedMesh' : o.type, mat: `${m.name || m.type}`, matId: m.uuid.slice(0, 6), shadow: !!m.isShadowPassMaterial, ctx: ro.context?.id, attrs: Object.keys(ro.geometry?.attributes ?? {}).join(), count: o.count, at: performance.now(), ms: 0, how: '' };
      const end = (t0, how) => { rec.ms += performance.now() - t0; rec.how = how; rec.v = nb.vertexShader?.length ?? 0; rec.f = nb.fragmentShader?.length ?? 0; rec.raw = hash((nb.vertexShader ?? '') + nb.fragmentShader); rec.same = hash(plain((nb.vertexShader ?? '') + nb.fragmentShader)); rec.sameF = hash(plain(nb.fragmentShader ?? '')); };
      const bs = nb.build, ba = nb.buildAsync;
      nb.build = function (...a) { const t0 = performance.now(), x = bs.apply(this, a); end(t0, 'in frame'); return x; };
      nb.buildAsync = async function (...a) { const t0 = performance.now(); nb.build = bs; const x = await ba.apply(this, a); end(t0, 'ahead'); return x; };
      A.builds.push(rec); return nb;
    };
  }, 1);
});
const t0 = Date.now(); await p.goto(process.argv[2]);
await p.waitForFunction(() => window.__ready === true, null, { timeout: 900000 });
const A = await p.evaluate(() => ({ ...window.__audit, ready: performance.now(), steps: window.app.loadTimes.steps, gpu: !!window.app.engine.renderer.backend.isWebGPUBackend }));
// --idle 60: what is still built in the background in that many seconds on the title screen
if (arg('idle')) { const n = A.builds.length; await p.waitForTimeout(+arg('idle') * 1000); const L = await p.evaluate((n) => window.__audit.builds.slice(n), n); A.later = L; if (has('list')) for (const q of L) console.log('later', Math.round(q.at), q.how, 'c' + q.ctx, q.mat, q.path); }
if (arg('shot')) { await p.setViewportSize({ width: +arg('sw', 1280), height: +arg('sh', 720) }); await p.waitForTimeout(3000); await p.screenshot({ path: arg('shot'), timeout: 300000 }); }
await b.close();
if (arg('json')) writeFileSync(arg('json'), JSON.stringify(A, null, 1));
const B = A.builds, uniq = (k) => new Set(B.map((q) => q[k])).size;
if (has('list')) for (const q of [...B].sort((a, c) => (a.same < c.same ? -1 : 1))) console.log(`${q.same.padEnd(8)} ${q.sameF.padEnd(8)} ${q.how.padEnd(8)} c${q.ctx} ${String(Math.round(q.ms)).padStart(5)} ms ${String(q.v + q.f).padStart(6)} B ${q.shadow ? 'shadow ' : ''}${q.mat}:${q.matId} ${q.type} ${q.path}`);
console.log(A.gpu ? 'WebGPU' : 'WebGL2', `ready after ${Math.round(A.ready)} ms (page), ${Date.now() - t0} ms`);
console.log(`shaders written ${B.length} (${B.filter((q) => q.how === 'ahead').length} ahead, ${B.filter((q) => q.how === 'in frame').length} in a frame, ${B.filter((q) => q.shadow).length} shadow), ${uniq('raw')} different texts, ${uniq('same')} different programs, ${uniq('sameF')} different fragment programs`);
console.log(`text ${(B.reduce((a, q) => a + q.v + q.f, 0) / 1024).toFixed(0)} kB, writing ${Math.round(B.reduce((a, q) => a + q.ms, 0))} ms, pipelines ${A.pipes.length}: ${Math.round(A.pipes.reduce((a, q) => a + q.js, 0))} ms script, ${Math.round(A.pipes.reduce((a, q) => a + q.wall, 0))} ms summed`);
if (A.later) { const L = A.later, by = {}; for (const q of L) { const k = q.path.split('/').slice(0, 2).join('/'); by[k] = (by[k] ?? 0) + 1; } console.log(`on the title screen: ${L.length} more (${L.filter((q) => q.how === 'in frame').length} in a frame), ${(L.reduce((a, q) => a + (q.v ?? 0) + (q.f ?? 0), 0) / 1024).toFixed(0)} kB, ${Math.round(L.reduce((a, q) => a + q.ms, 0))} ms:`, JSON.stringify(by)); }
for (const s of A.steps) console.log(`  ${s.id}: ${Math.round(s.ms)} ms, longest slice ${Math.round(s.worst)} ms, ${s.slices} slices`);
console.log(`tasks over 50 ms: ${A.long.length}, longest ${Math.round(Math.max(0, ...A.long.map((q) => q[1])))} ms`);
