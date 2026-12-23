// Whole-frame CPU benchmark in plain Node (three/webgpu on Dawn + SwiftShader, no browser).
// A late-game base (30 towers covering every element) against real waves 9, 15 and 19, wave 19 topped up to 10,000 foes on
// the board, while the camera pans, zooms and turns. Reports per part: mean, p50, p95, p99 and worst ms, plus draw calls,
// triangles, upload bytes, texture memory, bytes allocated per frame and garbage-collection pauses.
// GPU time under SwiftShader means nothing and is not reported.
//   node --expose-gc --import tsx tools/perf/frame.mts [waves=9,15,19] [frames=120]
//   ALIVE=10000  foes on the board for the last wave     PROF=out  writes out-<wave>.cpuprofile
//   WRITES=1     what the last frame sent to the graphics card
//   STORY=1      what play does to it: 600 foes at once, a boss, 2,000 deaths at once, a zoom from 30 to 200 (use 330 frames)
//   PIPES=1      names every shader as it is built (after frame 0 each one is a hitch)
//   DRAWS=1|2    what is drawn at zoom 62, 120 and 200: draw calls and triangles (SHADOWS=1 adds the shadow pass)
//   ZOOM=200     holds the camera there instead of flying about
//   ALLOC=1      lists the top allocation sites          HP=40     foe health multiplier (keeps the crowd up)
// "cpu" is this thread's own time (the mean to trust on a busy machine); the other columns are wall-clock and include
// whatever else the machine was doing.
// "calibration" is a fixed loop timed between frames: divide by it when two runs were made on a differently loaded machine.
import { installGlobals, fakeCanvas } from '../lightrender/env.mts';
import { PerformanceObserver } from 'node:perf_hooks';
import { Session } from 'node:inspector/promises';
import fs from 'node:fs';
installGlobals();
{
  const g = globalThis as any;
  const ctx2d = new Proxy({}, { get: (o: any, k) => (k in o ? o[k] : () => ({ width: 0 })), set: (o: any, k, v) => { o[k] = v; return true; } });
  const mk = () => ({ ...fakeCanvas(), style: {}, getContext: () => ctx2d, appendChild() {}, remove() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }) });
  g.document.createElement = mk; g.document.body = mk();
  g.getComputedStyle = () => ({ position: 'relative' });
  const warn = console.warn, err = console.error; // texture files cannot be fetched here
  console.warn = (...a: unknown[]) => { if (!/fetch|scan|texture|URL/i.test(String(a[0]) + String(a[1]))) warn(...a); };
  console.error = (...a: unknown[]) => { if (!/fetch|URL|texture/i.test(String(a[0]) + String(a[1]))) err(...a); };
  process.on('unhandledRejection', () => {});
}
const waves = (process.argv[2] ?? '9,15,19').split(',').map(Number), FRAMES = Number(process.argv[3] ?? 120);
const TARGET = Number(process.env.ALIVE ?? 10000), HPK = Number(process.env.HP ?? 40), W = 640, H = 360;

let card = true;
const up = { bytes: 0, calls: 0, pix: 0, tag: '', by: null as Map<string, [number, number]> | null }, pipes = { n: 0, at: '' };
{
  const q = (globalThis as any).GPUQueue.prototype, wb = q.writeBuffer;
  q.writeBuffer = function (b: unknown, bo: number, d: any, off?: number, n?: number) {
    up.bytes += n !== undefined ? n * (d.BYTES_PER_ELEMENT ?? 1) : d.byteLength - (off ?? 0) * (d.BYTES_PER_ELEMENT ?? 1); up.calls++;
    if (up.by) { const l = up.tag || 'buffer', sz = n !== undefined ? n * (d.BYTES_PER_ELEMENT ?? 1) : d.byteLength, c = up.by.get(l) ?? [0, 0]; c[0]++; c[1] += sz; up.by.set(l, c); }
    return wb.apply(this, arguments);
  };
  const wt = q.writeTexture; q.writeTexture = function (a: unknown, d: any, l: any, size: any) { up.pix += (l.bytesPerRow ?? 0) * (size.height ?? size[1] ?? 1) * (size.depthOrArrayLayers ?? 1); return wt.apply(this, arguments); };
  // the software card draws on this same processor and its threads would take turns with what is measured: once all is warm it gets nothing to do (GPU=1: it does)
  const sub = q.submit; q.submit = function (l: unknown) { return card ? sub.call(this, l) : undefined; };
  const D = (globalThis as any).GPUDevice.prototype;
  for (const k of ['createRenderPipeline', 'createRenderPipelineAsync', 'createComputePipeline', 'createComputePipelineAsync']) { const f = D[k]; D[k] = function (d: any) { pipes.n++; if (process.env.PIPES) console.log(`  shader built ${pipes.at}: ${d.label}`); return f.apply(this, arguments); }; }
}

