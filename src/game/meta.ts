// The meta layer: what a lost run leaves behind. Design notes in docs/research/meta-progression.md.
//
// Nothing here is a permanent stat boost. A finished run (win or lose) can:
//   * complete Foundry Goals, which unseal new runes and Keystones into the pool, Foundry Masters and the Pact board;
//   * reveal the next page of the Foundry Chronicle;
//   * earn Essence, spent on starting runes and Keepsakes (one equipped per run: a rule, not a number).
// Before a run the player picks a Master (an alternate start with its own rule and ban), Keepsakes and
// any number of Pacts of Ruin (heat: harder runs for more Essence and goals that need heat).
import type { Meta } from './run';
import { RELIC_BY_ID, ALL_PART_IDS, partInfo, EVOLUTIONS } from './run';
import { KEYSTONE_STARTER, CORE_BY_ID, CORES } from '../sim/cores';
import type { Recipe } from '../sim/components';

// ------------------------------------------------------------------------------------------------ state
export interface MetaProg {
  v: 1;
  master: string; // chosen for the next run
  masters: string[]; // unlocked
  keepsakes: string[]; // bought
  equipped: string[]; // keepsakes chosen for the next run
  pacts: string[]; // chosen for the next run
  parts: string[]; // sealed runes unsealed into the draft pool
  keystones: string[]; // Keystones unsealed into the pool (beyond the starter set)
  goals: string[]; // completed goal ids
  lore: number; // Chronicle pages revealed
  seenKeystones: string[];
  takenKeystones: number;
  lawsSworn: number;
  mastersPlayed: string[];
  best: { wave: number; shatters: number; gold: number; heatWave: number; kills: number; refractions: number };
  /** Bestiary: lifetime kills per enemy type (ENEMY_TYPES index), kinds inspected, homelands visited (src/game/lore.ts) */
  bestiary: number[];
  inspected: number[];
  homelands: string[];
  /** drew a Refraction route by hand once: the first-use hint is done */
  taughtRoutes: boolean;
}

export function prog(m: Meta): MetaProg {
  const base: MetaProg = {
    v: 1, master: 'engineer', masters: ['engineer'], keepsakes: [], equipped: [], pacts: [], parts: [], keystones: [], goals: [], lore: 0,
    seenKeystones: [], takenKeystones: 0, lawsSworn: 0, mastersPlayed: [], best: { wave: 0, shatters: 0, gold: 0, heatWave: 0, kills: 0, refractions: 0 },
    bestiary: [], inspected: [], homelands: [], taughtRoutes: false,
  };
  const mm = m as Meta & { prog?: MetaProg };
  if (mm.prog && READY.has(mm.prog)) return mm.prog;
  mm.prog = mm.prog ? { ...base, ...mm.prog, best: { ...base.best, ...(mm.prog.best ?? {}) } } : base; // fill fields added since the save
  READY.add(mm.prog);
  return mm.prog;
}
const READY = new WeakSet<MetaProg>();

// ------------------------------------------------------------------------------------------------ sealed pool
/** runes that do not appear in drafts (or the Foundry shop) until a Goal unseals them */
export const SEALED_PARTS = ['delivery:summon', 'delivery:meteor', 'element:gold', 'mod:duplicate', 'mod:vortex', 'mod:resonator', 'when:shatter', 'what:singularity'];

export function partKnown(m: Meta, key: string) {
  return !SEALED_PARTS.includes(key) || prog(m).parts.includes(key) || m.unlocked.includes(key);
}
export function keystonePool(m: Meta): string[] {
  return [...KEYSTONE_STARTER, ...prog(m).keystones.filter((k) => !KEYSTONE_STARTER.includes(k))];
}

// ------------------------------------------------------------------------------------------------ masters
export interface Master {
  id: string; name: string; ico: string; color: string; title: string;
  rule: string; // what is different
  parts?: string[]; bans?: string[]; relics?: string[];
  blueprints?: Recipe[];
  gold?: number; maxLives?: number; slots?: number;
}
const bp = (delivery: Recipe['delivery'], element: Recipe['element'], mods: Recipe['mods'] = [], when: Recipe['when'] = 'none', what: Recipe['what'] = 'nova'): Recipe => ({ delivery, element, mods, when, what });

