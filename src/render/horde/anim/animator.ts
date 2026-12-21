// HordeAnimator: per-instance animation state machine over the sim's SoA (pure TS, no three).
//
//   walk ⇄ run (Froude blend) ⇄ idle ⇄ attack ⇄ stun ⇄ air (thrown, tumbling) → death, with short crossfades,
//   a hit flinch overlay, slower turns for heavy units, lean into turns/acceleration and footfall events.
//
// The horde renderer calls `update(view, dt)` once per frame, then for each slot i reads
//   rowA[i], rowB[i], blend[i]  → instanced vec4 iAnim = (rowA, rowB, blend, flinch[i]) for skin.ts
//   yaw[i]                      → use instead of view.eYaw (rate-limited turning)
//   pitch[i], roll[i]           → small whole-body lean (rad) about the feet: + pitch = lean forward, + roll = lean left
//   flinch[i]                   → 0..1 hit flinch for an optional upper-body bend in the vertex shader
// and drains `events` (footfalls: x, z, strength, type) for dust / camera shake.
import { MAX_ENEMIES, type HordeView } from '../../../sim/types';
import { ENEMY_TYPES } from '../../../sim/enemies';
import { GAIT, gaitPlayback, setBakedStride, type ClipRole, type GaitState } from './gait';
import { clipRow, type AnimManifest, type ClipMeta, type TypeAnim } from './format';

/** Sim arrays that exist on World but not on the HordeView interface; read when present. */
export interface HordeViewExtra { eStun?: Float32Array; eHeld?: Float32Array }

export const MAX_FOOTFALLS = 256;

const HEAVY_MASS = 8;

export class HordeAnimator {
  readonly rowA = new Float32Array(MAX_ENEMIES);
  readonly rowB = new Float32Array(MAX_ENEMIES);
  readonly blend = new Float32Array(MAX_ENEMIES);
  readonly flinch = new Float32Array(MAX_ENEMIES);
  readonly yaw = new Float32Array(MAX_ENEMIES);
  readonly pitch = new Float32Array(MAX_ENEMIES);
  readonly roll = new Float32Array(MAX_ENEMIES);
  /** current dominant clip per slot (index into CLIP_IDS) — for debugging and LOD */
  readonly state = new Uint8Array(MAX_ENEMIES);
  /** footfall events this frame: [x, z, strength 0..1, type] × eventCount */
  readonly events = new Float32Array(MAX_FOOTFALLS * 4);
  eventCount = 0;
  /** render-only size jitter per slot (e.g. the renderer's ±8% hash scale): strides scale with it so feet stay planted */
  readonly sizeJitter = new Float32Array(MAX_ENEMIES).fill(1);

  private types: (TypeAnim | null)[] = ENEMY_TYPES.map(() => null);
  private phase = new Float32Array(MAX_ENEMIES);
  private run = new Float32Array(MAX_ENEMIES);
  private speed = new Float32Array(MAX_ENEMIES);
  private px = new Float32Array(MAX_ENEMIES);
  private pz = new Float32Array(MAX_ENEMIES);
  private seed = new Float32Array(MAX_ENEMIES);
  private live = new Uint8Array(MAX_ENEMIES);
  private stTime = new Float32Array(MAX_ENEMIES); // time in the current non-loco state
  private prevRole = new Uint8Array(MAX_ENEMIES);
  private prevU = new Float32Array(MAX_ENEMIES);
  private fade = new Float32Array(MAX_ENEMIES); // 1 → 0 crossfade from prevRole
  private stall = new Float32Array(MAX_ENEMIES);
  private prevFlash = new Float32Array(MAX_ENEMIES);
  private dieT = new Float32Array(MAX_ENEMIES);
  private dyMax = new Float32Array(MAX_ENEMIES);
  private yawRate = new Float32Array(MAX_ENEMIES);
  private gs: GaitState = { phase: 0, run: 0 };

  constructor(manifest?: AnimManifest) {
    for (let i = 0; i < MAX_ENEMIES; i++) this.seed[i] = hash01(i);
    if (manifest) this.setManifest(manifest);
  }

  setManifest(m: AnimManifest): void {
    ENEMY_TYPES.forEach((d, t) => {
      const ta = m.types[d.kind];
      this.types[t] = ta ?? null;
      if (ta?.clips.walk) setBakedStride(t, { walk: ta.clips.walk.strideN ?? 0, run: (ta.clips.run ?? ta.clips.walk).strideN ?? 0 });
    });
  }

  /** Clip metadata for a type/role (falls back to walk). */
  clip(type: number, role: ClipRole): ClipMeta | undefined {
    const c = this.types[type]?.clips;
    return c?.[role] ?? c?.walk;
  }

