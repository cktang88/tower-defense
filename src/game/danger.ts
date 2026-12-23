// Danger: one ladder of harder runs, 0 to 16. Each step adds one hardship to those before it and pays more Essence.
// Why it is a ladder and what it replaced (Ascension and Pacts): docs/design/danger.md. Danger 0 is the normal game.
// Holding the first act at the highest open step opens the next (dangerOpen in meta.ts).

/** what a hardship changes. Factors multiply, numbers add up */
export interface Hard {
  hp?: number; count?: number; speed?: number; leak?: number; startGold?: number; /** what kills pay */ pay?: number; /** what a tower's next level costs */ levels?: number; adapt?: number;
  lives?: number; cards?: number; bounty?: number; choices?: number;
  noSmelter?: true; noReroll?: true; noInterest?: true; noMend?: true;
}
export interface Hardship { id: string; name: string; ico: string; blurb: string; does: Hard; /** in full from wave 1, not growing until wave 9 */ atOnce?: true }

export const LADDER: Hardship[] = [
  { id: 'tough', name: 'Thickened Blood', ico: 'heart', blurb: 'Enemies have 15% more health.', does: { hp: 1.15 } },
  { id: 'throng', name: 'Swollen Ranks', ico: 'greed', blurb: 'Waves are 15% larger.', does: { count: 1.15 } },
  { id: 'purse', name: 'Empty Coffers', ico: 'gold', blurb: 'Start with half the gold.', does: { startGold: 0.5 } },
  { id: 'price', name: 'Brittle Heart', ico: 'warning', blurb: 'Enemies that get through cost 40% more lives.', does: { leak: 1.4 } },
  { id: 'hides', name: 'Iron Hides', ico: 'armour', blurb: 'Enemies have a further +15% health.', does: { hp: 1.15 } },
  { id: 'miser', name: 'Poor Pickings', ico: 'treasure', blurb: 'Kills pay 20% less gold.', does: { pay: 0.8 } },
  { id: 'haste', name: 'Quickened Horde', ico: 'speed', blurb: 'Enemies move 15% faster.', does: { speed: 1.15 } },
  { id: 'meagre', name: 'Meagre Rewards', ico: 'reroll', blurb: 'One fewer reward card after each wave.', does: { cards: -1 } },
  { id: 'fury', name: 'Warlord’s Wrath', ico: 'crown', blurb: 'Enemies have a further +15% health.', does: { hp: 1.15 } },
  { id: 'cold', name: 'Cold Furnace', ico: 'smelter', blurb: 'Smelters cannot be built.', does: { noSmelter: true } },
  { id: 'wound', name: 'Open Wounds', ico: 'skull', blurb: 'You get no lives back after a wave.', does: { noMend: true } },
  { id: 'dear', name: 'Dear Iron', ico: 'level', blurb: 'Tower levels cost 20% more gold.', does: { levels: 1.2 } },
  { id: 'hearts', name: 'Hearts of Stone', ico: 'road-bones', blurb: 'Enemies have a further +15% health.', does: { hp: 1.15 } },
  { id: 'brittle', name: 'Cracked Heart', ico: 'r-heartstone', blurb: 'The Heart starts with 15 fewer lives.', does: { lives: -15 } },
  { id: 'march3', name: 'Endless March', ico: 'swords', blurb: 'Waves are a further 15% larger.', does: { count: 1.15 } },
  { id: 'last', name: 'The Cataclysm', ico: 's-cataclysm', blurb: 'Enemies have a further +15% health.', does: { hp: 1.15 } },
];
export const MAX_DANGER = LADDER.length;
/** Essence on top for each step */
export const DANGER_ESSENCE = 0.15;
export const dangerEssence = (n: number) => 1 + DANGER_ESSENCE * n;
export const clampDanger = (n: number, max = MAX_DANGER) => Math.max(0, Math.min(max, Math.floor(n) || 0));
/** the hardships of a run at Danger n */
export const hardshipsAt = (n: number): string[] => LADDER.slice(0, clampDanger(n)).map((x) => x.id);

