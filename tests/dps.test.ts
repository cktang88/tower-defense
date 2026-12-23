// Paper DPS (refreshDps in src/sim/recipe.ts) must match what the sim deals. A lone, rooted, unkillable
// Mountain Ogre stands in range; arcane damage skips resistances, its armour is taken off, and crits are switched off
// so short runs are not noisy. Measured tower damage per second must be within 10% of `dpsSingle`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateMap, canBuild, pathPoint } from '../src/sim/map';
import { World } from '../src/sim/world';
import { ENEMY_INDEX } from '../src/sim/enemies';
import { CROWD, compileRecipe, refreshDps } from '../src/sim/recipe';
import type { Recipe } from '../src/sim/components';

const R = (o: Partial<Recipe>): Recipe => ({ delivery: 'bolt', element: 'arcane', mods: [], when: 'none', what: 'nova', ...o });

function dummyWorld(dist = 7) {
  const map = generateMap(3);
  const w = new World(map, 3);
  w.bonuses.critBonus = -1; // no crits: deterministic expected damage
  const p = map.paths[0];
  for (let s = 30; s < p.length - 30; s += 4) {
    const e = w.spawn(ENEMY_INDEX.ogre, 0, 0, 1, s);
    w.eSpeed[e] = 0; w.eHp[e] = w.eMaxHp[e] = 1e12;
    const pt = { x: 0, z: 0, tx: 0, tz: 0 };
    pathPoint(p, s, pt);
    for (const side of [1, -1]) {
      const x = w.eX[e] - pt.tz * dist * side, z = w.eZ[e] + pt.tx * dist * side;
      if (canBuild(map, x, z) && Math.hypot(x - w.eX[e], z - w.eZ[e]) > dist - 1) return { w, e, x, z };
    }
    w.eHp[e] = 0; w.eAlive[e] = 0; // try further along
    w.aliveCount--;
  }
  throw new Error('no spot');
}

function measure(r: Recipe, warm = 3, secs = 30, dist = 7) {
  const { w, e, x, z } = dummyWorld(dist);
  w.eArmor[e] = 0;
  const t = w.placeTower(r, x, z);
  t.stats.eliteCrit = 0; refreshDps(t.stats, r.delivery, dist); // an ogre is not tough enough for Longshot's extra crits
  t.hp = 1e12; // nothing may wreck the test tower
  const step = 1 / 30;
  for (let k = 0; k < warm / step; k++) { w.tick(step); w.drain(); }
  const d0 = t.damageDealt;
  for (let k = 0; k < secs / step; k++) { w.tick(step); w.drain(); }
  assert.ok(w.eAlive[e], 'the dummy stays up');
  assert.equal(t.disabled > 0, false, 'the tower kept firing');
  return { measured: (t.damageDealt - d0) / secs, stats: t.stats };
}

const close = (r: Recipe, label: string, pick: (s: ReturnType<typeof compileRecipe>) => number = (s) => s.dpsSingle, opts: { warm?: number; secs?: number; dist?: number } = {}) => {
  const { measured, stats } = measure(r, opts.warm, opts.secs, opts.dist);
  const paper = pick(stats);
  assert.ok(measured > 0, `${label}: deals damage`);
  assert.ok(Math.abs(measured / paper - 1) <= 0.1, `${label}: measured ${measured.toFixed(1)} vs paper ${paper.toFixed(1)}`);
};

test('paper DPS on a lone foe matches the sim, delivery by delivery', () => {
  close(R({}), 'gatling');
  close(R({ mods: ['rapid'] }), 'gatling + hasten');
  close(R({ mods: ['overcharge', 'pierce'] }), 'gatling + overcharge + pierce');
  close(R({ delivery: 'cannon' }), 'siege orb', undefined, { secs: 60 }); // one shot every 3 s: a longer look
  close(R({ delivery: 'cannon', mods: ['giant'] }), 'siege orb + colossus', undefined, { secs: 72 });
  close(R({ delivery: 'arc' }), 'tesla');
  close(R({ delivery: 'arc', mods: ['multishot'] }), 'tesla + volley');
  close(R({ delivery: 'nova' }), 'pulse', undefined, { dist: 7 });
  close(R({ delivery: 'nova', mods: ['rapid'] }), 'pulse + hasten', undefined, { dist: 7 });
  close(R({ delivery: 'mine' }), 'rune layer');
  close(R({ delivery: 'meteor' }), 'sky anchor', undefined, { secs: 60 });
  close(R({ delivery: 'summon' }), 'familiar kiln', undefined, { warm: 8, secs: 40 });
});

