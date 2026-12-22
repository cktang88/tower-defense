// The one line of advice under the wave ribbon, and the one thing it points at. At most one at a time: the most useful
// first. A level brings its own lines (game/levels.ts); a first long siege has these.
import type { Game } from './game';
import type { Hand } from './hand';
import type { Recipe } from '../sim/components';
import { firstRoads, gentle, open, powerOpen, specTier } from './stages';
import type { ComboId } from '../sim/combos';
import type { Meta } from './run';
import { prog } from './meta';
import type { LevelDef, LevelHint } from './levels';
import { powerState, type PowerId } from './powers';
import { HERO_SPAWN } from '../sim/hero';

export interface Hint {
  /** short sentences; <b> and <kbd> only */
  text: string;
  /** what pulses: a selector inside the interface, a spot on the ground, or a tower */
  at?: string; spot?: { x: number; z: number }; tower?: number;
}

/** runs in which the lines appear */
const RUNS = 2;
export const learning = (m: Meta): boolean => m.runs <= RUNS || (prog(m).sieges ?? 0) === 0 && !!prog(m).steps && !prog(m).steps!.includes('all');

export function coach(g: Game, h: Hand & { forge?: { open: boolean; recipe: Recipe } | null }): Hint | null {
  const r = g.run, w = g.world;
  if (g.level) return levelCoach(g, h, g.level);
  if (h.routing !== null || !learning(g.meta) || r.wave > 6) return null;
  const build = r.phase === 'build', wave = r.phase === 'wave', won = (id: string) => prog(g.meta).campaign?.[id] !== undefined; // what a level taught is not taught again
  // a spell that is ready in a fight is gone in seconds: it comes before everything else
  if (wave && !r.cast) {
    const a = g.abilities.find((q) => powerOpen(g, q.id) && r.mana >= q.cost);
    if (a) return h.arming === a.id ? { text: `<b>${a.name}:</b> click where the crowd is thickest.` } : { text: `You have the mana for <b>${a.name}</b>. Press <kbd>${a.key}</kbd>, then click the crowd.`, at: `[data-arg="${a.id}"]` };
  }
  if (h.placing !== null) return w.towers.length < 2 ? { text: 'Click open ground beside a road. From <b>high ground</b> a tower reaches further.' } : null;
  if (!w.towers.length) return { text: 'Choose a <b>tower</b>, then click open ground beside the road with the <b>arrows</b>.', at: '[data-act="bp"]' };
  if (build && r.wave === 0) return { text: r.plan.lanes.length > 1 ? 'Build beside another road too, then press <b>Begin wave</b>.' : 'They all come by one road. Build there, then press <b>Begin wave</b>.', at: '[data-act="start"]' };
  if (build && gentle(g) && firstRoads(r.wave + 1) > firstRoads(r.wave)) return { text: `The horde has found <b>another road</b>. Follow the new arrows and build there too.` };
  if (r.wave > 3) return null;
  if (wave && r.wave === 1 && open(g, 'upgrade') && !won('light')) return h.selected === null ? { text: 'Click a <b>tower</b> to upgrade it. Towers also grow stronger from kills.' } : null;
  if (build && r.wave >= 1 && open(g, 'forge') && !won('wings')) return { text: 'In the <b>Forge</b> (<kbd>F</kbd>) you choose what a tower shoots.', at: '[data-act="forge-bp"]' };
  return null;
}

/** a level says the first of its own lines that fits what is happening */
function levelCoach(g: Game, h: Hand & { forge?: { open: boolean; recipe: Recipe } | null }, l: LevelDef): Hint | null {
  const r = g.run, w = g.world, build = r.phase === 'build', wave = build ? r.wave + 1 : r.wave;
  if (!build && r.phase !== 'wave') return null;
  const cheapest = Math.min(...r.blueprints.map((b) => g.towerPrice(b)), Infinity);
  const unused = (id: PowerId) => powerOpen(g, id) && (id === 'barricade' ? !w.barricades.length : id === 'post' ? !w.posts.length : id === 'smelter' ? !w.smelters.length : id === 'hero' ? Math.hypot(w.hero.px - HERO_SPAWN.x, w.hero.pz - HERO_SPAWN.z) < 4 : !r.cast);
  const fits = (q: LevelHint): boolean => {
    if (q.wave !== undefined && q.wave !== wave) return false;
    const [what, id] = q.when.split(':') as [string, PowerId], pair = id as unknown as ComboId, idle = h.selected === null && h.placing === null && !h.forge?.open;
    switch (what) {
      case 'forge': return !!h.forge?.open && !w.towers.length && h.forge.recipe.element === 'fire';
      case 'forged': return !!h.forge?.open && !w.towers.length && h.forge.recipe.element !== 'fire';
      case 'placing': return h.placing !== null;
      case 'empty': return !w.towers.length;
      case 'rich': return build && h.placing === null && !h.arming && w.gold >= cheapest && w.towers.length < (g.sites ? g.sites.length + (l.stands?.length ?? 0) : 4);
      case 'upgrade': return !r.bought && open(g, 'upgrade') && h.selected === null && h.placing === null && w.towers.some((t) => w.gold >= g.levelCost(t));
      case 'plain': return open(g, 'modifier') && !h.forge?.open && h.selected === null && h.placing === null && w.towers.some((t) => !t.recipe.mods.length);
      case 'again': return open(g, 'modifier') && idle && w.towers.some((t) => t.recipe.mods.length) && w.towers.some((t) => !t.recipe.mods.length);
      case 'spec': return idle && w.towers.some((t) => specTier(g, t) >= 0);
      case 'hold': return !build && powerOpen(g, 'hhold') && w.hero.cdShatter > 0 && w.hero.engaged >= 4 && powerState(g, 'hhold').kind === 'ready';
      case 'seen': return g.met[pair] === r.wave && w.time - g.metAt < 12 && !g.knew.includes(pair); // told once, right after it was done
      case 'missing': return build && r.wave > 0 && g.met[pair] === undefined && idle && w.gold >= cheapest;
      case 'crystal': return build && powerOpen(g, 'post') && open(g, 'prism') && !!l.crystal && idle && w.gold >= cheapest && g.canPlace(l.crystal[0], l.crystal[1]);
      case 'build': return build && h.placing === null && !h.arming;
      case 'fight': return !build && !(l.show && (g.met[l.show] !== undefined || g.knew.includes(l.show))); // nothing to look out for any more
      case 'use': return h.arming !== id && unused(id) && powerState(g, id).kind === 'ready';
      case 'aim': return h.arming === id;
      case 'crowd': return powerOpen(g, 'hshatter') && w.hero.engaged >= 6 && powerState(g, 'hshatter').kind === 'ready';
      default: return false;
    }
  };
  const q = l.hints.find(fits);
  return q ? { text: q.text, at: q.at, spot: q.spot && { x: q.spot[0], z: q.spot[1] } } : null;
}
