// What reaches a flyer. One place answers it for every part, a whole recipe, a tower on the field and a wave's roads,
// so no text or badge has to know. tests/air.test.ts fires every part, spell and defender at flyers in the live sim and
// fails when an answer here is wrong, so a new part that breaks the default ("works on flyers") cannot ship unnoticed.
//
// How the sim decides: blasts, pulses, zaps, chains, beams, rails, black holes and mines measure distance on the map
// and ignore height. Only shots in flight are height-checked. What lies on the ground (fields, burning or icy road,
// plague, coins) and whoever stands on it (militia) skips a flyer until gravity drags it down (World.aloft).
import { DELIVERIES, ELEMENTS, MODS, TRIGGER_WHAT, type DeliveryId, type ElementId, type ModId, type Recipe, type TriggerWhat, type TriggerWhen, type TargetMode } from './components';
import { INERT } from './inert';
import { compileRecipe, type TowerStats } from './recipe';
import { ENEMY_TYPES } from './enemies';
import { VERB } from './surface';
import { FORTRESS, type MapData } from './map';
import type { WavePlan } from './waves';
import type { Tower } from './types';

/** yes: hits flyers. part: some of it does (splash, or only the hit and not the ground it leaves). no: ground only. */
export type AirLevel = 'yes' | 'part' | 'no';
/** weapons that never aim at a flyer */
export const GROUND_ONLY: ReadonlySet<DeliveryId> = new Set<DeliveryId>(['cannon']);
export interface Air { level: AirLevel; why: string }
/** the words that go with the icons: long for lines of text, short for badges */
export const AIR_WORD: Record<AirLevel, string> = { yes: 'Hits flyers', part: 'Partly hits flyers', no: 'Ground only' };
export const AIR_SHORT: Record<AirLevel, string> = { yes: 'Air', part: 'Part', no: 'Ground' };

const yes = (why: string): Air => ({ level: 'yes', why }), part = (why: string): Air => ({ level: 'part', why }), no = (why: string): Air => ({ level: 'no', why });
const FLYERS = ENEMY_TYPES.filter((d) => d.flying);

/** Halo shots circle at chest height (World.updateProjectiles): true when a grown shot still brushes every kind of flyer */
function ringReaches(s: TowerStats): boolean {
  const top = 1.1 + 0.3, rad = 0.35 + s.size * 0.6 * s.growing;
  return FLYERS.every((d) => (d.alt ?? 0) + d.height * 0.55 - top <= d.height * 0.7 + rad);
}
/** the shots circle the tower instead of flying at their target (rails and Longshot Gatlings are lines, not shots) */
const rings = (r: Recipe, s: TowerStats) => s.orbit && !ringReaches(s) && r.delivery === 'bolt' && !s.rail && !s.hitscan;

const ELEMENT_AIR: Record<ElementId, Air & { ground?: string }> = {
  fire: { ...part('Its hits burn flyers. The flames on the road pass under them.'), ground: 'the flames on the road' },
  frost: { ...part('Its hits chill and freeze flyers. The ice on the road does not touch them.'), ground: 'the ice on the road' },
  lightning: yes('Hits flyers and jumps between them.'),
  gravity: yes(`Hits flyers and drags them down for ${VERB.groundTime}s, where everything can reach them.`),
  poison: { ...part('Its hits poison flyers. Poison on the road does not, and Rime Wraiths take 80% less.'), ground: 'the poison on the road' },
  arcane: yes('Hits flyers and sends them back too.'),
  gold: { ...part('Hits flyers and pays its bounty. They never land for coins.'), ground: 'the coins' },
};
/** the ground an element leaves (Residue) that still reaches a flyer: static arcs up, a gravity well has no floor */
const FIELD_AIR: readonly ElementId[] = ['lightning', 'gravity'];

