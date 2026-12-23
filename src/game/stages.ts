// What the player has met so far. Everything in the battle view asks open(game, id) before it is drawn or answers a key:
// what is not open is absent, never grey. Tools open one at a time: by the levels (game/levels.ts), or inside a first
// long siege at the wave where they help (SIEGE). Tests, bots and anybody who played before this existed have it all.
import type { Game } from './game';
import type { PowerId, SpellId } from './powers';
import type { Recipe } from '../sim/components';
import type { Tower } from '../sim/types';
import { ALL_PART_IDS, STARTER_PARTS, saveMeta, type Meta } from './run';
import { openRewards, prog } from './meta';
import { pendingSpecTier } from '../sim/specs';
import { pathPoint } from '../sim/map';
import { toAim } from '../sim/components';

export type StepId =
  | 'upgrade' | 'move' | 'report' | 'forge' | 'lightning' | 'cannon' | 'tesla' | 'harpoon' | 'frost' | 'gravity' | 'prism'
  | 'modifier' | 'slots' | 'bonus' | 'aim' | 'overclock' | 'experiments' | 'spec' | 'keystones'
  | 'barricade' | 'militia' | 'smelter' | SpellId
  | 'siege' | 'drafts' | 'gear' | 'greed' | 'crossroads' | 'goals' | 'foundry' | 'daily' | 'maps';

/** what the button on the unlock card does */
export type StepUse = { power: PowerId } | { card: true } | { forge: 'delivery' | 'element' | 'mod' | 'trigger' };
export interface Step {
  name: string;
  /** baked icon (ui/icon-names.ts) and the colour field behind it (ui/hud.css .f-*) */
  ico: string; field: string;
  /** one sentence a new player understands. Empty: it opens without a word */
  line: string;
  use?: StepUse; button?: string;
  /** starting runes this brings, and the ready-made tower it puts in the rack */
  parts?: string[]; card?: Recipe;
  /** the first one costs nothing, so it can be tried at once */
  free?: boolean;
}
const tower = (delivery: Recipe['delivery'], element: Recipe['element'], mods: Recipe['mods'] = []): Recipe => ({ delivery, element, mods, when: 'none', what: 'nova' });
const quiet = (name: string, ico = '', field = 'stone'): Step => ({ name, ico, field, line: '' });

