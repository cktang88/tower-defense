// The meta layer: what a lost run leaves behind. Design notes in docs/research/meta-progression.md.
//
// Nothing here is a permanent stat boost. A finished run (win or lose) can:
//   * complete Foundry Goals, which unseal new runes and Keystones into the pool, Foundry Masters and Danger;
//   * reveal the next page of the Foundry Chronicle;
//   * earn Essence, spent on starting runes and Keepsakes (one equipped per run: a rule, not a number).
// Before a run the player picks a Master (an alternate start with its own rule and ban), Keepsakes and
// a step of Danger (danger.ts: harder runs for more Essence, and goals that ask for it).
import type { Meta } from './run';
import { RELIC_BY_ID, ALL_PART_IDS, partInfo, metaCost, EVOLUTIONS, filled } from './run';
import { clampDanger, hardRules, MAX_DANGER } from './danger';
import { KEYSTONE_STARTER, CORE_BY_ID, CORES } from '../sim/cores';
import { SPRING_ON, WRECKER_ON, type Recipe } from '../sim/components';
import {
  catchUp,
  adoptOldSave, carryDanger, blankDeeds, blankTally, giftChoices, goalFor, goalText, GOALS, nearest, settle, standing, withTally, TITLES, BANNERS, FINISHES, PAGES,
  type Deeds, type Gain, type Reward, type Standing, type Tally,
} from './goals';

// ------------------------------------------------------------------------------------------------ state
export interface MetaProg {
  v: 1;
  master: string; // chosen for the next run
  masters: string[]; // unlocked
  keepsakes: string[]; // bought
  equipped: string[]; // keepsakes chosen for the next run
  danger?: number; // the step chosen for the next run; missing in saves from before the ladder
  pacts?: string[]; // Pacts chosen, in those saves
  parts: string[]; // sealed runes unsealed into the draft pool
  keystones: string[]; // Keystones unsealed into the pool (beyond the starter set)
  goals: string[]; // goals done before the ladders came (read once by adoptOldSave)
  lore: number; // Chronicle pages revealed
  seenKeystones: string[];
  takenKeystones: number;
  lawsSworn: number;
  mastersPlayed: string[];
  best: { wave: number; shatters: number; gold: number; heatWave: number; kills: number; refractions: number };
  /** each battlefield's own record: the last wave reached, and the highest Danger it was won at (-1: not won) */
  maps: Record<string, { wave: number; won: number }>;
  /** Bestiary: lifetime kills per enemy type (ENEMY_TYPES index), kinds inspected, homelands visited (src/game/lore.ts) */
  bestiary: number[];
  inspected: number[];
  homelands: string[];
  /** finds whose page in the Field Guide has been read; missing until it is first opened */
  book?: string[];
  // ---- goals (src/game/goals.ts)
  deeds: Deeds; // lifetime totals and best runs
  levels: Record<string, number>; // goal id -> levels won
  waiting: string[]; // new tools won and not opened yet ('part:mod:vortex')
  openings: number; // how many of them the player may open now
  fresh: string[]; // opened, and to be offered first in the next run
  rules: string[]; // 'pacts' (Danger is open), 'keepsakes' (a second slot), 'keepsake:<id>'
  looks: string[]; // 'title:<id>', 'banner:<id>', 'finish:<id>', 'page:<id>'
  newLooks?: string[]; // looks and tales the player has not seen in the collection yet
  worn: { title: string; banner: string; finish: string };
  unseen: string[]; // goals that rose since the player last looked at them
  /** the run under way, as far as its last finished wave: counted even if it is abandoned */
  open: { run: string; tally: Tally; booked: Tally | null; paid: string[] } | null;
  /** drew a Refraction route by hand once: the first-use hint is done */
  taughtRoutes: boolean;
  /** what has been opened so far ('all': everything), set on the first visit: game/stages.ts. Missing: nothing is held back */
  steps?: string[];
  /** long sieges finished while tools were still opening */
  sieges?: number;
  /** levels won, and the most lives left in one (game/levels.ts) */
  campaign?: Record<string, number>;
  /** combinations between towers seen to happen (sim/combos.ts); Evolutions are in Meta.evolutions */
  found: string[];
  /** how often the name of a reaction has stood over the battlefield while it was new (render/elements/callouts.ts) */
  words?: Record<string, number>;
  /** the goal proposed for the next siege (game/aims.ts); missing or no longer possible: the first that fits */
  aim?: string;
  /** first-meeting lines already told (game/firsts.ts) */
  firsts?: string[];
}

