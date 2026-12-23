// The competent player: the one difficulty, enemy health, prices and pacing are set against (bot.mts, mode `synergy-<plan>`).
// Someone who knows the game: a plan from the first wave, towers with different jobs around one killing ground, cards and
// Keystones picked for that plan, the next wave read before it comes, walls and powers used, spare gold put to work.
// It sees only what a player sees: its own towers, the cards on the table, and the preview of the next wave.
//   What the group does together is measured, not added up from paper: arena() marches a slice of the next wave past the
//   towers as they stand (cold, curses, walls and all) and counts what is left of it.
import { Game } from '../../src/game/game';
import { heightAt, sightFrom } from '../../src/sim/map';
import { World } from '../../src/sim/world';
import { AFFIX, ENEMY_INDEX, ENEMY_TYPES } from '../../src/sim/enemies';
import { DELIVERIES, ELEMENTS, MODS, SPRING_ON, WRECKER_ON, type DeliveryId, type ElementId, type ModId, type Recipe, type TargetMode, type TriggerWhat, type TriggerWhen } from '../../src/sim/components';
import { SPEC_BY_ID, pendingSpecTier, specsForTier } from '../../src/sim/specs';
import { CORE_BY_ID, CORE_SLOTS, turnRecipe } from '../../src/sim/cores';
import { compileRecipe, recipeCost } from '../../src/sim/recipe';
import { INERT } from '../../src/sim/inert';
import { EVENTS, RELIC_BY_ID, ROADS, partInfo } from '../../src/game/run';
import { mergeTowers } from '../../src/game/absorb';
import { ONCE, mayTake } from '../../src/game/satchels';
import type { Tower } from '../../src/sim/types';

/** where a job is done: guns see most of the killing ground, holders stand on its road, `far` is up the road, `feed` beside the guns */
type Where = 'gun' | 'hold' | 'far' | 'feed';
export interface Role {
  id: string; d: DeliveryId; e: ElementId[]; /** wanted modifiers, the dearest wish first; what is not owned is skipped */ mods: ModId[];
  specs: string[]; where: Where; /** part of the gold this job gets, against the others */ share: number; /** towers of it at most */ max: number;
  target?: TargetMode; when?: TriggerWhen; what?: TriggerWhat;
}
export interface Plan { id: string; what: string; roles: Role[]; keystones?: string[]; relics?: string[]; /** Smelters it builds */ smelters?: number; /** a bad plan played as written: runes and paths are never tried out */ fixed?: boolean; /** Master it plays, if that one is open */ master?: string }

