// The ground's shader works out the elements only where the picture says that something lies near (GroundLayers.stir). It must never miss any.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ground, texA, texB } from '../src/render/elements/ground';
import { SURF, SURF_N } from '../src/sim/surface';

const CELLS = SURF_N * SURF_N, S = { active: [] as number[], smokeCells: 0, smoke: new Int32Array(CELLS), smokeTick: 1, kind: new Uint8Array(CELLS), life: new Float32Array(CELLS), plagueT: new Float32Array(CELLS), fog: new Float32Array(CELLS) };
const lay = (k: number, fire: boolean): void => { S.active.push(k); if (fire) { S.kind[k] = SURF.FIRE; S.life[k] = 5; } else S.plagueT[k] = 5; };
const end = (k: number): void => { S.kind[k] = SURF.NONE; S.plagueT[k] = 0; };

test('whatever a cell shows, every place that reads it knows; and nothing is left when it is gone', () => {
  ground.clear(); let seed = 5; const r = (n: number): number => { seed = (seed * 16807) % 2147483647; return seed % n; };
  const A = texA.image.data as Uint8Array, B = texB.image.data as Uint8Array; let seen = 0;
  for (let t = 0; t < 240; t++) {
    S.active.length = 0; if (t < 160) lay(r(CELLS), r(2) > 0);
    if (t > 20) for (let n = 0; n < 6; n++) { const k = ground.live[r(ground.live.length || 1)]; if (k !== undefined && r(5) === 0) end(k); }
    ground.update(S as never, 0.2);
    for (let k = 0; k < SURF_N * SURF_N; k++) if (A[k * 4] || A[k * 4 + 1] || A[k * 4 + 2] || A[k * 4 + 3] || B[k * 4] || B[k * 4 + 1] || B[k * 4 + 3]) {
      seen++; const cx = k % SURF_N, cz = (k / SURF_N) | 0;
      for (const [i, j] of [[-4, -4], [4, -4], [-4, 4], [4, 4], [0, 4], [-4, 0], [0, 0]]) { const x = cx + i, z = cz + j; if (x >= 0 && z >= 0 && x < SURF_N && z < SURF_N) assert.equal(B[(z * SURF_N + x) * 4 + 2], 255); }
    }
  }
  assert.ok(seen > 500);
  for (let t = 0; t < 400; t++) { S.active.length = 0; ground.live.forEach(end); ground.update(S as never, 0.5); }
  assert.equal(ground.live.length, 0); assert.ok(B.every((v, i) => i % 4 !== 2 || v === 0), 'the picture is empty again');
});
