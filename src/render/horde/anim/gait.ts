// Per-type gait table and speed-matched playback. Pure TS (no three import) so the sim tests can run it.
//
// Physics (see README.md and docs/research/monster-look-and-animation.md):
//   Froude number  Fr = v² / (g·L), L = rendered hip height.  Bipeds walk below Fr ≈ 0.5 and run above.
//   Relative stride λ/L ≈ 2.3·Fr^0.3 (Alexander 1984), so cadence f = v/λ ∝ √(g/L) at equal Fr.
// Playback is distance-matched: phase advances by groundSpeed·dt / stride, so stride × cadence = ground speed
// exactly and planted feet do not slide.  The stride used is the *baked* clip's measured stride (manifest) scaled
// to the rendered size; the bake warps each type's mocap so that this stride matches the Froude target at the
// sim's nominal speed.
import { ENEMY_TYPES, type EnemyKind } from '../../../sim/enemies';
import { RENDER_SCALE } from '../scale';

export const G = 9.81;

/** Canonical clip roles a type can fill. The manifest maps each role to a baked clip. */
export type ClipRole = 'idle' | 'walk' | 'run' | 'attack' | 'hit' | 'stun' | 'air' | 'death';
export const CLIP_ROLES: readonly ClipRole[] = ['idle', 'walk', 'run', 'attack', 'hit', 'stun', 'air', 'death'];

export type Locomotion = 'biped' | 'quad' | 'fly' | 'float';

export interface GaitDef {
  kind: EnemyKind;
  loco: Locomotion;
  /** hip height / model height (L = hipFrac × rendered height) */
  hipFrac: number;
  /** walk → run switch (Froude), with ±0.08 hysteresis; Infinity = never runs (heavy) */
  frRun: number;
  /** stance fraction (duty factor) the bake retimes the walk/run toward */
  duty: number;
  /** peak-to-peak CoM bob as a fraction of L, applied in the bake with foot IK (heavier = deeper) */
  bob: number;
  /** forward lean of the upper body (rad) */
  lean: number;
  /** max yaw rate (rad/s): heavy units turn slowly; lean into turns uses this */
  turn: number;
  /** footfall impact strength 0..1 (camera shake / dust); 0 = no events */
  impact: number;
  /** pose quantisation (poses per step) for the undead shamble; 0 = smooth */
  jerk: number;
  /** wingbeat (Hz) at the type's sim size, flyers only; scales with size^-1/6 (Pennycuick) */
  wingHz: number;
  /** per-instance rate variance for non-contact clips (idle/attack/fly/float) */
  rateVar: number;
  /** whether the crowd is phase-randomised (legionaries march in step) */
  desync: boolean;
}

// Hand-tuned per type from the research targets (cadence/bob/lean table) and the sim's mass.
const DEFS: Record<EnemyKind, Omit<GaitDef, 'kind'>> = {
  goblin:     { loco: 'biped', hipFrac: 0.42, frRun: 0.5,      duty: 0.36, bob: 0.14, lean: 0.38, turn: 14, impact: 0,    jerk: 0, wingHz: 0,   rateVar: 0.08, desync: true },
  orc:        { loco: 'biped', hipFrac: 0.48, frRun: 0.55,     duty: 0.45, bob: 0.11, lean: 0.21, turn: 6,  impact: 0.08, jerk: 0, wingHz: 0,   rateVar: 0.08, desync: true },
  skeleton:   { loco: 'biped', hipFrac: 0.5,  frRun: 0.6,      duty: 0.5,  bob: 0.06, lean: 0.09, turn: 8,  impact: 0,    jerk: 6, wingHz: 0,   rateVar: 0.03, desync: false },
  imp:        { loco: 'fly',   hipFrac: 0.45, frRun: Infinity, duty: 0.6,  bob: 0.15, lean: 0.26, turn: 10, impact: 0,    jerk: 0, wingHz: 2.4, rateVar: 0.08, desync: true },
  ogre:       { loco: 'biped', hipFrac: 0.45, frRun: Infinity, duty: 0.7,  bob: 0.09, lean: 0.17, turn: 1.05, impact: 0.55, jerk: 0, wingHz: 0, rateVar: 0.05, desync: true },
  burrower:   { loco: 'quad',  hipFrac: 0.5,  frRun: Infinity, duty: 0.55, bob: 0.07, lean: 0.17, turn: 5,  impact: 0.05, jerk: 0, wingHz: 0,   rateVar: 0.08, desync: true },
  shaman:     { loco: 'biped', hipFrac: 0.5,  frRun: Infinity, duty: 0.58, bob: 0.05, lean: 0.14, turn: 6,  impact: 0,    jerk: 0, wingHz: 0,   rateVar: 0.08, desync: true },
  boss:       { loco: 'biped', hipFrac: 0.45, frRun: Infinity, duty: 0.75, bob: 0.09, lean: -0.05, turn: 0.52, impact: 1,  jerk: 0, wingHz: 0,   rateVar: 0.03, desync: true },
  wraith:     { loco: 'float', hipFrac: 0.5,  frRun: Infinity, duty: 0,    bob: 0.11, lean: 0.17, turn: 8,  impact: 0,    jerk: 0, wingHz: 0.6, rateVar: 0.12, desync: true },
  juggernaut: { loco: 'biped', hipFrac: 0.45, frRun: Infinity, duty: 0.72, bob: 0.07, lean: 0.12, turn: 0.8, impact: 0.8, jerk: 0, wingHz: 0,   rateVar: 0.04, desync: true },
};

export const GAIT: readonly GaitDef[] = ENEMY_TYPES.map((d) => ({ kind: d.kind, ...DEFS[d.kind] }));

