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
// and drains `events` (footfalls: x, z, strength, type; ground y in eventY) for dust / camera shake.
import { MAX_ENEMIES, type HordeView } from '../../../sim/types';
import { ENEMY_TYPES } from '../../../sim/enemies';
import { GAIT, G, setBakedStride, bakedStride, type ClipRole } from './gait';
import { RENDER_SCALE } from '../scale';
import { clipRow, type AnimManifest, type ClipMeta, type TypeAnim } from './format';

/** Sim arrays that exist on World but not on the HordeView interface; read when present. */
export interface HordeViewExtra { eStun?: Float32Array; eHeld?: Float32Array }

export const MAX_FOOTFALLS = 256;

const HEAVY_MASS = 8;
const TAU = Math.PI * 2;

/** how a light foe reels under a hit: how long, how far back and how far aside (radians) */
export const STAGGER = { secs: 0.42, lean: 0.34, side: 0.24 } as const;

export class HordeAnimator {
  readonly rowA = new Float32Array(MAX_ENEMIES);
  readonly rowB = new Float32Array(MAX_ENEMIES);
  readonly blend = new Float32Array(MAX_ENEMIES);
  readonly flinch = new Float32Array(MAX_ENEMIES);
  /** a light one that was hit staggers: 1..0 over STAGGER seconds; each new hit in that time does not start it again, so steady fire makes it reel from side to side */
  private trip = new Float32Array(MAX_ENEMIES); private tripSide = new Int8Array(MAX_ENEMIES);
  readonly yaw = new Float32Array(MAX_ENEMIES);
  readonly pitch = new Float32Array(MAX_ENEMIES);
  readonly roll = new Float32Array(MAX_ENEMIES);
  /** current dominant clip per slot (index into CLIP_IDS) — for debugging and LOD */
  readonly state = new Uint8Array(MAX_ENEMIES);
  /** footfall events this frame: [x, z, strength 0..1, type] × eventCount (ground height in eventY) */
  readonly events = new Float32Array(MAX_FOOTFALLS * 4);
  /** ground height (sim eY, the feet) of footfall event e */
  readonly eventY = new Float32Array(MAX_FOOTFALLS);
  eventCount = 0;
  /** footfalls weaker than this (impact × scale) are not emitted, so orc steps cannot crowd out heavy ones */
  minFootfall = 0.2;
  /** render-only size jitter per slot (e.g. the renderer's ±8% hash scale): strides scale with it so feet stay planted */
  readonly sizeJitter = new Float32Array(MAX_ENEMIES).fill(1);
  /**
   * Update-rate LOD per slot, filled by the renderer (read on the next update): 0 = every frame,
   * 1 = every 2nd frame, 2 = every 4th (staggered by slot), 3 = out of view: every 16th, whatever it is doing. On skipped frames a walking unit only advances its
   * cycle phase at its last rate (feet stay planted); the state machine, speed and yaw catch up on its next full
   * update with the accumulated dt. Spawns, deaths, hits, throws and stuns always get a full update.
   */
  readonly lod = new Uint8Array(MAX_ENEMIES);

  private types: (TypeAnim | null)[] = ENEMY_TYPES.map(() => null);
  /** place in the walk cycle, 0..1 */
  readonly phase = new Float32Array(MAX_ENEMIES);
  private run = new Float32Array(MAX_ENEMIES);
  private speed = new Float32Array(MAX_ENEMIES);
  private rate = new Float32Array(MAX_ENEMIES); // cycles/s at the last full update
  private acc = new Float32Array(MAX_ENEMIES); // dt accumulated since the last full update
  private px = new Float32Array(MAX_ENEMIES);
  private pz = new Float32Array(MAX_ENEMIES);
  private seed = new Float32Array(MAX_ENEMIES);
  private flyVar = new Float32Array(MAX_ENEMIES); // per-slot wingbeat-rate factor (1 ± rateVar)
  private live = new Uint8Array(MAX_ENEMIES);
  private stTime = new Float32Array(MAX_ENEMIES); // time in the current non-loco state
  private prevRole = new Uint8Array(MAX_ENEMIES);
  private prevU = new Float32Array(MAX_ENEMIES);
  private fade = new Float32Array(MAX_ENEMIES); // 1 → 0 crossfade from prevRole
  private stall = new Float32Array(MAX_ENEMIES);
  private prevFlash = new Float32Array(MAX_ENEMIES);
  private dieT = new Float32Array(MAX_ENEMIES);
  private downT = new Float32Array(MAX_ENEMIES);
  private dyMax = new Float32Array(MAX_ENEMIES);
  private yawRate = new Float32Array(MAX_ENEMIES);
  private frame = 0;
  /** the last four frames' dt */
  private dts = new Float64Array(4);
  // per-type constants (flat, indexed by type)
  private readonly tH = new Float32Array(ENEMY_TYPES.length); // rendered height before per-instance scale
  private readonly tFly = new Uint8Array(ENEMY_TYPES.length);
  private readonly tHeavy = new Uint8Array(ENEMY_TYPES.length);
  private readonly tSnW = new Float32Array(ENEMY_TYPES.length); // stride / height, walk and run
  private readonly tSnR = new Float32Array(ENEMY_TYPES.length);
  private readonly tWalk: (ClipMeta | null)[] = ENEMY_TYPES.map(() => null);
  private readonly tRun: (ClipMeta | null)[] = ENEMY_TYPES.map(() => null);

