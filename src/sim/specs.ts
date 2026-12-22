// Tower specialisations: at levels 3, 6 and 9 the player picks one of two paths per tier
// (Bloons-style crosspaths): two generic paths that combine with any recipe, plus one signature
// path per delivery type.
import type { TowerStats } from './recipe';
import type { DeliveryId } from './components';

export interface Spec {
  id: string;
  tier: 0 | 1 | 2;
  name: string;
  icon: string;
  blurb: string;
  apply: (s: TowerStats) => void;
  /** signature path: only offered to towers of this delivery */
  delivery?: DeliveryId;
}

export const SPEC_LEVELS = [3, 6, 9] as const;

export const SPECS: Spec[] = [
  { id: 'sharpshooter', tier: 0, name: 'Sharpshooter', icon: '◎', blurb: '+35% range, +20% critical hit chance, critical hits deal ×3 damage.',
    apply: (s) => { s.range *= 1.35; s.crit += 0.2; s.critMult = Math.max(s.critMult, 3); } },
  { id: 'barrage', tier: 0, name: 'Barrage', icon: '⁂', blurb: '+2 shots at once in a wider fan, −15% damage each.',
    apply: (s) => { s.projectiles += 2; s.spread = Math.max(s.spread, 0.35) + 0.15; s.damage *= 0.85; } },
  { id: 'ruin', tier: 1, name: 'Ruin', icon: '✺', blurb: 'Shots split once more, into one more copy, and blasts are 40% wider.',
    apply: (s) => { s.splitDepth += 1; s.split = Math.max(2, s.split + 1); s.aoe = Math.max(s.aoe, 1.5) * 1.4; } },
  { id: 'tempest', tier: 1, name: 'Tempest', icon: '≋', blurb: '+60% fire rate, chains to 1 more enemy and pierces 1 more.',
    apply: (s) => { s.rate *= 1.6; s.chain += 1; s.pierce += 1; } },
  { id: 'apotheosis', tier: 2, name: 'Apotheosis', icon: '☀', blurb: 'Triggers fire twice as often and are ready again in half the time; +30% damage.',
    apply: (s) => { s.trigger.chance = Math.min(1, s.trigger.chance * 2); s.trigger.cd *= 0.5; s.damage *= 1.3; } },
  { id: 'cataclysm', tier: 2, name: 'Cataclysm Engine', icon: '☄', blurb: 'Every 12th shot calls down a meteor of the tower’s element (×6 damage).',
    apply: (s) => { s.cataclysmEvery = 12; } },
];

/** Signature paths: a third, delivery-specific choice at every tier (each tower type has its own path) */
const SIG = (delivery: DeliveryId, tier: 0 | 1 | 2, id: string, name: string, icon: string, blurb: string, apply: (s: TowerStats) => void): Spec =>
  ({ id, tier, name, icon, blurb, apply, delivery });
