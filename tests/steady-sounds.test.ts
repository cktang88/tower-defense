// the hum of a Focus Lens and the rolling of a boulder stop with the battlefield: it used to hum on through the reward and end screens
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/game/game';
import { steadySounds } from '../src/game/steady-sounds';

test('a beam and a boulder sound while the battle runs, and not on the screens after it', () => {
  const g = new Game(); g.newRun(11); g.world.gold = 2000;
  const t = g.world.placeTower({ delivery: 'beam', element: 'fire', mods: [], when: 'none', what: 'nova' } as never, 20, 20);
  t.beamTarget = 3; t.beamRamp = 3; // as the last enemy left it
  g.world.boulders.stones.push({ state: 1, lift: 0, v: 9 } as never);
  g.run.phase = 'wave';
  assert.deepEqual(steadySounds(g), { roll: 9, lens: 1 });
  for (const ph of ['draft', 'victory', 'defeat'] as const) { g.run.phase = ph; assert.deepEqual(steadySounds(g), { roll: 0, lens: 0 }, ph); }
  g.run.phase = 'wave'; g.paused = true;
  assert.deepEqual(steadySounds(g), { roll: 0, lens: 0 }, 'pause');
});