  constructor(manifest?: AnimManifest) {
    for (let i = 0; i < MAX_ENEMIES; i++) this.seed[i] = hash01(i);
    this.refreshTypes();
    if (manifest) this.setManifest(manifest);
  }

  setManifest(m: AnimManifest): void {
    ENEMY_TYPES.forEach((d, t) => {
      const ta = m.types[d.kind];
      this.types[t] = ta ?? null;
      if (ta?.clips.walk) setBakedStride(t, { walk: ta.clips.walk.strideN ?? 0, run: (ta.clips.run ?? ta.clips.walk).strideN ?? 0 });
    });
    this.refreshTypes();
  }

  private refreshTypes(): void {
    ENEMY_TYPES.forEach((d, t) => {
      const g = GAIT[t];
      this.tH[t] = d.height * (RENDER_SCALE[t] ?? 1);
      this.tFly[t] = g.loco === 'fly' || g.loco === 'float' ? 1 : 0;
      this.tHeavy[t] = d.mass >= HEAVY_MASS ? 1 : 0;
      const sn = bakedStride(t);
      this.tSnW[t] = sn.walk; this.tSnR[t] = sn.run;
      const c = this.types[t]?.clips;
      this.tWalk[t] = c?.walk ?? null; this.tRun[t] = c?.run ?? c?.walk ?? null;
    });
    for (let i = 0; i < MAX_ENEMIES; i++) {
      // same per-instance factor as gaitPlayback (hashF of the seed), cached
      const x = Math.sin(this.seed[i] * 12.9898 + 78.233) * 43758.5453;
      this.flyVar[i] = (x - Math.floor(x)) - 0.5;
    }
  }

  /** Clip metadata for a type/role (falls back to walk). */
  clip(type: number, role: ClipRole): ClipMeta | undefined {
    const c = this.types[type]?.clips;
    return c?.[role] ?? c?.walk;
  }

  /**
   * @param attack optional per-slot attack weight 0..1 from the renderer (e.g. gate proximity), as an array indexed
   *               by slot (preferred) or a function; when omitted a unit that is alive, not stunned and stalled
   *               below 20% of its speed for 0.3 s is treated as attacking.
   */
  update(v: HordeView & HordeViewExtra, dt: number, attack?: ArrayLike<number> | ((i: number) => number)): void {
    this.eventCount = 0;
    const n = Math.min(v.eCount, MAX_ENEMIES);
    const frame = ++this.frame, D = this.dts; D[frame & 3] = dt;
    const past = D[0] + D[1] + D[2] + D[3];
    const atkFn = typeof attack === 'function' ? attack : null;
    const atkArr = attack && typeof attack !== 'function' ? attack : null;
    const eStun = v.eStun, eHeld = v.eHeld;
    const { eAlive, eDying, eType, eFlash, eFrozen, eAir } = v, H = this.handed;
    const { phase, run, rate, acc, live, state, fade, flinch, trip, prevFlash, lod, rowA, rowB, blend } = this;
    for (let i = 0; i < n; i++) {
      const alive = eAlive[i] === 1;
      if (!alive && !(eDying[i] > 0)) { live[i] = 0; continue; }
      // ---- cheap path: a far / low-detail walker between its staggered full updates
      const l = lod[i];
      if (l === 3 && alive && live[i] && this.tHeavy[eType[i]] === 0) { // out of view: every fourth frame, for the last four
        const g = (i + frame) & 15;
        if ((g & 3) !== 0) continue;
        const d = g ? past : past - dt, p = phase[i] + rate[i] * d; // in the frame of a full update that adds its own dt
        acc[i] += d; phase[i] = p - Math.floor(p);
        if (g) continue;
      }
      if (l && alive && this.tHeavy[eType[i]] === 0 && live[i] && state[i] === ROLE.walk && fade[i] === 0 && ((i + frame) & (l === 1 ? 1 : l === 2 ? 3 : 15)) !== 0
        && eAir[i] === 0 && !(v.eDown !== undefined && v.eDown[i] > 0) && !(eFrozen[i] > 0) && !(eFlash[i] > prevFlash[i] + 0.05) && !(flinch[i] > 0) && !(trip[i] > 0)
        && !(eStun && eStun[i] > 0) && !(eHeld && eHeld[i] > 0)) {
        acc[i] += dt;
        let p = phase[i] + rate[i] * dt; p -= Math.floor(p); phase[i] = p;
        const t = eType[i], w = this.tWalk[t];
        if (w) { rowA[i] = clipRow(w, p); rowB[i] = clipRow(this.tRun[t]!, p); }
        continue;
      }
      H[0] = dt + acc[i]; acc[i] = 0; // time since this slot's last full update
      H[1] = dt; H[2] = atkFn ? atkFn(i) : atkArr ? atkArr[i] : -1;
      this.full(v, i, alive);
    }
  }

