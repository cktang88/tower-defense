// Keystone Runes: rare, build-defining finds torn from elite champions and bosses.
//
// Before: every elite dropped a flat stat Core (+30% damage, +35% rate…), 10-60 of them a wave, each with
// its own toast. Now a find is rare (a pity-timed roll per elite, capped per wave) and each find offers a
// choice of one of three Keystones. Every Keystone is a trade-off that bends the crafting system:
//   * Sockets go into one tower (two sockets per tower) and change how that recipe behaves.
//   * Laws bind the whole run: a rule change paid for by forbidding a Delivery, Element, Trigger or action.
// Think Path of Exile keystones and Slay the Spire boss relics, not +5%. Nothing here is balanced to be fair.
import { compileRecipe, TRIAL, type TowerStats } from './recipe';
import { RUNES, type Recipe } from './components';
import { AFFIX } from './enemies';
import { INERT } from './inert';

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
  /** laws: what you own of the forbidden part turns into this one when sworn ([banned part key, new part key]) */
  turns?: [string, string];
  /** sealed until a Foundry goal unlocks it into the pool */
  sealed?: boolean;
}

const armed = (r: Recipe) => r.delivery !== 'prism'; // sockets change shots, and a lens fires none
const el = (r: Recipe, e: string) => r.element === e || r.element2 === e;

