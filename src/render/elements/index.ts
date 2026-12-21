// Everything the seven element verbs draw (docs/design/elements.md): the ground they write on (ground.ts, groundfx.ts),
// the signs on single foes (units.ts, statues.ts), coins (gold.ts), thrown pieces (flyers.ts) and flat or billboard marks (marks.ts).
// main.ts owns one ElementFx: beginFrame() before the horde renderer (it reports each foe to `units`), update() after.
import * as THREE from 'three/webgpu';
import type { Engine } from '../engine';
import type { World } from '../../sim/world';
import { VERB } from '../../sim/surface';
import { heightAt, type MapData } from '../../sim/map';
import type { FxEvent } from '../../sim/types';
import { ground, elementTime } from './ground';
import { GroundFx } from './groundfx';
import { Marks } from './marks';
import { Statues } from './statues';
import { ElementUnits } from './units';
import { GoldFx } from './gold';
import { Flyers, gemMaterial, shardGeometry } from './flyers';

const rnd = Math.random; // render-only: never touches the sim's stream

export class ElementFx {
  readonly group = new THREE.Group();
  readonly marks = new Marks(this.group);
  readonly statues = new Statues(this.group);
  readonly gold = new GoldFx(this.group, this.marks, (x, z) => heightAt(this.map, x, z));
  readonly units = new ElementUnits(this.statues, this.marks, this.gold);
  readonly shards = new Flyers(this.group, shardGeometry(), gemMaterial([0.5, 0.85, 1.1], 0.18), 384, 'ice-shards');
  private groundFx: GroundFx | null = null;
  private map!: MapData;
  /** last frame: CPU milliseconds, without the per-foe part (that runs inside the horde renderer) */
  ms = 0;

  constructor(private engine: Engine) {
    this.group.name = 'elements';
    engine.scene.add(this.group);
  }

  setWorld(map: MapData) {
    this.map = map;
    ground.clear();
    if (this.groundFx) this.groundFx.setMap(map); else this.groundFx = new GroundFx(this.engine.scene, map);
  }

  beginFrame(dt: number, time: number) { elementTime.value = time; this.units.setClock(dt); this.shards.begin(time); this.gold.coins.begin(time); }

  update(w: World, wave: number, dt: number, events: readonly FxEvent[]) {
    const t0 = performance.now();
    ground.update(w.surface, dt, wave);
    this.groundFx?.update(ground, this.engine.camera);
    let bursts = 0;
    for (const e of events) if (e.t === 'shatter' && bursts < 24) this.shatter(e.x, e.y, e.z, e.scale, bursts++ < 6 ? 20 : 5);
    this.gold.events(events); this.gold.update(w, dt, events, VERB.pileLife);
    this.gold.commit(); this.statues.commit(); this.shards.commit(); this.marks.commit();
    this.ms = performance.now() - t0;
  }

  /** the ice breaks from the top down and the pieces reach the 3 m the burst hurts */
  private shatter(x: number, y: number, z: number, H: number, n: number) {
    const s = Math.min(1.6, 0.6 + H * 0.2), floor = heightAt(this.map, x, z) + 0.05;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + rnd() * 0.8, sp = 2.2 + rnd() * 3.4, up = 3 + rnd() * 5;
      this.shards.emit(x + Math.sin(a) * 0.4, y + H * (0.15 + 0.8 * rnd()), z + Math.cos(a) * 0.4, Math.sin(a) * sp, up, Math.cos(a) * sp, 1.0 + rnd() * 0.7, s * (0.5 + rnd() * 0.8), floor, rnd(), 1.4);
    }
  }
}
