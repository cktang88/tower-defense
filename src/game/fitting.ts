// Putting what you have won into towers that already stand, without the Forge: which runes and Keystones fit which tower,
// the exact price (Game.reforge's), and what the change does to its damage. No DOM: the panel, the "Fit it now?" step
// and the satchel (src/ui/runes.ts) draw it.
import { ALL_ELEMENTS, ALL_MODS, ALL_WHAT, ALL_WHEN, DELIVERIES, MODS, type ElementId, type ModId, type Recipe, type TriggerWhat, type TriggerWhen } from '../sim/components';
import { recipeCost } from '../sim/recipe';
import { evolutionOf, partInfo } from './run';
import { JOBS, MOD_JOB } from '../ui/art';
import { CORE_BY_ID, CORE_SLOTS } from '../sim/cores';
import { inertReason, netStats, whenInertReason } from '../ui/forge-explain';
import type { Tower } from '../sim/types';
import type { Game } from './game';
import { slotCap } from './stages';
import { mayTake } from './satchels';

/** a place on a tower: modifier number i, the element, the bonus spell's two halves, or a Keystone socket */
export type Slot = `mod:${number}` | 'element' | 'when' | 'what' | 'core';
export interface Fit {
  /** the part, 'mod:split', or 'none' to empty the slot; a Keystone is 'core:<id>' */
  key: string;
  recipe: Recipe | null;
  /** gold it takes now, Game.reforge's own price; what comes back when the new recipe is cheaper */
  cost: number; back: number;
  /** damage a second after / before, and the same counting every foe a shot reaches */
  dps: number; reach: number;
  /** damage a hit, attacks a second and range with it in, for the panel's bars */
  next?: { damage: number; rate: number; range: number; projectiles: number };
  /** why it cannot go in; empty when it can */
  why: string;
  /** a full tower gives up this modifier for it */
  out: ModId | null;
  evolution: string | null;
}

/** `g`: count only the slots this player has met (stages.ts) */
export const slotsOf = (t: Tower, g?: Game) => Math.max(g ? slotCap(g, t.stats.slots) : t.stats.slots, t.recipe.mods.length);
const usable = (g: Game, key: string) => g.run.unlocked.has(key) && !g.run.banned.includes(key);

/** what a tower would do with another recipe, through its own level, paths, Keystones and neighbours */
function tryOn(g: Game, t: Tower, r: Recipe) {
  const w = g.world, was = t.recipe, evo = t.evolution, { specs, cores } = t;
  t.recipe = r; ({ specs: t.specs, cores: t.cores } = g.keeps(t, r)); t.evolution = evolutionOf(r)?.name; w.recompile(t);
  const s = t.stats;
  t.recipe = was; t.evolution = evo; t.specs = specs; t.cores = cores; w.recompile(t);
  return s;
}
const power = (r: Recipe, s: Tower['stats']) => { const n = netStats(r, () => s), hit = Number.isFinite(n.targets) ? Math.max(1, n.targets) : 12; return { dps: s.dps * (1 + (s.rampMax - 1) / 2), reach: s.dps * (1 + (s.rampMax - 1) / 2) * hit }; };

export const price = (g: Game, t: Tower, to: Recipe) => ({ cost: g.reforgePrice(t, to), back: g.reforgeBack(t, to) });

function weigh(g: Game, t: Tower, key: string, r: Recipe, out: ModId | null = null): Fit {
  const s = tryOn(g, t, r), a = power(t.recipe, t.stats), b = power(r, s), evo = evolutionOf(r);
  return { key, recipe: r, ...price(g, t, r), dps: a.dps > 0 ? b.dps / a.dps : 1, reach: a.reach > 0 ? b.reach / a.reach : 1, next: { damage: s.damage, projectiles: s.projectiles, rate: s.rate, range: s.range * (g.world.effectiveRange(t) / t.stats.range || 1) }, why: '', out, evolution: evo && evo.name !== t.evolution ? evo.name : null };
}
const no = (key: string, why: string): Fit => ({ key, recipe: null, cost: 0, back: 0, dps: 1, reach: 1, why, out: null, evolution: null });
/** more damage first; between equals, more foes hit; what does nothing or cannot go in, last */
const score = (f: Fit) => (f.why ? -1e6 : (f.evolution ? 1 : 0) + Math.log2(Math.max(0.01, f.reach)) + 0.25 * Math.log2(Math.max(0.01, f.dps)));

