// Smelter (kit forge) from two sides.
import type * as T from 'three/webgpu';
import { useNodeAssets, stage } from './node-assets.mts';
export default async (THREE: typeof T) => {
  await useNodeAssets(THREE);
  const { EconomyRenderer } = await import('../../src/render/economy.ts');
  const { generateMap, heightAt } = await import('../../src/sim/map.ts');
  const scene = stage(THREE, 60);
  const er = new EconomyRenderer({ scene } as any);
  const map = generateMap(1);
  const world: any = { smelters: [{ id: 1, x: 0, z: 0 }], map };
  er.update(world, 0);
  const y = heightAt(map, 0, 0); (scene.children[2] as any).position.y = y;
  const camera = new THREE.PerspectiveCamera(40, 4 / 3, 0.1, 200);
  const at = (a: number) => () => { camera.position.set(Math.sin(a) * 14, y + 8, Math.cos(a) * 14); camera.lookAt(0, y + 1.5, 0); };
  return { scene, camera, frames: [0, 2.4].map((a) => ({ t: a, before: at(a) })) };
};
