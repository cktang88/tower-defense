// Everything the seven element verbs draw (docs/design/elements.md): the ground they write on (ground.ts, groundfx.ts),
// the signs on single foes (units.ts, statues.ts), coins (gold.ts), worn gear (props.ts), short scenes (moments.ts, ghosts.ts, callouts.ts), thrown pieces (flyers.ts) and flat or billboard marks (marks.ts).
// main.ts owns one ElementFx: beginFrame() before the horde renderer (it reports each foe to `units`), update() after.
import { setLand } from '../fx/land';
import * as THREE from 'three/webgpu';
import type { Engine } from '../engine';
import type { HordeRenderer } from '../horde';
import type { World } from '../../sim/world';
import { VERB } from '../../sim/surface';
import { floorAt, type MapData } from '../../sim/map';
import type { FxEvent } from '../../sim/types';
import { ground, elementTime } from './ground';
import { GroundFx } from './groundfx';
import { Marks } from './marks';
import { Statues } from './statues';
import { ElementUnits } from './units';
import { Moments } from './moments';
import { Resists } from './resist';
import { Ghosts } from './ghosts';
import { RENDER_SCALE } from '../horde/scale';
import { TraitProps } from './props';
import { Callouts } from './callouts';
import { GoldFx } from './gold';
import { Flyers, gemMaterial, shardGeometry } from './flyers';

const rnd = Math.random; // render-only: never touches the sim's stream

export class ElementFx {
  readonly group = new THREE.Group();
  readonly marks = new Marks(this.group);
  readonly statues = new Statues(this.group);
  readonly gold = new GoldFx(this.group, this.marks);
  readonly moments = new Moments(this.marks);
  readonly resists = new Resists(this.marks);
  readonly callouts = new Callouts(this.group, this.moments);
  readonly ghosts = new Ghosts(this.group);
  readonly props = new TraitProps(this.group);
  readonly units = new ElementUnits(this.statues, this.marks, this.gold, this.moments, this.props);
  private poseRow: ((slot: number) => number) | null = null;
  readonly shards = new Flyers(this.group, shardGeometry(), gemMaterial([0.5, 0.85, 1.1], 0.18), 384, 'ice-shards');
  private groundFx: GroundFx | null = null;
  private map!: MapData;
  /** last frame: CPU milliseconds, without the per-foe part (that runs inside the horde renderer) */
  ms = 0;

  constructor(private engine: Engine) {
    this.group.name = 'elements';
    engine.scene.add(this.group);
  }

  /** connect the horde renderer: it reports every foe it draws, and lends its meshes and poses */
  attach(h: HordeRenderer) {
    h.elements = this.units;
    this.ghosts.source = this.props.source = (t) => h.bodySource(t);
    this.poseRow = this.props.poseRow = (i) => h.animator?.rowA[i] ?? 0;
  }

  setWorld(map: MapData) {
    this.map = map; setLand(map);
    ground.clear(); this.callouts.gate.reset(); this.resists.reset();
    if (this.groundFx) this.groundFx.setMap(map); else this.groundFx = new GroundFx(this.engine.scene, map);
  }

  beginFrame(dt: number, time: number) { elementTime.value = time; this.units.setClock(dt); this.shards.begin(time); this.gold.coins.begin(time); }

  /** real: seconds on the wall clock, for what has to be read */
  update(w: World, wave: number, dt: number, events: readonly FxEvent[], real = dt) {
    const t0 = performance.now();
    this.marks.open(); this.units.endUnits(w);
    ground.update(w.surface, dt);
    this.groundFx?.update(ground, this.engine.camera);
    this.callouts.gate.wave = wave;
    let bursts = 0, back = 0;
    for (const e of events) {
      if (e.t === 'shatter' && bursts < 24) this.shatter(e.x, e.y, e.z, e.scale, bursts++ < 6 ? 20 : 5);
      else if (e.t === 'jolt') { const t = w.towers.find((q) => q.id === e.towerId); this.moments.jolt(e.x, e.y, e.z, t ? t.y : e.y - 4); }
      else if (e.t === 'rewind' && back++ < 8) this.rewind(w, e.x0, e.y0, e.z0, e.x1, e.y1, e.z1);
      else if (e.t === 'reaction') this.callouts.reaction(e.name, e.x, e.y, e.z, floorAt(this.map, e.x, e.z, e.y), elementTime.value);
      else if (e.t === 'guard') this.moments.guard(e.x, e.y, e.z);
    }
    this.resists.update(w, dt, events, this.engine.camera);
    this.callouts.update(real); this.moments.update(dt); this.ghosts.update(dt);
    this.gold.events(events); this.gold.update(w, dt, events, VERB.pileLife);
    this.gold.commit(); this.props.commit(); this.statues.commit(); this.shards.commit(); this.marks.commit();
    if (this.warm > 0) this.prewarm();
    this.ms = performance.now() - t0;
  }

  /** the first frames (menu) draw one empty instance of everything, so no shader is built in the middle of a wave */
  warm = 3;
  private prewarm() {
    this.warm--;
    const pools = [this.marks.pool, this.statues.pool, this.gold.heaps, this.gold.sacks, this.gold.coins.pool, this.shards.pool, ...this.props.pools.flat().map((p) => p.pool), this.groundFx?.sprites, this.groundFx?.crystals];
    for (const p of pools) if (p && p.count === 0) { p.data.fill(0, 0, p.stride); p.count = 1; p.commit(); if (!this.warm) p.count = 0; }
  }

  private rewind(w: World, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
    // the event names no foe: it is the nearest rewound one to where it was put
    let best = -1, bd = 9;
    for (let i = 0; i < w.eCount; i++) if (w.eAlive[i] && w.eRewound[i]) { const d = (w.eX[i] - x1) ** 2 + (w.eZ[i] - z1) ** 2; if (d < bd) { bd = d; best = i; } }
    const g0 = floorAt(this.map, x0, z0, y0), g1 = floorAt(this.map, x1, z1, y1);
    this.moments.rewind(x0, y0, z0, g0, x1, y1, z1, g1);
    if (best >= 0) this.ghosts.add(w.eType[best], x0, g0, z0, this.units.yaw[best], (w.eScale[best] || 1) * (RENDER_SCALE[w.eType[best]] ?? 1), this.poseRow?.(best) ?? 0);
  }

  /** the ice breaks from the top down and the pieces reach the 3 m the burst hurts */
  private shatter(x: number, y: number, z: number, H: number, n: number) {
    const s = Math.min(1.6, 0.6 + H * 0.2), floor = floorAt(this.map, x, z, y) + 0.05;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + rnd() * 0.8, sp = 2.2 + rnd() * 3.4, up = 3 + rnd() * 5;
      this.shards.emit(x + Math.sin(a) * 0.4, y + H * (0.15 + 0.8 * rnd()), z + Math.cos(a) * 0.4, Math.sin(a) * sp, up, Math.cos(a) * sp, 1.0 + rnd() * 0.7, s * (0.5 + rnd() * 0.8), floor, rnd(), 1.4);
    }
  }
}