export const MASTERS: Master[] = [
  { id: 'engineer', name: 'The Engineer', ico: 'forge', color: '#e8dcc0', title: 'Last keeper of the Foundry',
    rule: 'The standard kit: three guns and a Prism Lens, fire, frost and lightning, six balanced blueprints. No quirks.' },
  { id: 'pyre', name: 'The Pyrewright', ico: 'e-fire', color: '#ff7a2a', title: 'She who keeps the kilns lit',
    rule: 'Starts with Eternal Pyre (burning deaths ignite 5m), Pulse Obelisk, Residue and Detonator. Frost is forbidden.',
    parts: ['element:fire', 'delivery:nova', 'mod:lingering', 'mod:explosive'], bans: ['element:frost'], relics: ['pyre'],
    blueprints: [bp('cannon', 'fire', ['split']), bp('nova', 'fire', ['lingering']), bp('bolt', 'fire', ['explosive']), bp('arc', 'fire', ['chain']), bp('bolt', 'fire', ['rapid', 'pierce']), bp('cannon', 'fire', ['explosive'])] },
  { id: 'rime', name: 'The Rimewarden', ico: 'e-frost', color: '#bfefff', title: 'Who learned patience in the ice',
    rule: 'Starts with Shatterglass Heart (frozen deaths burst into shards), Pulse Obelisk and Brittle Hex. Fire is forbidden.',
    parts: ['element:frost', 'delivery:nova', 'mod:shatter'], bans: ['element:fire'], relics: ['shatterglass'],
    blueprints: [bp('arc', 'frost', ['chain']), bp('nova', 'frost', ['shatter']), bp('cannon', 'frost', ['explosive']), bp('bolt', 'frost', ['pierce', 'rapid']), bp('arc', 'lightning', ['multishot'], 'hit', 'chain'), bp('cannon', 'frost', ['split'])] },
  { id: 'usurer', name: 'The Usurer', ico: 'e-gold', color: '#ffd23f', title: 'Who bought the Foundry’s debts',
    rule: 'Starts with 300 extra gold, the Midas Ingot and Midas Gauntlet (+60% kill gold). The Heart has 30 less integrity.',
    parts: ['element:gold'], relics: ['midas'], gold: 300, maxLives: -30,
    blueprints: [bp('cannon', 'gold', ['split']), bp('bolt', 'gold', ['rapid']), bp('bolt', 'lightning', ['chain']), bp('cannon', 'fire', ['split']), bp('arc', 'frost', [], 'kill', 'nova'), bp('arc', 'lightning', ['multishot'], 'hit', 'chain')] },
  { id: 'voidwright', name: 'The Voidwright', ico: 'e-gravity', color: '#8a5cff', title: 'Who listens at the chasm',
    rule: 'Starts with Void Lodestone, Focus Lens, Event Horizon and Singularity, plus the Event Horizon Lens relic. Lightning is forbidden.',
    parts: ['element:gravity', 'delivery:beam', 'mod:vortex', 'what:singularity'], bans: ['element:lightning'], relics: ['horizon'],
    blueprints: [bp('bolt', 'gravity', ['vortex']), bp('beam', 'gravity', ['pierce']), bp('cannon', 'gravity', ['explosive']), bp('cannon', 'fire', ['split']), bp('arc', 'frost', [], 'kill', 'singularity'), bp('bolt', 'fire', ['rapid', 'pierce'])] },
  { id: 'lenswright', name: 'The Lenswright', ico: 'd-prism', color: '#8fe3ff', title: 'Who built one gun and forty windows',
    rule: 'Starts with two Prism blueprints, Focus Lens, Seeker and Blight Ichor. The Pulse Obelisk is forbidden.',
    parts: ['delivery:prism', 'delivery:beam', 'mod:homing', 'element:poison'], bans: ['delivery:nova'],
    blueprints: [bp('bolt', 'fire', ['rapid']), bp('prism', 'frost', ['split']), bp('prism', 'poison', ['homing', 'pierce']), bp('cannon', 'fire', ['explosive']), bp('beam', 'lightning', []), bp('arc', 'lightning', ['chain'])] },
  { id: 'tinker', name: 'The Tinkerer', ico: 'reforge', color: '#ffb04a', title: 'Who never finished a single tower',
    rule: 'Every tower has one more modifier slot. Only the Gatling and Tesla Coil can ever be forged.',
    bans: ['delivery:cannon', 'delivery:beam', 'delivery:nova', 'delivery:mine', 'delivery:summon', 'delivery:meteor', 'delivery:prism'], slots: 1,
    blueprints: [bp('bolt', 'lightning', ['chain', 'rapid', 'pierce']), bp('arc', 'frost', ['multishot', 'chain']), bp('bolt', 'fire', ['split', 'explosive', 'rapid']), bp('arc', 'lightning', ['multishot', 'chain'], 'hit', 'chain'), bp('bolt', 'frost', ['pierce', 'rapid', 'multishot']), bp('arc', 'fire', ['chain', 'explosive'])] },
];
export const MASTER_BY_ID: Record<string, Master> = Object.fromEntries(MASTERS.map((m) => [m.id, m]));

