// Every damage a tower causes belongs to it: its hits, and the fire, ice, plague, clouds, bursts and falls that follow.
// What belongs to nobody is not counted in the tower's book and burns past the limit on what one tower does to a crowd (World.spread).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world';
import { generateMap, pathPoint } from '../src/sim/map';
import { ENEMY_INDEX } from '../src/sim/enemies';
import { ALL_DELIVERIES, ALL_ELEMENTS, type ModId, type Recipe } from '../src/sim/components';

const MAP = generateMap(3);
const SETS: { mods: ModId[]; when: Recipe['when']; what: Recipe['what'] }[] = [
  { mods: [], when: 'none', what: 'nova' },
  { mods: ['lingering', 'explosive', 'chain'], when: 'kill', what: 'nova' },
  { mods: ['split', 'vortex', 'serrated'], when: 'hit', what: 'chain' },
  { mods: ['catalyst', 'shatter', 'growing'], when: 'timer', what: 'meteor' },
];

test('no damage without an owner: one tower alone, every weapon with every element', () => {
  const lost: string[] = [];
  for (const delivery of ALL_DELIVERIES) if (delivery !== 'prism') for (const element of ALL_ELEMENTS) SETS.forEach((set, n) => {
    const w = new World(MAP, 3) as any, P = { x: 0, z: 0, tx: 0, tz: 0 };
    pathPoint(w.map.paths[0], 60, P);
    const t = w.placeTower({ delivery, element, ...set }, P.x + P.tz * 7, P.z - P.tx * 7);
    t.level = 4; w.recompile(t);
    for (let k = 0; k < 50; k++) { const i = w.spawn(ENEMY_INDEX[k % 5 ? 'goblin' : 'skeleton'], 0, 0, 1, 42 + (k % 25) * 0.8); w.eHp[i] = w.eMaxHp[i] = k % 2 ? 60 : 900; }
    let none = 0, all = 0; const from = new Set<string>(), hurt = w.hurt;
    w.hurt = function (i: number, amount: number, el: string, id: number, ...rest: unknown[]) {
      const d = hurt.call(this, i, amount, el, id, ...rest); all += d;
      if (d > 0 && id !== t.id) { none += d; from.add(`${el}${rest[2] ? ' over time' : ''}`); }
      return d;
    };
    for (let k = 0; k < 10 * 30; k++) { w.tick(1 / 30); w.drain(); }
    if (none > 0) lost.push(`${delivery} ${element} ${n}: ${((100 * none) / all).toFixed(0)}% (${[...from].join(', ')})`);
  });
  assert.deepEqual(lost, []);
});
