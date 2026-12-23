// The painted ground as the game draws it, one place at several zooms, in plain Node on WebGPU (no post effects).
//   node --import tsx tools/lightrender/ground.mts out.png [zooms=10,30,62,120; 30@5.5: at 5.5 s, for the wind]     LR_BIOME LR_SEED LR_LAYOUT  LR_TARGET=x,z  LR_YAW LR_PITCH  W=640 H=360
//   PAINT=26 half the side of the painted square, metres (the game's own dots per metre)   GRASS=0 without tufts   ONLY=1 the ground and its tufts alone, no shadows (much quicker)   OLD=1 worked out live   NOBUILD=1 with a tower in hand   COST=9 what a picture costs
// Pictures go side by side.
import { installGlobals, fakeCanvas } from './env.mts';
import { aces } from './aces.mts';
import { gameplayCamera } from './metrics.mts';
import { PNG } from 'pngjs';
import fs from 'node:fs';
const [out = 'ground.png', zs = '10,30,62,120'] = process.argv.slice(2), W = Number(process.env.W ?? 640), H = Number(process.env.H ?? 360);
installGlobals();
const say = (s: string): void => console.error(`[${(performance.now() / 1000).toFixed(0)} s] ${s}`);
const THREE = await import('three/webgpu'), { paintOnly } = await import('../../src/render/environment/terrainBake.ts');
const renderer = new THREE.WebGPURenderer({ canvas: fakeCanvas(W, H), antialias: false });
(await import('../../src/render/lamps.ts')).useLampField(renderer);
await renderer.init();
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const [tx, tz] = (process.env.LR_TARGET ?? '0,5').split(',').map(Number), half = Number(process.env.PAINT ?? 26);
if (half < 100) paintOnly.at = { x: tx, z: tz, half, size: 2 ** Math.round(Math.log2(half * 2 * 20.48)) };
const scene = new THREE.Scene(), engine: any = { scene, camera: gameplayCamera(), quality: 'high', renderer };
if (process.env.OLD) process.env.LR_TERRAIN = 'full';
const { heightAt } = await import('../../src/sim/map.ts');
const { env, map } = await (process.env.ONLY ? alone() : ((await import('./examples/environment.mts')).default as any)(THREE, engine));
/** the painted ground, its grass, a sun and a sky */
async function alone(): Promise<any> {
  const { surfaces } = await import('./examples/environment.mts'); await surfaces(THREE);
  const I = '../../src/render/environment/', [T, B, { computeLayout }, { coverJob }, { BIOMES }, { propsJob }, { runNow, runAsync }, { generateMap }] = await Promise.all([import(I + 'terrain.ts'), import(I + 'terrainBake.ts'), import(I + 'layout.ts'), import(I + 'cover.ts'), import(I + 'biomes.ts'), import(I + 'props.ts'), import('../../src/perf/scheduler.ts'), import('../../src/sim/map.ts')]);
  const biome = process.env.LR_BIOME ?? 'barrows', S = BIOMES[biome], map = generateMap(Number(process.env.LR_SEED ?? 3), biome, process.env.LR_LAYOUT ? Number(process.env.LR_LAYOUT) : undefined);
  const L = computeLayout(map), geo = T.buildTerrainGeometry(L), cover = runNow(coverJob(L, map)); T.fillRoadMask(geo, map);
  const props: any = runNow(propsJob(L, map, S, [], false, 0, cover)); cover.done(); say('land');
  const grain = runNow(B.bakeGrain(engine, biome)), at = paintOnly.at ?? { x: 0, z: 0, half: 100, size: 4096 };
  // KEEP=file: use this painting again, to work on what is laid over it
  const keep = process.env.KEEP, size = at.size, kept = keep && fs.existsSync(keep) ? fs.readFileSync(keep) : null, sizes = [size, size / 2];
  const picture = (n: number, from: number): any => { const t = new THREE.DataTexture(new Uint8Array(kept!.subarray(from, from + n * n * 4)), n, n); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; };
  const g: any = kept ? { look: picture(size, 0), form: picture(size / 2, size * size * 4), grain } : await runAsync(B.bakeGround(engine, { style: S, seed: map.seed, hubs: L.hubs, burst: 1, grain, cover, geo, ...at })); say('painted');
  if (keep && !kept) fs.writeFileSync(keep, Buffer.concat(await Promise.all([g.look, g.form].map(async (t: any, i: number) => Buffer.from(await renderer.readRenderTargetPixelsAsync(t.renderTarget, 0, 0, sizes[i], sizes[i]) as any)))));
  props.growOn(g, at.half, at.x, at.z);
  const grass = props.objects.find((o: any) => o.name === 'grass'), sun = new THREE.DirectionalLight(S.sunColor, S.sunIntensity), e = S.sunElevation, a = S.sunAzimuth;
  sun.position.set(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
  scene.add(new THREE.Mesh(geo, T.buildBakedMaterial(S, g, at.half, at.x, at.z)), sun, new THREE.HemisphereLight(S.hemiSky, S.hemiGround, S.hemiIntensity)); if (grass) scene.add(grass);
  return { map, env: { update() { const c = engine.camera.position; T.groundDetail.value = Math.max(0, Math.min(1, (75 - (c.y - heightAt(map, c.x, c.z))) / 35)); props.see(engine.camera); }, setShadowFocus() {} } };
}
say('land');
scene.traverse((o: any) => {
  if (process.env.GRASS === '0' && o.name === 'grass') o.visible = false;
});
if (process.env.NOBUILD) { // the hatch where nothing can stand, as with a tower in hand at the middle of the picture
  const { showNoBuild } = await import('../../src/render/environment/nobuild.ts'); for (let k = 0; k < 40; k++) showNoBuild(map, tx, tz, true, 0.1);
}
const zooms = zs.split(',').map((z) => parseFloat(z)), times = zs.split(',').map((z) => Number(z.split('@')[1] ?? 4)), png = new PNG({ width: W * zooms.length, height: H }), rt = new THREE.RenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 });
for (const [i, d] of zooms.entries()) {
  const cam = gameplayCamera(new THREE.Vector3(tx, Math.max(0, heightAt(map, tx, tz)), tz), d, Number(process.env.LR_PITCH ?? 0.98), Number(process.env.LR_YAW ?? 0), W / H);
  engine.camera.copy(cam); engine.camera.updateMatrixWorld();
  for (let k = 0; k < 3; k++) { env.update(0.016, times[i] + k * 0.016); env.setShadowFocus(tx, tz, Math.min(110, Math.max(60, d * 0.9))); }
  let px: any;
  for (let k = 0; k < 2; k++) { renderer.setRenderTarget(rt); renderer.render(scene, engine.camera); px = await renderer.readRenderTargetPixelsAsync(rt, 0, 0, W, H); }
  const f = THREE.DataUtils.fromHalfFloat, row = px.length === W * H * 4 ? W * 4 : Math.ceil(W * 8 / 256) * 128, c = [0, 0, 0];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = y * row + x * 4, q = (y * W * zooms.length + i * W + x) * 4; aces(f(px[o]), f(px[o + 1]), f(px[o + 2]), 1, c); for (let j = 0; j < 3; j++) png.data[q + j] = c[j]; png.data[q + 3] = 255; }
  if (process.env.COST) { // processor time of one picture, all threads, the lowest of some: compares shaders on the same machine
    let best = Infinity;
    for (let k = 0; k < Number(process.env.COST); k++) { const c = process.cpuUsage(); renderer.render(scene, engine.camera); await renderer.readRenderTargetPixelsAsync(rt, 0, 0, W, H); const u = process.cpuUsage(c); best = Math.min(best, (u.user + u.system) / 1000); }
    console.log(`zoom ${d}: ${best.toFixed(0)} cpu ms`);
  }
  say(`zoom ${d}`);
}
if (process.env.WGSL) scene.traverse((o: any) => { if (o.isMesh && /terrain/.test(o.material.name)) (renderer as any).debug.getShaderAsync(scene, engine.camera, o).then((r: any) => fs.writeFileSync(process.env.WGSL!, r.fragmentShader)); });
await new Promise((r) => setTimeout(r, 500));
fs.writeFileSync(out, PNG.sync.write(png));
process.exit(0);
