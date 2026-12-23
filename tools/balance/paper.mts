// Is the damage the Forge shows true? The commonest boss sets of the rune search and the worst cases known, on paper and in a fight against one Juggernaut that stands still, without armour or resistance.
//   NAKED=1 node --import tsx tools/balance/paper.mts [weapons,] [seeds]
import { readFileSync } from 'fs';
import { fight, mk, paths, place } from './breaker.mts';
import { compileRecipe, settle, refreshDps, halfway } from '../../src/sim/recipe';
import { SPEC_BY_ID } from '../../src/sim/specs';
import type { DeliveryId, ModId } from '../../src/sim/components';
const [, , ds = 'bolt,cannon,beam,arc,nova,mine,summon,meteor,harpoon', n = '3'] = process.argv, LEVEL = 6;
const CASES: [DeliveryId, string, string, string][] = [
  ['mine', 'arcane', 'longshot+rapid+serrated', 'sharpshooter,clustermine'], ['mine', 'arcane', 'longshot+rapid+serrated', 'shapedcharge,tempest'],
  ['cannon', 'arcane', 'giant+longshot+orbit', 'sharpshooter,clustershell'], ['cannon', 'arcane', 'giant+longshot+orbit', 'heavyshot,clustershell'],
  ['meteor', 'arcane', 'lingering+rapid+spinup', 'sharpshooter,crater'], ['meteor', 'arcane', 'lingering+rapid+spinup', 'starfall,crater'],
  ['harpoon', 'fire', 'hex+longshot+overcharge', 'sharpshooter,ruin'], ['harpoon', 'fire', 'hex+longshot+overcharge', 'barrage,winch'],
  ['cannon', 'arcane', 'longshot+overcharge+serrated', 'sharpshooter,ruin'], ['cannon', 'arcane', 'longshot+overcharge+serrated', 'heavyshot,ruin'],
  ['summon', 'arcane', 'giant+longshot+split', 'sharpshooter,tempest'], ['summon', 'arcane', 'giant+longshot+split', 'sharpshooter,brood'],
];
const runs = JSON.parse(readFileSync('docs/design/rune-search.json', 'utf8')), often = new Map<string, number>();
for (const [run, rows] of Object.entries<any>(runs)) if (/^RUNES2, /.test(run)) for (const r of rows) if (r.fight === 'boss') for (const [mods] of r.top) { const k = `${r.weapon} ${r.element} ${mods}`; often.set(k, (often.get(k) ?? 0) + 1); }
const seeds = Array.from({ length: +n }, (_, k) => 31 + k);
const stats = (d: DeliveryId, e: string, mods: ModId[], specs: string[]) => { const s = compileRecipe(mk(d, e, mods), LEVEL), plain = s.damage; for (const id of specs) SPEC_BY_ID[id].apply(s); settle(s, plain); return s; };
// the tower stands as far off as the paper takes it to, or as far as there is building ground
const spot = (d: DeliveryId, range: number) => { for (let m = Math.round(halfway(range)); m > 4; m--) try { return { at: place(d, LEVEL, m), m }; } catch { /* no ground there */ } throw new Error('no place'); };
const both = (d: DeliveryId, e: string, mods: ModId[], specs: string[]): [number, number] => {
  const s = stats(d, e, mods, specs), { at, m } = spot(d, s.range); refreshDps(s, d, m);
  let v = 0; for (const q of seeds) v += fight(at, mk(d, e, mods), LEVEL, 'boss', specs, s.rate < 0.2 ? 200 : s.rate < 0.5 ? 60 : 30, 3, q);
  return [s.dpsSingle * s.rampMax, v / seeds.length];
};
for (const d of ds.split(',') as DeliveryId[]) {
  const bare = new Map<string, [number, number]>(), at = (e: string) => { let b = bare.get(e); if (!b) { b = both(d, e, [], []); bare.set(e, b); console.log(d, e, 'bare', b[0].toFixed(0), 'in a fight', b[1].toFixed(0)); } return b; };
  const top = [...often].filter(([k]) => k.startsWith(`${d} `)).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k]) => { const [, e, m] = k.split(' '); return [d, e, m, paths(mk(d, e, m.split('+') as ModId[]), LEVEL, 'boss').join(',')] as const; });
  for (const [, e, m, sp] of [...top, ...CASES.filter((c) => c[0] === d)]) {
    const mods = m.split('+') as ModId[], specs = sp.split(','), b = at(e), [p, v] = both(d, e, mods, specs), off = p / v;
    console.log(`${off > 1.25 || off < 0.8 ? '!' : ' '} ${d} ${e} ${m} [${sp}] paper ${p.toFixed(0)} fight ${v.toFixed(0)}  x${(p / b[0]).toFixed(2)} / x${(v / b[1]).toFixed(2)}  ${off.toFixed(2)}`);
  }
}
