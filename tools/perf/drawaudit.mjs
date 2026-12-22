// What is drawn in one frame, pass by pass and object by object, at two zooms: draws, triangles, script time.
//   node tools/perf/drawaudit.mjs "http://localhost:4391/?seed=3" [--zoom 62,200] [--wave 6] [--demo showcase] [--list] [--json out.json]
// Same browser WebGPU as shaderaudit.mjs, with nothing sent to the software card: counts are real, picture times are not measured.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const has = (k) => process.argv.includes(`--${k}`), arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
p.on('pageerror', (e) => console.log('pageerror', e.message));
await p.addInitScript(() => {
  const X = GPUCanvasContext.prototype;
  X.configure = function (c) { this.__c = c; this.__t = null; }; X.unconfigure = () => {};
  X.getCurrentTexture = function () { const { width, height } = this.canvas; if (!this.__t || this.__t.width !== width || this.__t.height !== height) this.__t = this.__c.device.createTexture({ size: [width, height], format: this.__c.format, usage: 0x17 }); return this.__t; };
  GPUQueue.prototype.submit = function () {};
});
await p.goto(process.argv[2]);
await p.waitForFunction(() => window.__ready === true, null, { timeout: 900000, polling: 200 }); console.error('title');
// from here frames are drawn by hand: the loop would spend the machine on pictures nobody sees
await p.evaluate(async ({ demo, waves }) => {
  const a = window.app, g = a.game, rest = () => new Promise((q) => setTimeout(q, 5));
  a.engine.renderer.setAnimationLoop(null);
  window.__step = async (n) => { for (let i = 0; i < n; i++) { a.frame(performance.now()); await rest(); } };
  window.__ready = false; a.frames = 0; a.beginRun({ seed: 3 });
  while (a.busy) await rest();
  await window.__step(5);
  if (demo) a.demo(demo);
  g.run.wave = waves;
  g.startWave();
  for (let i = 0; i < 25 * 30; i++) { g.update(1 / 30); g.world.drain(); if (i % 30 === 0) await rest(); }
}, { demo: arg('demo', 'showcase'), waves: +arg('wave', 5) });
console.error('wave');
for (let i = 0; i < 60; i++) await p.evaluate(() => window.__step(3)); // monsters arrive, shaders are built
const out = [];
for (const z of arg('zoom', '62,200').split(',').map(Number)) {
  const R = await p.evaluate(async (dist) => {
    const a = window.app, r = a.engine.renderer, be = r.backend;
    a.rig.dist = a.rig.wantDist = dist; a.game.paused = true;
    const next = () => window.__step(1);
    for (let i = 0; i < 4; i++) await next();
    const log = []; let on = true;
    const draw = be.draw; be.draw = function (ro, info) { if (on) { const o = ro.object, path = []; for (let q = o; q && path.length < 4; q = q.parent) path.unshift(q.name || q.type); const dp = ro.getDrawParameters(); log.push([ro.context.id, path.join('/'), ro.material.name || ro.material.type, dp ? Math.round(dp.vertexCount / 3) * dp.instanceCount : 0, dp?.instanceCount ?? 0, !!ro.camera?.isShadowCamera || ro.material.isShadowPassMaterial === true]); } return draw.call(this, ro, info); };
    const f = a.engine.render, ms = []; a.engine.render = function () { const t = performance.now(); f.call(this); ms.push(performance.now() - t); };
    const N = 4; for (let i = 0; i < N; i++) await next(); on = false;
    for (let i = 0; i < 20; i++) await next();
    be.draw = draw; a.engine.render = f;
    return { N, log, ms, alive: a.game.world.aliveCount, towers: a.game.world.towers.length };
  }, z);
  out.push({ zoom: z, ...R });
  const per = new Map(); let tri = 0, sh = 0;
  for (const [c, path, , t, n, s] of R.log) { tri += t; if (s) sh++; const k = `${s ? 'shadow' : `c${c}`} ${path}`, q = per.get(k) ?? { n: 0, t: 0, i: 0 }; q.n++; q.t += t; q.i += n; per.set(k, q); }
  const groups = new Map(); for (const [k, q] of per) { const c = k.slice(0, k.indexOf(' ')), g = `${c} ${k.slice(k.indexOf(' ') + 1).split('/').slice(0, 2).join('/')}`, e = groups.get(g) ?? [0, 0]; e[0] += q.n; e[1] += q.t; groups.set(g, e); }
  R.ms.sort((x, y) => x - y);
  console.log(`zoom ${z}: ${(R.log.length / R.N).toFixed(0)} draws a frame (${(sh / R.N).toFixed(0)} of them shadow), ${(tri / R.N / 1e6).toFixed(2)} M triangles, render script ${R.ms[R.ms.length >> 1].toFixed(1)} ms median; ${R.alive} foes, ${R.towers} towers`);
  for (const [g, [n, t]] of [...groups].sort((x, y) => y[1][0] - x[1][0])) console.log(`  ${(n / R.N).toFixed(1).padStart(6)} draws ${(t / R.N / 1000).toFixed(0).padStart(6)} k tri  ${g}`);
  if (has('list')) for (const [k, q] of [...per].sort((x, y) => y[1].n - x[1].n)) console.log(`     ${(q.n / R.N).toFixed(1).padStart(5)} ${(q.t / R.N / 1000).toFixed(0).padStart(6)}k x${Math.round(q.i / q.n)} ${k}`);
}
if (arg('json')) writeFileSync(arg('json'), JSON.stringify(out));
await b.close();
