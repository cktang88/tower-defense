// Baked animation manifest (public/assets/anim/manifest.json) and frame addressing. Pure TS.
import type { ClipRole } from './gait';

export interface ClipMeta {
  role: ClipRole;
  /** first texture row of the clip */
  start: number;
  /** rows in the clip; loops repeat their first pose as the last row, so frame lerps never wrap */
  frames: number;
  loop: boolean;
  /** locomotion cycle (phase-aligned: phase 0 = left heel strike) */
  cycle?: boolean;
  /** one-shot / non-contact loop duration in seconds at rate 1 (already includes the per-type retime) */
  duration?: number;
  /** stride (m per cycle) per metre of model height; distance-matched playback uses it */
  strideN?: number;
  /** heel-strike phases (0..1) for footfall events */
  footfalls?: number[];
  /** per-frame contact flags and ankle positions (model-height units, root space): used by the no-slide test */
  contactL?: number[];
  contactR?: number[];
  ankles?: number[][];
  drift?: number;
  source?: string;
  credit?: string;
}

export interface TypeAnim {
  rig: string;
  bin: string;
  joints: number;
  rows: number;
  /** texture width in texels = joints × 3 */
  width: number;
  jointNames: string[];
  /** rest-pose model height in glTF units: scale the mesh by renderHeight / modelHeight */
  modelHeight: number;
  hipFrac: number;
  renderHeight: number;
  clips: Partial<Record<ClipRole, ClipMeta>>;
}

export interface AnimManifest { version: number; format: string; types: Record<string, TypeAnim> }

/** Float texture row for a clip at phase u (0..1). Loops: u wraps. One-shots: clamps to the last pose. */
export function clipRow(c: ClipMeta, u: number): number {
  const n = c.frames - 1;
  if (n <= 0) return c.start;
  const w = c.loop ? u - Math.floor(u) : Math.min(1, Math.max(0, u));
  return c.start + Math.min(n - 1e-4, w * n);
}
