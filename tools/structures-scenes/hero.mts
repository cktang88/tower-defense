// Foundry golem hero (kit rocks): idle and mid-slam, from the front quarter.
import type * as T from 'three/webgpu';
import { useNodeAssets, stage } from './node-assets.mts';
export default async (THREE: typeof T) => {
  await useNodeAssets(THREE);
  const { HeroRenderer } = await import('../../src/render/hero.ts');
  const scene = stage(THREE, 60);
  const hr = new HeroRenderer({ scene, quality: 'high' } as any);
  const h: any = { x: 0, y: 0, z: 0, yaw: 0.5, tx: 0, tz: 0, hp: 100, maxHp: 100, respawn: 0, walking: false, slamAnim: 0 };
  const camera = new THREE.PerspectiveCamera(35, 4 / 3, 0.1, 200); camera.position.set(4, 5, 12); camera.lookAt(0, 2.6, 0);
  const frames = [0, 0.7, 0.3].map((s) => ({ t: s, before: () => { h.slamAnim = s; for (let k = 0; k < 10; k++) hr.update(h, 0.1, k * 0.1, false); } }));
  return { scene, camera, frames };
};