// ------------------------------------------------------------------------------------------------ pacts (heat)
export interface Pact { id: string; name: string; ico: string; heat: number; blurb: string }
export const PACTS: Pact[] = [
  { id: 'hide', name: 'Iron Hides', ico: 'shield', heat: 1, blurb: 'Enemies have 20% more health.' },
  { id: 'march', name: 'Forced March', ico: 'speed', heat: 1, blurb: 'Enemies move 10% faster.' },
  { id: 'brittle', name: 'Cracked Heart', ico: 'heart', heat: 1, blurb: 'The Heart starts with 25 less integrity.' },
  { id: 'cold', name: 'Cold Furnace', ico: 'smelter', heat: 1, blurb: 'Smelters cannot be built.' },
  { id: 'fate', name: 'Fixed Fate', ico: 'reroll', heat: 1, blurb: 'Drafts cannot be rerolled.' },
  { id: 'lean', name: 'Lean Spoils', ico: 'treasure', heat: 2, blurb: 'Drafts offer one fewer card.' },
  { id: 'tithe', name: 'Champion’s Tithe', ico: 'skull', heat: 2, blurb: 'Two extra champions march every wave (more Keystone rolls, too).' },
  { id: 'dim', name: 'Dim Keystones', ico: 'lock', heat: 2, blurb: 'Keystone finds offer two choices instead of three.' },
];
export const PACT_BY_ID: Record<string, Pact> = Object.fromEntries(PACTS.map((p) => [p.id, p]));
export const heatOf = (pacts: string[]) => pacts.reduce((a, id) => a + (PACT_BY_ID[id]?.heat ?? 0), 0);
/** Essence bonus per point of heat */
export const HEAT_ESSENCE = 0.15;

export function pactEffects(pacts: string[], keepsakes: string[] = []) {
  const on = (id: string) => pacts.includes(id);
  return {
    hp: on('hide') ? 1.2 : 1,
    speed: on('march') ? 1.1 : 1,
    maxLives: on('brittle') ? -25 : 0,
    noSmelter: on('cold'),
    noReroll: on('fate'),
    draftCards: on('lean') ? -1 : 0,
    bounty: on('tithe') ? 2 : 0,
    keystoneChoices: (on('dim') ? 2 : 3) + (keepsakes.includes('crucible') ? 1 : 0),
    flatReroll: keepsakes.includes('die'),
    scrapMul: keepsakes.includes('scale') ? 2 : 1,
    roads: keepsakes.includes('map') ? 4 : 3,
  };
}

// ------------------------------------------------------------------------------------------------ keepsakes (Essence sink)
export interface Keepsake { id: string; name: string; ico: string; cost: number; blurb: string; goal?: string }
export const KEEPSAKES: Keepsake[] = [
  { id: 'locket', name: 'Ember Locket', ico: 'core', cost: 80, blurb: 'Begin every run with a Keystone choice in hand.' },
  { id: 'die', name: 'Loaded Die', ico: 'dice', cost: 60, blurb: 'Draft rerolls always cost 25 gold, however many you take.' },
  { id: 'scale', name: 'Merchant’s Scale', ico: 'treasure', cost: 50, blurb: 'Scrapping a draft pays double gold.' },
  { id: 'map', name: 'Surveyor’s Map', ico: 'road-hollow', cost: 90, blurb: 'At each act’s end, four roads to choose from instead of three.' },
  { id: 'notes', name: 'Founder’s Notes', ico: 'codex', cost: 110, blurb: 'Start every run with one random rune you do not own yet.' },
  { id: 'crucible', name: 'Keystone Crucible', ico: 'graft', cost: 140, blurb: 'Keystone finds offer one more choice.', goal: 'masters3' },
];
export const KEEPSAKE_BY_ID: Record<string, Keepsake> = Object.fromEntries(KEEPSAKES.map((k) => [k.id, k]));
export const keepsakeSlots = (m: Meta) => (prog(m).goals.includes('heat3') ? 2 : 1);

