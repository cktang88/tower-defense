// The signs the element verbs hang on single foes. HordeRenderer calls unit() for every live foe it draws, with the
// exact place, height and yaw it drew it at, so nothing here can drift off a body.
import { hypot } from '../fx/hypot';
import type * as THREE from 'three/webgpu';
import { MAX_ENEMIES, type HordeView } from '../../sim/types';
import { TRAIT_CENSER } from '../../sim/surface';
import type { Statues } from './statues';
import { MARK, type Marks } from './marks';
import type { GoldFx } from './gold';
import { crowd } from '../horde/crowd';
import type { Moments } from './moments';
import type { TraitProps } from './props';

/** sim arrays that World has and the plain HordeView (test fakes, previews) may lack */
export interface ElementView extends HordeView {
  eStatue?: Uint8Array; eIce?: Float32Array; eCarry?: Float32Array; eTrait?: Uint8Array; eRewound?: Uint8Array;
  eFury?: Float32Array; eShoved?: Float32Array; eGround?: Float32Array; eVx?: Float32Array; eVz?: Float32Array; eSerial?: ArrayLike<number>;
}
export interface UnitSink {
  beginUnits(cam: THREE.Camera): void;
  /** y: feet including hover; H, R: rendered height and radius; dist: to the camera */
  unit(v: ElementView, i: number, x: number, y: number, z: number, yaw: number, H: number, R: number, dist: number): void;
  /** a live foe out of view: keep track of it without drawing, so coming into view sets nothing off */
  hidden?(v: ElementView, i: number): void;
  /** does this foe carry a sign that has to show at any distance (gear, loot, fury, rewound, grounded)? */
  marked?(v: ElementView, i: number): boolean;
  /** nothing to draw on this foe, nothing begun or ended since last frame: all unit() would do is note its yaw, so the caller does (its seven numbers would be boxed) */
  plain?(v: ElementView, i: number): boolean;
  readonly yaw?: Float32Array;
  /** a dead foe whose body must not be drawn (it shattered) */
  gone(i: number): boolean;
}

export class ElementUnits implements UnitSink {
  /** seconds each foe has been in ice */
  private iceAge = new Float32Array(MAX_ENEMIES);
  private inIce = new Uint8Array(MAX_ENEMIES);
  private wasSick = new Uint8Array(MAX_ENEMIES); private wasShoved = new Uint8Array(MAX_ENEMIES);
  /** where each foe was drawn last (the rewind afterimage needs the pose of the moment it was struck) */
  readonly yaw = new Float32Array(MAX_ENEMIES);
  private nFury = 0; private nGlyph = 0;
  private dt = 0;
  constructor(private statues: Statues, private marks: Marks, private gold: GoldFx, private moments: Moments, private props: TraitProps) {}

  /** before the horde renderer runs */
  setClock(dt: number) { this.dt = dt; this.clock += dt; }
  beginUnits() { this.frame++; this.statues.begin(); this.marks.begin(); this.gold.begin(); this.props.begin(); this.nFury = this.nGlyph = 0; }

  /** censer-bearers drawn this frame and last: slot -> place and frame, to see one fall */
  private censers = new Map<number, { x: number; y: number; z: number; f: number }>();
  private frame = 0; private clock = 0;
  private censer(i: number, x: number, y: number, z: number, H: number, mn: number) {
    const c = this.censers.get(i);
    if (c) { c.x = x; c.y = y; c.z = z; c.f = this.frame; } else this.censers.set(i, { x, y, z, f: this.frame });
    if (this.censers.size > 60 && i % 3) return;
    // low rolls of smoke turning about the bearer and walking with it; the ground shader draws the hem
    for (let n = 0; n < 9; n++) {
      const a = n * 0.9 + this.clock * 0.22 * (n & 1 ? 1 : -1) + i, r = 0.6 + Math.sqrt((n * 0.618) % 1) * 2.7;
      this.marks.add(MARK.VEIL, x + Math.sin(a) * r, y + 0.75 + (n % 3) * 0.22, z + Math.cos(a) * r, (i * 0.37 + n * 0.21) % 1, 3.8, 2.8, 1, 0, 0, 1, this.clock * 0.16 * (n & 1 ? 1 : -1) + n);
    }
    const g = Math.max(mn * 1.5, 1.1);
    this.marks.add(MARK.UNSEEN, x, y + H + 0.7 + g * 0.4, z, 0, g, g, 1);
  }
  /** after the horde: smoke whose bearer is gone falls in on itself */
  endUnits(v: ElementView) {
    for (const [i, c] of this.censers) if (c.f !== this.frame) { this.censers.delete(i); if (!v.eAlive[i]) this.moments.smokeFalls(c.x, c.y, c.z); }
  }

