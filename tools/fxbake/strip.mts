// What a blast looks like in the game: real engine, post, tone curve and battlefield, at a real screen's pixel size, in plain Node.
//   PLAIN=1: bare ground, for a quick look.
//   [W=300 H=230 T=0.06,0.2,0.4,0.7,1.1 ZOOM=62,120 N=1 AT=0,5 OLD=1] node --import tsx tools/fxbake/strip.mts out.png [fire,frost,...]
// One row per element: every moment near, then every moment from further up. N blasts at once (N > 1: a crowded fight, with the
// limits that dim and shrink effects). Unlike lightrender/shot.mts this shows bloom, grade and haze.
import { installGlobals, fakeCanvas } from '../lightrender/env.mts';
import { PNG } from 'pngjs';
import fs from 'node:fs';
const env = (k: string, d: string): string => process.env[k] ?? d, list = (s: string): number[] => s.split(',').map(Number);
const W = +env('W', '300'), H = +env('H', '230'), T = list(env('T', '0.06,0.2,0.4,0.7,1.1')), Z = list(env('ZOOM', '62,120')), N = +env('N', '1'), els = (process.argv[3] ?? 'fire,frost,lightning,poison,gravity,arcane,gold').split(',');
installGlobals(); const g = globalThis as any;
{ const ctx = new Proxy({}, { get: (o: any, k) => (k in o ? o[k] : () => ({ width: 0 })), set: (o: any, k, v) => { o[k] = v; return true; } });
  const mk = () => ({ ...fakeCanvas(W, H), style: {}, getContext: (k: string) => (k === '2d' ? ctx : null), appendChild() {}, remove() {}, setAttribute() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: W, height: H }) });
  g.document.createElement = mk; g.document.createElementNS = mk; g.document.body = mk(); g.getComputedStyle = () => ({ position: 'relative' }); g.location = { search: '', href: 'http://localhost/' }; g.innerWidth = W; g.innerHeight = H; g.devicePixelRatio = 1; }
const THREE: any = await import('three/webgpu');
const { createEngine } = await import('../../src/render/engine.ts'), { heightAt } = await import('../../src/sim/map.ts');
const PLAIN = !!process.env.PLAIN; if (!PLAIN) await (await import('../structures-scenes/node-assets.mts')).useNodeAssets(THREE);
const engine: any = await createEngine(g.document.body, 'high'), { renderer, scene, camera } = engine, biome = (process.env.LR_BIOME ??= 'barrows');
Object.defineProperty(renderer.domElement, 'height', { get: () => 1080, set() {} });
const { env: world, map } = PLAIN ? await plain() : await ((await import('../lightrender/examples/environment.mts')).default as any)(THREE, engine); engine.setWorld(map, biome);
async function plain(): Promise<any> { // level ground in the game's daylight: a minute instead of many
  const { generateMap } = await import('../../src/sim/map.ts') as any, map = generateMap(3); (map.heights as Float32Array).fill(0);
  const sun = new THREE.DirectionalLight(0xffcf8a, 3.35), a = -2.75, e = 0.88; sun.name = 'sun'; sun.position.set(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)).multiplyScalar(100); scene.add(sun, new THREE.HemisphereLight(0x9cb2d6, 0x64563e, 1.8));
  const m = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardNodeMaterial({ color: 0x5a4f40, roughness: 1 })); m.rotation.x = -Math.PI / 2; scene.add(m);
  return { map, env: { setShadowFocus() {}, update() {} } };
}
const { FxRenderer } = await import('../../src/render/fx/index.ts'), fx: any = new FxRenderer(engine); fx.groundAt = (x: number, z: number) => heightAt(map, x, z);
(await import('../../src/render/fx/land.ts')).setLand(map);
(await import('../../src/render/horde/crowdlight.ts')).updateCrowdLight(scene);
if (!process.env.OLD) fx.flip.use(await (await import('./pictures.mts')).flipPictures(THREE));
const say = (w: string): void => console.error(`[${(performance.now() / 1000).toFixed(0)} s] ${w}`); say('battlefield');
scene.traverse((o: any) => { if (/^(grass|tufts|trees|bushes|pines|fortress|bridges|terrain-skirt)/.test(o.name)) o.visible = false; }); // what no blast needs, and takes minutes to draw here
const [X, Y] = list(env('AT', '0,5')), foe = new THREE.MeshStandardNodeMaterial({ color: 0x9a9278, roughness: 0.8 }); // about as bright as the skeletons
for (let i = 0; i < 26; i++) { const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.4, 1, 4, 8), foe), a = i * 2.4, r = 1.2 + i * 0.32, x = X + Math.cos(a) * r, z = Y + Math.sin(a) * r; m.position.set(x, heightAt(map, x, z) + 0.9, z); m.name = 'foe'; scene.add(m); }
for (const v of engine.fx?.post?.waveData ?? []) v.w = 0;
const rt = new THREE.RenderTarget(W, H, { type: THREE.UnsignedByteType }); renderer.setRenderTarget(rt);
const png = new PNG({ width: W * T.length * Z.length, height: H * els.length }), y0 = heightAt(map, X, Y); let t = 10;
const look = (D: number): void => { camera.position.set(X, y0 + 1.6 + Math.sin(0.98) * D, Y + Math.cos(0.98) * D); camera.lookAt(X, y0 + 1.6, Y); camera.aspect = 16 / 9; camera.setViewOffset(1920, 1080, 960 - W / 2, 540 - H * 0.6, W, H); camera.updateMatrixWorld(); camera.updateProjectionMatrix(); };
const step = (events: any[]): void => { const dt = 1 / 60; t += dt; fx.frame({ projectiles: [], fields: [], beams: [], events, numbers: [], dt, time: t, alive: 26, bosses: [], towers: [] }); };
look(Z[0]); world.update(0.016, 4); world.setShadowFocus(X, Y, 70);
for (let e = 0; e < els.length; e++) for (let z = 0; z < Z.length; z++) {
  let s = 11 + e; Math.random = () => ((s = (s * 16807) % 2147483647) / 2147483647); look(Z[z]);
  for (let i = 0; i < 300; i++) step([]);
  let age = 0, events: any[] = Array.from({ length: N }, (_, i) => { const a = i * 2.4, r = i ? 4 + i * 1.1 : 0, x = X + Math.cos(a) * r, y = Y + Math.sin(a) * r; return { t: 'explode', x, y: heightAt(map, x, y), z: y, element: els[e], radius: +env('R', '4.2') }; });
  for (let f = 0; f < T.length; f++) {
    while (age < T[f]) { step(events); events = []; age += 1 / 60; }
    engine.time.value = t; engine.render(); const px: Uint8Array = await renderer.readRenderTargetPixelsAsync(rt, 0, 0, W, H), stride = px.length === W * H * 4 ? W * 4 : Math.ceil(W * 4 / 256) * 256, x0 = (z * T.length + f) * W;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = y * stride + x * 4, q = ((e * H + y) * png.width + x0 + x) * 4; for (let k = 0; k < 3; k++) png.data[q + k] = px[o + k]; png.data[q + 3] = 255; }
  }
  say(els[e] + ' ' + Z[z]); fs.writeFileSync(process.argv[2], PNG.sync.write(png)); // a look at what is done so far
}
console.log(process.argv[2], png.width, png.height); process.exit(0);
