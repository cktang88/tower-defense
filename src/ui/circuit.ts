// Refraction Circuits in the interface: the route block on the tower panel, the words for a refused route, the line
// and label shown while a route is being drawn, and the first-use hint. Rules live in src/sim/refraction.ts.
import type { World } from '../sim/world';
import type { Tower } from '../sim/types';
import type { Recipe, ElementId } from '../sim/components';
import { PATHS } from '../sim/paths';
import { applyLens, carrier, isRoutable, lensLine, FAN_SHARE, MAX_LENSES, PRISM_LENS_Y, type RouteBlock } from '../sim/refraction';
import { ELEMENTS_IN } from '../sim/world';
import { compileRecipe } from '../sim/recipe';
import type { RoutePreview } from '../render/fx/routes';
import type { Game } from '../game/game';
import { ADJ, blockText, towerName } from '../game/circuit-text';

const icon = (name: string) => `<i class="gi gi-${name}"></i>`;
const isPrism = (t: Tower) => t.recipe.delivery === 'prism';
const x2 = (n: number) => `×${n.toFixed(2).replace(/\.?0+$/, '')}`;

/** the lenses a tower's shots pass through, in order (a disabled lens still shows: the route is still there) */
export function lensesOf(w: World, t: Tower): Tower[] {
  const out: Tower[] = [];
  for (let L = t.link !== undefined && t.link >= 0 ? w.towerById(t.link) : undefined; L && isPrism(L) && !out.includes(L) && out.length < MAX_LENSES;) {
    out.push(L);
    L = L.link !== undefined && L.link >= 0 ? w.towerById(L.link) : undefined;
  }
  return out;
}

/** what a circuit does to one shot of `t`: the elements it leaves with, damage per copy, copies, damage in all */
export function circuitNet(w: World, t: Tower, lenses: Tower[]) {
  const c = carrier(t.recipe.element, 1, t.recipe.element2);
  let copies = 1, twin = 1;
  for (const L of lenses) {
    const lens = w.lensFor(L);
    applyLens(c, lens);
    if (lens.fan > 1) { copies *= lens.fan; c.damage *= FAN_SHARE; }
    twin *= 1 + lens.twin + (L.stats.path.twins ? 1 : 0);
  }
  return { element: c.element, element2: c.element2, per: c.damage, copies, total: c.damage * copies * twin };
}

const elementWords = (a: ElementId, b?: ElementId) => (b && b !== a ? `${ADJ[a]} and ${ADJ[b]}` : ADJ[a]);

export type RoutePick = { kind: 'link'; src: Tower; lens: Tower; block: RouteBlock | null } | { kind: 'direct'; src: Tower } | { kind: 'none' };
/** What a click or drop on `over` means while drawing a route from `from`. Drawing from a Prism onto a gun feeds that gun in. */
export function resolvePick(w: World, from: Tower, over: Tower | null | undefined): RoutePick {
  if (!over) return { kind: 'none' };
  if (over === from) return { kind: 'direct', src: from };
  const [src, lens] = isPrism(from) && !isPrism(over) ? [over, from] : [from, over];
  return { kind: 'link', src, lens, block: w.routeBlock(src, lens) };
}

const head = (t: Tower) => t.y + (isPrism(t) ? PRISM_LENS_Y : t.muzzleY);
const lineOf = (a: Tower, b: Tower, ok: boolean) => ({ x0: a.x, y0: head(a), z0: a.z, x1: b.x, y1: head(b), z1: b.z, ok, from: a.recipe.element, to: b.recipe.element });

