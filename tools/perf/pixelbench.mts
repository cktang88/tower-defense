// What a pixel costs: the real engine (createEngine: scene pass, post, shadows) drawing the real battlefield in plain Node.
//   node --import tsx tools/perf/pixelbench.mts [zooms=62,120,200] [out.png]     W=320 H=180  LR_BIOME=barrows|frost|inferno  LR_SEED=3
//   a view can also be zoom/pitch/yaw/x/z, such as 10/0.06/0.8/0/-20     SHADOWS=1  is the picture the same with every shadow drawn?
//   Q=high|ultra|low   Q_URL='terrain=full&...'  the page's own switches     WAVE=6  a battle on the board (slow to set up)   SPLIT=1  cost of single parts   DRAWS=1  triangles per part   MASK=1  the scene pass's targets
// SwiftShader runs the shaders on the processor, so "cpu ms" (this process, all threads, unaffected by other programs) ranks
// pixel shaders and passes against each other. It says nothing about milliseconds on a real card.
import { installGlobals, fakeCanvas } from '../lightrender/env.mts';
import { PNG } from 'pngjs';
import fs from 'node:fs';
const W = Number(process.env.W ?? 320), H = Number(process.env.H ?? 180);
installGlobals();
const g = globalThis as any;
{
  const ctx2d = new Proxy({}, { get: (o: any, k) => (k in o ? o[k] : () => ({ width: 0 })), set: (o: any, k, v) => { o[k] = v; return true; } });
  const mk = () => ({ ...fakeCanvas(W, H), style: {}, getContext: (k: string) => (k === '2d' ? ctx2d : null), appendChild() {}, remove() {}, setAttribute() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: W, height: H }) });
  g.document.createElement = mk; g.document.createElementNS = mk; g.document.body = mk(); g.getComputedStyle = () => ({ position: 'relative' });
  g.location = { search: `?${process.env.Q_URL ?? ''}`, href: 'http://localhost/' };
  g.innerWidth = W; g.innerHeight = H; g.devicePixelRatio = 1;
}
const views = (process.argv[2] ?? '62,120,200').split(',').map((v) => v.split('/').map(Number)), zooms = views.map((v) => v[0]), out = process.argv[3];
const biome = process.env.LR_BIOME ?? 'barrows', WAVE = Number(process.env.WAVE ?? 0);
const THREE = await import('three/webgpu');
const { createEngine } = await import('../../src/render/engine.ts');
const { heightAt, FORTRESS } = await import('../../src/sim/map.ts');
const { buildFortress, TowerRenderer } = await import('../../src/render/structures/index.ts');
await (await import('../structures-scenes/node-assets.mts')).useNodeAssets(THREE);
const engine = await createEngine(g.document.body, process.env.Q ?? 'high');
const { renderer, scene, camera } = engine as any;
process.env.LR_BIOME = biome;
const say = (s: string) => console.error(`[${(performance.now() / 1000).toFixed(0)} s] ${s}`);
say('engine');
const base = await ((await import('../lightrender/examples/environment.mts')).default as any)(THREE, engine);
const { env, map } = base;
scene.add(buildFortress(engine, FORTRESS.x, FORTRESS.h, FORTRESS.z).group);
engine.setWorld(map, biome as any);
let extra = () => {};
say('battlefield');
if (WAVE) {
  const { lateGame } = await import('./stage.mts');
  const { HordeRenderer } = await import('../../src/render/horde/index.ts');
  const { FxRenderer } = await import('../../src/render/fx/index.ts');
  const { ElementFx } = await import('../../src/render/elements/index.ts');
  const { loadHordeAssetsNode } = await import('../horde/assets-node.mts');
  const { w } = lateGame(WAVE, { alive: Number(process.env.ALIVE ?? 1500), seed: Number(process.env.LR_SEED ?? 3) });
  const horde = new HordeRenderer(engine, { assets: false }), a = await loadHordeAssetsNode(); horde.useAssets(a.models, a.anim); horde.setBiome(biome as any);
  const towers = new TowerRenderer(engine), fx = new FxRenderer(engine), elements = new ElementFx(engine);
  elements.attach(horde); elements.setWorld(map); fx.groundAt = (x, z) => heightAt(map, x, z);
  let t = 10;
  for (let i = 0; i < 40; i++) {
    const dt = 1 / 40; t += dt; w.tick(dt); const { events, numbers } = w.drain();
    elements.beginFrame(dt, t); horde.update(w, dt, t); towers.sync(w.towers, dt, t);
    fx.frame({ projectiles: w.projectiles, fields: w.fields, beams: w.beams, events, numbers, dt, time: t, alive: w.aliveCount, bosses: [], towers: w.towers } as any);
    elements.update(w, WAVE, dt, events);
  }
  extra = () => { t += 1e-4; horde.update(w, 1e-4, t); };
}
say('foes, towers, effects');
for (const v of (engine as any).fx?.post?.waveData ?? []) v.w = 0; // the game's first update does this
const rt = new THREE.RenderTarget(W, H, { type: THREE.UnsignedByteType });
renderer.setRenderTarget(rt);
const cpu = () => { const c = process.cpuUsage(); return (c.user + c.system) / 1000; };
const finish = () => renderer.readRenderTargetPixelsAsync(rt, 0, 0, W, H) as Promise<Uint8Array>;
async function cost(n = 2): Promise<number> { // lowest of n: garbage collection and late compiles only ever add
  let best = Infinity;
  for (let i = 0; i < n; i++) { const c = cpu(); engine.render(); await finish(); best = Math.min(best, cpu() - c); }
  return best;
}
const png = out ? new PNG({ width: W * zooms.length, height: H }) : null;
const at = (process.env.LR_TARGET ?? '0,5').split(',').map(Number);
for (let z = 0; z < zooms.length; z++) {
  const [d, p = 0.98, yaw = 0, tx = at[0], tz = at[1]] = views[z], ty = Math.max(0, heightAt(map, tx, tz));
  camera.position.set(tx + Math.sin(yaw) * Math.cos(p) * d, ty + 1.6 + Math.sin(p) * d, tz + Math.cos(yaw) * Math.cos(p) * d); camera.lookAt(tx, ty + 1.6, tz); camera.updateMatrixWorld();
  for (let k = 0; k < 130; k++) env.setShadowFocus(tx, tz, 60 + (k & 1)); // past the first views, which draw every shadow once
  env.update(0.016, 4); env.setShadowFocus(tx, tz, Math.min(110, Math.max(60, d * 0.9))); extra();
  for (let i = 0; i < 2; i++) { engine.render(); await finish(); await new Promise((r) => setTimeout(r, 30)); }
  const all = await cost();
  let line = `${biome} zoom ${d}: ${all.toFixed(0)} cpu ms (${(all / (W * H / 1e6)).toFixed(0)} per Mpx)`;
  if (process.env.SPLIT) {
    const sun = scene.getObjectByName('sun');
    sun.shadow.autoUpdate = false; const noMap = await cost(); line += `\n    redrawing shadows ${(all - noMap).toFixed(0)}`;
    const names: Record<string, (o: any) => boolean> = { terrain: (o) => /^terrain/.test(o.name), sky: (o) => o.name === 'sky' };
    for (const [k, f] of Object.entries(names)) { const hid: any[] = []; scene.traverse((o: any) => { if (f(o) && o.visible) { o.visible = false; hid.push(o); } }); await cost(1); line += `\n    ${k} ${(noMap - await cost()).toFixed(0)}`; hid.forEach((o) => { o.visible = true; }); }
    const kids = scene.children.filter((o: any) => o.visible && !o.isLight && o.name !== 'light-rig'); kids.forEach((o: any) => { o.visible = false; }); await cost(1);
    const empty = await cost(); line += `\n    everything drawn ${(noMap - empty).toFixed(0)}\n    post and an empty scene ${empty.toFixed(0)}`; kids.forEach((o: any) => { o.visible = true; });
    sun.shadow.autoUpdate = true;
  }
  if (process.env.SHADOWS) {
    const heavy: any[] = []; for (const n of ['fortress', 'bridges']) scene.getObjectByName(n)?.traverse((o: any) => { if (o.userData.casts) heavy.push(o); });
    const was = heavy.map((o) => o.castShadow), a = (await (engine.render(), finish())).slice(); heavy.forEach((o) => { o.castShadow = true; });
    const b = await (engine.render(), finish()); heavy.forEach((o, i) => { o.castShadow = was[i]; });
    let n = 0, most = 0; for (let i = 0; i < a.length; i++) { const e = Math.abs(a[i] - b[i]); if (e > 2) n++; most = Math.max(most, e); }
    line += `\n    ${was.filter((v) => !v).length} of ${heavy.length} heavy things cast no shadow; with every shadow ${n} colour values differ, at most by ${most}`;
  }
  console.log(line);
  if (png) {
    engine.render(); const px = await finish(), stride = px.length === W * H * 4 ? W * 4 : Math.ceil(W * 4 / 256) * 256;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = y * stride + x * 4, q = (y * W * zooms.length + z * W + x) * 4; for (let k = 0; k < 3; k++) png.data[q + k] = px[o + k]; png.data[q + 3] = 255; }
  }
}
if (process.env.MASK) { // what the scene pass left behind, averaged over the middle row
  const t = (engine as any).post.scenePass.renderTarget;
  for (let k = 0; k < t.textures.length; k++) { const a: any = await renderer.readRenderTargetPixelsAsync(t, 0, H >> 1, W, 1, k); const m = [0, 0, 0, 0]; for (let i = 0; i < W * 4; i++) m[i & 3] += a[i] / W; console.log('attachment', k, t.textures[k].name, a.constructor.name, a.length, m.map((v) => v.toFixed(3)).join(' ')); }
}
if (process.env.DRAWS) { // every draw of one frame
  const by = new Map<string, [number, number]>(), f = renderer.backend, d = f.draw;
  f.draw = function (ro: any, info: any) { const o = ro.object, g = o.geometry, n = (g?.index?.count ?? g?.attributes.position?.count ?? 0) / 3 * (o.count ?? (g?.isInstancedBufferGeometry ? g.instanceCount : 1)), k = `${ro.camera?.isOrthographicCamera ? 'shadow' : 'scene '} ${o.name || o.parent?.name || o.material?.name || o.type}`, b = by.get(k) ?? [0, 0]; b[0]++; b[1] += Number.isFinite(n) ? n : 0; by.set(k, b); return d.call(this, ro, info); };
  engine.render(); f.draw = d; let all = 0; for (const v of by.values()) all += v[1];
  console.log(`${[...by.values()].reduce((a, v) => a + v[0], 0)} draws, ${(all / 1e6).toFixed(2)}M triangles`);
  for (const [k, v] of [...by].sort((x, y) => y[1][1] - x[1][1]).slice(0, 40)) console.log(`  ${String(v[0]).padStart(4)} ${(v[1] / 1000).toFixed(0).padStart(6)}k ${k}`);
}
if (process.env.LIGHTS) { const l: string[] = []; scene.traverse((o: any) => { if (o.isLight) l.push(o.type); }); console.log('lights', l.join(' ')); }
if (png) fs.writeFileSync(out!, PNG.sync.write(png));
process.exit(0);
