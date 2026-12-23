// The march nobody sees. A wave starts far out, and the first enemy needs 15 to 75 seconds to where the player looks. That time is still
// played, step by step and with the same outcome, only at once: until somebody is about to come into view, is hit, or has met something built.
import { ENEMY_TYPES } from '../sim/enemies';
import { FORTRESS, heightAt, pathPoint } from '../sim/map';
import type { World } from '../sim/world';

export type Sight = (x: number, y: number, z: number) => boolean;
/** it stops this many seconds before the first one is seen: time for the horn, and for a last look */
export const LEAD = 6.5;
/** steps between two looks, and the longest march, in seconds */
export const LOOK_EVERY = 8, LONGEST = 100;
/** metres from the middle of a road to where a crowd still walks */
const WIDE = 3.5;
const P = { x: 0, z: 0, tx: 0, tz: 0 };

/** what must not have changed for the march to go on unseen */
export const calmOf = (w: World): number => w.stats.damage + w.stats.leaked * 1e9;

/** will a walker or flyer of this pace, now `s` metres down its road (or here, in the air), be seen within `secs` seconds? A road may cut a corner of the picture and leave it again */
function soon(w: World, sight: Sight, path: number, s: number, x: number, y: number, z: number, speed: number, secs: number): boolean {
  for (let k = 0; k <= 5; k++) {
    const way = speed * secs * k * 0.2;
    if (path >= 0) pathPoint(w.map.paths[path], s + way, P);
    else { const dx = FORTRESS.x - x, dz = FORTRESS.z - z, f = Math.min(1, way / (Math.sqrt(dx * dx + dz * dz) || 1)); P.x = x + dx * f; P.z = z + dz * f; }
    if (sight(P.x, y, P.z)) return true;
    if (path >= 0 && (sight(P.x - P.tz * WIDE, y, P.z + P.tx * WIDE) || sight(P.x + P.tz * WIDE, y, P.z - P.tx * WIDE))) return true; // its shoulders
  }
  return false;
}
/** somebody is in view, will be within LEAD seconds, or stands before a barricade or soldiers */
export function arriving(w: World, sight: Sight): boolean {
  const { eX, eY, eZ } = w, paths = w.map.paths, near = (q: { x: number; z: number }, x: number, z: number) => (q.x - x) ** 2 + (q.z - z) ** 2 < 400;
  for (let i = 0; i < w.eCount; i++) {
    if (!w.eAlive[i]) continue;
    const x = eX[i], y = eY[i] + 1, z = eZ[i];
    if (sight(x, y, z) || soon(w, sight, w.ePath[i], w.eS[i], x, y, z, w.eSpeed[i], LEAD)) return true;
    for (const q of w.barricades) if (near(q, x, z)) return true;
    for (const q of w.posts) if (near(q, x, z)) return true;
  }
  // whoever comes out of a rift in the next seconds: it may lie right beside the picture
  const Q = w.spawnQueue, done = new Set<number>();
  for (let k = Q.length - 1; k >= 0 && Q[k].at < w.spawnClock + LEAD; k--) {
    const o = Q[k], path = o.path % paths.length, d = ENEMY_TYPES[o.type], key = path * 100 + o.type, from = paths[path].spawn;
    if (done.has(key)) continue; // the first of a kind on a road gets furthest
    done.add(key);
    if (soon(w, sight, d.flying ? -1 : path, 0, from.x, heightAt(w.map, from.x, from.z) + 1, from.z, d.speed * 1.1 * w.diff.speed, w.spawnClock + LEAD - Math.max(Q[k].at, w.spawnClock))) return true;
  }
  return false;
}
