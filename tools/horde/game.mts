// Lightrender scene: real map + environment + horde (CC0 skinned models) from a headless World mid-wave.
//   node --import tsx tools/lightrender/shot.mts tools/horde/game.mts out.png 1280 720
// env: ALIVE (default 1500), WAVE (default 7), SEED (3), CAM=game|close|boss, BIOME, PROCEDURAL=1
import type * as T from 'three/webgpu';
export default async (THREE: typeof T) => {
  const { generateMap, FORTRESS } = await import('../../src/sim/map.ts');
  const { World } = await import('../../src/sim/world.ts');
  const { planWave, launchWave } = await import('../../src/sim/waves.ts');
  const { HordeRenderer } = await import('../../src/render/horde/index.ts');
  const seed = Number(process.env.SEED ?? 3);
  const biome = process.env.BIOME ?? 'barrows';
  process.env.LR_BIOME = biome; process.env.LR_SEED = String(seed);
  const envScene = await (await import('../lightrender/examples/environment.mts')).default(THREE);
  const scene = envScene.scene;
  const camera = envScene.camera as InstanceType<typeof THREE.PerspectiveCamera>;
  const engine = { renderer: null, scene, camera, fx: null, post: null, quality: 'high', time: { value: 0 }, setWorld() {}, render() {}, resize() {} } as any;
  const map = generateMap(seed, biome as any);
  const w = new World(map, seed);
  w.diff.hp = 40; w.lives = 1e9; w.maxLives = 1e9; w.lastStandUsed = true;
  let wave = Number(process.env.WAVE ?? 7);
  const target = Number(process.env.ALIVE ?? 1500);
  for (let k = 0; k < 4000 && w.aliveCount < target; k++) {
    if (w.spawnQueue.length < 200) launchWave(w, planWave(wave++, seed));
    w.tick(1 / 30); w.drain();
  }
  for (let k = 0; k < 60; k++) { w.tick(1 / 30); w.drain(); }
  const horde = new HordeRenderer(engine, { assets: false });
  if (!process.env.PROCEDURAL) { const { loadHordeAssetsNode } = await import('./assets-node.mts'); const a = await loadHordeAssetsNode(); horde.useAssets(a.models, a.anim); }
  horde.setBiome(biome);
  let t = 0;
  for (let k = 0; k < 8; k++) { t += 1 / 30; w.tick(1 / 30); w.drain(); horde.update(w as any, 1 / 30, t); }
  // camera: gameplay view, or close on the densest crowd / the boss
  const cam = process.env.CAM ?? 'game';
  if (cam !== 'game') {
    let bx = FORTRESS.x, bz = FORTRESS.z, by = 0, best = -1;
    for (let i = 0; i < w.eCount; i++) if (w.eAlive[i]) {
      const score = cam === 'boss' ? (w.eType[i] === 7 ? 1e9 : w.eType[i] === 9 || w.eType[i] === 4 ? 1e6 : 0) : 0;
      if (score > best || (cam === 'close' && Math.random() < 0.002)) { best = score; bx = w.eX[i]; bz = w.eZ[i]; by = w.eY[i]; }
    }
    const d = cam === 'boss' ? 22 : 16;
    camera.position.set(bx + d * 0.35, by + d * 0.75, bz + d * 0.75); camera.lookAt(bx, by + 1.5, bz);
  }
  console.log('alive', w.aliveCount, 'lod', horde.lodCount, 'skinned', horde.skinned);
  return { scene, camera };
};
