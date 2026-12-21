// The archetype builds side by side (docs/design/archetypes.md): close up, then at the gameplay camera.
//   node --import tsx tools/lightrender/shot.mts tools/structures-scenes/archetypes.mts out.png 960 540
// SET="cannon:longshot;cannon:spinup" picks other builds, LV the level, PHASE the Spin-Up clock (0-2 wind up, 2-6 heat, 6-7 vent).
import type * as T from 'three/webgpu';
import { useNodeAssets, stage } from './node-assets.mts';
import { gameplayCamera, projectedPx } from '../lightrender/metrics.mts';
const DEF = 'bolt:;bolt:longshot;bolt:rail;bolt:longshot,rail;bolt:spinup;bolt:serrated,catalyst;bolt:hex';
export default async (THREE: typeof T) => {
  await useNodeAssets(THREE);
  const { buildTowerPreview } = await import('../../src/render/structures/towers.ts');
  const els = (process.env.EL || 'arcane,frost,lightning,gravity,fire,poison,arcane').split(',');
  const set = (process.env.SET || DEF).split(';').map((x) => x.split(':'));
  const lv = Number(process.env.LV || 3), phase = Number(process.env.PHASE || 5);
  const scene = stage(THREE);
  const cam = gameplayCamera();
  set.forEach(([d, m], i) => {
    const mods = (m || '').split(',').filter(Boolean);
    const p = buildTowerPreview({ delivery: d, element: els[i % els.length], mods, when: 'none', what: 'nova' } as never, lv);
    for (let k = 0; k < 20; k++) p.userData.update(0.05, phase);
    p.position.x = (i - (set.length - 1) / 2) * 9; p.rotation.y = Number(process.env.YAW ?? 0.9);
    scene.add(p);
    const px = projectedPx(p, cam);
    console.log(`[archetypes] ${d} [${mods}] ${px.w.toFixed(0)}x${px.h.toFixed(0)} px at the gameplay camera`);
  });
  const camera = new THREE.PerspectiveCamera(30, 16 / 9, 0.5, 600);
  const close = () => { camera.fov = 30; camera.position.set(0, 24, set.length * 9.4); camera.lookAt(0, 3.4, 0); camera.updateProjectionMatrix(); };
  const far = () => { camera.fov = 50; camera.position.copy(cam.position).multiplyScalar(Number(process.env.FAR || 1)); camera.quaternion.copy(cam.quaternion); camera.updateProjectionMatrix(); };
  close();
  return { scene, camera, frames: [{ t: 0, before: close }, { t: 1, before: far }] };
};