export function prog(m: Meta): MetaProg {
  const base: MetaProg = {
    v: 1, master: 'engineer', masters: ['engineer'], keepsakes: [], equipped: [], parts: [], keystones: [], goals: [], lore: 0,
    seenKeystones: [], takenKeystones: 0, lawsSworn: 0, mastersPlayed: [], best: { wave: 0, shatters: 0, gold: 0, heatWave: 0, kills: 0, refractions: 0 },
    maps: {}, bestiary: [], inspected: [], homelands: [], taughtRoutes: false,
    deeds: blankDeeds(), levels: {}, waiting: [], openings: 0, fresh: [], rules: [], looks: [], worn: { title: '', banner: 'oxblood', finish: 'forged' }, unseen: [], open: null, found: [],
  };
  const mm = m as Meta & { prog?: MetaProg };
  if (mm.prog && READY.has(mm.prog)) return mm.prog;
  const old = !mm.prog?.deeds;
  mm.prog = mm.prog ? { ...base, ...filled(mm.prog), best: { ...base.best, ...filled(mm.prog.best) }, deeds: { ...base.deeds, ...filled(mm.prog.deeds) }, worn: { ...base.worn, ...filled(mm.prog.worn) } } : base; // fill fields added since the save
  READY.add(mm.prog);
  if (catchUp(m, mm.prog) && !old) mm.prog.openings = Math.max(1, mm.prog.openings);
  if (!old) carryDanger(m, mm.prog);
  else { adoptOldSave(m, mm.prog); mm.prog.openings = mm.prog.waiting.length ? 1 : 0; }
  return mm.prog;
}
const READY = new WeakSet<MetaProg>();

