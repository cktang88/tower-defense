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

/** a copy of the shadow material `from` as three (0.186, Renderer.renderObject) lends it to an object of material `of`. Every value must be the
 *  very same, null and false too: they are in the key by which three finds a shader again (tests/hitches.test.ts draws one and compares) */
export function shadowCopy(renderer: THREE.WebGPURenderer, from: THREE.Material, of: THREE.Material): THREE.Material {
  const f = from as any, m = of as any, own = new f.constructor().copy(f), n = (renderer as any)._getShadowNodes(m);
  own.isShadowPassMaterial = true; own.name = f.name;
  own.positionNode = n.positionNode ?? m.positionNode ?? f.positionNode; own.colorNode = n.colorNode ?? f.colorNode; own.depthNode = n.depthNode ?? f.depthNode;
  for (const k of ['alphaTest', 'alphaMap', 'displacementMap', 'displacementScale', 'displacementBias']) own[k] = m[k];
  own.transparent = m.transparent || m.transmission > 0 || (m.transmissionNode && m.transmissionNode.isNode) || (m.backdropNode && m.backdropNode.isNode);
  own.side = m.shadowSide ?? [1, 0, 2][m.side]; // front, back, both: the far side casts the shadow
  return own;
}
