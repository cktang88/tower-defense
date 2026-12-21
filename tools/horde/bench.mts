// Horde copy of tools/perf/renderbench.mts with the CC0 skinned models loaded (PROCEDURAL=1 for the old meshes).
// Render-side CPU benchmark in plain Node (three/webgpu on Dawn + SwiftShader, no browser; see CLAUDE.md).
// Drives the real horde / tower / fx / environment renderers from a headless World at a given population
// and reports, per frame: JS ms in each renderer's update and in renderer.render(), draw calls,
// triangles and GPU upload bytes (queue.writeBuffer). GPU time under SwiftShader is meaningless.
//   node --import tsx tools/perf/renderbench.mts [alive=8000] [frames=30] [W=640] [H=360]
import { installGlobals, fakeCanvas } from '../lightrender/env.mts';
installGlobals();
// DOM stubs for the 2D damage-number overlay (canvas 2D calls become no-ops)
{
  const g = globalThis as any;
  const ctx2d = new Proxy({}, { get: (o: any, k) => (k in o ? o[k] : () => ({ width: 0 })), set: (o: any, k, v) => { o[k] = v; return true; } });
  const mk = () => ({ ...fakeCanvas(), style: {}, getContext: () => ctx2d, appendChild() {}, remove() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }) });
  g.document.createElement = mk; g.document.body = mk();
  g.getComputedStyle = () => ({ position: 'relative' });
}

const [aliveS = '8000', framesS = '30', ws = '640', hs = '360'] = process.argv.slice(2);
const TARGET = Number(aliveS), FRAMES = Number(framesS), W = Number(ws), H = Number(hs);

// count GPU uploads
const up = { bytes: 0, calls: 0 };
const GQ = (globalThis as any).GPUQueue;
if (GQ) {
  const wb = GQ.prototype.writeBuffer;
  GQ.prototype.writeBuffer = function (buf: unknown, bo: number, data: ArrayBufferView & { BYTES_PER_ELEMENT?: number }, off?: number, n?: number) {
    up.bytes += n !== undefined ? n * (data.BYTES_PER_ELEMENT ?? 1) : data.byteLength - (off ?? 0) * (data.BYTES_PER_ELEMENT ?? 1);
    up.calls++;
    return wb.apply(this, arguments as unknown as Parameters<typeof wb>);
  };
}

// count shader pipelines created (a pipeline built mid-wave is a hitch)
const pipes = { n: 0 };
const GD = (globalThis as any).GPUDevice;
if (GD) for (const k of ['createRenderPipeline', 'createRenderPipelineAsync', 'createComputePipeline', 'createComputePipelineAsync']) {
  const f = GD.prototype[k];
  if (f) GD.prototype[k] = function () { pipes.n++; return f.apply(this, arguments); };
}

const THREE = await import('three/webgpu');
const { generateMap, canBuild, FORTRESS } = await import('../../src/sim/map.ts');
const { World } = await import('../../src/sim/world.ts');
const { planWave, launchWave } = await import('../../src/sim/waves.ts');
const { HordeRenderer } = await import('../../src/render/horde/index.ts');
const { TowerRenderer, buildFortress } = await import('../../src/render/structures/index.ts');
const { FxRenderer } = await import('../../src/render/fx/index.ts');
const { buildEnvironment } = await import('../../src/render/environment/index.ts');
const { gameplayCamera } = await import('../lightrender/metrics.mts');

const renderer = new THREE.WebGPURenderer({ canvas: fakeCanvas(W, H), antialias: false });
await renderer.init();
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
const camera = gameplayCamera() as InstanceType<typeof THREE.PerspectiveCamera>;
camera.aspect = W / H; camera.updateProjectionMatrix();
const engine = { renderer, scene, camera, fx: null, post: null, quality: 'low', time: { value: 0 }, setWorld() {}, render() { renderer.render(scene, camera); }, resize() {} } as any;

