// The combinations between towers that the battle itself notices: one sets enemies up, another cashes in. The sim counts
// them where they happen (Ledger.combo) and never changes an outcome for it. What they are called and what is said about
// them is in game/combos.ts, which has to name every id here or it does not compile. Evolutions, two or more runes in one
// tower, are the other half of the list there.
export const COMBO_IDS = [
  // elements that react
  'steam', 'flashfire', 'shatter', 'livewire', 'grounding', 'gauss', 'jolt',
  // one tower or tool gathers, holds or weakens; another strikes
  'packed', 'anvil', 'bait', 'blackice', 'midair', 'marked', 'ailing', 'cashin',
  // one tower makes its neighbour better
  'glass', 'tune',
] as const;
export type ComboId = (typeof COMBO_IDS)[number];
export const COMBO_INDEX = Object.fromEntries(COMBO_IDS.map((id, k) => [id, k])) as Record<ComboId, number>;
/** how many held enemies one blast has to catch before it counts as a crowd */
export const CROWD_HELD = 4;
/** one combination in one wave: how often, the damage of the tower that profits, and the ledger rows of who mostly set it up and who struck (0: golem, militia, wall or spell) */
export type ComboCount = [id: ComboId, times: number, damage: number, setBy: number, hitBy: number];
