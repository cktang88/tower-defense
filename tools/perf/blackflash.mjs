// Finds pictures that go dark for one or two frames only: reads back every finished frame of a busy battle and keeps those where a part is far darker than before AND after.
//   npx vite build --outDir <dist> && npx vite preview --outDir <dist> --port 5488 --strictPort --bypass-lock &
//   MAP=2 WAVE=16 node tools/perf/blackflash.mjs 60 out "http://localhost:5488/?quality=high"     (seconds of real time, prefix of the pictures, address)
// STEP: game milliseconds a frame (33); SWITCH=1: changes the quality all the time; W, H: size of the picture.
import { createRequire } from 'node:module'; import { writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const [,, secs = 60, out = 'flash', url] = process.argv, E = process.env, W = +(E.W ?? 480), H = +(E.H ?? 270);
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: W, height: H } }); p.on('pageerror', (e) => console.log('ERR', e.message));
await p.goto(`${url}&wave=${E.WAVE ?? 16}`); const ready = () => p.waitForFunction(() => window.__ready === true && !window.app.busy, null, { timeout: 300000 }); await ready();
await p.evaluate(([map, wave]) => { window.app.beginRun({ seed: map }); }, [+(E.MAP ?? 3)]); await p.waitForTimeout(500); await ready();
await p.evaluate(([step, sw]) => {
  const a = window.app, g = a.game, f = a.frame.bind(a), gl = a.engine.renderer.backend.gl, S = (window.__s = { n: 0, hits: [], wild: [], resized: 0 }), TX = 48, TY = 27; let now = performance.now(), ring = [], inside = false;
  // whoever draws to the page itself outside the frame, or clears it, would show for one frame
  let fb = null; const P = WebGL2RenderingContext.prototype, bf = P.bindFramebuffer; P.bindFramebuffer = function (t, x) { if (t !== this.READ_FRAMEBUFFER) fb = x; return bf.call(this, t, x); };
  for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'clear']) { const o = P[k]; P[k] = function (...q) { if (!inside && fb === null && this === gl) S.wild.push([S.n, k]); return o.apply(this, q); }; }
  const names = () => { const w = g.world, c = {}; for (const e of w.fields) c['field ' + e.element] = 1; return Object.keys(c).join(); };
  a.frame = () => { now += step; if (a.engine.fx) S.inverted = (S.inverted ?? 0) + (a.engine.fx.post.frameMode.value > 0 ? 1 : 0); if (sw && S.n % 9 === 5) { const q = a.quality.governor; q.picture = (q.picture + 3) % 10; q.onChange(); } inside = true; try { f(now); } finally { inside = false; }
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4); bf.call(gl, gl.READ_FRAMEBUFFER, null); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); bf.call(gl, gl.READ_FRAMEBUFFER, fb);
    const L = new Float32Array(TX * TY), N = new Float32Array(TX * TY); for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) { const k = (y * w + x) * 4, t = ((y * TY / h) | 0) * TX + ((x * TX / w) | 0); L[t] += px[k] + px[k + 1] + px[k + 2]; N[t]++; } for (let i = 0; i < L.length; i++) L[i] /= 3 * N[i];
    ring.push({ L, px, w, h, n: S.n, e: S.now }); if (ring.length > 4) ring.shift(); S.n++;
    if (ring.length === 4) for (const [x, m, z] of [[0, 1, 2], [0, 1, 3]]) { const A = ring[x].L, B = ring[m].L, C = ring[z].L; let c = 0, worst = 1; for (let i = 0; i < A.length; i++) { const lo = Math.min(A[i], C[i]); if (lo > 24 && B[i] < lo * 0.6 && Math.abs(A[i] - C[i]) < lo * 0.2) { c++; worst = Math.min(worst, B[i] / lo); } }
      if (c && S.hits.at(-1)?.n !== ring[m].n) { const hit = { n: ring[m].n, tiles: c, worst: +worst.toFixed(2), wave: g.run.wave, foes: g.world.aliveCount, fields: names() }; S.hits.push(hit); if (S.hits.filter((q) => q.pics).length < 6 && (c > 1 || S.hits.length < 3)) hit.pics = [ring[x], ring[m], ring[z]].map((r) => { const cv = document.createElement('canvas'); cv.width = r.w; cv.height = r.h; const im = new ImageData(new Uint8ClampedArray(r.px), r.w, r.h); for (let i = 3; i < im.data.length; i += 4) im.data[i] = 255; cv.getContext('2d').putImageData(im, 0, 0); return cv.toDataURL('image/png'); }); } } };
  let n = 0, tick = 0; window.__bot = setInterval(() => { const w = g.world, r = g.run; tick++; w.lives = w.maxLives; w.gold = 9999; r.mana = 999; if (a.busy) return;
    if (r.keystoneOffer) g.takeKeystone?.(r.keystoneOffer[0]); if (r.phase === 'draft') g.skipDraft?.();
    for (let k = 0; k < 2 && w.towers.length < 24; k++) { const el = ['fire', 'frost', 'lightning', 'poison', 'gravity', 'arcane', 'gold'][n % 7], d = ['cannon', 'nova', 'beam', 'arc', 'meteor', 'bolt', 'mine'][(n * 3) % 7], pts = g.map.paths[0].pts, at = ((pts.length / 2) * (0.25 + 0.65 * Math.random())) | 0; for (let q = 0; q < 60; q++) { const x = pts[at * 2] + (Math.random() - 0.5) * 30, z = pts[at * 2 + 1] + (Math.random() - 0.5) * 30; if (g.canPlace(x, z)) { const t = g.placeTower({ delivery: d, element: el, mods: n % 2 ? ['explosive', 'giant'] : ['multishot'], when: 'none', what: 'nova' }, x, z); if (t) { t.level = 9; w.recompile(t); } break; } } n++; }
    if (r.phase === 'build' && tick % 4 === 0) g.startWave(); if (r.phase === 'wave' && tick % 6 === 0) { const q = g.abilities[(tick / 6) % g.abilities.length | 0]; let i = 0; while (i < w.eCount && !w.eAlive[i]) i++; if (q && i < w.eCount && !window.__nocast) { g.castAbility(q, w.eX[i], w.eZ[i]); S.casts = [...(S.casts ?? []), [S.n, q.id]]; } } if (tick % 60 === 8) { a.focusHorde?.([62, 40, 90][((tick / 60) | 0) % 3]); ring.length = 0; }
  }, 700);
}, [+(E.STEP ?? 33), !!E.SWITCH]);
await p.waitForTimeout(+secs * 1000);
const r = await p.evaluate(() => { const s = window.__s, w = window.app.game.world; return { ...s, towers: w.towers.length, foes: w.aliveCount, wave: window.app.game.run.wave, abil: window.app.game.abilities.map((x) => x.id) }; }); await b.close();
console.log(`frames ${r.n}, spells ${r.casts?.length ?? 0} ${JSON.stringify((r.casts ?? []).slice(0, 8))}, inverted ${r.inverted}, towers ${r.towers}, foes ${r.foes}, wave ${r.wave}, drawn outside a frame: ${r.wild.length} ${JSON.stringify(r.wild.slice(0, 4))}, dark for a moment: ${r.hits.length}`);
r.hits.forEach((h, k) => { const { pics, ...o } = h; if (k < 40) console.log(JSON.stringify(o)); pics?.forEach((u, i) => writeFileSync(`${out}-${h.n}-${i}.png`, Buffer.from(u.split(',')[1], 'base64'))); });
