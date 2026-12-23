// three (0.186) works out a material's whole colour for every pixel of the shadow map, only to multiply the shadow by its alpha.
// Ours are solid or cut out by a mask, so that alpha is always one: noise, damage, grain and paint were computed for nothing, and
// writing those shaders (60 ms each for the ground and the bridges) froze the frame that first showed a new land.
import type * as THREE from 'three/webgpu';

/** may the shadow leave the colour out? What cuts holes does so with maskNode, or with maskShadowNode when the hole is made inside colorNode. */
export const solid = (m: THREE.Material): boolean => {
  const n = m as THREE.Material & { map?: unknown; castShadowNode?: unknown };
  return !m.transparent && m.alphaTest === 0 && !m.alphaHash && !n.map && !n.castShadowNode;
};

export function solidShadows(renderer: THREE.WebGPURenderer): void {
  const r = renderer as unknown as { _getShadowNodes?: (m: THREE.Material) => unknown }, get = r._getShadowNodes;
  if (!get) return;
  r._getShadowNodes = (m) => {
    const n = m as THREE.Material & { colorNode?: unknown }, colour = n.colorNode;
    if (!colour || !solid(m)) return get.call(r, m);
    n.colorNode = null;
    try { return get.call(r, m); } finally { n.colorNode = colour; }
  };
}
