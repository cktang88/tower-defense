// Keystone Runes: rare, build-defining finds torn from elite champions and bosses.
//
// Before: every elite dropped a flat stat Core (+30% damage, +35% rate…), 10-60 of them a wave, each with
// its own toast. Now a find is rare (a pity-timed roll per elite, capped per wave) and each find offers a
// choice of one of three Keystones. Every Keystone is a trade-off that bends the crafting system:
//   * Sockets go into one tower (two sockets per tower) and change how that recipe behaves.
//   * Laws bind the whole run: a rule change paid for by forbidding a Delivery, Element, Trigger or action.
// Think Path of Exile keystones and Slay the Spire boss relics, not +5%. Nothing here is balanced to be fair.
import type { TowerStats } from './recipe';
import type { Recipe } from './components';
import { AFFIX } from './enemies';

export type KeystoneKind = 'socket' | 'law';
/** run-wide switches a Law may flip (mirrors World.relics flags plus global bonuses) */
export interface LawTarget {
  relics: { shatterglass: boolean; pyre: boolean; twinSouls: boolean; recursion: number; chainReaction: boolean };
  bonuses: { damageMul: number; extraSlots: number; critBonus: number; extraChain: number; triggerChanceMul: number };
}

export interface Core {
  id: string;
  kind: KeystoneKind;
  name: string;
  /** baked icon name (public/assets/ui/icons) */
  ico: string;
  icon: string; // glyph for plain-text logs
  color: string;
  /** what it does */
  blurb: string;
  /** what it costs you */
  price: string;
  rarity: 1 | 2 | 3;
  /** sockets: which recipes may take it (omitted: any) */
  fits?: (r: Recipe) => boolean;
  fitsText?: string;
  /** per-tower effect: sockets on their tower, laws on every tower */
  apply?: (s: TowerStats, r: Recipe) => void;
  /** laws: run-wide switches, applied once when sworn */
  swear?: (w: LawTarget) => void;
  /** laws: part keys ('delivery:cannon') or actions ('act:graft') forbidden for the rest of the run */
  bans?: string[];
  /** sealed until a Foundry goal unlocks it into the pool */
  sealed?: boolean;
}

const el = (r: Recipe, e: string) => r.element === e || r.element2 === e;

