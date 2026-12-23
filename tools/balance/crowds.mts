// The crowd weapons side by side in whole waves on real roads: one tower at level 9 beside the same five others, per 1,000 gold.
//   node --import tsx tools/balance/crowds.mts [weapons] [waves] [maps]      DMG=boulder:215 tries another base damage (boulder:215:0.2 another rate as well), SET=0 plays one set only,
//   EARLY=1: level 3, the first two runes, no paths, nobody beside it (waves 4 to 8)
//   SITES=4: the weapon stands where a good player would put it: of all places along the roads, those by an edge it can throw over included, the two where a
//   marching crowd loses most (physics.mts) and the two where most fall, times the share of the roads that lead by,
//   turned the best way, and the best of those in the whole waves. Without it: the place with the most road in range, as suits guns.
// Every weapon has three good sets of four runes and its old paths; the best of the three counts (mean over all waves and maps).
import { play } from './lens.mts';
import type { Build } from './jobs.mts';
import { crowd, LATER, type Place } from './physics.mts';
import { canBuild, generateMap, pathPoint } from '../../src/sim/map';
import { World } from '../../src/sim/world';
import { DELIVERIES, type DeliveryId, type ElementId, type ModId } from '../../src/sim/components';

for (const x of (process.env.DMG ?? '').split(',').filter(Boolean)) { const [d, v, rate] = x.split(':'), D = DELIVERIES[d as DeliveryId]; D.damage = Number(v); if (rate) D.rate = Number(rate); }
const SETS: [DeliveryId, ElementId, string[], ModId[][]][] = [
  ['boulder', 'fire', ['longchute', 'ruin', 'landslide'], [['multishot', 'growing', 'split', 'giant'], ['multishot', 'lingering', 'serrated', 'overcharge'], ['explosive', 'multishot', 'growing', 'overcharge']]],
  ['cannon', 'fire', ['heavyshot', 'ruin', 'siegebreaker'], [['explosive', 'split', 'overcharge', 'giant'], ['explosive', 'multishot', 'split', 'overcharge'], ['explosive', 'multishot', 'growing', 'giant']]],
  ['arc', 'lightning', ['barrage', 'tempest', 'thunderhead'], [['multishot', 'chain', 'hex', 'rapid'], ['multishot', 'chain', 'rapid', 'overcharge'], ['multishot', 'chain', 'longshot', 'hex']]],
  ['nova', 'frost', ['widepulse', 'ruin', 'heartquake'], [['rapid', 'giant', 'hex', 'overcharge'], ['longshot', 'growing', 'giant', 'overcharge'], ['rapid', 'lingering', 'hex', 'growing']]],
  ['mine', 'lightning', ['shapedcharge', 'clustermine', 'minefield'], [['explosive', 'multishot', 'giant', 'overcharge'], ['multishot', 'rapid', 'split', 'overcharge'], ['explosive', 'rapid', 'hex', 'multishot']]],
  ['meteor', 'fire', ['starfall', 'crater', 'extinction'], [['multishot', 'giant', 'overcharge', 'rapid'], ['multishot', 'lingering', 'explosive', 'overcharge'], ['multishot', 'split', 'giant', 'overcharge']]],
  ['bolt', 'arcane', ['sharpshooter', 'ruin', 'apotheosis'], [['pierce', 'chain', 'rail', 'overcharge'], ['longshot', 'chain', 'rail', 'pierce'], ['multishot', 'pierce', 'chain', 'rapid']]],
  ['wrecker', 'frost', ['flywheel', 'ruin', 'twinballs'], [['multishot', 'giant', 'overcharge', 'explosive'], ['multishot', 'giant', 'split', 'pierce'], ['spinup', 'giant', 'chain', 'multishot']]],
  ['spring', 'gold', ['longlever', 'counterweight', 'twinplates'], [['multishot', 'longshot', 'giant', 'overcharge'], ['multishot', 'growing', 'return', 'giant'], ['multishot', 'giant', 'vortex', 'overcharge']]],
];
const [, , which = '', waves = '12,18', maps = '0,3,5,7'] = process.argv, W = waves.split(',').map(Number), M = maps.split(',').map(Number), SITES = Number(process.env.SITES ?? 0);
type Site = Place & { way: number; v: number; fell: number };
function sites(b: Build, layout: number): Site[] {
  const m = generateMap(3, 'barrows', layout), P = { x: 0, z: 0, tx: 0, tz: 0 }, all: Site[] = [], d = b.r.delivery;
  const look = (x: number, z: number, path: number, s: number, gap: number) => {
    if (!canBuild(m, x, z) || all.some((q) => Math.hypot(q.x - x, q.z - z) < gap)) return;
    pathPoint(m.paths[path], s, P); const { x: rx, z: rz } = P;
    const share = m.paths.filter((q) => { for (let a = 0; a < q.y.length; a++) if (Math.hypot(q.pts[a * 2] - rx, q.pts[a * 2 + 1] - rz) < 4) return true; return false; }).length / m.paths.length; // how much of the horde comes by
    const at = { id: '', layout, x, z, path, s }, c = crowd(at, b, LATER, 20); all.push({ ...at, way: c.way, v: c.v * share, fell: c.fell * share });
  };
  if (d === 'spring' || d === 'wrecker') for (let x = -80; x <= 80; x += 2.5) for (let z = -60; z <= 84; z += 2.5) {
    if (!canBuild(m, x, z)) continue;
    const w = new World(m, 5) as any, t = w.placeTower(b.r, x, z); if (!t) continue; t.level = b.level; t.specs = b.specs; w.recompile(t);
    const e = d === 'spring' ? w.plates.waysOf(t).find((q: any) => q.far.gone) : w.wreckers.linesOf(t).find((q: any) => q.edge);
    if (e) look(x, z, e.path, e.s, 6);
  }
  for (const p of m.paths) for (let s = p.length * 0.25; s < p.length - 22; s += 9) {
    pathPoint(p, s, P); const { x, z, tx, tz } = P;
    for (const side of [-1, 1]) for (let off = 5; off < 9; off++) if (canBuild(m, x - tz * side * off, z + tx * side * off)) { look(x - tz * side * off, z + tx * side * off, p.id, s, 3); break; }
  }
  const out: Site[] = [], take = (l: Site[], n: number) => { for (const a of l) if (out.length < n && out.every((o) => Math.hypot(o.x - a.x, o.z - a.z) > 6)) out.push(a); };
  take([...all].filter((q) => q.fell > 0).sort((p, q) => q.fell - p.fell), SITES >> 1); take([...all].sort((p, q) => q.v - p.v), SITES);
  return out;
}
const known = new Map<string, Site[]>(), sitesOf = (b: Build, l: number) => { const k = b.r.delivery + l; if (!known.has(k)) known.set(k, sites(b, l)); return known.get(k)!; }; // found with the first set
for (const [d, element, specs, sets] of SETS) if (!which || which.split(',').includes(d)) for (const mods of process.env.SET ? [sets[Number(process.env.SET)]] : sets) {
  const early = !!process.env.EARLY, b: Build = { r: { delivery: d, element, mods: early ? mods.slice(0, 2) : mods, when: 'none', what: 'nova' }, level: early ? 3 : 9, specs: early ? [] : specs }, sum = { all: 0, heavy: 0, share: 0, fell: 0 }; let n = 0;
  for (const m of M) {
    const tries = (SITES ? sitesOf(b, m) : [undefined]).map((at) => W.map((w) => {
      const r = play(b, w, m, 3, early ? 0 : 1, { plain: true, at }), per = 1000 / r.gold / (r.time - r.T.dead);
      return { all: r.out.total * per, heavy: r.out.heavy * per, fell: r.out.fell * per, share: (100 * r.out.total) / r.out.all };
    }));
    const of = (t: (typeof tries)[number]) => t.reduce((a, r) => a + r.all, 0);
    for (const r of tries.reduce((a, t) => (of(t) > of(a) ? t : a))) { n++; for (const k of ['all', 'heavy', 'share', 'fell'] as const) sum[k] += r[k]; }
  }
  console.log(`CROWD ${d}@${DELIVERIES[d].damage} ${mods.join('+')} all ${(sum.all / n).toFixed(0)} (by falls ${(sum.fell / n).toFixed(0)}) heavy ${(sum.heavy / n).toFixed(0)} share ${(sum.share / n).toFixed(0)}%`);
}
