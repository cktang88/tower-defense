// Everything the seven element verbs draw (docs/design/elements.md): the ground they write on (ground.ts, groundfx.ts).
// main.ts owns one ElementFx and calls update() once a frame after the horde renderer.
import type { Engine } from '../engine';
import type { World } from '../../sim/world';
import type { MapData } from '../../sim/map';
import type { FxEvent } from '../../sim/types';
import { ground, elementTime } from './ground';
import { GroundFx } from './groundfx';

export class ElementFx {
  private groundFx: GroundFx | null = null;
  /** last frame: CPU milliseconds */
  ms = 0;

  constructor(private engine: Engine) {}

  setWorld(map: MapData) {
    ground.clear();
    if (this.groundFx) this.groundFx.setMap(map); else this.groundFx = new GroundFx(this.engine.scene, map);
  }

  update(w: World, wave: number, dt: number, time: number, _events: readonly FxEvent[]) {
    const t0 = performance.now();
    elementTime.value = time;
    ground.update(w.surface, dt, wave);
    this.groundFx?.update(ground, this.engine.camera);
    this.ms = performance.now() - t0;
  }
}
