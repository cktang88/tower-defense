// Fortress damage states side by side: full lives, 60 %, 30 %, 5 %.
//   node --import tsx tools/lightrender/shot.mts tools/structures-scenes/fortress.mts out.png 640 420
import type * as T from 'three/webgpu';
import { useNodeAssets, stage } from './node-assets.mts';
export default async (THREE: typeof T) => {
  await useNodeAssets(THREE);
  const { buildFortress } = await import('../../src/render/structures/fortress.ts');
  const scene = stage(THREE);
  const PH = 4.9;
  const plat = new THREE.Mesh(new THREE.BoxGeometry(60, PH, 41.5), new THREE.MeshStandardNodeMaterial({ color: 0x5a5244, roughness: 1 }));
  plat.position.set(0, PH / 2, 11.5 - 41.5 / 2); scene.add(plat);
  const engine = { scene, renderer: { shadowMap: { enabled: false } } } as any;
  const f = buildFortress(engine, 0, PH, 0);
  const camera = new THREE.PerspectiveCamera(40, 640 / 420, 0.5, 400);
  camera.position.set(30, 34, 52); camera.lookAt(0, 6, 0);
  const at = (lives: number) => () => { for (let k = 0; k < 60; k++) f.update(0.05, 10 + k * 0.05, lives); };
  return { scene, camera, frames: [1, 0.6, 0.3, 0.05].map((l) => ({ t: l, before: at(l) })) };
};