// ------------------------------------------------------------------------------------------------ sealed pool
/** runes that do not appear in drafts (or the Foundry shop) until a Goal unseals them */
export const SEALED_PARTS = ['delivery:boulder', ...(SPRING_ON ? ['delivery:spring'] : []), ...(WRECKER_ON ? ['delivery:wrecker'] : []), 'delivery:summon', 'delivery:meteor', 'element:gold', 'mod:duplicate', 'mod:vortex', 'mod:resonator', 'when:shatter', 'what:singularity'];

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
    rule: 'Starts with four guns and a Prism, fire, frost and lightning, and six blueprints. Nothing is forbidden.' },
  { id: 'pyre', name: 'The Pyrewright', ico: 'e-fire', color: '#ff7a2a', title: 'She who keeps the kilns lit',
    rule: 'Starts with Eternal Pyre (burning enemies set others alight as they die), Pulse Obelisk, Residue and Detonator. Frost is forbidden.',
    parts: ['element:fire', 'delivery:nova', 'mod:lingering', 'mod:explosive'], bans: ['element:frost'], relics: ['pyre'],
    blueprints: [bp('cannon', 'fire', ['split']), bp('nova', 'fire', ['lingering']), bp('bolt', 'fire', ['explosive']), bp('arc', 'fire', ['chain']), bp('bolt', 'fire', ['rapid', 'pierce']), bp('cannon', 'fire', ['explosive'])] },
  { id: 'rime', name: 'The Rimewarden', ico: 'e-frost', color: '#bfefff', title: 'Who learned patience in the ice',
    rule: 'Starts with Shatterglass Heart (frozen enemies burst into shards), Pulse Obelisk and Brittle Hex. Fire is forbidden.',
    parts: ['element:frost', 'delivery:nova', 'mod:shatter'], bans: ['element:fire'], relics: ['shatterglass'],
    blueprints: [bp('arc', 'frost', ['chain']), bp('nova', 'frost', ['shatter']), bp('cannon', 'frost', ['explosive']), bp('bolt', 'frost', ['pierce', 'rapid']), bp('arc', 'lightning', ['multishot'], 'hit', 'chain'), bp('cannon', 'frost', ['split'])] },
  { id: 'usurer', name: 'The Usurer', ico: 'e-gold', color: '#ffd23f', title: 'Who bought the Foundry’s debts',
    rule: 'Starts with 300 extra gold, the Gold rune and the Midas Gauntlet relic (+60% gold from kills). The Heart starts with 20 fewer lives.',
    parts: ['element:gold'], relics: ['midas'], gold: 300, maxLives: -20,
    blueprints: [bp('cannon', 'gold', ['split']), bp('bolt', 'gold', ['rapid']), bp('bolt', 'lightning', ['chain']), bp('cannon', 'fire', ['split']), bp('arc', 'frost', [], 'kill', 'nova'), bp('arc', 'lightning', ['multishot'], 'hit', 'chain')] },
  { id: 'voidwright', name: 'The Voidwright', ico: 'e-gravity', color: '#8a5cff', title: 'Who listens at the chasm',
    rule: 'Starts with the Gravity rune, Focus Lens, Event Horizon and Singularity, plus the Singularity Glass relic. Lightning is forbidden.',
    parts: ['element:gravity', 'delivery:beam', 'mod:vortex', 'what:singularity'], bans: ['element:lightning'], relics: ['horizon'],
    blueprints: [bp('bolt', 'gravity', ['vortex']), bp('beam', 'gravity', ['pierce']), bp('cannon', 'gravity', ['explosive']), bp('cannon', 'fire', ['split']), bp('arc', 'frost', [], 'kill', 'singularity'), bp('bolt', 'fire', ['rapid', 'pierce'])] },
  { id: 'lenswright', name: 'The Lenswright', ico: 'd-prism', color: '#8fe3ff', title: 'Who built one gun and forty windows',
    rule: 'Starts with two Prism blueprints, Focus Lens and the Poison rune. The Pulse Obelisk is forbidden.',
    parts: ['delivery:prism', 'delivery:beam', 'element:poison'], bans: ['delivery:nova'],
    blueprints: [bp('bolt', 'fire', ['rapid']), bp('prism', 'frost', ['split']), bp('prism', 'poison', ['explosive']), bp('cannon', 'fire', ['explosive']), bp('beam', 'lightning', []), bp('arc', 'lightning', ['chain'])] },
  { id: 'tinker', name: 'The Tinkerer', ico: 'reforge', color: '#ffb04a', title: 'Who never finished a single tower',
    rule: 'Every tower has one more rune slot. Only the Gatling, Tesla Coil and Harpoon Gun can ever be forged.',
    bans: ['delivery:cannon', 'delivery:beam', 'delivery:nova', 'delivery:mine', 'delivery:summon', 'delivery:meteor', 'delivery:prism'], slots: 1,
    blueprints: [bp('bolt', 'lightning', ['chain', 'rapid', 'pierce']), bp('arc', 'frost', ['multishot', 'chain']), bp('bolt', 'fire', ['split', 'explosive', 'rapid']), bp('arc', 'lightning', ['multishot', 'chain'], 'hit', 'chain'), bp('bolt', 'frost', ['pierce', 'rapid', 'multishot']), bp('arc', 'fire', ['chain', 'explosive'])] },
];
export const MASTER_BY_ID: Record<string, Master> = Object.fromEntries(MASTERS.map((m) => [m.id, m]));

// ------------------------------------------------------------------------------------------------ danger
/** the highest step the player may choose. A Warlord's fall opens the first; holding the first act at the highest opens the next, won or lost */
export const dangerOpen = (m: Meta) => { const p = prog(m); return p.rules.includes('danger:all') ? MAX_DANGER : p.rules.includes('pacts') ? clampDanger(Math.max(1, p.deeds.danger + 1)) : 0; };
/** the step chosen for the next run */
export const dangerPick = (m: Meta) => clampDanger(prog(m).danger ?? 0, dangerOpen(m));
export function chooseDanger(m: Meta, n: number) { prog(m).danger = clampDanger(n, dangerOpen(m)); }

/** the rules of a run: its hardships and its Keepsakes together */
export function runRules(run: { hard: readonly string[]; keepsakes: readonly string[] }, ramp = 1) {
  const h = hardRules(run.hard, ramp), has = (id: string) => run.keepsakes.includes(id);
  return { ...h, keystoneChoices: 3 + h.choices + (has('crucible') ? 1 : 0), flatReroll: has('die'), scrapMul: has('scale') ? 2 : 1, roads: has('map') ? 4 : 3 };
}

