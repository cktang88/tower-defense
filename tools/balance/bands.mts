// How strong can one tower get? Climbs towards the strongest build of every weapon, measured in the sim (maxed.mts):
//   node --import tsx tools/balance/bands.mts [weapons] [element] [tries]
// "runes" is seven modifiers and nothing else, "full" adds three paths, a Keystone and a trigger. Both against the same
// weapon with nothing on it at the same level, on a lone foe and into a crowd.
import { measure, type Build } from './maxed.mts';
import { ALL_DELIVERIES, ALL_MODS, ALL_WHAT, ALL_WHEN, type DeliveryId, type ElementId, type ModId, type Recipe } from '../../src/sim/components';
import { specsForTier } from '../../src/sim/specs';
import { INERT } from '../../src/sim/inert';
import { CORES } from '../../src/sim/cores';
import { mulberry32 } from '../../src/sim/rng';

const only = process.argv[2] && process.argv[2] !== 'all' ? process.argv[2].split(',') : ALL_DELIVERIES.filter((d) => d !== 'prism');
const element = (process.argv[3] ?? 'arcane') as ElementId, tries = Number(process.argv[4] ?? 60);
const short = (n: number) => (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(0) + 'k' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : n.toFixed(0));
for (const d of only as DeliveryId[]) {
  const rnd = mulberry32(5), pick = <T,>(a: readonly T[]) => a[(rnd() * a.length) | 0];
  const pool = ALL_MODS.filter((m) => !INERT[m]?.[d] && m !== 'resonator' && m !== 'shatter'), empty: Recipe = { delivery: d, element, mods: [], when: 'none', what: 'nova' };
  const bare = [measure({ r: empty, level: 10 }, false, 60, 4), measure({ r: empty, level: 10 }, true, 20, 4)];
  for (const full of [false, true]) for (const crowd of [false, true]) {
    const score = (b: Build) => measure(b, crowd, crowd ? 8 : 24, 4);
    let best: Build = { r: { ...empty, mods: Array.from({ length: 7 }, () => pick(pool)) }, level: 10, ...(full ? { specs: [0, 1, 2].map((t) => pick(specsForTier(t, d)).id), cores: [] } : {}) }, v = score(best);
    for (let k = 0; k < tries; k++) {
      const b = structuredClone(best), roll = rnd();
      if (!full || roll < 0.55) { b.r.mods[(rnd() * 7) | 0] = pick(pool); if (rnd() < 0.3) b.r.mods[(rnd() * 7) | 0] = pick(pool); }
      else if (roll < 0.75) { const t = (rnd() * 3) | 0; b.specs![t] = pick(specsForTier(t, d)).id; }
      else if (roll < 0.9) b.cores = [pick(CORES.filter((c) => c.kind === 'socket' && c.id !== 'usury' && c.fits!(b.r))).id];
      else { b.r.when = pick(ALL_WHEN); b.r.what = pick(ALL_WHAT); }
      if (b.cores?.length && !CORES.find((c) => c.id === b.cores![0])!.fits!(b.r)) continue;
      const s = score(b); if (s > v) { v = s; best = b; }
    }
    const x = bare[Number(crowd)];
    console.log(`${d}/${element}`.padEnd(15), full ? 'full ' : 'runes', crowd ? 'crowd' : 'one  ', `bare ${short(x)}`.padEnd(11), short(v).padStart(6), `x${(v / x).toFixed(1)}`.padStart(8), ' ', [...best.r.mods].sort().join(','), '|', (best.specs ?? []).join(','), '|', (best.cores ?? []).join(), best.r.when === 'none' ? '' : `${best.r.when}:${best.r.what}`);
  }
}
