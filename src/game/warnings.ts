// Two things a player must see coming: a champion whose ward keeps standing under fire, and an ogre close to the gate.
import type { Game } from './game';
import { prog } from './meta';
import type { World } from '../sim/world';
import { AFFIX, ENEMY_INDEX, ENEMY_TYPES, type EnemyKind } from '../sim/enemies';

/** more lives than this are worth a word before the wave */
export const DEAR = 3;
/** lives one of them takes when it gets through */
export const livesOf = (w: World, kind: EnemyKind, champion = false): number => Math.ceil(ENEMY_TYPES[ENEMY_INDEX[kind]].lives * (champion ? 2 : 1) * w.diff.leak - 1e-6);

export const STALL = { secs: 15, id: 'wardback', text: 'Its <b>ward</b> grows back when you stop hitting it' };
/** a champion whose ward has stood for so long since the first hit on it. Told once ever: the first call that finds one marks it as told */
export function wardStalls(g: Game): number {
  if (g.run?.phase !== 'wave') return -1;
  const w = g.world, told = (prog(g.meta).firsts ??= []);
  if (told.includes(STALL.id)) return -1;
  for (let i = 0; i < w.eCount; i++) {
    if (!w.eAlive[i] || !(w.eAffix[i] & AFFIX.shielded) || w.ePhase[i] >= 2 || w.eShield[i] <= 0 || w.eWardT[i] <= STALL.secs) continue;
    told.push(STALL.id);
    return i;
  }
  return -1;
}

/** the last fifth of its way */
export const GATE = 0.8;
/** the ogre that is furthest along, once it is on the last fifth of its way; -1: none is */
export function ogreAtGate(w: World): number {
  let best = -1, far = GATE;
  for (let i = 0; i < w.eCount; i++) if (w.eAlive[i] && w.eType[i] === ENEMY_INDEX.ogre) { const s = w.wayGone(i); if (s >= far) { far = s; best = i; } }
  return best;
}