export const STEPS: Record<StepId, Step> = {
  upgrade: { name: 'Upgrades', ico: 'speed', field: 'stone', line: 'Click a tower, then Upgrade. It hits harder and shoots faster.' },
  move: quiet('Move'),
  report: quiet('Report'),
  forge: { name: 'The Forge', ico: 'forge', field: 'fire', line: 'Here you choose what a tower shoots.', use: { forge: 'element' }, button: 'Open the Forge' },
  lightning: { name: 'Lightning', ico: 'e-lightning', field: 'lightning', line: 'It jumps to the next enemy and ignores armour.', use: { card: true }, button: 'Build one', parts: ['element:lightning'], card: tower('bolt', 'lightning') },
  cannon: { name: 'Siege Orb', ico: 'd-cannon', field: 'fire', line: 'One heavy shot every 3 seconds. It throws a whole crowd into the air.', use: { card: true }, button: 'Build one', parts: ['delivery:cannon'], card: tower('cannon', 'fire') },
  tesla: { name: 'Tesla Coil', ico: 'd-arc', field: 'lightning', line: 'Short reach, but every bolt leaps through a crowd.', use: { card: true }, button: 'Build one', parts: ['delivery:arc'], card: tower('arc', 'lightning') },
  harpoon: { name: 'Harpoon Gun', ico: 'd-harpoon', field: 'fire', line: 'One huge blow every 2 seconds for the toughest enemy. Build it before a Warlord comes.', use: { card: true }, button: 'Build one', parts: ['delivery:harpoon'], card: tower('harpoon', 'fire') },
  frost: { name: 'Frost', ico: 'e-frost', field: 'frost', line: 'It slows enemies, then freezes them. A frozen enemy shatters under a heavy blow.', use: { card: true }, button: 'Build one', parts: ['element:frost'], card: tower('cannon', 'frost') },
  gravity: { name: 'Gravity', ico: 'e-gravity', field: 'gravity', line: 'It throws enemies about. Beside a bridge it throws them into the chasm.', use: { card: true }, button: 'Build one', parts: ['element:gravity'], card: tower('cannon', 'gravity') },
  prism: { name: 'Prism', ico: 'd-prism', field: 'frost', line: 'It never shoots. Other towers shoot through it, and their shots come out stronger.', use: { card: true }, button: 'Build one', parts: ['delivery:prism'], card: tower('prism', 'frost') },
  modifier: { name: 'Runes', ico: 'm-split', field: 'arcane', line: 'A rune in a tower changes how it shoots. For now one fits in each tower.', use: { forge: 'mod' }, button: 'Fit one', parts: ['mod:multishot', 'mod:split', 'mod:rapid', 'mod:pierce'] },
  slots: { name: 'More rune slots', ico: 'reforge', field: 'arcane', line: 'A tower takes three runes now. Runes work together.', use: { forge: 'mod' }, button: 'Open the Forge', parts: ['mod:multishot', 'mod:chain', 'mod:explosive'] },
  bonus: { name: 'Bonus effects', ico: 'w-kill', field: 'arcane', line: 'A tower can cast a small spell for free, for example each time it kills.', use: { forge: 'trigger' }, button: 'Add one', parts: ['when:kill', 'when:hit', 'what:nova', 'what:recast', 'what:chain'] },
  aim: { name: 'Aim', ico: 'target', field: 'stone', line: 'Click a tower and press T, or open More and click Aim: choose whom it shoots first.' },
  overclock: { name: 'Overclock', ico: 'overclock', field: 'fire', line: 'Click a tower and press O, or open More: it shoots twice as fast, until it overheats.' },
  experiments: { name: 'Absorb and Mutate', ico: 'absorb', field: 'poison', line: 'One tower takes another in and grows. Or give one a strange power. Neither can be undone.', use: { power: 'absorb' }, button: 'Absorb one' },
  spec: { name: 'Specialise', ico: 'spec', field: 'gold', line: 'A tower at level 3 chooses what it becomes, for free. Click the one with the gold ring.' },
  keystones: { name: 'Keystones', ico: 'core', field: 'gold', line: 'Strong stones that waves and champions leave behind. Each has a price.' },
  barricade: { name: 'Barricade', ico: 'palisade', field: 'build', line: 'Enemies stop to break it down while your towers shoot.', use: { power: 'barricade' }, button: 'Place one, free', free: true },
  militia: { name: 'Militia', ico: 'militia', field: 'build', line: 'Three spearmen hold a road. When they fall, they come back.', use: { power: 'post' }, button: 'Post them, free', free: true },
  smelter: { name: 'Smelter', ico: 'smelter', field: 'build', line: 'It costs gold now and pays you gold after every wave.', use: { power: 'smelter' }, button: 'Build one' },
  zero: { name: 'Freeze', ico: 'a-zero', field: 'frost', line: 'It stops a whole crowd for 4 seconds. Kills fill your mana, and spells use it.' },
  tempest: { name: 'Tempest', ico: 'a-tempest', field: 'lightning', line: 'Lightning through 120 enemies at once.' },
  singularity: { name: 'Collapse', ico: 'a-singularity', field: 'gravity', line: 'It drags a crowd together and throws it away. Use it beside a bridge.' },
  meteorstorm: { name: 'Meteor Storm', ico: 'a-meteorstorm', field: 'fire', line: 'Twelve meteors on one spot. They hurt even a Warlord, and they break wards.' },
  siege: quiet('The Long Siege', 'swords', 'gold'),
  drafts: quiet('Reward cards', 'treasure'), gear: quiet('Gear'), greed: quiet('Greed', 'greed'), crossroads: quiet('Crossroads'), goals: quiet('Goals', 'achievement'),
  foundry: quiet('The Foundry', 'foundry'), daily: quiet('Daily Rite', 'daily'), maps: quiet('Battlefields'),
};
export const ALL_STEPS = Object.keys(STEPS) as StepId[];

