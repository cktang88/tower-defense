// Plays a short piece of the real game in headless Chromium with a real mouse and keyboard, and fails on the first page
// or console error. Unit tests cannot see a frame that throws, or something invisible lying over the battlefield.
//   npm run build && node tools/play/play.mjs [--blasts] [--dist dist] [--out play-out] [--port 4173] [--url http://...]
// Needs Playwright with Chromium: `npm i --no-save playwright && npx playwright install chromium`, or a global install.
// On failure: exit code 1, the step, the first error with its stack, and <out>/failed.png. .github/workflows/play.yml runs it on every push.
//
// Drawing is slow without a graphics card, so the picture is drawn only where a step says look(); every other part of
// each frame runs as usual. Time passes by advance(), never by waiting.
import { createRequire } from 'node:module';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
const root = resolve(import.meta.dirname, '../..'), out = resolve(arg('out', 'play-out')), port = arg('port', '4173'), dist = resolve(arg('dist', join(root, 'dist')));
const need = createRequire(import.meta.url);
const { chromium } = (() => { try { return need('playwright'); } catch { return need(join(execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim(), 'playwright')); } })();
mkdirSync(out, { recursive: true });

const T0 = Date.now(), secs = () => ((Date.now() - T0) / 1000).toFixed(0).padStart(4), say = (...a) => console.log(secs(), ...a);
let server = null, browser = null, page = null, step = 'start', over = false;
const errors = [];

async function end(code) {
  if (over) return; over = true;
  await Promise.race([browser?.close().catch(() => {}), new Promise((r) => setTimeout(r, 5000))]);
  server?.kill(); process.exit(code);
}
async function fail(e) {
  if (over) return;
  const first = errors[0] ?? e;
  console.log(`\nFAILED at "${step}" after ${secs().trim()} s (${errors.length} page errors)\n\n${first?.stack ?? first}`);
  if (errors.length && e && e !== first) console.log(`\nand the step itself: ${e.message ?? e}`);
  await Promise.race([page?.screenshot({ path: join(out, 'failed.png'), timeout: 60000 }).then(() => console.log(`\npicture: ${join(out, 'failed.png')}`), () => {}), new Promise((r) => setTimeout(r, 60000))]);
  await end(1);
}
const must = (ok, what) => { if (!ok) throw new Error(what); };
process.on('uncaughtException', fail); process.on('unhandledRejection', fail);
setTimeout(() => fail(new Error('The whole route took longer than 25 minutes')), 25 * 60e3).unref();

// ================================================================================== the page
let url = arg('url', null);
if (!url) {
  must(existsSync(join(dist, 'index.html')), `No build in ${dist}: run \`npm run build\` first`);
  server = spawn(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), 'preview', '--outDir', dist, '--port', port, '--strictPort', '--host', '127.0.0.1'], { cwd: root, stdio: ['ignore', 'pipe', 'inherit'] });
  server.on('exit', (c) => fail(new Error(`The web server stopped (${c})`)));
  url = await new Promise((r) => { let s = ''; server.stdout.on('data', (d) => { s += String(d).replace(/\x1b\[[0-9;]*m/g, ''); const m = /http:\/\/127\.0\.0\.1:\d+\S*/.exec(s); if (m) r(m[0]); }); });
}
browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
page = await browser.newPage({ viewport: { width: 960, height: 540 } }); page.setDefaultTimeout(60000);
page.on('pageerror', (e) => errors.push(e));
page.on('console', (m) => { if (m.type() === 'error') errors.push(new Error(`console: ${m.text()}`, { cause: m.location() })); });
page.on('crash', () => fail(new Error('The page crashed')));
await page.addInitScript(() => { // the same luck, so the same run, every time
  Error.stackTraceLimit = 30; let a = 3; Math.random = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
});