export const CORES: Core[] = [
  // ---------------------------------------------------------------- sockets
  { id: 'splinter', kind: 'socket', name: 'Splinterheart', ico: 'm-split', icon: '✣', color: '#9be36a', rarity: 1,
    blurb: 'Shots fracture two more times (+2 split depth, +1 shard).', price: 'Every hit deals 35% less.',
    apply: (s) => { s.split = Math.max(3, s.split + 1); s.splitDepth += 2; s.damage *= 0.65; } },
  { id: 'glacier', kind: 'socket', name: 'Glacier Lens', ico: 'e-frost', icon: '❄', color: '#bfefff', rarity: 1,
    blurb: 'Kills burst into frost shards (Brittle Hex) and crits hit ×4.', price: '30% less range.',
    fits: (r) => el(r, 'frost'), fitsText: 'Frost towers only',
    apply: (s) => { s.shatter = true; s.critMult = Math.max(s.critMult, 4); s.range *= 0.7; } },
  { id: 'overdrive', kind: 'socket', name: 'Overdrive Coil', ico: 'm-rapid', icon: '»', color: '#e8f0ff', rarity: 1,
    blurb: 'Fires twice as fast.', price: '40% less range: it must sit right on the road.',
    apply: (s) => { s.rate *= 2; s.range *= 0.6; } },
  { id: 'farsight', kind: 'socket', name: 'Farsight Prism', ico: 'm-homing', icon: '◎', color: '#8fd3ff', rarity: 1,
    blurb: '+80% range; crits hit ×3.', price: 'One projectile per shot (Volley is wasted) and 25% slower.',
    apply: (s) => { s.range *= 1.8; s.critMult = Math.max(s.critMult, 3); s.projectiles = 1; s.spread = 0; s.rate *= 0.75; } },
  { id: 'conduit', kind: 'socket', name: 'Living Conduit', ico: 'm-chain', icon: '⛓', color: '#a8b8ff', rarity: 2,
    blurb: 'Every hit chains to 4 more foes and barely weakens (85% per jump).', price: 'Loses all pierce and bounce.',
    apply: (s) => { s.chain += 4; s.chainFalloff = Math.max(s.chainFalloff, 0.85); s.pierce = 0; s.bounce = 0; } },
  { id: 'monolith', kind: 'socket', name: 'Monolith Seal', ico: 'm-giant', icon: '▲', color: '#e8dcc0', rarity: 2,
    blurb: 'With one modifier or none: ×2.5 damage and 50% bigger shots.', price: 'With two or more modifiers: 20% less damage.',
    apply: (s, r) => { if (r.mods.length <= 1) { s.damage *= 2.5; s.size *= 1.5; } else s.damage *= 0.8; } },
  { id: 'echo', kind: 'socket', name: 'Echo Chamber', ico: 'w-hit', icon: '✦', color: '#c58bff', rarity: 2,
    blurb: 'Bonus casts fire three times as often with 70% shorter cooldown.', price: 'The main shot deals 40% less.',
    fits: (r) => r.when !== 'none', fitsText: 'Towers with a Trigger',
    apply: (s) => { s.trigger.chance = Math.min(1, s.trigger.chance * 3); s.trigger.cd *= 0.3; s.damage *= 0.6; } },
  { id: 'pyreheart', kind: 'socket', name: 'Pyre Heart', ico: 'e-fire', icon: '🜂', color: '#ff7a2a', rarity: 1,
    blurb: 'Impacts leave 4s of burning ground; blasts 50% wider.', price: 'Fires 25% slower.',
    fits: (r) => el(r, 'fire'), fitsText: 'Fire towers only',
    apply: (s) => { s.lingering += 4; s.aoe = Math.max(s.aoe, 1.5) * 1.5; s.rate *= 0.75; } },
  { id: 'horizon', kind: 'socket', name: 'Horizon Shard', ico: 'm-vortex', icon: '◍', color: '#8a5cff', rarity: 3, sealed: true,
    blurb: 'Every 3rd shot becomes a black hole that drags the horde in.', price: 'Fires 40% slower.',
    apply: (s) => { s.vortexEvery = s.vortexEvery ? Math.min(s.vortexEvery, 3) : 3; s.rate *= 0.6; } },
  { id: 'gambler', kind: 'socket', name: 'Gambler’s Eye', ico: 'e-arcane', icon: '✧', color: '#ff4df0', rarity: 2, sealed: true,
    blurb: '+30% crit chance and crits hit ×5.', price: 'Hits that do not crit deal half damage.',
    apply: (s) => { s.crit = Math.min(0.95, s.crit + 0.3); s.critMult = Math.max(s.critMult, 5) * 2; s.damage *= 0.5; } },
  { id: 'homeward', kind: 'socket', name: 'Homeward Seal', ico: 'm-return', icon: '⟲', color: '#ffcf5a', rarity: 1, sealed: true,
    blurb: 'Shots fly back through the horde and pierce 3 more foes.', price: 'Shots fly 30% slower.',
    fits: (r) => r.delivery === 'bolt' || r.delivery === 'cannon', fitsText: 'Gatling or Siege Orb',
    apply: (s) => { s.returns = true; s.pierce += 3; s.speed *= 0.7; } },
  { id: 'usury', kind: 'socket', name: 'Usurer’s Ring', ico: 'e-gold', icon: '✪', color: '#ffd23f', rarity: 2, sealed: true,
    blurb: 'Kills by this tower pay as if it were forged of gold (+120% gold).', price: '30% less damage.',
    apply: (s) => { if (!s.elements.includes('gold')) s.elements = [...s.elements, 'gold']; s.damage *= 0.7; } },

  // ---------------------------------------------------------------- laws
  { id: 'hydralaw', kind: 'law', name: 'Hydra Doctrine', ico: 'r-hydra', icon: '✣', color: '#9be36a', rarity: 3,
    blurb: 'Every Gatling bolt fractures, then fractures twice more.', price: 'Siege Orbs are forbidden for the rest of the run.',
    bans: ['delivery:cannon'],
    apply: (s, r) => { if (r.delivery === 'bolt') { s.split = Math.max(3, s.split); s.splitDepth += 2; } } },
  { id: 'permafrost', kind: 'law', name: 'Permafrost Covenant', ico: 'r-shatterglass', icon: '❆', color: '#bfefff', rarity: 2,
    blurb: 'Frozen foes burst into shards when they die, and every frost tower gains Brittle Hex.', price: 'Ember Core (fire) is forbidden.',
    bans: ['element:fire'], swear: (w) => { w.relics.shatterglass = true; },
    apply: (s, r) => { if (el(r, 'frost')) s.shatter = true; } },
  { id: 'pyrelaw', kind: 'law', name: 'Oath of the Pyre', ico: 'r-pyre', icon: '🜂', color: '#ff7a2a', rarity: 2,
    blurb: 'Burning deaths ignite everything within 5m; fire towers deal +50%.', price: 'Rime Shard (frost) is forbidden.',
    bans: ['element:frost'], swear: (w) => { w.relics.pyre = true; },
    apply: (s, r) => { if (el(r, 'fire')) s.damage *= 1.5; } },
  { id: 'silence', kind: 'law', name: 'Vow of Silence', ico: 'w-none', icon: '·', color: '#e8dcc0', rarity: 3,
    blurb: 'Every tower gains a modifier slot and +35% damage.', price: 'All Triggers fall silent: no bonus casts, ever.',
    bans: ['when:hit', 'when:kill', 'when:crit', 'when:timer', 'when:shatter'],
    swear: (w) => { w.bonuses.extraSlots += 1; w.bonuses.damageMul *= 1.35; },
    apply: (s) => { s.trigger.chance = 0; } },
  { id: 'glasslaw', kind: 'law', name: 'Glass Arsenal', ico: 'r-glasscannon', icon: '◇', color: '#ff4df0', rarity: 2,
    blurb: 'Every tower: +15% crit chance and crits hit ×5.', price: 'Every tower has one fewer modifier slot.',
    swear: (w) => { w.bonuses.critBonus += 0.15; w.bonuses.extraSlots -= 1; },
    apply: (s) => { s.critMult = Math.max(s.critMult, 5); } },
  { id: 'regress', kind: 'law', name: 'Infinite Regress', ico: 'r-recursion', icon: '↻', color: '#c58bff', rarity: 3, sealed: true,
    blurb: 'Bonus casts recurse 3 generations deeper and trigger twice as often.', price: 'Towers without a Trigger deal 40% less.',
    swear: (w) => { w.relics.recursion += 3; w.bonuses.triggerChanceMul *= 2; },
    apply: (s, r) => { if (r.when === 'none') s.damage *= 0.6; } },
  { id: 'purist', kind: 'law', name: 'Purist’s Creed', ico: 'e-arcane', icon: '✧', color: '#ffb3f7', rarity: 2, sealed: true,
    blurb: 'Towers with a single element deal +60% damage.', price: 'Grafting is forbidden.',
    bans: ['act:graft'],
    apply: (s, r) => { if (!r.element2) s.damage *= 1.6; } },
  { id: 'broodlaw', kind: 'law', name: 'Brood Law', ico: 'd-summon', icon: '♞', color: '#9be36a', rarity: 3, sealed: true,
    blurb: 'Familiars that kill may split in two; every Kiln bakes one more familiar.', price: 'Focus Lens (beam) is forbidden.',
    bans: ['delivery:beam'], swear: (w) => { w.relics.twinSouls = true; },
    apply: (s, r) => { if (r.delivery === 'summon') { s.projectiles += 1; s.duplicate += 1; } } },
  { id: 'stormlaw', kind: 'law', name: 'Storm Covenant', ico: 'r-conductor', icon: 'ϟ', color: '#a8b8ff', rarity: 2, sealed: true,
    blurb: 'Every chain, everywhere, jumps 3 more times.', price: 'Blight Ichor (poison) is forbidden.',
    bans: ['element:poison'], swear: (w) => { w.bonuses.extraChain += 3; } },
  { id: 'lenslaw', kind: 'law', name: 'Law of Refraction', ico: 'd-prism', icon: '◇', color: '#8fe3ff', rarity: 2, sealed: true,
    blurb: 'Every Prism focuses twice: +40% damage instead of +20%, and +100% on shots of its own element.', price: 'Gatlings, Siege Orbs, Tesla Coils and Focus Lenses that fire directly deal 25% less.' },
  { id: 'siegelaw', kind: 'law', name: 'Siege Mentality', ico: 'd-cannon', icon: '◉', color: '#ffb04a', rarity: 2, sealed: true,
    blurb: 'Siege Orbs and Sky Anchors: blasts 80% wider and they hurl foes back.', price: 'Gatling (bolt) is forbidden.',
    bans: ['delivery:bolt'],
    apply: (s, r) => { if (r.delivery === 'cannon' || r.delivery === 'meteor') { s.aoe = Math.max(s.aoe, 1.5) * 1.8; s.knockback += 3; } } },
];
export const CORE_BY_ID: Record<string, Core> = Object.fromEntries(CORES.map((c) => [c.id, c]));
export const CORE_SLOTS = 2;
export const KEYSTONE_STARTER = CORES.filter((c) => !c.sealed).map((c) => c.id);

