// What effects cost: a number of blasts (or any events) on bare ground, played through the real FxRenderer in Node.
//   [N=8 EL=fire R=4.2 LIFE=2 OLD=1 W=480 H=270] node --import tsx tools/perf/fxbench.mts [zooms=62,120,200] [events.json]
// Per zoom, averaged over the life of the effect: layers = how often each pixel of the screen is drawn on by effects; cpu ms = what the
// pixel shaders cost on the software renderer, over the empty scene (ranks shaders, says nothing about milliseconds on a card).
// PARTS=1: the layers of each part, without the slow timing.
// OLD=1: without the flipbooks. An event without x and z is put on N places round the middle.
import { installGlobals, fakeCanvas } from '../lightrender/env.mts';
import { flipPictures } from '../fxbake/pictures.mts';
import fs from 'node:fs';
installGlobals();
const g = globalThis as any, env = (k: string, d: number): number => Number(process.env[k] ?? d), W = env('W', 480), H = env('H', 270), N = env('N', 8), LIFE = env('LIFE', 2);
const noop: any = new Proxy(() => noop, { get: () => noop, set: () => true, apply: () => noop }), box = () => ({ style: {}, clientWidth: W, clientHeight: H, appendChild() {}, getContext: () => noop });
g.document.createElement = box; g.document.body = box(); g.getComputedStyle = () => ({ position: 'relative' });
const THREE: any = await import('three/webgpu'), TSL: any = await import('three/tsl');
const { FxRenderer } = await import('../../src/render/fx/index.ts'), { updateCrowdLight } = await import('../../src/render/horde/crowdlight.ts');
const events = process.argv[3] ? JSON.parse(fs.readFileSync(process.argv[3], 'utf8')) : [{ t: 'explode', y: 0, element: process.env.EL ?? 'fire', radius: env('R', 4.2) }];
const renderer = new THREE.WebGPURenderer({ canvas: fakeCanvas(W, H), antialias: false }); (await import('../../src/render/lamps.ts')).useLampField(renderer); await renderer.init();
const rt = new THREE.RenderTarget(W, H, { type: THREE.HalfFloatType }); renderer.setRenderTarget(rt);
const cpu = (): number => { const c = process.cpuUsage(); return (c.user + c.system) / 1000; };
for (const D of (process.argv[2] ?? '62,120,200').split(',').map(Number)) {
  let s = 5; Math.random = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, W / H, 0.5, 900); camera.position.set(0, Math.sin(0.98) * D, Math.cos(0.98) * D); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
  const sun = new THREE.DirectionalLight(0xffcf8a, 3); sun.name = 'sun'; sun.position.set(-50, 70, -20); scene.add(sun, new THREE.HemisphereLight(0x9cb2d6, 0x64563e, 1.8)); updateCrowdLight(scene);
  const fx: any = new FxRenderer({ scene, camera, quality: 'high', fx: null, renderer: { domElement: { parentElement: box() } } } as any);
  if (!process.env.OLD && fx.flip) fx.flip.use(await flipPictures(THREE));
  let t = 0, sent = false, layers = 0, cost = 0, most = 0, draws = 0, n = 0;
  const run = (dt: number): void => { t += dt; const list = sent ? [] : Array.from({ length: N }, (_, i) => events.map((e: any) => ({ x: Math.cos(i * 2.4) * 5 * Math.sqrt(i), z: Math.sin(i * 2.4) * 4 * Math.sqrt(i), ...e }))).flat(); sent = true; fx.frame({ projectiles: [], fields: [], beams: [], events: list, numbers: [], dt, time: 5 + t }); };
  const draw = async (): Promise<Uint16Array> => { renderer.render(scene, camera); return renderer.readRenderTargetPixelsAsync(rt, 0, 0, W, H); };
  const parts = process.env.PARTS ? new Map<string, number>() : null, count = new Map<any, any>(), one = (m: any): any => { let c = count.get(m); if (!c) { c = m.clone(); c.positionNode = m.positionNode; c.fragmentNode = TSL.vec4(1 / 64, 1 / 64, 1 / 64, 1); c.blending = THREE.AdditiveBlending; count.set(m, c); } return c; };
  const objs: any[] = []; fx.group.traverse((o: any) => { if (o.material) objs.push(o); });
  for (const at of [0.05, 0.1, 0.2, 0.35, 0.55, 0.8, 1.1, 1.5, 1.9].map((v) => (v * LIFE) / 2)) {
    while (t < at) run(1 / 60);
    const tally = async (): Promise<number> => { const px = await draw(), stride = px.length === W * H * 4 ? W * 4 : Math.ceil((W * 8) / 256) * 128; let sum = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) sum += THREE.DataUtils.fromHalfFloat(px[y * stride + x * 4]) * 64; return sum / (W * H); };
    if (!parts) await draw(); let best = Infinity; if (!parts) for (let i = 0; i < 3; i++) { const c = cpu(); await draw(); best = Math.min(best, cpu() - c); }
    fx.group.visible = false; if (!parts) await draw(); let bare = Infinity; if (!parts) for (let i = 0; i < 3; i++) { const c = cpu(); await draw(); bare = Math.min(bare, cpu() - c); } fx.group.visible = true;
    const was = objs.map((o) => o.material); objs.forEach((o) => { o.material = one(o.material); });
    const sum = await tally(); layers += sum; most = Math.max(most, sum); cost += best - bare;
    if (parts) { const on = objs.filter((o) => o.visible); for (const o of on) { on.forEach((q) => { q.visible = q === o; }); const k = o.name || o.type; parts.set(k, (parts.get(k) ?? 0) + await tally() / 9); } on.forEach((q) => { q.visible = true; }); }
    objs.forEach((o, i) => { o.material = was[i]; }); n++; draws = Math.max(draws, objs.filter((o) => o.visible && (o.geometry.instanceCount ?? 1) > 0).length);
  }
  if (parts) console.log([...parts].filter((v) => v[1] > 0.004).sort((x, y) => y[1] - x[1]).map(([k, v]) => `    ${k} ${v.toFixed(3)}`).join('\n'));
  console.log(`zoom ${D}: ${(layers / n).toFixed(2)} layers on average, ${most.toFixed(2)} at most; ${(cost / n).toFixed(1)} cpu ms; ${draws} draw calls`);
}
process.exit(0);
