import type { Game } from './game';

/** what sounds as long as it goes on: the fastest boulder on the ground (m/s) and the hottest Focus Lens (0..1). The battlefield stands still in a pause and on the reward and end screens, with every stone and beam as it was: it is silent then */
export function steadySounds(g: Pick<Game, 'paused' | 'run' | 'world'>): { roll: number; lens: number } {
  let roll = 0, lens = 0;
  if (!g.paused && (g.run?.phase === 'wave' || g.run?.phase === 'build')) {
    for (const b of g.world.boulders.stones) if (b.state === 1 && b.lift < 0.3 && b.v > roll) roll = b.v;
    for (const t of g.world.towers) if (t.recipe.delivery === 'beam' && t.beamTarget >= 0 && t.beamRamp > 0) lens = Math.max(lens, 0.05 + 0.95 * Math.min(1, t.beamRamp / 3));
  }
  return { roll, lens };
}