// ------------------------------------------------------------------------------------------------ goals
export type Reward = { kind: 'part' | 'keystone' | 'master' | 'pacts' | 'slot' | 'keepsake'; id: string };
export interface Goal { id: string; name: string; desc: string; rewards: Reward[]; progress: (m: Meta, p: MetaProg) => [number, number] }
export const GOALS: Goal[] = [
  { id: 'reach4', name: 'Hold the Line', desc: 'Reach wave 4.', rewards: [{ kind: 'master', id: 'pyre' }], progress: (m) => [m.bestWave, 4] },
  { id: 'evo2', name: 'Spark of Madness', desc: 'Discover 2 Evolutions.', rewards: [{ kind: 'part', id: 'mod:resonator' }, { kind: 'keystone', id: 'homeward' }], progress: (m) => [m.evolutions.length, 2] },
  { id: 'reach8', name: 'Warlord’s Bane', desc: 'Reach wave 8: survive the first Warlord.', rewards: [{ kind: 'pacts', id: 'pacts' }, { kind: 'part', id: 'delivery:meteor' }, { kind: 'keystone', id: 'siegelaw' }], progress: (m) => [m.bestWave, 8] },
  { id: 'keystone4', name: 'Keystone Collector', desc: 'Take 4 Keystones (across runs).', rewards: [{ kind: 'keystone', id: 'horizon' }, { kind: 'keystone', id: 'gambler' }], progress: (_m, p) => [p.takenKeystones, 4] },
  { id: 'law1', name: 'Oathbound', desc: 'Swear a Keystone Law.', rewards: [{ kind: 'keystone', id: 'regress' }, { kind: 'keystone', id: 'purist' }], progress: (_m, p) => [p.lawsSworn, 1] },
  { id: 'shatter', name: 'Brittle Season', desc: 'Shatter 250 frozen foes in one run.', rewards: [{ kind: 'part', id: 'when:shatter' }, { kind: 'master', id: 'rime' }], progress: (_m, p) => [p.best.shatters, 250] },
  { id: 'hoard', name: 'The Hoard', desc: 'Earn 6,000 gold in one run.', rewards: [{ kind: 'part', id: 'element:gold' }, { kind: 'keystone', id: 'usury' }, { kind: 'master', id: 'usurer' }], progress: (_m, p) => [p.best.gold, 6000] },
  { id: 'bentlight', name: 'Bent Light', desc: 'Bend 2,000 shots through Prisms in one run.', rewards: [{ kind: 'master', id: 'lenswright' }, { kind: 'keystone', id: 'lenslaw' }], progress: (_m, p) => [p.best.refractions ?? 0, 2000] },
  { id: 'graves', name: 'Gravedigger', desc: 'Slay 20,000 foes (across runs).', rewards: [{ kind: 'part', id: 'delivery:summon' }, { kind: 'keystone', id: 'broodlaw' }], progress: (m) => [m.totalKills, 20000] },
  { id: 'reach12', name: 'Into the Wastes', desc: 'Reach wave 12.', rewards: [{ kind: 'part', id: 'mod:vortex' }, { kind: 'part', id: 'what:singularity' }, { kind: 'master', id: 'voidwright' }], progress: (m) => [m.bestWave, 12] },
  { id: 'evo5', name: 'Mad Engineer', desc: 'Discover 5 Evolutions.', rewards: [{ kind: 'part', id: 'mod:duplicate' }, { kind: 'keystone', id: 'stormlaw' }], progress: (m) => [m.evolutions.length, 5] },
  { id: 'masters3', name: 'Many Hands', desc: 'Play runs as 3 different Masters.', rewards: [{ kind: 'keepsake', id: 'crucible' }], progress: (_m, p) => [p.mastersPlayed.length, 3] },
  { id: 'reach15', name: 'Rift Walker', desc: 'Reach wave 15.', rewards: [{ kind: 'master', id: 'tinker' }], progress: (m) => [m.bestWave, 15] },
  { id: 'heat3', name: 'Glutton for Ruin', desc: 'Reach wave 8 under 3 or more Heat.', rewards: [{ kind: 'slot', id: 'keepsake' }], progress: (_m, p) => [p.best.heatWave, 8] },
  { id: 'victory', name: 'Cataclysm Averted', desc: 'Win a run.', rewards: [{ kind: 'slot', id: 'ascension' }], progress: (m) => [m.wins, 1] },
];
export const GOAL_BY_ID: Record<string, Goal> = Object.fromEntries(GOALS.map((g) => [g.id, g]));