  marked(v: ElementView, i: number): boolean { return (v.eTrait?.[i] ?? 0) > 0 || (v.eCarry?.[i] ?? 0) > 0 || (v.eFury?.[i] ?? 0) > 0 || (v.eRewound?.[i] ?? 0) > 0 || (v.eGround?.[i] ?? 0) > 0; }
  plain(v: ElementView, i: number): boolean {
    if (v.eFrozen[i] > 0 || this.marked(v, i) || (v.ePoison[i] > 0 ? 1 : 0) !== this.wasSick[i]
      || ((v.eShoved?.[i] ?? 0) > 0 || (v.eAir[i] && (v.eGrav?.[i] ?? 0) > 0) ? 1 : 0) !== this.wasShoved[i]) return false;
    this.iceAge[i] = this.inIce[i] = 0;
    return true;
  }
  hidden(v: ElementView, i: number): void {
    if (v.eFrozen[i] > 0) { this.iceAge[i] += this.dt; this.inIce[i] = v.eStatue?.[i] && v.eFrozen[i] > 0.12 ? 1 : 0; } else this.iceAge[i] = this.inIce[i] = 0;
    this.yaw[i] = v.eYaw[i];
    this.wasSick[i] = v.ePoison[i] > 0 ? 1 : 0;
    this.wasShoved[i] = (v.eShoved?.[i] ?? 0) > 0 || (v.eAir[i] && (v.eGrav?.[i] ?? 0) > 0) ? 1 : 0;
  }

  gone(i: number) { return this.inIce[i] === 1; }

  unit(v: ElementView, i: number, x: number, y: number, z: number, yaw: number, H: number, R: number, dist: number): void {
    if (v.eFrozen[i] > 0) {
      const st = !!v.eStatue?.[i];
      this.iceAge[i] += this.dt;
      this.inIce[i] = st && v.eFrozen[i] > 0.12 ? 1 : 0; // dying in the last instant is the thaw, and that body falls
      this.statues.add(x, y, z, yaw + i * 1.7, H, R, st, st ? Math.min(1.2, (v.eIce?.[i] ?? 0) / Math.max(1, v.eHp[i])) : 0, v.eFrozen[i], this.iceAge[i], !!v.aloft?.(i));
    } else this.iceAge[i] = this.inIce[i] = 0;
    this.yaw[i] = yaw;
    const trait = v.eTrait?.[i] ?? 0;
    if (trait) this.props.add(trait, i, v.eType[i], x, y, z, yaw, H, R, v.eAnim[i], dist);
    const sick = v.ePoison[i] > 0 ? 1 : 0;
    if (sick !== this.wasSick[i]) { this.wasSick[i] = sick; if (sick && dist < 130) this.moments.infect(x, y, z, H); }
    // thrown by gravity: shoved up the road, or hurled off a ledge
    const vx = v.eVx?.[i] ?? 0, vz = v.eVz?.[i] ?? 0, thrown = (v.eShoved?.[i] ?? 0) > 0 || (v.eAir[i] && (v.eGrav?.[i] ?? 0) > 0) ? 1 : 0;
    if (thrown !== this.wasShoved[i]) {
      this.wasShoved[i] = thrown;
      const sp = hypot(vx, vz);
      if (thrown && sp > 2 && dist < 130) this.moments.shove(x, y, z, vx / sp, vz / sp, R);
    }
    const mn = dist * 0.0145; // about 13 px at 720p
    if (trait === TRAIT_CENSER) this.censer(i, x, y, z, H, mn);
    if ((v.eFury?.[i] ?? 0) > 0) {
      // Furious: nothing can delay it. Alone or nearly so: a crimson blaze behind the body. In a pack that would build a
      // red wall, so it sinks to one crimson flame over every few heads, and coals under one foe in four
      const pk = crowd.packedNear(x, z), h = (i * 0.618034) % 1, k = Math.min(1, v.eFury![i] * 2), big = Math.max(0, 1 - pk * 2.5);
      if (h > pk * 0.75 && !v.aloft?.(i)) this.marks.add(MARK.FURYRING, x, v.eY[i] + 0.1, z, 0, Math.max(mn * 2, R * (3.1 - 0.9 * pk)), 0, k * (1 - 0.45 * pk));
      if (big < 1 && dist < 110) { const some = Math.max(0.12, crowd.share(x, z, 1.5)), h2 = (i * 0.7548777) % 1; if (h2 < some) { const g = Math.max(mn * 1.1, 0.95) * (0.8 + 0.6 * h * h) * (1 + 0.5 * (1 - some)); this.marks.add(MARK.BROW, x, y + H * 0.5 + g * 0.8, z, h, g * 1.7, g * (1.7 + 1.1 * h), k * (1 - big)); } }
      if (big > 0.02 && this.nFury++ < 60) this.marks.add(MARK.FURY, x, y, z, (i * 0.618) % 1, Math.max(mn * 3, R * 5), H * (0.9 + 1.1 * big), k * big, R * 0.8);
    }
    if (v.eRewound?.[i] && dist < 110 && (i * 0.618) % 1 > crowd.packed(x, z) * 0.65 && this.nGlyph++ < 90) { const g = Math.max(mn, 0.75); this.marks.add(MARK.GLYPH, x, y + H + 0.55 + g * 0.4, z, 0, g, g * 1.25, 1); }
    if ((v.eGround?.[i] ?? 0) > 0) this.marks.add(MARK.CHEVRON, x, y + H + 0.9, z, 0, Math.max(mn * 1.3, 1.4), Math.max(mn * 1.6, 1.9), 1);
    if ((v.eCarry?.[i] ?? 0) > 0) this.gold.sack(x, y, z, yaw, H, R, v.eCarry![i], v.eAnim[i]);
  }
}
