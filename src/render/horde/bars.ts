// Which foes wear a health bar. In a horde the bars hide what they are about, so by themselves they show where they help:
// on champions, ogres and bosses, on the foe that is selected or under the pointer, and on everyone else only while few
// are in view or the camera is close. The setting can also show them on every hurt foe, or on none.
import { AFFIX } from '../../sim/enemies';
import { MAX_ENEMIES } from '../../sim/types';

export type BarSetting = 'auto' | 'always' | 'never';
export const BARS = {
  /** the rank and file wear theirs with this many foes in view, until there are more than `many` */
  few: 40, many: 50,
  /** ... and within this many metres of the camera, until they are `far` */
  near: 28, far: 34,
  /** seconds from nothing to whole */
  fade: 0.35,
};

/** kind and cover in one number, as hpBarMaterial reads it: 1.0 is kind 1 in full, 1.98 the same at nothing */
export const barKind = (kind: number, shown: number): number => kind + 0.98 * (1 - shown);

export class BarRule {
  setting: BarSetting = 'auto';
  /** slots of the foe that is selected and of the one under the pointer; -1: none */
  selected = -1; hovered = -1;
  /** how much of each foe's bar is there, 0..1 */
  readonly shown = new Float32Array(MAX_ENEMIES);
  private few = true;
  private step = 0;

  /** a new frame: seconds since the last one, and how many foes were in view in it */
  begin(dt: number, inView: number): void {
    this.step = dt / BARS.fade;
    this.few = inView <= (this.few ? BARS.many : BARS.few);
  }

  wants(i: number, hurt: boolean, affix: number, big: boolean, dist2: number): boolean {
    if (this.setting === 'never') return false;
    if (i === this.selected || i === this.hovered) return true;
    if (!hurt) return false;
    if (this.setting === 'always' || big || (affix & AFFIX.champion) !== 0 || this.few) return true;
    const r = this.shown[i] > 0 ? BARS.far : BARS.near;
    return dist2 < r * r;
  }

  /** one frame further towards there or gone */
  ease(i: number, want: boolean): number {
    const s = this.shown[i];
    if (want) return s < 1 ? (this.shown[i] = Math.min(1, s + this.step)) : 1;
    return s > 0 ? (this.shown[i] = Math.max(0, s - this.step)) : 0;
  }
}
