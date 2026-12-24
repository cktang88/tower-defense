// What the player holds: a tower to place, a power to aim, a route or a graft to finish. Never two at once. Keys, the bar
// and clicks on the ground all come through here (main.ts, ui.ts), so they follow the same rules; no DOM and no renderer.
import type { Game } from './game';
import type { Tower } from '../sim/types';
import type { Recipe } from '../sim/components';
import { isRoutable } from '../sim/refraction';
import { floorOf } from '../sim/map';
import { heightReach, type TowerStats } from '../sim/recipe';
import { open, powerOpen } from './stages';
import { pick, type Course } from '../sim/boulder';
import { nextTurn, pickThrow, reachOf, type Plate, type Throw } from '../sim/spring';
import { nextLine, pickLine, type Line } from '../sim/wrecker';
import { POWER, POWERS, aimAt, buildWhy, powerState, towerWhy, type PowerId } from './powers';

export interface Hand {
  placing: number | null; // blueprint index
  selected: number | null; // tower id
  arming: PowerId | null;
  /** Absorb, second click: the tower that stays and grows (its first click is `arming` 'absorb') */
  grafting: number | null;
  /** Absorb: the tower whose preview the player has had time to see. Nothing is merged unseen. */
  seen?: number | null;
  routing: number | null; // tower a route is being drawn from
  /** the way a cradle in the hand will send its boulders (Course.key; none: the best one) */
  way?: number;
  moving?: number | null; // tower being carried to a new spot
  /** the tower slot touched last: the Forge opens on it, also when it is too dear to place */
  slot?: number;
  /** the phase tidy() saw last, to notice a wave beginning */
  phase?: string;
}
/** What came of a key, a press or a click. `refused`: nothing happened and nothing was paid; say why beside the bar. */
export interface Outcome {
  did: 'took' | 'dropped' | 'built' | 'cast' | 'absorbed' | 'refused';
  power?: PowerId; slot?: number; why?: string;
  /** what was built, to clear trees and rocks from under it */
  at?: { x: number; z: number; r: number };
}

const w0 = (g: Game, id: number): Tower | undefined => g.world.towerById(id);
export const holding = (h: Hand): boolean => h.placing !== null || h.arming !== null || h.grafting !== null || h.routing !== null || (h.moving ?? null) !== null;
/** put down what is held; a selected tower stays selected */
export function drop(h: Hand): void { h.seen = null; h.placing = h.arming = h.grafting = h.routing = h.moving = null; }

export function takeTower(g: Game, h: Hand, i: number): Outcome {
  if (!g.run.blueprints[i]) return { did: 'refused', slot: i, why: '' };
  const had = h.placing === i;
  h.slot = i;
  if (had) { drop(h); return { did: 'dropped', slot: i }; }
  const why = towerWhy(g, i);
  if (why) return { did: 'refused', slot: i, why };
  drop(h); h.selected = null; h.placing = i; h.way = undefined;
  return { did: 'took', slot: i };
}

export function takePower(g: Game, h: Hand, id: PowerId): Outcome {
  if (h.arming === id || (id === 'absorb' && h.grafting !== null)) { drop(h); return { did: 'dropped', power: id }; }
  const s = powerState(g, id);
  if (s.kind !== 'ready') return { did: 'refused', power: id, why: s.why };
  drop(h);
  if (id === 'absorb' && h.selected !== null) { h.grafting = h.selected; return { did: 'took', power: id }; } // the selected tower is the one that stays
  h.selected = null; h.arming = id;
  return { did: 'took', power: id };
}

