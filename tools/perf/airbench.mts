// What the ground effects and what afflicts the monsters cost, on the scene of lightrender/examples/ground-air.mts (its env vars count here too).
//   LATE=60 for a late wave, SAY=1 for every draw by itself
//   KIND=venom PLAIN=1 LR_TARGET=0,0 DIST=62 AT=1.5 [W=960 H=540 CPU=0: only count] node --import tsx tools/perf/airbench.mts
// layers: how often each pixel of the screen is drawn on by effects; cpu ms: what their shaders cost on the software renderer over the
// same picture without them (ranks shaders, says nothing about milliseconds on a card); triangles and draws of the effects alone.
import { installGlobals, fakeCanvas } from '../lightrender/env.mts';
installGlobals();
const W = Number(process.env.W ?? 960), H = Number(process.env.H ?? 540);
const THREE: any = await import('three/webgpu'), TSL: any = await import('three/tsl');
const renderer = new THREE.WebGPURenderer({ canvas: fakeCanvas(W, H), antialias: false }); (await import('../../src/render/lamps.ts')).useLampField(renderer); await renderer.init();
const { scene, camera, frames, effects } = await (await import('../lightrender/examples/ground-air.mts')).default(THREE) as any;
const rt = new THREE.RenderTarget(W, H, { type: THREE.HalfFloatType }); renderer.setRenderTarget(rt);
const cpu = (): number => { const c = process.cpuUsage(); return (c.user + c.system) / 1000; }, draw = async () => { renderer.render(scene, camera); return renderer.readRenderTargetPixelsAsync(rt, 0, 0, W, H); };
const best = async (): Promise<number> => { if (process.env.CPU === '0') return 0; await draw(); let b = Infinity; for (let i = 0; i < 4; i++) { const c = cpu(); await draw(); b = Math.min(b, cpu() - c); } return b; };
for (const f of frames) {
  f.before(f.t);
  const objs: any[] = []; for (const g of effects()) g.traverse((o: any) => { if (o.material && o.visible && (o.geometry.instanceCount ?? 1) > 0) objs.push(o); });
  const on = await best(); objs.forEach((o) => o.layers.disableAll()); const off = await best(); objs.forEach((o) => o.layers.enable(0));
  const was = objs.map((o) => o.material); objs.forEach((o) => { const m = o.material; if (!m.transparent) return; const c = m.clone(); c.positionNode = m.positionNode; c.fragmentNode = TSL.vec4(1 / 64, 1 / 64, 1 / 64, 1); c.blending = THREE.AdditiveBlending; o.material = c; });
  const back = scene.background, rest: any[] = []; scene.background = new THREE.Color(0); scene.traverse((o: any) => { if (o.material && !objs.includes(o) && o.layers.mask) { const m = o.material; rest.push([o, m]); const b = m.clone(); b.positionNode = m.positionNode; b.vertexNode = m.vertexNode; b.fragmentNode = null; b.colorNode = null; b.colorWrite = false; o.material = b; } });
  const count = async (): Promise<number> => { const p = await draw(), st = p.length === W * H * 4 ? W * 4 : Math.ceil((W * 8) / 256) * 128; let n = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) n += THREE.DataUtils.fromHalfFloat(p[y * st + x * 4]) * 64; return n / (W * H); };
  const parts: string[] = []; if (process.env.SAY) for (const o of objs) { if (!o.material.transparent) continue; objs.forEach((q) => { if (q !== o) q.layers.disableAll(); }); parts.push(`${o.name || '?'} ${o.geometry.instanceCount}: ${(await count()).toFixed(3)}`); objs.forEach((q) => q.layers.enable(0)); }
  const sum = await count(); objs.forEach((o, i) => { o.material = was[i]; }); for (const [o, m] of rest) o.material = m; scene.background = back;
  const tris = objs.reduce((n, o) => n + ((o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3) * (Number.isFinite(o.geometry.instanceCount) ? o.geometry.instanceCount : 1), 0);
  console.log(`at ${f.t} s: ${sum.toFixed(3)} layers, ${(on - off).toFixed(0)} cpu ms of ${on.toFixed(0)}, ${Math.round(tris)} triangles in ${objs.length} draws`);
  if (parts.length) console.log(`  ${parts.join('  ')}`);
}
process.exit(0);
