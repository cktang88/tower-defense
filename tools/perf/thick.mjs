// Where our own time goes in the thick of a battle, in the real page: 28 towers, a tower's panel open, a crowd kept at `--foes` out of the kinds
// of wave `--wave`. Every frame is a sixtieth of a second of play however long it took, chance is seeded, so two builds do the same work.
//   npx vite build --minify false --outDir <dist> && npx vite preview --outDir <dist> --port 4391 --strictPort &
//   node tools/perf/thick.mjs "http://localhost:4391/?webgl=1&seed=3&quality=high" [--foes 1000,2500,4600] [--wave 16] [--frames 400] [--n 40] [--panel 0] [--prof out]
//   ... --alloc 1    garbage: KiB a frame by function          ... --whole 1    one real wave from its call to the break after it: every frame over --over 30 ms, and what it did
// Milliseconds a frame: by part (what drawFrame calls), then by function, its own time only. Nothing is drawn (as in soak.mjs), so the card's time is missing.
// Compare two builds by turns, at least three runs each: the machine's speed drifts. `--short 1` prints one line for each crowd.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2], arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const crowds = arg('foes', '1000,2500,4600').split(',').map(Number), N = +arg('n', 40), whole = arg('whole') === '1', short = arg('short') === '1';
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage(), cdp = await page.context().newCDPSession(page);
await page.addInitScript(() => {
  const P = WebGL2RenderingContext.prototype; P.clientWaitSync = () => 0x911a;
  for (const f of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements', 'generateMipmap', 'blitFramebuffer']) P[f] = () => {};
  let u = 12345; Math.random = () => ((u = (u * 48271) % 2147483647) - 1) / 2147483646;
});
const told = new Set(); page.on('pageerror', (e) => { if (!told.has(e.message)) { told.add(e.message); console.log('pageerror', (e.stack ?? e.message).slice(0, 500)); } });
const ready = () => page.waitForFunction(() => window.__ready === true, null, { timeout: 300000 });
await page.goto(url); await ready();
await page.evaluate(() => { window.__ready = false; window.app.beginRun({ seed: 3 }); }); await ready();
console.log(await page.evaluate(([wave, panel, whole]) => {
  const a = window.app, g = a.game, w = g.world, el = ['fire', 'frost', 'lightning', 'gravity', 'poison', 'arcane', 'gold'], ds = ['bolt', 'cannon', 'nova', 'beam', 'arc', 'bolt', 'meteor', 'summon', 'bolt', 'cannon'];
  const mods = [['chain', 'rapid', 'bounce'], ['split', 'split', 'explosive'], ['shatter', 'explosive'], ['orbit', 'multishot'], ['multishot', 'chain'], ['vortex', 'rapid'], ['lingering'], ['homing'], ['rapid'], ['lingering', 'explosive']];
  let n = 0; w.gold = 1e7;
  for (const off of [7, -7, 10, -10]) for (const p of g.map.paths) for (let k = 4; k < p.pts.length / 2 && n < 28; k += 7) {
    const x = p.pts[k * 2] + off, z = p.pts[k * 2 + 1] + off * 0.5;
    if (g.canPlace(x, z)) { const t = w.placeTower({ delivery: ds[n % 10], element: el[n % 7], mods: mods[n % 10], when: 'none', what: 'nova' }, x, z); if (t) { t.level = 8; n++; } }
  }
  w.recompileAll(); w.lives = w.maxLives = 1e9; w.lastStandUsed = true; g.run.wave = wave - 1; g.paused = false;
  a.rig.target.set(0, 0, 0); a.rig.dist = a.rig.wantDist = 90;
  if (panel) { a.ui.state.selected = w.towers[1].id; a.ui.render(); }
  let seed = 777, now = performance.now(); const rnd = () => ((seed = (seed * 48271) % 2147483647) - 1) / 2147483646;
  const T = (window.__t = { foes: 0, log: [], kinds: [], note: '' }), f = a.frame.bind(a);
  const top = () => {
    for (let room = 400; w.aliveCount < T.foes && room--;) { const o = T.kinds[Math.floor(rnd() * T.kinds.length)], path = Math.floor(rnd() * g.map.paths.length); if (w.spawn(o.type, path, o.affix ?? 0, w.diff.hp, g.map.paths[path].length * (0.04 + 0.7 * rnd())) < 0) break; }
  };
  a.frame = () => {
    w.lives = w.maxLives;
    if (T.foes) { top(); g.canCallEarly = () => false; }
    const s0 = w.spawnQueue.length, b = performance.now(); f((now += 1000 / 60)); T.log.push([performance.now() - b, w.aliveCount, w.projectiles.length, g.run.phase, s0, b]);
  };
  window.__crowd = (foes) => {
    if (!T.kinds.length) { g.startWave(); T.kinds = w.spawnQueue.map((o) => ({ ...o })); const last = { ...w.spawnQueue[0], at: 1e9 }; w.spawnQueue.length = 0; w.spawnQueue.push(last); w.diff.hp *= 8; }
    for (let i = 0; i < w.eCount && w.aliveCount > foes; i++) if (w.eAlive[i]) w.hurt(i, 1e12, 'arcane', 0, false, 9, true);
    T.foes = foes;
  };
  return `towers ${w.towers.length}, wave ${wave}`;
}, [+arg('wave', 16), arg('panel', '1') !== '0', whole]));
await cdp.send('Performance.enable'); await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 250 });
const metrics = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((q) => [q.name, q.value]));
const frames = async (n) => { await page.evaluate(() => { window.__t.log.length = 0; }); await page.waitForFunction((k) => window.__t.log.length >= k, n, { timeout: 400000, polling: 200 }); };
const reader = (p) => {
  const at = new Map(p.nodes.map((n) => [n.id, n])), up = new Map(), chain = new Map(); for (const n of p.nodes) for (const c of n.children ?? []) up.set(c, n.id);
  return { at, trace: (id) => { let c = chain.get(id); if (!c) { c = []; for (let q = id; q !== undefined; q = up.get(q)) c.push(at.get(q).callFrame.functionName || '?'); chain.set(id, c.reverse()); } return c; } };
};
const partOf = (c) => { const k = c.indexOf('drawFrame'); if (k >= 0 && c.includes('_renderScene')) return 'render'; return c.length < 2 || c[1].startsWith('(') ? c.at(-1) : c.includes('emit') ? 'UI' : c.includes('stepTo') || c.includes('runSteps') ? 'sim' : k < 0 ? `outside: ${c[1]}` : c.slice(k + 1).find((f) => !/^(time|\?|frame)$/.test(f)) ?? 'drawFrame itself'; };
const add = (o, k, d) => { o[k] = (o[k] ?? 0) + d; };
const show = (o, n, more = () => '', digits = 2) => Object.entries(o).filter(([k]) => !k.startsWith('(idle)')).sort((x, y) => y[1] - x[1]).slice(0, n).forEach(([k, v]) => console.log(`${v.toFixed(digits).padStart(8)}  ${k}${more(k)}`));
const q = (l, p) => l.slice().sort((x, y) => x - y)[Math.min(l.length - 1, Math.floor(l.length * p))].toFixed(1);