test('archetype parts: paper DPS on a lone foe matches the sim', () => {
  close(R({ mods: ['longshot'] }), 'sniper (longshot)', undefined, { secs: 40 });
  close(R({ mods: ['longshot', 'longshot'] }), 'double longshot', undefined, { secs: 60 });
  close(R({ mods: ['spinup'] }), 'machine gun (spin-up)', undefined, { warm: 3, secs: 36 });
  close(R({ mods: ['rail'] }), 'rail slug');
  close(R({ mods: ['hex'] }), 'gatling + hex (curse at cap)', undefined, { warm: 6 });
  close(R({ mods: ['serrated'] }), 'gatling + serrated (bleed, rooted)', undefined, { warm: 6 });
  close(R({ mods: ['longshot', 'serrated', 'hex'] }), 'cursed bleeding sniper', undefined, { warm: 8, secs: 40 });
  close(R({ delivery: 'cannon', mods: ['spinup'] }), 'spin-up siege orb', undefined, { warm: 4, secs: 120 });
  close(R({ mods: ['return'] }), 'boomerang hits a lone foe twice');
  close(R({ mods: ['homing', 'multishot'] }), 'every seeker of a volley reaches a lone foe');
  close(R({ delivery: 'arc', mods: ['explosive'] }), 'tesla + detonator');
  const ramped = (st: ReturnType<typeof compileRecipe>) => st.dpsSingle * st.rampMax;
  close(R({ delivery: 'beam', mods: ['serrated'] }), 'bleeding beam, fully ramped', ramped, { warm: 9, secs: 20 });
  close(R({ delivery: 'beam', mods: ['hex'] }), 'cursing beam, fully ramped', ramped, { warm: 9, secs: 20 });
});

test('beam paper DPS: damage × rate / 10, ramping to rampMax on one foe', () => {
  const s = compileRecipe(R({ delivery: 'beam' }));
  assert.ok(Math.abs(s.dpsSingle - (s.damage * s.rate) / 10 * (1 + s.crit * (s.critMult - 1))) < 1e-9);
  assert.equal(s.rampMax, 4);
  close(R({ delivery: 'beam' }), 'beam, fully ramped', (st) => st.dpsSingle * st.rampMax, { warm: 8, secs: 20 });
  close(R({ delivery: 'beam', mods: ['overcharge'] }), 'beam + overcharge, fully ramped', (st) => st.dpsSingle * st.rampMax, { warm: 8, secs: 20 });
});

test('paper DPS ignores parts a delivery does not use', () => {
  const same = (a: Recipe, b: Recipe, label: string) => assert.equal(compileRecipe(a).dps, compileRecipe(b).dps, label);
  same(R({ delivery: 'cannon', mods: ['pierce'] }), R({ delivery: 'cannon' }), 'pierce on an orb');
  same(R({ delivery: 'arc', mods: ['split'] }), R({ delivery: 'arc' }), 'split on a zap');
  same(R({ delivery: 'nova', mods: ['multishot'] }), R({ delivery: 'nova' }), 'volley on a pulse');
  same(R({ delivery: 'meteor', mods: ['bounce'] }), R({ delivery: 'meteor' }), 'bounce on a meteor');
  // and counts the ones it does: Conductor now arcs on from blasts
  assert.ok(compileRecipe(R({ delivery: 'cannon', mods: ['chain'] })).dps > compileRecipe(R({ delivery: 'cannon' })).dps);
});

test('Tesla Coil zaps fire On Hit and On Crit bonus casts, behind an internal cooldown', () => {
  const triggers = (r: Recipe, secs = 20) => {
    const { w, x, z } = dummyWorld();
    w.bonuses.critBonus = 0;
    const t = w.placeTower(r, x, z);
    t.hp = 1e12;
    for (let k = 0; k < secs * 30; k++) { w.tick(1 / 30); w.drain(); }
    return w.stats.triggers;
  };
  const hit = triggers(R({ delivery: 'arc', mods: ['rapid', 'rapid'], when: 'hit', what: 'nova' }));
  const crit = triggers(R({ delivery: 'arc', when: 'crit', what: 'nova' })); // arcane: 33% crits
  const none = triggers(R({ delivery: 'arc', when: 'none' }));
  assert.equal(none, 0);
  assert.ok(hit > 0, `On Hit fired ${hit}×`);
  assert.ok(crit > 0, `On Crit fired ${crit}×`);
  // On Hit's cooldown is 0.05s, floored to 0.15s for zaps: at most ~7 a second
  assert.ok(hit <= 20 / 0.15 + 1, `On Hit stays under its cooldown (${hit})`);
  // Sky Anchor meteors crit too, and feed On Crit
  assert.ok(triggers(R({ delivery: 'meteor', when: 'crit', what: 'nova' }), 40) > 0, 'meteor On Crit fires');
});
