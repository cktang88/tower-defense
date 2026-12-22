// Fewer draw calls for things built from many small meshes: the parts of one rigid piece that share a material become one mesh.
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Merge the direct child meshes of `parent` that share material, shadow and userData.st. `keep`: parts animated on their own. */
export function mergeParts(parent: THREE.Object3D, keep: ReadonlySet<THREE.Object3D> = new Set()): number {
  const groups = new Map<string, THREE.Mesh[]>(), ids = new Map<unknown, number>(), id = (o: unknown) => { let n = ids.get(o); if (n === undefined) ids.set(o, (n = ids.size)); return n; };
  for (const c of parent.children) {
    const m = c as THREE.Mesh;
    if (!m.isMesh || keep.has(m) || m.children.length || Array.isArray(m.material)) continue;
    const names = Object.keys(m.geometry.attributes).filter((k) => k !== 'uv' || (m.material as THREE.MeshStandardMaterial).map).sort().join();
    const key = [id(m.material), m.castShadow, m.receiveShadow, id(m.userData.st), names, m.renderOrder].join('|');
    const g = groups.get(key); if (g) g.push(m); else groups.set(key, [m]);
  }
  let saved = 0;
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const flat = list.some((m) => !m.geometry.index), geos = list.map((m) => {
      const g = flat && m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      if (!(m.material as THREE.MeshStandardMaterial).map) g.deleteAttribute('uv');
      m.updateMatrix();
      return g.applyMatrix4(m.matrix);
    });
    const one = mergeGeometries(geos, false);
    geos.forEach((g) => g.dispose());
    if (!one) continue;
    const first = list[0], mesh = new THREE.Mesh(one, first.material);
    mesh.castShadow = first.castShadow; mesh.receiveShadow = first.receiveShadow; mesh.renderOrder = first.renderOrder; mesh.name = `${parent.name || 'part'}-merged`;
    mesh.userData = { ...first.userData };
    for (const m of list) { parent.remove(m); m.geometry.dispose(); }
    parent.add(mesh);
    saved += list.length - 1;
  }
  return saved;
}