function deliveryAir(d: DeliveryId): Air {
  switch (d) {
    case 'mine': return yes('Mines go off under flyers and the blast reaches them.');
    case 'prism': return yes('It never fires, but the shots it bends can aim at flyers.');
    case 'cannon': return no('Its heavy shells burst on the ground, under every flyer.');
    case 'meteor': return yes('It lands on the ground below, and the blast reaches flyers.');
    case 'summon': return yes('Familiars leap at flyers too.');
    case 'boulder': return no('It rolls on the road, under every flyer.');
    case 'spring': return no('It throws whoever stands on it. Flyers never do.');
    case 'wrecker': return no('The ball swings low over the road, under every flyer.');
    case 'nova': return yes('The pulse reaches flyers overhead.');
    default: return yes('Aims at flyers like any other enemy.');
  }
}
function modAir(m: ModId, r: Recipe): Air {
  const d = r.delivery;
  if (d !== 'prism') {
    if (m === 'orbit') {
      const s = compileRecipe({ ...r, mods: [...r.mods.filter((x) => x !== 'orbit'), 'orbit'] });
      if (rings(r, s)) return part('Its shots circle at knee height and pass under flyers, except on a slope. Blasts and chains still reach them.');
    }
    if (m === 'split' && d === 'nova') return part('The pulse hits flyers. Its shards skim the ground and mostly pass under them.');
    if (m === 'shatter') return no('Its shards burst from the ground and pass under flyers.');
    if (m === 'giant') return yes('Hits flyers, but cannot knock them back.');
  }
  if (m === 'lingering') {
    const els = [r.element, ...(r.element2 ? [r.element2] : [])], up = els.filter((e) => FIELD_AIR.includes(e)).length;
    return up === els.length ? yes(r.element === 'gravity' ? 'The gravity well pulls flyers in.' : 'The static arcs up at flyers.')
      : up ? part('Only some of the ground it leaves reaches flyers.') : no('The ground it leaves passes under flyers, until gravity drags them down.');
  }
  return yes('Works on flyers like on any other enemy.');
}
const whenAir = (w: TriggerWhen): Air => yes(w === 'shatter' ? 'Flyers freeze too, so killing a frozen one fires it.' : w === 'timer' ? 'It goes off among flyers too.' : 'Hits on flyers fire it too.');
const whatAir = (x: TriggerWhat): Air => (x === 'shards' ? part('The shards reach flyers only when they burst beside one. On a kill they start from the ground.') : yes(x === 'recast' ? 'The new shot can aim at flyers.' : 'It reaches flyers in its area.'));
const targetAir = (t: TargetMode): Air => yes(t === 'air' ? 'Shoots flyers first, then the rest.' : 'Picks flyers too.');

/**
 * The answer for one part, as it would work in recipe `r`. Null when the part does nothing there.
 * `cat` as in partKey ('delivery', 'element', 'mod', 'when', 'what'), plus 'target'.
 */
export function partAir(cat: string, id: string, r: Recipe = { delivery: 'bolt', element: 'arcane', mods: [], when: 'none', what: 'nova' }): Air | null {
  switch (cat) {
    case 'delivery': return deliveryAir(id as DeliveryId);
    case 'element': return ELEMENT_AIR[id as ElementId];
    case 'mod': return INERT[id as ModId]?.[r.delivery] ? null : modAir(id as ModId, r);
    case 'when': return id === 'none' ? null : whenAir(id as TriggerWhen);
    case 'what': return whatAir(id as TriggerWhat);
    case 'target': return targetAir(id as TargetMode);
    default: return null;
  }
}

export interface RecipeAir extends Air {
  /** parts whose own effect misses flyers, as words: "Brittle Hex shards" */
  under: string[];
  /** level 'part': what still gets through ("Detonator"), and what to change */
  through: string[];
}
const listed = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/** Does this tower hit flyers? `s` is its compiled recipe: pass a tower's own stats so sockets and paths count. */
export function recipeAir(r: Recipe, s: TowerStats = compileRecipe(r)): RecipeAir {
  const els: ElementId[] = r.element2 && r.element2 !== r.element ? [r.element, r.element2] : [r.element];
  const under = els.flatMap((e) => ELEMENT_AIR[e].ground ?? []);
  const pl = s.payload; // modifiers after a Fracture ride in its copies
  if (s.lingering + (pl?.lingering ?? 0) > 0 && els.some((e) => !FIELD_AIR.includes(e)) && !INERT.lingering?.[r.delivery]) under.push('the ground it leaves');
  if (s.shatter && r.delivery !== 'prism') under.push('the Brittle Hex shards');
  if (r.delivery === 'prism') return { level: 'yes', why: 'It never fires, but the shots it bends can aim at flyers.', under: [], through: [] };
  const drop = els.includes('gravity') ? ' Gravity drags them down.' : under.length ? ` They pass over ${listed(under)}.` : '';
  const plate = r.delivery === 'spring' || r.delivery === 'wrecker', orb = r.delivery === 'cannon', rolls = r.delivery === 'boulder' || plate || orb;
  if (!rolls && !rings(r, s)) return { level: 'yes', why: `${DELIVERIES[r.delivery].name} reaches them.${drop}`, under, through: [] };
  // Halo and boulders: only what ignores height gets through
  const through: string[] = [];
  if (orb ? false : rolls ? s.blasts > 0 : s.aoe + (pl?.aoe ?? 0) > 0) through.push(r.mods.includes('explosive') ? MODS.explosive.name : 'its blast');
  if (rolls && s.lingering + (pl?.lingering ?? 0) > 0 && els.some((e) => FIELD_AIR.includes(e))) through.push('the ground it leaves');
  if (s.chain + (pl?.chain ?? 0) > 0) through.push(r.mods.includes('chain') ? MODS.chain.name : els.includes('lightning') ? ELEMENTS.lightning.name : 'its chains');
  if (plate && s.split > 0) through.push(MODS.split.name);
  if (s.vortexEvery > 0) through.push(MODS.vortex.name);
  if (r.when !== 'none' && r.what !== 'recast' && r.what !== 'shards') through.push(TRIGGER_WHAT[r.what].name);
  if (rolls) return { level: through.length ? 'part' : 'no', why: `${deliveryAir(r.delivery).why}${through.length ? ` Only ${listed(through)} can reach them, when it ${r.delivery === 'spring' ? 'throws' : orb ? 'hits' : 'meets'} enemies on the ground.` : ''}`, under, through };
  const why = `${MODS.orbit.name} keeps its shots at knee height, under flyers. ${through.length ? `Only ${listed(through)} can reach them.` : 'It hits them only on slopes.'} Take ${MODS.orbit.name} off to hit them.`;
  return { level: 'part', why, under, through };
}

