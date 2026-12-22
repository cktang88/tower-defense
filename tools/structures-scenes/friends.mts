// Barricade and militia beside the game's own foes, in a biome's light and on the colour of its road.
//   VIEW=wall|front|men|duo|game  BIOME=barrows|frost|inferno  HP=1,0.5,0.1 (barricade health, one frame each)
//   ACT=idle,march,swing,on,on,hurt,die (militia, one frame each)  DIST=62 (VIEW=game)  FOES=0 leaves the monsters out
//   LR_ACES=1 node --import tsx tools/lightrender/shot.mts tools/structures-scenes/friends.mts out.png 1280 720
import type * as T from 'three/webgpu';
import { useNodeAssets } from './node-assets.mts';
import { loadHordeAssetsNode } from '../horde/assets-node.mts';
import { loadMilitiaNode } from './militia-node.mts';
import { BIOME_GROUND } from '../monsters/biome.mts';

export default async (THREE: typeof T) => {
  await useNodeAssets(THREE);
  const { BIOMES } = await import('../../src/render/environment/biomes.ts');
  const { BarricadeRenderer } = await import('../../src/render/barricades.ts');
  const M: any = await import('../../src/render/militia.ts');
  const { HordeRenderer } = await import('../../src/render/horde/index.ts');
  const { ENEMY_TYPES } = await import('../../src/sim/enemies.ts');
  const { jobs } = await import('../../src/perf/scheduler.ts');
  const { MAX_ENEMIES } = await import('../../src/sim/types.ts');
  const { MAP_HALF } = await import('../../src/sim/map.ts');
  const env = process.env, biome = env.BIOME ?? 'barrows', B: any = (BIOMES as any)[biome], view = env.VIEW ?? 'wall';
  env.LR_ACES ??= '1'; env.LR_EXPOSURE ??= String(B.exposure);
  const scene = new THREE.Scene(); scene.background = new THREE.Color(B.fogColor);
  scene.add(new THREE.HemisphereLight(B.hemiSky, B.hemiGround, B.hemiIntensity * 1.6));
  const sun = new THREE.DirectionalLight(B.sunColor, B.sunIntensity); sun.name = 'sun';
  sun.position.set(Math.sin(B.sunAzimuth) * Math.cos(B.sunElevation), Math.sin(B.sunElevation), Math.cos(B.sunAzimuth) * Math.cos(B.sunElevation)).multiplyScalar(50);
  if (env.SUN) sun.position.set(...(env.SUN.split(',').map(Number) as [number, number, number]));
  const back = new THREE.DirectionalLight(B.backColor, B.backIntensity); back.position.set(-sun.position.x, 20, -sun.position.z); scene.add(sun, back);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardNodeMaterial({ color: BIOME_GROUND[biome], roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = 1; scene.add(ground);
  const map: any = { heights: new Float32Array(1 << 20).fill(1), size: MAP_HALF };
  const camera = new THREE.PerspectiveCamera(38, Number(env.ASPECT ?? 16 / 9), 0.3, 900);
  const engine: any = { scene, camera, quality: 'high' };

  const walls = new BarricadeRenderer(engine), men = new M.MilitiaRenderer(engine, false);
  await loadMilitiaNode(); await men.load();
  const so = (x: number, z: number, yaw: number) => ({ x, z, ox: 0, oz: 0, yaw, hp: 100, maxHp: 100, respawn: 0, swing: 0, hitT: 0 });
  const wall = { id: Number(env.ID ?? 1), x: 0, z: 0, yaw: Math.PI, hp: 400, maxHp: 400, hitT: 0, atk: 0 }; // foes come from +z
  // militia in front of the wall's near end, facing the foes on the right
  const post = { id: 1, x: 0, z: 0, soldiers: [so(-1.7, 6.1, 0.45), so(0.1, 6.7, 0.1), so(2, 6.0, -0.3)] };
  const world: any = { barricades: view === 'men' ? [] : [wall], posts: view === 'wall' || view === 'front' ? [] : [post], map, time: 0 };

  if (env.FOES !== '0') {
    const horde = new HordeRenderer(engine, { assets: false });
    const a = await loadHordeAssetsNode(); horde.useAssets(a.models as never, a.anim as never); horde.setBiome(biome as never);
    const list: [string, number, number, number][] = view === 'men' ? [['goblin', 4.6, 6.4, -0.5], ['orc', 6.8, 6.1, -0.5], ['skeleton', -4.2, 6.2, 0.4]]
      : view === 'wall' || view === 'front' ? [['goblin', -3, 2.4, Math.PI], ['ogre', 2.4, 3, Math.PI], ['goblin', -0.8, 2.6, Math.PI], ['orc', 6.6, 1.6, -0.6]]
        : [['goblin', -4.6, 2.4, Math.PI], ['ogre', -7.4, 7, 2.2], ['goblin', -3, 2.4, Math.PI], ['orc', 5, 7.4, -1.8], ['goblin', 5.4, 5.2, -1.4], ['orc', 7, 6, -1.7], ['goblin', 6.6, 8.6, -2], ['boss', 13, 4, -1.2],
          ...Array.from({ length: 26 }, (_, i): [string, number, number, number] => [i % 5 === 0 ? 'orc' : i % 3 ? 'goblin' : 'skeleton', -6 + (i % 7) * 2 + ((i * 0.37) % 1), 11 + Math.floor(i / 7) * 2 + ((i * 0.61) % 1), Math.PI])];
    const v: any = { eCount: list.length };
    for (const k of ['eAlive', 'eType', 'eAir', 'eBuried', 'ePhase']) v[k] = new Uint8Array(MAX_ENEMIES);
    v.eAffix = new Uint16Array(MAX_ENEMIES);
    for (const k of ['eX', 'eY', 'eZ', 'eYaw', 'eHp', 'eMaxHp', 'eScale', 'eAnim', 'eSpin', 'eFlash', 'eFrozen', 'eChill', 'eBurn', 'ePoison', 'eShield', 'eDying', 'eVuln', 'eShock', 'eGrav']) v[k] = new Float32Array(MAX_ENEMIES);
    list.forEach(([k, x, z, yaw], i) => { v.eAlive[i] = 1; v.eType[i] = ENEMY_TYPES.findIndex((d) => d.kind === k); v.eScale[i] = 1; v.eHp[i] = v.eMaxHp[i] = 100; v.eX[i] = x; v.eY[i] = 1; v.eZ[i] = z; v.eYaw[i] = yaw; });
    place(); for (let s = 0, t = 0; s <= 60; s++) { t += 1 / 30; list.forEach(([, x, z, yaw], i) => { const b = 1.2 * (60 - s) / 30; v.eX[i] = x - Math.sin(yaw) * b; v.eZ[i] = z - Math.cos(yaw) * b; }); horde.update(v, 1 / 30, t); }
    scene.traverse((o) => { const q = (o as T.Mesh).geometry?.getAttribute?.('iSz') as T.BufferAttribute | undefined; if (q && q.itemSize === 4) { for (let i = 0; i < q.count; i++) q.setZ(i, 0); q.needsUpdate = true; } });
  }
  function place() {
    const d = Number(env.DIST ?? 62), at = (x: number, y: number, z: number, lx: number, ly: number, lz: number) => { camera.position.set(x, y, z); camera.lookAt(lx, ly, lz); };
    if (view === 'game') at(0, 1 + Math.sin(0.98) * d, 4 + Math.cos(0.98) * d, 0, 1, 4);
    else if (view === 'men') at(0.6, 4.2, 14.5, 0.6, 2.35, 6);
    else if (view === 'duo') at(-6, 9, 20, 0, 2.2, 3);
    else if (view === 'front') at(6, 6.5, 13, 0, 2.2, 0);
    else at(-7, 8, -12, 0, 2, 0); // wall: from behind
    if (env.CAM) at(...(env.CAM.split(',').map(Number) as [number, number, number, number, number, number]));
    camera.updateMatrixWorld();
  }
  place();
  let t = 0;
  const step = (n: number, f: (k: number) => void = () => {}) => { for (let k = 0; k < n; k++) { f(k); t += 1 / 30; walls.update(world, t); jobs.frame('loading', 1e6); men.update(world, t, camera); } };
  step(12);
  const S = post.soldiers, home = S.map((s) => ({ x: s.x, z: s.z }));
  const act: Record<string, () => void> = {
    idle: () => step(30),
    march: () => step(40, (k) => S.forEach((s, i) => { const b = 5 * (39 - k) / 30; s.x = home[i].x - Math.sin(s.yaw) * b; s.z = home[i].z - Math.cos(s.yaw) * b; })),
    swing: () => step(Number(env.SWING ?? 7), (k) => S.forEach((s) => { s.swing = Math.max(0, 1 - k / 10); })),
    on: () => step(Number(env.ON ?? 3)),
    die: () => step(28, () => S.forEach((s) => { s.respawn = 9; })),
    hurt: () => step(5, () => S.forEach((s) => { s.hitT = 0.15; s.hp = 45; })),
  };
  const frames = env.HP ? env.HP.split(',').map((h) => ({ t: +h, before: () => { wall.hp = 400 * +h; step(6); } })) : (env.ACT ?? 'idle').split(',').map((a, i) => ({ t: i, before: () => { act[a](); } }));
  return { scene, camera, frames };
};