export const CORES: Core[] = [
  // ---------------------------------------------------------------- sockets
  { id: 'splinter', kind: 'socket', name: 'Splinterheart', ico: 'm-split', icon: '✣', color: '#9be36a', rarity: 1,
    blurb: 'Shots split two more times, into one more copy each.', price: 'Every hit deals 10% less.',
    fits: (r) => armed(r) && r.delivery !== 'arc', fitsText: 'Any weapon but the Tesla Coil',
    apply: (s) => { s.split = Math.max(3, s.split + 1); s.splitDepth += 2; s.damage *= 0.9; } },
  { id: 'glacier', kind: 'socket', name: 'Glacier Lens', ico: 'e-frost', icon: '❄', color: '#bfefff', rarity: 1,
    blurb: 'Kills burst into frost shards (Brittle Hex) and critical hits deal ×4 damage.', price: '15% less range.',
    fits: (r) => armed(r) && el(r, 'frost'), fitsText: 'Frost towers only',
    apply: (s) => { s.shatter = true; s.critMult = Math.max(s.critMult, 4); s.range *= 0.85; } },
  { id: 'overdrive', kind: 'socket', name: 'Overdrive Coil', ico: 'm-rapid', icon: '»', color: '#e8f0ff', rarity: 1,
    blurb: 'Fires 50% faster.', price: '35% less range.',
    fits: armed, fitsText: 'Any weapon',
    apply: (s) => { s.rate *= 1.5; s.range *= 0.65; } },
  { id: 'farsight', kind: 'socket', name: 'Farsight Prism', ico: 'm-homing', icon: '◎', color: '#8fd3ff', rarity: 1,
    blurb: '+80% range, +60% damage and +15% critical hit chance; critical hits deal ×3 damage.', price: 'One shot at a time, and fires 25% slower.',
    fits: (r) => armed(r) && r.delivery !== 'nova' && !r.mods.includes('multishot'), fitsText: 'Weapons without Volley, Pulse Obelisk excepted',
    apply: (s) => { s.range *= 1.8; s.damage *= 1.6; s.crit = Math.min(0.95, s.crit + 0.15); s.critMult = Math.max(s.critMult, 3); s.projectiles = 1; s.spread = 0; s.rate *= 0.75; } },
  { id: 'conduit', kind: 'socket', name: 'Living Conduit', ico: 'm-chain', icon: '⛓', color: '#a8b8ff', rarity: 2,
    blurb: 'Every hit chains to 4 more enemies at 80% damage.', price: 'Loses all pierce.',
    fits: armed, fitsText: 'Any weapon',
    apply: (s) => { s.chain += 4; s.chainFalloff = Math.max(s.chainFalloff, 0.8); s.pierce = 0; } },
  { id: 'monolith', kind: 'socket', name: 'Monolith Seal', ico: 'm-giant', icon: '▲', color: '#e8dcc0', rarity: 2,
    blurb: 'With one modifier or none: ×3 damage and 50% bigger shots.', price: 'With two or more modifiers: 20% less damage.',
    fits: (r) => armed(r) && r.mods.length <= 1, fitsText: 'Towers with one modifier or none',
    apply: (s, r) => { if (r.mods.length <= 1) { s.damage *= 3; s.size *= 1.5; } else s.damage *= 0.8; } },
  { id: 'echo', kind: 'socket', name: 'Echo Chamber', ico: 'w-hit', icon: '✦', color: '#c58bff', rarity: 2,
    get blurb() { return RUNES.echo ? 'Bonus effects fire three times as often, hit twice as hard, and are ready again 70% sooner.' : 'Bonus effects fire three times as often, and are ready again 70% sooner.'; }, price: 'The main shot deals 20% less.',
    fits: (r) => armed(r) && r.when !== 'none', fitsText: 'Towers with a Trigger',
    apply: (s) => { s.trigger.chance = Math.min(1, s.trigger.chance * 3); s.trigger.cd *= 0.3; s.damage *= 0.8; if (RUNES.echo) s.trigger.mul = TRIAL.echo / 0.8; } },
  { id: 'pyreheart', kind: 'socket', name: 'Pyre Heart', ico: 'e-fire', icon: '🜂', color: '#ff7a2a', rarity: 1,
    blurb: 'Impacts leave 4s of burning ground; blasts 50% wider.', price: 'Fires 10% slower.',
    fits: (r) => armed(r) && el(r, 'fire'), fitsText: 'Fire towers only',
    apply: (s) => { s.lingering += 4; s.aoe = Math.max(s.aoe, 1.5) * 1.5; s.rate *= 0.9; } },
  { id: 'horizon', kind: 'socket', name: 'Horizon Shard', ico: 'm-vortex', icon: '◍', color: '#8a5cff', rarity: 3, sealed: true,
    blurb: 'Every 3rd shot becomes a black hole that drags the horde in.', price: 'Fires 40% slower.',
    fits: (r) => ['bolt', 'cannon', 'arc', 'beam', 'meteor', 'harpoon'].includes(r.delivery), fitsText: 'Gatling, Siege Orb, Tesla, Focus Lens, Sky Anchor or Harpoon Gun',
    apply: (s) => { s.vortexEvery = s.vortexEvery ? Math.min(s.vortexEvery, 3) : 3; s.rate *= 0.6; } },
  { id: 'gambler', kind: 'socket', name: 'Gambler’s Eye', ico: 'e-arcane', icon: '✧', color: '#ff4df0', rarity: 2, sealed: true,
    blurb: '+25% critical hit chance and critical hits deal 1.6 times as much.', price: 'Hits that are not critical deal a quarter less.',
    fits: armed, fitsText: 'Any weapon',
    apply: (s) => { s.crit = Math.min(0.95, s.crit + 0.25); s.critMult *= 1.6; s.damage *= 0.75; } },
  { id: 'homeward', kind: 'socket', name: 'Homeward Seal', ico: 'm-return', icon: '⟲', color: '#ffcf5a', rarity: 1, sealed: true,
    blurb: 'Shots pierce 8 more enemies, then fly back through the horde.', price: 'Shots fly 30% slower.',
    fits: (r) => r.delivery === 'bolt', fitsText: 'Gatling towers only',
    apply: (s) => { s.returns = true; s.pierce += 8; s.speed *= 0.7; } },
  { id: 'usury', kind: 'socket', name: 'Usurer’s Ring', ico: 'e-gold', icon: '✪', color: '#ffd23f', rarity: 2, sealed: true,
    blurb: 'Kills by this tower pay +120% gold.', price: '15% less damage.',
    fits: armed, fitsText: 'Any weapon',
    apply: (s) => { if (!s.elements.includes('gold')) s.elements = [...s.elements, 'gold']; s.damage *= 0.85; } },

  // ---------------------------------------------------------------- laws
  { id: 'hydralaw', kind: 'law', name: 'Hydra Doctrine', ico: 'r-hydra', icon: '✣', color: '#9be36a', rarity: 3,
    blurb: 'Every Gatling bolt splits, and its copies split twice more.', price: 'Siege Orbs are forbidden: the ones you own become Gatlings.',
    bans: ['delivery:cannon'], turns: ['delivery:cannon', 'delivery:bolt'],
    apply: (s, r) => { if (r.delivery === 'bolt') { s.split = Math.max(3, s.split); s.splitDepth += 2; } } },
  { id: 'permafrost', kind: 'law', name: 'Permafrost Covenant', ico: 'r-shatterglass', icon: '❆', color: '#bfefff', rarity: 2,
    blurb: 'Frozen enemies burst into shards when they die, and every frost tower gains Brittle Hex.', price: 'The Fire rune is forbidden: your fire towers turn to frost.',
    bans: ['element:fire'], turns: ['element:fire', 'element:frost'], swear: (w) => { w.relics.shatterglass = true; },
    apply: (s, r) => { if (el(r, 'frost')) s.shatter = true; } },
  { id: 'pyrelaw', kind: 'law', name: 'Oath of the Pyre', ico: 'r-pyre', icon: '🜂', color: '#ff7a2a', rarity: 2,
    get blurb() { return RUNES.pyre ? 'Burning lasts until the enemy dies, then it ignites everything within 5m; fire towers deal +30%.' : 'Burning deaths ignite everything within 5m; fire towers deal +30%.'; }, price: 'The Frost rune is forbidden: your frost towers turn to fire.',
    bans: ['element:frost'], turns: ['element:frost', 'element:fire'], swear: (w) => { w.relics.pyre = true; },
    apply: (s, r) => { if (el(r, 'fire')) s.damage *= 1.3; } },
  { id: 'silence', kind: 'law', name: 'Vow of Silence', ico: 'w-none', icon: '·', color: '#e8dcc0', rarity: 3,
    blurb: 'Every tower gains a modifier slot and +20% damage.', price: 'Triggers do nothing: no bonus effects, ever.',
    bans: ['when:hit', 'when:kill', 'when:crit', 'when:timer', 'when:shatter'],
    swear: (w) => { w.bonuses.extraSlots += 1; w.bonuses.damageMul *= 1.2; },
    apply: (s) => { s.trigger.chance = 0; } },
  { id: 'glasslaw', kind: 'law', name: 'Glass Arsenal', ico: 'r-glasscannon', icon: '◇', color: '#ff4df0', rarity: 2,
    blurb: 'Every tower: +15% critical hit chance and critical hits deal ×5 damage.', price: 'Every tower has one fewer modifier slot.',
    swear: (w) => { w.bonuses.critBonus += 0.15; w.bonuses.extraSlots -= 1; },
    apply: (s) => { s.critMult = Math.max(s.critMult, 5); } },
  { id: 'regress', kind: 'law', name: 'Infinite Regress', ico: 'r-recursion', icon: '↻', color: '#c58bff', rarity: 3, sealed: true,
    blurb: 'Bonus effects fire twice as often, and can set each other off 3 steps deeper.', price: 'Towers without a Trigger deal 40% less.',
    swear: (w) => { w.relics.recursion += 3; w.bonuses.triggerChanceMul *= 2; },
    apply: (s, r) => { if (r.when === 'none') s.damage *= 0.6; } },
  { id: 'purist', kind: 'law', name: 'Purist’s Creed', ico: 'e-arcane', icon: '✧', color: '#ffb3f7', rarity: 2, sealed: true,
    blurb: 'Towers with a single element deal +30% damage.', price: 'Towers cannot absorb others.',
    bans: ['act:graft'],
    apply: (s, r) => { if (!r.element2) s.damage *= 1.3; } },
  { id: 'broodlaw', kind: 'law', name: 'Brood Law', ico: 'd-summon', icon: '♞', color: '#9be36a', rarity: 3, sealed: true,
    get blurb() { return RUNES.twins ? 'Familiars leave the Kiln two at a time; every Kiln makes one more familiar.' : 'Familiars that kill may split in two; every Kiln makes one more familiar.'; }, price: 'Focus Lenses are forbidden: the ones you own become Familiar Kilns.',
    bans: ['delivery:beam'], turns: ['delivery:beam', 'delivery:summon'], swear: (w) => { w.relics.twinSouls = true; },
    apply: (s, r) => { if (r.delivery === 'summon') { s.projectiles += 1; s.duplicate += 1; } } },
  { id: 'stormlaw', kind: 'law', name: 'Storm Covenant', ico: 'r-conductor', icon: 'ϟ', color: '#a8b8ff', rarity: 2, sealed: true,
    blurb: 'Every chain, everywhere, jumps 3 more times.', price: 'The Poison rune is forbidden: your poison towers turn to lightning.',
    bans: ['element:poison'], turns: ['element:poison', 'element:lightning'], swear: (w) => { w.bonuses.extraChain += 3; } },
  { id: 'lenslaw', kind: 'law', name: 'Law of Refraction', ico: 'd-prism', icon: '◇', color: '#8fe3ff', rarity: 2, sealed: true,
    blurb: 'Every Prism adds twice as much damage: +40% instead of +20%, and +100% on shots of its own element.', price: 'Gatlings, Siege Orbs, Tesla Coils and Focus Lenses that fire directly deal 25% less.' },
  { id: 'siegelaw', kind: 'law', name: 'Siege Mentality', ico: 'd-cannon', icon: '◉', color: '#ffb04a', rarity: 2, sealed: true,
    blurb: 'Siege Orbs and Sky Anchors: blasts 80% wider, and they knock enemies back.', price: 'Gatlings are forbidden: the ones you own become Siege Orbs.',
    bans: ['delivery:bolt'], turns: ['delivery:bolt', 'delivery:cannon'],
    apply: (s, r) => { if (r.delivery === 'cannon' || r.delivery === 'meteor') { s.aoe = Math.max(s.aoe, 1.5) * 1.8; s.knockback += 3; } } },
];
export const CORE_BY_ID: Record<string, Core> = Object.fromEntries(CORES.map((c) => [c.id, c]));
export const CORE_SLOTS = 2;
export const KEYSTONE_STARTER = CORES.filter((c) => !c.sealed).map((c) => c.id);