const bestOf = (fits: Fit[]) => fits.filter((f) => !f.why).sort((a, b) => score(b) - score(a))[0];

/** one part in one named slot */
export function fitInSlot(g: Game, t: Tower, slot: Slot, key: string): Fit {
  const [cat, id] = key.split(':'), r = t.recipe, weapon = DELIVERIES[r.delivery].name;
  if (slot === 'element') return r.element === id ? no(key, 'Already its element') : weigh(g, t, key, { ...r, element: id as ElementId });
  if (slot === 'when' || slot === 'what') {
    const n: Recipe = cat === 'when' ? { ...r, when: id as TriggerWhen } : { ...r, what: id as TriggerWhat };
    if (cat === 'what' && r.when === 'none') return withTrigger(g, t, key, n);
    if (cat === 'when' && id !== 'none' && r.when === 'none') { // a trigger needs a spell: take the best one owned
      const best = bestOf(ALL_WHAT.filter((w) => usable(g, `what:${w}`)).map((w) => weigh(g, t, key, { ...n, what: w })));
      if (!best) return no(key, 'Needs a Bonus effect rune first');
      const inert = whenInertReason(best.recipe!); return inert ? no(key, `Does nothing on ${weapon}: ${inert}`) : best;
    }
    if (recipeCost(n) === recipeCost(r) && n.when === r.when && n.what === r.what) return no(key, 'Already in');
    const inert = whenInertReason(n);
    return inert ? no(key, `Does nothing on ${weapon}: ${inert}`) : weigh(g, t, key, n);
  }
  const i = Number(slot.split(':')[1]), mods = [...r.mods];
  if (mods[i] === id) return no(key, 'Already here');
  if (!mayTake(mods, id as ModId, i)) return no(key, 'Already in this tower');
  mods[Math.min(i, mods.length)] = id as ModId;
  const n = { ...r, mods }, inert = inertReason(n, id as ModId);
  return inert ? no(key, `Does nothing on ${weapon}: ${inert}`) : weigh(g, t, key, n, r.mods[i] ?? null);
}
function withTrigger(g: Game, t: Tower, key: string, n: Recipe): Fit {
  const whens = ALL_WHEN.filter((w) => w !== 'none' && usable(g, `when:${w}`)).map((w) => ({ ...n, when: w })).filter((x) => !whenInertReason(x));
  return bestOf(whens.map((x) => weigh(g, t, key, x))) ?? no(key, 'Needs a Trigger rune first, such as On Kill');
}

/** by kind, then rarity: a list that never says which part is best. Finding that out is the player's */
const place = (key: string) => { const [cat, id] = key.split(':'); return cat === 'mod' ? JOBS.findIndex(([j]) => j === MOD_JOB[id as ModId]) * 10 + MODS[id as ModId].rarity : partInfo(key)?.rarity ?? 0; };
const inOrder = (a: Fit, b: Fit) => Number(!!a.why) - Number(!!b.why) || place(a.key) - place(b.key);

