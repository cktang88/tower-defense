// With the CC0 kit loaded (as in the game), compare the modelled muzzle with src/sim/muzzles.ts per delivery x level.
//   node --import tsx tools/fx-scenes/check-kit-muzzles.mts
import { installGlobals } from '../lightrender/env.mts';
installGlobals();
const THREE = await import('three/webgpu');
const { useNodeAssets } = await import('../structures-scenes/node-assets.mts');
await useNodeAssets(THREE);
const { designTower } = await import('../../src/render/structures/design.ts');
const { instantiate } = await import('../../src/render/structures/towers.ts');
const { MUZZLE, muzzlePose, newPose } = await import('../../src/sim/muzzles.ts');
let worst = 0;
for (const d of ['bolt', 'cannon', 'beam', 'arc'] as const) for (const lv of [1, 3, 5, 7, 10]) {
  const inst = instantiate(designTower({ delivery: d, element: 'fire', mods: [], when: 'none', what: 'recast' } as never, lv), new THREE.MeshBasicMaterial(), false);
  const yaw = 0.7, pitch = d === 'cannon' ? 0.8 : 0.2;
  if (inst.head) inst.head.rotation.y = yaw; if (inst.pitch) inst.pitch.rotation.x = -pitch;
  inst.root.updateMatrixWorld(true);
  const v = inst.muzzle.getWorldPosition(new THREE.Vector3());
  const o = muzzlePose(MUZZLE[d]!, lv, [], 0, 0, 0, yaw, pitch, newPose());
  const e = v.distanceTo(new THREE.Vector3(o.x, o.y, o.z)); worst = Math.max(worst, e);
  console.log(d.padEnd(7), `L${lv}`, 'model', v.toArray().map((n) => n.toFixed(2)).join(','), 'contract', [o.x, o.y, o.z].map((n) => n.toFixed(2)).join(','), 'err', e.toFixed(3));
}
console.log('worst', worst.toFixed(3));
process.exit(0);
