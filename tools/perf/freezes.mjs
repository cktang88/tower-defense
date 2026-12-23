// Plays an opening battle at normal speed and explains every slow frame: which code ran, which shaders were still being built.
//   npx vite build --minify false --outDir <dist> && npx vite preview --outDir <dist> --port 5488 --strictPort --bypass-lock &
//   WAVE=3 KILL=25 CALM=1500 node tools/perf/freezes.mjs warlord 38 1 "http://localhost:5488/?quality=high"     (battle, seconds, processor slowed this many times, address)
// WAVE: begins there; KILL: the boss dies after so many seconds; CALM: wait before play starts, ms. Nothing is drawn, so the card's own time is missing.
import { createRequire } from 'node:module'; import { writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const [,, level, secs, cpu, url, tag = 'a'] = process.argv;
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.on('pageerror', (e) => console.log('ERR', e.message)); 
await p.addInitScript(() => { const P = WebGL2RenderingContext.prototype; window.__log = []; const L = (k, v) => window.__log.push([performance.now(), k, v]);
  for (const f of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements', 'generateMipmap', 'blitFramebuffer']) P[f] = () => {}; P.clientWaitSync = () => 0x911a;
  for (const f of ['linkProgram', 'texImage2D', 'texImage3D', 'texStorage2D', 'texStorage3D', 'createBuffer', 'bufferData']) { const o = P[f]; P[f] = function (...a) { const t = performance.now(), r = o.apply(this, a), d = performance.now() - t; const by = f === 'bufferData' ? (a[1]?.byteLength ?? a[1]) : 0; if (f !== 'bufferData' || by > 100000) L(f, [+d.toFixed(1), by, ...(f.startsWith('texSto') ? a.slice(3) : [])]); return r; }; }
  const t = setInterval(() => { const n = window.app?.engine?.renderer?._nodes; if (!n) return; clearInterval(t); const mk = n._createNodeBuilder; n._createNodeBuilder = function (ro, m) { const nb = mk.call(this, ro, m), name = `${ro.object?.name || ro.object?.parent?.name || ro.object?.type}/${m.name || m.type}`; for (const f of ['build', 'buildAsync']) { const o = nb[f]; nb[f] = function (...a) { const t0 = performance.now(), r = o.apply(this, a); L(f, [name, +(performance.now() - t0).toFixed(0)]); return r; }; } return nb; }; }, 5);
});
const ready = () => p.waitForFunction(() => window.__ready === true && !window.app.busy, null, { timeout: 500000 });
await p.addInitScript((k) => { window.__kill = k; }, +(process.env.KILL ?? 0)); await p.goto(url); await ready(); console.log('title ready');
const TL = Date.now(); await p.evaluate((l) => { window.app.beginRun({ level: l }); }, level); await p.waitForTimeout(300); await ready();
console.log('load', Date.now() - TL, JSON.stringify(await p.evaluate(() => window.app.loadTimes.steps.slice(-6).map((s) => [s.id, Math.round(s.ms)])))); await p.waitForTimeout(+(process.env.CALM ?? 6000)); if (process.env.WAVE) await p.evaluate((n) => { const g = window.app.game; g.run.wave = n - 1; g.run.plan = g.planFor ? g.planFor(n, g.run.seed, g.run.greed) : g.run.plan; g.world.gold = 5000; g.run.mana = 300; setInterval(() => { g.run.mana = 300; }, 9000); window.app.ui.render(); }, +process.env.WAVE);
const cdp = await p.context().newCDPSession(p); if (+cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: +cpu });
await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 1000 });
await p.evaluate(() => { const a = window.app, g = a.game, f = a.frame.bind(a); window.__f = []; let last = performance.now();
  a.frame = (t) => { const b = performance.now(); f(t); const e = performance.now(), w = g.world; window.__f.push([b, e - b, b - last, w.aliveCount, w.projectiles.length, w.fields.length, g.run.wave, g.run.phase, g.hitStop, g.slowFor]); last = b; };
  // a player: builds on the rings, upgrades, casts
  let n = 0, tick = 0; const say = (k) => window.__log.push([performance.now(), 'DO', k]);
  window.__bot = setInterval(() => { const w = g.world, r = g.run; tick++; w.lives = Math.max(w.lives, w.maxLives); if (a.busy) return;
    if (r.keystoneOffer) { g.takeKeystone?.(r.keystoneOffer[0]); }
    if (r.phase === 'draft') { g.skipDraft?.(); }
    const sites = g.sites ?? [];
    if (tick % 4 === 0 && w.gold > 60) { const free = sites.find(([x, z]) => g.canPlace(x, z)); if (free) { const bp = r.blueprints[n++ % r.blueprints.length]; try { const t = g.placeTower(bp, free[0], free[1]); say('build ' + bp.delivery + ' ' + !!t); } catch (e) { say('fail ' + e.message); } } else { const t = w.towers[Math.floor(Math.random() * w.towers.length)]; if (t && g.buyLevel(t.id)) { say('level ' + t.recipe.delivery + t.level); if (t.level === 3) a.ui.state.selected = t.id; } } a.ui.render(); }
    if (r.phase === 'build' && tick % 12 === 0) { g.startWave(); a.ui.render(); say('wave ' + r.wave); }
    if (r.phase === 'wave' && window.__kill && tick > window.__kill * 2) for (let i = 0; i < w.eCount; i++) if (w.eAlive[i] && w.eType[i] === 9) w.eHp[i] *= 0.93; if (r.phase === 'wave' && tick % 10 === 5) for (const q of g.abilities) if (r.mana >= q.cost && !(window.__c ??= new Set()).has(q.id)) { window.__c.add(q.id); let i = 0; while (i < w.eCount && !w.eAlive[i]) i++; if (i < w.eCount) { g.castAbility(q, w.eX[i], w.eZ[i]); say('cast ' + q.id); } break; }
  }, 500); });