/** hardships that left the ladder or changed their numbers: a run that began with one keeps it as it was */
const OLD: Hardship[] = [
  { id: 'thick', name: 'Thickened Blood', ico: 'heart', blurb: 'Enemies have 20% more health.', does: { hp: 1.2 } },
  { id: 'swell', name: 'Swollen Ranks', ico: 'greed', blurb: 'Waves are 25% larger.', does: { count: 1.25 } },
  { id: 'iron', name: 'Iron Hides', ico: 'armour', blurb: 'Enemies have a further +25% health.', does: { hp: 1.25 } },
  { id: 'anger', name: 'Warlord’s Wrath', ico: 'crown', blurb: 'Enemies have a further +25% health.', does: { hp: 1.25 } },
  { id: 'stone', name: 'Hearts of Stone', ico: 'road-bones', blurb: 'Enemies have a further +25% health.', does: { hp: 1.25 } },
  { id: 'march2', name: 'Endless March', ico: 'swords', blurb: 'Waves are a further 25% larger.', does: { count: 1.25 } },
  { id: 'end', name: 'The Cataclysm', ico: 's-cataclysm', blurb: 'Enemies have a further +25% health.', does: { hp: 1.25 } },
  { id: 'toll', name: 'Brittle Heart', ico: 'warning', blurb: 'Enemies that get through cost 50% more lives.', does: { leak: 1.5 } },
  { id: 'fate', name: 'Fixed Fate', ico: 'reroll', blurb: 'Reward cards cannot be rerolled.', does: { noReroll: true } },
  { id: 'dim', name: 'Dim Keystones', ico: 'core', blurb: 'Keystone finds offer one choice fewer.', does: { choices: -1 } },
  { id: 'blood', name: 'Thickened Blood', ico: 'heart', blurb: 'Enemies have 30% more health.', does: { hp: 1.3 } },
  { id: 'ranks', name: 'Swollen Ranks', ico: 'greed', blurb: 'Waves are 15% larger.', does: { count: 1.15 } },
  { id: 'coffers', name: 'Empty Coffers', ico: 'gold', blurb: 'Start with 20% less gold.', does: { startGold: 0.8 } },
  { id: 'quick', name: 'Quickened Horde', ico: 'speed', blurb: 'Enemies move 10% faster.', does: { speed: 1.1 } },
  { id: 'learning', name: 'Learning Horde', ico: 'armour', blurb: 'The horde learns your elements twice as fast.', does: { adapt: 2 } },
  { id: 'tithe', name: 'Champion’s Tithe', ico: 'skull', blurb: '2 extra champions every wave (so more Keystones, too).', does: { bounty: 2 } },
  { id: 'wrath', name: 'Warlord’s Wrath', ico: 'crown', blurb: 'Enemies have a further +60% health.', does: { hp: 1.6 } },
  { id: 'interest', name: 'No Interest', ico: 'lock', blurb: 'The treasury pays no interest.', does: { noInterest: true } },
  { id: 'flood', name: 'Endless March', ico: 'swords', blurb: 'Waves are a further 40% larger, and enemies move a further 10% faster.', does: { count: 1.4, speed: 1.1 } },
  { id: 'cataclysm', name: 'The Cataclysm', ico: 's-cataclysm', blurb: 'Enemies have a further +60% health.', does: { hp: 1.6 } },
  { id: 'hide', name: 'Iron Hides', ico: 'shield', blurb: 'Enemies have 20% more health.', does: { hp: 1.2 }, atOnce: true },
  { id: 'march', name: 'Forced March', ico: 'speed', blurb: 'Enemies move 10% faster.', does: { speed: 1.1 }, atOnce: true },
  { id: 'lean', name: 'Lean Rewards', ico: 'treasure', blurb: 'One fewer reward card after each wave.', does: { cards: -1 } },
];
const BY_ID: Record<string, Hardship> = Object.fromEntries([...LADDER, ...OLD].map((x) => [x.id, x]));

/** all of them together. `ramp` 0 to 1: how far the horde's own strength has grown; the other rules hold from the start */
export function hardRules(ids: readonly string[], ramp = 1) {
  const o = { hp: 1, count: 1, speed: 1, leak: 1, startGold: 1, pay: 1, levels: 1, adapt: 1, lives: 0, cards: 0, bounty: 0, choices: 0, noSmelter: false, noReroll: false, noInterest: false, noMend: false };
  const grow = { hp: 1, count: 1, speed: 1, leak: 1 };
  for (const id of ids) {
    const h = BY_ID[id], d = h?.does; if (!d) continue;
    for (const k of ['hp', 'count', 'speed', 'leak'] as const) (h.atOnce ? o : grow)[k] *= d[k] ?? 1;
    o.startGold *= d.startGold ?? 1; o.pay *= d.pay ?? 1; o.levels *= d.levels ?? 1; o.adapt *= d.adapt ?? 1;
    for (const k of ['lives', 'cards', 'bounty', 'choices'] as const) o[k] += d[k] ?? 0;
    o.noSmelter ||= !!d.noSmelter; o.noReroll ||= !!d.noReroll; o.noInterest ||= !!d.noInterest; o.noMend ||= !!d.noMend;
  }
  for (const k of ['hp', 'count', 'speed', 'leak'] as const) o[k] *= 1 + (grow[k] - 1) * ramp;
  return o;
}

// ------------------------------------------------------------------------------------------------ from the two old systems
/** what each of the ten Ascension tiers added */
const ASCENSION: string[][] = [['blood'], ['ranks'], ['coffers'], ['toll'], ['quick'], ['learning'], ['meagre'], ['wrath'], ['interest'], ['flood', 'cataclysm']];
/** the points each Pact had */
const PACT_POINTS: Record<string, number> = { hide: 1, march: 1, brittle: 1, cold: 1, fate: 1, lean: 2, tithe: 2, dim: 2 };
const tierOf = (tier: number | undefined) => Math.max(0, Math.min(ASCENSION.length, Math.floor(tier ?? 0) || 0));
/** the step an Ascension tier became. A table, so that a change to the ladder moves nobody's progress */
const STEP_OF_TIER = [0, 1, 2, 3, 4, 5, 7, 8, 11, 13, 16];
export const stepOfAscension = (tier?: number): number => STEP_OF_TIER[tierOf(tier)];
/** Danger 0 to 11 as Pacts counted it. The marks of its goal were 1, 3, 5, 8, 11 and are 1, 2, 4, 8, 16: mark goes to mark, and what lies between stays between */
const STEP_OF_POINTS = [0, 1, 1, 2, 3, 4, 5, 6, 8, 9, 12, 16];
export const stepOfPoints = (n?: number): number => STEP_OF_POINTS[Math.max(0, Math.min(11, Math.floor(n ?? 0) || 0))];
export const pactPoints = (pacts: readonly string[] = []) => pacts.reduce((a, id) => a + (PACT_POINTS[id] ?? 0), 0);
/** a run or a choice that had both: they came on top of each other */
export const stepOfBoth = (tier?: number, points?: number) => clampDanger(stepOfAscension(tier) + stepOfPoints(points));
/** a run under way keeps exactly the hardships it began with */
export const oldHardships = (tier?: number, pacts: readonly string[] = []): string[] => [...ASCENSION.slice(0, tierOf(tier)).flat(), ...pacts.filter((id) => id in PACT_POINTS)];
