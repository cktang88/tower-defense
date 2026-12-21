// Contact sheet of kit pieces (KIT=prefix filter, e.g. KIT=k_), each scaled to ~4 m, 8 per row, with sizes logged.
import type * as T from 'three/webgpu';
import { useNodeAssets, stage } from './node-assets.mts';
export default async (THREE: typeof T) => {
  await useNodeAssets(THREE);
  const { KIT_IDS, kit, kitAdd } = await import('../../src/render/structures/kit.ts');
  const { GeoBuilder } = await import('../../src/render/structures/geo.ts');
  const { structureMaterial } = await import('../../src/render/structures/materials.ts');
  const ids = KIT_IDS.filter((id) => id.startsWith(process.env.KIT ?? ''));
  const scene = stage(THREE, 200);
  const b = new GeoBuilder(1);
  ids.forEach((id, i) => {
    const k = kit(id); if (!k) { console.log('missing', id); return; }
    console.log(id.padEnd(20), k.size.toArray().map((v) => v.toFixed(2)).join(' x '));
    kitAdd(b, id, (i % 8 - 3.5) * 6, 0, Math.floor(i / 8) * 6, 0.5, { w: 4 });
  });
  const m = new THREE.Mesh(b.build(), structureMaterial()); m.userData.st = {}; scene.add(m);
  const rows = Math.ceil(ids.length / 8);
  const camera = new THREE.PerspectiveCamera(35, 16 / 9, 0.5, 500);
  camera.position.set(0, 28 + rows * 4, rows * 3 + 34); camera.lookAt(0, 0, rows * 2.5);
  return { scene, camera };
};
