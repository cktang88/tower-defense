// Roguelike run layer: unlocks, drafts, relics, named evolutions, Cataclysm abilities, meta progression.
import { flags } from '../flags';
import {
  ALL_DELIVERIES, ALL_ELEMENTS, ALL_MODS, ALL_WHEN, ALL_WHAT, DELIVERIES, ELEMENTS, MODS, TRIGGER_WHEN, TRIGGER_WHAT,
  RUNES, type Recipe, type ModId, type ElementId,
} from '../sim/components';
import type { World } from '../sim/world';
import { INERT } from '../sim/inert';
import { mulberry32, shuffle } from '../sim/rng';

// ---------------------------------------------------------------------------------------------
// Relics: run-wide rule changes. Not balanced, on purpose.
// ---------------------------------------------------------------------------------------------
export interface RelicDef { id: string; name: string; icon: string; rarity: 0 | 1 | 2 | 3; blurb: string; apply(w: World): void }

/** how much of a relic's bonus its next copy brings: all of it, then half, then a quarter */
export const nextCopy = (w: World, id: string) => { const n = w.relicCopies.get(id) ?? 0; w.relicCopies.set(id, n + 1); return Math.pow(0.5, n); };

export const RELICS: RelicDef[] = [
  { id: 'capitalism', name: 'Ledger of Ruin', icon: '⚖', rarity: 2, blurb: '+1% damage for every 40 gold you hold, at most +50%.', apply: (w) => { w.relics.capitalism = true; } },
  { id: 'recursion', name: 'Recursive Grimoire', icon: '↻', rarity: 2, blurb: 'Triggers fire 50% more often, and bonus effects can set each other off 2 steps deeper.', apply: (w) => { w.relics.recursion += 2; w.bonuses.triggerChanceMul *= 1.5; } },
  { id: 'shatterglass', name: 'Shatterglass Heart', icon: '❆', rarity: 1, blurb: 'Every frozen enemy that dies bursts into 4 frost shards.', apply: (w) => { w.relics.shatterglass = true; } },
  { id: 'plague', name: 'Plague Censer', icon: '☣', rarity: 1, get blurb() { return RUNES.censer ? 'A poisoned enemy bursts when it dies: the six enemies nearest to it lose a third of its full health.' : 'When a poisoned enemy dies, its poison jumps to those nearby at full strength.'; }, apply: (w) => { w.relics.plague = true; } },
  { id: 'chainreaction', name: 'Volatile Reagents', icon: '✹', rarity: 2, blurb: 'Explosions have a 25% chance to explode again.', apply: (w) => { w.relics.chainReaction = true; } },
  { id: 'twinsouls', name: 'Twin Souls', icon: '♊', rarity: 2, get blurb() { return RUNES.twins ? 'Familiars leave the Kiln two at a time.' : 'Familiars that kill have a 50% chance to split in two.'; }, apply: (w) => { w.relics.twinSouls = true; } },
  { id: 'kinetic', name: 'Kinetic Battery', icon: '⇶', rarity: 1, blurb: 'Shots that speed up (Ramjet) gain twice the damage from it.', apply: (w) => { w.relics.kineticBattery = true; } },
  { id: 'horizon', name: 'Singularity Glass', icon: '◎', rarity: 2, blurb: 'Black holes are 50% bigger and last 50% longer.', apply: (w) => { w.relics.eventHorizon = true; } },
  { id: 'pyre', name: 'Eternal Pyre', icon: '🜂', rarity: 1, get blurb() { return RUNES.pyre ? 'Burning lasts until the enemy dies. Then it ignites everything within 5m.' : 'Burning enemies ignite everything within 5m when they die.'; }, apply: (w) => { w.relics.pyre = true; } },
  { id: 'midas', name: 'Midas Gauntlet', icon: '✋', rarity: 1, blurb: '+60% gold from every kill.', apply: (w) => { w.relics.midas = true; } },
  { id: 'leyline', name: 'Leyline Spike', icon: '⟟', rarity: 0, blurb: '+20% range on every tower. Another one adds half as much.', apply: (w) => { w.bonuses.rangeMul *= 1 + 0.2 * nextCopy(w, 'leyline'); } },
  { id: 'whetstone', name: 'Runic Whetstone', icon: '⚔', rarity: 0, blurb: '+25% damage on every tower. Another one adds half as much.', apply: (w) => { w.bonuses.damageMul *= 1 + 0.25 * nextCopy(w, 'whetstone'); } },
  { id: 'clockwork', name: 'Clockwork Heart', icon: '⚙', rarity: 0, blurb: '+20% fire rate on every tower. Another one adds half as much.', apply: (w) => { w.bonuses.rateMul *= 1 + 0.2 * nextCopy(w, 'clockwork'); } },
  { id: 'conductor', name: 'Storm Conductor', icon: 'ϟ', rarity: 1, blurb: 'Every chain jumps to 2 more enemies.', apply: (w) => { w.bonuses.extraChain += 2; } },
  { id: 'sunder', name: 'Sundering Rounds', icon: '➶', rarity: 1, blurb: 'All shots pierce 2 more enemies.', apply: (w) => { w.bonuses.extraPierce += 2; } },
  { id: 'hydra', name: 'Hydra Core', icon: '✣', rarity: 3, blurb: 'Shots that split do it one more time.', apply: (w) => { w.bonuses.extraSplitDepth += 1; } },
  { id: 'overgrowth', name: 'Overgrowth', icon: '❖', rarity: 3, blurb: '+1 modifier slot on every tower.', apply: (w) => { w.bonuses.extraSlots += 1; } },
  { id: 'eye', name: 'Eye of the Storm', icon: '✷', rarity: 1, blurb: '+12% critical hit chance on every tower.', apply: (w) => { w.bonuses.critBonus += 0.12; } },
  { id: 'bloodmoon', name: 'Bloodmoon Pact', icon: '☾', rarity: 2, blurb: '+30% damage on every tower, ×1.5 Essence, but enemies have 25% more health.', apply: (w) => { w.relics.bloodmoon = true; w.bonuses.damageMul *= 1.3; } },
  { id: 'glasscannon', name: 'Glass Foundry', icon: '◇', rarity: 2, blurb: '+40% damage on every tower, but the Heart holds 30 fewer lives.', apply: (w) => { w.bonuses.damageMul *= 1.4; w.maxLives -= 30; w.lives = Math.min(w.lives, w.maxLives); } },
  { id: 'heartstone', name: 'Heartstone Mortar', icon: '♥', rarity: 0, blurb: '+30 lives now, and the Heart can hold 20 more.', apply: (w) => { w.maxLives += 20; w.lives = Math.min(w.maxLives, w.lives + 30); } },
];
export const RELIC_BY_ID = Object.fromEntries(RELICS.map((r) => [r.id, r])) as Record<string, RelicDef>;

