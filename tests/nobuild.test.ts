// The hatch where nothing can stand (render/environment/nobuild.ts): its picture says what the rules say, and it is not worked on with an empty hand.
import test from 'node:test';
import assert from 'node:assert/strict';
import { N_DOTS, noBuildPicture, showNoBuild } from '../src/render/environment/nobuild';
import { MAP_HALF, canBuild, generateMap } from '../src/sim/map';

test('the picture round the pointer is right at once, the whole board soon after, and a new map starts again', () => {
  const at = (k: number) => ((k + 0.5) / N_DOTS * 2 - 1) * MAP_HALF;
  for (const layout of [0, 1]) {
    const map = (generateMap as any)(3, 'barrows', layout), P = noBuildPicture();
    const wrong = (z0: number, z1: number) => { let n = 0; for (let j = 0; j < N_DOTS; j++) if (at(j) >= z0 && at(j) <= z1) for (let i = 0; i < N_DOTS; i += 3) n += Number((P[j * N_DOTS + i] === 0) !== canBuild(map, at(i), at(j))); return n; };
    P.fill(7); showNoBuild(map, 0, 5, false, 0.02); assert.ok(P.every((v) => v === 7), 'an empty hand does nothing');
    for (let k = 0; k < 5; k++) showNoBuild(map, 0, 5, true, 0.02);
    assert.equal(wrong(-20, 30), 0, 'within the reach of the hatch after 5 frames');
    for (let k = 0; k < 14; k++) showNoBuild(map, 0, 5, true, 0.02);
    assert.equal(wrong(-MAP_HALF, MAP_HALF), 0);
  }
});