export const PLANS: Plan[] = [
  { id: 'livewire', what: 'Cold ground holds and chills the road; lightning runs through the chilled without losing strength.',
    roles: [
      { id: 'coil', d: 'arc', e: ['lightning'], mods: ['multishot', 'chain', 'explosive', 'rapid', 'multishot', 'overcharge', 'hex'], specs: ['barrage', 'conductor', 'thunderhead'], where: 'gun', share: 5, max: 6 },
      { id: 'cold', d: 'nova', e: ['frost'], mods: ['rapid', 'lingering', 'hex', 'explosive', 'growing'], specs: ['widepulse', 'ruin', 'heartquake'], where: 'hold', share: 2, max: 3 },
      { id: 'lance', d: 'bolt', e: ['lightning'], mods: ['longshot', 'overcharge', 'pierce', 'rail', 'homing'], specs: ['sharpshooter', 'ruin', 'apotheosis'], where: 'gun', share: 2, max: 3, target: 'elite' },
      { id: 'harpoon', d: 'harpoon', e: ['arcane', 'lightning', 'frost', 'fire'], mods: ['overcharge', 'rapid', 'giant', 'longshot', 'hex', 'overcharge'], specs: ['barbs', 'winch', 'whaler'], where: 'gun', share: 2.5, max: 2, target: 'strong' }, // the answer to a Warlord
    ], keystones: ['conduit', 'gambler', 'glacier'], relics: ['conductor', 'eye', 'leyline'] },
  { id: 'shatter', what: 'Frost turns the horde into statues that store every blow; heavy blasts break them, and each one bursts.',
    roles: [
      { id: 'breaker', d: 'cannon', e: ['lightning', 'arcane', 'gravity'], mods: ['explosive', 'giant', 'overcharge', 'split', 'explosive', 'growing'], specs: ['heavyshot', 'ruin', 'siegebreaker'], where: 'gun', share: 5, max: 6 },
      { id: 'cold', d: 'arc', e: ['frost'], mods: ['multishot', 'chain', 'rapid', 'multishot', 'chain', 'hex'], specs: ['overvolt', 'conductor', 'thunderhead'], where: 'hold', share: 3, max: 3 },
      { id: 'coil', d: 'arc', e: ['lightning'], mods: ['multishot', 'chain', 'rapid', 'explosive'], specs: ['barrage', 'conductor', 'thunderhead'], where: 'gun', share: 1.5, max: 2 },
      { id: 'harpoon', d: 'harpoon', e: ['arcane', 'lightning', 'frost', 'fire'], mods: ['overcharge', 'rapid', 'giant', 'longshot', 'hex', 'overcharge'], specs: ['barbs', 'winch', 'whaler'], where: 'gun', share: 2.5, max: 2, target: 'strong' }, // the answer to a Warlord
    ], keystones: ['glacier', 'gambler', 'farsight'], relics: ['shatterglass', 'chainreaction'] },
  { id: 'hunters', what: 'Coils curse everything they touch; snipers shoot the cursed, the strongest first; orbs clear the crowd.',
    roles: [
      { id: 'mark', d: 'arc', e: ['lightning', 'frost'], mods: ['hex', 'multishot', 'chain', 'rapid', 'multishot'], specs: ['barrage', 'conductor', 'thunderhead'], where: 'gun', share: 3, max: 3 },
      { id: 'sniper', d: 'bolt', e: ['arcane', 'lightning'], mods: ['longshot', 'overcharge', 'rail', 'pierce', 'overcharge', 'homing'], specs: ['sharpshooter', 'ruin', 'apotheosis'], where: 'gun', share: 3, max: 5, target: 'elite' },
      { id: 'orbs', d: 'cannon', e: ['fire'], mods: ['explosive', 'split', 'overcharge', 'explosive', 'giant'], specs: ['heavyshot', 'clustershell', 'siegebreaker'], where: 'gun', share: 3, max: 4 },
      { id: 'harpoon', d: 'harpoon', e: ['arcane', 'lightning', 'frost', 'fire'], mods: ['overcharge', 'rapid', 'giant', 'longshot', 'hex', 'overcharge'], specs: ['barbs', 'winch', 'whaler'], where: 'gun', share: 2.5, max: 2, target: 'strong' }, // the answer to a Warlord
    ], keystones: ['farsight', 'gambler', 'overdrive'], relics: ['eye', 'whetstone'] },
  { id: 'focus', what: 'Coils curse the crowd and cold holds the road; orbs clear it, and one long beam burns down whoever is toughest.', // the answer to a Warlord is a Focus Lens, no Harpoon Gun
    roles: [
      { id: 'mark', d: 'arc', e: ['lightning'], mods: ['hex', 'multishot', 'chain', 'rapid', 'multishot'], specs: ['barrage', 'conductor', 'thunderhead'], where: 'gun', share: 3, max: 3 },
      { id: 'lens', d: 'beam', e: ['arcane', 'lightning', 'fire'], mods: ['accelerate', 'overcharge', 'rapid', 'growing', 'pierce', 'giant'], specs: ['lens', 'ruin', 'apotheosis'], where: 'gun', share: 3.5, max: 3, target: 'strong' },
      { id: 'orbs', d: 'cannon', e: ['fire'], mods: ['explosive', 'split', 'overcharge', 'giant'], specs: ['heavyshot', 'clustershell', 'siegebreaker'], where: 'gun', share: 2.5, max: 3 },
      { id: 'cold', d: 'nova', e: ['frost'], mods: ['rapid', 'lingering', 'hex'], specs: ['widepulse', 'ruin', 'heartquake'], where: 'hold', share: 1.5, max: 2 },
    ], keystones: ['farsight', 'gambler', 'overdrive'], relics: ['eye', 'whetstone'] },
  ...(SPRING_ON ? [{ id: 'landfall', what: 'Plates throw the crowd back up the road, again and again, through orbs and coils that reach all of it.',
    roles: [
      { id: 'orbs', d: 'cannon', e: ['fire', 'lightning'], mods: ['explosive', 'split', 'overcharge', 'explosive', 'giant'], specs: ['heavyshot', 'clustershell', 'siegebreaker'], where: 'gun', share: 4, max: 5 },
      { id: 'coil', d: 'arc', e: ['lightning'], mods: ['multishot', 'chain', 'hex', 'rapid', 'multishot'], specs: ['barrage', 'conductor', 'thunderhead'], where: 'gun', share: 3, max: 4 },
      { id: 'plate', d: 'spring', e: ['gravity', 'frost', 'lightning'], mods: ['growing', 'accelerate', 'return', 'homing', 'split'], specs: ['longlever', 'counterweight', 'twinplates'], where: 'hold', share: 1.5, max: 3 },
      { id: 'harpoon', d: 'harpoon', e: ['arcane', 'lightning', 'frost', 'fire'], mods: ['overcharge', 'rapid', 'giant', 'longshot', 'hex', 'overcharge'], specs: ['barbs', 'winch', 'whaler'], where: 'gun', share: 2.5, max: 2, target: 'strong' },
    ], keystones: ['farsight', 'gambler', 'overdrive'], relics: ['conductor', 'whetstone'] } as Plan] : []),
  ...(WRECKER_ON ? [{ id: 'undertow', what: 'Wrecking balls keep the crowd stumbling in one bend, under orbs and coils that reach all of it.',
    roles: [
      { id: 'orbs', d: 'cannon', e: ['fire', 'lightning'], mods: ['explosive', 'split', 'overcharge', 'explosive', 'giant'], specs: ['heavyshot', 'clustershell', 'siegebreaker'], where: 'gun', share: 4, max: 5 },
      { id: 'coil', d: 'arc', e: ['lightning'], mods: ['multishot', 'chain', 'hex', 'rapid', 'multishot'], specs: ['barrage', 'conductor', 'thunderhead'], where: 'gun', share: 3, max: 4 },
      { id: 'ball', d: 'wrecker', e: ['frost', 'lightning', 'gravity'], mods: ['multishot', 'vortex', 'giant', 'growing', 'multishot', 'spinup'], specs: ['flywheel', 'deadweight', 'twinballs'], where: 'hold', share: 2.5, max: 4 },
      { id: 'harpoon', d: 'harpoon', e: ['arcane', 'lightning', 'frost', 'fire'], mods: ['overcharge', 'rapid', 'giant', 'longshot', 'hex', 'overcharge'], specs: ['barbs', 'winch', 'whaler'], where: 'gun', share: 2.5, max: 2, target: 'strong' },
    ], keystones: ['farsight', 'gambler', 'overdrive'], relics: ['conductor', 'whetstone'] } as Plan] : []),
  { id: 'wildfire', what: 'Walls stop the horde on burning ground; everything that dies there feeds the fire; cold rounds for the brave.',
    roles: [
      { id: 'fire', d: 'cannon', e: ['fire'], mods: ['lingering', 'explosive', 'split', 'growing', 'explosive', 'catalyst'], specs: ['heavyshot', 'clustershell', 'siegebreaker'], where: 'gun', share: 5, max: 5 },
      { id: 'stream', d: 'bolt', e: ['fire'], mods: ['rapid', 'spinup', 'serrated', 'pierce', 'catalyst', 'multishot'], specs: ['beltfed', 'ruin', 'steelstorm'], where: 'gun', share: 2, max: 3 },
      { id: 'coil', d: 'arc', e: ['lightning'], mods: ['multishot', 'chain', 'rapid', 'explosive', 'multishot'], specs: ['barrage', 'conductor', 'thunderhead'], where: 'gun', share: 3, max: 3 },
      { id: 'harpoon', d: 'harpoon', e: ['arcane', 'lightning', 'frost', 'fire'], mods: ['overcharge', 'rapid', 'giant', 'longshot', 'hex', 'overcharge'], specs: ['barbs', 'winch', 'whaler'], where: 'gun', share: 2.5, max: 2, target: 'strong' }, // the answer to a Warlord
    ], keystones: ['pyreheart', 'gambler', 'overdrive'], relics: ['pyre', 'chainreaction'] },
  { id: 'lenses', what: 'Guns fire through Prisms: a first one full of modifiers, a second of the other element.',
    roles: [
      { id: 'gun', d: 'bolt', e: ['lightning'], mods: ['rapid', 'pierce', 'overcharge', 'rapid', 'multishot', 'homing'], specs: ['beltfed', 'tempest', 'steelstorm'], where: 'gun', share: 5, max: 6 },
      { id: 'glass', d: 'prism', e: ['lightning'], mods: ['explosive', 'chain', 'multishot', 'overcharge', 'split', 'hex'], specs: ['longfocus', 'choir', 'whitelight'], where: 'feed', share: 2.5, max: 2 },
      { id: 'cold', d: 'nova', e: ['frost'], mods: ['rapid', 'lingering', 'hex'], specs: ['widepulse', 'ruin', 'heartquake'], where: 'hold', share: 1.5, max: 2 },
      { id: 'coil', d: 'arc', e: ['frost'], mods: ['multishot', 'chain', 'rapid', 'hex'], specs: ['overvolt', 'conductor', 'thunderhead'], where: 'hold', share: 1, max: 1 },
      { id: 'harpoon', d: 'harpoon', e: ['arcane', 'lightning', 'frost', 'fire'], mods: ['overcharge', 'rapid', 'giant', 'longshot', 'hex', 'overcharge'], specs: ['barbs', 'winch', 'whaler'], where: 'gun', share: 2.5, max: 2, target: 'strong' }, // the answer to a Warlord
    ], keystones: ['lenslaw', 'overdrive', 'gambler'], relics: ['clockwork', 'eye'] },
  { id: 'plague', what: 'Poison set early on a long road grows as it walks; fire waits further down and burns what is infected; lightning for the undead.',
    roles: [
      { id: 'infect', d: 'arc', e: ['poison'], mods: ['multishot', 'chain', 'serrated', 'hex', 'rapid', 'multishot'], specs: ['overvolt', 'ruin', 'thunderhead'], where: 'far', share: 3, max: 3 },
      { id: 'fire', d: 'cannon', e: ['fire'], mods: ['explosive', 'catalyst', 'split', 'lingering', 'explosive'], specs: ['heavyshot', 'ruin', 'siegebreaker'], where: 'gun', share: 3, max: 4 },
      { id: 'coil', d: 'arc', e: ['lightning'], mods: ['multishot', 'chain', 'explosive', 'rapid', 'multishot'], specs: ['barrage', 'conductor', 'thunderhead'], where: 'gun', share: 3, max: 4 },
      { id: 'harpoon', d: 'harpoon', e: ['arcane', 'lightning', 'frost', 'fire'], mods: ['overcharge', 'rapid', 'giant', 'longshot', 'hex', 'overcharge'], specs: ['barbs', 'winch', 'whaler'], where: 'gun', share: 2.5, max: 2, target: 'strong' }, // the answer to a Warlord
    ], keystones: ['conduit', 'gambler', 'pyreheart'], relics: ['plague', 'conductor'] },
  { id: 'rift', what: 'Gravity throws the horde back into the crowd and over the edge; mines and orbs wait where it lands.',
    roles: [
      { id: 'throw', d: 'cannon', e: ['gravity', 'frost'], mods: ['explosive', 'giant', 'rapid', 'split', 'vortex'], specs: ['heavyshot', 'clustershell', 'siegebreaker'], where: 'gun', share: 4, max: 4 },
      { id: 'mines', d: 'mine', e: ['fire', 'lightning'], mods: ['explosive', 'split', 'rapid', 'overcharge', 'explosive'], specs: ['shapedcharge', 'clustermine', 'minefield'], where: 'hold', share: 2, max: 3 },
      { id: 'coil', d: 'arc', e: ['lightning'], mods: ['multishot', 'chain', 'rapid', 'explosive', 'multishot'], specs: ['barrage', 'conductor', 'thunderhead'], where: 'gun', share: 3, max: 3 },
      { id: 'harpoon', d: 'harpoon', e: ['arcane', 'lightning', 'frost', 'fire'], mods: ['overcharge', 'rapid', 'giant', 'longshot', 'hex', 'overcharge'], specs: ['barbs', 'winch', 'whaler'], where: 'gun', share: 2.5, max: 2, target: 'strong' }, // the answer to a Warlord
    ], keystones: ['gambler', 'horizon', 'conduit'], relics: ['horizon', 'chainreaction'] },
  { id: 'chainreaction', what: 'Every kill sets off a blast that kills again: crowds go up like powder, a sniper takes what does not.',
    roles: [
      { id: 'spark', d: 'arc', e: ['lightning', 'fire'], mods: ['multishot', 'chain', 'explosive', 'rapid', 'overcharge'], specs: ['barrage', 'conductor', 'apotheosis'], where: 'gun', share: 4, max: 5, when: 'kill', what: 'nova' },
      { id: 'powder', d: 'cannon', e: ['fire'], mods: ['explosive', 'split', 'overcharge', 'explosive'], specs: ['heavyshot', 'clustershell', 'siegebreaker'], where: 'gun', share: 3, max: 4, when: 'kill', what: 'nova' },
      { id: 'lance', d: 'bolt', e: ['frost', 'lightning'], mods: ['longshot', 'overcharge', 'pierce', 'rail'], specs: ['sharpshooter', 'ruin', 'apotheosis'], where: 'gun', share: 2, max: 3, target: 'elite' },
      { id: 'harpoon', d: 'harpoon', e: ['arcane', 'lightning', 'frost', 'fire'], mods: ['overcharge', 'rapid', 'giant', 'longshot', 'hex', 'overcharge'], specs: ['barbs', 'winch', 'whaler'], where: 'gun', share: 2.5, max: 2, target: 'strong' }, // the answer to a Warlord
    ], keystones: ['echo', 'gambler', 'regress'], relics: ['recursion', 'chainreaction'] },
];

