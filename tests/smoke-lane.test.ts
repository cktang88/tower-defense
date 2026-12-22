// Smoke Host (TRAIT_CENSER): long guns lose sight of the foes round a censer-bearer until it dies.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world';
import { generateMap, heightAt } from '../src/sim/map';
import { ENEMY_INDEX } from '../src/sim/enemies';
import { TRAIT_CENSER, VERB } from '../src/sim/surface';
import { planWave, launchWave } from '../src/sim/waves';
import { pathPoint } from '../src/sim/map';

function scene(censer: boolean) {
  const w = new World(generateMap(3), 3) as any, X = 0, Z = 40;
  const put = (x: number, equip: number) => { const i = w.spawn(ENEMY_INDEX.goblin, 0, 0, 1000, 0, equip); w.eX[i] = X + x; w.eZ[i] = Z; w.eY[i] = heightAt(w.map, X + x, Z); return i; };
  const b = put(0, censer ? TRAIT_CENSER : 0), near = put(2.5, 0), far = put(9, 0);
  w.countCrowd(0);
  return { w, b, near, far, X, Z, sees: (i: number, d: number) => !w.unseen(i, { x: w.eX[i], z: w.eZ[i] + d }) };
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
test('in a real Smoke Host wave a far gun says when it is blind, and smoke never shuts a gun off', () => {
  const map = generateMap(3, 'barrows', 0);
  // the first Smoke Host any seed brings
  let plan: ReturnType<typeof planWave> | undefined;
  for (let s = 2; s < 40 && !plan; s++) for (let n = 9; n <= 13 && !plan; n++) { const p = planWave(n, s, 0, 3); if (p.lanes.some((l) => l.censers > 0)) plan = p; }
  assert.ok(plan, 'the theme is in real waves');
  const road = plan!.lanes.find((l) => l.censers > 0)!.path;
  plan!.groups = plan!.groups.filter((g) => g.path === road);
  const clear = { ...plan!, groups: plan!.groups.map((g) => ({ ...g, equip: undefined })) };
  const spot = (off: number, p: typeof clear, f: number) => {
    const w = new World(map, 3) as any, P = { x: 0, z: 0, tx: 0, tz: 0 };
    w.heroEnabled = false; w.lastStandUsed = true; w.lives = 1e9;
    pathPoint(map.paths[road], map.paths[road].length * f, P);
    const t = w.placeTower({ delivery: 'bolt', element: 'fire', mods: [], when: 'none', what: 'nova' }, P.x - P.tz * off, P.z + P.tx * off);
    launchWave(w, p);
    let held = 0;
    for (let k = 0; k < 60 * 40; k++) { w.tick(1 / 40); w.drain(); if (t.blindT === w.time) held++; }
    return { held, dealt: t.damageDealt };
  };
  // one gun's damage swings by a quarter with who happens to stand where, so add up four spots along the road
  const blind = (off: number, p = plan!) => {
    const l = [0.3, 0.4, 0.5, 0.6].map((f) => spot(off, p, f));
    return { held: l.reduce((n, a) => n + a.held, 0), dealt: l.reduce((n, a) => n + a.dealt, 0) };
  };
  const far = blind(14), near = blind(5), farClear = blind(14, clear), nearClear = blind(5, clear);
  assert.ok(far.held > 0, 'the far gun reports it is blind');
  assert.equal(farClear.held, 0);
  const kept = (a: { dealt: number }, b: { dealt: number }) => a.dealt / b.dealt;
  // stragglers always show themselves somewhere, so losing sight alone costs a far gun nothing: searching for them does
  const f = kept(far, farClear), n = kept(near, nearClear);
  assert.ok(f > 0.25 && f < 0.85, `a far gun loses a good part on a smoked road, though its rounds run on into the smoke: keeps ${f.toFixed(2)}`);
  assert.ok(n > 0.5 && n < 1.1, `a gun by the road still works its 8 m: keeps ${n.toFixed(2)}`);
});