  /**
   * @param attack optional per-slot attack weight 0..1 from the renderer (e.g. gate proximity); when omitted a
   *               unit that is alive, not stunned and stalled below 20% of its speed for 0.3 s is treated as attacking.
   */
  update(v: HordeView & HordeViewExtra, dt: number, attack?: (i: number) => number): void {
    this.eventCount = 0;
    const n = Math.min(v.eCount, MAX_ENEMIES);
    const idt = dt > 1e-5 ? 1 / dt : 0;
    for (let i = 0; i < n; i++) {
      const t = v.eType[i];
      const g = GAIT[t];
      const ta = this.types[t];
      const alive = v.eAlive[i] === 1;
      if (!alive && !(v.eDying[i] > 0)) { this.live[i] = 0; continue; }
      const def = ENEMY_TYPES[t];
      const heavy = def.mass >= HEAVY_MASS;
      if (alive && !this.live[i]) { // spawn
        this.live[i] = 1;
        this.phase[i] = g.desync ? this.seed[i] : 0;
        this.run[i] = 0; this.speed[i] = 0; this.px[i] = v.eX[i]; this.pz[i] = v.eZ[i];
        this.yaw[i] = v.eYaw[i]; this.yawRate[i] = 0; this.fade[i] = 0; this.stTime[i] = 0; this.stall[i] = 0;
        this.prevFlash[i] = 0; this.flinch[i] = 0; this.dieT[i] = 0; this.dyMax[i] = 0; this.state[i] = ROLE.walk;
      }
      const frozen = v.eFrozen[i] > 0;
      const tdt = frozen ? 0 : dt;
      // ground speed from the frame's displacement (teleports ignored), smoothed ~0.12 s
      const dx = v.eX[i] - this.px[i], dz = v.eZ[i] - this.pz[i];
      this.px[i] = v.eX[i]; this.pz[i] = v.eZ[i];
      let gsp = Math.hypot(dx, dz) * idt;
      if (gsp > 25) gsp = this.speed[i];
      this.speed[i] += (gsp - this.speed[i]) * Math.min(1, dt * 8);
      // rate-limited yaw + lean into the turn
      let dy = v.eYaw[i] - this.yaw[i];
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      const maxStep = g.turn * dt;
      const step = Math.max(-maxStep, Math.min(maxStep, dy));
      this.yaw[i] += frozen ? 0 : step;
      const yr = dt > 0 ? step / dt : 0;
      this.yawRate[i] += (yr - this.yawRate[i]) * Math.min(1, dt * 6);
      // hit flinch: rising edge of the sim's flash
      const fl = v.eFlash[i];
      if (alive && fl > this.prevFlash[i] + 0.05) this.flinch[i] = heavy ? 0.35 : 1;
      this.prevFlash[i] = fl;
      this.flinch[i] = Math.max(0, this.flinch[i] - tdt * (heavy ? 3 : 5.5));

      // ---- state selection
      let role: number;
      const stun = (v.eStun?.[i] ?? 0) > 0 || (v.eHeld?.[i] ?? 0) > 0;
      const nominal = def.speed;
      if (!alive) role = ROLE.death;
      else if (v.eAir[i]) role = ROLE.air;
      else if (stun) role = ROLE.stun;
      else {
        const stalled = this.speed[i] < nominal * 0.2;
        this.stall[i] = stalled ? this.stall[i] + dt : 0;
        const atk = attack ? attack(i) : this.stall[i] > 0.3 ? 1 : 0;
        role = atk > 0.5 ? ROLE.attack : this.speed[i] < 0.15 ? ROLE.idle : ROLE.walk;
      }
      const prev = this.state[i];
      if (role !== prev && !(isLoco(role) && isLoco(prev))) {
        // crossfade from whatever was showing; heavy units blend longer
        this.prevRole[i] = prev === ROLE.walk ? (this.run[i] > 0.5 ? ROLE.run : ROLE.walk) : prev;
        this.prevU[i] = this.curU(i, t, prev);
        this.fade[i] = 1;
        this.stTime[i] = 0;
        if (role === ROLE.death) { this.dieT[i] = 0; this.dyMax[i] = Math.max(0.3, v.eDying[i]); }
      }
      this.state[i] = role;
      this.fade[i] = Math.max(0, this.fade[i] - tdt / (heavy ? 0.3 : 0.15));
      this.stTime[i] += tdt;
      if (role === ROLE.death) this.dieT[i] += dt;

      // ---- locomotion phase keeps running (distance-matched) so re-entering loco is seamless
      this.gs.phase = this.phase[i]; this.gs.run = this.run[i];
      const go = gaitPlayback(t, isLoco(role) ? this.speed[i] : 0, tdt, this.seed[i], (v.eScale[i] || 1) * this.sizeJitter[i], this.gs);
      const ph0 = this.phase[i];
      this.phase[i] = go.phase; this.run[i] = this.gs.run;
      // footfalls
      if (role === ROLE.walk && g.impact > 0 && ta) {
        const ff = (this.run[i] > 0.5 ? ta.clips.run : ta.clips.walk)?.footfalls;
        if (ff) for (const f of ff) if (crossed(ph0, go.phase, f) && this.eventCount < MAX_FOOTFALLS) {
          const e = this.eventCount++ * 4;
          this.events[e] = v.eX[i]; this.events[e + 1] = v.eZ[i]; this.events[e + 2] = g.impact * (v.eScale[i] || 1); this.events[e + 3] = t;
        }
      }
      // body lean: forward into speed (accelerating), sideways into turns (centripetal: v·ω)
      this.pitch[i] = role === ROLE.walk ? Math.min(0.12, this.speed[i] * 0.01) * (heavy ? 0.5 : 1) : 0;
      this.roll[i] = Math.max(-0.2, Math.min(0.2, -this.speed[i] * this.yawRate[i] * 0.03));

      // ---- rows for the shader
      if (!ta) { this.rowA[i] = 0; this.rowB[i] = 0; this.blend[i] = 0; continue; }
      const C = ta.clips;
      if (role === ROLE.walk || role === ROLE.idle && !C.idle) {
        const w = C.walk!, r = C.run ?? w;
        this.rowA[i] = clipRow(w, go.phase); this.rowB[i] = clipRow(r, go.phase); this.blend[i] = this.run[i];
      } else {
        const cm = C[ROLE_NAME[role]] ?? C.walk!;
        const u = this.curU(i, t, role);
        this.rowA[i] = clipRow(cm, u); this.rowB[i] = this.rowA[i]; this.blend[i] = 0;
      }
      if (this.fade[i] > 0) {
        // collapse the current pose to one clip and fade from the previous one
        if (role === ROLE.walk) { const dom = this.run[i] > 0.5 ? C.run ?? C.walk! : C.walk!; this.rowA[i] = clipRow(dom, go.phase); }
        const pm = C[ROLE_NAME[this.prevRole[i]]] ?? C.walk!;
        const pu = isLoco(this.prevRole[i]) ? go.phase : this.prevU[i];
        this.rowB[i] = clipRow(pm, pu); this.blend[i] = smooth(this.fade[i]);
      } else if (this.flinch[i] > 0.05 && !heavy && role !== ROLE.death && C.hit) {
        // light units: a quick partial hit-react over whatever they are doing
        if (role === ROLE.walk) { const dom = this.run[i] > 0.5 ? C.run ?? C.walk! : C.walk!; this.rowA[i] = clipRow(dom, go.phase); }
        this.rowB[i] = clipRow(C.hit, 0.15 + (1 - this.flinch[i]) * 0.6); this.blend[i] = 0.55 * this.flinch[i];
      }
    }
  }

