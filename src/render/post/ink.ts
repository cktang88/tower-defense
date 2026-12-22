// Per-object "ink" mask for the post stack. Gameplay actors (enemies, towers, militia,
// fortress) are tagged with `markInk(object, weight)`; every opaque draw writes that weight into
// the `mask` MRT attachment, so post can outline actors and grade them apart from the terrain.
// Transparent draws (particles, decals, rings, bars) write nothing (see OpaqueMaskNode).
import * as THREE from 'three/webgpu';
import { uniform, vec4, float, output } from 'three/tsl';

type N = any;

/** ink weights by role; the post stack reads >0 as "gameplay actor" */
export const INK = { enemy: 1, ally: 0.85, structure: 0.7 } as const;

/** Tag an object (and its whole subtree) as a gameplay actor. `weight` 0 opts a subtree back out. */
export function markInk(object: THREE.Object3D, weight: number): void {
  object.userData.ink = weight;
}

function inkOf(o: THREE.Object3D | null | undefined): number {
  for (let p = o; p; p = p.parent) {
    const v = p.userData.ink;
    if (v !== undefined) return v as number;
  }
  return 0;
}

/** per-draw uniform: walks up to the nearest tagged ancestor (a handful of parents, per object, per frame) */
export const inkU: N = (uniform(0) as N).onObjectUpdate((frame: N) => inkOf(frame.object));

/**
 * MRT value node for the `mask` attachment: (ink, lit, 0, 0) for opaque materials and vec4(0) for
 * transparent ones. With MaterialBlending on the attachment a zero source keeps the destination
 * for normal, additive and premultiplied blending, so smoke and sparks never erase an actor's mask.
 */
class OpaqueMaskNode extends THREE.Node {
  constructor() { super('vec4'); }
  setup(builder: N): N {
    const m = builder.material as THREE.Material | null;
    if (!m || m.transparent) return vec4(0);
    const lit = (m as N).lights === false ? 0 : 1;
    return vec4(inkU, float(lit), 0, 0);
  }
}

export function maskNode(): N {
  return new OpaqueMaskNode();
}

/**
 * Materials that set `fragmentNode` (the custom FX shaders) skip three's MRT wiring and only write
 * attachment 0, which WebGL2 rejects ("active draw buffers with missing fragment shader outputs")
 * and WebGPU fails to validate. Route their colour through `output` and return the active MRT so
 * every attachment gets a value. Installed once by the post stack; a no-op without MRT.
 */
let patched = false;
export function patchFragmentNodeMRT(): void {
  if (patched) return;
  patched = true;
  const proto = (THREE.NodeMaterial as N).prototype;
  const orig = proto.setupOutput;
  proto.setupOutput = function (this: N, builder: N, node: N) {
    const res = orig.call(this, builder, node);
    if (this.fragmentNode == null || !builder.renderer?.getRenderTarget?.()) return res;
    const m = builder.renderer.getMRT?.();
    if (!m || res?.isOutputStructNode) return res;
    output.assign(res);
    return m;
  };
}
