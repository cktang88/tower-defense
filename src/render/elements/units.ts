// The signs the element verbs hang on single foes. HordeRenderer calls unit() for every live foe it draws, with the
// exact place, height and yaw it drew it at, so nothing here can drift off a body.
import type * as THREE from 'three/webgpu';
import { MAX_ENEMIES, type HordeView } from '../../sim/types';
import type { Statues } from './statues';
import type { Marks } from './marks';
import type { GoldFx } from './gold';

/** sim arrays that World has and the plain HordeView (test fakes, previews) may lack */
export interface ElementView extends HordeView {
  eStatue?: Uint8Array; eIce?: Float32Array; eCarry?: Float32Array; eTrait?: Uint8Array; eRewound?: Uint8Array;
  eFury?: Float32Array; eShoved?: Float32Array; eGround?: Float32Array; eVx?: Float32Array; eVz?: Float32Array; eSerial?: ArrayLike<number>;
}
export interface UnitSink {
  beginUnits(cam: THREE.Camera): void;
  /** y: feet including hover; H, R: rendered height and radius; dist: to the camera */
  unit(v: ElementView, i: number, x: number, y: number, z: number, yaw: number, H: number, R: number, dist: number): void;
  /** a dead foe whose body must not be drawn (it shattered) */
  gone(i: number): boolean;
}

export class ElementUnits implements UnitSink {
  /** seconds each foe has been in ice */
  private iceAge = new Float32Array(MAX_ENEMIES);
  private inIce = new Uint8Array(MAX_ENEMIES);
  private dt = 0;
  constructor(private statues: Statues, private marks: Marks, private gold: GoldFx) {}

  /** before the horde renderer runs */
  setClock(dt: number) { this.dt = dt; }
  beginUnits() { this.statues.begin(); this.marks.begin(); this.gold.begin(); }

  gone(i: number) { return this.inIce[i] === 1; }

  unit(v: ElementView, i: number, x: number, y: number, z: number, yaw: number, H: number, R: number, _dist: number): void {
    if (v.eFrozen[i] > 0) {
      const st = !!v.eStatue?.[i];
      this.iceAge[i] += this.dt;
      this.inIce[i] = st && v.eFrozen[i] > 0.12 ? 1 : 0; // dying in the last instant is the thaw, and that body falls
      this.statues.add(x, y, z, yaw + i * 1.7, H, R, st, st ? Math.min(1.2, (v.eIce?.[i] ?? 0) / Math.max(1, v.eHp[i])) : 0, v.eFrozen[i], this.iceAge[i]);
    } else this.iceAge[i] = this.inIce[i] = 0;
    if ((v.eCarry?.[i] ?? 0) > 0) this.gold.sack(x, y, z, yaw, H, R, v.eCarry![i], v.eAnim[i]);
  }
}
