// Tower specialisations: at levels 3, 6 and 9 the player picks one of two paths per tier
// (Bloons-style crosspaths, but generic so they combine with any crafted recipe).
import type { TowerStats } from './recipe';

export interface Spec {
  id: string;
  tier: 0 | 1 | 2;
  name: string;
  icon: string;
  blurb: string;
  apply: (s: TowerStats) => void;
}

export const SPEC_LEVELS = [3, 6, 9] as const;

export const SPECS: Spec[] = [
  { id: 'sharpshooter', tier: 0, name: 'Sharpshooter', icon: '◎', blurb: '+35% range, +20% crit chance, crits hit ×3.',
    apply: (s) => { s.range *= 1.35; s.crit += 0.2; s.critMult = Math.max(s.critMult, 3); } },
  { id: 'barrage', tier: 0, name: 'Barrage', icon: '⁂', blurb: '+2 projectiles per volley in a wider fan; −15% damage each.',
    apply: (s) => { s.projectiles += 2; s.spread = Math.max(s.spread, 0.35) + 0.15; s.damage *= 0.85; } },
  { id: 'ruin', tier: 1, name: 'Ruin', icon: '✺', blurb: 'Impacts split once more (+1 depth, +1 child) and blasts grow 40%.',
    apply: (s) => { s.splitDepth += 1; s.split = Math.max(2, s.split + 1); s.aoe = Math.max(s.aoe, 1.5) * 1.4; } },
  { id: 'tempest', tier: 1, name: 'Tempest', icon: '≋', blurb: '+60% fire rate, +1 chain and +1 pierce.',
    apply: (s) => { s.rate *= 1.6; s.chain += 1; s.pierce += 1; } },
  { id: 'apotheosis', tier: 2, name: 'Apotheosis', icon: '☀', blurb: 'Triggers fire twice as often with half the cooldown; +30% damage.',
    apply: (s) => { s.trigger.chance = Math.min(1, s.trigger.chance * 2); s.trigger.cd *= 0.5; s.damage *= 1.3; } },
  { id: 'cataclysm', tier: 2, name: 'Cataclysm Engine', icon: '☄', blurb: 'Every 12th shot calls down a meteor of the tower’s element (6× damage).',
    apply: (s) => { s.cataclysmEvery = 12; } },
];
export const SPEC_BY_ID: Record<string, Spec> = Object.fromEntries(SPECS.map((s) => [s.id, s]));
export const specsForTier = (tier: number) => SPECS.filter((s) => s.tier === tier);
/** the tier the tower may pick now, or -1 */
export function pendingSpecTier(level: number, specs: string[] | undefined): number {
  const n = specs?.length ?? 0;
  return n < SPEC_LEVELS.length && level >= SPEC_LEVELS[n] ? n : -1;
}