const THREE = await import('three/webgpu');
const { heightAt, FORTRESS } = await import('../../src/sim/map.ts');
const { ENEMY_TYPES } = await import('../../src/sim/enemies.ts');
const { lateGame } = await import('./stage.mts');
const { HordeRenderer } = await import('../../src/render/horde/index.ts');
const { TowerRenderer, buildFortress } = await import('../../src/render/structures/index.ts');
const { Blend } = await import('../../src/game/clock.ts'), { STEP_PARTS } = await import('../../src/sim/world.ts');
/** spread a step over the frames up to it, as the game does; SPREAD=0 for whole steps */
const SPREAD = process.env.SPREAD !== '0';
const { FxRenderer } = await import('../../src/render/fx/index.ts');
const { ElementFx } = await import('../../src/render/elements/index.ts');
const { BarricadeRenderer } = await import('../../src/render/barricades.ts');
const { MilitiaRenderer } = await import('../../src/render/militia.ts');
const { EconomyRenderer } = await import('../../src/render/economy.ts');
const { buildEnvironment } = await import('../../src/render/environment/index.ts');
const { loadHordeAssetsNode } = await import('../horde/assets-node.mts');
await (await import('../structures-scenes/node-assets.mts')).useNodeAssets(THREE); // towers in their real models

const quant = (a: number[], q: number) => a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * q))];
const gcs: number[] = [];
new PerformanceObserver((l) => { for (const e of l.getEntries()) gcs.push(e.duration); }).observe({ entryTypes: ['gc'] });
const calibrate = () => { const t = performance.now(); let s = 0; for (let i = 0; i < 400000; i++) s += Math.sqrt(i) * 1e-9; if (s < 0) console.log(s); return performance.now() - t; };