await cdp.send('Profiler.start');
const t0 = Date.now(); while (Date.now() - t0 < secs * 1000) { await p.waitForTimeout(1000); if (await p.evaluate(() => ['victory', 'defeat'].includes(window.app.game.run.phase))) { await p.waitForTimeout(3000); break; } }
const { profile } = await cdp.send('Profiler.stop'); const nowPage = await p.evaluate(() => performance.now());
const d = await p.evaluate(() => ({ f: window.__f, log: window.__log, phase: window.app.game.run.phase })); await b.close();
const F = d.f, ms = F.map((x) => x[1]).sort((a, b) => a - b), q = (k) => ms[Math.floor(ms.length * k)].toFixed(1);
console.log('frames', F.length, 'end', d.phase, 'median', q(.5), 'p95', q(.95), 'p99', q(.99), 'max', ms.at(-1).toFixed(0), 'gaps>50', F.filter((x) => x[2] > 50).length, 'gaps>100', F.filter((x) => x[2] > 100).length);
const N = new Map(profile.nodes.map((n) => [n.id, n])), par = new Map(); for (const n of profile.nodes) for (const c of n.children ?? []) par.set(c, n.id);
let t = profile.startTime; const at = profile.timeDeltas.map((dt) => (t += dt)); const off = nowPage - profile.endTime / 1000;
const slow = F.map((x, i) => [i, x]).filter(([i, x]) => i > 0 && x[2] > 40).sort((a, b) => b[1][2] - a[1][2]).slice(0, 22).sort((a, b) => a[0] - b[0]);
for (const [i, x] of slow) { const A = F[i - 1][0], B = x[0], inc = {}; for (let k = 0; k < at.length; k++) { const T = at[k] / 1000 + off; if (T < A || T >= B) continue; const dt = profile.timeDeltas[k] / 1000, seen = new Set(); let id = profile.samples[k]; while (id) { const n = N.get(id), m = n.callFrame.functionName || '(anon)'; const key = m + ':' + n.callFrame.lineNumber; if (!seen.has(key)) { seen.add(key); inc[key] = (inc[key] ?? 0) + dt; } id = par.get(id); } }
  const y = F[i - 1]; console.log(`\n${((A - F[0][0]) / 1000).toFixed(1)}s gap ${x[2].toFixed(0)} frame ${y[1].toFixed(0)} foes ${y[3]} proj ${y[4]} fields ${y[5]} w${y[6]} ${y[7]}`, d.log.filter((l) => l[0] >= A - 550 && l[0] < B && l[1] !== 'DO' ? l[0] >= A : l[0] >= A - 550 && l[0] < B).map((l) => l[1] + ' ' + l[2]).slice(0, 8).join(' | '));
  console.log('   ' + Object.entries(inc).filter(([k]) => !/^\((root|program)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 16).map(([k, v]) => k + ' ' + v.toFixed(0)).join(', ')); }
console.log('\nbuilds after start:'); for (const l of d.log) if (l[0] > F[0][0] && (l[1] === 'DO' || (l[1].startsWith('build')))) { const f = F.findIndex((x) => x[0] > l[0]); if (l[1] !== 'DO') console.log(((l[0] - F[0][0]) / 1000).toFixed(1), l[1], l[2].join(' '), 'gap', f > 0 ? F[f][2].toFixed(0) : '-', F[Math.max(0, f)][7]); }
const h = {}; for (const l of d.log) if (['build', 'buildAsync', 'linkProgram', 'texStorage2D', 'texStorage3D'].includes(l[1]) && l[0] > F[0][0]) h[l[1] + ' ' + (l[1].startsWith('build') ? l[2][0] : '')] = (h[l[1] + ' ' + (l[1].startsWith('build') ? l[2][0] : '')] ?? 0) + 1; console.log('\nduring play:', h);
console.log(d.log.filter((l) => l[1] === 'DO').map((l) => ((l[0] - F[0][0]) / 1000).toFixed(0) + ' ' + l[2]).join('; ').slice(0, 1500));
