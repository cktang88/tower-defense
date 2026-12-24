// Tower specialisations: at levels 3, 6 and 9 the player picks one of two paths per tier
// (Bloons-style crosspaths): two generic paths that combine with any recipe, plus one signature
// path per delivery type.
import { CATACLYSM, VOLLEY, type TowerStats } from './recipe';
import { NEW_PATHS, PATHS } from './paths';
import { RUNES, SPRING_ON, WRECKER_ON, type DeliveryId } from './components';

export interface Spec {
  id: string;
  tier: 0 | 1 | 2;
  name: string;
  icon: string;
  blurb: string;
  /** the fine print, for the Field Guide only */
  more?: string;
  apply: (s: TowerStats) => void;
  /** signature path: only offered to towers of this delivery */
  delivery?: DeliveryId;
}

export const SPEC_LEVELS = [3, 6, 9] as const;

export { CATACLYSM as CATACLYSM_HIT };
/** the rule both stream paths share */
const stream = (pct: number) => `Every shot adds ${pct}% damage to the shots after it. That bonus loses a third every second.`;

/**
 * No path names a part. Each does something modest for any tower, and feeds on something the tower may already make:
 * shots in a volley, shots in a stream, metres flown, ailments, critical hits, blast size, jumps, the wait between shots.
 */
export const SPECS: Spec[] = [
  { id: 'sharpshooter', tier: 0, name: 'Sharpshooter', icon: '◎', blurb: '+35% range. Hits deal 3% more damage for every metre to the enemy.',
    apply: (s) => { s.range *= 1.35; s.far += 0.03; } },
  { id: 'barrage', tier: 0, name: 'Barrage', icon: '⁂', get blurb() { return `+10% fire rate. Every extra shot at once makes all of them deal ${RUNES.volley ? Math.round(100 * VOLLEY.barrage) : 30}% more damage.`; },
    apply: (s) => { s.rate *= 1.1; s.salvo += RUNES.volley ? VOLLEY.barrage : 0.3; } },
  { id: 'ruin', tier: 1, name: 'Ruin', icon: '✺', get blurb() { return RUNES.ruin ? '+10% damage and 20% wider explosions. Hits deal 35% more damage for each burn, poison, chill and freeze on the enemy. Bleed and Curse do not count.' : '+10% damage and 20% wider explosions. Hits deal 35% more damage for each burn, poison, chill, freeze, bleed and curse on the enemy.'; },
    apply: (s) => { s.damage *= 1.1; s.aoe *= 1.2; s.ail += 0.35; } },
  { id: 'tempest', tier: 1, name: 'Squall', icon: '≋', blurb: `+20% fire rate. ${stream(0.8)}`,
    apply: (s) => { s.rate *= 1.2; s.streak += 0.008; } },
  { id: 'apotheosis', tier: 2, name: 'Apotheosis', icon: '☀', blurb: 'Triggers fire twice as often. +10% critical hit chance, and every 10% of that chance adds ×0.3 to critical damage.',
    apply: (s) => { s.trigger.chance = Math.min(1, s.trigger.chance * 2); s.trigger.cd *= 0.5; s.crit = Math.min(0.95, s.crit + 0.1); s.keen += 3; } },
  { id: 'cataclysm', tier: 2, name: 'Cataclysm Engine', icon: '☄', blurb: `Every 12th shot calls down a meteor of the tower’s element (×${CATACLYSM} damage).`,
    apply: (s) => { s.cataclysmEvery = 12; } },
];

/** Signature paths: a third, delivery-specific choice at every tier (each tower type has its own path) */
const SIG = (delivery: DeliveryId, tier: 0 | 1 | 2, id: string, name: string, icon: string, blurb: string, apply: (s: TowerStats) => void): Spec =>
  ({ id, tier, name, icon, blurb, apply, delivery });
