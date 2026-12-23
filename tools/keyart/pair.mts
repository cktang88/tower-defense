// Two of the battle paintings (battles.py: shelf, winter) set up again in the game: the real engine, map, models, effects and post,
// seen through the painting's own lens. The yardstick for how close the game comes to them.
//   node --import tsx tools/keyart/pair.mts <out-prefix> [shelf|winter|day] [views=own,62,120]     W=960 H=540  Q=high  MOOD=0 for the plain light
// Writes <out>-<scene>-<view>.png. The place is the stretch of the middle road before the Foundry on The Three Roads: the painted valley
// has other hills. A view is `own`, a zoom, or zoom/tilt/turn/x/z.
import { installGlobals, fakeCanvas } from '../lightrender/env.mts';
import { PNG } from 'pngjs';
import fs from 'node:fs';
const [out = 'pair', what = 'shelf', views = 'own,62,120'] = process.argv.slice(2), W = Number(process.env.W ?? 960), H = Number(process.env.H ?? 540);
installGlobals();
const say = (s: string): void => console.error(`[${(performance.now() / 1000).toFixed(0)} s] ${s}`), g = globalThis as any;
{
  const ctx2d = new Proxy({}, { get: (o: any, k) => (k in o ? o[k] : () => ({ width: 0 })), set: (o: any, k, v) => { o[k] = v; return true; } });
  const mk = () => ({ ...fakeCanvas(W, H), style: {}, getContext: (k: string) => (k === '2d' ? ctx2d : null), appendChild() {}, remove() {}, setAttribute() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: W, height: H }) });
  g.document.createElement = mk; g.document.createElementNS = mk; g.document.body = mk(); g.getComputedStyle = () => ({ position: 'relative' });
  g.location = { search: '?' + [process.env.MOOD && 'mood=' + process.env.MOOD, process.env.Q && 'quality=' + process.env.Q].filter(Boolean).join('&'), href: 'http://localhost/' }; g.innerWidth = W; g.innerHeight = H; g.devicePixelRatio = 1;
}
let rs = 7; Math.random = () => ((rs = (rs * 16807) % 2147483647) / 2147483647);
const winter = what === 'winter', biome = (process.env.LR_BIOME ??= winter ? 'frost' : 'barrows'); process.env.LR_SEED ??= '7'; process.env.LR_LAYOUT ??= '0';
const THREE: any = await import('three/webgpu');
const { createEngine } = await import('../../src/render/engine.ts');
const { heightAt, FORTRESS } = await import('../../src/sim/map.ts');
const { World } = await import('../../src/sim/world.ts');
const { ENEMY_TYPES } = await import('../../src/sim/enemies.ts');
const { buildFortress, TowerRenderer } = await import('../../src/render/structures/index.ts');
await (await import('../structures-scenes/node-assets.mts')).useNodeAssets(THREE);
const engine: any = await createEngine(g.document.body, (process.env.Q ?? 'high') as any), { renderer, scene, camera } = engine;
Object.defineProperty(renderer.domElement, 'height', { get: () => 1080, set() {} });
const { env, map } = await ((await import('../lightrender/examples/environment.mts')).default as any)(THREE, engine); say('land');
const fortress = buildFortress(engine, FORTRESS.x, FORTRESS.h, FORTRESS.z); scene.add(fortress.group); engine.setWorld(map, biome);
const { HordeRenderer } = await import('../../src/render/horde/index.ts'), { FxRenderer } = await import('../../src/render/fx/index.ts'), { ElementFx } = await import('../../src/render/elements/index.ts');
const { loadHordeAssetsNode } = await import('../horde/assets-node.mts');
await (await import('../fxbake/pictures.mts')).lightFires(THREE);
const w: any = new World(map, 3), horde: any = new HordeRenderer(engine, { assets: false }), a = await loadHordeAssetsNode(); horde.useAssets(a.models, a.anim); horde.setBiome(biome);
const towers = new TowerRenderer(engine), fx: any = new FxRenderer(engine), elements = new ElementFx(engine); if (fx.flip) fx.flip.ready = true;
{ const { markInk, INK } = await import('../../src/render/post/ink.ts'); markInk(horde.group, INK.enemy); markInk(towers.group, INK.structure); } // as main.ts does
elements.attach(horde); elements.setWorld(map); fx.groundAt = (x: number, z: number) => heightAt(map, x, z);