/** Rendered hip height (m) of a type at instance scale `scale` (eScale × render jitter). */
export function legLength(type: number, scale = 1): number {
  return ENEMY_TYPES[type].height * (RENDER_SCALE[type] ?? 1) * GAIT[type].hipFrac * scale;
}

export function froude(v: number, L: number): number {
  return (v * v) / (G * Math.max(1e-3, L));
}

/** Alexander's relative stride: full stride (two steps) in metres for speed v and hip height L. */
export function froudeStride(v: number, L: number): number {
  return 2.3 * Math.pow(Math.max(1e-4, froude(v, L)), 0.3) * L;
}

/** Target stride at the type's nominal sim speed, per metre of rendered model height (what the bake aims at). */
export function targetStrideN(type: number, role: 'walk' | 'run', hipFrac = GAIT[type].hipFrac): number {
  const d = ENEMY_TYPES[type], g = GAIT[type];
  const H = d.height * (RENDER_SCALE[type] ?? 1), L = hipFrac * H;
  // the walk clip is aimed at the Fr just below the switch (or the nominal speed for non-runners), the run clip at nominal
  let v = d.speed;
  if (role === 'walk' && Number.isFinite(g.frRun)) v = Math.min(v, Math.sqrt(g.frRun * 0.8 * G * L));
  if (role === 'run' && Number.isFinite(g.frRun)) v = Math.max(v, Math.sqrt(g.frRun * 1.2 * G * L));
  return froudeStride(v, L) / H;
}

/** Strides (m per cycle, per metre of model height) of the baked loco clips; overridden from the manifest. */
export interface StrideInfo { walk: number; run: number }
const strideN: StrideInfo[] = ENEMY_TYPES.map((_, t) => ({ walk: targetStrideN(t, 'walk'), run: targetStrideN(t, 'run') }));
export function setBakedStride(type: number, s: StrideInfo): void { strideN[type] = { ...s }; }
export function bakedStride(type: number): StrideInfo { return strideN[type]; }

/** Per-instance persistent playback state (the HordeAnimator stores these as SoA). */
export interface GaitState {
  /** locomotion phase 0..1 (0 = left heel strike) */
  phase: number;
  /** run blend 0..1 (Froude driven, smoothed) */
  run: number;
}

export interface GaitOut {
  /** dominant clip role */
  clip: ClipRole;
  /** phase 0..1 within the clip cycle (shared by walk and run: they are phase-aligned) */
  phase: number;
  /** cycles per second at this instant (= cadence for loco clips) */
  rate: number;
  /** weight of the run clip over the walk clip (0 = pure walk) */
  blend: number;
  /** effective stride (m per cycle) at this instance's size */
  stride: number;
  /** Froude number at this speed and size */
  fr: number;
}

const hashF = (x: number): number => { const s = Math.sin(x * 12.9898 + 78.233) * 43758.5453; return s - Math.floor(s); };

/**
 * Speed-matched locomotion playback for one instance.
 * @param type  ENEMY_TYPES index
 * @param groundSpeed  horizontal speed (m/s) actually travelled this frame
 * @param dt  seconds
 * @param instanceSeed  0..1 hash of the instance (phase offset on spawn, stride jitter comes from size)
 * @param scale  instance render scale (eScale × render jitter); stride scales with it
 * @param st  persistent state; created from the seed when omitted (pure call)
 */
export function gaitPlayback(type: number, groundSpeed: number, dt: number, instanceSeed: number, scale = 1, st?: GaitState): GaitOut {
  const g = GAIT[type];
  const s = st ?? { phase: g.desync ? instanceSeed : 0, run: 0 };
  const H = ENEMY_TYPES[type].height * (RENDER_SCALE[type] ?? 1) * scale;
  const L = g.hipFrac * H;
  const v = Math.max(0, groundSpeed);
  const fr = froude(v, L);
  if (g.loco === 'fly' || g.loco === 'float') {
    // no foot plants: wingbeat / drift rate scales with mass^-1/6 = size^-1/2 (Pennycuick, isometric), ±rateVar per instance
    const rate = g.wingHz * Math.pow(Math.max(0.2, scale), -0.5) * (1 + (hashF(instanceSeed) - 0.5) * 2 * g.rateVar) * (1 + Math.min(0.3, v * 0.03));
    s.phase = (s.phase + rate * dt) % 1;
    return { clip: 'walk', phase: s.phase, rate, blend: 0, stride: 0, fr };
  }
  // run blend: Froude with hysteresis, smoothed over ~0.25 s
  let want = s.run;
  if (Number.isFinite(g.frRun)) {
    if (fr > g.frRun + 0.08) want = 1; else if (fr < g.frRun - 0.08) want = 0;
  } else want = 0;
  s.run += (want - s.run) * Math.min(1, dt * 4);
  const sn = strideN[type];
  const stride = (sn.walk + (sn.run - sn.walk) * s.run) * H;
  if (v < 0.15) {
    // idle: let the cycle settle at a double-support pose instead of freezing mid-stride
    return { clip: 'idle', phase: s.phase, rate: 0, blend: s.run, stride, fr };
  }
  const rate = v / Math.max(1e-3, stride);
  s.phase = (s.phase + rate * dt) % 1;
  return { clip: s.run > 0.5 ? 'run' : 'walk', phase: s.phase, rate, blend: s.run, stride, fr };
}

/** Wingbeat frequency for a flyer of model height h (m), anchored to the imp (Pennycuick isometric f ∝ m^-1/6 ∝ h^-1/2). */
export function wingbeatHz(h: number, anchorHz = 2.4, anchorH = 1.5): number {
  return anchorHz * Math.pow(anchorH / Math.max(0.1, h), 0.5);
}
