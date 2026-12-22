// Danger: one ladder of harder runs, 0 to 16. Each step adds one hardship to those before it and pays more Essence.
// Why it is a ladder and what it replaced (Ascension and Pacts): docs/design/danger.md. Danger 0 is the normal game.
// Holding the first act at the highest open step opens the next (dangerOpen in meta.ts).

/** what a hardship changes. Factors multiply, numbers add up */
export interface Hard {
  hp?: number; count?: number; speed?: number; leak?: number; startGold?: number; adapt?: number;
  lives?: number; cards?: number; bounty?: number; choices?: number;
  noSmelter?: true; noReroll?: true; noInterest?: true;
}
export interface Hardship { id: string; name: string; ico: string; blurb: string; does: Hard; /** in full from wave 1, not growing until wave 9 */ atOnce?: true }

export const LADDER: Hardship[] = [
  { id: 'blood', name: 'Thickened Blood', ico: 'heart', blurb: 'Enemies have 30% more health.', does: { hp: 1.3 } },
  { id: 'ranks', name: 'Swollen Ranks', ico: 'greed', blurb: 'Waves are 15% larger.', does: { count: 1.15 } },
  { id: 'coffers', name: 'Empty Coffers', ico: 'gold', blurb: 'Start with 20% less gold.', does: { startGold: 0.8 } },
  { id: 'toll', name: 'Brittle Heart', ico: 'warning', blurb: 'Enemies that get through cost 50% more lives.', does: { leak: 1.5 } },
  { id: 'quick', name: 'Quickened Horde', ico: 'speed', blurb: 'Enemies move 10% faster.', does: { speed: 1.1 } },
  { id: 'fate', name: 'Fixed Fate', ico: 'reroll', blurb: 'Reward cards cannot be rerolled.', does: { noReroll: true } },
  { id: 'learning', name: 'Learning Horde', ico: 'armour', blurb: 'The horde learns your elements twice as fast.', does: { adapt: 2 } },
  { id: 'meagre', name: 'Meagre Rewards', ico: 'treasure', blurb: 'One fewer reward card after each wave.', does: { cards: -1 } },
  { id: 'cold', name: 'Cold Furnace', ico: 'smelter', blurb: 'Smelters cannot be built.', does: { noSmelter: true } },
  { id: 'tithe', name: 'Champion’s Tithe', ico: 'skull', blurb: '2 extra champions every wave (so more Keystones, too).', does: { bounty: 2 } },
  { id: 'wrath', name: 'Warlord’s Wrath', ico: 'crown', blurb: 'Enemies have a further +60% health.', does: { hp: 1.6 } },
  { id: 'dim', name: 'Dim Keystones', ico: 'core', blurb: 'Keystone finds offer one choice fewer.', does: { choices: -1 } },
  { id: 'interest', name: 'No Interest', ico: 'lock', blurb: 'The treasury pays no interest.', does: { noInterest: true } },
  { id: 'brittle', name: 'Cracked Heart', ico: 'r-heartstone', blurb: 'The Heart starts with 25 fewer lives.', does: { lives: -25 } },
  { id: 'flood', name: 'Endless March', ico: 'swords', blurb: 'Waves are a further 40% larger, and enemies move a further 10% faster.', does: { count: 1.4, speed: 1.1 } },
  { id: 'cataclysm', name: 'The Cataclysm', ico: 's-cataclysm', blurb: 'Enemies have a further +60% health.', does: { hp: 1.6 } },
];
export const MAX_DANGER = LADDER.length;
/** Essence on top for each step */
export const DANGER_ESSENCE = 0.15;
export const dangerEssence = (n: number) => 1 + DANGER_ESSENCE * n;
export const clampDanger = (n: number, max = MAX_DANGER) => Math.max(0, Math.min(max, Math.floor(n) || 0));
/** the hardships of a run at Danger n */
export const hardshipsAt = (n: number): string[] => LADDER.slice(0, clampDanger(n)).map((x) => x.id);

/** Pacts that said the same as an Ascension tier: only a run begun before the ladder still has them */
const OLD_PACTS: Hardship[] = [
  { id: 'hide', name: 'Iron Hides', ico: 'shield', blurb: 'Enemies have 20% more health.', does: { hp: 1.2 }, atOnce: true },
  { id: 'march', name: 'Forced March', ico: 'speed', blurb: 'Enemies move 10% faster.', does: { speed: 1.1 }, atOnce: true },
  { id: 'lean', name: 'Lean Rewards', ico: 'treasure', blurb: 'One fewer reward card after each wave.', does: { cards: -1 } },
];
const BY_ID: Record<string, Hardship> = Object.fromEntries([...LADDER, ...OLD_PACTS].map((x) => [x.id, x]));

/** all of them together. `ramp` 0 to 1: how far the horde's own strength has grown; the other rules hold from the start */
export function hardRules(ids: readonly string[], ramp = 1) {
  const o = { hp: 1, count: 1, speed: 1, leak: 1, startGold: 1, adapt: 1, lives: 0, cards: 0, bounty: 0, choices: 0, noSmelter: false, noReroll: false, noInterest: false };
  const grow = { hp: 1, count: 1, speed: 1, leak: 1 };
  for (const id of ids) {
    const h = BY_ID[id], d = h?.does; if (!d) continue;
    for (const k of ['hp', 'count', 'speed', 'leak'] as const) (h.atOnce ? o : grow)[k] *= d[k] ?? 1;
    o.startGold *= d.startGold ?? 1; o.adapt *= d.adapt ?? 1;
    for (const k of ['lives', 'cards', 'bounty', 'choices'] as const) o[k] += d[k] ?? 0;
    o.noSmelter ||= !!d.noSmelter; o.noReroll ||= !!d.noReroll; o.noInterest ||= !!d.noInterest;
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
/** the step that has everything this Ascension tier had */
export const stepOfAscension = (tier?: number): number => { const t = tierOf(tier); return t ? LADDER.findIndex((x) => x.id === ASCENSION[t - 1].at(-1)) + 1 : 0; };
/** Danger 0 to 11 as Pacts counted it. The marks of its goal were 1, 3, 5, 8, 11 and are 1, 2, 4, 8, 16: mark goes to mark, and what lies between stays between */
const STEP_OF_POINTS = [0, 1, 1, 2, 3, 4, 5, 6, 8, 9, 12, 16];
export const stepOfPoints = (n?: number): number => STEP_OF_POINTS[Math.max(0, Math.min(11, Math.floor(n ?? 0) || 0))];
export const pactPoints = (pacts: readonly string[] = []) => pacts.reduce((a, id) => a + (PACT_POINTS[id] ?? 0), 0);
/** a run or a choice that had both: they came on top of each other */
export const stepOfBoth = (tier?: number, points?: number) => clampDanger(stepOfAscension(tier) + stepOfPoints(points));
/** a run under way keeps exactly the hardships it began with */
export const oldHardships = (tier?: number, pacts: readonly string[] = []): string[] => [...ASCENSION.slice(0, tierOf(tier)).flat(), ...pacts.filter((id) => id in PACT_POINTS)];
