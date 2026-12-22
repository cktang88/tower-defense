// Muzzle contract between the sim (world.ts) and the structures renderer (render/structures/*).
// One entry per aiming delivery: where the turret yaws, where the barrel pitches, and how long the
// barrel is, so the sim can spawn projectiles / beams / arcs at the modelled barrel tip and the
// renderer can point that barrel exactly where the sim says. Pure maths, no three, no randomness.
//
// Frame (tower-local, before the root's level scale; +z = facing when yaw = 0, yaw = atan2(dx, dz)):
//   head pivot   H = (0, plinthTop(level) + headY + lift(level), 0)                  -> yaws
//   pitch pivot  P = H + headScale * Ry(yaw) * (lateral, pivotY, pivotZ)             -> pitches (+ = up)
//   tip          M = P + headScale * Ry(yaw) * Rx(pitch) * (0, tipY, barrelLength(mods))
//   world        = tower base + rootScale(level) * M
// These mirror the builders in src/render/structures/design.ts WITH the CC0 kit loaded, as in the game (numbers from
// `node --import tsx tools/structures-muzzles.mts`); tests/muzzle.test.ts cross-checks them against the
// instantiated model, so a geometry change there fails loudly here: re-run the tool and update the row.
// bolt / cannon / beam / arc: projectile-tower agent. nova / mine / summon / meteor: src/sim/muzzles-area.ts.
import type { DeliveryId, ModId } from './components';

export interface MuzzleSpec {
  /** head pivot above the plinth top at level 1 (body height + head seat) */
  headY: number;
  /** pitch pivot in head-local units (scaled by headScale) */
  pivotY: number; pivotZ: number;
  /** barrel tip from the pitch pivot, barrel-local: tipY up, length forward */
  tipY: number; length: number;
  /** false: the weapon only yaws (tesla prong) */
  pitches: boolean;
  /** head scale the builder sets before level / Colossus growth */
  headScale: number;
  /** turn rates (rad/s) for a believable traverse */
  yawRate: number; pitchRate: number;
  /** barrel elevation limits (rad); the renderer clamps to the same */
  pitchMin: number; pitchMax: number;
  /** lateral offset (head-local) of the twin barrel / auxiliary emitter a duplicate or fork fires from */
  twinX: number;
  /** barrel growth (barrel-local metres) for the parts that rebuild the weapon: see barrelLength */
  grow?: Partial<Record<ModId, number>>;
}

export const MUZZLE: Partial<Record<DeliveryId, MuzzleSpec>> = {
  // six short barrels turning on the trunnion; the line of fire runs 0.2 above the arm line (design.ts gunHead)
  bolt:   { headY: 2.26, pivotY: 0.62, pivotZ: 0,    tipY: 0.2,  length: 1.7,  pitches: true,  headScale: 1.2, yawRate: 7,   pitchRate: 5,   pitchMin: -1.0, pitchMax: 0.8,  twinX: 0.42, grow: { longshot: 1.5, rail: 0.9, spinup: 0.5 } },
  // mortar: trunnions high in the cradle, short fat barrel, always elevated
  cannon: { headY: 1.6,  pivotY: 1.05, pivotZ: 0,    tipY: 0,    length: 0.95, pitches: true,  headScale: 1,   yawRate: 2.6, pitchRate: 2.2, pitchMin: 0.25, pitchMax: 1.25, twinX: 0.55, grow: { longshot: 1.0, spinup: 0.25 } },
  // lens in a fork on top of the lantern spire
  beam:   { headY: 4.5,  pivotY: 0.85, pivotZ: 0,    tipY: 0,    length: 0.35, pitches: true,  headScale: 1,   yawRate: 6,   pitchRate: 4,   pitchMin: -1.0, pitchMax: 0.5,  twinX: 0.6, grow: { longshot: 1.0 } },
  // harpoon gun: one heavy barrel on tall trunnions; the tip is the point of the loaded harpoon
  harpoon:{ headY: 2.1,  pivotY: 0.8,  pivotZ: 0,    tipY: 0.1,  length: 3.0,  pitches: true,  headScale: 1.1, yawRate: 1.7, pitchRate: 1.3, pitchMin: -1.0, pitchMax: 0.7,  twinX: 0.4, grow: { longshot: 0.7 } },
  // tesla crown: the forward discharge prong yaws round the coil top
  arc:    { headY: 4.45, pivotY: 0,    pivotZ: 0,    tipY: 0.15, length: 1.3,  pitches: false, headScale: 1,   yawRate: 9,   pitchRate: 0,   pitchMin: 0,    pitchMax: 0,    twinX: 0.4, grow: { longshot: 0.9 } },
};

function clampLv(l: number) { return Math.max(1, Math.min(10, Math.round(l))); }
/** Plinth top: one stepped course at L1, a second at L5, a third at L8 (design.ts foundation). */
export function plinthTop(level: number) { const lv = clampLv(level); return 0.6 + 0.45 * ((lv >= 5 ? 1 : 0) + (lv >= 8 ? 1 : 0)); }
/** Extra body height per level tier (design.ts lift). */
export function towerLift(level: number) { const lv = clampLv(level); return (lv >= 3 ? 0.5 : 0) + (lv >= 5 ? 0.6 : 0) + (lv >= 7 ? 0.15 : 0) + (lv >= 9 ? 0.15 : 0); }
export function rootScale(level: number) { return 1 + 0.03 * (clampLv(level) - 1); }
export function headScaleFor(spec: MuzzleSpec, level: number, mods: readonly ModId[]) {
  let g = 0; for (const m of mods) if (m === 'giant') g++;
  return spec.headScale * (g ? 1 + 0.25 * Math.min(2, g) : 1) * (1.18 + 0.025 * (clampLv(level) - 1));
}
/**
 * Barrel length of a build: a Longshot, Rail Slug or Spin-Up tower carries a longer weapon (design.ts gunHead
 * and archetypeDress model the same length). The longest part counts in full, every other copy or part adds 25%.
 */
