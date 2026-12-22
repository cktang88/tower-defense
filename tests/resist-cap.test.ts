// No enemy ever stops more than 80% of a hit, whatever it is, wears or stands behind (MAX_RESIST in World.hurt).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World, MAX_RESIST } from '../src/sim/world';
import { generateMap, heightAt } from '../src/sim/map';
import { AFFIX, ENEMY_INDEX, ENEMY_TYPES } from '../src/sim/enemies';
import { ALL_DELIVERIES, ALL_ELEMENTS } from '../src/sim/components';
import { TRAIT_BULWARK, TRAIT_CENSER } from '../src/sim/surface';
import { resistances } from '../src/game/inspect';

const MAP = generateMap(3);
const LEAST = 1 - MAX_RESIST, HP = 1e6, HIT = 20; // a small hit, so armour bites hardest
const AFFIXES = [0, ...Object.values(AFFIX), AFFIX.champion | AFFIX.frozenSoul], GEAR = Array.from({ length: Math.max(TRAIT_BULWARK, TRAIT_CENSER) + 1 }, (_, k) => k);

/** an enemy with the wall's bearer in front of it, an Anchored one beside it, and a tower of the weapon */
function field(delivery: (typeof ALL_DELIVERIES)[number]) {
  const w = new World(MAP, 3) as any, y = heightAt(w.map, 0, 40);
  w.rnd = () => 0.999; // no dodge: its odds are checked on their own below
  const put = (type: number, z: number, gear: number, affix = 0) => {
    const i = w.spawn(type, 0, affix, 1000, 0, gear);
    w.eX[i] = 0; w.eZ[i] = z; w.eY[i] = y; w.eYaw[i] = Math.PI; w.eMaxHp[i] = w.eHp[i] = HP; w.eShield[i] = 0;
    return i;
  };
  const wall = put(ENEMY_INDEX.orc, 40, TRAIT_BULWARK); put(ENEMY_INDEX.orc, 40.3, 6);
  for (let k = 0; k < 5; k++) put(ENEMY_INDEX.orc, 37 + k * 0.2, 0); // a blast is at full strength only in a crowd
  const t = w.placeTower({ delivery, element: 'fire', mods: [], when: 'none', what: 'nova' }, 0, 60);
  return { w, y, put, t, wall };
}

test('skin, gear, armour, champions and shield-walls together stop at most 80%, for every element and weapon', () => {
  let walled = 0, worst = 1;
  for (const d of ALL_DELIVERIES) {
    const { w, y, put, t, wall } = field(d);
    for (let type = 0; type < ENEMY_TYPES.length; type++) for (const affix of AFFIXES) for (const gear of GEAR) {
      const i = put(type, 41.5, gear, affix);
      t.prey = [w.eSerial[i]]; // a harpoon is aimed at it: whoever it was not aimed at shares a small part (World.stray)
      w.eAir[i] = 0; w.eGround[i] = 5; w.eBuried[i] = 0; // flyers too: brought down, where a wall can cover them
      w.countCrowd(0); w.rebuildGrid(); w.drain(); w.guardFx = 0;
      for (const el of ALL_ELEMENTS) for (const how of ['hit', 'dot', 'blast'] as const) {
        for (const a of [w.eFrozen, w.eVuln, w.eCurse, w.eAir, w.eShield, w.eStatue]) a[i] = 0;
        w.eHp[i] = HP; w.eX[i] = 0; w.eZ[i] = 41.5; w.eY[i] = y;
        w.eAir[wall] = 0; w.eX[wall] = 0; w.eZ[wall] = 40; // a void blast drags the bearer about
        let whole = HIT;
        if (how === 'blast') { whole = HIT * (1 - 0.45 * (3 / 6)); w.explode(0, y + 0.5, 38.5, 6, HIT, el, t.id, 1, 0, false); }
        else w.hurt(i, HIT, el, t.id, false, 1, how === 'dot');
        const share = (HP - w.eHp[i]) / whole;
        assert.ok(share >= LEAST - 1e-3, `${d} ${el} ${how} on ${ENEMY_TYPES[type].kind}, affix ${affix}, gear ${gear}: ${(share * 100).toFixed(1)}% got through`);
        worst = Math.min(worst, share);
      }
      walled += w.drain().events.filter((e: any) => e.t === 'guard').length;
      w.eAlive[i] = 0; w.free.push(i);
    }
  }
  assert.ok(walled > 1000, `the wall stood in the way only ${walled} times`);
  assert.ok(worst < LEAST + 0.01, 'and the ceiling was really reached');
});

test('a wraith dodges less of what it already resists', () => {
  const { w, put } = field('bolt'), i = put(ENEMY_INDEX.wraith, 41.5, 0);
  let s = 7; w.rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (const el of ALL_ELEMENTS) {
    let got = 0;
    for (let k = 0; k < 4000; k++) { w.eHp[i] = HP; w.eFrozen[i] = 0; w.eAir[i] = 0; w.hurt(i, HIT, el, 0, false, 1); got += HP - w.eHp[i]; }
    assert.ok(got / (4000 * HIT) >= LEAST - 0.01, `${el}: ${(got / 40 / HIT).toFixed(1)}%`);
  }
});

test('burning and poison keep the ceiling behind a wall, and poison bites the undead', () => {
  const { w, y, put } = field('bolt');
  for (const [el, dps] of [['fire', 'eBurnDps'], ['poison', 'ePoison']] as const) {
    const lost = (gear: number, z: number) => {
      const i = put(ENEMY_INDEX.skeleton, z, gear); w.countCrowd(0); w.rebuildGrid();
      w.explode(0, y + 0.5, z - 3, 6, 400, el, 0, 1, 0, false);
      const per = w[dps][i]; w.eHp[i] = HP; w.eAir[i] = 0; w.eFrozen[i] = 0; w.eCurse[i] = 0;
      w.hurt(i, per, el, 0, false, 1, true);
      const l = HP - w.eHp[i]; w.eAlive[i] = 0; return { per, l };
    };
    const open = lost(0, 60), worst = lost(ALL_ELEMENTS.indexOf(el) + 1, 41.5);
    assert.ok(open.per > 0, `${el} takes hold of the undead`);
    assert.ok(worst.l >= open.per * LEAST * 0.99, `${el}: ${worst.l} of ${open.per}`);
  }
});

test('the inspector never shows more than the ceiling', () => {
  const { w, put } = field('bolt');
  for (let type = 0; type < ENEMY_TYPES.length; type++) for (const gear of GEAR) for (const r of resistances(w, put(type, 41.5, gear))) assert.ok(r.total <= MAX_RESIST + 1e-9);
});
