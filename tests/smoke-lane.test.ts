// Smoke Host (TRAIT_CENSER): long guns lose sight of the foes round a censer-bearer until it dies.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world';
import { generateMap, heightAt } from '../src/sim/map';
import { ENEMY_INDEX } from '../src/sim/enemies';
import { TRAIT_CENSER, VERB } from '../src/sim/surface';

function scene(censer: boolean) {
  const w = new World(generateMap(3), 3) as any, X = 0, Z = 40;
  const put = (x: number, equip: number) => { const i = w.spawn(ENEMY_INDEX.goblin, 0, 0, 1000, 0, equip); w.eX[i] = X + x; w.eZ[i] = Z; w.eY[i] = heightAt(w.map, X + x, Z); return i; };
  const b = put(0, censer ? TRAIT_CENSER : 0), near = put(2.5, 0), far = put(9, 0);
  w.countCrowd(0);
  return { w, b, near, far, X, Z, sees: (i: number, d: number) => !w.unseen(i, w.eX[i], w.eZ[i] + d) };
}

test('a tower beyond 8 m cannot see the foes round a censer; one beside the road can', () => {
  const s = scene(true);
  assert.ok(!s.sees(s.b, 15) && !s.sees(s.near, 15), 'hidden from afar');
  assert.ok(s.sees(s.b, VERB.fogSight - 0.5) && s.sees(s.near, VERB.fogSight - 0.5), 'seen from the roadside');
  assert.ok(s.sees(s.far, 15), 'foes out of the smoke are seen');
  const plain = scene(false);
  assert.ok(plain.sees(plain.near, 15));
});
test('the smoke dies with its bearer', () => {
  const s = scene(true);
  s.w.kill(s.b, 'fire', 0, 0, false);
  s.w.countCrowd(0);
  assert.ok(s.sees(s.near, 15));
});
test('smoke does the horde no harm: it neither slows nor wets', () => {
  const s = scene(true), k = s.w.eCell[s.near];
  assert.equal(s.w.surface.fog[k], 0);
  s.w.groundTouch(s.near, { mass: 1 }, 0.05);
  assert.ok(!(s.w.eWet[s.near] > 0));
});
test('a long gun that sees one foe does not hit the hidden ones behind it', () => {
  const fire = (censer: boolean, d: number) => {
    const s = scene(censer), w = s.w; // the line runs along x: far (9 m) is in the open, near and the bearer behind it
    const t = w.placeTower({ delivery: 'bolt', element: 'arcane', mods: ['longshot', 'pierce'], when: 'none', what: 'nova' }, s.X + d, s.Z);
    w.rebuildGrid(); w.mzp.x = t.x; w.mzp.y = t.y + 3; w.mzp.z = t.z;
    const hp = [s.near, s.far].map((i) => w.eHp[i]);
    w.railShot(t, s.far);
    return [s.near, s.far].map((i, k) => hp[k] - w.eHp[i]);
  };
  const [n0, f0] = fire(false, 20), [n1, f1] = fire(true, 20);
  assert.ok(n0 > 0 && f0 > 0 && f1 > 0);
  assert.equal(n1, 0);
});
test('a tower that holds its fire because of smoke says so', () => {
  const s = scene(true), w = s.w;
  const t = w.placeTower({ delivery: 'bolt', element: 'arcane', mods: ['longshot'], when: 'none', what: 'nova' }, s.X - 14, s.Z);
  w.rebuildGrid();
  assert.equal(w.pickTarget(t, 17), -1);
  assert.equal(t.blindT, w.time);
});