if (whole) {
  // the calm before a wave is when the game builds the shaders it will need: let it finish, as in play
  await page.waitForFunction(() => window.app.jobs.pending.length === 0 && window.app.warmer.inFlight === 0, null, { timeout: 200000, polling: 250 }).catch(async () => console.log('still waiting: ' + await page.evaluate(() => window.app.jobs.pending.length + ' jobs')));
  await page.evaluate(() => { window.__t.log.length = 0; window.app.game.startWave(); });
  await cdp.send('Profiler.start'); const t0 = Date.now();
  await page.waitForFunction(() => window.app.game.run.phase !== 'wave', null, { timeout: 900000, polling: 500 }).catch(() => console.log('the wave did not end in time'));
  const ended = await page.evaluate(() => window.__t.log.length); await page.waitForTimeout(5000);
  const { profile: p } = await cdp.send('Profiler.stop'), L = await page.evaluate(() => window.__t.log), over = +arg('over', 30), R = reader(p);
  if (arg('prof')) writeFileSync(`${arg('prof')}-whole.cpuprofile`, JSON.stringify(p));
  const ms = L.map((x) => x[0]); console.log(`${L.length} frames in ${((Date.now() - t0) / 1000).toFixed(0)} s, wave over at frame ${ended}, most foes ${Math.max(...L.map((x) => x[1]))}: p50 ${q(ms, 0.5)} p95 ${q(ms, 0.95)} p99 ${q(ms, 0.99)} worst ${q(ms, 1)}; over ${over} ms: ${ms.filter((x) => x > over).length}`);
  // the profile's clock against the page's, then each sample to its frame
  const shift = (await metrics()).Timestamp * 1000 - (await page.evaluate(() => performance.now())), runs = L.map((x) => ({ ms: x[0], from: x[5] + shift, part: {}, own: {} }));
  let t = p.startTime / 1000, k = 0;
  p.samples.forEach((id, i) => {
    t += p.timeDeltas[i] / 1000; while (k < runs.length - 1 && runs[k + 1].from <= t) k++;
    const r = runs[k], c = R.trace(id); if (t < r.from || t > r.from + r.ms + 0.5) return;
    const d = Math.min(p.timeDeltas[i] / 1000, t - r.from); add(r.part, partOf(c), d); add(r.own, c.filter((f) => f !== '?').slice(-4).join(' > '), d);
  });
  runs.map((r, i) => ({ ...r, i })).filter((r) => r.ms > over).sort((x, y) => y.ms - x.ms).slice(0, N).sort((x, y) => x.i - y.i).forEach((r) => { const s = (o, n) => Object.entries(o).sort((x, y) => y[1] - x[1]).slice(0, n).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', '); console.log(`#${r.i} ${r.ms.toFixed(0)} ms, ${L[Math.min(r.i, L.length - 1)][1]} foes | ${s(r.part, 3)} | ${s(r.own, 3)}`); });
} else for (const foes of crowds) {
  await page.evaluate((n) => window.__crowd(n), foes); await frames(foes === crowds[0] ? 1500 : 500); // shaders, tower models, compiled code, the crowd meets the towers
  if (arg('alloc') === '1') {
    await cdp.send('HeapProfiler.enable'); await cdp.send('HeapProfiler.startSampling', { samplingInterval: 8192, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
    await frames(+arg('frames', 400)); const { profile: h } = await cdp.send('HeapProfiler.stopSampling'), F = await page.evaluate(() => window.__t.log.length), own = {}, part = {};
    const walk = (n, c) => { const s = [...c, n.callFrame.functionName || '?']; let d = n.selfSize / 1024 / F; if (d) { add(own, `${s.at(-1)}:${n.callFrame.lineNumber + 1} < ${s.slice(-3, -1).reverse().join(' < ')}`, d); add(part, partOf(s), d); } for (const k of n.children) walk(k, s); };
    walk(h.head, []); console.log(`== ${foes} foes: garbage ${Object.values(own).reduce((x, y) => x + y, 0).toFixed(0)} KiB a frame`); show(part, 12, undefined, 1); console.log('BY FUNCTION'); show(own, N, undefined, 1); continue;
  }
  const m0 = await metrics(); await cdp.send('Profiler.start'); await frames(+arg('frames', 400));
  const { profile: p } = await cdp.send('Profiler.stop'), m1 = await metrics(), L = await page.evaluate(() => window.__t.log), F = L.length, R = reader(p), part = {}, own = {}, whose = {};
  if (arg('prof')) writeFileSync(`${arg('prof')}-${foes}.cpuprofile`, JSON.stringify(p));
  p.samples.forEach((id, i) => { const c = R.trace(id), d = p.timeDeltas[i] / 1000 / F, last = R.at.get(id).callFrame, group = partOf(c), f = `${last.functionName || '?'}:${last.lineNumber + 1}`; add(part, group, d); add(own, f, d); add((whose[f] ??= {}), group, d); });
  const ms = L.map((x) => x[0]), mean = (k) => L.reduce((s, x) => s + x[k], 0) / F, P = (k) => (part[k] ?? 0).toFixed(2);
  console.log(`== ${foes} foes: mean ${mean(0).toFixed(2)} p50 ${q(ms, 0.5)} p95 ${q(ms, 0.95)} p99 ${q(ms, 0.99)} ms | sim ${P('sim')} crowd ${P('update')} render ${P('render')} UI ${P('UI')} browser ${P('(program)')} garbage collection ${P('(garbage collector)')} | alive ${mean(1).toFixed(0)}, shots ${mean(2).toFixed(0)}, style and layout ${((m1.RecalcStyleDuration + m1.LayoutDuration - m0.RecalcStyleDuration - m0.LayoutDuration) * 1000 / F).toFixed(2)}`);
  if (!short) { console.log('BY PART'); show(part, 24); console.log('BY FUNCTION, own time'); show(own, N, (k) => `   (${Object.entries(whose[k]).sort((x, y) => y[1] - x[1])[0][0]})`); }
}
await browser.close(); console.log('END');