  /** three numbers for full(): as arguments each would be boxed, for every foe */
  private readonly handed = new Float64Array(3);
  /** handed 0, dt: time since this slot's last full update; 1, pdt: this frame's dt (the cycle phase already advanced on skipped frames); 2: attack weight, or -1 */
  private full(v: HordeView & HordeViewExtra, i: number, alive: boolean): void {
    const dt = this.handed[0], pdt = this.handed[1], atkIn = this.handed[2];
    const { eType, eX, eY, eZ, eYaw, eFlash, eFrozen, eAir, eScale, eStun, eHeld } = v;
    const t = eType[i];
    const g = GAIT[t];
    const ta = this.types[t];
    const heavy = this.tHeavy[t] === 1;
    if (alive && !this.live[i]) { // spawn
      this.live[i] = 1;
      this.phase[i] = g.desync ? this.seed[i] : 0;
      this.run[i] = 0; this.speed[i] = 0; this.px[i] = eX[i]; this.pz[i] = eZ[i];
      this.yaw[i] = eYaw[i]; this.yawRate[i] = 0; this.fade[i] = 0; this.stTime[i] = 0; this.stall[i] = 0;
      this.prevFlash[i] = 0; this.flinch[i] = 0; this.trip[i] = 0; this.dieT[i] = 0; this.dyMax[i] = 0; this.state[i] = ROLE.walk;
    }
    const frozen = eFrozen[i] > 0;
    const tdt = frozen ? 0 : dt;
    // ground speed from the displacement since the last full update (teleports ignored), smoothed ~0.12 s
    const dx = eX[i] - this.px[i], dz = eZ[i] - this.pz[i];
    this.px[i] = eX[i]; this.pz[i] = eZ[i];
    let gsp = dt > 1e-5 ? Math.sqrt(dx * dx + dz * dz) / dt : 0;
    if (gsp > 25) gsp = this.speed[i];
    const spd = this.speed[i] += (gsp - this.speed[i]) * Math.min(1, dt * 8);
    // rate-limited yaw + lean into the turn
    let dy = eYaw[i] - this.yaw[i];
    dy -= TAU * Math.round(dy / TAU);
    const maxStep = g.turn * dt;
    const step = dy > maxStep ? maxStep : dy < -maxStep ? -maxStep : dy;
    if (!frozen) { let y = this.yaw[i] + step; if (y > Math.PI) y -= TAU; else if (y < -Math.PI) y += TAU; this.yaw[i] = y; }
    const yr = dt > 0 ? step / dt : 0;
    this.yawRate[i] += (yr - this.yawRate[i]) * Math.min(1, dt * 6);
    // hit flinch: rising edge of the sim's flash
    const fl = eFlash[i];
    if (alive && fl > this.prevFlash[i] + 0.05) {
      this.flinch[i] = heavy ? 0.35 : 1;
      if (!heavy && !(this.trip[i] > 0) && this.lod[i] < 2) { this.trip[i] = 1; this.tripSide[i] = this.tripSide[i] ? -this.tripSide[i] : this.seed[i] < 0.5 ? 1 : -1; }
    }
    this.prevFlash[i] = fl;
    if (this.flinch[i] > 0) this.flinch[i] = Math.max(0, this.flinch[i] - tdt * (heavy ? 3 : 5.5));

    // ---- state selection
    let role: number;
    if (!alive) role = ROLE.death;
    else if (eAir[i]) role = ROLE.air;
    else if (v.eDown !== undefined && v.eDown[i] > 0) { role = ROLE.down; this.downT[i] = v.eDown[i]; }
    else if (heavy && v.eShoved !== undefined && v.eShoved[i] > 0) role = ROLE.hit;
    else if ((eStun !== undefined && eStun[i] > 0) || (eHeld !== undefined && eHeld[i] > 0)) role = ROLE.stun;
    else {
      const stalled = spd < ENEMY_TYPES[t].speed * 0.2;
      this.stall[i] = stalled ? this.stall[i] + dt : 0;
      const atk = atkIn >= 0 ? atkIn : this.stall[i] > 0.3 ? 1 : 0;
      role = atk > 0.5 ? ROLE.attack : spd < 0.15 ? ROLE.idle : ROLE.walk;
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
    if (this.fade[i] > 0) this.fade[i] = Math.max(0, this.fade[i] - tdt / (heavy ? 0.3 : 0.15));
    this.stTime[i] += tdt;
    if (role === ROLE.death) this.dieT[i] += dt;

    // ---- locomotion phase keeps running (distance-matched) so re-entering loco is seamless (inlined gaitPlayback)
    const scale = (eScale[i] || 1) * this.sizeJitter[i];
    const H = this.tH[t] * scale;
    const vg = isLoco(role) ? spd : 0;
    const ph0 = this.phase[i];
    let r = 0;
    if (this.tFly[t]) {
      r = g.wingHz / Math.sqrt(scale > 0.2 ? scale : 0.2) * (1 + this.flyVar[i] * 2 * g.rateVar) * (1 + Math.min(0.3, vg * 0.03));
    } else {
      let want = this.run[i];
      if (g.frRun !== Infinity) {
        const fr = (vg * vg) / (G * Math.max(1e-3, g.hipFrac * H));
        if (fr > g.frRun + 0.08) want = 1; else if (fr < g.frRun - 0.08) want = 0;
      } else want = 0;
      if (want !== this.run[i]) this.run[i] += (want - this.run[i]) * Math.min(1, tdt * 4);
      if (vg >= 0.15) r = vg / Math.max(1e-3, (this.tSnW[t] + (this.tSnR[t] - this.tSnW[t]) * this.run[i]) * H);
    }
    let ph = ph0 + r * (frozen ? 0 : pdt); ph -= Math.floor(ph);
    this.phase[i] = ph; this.rate[i] = frozen ? 0 : r;
    // footfalls (heavy enough to matter): position + ground height of the unit
    if (role === ROLE.walk && ta && g.impact * scale >= this.minFootfall) {
      const ff = (this.run[i] > 0.5 ? ta.clips.run : ta.clips.walk)?.footfalls;
      if (ff) for (let k = 0; k < ff.length; k++) if (crossed(ph0, ph, ff[k]) && this.eventCount < MAX_FOOTFALLS) {
        const n = this.eventCount++, e = n * 4;
        this.events[e] = eX[i]; this.events[e + 1] = eZ[i]; this.events[e + 2] = g.impact * (eScale[i] || 1); this.events[e + 3] = t;
        this.eventY[n] = eY[i];
      }
    }
    // body lean: forward into speed (accelerating), sideways into turns (centripetal: v·ω)
    this.pitch[i] = role === ROLE.walk ? Math.min(0.12, spd * 0.01) * (heavy ? 0.5 : 1) : 0;
    const rl = -spd * this.yawRate[i] * 0.03;
    if (eAir[i] && v.eTurn !== undefined && v.eTurn[i] !== 0) { // thrown: every body about its own axis
      const want = (((this.seed[i] * 7) % 1) - 0.5) * 2.6;
      this.roll[i] += (want - this.roll[i]) * Math.min(1, tdt * 7);
    } else if (role >= ROLE.air && Math.abs(this.roll[i]) > 0.2) this.roll[i] *= Math.max(0, 1 - tdt * 9);
    else this.roll[i] = rl > 0.2 ? 0.2 : rl < -0.2 ? -0.2 : rl;
    if (this.trip[i] > 0) { // thrown back by the blow, then over one foot, then upright: only drawn, it walks on as fast as before
      if (isLoco(role) || role === ROLE.attack) {
        const u = 1 - this.trip[i], out = Math.sin(Math.PI * Math.sqrt(u));
        this.pitch[i] += STAGGER.lean * (u < 0.4 ? -out : out * (u - 0.4) * 1.1); this.roll[i] += STAGGER.side * this.tripSide[i] * out;
      }
      this.trip[i] = Math.max(0, this.trip[i] - tdt / STAGGER.secs);
    }

    // ---- rows for the shader
    if (!ta) { this.rowA[i] = 0; this.rowB[i] = 0; this.blend[i] = 0; return; }
    const C = ta.clips;
    if (role === ROLE.walk || role === ROLE.idle && !C.idle) {
      const w = C.walk!, rc = C.run ?? w;
      this.rowA[i] = clipRow(w, ph); this.rowB[i] = clipRow(rc, ph); this.blend[i] = this.run[i];
    } else {
      let cm = C[ROLE_NAME[role]] ?? C.walk!, u = this.curU(i, t, role);
      // thrown: some spread-eagled, some doubled up, some limp
      if (role === ROLE.air && v.eTurn !== undefined && v.eTurn[i] !== 0 && this.seed[i] > 0.4) { if (this.seed[i] > 0.7 && C.hit) { cm = C.hit; u = 0.45; } else if (C.death) { cm = C.death; u = 0.3 + this.seed[i] * 0.4; } }
      this.rowA[i] = clipRow(cm, u); this.rowB[i] = this.rowA[i]; this.blend[i] = 0;
    }
    if (this.fade[i] > 0) {
      // collapse the current pose to one clip and fade from the previous one
      if (role === ROLE.walk) { const dom = this.run[i] > 0.5 ? C.run ?? C.walk! : C.walk!; this.rowA[i] = clipRow(dom, ph); }
      const pm = C[ROLE_NAME[this.prevRole[i]]] ?? C.walk!;
      const pu = isLoco(this.prevRole[i]) ? ph : this.prevU[i];
      this.rowB[i] = clipRow(pm, pu); this.blend[i] = smooth(this.fade[i]);
    } else if (this.flinch[i] > 0.05 && !heavy && role < ROLE.death && C.hit) {
      // light units: a quick partial hit-react over whatever they are doing
      if (role === ROLE.walk) { const dom = this.run[i] > 0.5 ? C.run ?? C.walk! : C.walk!; this.rowA[i] = clipRow(dom, ph); }
      this.rowB[i] = clipRow(C.hit, 0.15 + (1 - this.flinch[i]) * 0.6); this.blend[i] = 0.55 * this.flinch[i];
    }
  }

  /** phase 0..1 within the non-loco clip a slot is in */
  private curU(i: number, t: number, role: number): number {
    if (isLoco(role)) return this.phase[i];
    const c = this.clip(t, ROLE_NAME[role]);
    const g = GAIT[t];
    const dur = Math.max(0.05, c?.duration ?? 1);
    if (role === ROLE.down) return LYING * Math.min(1, this.downT[i] / RISE);
    if (role === ROLE.death) return Math.min(1, this.dieT[i] / Math.min(dur, this.dyMax[i] * 0.85));
    const rate = 1 + (this.seed[i] - 0.5) * 2 * g.rateVar;
    const u = (this.stTime[i] * rate) / dur + (c?.loop ? this.seed[i] : 0);
    return c?.loop || role === ROLE.attack ? u - Math.floor(u) : Math.min(1, u);
  }
}

const ROLE = { walk: 0, run: 1, idle: 2, attack: 3, hit: 4, stun: 5, air: 6, death: 7, down: 8 } as const;
const ROLE_NAME: ClipRole[] = ['walk', 'run', 'idle', 'attack', 'hit', 'stun', 'air', 'death', 'death']; // down: the end of the death clip, and back again
export const CLIP_IDS = ROLE_NAME.slice(0, 8);
const isLoco = (r: number): boolean => r === ROLE.walk || r === ROLE.run;
const smooth = (x: number): number => x * x * (3 - 2 * x);
const RISE = 0.42, LYING = 0.97;
const crossed = (a: number, b: number, f: number): boolean => (a <= b ? f > a && f <= b : f > a || f <= b);
function hash01(i: number): number { let x = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16; return (x >>> 0) / 4294967296; }
