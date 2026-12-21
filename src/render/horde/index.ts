// Horde rendering: instanced, vertex-animated enemy models + status overlays.
import * as THREE from 'three/webgpu';
import { getModel } from './models';
import { makeTypeMaterial, hordeTime } from './material';

export { HordeRenderer } from './HordeRenderer';
export { getModel, MODEL_COUNT } from './models';
export { hordeTime } from './material';
export { RENDER_SCALE } from './scale';

/**
 * Single animated model for the codex UI. Animation runs off the shared `hordeTime` uniform
 * (advanced by HordeRenderer.update, or set `hordeTime.value` yourself on a standalone page).
 * `alt` shows the alternate look (act-3 warlord). Returned object: a Mesh at origin, feet on y=0, facing +Z, real-world size (metres).
 */
export function buildEnemyPreview(type: number, alt = false): THREE.Object3D {
  const m = getModel(type);
  const g = new THREE.InstancedBufferGeometry();
  g.index = m.geom.index;
  for (const k of Object.keys(m.geom.attributes)) g.setAttribute(k, m.geom.attributes[k]);
  const one = (a: number[]) => new THREE.InstancedBufferAttribute(new Float32Array(a), 4);
  g.setAttribute('iPos', one([0, -m.spec.hover * 0.6, 0, 0]));
  g.setAttribute('iMot', one([1, 0, 0, 0]));
  g.setAttribute('iSt', one([0, 0, 0, 0]));
  g.setAttribute('iTint', one([0, 0, 0.5, 0]));
  g.setAttribute('iElite', one([0, 0, 0, 0]));
  g.setAttribute('iX', one([0, alt ? 1 : 0, 0, 0]));
  g.instanceCount = 1;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, m.height * 0.5, 0), m.height);
  const mesh = new THREE.Mesh(g, makeTypeMaterial({ spec: m.spec, height: m.height, preview: true }));
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  mesh.name = `enemy-preview-${type}`;
  mesh.userData.height = m.height;
  return mesh;
}
void hordeTime;
