// The barricade at full, 55 % and 15 % health.
import type * as T from 'three/webgpu';
import { useNodeAssets, stage } from './node-assets.mts';
export default async (THREE: typeof T) => {
  await useNodeAssets(THREE);
  const { BarricadeRenderer } = await import('../../src/render/barricades.ts');
  const { jobs } = await import('../../src/perf/scheduler.ts');
  const { generateMap, heightAt } = await import('../../src/sim/map.ts');
  const scene = stage(THREE, 60);
  const br = new BarricadeRenderer({ scene } as any);
  const map = generateMap(1);
  const world: any = { barricades: [{ id: 1, x: 0, z: 0, yaw: 0.3, hp: 400, maxHp: 400, hitT: 0, atk: 0 }], map };
  const y = heightAt(map, 0, 0); (scene.children.at(-1) as any).position.y = y;
  const camera = new THREE.PerspectiveCamera(40, 4 / 3, 0.1, 200); camera.position.set(8, y + 6, 11); camera.lookAt(0, y + 1, 0);
  const frames = [400, 220, 60].map((hp) => ({ t: hp, before: () => { world.barricades[0].hp = hp; br.update(world, 0); jobs.frame('loading', 1e6); br.update(world, 0); } }));
  return { scene, camera, frames };
};
