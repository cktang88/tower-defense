// What each weapon does to the bodies it hits: a Sky Anchor presses them flat, and its crater slows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world';
import { generateMap, pathPoint, canBuild } from '../src/sim/map';
import { ENEMY_INDEX, type EnemyKind } from '../src/sim/enemies';
import { SLAM } from '../src/sim/recipe';
import type { DeliveryId, ElementId } from '../src/sim/components';

const map = generateMap(3), P = { x: 0, z: 0, tx: 0, tz: 0 };
/** a weapon beside the road, and enemies in a knot on it that no blow can kill */
function scene(delivery: DeliveryId, kinds: EnemyKind[], element: ElementId = 'fire') {
  const w = new World(map, 3) as any; let t: any, S = 0;
  for (let s = 60; !t; s += 2) { pathPoint(map.paths[0], s, P); for (const o of [7, -7]) if (!t && canBuild(map, P.x - P.tz * o, P.z + P.tx * o)) { t = w.placeTower({ delivery, element, mods: [], when: 'none', what: 'nova' }, P.x - P.tz * o, P.z + P.tx * o); S = s; } }
  const ids = kinds.map((k, n) => { const i = w.spawn(ENEMY_INDEX[k], 0, 0, 1, S - 4 + (n % 5) * 0.8); w.eMaxHp[i] = w.eHp[i] = 1e7; return i; });
  return { w, t, ids };
}

test('Sky Anchor: nobody flies, the middle lies flat, and gets up again', () => {
  const { w, ids } = scene('meteor', Array(20).fill('goblin'));
  let hit = -1, lay = 0, up = 0;
  for (let k = 0; k < 40 * 12; k++) {
    w.tick(1 / 40);
    if (hit < 0 && w.drain().events.some((e: any) => e.t === 'explode' && e.slam === 1)) hit = k;
    const down = ids.filter((i) => w.eDown[i] > 0).length; lay = Math.max(lay, down);
    if (hit > 0 && k === hit + 50) up = ids.length - down;
    for (const i of ids) assert.equal(w.eAir[i], 0, 'thrown');
  }
  assert.ok(hit > 0 && lay >= 3, `${lay} pressed flat`); assert.ok(up >= ids.length / 2);
});

test('its crater slows whoever walks through it: nobody by more than 80%, a boss a fifth as much', () => {
  const pace = (kind: EnemyKind, crater: boolean, chill = 0) => {
    const { w, t, ids: [i] } = scene('meteor', [kind]); t.disabled = 99; w.tick(1 / 40);
    if (crater) w.craters.push({ x: w.eX[i], y: w.eY[i], z: w.eZ[i], radius: 9, left: 9, tick: 0, dps: 0, element: 'fire', towerId: t.id });
    const s0 = w.eS[i]; for (let k = 0; k < 60; k++) { w.eChill[i] = chill; w.tick(1 / 40); } return w.eS[i] - s0;
  };
  const free = pace('orc', false), slow = pace('orc', true) / free, iced = pace('orc', true, 5) / free, boss = pace('boss', true) / pace('boss', false);
  assert.ok(Math.abs(slow - (1 - SLAM.slow)) < 0.08, `orc at ${slow.toFixed(2)}`);
  assert.ok(iced >= 0.18, `iced at ${iced.toFixed(2)}`); assert.ok(boss > 0.87, `boss at ${boss.toFixed(2)}`);
});

test('Mine: it clicks, and a moment later throws those on it straight up, and nobody else', () => {
  const { w, ids } = scene('mine', Array(20).fill('goblin'));
  let click = -1, blast = -1, high = 0, far = 0; const x0: number[] = [], z0: number[] = [];
  for (let k = 0; k < 40 * 12 && (blast < 0 || k < blast + 60); k++) {
    const was = ids.map((i) => [w.eX[i], w.eZ[i], w.eAir[i]]); w.tick(1 / 40);
    for (const e of w.drain().events) { if (e.t === 'click' && click < 0) click = k; if (e.t === 'explode' && e.mine && blast < 0) blast = k; }
    ids.forEach((i, n) => {
      if (!was[n][2]) { x0[i] = was[n][0]; z0[i] = was[n][1]; }
      if (w.eAir[i]) { high = Math.max(high, w.eVy[i] ** 2 / 56); far = Math.max(far, Math.hypot(w.eX[i] - x0[i], w.eZ[i] - z0[i])); }
    });
    if (k === blast) { const up = ids.filter((i) => w.eAir[i]).length; assert.ok(up >= 1 && up <= 12, `${up} thrown`); }
  }
  assert.ok(click >= 0 && blast - click >= 8 && blast - click <= 13, `click ${click}, blast ${blast}`);
  assert.ok(high > 2 && high < 5, `${high.toFixed(1)} m up`); assert.ok(far < 0.6, `${far.toFixed(1)} m aside`);
});
