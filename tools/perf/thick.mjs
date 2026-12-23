// Where our own time goes in the thick of a battle, in the real page: 30 towers, a real wave 19 topped up to `--foes`, a tower's panel open.
//   npx vite build --minify false --outDir <dist> && npx vite preview --outDir <dist> --port 4391 --strictPort &
//   node tools/perf/thick.mjs "http://localhost:4391/?webgl=1&seed=3&quality=high" [--foes 4700] [--seconds 15] [--panel 0] [--prof out.cpuprofile] [--n 40]
// Milliseconds a frame: by part (what drawFrame calls), then by function, its own time only. Nothing is drawn (as in soak.mjs), so the card's time is missing.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2], arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage(), cdp = await page.context().newCDPSession(page);
await page.addInitScript(() => {
  const P = WebGL2RenderingContext.prototype; P.clientWaitSync = () => 0x911a;
  for (const f of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements', 'generateMipmap', 'blitFramebuffer']) P[f] = () => {};
});
const told = new Set(); page.on('pageerror', (e) => { if (!told.has(e.message)) { told.add(e.message); console.log('pageerror', (e.stack ?? e.message).slice(0, 500)); } });
const ready = () => page.waitForFunction(() => window.__ready === true, null, { timeout: 300000 });
await page.goto(url); await ready();
await page.evaluate(() => { window.__ready = false; window.app.beginRun({ seed: 3 }); }); await ready();
console.log(await page.evaluate(([foes, panel]) => {
  const a = window.app, g = a.game, w = g.world, el = ['fire', 'frost', 'lightning', 'gravity', 'poison', 'arcane', 'gold'], ds = ['bolt', 'cannon', 'nova', 'beam', 'arc', 'bolt', 'meteor', 'summon', 'bolt', 'cannon'];
  const mods = [['chain', 'rapid', 'bounce'], ['split', 'split', 'explosive'], ['shatter', 'explosive'], ['orbit', 'multishot'], ['multishot', 'chain'], ['vortex', 'rapid'], ['lingering'], ['homing'], ['rapid'], ['lingering', 'explosive']];
  let n = 0; w.gold = 1e7;
  for (const off of [7, -7, 10, -10]) for (const p of g.map.paths) for (let k = 4; k < p.pts.length / 2 && n < 30; k += 7) {
    const x = p.pts[k * 2] + off, z = p.pts[k * 2 + 1] + off * 0.5;
    if (g.canPlace(x, z)) { const t = w.placeTower({ delivery: ds[n % 10], element: el[n % 7], mods: mods[n % 10], when: 'none', what: 'nova' }, x, z); if (t) { t.level = 8; n++; } }
  }
  w.recompileAll(); w.lives = w.maxLives = 1e9; w.lastStandUsed = true; g.run.wave = 18; g.paused = false; g.startWave(); w.diff.hp = 400;
  const top = () => { for (let i = 0, room = 400; w.aliveCount < foes && room--; i++) { const path = i % g.map.paths.length; if (w.spawn([0, 0, 1, 1, 2][i % 5], path, 0, w.diff.hp, g.map.paths[path].length * (0.04 + 0.7 * Math.random())) < 0) break; } };
  for (let i = 0; i < 20; i++) top();
  setInterval(() => { top(); w.lives = w.maxLives; if (g.run.phase !== 'wave') window.__over = g.run.phase; }, 500);
  a.rig.target.set(0, 0, 0); a.rig.dist = a.rig.wantDist = 90;
  if (panel) { a.ui.state.selected = w.towers[1].id; a.ui.render(); }
  const f = a.frame.bind(a), L = (window.__ms = []); a.frame = (t) => { const b = performance.now(); f(t); L.push([performance.now() - b, w.aliveCount, w.projectiles.length]); };
  return `towers ${w.towers.length}, foes ${w.aliveCount}`;
}, [+arg('foes', 4700), arg('panel', '1') !== '0']));
await page.waitForTimeout(25000); // shaders, compiled code, the crowd meets the towers
await cdp.send('Performance.enable'); await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 250 });
const metrics = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((q) => [q.name, q.value]));
await page.evaluate(() => { window.__ms.length = 0; }); const m0 = await metrics();
await cdp.send('Profiler.start'); await page.waitForTimeout(+arg('seconds', 15) * 1000);
const { profile: p } = await cdp.send('Profiler.stop'), m1 = await metrics(), L = await page.evaluate(() => window.__ms), F = L.length;
if (arg('prof')) writeFileSync(arg('prof'), JSON.stringify(p));
const ms = L.map((q) => q[0]).sort((x, y) => x - y), mean = (k) => L.reduce((s, q) => s + q[k], 0) / F, over = await page.evaluate(() => window.__over ?? '');
console.log(`${F} frames, ${mean(1).toFixed(0)} foes, ${mean(2).toFixed(0)} shots${over ? `, ended: ${over}` : ''} | mean ${mean(0).toFixed(1)} p50 ${ms[F >> 1].toFixed(1)} p95 ${ms[Math.floor(F * 0.95)].toFixed(1)} p99 ${ms[Math.floor(F * 0.99)].toFixed(1)} ms | style ${((m1.RecalcStyleDuration - m0.RecalcStyleDuration) * 1000 / F).toFixed(2)} layout ${((m1.LayoutDuration - m0.LayoutDuration) * 1000 / F).toFixed(2)}`);
const at = new Map(p.nodes.map((n) => [n.id, n])), up = new Map(); for (const n of p.nodes) for (const c of n.children ?? []) up.set(c, n.id);
const part = {}, own = {}, whose = {};
const chain = new Map(), trace = (id) => { let c = chain.get(id); if (!c) { c = []; for (let q = id; q !== undefined; q = up.get(q)) c.push(at.get(q).callFrame.functionName || '?'); chain.set(id, c.reverse()); c = chain.get(id); } return c; };
p.samples.forEach((id, i) => {
  const c = trace(id), d = p.timeDeltas[i] / 1000 / F, last = at.get(id).callFrame, k = c.indexOf('drawFrame');
  const ui = c.indexOf('emit'), group = c.length < 2 || c[1].startsWith('(') ? c.at(-1) : ui >= 0 ? 'UI' : c.includes('stepTo') ? 'sim' : k < 0 ? `outside: ${c[1]}` : c.slice(k + 1).find((f) => !/^(time|\?|frame)$/.test(f)) ?? 'drawFrame itself';
  const f = `${last.functionName || '?'}:${last.lineNumber + 1}`; part[group] = (part[group] ?? 0) + d; own[f] = (own[f] ?? 0) + d; (whose[f] ??= {})[group] = ((whose[f] ??= {})[group] ?? 0) + d;
});
const show = (o, n, more = () => '') => Object.entries(o).filter(([k]) => k !== '(idle)' && !k.startsWith('(idle)')).sort((x, y) => y[1] - x[1]).slice(0, n).forEach(([k, v]) => console.log(`${v.toFixed(2).padStart(7)}  ${k}${more(k)}`));
console.log('BY PART'); show(part, 24); console.log('BY FUNCTION, own time'); show(own, +arg('n', 40), (k) => `   (${Object.entries(whose[k]).sort((x, y) => y[1] - x[1])[0][0]})`);
await browser.close(); console.log('END');