export function takeRoute(g: Game, h: Hand): Outcome {
  const t = h.selected === null ? undefined : g.world.towerById(h.selected);
  if (!t) return { did: 'refused', why: 'Select a gun or a Prism first, then route it' };
  if (!isRoutable(t.recipe.delivery)) return { did: 'refused', why: 'This tower has no shots to route' };
  const had = h.routing === t.id;
  drop(h);
  if (had) return { did: 'dropped' };
  h.routing = t.id;
  return { did: 'took' };
}
/** a click with Absorb in hand on `hit`, the tower under the cursor or null: first the one that stays, then the one it takes */
export function useOn(g: Game, h: Hand, hit: number | null): Outcome | null {
  if (h.arming !== 'absorb' && h.grafting === null) return null;
  const no = (why: string): Outcome => ({ did: 'refused', power: 'absorb', why });
  if (hit === null) return no('Click a tower');
  if (h.grafting === null) { drop(h); h.grafting = h.selected = hit; return { did: 'took', power: 'absorb' }; }
  if (hit === h.grafting) return no('That is the one that stays');
  const s = powerState(g, 'absorb');
  if (s.kind !== 'ready') { drop(h); return no(s.why); }
  if (h.seen !== hit) return no('Look at the preview, then click again');
  const a = h.grafting, b = g.world.towerById(hit);
  drop(h); // paying redraws the panels: an empty hand has nothing to complain about
  if (!b || !g.graft(a, hit)) return no('Not these two');
  h.selected = a;
  return { did: 'absorbed', power: 'absorb', at: { x: b.x, z: b.z, r: 0 } };
}
/** Esc and right-click: Absorb goes back one step, everything else is put down */
export function stepBack(h: Hand): void {
  const back = h.grafting !== null;
  drop(h);
  if (back) { h.arming = 'absorb'; h.selected = null; }
}

/** pick the selected tower up, to set it down somewhere else */
export function takeMove(g: Game, h: Hand): Outcome {
  const t = h.selected === null ? undefined : g.world.towerById(h.selected);
  if (!t) return { did: 'refused', why: 'Select a tower first, then move it' };
  const had = h.moving === t.id, why = g.moveBlock(t);
  if (why && !had) return { did: 'refused', why };
  drop(h);
  if (had) return { did: 'dropped' };
  h.moving = t.id; h.way = t.way;
  return { did: 'took' };
}

/** the tower in the hand; `as`: the one in `moving`, reforged to that recipe */
function inHand(g: Game, h: Hand, as?: Recipe) {
  const m = h.moving != null ? g.world.towerById(h.moving) : undefined, r = as ?? (h.placing !== null ? g.run.blueprints[h.placing] : m?.recipe), own = as || h.placing !== null ? undefined : m?.stats;
  return { m, r, get s() { return own ?? g.compile(r!); } };
}
/** the ways a cradle in the hand could send its boulders from (x, y, z), and the one it would take; null: no cradle in the hand */
export function handWays(g: Game, h: Hand, x: number, y: number, z: number, as?: Recipe): { all: Course[]; on: Course | null } | null {
  const w = g.world, held = inHand(g, h, as), { m, r } = held;
  if (r?.delivery !== 'boulder') return null;
  const s = held.s;
  const all = w.boulders.waysAt(-1, x, y, z, s.range * heightReach(y, 'boulder'), s.speed, s.accel);
  return { all, on: pick(all, h.way ?? (as ? undefined : m?.way)) };
}
/** the ways a Spring Plate in the hand could throw from (x, y, z), the one it would take, and the plate itself; null: no such tower in the hand */
export function handThrow(g: Game, h: Hand, x: number, y: number, z: number, as?: Recipe): { all: readonly Throw[]; on: Throw | null; reach: number; plates: Plate[]; throws: Throw[] } | null {
  const w = g.world, held = inHand(g, h, as), { m, r } = held;
  if (r?.delivery !== 'spring') return null;
  const s = held.s;
  const reach = reachOf(s), all = w.plates.waysAt(m ? m.id : -1, x, y, z, s.range * heightReach(y, 'spring'), reach), on = pickThrow(all, h.way ?? (as ? undefined : m?.way));
  return { all, on, reach, ...(on ? w.plates.row(m ? m.id : -1, on, s) : { plates: [], throws: [] }) };
}
/** the lines a Wrecking Ball in the hand could swing along from (x, y, z), and the one it would take; null: no such tower in the hand */
export function handLine(g: Game, h: Hand, x: number, y: number, z: number, as?: Recipe): { all: Line[]; on: Line | null; stats: TowerStats } | null {
  const w = g.world, held = inHand(g, h, as), { m, r } = held;
  if (r?.delivery !== 'wrecker') return null;
  const s = held.s;
  const all = w.wreckers.linesAt(m ? m.id : -1, x, y, z, s.range * heightReach(y, 'wrecker'), s);
  return { all, on: pickLine(all, h.way ?? (as ? undefined : m?.way)), stats: s };
}
/** a cradle, a plate and a crane need a road beside them, or they never do anything: what is missing at (x, z), or '' */
export function needWhy(g: Game, h: Hand, x: number, z: number, as?: Recipe): string {
  [x, z] = g.siteAt(x, z) ?? [x, z];
  const y = floorOf(g.map, x, z);
  return handWays(g, h, x, y, z, as)?.on === null ? 'No road in reach for its boulders'
    : handThrow(g, h, x, y, z, as)?.on === null ? 'No free road beside it for the plate'
      : handLine(g, h, x, y, z, as)?.on === null ? 'No room beside it for the ball to swing over a road' : '';
}
/** T with a cradle, a plate or a crane in the hand: the next way from there. False when it is not one, or there is only one way. */
export function turnWay(g: Game, h: Hand, x: number, y: number, z: number): boolean {
  const p = handThrow(g, h, x, y, z);
  if (p) { const n = nextTurn(p.all, p.on); if (!n) return false; h.way = n.key; return true; }
  const c = handLine(g, h, x, y, z);
  if (c) { const n = nextLine(c.all, c.on); if (!n) return false; h.way = n.key; return true; }
  const l = handWays(g, h, x, y, z);
  if (!l?.on || l.all.length < 2) return false;
  h.way = l.all[(l.all.indexOf(l.on) + 1) % l.all.length].key;
  return true;
}