// ------------------------------------------------------------------------------------------------ drops
/** at most this many Keystone finds per wave from elites (a boss kill always adds one on top) */
export const KEYSTONE_MAX_PER_WAVE = 1;
/** chance per elite kill = BASE + STEP × elites since the last find (the pity timer) */
export const KEYSTONE_BASE = 0.01;
export const KEYSTONE_STEP = 0.004;
/** a wave without a find after this many dry waves grants one at the wave's end */
export const KEYSTONE_DRY_WAVES = 2;

export interface KeystoneDropState { keystonePity: number; keystonesThisWave: number }

/** Roll for a Keystone when an elite (or boss) dies. Always consumes exactly one roll for determinism. */
export function rollKeystoneDrop(st: KeystoneDropState, roll: number, boss: boolean): boolean {
  if (boss) { st.keystonesThisWave++; return true; }
  if (st.keystonesThisWave >= KEYSTONE_MAX_PER_WAVE) return false;
  st.keystonePity++;
  if (roll < KEYSTONE_BASE + KEYSTONE_STEP * st.keystonePity) {
    st.keystonePity = 0;
    st.keystonesThisWave++;
    return true;
  }
  return false;
}

/** three (or `n`) distinct Keystones from the pool, rarer ones less often, never a Law already sworn */
export function rollKeystoneOffer(rnd: () => number, pool: string[], sworn: string[], n = 3): string[] {
  const avail = pool.filter((id) => CORE_BY_ID[id] && !(CORE_BY_ID[id].kind === 'law' && sworn.includes(id)));
  const out: string[] = [];
  const w = (id: string) => [0, 6, 3.5, 1.6][CORE_BY_ID[id].rarity];
  // at most one Law per offer keeps the choice legible: one rule change against tower-level tools
  while (out.length < n && avail.length) {
    const cand = avail.filter((id) => !out.includes(id) && !(CORE_BY_ID[id].kind === 'law' && out.some((o) => CORE_BY_ID[o].kind === 'law')));
    if (!cand.length) break;
    const tot = cand.reduce((a, id) => a + w(id), 0);
    let x = rnd() * tot, pick = cand[cand.length - 1];
    for (const id of cand) { x -= w(id); if (x <= 0) { pick = id; break; } }
    out.push(pick);
  }
  return out;
}

/** legacy: affix bits -> a keystone flavour (kept for old saves and tests) */
export function coreForAffix(bits: number, roll: number): string | null {
  const map: [number, string][] = [[AFFIX.splitter, 'splinter'], [AFFIX.frozenSoul, 'glacier'], [AFFIX.hasted, 'overdrive'], [AFFIX.teleporter, 'farsight'], [AFFIX.shielded, 'conduit'], [AFFIX.molten, 'pyreheart'], [AFFIX.vampiric, 'echo'], [AFFIX.champion, 'monolith']];
  const opts = map.filter(([b]) => bits & b).map(([, id]) => id);
  if (!opts.length) return null;
  const special = opts.length > 1 ? opts.filter((c) => c !== 'monolith') : opts;
  return special[Math.floor(roll * special.length) % special.length];
}
