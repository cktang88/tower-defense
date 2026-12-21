// Area-tower (nova / mine / summon / meteor) emitter + aim contract between the sim, the tower models (src/render/structures) and the FX
// (src/render/fx). Every delivery says WHERE on its model things come out and HOW the model faces its aim,
// so the sim can emit from that point and the FX can draw from it. Pure maths: no three, no randomness.
//
// Frame: tower-local metres, measured from the tower base (t.x, t.y, t.z). `fwd` runs along the facing
// yaw (yaw 0 = +z, the sim's atan2(dx, dz) convention), `side` is to the right of it, `up` is +y.
// The table is sampled from the real models (tools/structures-muzzles.mts); tests/muzzles-area.test.ts
// checks it still matches design.muzzle, so a model rebuild that moves the emitter shows up as a test failure.
//
// The projectile towers (bolt / cannon / beam / arc) have their own contract in src/sim/muzzles.ts;
// this file holds the area towers. Add an entry rather than special-casing a delivery elsewhere.
import type { DeliveryId } from './components';

/** levels the rig table is sampled at (tools/structures-muzzles.mts) */
export const RIG_LEVELS = [1, 3, 5, 7, 9, 10] as const;
type Row = readonly [number, number, number, number, number, number];

export interface Emitter {
  /** which part of the model emits (documentation for the structures agent) */
  part: string;
  /** rest emitter per RIG_LEVELS, tower-local (aimYaw 0, model rest pitch): forward and up from the base */
  fwd: Row; up: Row;
  /**
   * how the model shows its aim:
   * - 'turret': the head yaws to t.aimYaw (and pitches where it has a pitch rig)
   * - 'body': the whole model is turned to t.aimYaw (the kennel door faces the road)
   * - 'none': radially symmetric (the obelisk); fwd is 0
   */
  facing: 'turret' | 'body' | 'none';
  /** emitter rides a pitch group: pivot (fwd, up per level), barrel length, and the model's pitch rule */
  pitch?: { fwd: Row; up: Row; barrel: Row; bias: number; min: number; max: number };
}

// Regenerate from `node --import tsx tools/structures-muzzles.mts` when the models change.
export const MUZZLES: Partial<Record<DeliveryId, Emitter>> = {
  /** the pyramidion crystal on top of the obelisk; the ground ring starts at the obelisk foot */
  nova: { part: 'obelisk crystal', facing: 'none', fwd: [0, 0, 0, 0, 0, 0], up: [7.1, 8.11, 9.81, 10.53, 11.83, 12.12] },
  /** the end of the press's output chute: mines leave here and arc onto the road */
  mine: { part: 'launcher chute lip', facing: 'turret', fwd: [1.71, 1.89, 2.08, 2.28, 2.48, 2.59], up: [1.96, 2.61, 3.95, 4.35, 5.33, 5.46] },
  /** the kiln mouth / kennel door: familiars step out of it */
  summon: { part: 'crypt portal (arch gate)', facing: 'body', fwd: [1.1, 1.17, 1.23, 1.3, 1.36, 1.4], up: [1.45, 1.62, 2.31, 2.46, 3.17, 3.25] },
  /** the telescope lens: the sigil goes up from here. The tube pitches skyward (design.ts meteor pitch rule). */
  meteor: {
    part: 'telescope lens', facing: 'turret', fwd: [2.36, 2.61, 2.87, 3.14, 3.42, 3.57], up: [4.55, 5.49, 7.14, 7.77, 8.98, 9.21],
    pitch: { fwd: [0.12, 0.13, 0.14, 0.16, 0.17, 0.18], up: [4.55, 5.49, 7.14, 7.77, 8.98, 9.21], barrel: [2.24, 2.48, 2.72, 2.98, 3.25, 3.39], bias: 0.75, min: 0.5, max: 1.25 },
  },
};

export interface Vec3 { x: number; y: number; z: number }

function lerpRow(r: Row, level: number) {
  const L = RIG_LEVELS;
  if (level <= L[0]) return r[0];
  for (let i = 1; i < L.length; i++) if (level <= L[i]) { const k = (level - L[i - 1]) / (L[i] - L[i - 1]); return r[i - 1] + (r[i] - r[i - 1]) * k; }
  return r[L.length - 1];
}

