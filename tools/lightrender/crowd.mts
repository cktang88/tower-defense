// Can the foes be seen while everything shoots at them? 170 foes on the bridges under 18 towers through the real engine, in plain Node.
//   W=1280 H=720 LR_BIOME=frost node --import tsx tools/lightrender/crowd.mts <out-prefix> [zooms=62,110]   TOWERS=18  FOES=170  HP=30  SECONDS=3  CALM=1 (the foes against the bare ground only: 2 pictures a zoom, not 4)
// Prints how much of the crowd's own picture is left: the same foes drawn with and without the effects, each against the same
// picture without foes. 1 = as if nobody fired. Also how bright they are against what is behind them, and what share of every
// pixel they touch, faint ones included, stands clear of the ground.
import { installGlobals, fakeCanvas } from './env.mts';
import { PNG } from 'pngjs';
import fs from 'node:fs';
import { mulberry32 } from '../../src/sim/rng.ts';
const W = Number(process.env.W ?? 1280), H = Number(process.env.H ?? 720), [out, zooms = '62,110'] = process.argv.slice(2);
installGlobals(); const g = globalThis as any;
{
  const ctx2d = new Proxy({}, { get: (o: any, k) => (k in o ? o[k] : () => ({ width: 0 })), set: (o: any, k, v) => { o[k] = v; return true; } });
  const mk = () => ({ ...fakeCanvas(W, H), style: {}, getContext: (k: string) => (k === '2d' ? ctx2d : null), appendChild() {}, remove() {}, setAttribute() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: W, height: H }) });
  g.document.createElement = mk; g.document.createElementNS = mk; g.document.body = mk(); g.getComputedStyle = () => ({ position: 'relative' });
  g.location = { search: '', href: 'http://localhost/' }; g.innerWidth = W; g.innerHeight = H; g.devicePixelRatio = 1;
}
const TOWERS = Number(process.env.TOWERS ?? 18), FOES = Number(process.env.FOES ?? 170);
const biome = (process.env.LR_BIOME ??= 'frost') as 'frost'; process.env.LR_SEED ??= '3';
const THREE = await import('three/webgpu'), { createEngine } = await import('../../src/render/engine.ts'), { heightAt, FORTRESS } = await import('../../src/sim/map.ts');
const { buildFortress, TowerRenderer } = await import('../../src/render/structures/index.ts'); await (await import('../structures-scenes/node-assets.mts')).useNodeAssets(THREE);
const engine: any = await createEngine(g.document.body, 'high'), { renderer, scene, camera } = engine;
const { env, map } = await ((await import('./examples/environment.mts')).default as any)(THREE, engine);
scene.add(buildFortress(engine, FORTRESS.x, FORTRESS.h, FORTRESS.z).group); engine.setWorld(map, biome);
const { RECIPES } = await import('../perf/stage.mts'), { World } = await import('../../src/sim/world.ts'), { ENEMY_TYPES } = await import('../../src/sim/enemies.ts'), { canBuild } = await import('../../src/sim/map.ts'), { HordeRenderer } = await import('../../src/render/horde/index.ts'), { FxRenderer } = await import('../../src/render/fx/index.ts');
const { ElementFx } = await import('../../src/render/elements/index.ts'), { loadHordeAssetsNode } = await import('../horde/assets-node.mts');
// towers where the roads leave the bridges, the horde on the bridges
const w: any = new World(map, 3), kinds = ['goblin', 'skeleton', 'goblin', 'orc', 'skeleton', 'goblin', 'shaman', 'skeleton', 'orc', 'imp', 'goblin', 'ogre'];
w.diff.hp = Number(process.env.HP ?? 30); w.lives = w.maxLives = 1e9; let placed = 0;
const heads = map.paths.map((q: any) => { let k = 0; for (let i = 0; i < q.pts.length / 2; i++) if (Math.abs(q.pts[i * 2 + 1] - map.chasmZ(q.pts[i * 2])) < Math.abs(q.pts[k * 2 + 1] - map.chasmZ(q.pts[k * 2]))) k = i; return k; });
map.paths.forEach((q: any, n: number) => { for (const off of [7, -7, 10, -10]) for (let k = heads[n] + 14; k < heads[n] + 40 && placed < (n + 1) * TOWERS / 3; k += 6) {
  const x = q.pts[k * 2] + off, z = q.pts[k * 2 + 1] + off * 0.3; if (!canBuild(map, x, z) || w.towers.some((o: any) => Math.hypot(o.x - x, o.z - z) < 5)) continue;
  const o = w.placeTower(RECIPES[placed % RECIPES.length], x, z); if (o) { o.level = 8; placed++; }
} });
w.recompileAll();
map.paths.forEach((q: any, n: number) => { for (let i = 0; i < FOES / 3; i++) w.spawn(ENEMY_TYPES.findIndex((e: any) => e.kind === kinds[(i * 5 + n) % kinds.length]), n, 0, w.diff.hp, q.cum[heads[n]] - 26 + 32 * ((i * 0.618034) % 1)); });
const horde: any = new HordeRenderer(engine, { assets: false }), a = await loadHordeAssetsNode(); horde.useAssets(a.models, a.anim); horde.setBiome(biome);
const towers: any = new TowerRenderer(engine), fx: any = new FxRenderer(engine), el: any = new ElementFx(engine); el.attach(horde); el.setWorld(map); fx.groundAt = (x: number, z: number) => heightAt(map, x, z);
Math.random = mulberry32(5); // the same sparks every time
const mid = map.paths[1] ?? map.paths[0], mk = heads[1] ?? heads[0]; let tx = mid.pts[mk * 2], tz = mid.pts[mk * 2 + 1] - 6;
if (process.env.LR_TARGET) [tx, tz] = process.env.LR_TARGET.split(',').map(Number);
const ty = Math.max(0, heightAt(map, tx, tz)), p = 0.98;
const look = (d: number) => { camera.position.set(tx, ty + Math.sin(p) * d, tz + Math.cos(p) * d); camera.lookAt(tx, ty, tz); camera.updateMatrixWorld(); env.update(0.016, 4); env.setShadowFocus(tx, tz, Math.min(110, Math.max(60, d * 0.9))); };
let t = 10;
const step = (dt: number, sim = true) => {
  t += dt; if (sim) w.tick(dt); const { events, numbers } = w.drain();
  el.beginFrame(dt, t); horde.update(w, dt, t); towers.sync(w.towers, dt, t);
  fx.frame({ projectiles: w.projectiles, fields: w.fields, beams: w.beams, events, numbers: [], dt, time: t, alive: w.aliveCount, bosses: [], towers: w.towers } as any); el.update(w, 12, dt, events); void numbers;
};
const list = zooms.split(',').map(Number); look(list[0]);
for (let i = 0; i < Number(process.env.SECONDS ?? 3) * 40; i++) step(1 / 40);
console.log(`${w.aliveCount} foes, looking at ${tx.toFixed(0)},${tz.toFixed(0)}; ${w.towers.length} towers`);
for (const v of engine.fx?.post?.waveData ?? []) v.w = 0;
const rt = new THREE.RenderTarget(W, H, { type: THREE.UnsignedByteType }); renderer.setRenderTarget(rt);
const shot = async () => {
  let px: any; for (let i = 0; i < 2; i++) { engine.render(); px = await renderer.readRenderTargetPixelsAsync(rt, 0, 0, W, H); await new Promise((r) => setTimeout(r, 20)); }
  const row = px.length === W * H * 4 ? W * 4 : Math.ceil(W * 4 / 256) * 256, o = new Uint8Array(W * H * 4); for (let y = 0; y < H; y++) o.set(px.subarray(y * row, y * row + W * 4), y * W * 4); return o;
};
const save = (q: Uint8Array, name: string) => { const im = new PNG({ width: W, height: H }); im.data.set(q); for (let i = 3; i < im.data.length; i += 4) im.data[i] = 255; fs.writeFileSync(`${out}-${name}.png`, PNG.sync.write(im)); };
const lin = (c: number) => (c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4, L = (o: Uint8Array, i: number) => 0.2126 * lin(o[i]) + 0.7152 * lin(o[i + 1]) + 0.0722 * lin(o[i + 2]);
const foes: any[] = []; horde.group.traverse((o: any) => { if (o.isMesh && /^horde-(?!status|bars|shield|dust)/.test(o.name)) foes.push(o); });
const signs: any[] = []; for (const o of [fx.group, el.group, ...horde.group.children.filter((c: any) => /status|sfx/i.test(c.name))]) if (o) signs.push(o);
const show = (list: any[], on: boolean) => list.forEach((o) => { if (on) { o.visible = o.userData.was; } else { o.userData.was = o.visible; o.visible = false; } });
for (const d of list) {
  look(d); step(1e-4, false);
  let full: any, noFoes: any; if (!process.env.CALM) { full = await shot(); save(full, `z${d}`); show(foes, false); noFoes = await shot(); show(foes, true); }
  show(signs, false); const calm = await shot(); save(calm, `z${d}-calm`); show(foes, false); const bare = await shot(); show(foes, true); show(signs, true); full ??= calm; noFoes ??= bare;
  let body = 0, left = 0, hid = 0, cr = 0, cr0 = 0, any = 0, clear = 0;
  const dif = (a: Uint8Array, b: Uint8Array, i: number) => Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]), C = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  for (let i = 0; i < W * H * 4; i += 4) { const own = dif(calm, bare, i); if (own > 9) { any++; if (C(L(calm, i), L(bare, i)) >= 1.6) clear++; } if (own < 45) continue; body++; if (dif(full, calm, i) > 90) hid++; left += Math.min(1, dif(full, noFoes, i) / own); cr += C(L(full, i), L(noFoes, i)); cr0 += C(L(calm, i), L(bare, i)); }
  console.log(`zoom ${d}: foes cover ${(body / W / H * 100).toFixed(2)}% of the picture, ${(left / body * 100).toFixed(0)}% of them left under the effects, ${(hid / body * 100).toFixed(0)}% painted over; contrast ${(cr / body).toFixed(2)} (calm ${(cr0 / body).toFixed(2)}); ${(clear / any * 100).toFixed(0)}% of all they touch stands 1.6:1 off the ground when calm`);
}
process.exit(0);
