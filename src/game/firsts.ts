// What a player has never met before gets one short line the first time it shows itself, at most one a wave and never again.
// What is learnt by doing is in the opening levels (levels.ts); this is for the rest. Shown by ui/voice.ts.
import type { Game } from './game';
import type { World } from '../sim/world';
import { ENEMY_INDEX, type EnemyKind } from '../sim/enemies';
import { VERB } from '../sim/surface';
import { PUSH } from '../sim/waves';
import { RUNES } from '../sim/components';
import { ABILITIES } from './run';
import { powerOpen, open, gentle } from './stages';
import { prog } from './meta';

export interface First { id: string; /** its page in the Field Guide */ page: string; /** at most 14 words */ text: string; when: (g: Game) => boolean; /** newer than most players: said to those who need no lessons too */ late?: true }

/** one of this kind is on the field and has walked a little, so it can be seen */
const seen = (k: EnemyKind) => (g: Game) => some(g.world, (w, i) => w.eType[i] === ENEMY_INDEX[k] && w.eS[i] > 25);
function some(w: World, f: (w: World, i: number) => boolean): boolean { for (let i = 0; i < w.eAlive.length; i++) if (w.eAlive[i] && f(w, i)) return true; return false; }
const fights = (g: Game) => g.run.phase === 'wave';
/** a tower of this weapon stands where T has something to turn */
const turns = (g: Game, d: 'spring' | 'boulder' | 'wrecker') => g.world.towers.some((t) => t.recipe.delivery === d && (d === 'spring' ? g.world.plates.waysOf(t) : d === 'boulder' ? g.world.boulders.waysOf(t) : t.stats.orbit ? [] : g.world.wreckers.linesOf(t)).length > 1);
const storm = ABILITIES.find((a) => a.id === 'meteorstorm')!;

/** the most useful first */
export const FIRSTS: First[] = [
  { id: 'gates', late: true, page: 'twogates', text: 'The gates <b>change over</b> after every wave. Paying gold changes them again: click one.', when: (g) => g.run.phase === 'build' && g.world.gate >= 0 },
  { id: 'plate', late: true, page: 'part:delivery:spring', text: 'Click your <b>Spring Plate</b> and press <kbd>T</kbd>: it throws another way.', when: (g) => turns(g, 'spring') },
  { id: 'boulder', late: true, page: 'part:delivery:boulder', text: 'Click your <b>Boulder Cradle</b> and press <kbd>T</kbd>: boulders roll another way.', when: (g) => turns(g, 'boulder') },
  { id: 'ball', late: true, page: 'part:delivery:wrecker', text: 'Click your <b>Wrecking Ball</b> and press <kbd>T</kbd>: it swings along another line.', when: (g) => turns(g, 'wrecker') },
  { id: 'ward', late: true, page: 'ward', text: 'A <b>ward</b> stops your shots. Meteors break it at once: press <kbd>Z</kbd>.', when: (g) => fights(g) && powerOpen(g, 'meteorstorm') && g.run.mana >= storm.cost && (g.warded() || some(g.world, (w, i) => w.eShield[i] > 0 && w.eS[i] > 25)) },
  { id: 'fell', late: true, page: 'chasm', text: 'Thrown into the <b>chasm</b>, an enemy dies at once and pays double gold.', when: (g) => fights(g) && g.world.stats.fellToDeath > 0 },
  { id: 'cover', late: true, page: 'cover', text: 'They march in <b>companies</b> now, and cover each other. Click one to see how.', when: (g) => fights(g) && g.run.harder && !gentle(g) && g.run.wave >= PUSH.from },
  ...(RUNES.volley && RUNES.halo ? [{ id: 'runes2', late: true as const, page: 'newrunes', text: 'Some <b>runes</b> have new rules. The Field Guide lists them.', when: (g: Game) => g.meta.runs > 0 && g.run.phase === 'build' && g.world.towers.some((t) => t.recipe.mods.length > 0) }] : []),
  { id: 'wreck', page: 'silent', text: 'A tower is <b>wrecked</b>. After the wave it stands again.', when: (g) => fights(g) && g.world.towers.some((t) => t.wrecked) },
  { id: 'shaman', page: 'foe:shaman', text: 'A <b>shaman</b> shields everyone around it. Your towers must break through, or reach it.', when: (g) => fights(g) && seen('shaman')(g) },
  { id: 'burrower', page: 'foe:burrower', text: 'A <b>Delve Maw</b> digs in. Towers can only hit it when it comes up.', when: (g) => fights(g) && seen('burrower')(g) },
  { id: 'armour', page: 'armour', text: '<b>Armour</b> stops a share of every hit. Lightning and Lance Tip get past it.', when: (g) => fights(g) && seen('ogre')(g) },
  { id: 'wraith', page: 'foe:wraith', text: 'Some shots pass right through a <b>Rime Wraith</b>. Burning never misses it.', when: (g) => fights(g) && seen('wraith')(g) },
  { id: 'furious', page: 'furious', text: `Held too long, an enemy turns <b>Furious</b>: nothing stops it for ${VERB.furyTime} seconds.`, when: (g) => fights(g) && some(g.world, (w, i) => w.eFury[i] > 0) },
  { id: 'fork', page: 'fork', text: 'The road <b>splits</b>. A barricade on one way sends them down the other.', when: (g) => g.run.phase === 'build' && g.map.forks.length > 0 && open(g, 'barricade') },
  { id: 'menace', page: 'menace', text: 'No leaks! The horde sends more <b>champions</b>, and you earn Essence.', when: (g) => g.run.phase === 'build' && g.run.menace > 0 },
  { id: 'relic', page: 'relic', text: 'A <b>relic</b> works at once, for the whole run. There is nothing to place.', when: (g) => g.run.phase === 'build' && g.run.relics.length > 0 },
];

/** the next line that fits, marked as told; null when there is none. Levels teach by themselves, and someone who skipped them all hears only what is newer than that */
export function firstMeeting(g: Game): First | null {
  const p = prog(g.meta), told = (p.firsts ??= []);
  if (g.level) return null;
  const knows = !p.steps || p.steps.includes('all');
  const f = FIRSTS.find((q) => !told.includes(q.id) && (q.late || !knows) && (g.world.towers.length > 0 || q.id === 'gates') && q.when(g));
  if (f) told.push(f.id);
  return f ?? null;
}
/** it was never shown and its moment has passed: it may come again */
export function untell(g: Game, id: string): void { const p = prog(g.meta); p.firsts = (p.firsts ?? []).filter((x) => x !== id); }
