// A sensible player's hands on the golem, for the balance bots. Not a micromanager: he is posted where the towers shoot
// most on the road with the most health still coming, moved at most every 15 s, and the two skills are used when they
// have something to bite on. Whoever slips past, the golem goes after by himself.
import type { World } from '../../src/sim/world';
import { ENEMY_TYPES } from '../../src/sim/enemies';
let look = 0, moveAt = 0;
export function drive(world: World, dt: number) {
  const w = world as any, h = w.hero;
  if (w.time < look && look - w.time < 1) return;
  look = w.time + 0.5;
  if (moveAt - w.time > 15) moveAt = 0; // a new run
  if (h.respawn > 0) return;
  const press = w.map.paths.map(() => 0);
  let near = 0, heavy = 0, last = 1e9;
  for (let i = 0; i < w.eCount; i++) {
    if (!w.eAlive[i] || w.ePath[i] < 0 || w.eAir[i]) continue;
    const left = w.map.paths[w.ePath[i]].length - w.eS[i];
    press[w.ePath[i]] += w.eHp[i] * (left < 90 ? 2 : 1); last = Math.min(last, left);
    if ((w.eX[i] - h.x) ** 2 + (w.eZ[i] - h.z) ** 2 < 64) { near++; if (ENEMY_TYPES[w.eType[i]].mass >= 8) heavy++; }
  }
  if (near >= 10 || heavy) { if (!w.heroShatter() && (near >= 14 || heavy)) w.heroHold(); }
  if (process.env.HANDS === 'skills') return; // only the two skills; where to stand is left to him
  if (w.time < moveAt || last < 40 || h.engaged) return;
  const road = press.indexOf(Math.max(...press));
  if (!press[road]) return;
  const p = w.map.paths[road], n = p.pts.length / 2;
  let best = 0, at = -1;
  for (let k = Math.floor(n * 0.4); k < n * 0.92; k += 2) {
    const x = p.pts[k * 2], z = p.pts[k * 2 + 1];
    if (w.groundH(x, z) < -10) continue;
    let s = (0.4 * k) / n;
    for (const t of w.towers) if ((t.x - x) ** 2 + (t.z - z) ** 2 < (t.stats.range * 0.8) ** 2) s++;
    if (s > best) { best = s; at = k; }
  }
  if (at < 0) return;
  moveAt = w.time + 15;
  if (Math.hypot(p.pts[at * 2] - h.x, p.pts[at * 2 + 1] - h.z) > 5) w.commandHero(p.pts[at * 2], p.pts[at * 2 + 1]);
}