/** a first long siege opens what the levels did not, before wave n at the earliest, and only what helps there: one card every second wave.
 *  What has a card opens one at a time (siegeSteps), so it is explained the moment it is there */
export const SIEGE: [before: number, steps: StepId[]][] = [
  [1, ['upgrade', 'move', 'siege']], [2, ['tesla', 'cannon']], [3, ['lightning', 'forge', 'drafts']], [4, ['modifier', 'barricade']],
  [6, ['harpoon', 'gear']], [9, ['zero', 'frost']], [11, ['slots']], [13, ['meteorstorm']], [16, ['militia']],
];
/** the rest waits for the second siege, or for the battles further down the road */
export const SECOND: typeof SIEGE = [
  [2, ['smelter']], [6, ['keystones']], [8, ['bonus']], [10, ['tempest']], [12, ['singularity']], [14, ['prism']], [16, ['aim']], [17, ['overclock']], [18, ['experiments']],
];
/** and once it is over, won or lost: the place where Essence is spent. Goals, battlefields, Greed and the Crossroads come with everything else */
const AFTER: StepId[] = ['foundry'];
/** sieges after which nothing is held back any more */
const SIEGES = 2;

export const everything = (m: Meta): boolean => { const s = prog(m).steps; return !s || s.includes('all'); };
/** may the player see and use this? In a level the level decides, else what they have met */
export function open(g: Game, id: StepId): boolean {
  const r = g.run;
  if (r?.level) return r.steps.includes(id);
  return everything(g.meta) || prog(g.meta).steps!.includes(id);
}
/** the title screen's questions have no run to ask */
export const met = (m: Meta, id: StepId): boolean => everything(m) || prog(m).steps!.includes(id);

/** a first visit starts from nothing. Anyone with real progress keeps everything, for good (`runs` proves nothing: opening the page used to count as one) */
export function enrol(m: Meta, saved: boolean): void {
  const p = prog(m);
  if (p.steps) return;
  const real = saved || m.bestWave > 0 || m.wins > 0 || m.totalKills > 0 || m.essence > 0 || p.goals.length > 0 || m.evolutions.length > 0 || m.unlocked.some((k) => !STARTER_PARTS.includes(k));
  p.steps = real ? ['all'] : [];
  if (!real) m.runs = 0;
  saveMeta(m);
}
/** the same, and with it every reward: weapons, Keystones, Masters, Keepsakes, Danger and looks (Settings) */
export function unlockAll(m: Meta): void { openRewards(m); unlockEverything(m); }
/** every tool, held back no longer */
export function unlockEverything(m: Meta): void { const p = prog(m); p.steps = [...new Set([...(p.steps ?? []), 'all'])]; saveMeta(m); }

const POWER_STEP: Partial<Record<PowerId, StepId>> = { post: 'militia', absorb: 'experiments' };
export const powerOpen = (g: Game, id: PowerId): boolean => open(g, POWER_STEP[id] ?? (id as StepId));
export const spellsOpen = (g: Game): boolean => (['zero', 'tempest', 'singularity', 'meteorstorm'] as const).some((s) => open(g, s));
/** the specialisation a tower may choose now, -1: none */
export const specTier = (g: Game, t: Tower): number => (open(g, 'spec') ? pendingSpecTier(t.level, t.specs) : -1);
/** how many runes one tower may carry: one, then three, and all it has once nothing is held back or the last battle on the road is won */
const MORE_SLOTS = 3;
export const slotCap = (g: Game, slots: number): number => (open(g, 'slots') ? (everything(g.meta) || prog(g.meta).campaign?.warlord !== undefined ? slots : Math.min(MORE_SLOTS, slots)) : open(g, 'modifier') ? Math.min(1, slots) : 0);

