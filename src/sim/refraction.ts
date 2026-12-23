// Refraction Circuits (docs/design/new-dimension.md): the battlefield is the wand.
//
// A Prism Lens never fires. A Gatling, Siege Orb, Tesla Coil, Focus Lens or Harpoon Gun *routed* into a Prism shoots at the
// lens instead of the horde, and every shot that passes through it is refracted:
//   1. Element: the shot takes the lens element and keeps its old one as the second element
//      (a shot carries the last two elements it touched; mixed elements set off the usual reactions).
//   2. Focus: +20% damage per lens, or +50% when the lens shares the shot's element (Attuned).
//   3. The lens's modifiers are added to the shot (blast, pierce, chain, homing, fields, Fracture fans it out...).
//   4. The shot leaves for the next lens on the route, or for the last lens's own target.
// A Prism may be routed into another Prism: routes form a forest (no cycles), at most MAX_LENSES deep.
// Pure and deterministic: World (src/sim/world.ts) owns the geometry; this file owns the rules and the text.
import { ALL_MODS, ELEMENT_INDEX, type DeliveryId, type ElementId, type ModId, type Recipe } from './components';

/** height of the floating lens crystal above the tower's base (the renderer puts the crystal here too) */
export const PRISM_LENS_Y = 5.6;
/** lenses one shot may pass through */
export const MAX_LENSES = 4;
/** deliveries that fire directed shots and may be routed into a Prism */
export const ROUTABLE: readonly DeliveryId[] = ['bolt', 'cannon', 'arc', 'beam', 'harpoon'];
export const isRoutable = (d: DeliveryId) => ROUTABLE.includes(d) || d === 'prism';
/** damage bonus per lens, and per lens of the shot's own element */
export const FOCUS = 0.2;
export const ATTUNED = 0.5;
/** a lens focuses harder the more the shot already carries: this much per different modifier earlier lenses gave it... */
export const RICH = 0.15;
/** ...and this much when it brings an element the shot has not worn yet. So a varied chain beats a repeated one, and the
 *  lens with the most modifiers belongs first. */
export const FRESH = 0.25;
/** each lens level adds this much Focus */
export const FOCUS_PER_LEVEL = 0.03;
/** a fanned copy (lens Fracture / Volley) carries this share of the shot's damage */
export const FAN_SHARE = 0.6;
/** lens XP per refraction (the source keeps the kill credit) */
export const LENS_XP = 0.04;

/** Why a route is refused (World.routeBlock): the source fires no directed shots, the target is no Prism, it would
 *  loop, it would pass too many lenses, or the lens is out of the source's range. */
export type RouteBlock = 'source' | 'self' | 'target' | 'loop' | 'depth' | 'range';

/** modifiers that do nothing inside a lens, and why (the forge shows these as warnings) */
export const LENS_INERT: Partial<Record<ModId, string>> = {
  orbit: 'a bent shot leaves at once; it cannot circle the Prism',
  return: 'bent shots do not fly home',
  shatter: 'kills belong to the source tower, not the Prism',
  vortex: 'a Prism counts no shots of its own',
  longshot: 'range and scope belong to the gun: put it on the source tower',
  rail: 'a bent shot is no longer one straight line: put it on a tower that fires directly',
  spinup: 'a Prism has no barrels: put it on the source tower',
};

/** What one lens does to every shot that passes through it (compiled from the Prism's recipe and level). */
export interface Lens {
  element: ElementId;
  /** damage multiplier when the shot's element differs / matches the lens element */
  focus: number;
  attuned: number;
  /** Overcharge ×1.8 and Colossus ×1.4 each */
  damageMul: number;
  explosive: number; giant: number;
  pierce: number; bounce: number; chain: number;
  homing: number; lingering: number; accel: number; growing: number;
  /** Serrated, Hex, Catalyst: bleed share, curse stacks, and "every Nth hit detonates" (0: never) */
  bleed: number; curse: number; catalyst: number;
  /** Hasten: refracted shots fly this much faster */
  speedMul: number;
  /** total copies leaving the lens (1 = no fan); each copy is FAN_SHARE of the shot */
  fan: number;
  /** Mitosis: chance of a full-strength twin */
  twin: number;
  /** the different modifiers this lens adds (bit per ALL_MODS index), and what it gives per modifier already on the shot */
  mods: number; rich: number;
  /** White Light: the elements of every tower that feeds it (a bit for each); 0: none */ all?: number;
}

export function lensOf(r: Recipe, level = 1, law = false): Lens {
  const n = (m: ModId) => r.mods.reduce((k, x) => k + (x === m ? 1 : 0), 0);
  const lv = FOCUS_PER_LEVEL * (Math.max(1, level) - 1);
  const k = law ? 2 : 1;
  const fan = (n('split') ? 3 : 1) + 2 * n('multishot');
  return {
    element: r.element,
    focus: 1 + (FOCUS + lv) * k,
    attuned: 1 + (ATTUNED + lv) * k,
    damageMul: Math.pow(1.8, n('overcharge')) * Math.pow(1.4, n('giant')),
    explosive: n('explosive'), giant: n('giant'),
    pierce: 3 * n('pierce'), bounce: 3 * n('bounce'), chain: 2 * n('chain'),
    homing: 5 * n('homing'), lingering: 3 * n('lingering'), accel: 1.2 * n('accelerate'),
    growing: n('growing') ? 1 + 2 * n('growing') : 1,
    bleed: 0.12 * n('serrated'), curse: n('hex'), catalyst: n('catalyst') ? 4 : 0,
    speedMul: Math.pow(1.6, n('rapid')),
    fan, twin: Math.min(1, 0.25 * n('duplicate')),
    mods: r.mods.reduce((b, m) => (LENS_INERT[m] || m === 'resonator' ? b : b | (1 << ALL_MODS.indexOf(m))), 0), rich: RICH,
  };
}