// ---------------------------------------------------------------------------------------------
// Named evolutions: discovered combinations that get a title, a codex entry and +25% damage.
// ---------------------------------------------------------------------------------------------
export interface Evolution { id: string; name: string; blurb: string; match(r: Recipe): boolean }
const has = (r: Recipe, m: ModId) => r.mods.includes(m);
const el = (r: Recipe, e: ElementId) => r.element === e || r.element2 === e;

export const EVOLUTIONS: Evolution[] = [
  { id: 'stormgun', name: 'Stormgun', blurb: 'A gatling that fires lightning: the army becomes one circuit.', match: (r) => r.delivery === 'bolt' && el(r, 'lightning') && (has(r, 'chain') || has(r, 'bounce')) },
  { id: 'clustersun', name: 'Cluster Sun', blurb: 'Flaming orbs that burst into smaller flaming orbs that burst again.', match: (r) => r.delivery === 'cannon' && el(r, 'fire') && r.mods.filter((m) => m === 'split').length >= 2 },
  { id: 'eventhorizon', name: 'Point of No Return', blurb: 'Black holes that stun, lift and throw the horde.', match: (r) => el(r, 'gravity') && (has(r, 'vortex') || (r.when !== 'none' && r.what === 'singularity')) },
  { id: 'shatterstorm', name: 'Shatterstorm', blurb: 'Frozen enemies become cascading fragmentation bombs.', match: (r) => el(r, 'frost') && has(r, 'shatter') && (has(r, 'explosive') || r.delivery === 'cannon' || r.delivery === 'nova') },
  { id: 'plagueengine', name: 'Plague Engine', blurb: 'Poison that spreads itself across the horde.', match: (r) => el(r, 'poison') && has(r, 'lingering') && (r.delivery === 'nova' || r.delivery === 'mine' || has(r, 'split')) },
  { id: 'lighthouse', name: 'Lighthouse of Ruin', blurb: 'A rotating death laser sweeping the battlefield.', match: (r) => r.delivery === 'beam' && has(r, 'orbit') },
  { id: 'hydrakiln', name: 'Hydra Kiln', blurb: 'An exponentially growing army of familiars.', match: (r) => r.delivery === 'summon' && has(r, 'duplicate') },
  { id: 'capitalcannon', name: 'Market Crash', blurb: 'Capitalism, delivered ballistically.', match: (r) => el(r, 'gold') && (r.delivery === 'cannon' || r.delivery === 'meteor') },
  { id: 'armageddon', name: 'Armageddon Engine', blurb: 'Meteors that call more meteors.', match: (r) => r.delivery === 'meteor' && (has(r, 'split') || r.what === 'meteor') && r.when !== 'none' },
  { id: 'railgun', name: 'Railgun', blurb: 'A piercing beam that ramps to absurdity.', match: (r) => r.delivery === 'beam' && has(r, 'pierce') && has(r, 'accelerate') },
  { id: 'boomerang', name: 'Boomerang Bastion', blurb: 'Shots that never stop coming back.', match: (r) => (r.delivery === 'bolt' || r.delivery === 'cannon') && has(r, 'return') && has(r, 'pierce') },
  { id: 'prismlance', name: 'Prism Lance', blurb: 'Critical hits that fire more critical hits.', match: (r) => el(r, 'arcane') && r.when === 'crit' },
  { id: 'spectral', name: 'Spectral Engine', blurb: 'A Prism that splits every shot into a volley of changed ones.', match: (r) => r.delivery === 'prism' && has(r, 'split') && new Set(r.mods).size >= 2 },
  { id: 'halo', name: 'Halo of Blades', blurb: 'Orbiting shots that grind the horde to paste.', match: (r) => (r.delivery === 'bolt' || r.delivery === 'cannon') && has(r, 'orbit') && (has(r, 'multishot') || has(r, 'growing')) },
  { id: 'tesla', name: 'Tesla Cathedral', blurb: 'Arcs that chain into arcs that chain into arcs.', match: (r) => r.delivery === 'arc' && r.when === 'kill' && (r.what === 'chain' || r.what === 'recast') },
  { id: 'firestorm', name: 'Firestorm Obelisk', blurb: 'Pulses of fire that leave burning ground and explode on kill.', match: (r) => r.delivery === 'nova' && el(r, 'fire') && (has(r, 'lingering') || r.what === 'nova') },
  { id: 'steam', name: 'Steamworks', blurb: 'Fire and frost in one tower: scalding steam.', match: (r) => el(r, 'fire') && el(r, 'frost') },
  { id: 'railstorm', name: 'Gauss Tempest', blurb: 'Gravity and lightning in one tower: enemies are shot into the sky.', match: (r) => el(r, 'gravity') && el(r, 'lightning') },
];