// ------------------------------------------------------------------------------------- everything that is no recipe
/** spells, defenders and road effects, keyed as the interface names them */
export const THING_AIR = {
  meteorstorm: yes('The meteors\' blasts reach flyers.'),
  singularity: yes('Pulls flyers in as well.'),
  tempest: yes('Its lightning hits flyers.'),
  zero: yes('Freezes flyers in the air.'),
  militia: no('Spearmen fight enemies on the ground, and flyers only once gravity has dragged them down.'),
  palisade: no('Flyers pass over it.'),
  laststand: no('It throws back enemies on the road. Flyers at the gate are spared.'),
} satisfies Record<string, Air>;

/** the short table shown in the Codex and How to Play */
export const AIR_TABLE: Record<AirLevel, string> = {
  yes: 'Every weapon but the Siege Orb, Boulder Cradle, Spring Plate and Wrecking Ball, and every spell. Set a tower\'s Aim to Flyers to shoot them first. Gravity also drags them down.',
  part: `${MODS.orbit.name} on a Gatling: the shots circle under flyers, so only blasts and chains reach them. Fire, frost, poison and gold hit flyers, but what they leave on the road does not.`,
  no: `Siege Orb, Boulder Cradle, Spring Plate, Wrecking Ball, militia, barricades, ${MODS.lingering.name} ground (static and gravity wells do reach up), ${MODS.shatter.name} shards and the Last Stand.`,
};

// ------------------------------------------------------------------------------------- a wave's flyers against the defence
export interface FlyerRoad {
  path: number; flyers: number;
  /** towers whose reach touches the straight line from the rift to the gate, and how many of them only partly hit */
  near: number; partly: number;
}
type FieldTower = Pick<Tower, 'x' | 'z' | 'recipe' | 'stats' | 'link' | 'wrecked'>;

/** does a circle touch the straight flight from this road's rift to the gate? (the winged arc: render/fx/flight.ts) */
export function nearFlight(map: MapData, path: number, x: number, z: number, reach: number): boolean {
  const road = map.paths[path];
  if (!road) return false;
  const ax = road.spawn.x, az = road.spawn.z, dx = FORTRESS.x - ax, dz = FORTRESS.z + FORTRESS.r * 0.5 - az;
  const k = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(ax + dx * k - x, az + dz * k - z) <= reach;
}
/** how far a tower strikes: a pulse has its ring, everything else its range */
export const airReach = (r: Recipe, s: TowerStats, range: number) => (r.delivery === 'nova' ? s.aoe * (s.growing > 1 ? 1.4 : 1) : range);

/** the roads that bring flyers, and the towers that can meet them on the way */
export function flyerRoads(map: MapData, plan: WavePlan, towers: readonly FieldTower[], range: (t: Tower) => number): FlyerRoad[] {
  const lanes = plan.lanes.filter((l) => l.fliers > 0);
  if (!lanes.length) return [];
  const guns = towers.filter((t) => t.recipe.delivery !== 'prism' && !t.wrecked && recipeAir(t.recipe, t.stats).level !== 'no').map((t) => {
    let at = t; // a routed gun strikes from the last Prism of its circuit
    for (let n = 0; n < 8 && at.link !== undefined && at.link >= 0; n++) { const L = towers.find((o) => (o as Tower).id === at.link); if (!L) break; at = L; }
    return { x: at.x, z: at.z, reach: airReach(at.recipe, at.stats, range(at as Tower)), level: recipeAir(t.recipe, t.stats).level };
  });
  return lanes.map((l) => {
    const near = guns.filter((g) => nearFlight(map, l.path, g.x, g.z, g.reach));
    return { path: l.path, flyers: l.fliers, near: near.length, partly: near.filter((g) => g.level !== 'yes').length };
  });
}

/** the same answer for several covered roads at once: the weakest road speaks for them */
export const coverAll = (qs: readonly FlyerRoad[]): FlyerRoad | null => (qs.every((q) => q.near > q.partly) ? [...qs].sort((a, b) => a.near - a.partly - b.near + b.partly)[0] : null);
/** one road's flyers in plain words, without the count: "3 of your 8 towers can hit them." */
export function coverText(q: FlyerRoad, towers: number): { level: AirLevel; text: string } {
  if (!towers) return { level: 'no', text: 'No tower to hit them yet.' };
  if (!q.near) return { level: 'no', text: 'None of your towers can hit them.' };
  const full = q.near - q.partly, n = (k: number) => (towers === 1 ? 'Your tower' : k === towers ? `All ${towers} of your towers` : `${k} of your ${towers} towers`);
  if (!full) return { level: 'part', text: `${n(q.near)} can reach them, but only partly.` };
  return { level: 'yes', text: `${n(full)} can hit them.` };
}