// ------------------------------------------------------------------------------------------------ keepsakes (Essence sink)
export interface Keepsake { id: string; name: string; ico: string; cost: number; blurb: string; goal?: string }
export const KEEPSAKES: Keepsake[] = [
  { id: 'locket', name: 'Ember Locket', ico: 'core', cost: 80, blurb: 'Begin every run with a Keystone choice in hand.' },
  { id: 'die', name: 'Loaded Die', ico: 'dice', cost: 60, blurb: 'Rerolling the reward cards always costs 25 gold.' },
  { id: 'scale', name: 'Merchant’s Scale', ico: 'treasure', cost: 50, blurb: 'Taking gold instead of a reward card pays double.' },
  { id: 'map', name: 'Surveyor’s Map', ico: 'road-hollow', cost: 90, blurb: 'At each act’s end, four roads to choose from instead of three.' },
  { id: 'notes', name: 'Founder’s Notes', ico: 'codex', cost: 110, blurb: 'Start every run with one random rune you do not own yet.' },
  { id: 'crucible', name: 'Keystone Crucible', ico: 'graft', cost: 140, blurb: 'Keystone finds offer one more choice.', goal: 'masters3' },
];
export const KEEPSAKE_BY_ID: Record<string, Keepsake> = Object.fromEntries(KEEPSAKES.map((k) => [k.id, k]));
export const keepsakeSlots = (m: Meta) => (prog(m).rules.includes('keepsakes') ? 2 : 1);

// ------------------------------------------------------------------------------------------------ rewards of goals (the goals: goals.ts)
const PART_WORD: Record<string, string> = { delivery: 'New weapon', element: 'New element', mod: 'New rune', when: 'New trigger', what: 'New bonus effect' };
/** a reward's name and what it does, for its picture's tooltip */
export function rewardInfo(r: Reward): { name: string; type: string; text: string } {
  switch (r.kind) {
    case 'part': { const p = partInfo(r.id); return { name: p?.name ?? r.id, type: PART_WORD[r.id.split(':')[0]] ?? 'New rune', text: `${p?.blurb ?? ''} It can now appear in rewards.` }; }
    case 'keystone': { const k = CORE_BY_ID[r.id]; return { name: k?.name ?? r.id, type: 'New Keystone', text: `${k?.blurb ?? ''} It can now appear in Keystone finds.` }; }
    case 'master': { const k = MASTER_BY_ID[r.id]; return { name: k?.name ?? r.id, type: 'New Master', text: k?.rule ?? '' }; }
    case 'keepsake': { const k = KEEPSAKE_BY_ID[r.id]; return { name: k?.name ?? r.id, type: 'New Keepsake for sale', text: k?.blurb ?? '' }; }
    case 'rule': return r.id === 'pacts' ? { name: 'Danger', type: 'New rule', text: 'Choose a harder run before it starts, and earn more Essence.' }
      : { name: 'Second Keepsake', type: 'New rule', text: 'Take two Keepsakes into a run instead of one.' };
    case 'title': return { name: TITLES[r.id] ?? r.id, type: 'Title', text: 'Worn under your Master’s name.' };
    case 'banner': return { name: BANNERS[r.id]?.name ?? r.id, type: 'Banner', text: 'Flies from the Foundry’s walls and the militia’s posts.' };
    case 'finish': return { name: FINISHES[r.id]?.name ?? r.id, type: 'Tower finish', text: 'New metal on every tower you build. Looks only.' };
    case 'page': return { name: PAGES[r.id]?.title ?? r.id, type: 'Tale', text: 'A short tale for the Field Guide.' };
    case 'essence': return { name: `${r.id} Essence`, type: 'Essence', text: 'Spend it in the Foundry.' };
  }
}
/** put on a look you own; the plain ones are everybody's */
export function wear(m: Meta, key: string) {
  const p = prog(m), [kind, id] = key.split(':') as ['title' | 'banner' | 'finish', string];
  if (!(kind in p.worn)) return;
  const plain = kind === 'title' ? '' : kind === 'banner' ? 'oxblood' : 'forged';
  if (id === plain || p.looks.includes(key)) p.worn[kind] = id;
}
export const titleOf = (m: Meta) => TITLES[prog(m).worn.title] ?? '';