// the painter's numbers: f, the place across the picture (-0.5..0.5), and y, metres away
const EYE = { x: Number(process.env.EYE_X ?? 0), z: Number(process.env.EYE_Z ?? 28) }, T = Math.tan(23 * Math.PI / 180), Y = (x: number, z: number): number => Math.max(0, heightAt(map, x, z));
const at = (f: number, y: number): [number, number] => [EYE.x + f * 2 * T * y, EYE.z - y];
const foe = (kind: string, x: number, z: number): number => { const i = w.spawn(ENEMY_TYPES.findIndex((e) => e.kind === kind), 2, 0, 1e4); if (i >= 0) { w.eX[i] = x; w.eZ[i] = z; w.eY[i] = Y(x, z); w.eYaw[i] = Math.random() * 0.4 - 0.2; } return i; };
const near = (y: number): number => { let b = 0, d = 1e9; const p = map.paths[2]; for (let k = 0; k < p.pts.length / 2; k++) { const e = Math.abs(p.pts[k * 2 + 1] - (EYE.z - y)); if (e < d) { d = e; b = p.pts[k * 2]; } } return b; };
const march = (kinds: string[], n: number, y0: number, y1: number, wide: number): void => { for (let i = 0; i < n; i++) { const y = y0 * (y1 / y0) ** Math.random(); foe(kinds[Math.floor(Math.random() * kinds.length)], near(y) + (Math.random() + Math.random() - 1) * wide, EYE.z - y); } };
const tower = (delivery: string, element: string, f: number, y: number, mods: string[] = []): any => { const [x, z] = at(f, y), t = w.placeTower({ delivery, element, mods, when: 'none', what: 'nova' }, x, z); if (t) t.level = 5; return t; };
w.gold = 1e6;
if (winter) {
  const cold = foe('ogre', ...at(-0.1, 30)); for (const [f, y] of [[-0.33, 27], [0.14, 44], [-0.24, 58]]) foe('ogre', ...at(f, y)); march(['ogre'], 6, 60, 90, 4); march(['goblin'], 22, 34, 90, 4);
  w.eFrozen[cold] = 30; w.eChill[cold] = 30; tower('beam', 'frost', 0.3, 32); tower('cannon', 'fire', -0.42, 42);
} else { march(['skeleton'], 120, 22, 88, 3.4); tower('cannon', 'fire', 0.36, 28); tower('cannon', 'fire', -0.4, 40); }
w.recompileAll?.(); say(`${w.eCount} foes, ${w.towers.length} towers`);
let t = 10; const keepAt = [...Array(w.eCount).keys()].map((i) => [w.eX[i], w.eZ[i], w.eYaw[i]]);
const step = (dt: number, more: any[] = []): void => {
  t += dt; w.tick(dt); for (let i = 0; i < keepAt.length; i++) { w.eX[i] = keepAt[i][0]; w.eZ[i] = keepAt[i][1]; w.eY[i] = Y(w.eX[i], w.eZ[i]); w.eYaw[i] = keepAt[i][2]; w.eHp[i] = w.eMaxHp[i]; }
  const { events, numbers } = w.drain(); elements.beginFrame(dt, t); horde.update(w, dt, t); towers.sync(w.towers, dt, t); numbers.length = 0;
  fx.frame({ projectiles: w.projectiles, fields: w.fields, beams: w.beams, events: [...events, ...more], numbers, dt, time: t, alive: w.aliveCount, bosses: [], towers: w.towers } as any); elements.update(w, 6, dt, events); env.update(dt, t); fortress.update(dt, t, 1);
};
const look = (v: string): void => {
  if (v === 'own') { const y = Y(EYE.x, EYE.z) + 3.3; camera.fov = 2 * Math.atan(T * H / W) * 180 / Math.PI; camera.position.set(EYE.x, y, EYE.z); camera.lookAt(EYE.x, y + 5.2, EYE.z - 100); }
  else { const [d, p = 0.98, yaw = 0, x = 0, z = 0] = v.split('/').map(Number), y = Y(x, z) + 1.6; camera.fov = 38; camera.position.set(x + Math.sin(yaw) * Math.cos(p) * d, y + Math.sin(p) * d, z + Math.cos(yaw) * Math.cos(p) * d); camera.lookAt(x, y, z); }
  camera.updateProjectionMatrix(); camera.updateMatrixWorld();
};
look(views.split(',')[0]);
for (let i = 0; i < 70; i++) step(1 / 40);
if (!winter) { const [x, z] = at(-0.13, 40); step(1 / 60, [{ t: 'explode', x, y: Y(x, z) + 1, z, radius: 5, element: 'fire' }]); for (let i = 0; i < 24; i++) step(1 / 60); }
for (const v of engine.fx?.post?.waveData ?? []) v.w = 0;
const rt = new THREE.RenderTarget(W, H, { type: THREE.UnsignedByteType }); renderer.setRenderTarget(rt);
const shoot = async (v: string, name: string): Promise<void> => {
  look(v); let px: any; const [, , , x = 0, z = 0] = v.split('/').map(Number);
  env.setShadowFocus(v === 'own' ? 0 : x, v === 'own' ? -25 : z, v === 'own' ? 70 : 90); step(1e-4);
  for (let i = 0; i < 6; i++) { env.update(1e-4, t); engine.render(); px = await renderer.readRenderTargetPixelsAsync(rt, 0, 0, W, H); await new Promise((r) => setTimeout(r, 30)); }
  const row = px.length === W * H * 4 ? W * 4 : Math.ceil(W * 4 / 256) * 256, q = new PNG({ width: W, height: H }); for (let y = 0; y < H; y++) q.data.set(px.subarray(y * row, y * row + W * 4), y * W * 4); for (let i = 3; i < q.data.length; i += 4) q.data[i] = 255;
  const f = `${out}-${what}-${v.replace(/\//g, '_')}${name}.png`; fs.writeFileSync(f, PNG.sync.write(q)); say(f);
};
for (const v of views.split(',')) await shoot(v, '');
// STAY=<file>: stays up and runs that file's lines whenever it is written, to try other colours and strengths without loading the land again
if (process.env.STAY) for (let was = '';;) {
  await new Promise((r) => setTimeout(r, 1000)); const js = fs.existsSync(process.env.STAY) ? fs.readFileSync(process.env.STAY, 'utf8') : '';
  if (js === was) continue; was = js; if (js.trim() === 'quit') break;
  try { await new Function('q', `return (async () => { const { THREE, engine, env, scene, camera, renderer, w, step, shoot, elements, fx } = q; ${js} })()`)({ THREE, engine, env, scene, camera, renderer, w, step, shoot, elements, fx }); say('done'); } catch (e) { say(String(e)); }
}
process.exit(0);
