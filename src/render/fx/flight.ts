// Where next wave's fliers will pass. They leave the rift and cut straight to the gate, ignoring the road, so a
// defence that covers every bend can still have nothing under them. Drawn as dashed lines in the build phase.
import { ENEMY_TYPES } from '../../sim/enemies';
import { FORTRESS, heightAt, type MapData } from '../../sim/map';
import type { WavePlan } from '../../sim/waves';

export interface FlightSeg { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; /** 1 = a flier host, 0.45 = a few among a mixed one */ I: number }

const STEP = 6.4; // a whole number of dashes, so the pattern runs on from segment to segment
const ALT = ENEMY_TYPES.find((d) => d.kind === 'imp')!.alt!;

/** one polyline per road that brings fliers, at about their flight height */
export function flightLines(map: MapData, plan: WavePlan): FlightSeg[] {
  const out: FlightSeg[] = [];
  const gx = FORTRESS.x, gz = FORTRESS.z + FORTRESS.r * 0.5;
  for (const l of plan.lanes) {
    const road = map.paths[l.path];
    if (!road || !l.fliers) continue;
    const I = l.fliers >= l.bodies * 0.5 ? 1 : 0.45;
    const { x, z } = road.spawn, d = Math.hypot(gx - x, gz - z), n = Math.floor((d - FORTRESS.r) / STEP);
    const ground = (k: number) => { const f = (k * STEP) / d; return Math.max(heightAt(map, x + (gx - x) * f, z + (gz - z) * f), 0.5); };
    // averaged over ~30 m so the line arcs over the hills instead of tracing every hummock, but never sinks into one
    const at = (k: number) => {
      let y = 0;
      for (let j = -2; j <= 2; j++) y += ground(Math.max(0, Math.min(n, k + j))) / 5;
      const f = (k * STEP) / d;
      return { x: x + (gx - x) * f, y: Math.max(y + ALT, ground(k) + 1.5), z: z + (gz - z) * f };
    };
    for (let k = 0; k < n; k++) { const a = at(k), b = at(k + 1); out.push({ x0: a.x, y0: a.y, z0: a.z, x1: b.x, y1: b.y, z1: b.z, I }); }
  }
  return out;
}
