// Absorb: one tower takes another into itself. What comes out of it is worked out here, once: Game.graft carries it out and
// the preview shows it, so the figures on the card are the figures the player gets.
import type { Game } from './game';
import type { Tower } from '../sim/types';
import { MODS, RUNES, type ElementId, type ModId, type Recipe } from '../sim/components';
import { CORE_BY_ID, CORE_SLOTS } from '../sim/cores';
import { ELEMENT_WORD } from '../sim/surface';
import { evolutionOf } from './run';
import { mayTake } from './satchels';

export interface Merge {
  recipe: Recipe; level: number;
  /** Keystones on the tower that stays, and those that go back to the satchel */
  cores: string[]; back: string[]; /** how many moved over: the last ones of `cores` */ stones: number;
  gained: ModId[]; lost: ModId[];
}
/** the tower that comes out when `a` absorbs `b`. Changes neither. */
export function mergeTowers(a: Tower, b: Tower): Merge {
  const twice = b.recipe.mods.filter((m, i) => !mayTake([...a.recipe.mods, ...b.recipe.mods.slice(0, i)], m)), all = [...a.recipe.mods, ...b.recipe.mods.filter((m, i) => mayTake([...a.recipe.mods, ...b.recipe.mods.slice(0, i)], m))], room = Math.max(a.recipe.mods.length, a.stats.slots + (RUNES.slots ? 1 : 2)), mods = all.slice(0, room), A = a.recipe, B = b.recipe;
  const recipe: Recipe = { ...A, mods, element2: B.element !== A.element ? B.element : B.element2 ?? A.element2 };
  if (recipe.when === 'none' && B.when !== 'none') { recipe.when = B.when; recipe.what = B.what; }
  const cores: string[] = [], back: string[] = [];
  for (const id of a.cores ?? []) if (CORE_BY_ID[id]?.fits?.(recipe) !== false) cores.push(id); else back.push(id); // what it takes in can turn its own Keystone out
  const own = cores.length;
  for (const id of b.cores ?? []) if (cores.length < CORE_SLOTS && CORE_BY_ID[id]?.fits?.(recipe) !== false) cores.push(id); else back.push(id);
  return { recipe, level: Math.max(a.level, b.level), cores, back, stones: cores.length - own, gained: mods.slice(A.mods.length), lost: [...all.slice(room), ...twice] };
}

export interface Figures { damage: number; dps: number; rate: number; range: number; level: number }
const figures = (g: Game, t: Tower): Figures => ({ damage: t.stats.damage, dps: t.stats.dps * t.stats.rampMax, rate: t.stats.rate, range: g.world.effectiveRange(t), level: t.level });
export interface Absorption {
  a: number; b: number; cost: number; merge: Merge;
  before: Figures; after: Figures; /** damage per second of the tower that disappears */ other: number;
  elements: { before: ElementId[]; after: ElementId[] };
  evolution: string; /** what is gone afterwards, in plain sentences */ losses: string[];
}
/** what absorbing would do, without doing it; null when these two cannot */
export function previewAbsorb(g: Game, aId: number, bId: number): Absorption | null {
  const w = g.world, a = w.towerById(aId), b = w.towerById(bId);
  if (!a || !b || a === b) return null;
  const merge = mergeTowers(a, b), evolution = evolutionOf(merge.recipe)?.name;
  const t: Tower = { ...a, recipe: merge.recipe, level: merge.level, cores: merge.cores, evolution, link: a.link === bId ? -1 : a.link };
  // the real rules, on a field where the two are one already
  const real = w.towers;
  try { w.towers = real.filter((o) => o !== b).map((o) => (o === a ? t : o)); w.recompile(t); } finally { w.towers = real; }
  if (a.recipe.delivery === 'prism') w.recompile(a); // its lens is kept by tower id
  const els = (r: Recipe) => [r.element, ...(r.element2 && r.element2 !== r.element ? [r.element2] : [])], now = els(merge.recipe);
  const losses: string[] = [], n = (k: number, one: string) => `${k} ${one}${k === 1 ? '' : 's'}`;
  if (merge.lost.length) losses.push(`No room for ${merge.lost.map((m) => MODS[m].name).join(', ')}`);
  for (const e of new Set([...els(a.recipe), ...els(b.recipe)])) if (!now.includes(e)) losses.push(`${ELEMENT_WORD[e]} element is lost`);
  if (b.recipe.when !== 'none' && a.recipe.when !== 'none') losses.push('Its bonus effect is lost');
  if (a.evolution && !evolution) losses.push(`No longer ${/^[aeiou]/i.test(a.evolution) ? 'an' : 'a'} ${a.evolution}`);
  if (b.specs?.length) losses.push(`Its ${n(b.specs.length, 'specialisation')} ${b.specs.length === 1 ? 'is' : 'are'} lost`);
  if (b.mutation) losses.push('Its mutation is lost');
  const fed = real.filter((o) => o.link === bId && o !== a).length;
  if (fed) losses.push(`${n(fed, 'gun')} ${fed === 1 ? 'loses its' : 'lose their'} Prism`);
  return { a: aId, b: bId, cost: g.graftCost(), merge, before: figures(g, a), after: figures(g, t), other: figures(g, b).dps, elements: { before: els(a.recipe), after: now }, evolution: evolution && evolution !== a.evolution ? evolution : '', losses };
}

