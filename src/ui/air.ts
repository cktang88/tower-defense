// "Can it hit flyers?" in the interface: the badge, the lines and the table. The answers come from src/sim/air.ts.
// Three icons, always with words: a wing (hits flyers), a crossed wing (ground only), a wing over a line (partly).
import './air.css';
import { AIR_SHORT, AIR_TABLE, AIR_WORD, THING_AIR, airReach, coverAll, coverText, flyerRoads, nearFlight, recipeAir, type Air, type AirLevel } from '../sim/air';
import { ALL_MODS, MODS, type Recipe } from '../sim/components';
import { compileRecipe, type TowerStats } from '../sim/recipe';
import { roadName } from '../sim/map';
import type { Tower } from '../sim/types';
import type { WavePlan } from '../sim/waves';
import type { Game } from '../game/game';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
export const airIcon = (l: AirLevel) => `<i class="gi gi-air-${l}"></i>`;

/** small badge: icon and one word, the reason on hover */
export const airBadge = (a: Air | null, cls = '') => (a ? `<span class="air ${a.level} ${cls}">${airIcon(a.level)}${AIR_SHORT[a.level]}</span>` : '');
/** a full line for tooltips and cards: icon, words and why */
export const airLine = (a: Air | null) => (a ? `<div class="air-line ${a.level}">${airIcon(a.level)}<span><b>${AIR_WORD[a.level]}.</b> ${esc(a.why)}</span></div>` : '');
/** the answer alone, for cards short of room: icon and full words, the reason on hover */
export const airTag = (a: Air | null) => (a ? `<div class="air air-tag ${a.level}" title="${esc(a.why)}">${airIcon(a.level)}${AIR_WORD[a.level]}</div>` : '');
export const thingAir = (id: string) => (THING_AIR as Record<string, Air>)[id] ?? null;
/** the finished recipe: the answer, who gives or takes it, and one part you own that would fix it */
export function recipeAirLine(r: Recipe, compile: (x: Recipe) => TowerStats, owned: (key: string) => boolean): string {
  const s = compile(r), a = recipeAir(r, s);
  let why = a.why;
  if (a.level !== 'yes' && r.mods.length < s.slots) {
    const fix = ALL_MODS.find((m) => owned(`mod:${m}`) && recipeAir({ ...r, mods: [...r.mods, m] }).level === 'yes');
    if (fix) why = why.replace(/ to hit them\.$/, ` or add ${MODS[fix].name} to hit them.`);
  }
  return airLine({ level: a.level, why });
}

/** the wave panel: how many flyers come down which road, and whether what stands now can hit them (roads with the same answer share a line) */
export function flyerLines(g: Game, plan: WavePlan): string {
  const w = g.world, guns = w.towers.filter((t) => t.recipe.delivery !== 'prism').length;
  const by = new Map<string, { level: AirLevel; roads: string[]; none: boolean }>();
  const east = (p: number) => g.map.paths[p]?.spawn.x ?? 0; // the order the roads are listed in above
  const roads = flyerRoads(g.map, plan, w.towers, (t) => w.effectiveRange(t)).sort((a, b) => east(a.path) - east(b.path)), all = coverAll(roads);
  const least = !!all && roads.some((q) => q.near - q.partly !== all.near - all.partly);
  for (const q of roads) {
    const c = coverText(all ?? q, guns), e = by.get(c.text) ?? { level: c.level, roads: [], none: !q.near }, road = g.map.paths[q.path];
    e.roads.push(`${road ? roadName(road) : ''} ${q.flyers.toLocaleString()}`);
    by.set(c.text, e);
  }
  const build = g.run.phase === 'build';
  return [...by].map(([text, e]) => `<div class="flyers ${e.level}" title="Flyers ignore the road and fly straight from their rift to the gate${build ? ', along the dashed line' : ''}.${e.none ? '' : ' Counted: towers whose range reaches that line, on the road with the fewest.'}">${airIcon(e.level)}<span>Flyers: ${e.roads.join(', ')}. <b>${esc(least ? text.replace(/^(?=\d)/, 'At least ') : text)}</b>${e.none && build ? ' Build beside the dashed line.' : ''}</span></div>`).join('');
}

/** beside the build ghost: does this blueprint hit flyers, and does this spot reach the path of the ones coming? */
export function ghostAir(g: Game, r: Recipe, x: number, y: number, z: number): string {
  const s = compileRecipe(r, 1, g.world.bonuses), a = recipeAir(r, s);
  let where = '';
  if (r.delivery !== 'prism') {
    const reach = airReach(r, s, g.world.effectiveRange({ stats: s, y } as Tower));
    const roads = g.run.plan.lanes.filter((l) => l.fliers > 0), near = roads.filter((l) => nearFlight(g.map, l.path, x, z, reach));
    const names = (ls: typeof roads) => ls.map((l) => roadName(g.map.paths[l.path])).join(' and ');
    if (near.length) where = `Reaches the path of the ${names(near)} flyers.`;
    else if (roads.length) where = `Too far from the path of the ${names(roads)} flyers.`;
  }
  return `<span class="air ${a.level}">${airIcon(a.level)}${AIR_WORD[a.level]}</span>${where ? `<br>${where}` : ''}`;
}

/** the short table for the Codex and How to Play */
export const airTableHTML = () => `<table class="air-table">${(['yes', 'part', 'no'] as const).map((l) => `<tr><th class="air ${l}">${airIcon(l)}${AIR_WORD[l]}</th><td>${esc(AIR_TABLE[l])}</td></tr>`).join('')}</table>`;
