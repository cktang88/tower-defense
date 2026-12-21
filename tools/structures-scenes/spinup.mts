// Spin-Up through the real sim and TowerRenderer: winding up, at full heat, venting steam, winding up again.
//   node --import tsx tools/lightrender/shot.mts tools/structures-scenes/spinup.mts out.png 480 400
// MODS=spinup,rail EL=fire LV=3 T=0.5,4.5,6.4,7.6 (seconds of firing)
import type * as T from 'three/webgpu';
import { useNodeAssets, stage } from './node-assets.mts';
export default async (THREE: typeof T) => {
  await useNodeAssets(THREE);
  const { World } = await import('../../src/sim/world.ts');
  const { generateMap, canBuild, pathPoint } = await import('../../src/sim/map.ts');
  const { TowerRenderer } = await import('../../src/render/structures/towers.ts');
  const mods = (process.env.MODS || 'spinup').split(',') as any[];
  const w = new World(generateMap(3), 3), P = { x: 0, z: 0, tx: 0, tz: 0 };
  w.heroEnabled = false;
  pathPoint(w.map.paths[0], 60, P);
  let spot = { x: P.x + P.tz * 9, z: P.z - P.tx * 9 };
  outer: for (let off = 7; off < 14; off += 0.5) for (const sg of [1, -1]) { const x = P.x - P.tz * off * sg, z = P.z + P.tx * off * sg; if (canBuild(w.map, x, z)) { spot = { x, z }; break outer; } }
  const t = w.placeTower({ delivery: (process.env.D || 'bolt') as any, element: (process.env.EL || 'fire') as any, mods, when: 'none', what: 'nova' }, spot.x, spot.z);
  t.level = Number(process.env.LV || 3);
  for (let k = 0; k < 4; k++) { const e = w.spawn(0, 0, 0, 1e4, 58 + k); w.eSpeed[e] = 0; }
  const scene = stage(THREE, 200);
  (scene.children.find((o: any) => o.isMesh) as T.Mesh).position.set(t.x, t.y, t.z);
  const camera = new THREE.PerspectiveCamera(30, 1.2, 0.5, 400);
  const engine: any = { scene, camera, time: { value: 0 }, renderer: { shadowMap: { enabled: false } } };
  const R = new TowerRenderer(engine);
  let now = 0;
  const to = (s: number) => {
    while (now < s) { now += 1 / 60; w.tick(1 / 60); w.drain(); engine.time.value = now; R.sync(w.towers, 1 / 60, now); }
    const yaw = t.aimYaw + 1.2;
    camera.position.set(t.x + Math.sin(yaw) * 15, t.y + 14, t.z + Math.cos(yaw) * 15); camera.lookAt(t.x, t.y + 3.6, t.z); camera.updateMatrixWorld();
    console.log(`[spinup] t=${s} spin ${(t.spin ?? 0).toFixed(2)} heat ${(t.spinHeat ?? 0).toFixed(0)} vent ${(t.vent ?? 0).toFixed(2)}`);
  };
  return { scene, camera, frames: (process.env.T || '0.5,4.5,6.4,7.6').split(',').map(Number).map((s) => ({ t: s, before: () => to(s) })) };
};
