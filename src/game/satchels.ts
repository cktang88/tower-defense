// The start of a long siege, on trial: no runes to begin with, and a choice of three satchels with three runes each.
// SATCHEL=1 turns it on for tests and balance runs, ?satchel=1 in the browser. A run keeps what it began with (RunState.satchel).
import { INERT } from '../sim/inert';
import { MODS, type DeliveryId, type ModId } from '../sim/components';
import { mulberry32 } from '../sim/rng';

const asked = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.SATCHEL === '1' || (typeof location !== 'undefined' && /[?&]satchel=1/.test(location.search ?? ''));
export const SATCHELS = { on: asked };

/** the runes everyone used to begin with; now they are won like any other */
export const OLD_START: readonly ModId[] = ['split', 'multishot', 'pierce', 'rapid', 'chain', 'explosive'];
/** the three that ended up on most towers of every run: never two of them in one satchel */
export const BIG_THREE: readonly ModId[] = ['multishot', 'chain', 'rapid'];

/**
 * Three runes that do well together on one weapon: the best sets of docs/design/rune-search.md and those that come within 83% of
 * them. The player is never told the weapon. `crowd`: one of the runes alone makes a starting weapon a third stronger against a
 * swarm, so nobody loses the first waves to the choice (tests/satchels.test.ts holds this against the measured table).
 */
export interface Trio { d: DeliveryId; mods: readonly [ModId, ModId, ModId]; crowd?: true }
const T = (d: DeliveryId, mods: string, crowd?: true): Trio => ({ d, mods: mods.split(' ') as unknown as Trio['mods'], ...(crowd && { crowd }) });
export const TRIOS: readonly Trio[] = [
  T('bolt', 'multishot shatter spinup', true), T('bolt', 'homing lingering multishot', true), T('bolt', 'bounce multishot spinup', true), T('bolt', 'bounce chain spinup', true),
  T('bolt', 'multishot rail spinup', true), T('bolt', 'accelerate return spinup', true), T('bolt', 'lingering return spinup', true), T('bolt', 'catalyst serrated spinup', true), T('bolt', 'hex homing longshot', true),
  T('bolt', 'rapid spinup vortex', true), T('bolt', 'duplicate longshot spinup', true),
  T('cannon', 'giant multishot orbit', true), T('cannon', 'homing multishot overcharge', true), T('cannon', 'explosive orbit overcharge', true), T('cannon', 'explosive giant multishot', true),
  T('cannon', 'giant orbit overcharge', true), T('cannon', 'chain giant serrated', true), T('cannon', 'giant lingering serrated', true), T('cannon', 'growing longshot orbit'), T('cannon', 'duplicate explosive giant', true),
  T('arc', 'giant shatter spinup', true), T('arc', 'hex longshot serrated'), T('arc', 'longshot overcharge serrated'), T('arc', 'multishot overcharge vortex', true), T('arc', 'duplicate longshot vortex', true),
  T('harpoon', 'longshot rapid split'), T('harpoon', 'overcharge rapid split'), T('harpoon', 'longshot overcharge rapid'), T('harpoon', 'chain giant longshot'), T('harpoon', 'longshot multishot serrated'),
  T('beam', 'growing hex rapid'), T('beam', 'accelerate hex overcharge'), T('beam', 'hex pierce rapid'),
  T('nova', 'explosive giant longshot'), T('nova', 'growing longshot split'), T('nova', 'catalyst growing serrated'),
  T('mine', 'giant hex spinup'), T('mine', 'catalyst giant serrated'), T('mine', 'explosive multishot overcharge'),
  T('summon', 'growing hex pierce'), T('summon', 'growing longshot rapid'), T('summon', 'bounce hex overcharge'),
  T('meteor', 'chain hex lingering'), T('meteor', 'explosive rapid spinup'),
];

/** are there enough satchels to draw from: eight, on three weapons, half of them for the crowd */
export function enoughTrios(weapons: ReadonlySet<DeliveryId>, may: (m: ModId) => boolean): boolean {
  const pool = TRIOS.filter((t) => weapons.has(t.d) && t.mods.every(may));
  return pool.length >= 8 && new Set(pool.map((t) => t.d)).size >= 3 && pool.filter((t) => t.crowd).length >= 4;
}

/** the three satchels of a run, one of them good against a crowd. `may`: this rune can be had, and is not in hand already */
export function rollSatchels(seed: number, weapons: ReadonlySet<DeliveryId>, may: (m: ModId) => boolean): Trio[] {
  const rnd = mulberry32(seed * 19 + 5), pool = TRIOS.filter((t) => weapons.has(t.d) && t.mods.every(may)).map((t) => ({ t, k: rnd() })).sort((a, b) => a.k - b.k).map((x) => x.t);
  const alike = (a: Trio, b: Trio) => a.mods.filter((m) => b.mods.includes(m)).length;
  // the weapon is drawn first, or the ones with many trios would always be there
  const guns = [...new Set(pool.map((t) => t.d))].map((d) => ({ d, k: rnd() })).sort((a, b) => a.k - b.k).map((x) => x.d);
  const inTurn = guns.flatMap((d) => pool.filter((t) => t.d === d));
  const out: Trio[] = [], start = guns.flatMap((d) => pool.filter((t) => t.d === d && t.crowd))[0];
  if (start) out.push(start);
  for (const [guns1, shared] of [[true, 0], [true, 1], [false, 1], [false, 2]] as const) for (const t of inTurn) {
    if (out.length >= 3) break;
    if (!out.includes(t) && out.every((o) => (!guns1 || o.d !== t.d) && alike(o, t) <= shared && (shared > 1 || !o.mods.some((m) => BIG_THREE.includes(m) && t.mods.includes(m))))) out.push(t);
  }
  return out.map((t) => ({ t, k: rnd() })).sort((a, b) => a.k - b.k).map((x) => x.t);
}

/** a rune for a reward that shows none: one that does something on a weapon at hand, three times as likely when that weapon stands or is in the rack */
export function rollRune(seed: number, wave: number, rerolls: number, may: (m: ModId) => boolean, owned: ReadonlySet<DeliveryId>, near: ReadonlySet<DeliveryId>, all: readonly ModId[], bought: (m: ModId) => boolean = () => false): ModId | undefined {
  const rnd = mulberry32(seed * 29 + wave * 173 + rerolls * 41), on = (m: ModId, g: ReadonlySet<DeliveryId>) => [...g].some((d) => !INERT[m]?.[d]);
  const list = all.filter((m) => may(m) && on(m, owned)).map((m) => ({ m, w: [10, 6, 3, 1][MODS[m].rarity] * (1 + wave * 0.04 * MODS[m].rarity) * (on(m, near) ? 3 : 1) * (bought(m) ? OWN_OFTEN : 1) }));
  let roll = rnd() * list.reduce((s, x) => s + x.w, 0);
  return (list.find((x) => (roll -= x.w) <= 0) ?? list[list.length - 1])?.m;
}
/** waves whose reward always shows such a rune, and how often the later ones do */
export const SURE_RUNES = 2, RUNE_SHARE = 0.8;
/** a rune bought in the Foundry comes this much more often in rewards; one of them goes into the satchel at the start (Game.ownRunes) */
export const OWN_OFTEN = 3;
