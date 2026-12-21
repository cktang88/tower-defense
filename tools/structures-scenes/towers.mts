// Every delivery x level, close up and at gameplay distance. Frame 1: close, frame 2: game camera.
//   node --import tsx tools/lightrender/shot.mts tools/structures-scenes/towers.mts out.png 960 540
import type * as T from 'three/webgpu';
import { useNodeAssets, stage } from './node-assets.mts';
export default async (THREE: typeof T) => {
  await useNodeAssets(THREE);
  const { buildTowerPreview } = await import('../../src/render/structures/towers.ts');
  const { gameplayCamera } = await import('../lightrender/metrics.mts');
  const D = (process.env.D || 'bolt,cannon,beam,arc,nova,mine,summon,meteor').split(',');
  const LV = (process.env.LV || '1,5,10').split(',').map(Number);
  const el = (process.env.EL || 'fire,frost,lightning,poison,arcane,fire,frost,lightning').split(',');
  const scene = stage(THREE);
  const all: any[] = [];
  D.forEach((d, i) => LV.forEach((lv, j) => {
    const p = buildTowerPreview({ delivery: d, element: el[i % el.length], mods: [], when: 'none', what: 'nova' } as never, lv);
    if (D.length === 1) p.position.set((j - (LV.length - 1) / 2) * 7, 0, 0);
    else p.position.set((i - (D.length - 1) / 2) * 9, 0, (j - (LV.length - 1) / 2) * 13);
    p.rotation.y = Number(process.env.YAW || 0);
    scene.add(p); all.push(p);
  }));
  for (let k = 0; k < 40; k++) for (const p of all) p.userData.update(0.05, k * 0.05);
  for (const p of all) p.userData.update(1, 0); // settle: aim straight ahead (+z)
  const camera = new THREE.PerspectiveCamera(32, 16 / 9, 0.5, 600);
  const close = () => { if (D.length === 1) { const a = Number(process.env.ORBIT || 0); camera.position.set(Math.sin(a) * 26, 10, Math.cos(a) * 26); camera.lookAt(0, 4, 0); } else { camera.position.set(0, 34, 78); camera.lookAt(0, 3, 0); } camera.updateProjectionMatrix(); };
  const far = () => { const g = gameplayCamera(new THREE.Vector3(0, 0, 0)); camera.fov = g.fov; camera.position.copy(g.position); camera.quaternion.copy(g.quaternion); camera.updateProjectionMatrix(); };
  close();
  let calls = 0; scene.traverse((o: any) => { if (o.isMesh && o.visible) calls++; });
  console.log(`[towers] ${all.length} towers, ${calls} visible meshes (~${(calls / all.length).toFixed(1)} draw calls per tower before shadows)`);
  return { scene, camera, frames: [{ t: 0, before: close }, { t: 1, before: () => { camera.fov = 32; far(); } }] };
};