for (const wave of waves) {
  const { map, w, placed } = lateGame(wave, { alive: TARGET, hp: HPK });
  const renderer = new THREE.WebGPURenderer({ canvas: fakeCanvas(W, H), antialias: false });
  await renderer.init();
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = process.env.SHADOWS === '1';
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, W / H, 0.5, 900);
  const engine = { renderer, scene, camera, fx: null, post: null, quality: process.env.SHADOWS === '1' ? 'high' : 'low', time: { value: 0 }, setWorld() {}, render() {}, resize() {} } as any;
  const env = buildEnvironment(engine, map);
  scene.add(buildFortress(engine, FORTRESS.x, FORTRESS.h, FORTRESS.z).group);
  const horde = new HordeRenderer(engine, { assets: false });
  const a = await loadHordeAssetsNode(); horde.useAssets(a.models, a.anim);
  const towers = new TowerRenderer(engine), pal = new BarricadeRenderer(engine), mil = new MilitiaRenderer(engine), eco = new EconomyRenderer(engine);
  const fx = new FxRenderer(engine), elements = new ElementFx(engine);
  elements.attach(horde); elements.setWorld(map);
  fx.groundAt = (x, z) => heightAt(map, x, z);

  const rt = new THREE.RenderTarget(W, H, { type: THREE.UnsignedByteType });
  renderer.setRenderTarget(rt);
  const parts = new Map<string, number[]>(), totals: number[] = [], calls: number[] = [], tris: number[] = [], cal: number[] = [];
  const story: number[][] = [];
  let rec = false, sum = 0, mine = 0; const own: number[] = [];
  const cpu = new Map<string, number>(), clock = () => { const c = (process as any).threadCpuUsage(); return (c.user + c.system) / 1000; };
  const SKIP = new RegExp(process.env.SKIP ?? '^$'); // parts to leave out, to see what they do to the others
  const time = (k: string, f: () => void) => {
    if (rec && SKIP.test(k)) return;
    const c = clock(), t = performance.now(); f(); const d = performance.now() - t; sum += d;
    if (rec) { let b = parts.get(k); if (!b) parts.set(k, (b = [])); b.push(d); cpu.set(k, (cpu.get(k) ?? 0) + clock() - c); if (k !== 'render submission') mine += d; }
  };
  const s = new Session(); s.connect();
  let t = 0, cam = 0, acc = 0, part = 0;
  const blend = new Blend();
  const camAt = [0, 0]; let camLast = [0, 0];
  /** hold the camera over the thickest part of the crowd */
  const aim = (z: number) => {
    const c = new Map<number, [number, number, number]>(); for (let i = 0; i < w.eCount; i++) if (w.eAlive[i]) { const k = Math.floor(w.eX[i] / 12) * 1000 + Math.floor(w.eZ[i] / 12), q = c.get(k) ?? [0, 0, 0]; q[0]++; q[1] += w.eX[i]; q[2] += w.eZ[i]; c.set(k, q); }
    let b = [1, 0, 0]; for (const q of c.values()) if (q[0] > b[0]) b = q;
    const x = b[1] / b[0], z0 = b[2] / b[0]; camAt[0] = x; camAt[1] = z0;
    camera.position.set(x, 1 + Math.sin(0.98) * z, z0 + Math.cos(0.98) * z); camera.lookAt(x, 1, z0); camera.updateMatrixWorld();
  };
  if (process.env.STORY) for (const l of (horde as any).skin) if (l[0]) (horde as any).primed.set(l[0], 6); // as the game does when a kind arrives
  const TGT = map.paths[1].pts, dt = 1 / 60;
  const WARM = process.env.STORY ? 90 : 60;
  for (let f = -WARM; f < FRAMES; f++) {
    if (f === 2 - WARM) card = process.env.GPU === '1';
    if (f === 0) {
      (globalThis as any).gc?.(); await new Promise((r) => setTimeout(r, 20));
      if (!card) await (renderer.backend as any).device.queue.onSubmittedWorkDone();
      rec = true; up.bytes = up.pix = up.calls = pipes.n = 0; gcs.length = 0;
      if (process.env.PROF) { await s.post('Profiler.enable'); await s.post('Profiler.setSamplingInterval', { interval: 500 }); await s.post('Profiler.start'); }
      if (process.env.ALLOC) await s.post('HeapProfiler.startSampling', { samplingInterval: 16384, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true } as any);
    }
    t += dt; sum = mine = 0; pipes.at = `frame ${f}`;
    cal.push(calibrate());
    // the game's fixed step: a sim tick on two frames of three
    acc += dt;
    time('sim tick', () => {
      if (acc >= 0.025) { acc -= 0.025; if (!part) blend.foes(w); for (; part < STEP_PARTS; part++) { if (part === STEP_PARTS - 1) blend.rest(w); w.part(part, 1 / 40); } part = 0; blend.done(); }
      const to = SPREAD ? Math.floor((acc / 0.025) * STEP_PARTS + 1e-6) : 0; // Game.frame
      if (!part && to) blend.foes(w);
      for (; part < to; part++) w.part(part, 1 / 40);
    });
    time('blend of steps', () => blend.begin(w, acc / 0.025));
    const { events, numbers } = w.drain();
    // pan along the middle road, zoom 45..110, slow turn
    cam += dt;
    const k = (Math.sin(cam * 0.5) * 0.5 + 0.5) * (TGT.length / 2 - 2) | 0, tx = TGT[k * 2], tz = TGT[k * 2 + 1], dist = 77 + Math.sin(cam * 1.3) * 32, yaw = cam * 0.4;
    camera.position.set(tx + Math.sin(yaw) * Math.cos(0.98) * dist, 1 + Math.sin(0.98) * dist, tz + Math.cos(yaw) * Math.cos(0.98) * dist);
    camera.lookAt(tx, 1, tz); camera.updateMatrixWorld();
    if (process.env.ZOOM) aim(Number(process.env.ZOOM));
    if (process.env.STORY) {
      if (f === 60) for (let i = 0; i < 600; i++) w.spawn(i % 9, i % map.paths.length, 0, w.diff.hp, 2 + (i % 40));
      if (f === 120) { const b = ENEMY_TYPES.findIndex((d) => d.kind === 'boss'); w.spawn(b, 1, 0, w.diff.hp, map.paths[1].length * 0.5); }
      if (f === 180) for (let i = 0, n = 0; i < w.eCount && n < 2000; i++) if (w.eAlive[i]) { w.eHp[i] = 1e-3; w.hurt(i, 1e6, 'arcane' as any, 0, false, 0); n++; }
      if (f < 210) aim(62);
      else { const u = Math.min(1, (f - 210) / 110), z = 30 + 170 * (u < 0.5 ? 2 * u : 2 - 2 * u); aim(z); }
    }
    const levels = process.env.STORY ? (horde as any).level.slice() as Uint8Array : null, seen0 = levels ? (horde as any).animator.lod.slice() : null, camWas = camLast.join(); camLast = [camAt[0], camAt[1]]; const built = pipes.n, c0 = clock();
    time('horde (all foes)', () => { elements.beginFrame(dt, t); horde.update(w, dt, t); });
    time('towers', () => towers.sync(w.towers, dt, t));
    time('walls, militia', () => { pal.update(w, t); mil.update(w, t, camera); eco.update(w, t); });
    time('spell effects', () => fx.frame({ projectiles: w.projectiles, fields: w.fields, beams: w.beams, events, numbers, dt, time: t, alive: w.aliveCount, bosses: [], towers: w.towers } as any));
    fx.setBudget(w.aliveCount > 6000 || w.projectiles.length > 2500 ? 2 : w.aliveCount > 2500 || w.projectiles.length > 1200 ? 1 : 0);
    time('element effects', () => elements.update(w, wave, dt, events));
    time('environment', () => { env.update(dt, t); env.setShadowFocus(tx, tz, 80); });
    if (process.env.WRITES && f === FRAMES - 1) { up.by = new Map(); const b = renderer.backend as any, ub = b.updateBinding, ua = b.updateAttribute; b.updateBinding = function (q: any) { up.tag = `uniform ${q.name} ${q.groupNode?.name ?? ''}`; ub.call(this, q); up.tag = ''; }; b.updateAttribute = function (a: any) { up.tag = `vertex data ${a.name || a.data?.name || ''} ${a.count ?? 0}x${a.itemSize ?? a.data?.stride}`; ua.call(this, a); up.tag = ''; }; }
    time('render submission', () => renderer.render(scene, camera));
    time('blend of steps', () => blend.end());
    if (rec && levels) {
      const now = (horde as any).level as Uint8Array; let ch = 0; for (let i = 0; i < w.eCount; i++) if (w.eAlive[i] && seen0[i] !== 3 && (horde as any).animator.lod[i] !== 3 && now[i] !== levels[i]) ch++;
      if (ch > 300) console.log(`  frame ${f}: ${ch} change, camera ${camWas === camLast.join() ? 'stayed' : 'moved to another crowd'}`);
      story.push([f, clock() - c0, pipes.n - built, ch]);
    }
    if (rec) { own.push(mine); totals.push(sum); calls.push(renderer.info.render.drawCalls); tris.push(renderer.info.render.triangles); }
    await new Promise((r) => setTimeout(r, 0));
  }
  card = true;
  if (process.env.PROF) fs.writeFileSync(`${process.env.PROF}-${wave}.cpuprofile`, JSON.stringify((await s.post('Profiler.stop')).profile));
  if (story.length) for (const [name, a, b] of [['zoom jump', 210, 211], ['quiet', 0, 60], ['600 spawned', 60, 75], ['after', 75, 120], ['boss', 120, 135], ['after', 135, 180], ['2,000 die', 180, 195], ['after', 195, 210], ['zoom 30-200-30', 211, 320]] as const) {
    const q = story.filter((x) => x[0] >= a && x[0] < b); if (!q.length) continue;
    const ms = q.map((x) => x[1]);
    console.log(`  ${name.padEnd(16)} cpu p50 ${quant(ms, 0.5).toFixed(1)}  p95 ${quant(ms, 0.95).toFixed(1)}  worst ${Math.max(...ms).toFixed(1)} ms  shaders built ${q.reduce((k, x) => k + x[2], 0)}  foes changing detail in one frame: at most ${Math.max(...q.map((x) => x[3]))}`);
  }
  const n = FRAMES;
  console.log(`\nWAVE ${wave}: ${w.aliveCount} foes, ${placed} towers, ${w.projectiles.length} projectiles, ${w.fields.length} fields, ${FRAMES} frames, calibration ${quant(cal, 0.5).toFixed(2)} ms`);
  console.log(`  draw calls ${quant(calls, 0.5)} (max ${Math.max(...calls)})  triangles ${(quant(tris, 0.5) / 1e6).toFixed(2)}M  uploads ${(up.bytes / n / 1024).toFixed(0)} KiB/frame in ${(up.calls / n).toFixed(0)} writes and ${(up.pix / n / 1024).toFixed(0)} KiB of pictures  pipelines built mid-run ${pipes.n}  textures ${((renderer.info.memory as any).texturesSize / 1048576 || 0).toFixed(0)} MB (${renderer.info.memory.textures})`);
  console.log(`  ${'part'.padEnd(22)}${['cpu', 'mean', 'p50', 'p95', 'p99', 'worst'].map((x) => x.padStart(8)).join('')}`);
  const row = (k: string, b: number[]) => console.log(`  ${k.padEnd(22)}${[(k === 'FRAME' ? [...cpu.values()].reduce((x, y) => x + y, 0) : cpu.get(k)!) / n, b.reduce((x, y) => x + y, 0) / n, quant(b, 0.5), quant(b, 0.95), quant(b, 0.99), Math.max(...b)].map((x) => x.toFixed(2).padStart(8)).join('')}`);
  for (const [k, b] of parts) row(k, b);
  row('FRAME', totals);
  console.log(`  OUR OWN CODE (all but the submission; wall clock, the processor's own ticks only every 4 ms): mean ${(own.reduce((x, y) => x + y, 0) / n).toFixed(2)}  p50 ${quant(own, 0.5).toFixed(2)}  p95 ${quant(own, 0.95).toFixed(2)} ms${n >= 480 ? `; p50 of each quarter: ${[0, 1, 2, 3].map((q) => quant(own.slice(q * n >> 2, (q + 1) * n >> 2), 0.5).toFixed(1)).join(' ')}` : ''}`);
  if (up.by) for (const [k, c] of [...up.by].sort((x, y) => y[1][1] - x[1][1]).slice(0, 26)) console.log(`    ${String(c[0]).padStart(5)} writes ${(c[1] / 1024).toFixed(0).padStart(6)} KiB  ${k}`);
  up.by = null;
  if (process.env.DRAWS) { // what is drawn, and how many triangles, at each zoom
    const f = renderer.backend as any, d = f.draw, ua = f.updateAttribute, ub = f.updateBinding;
    let who = ''; const owner = new Map<unknown, string>();
    scene.traverse((o: any) => { if (o.geometry) for (const [k, a] of Object.entries<any>(o.geometry.attributes)) owner.set(a.data ?? a, `${o.name || o.parent?.name}.${k}`); if (o.instanceMatrix) owner.set(o.instanceMatrix, `${o.name}.matrix`); });
    const wro = renderer as any, rd = wro._renderObjectDirect; wro._renderObjectDirect = function (o: any, ...a: any[]) { who = o.name || o.parent?.name || o.type; return rd.call(this, o, ...a); };
    f.updateAttribute = function (a: any) { const q = a.data ?? a; if (up.by) up.tag = `attribute ${owner.get(q) ?? `? of ${who}`} (${(q.array.byteLength / 1024).toFixed(0)} KiB whole)`; ua.call(this, a); up.tag = ''; };
    f.updateBinding = function (b: any) { up.tag = `uniforms ${b.name} ${b.groupNode?.name ?? ''} ${b.byteLength > 4096 ? `of ${who}` : ''}`; ub.call(this, b); up.tag = ''; };
    for (const z of [62, 120, 200]) {
      const by = new Map<string, [number, number]>(); let writes = up.calls, bytes = up.bytes;
      aim(z); for (let k = 0; k < 4; k++) { elements.beginFrame(dt, t); horde.update(w, dt, t); elements.update(w, wave, dt, []); env.update(dt, t); env.setShadowFocus(camAt[0], camAt[1], z * 0.9); up.by = k === 3 ? new Map() : null; renderer.render(scene, camera); if (k === 2) { writes = up.calls; bytes = up.bytes; } if (k === 2) f.draw = function (ro: any, info: any) { let path = ro.object.name || ro.object.type; for (let q = ro.object.parent; q && q.parent; q = q.parent) if (q.name) path = `${q.name}/${path}`; if (ro.context.renderTarget?.name === 'shadow' || ro.material.isShadowPassMaterial || ro.camera.isOrthographicCamera) path = `SHADOW ${path}`; const c = by.get(path) ?? [0, 0], p = ro.getDrawParameters(); c[0]++; c[1] += p ? (p.vertexCount / 3) * p.instanceCount : 0; by.set(path, c); return d.call(this, ro, info); }; }
      f.draw = d;
      const all = [...by], sum = (l: typeof all) => l.reduce((s, [, c]) => [s[0] + c[0], s[1] + c[1]], [0, 0]), tot = sum(all);
      console.log(`  ZOOM ${z}: ${tot[0]} draws, ${(tot[1] / 1e6).toFixed(2)}M triangles, ${up.calls - writes} writes, ${((up.bytes - bytes) / 1024).toFixed(0)} KiB; foes ${horde.lodCount.join(' / ')} out of view ${horde.culled}`);
      if (process.env.DRAWS === '2') for (const [k, c] of [...up.by!].sort((x, y) => y[1][1] - x[1][1]).slice(0, 24)) console.log(`       ${String(c[0]).padStart(4)} writes ${(c[1] / 1024).toFixed(0).padStart(6)} KiB  ${k}`);
      up.by = null;
      const groups = new Map<string, [number, number]>(); for (const [k, c] of all) { const g = k.replace(/^(SHADOW )?([^/]+)\/?.*/, '$1$2'), q = groups.get(g) ?? [0, 0]; q[0] += c[0]; q[1] += c[1]; groups.set(g, q); }
      for (const [k, c] of [...groups].sort((x, y) => y[1][1] - x[1][1])) console.log(`    ${String(c[0]).padStart(4)} draws ${(c[1] / 1000).toFixed(0).padStart(6)}k  ${k}`);
      if (process.env.DRAWS === '2') for (const [k, c] of all.sort((x, y) => y[1][1] - x[1][1]).slice(0, 30)) console.log(`       ${String(c[0]).padStart(4)} draws ${(c[1] / 1000).toFixed(0).padStart(6)}k  ${k}`);
    }
  }
  if (process.env.ALLOC) {
    const { profile } = await s.post('HeapProfiler.stopSampling'); const by = new Map<string, number>(); let all = 0;
    const walk = (x: any) => { if (x.selfSize) { const c = x.callFrame, id = `${c.functionName || '(anon)'} ${c.url.split('/').slice(-2).join('/')}:${c.lineNumber + 1}`; by.set(id, (by.get(id) ?? 0) + x.selfSize); all += x.selfSize; } x.children.forEach(walk); };
    walk(profile.head);
    console.log(`  allocated ${(all / n / 1024).toFixed(0)} KiB/frame`);
    for (const [k, v] of [...by].sort((x, y) => y[1] - x[1]).slice(0, 25)) console.log(`    ${(v / n / 1024).toFixed(1).padStart(7)} KiB  ${k}`);
  }
  console.log(`  garbage collection: ${gcs.length} pauses, ${(gcs.reduce((x, y) => x + y, 0) / n).toFixed(2)} ms/frame, longest ${Math.max(0, ...gcs).toFixed(1)} ms`);
  s.disconnect();
}
process.exit(0);
