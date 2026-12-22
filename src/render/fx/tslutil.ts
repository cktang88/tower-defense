// Shared TSL helpers.
import type { Node } from 'three/webgpu';
import { abs, clamp, float, max, min, uniform } from 'three/tsl';

/**
 * Global additive budget (set each frame by FxRenderer from on-screen effect load): every additive FX
 * material multiplies its output by this so a busy screen cannot white out.
 */
export const addGain = uniform(1);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type In = any;
type F = Node<'float'>;

/**
 * smoothstep that is defined for either edge order (GLSL smoothstep is undefined when edge0 >= edge1, and
 * SwiftShader / some drivers really do return garbage for it).
 */
export function ss(e0: In, e1: In, x: In): In {
  const t = clamp(float(x).sub(e0).div(float(e1).sub(e0)), 0, 1);
  return t.mul(t).mul(float(3).sub(t.mul(2)));
}

// The border of a drawn piece. Whatever an effect shows must be exactly nothing in the outer 3% of its quad, or the quad itself
// shows: exp(-4 r) still has 2% at the border, and noise can push a soft edge past it. tests/quad-edges.test.ts checks every kind.
// r runs from 0 in the middle to 1 at the border.

/** for glows, smoke and flames: hardly touches the middle, then rounds off to nothing, slowly enough that no disc shows */
export function rim(r: In): F {
  const q = float(r).div(0.94), q2 = q.mul(q), w = float(1).sub(q2.mul(q2)).max(0);
  return w.mul(w);
}
/** for drawn shapes that need their full strength up to 0.86 */
export function hem(r: In): F { return ss(0.94, 0.86, r); }
/** hem() along the four sides of a square piece: c = uv() - 0.5 */
export function pane(c: In): F { return hem(max(abs(c.x as In), abs(c.y as In) as In).mul(2)); }
/** A shape that reaches its border is drawn on a piece this much larger, so it keeps its size: corners times PAD, uv() - 0.5 times PAD */
export const PAD = 1.08;

/**
 * Hue-preserving HDR cap: scales the colour down so its brightest channel is at most `lim`. Keeps additive
 * stacks from clipping to white and blowing out the bloom.
 */
export function capHDR(col: In, lim: In): In {
  const m = max(max(col.x, col.y), max(col.z, 0.0001));
  return col.mul(min(float(1), float(lim).div(m)));
}
