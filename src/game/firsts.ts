// What a player has never met before gets one short line the first time it shows itself, at most one a wave and never again.
// What is learnt by doing is in the opening levels (levels.ts); this is for the rest. Shown by ui/voice.ts.
import type { Game } from './game';
import type { World } from '../sim/world';
import { ENEMY_INDEX, type EnemyKind } from '../sim/enemies';
import { VERB } from '../sim/surface';
import { open } from './stages';
import { prog } from './meta';

export interface First { id: string; /** its page in the Field Guide */ page: string; /** at most 14 words */ text: string; when: (g: Game) => boolean }

/** one of this kind is on the field and has walked a little, so it can be seen */
const seen = (k: EnemyKind) => (g: Game) => some(g.world, (w, i) => w.eType[i] === ENEMY_INDEX[k] && w.eS[i] > 25);
function some(w: World, f: (w: World, i: number) => boolean): boolean { for (let i = 0; i < w.eAlive.length; i++) if (w.eAlive[i] && f(w, i)) return true; return false; }
const fights = (g: Game) => g.run.phase === 'wave';

/** the most useful first */
export const FIRSTS: First[] = [
  { id: 'wreck', page: 'silent', text: 'A tower is <b>wrecked</b>. After the wave it stands again.', when: (g) => fights(g) && g.world.towers.some((t) => t.wrecked) },
  { id: 'shaman', page: 'foe:shaman', text: 'A <b>shaman</b> shields everyone around it. Your towers must break through, or reach it.', when: (g) => fights(g) && seen('shaman')(g) },
  { id: 'burrower', page: 'foe:burrower', text: 'A <b>Delve Maw</b> digs in. Towers can only hit it when it comes up.', when: (g) => fights(g) && seen('burrower')(g) },
  { id: 'armour', page: 'armour', text: '<b>Armour</b> stops a share of every hit. Lightning and Lance Tip get past it.', when: (g) => fights(g) && seen('ogre')(g) },
  { id: 'wraith', page: 'foe:wraith', text: 'Some shots pass right through a <b>Rime Wraith</b>. Burning never misses it.', when: (g) => fights(g) && seen('wraith')(g) },
  { id: 'furious', page: 'furious', text: `Held too long, an enemy turns <b>Furious</b>: nothing stops it for ${VERB.furyTime} seconds.`, when: (g) => fights(g) && some(g.world, (w, i) => w.eFury[i] > 0) },
  { id: 'fork', page: 'palisade', text: 'The road <b>splits</b>. A barricade on one way sends them down the other.', when: (g) => g.run.phase === 'build' && g.map.forks.length > 0 && open(g, 'barricade') },
  { id: 'menace', page: 'menace', text: 'No leaks! The horde sends more <b>champions</b>, and you earn Essence.', when: (g) => g.run.phase === 'build' && g.run.menace > 0 },
  { id: 'relic', page: 'relic', text: 'A <b>relic</b> works at once, for the whole run. There is nothing to place.', when: (g) => g.run.phase === 'build' && g.run.relics.length > 0 },
];

/** the next line that fits, marked as told; null when there is none. Levels teach by themselves, and someone who skipped them all needs no lessons */
export function firstMeeting(g: Game): First | null {
  const p = prog(g.meta), told = (p.firsts ??= []);
  if (g.level || !g.world.towers.length || !p.steps || p.steps.includes('all')) return null;
  const f = FIRSTS.find((q) => !told.includes(q.id) && q.when(g));
  if (f) told.push(f.id);
  return f ?? null;
}
