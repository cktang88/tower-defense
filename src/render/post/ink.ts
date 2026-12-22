// Per-object "ink" mask for the post stack. Gameplay actors (enemies, towers, militia,
// fortress) are tagged with `markInk(object, weight)`; every opaque draw writes that weight into
// the `mask` MRT attachment, so post can outline actors and grade them apart from the terrain.
// Transparent draws (particles, decals, rings, bars) leave that alone and add how much of the pixel they cover to a channel of
// their own: they have no depth, so the steady pass (steady.ts) must not look for them where the land behind them was.
import * as THREE from 'three/webgpu';
import { clamp, float, max, output, uniform, vec4 } from 'three/tsl';

type N = any;

/** ink weights by role; the post stack reads >0 as "gameplay actor" */
export const INK = { enemy: 1, ally: 0.85, structure: 0.7 } as const;

/** Tag an object (and its whole subtree) as a gameplay actor. `weight` 0 opts a subtree back out. */
export function markInk(object: THREE.Object3D, weight: number): void {
  object.userData.ink = weight;
}

/** Tag what goes its own way every frame (shots, thrown rocks: solid too), or, with false, what see-through things stay with the land (the scenery) */
export function markQuick(object: THREE.Object3D, quick: boolean): void { object.userData.quick = quick; }
/** solid things are not quick unless they say so, see-through ones are */
export const quickOf = (o: THREE.Object3D | null, unsaid: number): number => {
  for (let p = o; p; p = p.parent) if (p.userData.quick !== undefined) return p.userData.quick ? 1 : 0;
  return unsaid;
};
const quickSolid: N = (uniform(0) as N).onObjectUpdate((frame: N) => quickOf(frame.object, 0));
const quickClear: N = (uniform(1) as N).onObjectUpdate((frame: N) => quickOf(frame.object, 1));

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
 * MRT value node for the `mask` attachment: (ink, lit, quick, 1) for opaque materials, (0, 0, cover, 0) for see-through ones.
 * The attachment blends as `one, one minus alpha` whatever the material does (maskBlend), so an opaque draw replaces what was
 * there and smoke or sparks add their cover without erasing an actor's mask.
 */
class OpaqueMaskNode extends THREE.Node {
  constructor() { super('vec4'); }
  setup(builder: N): N {
    const m = builder.material as THREE.Material | null;
    if (!m) return vec4(0);
    if (!m.transparent) return vec4(inkU, float((m as N).lights === false ? 0 : 1), quickSolid, 1);
    const o: N = output, light: N = max(o.r, max(o.g, o.b)), custom = m.blending === THREE.CustomBlending && m.blendSrc === THREE.OneFactor;
    const cover: N = m.blending === THREE.AdditiveBlending ? (m.premultipliedAlpha ? light : light.mul(o.a)) : custom || m.premultipliedAlpha ? max(light, o.a) : o.a;
    return (vec4 as N)(0, 0, clamp(cover.mul(3), 0, 1).mul(quickClear), 0);
  }
}
/** how the mask attachment blends */
export function maskBlend(): THREE.BlendMode {
  const b = new THREE.BlendMode(THREE.CustomBlending) as N;
  b.blendSrc = b.blendSrcAlpha = THREE.OneFactor; b.blendDst = b.blendDstAlpha = THREE.OneMinusSrcAlphaFactor; b.blendEquation = b.blendEquationAlpha = THREE.AddEquation;
  return b;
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