/** everything you own for a slot, always in the same order; what cannot go in comes last and says why */
export function optionsFor(g: Game, t: Tower, slot: Slot): Fit[] {
  if (slot === 'core') return Object.keys(g.run.cores).filter((id) => g.run.cores[id] > 0 && CORE_BY_ID[id]?.kind === 'socket').map((id) => fitRune(g, t, `core:${id}`)).sort(inOrder);
  const keys = slot === 'element' ? ALL_ELEMENTS.map((e) => `element:${e}`)
    : slot === 'when' ? ALL_WHEN.filter((w) => w !== 'none').map((w) => `when:${w}`) : slot === 'what' ? ALL_WHAT.map((w) => `what:${w}`) : ALL_MODS.map((m) => `mod:${m}`);
  return keys.filter((k) => usable(g, k)).map((k) => fitInSlot(g, t, slot, k)).filter((f) => !f.why.startsWith('Already')).sort(inOrder);
}

/** emptying a filled slot */
export function takeOut(g: Game, t: Tower, slot: Slot): Fit | null {
  const r = t.recipe;
  if (slot === 'when' || slot === 'what') return r.when === 'none' ? null : weigh(g, t, 'none', { ...r, when: 'none' });
  if (!slot.startsWith('mod')) return null;
  const i = Number(slot.split(':')[1]);
  return i < r.mods.length ? weigh(g, t, 'none', { ...r, mods: r.mods.filter((_, k) => k !== i) }, r.mods[i]) : null;
}

/** putting a rune or Keystone into a tower that has room for it. A full tower asks the player which part to give up */
export function fitRune(g: Game, t: Tower, key: string): Fit {
  const [cat, id] = key.split(':'), r = t.recipe;
  if (cat === 'core') {
    const k = CORE_BY_ID[id];
    if (!k || !(g.run.cores[id] > 0)) return no(key, 'None left');
    if ((t.cores?.length ?? 0) >= CORE_SLOTS) return no(key, 'Both its Keystone slots are full');
    if (k.fits && !k.fits(r)) return no(key, k.fitsText ?? 'Does not fit this tower');
    return { ...no(key, ''), recipe: null };
  }
  if (cat === 'delivery') return no(key, 'A weapon is for new towers: put it in a blueprint');
  if (cat === 'element') return fitInSlot(g, t, 'element', key);
  if (cat === 'when' || cat === 'what') return fitInSlot(g, t, cat, key);
  if (!mayTake(r.mods, id as ModId)) return no(key, 'Already in this tower');
  if (r.mods.includes(id as ModId) && r.mods.length >= slotsOf(t, g)) return no(key, 'Already in, and its slots are full');
  if (r.mods.length < slotsOf(t, g)) return fitInSlot(g, t, `mod:${r.mods.length}`, key);
  return no(key, 'Its rune slots are full. Choose one to swap');
}

/** every tower with room for it */
export function towersFor(g: Game, key: string): { t: Tower; fit: Fit }[] {
  return g.world.towers.map((t) => ({ t, fit: fitRune(g, t, key) })).filter((x) => !x.fit.why);
}
/** what fitting a rune would take today, cheapest and dearest tower; null when no tower can use it */
export function fitPrices(g: Game, key: string): [number, number] | null {
  const had = g.run.unlocked.has(key); if (!had) g.run.unlocked.add(key);
  const c = towersFor(g, key).map((x) => x.fit.cost); if (!had) g.run.unlocked.delete(key);
  return c.length ? [Math.min(...c), Math.max(...c)] : null;
}
/** towers with this rune in them now */
export function usersOf(g: Game, key: string): number {
  const [cat, id] = key.split(':');
  return g.world.towers.filter((t) => { const r = t.recipe; return cat === 'mod' ? r.mods.includes(id as ModId) : cat === 'element' ? r.element === id || r.element2 === id : cat === 'delivery' ? r.delivery === id : cat === 'when' ? r.when === id : cat === 'what' ? r.when !== 'none' && r.what === id : (t.cores ?? []).includes(id); }).length;
}

