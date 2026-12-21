// Shared TSL helpers.
import { clamp, float, max, min, uniform } from 'three/tsl';

/**
 * Global additive budget (set each frame by FxRenderer from on-screen effect load): every additive FX
 * material multiplies its output by this so a busy screen cannot white out.
 */
export const addGain = uniform(1);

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

/**
 * Hue-preserving HDR cap: scales the colour down so its brightest channel is at most `lim`. Keeps additive
 * stacks from clipping to white and blowing out the bloom.
 */
export function capHDR(col: In, lim: In): In {
  const m = max(max(col.x, col.y), max(col.z, 0.0001));
  return col.mul(min(float(1), float(lim).div(m)));
}
