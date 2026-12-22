// "That did nothing": a blow whose element the foe wears gear against (sim event `resist`). The element's own symbol
// drops onto a dull iron cap over the foe's head, cracks down the middle and its halves tumble off, going to ash.
// Matte with a dark outline, never additive: hits glow, this must not. One mark per cue, drawn by marks.ts.
//
// The sim may send six a tick. A lane needs a handful to make the point, so a cue starts at most every START_GAP
// seconds, picked at random from what is in view, with ROOM metres round it, and never more than RESIST_CAP at once.
import { hypot } from '../fx/hypot';
import * as THREE from 'three/webgpu';
import type { FxEvent } from '../../sim/types';
import type { ElementId } from '../../sim/components';
import { ENEMY_TYPES } from '../../sim/enemies';
import { RENDER_SCALE } from '../horde/scale';
import { drawnX, drawnZ } from '../horde/place';
import { ELEMENT_INDEX, LOOK } from '../fx/palette';
import { MARK, type Marks } from './marks';

/** most cues on screen */
export const RESIST_CAP = 6;
/** seconds between two starts */
export const START_GAP = 0.13;
/** metres between two cues */
export const ROOM = 4.5;
const LIFE = 0.9, FAR = 130;

/** what a cue asks of the world */
export interface ResistView { eCount: number; eAlive: ArrayLike<number>; eType: ArrayLike<number>; eX: ArrayLike<number>; eY: ArrayLike<number>; eZ: ArrayLike<number>; eScale: ArrayLike<number>; eSerial: ArrayLike<number> }
interface Cue { t: number; x: number; y: number; z: number; foe: number; serial: number; el: number; r: number; g: number; b: number }

export class Resists {
  readonly cues: Cue[] = Array.from({ length: RESIST_CAP }, () => ({ t: LIFE, x: 0, y: 0, z: 0, foe: -1, serial: 0, el: 0, r: 0, g: 0, b: 0 }));
  private wait = 0;
  private v = new THREE.Vector3();
  constructor(private marks: Marks) {}

  reset() { this.wait = 0; for (const c of this.cues) c.t = LIFE; }
  get live() { let n = 0; for (const c of this.cues) if (c.t < LIFE) n++; return n; }

  private open(x: number, y: number, z: number, cam: THREE.Camera): boolean {
    // both are drawn up to half a metre off the place the sim names (horde/place.ts)
    for (const c of this.cues) if (c.t < LIFE && (c.x - x) ** 2 + (c.z - z) ** 2 < (ROOM + 1.1) ** 2) return false;
    if (cam.position.distanceToSquared(this.v.set(x, y, z)) > FAR * FAR) return false;
    this.v.project(cam);
    return Math.abs(this.v.x) < 0.95 && Math.abs(this.v.y) < 0.92 && this.v.z < 1;
  }

  update(w: ResistView, dt: number, events: readonly FxEvent[], cam: THREE.Camera) {
    this.wait -= dt;
    let slot: Cue | null = null;
    for (const c of this.cues) { c.t += dt; if (c.t >= LIFE) slot = c; }
    if (slot && this.wait <= 0) {
      let n = 0, x = 0, y = 0, z = 0, el: ElementId = 'fire';
      for (const e of events) if (e.t === 'resist' && this.open(e.x, e.y, e.z, cam) && Math.random() * ++n < 1) { x = e.x; y = e.y; z = e.z; el = e.element; }
      if (n) { this.wait = START_GAP; this.start(slot, w, x, y, z, el); }
    }
    const p = cam.position;
    for (const c of this.cues) {
      if (c.t >= LIFE) continue;
      const i = c.foe;
      if (i >= 0 && w.eAlive[i] && w.eSerial[i] === c.serial) { c.x = drawnX(w, i); c.y = w.eY[i] + top(w, i); c.z = drawnZ(w, i); } // walks with its foe
      const s = 3.5 * Math.min(1.6, Math.max(0.5, hypot(c.x - p.x, c.y - p.y, c.z - p.z) / 62));
      this.marks.add(MARK.RESIST, c.x, c.y + s * 0.38, c.z, c.el, s, s, 1, c.r, c.g, c.b, c.t / LIFE);
    }
  }

  private start(c: Cue, w: ResistView, x: number, y: number, z: number, el: ElementId) {
    // the event names no foe: it is the one standing there
    let best = -1, bd = 1;
    for (let i = 0; i < w.eCount; i++) if (w.eAlive[i]) { const d = (w.eX[i] - x) ** 2 + (w.eZ[i] - z) ** 2; if (d < bd) { bd = d; best = i; } }
    const col = el === 'gravity' ? LOOK.gravity.accent : LOOK[el].body; // its body violet sinks into the shadows of a pack
    c.t = 0; c.x = x; c.y = y + 1; c.z = z; c.el = ELEMENT_INDEX[el]; c.foe = best; c.serial = best < 0 ? 0 : w.eSerial[best];
    c.r = col[0]; c.g = col[1]; c.b = col[2];
  }
}

/** drawn height of a foe over its eY; the renderer adds a flyer's altitude */
const top = (w: ResistView, i: number) => (ENEMY_TYPES[w.eType[i]].alt ?? 0) + ENEMY_TYPES[w.eType[i]].height * (w.eScale[i] || 1) * (RENDER_SCALE[w.eType[i]] ?? 1);