export function evolutionOf(r: Recipe): Evolution | null {
  for (const e of EVOLUTIONS) if (e.match(r)) return e;
  return null;
}

// ---------------------------------------------------------------------------------------------
// Cataclysm abilities: player-cast spells charged by kills
// ---------------------------------------------------------------------------------------------
export interface Ability { id: 'meteorstorm' | 'singularity' | 'tempest' | 'zero'; name: string; icon: string; cost: number; radius: number; blurb: string; key: string }
export const ABILITIES: Ability[] = [
  { id: 'meteorstorm', name: 'Meteor Storm', icon: '☄', cost: 100, radius: 12, key: 'Z', blurb: 'Rain 12 meteors on the target area. Together they take 10 to 20% of a Warlord\'s health, and they break wards.' },
  { id: 'singularity', name: 'Collapse', icon: '◎', cost: 140, radius: 14, key: 'X', blurb: 'A huge black hole pulls everything in for 5s, then throws it.' },
  { id: 'tempest', name: 'Tempest', icon: 'ϟ', cost: 80, radius: 18, key: 'C', blurb: 'Lightning chains through up to 120 enemies.' },
  { id: 'zero', name: 'Freeze', icon: '❄', cost: 90, radius: 16, key: 'V', blurb: 'Freeze everything in the area solid. Warlords only take damage.' },
];

