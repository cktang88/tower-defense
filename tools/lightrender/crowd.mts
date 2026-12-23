// Can the foes be seen while everything shoots at them? 170 foes on the bridges under 18 towers through the real engine, in plain Node.
//   W=1280 H=720 LR_BIOME=frost node --import tsx tools/lightrender/crowd.mts <out-prefix> [zooms=62,110]   TOWERS=18  FOES=170  HP=30  SECONDS=3  CALM=1 (the foes against the bare ground only: 2 pictures a zoom, not 4)
// Prints how much of the crowd's own picture is left: the same foes drawn with and without the effects, each against the same
// picture without foes. 1 = as if nobody fired. Also how bright they are against what is behind them, and what share of every
// pixel they touch, faint ones included, stands clear of the ground.
//   TRAIL=2,5 [SPEED=3, 0 is pause] [ONLY='plate|bars']: does the steady pass (post/steady.ts) smear what moves by itself? The camera pans by 2 and 5 pixels a frame; the same
//   frame is then drawn with and without the pass. For every kind of thing: strength kept (1 = as drawn) and what is left around it that
//   is not there (0..255 beside its edge, less what plain land shows there).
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
const w: any = new World(map, 3), kinds = ['goblin', 'skeleton', 'goblin', 'orc', 'skeleton', 'goblin', 'shaman', 'skeleton', 'orc', 'imp', 'goblin', 'ogre', ...(process.env.TRAIL ? ['wraith', 'wraith'] : [])];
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
const { markInk, INK } = await import('../../src/render/post/ink.ts'); markInk(horde.group, INK.enemy); markInk(towers.group, INK.structure); // as main.ts does
Math.random = mulberry32(5); // the same sparks every time
const mid = map.paths[1] ?? map.paths[0], mk = heads[1] ?? heads[0]; let tx = mid.pts[mk * 2], tz = mid.pts[mk * 2 + 1] - 6;
if (process.env.LR_TARGET) [tx, tz] = process.env.LR_TARGET.split(',').map(Number);
const ty = Math.max(0, heightAt(map, tx, tz)), p = 0.98;
const look = (d: number) => { camera.position.set(tx, ty + Math.sin(p) * d, tz + Math.cos(p) * d); camera.lookAt(tx, ty, tz); camera.updateMatrixWorld(); env.update(0.016, 4); env.setShadowFocus(tx, tz, Math.min(110, Math.max(60, d * 0.9))); };
let t = 10, plate: any = null;
const step = (dt: number, sim = true) => {
  t += dt; if (sim) w.tick(dt); const { events, numbers } = w.drain();
  el.beginFrame(dt, t); horde.update(w, dt, t); towers.sync(w.towers, dt, t);
  fx.frame({ projectiles: w.projectiles, fields: w.fields, beams: w.beams, events, platesOf: () => [], ghost: plate, numbers: [], dt, time: t, alive: w.aliveCount, bosses: [], towers: w.towers } as any); el.update(w, 12, dt, events); void numbers;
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
if (process.env.TRAIL) {
  const { heightAt: H0 } = await import('../../src/sim/map.ts'), speed = Number(process.env.SPEED ?? 1);
  const named = (re: RegExp): any[] => { const o: any[] = []; scene.traverse((x: any) => { if (re.test(x.name) && !o.some((p) => { let q = x.parent; while (q) { if (q === p) return true; q = q.parent; } return false; })) o.push(x); }); return o; };
  const kinds: [string, any[]][] = [['shots', named(/^fx-proj$/)], ['sparks and glows', named(/^fx-(add|sprites|ribbons)$/)], ['smoke', named(/^fx-(alpha|flip)/)], ['ground effects', [...named(/^fx-(glowdecals|darkdecals|fields|area|walls)$/), el.group]], ['signs on foes', named(/^horde-(status|shield)/)], ['health bars', [horde.bars.mesh]], ['foes', foes], ['tower ghost', []], ['wraiths', named(/^horde-wraith/)], ['turned plate', named(/^fx-plate/)], ['towers', [towers.group]]];
  const free = [...Array(900).keys()].map((i) => { const a = i * 2.4, q = Math.sqrt(i); return [tx + Math.sin(a) * q, tz + Math.cos(a) * q]; }).find(([x, z]) => canBuild(map, x, z) && canBuild(map, x + 4, z) && w.towers.every((o: any) => Math.hypot(o.x - x, o.z - z) > 6)) ?? [tx, tz];
  if (process.env.ONLY) for (let i = kinds.length - 1; i >= 0; i--) if (!new RegExp(process.env.ONLY).test(kinds[i][0])) kinds.splice(i, 1);
  // everybody is hurt, so that everybody has a bar; the plate in the hand is turned in every single picture, as if T were hammered
  const turn = (i: number) => { const a = i * 2.4, px = free[0] + Math.sin(a) * 2, pz = free[1] + Math.cos(a) * 2; for (let k = 0; k < w.eCount; k++) w.eHp[k] = Math.min(w.eHp[k], w.eMaxHp[k] * 0.6); plate = { plates: [{ x: px, y: H0(map, px, pz) + 0.1, z: pz, dx: Math.sin(a), dz: Math.cos(a), tx: Math.cos(a), tz: -Math.sin(a), rise: 0, half: 2.4 }], x: free[0], y: H0(map, free[0], free[1]), z: free[1], element: 'gold' }; };
  for (const d of list) for (const px of process.env.TRAIL.split(',').map(Number)) {
    const m = px * 2 * d * Math.tan(19 * Math.PI / 180) / H; towers.showGhost(RECIPES[0], tx + 8, H0(map, tx + 8, tz + 14), tz + 14, true, 14); (kinds.find((k) => k[0] === 'tower ghost') ?? [])[1] = [towers.ghost.root, towers.ghostRing.mesh];
    const at = tx; engine.post.setSteady(true); let on: any;
    for (let i = 0; i < 7; i++) { tx = at + (i - 6) * m; look(d); turn(i); step(speed / 60); engine.time.value += speed / 60; towers.showGhost(RECIPES[0], at + 8 + i * m * 2, H0(map, at + 8, tz + 14), tz + 14, true, 14); engine.render(); await renderer.backend.device?.queue.onSubmittedWorkDone(); }
    const one = async () => { engine.render(); const px2: any = await renderer.readRenderTargetPixelsAsync(rt, 0, 0, W, H), row = px2.length === W * H * 4 ? W * 4 : Math.ceil(W * 4 / 256) * 256, o = new Uint8Array(W * H * 4); for (let y = 0; y < H; y++) o.set(px2.subarray(y * row, y * row + W * 4), y * W * 4); return o; };
    // the last of the seven once more, one step on, and kept
    tx = at + m; look(d); turn(7); step(speed / 60); engine.time.value += speed / 60; on = await one(); engine.post.setSteady(false); const off = await one(); save(on, `z${d}-${px}-on`); save(off, `z${d}-${px}-off`);
    const lum = (o: any, i: number) => 0.3 * o[i] + 0.59 * o[i + 1] + 0.11 * o[i + 2], any = new Uint8Array(W * H), sig: Float32Array[] = [];
    for (const [, l] of kinds) { show(l, false); const without = await one(); show(l, true); const e = new Float32Array(W * H); for (let i = 0; i < W * H; i++) { e[i] = lum(off, i * 4) - lum(without, i * 4); if (Math.abs(e[i]) > 6) any[i] = 1; } sig.push(e); }
    const near = (e: Float32Array, i: number, r: number, t: number) => { for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (Math.abs(e[i + y * W + x] ?? 0) > t) return true; return false; };
    let land = 0, ln = 0; for (let i = 0; i < W * H; i += 7) if (!any[i]) { land += Math.abs(lum(on, i * 4) - lum(off, i * 4)); ln++; }
    console.log(`zoom ${d}, ${px} px a frame, speed ${speed}: land differs by ${(land / ln).toFixed(2)}`);
    kinds.forEach(([name], k) => { const e = sig[k]; let se = 0, ee = 0, n = 0, tr = 0, tn = 0, worst = 0;
      for (let i = 0; i < W * H; i++) { const df = lum(on, i * 4) - lum(off, i * 4); if (Math.abs(e[i]) > 12) { se += (e[i] + df) * e[i]; ee += e[i] * e[i]; n++; } else if (!any[i] && near(e, i, 5, 25)) { const s = Math.sign(1); tr += Math.abs(df) * s; tn++; worst = Math.max(worst, Math.abs(df)); } }
      console.log(`  ${name.padEnd(18)} ${String(n).padStart(6)} px  kept ${n ? (se / ee).toFixed(2) : '-'}  beside it ${tn ? (tr / tn - land / ln).toFixed(2) : '-'} worst ${worst.toFixed(0)}`); });
    tx = at; engine.post.setSteady(true);
  }
  process.exit(0);
}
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