const seed = 3;
const map = generateMap(seed);
const w = new World(map, seed);
const recipes = [
  { delivery: 'bolt', element: 'lightning', mods: ['chain', 'rapid', 'bounce'], when: 'kill', what: 'chain' },
  { delivery: 'cannon', element: 'fire', mods: ['split', 'split', 'explosive'], when: 'hit', what: 'recast' },
  { delivery: 'nova', element: 'frost', mods: ['shatter', 'explosive'], when: 'shatter', what: 'nova' },
  { delivery: 'beam', element: 'arcane', mods: ['orbit', 'multishot'], when: 'crit', what: 'shards' },
  { delivery: 'arc', element: 'lightning', mods: ['multishot', 'chain'], when: 'hit', what: 'chain' },
  { delivery: 'bolt', element: 'gravity', mods: ['vortex', 'rapid'], when: 'kill', what: 'singularity' },
  { delivery: 'meteor', element: 'fire', mods: ['lingering'], when: 'none', what: 'nova' },
  { delivery: 'summon', element: 'poison', mods: ['homing'], when: 'kill', what: 'recast' },
] as any[];
let placed = 0;
for (const p of map.paths) for (let k = 0; k < p.pts.length / 2 && placed < 25; k += 9) {
  const x = p.pts[k * 2] + 7, z = p.pts[k * 2 + 1] + 3.5;
  if (canBuild(map, x, z) && w.towers.every((t) => Math.hypot(t.x - x, t.z - z) > 5)) { w.placeTower(recipes[placed % recipes.length], x, z); placed++; }
}
w.diff.hp = 40; w.lives = 1e9; w.maxLives = 1e9; w.lastStandUsed = true;
let wave = 18;
while (w.aliveCount < TARGET) {
  if (w.spawnQueue.length < 3000) launchWave(w, planWave(wave++, seed));
  w.tick(1 / 30); w.drain();
}

const tc = performance.now();
buildEnvironment(engine, map);
scene.add(buildFortress(engine, FORTRESS.x, FORTRESS.h, FORTRESS.z).group);
const horde = new HordeRenderer(engine, { assets: false });
if (!process.env.PROCEDURAL) { const { loadHordeAssetsNode } = await import('./assets-node.mts'); const a = await loadHordeAssetsNode(); horde.useAssets(a.models, a.anim); }
const towers = new TowerRenderer(engine);
const fx = new FxRenderer(engine);
console.log(`setup: ${placed} towers, ${w.aliveCount} alive, renderers built in ${(performance.now() - tc).toFixed(0)} ms`);

const rt = new THREE.RenderTarget(W, H, { type: THREE.UnsignedByteType });
renderer.setRenderTarget(rt);
const acc: Record<string, number> = {};
const time = (k: string, f: () => void) => { const t = performance.now(); f(); acc[k] = (acc[k] ?? 0) + performance.now() - t; };
const calls: number[] = [], tris: number[] = [];
let t = 0;
let prof: any = null;
for (let f = -5; f < FRAMES; f++) {
  if (f === 0) {
    for (const k in acc) acc[k] = 0; up.bytes = 0; up.calls = 0; pipes.n = 0;
    if (process.env.PROF) { const { Session } = await import('node:inspector/promises'); prof = new Session(); prof.connect(); await prof.post('Profiler.enable'); await prof.post('Profiler.start'); }
  }
  const dt = 1 / 30;
  t += dt;
  time('sim tick', () => w.tick(dt));
  const out = w.drain();
  time('horde.update', () => horde.update(w, dt, t)); acc['  of which anim'] = (acc['  of which anim'] ?? 0) + horde.animMs; if (f === FRAMES - 1) console.log('lod counts', horde.lodCount);
  time('towers.sync', () => towers.sync(w.towers, dt, t));
  time('fx.frame', () => fx.frame({ projectiles: w.projectiles, fields: w.fields, beams: w.beams, events: out.events, numbers: out.numbers, dt, time: t, alive: w.aliveCount, bosses: [] } as any));
  time('renderer.render', () => renderer.render(scene, camera));
  if (f >= 0) { calls.push(renderer.info.render.drawCalls); tris.push(renderer.info.render.triangles); }
  await new Promise((r) => setTimeout(r, 0));
}
if (prof) { const { profile } = await prof.post('Profiler.stop'); (await import('node:fs')).writeFileSync(process.env.PROF!, JSON.stringify(profile)); }
const med = (a: number[]) => a.slice().sort((x, y) => x - y)[a.length >> 1];
console.log(`alive=${w.aliveCount} proj=${w.projectiles.length} frames=${FRAMES} ${W}x${H}`);
console.log(`draw calls p50=${med(calls)}  triangles p50=${(med(tris) / 1e6).toFixed(2)}M  uploads/frame=${(up.bytes / FRAMES / 1024).toFixed(0)} KiB in ${(up.calls / FRAMES).toFixed(0)} writeBuffer calls  pipelines created while measuring=${pipes.n}`);
let render = 0;
for (const [k, v] of Object.entries(acc)) { console.log(`  ${k.padEnd(16)} ${(v / FRAMES).toFixed(2)} ms`); if (k !== 'sim tick') render += v; }
console.log(`  ${'render JS total'.padEnd(16)} ${(render / FRAMES).toFixed(2)} ms`);
process.exit(0);