// ---------------------------------------------------------------------------------------------
// Meta progression (localStorage): unlock new components with Essence between runs
// ---------------------------------------------------------------------------------------------
export interface Meta {
  essence: number;
  unlocked: string[]; // part ids available at run start
  evolutions: string[];
  enemiesSeen: number[];
  bestWave: number;
  runs: number;
  wins: number;
  totalKills: number;
  achievements: string[];
  settings: { volume: number; music: number; /** all sound off, the two volumes stay as they are */ mute?: boolean; shake: boolean; numbers: boolean; quality: string; uiScale: number; /** arrows on the enemies' roads: while building, always, or off */ routes?: string; /** the hint about them has been shown */ routesTold?: boolean; /** the settings with Auto and Medium: before it, the quality choice was saved but did nothing */ gfx?: number };
  ascension: number; // highest Ascension unlocked
  asc: number; // selected for the next run
  daily: Record<string, number>; // best wave per daily seed
  /** goals, unseals, Masters, Pacts, Keepsakes, Chronicle (see game/meta.ts; filled lazily by prog()) */
  prog?: import('./meta').MetaProg;
}

export type PartCat = 'delivery' | 'element' | 'mod' | 'when' | 'what';
export const partKey = (cat: PartCat, id: string) => `${cat}:${id}`;
export const STARTER_PARTS = [
  'delivery:bolt', 'delivery:cannon', 'delivery:arc', 'delivery:harpoon', 'delivery:prism',
  'element:fire', 'element:frost', 'element:lightning',
  'mod:split', 'mod:multishot', 'mod:pierce', 'mod:rapid', 'mod:chain', 'mod:explosive',
  'when:none', 'when:kill', 'when:hit', 'what:nova', 'what:recast', 'what:chain',
];

/** ?fresh=1 plays a first visit in memory only: the real save is neither read nor written */
const mem = new Map<string, string>();
export const store = {
  get: (k: string): string | null => (flags.fresh ? mem.get(k) ?? null : typeof localStorage !== 'undefined' ? localStorage.getItem(k) : null),
  set: (k: string, v: string) => { if (flags.fresh) mem.set(k, v); else localStorage.setItem(k, v); },
  drop: (k: string) => { if (flags.fresh) mem.delete(k); else localStorage.removeItem(k); },
};
const META_KEY = 'cataclysm-foundry-meta-v1';

/** a save's fields, without those that hold nothing: they must not replace what a new player starts with */
export const filled = <T extends object>(o: T | null | undefined): Partial<T> => Object.fromEntries(Object.entries(o ?? {}).filter(([, v]) => v !== null && v !== undefined)) as Partial<T>;
export function loadMeta(): Meta {
  const base: Meta = { essence: 0, unlocked: [...STARTER_PARTS], evolutions: [], enemiesSeen: [], bestWave: 0, runs: 0, wins: 0, totalKills: 0, achievements: [], settings: { volume: 0.6, music: 0.6, shake: true, numbers: true, quality: 'auto', uiScale: 1, gfx: 2 }, ascension: 0, asc: 0, daily: {} };
  try {
    const raw = store.get(META_KEY);
    if (!raw) return base;
    const m = JSON.parse(raw);
    // starter parts added since the save join it
    return { ...base, ...filled(m), unlocked: [...new Set([...STARTER_PARTS, ...(m.unlocked ?? [])])], settings: { ...base.settings, ...(m.settings || {}), ...(m.settings?.gfx === 2 ? {} : { quality: 'auto', gfx: 2 }) } };
  } catch { return base; }
}

