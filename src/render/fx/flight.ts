// Where next wave's flyers will pass. They leave the rift and cut straight to the gate, ignoring the road, so a
// defence that covers every bend can still have nothing under them. One smooth arc per road that brings flyers, high
// enough to clear every hill; render/routes draws it as winged signs in the air with their shadows on the ground.
import { hypot } from './hypot';
import { ENEMY_TYPES } from '../../sim/enemies';
import { FORTRESS, floorAt, roadAt, type MapData } from '../../sim/map';
import type { WavePlan } from '../../sim/waves';

export interface FlightSeg { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; road: number; /** 1 = a flyer host, 0.45 = a few among a mixed one */ I: number }

const STEP = 8.5, SWING = 4.5;
const ALT = ENEMY_TYPES.find((d) => d.kind === 'imp')!.alt!;

export function flightLines(map: MapData, plan: Pick<WavePlan, 'lanes'>): FlightSeg[] {
  const out: FlightSeg[] = [];
  const gx = FORTRESS.x, gz = FORTRESS.z + FORTRESS.r * 0.5;
  for (const l of plan.lanes) {
    const road = map.paths[l.path];
    if (!road || !l.fliers) continue;
    const I = l.fliers >= l.bodies * 0.5 ? 1 : 0.45;
    const { x, z } = road.spawn, d = hypot(gx - x, gz - z), n = Math.floor((d - FORTRESS.r) / STEP), F = (n * STEP) / d;
    const ground = (f: number) => Math.max(floorAt(map, x + (gx - x) * f, z + (gz - z) * f), 0.5);
    // the lowest arc that keeps the flyers' own height above both ends and clears every hill on the way
    const y0 = ground(0.03) + ALT, y1 = ground(F) + ALT, bow = (f: number) => Math.sin((Math.PI * Math.min(f, F)) / F);
    let H = d * 0.05;
    for (let f = 0.04; f < F - 0.03; f += 1 / d) H = Math.max(H, (ground(f) + 2.5 - y0 - ((y1 - y0) * f) / F) / bow(f));
    // an arc right above a road would cover the arrows on it: that one swings a few metres to the side (flyers spread wider than this)
    let over = 0;
    for (let f = 0.1; f < F; f += 0.02) if (roadAt(map, x + (gx - x) * f, z + (gz - z) * f) > 0.5) over += 0.02;
    const side = over > F * 0.3 ? SWING : 0, sx = (-(gz - z) / d) * side, sz = ((gx - x) / d) * side;
    const at = (k: number) => { const f = (k * STEP) / d, b = bow(f), s = Math.sqrt(b); return { x: x + (gx - x) * f + sx * s, y: y0 + ((y1 - y0) * f) / F + Math.min(H, 26) * b, z: z + (gz - z) * f + sz * s }; };
    for (let k = 0; k < n; k++) { const a = at(k), b = at(k + 1); out.push({ x0: a.x, y0: a.y, z0: a.z, x1: b.x, y1: b.y, z1: b.z, road: l.path, I }); }
  }
  return out;
}