/** The per-shot fields a lens rewrites. World's projectiles have them all; zaps and beams use a scratch carrier. */
export interface Carrier {
  element: ElementId; element2?: ElementId;
  damage: number; aoe: number; size: number; knock: number;
  pierce: number; bounce: number; chain: number;
  homing: number; lingering: number; accel: number; growing: number;
  bleed: number; curse: number; catalyst: number;
  /** different modifiers earlier lenses gave the shot, and elements it has worn since its first lens (bit masks) */
  seen: number; worn: number;
}
const bits = (n: number) => { let c = 0; for (; n; n &= n - 1) c++; return c; };

/** Refract one shot through one lens (mutates the carrier). Returns the damage multiplier applied. */
export function applyLens(c: Carrier, L: Lens): number {
  let mul: number;
  if (L.element === c.element) mul = L.attuned;
  else { mul = L.focus; }
  const el = 1 << ELEMENT_INDEX[L.element];
  mul += L.rich * bits(c.seen) + (c.worn && !(c.worn & el) ? FRESH : 0);
  c.worn |= el | (1 << ELEMENT_INDEX[c.element]); c.seen |= L.mods;
  if (L.element !== c.element) { c.element2 = c.element; c.element = L.element; }
  mul *= L.damageMul;
  c.damage *= mul;
  for (let i = 0; i < L.giant; i++) { c.size *= 2; c.aoe = c.aoe > 0 ? c.aoe * 1.6 : 0; c.knock += 2; }
  if (L.explosive) c.aoe = c.aoe > 0 ? c.aoe * (1 + 0.6 * L.explosive) : 3 * L.explosive;
  c.pierce += L.pierce; c.bounce += L.bounce; c.chain += L.chain;
  c.homing += L.homing; c.lingering += L.lingering;
  c.accel += L.accel;
  c.bleed += L.bleed; c.curse += L.curse; if (L.catalyst) c.catalyst = c.catalyst ? Math.min(c.catalyst, L.catalyst) : L.catalyst;
  c.growing = Math.max(c.growing, L.growing);
  return mul;
}

/** A blank carrier for a shot of `element` and `damage` (zaps, beams, and the forge's previews). */
export function carrier(element: ElementId, damage = 1, element2?: ElementId): Carrier {
  return { element, element2, damage, aoe: 0, size: 0.2, knock: 0, pierce: 0, bounce: 0, chain: 0, homing: 0, lingering: 0, accel: 0, growing: 1, bleed: 0, curse: 0, catalyst: 0, seen: 0, worn: 0 };
}

/** Run a shot of `element` through a list of lens recipes, in route order: the circuit's net effect. */
export function circuit(element: ElementId, lenses: Recipe[], level = 1, law = false) {
  const c = carrier(element);
  let copies = 1;
  for (const r of lenses) { const L = lensOf(r, level, law); applyLens(c, L); copies *= L.fan; }
  // each fanned copy carries FAN_SHARE: the circuit's damage per copy, and the total across copies
  const per = c.damage * Math.pow(FAN_SHARE, lenses.reduce((k, r) => k + (lensOf(r).fan > 1 ? 1 : 0), 0));
  return { carrier: c, copies, perCopy: per, total: per * copies };
}

/** One plain-English line for what a lens does to a shot ("+frost · Fracture fans it ×3 · +20% Focus"). */
export function lensLine(r: Recipe, level = 1, law = false): string {
  const L = lensOf(r, level, law);
  const bits: string[] = [`turns ${r.element}`];
  if (L.fan > 1) bits.push(`splits into ${L.fan}`);
  if (L.explosive) bits.push('explodes');
  if (L.pierce) bits.push(`pierces ${L.pierce} more`);
  if (L.bounce) bits.push(`bounces ${L.bounce} more times`);
  if (L.chain) bits.push(`chains to ${L.chain} more`);
  if (L.homing) bits.push('seeks enemies');
  if (L.lingering) bits.push(`leaves ground of its element for ${L.lingering}s`);
  if (L.accel) bits.push('speeds up');
  if (L.bleed) bits.push('makes enemies bleed');
  if (L.curse) bits.push(`adds ${L.curse} Curse a hit`);
  if (L.catalyst) bits.push(`every ${L.catalyst}th hit detonates burns, poison and bleeds`);
  if (L.growing > 1) bits.push(`grows up to ×${L.growing}`);
  if (L.speedMul > 1) bits.push(`flies ${Math.round((L.speedMul - 1) * 100)}% faster`);
  if (L.twin) bits.push(`has a ${Math.round(L.twin * 100)}% chance of a copy`);
  const dm = L.damageMul;
  bits.push(`deals +${Math.round((L.focus * dm - 1) * 100)}% damage (+${Math.round((L.attuned * dm - 1) * 100)}% on ${r.element} shots)`);
  return bits.join(', ');
}