export function saveMeta(m: Meta) {
  try { store.set(META_KEY, JSON.stringify(m)); } catch { /* private mode */ }
}

/** cost in essence to unlock a part permanently */
export function metaCost(id: string): number {
  const p = partInfo(id);
  return p ? [20, 45, 90, 160][p.rarity] : 999;
}

type PartLike = { name: string; icon: string; rarity: number; blurb: string; cost: number };
const TABLES: Record<PartCat, Record<string, PartLike>> = {
  delivery: DELIVERIES, element: ELEMENTS, mod: MODS, when: TRIGGER_WHEN, what: TRIGGER_WHAT,
};
export const CAT_LABEL: Record<PartCat, string> = { delivery: 'Weapon', element: 'Element', mod: 'Modifier', when: 'Trigger', what: 'Bonus effect' };

export function partInfo(key: string): PartLike | undefined {
  const [cat, id] = key.split(':') as [PartCat, string];
  return TABLES[cat]?.[id];
}

export function partCategory(key: string): PartCat {
  return key.split(':')[0] as PartCat;
}

export const ALL_PART_IDS: string[] = [
  ...ALL_DELIVERIES.map((x) => partKey('delivery', x)), ...ALL_ELEMENTS.map((x) => partKey('element', x)),
  ...ALL_MODS.map((x) => partKey('mod', x)), ...ALL_WHEN.map((x) => partKey('when', x)), ...ALL_WHAT.map((x) => partKey('what', x)),
];

// ---------------------------------------------------------------------------------------------
// Drafts
// ---------------------------------------------------------------------------------------------
/**
 * What each wave pays when it is cleared: one choice at most, so a run is about twenty picks and not forty. The only
 * place offer timing lives. Waves missing here offer nothing.
 */
export type Spoil = 'relic' | 'rune' | 'keystone' | 'road';
export const SPOILS: Readonly<Record<number, Spoil>> = {
  1: 'rune', 2: 'relic', 3: 'rune', 4: 'rune', 5: 'keystone', 6: 'relic', 7: 'road',
  8: 'keystone', 9: 'rune', 10: 'relic', 11: 'keystone', 12: 'rune', 13: 'relic', 14: 'road',
  15: 'keystone', 16: 'rune', 17: 'relic', 18: 'keystone', 20: 'relic',
};
/** beyond the last act the same three take turns */
export const spoilOf = (wave: number): Spoil | undefined => (wave <= 21 ? SPOILS[wave] : (['rune', 'relic', 'keystone'] as const)[wave % 3]);
/** waves in which one champion carries a Keystone, and the offers that may hold a Law, the kind that rules the whole run */
export const CHAMPION_KEYSTONE: readonly number[] = [13, 20];
export const LAW_WAVES: readonly number[] = [8, 15];

export type DraftCard =
  | { kind: 'part'; id: string; /** a modifier that comes with it (CARDS.second) */ also?: string }
  | { kind: 'relic'; id: string }
  | { kind: 'gold'; amount: number }
  | { kind: 'integrity'; amount: number }
  | { kind: 'ability'; amount: number }
  | { kind: 'event'; id: string }
  | { kind: 'road'; id: string };

/** Branching roads chosen at each act boundary: a standing risk/reward oath for the whole next act */
export const ROADS: Record<string, { name: string; icon: string; blurb: string; color: string }> = {
  ember: { name: 'Road of Embers', icon: '🔥', blurb: 'All act: enemies march 20% faster, but every kill pays 40% more gold.', color: '#ff7a3a' },
  bones: { name: 'The Ossuary Road', icon: '☠', blurb: 'All act: 3 champions join every wave. Each can drop a Keystone.', color: '#e8dcc0' },
  forge: { name: 'The Forgefire Road', icon: '⚒', blurb: 'Costs 15 lives now. All act: tower level-ups cost 35% less.', color: '#ffb04a' },
  hollow: { name: 'The Hollow Road', icon: '✧', blurb: 'Take 2 relics now. All act: no reward cards after waves (a little gold instead).', color: '#9fb8ff' },
  blood: { name: 'The Blood Road', icon: '🩸', blurb: 'All act: enemies have 25% more health, but kills give twice the mana.', color: '#ff3a4a' },
};

