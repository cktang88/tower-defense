// Two hard cases for effects on the real battlefield, drawn by the real engine: ground effects beside a bank, and a road full of burning foes.
//   node --import tsx tools/lightrender/blaze.mts <out-prefix> [ground,crowd,pits] [views=62,25,low]     LR_TARGET=x,z LR_SEED=3 LR_LAYOUT=0 W=960 H=540 FOES=140 STATUS=eBurn
// ground: seven elements' fields and burning, icy and sick cells along the given place. crowd: many foes on fire; says how much of the picture is
// white and how much of the foes' own drawing is left (the spread of brightness where they stand, against the same foes unharmed).
import { installGlobals, fakeCanvas } from './env.mts';
import { PNG } from 'pngjs';
import fs from 'node:fs';
const W = Number(process.env.W ?? 960), H = Number(process.env.H ?? 540), [out = 'blaze', what = 'ground,crowd', views = '62,25,low'] = process.argv.slice(2);
process.env.LR_SEED ??= '3'; process.env.LR_LAYOUT ??= '0';
installGlobals();
const say = (s: string) => { if (process.env.SAY) console.error(`[${(performance.now() / 1000).toFixed(0)} s] ${s}`); };
const g = globalThis as any;
{
  const ctx2d = new Proxy({}, { get: (o: any, k) => (k in o ? o[k] : () => ({ width: 0 })), set: (o: any, k, v) => { o[k] = v; return true; } });
  const mk = () => ({ ...fakeCanvas(W, H), style: {}, getContext: (k: string) => (k === '2d' ? ctx2d : null), appendChild() {}, remove() {}, setAttribute() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: W, height: H }) });
  g.document.createElement = mk; g.document.createElementNS = mk; g.document.body = mk(); g.getComputedStyle = () => ({ position: 'relative' });
  g.location = { search: '', href: 'http://localhost/' }; g.innerWidth = W; g.innerHeight = H; g.devicePixelRatio = 1;
}
let rs = 7; Math.random = () => ((rs = (rs * 16807) % 2147483647) / 2147483647);
const THREE: any = await import('three/webgpu');
const { createEngine } = await import('../../src/render/engine.ts');
const { heightAt } = await import('../../src/sim/map.ts');
const { FxRenderer } = await import('../../src/render/fx/index.ts');
const { World } = await import('../../src/sim/world.ts');
const { ENEMY_TYPES } = await import('../../src/sim/enemies.ts');
const engine: any = await createEngine(g.document.body, (process.env.Q ?? 'high') as any), { renderer, camera } = engine, biome = (process.env.LR_BIOME ??= 'barrows');
const { env, map } = await ((await import('./examples/environment.mts')).default as any)(THREE, engine);
engine.setWorld(map, biome);
const { floorAt, pathPoint } = await import('../../src/sim/map.ts'), { HordeRenderer } = await import('../../src/render/horde/index.ts'), { ElementFx } = await import('../../src/render/elements/index.ts'), { loadHordeAssetsNode } = await import('../horde/assets-node.mts');
const fx: any = new FxRenderer(engine), y = (x: number, z: number): number => floorAt(map, x, z); fx.groundAt = y; fx.flip.use(await (await import('../fxbake/pictures.mts')).flipPictures(THREE));
const w: any = new World(map, 3), horde: any = new HordeRenderer(engine, { assets: false }), a = await loadHordeAssetsNode(); horde.useAssets(a.models, a.anim); horde.setBiome(biome as any); (await import('../../src/render/post/ink.ts')).markInk(horde.group, 1); // as main.ts does
const el: any = new ElementFx(engine); el.attach(horde); el.setWorld(map);
const path = map.paths[0], P = { x: 0, z: 0, tx: 0, tz: 0 }, [tx, tz] = (process.env.LR_TARGET ?? '-5,5').split(',').map(Number), signs = (process.env.STATUS ?? 'eBurn').split(',');
const rt = new THREE.RenderTarget(W, H, { type: THREE.UnsignedByteType }); renderer.setRenderTarget(rt);
let t = 10, fields: any[] = [];
let events: any[] = [], beams: any[] = [];
const step = (dt: number): void => { t += dt; engine.time.value = t; for (const f of fields) f.life = 4; el.beginFrame(dt, t); horde.update(w, dt, t); fx.frame({ projectiles: [], fields, beams, events, numbers: [], dt, time: t, alive: w.aliveCount, bosses: [], towers: [] }); el.update(w, 5, dt, []); };
const shot = async (x: number, z: number): Promise<Uint8Array> => {
  let px: any; env.update(0.016, 4); env.setShadowFocus(x, z, 60); for (let i = 0; i < 2; i++) { engine.render(); px = await renderer.readRenderTargetPixelsAsync(rt, 0, 0, W, H); await new Promise((r) => setTimeout(r, 30)); }
  const row = px.length === W * H * 4 ? W * 4 : Math.ceil(W * 4 / 256) * 256, o = new Uint8Array(W * H * 4); for (let k = 0; k < H; k++) o.set(px.subarray(k * row, k * row + W * 4), k * W * 4); for (let k = 3; k < o.length; k += 4) o[k] = 255; return o;
};
const save = (name: string, o: Uint8Array): void => { const q = new PNG({ width: W, height: H }); q.data.set(o); fs.writeFileSync(`${out}-${name}.png`, PNG.sync.write(q)); };
const look = (v: string, x: number, z: number, dx = 0, dz = 1): void => {
  const h = y(x, z); if (v === 'low') { camera.position.set(x + dx * 17, y(x + dx * 17, z + dz * 17) + 5, z + dz * 17); camera.lookAt(x, h + 1.5, z); } else { const d = Number(v); camera.position.set(x, h + Math.sin(0.98) * d, z + Math.cos(0.98) * d); camera.lookAt(x, h, z); } camera.updateMatrixWorld();
};
const hide = (): void => { if (process.env.HIDE) engine.scene.traverse((o: any) => { if (o.isMesh && new RegExp(process.env.HIDE!).test(o.name)) o.layers.set(9); }); }; // HIDE=regex: who is it?
if (process.env.NOGLOW) engine.post.glow.strength.value = 0;
const lum = (o: Uint8Array, i: number): number => (o[i] * 0.2126 + o[i + 1] * 0.7152 + o[i + 2] * 0.0722) / 255;
if (what.includes('ground')) {
  const kinds = ['burn', 'ice', 'static', 'venom', 'arcane', 'gold', 'singularity'] as const, els = ['fire', 'frost', 'lightning', 'poison', 'arcane', 'gold', 'gravity'] as const, only = process.env.KIND;
  for (let i = 0; i < 9; i++) { const x = tx + ((i % 3) - 1) * 5.5, z = tz + (Math.floor(i / 3) - 1) * 5.5, k = only ? kinds.indexOf(only as 'burn') : i % 7; fields.push({ active: true, kind: kinds[k], element: els[k], x, z, y: y(x, z) + (k === 6 ? 2 : 0), radius: 3.6, life: 4, maxLife: 5, towerId: 1 }); }
  if (process.env.CELLS) { fields.length = 0; for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) { const c = w.surface.cell(tx + i * 2, tz + j * 2); if (c >= 0) w.surface.ignite(c, 5, 0); } }
  for (let k = 0; k < 40; k++) step(1 / 30);
  for (const v of views.split(',')) { look(v, tx, tz, Number(process.env.DX ?? 0), Number(process.env.DZ ?? 1)); step(1 / 60); save(`ground-${v}`, await shot(tx, tz)); }
  fields = []; w.surface.reset();
}
if (what.includes('crowd')) {
  const n = Number(process.env.FOES ?? 140), kinds = ['skeleton', 'goblin', 'skeleton', 'orc', 'skeleton', 'goblin', 'shaman'], mid = path.length * Number(process.env.AT ?? 0.6);
  for (let i = 0; i < n; i++) w.spawn(ENEMY_TYPES.findIndex((e) => e.kind === kinds[i % 7]), 0, 0, 1e3, mid - 12 + ((i * 0.618) % 1) * 24);
  w.tick(1 / 40); w.drain(); pathPoint(path, mid, P);
  for (const v of views.split(',')) {
    look(v, P.x, P.z, P.tx, P.tz); await shot(P.x, P.z); const seen: Uint8Array[] = [];
    for (const on of [0, 1]) {
      fields = []; beams = []; // on fire themselves, on burning ground, under four fire beams and a shell now and then
      if (on && signs.includes('eBurn')) for (let k = -2; k <= 2; k++) { const q = { x: 0, z: 0, tx: 0, tz: 0 }; pathPoint(path, mid + k * 4.5, q); fields.push({ active: true, kind: 'burn', element: 'fire', x: q.x, z: q.z, y: y(q.x, q.z), radius: 3, life: 4, maxLife: 5, towerId: 1 }); if (k) beams.push({ x0: q.x + 14 * Math.sign(k), y0: y(q.x, q.z) + 7, z0: q.z + 9 * k, x1: q.x, y1: y(q.x, q.z) + 1.5, z1: q.z, width: 0.35, element: 'fire', intensity: 1, src: 0 }); }
 for (let k = 0; k < 75; k++) { for (let i = 0; i < w.eCount; i++) for (const s of signs) w[s][i] = on ? 3 : 0; events = on && k % 12 === 3 ? [{ t: 'explode', x: P.x + Math.sin(k) * 4, y: y(P.x, P.z) + 0.6, z: P.z + Math.cos(k) * 4, element: 'fire', radius: 2.4 }] : []; step(1 / 30); events = []; } hide(); seen.push(await shot(P.x, P.z)); }
    save(`crowd-${v}-calm`, seen[0]); save(`crowd-${v}`, seen[1]);
    const box = [0.3, 0.7], detail = (o: Uint8Array): number => { let s = 0, c = 0; for (let j = Math.floor(H * box[0]); j < H * box[1]; j++) for (let i = Math.floor(W * box[0]); i < W * box[1]; i++) { const q = (j * W + i) * 4; s += Math.abs(lum(o, q) - lum(o, q + 4)) + Math.abs(lum(o, q) - lum(o, q + W * 4)); c++; } return s / c; };
    const white = (o: Uint8Array, at = 0.9): number => { let c = 0, m = 0; for (let j = Math.floor(H * box[0]); j < H * box[1]; j++) for (let i = Math.floor(W * box[0]); i < W * box[1]; i++) { if (lum(o, (j * W + i) * 4) > at) c++; m++; } return (100 * c) / m; };
    console.log(`${v.padEnd(4)} ${w.aliveCount} foes. Middle of the picture above 0.9: ${white(seen[0]).toFixed(1)}% calm, ${white(seen[1]).toFixed(1)}% ${signs}; above 0.75: ${white(seen[0], 0.75).toFixed(1)}%, ${white(seen[1], 0.75).toFixed(1)}%. Detail ${(detail(seen[0]) * 100).toFixed(2)}, ${(detail(seen[1]) * 100).toFixed(2)}`);
  }
}
if (what.includes('pits')) { // the clods round two fresh pits, and the rings of a shaman, a champion and a warded crowd on a bridge
  const q = { x: 0, z: 0, tx: 0, tz: 0 }, deck: number[] = []; for (let s = 6; s < path.length - 6; s++) { pathPoint(path, s, q); if (y(q.x, q.z) > heightAt(map, q.x, q.z) + 3) deck.push(s); }
  const mid = deck[Math.floor(deck.length / 2)] ?? path.length / 2; pathPoint(path, mid, P);
  for (let i = 0; i < 24; i++) w.spawn(ENEMY_TYPES.findIndex((e) => e.kind === (i % 8 ? 'skeleton' : 'shaman')), 0, 0, 1e3, mid - 16 + i * 1.1); w.eAffix[3] = w.eAffix[20] = 1; w.tick(1 / 40); w.drain();
  for (const v of views.split(',')) {
    look(v, P.x, P.z, P.tx, P.tz); await shot(P.x, P.z); for (let k = 0; k < 20; k++) step(1 / 30);
    events = [2, 11].map((d) => { pathPoint(path, mid + d, q); return { t: 'pit', x: q.x, y: y(q.x, q.z), z: q.z, radius: 3.6, stay: 5, element: 'fire' }; }); step(1 / 30); events = [];
    for (const secs of [0.4, 1.8]) { for (let k = 0; k < secs * 30; k++) step(1 / 30); save(`pits-${v}-${secs}`, await shot(P.x, P.z)); } for (let k = 0; k < 160; k++) step(1 / 30);
  }
}
process.exit(0);
