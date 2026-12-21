// Militia post with rigged KayKit knights: idle, mid-stab, hurt.
import type * as T from 'three/webgpu';
import { useNodeAssets, stage } from './node-assets.mts';
export default async (THREE: typeof T) => {
  await useNodeAssets(THREE);
  const { loadUnit } = await import('../../src/render/structures/kit.ts');
  const { MilitiaRenderer } = await import('../../src/render/militia.ts');
  const { generateMap, heightAt } = await import('../../src/sim/map.ts');
  await loadUnit('knight'); await new Promise((r) => setTimeout(r, 10));
  const scene = stage(THREE, 60);
  const mr = new MilitiaRenderer({ scene } as any);
  await new Promise((r) => setTimeout(r, 10));
  const map = generateMap(1);
  const y = heightAt(map, 0, 0); (scene.children[2] as any).position.y = y;
  const so = (x: number, yaw: number) => ({ x, z: 0, yaw, hp: 100, maxHp: 100, respawn: 0, swing: 0, hitT: 0 });
  const post: any = { id: 1, x: 0, z: 0, soldiers: [so(-1.6, 0.4), so(0, 0), so(1.6, -0.4)] };
  const world: any = { posts: [post], map };
  const camera = new THREE.PerspectiveCamera(35, 4 / 3, 0.1, 200); camera.position.set(2, y + 4, 9); camera.lookAt(0, y + 1.3, 0);
  let t = 0;
  const run = (n: number, f: (k: number) => void) => { for (let k = 0; k < n; k++) { f(k); t += 1 / 30; mr.update(world, t, camera); } };
  const frames = [
    { t: 0, before: () => run(20, () => {}) },
    { t: 1, before: () => run(9, (k) => { for (const s of post.soldiers) s.swing = k === 0 ? 0.01 : 1 - k / 9; }) },
    { t: 2, before: () => run(8, () => { for (const s of post.soldiers) { s.swing = 0; s.hitT = 0.3; s.hp = 40; } }) },
  ];
  return { scene, camera, frames };
};