export function rollRoads(seed: number, wave: number, n = 3): DraftCard[] {
  const rnd = mulberry32(seed * 13 + wave * 977);
  const ids = Object.keys(ROADS);
  for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
  return ids.slice(0, n).map((id) => ({ kind: 'road' as const, id }));
}

/** Crossroads events: risk/reward bargains that sometimes appear among the spoils */
export const EVENTS: Record<string, { name: string; icon: string; blurb: string; color: string }> = {
  altar: { name: 'Blood Altar', icon: '🩸', blurb: 'Costs 20 lives. Take a random Epic or Legendary relic.', color: '#ff3a4a' },
  bounty: { name: 'Elite Bounty', icon: '☠', blurb: 'Next wave brings 6 extra champions with rare traits. Each can drop a Keystone.', color: '#ffcf5a' },
  tithe: { name: 'Forge Tithe', icon: '⚒', blurb: 'Pay half your gold. Every tower gains +1 level.', color: '#ff9a4a' },
  pact: { name: 'Pact of the Horde', icon: '⛧', blurb: 'Next wave: Greed +3 for free (more enemies, +150% gold). Gain 100 mana.', color: '#c46bff' },
};

/** on trial in balance runs only (tools/balance/bot.mts SECOND=1): every rune card brings a second rune */
export const CARDS = { second: false };
/** gives every rune card its second rune: a modifier nobody holds or offers yet that does something on a weapon you own */
export function addSeconds(cards: DraftCard[], seed: number, wave: number, rerolls: number, hidden: Set<string>, owned: Set<string>) {
  const rnd = mulberry32(seed * 11 + wave * 197 + rerolls * 23), guns = ALL_DELIVERIES.filter((d) => owned.has(partKey('delivery', d))), used = new Set(cards.map((c) => (c.kind === 'part' ? c.id : '')));
  for (const c of cards) {
    if (c.kind !== 'part') continue;
    const pool = ALL_MODS.filter((m) => { const k = partKey('mod', m); return !hidden.has(k) && !used.has(k) && guns.some((d) => !INERT[m]?.[d]); }), weight = (m: ModId) => [10, 6, 3, 1][MODS[m].rarity] * (1 + wave * 0.04 * MODS[m].rarity);
    let roll = rnd() * pool.reduce((s, m) => s + weight(m), 0);
    const m = pool.find((x) => (roll -= weight(x)) <= 0) ?? pool[pool.length - 1];
    if (m) { c.also = partKey('mod', m); used.add(c.also); }
  }
}

export function rollDraft(seed: number, wave: number, unlocked: Set<string>, relics: string[], rerolls: number, extra = 0, only?: Spoil): DraftCard[] {
  const rnd = mulberry32(seed * 7 + wave * 131 + rerolls * 17);
  const lockedParts = ALL_PART_IDS.filter((id) => !unlocked.has(id));
  const relicPool = RELICS.filter((r) => !relics.includes(r.id) || r.id === 'heartstone' || r.id === 'whetstone' || r.id === 'leyline' || r.id === 'clockwork');
  const cards: DraftCard[] = [];
  const n = 3 + extra;
  const weightRarity = (r: number) => [10, 6, 3, 1][r] * (1 + wave * 0.04 * r);
  const pickWeighted = <T,>(items: T[], w: (t: T) => number): T | undefined => {
    const total = items.reduce((s, x) => s + w(x), 0);
    let roll = rnd() * total;
    for (const x of items) { roll -= w(x); if (roll <= 0) return x; }
    return items[items.length - 1];
  };
  const used = new Set<string>();
  for (let k = 0; k < n * 4 && cards.length < n; k++) {
    const r = rnd();
    if (r < (only === 'relic' ? 0 : only === 'rune' ? 0.85 : 0.5) && lockedParts.length) {
      const id = pickWeighted(lockedParts.filter((p) => !used.has(p)), (p) => weightRarity(partInfo(p)?.rarity ?? 0));
      if (id) { used.add(id); cards.push({ kind: 'part', id }); }
    } else if (r < 0.85 && relicPool.length) {
      const rel = pickWeighted(relicPool.filter((x) => !used.has(x.id)), (x) => weightRarity(x.rarity));
      if (rel) { used.add(rel.id); cards.push({ kind: 'relic', id: rel.id }); }
    } else if (r < 0.92 && !used.has('gold')) { used.add('gold'); cards.push({ kind: 'gold', amount: 120 + wave * 45 }); }
    else if (r < 0.96 && !used.has('int')) { used.add('int'); cards.push({ kind: 'integrity', amount: 25 }); }
    else if (!used.has('ab')) { used.add('ab'); cards.push({ kind: 'ability', amount: 100 }); }
    if (cards.length < n && wave >= 2 && !used.has('event') && rnd() < 0.18) {
      const ids = Object.keys(EVENTS);
      const id = ids[Math.floor(rnd() * ids.length)];
      used.add('event'); cards.push({ kind: 'event', id });
    }
  }
  return shuffle(rnd, cards);
}