// ------------------------------------------------------------------------------------------------ drops
/** the champion that carries a Keystone (run.ts CHAMPION_KEYSTONE) is the first of its wave to roll it: BASE + STEP × those slain before */
export const KEYSTONE_BASE = 0.1;
export const KEYSTONE_STEP = 0.1;

export interface KeystoneDropState { /** a champion of this wave carries one */ keystoneCarried: boolean; keystonePity: number }

/** Does this fallen champion carry the wave's Keystone? Always consumes exactly one roll for determinism. */
export function rollKeystoneDrop(st: KeystoneDropState, roll: number): boolean {
  if (!st.keystoneCarried || roll >= KEYSTONE_BASE + KEYSTONE_STEP * st.keystonePity++) return false;
  st.keystoneCarried = false; st.keystonePity = 0;
  return true;
}

/**
 * a recipe with a Law's forbidden part swapped for the one it turns into (the same object when nothing changes).
 * Parts the new delivery cannot use are taken out; Game.chooseKeystone refunds them.
 */
export function turnRecipe(c: Core, r: Recipe): Recipe {
  if (!c.turns) return r;
  const [from, to] = c.turns.map((k) => k.slice(k.indexOf(':') + 1));
  if (c.turns[0].startsWith('delivery:')) return r.delivery === from ? { ...r, delivery: to as Recipe['delivery'], mods: r.mods.filter((m) => !INERT[m]?.[to as Recipe['delivery']]) } : r;
  if (r.element !== from && r.element2 !== from) return r;
  const a = (r.element === from ? to : r.element) as Recipe['element'], b = (r.element2 === from ? to : r.element2) as Recipe['element2'];
  return { ...r, element: a, element2: b === a ? undefined : b };
}

