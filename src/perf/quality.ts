// Applies the governor's rungs (governor.ts) to the running renderer. Nothing here rebuilds a shader or touches the sim.
import type * as THREE from 'three/webgpu';
import type { Engine } from '../render/engine';
import type { FxRenderer } from '../render/fx';
import type { HordeRenderer } from '../render/horde';
import { LOD0_SIZE_PER_100M, LOD2_SIZE_PER_100M, QUAD_SIZE_PER_100M } from '../render/horde/levels';
import { thrift } from '../render/environment/plain';
import { Eased } from './ease';
import { perf, HITCH_MS } from './monitor';
import { Governor, LAVISH, LOAD, PICTURE, ShadowBeat, shadowEvery, type QualityId } from './governor';

const KEY = 'cataclysm-foundry-auto-quality-2'; // 2: more rungs
const saved = (): { picture: number; load: number } | null => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; } };

export class Quality {
  readonly governor: Governor;
  private beat = new ShadowBeat(); private eased: Eased;
  private sun: THREE.DirectionalLight | null = null;
  constructor(private o: { engine: Engine; horde: HordeRenderer; fx: FxRenderer }, quality: QualityId) {
    this.governor = new Governor(quality, saved());
    this.governor.canShrink = () => o.engine.canShrink();
    this.governor.onChange = () => {
      this.apply();
      // the next visit starts where this one settled
      if (this.governor.auto) try { localStorage.setItem(KEY, JSON.stringify({ picture: this.governor.picture, load: this.governor.load })); } catch { /* private window */ }
    };
    this.eased = new Eased(PICTURE[this.governor.picture]);
    this.apply(); this.show();
  }
  set(q: QualityId): void { if (q !== this.governor.quality) this.governor.set(q); }

  private apply(): void {
    const { engine, horde, fx } = this.o, p = PICTURE[this.governor.picture], l = LOAD[this.governor.load];
    engine.setScale(p.scale);
    engine.post?.setGlare(p.glareEvery); engine.post?.setSteady(p.steady);
    horde.farSize = LOD2_SIZE_PER_100M * l.far; horde.quadSize = QUAD_SIZE_PER_100M * l.far;
    const ultra = this.governor.quality === 'ultra';
    horde.budget = l.crowd * (ultra ? LAVISH.crowd : 1); horde.nearSize = LOD0_SIZE_PER_100M * l.far * (ultra ? LAVISH.near : 1);
    fx.detail = l.particles;
  }

  /** what eases in: on the rocks, on the ground, in the shade */
  private show(): void { const { ao, relief, near, ground } = this.eased.now; this.o.engine.post?.setAO(ao); thrift.set(relief, near, ground); }

  /** once per frame, before drawing: judges the last frame and says whether the shadow map is redrawn in this one */
  frame(simRan: boolean): boolean {
    const n = perf.frames;
    if (n > 0) { const i = (n - 1) % perf.gaps.length, gap = perf.gaps[i]; if (gap < HITCH_MS * 4) this.governor.frame(gap, perf.works[i]); else this.governor.reset(); }
    if (this.eased.step(PICTURE[this.governor.picture], n > 0 ? perf.gaps[(n - 1) % perf.gaps.length] / 1000 : 0)) this.show();
    const sun = (this.sun ??= (this.o.engine.scene.getObjectByName('sun') as THREE.DirectionalLight | undefined) ?? null);
    const due = this.beat.due(shadowEvery(PICTURE[this.governor.picture].shadowEvery, this.o.engine.camera.position.y), simRan);
    if (sun) { sun.shadow.autoUpdate = false; if (due) sun.shadow.needsUpdate = true; }
    return due;
  }
}