/** the steps whose parts and cards belong to this player at the start of a run */
function known(m: Meta): StepId[] { const s = prog(m).steps ?? []; return ALL_STEPS.filter((id) => s.includes(id)); }
/** starting runes of a run: a starter whose step is still closed is not there yet; one won in a level is */
export function startParts(m: Meta): Set<string> {
  const out = new Set(m.unlocked), have = known(m);
  if (!everything(m)) for (const id of ALL_STEPS) if (!have.includes(id)) for (const k of STEPS[id].parts ?? []) out.delete(k);
  for (const id of have) for (const k of STEPS[id].parts ?? []) out.add(k);
  return out;
}
/** the plain rack of a first siege: a Gatling, and one tower for each thing learnt */
export const startRack = (steps: readonly string[]): Recipe[] => [tower('bolt', 'fire'), ...ALL_STEPS.filter((id) => steps.includes(id) && STEPS[id].card).map((id) => ({ ...STEPS[id].card!, mods: [...STEPS[id].card!.mods] }))].slice(0, 6);
/** runes the draft may not offer yet */
export function closedParts(g: Game): string[] {
  if (everything(g.meta) || g.run.level) return [];
  const late: [string, StepId][] = [['mod:', 'modifier'], ['when:', 'bonus'], ['what:', 'bonus'], ['element:frost', 'frost'], ['delivery:arc', 'tesla'], ['delivery:prism', 'prism'], ['delivery:harpoon', 'harpoon'], ['element:', 'modifier'], ['delivery:', 'modifier']];
  return ALL_PART_IDS.filter((k) => late.some(([pre, id]) => k.startsWith(pre) && !open(g, id)));
}
/** relics that need no explanation: all a first draft holds */
export const PLAIN_RELICS = ['leyline', 'whetstone', 'clockwork', 'heartstone', 'midas', 'eye'];

/** open these now and put them to use: runes and cards into the run, the first one free, the first spell paid for */
export function give(g: Game, ids: readonly StepId[]): StepId[] {
  const r = g.run, fresh = ids.filter((id) => !open(g, id));
  if (!fresh.length) return [];
  if (r.level) r.steps.push(...fresh);
  else { prog(g.meta).steps!.push(...fresh); saveMeta(g.meta); }
  for (const id of fresh) {
    const s = STEPS[id];
    for (const k of s.parts ?? []) if (!r.banned.includes(k)) r.unlocked.add(k);
    if (s.card && r.blueprints.length < 6 && !r.blueprints.some((b) => b.delivery === s.card!.delivery && b.element === s.card!.element)) { r.blueprints.push({ ...s.card, mods: [...s.card.mods] }); }
    if (s.free) r.free.push((s.use as { power: PowerId }).power);
    const spell = g.abilities.find((a) => a.id === id);
    if (spell) r.mana = Math.max(r.mana, spell.cost);
    if (s.line && !(id === 'upgrade' && !r.level && r.wave === 0)) r.opened.push(id); // before the first tower stands it says nothing: the coach does, in the first wave
  }
  return fresh;
}
/** a siege of one who has not opened everything begins on one road and without flyers, and the horde finds the others in the first waves */
export const gentle = (g: Game): boolean => !!g.run && !g.run.level && !g.run.daily && !everything(g.meta);
/** where such a siege opens its eyes: the gate and the last bend of the one road in use, where the first towers belong (x, z, distance) */
export function firstView(g: Game): [number, number, number] | null {
  const lane = gentle(g) && g.run.wave === 0 ? g.run.plan.lanes.find((l) => l.bodies > 0) : undefined, road = lane && g.map.paths[lane.path];
  if (!road) return null;
  const q = pathPoint(road, road.length - 38, { x: 0, z: 0, tx: 0, tz: 0 });
  return [q.x * 0.6, q.z + 4, 74]; // the road a tower there shoots at, not only the ground it stands on (tests/first-view.test.ts)
}
export const firstRoads = (wave: number): number => (wave <= 2 ? 1 : wave <= 4 ? 2 : 3);
/** the tools a first siege hands over before wave n: everything that needs no words, and one that does. Late steps catch up, so nothing is ever skipped */
export function siegeSteps(g: Game, n: number): void {
  if (g.run.level || g.run.daily || everything(g.meta)) return;
  const plan = prog(g.meta).sieges ? [...SIEGE, ...SECOND].sort((a, b) => a[0] - b[0]) : SIEGE;
  const due = plan.filter(([w]) => w <= n).flatMap(([, ids]) => ids).filter((id) => !open(g, id)), speaks = (id: StepId) => !!STEPS[id].line && n > 1;
  // one new thing a break: a card that is still up, or a road the horde has just found, is enough
  const next = g.run.opened.length || firstRoads(n) > firstRoads(n - 1) ? undefined : due.find(speaks);
  give(g, due.filter((id) => !speaks(id) || id === next));
}

