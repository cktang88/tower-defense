// The per-type death window (DEATH_WINDOW) only keeps a corpse around for the renderer.
// It must not change when a kill counts, the gold paid, or when a wave clears.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateMap, canBuild } from '../src/sim/map';
import { ENEMY_INDEX, ENEMY_TYPES, DEATH_WINDOW, type EnemyKind } from '../src/sim/enemies';
import { World } from '../src/sim/world';
import { planWave, launchWave } from '../src/sim/waves';
import type { Recipe } from '../src/sim/components';

const RECIPES: Recipe[] = [
  { delivery: 'bolt', element: 'lightning', mods: ['chain'], when: 'none', what: 'nova' },
  { delivery: 'cannon', element: 'fire', mods: ['split'], when: 'none', what: 'nova' },
];

/** a run with heavies mixed into real waves; returns a per-tick trace of everything gameplay sees */
function run(seed: number) {
  const map = generateMap(seed);
  const w = new World(map, seed);
  let placed = 0;
  for (const p of map.paths) for (let k = 0; k < p.pts.length / 2 && placed < 24; k += 10) {
    const x = p.pts[k * 2] + 6, z = p.pts[k * 2 + 1] + 3;
    if (canBuild(map, x, z)) { w.placeTower(RECIPES[placed % 2], x, z); placed++; }
  }
  const trace: string[] = [];
  const clears: number[] = [];
  let maxHeavyDying = 0;
  let tick = 0;
  for (let n = 1; n <= 3; n++) {
    w.beginWave(seed, n);
    launchWave(w, planWave(n, seed));
    // heavies alongside the wave, low hp so towers finish them inside the wave
    for (const k of ['ogre', 'juggernaut', 'boss', 'ogre'] as EnemyKind[]) {
      const i = w.spawn(ENEMY_INDEX[k], n % map.paths.length, 0, 0.02, 30 + n * 4);
      if (i >= 0) w.eHp[i] = Math.min(w.eHp[i], 400);
    }
    let t = 0;
    while (w.waveActive() && t < 300) {
      w.tick(1 / 30); w.drain(); t += 1 / 30; tick++;
      for (let i = 0; i < w.eCount; i++) {
        if (!w.eAlive[i] && ENEMY_TYPES[w.eType[i]].mass >= 8) maxHeavyDying = Math.max(maxHeavyDying, w.eDying[i]);
      }
      trace.push(`${tick} a=${w.aliveCount} k=${w.stats.kills} g=${w.gold.toFixed(3)} l=${w.lives} q=${w.spawnQueue.length}`);
    }
    clears.push(tick);
  }
  return { trace, clears, kills: w.stats.kills, gold: w.gold, maxHeavyDying };
}

test('per-type death window leaves kills, gold and wave-clear timing unchanged', () => {
  const saved = { ...DEATH_WINDOW };
  const kinds = Object.keys(DEATH_WINDOW) as EnemyKind[];
  try {
    for (const k of kinds) DEATH_WINDOW[k] = 0.9; // the old uniform window
    const flat = run(5);
    for (const k of kinds) DEATH_WINDOW[k] = saved[k];
    const typed = run(5);
    assert.ok(typed.kills > 50, `the scenario kills things (${typed.kills})`);
    assert.ok(typed.maxHeavyDying > 1.2, `heavies use the longer window (${typed.maxHeavyDying.toFixed(2)} s)`);
    assert.ok(flat.maxHeavyDying <= 0.9 + 1e-6);
    assert.deepEqual(typed.clears, flat.clears, 'waves clear on the same tick');
    assert.equal(typed.kills, flat.kills);
    assert.equal(typed.gold, flat.gold);
    assert.deepEqual(typed.trace, flat.trace, 'tick-by-tick alive/kills/gold/lives identical');
  } finally {
    Object.assign(DEATH_WINDOW, saved);
  }
});

test('death windows: light ~0.9 s, heavies and boss 1.6-2.0 s', () => {
  for (const d of ENEMY_TYPES) {
    const win = DEATH_WINDOW[d.kind];
    if (d.mass >= 8) assert.ok(win >= 1.6 && win <= 2.0, `${d.kind} ${win}`);
    else assert.ok(Math.abs(win - 0.9) < 0.05, `${d.kind} ${win}`);
  }
});
