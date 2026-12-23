// What a pixel costs: the real engine (createEngine: scene pass, post, shadows) drawing the real battlefield in plain Node.
//   node --import tsx tools/perf/pixelbench.mts [zooms=62,120,200] [out.png]     W=320 H=180  LR_BIOME=barrows|frost|inferno  LR_SEED=3
//   a view can also be zoom/pitch/yaw/x/z, such as 10/0.06/0.8/0/-20     FULL=1  also without the simpler shapes (out-full.png)     SHADOWS=1  is the picture the same with every shadow drawn?
//   SICK=60 with WAVE: ground effects in the thick of it, the view goes there
//   Q=high|ultra|low   Q_URL='terrain=full&...'  the page's own switches     WAVE=6  a battle on the board (slow to set up)   SPLIT=1  cost of single parts   DRAWS=1  triangles per part (DRAWS=8: the largest 8)   MASK=1  the scene pass's targets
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
Object.defineProperty(renderer.domElement, 'height', { get: () => 1102, set() {} }); // shapes are chosen as in a window of this height
process.env.LR_BIOME = biome;
const say = (s: string) => console.error(`[${(performance.now() / 1000).toFixed(0)} s] ${s}`);
say('engine');
const base = await ((await import('../lightrender/examples/environment.mts')).default as any)(THREE, engine);
const { env, map } = base;
const fortress = buildFortress(engine, FORTRESS.x, FORTRESS.h, FORTRESS.z); scene.add(fortress.group);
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
  // SICK=60: that many fields of every kind where the crowd is thickest, and every foe in them burning, frozen, poisoned ...
  const SICK = Number(process.env.SICK ?? 0), KIND = [['burn', 'fire', 'eBurn', 2.4], ['venom', 'poison', 'ePoison', 4], ['static', 'lightning', 'eShock', 2], ['ice', 'frost', 'eChill', 4], ['singularity', 'gravity', 'eGrav', 2]] as const;
  const W2 = w as any, spots: { x: number; z: number; k: number }[] = [];
  if (SICK) {
    await (await import('../fxbake/pictures.mts')).lightFires(THREE); if ((fx as any).flip) (fx as any).flip.ready = true;
    const live = [...Array(w.eCount).keys()].filter((i) => w.eAlive[i]), near = (i: number) => live.reduce((n, o) => n + +(Math.hypot(W2.eX[o] - W2.eX[i], W2.eZ[o] - W2.eZ[i]) < 18), 0);
    const mid = live.filter((_, i) => i % 23 === 0).sort((a, b) => near(b) - near(a))[0], x0 = W2.eX[mid], z0 = W2.eZ[mid]; process.env.LR_TARGET ??= `${x0},${z0}`;
    for (const i of live.sort((a, b) => Math.hypot(W2.eX[a] - x0, W2.eZ[a] - z0) - Math.hypot(W2.eX[b] - x0, W2.eZ[b] - z0))) { if (spots.length >= SICK) break; if (spots.every((s) => Math.hypot(s.x - W2.eX[i], s.z - W2.eZ[i]) > 3.2)) { W2.addField(KIND[spots.length % 5][0], KIND[spots.length % 5][1], W2.eX[i], W2.eY[i], W2.eZ[i], 2.8, 30, -1); spots.push({ x: W2.eX[i], z: W2.eZ[i], k: spots.length % 5 }); } }
    { const d = views[0][0], p = views[0][1] ?? 0.98, y = Math.max(0, heightAt(map, x0, z0)); camera.position.set(x0, y + 1.6 + Math.sin(p) * d, z0 + Math.cos(p) * d); camera.lookAt(x0, y + 1.6, z0); camera.updateMatrixWorld(); } // the horde is counted where it is seen: signs and stones step back in a thick pack
    say(`${spots.length} fields round ${x0.toFixed(0)},${z0.toFixed(0)}, ${near(mid)} foes within 18 m`);
  }
  const sicken = () => { if (SICK) for (let i = 0; i < w.eCount; i++) if (w.eAlive[i]) for (const s of spots) if (Math.hypot(W2.eX[i] - s.x, W2.eZ[i] - s.z) < 3) { W2[KIND[s.k][2]][i] = KIND[s.k][3]; if (s.k === 1) W2.ePoisonT[i] = 3; break; } };
  let t = 10;
  for (let i = 0; i < 40; i++) {
    const dt = 1 / 40; t += dt; w.tick(dt); sicken(); const { events, numbers } = w.drain();
    elements.beginFrame(dt, t); horde.update(w, dt, t); towers.sync(w.towers, dt, t);
    fx.frame({ projectiles: w.projectiles, fields: w.fields, beams: w.beams, events, numbers, dt, time: t, alive: w.aliveCount, bosses: [], towers: w.towers } as any);
    elements.update(w, WAVE, dt, events);
  }
  extra = () => { for (let i = 0; i < 2; i++) { t += 1e-4; horde.update(w, 1e-4, t); } };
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
const full = out && process.env.FULL ? new PNG({ width: W * zooms.length, height: H }) : null;
const keep = (to: PNG, z: number, px: Uint8Array): void => {
  const stride = px.length === W * H * 4 ? W * 4 : Math.ceil(W * 4 / 256) * 256;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = y * stride + x * 4, q = (y * W * zooms.length + z * W + x) * 4; for (let k = 0; k < 3; k++) to.data[q + k] = px[o + k]; to.data[q + 3] = 255; }
};
const png = out ? new PNG({ width: W * zooms.length, height: H }) : null;
const at = (process.env.LR_TARGET ?? '0,5').split(',').map(Number);
for (let z = 0; z < zooms.length; z++) {
  const [d, p = 0.98, yaw = 0, tx = at[0], tz = at[1]] = views[z], ty = Math.max(0, heightAt(map, tx, tz));
  camera.position.set(tx + Math.sin(yaw) * Math.cos(p) * d, ty + 1.6 + Math.sin(p) * d, tz + Math.cos(yaw) * Math.cos(p) * d); camera.lookAt(tx, ty + 1.6, tz); camera.updateMatrixWorld();
  fortress.update(0, 4, 1);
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
    const P = (engine as any).post; // contact shading over bare ground: in the full view it drowns in the noise of everything else
    if (P?.setAO) {
      const hid: any[] = []; scene.traverse((o: any) => { if ((o.isMesh || o.isSprite || o.isPoints) && o.visible && !/^terrain/.test(o.name)) { o.visible = false; hid.push(o); } });
      const on: number[] = [], off: number[] = []; for (let k = 0; k < 5; k++) for (const ao of [true, false]) { P.setAO(ao); await cost(1); (ao ? on : off).push(await cost(2)); }
      const mid = (v: number[]): number => v.sort((a, b) => a - b)[v.length >> 1]; P.setAO(true); hid.forEach((o) => { o.visible = true; });
      line += `\n    bare ground ${mid(on).toFixed(0)}, of it contact shading ${(mid(on) - mid(off)).toFixed(0)} (five times on ${on.map((v) => v.toFixed(0)).join(' ')}, off ${off.map((v) => v.toFixed(0)).join(' ')})`;
    }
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
  const triangles = (list: number): string => {
    const by = new Map<string, [number, number]>(), f = renderer.backend, d = f.draw;
    f.draw = function (ro: any, info: any) { const o = ro.object, g = o.geometry, n = (g?.index?.count ?? g?.attributes.position?.count ?? 0) / 3 * (o.count ?? (g?.isInstancedBufferGeometry ? g.instanceCount : 1)), k = `${ro.camera?.isOrthographicCamera ? 'shadow' : 'scene '} ${o.name || o.parent?.name || o.material?.name || o.type}`, b = by.get(k) ?? [0, 0]; b[0]++; b[1] += Number.isFinite(n) ? n : 0; by.set(k, b); return d.call(this, ro, info); };
    engine.render(); f.draw = d; let all = 0; for (const v of by.values()) all += v[1];
    return `${[...by.values()].reduce((a, v) => a + v[0], 0)} draws, ${(all / 1e6).toFixed(2)}M triangles` + [...by].sort((x, y) => y[1][1] - x[1][1]).slice(0, list).map(([k, v]) => `\n  ${String(v[0]).padStart(4)} ${(v[1] / 1000).toFixed(0).padStart(6)}k ${k}`).join('');
  };
  if (process.env.DRAWS) console.log(triangles(Number(process.env.DRAWS) > 1 ? Number(process.env.DRAWS) : 40));
  if (process.env.FULL) { // the same view without the simpler shapes of render/far.ts
    const back: (() => void)[] = [];
    scene.traverse((o: any) => { if (!o.name.endsWith('-far')) return; const m = o.parent, was = [o.layers.mask, o.castShadow, m.layers.mask, m.castShadow]; o.layers.mask = 2; o.castShadow = false; m.layers.mask = 1; m.castShadow = was[1]; back.push(() => { o.layers.mask = was[0]; o.castShadow = was[1]; m.layers.mask = was[2]; m.castShadow = was[3]; }); });
    engine.render(); await finish(); const t = await cost();
    console.log(`    with every shape in full: ${t.toFixed(0)} cpu ms, ${triangles(0)}`); if (full) keep(full, z, (engine.render(), await finish())); for (const f of back) f();
  }
  if (png) keep(png, z, (engine.render(), await finish()));
}
if (process.env.MASK) { // what the scene pass left behind, averaged over the middle row
  const t = (engine as any).post.scenePass.renderTarget;
  for (let k = 0; k < t.textures.length; k++) { const a: any = await renderer.readRenderTargetPixelsAsync(t, 0, H >> 1, W, 1, k); const m = [0, 0, 0, 0]; for (let i = 0; i < W * 4; i++) m[i & 3] += a[i] / W; console.log('attachment', k, t.textures[k].name, a.constructor.name, a.length, m.map((v) => v.toFixed(3)).join(' ')); }
}
if (process.env.LIGHTS) { const l: string[] = []; scene.traverse((o: any) => { if (o.isLight) l.push(o.type); }); console.log('lights', l.join(' ')); }
if (png) fs.writeFileSync(out!, PNG.sync.write(png));
if (full) fs.writeFileSync(out!.replace('.png', '-full.png'), PNG.sync.write(full));
process.exit(0);