const run = (f, a) => page.evaluate(f, a);
/** three whole frames went by, and nothing was thrown in them */
async function frames(n = 3, ms = 60000) {
  const ok = await run(([n, ms]) => new Promise((r) => { const app = window.app, f = app.frames, t = Date.now(), i = setInterval(() => { if (app.frames >= f + n || Date.now() - t > ms) { clearInterval(i); r(app.frames >= f + n); } }, 10); }), [n, errors.length ? 2000 : ms]);
  if (errors.length) throw errors[0];
  must(ok, 'The game stopped drawing frames');
}
const draw = (on) => run((on) => { const e = window.app.engine; e.__draw ??= e.render; e.render = on ? e.__draw : () => {}; }, on);
/** draw for real, and keep the picture */
async function look(name) { await draw(true); await frames(2, 180000); await page.screenshot({ path: join(out, `${name}.png`), timeout: 180000 }); await draw(false); await frames(1); }
const state = () => run(() => { const a = window.app, s = a.ui.state, g = a.game, w = g.world ?? { towers: [] }; return { hand: s.placing ?? s.arming ?? s.moving ?? s.grafting ?? null, tower: s.selected, foe: a.inspector.open, phase: g.run?.phase, wave: g.run?.wave, towers: w.towers.length, forge: !!s.forge, screen: s.screen }; });
async function part(name, f) { step = name; const t = Date.now(); await f(); await frames(2); say(`${name}  (${((Date.now() - t) / 1000).toFixed(1)} s)`); }
/** the first one that can really be clicked: visible, and nothing else on top of it. A cover may still be fading out, so it gets a few seconds */
const free = (sel) => run((sel) => { for (const e of document.querySelectorAll(sel)) { const b = e.getBoundingClientRect(), x = b.x + b.width / 2, y = b.y + b.height / 2; if (b.width && e.contains(document.elementFromPoint(x, y))) return [x, y]; } return null; }, sel);
async function press(sel) {
  let at = null; for (const t = Date.now(); !(at = await free(sel)) && Date.now() - t < 15000;) await frames(2);
  if (!at) throw new Error(`Nothing to click for ${sel}; the middle of the screen is ${await run(() => { const e = document.elementFromPoint(innerWidth / 2, innerHeight / 2); return `${e?.tagName}#${e?.id}.${e?.className}`; })}`);
  await page.mouse.move(...at); await frames(1); await page.mouse.click(...at); await frames(2);
}
const has = async (sel) => !!(await free(sel));

/** clears hands and panels (unless `keep`), brings the thing into view, waits until the camera stands still, and says where on the screen it is */
async function aim(kind, n = 0, keep = false) {
  let last = '';
  for (const [dx, dz] of [[0, 0], [-9, -5], [9, 5], [0, -12], [0, 12], [-24, 0], [24, 0], [-32, -8], [32, 8], [0, -24], [0, 24]]) { // an open list may cover the middle: bring it out beside it
    await run(([kind, n, dx, dz, keep]) => {
      const a = window.app, s = a.ui.state, g = a.game, w = g.world; if (!keep) s.placing = s.arming = s.selected = s.grafting = s.moving = null; if (a.inspector.open) a.inspector.close(); a.inspector.follow = false; g.run.mana = 300; w.gold = 5000;
      if (kind === 'enemy') { let i = 0; while (i < w.eCount && !(w.eAlive[i] && Math.hypot(w.eX[i], w.eZ[i]) < 75)) i++; if (i === w.eCount) throw new Error('No enemy on the field'); window.__aim = () => [w.eX[i], w.eY[i] + 0.8, w.eZ[i]]; }
      else if (kind === 'tower') { const t = w.towers[n]; window.__aim = () => [t.x, t.y + 2, t.z]; }
      else { const [x, z] = kind; window.__aim = () => [x, a.rig.ground(x, z), z]; }
      const q = window.__aim(); a.rig.glide = null; a.rig.target.x = q[0] + dx; a.rig.target.z = q[2] + dz; a.rig.wantDist = a.rig.dist = 62; a.ui.render();
    }, [kind, n, dx, dz, keep]);
    for (let i = 0, before = null; i < 40; i++) {
      await frames(2);
      const r = await run(() => { const a = window.app, V = a.tmpV.set(...window.__aim()).project(a.engine.camera), x = (V.x + 1) / 2 * innerWidth, y = (1 - V.y) / 2 * innerHeight, e = document.elementFromPoint(x, y); return { at: [x, y], on: e ? `${e.tagName}#${e.id}.${e.className}` : 'outside', free: e?.tagName === 'CANVAS' }; });
      const still = before && Math.hypot(r.at[0] - before[0], r.at[1] - before[1]) < 0.5; before = r.at; last = `${r.at.map(Math.round)} is under ${r.on}${still ? '' : ', and the camera never comes to rest'}`;
      if (!still) continue;
      if (r.free) return r.at;
      break;
    }
  }
  throw new Error(`Cannot point at the ${kind}: ${last}`);
}
/** Escape, once for each thing that is open; once more would open the menu */
async function putAway() { for (let i = 0; i < 6; i++) { const s = await state(); if (s.hand === null && s.tower === null && !s.foe) return; await page.keyboard.press('Escape'); await frames(1); } throw new Error('Escape does not put things away'); }
const click = async (at) => { await page.mouse.move(...at); await frames(2); await page.mouse.click(...at); await frames(3); };

// ================================================================================== the route
const ready = () => page.waitForFunction(() => window.__ready === true, null, { timeout: 15 * 60e3, polling: 250 });
await part('open the game', async () => {
  await page.goto(`${url.replace(/\/$/, '')}/?seed=3&fast=1&plainground=1`); await ready(); await page.screenshot({ path: join(out, 'start.png'), timeout: 180000 }); await draw(false);
  // a player who has every tool, not a first evening
  await run(() => { const a = window.app; a.game.meta.runs = 5; for (const v of Object.values(a.game.meta)) if (v && Array.isArray(v.steps)) v.steps = ['all']; a.ui.render(); });
});
await part('menu, battlefield, new run', async () => {
  await press('[data-act="menu"]'); await press('[data-act="tomenu"]'); await press('[data-act="newrun"]'); await press('[data-act="startmap"]'); // ?fast=1 starts in a run, past the menu
  await ready(); await frames(4);
  const s = await state(); must(s.screen === 'game' && s.phase === 'build', 'The run did not start');
});
await part('build three towers', async () => {
  const spots = await run(() => { const g = window.app.game, l = []; for (let z = -20; z < 40 && l.length < 3; z += 4) for (let x = -30; x < 30 && l.length < 3; x += 4) if (g.canPlace(x, z) && l.every((q) => Math.hypot(q[0] - x, q[1] - z) > 8)) l.push([x, z]); return l; });
  for (const [i, s] of spots.entries()) { const at = await aim(s); await page.keyboard.press('1'); await click(at); must((await state()).towers === i + 1, `Tower ${i + 1} was not built`); }
  must(await run(() => { dispatchEvent(new Event('pagehide')); return JSON.parse(localStorage.getItem('cataclysm-foundry-run-v1')).towers.length; }) === 3, 'Closing the page loses what was built since the last wave');
});
await part('hover and click a tower', async () => {
  await putAway(); const at = await aim('tower'); await page.mouse.move(...at); await frames(6); await page.mouse.click(...at); await frames(3);
  must((await state()).tower !== null, 'Clicking a tower did not select it');
});
await part('put a rune in it', async () => {
  await run(() => { const g = window.app.game, t = g.world.towers[0]; g.world.gold = 5000; for (const m of ['multishot', 'pierce', 'chain', 'rapid']) g.run.unlocked.add(`mod:${m}`); t.level = Math.max(t.level, 4); window.app.ui.render(); });
  const before = await run(() => JSON.stringify(window.app.game.world.towers[0].recipe)); await frames(2);
  if (await has('[data-act="spec"]')) { await press('[data-act="spec"]'); await frames(2); } // a path to choose comes before the runes
  await press('[data-act="slot"][data-arg^="mod"]'); await page.keyboard.press('Backspace'); await frames(2); must((await state()).towers === 3 && !(await has('.pk-list')), 'Backspace in the list of runes does more than close it');
  await press('[data-act="slot"][data-arg^="mod"]'); await press('.pk-list [data-act="pickrune"]'); await press('[data-act="fitin"]:not(.take)');
  must(await run(() => JSON.stringify(window.app.game.world.towers[0].recipe)) !== before, 'The rune did not go into the tower');
  await press('.pk-head [data-act="slot"]'); await press('[data-act="more"]'); await putAway(); // Done brings the other buttons back
});
await part('open the Forge, look around, close it', async () => {
  await page.keyboard.press('f'); await frames(3); must((await state()).forge, 'F did not open the Forge');
  for (let i = 0; i < 3 && await has('[data-act="forge-next"]'); i++) await press('[data-act="forge-next"]');
  await press('[data-act="forge-close"]'); must(!(await state()).forge, 'The Forge did not close');
});
await part('panels and tooltips make way', async () => {
  await putAway(); await click(await aim('tower')); await page.keyboard.press('i'); await frames(2);
  must((await state()).tower === null && await has('#satchel .st'), 'The runes lie over the tower panel');
  await click(await aim('tower', 0, true)); must((await state()).tower !== null && !(await has('#satchel .st')), 'The tower panel lies over the runes');
  await page.keyboard.press('f'); await frames(3); const at = await free('#modal [data-tip^="part:"]'), said = () => run(() => { const e = document.querySelector('#tip'); return e.classList.contains('hidden') ? '' : e.textContent; });
  await page.mouse.move(...at); for (let i = 0; i < 40 && !(await said()); i++) await frames(2);
  const was = await said(); must(was, 'A rune in the Forge does not explain itself'); await page.keyboard.press('f'); await frames(2); must(await said() !== was, 'The tooltip of a rune outlives the Forge'); await putAway();
});
await part('the Field Guide gives the keys back', async () => {
  const open = () => run(() => window.app.ui.book.open), held = () => run(() => window.app.game.paused);
  await press('#help [data-act="book"]'); must(await open() && await held(), 'The Field Guide does not open and hold the battle');
  await page.keyboard.press('F1'); await frames(2); must(!(await open()) && !(await held()), 'The Field Guide does not close');
  await page.keyboard.press('Space'); await frames(2); must(!(await open()) && await held(), 'Space presses the button clicked last instead of pausing');
  await page.keyboard.press('Space'); await frames(2); must(!(await held()), 'Space does not go on');
});
await part('hover everything in the bars', async () => {
  const at = await run(() => [...document.querySelectorAll('#ui [data-tip]')].map((e) => { const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2, b.width]; }).filter(([x, y, w]) => w && x > 0 && y > 0 && x < innerWidth && y < innerHeight));
  must(at.length > 8, `Only ${at.length} things explain themselves`); for (const [x, y] of at) { await page.mouse.move(x, y); await frames(1); }
});
const items = { 1: 'a tower', b: 'a barricade', m: 'Militia', k: 'a Smelter', z: 'Meteor Storm', x: 'the black hole', c: 'the storm', v: 'the freeze' };
await part('start a wave', async () => {
  // the third wave: the first two do not pay in runes (SPOILS in src/game/run.ts)
  await run(() => { const g = window.app.game, w = g.world; w.lives = w.maxLives = 1e6; g.run.wave = 2; g.run.plan = g.planFor(3, g.run.seed); window.app.ui.render(); }); await page.mouse.move(480, 200);
  await press('[data-act="start"]'); must((await state()).phase === 'wave', 'The wave did not start');
  await run(() => { const a = window.app; a.advance(16); a.game.paused = true; });
});
await look('wave');
await part('ten blasts at once', async () => {
  const all = process.argv.includes('--blasts'); // from three heights and with their cost: minutes, so only when asked for
  // the recorded fire and smoke have to arrive, unpack and play in a real browser; what they cost is only printed: this machine has no graphics card
  for (let i = 0; i < 120 && !(await run(() => window.app.fx.flip.ready)); i++) await frames(3);
  must(await run(() => window.app.fx.flip.ready), 'The pictures of fire and smoke never arrived');
  const blast = (ready, dist) => run(async ([ready, dist]) => {
    const a = window.app, w = a.game.world, t = a.rig.target, all = ['fire', 'frost', 'fire', 'gravity', 'lightning', 'fire', 'poison', 'fire', 'arcane', 'gold'];
    a.fx.flip.ready = ready; a.rig.glide = null; a.rig.wantDist = a.rig.dist = dist; a.game.paused = false;
    all.forEach((element, i) => { const x = t.x + ((i % 5) - 2) * 8, z = t.z + (i < 5 ? -5 : 6); w.events.push({ t: 'explode', x, y: a.rig.ground(x, z), z, element, radius: 4.2 }); });
    const from = a.fx.time; await new Promise((r) => { const i = setInterval(() => { if (a.fx.time > from + 0.3) { clearInterval(i); r(); } }, 5); }); a.game.paused = true;
  }, [ready, dist]);
  const cost = () => run(async () => { // the dearest shaders, drawn and waited for: with the effects, and without
    const a = window.app, e = a.engine, gpu = e.renderer.backend, wait = async () => { if (gpu.device?.queue) return gpu.device.queue.onSubmittedWorkDone(); const gl = gpu.gl; gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); };
    const ms = async () => { let best = 1e9; for (let i = 0; i < 3; i++) { await wait(); const t = performance.now(); e.__draw(); await wait(); best = Math.min(best, performance.now() - t); } return Math.round(best); };
    const on = await ms(); a.fx.group.visible = false; const off = await ms(); a.fx.group.visible = true; return `${on} ms, without effects ${off} ms`;
  });
  await run(() => { const a = window.app, w = a.game.world; let i = 0; while (i < w.eCount && !w.eAlive[i]) i++; if (i < w.eCount) { a.rig.target.x = w.eX[i]; a.rig.target.z = w.eZ[i]; } });
  for (const [ready, dist] of all ? [[false, 62], [true, 62], [true, 120], [true, 200]] : [[true, 62]]) {
    await blast(ready, dist); if (ready) await look(`blasts-${dist}`);
    if (all) say(`  ten blasts at ${dist} m, ${ready ? 'recorded' : 'drawn the old way'}: ${await cost()}`);
    await run(() => { window.app.game.paused = false; }); await run(() => new Promise((r) => { const a = window.app, f = a.fx.time, i = setInterval(() => { if (a.fx.time > f + 2.5) { clearInterval(i); r(); } }, 5); }));
  }
  await run(() => { window.app.game.paused = true; });
});
for (const kind of ['enemy', 'tower']) for (const [key, name] of [['', 'nothing'], ...Object.entries(items)]) await part(`click ${kind === 'enemy' ? 'an enemy' : 'a tower'} with ${name} in hand`, async () => {
  const at = await aim(kind); await page.mouse.move(...at); if (key) { await page.keyboard.press(key); await frames(1); must((await state()).hand !== null, `${name} did not come into the hand`); }
  await click(at); const s = await state();
  if (!/[gzxcv]/.test(key || '-')) { // what builds nothing here gives way to a look at what was clicked
    must(s.hand === null, `${name} stayed in the hand`); must(kind === 'enemy' ? s.foe : s.tower !== null, `The ${kind} was not selected`);
  }
});
await part('one tower absorbs another', async () => {
  const n = (await state()).towers; let at = await aim('tower', 0); await page.mouse.move(...at); await page.keyboard.press('j'); await click(at);
  at = await aim('tower', 1, true); await page.mouse.move(...at); await frames(6); await page.mouse.click(...at); await frames(3);
  must((await state()).towers === n - 1, 'The towers did not merge');
});
await part('the wave ends', async () => {
  await run(() => { const a = window.app; a.game.paused = false; }); await putAway(); await page.mouse.move(480, 200);
  for (let i = 0; i < 60 && (await state()).phase === 'wave'; i++) { await run(() => window.app.advance(10)); await frames(1); }
  must((await state()).phase === 'draft', `After the wave the game is at "${(await state()).phase}"`);
});
await look('reward');
await part('read the tower report', async () => {
  must(await run(() => window.app.ui.report.open), 'The tower report did not open by itself');
  for (const b of await run(() => [...document.querySelectorAll('[data-act="rp-view"]')].map((e) => e.dataset.arg))) await press(`[data-act="rp-view"][data-arg="${b}"]`);
  await press('[data-act="rp-run"], [data-act="rp-wave"]'); await press('[data-act="rp-close"]');
});
await part('leave at the reward cards and come back', async () => {
  for (let i = 0; i < 3 && !(await has('.cmenu [data-act="tomenu"]')); i++) { await page.keyboard.press('Escape'); await frames(2); }
  must((await state()).screen === 'game' && (await state()).phase === 'draft', 'Escape at the reward cards does not open the menu over them');
  await page.mouse.click(...await run(() => { const b = document.querySelector('.rw-card').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })); await frames(2);
  must((await state()).phase === 'draft' && !(await has('.cmenu')), 'A click beside the open menu takes a card');
  await page.keyboard.press('Escape'); await press('.cmenu [data-act="book"]'); await page.keyboard.press('F1'); await frames(2);
  must(await has('.cmenu') && await run(() => window.app.game.paused), 'The Field Guide does not lead back to the open menu');
  await press('.cmenu [data-act="tomenu"]'); await press('[data-act="continue"]'); await ready(); await frames(4);
  must((await state()).phase === 'draft' && !(await run(() => window.app.ui.report.open)), 'A run that comes back opens an old report');
});
await part('win a rune', async () => {
  await run(() => { const a = window.app; a.game.run.draft[0] = { kind: 'part', id: 'mod:homing' }; a.ui.render(); });
  for (let i = 0; i < 40 && (await state()).phase === 'draft'; i++) { // the first click on cards still being dealt turns them all up
    const next = ['.rw-card', '[data-act="keystone"]', '[data-act="rp-reward"]', '[data-act="rp-close"]'];
    for (const sel of next) if (await has(sel)) { await press(sel); break; }
    await frames(8);
  }
  must((await state()).phase === 'build', 'No card led on to the next build time');
});
await part('put the won rune in a tower that glows: a click opens it, the button pays', async () => {
  const n = await run(() => { const a = window.app; return a.game.world.towers.findIndex((t) => a.ui.fits?.has(t.id)); }); must(n >= 0, 'No tower is marked for the new rune');
  const at = await aim('tower', n); await page.mouse.move(...at); await frames(6); await page.mouse.click(...at); await frames(3);
  const has1 = () => run((n) => window.app.game.world.towers[n].recipe.mods.includes('homing'), n); must(!(await has1()), 'A click on a tower already pays for the rune');
  await press('[data-act="fitin"]:not(.take)'); must(await has1(), 'The rune is not in the tower that was clicked');
});
await part('lose the next wave', async () => {
  await run(() => { const a = window.app, g = a.game; g.fresh = null; a.ui.state.selected = null; a.ui.state.placing = null; g.world.lives = 1; for (const t of [...g.world.towers]) g.sellTower(t.id); a.ui.render(); });
  await page.mouse.move(480, 200); await press('[data-act="start"]'); must((await state()).phase === 'build', 'Nothing warned that no tower stands');
  await press('[data-act="start"]'); must((await state()).phase === 'wave', 'The second wave did not start'); // the second press means it
  await run(() => { const w = window.app.game.world; w.lives = 1; }); for (let i = 0; i < 60 && (await state()).phase === 'wave'; i++) { await run(() => window.app.advance(10)); await frames(1); }
  must((await state()).phase === 'defeat', `Without towers and with one life left the game is at "${(await state()).phase}"`);
});
await part('end screen, details, report', async () => {
  for (let i = 0; i < 60 && !(await has('[data-act="enddetails"]')); i++) await frames(5);
  await press('[data-act="enddetails"]'); await press('[data-act="rp-open"]'); must(await run(() => window.app.ui.report.open), 'The report did not open');
  await page.keyboard.press('Escape'); await frames(3); must(await has('[data-act="retry"]'), 'Escape does not lead back to the end screen');
});
await look('end');
await part('try again', async () => { await press('[data-act="retry"]'); await ready(); await frames(4); const s = await state(); must(s.phase === 'build' && s.wave <= 1 && s.towers === 0, `Trying again leads to "${s.phase}"`); });

