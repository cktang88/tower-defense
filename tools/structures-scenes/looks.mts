// The looks won with Goals: every banner on the fortress, or with TOWERS=1 every metal on two towers.
//   LR_ACES=1 [TOWERS=1] node --import tsx tools/lightrender/shot.mts tools/structures-scenes/looks.mts out.png 320 300
import type * as T from 'three/webgpu';
import { useNodeAssets, stage } from './node-assets.mts';
export default async (THREE: typeof T) => {
  await useNodeAssets(THREE);
  const { Looks } = await import('../../src/render/looks.ts');
  const { FINISHES } = await import('../../src/game/goals.ts');
  const scene = stage(THREE), looks = new Looks(), camera = new THREE.PerspectiveCamera(30, 320 / 300, 0.5, 400);
  if (process.env.TOWERS) {
    const { buildTowerPreview } = await import('../../src/render/structures/towers.ts');
    [['bolt', 'fire'], ['cannon', 'frost']].forEach(([delivery, element], i) => { const p = buildTowerPreview({ delivery, element, mods: [], when: 'none', what: 'nova' } as never, 6); for (let k = 0; k < 20; k++) p.userData.update(0.05, 5); p.position.x = i * 7 - 3.5; p.rotation.y = 0.9; scene.add(p); });
    camera.position.set(0, 15, 24); camera.lookAt(0, 3, 0);
    return { scene, camera, frames: Object.keys(FINISHES).map((finish, t) => ({ t, before: () => { looks.apply({ banner: 'oxblood', finish }, null); } })) };
  }
  const { buildFortress } = await import('../../src/render/structures/fortress.ts');
  const f = buildFortress({ scene, renderer: { shadowMap: { enabled: false } } } as never, 0, 0, 0);
  for (let k = 0; k < 20; k++) f.update(0.05, 10 + k * 0.05, 1);
  camera.position.set(22, 20, 40); camera.lookAt(0, 6, 0);
  const root = scene.getObjectByName('fortress')!;
  return { scene, camera, frames: ['oxblood', 'bone', 'frost', 'void', 'gold', 'dawn', 'oxblood'].map((banner, t) => ({ t, before: () => { console.log(banner, looks.apply({ banner, finish: 'forged' }, root)); } })) };
};