/** Lines, rings and the cursor label while the player draws a route from `from`. */
export function drawRoute(w: World, from: Tower, over: Tower | null | undefined, cursor: { x: number; y: number; z: number } | null): { preview: RoutePreview; html: string; ok: boolean } {
  const rings = w.towers
    .filter((o) => o !== from && (isPrism(o) ? w.canRoute(from, o) : isPrism(from) && w.canRoute(o, from)))
    .map((o) => ({ x: o.x, y: head(o), z: o.z, hot: o === over }));
  const pick = resolvePick(w, from, over);
  if (pick.kind === 'link') {
    const ok = pick.block === null;
    const n = ok ? circuitNet(w, pick.src, [pick.lens, ...lensesOf(w, pick.lens)]) : null;
    return {
      preview: { lines: [lineOf(pick.src, pick.lens, ok)], rings }, ok,
      html: n ? `${icon('route')} <b>Route into the ${towerName(pick.lens)}</b><br>Shots leave as ${elementWords(n.element, n.element2)}, ${x2(n.total)} damage` : `${icon('close')} ${blockText(w, pick.block!, pick.src, pick.lens)}`,
    };
  }
  if (pick.kind === 'direct') return { preview: { lines: [], rings }, ok: true, html: isPrism(from) ? 'Send shots at this Prism\'s own target' : 'Fire directly at the horde' };
  const line = cursor ? [{ x0: from.x, y0: head(from), z0: from.z, x1: cursor.x, y1: cursor.y + 1, z1: cursor.z, ok: true, from: from.recipe.element }] : [];
  return { preview: { lines: line, rings }, ok: true, html: rings.length ? (isPrism(from) ? 'Pick a gun to feed this Prism, or the next Prism' : 'Pick a Prism') : 'No Prism in reach' };
}

/** What placing the build ghost would link: the same rule the sim applies on placement. */
export function ghostRoutes(g: Game, r: Recipe, x: number, y: number, z: number): { preview: RoutePreview; html: string } | null {
  const w = g.world;
  if (r.delivery !== 'prism' && !(isRoutable(r.delivery) && w.towers.some(isPrism))) return null;
  const t = { id: -2, recipe: r, stats: compileRecipe(r, 1, w.bonuses), x, y, z, muzzleY: r.delivery === 'prism' ? PRISM_LENS_Y : 5, link: -1 } as unknown as Tower;
  const pairs = w.autoRoutes(t);
  if (r.delivery !== 'prism' && !pairs.length) return null;
  const html = r.delivery === 'prism'
    ? (pairs.length ? `${icon('route')} <b>${pairs.length} gun${pairs.length > 1 ? 's' : ''} will fire through this Prism</b><br>Each shot ${lensLine(r)}` : 'No gun reaches this spot. A Prism never fires: it bends the shots of guns in reach.')
    : `${icon('route')} <b>Will fire through the ${towerName(pairs[0][1])}</b>`;
  return { preview: { lines: pairs.map(([a, b]) => lineOf(a, b, true)), rings: pairs.length ? [{ x: pairs[0][1].x, y: head(pairs[0][1]), z: pairs[0][1].z, hot: true }] : [] }, html };
}

const chip = (t: Tower, here: Tower) => `<button class="ct-chip ${t === here ? 'here' : ''} ${t.disabled > 0 ? 'off' : ''}" data-act="seltower" data-arg="${t.id}" title="${towerName(t)}, level ${t.level}${t.disabled > 0 ? ' (out of action)' : ''}">${icon('d-' + t.recipe.delivery)}${icon('e-' + t.recipe.element)}</button>`;
const arrow = '<span class="ct-arrow">›</span>';