export function randomRecipe(rnd: () => number, unlocked: Set<string>, slots: number): Recipe {
  const pick = <T extends string>(cat: PartCat, arr: readonly T[]) => { const a = arr.filter((x) => unlocked.has(partKey(cat, x))); return a[Math.floor(rnd() * a.length)] ?? arr[0]; };
  const mods: ModId[] = [];
  const n = 1 + Math.floor(rnd() * slots);
  for (let i = 0; i < n; i++) mods.push(pick('mod', ALL_MODS));
  const when = pick('when', ALL_WHEN);
  return { delivery: pick('delivery', ALL_DELIVERIES), element: pick('element', ALL_ELEMENTS), mods, when, what: pick('what', ALL_WHAT) };
}

// ---------------------------------------------------------------------------------------------
// Ascension: cumulative difficulty tiers unlocked by winning (Slay-the-Spire / BTD6 CHIMPS style)
export const ASCENSIONS: { name: string; blurb: string }[] = [
  { name: 'Thickened Blood', blurb: 'Enemies have +30% health.' },
  { name: 'Swollen Ranks', blurb: 'Waves are 15% larger.' },
  { name: 'Empty Coffers', blurb: 'Start with 20% less gold.' },
  { name: 'Brittle Heart', blurb: 'Enemies that get through cost 50% more lives.' },
  { name: 'Quickened Horde', blurb: 'Enemies move 10% faster.' },
  { name: 'Learning Horde', blurb: 'The horde learns your elements twice as fast.' },
  { name: 'Meagre Rewards', blurb: 'Only 2 reward cards after each wave.' },
  { name: 'Warlord’s Wrath', blurb: 'Enemies have a further +60% health.' },
  { name: 'No Interest', blurb: 'The treasury pays no interest.' },
  { name: 'The Cataclysm', blurb: 'Waves are a further 40% larger, enemies 10% faster and +60% health.' },
];
export const MAX_ASCENSION = ASCENSIONS.length;
export function ascensionDiff(a: number) {
  return {
    hp: (a >= 1 ? 1.3 : 1) * (a >= 8 ? 1.6 : 1) * (a >= 10 ? 1.6 : 1),
    count: (a >= 2 ? 1.15 : 1) * (a >= 10 ? 1.4 : 1),
    startGold: a >= 3 ? 0.8 : 1,
    leak: a >= 4 ? 1.5 : 1,
    speed: (a >= 5 ? 1.1 : 1) * (a >= 10 ? 1.1 : 1),
    adapt: a >= 6 ? 2 : 1,
    draftCards: a >= 7 ? -1 : 0,
    interest: a < 9,
    essence: 1 + 0.2 * a,
  };
}
/** the same seed for everyone on a given (UTC) day */
export function dailySeed(d = new Date()) {
  const key = d.toISOString().slice(0, 10);
  let h = 2166136261;
  for (const c of key) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return { key, seed: (h >>> 0) % 1_000_000 + 2 };
}