/** the hotkeys of the hand; null: not one of them */
export function handKey(g: Game, h: Hand, k: string): Outcome | null {
  if (k.length !== 1) return null;
  if (k >= '1' && k <= String(Math.min(6, g.run.blueprints.length))) return takeTower(g, h, Number(k) - 1);
  if (k === 'l' && open(g, 'prism')) return takeRoute(g, h);
  if (k === 'n' && open(g, 'move')) return takeMove(g, h);
  const p = POWERS.find((q) => q.key.toLowerCase() === k && powerOpen(g, q.id));
  return p ? takePower(g, h, p.id) : null;
}

/**
 * The world moved on: put down what can no longer be used, and say why if the player was aiming. Cheap enough for every
 * redraw of the panels. Things that are merely in the way (a reward, the Forge, a menu) empty the hand without a word.
 */
export function tidy(g: Game, h: Hand, covered: boolean): Outcome | null {
  const w = g.world, r = g.run;
  if (h.selected !== null && !w.towerById(h.selected)) h.selected = null;
  if (h.routing !== null && !w.towerById(h.routing)) h.routing = null;
  if (h.grafting !== null && !w.towerById(h.grafting)) h.grafting = null;
  if (h.moving != null && !w.towerById(h.moving)) h.moving = null;
  const began = h.phase === 'build' && r.phase === 'wave';
  h.phase = r.phase;
  if (!holding(h)) return null;
  // the battle needs a free hand: a click on a foe or a tower must look at it
  if (began || covered || (r.phase !== 'build' && r.phase !== 'wave')) { drop(h); return null; }
  if (h.placing !== null) { const slot = h.placing, why = towerWhy(g, slot); if (why) { drop(h); return { did: 'refused', slot, why }; } }
  if (h.arming || h.grafting !== null) {
    const power = h.arming ?? 'absorb', s = powerState(g, power);
    if (s.kind !== 'ready') { drop(h); return { did: 'refused', power, why: r.phase !== 'wave' && s.coin === 'mana' ? 'The wave is over' : s.why }; }
  }
  return null;
}