export const SIGNATURE_SPECS: Spec[] = [
  SIG('bolt', 0, 'beltfed', 'Belt-Fed', '⛓', `+20% fire rate. ${stream(0.8)}`, (s) => { s.rate *= 1.2; s.streak += 0.008; }),
  SIG('bolt', 1, 'ricochet', 'Ricochet Rounds', '↯', 'Shots pierce 1 more enemy and bounce 2 more times. They keep 94% of their damage after each enemy instead of 75%.', (s) => { s.bounce += 2; s.pierce += 1; s.keep = 0.94; }),
  SIG('bolt', 2, 'steelstorm', 'Storm of Steel', '☷', '+10% fire rate, and 2% more damage for every shot a second it fires.', (s) => { s.rate *= 1.1; s.quick += 0.02; }),
  SIG('cannon', 0, 'heavyshot', 'Heavy Shot', '⬤', 'Explosions 20% wider that throw enemies a third higher, and 12% more damage for every metre of radius.', (s) => { s.aoe *= 1.2; s.knockback += 3; s.mass += 0.12; }),
  SIG('cannon', 1, 'clustershell', 'Cluster Shells', '✲', 'Shells split into 3 more bombs.', (s) => { s.split += 3; s.splitDepth = Math.max(1, s.splitDepth); }),
  SIG('cannon', 2, 'siegebreaker', 'Siege Breaker', '⚒', '+20% damage, and 15% more for every second between its shots.', (s) => { s.damage *= 1.2; s.slow += 0.15; }),
  SIG('beam', 0, 'lens', 'Focusing Lens', '◉', '+20% range. Hits deal 5% more damage for every metre to the enemy.', (s) => { s.range *= 1.2; s.far += 0.05; }),
  SIG('beam', 1, 'prism', 'Prism Split', '◇', 'The beam chains to 2 more enemies. Every extra beam makes all of them deal 35% more damage.', (s) => { s.chain += 2; s.chainFalloff = Math.max(s.chainFalloff, 0.7); s.salvo += 0.35; }),
  SIG('beam', 2, 'solarlance', 'Solar Lance', '☀', 'The beam burns through every enemy on its line, with 5% more damage for each time a second it burns.', (s) => { s.pierce += 5; s.quick += 0.05; }),
  SIG('arc', 0, 'overvolt', 'Overvolt', '⚡', 'Chains to 2 more enemies.', (s) => { s.chain += 2; }),
  SIG('arc', 1, 'conductor', 'Conductor Grid', '⌁', 'One more jump, and the first jump keeps 90% of the damage instead of 60%.', (s) => { s.chainFalloff = Math.max(s.chainFalloff, 0.9); s.chain += 1; }),
  SIG('arc', 2, 'thunderhead', 'Thunderhead', '☈', '+2 jumps, and 10% more damage for every jump it can make.', (s) => { s.chain += 2; s.jumpy += 0.1; }),
  SIG('nova', 0, 'widepulse', 'Wide Pulse', '◌', 'Pulses reach 20% further and deal 6% more damage per metre of reach.', (s) => { s.range *= 1.2; s.mass += 0.06; }),
  SIG('nova', 1, 'resonantpulse', 'Resonant Pulse', '≈', `+20% pulse rate. ${stream(15).replaceAll('shot', 'pulse')}`, (s) => { s.rate *= 1.2; s.streak += 0.15; }),
  SIG('nova', 2, 'heartquake', 'Heartquake', '♁', 'Every pulse knocks enemies back and deals 30% more damage for every second between its pulses.', (s) => { s.knockback += 4; s.slow += 0.3; }),
  SIG('mine', 0, 'shapedcharge', 'Shaped Charge', '▼', 'Explosions 20% wider, with 12% more damage per metre of radius.', (s) => { s.aoe *= 1.2; s.mass += 0.12; }),
  SIG('mine', 1, 'clustermine', 'Cluster Mines', '✣', 'Mines split into 3 small bombs.', (s) => { s.split += 3; s.splitDepth = Math.max(1, s.splitDepth); }),
  SIG('mine', 2, 'minefield', 'Minefield', '▦', 'Lays mines 40% faster; blasts leave 3s of the tower’s element on the ground.', (s) => { s.rate *= 1.4; s.lingering += 3; }),
  SIG('summon', 0, 'pack', 'The Pack', '⚘', '+1 familiar each time.', (s) => { s.projectiles += 1; }),
  SIG('summon', 1, 'brood', 'Brood Mother', '⧉', 'Familiars split on kills 35% more often. Every extra familiar at once makes all of them deal 15% more damage.', (s) => { s.duplicate = Math.min(1, s.duplicate + 0.35); s.salvo += 0.15; }),
  SIG('summon', 2, 'alpha', 'Alpha', '♛', 'Familiars grow 50% larger, last 3 more hits and deal 15% more damage for every second between two of them.', (s) => { s.size *= 1.5; s.pierce += 3; s.slow += 0.15; }),
  SIG('meteor', 0, 'starfall', 'Starfall', '✦', '+1 meteor each time.', (s) => { s.projectiles += 1; }),
  SIG('meteor', 1, 'crater', 'Impact Crater', '◍', 'Impacts 20% wider that leave ground of its element for 4s, and 6% more damage for every metre of radius.', (s) => { s.aoe *= 1.2; s.lingering += 4; s.mass += 0.06; }),
  SIG('meteor', 2, 'extinction', 'Extinction Event', '☄', `Every 6th shot calls one more meteor for ×${CATACLYSM} damage, and hits deal 15% more for every second between its shots.`, (s) => { s.cataclysmEvery = 6; s.slow += 0.15; }),
  SIG('harpoon', 0, 'barbs', 'Barbs', '⋔', 'The harpoon sticks for 10s and opens three quarters of the armour. +10% damage.', (s) => { s.stick = 10; s.open = 0.75; s.damage *= 1.1; }),
  SIG('harpoon', 1, 'winch', 'Winch', '⚙', 'Loads 25% faster and stops tough enemies twice as long.', (s) => { s.rate *= 1.25; s.stop *= 2; }),
  SIG('harpoon', 2, 'whaler', 'Whaler', '♆', '+25% damage, and double damage to enemies below a third of their health.', (s) => { s.damage *= 1.25; s.execute += 1; }),
  SIG('boulder', 0, 'longchute', 'Long Chute', '◣', 'The boulder starts 30% faster. The faster it is, the more damage it deals.', (s) => { s.speed *= 1.3; }),
  SIG('boulder', 1, 'ironbound', 'Iron Bands', '⬤', 'Every enemy it hits takes only half as much speed from it, and it breaks only on the second heavy one.', (s) => { s.weight *= 2; s.through += 1; }),
  SIG('boulder', 2, 'landslide', 'Landslide', '⛰', 'Sends 2 boulders, one behind the other. They deal 15% more damage for every second between two shots.', (s) => { s.projectiles += 1; s.slow += 0.15; }),
  SIG('spring', 0, 'longlever', 'Long Lever', '◿', 'Throws a third further and higher. Hits deal 15% more damage.', (s) => { s.speed *= 1.33; s.damage *= 1.15; }),
  SIG('spring', 1, 'counterweight', 'Double Counterweight', '⚖', 'Lifts twice the weight before the throws get shorter, and everybody it throws falls on 2 more enemies.', (s) => { s.weight *= 2; s.pierce += 2; }),
  SIG('spring', 2, 'twinplates', 'Twin Plates', '◫', 'Lays a second plate beside the first. Both deal 15% more damage for every second between two throws.', (s) => { s.projectiles += 1; s.slow += 0.15; }),
  SIG('wrecker', 0, 'flywheel', 'Flywheel', '◍', 'Swings 25% faster. Hits deal 10% more damage.', (s) => { s.rate *= 1.25; s.damage *= 1.1; }),
  SIG('wrecker', 1, 'deadweight', 'Dead Weight', '⬤', 'The ball is twice as heavy: enemies slow it half as much, and it knocks them further. Whoever it throws strikes 2 more where they land.', (s) => { s.weight *= 2; s.pierce += 2; }),
  SIG('wrecker', 2, 'twinballs', 'Second Chain', '⚭', 'Hangs a second ball beside the first. It swings the other way. Both deal 15% more damage for every second between two passes.', (s) => { s.projectiles += 1; s.slow += 0.15; }),
  // a Prism fires nothing, so the generic paths would do nothing for it: it has six of its own (World.recompile applies them to the lens)
  SIG('prism', 0, 'beamsplitter', 'Beamsplitter', '⋔', 'Half of all shots leave with a full-strength copy for a second enemy.', () => {}),
  SIG('prism', 0, 'longfocus', 'Long Focus', '◎', '+35% range.', (s) => { s.range *= 1.35; }),
  SIG('prism', 1, 'choir', 'Choir', '♫', '+10% damage for every different kind of tower that feeds it.', () => {}),
  SIG('prism', 1, 'afterimage', 'Afterimage', '◌', 'Charges while it has no target: up to 20 of the next shots leave with a copy.', () => {}),
  SIG('prism', 2, 'spectrumcrown', 'Spectrum Crown', '♛', 'Doubles the damage it adds for runes earlier Prisms gave the shot (+30% each).', () => {}),
  SIG('prism', 2, 'whitelight', 'White Light', '☀', 'Every shot through it deals +50% damage.', () => {}),
].filter((s) => (SPRING_ON || s.delivery !== 'spring') && (WRECKER_ON || s.delivery !== 'wrecker'));
for (const s of [...SPECS, ...SIGNATURE_SPECS]) { // with the new paths on, the same id is a new path
  const now = NEW_PATHS[s.id], was = Object.getOwnPropertyDescriptors(s);
  if (now) for (const k of ['name', 'icon', 'blurb', 'apply'] as const) Object.defineProperty(s, k, { enumerable: true, get: () => (PATHS.on ? now[k] : undefined) ?? (was[k].get ? (was[k].get as () => unknown).call(s) : was[k].value) });
  if (now?.more && PATHS.on) s.more = now.more;
}
/** the text of a path on the card of this weapon, on a tower that has these paths */
export const cardText = (s: Spec, d: DeliveryId, has: readonly string[] = []): string => (PATHS.on ? NEW_PATHS[s.id]?.card?.(d, has) : undefined) ?? s.blurb;
export const SPEC_BY_ID: Record<string, Spec> = Object.fromEntries([...SPECS, ...SIGNATURE_SPECS].map((s) => [s.id, s]));
/** the generic paths plus this delivery's signature path, without those that would work against one the tower has */
export const specsForTier = (tier: number, delivery?: DeliveryId, has: readonly string[] = []) => [...(delivery === 'prism' ? [] : SPECS.filter((s) => s.tier === tier)), ...SIGNATURE_SPECS.filter((s) => s.tier === tier && s.delivery === delivery)]
  .filter((s) => !PATHS.on || !(NEW_PATHS[s.id]?.not?.includes(delivery!) || NEW_PATHS[s.id]?.against?.some((id) => has.includes(id))));
/** the tier the tower may pick now, or -1 */
export function pendingSpecTier(level: number, specs: string[] | undefined): number {
  const n = SPEC_LEVELS.findIndex((_, tier) => !specs?.some((id) => SPEC_BY_ID[id]?.tier === tier)); // a path can be lost with the weapon it belongs to, so not simply how many there are
  return n >= 0 && level >= SPEC_LEVELS[n] ? n : -1;
}
/** can a tower with this weapon use this path? */
export const specFits = (id: string, delivery: DeliveryId) => { const s = SPEC_BY_ID[id]; return !!s && (s.delivery ? s.delivery === delivery : delivery !== 'prism') && !(PATHS.on && NEW_PATHS[id]?.not?.includes(delivery)); };
/** the paths of a tower that suit this weapon and do not work against one before them */
export const specsThatFit = (ids: readonly string[], delivery: DeliveryId) => ids.reduce<string[]>((kept, id) => (specFits(id, delivery) && !(PATHS.on && NEW_PATHS[id]?.against?.some((q) => kept.includes(q))) ? [...kept, id] : kept), []);