export function rewardText(r: Reward): string {
  switch (r.kind) {
    case 'part': return `${partInfo(r.id)?.name ?? r.id} rune joins the draft pool`;
    case 'keystone': return `${CORE_BY_ID[r.id]?.name ?? r.id} Keystone joins the pool`;
    case 'master': return `Master: ${MASTER_BY_ID[r.id]?.name ?? r.id}`;
    case 'pacts': return 'The Pact board (choose Heat for more Essence)';
    case 'keepsake': return `Keepsake for sale: ${KEEPSAKE_BY_ID[r.id]?.name ?? r.id}`;
    case 'slot': return r.id === 'keepsake' ? 'A second Keepsake slot' : 'Ascension tiers (win again to climb)';
  }
}
export const pactsOpen = (m: Meta) => prog(m).goals.includes('reach8');

// ------------------------------------------------------------------------------------------------ the Chronicle
export const LORE: { title: string; text: string }[] = [
  { title: 'I · The Last Shift', text: 'The bell rang for the end of the shift and nobody came to relieve you. From the gate tower you could see why: three roads, black with marching things.' },
  { title: 'II · What the Heart Is', text: 'The Foundry Heart was never a furnace. The first engineers found it already beating under the hill and built the kilns around it to hide the sound.' },
  { title: 'III · Runes', text: 'Every rune you set in a tower was cut from the Heart’s own crust. The horde can smell them. That is why it comes to you and not the villages.' },
  { title: 'IV · The Warlords', text: 'The Warlords were engineers once. Their towers fell, their Hearts went cold, and the horde wore what was left of them like armour.' },
  { title: 'V · Keystones', text: 'A Keystone is not loot. It is a vow pressed into stone by a champion as it dies: the shape its master’s Foundry took before the end.' },
  { title: 'VI · The Golem', text: 'The Foundry Golem was poured from the slag of the first fall. It does not remember it. You do, now, every time it reforms at the gate.' },
  { title: 'VII · The Wastes', text: 'Past the Barrows the snow is grey with ash. Frozen in it are the roads of other Foundries, all of them leading here.' },
  { title: 'VIII · Repetition', text: 'You have held this gate before. The scorch marks on the parapet are in your handwriting. The Heart rewinds the day each time it falls, and keeps what you learned.' },
  { title: 'IX · The Rift', text: 'The Infernal Rift is not a place the horde comes from. It is where the Heart sends everything it cannot use.' },
  { title: 'X · The Masters', text: 'The others who held this gate left their tools in the kilns: a Pyrewright’s tongs, a Rimewarden’s glass, an Usurer’s ledger. The Heart lets you pick them up.' },
  { title: 'XI · Heat', text: 'Every Pact you strike makes the horde stronger and the Heart brighter. It is feeding on the struggle. You suspect it always was.' },
  { title: 'XII · The Twin Warlords', text: 'At the end of the road wait two Warlords wearing the same face. One of them is the engineer who held the gate before you.' },
  { title: 'XIII · Averted', text: 'When the last Warlord falls the Heart goes quiet for the first time in a thousand shifts. Then, very softly, it begins to beat again.' },
];

// ------------------------------------------------------------------------------------------------ bestiary
/** fold a run's kills per enemy type into the lifetime Bestiary (Codex ranks in src/game/lore.ts) */
export function recordBestiary(m: Meta, killsByType: ArrayLike<number>) {
  const b = prog(m).bestiary;
  for (let t = 0; t < killsByType.length; t++) b[t] = (b[t] ?? 0) + killsByType[t];
}
/** the inspector opened a unit of this type / its homeland page; returns true the first time */
export function noteInspected(m: Meta, type: number): boolean {
  const p = prog(m);
  if (p.inspected.includes(type)) return false;
  p.inspected.push(type);
  return true;
}
export function noteHomeland(m: Meta, id: string): boolean {
  const p = prog(m);
  if (p.homelands.includes(id)) return false;
  p.homelands.push(id);
  return true;
}

// ------------------------------------------------------------------------------------------------ run summary
export interface RunSummary { wave: number; win: boolean; shatters: number; gold: number; kills: number; heat: number; master: string; keystones: number; laws: number; refractions?: number }
export interface Recap {
  essence: number;
  heat: number;
  unlocked: { goal: string; rewards: string[] }[];
  lore: { title: string; text: string } | null;
  next: { name: string; desc: string; cur: number; max: number; rewards: string[] }[];
}