/** in battle a change can be taken back this long, in seconds the player sees (Game.played) */
export const UNDO_SECONDS = 10;
export interface Undo { id: number; wave: number; /** made in battle, and when */ battle: boolean; at: number; recipe: Recipe; /** what it was once fitted: anything done to it since ends the undo */ made: string; /** its paths and Keystones before, and the Keystones the change sent to the satchel */ specs?: string[]; cores?: string[]; back: string[]; paid: number; /** what the change added to its worth */ added: number; link: number; /** and what the change made of its route: one the player set since stays */ linked: number; label: string }
/** pay and fit. Hands back what undoes it, or null when it did not happen. */
export function applyFit(g: Game, t: Tower, f: Fit): Undo | null {
  if (f.why) return null;
  if (f.key.startsWith('core:')) { g.socketCore(t.id, f.key.slice(5)); return null; } // Keystones are free and stay in
  const gold = g.world.gold, worth = g.invested(t), u = { specs: t.specs, cores: t.cores, back: f.recipe ? g.keeps(t, f.recipe).back : [], id: t.id, wave: g.run.wave, battle: g.run.phase === 'wave', at: g.played, recipe: t.recipe, link: t.link ?? -1 }, aim = t.targetMode;
  if (!f.recipe || !g.reforge(t.id, f.recipe)) return null;
  t.targetMode = aim; // who it aims at is its own business
  return { ...u, linked: t.link ?? -1, made: state(t), paid: gold - g.world.gold, added: g.invested(t) - worth, label: f.key };
}
const state = (t: Tower) => JSON.stringify([t.recipe, t.specs ?? [], t.cores ?? []]);
/** seconds left to take a change back: no end between waves, UNDO_SECONDS in battle, 0 once the phase it was made in is over */
export function undoLeft(g: Game, u: Undo): number {
  if (g.run.wave !== u.wave || g.run.phase !== (u.battle ? 'wave' : 'build')) return 0;
  return u.battle ? Math.max(0, UNDO_SECONDS - (g.played - u.at)) : Infinity;
}
/** not once the tower was changed again, a Keystone it lost sits in another, nor when the gold its old parts gave back is spent */
export function canUndo(g: Game, u: Undo): boolean {
  const t = g.world.towerById(u.id);
  return !!t && undoLeft(g, u) > 0 && g.world.gold + u.paid >= 0 && state(t) === u.made && u.back.every((id) => (g.run.cores[id] ?? 0) >= u.back.filter((x) => x === id).length);
}
/** take the last change back for the full price: while the same build phase lasts, or for a few seconds in battle */
export function undoFit(g: Game, u: Undo): boolean {
  const t = g.world.towerById(u.id);
  if (!t || !canUndo(g, u)) return false;
  g.world.gold += u.paid; g.world.led.spend(t.id, -u.paid); t.recipe = u.recipe; t.specs = u.specs; t.cores = u.cores;
  for (const id of u.back) g.run.cores[id]--;
  (t as Tower & { invested?: number }).invested = g.invested(t) - u.added; if ((t.link ?? -1) === u.linked) t.link = u.link; t.evolution = evolutionOf(u.recipe)?.name;
  g.world.pruneRoutes(); g.world.recompileAll(); g.emit();
  return true;
}
export const modName = (m: ModId) => MODS[m].name;

/** how much dearer the next modifier makes all of a recipe's modifiers, in percent of their list price.
 *  Read back from recipeCost, which alone knows the rule, so this is 0 while there is no surcharge. */
export function nextSurcharge(r: Recipe): number {
  const base = recipeCost({ ...r, mods: [] }); let paid = 0, list = 0; // over every modifier, so rounding to whole prices evens out
  for (const m of ALL_MODS) { const mods = [...r.mods, m]; paid += recipeCost({ ...r, mods }) - base; for (const x of mods) list += MODS[x].cost; }
  return Math.round((paid / list - 1) * 20) * 5;
}
/** the one line about stacking modifiers; empty while the next one costs nothing extra */
export function surchargeLine(r: Recipe): string {
  const n = nextSurcharge(r);
  return n > 0 ? `Each rune makes the next one cost more. With one more, all cost ${n}% extra.` : '';
}
