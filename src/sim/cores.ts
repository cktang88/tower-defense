// Enemy harvesting: elites drop a Core of one of their affixes. Socket up to two Cores into a
// tower to graft the monster's power onto your spell (stacks with recipe, specs and relics).
import type { TowerStats } from './recipe';
import { AFFIX } from './enemies';

export interface Core { id: string; affix: number; name: string; icon: string; color: string; blurb: string; apply: (s: TowerStats) => void }

export const CORES: Core[] = [
  { id: 'champion', affix: AFFIX.champion, name: 'Warlord’s Heart', icon: '♛', color: '#ffcf5a', blurb: '+30% damage.', apply: (s) => { s.damage *= 1.3; } },
  { id: 'shielded', affix: AFFIX.shielded, name: 'Aegis Shard', icon: '⛨', color: '#8fd3ff', blurb: '+2 pierce and +1 bounce.', apply: (s) => { s.pierce += 2; s.bounce += 1; } },
  { id: 'vampiric', affix: AFFIX.vampiric, name: 'Blood Ruby', icon: '♦', color: '#ff4a5a', blurb: '+15% crit chance; crits deal at least ×2.5.', apply: (s) => { s.crit += 0.15; s.critMult = Math.max(s.critMult, 2.5); } },
  { id: 'splitter', affix: AFFIX.splitter, name: 'Hydra Seed', icon: '✤', color: '#9be36a', blurb: '+1 split child and +1 split depth.', apply: (s) => { s.split = Math.max(2, s.split + 1); s.splitDepth += 1; } },
  { id: 'hasted', affix: AFFIX.hasted, name: 'Quicksilver Gland', icon: '➶', color: '#e8f0ff', blurb: '+35% fire rate.', apply: (s) => { s.rate *= 1.35; } },
  { id: 'frozenSoul', affix: AFFIX.frozenSoul, name: 'Frozen Soul', icon: '❄', color: '#bfefff', blurb: '+40% range.', apply: (s) => { s.range *= 1.4; } },
  { id: 'teleporter', affix: AFFIX.teleporter, name: 'Blink Pearl', icon: '◌', color: '#c58bff', blurb: 'Projectiles home in hard and fly 30% faster.', apply: (s) => { s.homing += 4; s.speed *= 1.3; } },
  { id: 'molten', affix: AFFIX.molten, name: 'Molten Core', icon: '✹', color: '#ff7a2a', blurb: 'Blasts 60% larger, +1 knockback.', apply: (s) => { s.aoe = Math.max(1.5, s.aoe) * 1.6; s.knockback += 1; } },
];
export const CORE_BY_ID: Record<string, Core> = Object.fromEntries(CORES.map((c) => [c.id, c]));
export const CORE_SLOTS = 2;

/** pick which core an elite with these affix bits drops (prefers its special affixes over plain champion) */
export function coreForAffix(bits: number, roll: number): string | null {
  const opts = CORES.filter((c) => bits & c.affix);
  if (!opts.length) return null;
  const special = opts.length > 1 ? opts.filter((c) => c.id !== 'champion') : opts;
  return special[Math.floor(roll * special.length) % special.length].id;
}