/** plans that ought to fail, and where: played only to show that they do */
export const BAD: Plan[] = [
  { id: 'allcrowd', what: 'Livewire, shatter and gravity at their best and nothing that hurts one big enemy: should end at a boss.',
    roles: PLANS.filter((p) => p.id === 'livewire' || p.id === 'shatter').flatMap((p) => p.roles).filter((r, k, all) => r.d !== 'beam' && r.d !== 'bolt' && r.d !== 'harpoon' && all.findIndex((q) => q.d === r.d && q.e[0] === r.e[0]) === k), keystones: ['conduit', 'glacier'], relics: ['conductor', 'shatterglass'] },
  { id: 'clash', fixed: true, what: 'Fire melts the ice the frost needs, the paths feed on what the runes never make.',
    roles: [
      { id: 'cold', d: 'cannon', e: ['frost'], mods: ['rapid', 'rapid', 'rapid'], specs: ['barrage', 'tempest', 'siegebreaker'], where: 'gun', share: 1, max: 6 },
      { id: 'fire', d: 'bolt', e: ['fire'], mods: ['explosive', 'chain', 'split'], specs: ['sharpshooter', 'ricochet', 'apotheosis'], where: 'gun', share: 1, max: 6 },
    ] },
  { id: 'hoard', what: 'Good towers, but half of the gold is never spent.', roles: PLANS[0].roles, keystones: PLANS[0].keystones, relics: ['midas', 'capitalism'], smelters: 4 },
];

/** TELL=1: every decision in plain words, for a person to read and find odd */
export const tell = (s: () => string) => { if (process.env.TELL) console.log(`TELL ${s()}`); };
const runeName = (m: string) => MODS[m as ModId]?.name ?? m, runes = (ms: string[]) => ms.map(runeName).join(', ') || 'no runes', pts = (v: number) => `${v >= 0 ? '+' : '−'}${Math.abs(100 * v).toFixed(1)}`;
const gun = (r: { delivery: DeliveryId; element: ElementId }) => `${ELEMENTS[r.element].name} ${DELIVERIES[r.delivery].name}`;
const cardName = (c: any): string => (c.kind === 'part' ? (partInfo(c.id)?.name ?? c.id) + (c.also ? ` and ${partInfo(c.also)?.name}` : '') : c.kind === 'relic' ? RELIC_BY_ID[c.id].name : c.kind === 'road' ? ROADS[c.id].name : c.kind === 'event' ? EVENTS[c.id].name : `${c.amount} ${c.kind === 'gold' ? 'gold' : c.kind === 'integrity' ? 'lives' : 'mana'}`);

type Spot = { x: number; z: number; /** Wrecking Ball: the line it swings along */ way?: number };
type Step = { r: Role; what: string; cost: number; go: () => void; then: (now: Copy[]) => Copy[] };
type Copy = { recipe: Recipe; x: number; z: number; level: number; specs?: string[]; cores?: string[]; targetMode?: TargetMode; link?: number; way?: number };
/** WIDE=1: the player also tries a rune on a tower it could buy now, and together with one it owns; and it tries runes from wave 2 on.
 *  Runes that need a partner or another weapon count for nothing otherwise (docs/design/rune-search.md). Use it for every variant of a comparison, or for none */
const WIDE = process.env.WIDE === '1' || process.env.SATCHEL === '1';
const RELIC: Record<string, number> = { glasscannon: 1.5, whetstone: 1.3, clockwork: 1.25, overgrowth: 1.4, bloodmoon: 1.1, eye: 1.2, leyline: 1.15, midas: 1.2, conductor: 1.2, heartstone: 1.1, capitalism: 1.15, chainreaction: 1.2 };