/** Why the tower in the hand (new, or picked up to move) can not stand at (x, z), or ''. The preview is green exactly when this is '': the click asks the same. */
export function spotWhy(g: Game, h: Hand, x: number, z: number): string {
  if (h.placing !== null) return towerWhy(g, h.placing) || buildWhy(g, x, z) || onlyPrism(g, g.run.blueprints[h.placing], x, z) || needWhy(g, h, x, z);
  const t = h.moving != null ? w0(g, h.moving) : undefined;
  return !t ? 'Not here' : g.moveBlock(t) || (g.canPlace(x, z, t.id) ? '' : buildWhy(g, x, z) || 'Not here') || needWhy(g, h, x, z);
}
function onlyPrism(g: Game, r: Recipe, x: number, z: number): string {
  const c = g.level?.crystal, s = g.siteAt(x, z);
  return c && s && r.delivery !== 'prism' && s[0] === c[0] && s[1] === c[1] ? 'Only a Prism fits here' : '';
}
/** how far the pointer may slide between press and release and still click: with something in the hand a click must not turn into dragging the map */
export const clickSlack = (h: Hand): number => (holding(h) ? 24 : 5);

/** A click on the ground with a tower or a power in hand. A spot that does not work keeps it in hand and costs nothing. */
export function useAt(g: Game, h: Hand, x: number, z: number, more: boolean, y?: number): Outcome | null {
  if (h.placing !== null) {
    const slot = h.placing, b = g.run.blueprints[slot], why = spotWhy(g, h, x, z);
    if (why) return { did: 'refused', slot, why };
    h.placing = null; // paying redraws the panels: an empty hand has nothing to complain about
    const t: Tower | null = g.placeTower(b, x, z);
    if (t && b.delivery === 'boulder') t.way = handWays(g, { ...h, placing: slot }, t.x, t.y, t.z)?.on?.key;
    if (t && b.delivery === 'spring') { t.way = handThrow(g, { ...h, placing: slot }, t.x, t.y, t.z)?.on?.key ?? -1; g.world.plates.waysOf(t); }
    if (t && b.delivery === 'wrecker') { t.way = handLine(g, { ...h, placing: slot }, t.x, t.y, t.z)?.on?.key ?? -1; g.world.wreckers.linesOf(t); }
    if (t && more && g.world.gold >= g.towerPrice(b)) h.placing = slot;
    return t ? { did: 'built', slot, at: { x: t.x, z: t.z, r: 3.2 } } : { did: 'refused', slot, why: 'Not here' };
  }
  if (h.moving != null) {
    const t = w0(g, h.moving), why = spotWhy(g, h, x, z);
    if (!t || why) return { did: 'refused', why };
    const hung = handLine(g, h, x, floorOf(g.map, x, z), z);
    const at = (handThrow(g, h, x, floorOf(g.map, x, z), z)?.on ?? hung?.on) as { key?: number } | null | undefined;
    h.moving = null;
    g.moveTower(t.id, x, z);
    if (t.recipe.delivery === 'spring') { t.way = at?.key ?? -1; g.world.plates.waysOf(t); }
    else if (t.recipe.delivery === 'wrecker') { t.way = at?.key ?? -1; t.balls = undefined; g.world.wreckers.linesOf(t); }
    else if (h.way !== undefined) t.way = h.way;
    return { did: 'built', at: { x: t.x, z: t.z, r: 3.2 } };
  }
  const id = h.arming;
  if (!id || id === 'absorb') return null;
  const s = powerState(g, id);
  if (s.kind !== 'ready') { drop(h); return { did: 'refused', power: id, why: s.why }; }
  const a = aimAt(g, id, x, z, y);
  if (!a.ok) return { did: 'refused', power: id, why: a.why };
  h.arming = null;
  const done = (did: Outcome['did'], ok: boolean, at?: Outcome['at']): Outcome => {
    if (!ok) { h.arming = id; return { did: 'refused', power: id, why: 'Not here' }; }
    if (more && POWER[id].many && powerState(g, id).kind === 'ready') h.arming = id;
    return { did, power: id, at };
  };
  switch (id) {
    case 'smelter': return done('built', g.placeSmelter(a.x, a.z), { x: a.x, z: a.z, r: 4.5 });
    case 'post': return done('built', g.placePost(a.x, a.z, a.y));
    case 'barricade': return done('built', g.placeBarricade(a.x, a.z, a.y));
    default: return done('cast', g.castAbility(g.abilities.find((q) => q.id === id)!, a.x, a.z, a.y));
  }
}