export function barrelLength(spec: MuzzleSpec, mods: readonly ModId[]) {
  let max = 0, sum = 0;
  if (spec.grow) for (const m of mods) { const g = spec.grow[m]; if (g) { sum += g; if (g > max) max = g; } }
  return spec.length + max + 0.25 * (sum - max);
}
/**
 * Barrel elevation that puts the line of fire (which runs tipY above the pitch pivot) through a point
 * dh metres away horizontally and dv metres above the pivot.
 */
export function pitchToward(spec: MuzzleSpec, level: number, mods: readonly ModId[], dh: number, dv: number) {
  const o = spec.tipY * headScaleFor(spec, level, mods) * rootScale(level), D = Math.hypot(dh, dv);
  return Math.atan2(dv, dh) - (o ? Math.asin(Math.max(-1, Math.min(1, o / Math.max(D, 1e-3)))) : 0);
}
export function clampPitch(spec: MuzzleSpec, pitch: number) { return spec.pitches ? Math.max(spec.pitchMin, Math.min(spec.pitchMax, pitch)) : 0; }

export interface MuzzlePose { x: number; y: number; z: number; px: number; py: number; pz: number; dx: number; dy: number; dz: number }
export const newPose = (): MuzzlePose => ({ x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, dx: 0, dy: 0, dz: 1 });

/**
 * World-space pitch pivot (px..), barrel tip (x..) and unit barrel direction (dx..) for a tower at
 * (bx, by, bz). `lateral` slides along the head's right axis (twin barrels, auxiliary emitters).
 */
export function muzzlePose(spec: MuzzleSpec, level: number, mods: readonly ModId[], bx: number, by: number, bz: number,
  yaw: number, pitch: number, out: MuzzlePose, lateral = 0): MuzzlePose {
  const S = rootScale(level), hs = headScaleFor(spec, level, mods) * S;
  const p = clampPitch(spec, pitch);
  const sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(p), cp = Math.cos(p);
  const hy = by + S * (plinthTop(level) + spec.headY + towerLift(level));
  const lx = lateral, lz = spec.pivotZ;
  out.px = bx + hs * (lx * cy + lz * sy);
  out.py = hy + hs * spec.pivotY;
  out.pz = bz + hs * (-lx * sy + lz * cy);
  const len = barrelLength(spec, mods);
  const ty = spec.tipY * cp + len * sp, tz = -spec.tipY * sp + len * cp;
  out.x = out.px + hs * tz * sy; out.y = out.py + hs * ty; out.z = out.pz + hs * tz * cy;
  out.dx = cp * sy; out.dy = sp; out.dz = cp * cy;
  return out;
}

/** Turn `cur` toward `want` by at most maxStep, wrapping angles. */
export function turnToward(cur: number, want: number, maxStep: number) {
  let d = want - cur;
  d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2;
  return Math.abs(d) <= maxStep ? want : cur + Math.sign(d) * maxStep;
}

// ---- Halo on a Focus Lens (RUNES.halo): a tilted ring of light round the lens, with three comets chasing each other on it. Its beam and its
// sparks leave the comet nearest to what they hit, so the sim and the renderer both ask here where the comets are.
export const RING_COMETS = 3;
export const ringRadius = (level: number) => 2.5 + 0.12 * clampLv(level);
type RingTower = { id: number; level: number; x: number; y: number; z: number; orbitAngle: number; recipe: { mods: readonly ModId[] } };
const ringPose = newPose();
/** the lens in the middle of the ring; ringPoint() counts from there */
export const ringCentre = (t: RingTower): MuzzlePose => muzzlePose(MUZZLE.beam!, t.level, t.recipe.mods, t.x, t.y, t.z, 0, 0, ringPose);
/** the point of the ring at compass angle `a` (`c`: ringCentre) */
export function ringPoint(t: RingTower, c: MuzzlePose, a: number, out: { x: number; y: number; z: number }): void {
  const r = ringRadius(t.level);
  out.x = c.px + Math.sin(a) * r; out.y = c.py + 0.35 + Math.sin(a - t.orbitAngle * 0.3 - t.id) * r * 0.2; out.z = c.pz + Math.cos(a) * r;
}
export const cometAngle = (t: RingTower, k: number) => t.orbitAngle + t.id + (k * Math.PI * 2) / RING_COMETS;
/** which comet is nearest to a point; `out` is where it is */
export function nearestComet(t: RingTower, x: number, y: number, z: number, out: { x: number; y: number; z: number }): number {
  const c = ringCentre(t); let best = 0, top = Infinity;
  for (let k = 0; k <= RING_COMETS; k++) {
    ringPoint(t, c, cometAngle(t, k < RING_COMETS ? k : best), out);
    const d = (out.x - x) ** 2 + (out.y - y) ** 2 + (out.z - z) ** 2;
    if (k < RING_COMETS && d < top) { top = d; best = k; }
  }
  return best;
}
