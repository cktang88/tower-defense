// Element mechanics: one test per rule (docs/design/elements.md).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateMap, pathPoint } from '../src/sim/map';
import { ENEMY_INDEX, ENEMY_TYPES } from '../src/sim/enemies';
import { World } from '../src/sim/world';
import { Surface, SURF, SURF_N, VERB, CORPSE_UNIT } from '../src/sim/surface';
import { adaptResistances } from '../src/sim/waves';
import type { ElementId } from '../src/sim/components';

type Any = any;
const mk = (seed = 3) => new World(generateMap(seed), seed);

test('venom: stacks stop at the per-foe cap, and a dying crowd never overflows the damage ledger', () => {
  const w = mk() as Any;
  const ids: number[] = [];
  for (let k = 0; k < 60; k++) ids.push(w.spawn(ENEMY_INDEX.orc, 0, 0, 1, 30));
  w.rebuildGrid();
  // the old runaway: huge venom, then every death hands half its stacks to four neighbours
  for (const i of ids) for (let h = 0; h < 50; h++) w.applyStatus(i, 'poison', 1e5);
  for (const i of ids) assert.ok(w.ePoison[i] <= w.venomCap(i) + 1e-3, `stacks ${w.ePoison[i]} over cap`);
  for (let t = 0; t < 400; t++) w.tick(0.05);
  assert.ok(Number.isFinite(w.stats.damageByElement.poison) && w.stats.damageByElement.poison > 0);
  assert.ok(Number.isFinite(w.waveDamage.poison) && Number.isFinite(w.stats.damage));
});

test('ledger: an infinite hit still kills and the accounting stays finite', () => {
  const w = mk() as Any;
  const i = w.spawn(ENEMY_INDEX.ogre, 0, 0, 1, 30);
  w.rebuildGrid();
  w.hurt(i, Infinity, 'fire', 0, false, 1);
  assert.equal(w.eAlive[i], 0);
  assert.ok(Number.isFinite(w.stats.damage) && Number.isFinite(w.waveDamage.fire));
});

test('adaptation: non-finite damage shares still count (venom used to escape adaptation through NaN)', () => {
  for (const bad of [Infinity, NaN]) {
    const w = mk();
    w.waveDamage.poison = bad; w.waveDamage.fire = 100;
    const got: ElementId | null = adaptResistances(w);
    assert.equal(got, bad === Infinity ? 'poison' : 'fire');
    for (const v of w.adaptive) assert.ok(Number.isFinite(v));
  }
});

// ---------------------------------------------------------------- the ground grid (src/sim/surface.ts)
const roadCell = (s: Surface, w: World, at = 30) => { const P = { x: 0, z: 0, tx: 0, tz: 0 }; pathPoint(w.map.paths[0], at, P); return s.cell(P.x, P.z); };

test('grid: fire on ice makes water and fog, frost on fire too, and everything ages out', () => {
  const w = mk(), s = w.surface, k = roadCell(s, w);
  assert.equal(s.glaze(k, 1), '');
  assert.equal(s.kind[k], SURF.ICE);
  assert.equal(s.ignite(k, 5, 1), 'steam');
  assert.equal(s.kind[k], SURF.WATER);
  assert.ok(s.fog[k] > 0 && s.fogCells === 9);
  for (let t = 0; t < 200; t++) s.update(0.05, () => 0.99);
  assert.equal(s.active.length, 0); assert.equal(s.fogCells, 0);
  s.ignite(k + 3, 5, 1);
  assert.equal(s.glaze(k + 3, 1), 'steam');
});

test('grid: fire creeps a bounded distance over fuel, runs along plague, and never lies over the chasm', () => {
  const w = mk(), s = w.surface, k = roadCell(s, w);
  s.fuel.fill(1);
  s.ignite(k, 10, 1);
  let far = 0;
  for (let t = 0; t < 200; t++) { s.update(0.05, () => 0); for (const c of s.active) if (s.kind[c] === SURF.FIRE) far = Math.max(far, Math.abs(c % SURF_N - k % SURF_N) + Math.abs(((c / SURF_N) | 0) - ((k / SURF_N) | 0))); }
  assert.equal(far, VERB.fireGens);
  s.reset();
  s.fuel.fill(0);
  for (let j = 1; j <= 12; j++) if (!s.pit[k + j]) s.shed(k + j, 40, 9, 7);
  s.ignite(k, 10, 1);
  for (let t = 0; t < 12; t++) s.update(0.05, () => 0.99);
  assert.equal(s.kind[k + 1], SURF.FIRE); assert.equal(s.power[k + 1], 40, 'burns as hot as the venom was');
  const pit = s.pit.indexOf(1);
  assert.ok(pit >= 0); s.ignite(pit, 9, 1); s.glaze(pit, 1);
  assert.equal(s.kind[pit], SURF.NONE);
});

test('grid: the dead leave corpse mass and fuel; a new wave clears the ground', () => {
  const w = mk() as Any, s: Surface = w.surface;
  const i = w.spawn(ENEMY_INDEX.ogre, 0, 0, 1, 30), k = s.cell(w.eX[i], w.eZ[i]), fuel = s.fuel[k];
  w.rebuildGrid(); w.hurt(i, 1e9, 'arcane', 0, false, 1);
  assert.equal(s.corpse[k], ENEMY_TYPES[ENEMY_INDEX.ogre].mass / CORPSE_UNIT);
  assert.ok(s.fuel[k] > fuel);
  for (let n = 0; n < 99; n++) s.bury(k, 8);
  assert.equal(s.corpse[k], 255);
  s.ignite(k, 5, 1);
  w.beginWave(3, 2);
  assert.equal(s.corpse[k], 0); assert.equal(s.kind[k], SURF.NONE); assert.equal(s.fuel[k], fuel);
});

test('delay limit: 8 s of unbroken delay turns a foe Furious for 4 s; spread-out delays never do', () => {
  const w = mk() as Any;
  const i = w.spawn(ENEMY_INDEX.ogre, 0, 0, 1e4, 5);
  w.rebuildGrid();
  let held = 0;
  while (w.delay(i, 0.05)) { w.tick(0.05); held += 0.05; }
  assert.ok(Math.abs(held - VERB.delayMax) < 0.3, `held ${held}`);
  assert.equal(w.delay(i, 0.05), false);
  let fury = 0; while (!w.delay(i, 0) && fury < 9) { w.tick(0.05); fury += 0.05; }
  assert.ok(Math.abs(fury - VERB.furyTime) < 0.2, `fury ${fury}`);
  for (let n = 0; n < 40; n++) { assert.ok(w.delay(i, 0.5)); for (let t = 0; t < 40; t++) w.tick(0.05); if (!w.eAlive[i]) break; }
});
