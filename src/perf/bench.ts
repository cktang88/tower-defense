// ?bench=1: the game measures itself. A fixed late battle (10,000 foes, 27 towers of every element) seen from zoom 62, 120 and
// 200; then one part after another is switched off, so the difference is what that part costs on this computer.
//
// The screen's refresh rate hides how fast a frame really is, so frames are not left to it: each one is built, sent, and
// waited for until the graphics card reports it finished. "Processor" is the building, "card" the waiting after it.
import * as THREE from 'three/webgpu';
import type { App } from '../main';
import { LOAD, PICTURE } from './governor';
import { ENEMY_TYPES } from '../sim/enemies';
import type { Recipe } from '../sim/components';
import { wantKind } from '../load/steps';
import { perf } from './monitor';
import { BUILD } from '../build';
import { health } from '../render/health';
import { browser, verdict, type Seen } from './verdict';

type N = any;
const FOES = Number(new URLSearchParams(location.search).get('foes') ?? 10000), STEP = 1000 / 60;
const RECIPES = [
  { delivery: 'bolt', element: 'lightning', mods: ['chain', 'rapid', 'bounce'], when: 'kill', what: 'chain' },
  { delivery: 'cannon', element: 'fire', mods: ['split', 'split', 'explosive'], when: 'hit', what: 'recast' },
  { delivery: 'nova', element: 'frost', mods: ['shatter', 'explosive'], when: 'shatter', what: 'nova' },
  { delivery: 'beam', element: 'arcane', mods: ['orbit', 'multishot'], when: 'crit', what: 'shards' },
  { delivery: 'arc', element: 'lightning', mods: ['multishot', 'chain'], when: 'hit', what: 'chain' },
  { delivery: 'bolt', element: 'gravity', mods: ['rapid'], when: 'kill', what: 'nova' },
  { delivery: 'meteor', element: 'fire', mods: ['lingering'], when: 'none', what: 'nova' },
  { delivery: 'summon', element: 'poison', mods: ['homing'], when: 'kill', what: 'recast' },
  { delivery: 'bolt', element: 'gold', mods: ['rapid'], when: 'none', what: 'nova' },
] as Recipe[];