// ================================================================================== the opening levels
/** a click on a place of the battlefield */
let clicked = '';
const still = async () => { await run(() => new Promise((r) => { let was = '', n = 0; const i = setInterval(() => { const now = JSON.stringify(window.app.engine.camera.position); if (now === was || ++n > 100) { clearInterval(i); r(); } was = now; }, 100); })); };
const ground = async (x, z) => {
  const where = () => run(([x, z]) => { const a = window.app, v = a.tmpV.set(x, a.rig.ground(x, z), z).project(a.engine.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }, [x, z]);
  await still(); let at = await where();
  for (let i = 0; i < 4 && await run((at) => document.elementFromPoint(...at) !== window.app.engine.renderer.domElement, at); i++) { // under a panel: drag the field until the place is free, as a player does
    const dx = Math.max(-280, Math.min(280, 480 - at[0])), dy = Math.max(-150, Math.min(110, 270 - at[1]));
    await page.mouse.move(480, 320); await page.mouse.down(); await page.mouse.move(480 + dx / 2, 320 + dy / 2, { steps: 3 }); await page.mouse.move(480 + dx, 320 + dy, { steps: 3 }); await page.mouse.up();
    await frames(3); await still(); at = await where();
  }
  await page.mouse.move(...at); await frames(3); clicked = JSON.stringify(await run((at) => { const a = window.app, e = document.elementFromPoint(...at), s = a.ui.state; return { at, on: `${e?.tagName}#${e?.id}.${e?.className}`, ground: a.groundValid && [a.ground.x, a.ground.z], armed: s.arming, aim: a.aimed }; }, at)); await click(at); };
const rest = async () => { let was = ''; for (let i = 0; i < 40; i++) { await frames(2); const now = await run(() => JSON.stringify(window.app.engine.camera.position)); if (now === was) return; was = now; } };
const level = () => run(() => window.app.game.run.level);
const toEnd = async (sec) => { for (let i = 0; i < sec / 10 && (await state()).phase === 'wave'; i++) { await run(() => window.app.advance(10)); await frames(1); } };
await part('a first visit: Play leads into level 1', async () => {
  await page.goto(`${url.replace(/\/$/, '')}/?fresh=1&fast=1&plainground=1`);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 15 * 60e3, polling: 500 }); await draw(false);
  must((await state()).screen === 'menu', 'A first visit does not start at the title'); await press('[data-act="play"]');
  await page.waitForFunction(() => window.__ready === true && window.app.ui.state.screen === 'game', null, { timeout: 5 * 60e3, polling: 250 }); must(await level() === 'light', `Play led to ${await level()}`);
});
await part('level 1: the first tower, with a click near the glowing spot', async () => {
  await rest(); await press('[data-act="bp"]'); await ground(-1, -30); must((await state()).towers === 1, 'The first tower was not built');
});
await look('level-1');
await part('level 1: won, with its gift', async () => {
  await run(() => { const g = window.app.game; g.world.gold = 900; g.placeTower(g.run.blueprints[0], 0, -38); g.world.gold = 300; });
  for (let w = 1; w <= 3; w++) {
    if (await has('[data-act="news-ok"]')) await press('[data-act="news-ok"]');
    await press('[data-act="start"]'); await toEnd(150);
  }
  must((await state()).phase === 'victory', `Level 1 ended with "${(await state()).phase}"`);
});
await look('level-1-won');
await part('Escape on a battle of the road leads to its map', async () => { await page.keyboard.press('Escape'); await frames(3); const s = await state(); must(s.screen === 'campaign', `Escape after a won battle leads to "${s.screen}"`); });
await part('level 2 opens in the Forge', async () => {
  await press('[data-act="level-go"]'); await page.waitForFunction(() => window.__ready === true && window.app.game.run.level === 'wings', null, { timeout: 5 * 60e3, polling: 250 }); await frames(3);
  must((await state()).forge, 'The Forge is not open');
});
await look('level-2');
/** each later level with its tool in hand: [level, key, where, on which wave's battle the spell falls, what must have happened] */
const TOOLS = [
  ['shelf', 'b', [-4, -43], false, (w) => w.barricades.length > 0], ['hand', 'frost', null, false, null], ['tide', '', null, false, null],
  ['lean', 'k', [30, -38], false, (w) => w.smelters.length > 0], ['winter', 'v', [-2, -46], true, null], ['fronts', 'm', [31, -3], false, (w) => w.posts.length > 0], ['drop', 'x', [1, 18], true, null], ['warlord', 'z', [8, -40], true, null],
];
for (const [id, power, spot, spell, did] of TOOLS) await part(`level "${id}" and its tool`, async () => {
  await run((id) => { window.app.ui.state.forge = null; window.app.beginRun({ level: id }); }, id);
  await page.waitForFunction((id) => window.__ready === true && window.app.game.run.level === id, id, { timeout: 5 * 60e3, polling: 250 }); await rest();
  await run(() => { const g = window.app.game; g.world.gold = 2000; for (const [x, z] of g.level.sites ?? [[50, -22], [46, -30]]) g.placeTower(g.run.blueprints[g.level.id === 'hand' ? g.world.towers.length % 2 : 0], x, z); g.world.gold = 400; g.world.lives = g.world.maxLives = 1e6; });
  const uses = (p) => run((k) => { const g = window.app.game, S = { b: 'barricade', frost: 'frost', k: 'smelter', v: 'zero', m: 'militia', x: 'singularity', z: 'meteorstorm', '': 'modifier' }; return g.run.steps.includes(S[k]); }, p);
  for (let w = 0; w < 3 && !(await uses(power)); w++) { await run(() => { window.app.game.run.opened = []; }); await press('[data-act="start"]'); await toEnd(200); }
  must(await uses(power), 'The level did not hand over its tool'); if (await run(() => window.app.game.run.opened.length)) await look(`level-${id}-new`);
  if (spell) { await run(() => { window.app.game.run.opened = []; }); await press('[data-act="start"]'); await run(() => window.app.advance(14)); }
  const mana = await run(() => window.app.game.run.mana);
  if (spot) {
    await page.keyboard.press(power); await frames(2); await ground(...spot);
    must(spell ? await run((m) => window.app.game.run.mana < m - 40, mana) : await run(`(${did})(window.app.game.world)`), `The tool did nothing: ${clicked}`);
  } else if (id === 'tide') await run(() => { const g = window.app.game; for (const t of [...g.world.towers]) g.reforge(t.id, { ...t.recipe, mods: ['multishot'] }); });
  if (!spell) { await run(() => { window.app.game.run.opened = []; window.app.ui.render(); }); await press('[data-act="start"]'); await run(() => window.app.advance(18)); }
  if (id === 'hand') { // the two towers find each other in the first two waves
    const met = () => run(() => window.app.game.met.livewire !== undefined);
    for (let i = 0; i < 70 && !(await met()); i++) { if ((await state()).phase === 'build') { await run(() => { window.app.game.run.opened = []; window.app.ui.render(); }); await press('[data-act="start"]'); } await run(() => window.app.advance(4)); await frames(1); }
    must(await met(), 'Lightning and frost did nothing together');
  }
  await look(`level-${id}`);
});
say('Played through without an error.');
await end(0);