function grant(m: Meta, p: MetaProg, r: Reward) {
  if (r.kind === 'part' && !p.parts.includes(r.id)) p.parts.push(r.id);
  if (r.kind === 'keystone' && !p.keystones.includes(r.id)) p.keystones.push(r.id);
  if (r.kind === 'master' && !p.masters.includes(r.id)) p.masters.push(r.id);
  void m;
}

/** fold a finished run into the meta layer: goals, unseals, lore. Returns the defeat/victory screen recap. */
export function recordRun(m: Meta, s: RunSummary, essence: number): Recap {
  const p = prog(m);
  p.best.wave = Math.max(p.best.wave, s.wave);
  p.best.shatters = Math.max(p.best.shatters, s.shatters);
  p.best.gold = Math.max(p.best.gold, s.gold);
  p.best.kills = Math.max(p.best.kills, s.kills);
  p.best.refractions = Math.max(p.best.refractions ?? 0, s.refractions ?? 0);
  if (s.heat >= 3) p.best.heatWave = Math.max(p.best.heatWave, s.wave);
  if (!p.mastersPlayed.includes(s.master)) p.mastersPlayed.push(s.master);
  p.takenKeystones += s.keystones;
  p.lawsSworn += s.laws;
  const unlocked: Recap['unlocked'] = [];
  for (const g of GOALS) {
    if (p.goals.includes(g.id)) continue;
    const [cur, max] = g.progress(m, p);
    if (cur < max) continue;
    p.goals.push(g.id);
    for (const r of g.rewards) grant(m, p, r);
    unlocked.push({ goal: g.name, rewards: g.rewards.map(rewardText) });
  }
  // one Chronicle page per finished run; the last page only after a victory
  let lore: Recap['lore'] = null;
  const cap = s.win ? LORE.length : LORE.length - 1;
  if (p.lore < cap) { lore = LORE[p.lore]; p.lore++; }
  return { essence, heat: s.heat, unlocked, lore, next: nextGoals(m, 3) };
}

/** the closest unfinished goals, by fraction done */
export function nextGoals(m: Meta, n: number): Recap['next'] {
  const p = prog(m);
  return GOALS.filter((g) => !p.goals.includes(g.id))
    .map((g) => { const [cur, max] = g.progress(m, p); return { name: g.name, desc: g.desc, cur: Math.min(cur, max), max, rewards: g.rewards.map(rewardText), f: Math.min(1, cur / max) }; })
    .sort((a, b) => b.f - a.f).slice(0, n).map(({ f: _f, ...rest }) => rest);
}

// ------------------------------------------------------------------------------------------------ Foundry actions
export function chooseMaster(m: Meta, id: string) { const p = prog(m); if (p.masters.includes(id)) p.master = id; }
export function togglePact(m: Meta, id: string) {
  const p = prog(m);
  if (!pactsOpen(m) || !PACT_BY_ID[id]) return;
  p.pacts = p.pacts.includes(id) ? p.pacts.filter((x) => x !== id) : [...p.pacts, id];
}
export function keepsakeAvailable(m: Meta, id: string) { const k = KEEPSAKE_BY_ID[id]; return !!k && (!k.goal || prog(m).goals.includes(k.goal)); }
export function buyKeepsake(m: Meta, id: string): boolean {
  const p = prog(m), k = KEEPSAKE_BY_ID[id];
  if (!k || p.keepsakes.includes(id) || !keepsakeAvailable(m, id) || m.essence < k.cost) return false;
  m.essence -= k.cost;
  p.keepsakes.push(id);
  if (p.equipped.length < keepsakeSlots(m)) p.equipped.push(id);
  return true;
}
export function toggleKeepsake(m: Meta, id: string) {
  const p = prog(m);
  if (!p.keepsakes.includes(id)) return;
  if (p.equipped.includes(id)) p.equipped = p.equipped.filter((x) => x !== id);
  else { p.equipped = [...p.equipped, id]; while (p.equipped.length > keepsakeSlots(m)) p.equipped.shift(); }
}

/** every rune that can show up in a run for this meta (for the codex and the shop) */
export const knownParts = (m: Meta) => ALL_PART_IDS.filter((k) => partKnown(m, k));
export const sealedBy = (key: string) => GOALS.find((g) => g.rewards.some((r) => (r.kind === 'part' || r.kind === 'keystone' || r.kind === 'master' || r.kind === 'keepsake') && r.id === key));
export const ALL_KEYSTONES = CORES.map((c) => c.id);
export { EVOLUTIONS, RELIC_BY_ID };