interface Cell { zoom: number; off: string; n: number; total: number; p95: number; cpu: number; cpu95: number; card: number; draws: number; tris: number; parts: Record<string, number>; /** what the slowest frames in ten spend more of than usual, ms */ slow: Record<string, number>; /** the same view with everything on, measured just before and just after */ base: number }
const q = (a: number[], p: number): number => { const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))] ?? 0; };
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export async function runBench(app: App): Promise<void> {
  const E = app.engine, r = E.renderer as N, g = app.game, box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:50%;top:18px;transform:translateX(-50%);z-index:500;max-width:min(920px,94vw);max-height:92vh;overflow:auto;padding:16px 22px;background:rgba(14,10,8,.93);color:#f0e4c8;font:16px/1.5 system-ui,sans-serif;border:1px solid #7a5c30;border-radius:6px';
  document.body.appendChild(box);
  const say = (t: string): void => { box.textContent = t; };
  try {
    say('Speed test: setting up the battle…');
    const t0 = performance.now();
    while (app.busy) await wait(100);
    ENEMY_TYPES.forEach((_, t) => wantKind(app, t, 0));
    for (let k = 0; k < 300 && !ENEMY_TYPES.every((_, t) => app.horde.hasKind(t)); k++) { say(`Speed test: waking the monsters (${ENEMY_TYPES.filter((_, t) => app.horde.hasKind(t)).length} of ${ENEMY_TYPES.length})…`); await wait(100); }
    // ---- the battle: the same every time (flags.ts fixes seed 3, wave 19)
    const w = g.world;
    w.gold = 1e7; w.lives = w.maxLives = 1e9; w.lastStandUsed = true; w.diff.hp = 1e4;
    let built = 0;
    for (const off of [7, -7, 10, -10]) for (const p of g.map.paths) for (let k = 4; k < p.pts.length / 2 && built < 27; k += 7) {
      const x = p.pts[k * 2] + off, z = p.pts[k * 2 + 1] + off * 0.5;
      if (w.towers.every((t) => Math.hypot(t.x - x, t.z - z) > 5) && g.canPlace(x, z)) { const t = w.placeTower(RECIPES[built % RECIPES.length], x, z); if (t) { t.level = 8; built++; } }
    }
    w.recompileAll();
    g.startWave(); w.spawnQueue.length = 0;
    const share: [string, number][] = [['skeleton', 0.42], ['goblin', 0.68], ['orc', 0.86], ['imp', 0.91], ['wraith', 0.94], ['shaman', 0.96], ['burrower', 0.98], ['ogre', 0.998], ['juggernaut', 1]];
    let made = 0;
    /** the pits and black holes take some: every measurement starts with the full number */
    const fill = (): void => { for (; w.aliveCount < FOES; made++) {
      const i = made;
      const u = (i * 0.618034) % 1, kind = share.find((s) => u < s[1])![0], path = i % g.map.paths.length;
      if (w.spawn(ENEMY_TYPES.findIndex((d) => d.kind === kind), path, 0, 1, g.map.paths[path].length * (0.04 + 0.8 * ((i * 0.7548777) % 1))) < 0) break;
    } };
    fill();
    for (let k = 0; k < 60; k++) { w.tick(1 / 40); w.drain(); if (k % 10 === 9) await wait(0); }
    w.diff.leak = 0;
    // ---- frames on demand, not on the screen's beat
    r.setAnimationLoop(null);
    /** what this computer plays with, before the test sets its own */
    const played = `${app.quality.governor.label} (picture step ${app.quality.governor.picture} of 0 to ${PICTURE.length - 1}, load step ${app.quality.governor.load} of 0 to ${LOAD.length - 1})`;
    app.quality.set('high');
    let now = performance.now();
    const device = r.backend?.device, gl = r.backend?.gl as WebGL2RenderingContext | undefined, px = new Uint8Array(4);
    const finished = async (): Promise<void> => { if (device) await device.queue.onSubmittedWorkDone(); else if (gl) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
    let hook: (() => void) | null = null;
    let draws = 0, tris = 0;
    const frame = async (): Promise<{ cpu: number; card: number }> => {
      now += STEP;
      r.info.reset(); r._nodes?.nodeFrame.update();
      hook?.();
      const a = performance.now(); app.frame(now); const b = performance.now();
      draws = r.info.render.drawCalls; tris = r.info.render.triangles; // now: three clears them on the screen's next beat
      await finished();
      return { cpu: b - a, card: performance.now() - b };
    };
    const cells: Cell[] = [];
    const measure = async (zoom: number, off: string, budget = 700): Promise<Cell> => {
      // settle: new sizes and first draws build things that a running game has already built
      let last = 1e9, calm = 0;
      for (let k = 0, t = performance.now(); k < 40 && calm < 2 && performance.now() - t < 4000; k++) { const f = await frame(), ms = f.cpu + f.card; calm = Math.abs(ms - last) < last * 0.25 ? calm + 1 : 0; last = ms; }
      const cpu: number[] = [], card: number[] = [], total: number[] = [], sum = new Map<string, number>(), each: Map<string, number>[] = [], t = performance.now();
      while ((performance.now() - t < budget && total.length < 60) || total.length < 5) {
        const f = await frame(); cpu.push(f.cpu); card.push(f.card); total.push(f.cpu + f.card);
        each.push(new Map(perf.current));
        for (const [k, ms] of perf.current) sum.set(k, (sum.get(k) ?? 0) + ms);
      }
      const order = cpu.map((_, i) => i).sort((a, b) => cpu[b] - cpu[a]).slice(0, Math.max(1, Math.round(cpu.length / 10))), slow: Record<string, number> = {};
      const mid = (k: string): number => q(each.map((m) => m.get(k) ?? 0), 0.5);
      for (const k of sum.keys()) { const more = order.reduce((a, i) => a + (each[i].get(k) ?? 0), 0) / order.length - mid(k); if (more > 0.2) slow[k] = more; }
      const named = (i: number): number => [...each[i].values()].reduce((a, b) => a + b, 0), rest = order.reduce((a, i) => a + cpu[i] - named(i), 0) / order.length - q(cpu.map((c0, i) => c0 - named(i)), 0.5);
      if (rest > 0.2) slow['not in any part (memory clean-up, the browser)'] = rest;
      const c: Cell = { zoom, off, n: total.length, total: q(total, 0.5), p95: q(total, 0.95), cpu: q(cpu, 0.5), cpu95: q(cpu, 0.95), card: q(card, 0.5), draws, tris, base: 0, slow, parts: Object.fromEntries([...sum].map(([k, v]) => [k, v / total.length])) };
      return c;
    };
    // ---- the switches
    const S = E.scene, find = (n: string): THREE.Object3D[] => { const o: THREE.Object3D[] = []; S.traverse((x) => { if (x.name === n) o.push(x); }); return o; };
    const hide = (get: () => THREE.Object3D[]) => (): (() => void) => {
      const l = get(), was = l.map((o) => o.visible);
      hook = () => { for (const o of l) o.visible = false; }; hook();
      // renderers set visibility again every frame: hold the layer mask instead of fighting over the flag
      const masks = new Map<THREE.Object3D, number>(); for (const o of l) o.traverse((x) => { masks.set(x, x.layers.mask); x.layers.mask = 0; });
      return () => { hook = null; l.forEach((o, i) => { o.visible = was[i]; }); for (const [x, m] of masks) x.layers.mask = m; };
    };
    const env = (): THREE.Object3D | undefined => app.env?.group, land = new Set(['terrain', 'terrain-skirt', 'bridges', 'sky-rig', 'sky']);
    const swap = <T extends object, K extends keyof T>(o: T, k: K, v: T[K]) => { const was = o[k]; o[k] = v; return () => { o[k] = was; }; };
    const ratio = r.getPixelRatio();
    const post = E.post as N;
    const switches: [string, () => () => void][] = [
      ['contact shading', () => { const on = post?.aoOn; post?.setAO(false); return () => post?.setAO(on); }],
      ['steady picture', () => { post?.setSteady(false); return () => post?.setSteady(true); }],
      ['crowd', () => { const a = hide(() => [app.horde.group])(), b = swap(app.horde as N, 'update', () => {}); return () => { a(); b(); }; }],
      ['spell effects', () => { const a = hide(() => find('FxRenderer'))(), b = swap(app.fx as N, 'frame', () => {}); return () => { a(); b(); }; }],
      ['element effects', () => { const a = hide(() => [...find('elements'), ...find('element-ground')])(), b = swap(app.elements as N, 'update', () => {}); return () => { a(); b(); }; }],
      ['towers', hide(() => [app.towers.group])],
      ['scenery', hide(() => env()?.children.filter((c) => !land.has(c.name)) ?? [])],
      ['ground', hide(() => [...find('terrain'), ...find('terrain-skirt')])],
      ['shadow redraw', () => { const s = (find('sun')[0] as THREE.DirectionalLight).shadow, f = app.quality.frame; app.quality.frame = () => false; s.autoUpdate = false; s.needsUpdate = false; return () => { app.quality.frame = f; }; }],
      ['all post effects', () => swap(E, 'render', () => { E.renderer.render(E.scene, E.camera); })],
      ['interface', () => swap(document.getElementById('ui')!.style, 'display', 'none')],
      ['battle (paused)', () => { g.paused = true; return () => { g.paused = false; }; }],
      ['pixels: ratio 1', () => { r.setPixelRatio(1); return () => r.setPixelRatio(ratio); }],
      ['pixels: ratio 0.5', () => { r.setPixelRatio(0.5); return () => r.setPixelRatio(ratio); }],
    ];
    const aim = (d: number): void => { app.focusHorde(d); };
    const extra = E.benchSwitches ?? [], skip = ['interface', 'pixels: ratio 1', 'battle (paused)', ...(post?.near && post.aoOn ? [] : ['contact shading'])];
    const all = [...switches.filter(([n]) => !skip.includes(n)), ...extra], far = all.filter(([n]) => /crowd|spell|ground|post|pixels|contact|steady/.test(n) || extra.some((e) => e[0] === n));
    const jobsN = 5 + all.length + far.length;
    let at = 0;
    const step = (t: string): void => say(`Speed test ${Math.round((++at / jobsN) * 100)}%: ${t}. Please leave this window in front.`);
    // the battle running: what a player gets
    for (const z of [62, 120, 200]) { fill(); aim(z); step(`the battle, zoom ${z}`); const c = await measure(z, '', 1500); cells.push(c); }
    // the same on the screen's own beat, card and code side by side as in play: how long from picture to picture
    const beats = new Map<number, { gap: number; gap95: number }>();
    for (const z of [62, 200]) {
      fill(); aim(z); step(`on the screen, zoom ${z}`);
      const gaps: number[] = [], t = performance.now();
      let was = 0;
      while (performance.now() - t < 2500 || (gaps.length < 8 && performance.now() - t < 8000)) {
        const at = await Promise.race([new Promise<number>(requestAnimationFrame), wait(3000).then(() => -1)]);
        if (at < 0) break; // a hidden window gets no pictures
        r.info.reset(); app.frame((now += was ? Math.min(100, at - was) : STEP));
        if (was) gaps.push(at - was); was = at;
      }
      if (gaps.length > 6) { const g2 = gaps.slice(3); beats.set(z, { gap: q(g2, 0.5), gap95: q(g2, 0.95) }); }
      await finished();
    }
    // then frozen, so every picture has the same foes and effects in it, and each part is compared with its neighbours: a computer
    // that slows down as it warms up slows both
    g.paused = true;
    for (const [z, list] of [[62, all], [200, far]] as const) {
      aim(z);
      let before = await measure(z, 'frozen');
      cells.push(before);
      for (const [name, f] of list) {
        if (performance.now() - t0 > 110000) break; // a very slow computer still gets an answer
        step(`zoom ${z} without ${name}`);
        const back = f();
        let c: Cell;
        try { c = await measure(z, name); } finally { back(); }
        const after = await measure(z, 'frozen', 400);
        c.base = (before.total + after.total) / 2; before = after;
        cells.push(c);
      }
    }
    g.paused = false;
    const text = await report(app, cells, beats, played, ratio, performance.now() - t0);
    (window as N).__bench = { text, cells };
    show(box, text, cells);
    r.setPixelRatio(ratio);
    r.setAnimationLoop((t: number) => app.frame(t));
  } catch (e) {
    const text = `Speed test failed: ${String((e as Error)?.stack ?? e)}\n${navigator.userAgent}\n${health.report().join('\n')}`;
    (window as N).__bench = { text, failed: true };
    show(box, text, []);
  }
}

async function card(r: N): Promise<string> {
  try {
    const dev = r.backend?.device, i = dev?.adapterInfo ?? (await (navigator as N).gpu?.requestAdapter())?.info;
    if (dev && i) return [i.vendor, i.architecture, i.device, i.description].filter(Boolean).join(' ') || 'not named by the browser';
    const gl = r.backend?.gl, x = gl?.getExtension('WEBGL_debug_renderer_info');
    return gl ? String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : 'unknown';
  } catch { return 'unknown'; }
}
/** the graphics card by its full name, which WebGPU hides and WebGL tells */
function glName(): string { try { const gl = document.createElement('canvas').getContext('webgl'), x = gl?.getExtension('WEBGL_debug_renderer_info'); return gl ? String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : ''; } catch { return ''; } }

async function report(app: App, cells: Cell[], beats: Map<number, { gap: number; gap95: number }>, played: string, ratio: number, took: number): Promise<string> {
  const r = app.engine.renderer as N, f = (v: number): string => v.toFixed(1).padStart(6), c = r.domElement;
  const post = app.engine.post as N, shading = !post ? 'no post effects at all' : !post.near ? 'not built at this quality' : post.aoOn ? 'ON' : 'off';
  const seen = [62, 120, 200].flatMap((z): Seen[] => {
    const b = cells.find((x) => x.zoom === z && !x.off), s = beats.get(z);
    return b ? [{ zoom: z, gap: s?.gap ?? 0, gap95: s?.gap95 ?? 0, code: b.cpu, card: b.card, saves: cells.filter((x) => x.zoom === z && x.base > 0 && !/^(everything|the whole|pixels|all post)/.test(x.off)).map((x) => [x.off, x.base - x.total]) }] : [];
  });
  const lines = [
    'CATACLYSM FOUNDRY SPEED TEST 3',
    ...seen.map(verdict),
    '',
    `build ${BUILD.commit.slice(0, 8)}, ${BUILD.time}`,
    `tested at: ${app.quality.governor.label}`,
    `this computer plays at: ${played}`,
    `contact shading during the test: ${shading}`,
    `browser: ${browser(navigator.userAgent)} (${navigator.userAgent})`,
    `graphics: ${await card(r)} | ${glName()}`,
    `drawing with: ${r.backend?.isWebGPUBackend ? 'WebGPU' : 'WebGL2'}, processor threads ${navigator.hardwareConcurrency}`,
    `window ${innerWidth}x${innerHeight}, screen ratio ${devicePixelRatio}, drawn at ${ratio.toFixed(2)} (${c.width}x${c.height})`,
    `${app.game.world.aliveCount} foes, ${app.game.world.towers.length} towers, test took ${(took / 1000).toFixed(0)} s`,
    'ms per frame (middle of all frames): whole / slow frames (95%) | processor / 95% | waiting for the card | draw calls | million triangles | saves, against everything on just before and after',
  ];
  lines.push('', ...health.report());
  for (const z of [62, 120, 200]) {
    const mine = cells.filter((x) => x.zoom === z), base = mine.find((x) => x.off === '');
    lines.push('', `ZOOM ${z}`);
    for (const x of mine) lines.push(`${(x.off === '' ? 'the battle, everything on' : x.off === 'frozen' ? 'frozen, everything on' : `frozen, without ${x.off}`).padEnd(34)}${f(x.total)} /${f(x.p95)} |${f(x.cpu)} /${f(x.cpu95)} |${f(x.card)} |${String(x.draws).padStart(5)} |${(x.tris / 1e6).toFixed(2).padStart(6)}${x.base ? ` | ${(x.base - x.total).toFixed(1)} of ${x.base.toFixed(1)}` : ''}`);
    if (base && Object.keys(base.slow).length) lines.push(`slowest tenth of frames, extra: ${Object.entries(base.slow).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k} +${v.toFixed(1)}`).join(', ')}`);
    if (base) lines.push(`processor: ${Object.entries(base.parts).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', ')}`);
  }
  return lines.join('\n');
}

function show(box: HTMLElement, text: string, cells: Cell[]): void {
  box.textContent = '';
  const h = document.createElement('div'), b = document.createElement('button'), pre = document.createElement('pre');
  const fps = (z: number): string => { const c = cells.find((x) => x.zoom === z && !x.off); return c ? `${Math.round(1000 / c.total)}` : '?'; };
  h.style.cssText = 'font-size:19px;margin-bottom:12px';
  h.textContent = cells.length ? `Done. In a 10,000-foe battle this computer could draw about ${fps(62)} frames a second at normal zoom, ${fps(120)} further out and ${fps(200)} zoomed right out. Please copy the results and paste them in the chat.` : 'The speed test hit a problem. Please copy this and paste it in the chat.';
  b.textContent = 'Copy results';
  b.style.cssText = 'display:block;width:100%;padding:16px;margin:4px 0 14px;font:600 22px system-ui,sans-serif;color:#1a1208;background:#f0b24a;border:0;border-radius:6px;cursor:pointer';
  b.onclick = () => {
    const done = (): void => { b.textContent = 'Copied. Now paste it in the chat.'; };
    const old = (): void => { const s = getSelection(); s?.selectAllChildren(pre); try { document.execCommand('copy'); done(); } catch { b.textContent = 'Select the text below and copy it'; } };
    if (navigator.clipboard) navigator.clipboard.writeText(`\`\`\`\n${text}\n\`\`\``).then(done, old); else old();
  };
  pre.style.cssText = 'font:12px/1.4 ui-monospace,Menlo,Consolas,monospace;white-space:pre;overflow:auto;max-height:52vh;margin:0;user-select:text';
  pre.textContent = text;
  box.append(h, b, pre);
}
