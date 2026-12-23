import type { Game } from './game';
import { ENEMY_TYPES, type EnemyKind } from '../sim/enemies';
import { roadName } from '../sim/map';

/** who got through in the last wave, the dearest kinds first, and the road most of them took (empty when it was no one road) */
export function whoGotThrough(g: Game): { foes: { kind: EnemyKind; name: string; n: number; lives: number }[]; road: string } {
  const by = new Map<number, { n: number; lives: number }>(), roads = new Map<number, number>(); let all = 0;
  for (const q of g.world.through) {
    const b = by.get(q.type) ?? { n: 0, lives: 0 }; b.n += q.n; b.lives += q.lives; by.set(q.type, b);
    roads.set(q.path, (roads.get(q.path) ?? 0) + q.lives); all += q.lives;
  }
  const top = [...roads].sort((a, b) => b[1] - a[1])[0], path = top && top[1] > all * 0.6 ? g.map.paths[top[0]] : undefined;
  return { foes: [...by].map(([t, b]) => ({ kind: ENEMY_TYPES[t].kind, name: ENEMY_TYPES[t].name, ...b })).sort((a, b) => b.lives - a.lives || b.n - a.n).slice(0, 3), road: path && g.map.rifts > 1 ? roadName(path) : '' };
}
