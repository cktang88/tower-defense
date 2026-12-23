// The new tower paths (src/sim/paths.ts, PATHS2) against the old ones: every tower with all 27 triples of either set, the same runes.
//   node --import tsx tools/balance/paths.mts <weapon> [boss,late,swarm,four]
//   boss   one juggernaut standing alone for 40 s      late   the same after two minutes of battle (Lone Giant has grown)
//   four   four equal towers on one juggernaut: what feeds on its neighbours
//   wave   see below: whole waves on real maps
//   swarm  200 goblins marching past, 7 m from the tower
// Prints each triple against the best old triple of the same job. No other tower stands near: what needs a neighbour shows in whole waves (lens.mts).
import { measure, type Build } from './jobs.mts';
import { play, SETS } from './lens.mts';
import { PATHS } from '../../src/sim/paths';
import { specsForTier } from '../../src/sim/specs';
import type { DeliveryId } from '../../src/sim/components';

export const RUNESETS: Partial<Record<DeliveryId, Build>> = { bolt: SETS.gatling, cannon: SETS.orb, beam: SETS.lensB, arc: SETS.coil, harpoon: SETS.harpoon };
/** every way to take one path at each tier, as the game offers them */
export function triples(d: DeliveryId): string[][] {
  const out: string[][] = [];
  for (const a of specsForTier(0, d)) for (const b of specsForTier(1, d, [a.id])) for (const c of specsForTier(2, d, [a.id, b.id])) out.push([a.id, b.id, c.id]);
  return out;
}
export const JOBS = { boss: (b: Build) => measure(b, 'boss', 40, 5), late: (b: Build) => measure(b, 'boss', 40, 120), swarm: (b: Build) => measure(b, 'swarm', 12, 4), four: (b: Build) => measure([b, b, b, b], 'boss', 40, 5) } as const;

if (import.meta.url === `file://${process.argv[1]}`) {
  const d = process.argv[2] as DeliveryId, base = RUNESETS[d]!;
  if (process.argv[3] === 'wave') { // whole waves beside five plain towers: node ... paths.mts <weapon> wave <old|new> <specs, a+b+c, or none> [near|alone|far|mate|-] [waves] [maps]
    const [, , , , set, specs, stand = '-', waves = '15,18', maps = '0,5'] = process.argv; PATHS.on = set === 'new';
    const b = { ...base, specs: specs === 'none' ? [] : specs.split('+') }, sum = { all: 0, heavy: 0, boss: 0, share: 0, lost: 0 }; let n = 0;
    for (const w of waves.split(',').map(Number)) for (const m of maps.split(',').map(Number)) {
      const r = play(b, w, m, 3, 1, { plain: true, place: stand === '-' || stand === 'mate' ? undefined : stand as 'near', mate: stand === 'mate' ? { ...b, specs: [] } : undefined }), secs = r.time - r.T.dead;
      n++; sum.all += r.out.total / secs; sum.heavy += r.out.heavy / secs; sum.boss += r.out.boss / secs; sum.share += (100 * r.out.total) / r.out.all; sum.lost += (100 * r.T.dead) / r.time;
    }
    console.log(['WAVE', d, set, specs, stand, ...Object.values(sum).map((v) => (v / n).toFixed(0))].join(' ')); process.exit(0);
  }
  for (const job of (process.argv[3] ?? 'boss,late,swarm').split(',') as (keyof typeof JOBS)[]) {
    const all = (on: boolean) => { PATHS.on = on; return [[] as string[], ...triples(d)].map((specs) => ({ specs, v: JOBS[job]({ ...base, specs }) })); };
    const old = all(false), now = all(true), best = old.reduce((a, b) => (b.v > a.v ? b : a));
    console.log(`${d} ${job} | no path ${Math.round(old[0].v)} | best old ${Math.round(best.v)} ${best.specs.join('+')}`);
    for (const x of now.slice(1).sort((a, b) => b.v - a.v)) console.log(`${d} ${job} new x${(x.v / best.v).toFixed(2)} (x${(x.v / old[0].v).toFixed(2)} of none) ${x.specs.join('+')}`);
  }
}