  /** phase 0..1 within the non-loco clip a slot is in */
  private curU(i: number, t: number, role: number): number {
    if (isLoco(role)) return this.phase[i];
    const c = this.clip(t, ROLE_NAME[role]);
    const g = GAIT[t];
    const dur = Math.max(0.05, c?.duration ?? 1);
    if (role === ROLE.death) return Math.min(1, this.dieT[i] / Math.min(dur, this.dyMax[i] * 0.85));
    const rate = 1 + (this.seed[i] - 0.5) * 2 * g.rateVar;
    const u = (this.stTime[i] * rate) / dur + (c?.loop ? this.seed[i] : 0);
    return c?.loop || role === ROLE.attack ? u - Math.floor(u) : Math.min(1, u);
  }
}

const ROLE = { walk: 0, run: 1, idle: 2, attack: 3, hit: 4, stun: 5, air: 6, death: 7 } as const;
const ROLE_NAME: ClipRole[] = ['walk', 'run', 'idle', 'attack', 'hit', 'stun', 'air', 'death'];
export const CLIP_IDS = ROLE_NAME;
const isLoco = (r: number): boolean => r === ROLE.walk || r === ROLE.run;
const smooth = (x: number): number => x * x * (3 - 2 * x);
const crossed = (a: number, b: number, f: number): boolean => (a <= b ? f > a && f <= b : f > a || f <= b);
function hash01(i: number): number { let x = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16; return (x >>> 0) / 4294967296; }