export const SIGNATURE_SPECS: Spec[] = [
  SIG('bolt', 0, 'beltfed', 'Belt-Fed', '⛓', '+50% fire rate, −10% damage.', (s) => { s.rate *= 1.5; s.damage *= 0.9; }),
  SIG('bolt', 1, 'ricochet', 'Ricochet Rounds', '↯', 'Bolts bounce +2 times and pierce +1.', (s) => { s.bounce += 2; s.pierce += 1; }),
  SIG('bolt', 2, 'steelstorm', 'Storm of Steel', '☷', '+3 bolts per burst in a wide fan, +30% fire rate.', (s) => { s.projectiles += 3; s.spread = Math.max(s.spread, 0.3) + 0.2; s.rate *= 1.3; }),
  SIG('cannon', 0, 'heavyshot', 'Heavy Shot', '⬤', 'Blasts 50% wider; impacts knock enemies back hard.', (s) => { s.aoe = Math.max(s.aoe, 1.5) * 1.5; s.knockback += 3; }),
  SIG('cannon', 1, 'clustershell', 'Cluster Shells', '✲', 'Shells split into 3 more bombs.', (s) => { s.split += 3; s.splitDepth = Math.max(1, s.splitDepth); }),
  SIG('cannon', 2, 'siegebreaker', 'Siege Breaker', '⚒', '×2.2 damage, critical hits deal ×4 damage, −20% fire rate.', (s) => { s.damage *= 2.2; s.crit += 0.1; s.critMult = Math.max(s.critMult, 4); s.rate *= 0.8; }),
  SIG('beam', 0, 'lens', 'Focusing Lens', '◉', '+30% range, +25% damage.', (s) => { s.range *= 1.3; s.damage *= 1.25; }),
  SIG('beam', 1, 'prism', 'Prism Split', '◇', 'The beam forks to 2 more enemies.', (s) => { s.chain += 2; s.chainFalloff = Math.max(s.chainFalloff, 0.7); }),
  SIG('beam', 2, 'solarlance', 'Solar Lance', '☀', '×2 damage and the beam pierces 5 enemies.', (s) => { s.damage *= 2; s.pierce += 5; }),
  SIG('arc', 0, 'overvolt', 'Overvolt', '⚡', 'Chains to 2 more enemies.', (s) => { s.chain += 2; }),
  SIG('arc', 1, 'conductor', 'Conductor Grid', '⌁', 'Chains keep 90% of their damage with each jump, and jump once more.', (s) => { s.chainFalloff = Math.max(s.chainFalloff, 0.9); s.chain += 1; }),
  SIG('arc', 2, 'thunderhead', 'Thunderhead', '☈', '+50% fire rate and chains to 3 more enemies.', (s) => { s.rate *= 1.5; s.chain += 3; }),
  SIG('nova', 0, 'widepulse', 'Wide Pulse', '◌', 'Pulses reach 30% further.', (s) => { s.range *= 1.3; s.aoe *= 1.3; }),
  SIG('nova', 1, 'resonantpulse', 'Resonant Pulse', '≈', '+50% pulse rate.', (s) => { s.rate *= 1.5; }),
  SIG('nova', 2, 'heartquake', 'Heartquake', '♁', '×2 damage; every pulse knocks enemies back.', (s) => { s.damage *= 2; s.knockback += 4; }),
  SIG('mine', 0, 'shapedcharge', 'Shaped Charge', '▼', '+40% mine damage, +30% blast.', (s) => { s.damage *= 1.4; s.aoe = Math.max(s.aoe, 1) * 1.3; }),
  SIG('mine', 1, 'clustermine', 'Cluster Mines', '✣', 'Mines split into 3 small bombs.', (s) => { s.split += 3; s.splitDepth = Math.max(1, s.splitDepth); }),
  SIG('mine', 2, 'minefield', 'Minefield', '▦', 'Lays mines twice as fast; blasts leave 3s of burning ground.', (s) => { s.rate *= 2; s.lingering += 3; }),
  SIG('summon', 0, 'pack', 'The Pack', '⚘', '+1 familiar each time.', (s) => { s.projectiles += 1; }),
  SIG('summon', 1, 'brood', 'Brood Mother', '⧉', 'Familiars split on kills 35% more often.', (s) => { s.duplicate = Math.min(1, s.duplicate + 0.35); }),
  SIG('summon', 2, 'alpha', 'Alpha', '♛', 'Familiars grow huge: ×1.8 damage, +50% size, +3 pierce.', (s) => { s.damage *= 1.8; s.size *= 1.5; s.pierce += 3; }),
  SIG('meteor', 0, 'starfall', 'Starfall', '✦', '+1 meteor each time.', (s) => { s.projectiles += 1; }),
  SIG('meteor', 1, 'crater', 'Impact Crater', '◍', 'Impacts 30% wider and leave ground of its element for 4s.', (s) => { s.aoe *= 1.3; s.lingering += 4; }),
  SIG('meteor', 2, 'extinction', 'Extinction Event', '☄', '+50% damage; every 6th shot calls one more meteor for ×6 damage.', (s) => { s.damage *= 1.5; s.cataclysmEvery = 6; }),
  // a Prism fires nothing, so the generic paths would do nothing for it: it has six of its own (World.recompile applies them to the lens)
  SIG('prism', 0, 'beamsplitter', 'Beamsplitter', '⋔', 'Half of all shots leave with a full-strength copy for a second enemy.', () => {}),
  SIG('prism', 0, 'longfocus', 'Long Focus', '◎', '+35% range.', (s) => { s.range *= 1.35; }),
  SIG('prism', 1, 'choir', 'Choir', '♫', '+10% damage for every different kind of tower that feeds it.', () => {}),
  SIG('prism', 1, 'afterimage', 'Afterimage', '◌', 'Charges while it has no target: up to 20 of the next shots leave with a copy.', () => {}),
  SIG('prism', 2, 'spectrumcrown', 'Spectrum Crown', '♛', 'Doubles the damage it adds for modifiers earlier Prisms gave the shot (+30% each).', () => {}),
  SIG('prism', 2, 'whitelight', 'White Light', '☀', 'Every shot through it deals +50% damage.', () => {}),
];
export const SPEC_BY_ID: Record<string, Spec> = Object.fromEntries([...SPECS, ...SIGNATURE_SPECS].map((s) => [s.id, s]));
/** the generic paths plus this delivery's signature path */
export const specsForTier = (tier: number, delivery?: DeliveryId) => [...(delivery === 'prism' ? [] : SPECS.filter((s) => s.tier === tier)), ...SIGNATURE_SPECS.filter((s) => s.tier === tier && s.delivery === delivery)];
/** the tier the tower may pick now, or -1 */
export function pendingSpecTier(level: number, specs: string[] | undefined): number {
  const n = specs?.length ?? 0;
  return n < SPEC_LEVELS.length && level >= SPEC_LEVELS[n] ? n : -1;
}
