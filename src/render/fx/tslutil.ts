// Shared TSL helpers.
import { clamp, float } from 'three/tsl';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type In = any;

/**
 * smoothstep that is defined for either edge order (GLSL smoothstep is undefined when edge0 >= edge1, and
 * SwiftShader / some drivers really do return garbage for it).
 */
export function ss(e0: In, e1: In, x: In): In {
  const t = clamp(float(x).sub(e0).div(float(e1).sub(e0)), 0, 1);
  return t.mul(t).mul(float(3).sub(t.mul(2)));
}
