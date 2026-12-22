// Foundry golem: bare idle, holding, mid-slam, Hold the Line, and one frame per element growing on him.
//   ZOOM=out for the size he has in play
import type * as T from 'three/webgpu';
import { useNodeAssets, stage } from './node-assets.mts';
export default async (THREE: typeof T) => {
  await useNodeAssets(THREE);
  const { HeroRenderer } = await import('../../src/render/hero.ts');
  const scene = stage(THREE, 60);
  const hr = new HeroRenderer({ scene, quality: 'high' } as any);
  const base: any = { x: 0, y: 0, z: 0, yaw: 0.25, tx: 0, tz: 0, hp: 100, maxHp: 100, respawn: 0, walking: false, slamAnim: 0, engaged: 0, hold: 0, wallYaw: 0.25, element: 'arcane', route: [] };
  const far = process.env.ZOOM === 'out';
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 200); camera.position.set(far ? 8 : 4, far ? 22 : 6, far ? 24 : 15); camera.lookAt(0, 2.4, 0);
  const looks: any[] = [{}, { engaged: 6, element: 'fire' }, { slamAnim: 0.6, element: 'frost' }, { hold: 5, engaged: 9, element: 'poison' }, { element: 'lightning', tx: 9, tz: 12, route: [4, 3, 9, 12] }, { element: 'gravity', engaged: 3 }];
  const frames = looks.map((l, k) => ({ t: k, before: () => { const h = { ...base, ...l }; for (let i = 0; i < 25; i++) hr.update(h, 0.1, k + i * 0.1, false); } }));
  return { scene, camera, frames };
};
