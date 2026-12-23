// Every rune, path, Keystone, Law, relic and element has its promise written down (rune-contracts.ts, card-contracts.ts), so that it can be measured.
const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem() {}, removeItem() {} };
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALL_ELEMENTS, ALL_MODS, MODS, RUNES, type DeliveryId, type ElementId, type ModId } from '../src/sim/components';
import { compileRecipe } from '../src/sim/recipe';
import { generateMap, pathPoint } from '../src/sim/map';
import { World } from '../src/sim/world';
import { ENEMY_INDEX } from '../src/sim/enemies';
import { gain, worksOn } from '../tools/balance/contracts.mts';
import { SPEC_BY_ID } from '../src/sim/specs';
import { CORES } from '../src/sim/cores';
import { RELICS } from '../src/game/run';
import { CONTRACTS, type Foe } from './rune-contracts';
import { CORE_CONTRACTS, ELEMENT_CONTRACTS, PATH_CONTRACTS, RELIC_CONTRACTS } from './card-contracts';

test('nothing can be chosen whose promise is not written down', () => {
  for (const [ids, book] of [[ALL_MODS, CONTRACTS], [Object.keys(SPEC_BY_ID), PATH_CONTRACTS], [CORES.map((c) => c.id), CORE_CONTRACTS], [RELICS.map((r) => r.id), RELIC_CONTRACTS], [ALL_ELEMENTS, ELEMENT_CONTRACTS]] as const) {
    const trial = Object.entries(book).filter(([id, c]) => 'd' in c && (c.d === 'boulder' || c.d === 'spring' || c.d === 'wrecker') && !(ids as readonly string[]).includes(id)).map(([id]) => id); // the Boulder Cradle is not in every game yet
    assert.deepEqual(Object.keys(book).filter((id) => !trial.includes(id)).sort(), [...ids].sort());
    for (const [id, c] of Object.entries(book)) assert.ok(c.promise && (c.against.length > 0 || ('why' in c && c.why)), `${id}: against whom?`);
  }
});

const gained = (m: ModId, d: DeliveryId, e: ElementId, foe: Foe) => gain(m, d, e, 5, false, foe, false, 3, new Map(), new Map()).x;

test('Catalyst never makes poison weaker, not even on what lives long', () => {
  for (const d of ['bolt', 'cannon'] as const) for (const foe of ['juggernaut', 'ogres', 'swarm'] as const) { const x = gained('catalyst', d, 'poison', foe); assert.ok(x > 1.03, `${d} against ${foe}: x${x.toFixed(2)}`); }
  for (const foe of ['boss', 'juggernaut'] as const) { const x = gained('catalyst', 'beam', 'poison', foe); assert.ok(x > 1.03, `beam against ${foe}: x${x.toFixed(2)}`); } // the limit on a weapon for one enemy once ate the whole burst
});

test('Catalyst does nothing to an enemy with one ailment, and its card says so', { skip: !RUNES.catalyst }, () => {
  assert.match(MODS.catalyst.blurb, /With only one it does nothing/);
  for (const [d, e] of [['bolt', 'fire'], ['cannon', 'poison'], ['arc', 'fire']] as const) { const x = gain('catalyst', d, e, 5, false, 'juggernaut', false, 2, new Map(), new Map(), false).x; assert.ok(Math.abs(x - 1) < 1e-9, `${d} ${e}: x${x.toFixed(2)}`); }
});

test('a Gatling keeps running through two enemies, whatever its rounds do besides; only a Longshot stops in the first', () => {
  for (const m of ALL_MODS) if (worksOn(m, 'bolt')) {
    const s = compileRecipe({ delivery: 'bolt', element: 'arcane', mods: [m], when: 'none', what: 'nova' });
    assert.ok(m === 'longshot' ? s.pierce === 0 : s.pierce >= 2, `${m}: ${s.pierce}`);
  }
});

test('a Boomerang comes home through the enemy it has already run through', () => {
  for (const foe of ['juggernaut', 'brutes'] as const) { const x = gained('return', 'bolt', 'arcane', foe); assert.ok(x > (RUNES.gap ? 1.15 : 1.2), `against ${foe}: x${x.toFixed(2)}`); }
});

test('Halo strikes the same enemy again on every lap', () => {
  const w = new World(generateMap(3), 3) as any, P = { x: 0, z: 0, tx: 0, tz: 0 };
  pathPoint(w.map.paths[0], 60, P);
  const t = w.placeTower({ delivery: 'bolt', element: 'arcane', mods: ['orbit'], when: 'none', what: 'nova' }, P.x + P.tz * 7, P.z - P.tx * 7);
  const i = w.spawn(ENEMY_INDEX.juggernaut, 0, 0, 1e6, 60); w.eSpeed[i] = 0;
  while (w.projectiles.length < 1) w.tick(1 / 40);
  t.stats.rate = 0; t.cooldown = 1e9;
  let hits = 0; const hurt = w.hurt.bind(w); w.hurt = (...a: any[]) => { hits++; return hurt(...a); };
  for (let k = 0; k < 280; k++) w.tick(1 / 40);
  assert.ok(hits >= 2, `one shot struck ${hits} times in its six seconds`);
});