/** The pitch the model actually shows for a sim aimPitch (same clamp as the renderer's animateInst). */
export function modelPitch(e: Emitter, aimPitch: number) {
  return e.pitch ? Math.min(e.pitch.max, Math.max(e.pitch.min, aimPitch + e.pitch.bias)) : 0;
}

/**
 * Emitter offsets (forward, up from the base) for a delivery at a level and sim aimPitch; null when the
 * delivery has no entry here.
 */
export function emitterLocal(d: DeliveryId, level = 1, aimPitch = 0): { fwd: number; up: number } | null {
  const e = MUZZLES[d];
  if (!e) return null;
  if (e.pitch) {
    const p = modelPitch(e, aimPitch), b = lerpRow(e.pitch.barrel, level);
    return { fwd: lerpRow(e.pitch.fwd, level) + Math.cos(p) * b, up: lerpRow(e.pitch.up, level) + Math.sin(p) * b };
  }
  return { fwd: lerpRow(e.fwd, level), up: lerpRow(e.up, level) };
}

/** The minimal tower shape the contract reads (a sim Tower satisfies it). */
export interface AimedTower { x: number; y: number; z: number; level: number; aimYaw: number; aimPitch: number; recipe: { delivery: DeliveryId } }

/** World position of the tower's emitter at its current aim (the tower's own level and aim). */
export function emitterWorld(t: AimedTower, out: Vec3 = { x: 0, y: 0, z: 0 }): Vec3 {
  const e = emitterLocal(t.recipe.delivery, t.level, t.aimPitch);
  if (!e) { out.x = t.x; out.y = t.y + 5.2; out.z = t.z; return out; }
  out.x = t.x + Math.sin(t.aimYaw) * e.fwd;
  out.z = t.z + Math.cos(t.aimYaw) * e.fwd;
  out.y = t.y + e.up;
  return out;
}

/** Yaw (sim convention) from (x0, z0) toward (x1, z1). */
export function yawTo(x0: number, z0: number, x1: number, z1: number): number {
  return Math.atan2(x1 - x0, z1 - z0);
}

// ------------------------------------------------------------------ mine
/** seconds a mine spends in the air between the launcher and the road (render-only: the sim arms it at once) */
export const MINE_FLIGHT = 0.55;
/** apex of the mine lob above the higher of its two ends */
export const MINE_APEX = 2.2;
/** Point on a mine's lob from launcher (s) to its road spot (e) at f = age / MINE_FLIGHT in 0..1. */
export function mineArc(s: Vec3, e: Vec3, f: number, out: Vec3 = { x: 0, y: 0, z: 0 }): Vec3 {
  const k = Math.min(1, Math.max(0, f));
  out.x = s.x + (e.x - s.x) * k;
  out.z = s.z + (e.z - s.z) * k;
  // parabola through s.y (k=0) and e.y (k=1) with its apex MINE_APEX over the higher end
  const top = Math.max(s.y, e.y) + MINE_APEX;
  const a = s.y, b = e.y;
  // y(k) = a + (b - a) k + h * 4k(1-k), with h so the max reaches `top` (approximately, at mid-flight)
  const h = top - (a + b) / 2;
  out.y = a + (b - a) * k + h * 4 * k * (1 - k);
  return out;
}

// ------------------------------------------------------------------ summon
/** familiars leave the door this fast before their hunt steering takes over (m/s) */
export const SUMMON_EXIT_SPEED = 6;
/** seconds a fresh familiar runs straight out of the door before it starts hunting (so it visibly leaves) */
export const SUMMON_EXIT_TIME = 0.4;
/** half-angle (rad) of the fan familiars leave the door in */
export const SUMMON_EXIT_FAN = 0.45;

// ------------------------------------------------------------------ meteor
/** height the meteor starts its fall from, above the impact point */
export function meteorFallHeight(radius: number) { return 38 + radius * 3; }
/**
 * Sky point a meteor falls from: up and BACK along the tower's aim (the dish looks at the sky above its
 * target), so the streak runs in the direction the dish points.
 */
export function meteorSkyOrigin(tx: number, ty: number, tz: number, aimYaw: number, radius: number, out: Vec3 = { x: 0, y: 0, z: 0 }): Vec3 {
  const H = meteorFallHeight(radius);
  out.x = tx - Math.sin(aimYaw) * H * 0.42;
  out.z = tz - Math.cos(aimYaw) * H * 0.42;
  out.y = ty + H;
  return out;
}
