// Haze on see-through things. three mixes the haze colour into every pixel a material covers. On an additive or
// premultiplied material that ADDS haze over the whole quad, also where the effect itself is empty: a pale rectangle round
// every flame, bullet and sign. Here such a material fades out with distance, and takes on haze only as far as it covers.
// It counts for every node material there is (rollshade's too), worked out per corner instead of per pixel.
import * as THREE from 'three/webgpu';
import { fog, varying, vec4 } from 'three/tsl';

type N = any;

/** haze colour times amount, and the amount */
const PARTS = new WeakMap<object, N>();

/** the scene's haze node; use this instead of three's fog() */
export function haze(colour: N, amount: N): N {
  const node: N = fog(colour, amount);
  PARTS.set(node, varying(vec4(colour.mul(amount), amount)));
  return node;
}

/** what a material's blending does with its colour: 'add' only ever adds, 'over' adds its colour and hides by its alpha */
export function blendKind(m: THREE.Material): 'add' | 'over' | 'mix' {
  if (m.blending === THREE.AdditiveBlending) return 'add';
  if (m.blending === THREE.CustomBlending && m.blendSrc === THREE.OneFactor) return m.blendDst === THREE.OneFactor ? 'add' : 'over';
  return 'mix';
}

const proto = THREE.NodeMaterial.prototype as N, usual = proto.setupFog;
proto.setupFog = function (this: THREE.Material, builder: N, out: N): N {
  const kind = blendKind(this), h = builder.fogNode && PARTS.get(builder.fogNode);
  if (!h || kind === 'mix') return usual.call(this, builder, out);
  const o: N = vec4(out).toVar(), left: N = h.w.oneMinus();
  return kind === 'add' ? vec4(o.rgb.mul(left), o.a) : vec4(o.rgb.mul(left).add(h.rgb.mul(o.a)), o.a);
};