/** does this Keystone change anything about a tower you own? (offers promise two that do) */
export function keystoneTouches(c: Core, owned: readonly Recipe[]): boolean {
  if (c.id === 'lenslaw') return owned.some((r) => r.delivery === 'prism');
  if (c.kind === 'law' && c.swear && !c.apply && !c.turns) return true;
  return owned.some((r) => {
    if (c.fits && !c.fits(r)) return false;
    if (turnRecipe(c, r) !== r) return true;
    if (!c.apply || r.delivery === 'prism') return false;
    const a = compileRecipe(r), b = compileRecipe(r);
    c.apply(b, r);
    return JSON.stringify(a) !== JSON.stringify(b);
  });
}
/** at least this many of an offer's Keystones change a tower you already own (when the pool has that many) */
export const KEYSTONE_LIVE = 2;

/** three (or `n`) distinct Keystones from the pool, rarer ones less often, never a Law already sworn */
export function rollKeystoneOffer(rnd: () => number, pool: string[], sworn: string[], n = 3, owned: readonly Recipe[] = []): string[] {
  const avail = pool.filter((id) => CORE_BY_ID[id] && !(CORE_BY_ID[id].kind === 'law' && sworn.includes(id)));
  const out: string[] = [];
  const w = (id: string) => [0, 6, 3.5, 1.6][CORE_BY_ID[id].rarity];
  // at most one Law per offer keeps the choice legible: one rule change against tower-level tools
  while (out.length < n && avail.length) {
    const cand = avail.filter((id) => !out.includes(id) && !(CORE_BY_ID[id].kind === 'law' && out.some((o) => CORE_BY_ID[o].kind === 'law')));
    if (!cand.length) break;
    // the first picks come from what changes a tower you own; the last one is open
    const live = owned.length && out.length < Math.min(KEYSTONE_LIVE, n) ? cand.filter((id) => keystoneTouches(CORE_BY_ID[id], owned)) : [];
    const from = live.length ? live : cand;
    const tot = from.reduce((a, id) => a + w(id), 0);
    let x = rnd() * tot, pick = from[from.length - 1];
    for (const id of from) { x -= w(id); if (x <= 0) { pick = id; break; } }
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