/** the player has put this to use: nothing is left to announce */
function used(g: Game, id: StepId): boolean {
  const w = g.world, u = STEPS[id].use, T = w.towers;
  if (u && 'card' in u) { const [cat, part] = STEPS[id].parts![0].split(':'); return T.some((t) => (cat === 'element' ? t.recipe.element : t.recipe.delivery) === part); }
  switch (id) {
    case 'barricade': return w.barricades.length > 0;
    case 'militia': return w.posts.length > 0;
    case 'smelter': return w.smelters.length > 0;
    case 'upgrade': return g.run.bought;
    case 'modifier': return T.some((t) => t.recipe.mods.length > 0);
    case 'slots': return T.some((t) => t.recipe.mods.length > 1);
    case 'bonus': return T.some((t) => t.recipe.when !== 'none');
    case 'spec': return T.some((t) => !!t.specs?.length);
    case 'keystones': return T.some((t) => !!t.cores?.length);
    case 'aim': return T.some((t) => t.targetMode !== toAim(t.recipe.target));
    case 'overclock': return T.some((t) => t.overclock);
    case 'experiments': return T.some((t) => !!t.mutation);
    default: return false;
  }
}
/** the card to show: never for a tool already in use, and first the one that has a new button */
export function news(g: Game): StepId | null {
  const r = g.run, rank = (id: StepId) => (id === 'spec' ? 0 : STEPS[id].use || g.abilities.some((a) => a.id === id) ? 1 : 2);
  if (r.opened[0] === 'harpoon' && !g.world.towers.length) return null; // never the first tower: alone it stops no crowd
  if (r.opened.length) r.opened = r.opened.filter((id) => !used(g, id)).sort((a, b) => rank(a) - rank(b));
  return r.opened[0] ?? null;
}
/** a line on the screen has just named this tool, so its card would only say it again */
export function named(g: Game, line: string): void {
  if (g.run.opened.length) g.run.opened = g.run.opened.filter((id) => !line.includes(`<b>${STEPS[id].name}</b>`));
}
/** what a siege opens because of how it goes: the first tower that may specialise, the first wave worth a report (never on top of the first cards) */
export function noticeSteps(g: Game, waveDone = false): void {
  if (g.run.level || everything(g.meta)) return;
  if (g.world.towers.some((t) => pendingSpecTier(t.level, t.specs) >= 0)) give(g, ['spec']);
  if (waveDone && g.run.wave >= 3 && g.world.towers.length >= 2) give(g, ['report']);
}
/** a siege is over: the rest of the game around it opens, and after the second (or a win) nothing is held back */
export function siegeOver(m: Meta, win: boolean): void {
  const p = prog(m);
  if (everything(m)) return;
  p.sieges = (p.sieges ?? 0) + 1;
  p.steps = [...new Set([...p.steps!, ...AFTER, ...(win || p.sieges >= SIEGES ? ['all'] : [])])];
}