export class Planner {
  spots = new Map<string, Spot[]>();
  private centre: Spot | null = null;
  /** what the wave before us would do to the towers as they stand: the share of the lives each kind would take, when it is more than a quarter in all */
  private dread = new Map<string, number>(); private looked = -1;
  private hard = 1;
  /** how many enemies a trial holds, against the usual (agree.mts) */
  size = 1;
  /** seconds over which they arrive (0: all at once, one behind the other), and how long the trial lasts after the last one has come */
  stream = 0; after = 22;
  constructor(private g: Game, readonly plan: Plan) {}
  private has = (k: string) => this.g.run.unlocked.has(k) && !this.g.run.banned.includes(k);
  private el(r: Role): ElementId | undefined { return r.e.find((e) => this.has(`element:${e}`)) ?? (['lightning', 'frost', 'fire', 'arcane'] as ElementId[]).find((e) => this.has(`element:${e}`)); }
  /** the job's tower as far as the parts at hand allow; a weapon not owned yet is stood in for by the nearest one */
  recipe(r: Role, slots: number): Recipe | null {
    const d = this.has(`delivery:${r.d}`) ? r.d : ({ nova: 'arc', mine: 'cannon', beam: 'bolt', prism: undefined } as Partial<Record<DeliveryId, DeliveryId>>)[r.d], e = this.el(r);
    if (!d || !e || !this.has(`delivery:${d}`)) return null;
    const own = (m: ModId) => this.has(`mod:${m}`) && !INERT[m]?.[d], order = this.runes.get(r) ?? r.mods.filter(own), mods = order.filter((m, i) => !INERT[m]?.[d] && mayTake(order.slice(0, i), m)).slice(0, slots);
    if (d === 'cannon' || d === 'bolt') mods.sort((a, b) => Number(a === 'split') - Number(b === 'split')); // what comes before Fracture rides on in the pieces
    const t = r.when && this.has(`when:${r.when}`) && this.has(`what:${r.what}`) && slots >= 3;
    return { delivery: d, element: e, mods, when: t ? r.when! : 'none', what: t ? r.what! : 'nova', ...(r.target ? { target: r.target } : {}) };
  }
  /** the order in which a job takes its runes. The plan's list is only what the player starts out with and leans to. From wave 4 on
   *  every rune at hand (a second copy too) is tried on the job's best tower, one slot after the other, by what it adds to the group */
  private runes = new Map<Role, ModId[]>(); private tried = '';
  private tryRunes() {
    const g = this.g, all = [...g.run.unlocked].filter((k) => k.startsWith('mod:') && this.has(k)).map((k) => k.slice(4) as ModId), key = `${all.length}/${Math.floor((g.run.wave + 1) / 5)}`;
    if (key === this.tried || g.run.wave < (WIDE ? 1 : 3)) return; this.tried = key;
    this.tune(); this.compareSets(); const now = this.asNow();
    for (const r of this.plan.roles) {
      const t = this.towers(r).sort((a, b) => b.damageDealt - a.damageDealt)[0]; if (!t) continue;
      const at = g.world.towers.indexOf(t), can = all.filter((m) => !INERT[m]?.[t.recipe.delivery]), put = (q: ModId[], m: ModId) => (m === 'split' ? [...q, m] : [...q.filter((x) => x !== 'split'), m, ...q.filter((x) => x === 'split')]);
      const value = (mods: ModId[]) => this.judge(now.map((c, k) => (k === at ? { ...c, recipe: { ...c.recipe, mods } } : c)));
      const have = [...t.recipe.mods] as ModId[], out: ModId[] = [...have]; let q = have;
      // runes once paid for stay in; only the open slots, and those the next levels open, are for choosing
      const lean = (m: ModId) => { const k = r.mods.indexOf(m); return k < 0 ? 0 : 0.015; };
      let v = new Map(can.filter((m) => mayTake(q, m)).map((m) => [m, value(put(q, m)) + lean(m) - (q.includes(m) ? 0.02 : 0)]));
      if (process.env.WHY) { const b = value(have); console.log(`TRIAL rune ${t.recipe.delivery} - ${can.map((m) => `${m}:${(v.get(m)! - lean(m) + (q.includes(m) ? 0.02 : 0) - b).toFixed(3)}`).join(' ')}`); }
      const slots = Math.max(t.stats.slots, Math.min(8, have.length + 2)), bare = process.env.TELL ? value(have) : 0;
      tell(() => `Runes tried on the level ${t.level} ${gun(t.recipe)} (${r.id}), which has ${runes(have)}: ${[...v].sort((a, b) => b[1] - a[1]).map(([m, x]) => `${runeName(m)} ${pts(x - bare)}`).join(', ')}.`);
      if (WIDE && slots >= out.length + 2 && v.size) { // two open slots: a rune that needs a partner shows only with it
        const top = [...v].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([m]) => m);
        let best: [ModId, ModId] | null = null;
        const one = put(q, top[0]), after = Math.max(...can.filter((m) => m !== top[0] && mayTake(q, m)).map((m) => this.sure(now.map((c, k) => (k === at ? { ...c, recipe: { ...c.recipe, mods: put(one, m) } } : c))) + lean(m)));
        let most = after + lean(top[0]) + 0.01;
        for (const a of top.slice(1)) for (const b of can) if (a !== b && b !== top[0] && mayTake(q, b)) { const x = this.sure(now.map((c, k) => (k === at ? { ...c, recipe: { ...c.recipe, mods: put(put(q, a), b) } } : c))) + lean(a) + lean(b); if (x > most) { most = x; best = [a, b]; } }
        if (best) { for (const m of best) { out.push(m); q = put(q, m); if (ONCE.on) v.delete(m); } }
      }
      while (out.length < slots && v.size) {
        const top = [...v].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([m]) => m), best = out.length === have.length ? top[0] : top.map((m) => [m, value(put(q, m)) + lean(m) - (q.includes(m) ? 0.02 : 0)] as const).sort((a, b) => b[1] - a[1])[0][0];
        out.push(best); q = put(q, best); if (ONCE.on || q.filter((x) => x === best).length >= 2) v.delete(best);
      }
      this.runes.set(r, [...out, ...[...v].sort((a, b) => b[1] - a[1]).map(([m]) => m).filter((m) => !out.includes(m))]);
      if (process.env.WHY) console.log(`  ${g.run.wave + 1} runes of ${r.id}: has ${have.join(',') || 'none'}, then ${this.runes.get(r)!.slice(have.length, have.length + 4).join(',')}`);
    }
  }
  /** once, after wave SETS (none: never): the best full set for the best tower of each job, and the best one that shares at most one rune with it.
   *  Two ways to build a weapon are a choice only when the second comes close */
  private compared = false;
  private compareSets() {
    if (!process.env.SETS || this.compared || this.g.run.wave < Number(process.env.SETS)) return; this.compared = true;
    const all = [...this.g.run.unlocked].filter((k) => k.startsWith('mod:') && this.has(k)).map((k) => k.slice(4) as ModId), now = this.asNow();
    for (const r of this.plan.roles) {
      const t = this.towers(r).sort((a, b) => b.damageDealt - a.damageDealt)[0]; if (!t) continue;
      const at = this.g.world.towers.indexOf(t), can = all.filter((m) => !INERT[m]?.[t.recipe.delivery]), n = Math.min(t.stats.slots, 5), empty = this.arena(now.map((c, k) => (k === at ? { ...c, recipe: { ...c.recipe, mods: [] } } : c)));
      const fill = (not: ModId[]) => { let q: ModId[] = [], v = empty; while (q.length < n) { let best: ModId | null = null, top = -1;
        for (const m of can) { if (q.includes(m) || (not.includes(m) && q.some((x) => not.includes(x)))) continue; const s = this.arena(now.map((c, k) => (k === at ? { ...c, recipe: { ...c.recipe, mods: [...q, m] } } : c))); if (s > top) { top = s; best = m; } }
        if (!best) break; q = [...q, best]; v = top; } return { q, v }; };
      const a = fill([]), b = fill(a.q);
      console.log(`SETS ${t.recipe.delivery} ${can.length} ${n} ${empty.toFixed(3)} ${a.q.join(',')} ${a.v.toFixed(3)} ${b.q.join(',')} ${b.v.toFixed(3)}`);
    }
  }
  private roleOf = new Map<number, Role>();
  private towers(r: Role) { return this.g.world.towers.filter((t) => this.roleOf.get(t.id) === r); }

  // ------------------------------------------------------------------ the killing ground
  /** the place all jobs are done around: where most road, of the most roads, lies within a gun's reach, past the middle of the way */
  private ground(): Spot {
    if (this.centre) return this.centre;
    const g = this.g; let best = -1, at: Spot = { x: 0, z: 0 };
    for (let x = -80; x <= 80; x += 4) for (let z = -80; z <= 80; z += 4) {
      let s = 0;
      for (const p of g.map.paths) { let n = 0; const m = p.pts.length / 2; for (let k = Math.floor(m * 0.35); k < m * 0.95; k += 3) if ((p.pts[k * 2] - x) ** 2 + (p.pts[k * 2 + 1] - z) ** 2 < 196) n++; s += Math.sqrt(n) + 0.8 * Math.sqrt(this.flight(p, x, z, 14)); }
      // a road whose flyers pass out of reach is a hole that costs lives every wave (The Coil, until 22 December)
      if (g.map.paths.some((p) => !this.flight(p, x, z, 14))) s *= 0.4;
      if (s > best) { best = s; at = { x, z }; }
    }
    return (this.centre = at);
  }
  /** how much of the flyers' straight way from this road's mouth to the gate lies within reach (as the arrows show it) */
  private flight(p: { pts: ArrayLike<number> }, x: number, z: number, reach: number) {
    const n = p.pts.length, x0 = p.pts[0], z0 = p.pts[1], x1 = p.pts[n - 2], z1 = p.pts[n - 1]; let c = 0;
    for (let k = 0.3; k <= 1; k += 0.02) if ((x0 + (x1 - x0) * k - x) ** 2 + (z0 + (z1 - z0) * k - z) ** 2 < reach * reach) c++;
    return c;
  }
  private spotFor(r: Role, d: DeliveryId): Spot | undefined {
    const g = this.g, key = r.where + d;
    if (!this.spots.has(key)) {
      const c = this.ground(), reach = Math.min(r.where === 'gun' ? 16 : 13, DELIVERIES[d].range * 0.85), out: (Spot & { s: number })[] = [];
      for (let x = -90; x <= 90; x += 3) for (let z = -90; z <= 90; z += 3) {
        const away = Math.hypot(x - c.x, z - c.z);
        if ((r.where !== 'far' && away > 26) || !g.canPlace(x, z)) continue;
        let s = 0;
        for (const p of g.map.paths) { const m = p.pts.length / 2; for (let k = r.where === 'far' ? Math.floor(m * 0.15) : 0; k < (r.where === 'far' ? m * 0.55 : m); k += 3) if ((p.pts[k * 2] - x) ** 2 + (p.pts[k * 2 + 1] - z) ** 2 < reach * reach) s++; if (r.where === 'gun') s += this.flight(p, x, z, reach); }
        if (r.where === 'feed') s = 30 - away; else if (r.where !== 'far') s *= 1 - away / 60;
        let way: number | undefined;
        if (d === 'wrecker' && s > 0) { // the line it can swing along decides: by a drop or on a bridge if there is one (the hand draws it red), and never one without room
          const l = [...g.world.wreckers.linesAt(-1, x, heightAt(g.map, x, z), z, DELIVERIES[d].range, compileRecipe({ delivery: d, element: 'arcane', mods: [], when: 'none', what: 'nova' }))].sort((a, b) => Number(b.edge) - Number(a.edge) || b.wide - a.wide)[0];
          if (!l) continue;
          way = l.key; s *= (l.edge ? 2.5 : 1) * Math.min(1, l.wide / 0.85);
        }
        if (s > 0) out.push({ x, z, s, way });
      }
      out.sort((a, b) => b.s - a.s);
      if (g.map.over !== null && r.where !== 'feed') { // a deck hides the road below it: count again what the best places really see
        for (const q of out.slice(0, 150)) {
          const see = sightFrom(g.map, q.x, heightAt(g.map, q.x, q.z), q.z, reach); let all = 0, on = 0;
          g.map.paths.forEach((p, i) => { for (let k = 0; k < p.pts.length / 2; k += 3) if ((p.pts[k * 2] - q.x) ** 2 + (p.pts[k * 2 + 1] - q.z) ** 2 < reach * reach) { all++; on += see[i][k]; } });
          q.s *= on / Math.max(1, all);
        }
        out.splice(0, out.length, ...out.slice(0, 150).sort((a, b) => b.s - a.s), ...out.slice(150));
      }
      this.spots.set(key, out);
    }
    return this.spots.get(key)!.find((s) => g.canPlace(s.x, s.z));
  }

  // ------------------------------------------------------------------ what the group does together
  private asNow(): Copy[] { const at = new Map(this.g.world.towers.map((t, k) => [t.id, k])); return this.g.world.towers.map((t) => ({ recipe: t.recipe, x: t.x, z: t.z, ...(t.recipe.delivery === 'wrecker' && { way: t.way }), level: t.level, specs: t.specs, cores: t.cores, targetMode: t.targetMode, link: at.get(t.link ?? -1) ?? -1 })); }
  /** the share of a slice of the next wave that these towers stop, 0..1: kinds count by what they would cost at the gate and by their health */
  arena(set: Copy[], hard = this.hard, change?: (w: World) => void, seed = 7): number {
    const g = this.g, plan = g.run.plan, w = new World(g.map, seed + g.run.wave) as any;
    w.gold = g.world.gold; w.lives = w.maxLives = 1e9;
    Object.assign(w.relics, g.world.relics); Object.assign(w.bonuses, g.world.bonuses); w.laws = [...g.world.laws]; w.surface.setBiome(g.map, g.biome); w.waveNo = g.run.wave + 1; w.march = plan.march ?? 1; w.lordMarch = plan.lord ?? 1;
    change?.(w);
    const ts: Tower[] = set.map((c) => { const t = w.placeTower(c.recipe, c.x, c.z); t.level = c.level; t.specs = c.specs; t.cores = c.cores; if (c.targetMode) t.targetMode = c.targetMode; if (c.way !== undefined) t.way = c.way; return t; });
    set.forEach((c, k) => { if (c.link !== undefined) ts[k].link = c.link >= 0 ? ts[c.link].id : -1; });
    w.recompileAll();
    for (const b of g.world.barricades) w.placeBarricade(b.x, b.z, b.hp);
    const total = plan.groups.reduce((n, q) => n + q.count, 0), slow = this.plan.roles.some((r) => r.d === 'prism'), M = (slow ? 30 : 70) * this.size /* bent shots are many */, c = this.ground();
    // health as launchWave() gives it: ogres and champions, juggernauts and warlords each have a factor of their own
    const health = (q: (typeof plan.groups)[number]) => (q.hpMul ?? plan.hpMul) * (q.hpMul !== undefined ? 1 : q.kind === 'juggernaut' ? 1 / plan.thin : q.kind === 'ogre' || (q.affix & AFFIX.champion) ? plan.heavyMul : 1) * (q.kind === 'boss' || q.kind === 'juggernaut' ? 1 + (plan.act - 1) * 1.5 : 1);
    const kinds = new Map<string, { kind: number; path: number; equip: number; affix: number; n: number; hp: number }>();
    for (const q of plan.groups) { const k = `${q.kind}/${q.path}/${q.equip ?? 0}`, o = kinds.get(k) ?? { kind: ENEMY_INDEX[q.kind], path: q.path, equip: q.equip ?? 0, affix: q.affix, n: 0, hp: health(q) }; o.n += q.count; kinds.set(k, o); }
    // what gathers for the next waves counts too, as far as the panel tells: kind, number and road
    for (const q of plan.gathers ?? []) { const k = `${q.kind}/${q.path}/soon`; kinds.set(k, { kind: ENEMY_INDEX[q.kind], path: q.path, equip: 0, affix: 0, n: q.count * 0.35, hp: plan.hpMul }); }
    const out: { i: number; full: number; v: number; s: number }[] = [], lane = new Map<number, number>();
    const start = g.map.paths.map((p) => { const m = p.pts.length / 2; let k = 0; while (k < m - 1 && (p.pts[k * 2] - c.x) ** 2 + (p.pts[k * 2 + 1] - c.z) ** 2 > 34 * 34) k += 2; return Math.max(6, (p.length * k) / m - 4); });
    const everyone = [...kinds.values()].sort((a, b) => ENEMY_TYPES[a.kind].speed - ENEMY_TYPES[b.kind].speed);
    const later: { t: number; o: (typeof everyone)[number]; hp: number; v: number }[] = [];
    for (const o of everyone) {
      const def = ENEMY_TYPES[o.kind], n = Math.max(1, Math.round((M * o.n) / total)), dread = 1 + 4 * (this.dread.get(def.kind) ?? 0);
      for (let k = 0; k < n; k++) {
        const at = lane.get(o.path) ?? 0; lane.set(o.path, at + 1);
        const hp = o.hp * hard, v = (o.n / n) * (def.lives + Math.sqrt(def.hp) / 4) * dread;
        if (this.stream) { later.push({ t: ((k + 0.5) / n) * this.stream, o, hp, v }); continue; } // every kind comes evenly over the whole time
        const i = w.spawn(o.kind, o.path, 0, hp, Math.max(2, start[o.path] - at * 0.3), o.equip); if (i < 0) continue;
        out.push({ i, full: w.eHp[i], v, s: w.eSerial[i] });
      }
    }
    const gone = new Map<number, number>(), leak = w.leak.bind(w); // through the gate, with this share of their health: not stopped, though no longer there
    w.leak = (i: number) => { gone.set(w.eSerial[i], w.eHp[i]); leak(i); };
    later.sort((a, b) => a.t - b.t); let next = 0;
    for (let k = 0; k < 40 * (this.stream + (slow ? Math.min(16, this.after) : this.after)); k++) {
      for (; next < later.length && later[next].t <= k / 40; next++) { const q = later[next], i = w.spawn(q.o.kind, q.o.path, 0, q.hp, start[q.o.path], q.o.equip); if (i >= 0) out.push({ i, full: w.eHp[i], v: q.v, s: w.eSerial[i] }); }
      w.tick(1 / 40); w.drain();
      if (!w.aliveCount && next >= later.length) break; }
    let got = 0, all = 0;
    for (const o of out) { all += o.v; const out = gone.get(o.s), lives = w.eAlive[o.i] && w.eSerial[o.i] === o.s; got += o.v * (out !== undefined && !process.env.OLDTRIAL /* as it was until 22 December: through the gate counted as stopped */ ? 0.5 * (1 - Math.max(0, Math.min(1, out / o.full))) : lives ? 0.8 * (1 - Math.max(0, Math.min(1, w.eHp[o.i] / o.full))) : 1); }
    if (!Number.isFinite(got / all) && !process.env.OLDTRIAL) throw new Error(`arena: ${got} of ${all}, ${out.length} enemies, hardness ${hard}`);
    return got / all;
  }
  /** four slices, for a choice that stays: a rune, a path, a Keystone. Agrees with whole real waves about as well as those agree with each other (agree.mts) */
  private judge(set: Copy[], change?: (w: World) => void) { return [7, 107, 207, 307].reduce((n, seed) => n + this.arena(set, this.hard, change, seed) / 4, 0); }
  /** two slices, for a purchase */
  private sure(set: Copy[], change?: (w: World) => void) { return (this.arena(set, this.hard, change) + this.arena(set, this.hard, change, 107)) / 2; }
  /** make the slice hard enough that the towers stop about half of it: only then do better ones show.
   *  Bounded: bursting ice and falls take a share of the full health however much there is. Much above the limit only they would count, and no other tower would seem worth buying */
  private tune(set?: Copy[]) { for (let k = 0; k < 9; k++) { const s = this.arena(set ?? this.asNow()); if (s > 0.62) this.hard *= s > 0.85 ? 3 : 1.7; else if (s < 0.35) this.hard /= s < 0.15 ? 3 : 1.7; else break; } this.hard = Math.max(1e-3, Math.min(300, this.hard)); }

  /** the wave panel read by someone who knows the game: the coming wave played once, whole, against the towers as they stand */
  look() {
    const g = this.g, r = g.run, n = r.wave + 1; if (this.looked === n || process.env.NOLOOK || !g.world.towers.length) return; this.looked = n; this.dread.clear();
    const was = (globalThis as any).localStorage, m = new Map<string, string>(); // a copy of the run by way of its save; nothing of it is kept
    (globalThis as any).localStorage = { getItem: (k: string) => m.get(k) ?? was.getItem(k), setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } };
    try {
      g.autosave(); const h = new Game(); if (!h.loadSave()) throw new Error('look: no copy of the run');
      const w = h.world as any, lost = new Map<string, number>(), leak = w.leak.bind(w); h.run.phase = 'build'; h.run.draft = null; w.lives = w.maxLives = 1e9;
      w.leak = (i: number) => { const k = ENEMY_TYPES[w.eType[i]].kind, b = w.lives; leak(i); lost.set(k, (lost.get(k) ?? 0) + b - w.lives); };
      h.startWave(); for (let t = 0; t < 200 && h.run.phase === 'wave'; t += 1 / 40) { h.update(1 / 40); w.drain(); }
      const all = [...lost.values()].reduce((a, b) => a + b, 0), share = all / g.world.lives;
      if (share > 0.25) for (const [k, v] of lost) if (v > 0) this.dread.set(k, v / all);
      tell(() => `Looks at wave ${n}: as things stand it would take ${Math.round(all)} of ${g.world.lives} lives${all ? ` (${[...lost].filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${Math.round(v)}`).join(', ')})` : ''}.${this.dread.size ? ' Buys against these first, and takes no card that costs lives.' : ''}`);
    } finally { (globalThis as any).localStorage = was; }
  }

  // ------------------------------------------------------------------ cards
  private wanted = new Map<string, number>();
  /** what a card is worth: weapons, elements and triggers by the plan, a modifier by trying it on the towers that stand. No list says which runes are any good, or the others would never be seen */
  private want(id: string): number {
    const [cat, x] = id.split(':') as [string, ModId], now = this.asNow();
    if (cat !== 'mod' || this.plan.fixed || !now.length) return this.wish(id);
    const key = `${this.g.run.wave}/${id}`, was = this.wanted.get(key); if (was !== undefined) return was;
    if (![...this.wanted.keys()].some((k) => k.startsWith(`${this.g.run.wave}/`))) this.tune();
    const base = this.judge(now); let gain = 0;
    for (const r of this.plan.roles) {
      const t = this.towers(r).sort((a, b) => b.damageDealt - a.damageDealt)[0]; if (!t || INERT[x]?.[t.recipe.delivery] || !mayTake(t.recipe.mods, x)) continue;
      const at = this.g.world.towers.indexOf(t); gain = Math.max(gain, this.judge(now.map((c, k) => (k === at ? { ...c, recipe: { ...c.recipe, mods: x === 'split' ? [...c.recipe.mods, x] : [x, ...c.recipe.mods] } } : c))) - base);
    }
    if (WIDE) gain = Math.max(gain, this.further(x, now));
    const v = 0.3 * Math.min(1, this.wish(id)) + Math.min(1.3, 10 * gain); this.wanted.set(key, v); return v;
  }
  /** what a rune adds on a tower that could be bought now, and beyond what its partner adds alone on the best tower that stands */
  private further(x: ModId, now: Copy[]): number {
    const g = this.g, w = g.world, put = (q: ModId[], m: ModId) => (m === 'split' ? [...q, m] : [m, ...q]), all = [...g.run.unlocked].filter((k) => k.startsWith('mod:') && this.has(k)).map((k) => k.slice(4) as ModId);
    let gain = 0;
    for (const r of this.plan.roles) {
      const mine = this.towers(r), fresh = mine.length < r.max ? this.recipe(r, 1) : null;
      if (mine.length || !fresh || INERT[x]?.[fresh.delivery] || g.towerPrice(fresh) > w.gold * 1.5) continue;
      const spot = this.spotFor(r, fresh.delivery); if (!spot) continue;
      const add = (mods: ModId[]): Copy[] => [...now, { recipe: { ...fresh, mods }, x: spot.x, z: spot.z, way: spot.way, level: 3, targetMode: r.target }];
      gain = Math.max(gain, this.judge(add(put(fresh.mods, x))) - this.judge(add(fresh.mods)));
    }
    const t = [...w.towers].filter((q) => !INERT[x]?.[q.recipe.delivery]).sort((a, b) => b.damageDealt - a.damageDealt)[0];
    if (t) {
      const at = w.towers.indexOf(t), having = (mods: ModId[]) => now.map((c, k) => (k === at ? { ...c, recipe: { ...c.recipe, mods } } : c));
      for (const m of all.filter((q) => q !== x && !t.recipe.mods.includes(q) && !INERT[q]?.[t.recipe.delivery]).slice(-3)) { const mods = put(t.recipe.mods, m); gain = Math.max(gain, this.judge(having(put(mods, x))) - this.judge(having(mods)) - 0.005); }
    }
    return gain;
  }
  /** the first choice of a run: every satchel on the plan's two main weapons, half grown, against the first wave made hard enough to tell them apart */
  private satchel() {
    const g = this.g, cards = g.run.draft as { kind: 'satchel'; id: string }[], sites = this.plan.roles.map((r) => ({ r, bare: this.recipe(r, 0) })).filter((q) => q.bare).sort((a, b) => b.r.share - a.r.share).slice(0, 2)
      .map((q) => ({ ...q, spot: this.spotFor(q.r, q.bare!.delivery) })).filter((q) => q.spot);
    const set = (mods: ModId[]): Copy[] => sites.map((q) => ({ recipe: { ...q.bare!, mods: mods.filter((m) => !INERT[m]?.[q.bare!.delivery]).sort((a, b) => Number(a === 'split') - Number(b === 'split')) }, x: q.spot!.x, z: q.spot!.z, way: q.spot!.way, level: 5, targetMode: q.r.target }));
    this.hard = 1; this.tune(set([]));
    const worth = cards.map((c) => this.judge(set(c.id.split('+') as ModId[]))), best = worth.indexOf(Math.max(...worth)), got = cards[best].id.split('+') as ModId[];
    const own = g.ownRunes().map((m) => ({ m, v: this.judge(set([...got, m])) + (this.wish(`mod:${m}`) > 0 ? 0.02 : 0) })).sort((a, b) => b.v - a.v); // one of its own as a fourth
    if (own.length) { g.pickOwn(own[0].m); got.push(own[0].m); }
    for (const r of this.plan.roles) { // which of them goes first into which weapon
      const q = sites.find((s) => s.r === r), k = q ? sites.indexOf(q) : -1, bare = set([]);
      const alone = new Map(got.map((m) => [m, k < 0 ? r.mods.includes(m) ? 1 : 0 : this.sure(bare.map((c, i) => (i === k ? { ...c, recipe: { ...c.recipe, mods: INERT[m]?.[c.recipe.delivery] ? [] : [m] } } : c)))]));
      this.runes.set(r, [...got].sort((a, b) => alone.get(b)! - alone.get(a)!));
    }
    this.hard = 1; const say = (id: string) => id.split('+').map((m) => runeName(m as ModId)).join(', ');
    tell(() => `Takes the satchel with ${say(cards[best].id)}, out of ${cards.map((c, i) => `${say(c.id)} (${worth[i].toFixed(2)})`).join('; ')}. The number is the share of a hard first wave its two main weapons stop with it.${own.length ? ` Adds ${runeName(own[0].m)} of its own, out of ${own.map((o) => `${runeName(o.m)} (${o.v.toFixed(2)})`).join(', ')}.` : ''}`);
    g.chooseDraft(best);
  }
  private wish(id: string): number { // how much the plan wants a part, 0 when it has no use for it
    const [cat, x] = id.split(':'); let v = 0; const all = this.plan.roles.reduce((n, r) => n + r.share, 0);
    for (const r of this.plan.roles) {
      const p = r.share / all;
      if (cat === 'mod') { const k = r.mods.indexOf(x as ModId); if (k >= 0 && !INERT[x as ModId]?.[r.d]) v += p * (1.6 - 0.2 * k); }
      if (cat === 'delivery' && r.d === x) v += 1.2 * p + 0.6;
      if (cat === 'element' && r.e[0] === x) v += 1.2 * p + 0.6;
      if (cat === 'when' && r.when === x) v += 0.5; if (cat === 'what' && r.what === x) v += 0.4;
    }
    if (!v && cat === 'mod' && ['overcharge', 'rapid', 'multishot'].includes(x)) v = 0.4;
    return v;
  }
  private score(c: any): number {
    const r = this.g.run, w = this.g.world;
    if (this.dread.size && ((c.kind === 'road' && c.id === 'forge') || (c.kind === 'event' && c.id === 'altar') || (c.kind === 'relic' && c.id === 'glasscannon'))) return -1;
    if (c.kind === 'part') return (this.has(c.id) ? 0 : this.want(c.id)) + (c.also ? 0.6 * this.want(c.also) : 0);
    if (c.kind === 'relic') return (RELIC[c.id] ?? 0.9) - 0.7 + (this.plan.relics?.includes(c.id) ? 0.4 : 0);
    if (c.kind === 'gold') return 0.3; if (c.kind === 'integrity') return w.lives < w.maxLives * 0.45 ? 0.8 : 0.1;
    if (c.kind === 'ability') return 0.2;
    if (c.kind === 'road') return c.id === 'forge' ? (process.env.NOFORGE || w.lives < w.maxLives * 0.8 ? 0.6 : 2) : c.id === 'ember' ? 0.8 : c.id === 'hollow' ? 0.7 : c.id === 'bones' ? 1 : 0.5;
    if (c.kind === 'event') return c.id === 'tithe' ? (w.gold < 250 && w.towers.length > 3 ? 1.2 : 0.1) : c.id === 'altar' ? (w.lives > w.maxLives * 0.75 && !process.env.NOALTAR ? 0.5 : 0) : 0.1;
    return 0;
  }
  draft() {
    if (this.g.run.draft![0]?.kind === 'satchel') return this.satchel();
    this.look();
    const g = this.g, r = g.run, top = () => Math.max(...r.draft!.map((c) => this.score(c)));
    while (top() < 0.45 && g.canReroll() && g.rerollCost() <= 50 && g.world.gold > g.rerollCost() * 4) { g.reroll(); }
    let best = 0; r.draft!.forEach((c, i) => { if (this.score(c) > this.score(r.draft![best])) best = i; });
    tell(() => `Reward for wave ${r.spoilWave}: takes ${cardName(r.draft![best])}, out of ${r.draft!.map((c) => `${cardName(c)} (${this.score(c).toFixed(1)})`).join(', ')}. The number is what it is worth to the plan.`);
    g.chooseDraft(best);
  }
  keystone() {
    const g = this.g, offer = g.run.keystoneOffer!, now = this.asNow();
    if (now.length) this.tune();
    const base = now.length ? this.judge(now) : 0, score = (id: string) => {
      const c = CORE_BY_ID[id], like = this.plan.keystones?.includes(id) ? 0.04 : 0;
      if (c.kind === 'law') { // it must not take a part the plan stands on
        if (this.plan.roles.some((r) => { const q = this.recipe(r, 3); return q && turnRecipe(c, q) !== q; })) return -1;
        return now.length ? this.judge(now, (w) => { w.laws = [...w.laws, id]; c.swear?.(w); }) - base + like : like;
      }
      const fit = now.map((t, k) => ({ t, k })).filter(({ t }) => (t.cores?.length ?? 0) < CORE_SLOTS && (!c.fits || c.fits(t.recipe))).sort((a, b) => b.t.level - a.t.level)[0];
      return fit ? this.judge(now.map((t, k) => (k === fit.k ? { ...t, cores: [...(t.cores ?? []), id] } : t))) - base + like : -0.5;
    };
    const v = offer.map(score);
    tell(() => `Keystone: takes ${CORE_BY_ID[offer[v.indexOf(Math.max(...v))]].name}, out of ${offer.map((id, k) => `${CORE_BY_ID[id].name} (${pts(v[k])})`).join(', ')}. The number is how much more of the trial it stops, in points of 100, with 4 for one the plan likes.`);
    g.chooseKeystone(v.indexOf(Math.max(...v)));
  }

  // ------------------------------------------------------------------ the shop
  private care() { // what costs nothing: paths, Keystones, targets
    const g = this.g, w = g.world;
    for (const t of w.towers) {
      const r = this.roleOf.get(t.id); if (!r) continue;
      for (let tier; (tier = pendingSpecTier(t.level, t.specs)) >= 0;) { const had = t.specs?.length ?? 0; g.chooseSpec(t.id, this.path(t, r, tier)); if ((t.specs?.length ?? 0) === had) g.chooseSpec(t.id, ['barrage', 'ruin', 'apotheosis'][tier]); if ((t.specs?.length ?? 0) === had) break; }
    }
    for (const [id, n] of Object.entries(g.run.cores)) for (let c = 0; c < (n as number); c++) {
      const fit = w.towers.filter((t) => (t.cores?.length ?? 0) < CORE_SLOTS && !t.cores?.includes(id) && (!CORE_BY_ID[id].fits || CORE_BY_ID[id].fits!(t.recipe))).sort((a, b) => b.level - a.level || b.damageDealt - a.damageDealt)[0];
      if (fit) g.socketCore(fit.id, id);
    }
  }
  /** the path that does most here for this tower; the plan's own unless another is clearly better */
  private path(t: Tower, r: Role, tier: number): string {
    if (this.plan.fixed) return r.specs[tier];
    const now = this.asNow(), at = this.g.world.towers.indexOf(t); this.tune();
    const open = specsForTier(tier, t.recipe.delivery);
    let best = r.specs[tier], top = -1; const base = process.env.WHY || process.env.TELL ? this.judge(now) : 0, said: string[] = [];
    for (const s of open) { const v = this.judge(now.map((c, k) => (k === at ? { ...c, specs: [...(c.specs ?? []), s.id] } : c))) + (s.id === r.specs[tier] ? 0.03 : 0); said.push(`${s.id}:${(v - base - (s.id === r.specs[tier] ? 0.03 : 0)).toFixed(3)}`); if (v > top) { top = v; best = s.id; } }
    tell(() => `Path for the level ${t.level} ${gun(t.recipe)}: ${SPEC_BY_ID[best]?.name}. Tried ${open.map((s, k) => `${s.name} ${said[k].split(':')[1]}`).join(', ')}.`);
    if (process.env.WHY) console.log(`TRIAL path ${t.recipe.delivery} ${tier} ${said.join(' ')}`); // what every choice added to the group, for the tables of job.mjs
    if (process.env.WHY) console.log(`  ${this.g.run.wave + 1} path ${r.id}: ${best}${best === r.specs[tier] ? '' : ` rather than ${r.specs[tier]}`}`);
    return best;
  }
  /** what could be done next for one job: the modifiers an open slot waits for, another tower of it, or levels up to the next path */
  private options(r: Role): Step[] {
    const g = this.g, w = g.world, mine = this.towers(r), at = (t: Tower) => w.towers.indexOf(t), out: Step[] = [];
    let fresh = this.recipe(r, 3); if (!fresh) return out;
    // plain to begin with: two towers that stand beat one that is perfect, and the modifiers follow
    for (let n = 2, most = w.gold * (w.towers.length < 1 ? 0.55 : 1); n >= 0 && w.towers.length < 5 && g.towerPrice(fresh) > most; n--) fresh = this.recipe(r, n)!;
    const first = fresh, spot = mine.length < r.max ? this.spotFor(r, first.delivery) : undefined;
    if (spot) out.push({ r, what: `new[${first.mods}]`, cost: g.towerPrice(first), then: (now) => [...now, { recipe: first, x: spot.x, z: spot.z, way: spot.way, level: 1, targetMode: r.target }],
      go: () => { g.run.blueprints[0] = first; const t = g.placeTower(first, spot.x, spot.z); if (t && spot.way !== undefined) t.way = spot.way; if (t) this.roleOf.set(t.id, r); else this.spots.delete(r.where + first.delivery); } });
    for (const t of mine) {
      const want = this.recipe(r, Math.max(t.stats.slots, t.recipe.mods.length)); if (!want) continue;
      const count = (q: Recipe, m: ModId) => q.mods.filter((x) => x === m).length;
      const some = { ...want, mods: [...t.recipe.mods] }; for (const m of want.mods) if (some.mods.length < t.recipe.mods.length + 1 && count(want, m) > count(some, m)) some.mods.push(m);
      for (const to of want.mods.length > t.recipe.mods.length + 1 && some.mods.length <= want.mods.length ? [want, some] : [want]) if (want.delivery !== t.recipe.delivery || want.element !== t.recipe.element || want.when !== t.recipe.when || want.mods.some((m) => count(want, m) > count(t.recipe, m)))
        out.push({ r, what: `rework${t.level}[${t.recipe.mods}]>[${to.mods}]`, cost: g.reforgePrice(t, to), go: () => { g.reforge(t.id, to); if (want.target) t.targetMode = want.target; }, then: (now) => now.map((c, k) => (k === at(t) ? { ...c, recipe: { ...to, element2: t.recipe.element2 } } : c)) });
    }
    // levels go to one tower at a time: the one nearest its next path, the strongest of those
    const ups = mine.filter((t) => t.level < 10).sort((a, b) => ((3 - (a.level % 3)) % 3) - ((3 - (b.level % 3)) % 3) || b.level - a.level).slice(0, 2);
    for (const t of ups) {
      let to = t.level + 1, cost = g.levelCost(t); while (to < 9 && to % 3 && cost + Math.round(36 * to ** 1.3) <= w.gold) { cost += Math.round(36 * to ** 1.3); to++; }
      const tier = to % 3 === 0 ? to / 3 - 1 : -1, specs = tier >= 0 && (t.specs?.length ?? 0) === tier ? [...(t.specs ?? []), r.specs[tier]] : t.specs;
      out.push({ r, what: `level ${t.level}>${to}`, cost, go: () => { while (t.level < to && w.gold >= g.levelCost(t)) g.buyLevel(t.id); }, then: (now) => now.map((c, k) => (k === at(t) ? { ...c, level: to, specs } : c)) });
    }
    return out;
  }
  build() {
    const g = this.g, w = g.world, r = g.run;
    for (const t of w.towers) if (!this.roleOf.has(t.id)) { const role = this.plan.roles.find((q) => q.d === t.recipe.delivery); if (role) this.roleOf.set(t.id, role); }
    this.look(); this.care();
    // a Smelter pays for itself in about four waves: early, once the first towers stand
    const smelt = () => { if (r.wave >= 1 && r.wave <= 8 && w.smelters.length < Math.min(this.plan.smelters ?? 2, r.wave) && w.towers.length >= 2 && w.gold >= g.smelterCost() + 60) { for (let x = -88; x <= 88; x += 4) for (let z = -88; z <= 88; z += 4) if (Math.hypot(x - this.ground().x, z - this.ground().z) > 30 && g.canPlace(x, z) && g.placeSmelter(x, z)) return; } };
    smelt();
    if (!this.plan.fixed) this.tryRunes();
    // every purchase by trial against the next wave: what the group gains for its price, with a thumb on the scale for the plan's shares
    const all = this.plan.roles.reduce((n, q) => n + q.share, 0);
    for (let guard = 0; guard < 30; guard++) {
      this.care();
      const steps = this.plan.roles.flatMap((q) => this.options(q)); if (!steps.length) break;
      const total = Math.max(1, w.towers.reduce((n, t) => n + g.invested(t), 0));
      if (w.towers.length) this.tune();
      const now = this.asNow(), base = now.length ? this.sure(now) : 0;
      const thumb = steps.map((s) => { const has = this.towers(s.r).reduce((n, t) => n + g.invested(t), 0) / total; return Math.min(2.5, s.r.share / all / Math.max(0.05, has)); });
      // what clearly makes the group worse in the trial (more than the dice do) is not bought, however much the plan wants it
      // every step by one slice, the six most promising by a second one
      const first = now.length ? this.arena(now) : 0, gain = steps.map((s) => (s.cost > w.gold * 1.7 ? -1 : this.arena(s.then(now)) - first));
      const worth = (k: number) => (gain[k] < -0.03 ? 0 : (Math.max(0.004, gain[k]) * (0.5 + 0.5 * thumb[k]) + 0.02 * thumb[k]) / Math.max(60, steps[k].cost));
      const near = steps.map((_, k) => k).filter((k) => gain[k] > -0.06 && steps[k].cost <= w.gold * 1.7).sort((a, b) => worth(b) - worth(a)).slice(0, 6);
      for (const k of near) gain[k] = (gain[k] + first + this.arena(steps[k].then(now), this.hard, undefined, 107)) / 2 - base;
      const rate = steps.map((_, k) => (near.includes(k) ? worth(k) : 0));
      const order = steps.map((s, k) => ({ s, v: rate[k] })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
      if (process.env.WHY === '2') console.log(`   [${r.wave + 1}] gold ${w.gold} base ${base.toFixed(3)} x${this.hard.toFixed(1)}`, steps.map((s, k) => `${s.r.id} ${s.cost} ${'' } ${(rate[k] * 1e4).toFixed(2)} ${s.what}`).join(' | '));
      let pick = order[0]; if (!pick) break;
      const purse = this.plan.id === 'hoard' ? w.gold - total * 0.7 : w.gold; if (purse < pick.s.cost && purse < w.gold) break;
      if (pick.s.cost > w.gold) { const other = order.find((x) => x.s.cost <= w.gold); if (!other || (other.v < pick.v * 0.35 && pick.s.cost < w.gold * 1.6)) break; pick = other; }
      const added = gain[steps.indexOf(pick.s)], second = order.find((x) => x !== pick);
      const before = w.gold; pick.s.go(); if (w.gold >= before) { if (process.env.WHY) console.log('refused', r.wave, pick.s.r.id, pick.s.cost, w.gold); break; }
      tell(() => `Buys for ${pick.s.r.id}: ${pick.s.what.replace(/\[([^\]]*)\]/g, (_, m) => ` [${runes(m.split(',').filter(Boolean))}]`)}, ${Math.round(before - w.gold)} gold, ${pts(added)} points${second ? `; next best was ${second.s.r.id} ${second.s.what.split('[')[0].trim()} for ${second.s.cost}` : ''}. ${Math.round(w.gold)} gold left.`);
      if (process.env.WHY) console.log(`  ${r.wave + 1} ${pick.s.r.id} for ${pick.s.cost}, stops ${base.toFixed(2)} at x${this.hard.toFixed(1)}`);
    }
    this.absorb(); this.aim();
  }
  private usual = new Map<number, TargetMode>();
  /** flyers are the danger: the quick guns shoot at them first, one gun after the other, as long as the trial finds it better; after that wave they go back */
  private aim() {
    const ts = this.g.world.towers; for (const [id, m] of this.usual) { const t = ts.find((q) => q.id === id); if (t) t.targetMode = m; } this.usual.clear();
    if (!ENEMY_TYPES.some((e) => e.flying && this.dread.has(e.kind)) || !ts.length) return;
    this.tune(); let base = this.sure(this.asNow());
    for (const t of [...ts].filter((q) => ['bolt', 'arc', 'beam', 'cannon'].includes(q.recipe.delivery) && q.targetMode !== 'air').sort((a, b) => b.level - a.level).slice(0, 6)) {
      const was = t.targetMode; t.targetMode = 'air'; const v = this.sure(this.asNow());
      if (v > base + 0.005) { tell(() => `Sets the level ${t.level} ${gun(t.recipe)} to shoot at flyers first, ${pts(v - base)} points.`); this.usual.set(t.id, was); base = v; } else t.targetMode = was;
    }
  }
  /** late, with every tower grown: a small one goes into a big one when the field shows it is worth it */
  private absorb() {
    const g = this.g, w = g.world;
    if (w.gold < 500 || g.run.banned.includes('act:graft') || w.towers.some((t) => t.level < 9)) return;
    this.tune(); const now = this.asNow(), base = this.arena(now), ts = w.towers;
    let best = 0.02, go: [number, number] | null = null;
    const a = [...ts].sort((x, y) => y.damageDealt - x.damageDealt)[0], small = [...ts].sort((x, y) => x.damageDealt - y.damageDealt).slice(0, 2);
    for (const b of small) if (b !== a && a.recipe.delivery !== 'prism' && !a.recipe.element2) { const m = mergeTowers(a, b), v = this.arena(now.map((c, k) => (ts[k] === a ? { ...c, recipe: m.recipe, level: m.level, cores: m.cores } : c)).filter((_, k) => ts[k] !== b).map((c) => ({ ...c, link: undefined }))) - base; if (v > best) { best = v; go = [a.id, b.id]; } }
    if (go) { g.graft(go[0], go[1]); }
  }
}
export { RELIC_BY_ID };