// ------------------------------------------------------------------------------------------------ the Chronicle
export const LORE: { title: string; text: string }[] = [
  { title: 'I · The Last Shift', text: 'The bell rang for the end of the shift and nobody came to relieve you. From the gate tower you could see why: three roads, black with marching things.' },
  { title: 'II · What the Heart Is', text: 'The Foundry Heart was never a furnace. The first engineers found it already beating under the hill and built the kilns around it to hide the sound.' },
  { title: 'III · Runes', text: 'Every rune you set in a tower was cut from the Heart’s own crust. The horde can smell them. That is why it comes to you and not the villages.' },
  { title: 'IV · The Warlords', text: 'The Warlords were engineers once. Their towers fell, their Hearts went cold, and the horde wore what was left of them like armour.' },
  { title: 'V · Keystones', text: 'A Keystone is not loot. It is a vow pressed into stone by a champion as it dies: the shape its master’s Foundry took before the end.' },
  { title: 'VI · The Militia', text: 'Three spearmen come back to the road every time it is lost. They do not remember falling. You do, now, every time they take up the same three spears.' },
  { title: 'VII · The Wastes', text: 'Past the Barrows the snow is grey with ash. Frozen in it are the roads of other Foundries, all of them leading here.' },
  { title: 'VIII · Repetition', text: 'You have held this gate before. The scorch marks on the parapet are in your handwriting. The Heart rewinds the day each time it falls, and keeps what you learned.' },
  { title: 'IX · The Rift', text: 'The Infernal Rift is not a place the horde comes from. It is where the Heart sends everything it cannot use.' },
  { title: 'X · The Masters', text: 'The others who held this gate left their tools in the kilns: a Pyrewright’s tongs, a Rimewarden’s glass, an Usurer’s ledger. The Heart lets you pick them up.' },
  { title: 'XI · Danger', text: 'Every hardship you ask for makes the horde stronger and the Heart brighter. It is feeding on the struggle. You suspect it always was.' },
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
export interface RunSummary { wave: number; win: boolean; danger: number; master: string; keystones: number; laws: number; tally: Tally; booked?: Tally | null; paid?: string[] }
export interface Recap {
  essence: number;
  danger: number;
  /** the step of Danger this run opened, or 0 */
  opened: number;
  /** the best before this run, 0 when it was the first */
  was: { wave: number; kills: number };
  /** goals that rose, best first */
  gains: Gain[];
  /** where every goal stood before the run, for bars that fill */
  before: Record<string, number>;
  lore: { title: string; text: string } | null;
  next: Standing[];
}

/** fold a run's deeds into the lifetime and raise the goals it reached */
function bank(m: Meta, tally: Tally, booked?: Tally | null, paid: string[] = []): Gain[] {
  const p = prog(m);
  p.deeds = withTally(p.deeds, tally, booked);
  p.open = null;
  const gains = settle(m, p, false, paid);
  paid.push(...gains.map((g) => g.id));
  if (p.waiting.length) p.openings = 1;
  return gains;
}
/** a run left without an end still counts, as far as its last finished wave: folded in once another run (`now`) gets anywhere */
export function bankAbandoned(m: Meta, now: string) { const o = prog(m).open; if (o && o.run !== now) bank(m, o.tally, o.booked, o.paid); }

/** fold a finished run into the meta layer: goals, new tools, lore. Returns the defeat/victory screen recap. */
export function recordRun(m: Meta, s: RunSummary, essence: number): Recap {
  const p = prog(m), t = s.tally;
  const open = dangerOpen(m), before = Object.fromEntries(GOALS.map((g) => [g.id, g.value(p.deeds, m)]));
  const was = { wave: p.best.wave, kills: p.best.kills }, map = p.maps[t.layout];
  p.maps[t.layout] = { wave: Math.max(map?.wave ?? 0, s.wave), won: Math.max(map?.won ?? -1, s.win ? s.danger : -1) };
  p.best.wave = Math.max(p.best.wave, s.wave);
  p.best.shatters = Math.max(p.best.shatters, t.shatters);
  p.best.gold = Math.max(p.best.gold, t.gold);
  p.best.kills = Math.max(p.best.kills, t.kills);
  p.best.refractions = Math.max(p.best.refractions ?? 0, t.refractions);
  if (!p.mastersPlayed.includes(s.master)) p.mastersPlayed.push(s.master);
  if (!s.booked) { p.takenKeystones += s.keystones; p.lawsSworn += s.laws; }
  const gains = bank(m, t, s.booked, s.paid);
  // whoever has won needs something harder next: Danger does not wait among the gifts then
  if (p.deeds.wins > 0 && p.waiting.includes('rule:pacts')) { p.waiting = p.waiting.filter((k) => k !== 'rule:pacts'); p.rules.push('pacts'); if (!p.waiting.length) p.openings = 0; }
  // one Chronicle page per finished run; the last page only after a victory
  let lore: Recap['lore'] = null;
  const cap = s.win ? LORE.length : LORE.length - 1;
  if (p.lore < cap) { lore = LORE[p.lore]; p.lore++; }
  return { essence, danger: s.danger, opened: (open || p.deeds.wins > 0) && dangerOpen(m) > open ? dangerOpen(m) : 0, was, gains, before, lore, next: nextGoals(m, 3) };
}

/** every goal and where it stands, nearest to its next level first */
export function standings(m: Meta): Standing[] { const p = prog(m); return GOALS.map((g) => standing(g, m, p)).sort(nearest); }
/** the nearest ones. A mark that is passed already comes by itself with the next run: nothing to aim for */
export const nextGoals = (m: Meta, n: number) => standings(m).filter((s) => !s.done && !s.due).slice(0, n);

/** what the player did on a battlefield so far, in a few words; empty for one not played yet */
export function mapRecord(m: Meta, layout: number): string {
  const p = prog(m), r = p.maps[layout];
  if (!r) return p.deeds.layouts.includes(String(layout)) ? 'First act held' : ''; // saves from before the records know only that
  return r.won > 0 ? `Won at Danger ${r.won}` : r.won === 0 ? 'Won' : `Best: wave ${r.wave}`;
}
/** the cheapest Keepsake the player does not own and can pay */
export function keepsakeInReach(m: Meta): Keepsake | undefined { return KEEPSAKES.filter((k) => !prog(m).keepsakes.includes(k.id) && keepsakeAvailable(m, k.id) && k.cost <= m.essence).sort((a, b) => a.cost - b.cost)[0]; }

// ------------------------------------------------------------------------------------------------ Foundry actions
export function chooseMaster(m: Meta, id: string) { const p = prog(m); if (p.masters.includes(id)) p.master = id; }
export function keepsakeAvailable(m: Meta, id: string) { const k = KEEPSAKE_BY_ID[id]; return !!k && (!k.goal || prog(m).rules.includes(`keepsake:${id}`)); }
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

/** what the purse needs for every starting rune the player does not have */
const runePrice = (m: Meta) => ALL_PART_IDS.filter((k) => !m.unlocked.includes(k)).reduce((a, k) => a + metaCost(k), 0);
/**
 * Settings, "Unlock everything": all that goals open and Essence buys, at once. Starting runes are paid for but not taken,
 * because a run that begins with every rune has nothing left to find: the purse holds enough for all of them. Goals keep
 * counting from what was really done, and secret combinations stay to be found.
 */
export function openRewards(m: Meta) {
  const p = prog(m), all = (have: string[], more: string[]) => [...new Set([...have, ...more])], of = (kind: Reward['kind']) => GOALS.flatMap((g) => g.rewards).filter((r) => r.kind === kind).map((r) => r.id);
  p.parts = all(p.parts, [...SEALED_PARTS, ...of('part')]);
  p.keystones = all(p.keystones, CORES.map((c) => c.id).filter((k) => !KEYSTONE_STARTER.includes(k)));
  p.masters = all(p.masters, MASTERS.map((k) => k.id));
  p.keepsakes = all(p.keepsakes, KEEPSAKES.map((k) => k.id));
  p.rules = all(p.rules, [...of('rule'), 'danger:all', ...of('keepsake').map((k) => `keepsake:${k}`)]);
  p.looks = all(p.looks, (['title', 'banner', 'finish', 'page'] as const).flatMap((k) => of(k).map((id) => `${k}:${id}`)));
  p.lore = LORE.length;
  p.waiting = []; p.openings = 0;
  m.essence = Math.max(m.essence, runePrice(m));
}
/** is there anything openRewards would still open? */
export const allRewards = (m: Meta): boolean => prog(m).rules.includes('danger:all');

/** every rune that can show up in a run for this meta (for the codex and the shop) */
export const knownParts = (m: Meta) => ALL_PART_IDS.filter((k) => partKnown(m, k));
/** the goal that opens this rune, Keystone, Master or Keepsake, in one line */
export const sealedBy = (key: string) => goalFor(key)?.text;
export const ALL_KEYSTONES = CORES.map((c) => c.id);
export { EVOLUTIONS, RELIC_BY_ID, GOALS, goalText, giftChoices, blankTally };
export type { Tally, Gain, Reward, Standing };
