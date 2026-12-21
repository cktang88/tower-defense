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
  const cp = (process.env.CAM || "30,34,52,0,6,0").split(",").map(Number);
  camera.position.set(cp[0], cp[1], cp[2]); camera.lookAt(cp[3], cp[4], cp[5]);
  const at = (lives: number) => () => { for (let k = 0; k < 60; k++) f.update(0.05, 10 + k * 0.05, lives); };
  return { scene, camera, frames: (process.env.LIVES || "1,0.6,0.3,0.05").split(",").map(Number).map((l) => ({ t: l, before: at(l) })) };
};
