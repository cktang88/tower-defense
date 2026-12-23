// The one line of advice under the wave ribbon, and the one thing it points at. At most one at a time: the most useful
// first. A level brings its own lines (game/levels.ts); a first long siege has these.
import type { Game } from './game';
import type { Hand } from './hand';
import type { Recipe } from '../sim/components';
import { firstRoads, gentle, open, powerOpen, specTier } from './stages';
import type { ComboId } from '../sim/combos';
import type { Meta } from './run';
import { mapRecord, prog } from './meta';
import { WAVES_PER_ACT } from '../sim/waves';
import type { LevelDef, LevelHint } from './levels';
import { powerState, type PowerId } from './powers';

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
  if (onlyHarpoon(g, h)) return { text: 'The <b>Harpoon Gun</b> is for one tough enemy. A crowd needs another tower.', at: '[data-act="bp"]' };
  if (g.level) return levelCoach(g, h, g.level);
  const lone = lonely(g, h); if (lone) return lone;
  // the first time on a map with gates: said before a wave, until they have been swung once
  if (w.gate >= 0 && r.phase === 'build' && r.wave >= 1 && r.wave < 5 && w.towers.length && h.placing === null && !h.arming && h.routing === null && !mapRecord(g.meta, g.map.layout) && w.gold >= g.gateCost() && (r.swung || once(g, 'gate')))
    return { text: r.swung ? 'Now they come the <b>other way</b>. Swinging back is free.' : `<b>Swing the gate</b> for ${g.gateCost()} gold, and the horde takes the other way.`, at: r.swung ? undefined : '.rl-gate' };
  if (h.routing !== null || !learning(g.meta) || r.wave > 6) return null;
  const build = r.phase === 'build', wave = r.phase === 'wave', won = (id: string) => prog(g.meta).campaign?.[id] !== undefined; // what a level taught is not taught again
  // a spell that is ready in a fight is gone in seconds: it comes before everything else
  if (wave && !r.cast) {
    const a = g.abilities.find((q) => powerOpen(g, q.id) && r.mana >= q.cost);
    if (a) return h.arming === a.id ? { text: `<b>${a.name}:</b> click where the crowd is thickest.` } : { text: `You have the mana for <b>${a.name}</b>. Press <kbd>${a.key}</kbd>, then click the crowd.`, at: `[data-arg="${a.id}"]` };
  }
  if (!w.towers.length && h.placing !== null) return { text: 'Click open ground beside the road with the <b>arrows</b>.' };
  if (!w.towers.length) return { text: 'Choose a <b>tower</b>, then click open ground beside the road with the <b>arrows</b>.', at: '[data-act="bp"]' };
  if (h.placing !== null) return null;
  if (build && r.wave === 0 && !(won('light') && r.plan.lanes.length < 2)) return { text: r.plan.lanes.length > 1 ? 'Build beside another road too, then press <b>Begin wave</b>.' : 'They all come by one road. Build there, then press <b>Begin wave</b>.', at: '[data-act="start"]' };
  if (build && gentle(g) && firstRoads(r.wave + 1) > firstRoads(r.wave)) return { text: `The horde has found <b>another road</b>. Follow the new arrows and build there too.` };
  if (r.wave > 3) return null;
  if (wave && r.wave === 1 && open(g, 'upgrade') && !won('light')) return h.selected === null ? { text: 'Click a <b>tower</b> to upgrade it. Towers also grow stronger from kills.' } : null;
  if (build && r.wave >= 1 && open(g, 'forge') && !won('wings')) return { text: 'In the <b>Forge</b> (<kbd>F</kbd>) you choose what a tower shoots.', at: '[data-act="forge-bp"]' };
  return null;
}

/** said once a run: it stays for the rest of this wave or break, then never again */
function once(g: Game, id: string): boolean { const now = `${g.run.wave} ${g.run.phase}`; return (g.lines[id] ??= now) === now; }
/** nothing but Harpoon Guns stands: a crowd walks past them. Whoever plays, and in a level too */
const onlyHarpoon = (g: Game, h: Hand): boolean => g.world.towers.length > 0 && g.run.wave < 7 && h.placing === null && !h.arming && h.routing === null && g.world.towers.every((t) => t.recipe.delivery === 'harpoon') && once(g, 'harpoon');
/** everything in one tower loses the first waves: said while there is gold for a second one, to anyone who has not yet got past the first act */
function lonely(g: Game, h: Hand): Hint | null {
  const r = g.run, w = g.world;
  if (w.towers.length !== 1 || r.wave > 2 || r.wave === 2 && r.phase !== 'wave' || h.placing !== null || h.arming || h.routing !== null) return null;
  if (!learning(g.meta) && g.meta.bestWave >= WAVES_PER_ACT || !r.blueprints.some((b) => g.towerPrice(b) <= w.gold)) return null;
  return once(g, 'second') ? { text: 'You can afford a <b>second tower</b>.', at: '[data-act="bp"]' } : null;
}

/** a level says the first of its own lines that fits what is happening */
function levelCoach(g: Game, h: Hand & { forge?: { open: boolean; recipe: Recipe } | null }, l: LevelDef): Hint | null {
  const r = g.run, w = g.world, build = r.phase === 'build', wave = build ? r.wave + 1 : r.wave;
  if (!build && r.phase !== 'wave') return null;
  const cheapest = Math.min(...r.blueprints.map((b) => g.towerPrice(b)), Infinity);
  const unused = (id: PowerId) => powerOpen(g, id) && (id === 'barricade' ? !w.barricades.length : id === 'post' ? !w.posts.length : id === 'smelter' ? !w.smelters.length : !r.cast);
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
      case 'seen': return g.met[pair] === r.wave && w.time - g.metAt < 12 && !g.knew.includes(pair); // told once, right after it was done
      case 'missing': return build && r.wave > 0 && g.met[pair] === undefined && idle && w.gold >= cheapest
        && !r.blueprints.every((b) => w.towers.some((t) => t.recipe.delivery === b.delivery && t.recipe.element === b.element)); // nobody is told to build what stands there already
      case 'crystal': return build && powerOpen(g, 'post') && open(g, 'prism') && !!l.crystal && idle && w.gold >= cheapest && g.canPlace(l.crystal[0], l.crystal[1]);
      case 'ward': return !build && powerOpen(g, 'meteorstorm') && h.arming !== 'meteorstorm' && g.warded();
      case 'build': return build && h.placing === null && !h.arming;
      case 'gone': return idle && unused(id) && !r.free.includes(id) && powerState(g, id).kind === 'ready';
      case 'fight': return !build && !g.lines.ward && w.towers.length > 0 && !(l.show && (g.met[l.show] !== undefined || g.knew.includes(l.show))); // nothing to look out for any more
      case 'use': return h.arming !== id && (q.every ? !build && powerOpen(g, id) && r.castIn !== r.wave : unused(id)) && (id !== 'barricade' || r.free.includes(id)) && (id !== 'meteorstorm' || !l.look || g.bossAt(l.look[0], l.look[1], 34)) && powerState(g, id).kind === 'ready';
      case 'aim': return h.arming === id;
      default: return false;
    }
  };
  const q = l.hints.find(fits);
  return q ? { text: q.text, at: q.when === 'empty' && h.placing !== null ? undefined : q.at, spot: q.spot && { x: q.spot[0], z: q.spot[1] } } : null;
}