/** The route block of the tower panel, for a gun or a Prism ('' for towers with no aimed shot). */
export function routeHTML(g: Game, t: Tower, routing: boolean): string {
  const w = g.world;
  if (!isRoutable(t.recipe.delivery)) return '';
  const lenses = lensesOf(w, t), prism = isPrism(t);
  if (!prism && !lenses.length && !w.towers.some(isPrism)) return '';
  const feeders = prism ? w.towers.filter((o) => o.link === t.id) : [];
  const path = `<div class="ct-path">${prism && feeders.length ? `${feeders.slice(0, 5).map((f) => chip(f, t)).join('')}${feeders.length > 5 ? `<span>+${feeders.length - 5}</span>` : ''}${arrow}` : ''}${[t, ...lenses].map((o) => chip(o, t)).join(arrow)}${arrow}${icon('skull')}</div>`;
  let words: string;
  if (prism) words = feeders.length
    ? `Fed by ${feeders.length} tower${feeders.length > 1 ? 's' : ''}. ${lenses.length ? `Passes shots on to the ${towerName(lenses[0])}.` : 'Shots leave for this Prism\'s own target.'}`
    : '<span class="ct-bad">No tower feeds this Prism.</span> Press Route, then pick a gun.';
  else if (lenses.length) {
    const n = circuitNet(w, t, lenses);
    words = `Each shot leaves as <b>${elementWords(n.element, n.element2)}</b>${n.copies > 1 ? `, in <b>${n.copies} copies</b> of ${x2(n.per)}` : ''}: <b>${x2(n.total)} damage</b> in all.`;
    if (PATHS.on && t.specs?.includes('beltfed')) words += ' <span class="ct-bad">It does not sweep while it fires through a Prism.</span>';
  } else words = 'Fires directly at the horde.';
  const linked = lenses.length > 0;
  return `<div class="circuit">${path}<div class="ct-words">${words}</div><div class="btnrow">
    <button class="btn small ${routing ? 'on' : ''}" data-act="route" title="Then click a Prism${prism ? ' or a gun' : ''}. You can also drag from tower to tower on the battlefield. (L)">${icon('route')} ${routing ? 'Pick a tower…' : 'Route'}</button>
    ${linked ? `<button class="btn small" data-act="unroute">${prism ? 'Stop passing on' : 'Fire directly'}</button>` : ''}</div></div>`;
}

/** A Prism has no damage or rate of its own: the panel shows what it adds instead. */
export function lensStatsHTML(g: Game, t: Tower): string {
  const w = g.world, L = w.lensFor(t);
  const feeders = w.towers.filter((o) => lensesOf(w, o).includes(t) && !isPrism(o));
  const dps = feeders.reduce((a, f) => a + f.stats.dps * circuitNet(w, f, lensesOf(w, f)).total, 0);
  const pct = (m: number) => `+${Math.round((m * L.damageMul - 1) * 100)}%`;
  const own = ADJ[t.recipe.element];
  return `<span>Shots become</span><span>${icon('e-' + t.recipe.element)} ${own}</span>
    <span>Extra damage</span><span title="Extra damage for every shot that passes through">${pct(L.focus)}</span>
    ${L.all ? `<span>Carries</span><span title="The elements of all towers that feed it">${ELEMENTS_IN(L.all).map((e) => icon('e-' + e)).join(' ')}</span>` : ''}
    ${t.stats.path.store ? `<span>Stored copies</span><span>${Math.floor(t.charge ?? 0)} of ${t.stats.path.store}</span>` : ''}
    <span>Same element</span><span title="For shots that are already ${own}">${pct(L.attuned)}</span>
    ${L.fan > 1 ? `<span>Fan</span><span title="Each copy carries ${Math.round(FAN_SHARE * 100)}% of the damage">${L.fan} copies</span>` : ''}
    <span>Damage per second</span><span title="Damage per second of every gun that fires through this Prism">${Math.round(dps).toLocaleString()}</span>
    <span>Shots bent</span><span>${(t.refracts ?? 0).toLocaleString()}</span>`;
}

/** First-use hint: shown until the player has seen a circuit work or drawn a route by hand. */
export function circuitHint(g: Game, placing: Recipe | null): string {
  const w = g.world, prisms = w.towers.filter(isPrism);
  if (placing?.delivery === 'prism' && !prisms.length) return 'A <b>Prism</b> never fires: it <b>bends</b> the shots of nearby guns, gives them its element and hits harder. Place it so the light-lines reach your guns.';
  if (!prisms.length) return '';
  if (!w.towers.some((t) => t.link !== undefined && t.link >= 0)) return 'Your Prism is idle. <b>Drag from a gun to the Prism</b>, or build a gun within reach of it.';
  return 'Your gun now fires <b>through the Prism</b>, even at enemies it could not reach. <b>Drag from any gun to a Prism</b> to change the route.';
}
