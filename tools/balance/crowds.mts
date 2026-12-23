// The crowd weapons side by side in whole waves on real roads: one tower at level 9 beside the same five others, per 1,000 gold.
//   node --import tsx tools/balance/crowds.mts [weapons] [waves] [maps]      DMG=boulder:215 tries another base damage
// Every weapon has three good sets of four runes and its old paths; the best of the three counts (mean over all waves and maps).
import { play } from './lens.mts';
import type { Build } from './jobs.mts';
import { DELIVERIES, type DeliveryId, type ElementId, type ModId } from '../../src/sim/components';

for (const x of (process.env.DMG ?? '').split(',').filter(Boolean)) { const [d, v] = x.split(':'); DELIVERIES[d as DeliveryId].damage = Number(v); }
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
const [, , which = '', waves = '12,18', maps = '0,3,5,7'] = process.argv;
for (const [d, element, specs, sets] of SETS) if (!which || which.split(',').includes(d)) for (const mods of sets) {
  const b: Build = { r: { delivery: d, element, mods, when: 'none', what: 'nova' }, level: 9, specs }, sum = { all: 0, heavy: 0, share: 0 }; let n = 0;
  for (const w of waves.split(',').map(Number)) for (const m of maps.split(',').map(Number)) { const r = play(b, w, m, 3, 1, { plain: true }), per = 1000 / r.gold / (r.time - r.T.dead); n++; sum.all += r.out.total * per; sum.heavy += r.out.heavy * per; sum.share += (100 * r.out.total) / r.out.all; }
  console.log(`CROWD ${d}@${DELIVERIES[d].damage} ${mods.join('+')} all ${(sum.all / n).toFixed(0)} heavy ${(sum.heavy / n).toFixed(0)} share ${(sum.share / n).toFixed(0)}%`);
}
