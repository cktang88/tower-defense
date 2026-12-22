// No weapon with any two runes may stand there and do nothing to an enemy in range. Every pair on every weapon; enemies and elements take turns, so that
// each weapon meets each kind of enemy many times. DUD=all plays every pair against every kind (minutes).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALL_ELEMENTS, ALL_MODS, type DeliveryId, type ElementId, type ModId } from '../src/sim/components';
import { ENEMY_TYPES } from '../src/sim/enemies';
import { canBuild, generateMap, heightAt, pathPoint } from '../src/sim/map';
import { World } from '../src/sim/world';
import { recipeAir } from '../src/sim/air';
import { WEAPONS, worksOn } from '../tools/balance/contracts.mts';

const map = generateMap(3), path = map.paths[0], P = { x: 0, z: 0, tx: 0, tz: 0 };
const at = (() => {
  for (let s = 60; s < path.length - 45; s++) for (const k of [1, -1]) {
    pathPoint(path, s, P); const x = P.x - P.tz * 7 * k, z = P.z + P.tx * 7 * k;
    if (canBuild(map, x, z) && Math.abs(heightAt(map, x, z) - heightAt(map, P.x, P.z)) < 2) return { x, z, s };
  }
  throw new Error('no spot');
})();

/** seconds until the tower has dealt half of one hit, or Infinity */
function wait(d: DeliveryId, e: ElementId, mods: ModId[], kind: number, seed: number): number {
  const w = new World(map, seed) as any, t = w.placeTower({ delivery: d, element: e, mods, when: 'none', what: 'nova' }, at.x, at.z);
  t.level = 5; t.hp = t.maxHp = 1e12; w.gold = 0; t.targetMode = 'strong'; w.recompileAll(); // not the goblins a Warlord brings
  const i = w.spawn(kind, 0, 0, 1, at.s); w.eHp[i] = w.eMaxHp[i] = 5e4; w.eSpeed[i] = 0; // it stands on the road, 7 m away
  if (ENEMY_TYPES[kind].flying) { w.eX[i] = at.x + 7; w.eZ[i] = at.z; }
  if (d === 'wrecker') { const o = w.wreckers.lineOf(t); w.eS[i] = o.s; w.eX[i] = o.x; w.eZ[i] = o.z; } // it stands under the ball
  const x = w.eX[i], z = w.eZ[i], hp = w.eHp[i];
  for (let k = 0; k < 40 * 25; k++) {
    w.tick(1 / 40); w.drain(); w.eX[i] = x; w.eZ[i] = z; t.hp = t.maxHp = 1e12; if (t.wrecked) { t.wrecked = false; t.disabled = 0; } // a Warlord flattens it
    if (hp - w.eHp[i] >= t.stats.damage * 0.5 * (d === 'beam' ? 0.1 : 1)) return k / 40;
  }
  return Infinity;
}

test('no pair of runes leaves a weapon doing nothing to an enemy in range', () => {
  const all = process.env.DUD === 'all', duds: string[] = [], kinds = ENEMY_TYPES.map((_, k) => k);
  let n = 0;
  for (const d of WEAPONS) {
    const mods = ALL_MODS.filter((m) => worksOn(m, d));
    mods.forEach((a, i) => mods.slice(i).forEach((b) => {
      for (const kind of all ? kinds : [n % kinds.length]) {
        const e = ALL_ELEMENTS[(n + (n / kinds.length | 0)) % ALL_ELEMENTS.length]; n++;
        if ((d === 'boulder' || d === 'wrecker') && ENEMY_TYPES[kind].kind === 'burrower') continue; // it rolls over whoever is buried, and this one never comes up
        if (ENEMY_TYPES[kind].flying && recipeAir({ delivery: d, element: e, mods: [a, b], when: 'none', what: 'nova' }).level !== 'yes') continue; // the Forge says so (air.test.ts)
        if (wait(d, e, [a, b], kind, 5) === Infinity) duds.push(`${d} ${e} ${a}+${b} against ${ENEMY_TYPES[kind].kind}`);
      }
    }));
  }
  assert.deepEqual(duds, []);
});
