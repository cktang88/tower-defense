// The Siege Orb: one shot every three seconds that throws the crowd. How high each kind flies, where it comes down, and that nobody is held for ever.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world';
import { compileRecipe, SIEGE } from '../src/sim/recipe';
import { generateMap, pathPoint, pathSeg, LAYOUTS } from '../src/sim/map';
import { ENEMY_INDEX, ENEMY_TYPES, type EnemyKind } from '../src/sim/enemies';
import type { ElementId, ModId, Recipe } from '../src/sim/components';

const map = generateMap(3), P = { x: 0, z: 0, tx: 0, tz: 0 };
const orb = (element: ElementId = 'fire', mods: ModId[] = []): Recipe => ({ delivery: 'cannon', element, mods, when: 'none', what: 'nova' });
/** an orb bursts at `s` on road 0; the foe stands `off` metres up the road from it (to the side with `aside`) */
function burst(kind: EnemyKind, off: number, o: { m?: typeof map; road?: number; s?: number; aside?: number; dmg?: number; element?: ElementId; scale?: number } = {}) {
  const w = new World(o.m ?? map, 1) as any, road = o.road ?? 0, s = o.s ?? 60, path = w.map.paths[road];
  const i = w.spawn(ENEMY_INDEX[kind], road, 0, 1000, s - off);
  pathPoint(path, s, P); const x = P.x, z = P.z, T = { ...P };
  pathPoint(path, s - off, P); w.eX[i] = P.x - T.tz * (o.aside ?? 0); w.eZ[i] = P.z + T.tx * (o.aside ?? 0); w.eBuried[i] = 0; w.eLvl[i] = path.lvl?.[w.eSegB[i]] ?? 0;
  w.tick(1 / 40);
  const s0 = w.eS[i], y0 = w.eY[i], x0 = w.eX[i], z0 = w.eZ[i];
  w.siege = 1; w.explode(x, y0, z, DEL.aoe, o.dmg ?? 1, o.element ?? 'fire', 0, 0, 2, false); w.eBurn[i] = 0;
  let high = 0, t = 0; const flew = w.eAir[i] === 1;
  while (w.eAir[i] && t < 4) { w.tick(1 / 40); t += 1 / 40; high = Math.max(high, w.eY[i] - y0); }
  return { w, i, high, air: t, flew, s0, x0, z0 };
}
const DEL = compileRecipe(orb());

test('one shot is an event: every three seconds, never faster than one in one and a half', () => {
  assert.ok(1 / DEL.rate >= 2.6 && 1 / DEL.rate <= 3.4);
  const quick = compileRecipe(orb('fire', ['rapid', 'rapid', 'rapid', 'spinup']), 9, { ...NO, rateMul: 3 }), slow = compileRecipe(orb('fire', ['rapid', 'rapid', 'rapid', 'spinup']), 9);
  assert.ok(quick.rate <= SIEGE.fastest + 1e-9);
  assert.ok(Math.abs((quick.rate * quick.damage) / (slow.rate * slow.damage) - 3) < 1e-6, 'what the rate cannot give, the damage does');
  // the fastest gun there is, overclocked: still never quick
  const w = new World(map, 1) as any; pathPoint(map.paths[0], 60, P);
  const t = w.placeTower(orb('frost', ['rapid', 'rapid', 'rapid']), P.x - P.tz * 8, P.z + P.tx * 8); w.bonuses.rateMul = 3; w.recompileAll();
  for (let k = 0; k < 20; k++) { const i = w.spawn(ENEMY_INDEX.goblin, 0, 0, 1e6, 55 + k * 0.4); w.eSpeed[i] = 0; }
  const at: number[] = []; let n = 0;
  for (let k = 0; k < 800; k++) { t.overclock = true; t.heat = 0; t.bank = 1; w.tick(1 / 40); if (t.shotCounter !== n) { n = t.shotCounter; at.push(k / 40); } }
  assert.ok(at.length > 8, `${at.length} shots`);
  for (let k = 1; k < at.length; k++) assert.ok(at[k] - at[k - 1] > 1.45, `${at[k] - at[k - 1]} s between two shots`);
});
const NO = { damageMul: 1, rangeMul: 1, rateMul: 1, extraChain: 0, extraPierce: 0, extraSplitDepth: 0, triggerChanceMul: 1, extraSlots: 0, critBonus: 0 };

test('height of flight by weight, at the centre and half way out', () => {
  const rows: string[] = [];
  for (const [kind, lo, hi] of [['goblin', 3.4, 5.8], ['skeleton', 2.2, 3.9], ['shaman', 2.2, 3.9], ['orc', 1.1, 2], ['burrower', 0.8, 1.5]] as const) { // each body its own height, a fifth up or down
    const c = burst(kind, 0.2), h = burst(kind, DEL.aoe / 2), e = burst(kind, DEL.aoe * 0.95);
    rows.push(`${kind} ${c.high.toFixed(1)} ${h.high.toFixed(1)} ${e.high.toFixed(1)}`);
    assert.ok(c.high > lo && c.high < hi, `${kind} at the centre ${c.high}`);
    assert.ok(h.high > 0.5 * c.high && h.high < c.high, `${kind} half way out ${h.high}`);
    assert.ok(e.flew && e.high > 0.25 * c.high, `${kind} at the edge ${e.high}`);
    assert.ok(c.w.eHp[c.i] > 0.95 * c.w.eMaxHp[c.i], 'the throw alone does no harm');
  }
  console.log('heights at centre, half way, edge:', rows.join('; '));
  for (const kind of ['ogre', 'juggernaut', 'boss'] as const) assert.ok(!burst(kind, 1).flew, kind);
  const o = burst('ogre', 1); let back = 0; for (let k = 0; k < 24; k++) { o.w.tick(1 / 40); back = Math.max(back, o.s0 - o.w.eS[o.i]); }
  assert.ok(back > 0.4, 'an ogre is pushed back a step');
  assert.ok(!burst('imp', 1).flew && !burst('wraith', 1).flew, 'flyers are not thrown');
});

test('a body the blast killed flies as high as a living one, and the kill counts at once', () => {
  const w = new World(map, 1) as any, i = w.spawn(ENEMY_INDEX.goblin, 0, 0, 1, 60); w.tick(1 / 40);
  w.siege = 1; w.explode(w.eX[i], w.eY[i], w.eZ[i], 4, 500, 'fire', 0, 0, 2, false);
  assert.equal(w.eAlive[i], 0); assert.equal(w.stats.kills, 1); assert.equal(w.aliveCount, 0);
  const y0 = w.eY[i]; let high = 0, n = 0;
  while (w.eAir[i] && n < 200) { w.tick(1 / 40); n++; high = Math.max(high, w.eY[i] - y0); }
  assert.ok(high > 3.5 && high < 5.5, `${high}`);
  assert.ok(w.eDying[i] > 0.7 && w.eDying[i] <= 0.95, 'then it lies there');
  assert.equal(w.stats.kills, 1);
});

test('nobody comes down nearer to the gate or off the road: every map, every road, every side', () => {
  let thrown = 0, fell = 0;
  for (let l = 0; l < LAYOUTS.length; l++) {
    const m = generateMap(7, 'barrows', l);
    for (let road = 0; road < m.paths.length; road++) for (let s = 30; s < m.paths[road].length - 12; s += 23) for (const [off, aside] of [[3, 0], [-3, 0], [0, 1.5], [0, -1.5], [-2, 2], [-2, -2]] as const) {
      const r = burst('goblin', off, { m, road, s, aside }), { w, i } = r;
      if (!r.flew) continue;
      thrown++;
      if (!w.eAlive[i]) { fell++; continue; }
      assert.ok(r.high < 7, `${r.high} m up`);
      const same = w.ePath[i] === road && !w.eBack[i], high = m.over !== null && m.paths[road].lvl[pathSeg(m.paths[road], s)] === 1; // knocked off a viaduct it lands beside the road, and one whom that put ahead runs back first (maps3d.test.ts)
      if (same) assert.ok(w.eS[i] <= r.s0 + 1, `layout ${l} road ${road} at ${s}: ${(w.eS[i] - r.s0).toFixed(1)} m on`);
      if (w.eS[i] < r.s0 - 30) { fell++; continue; } // over the side of a viaduct, onto the road below: that is meant, and it is back on its way there
      pathPoint(m.paths[w.ePath[i]], w.eS[i], P);
      assert.ok(Math.hypot(P.x - w.eX[i], P.z - w.eZ[i]) < (high ? 11 : 6.2), `layout ${l} road ${road} at ${s}: ${Math.hypot(P.x - w.eX[i], P.z - w.eZ[i]).toFixed(1)} m off the road`);
      for (let k = 0; k < 400 && w.eAlive[i] && w.eS[i] < r.s0 + 3; k++) w.tick(1 / 40);
      assert.ok(!w.eAlive[i] || w.eS[i] > r.s0 + 2 || w.ePath[i] !== road, `layout ${l} road ${road} at ${s} off ${off} aside ${aside}: not on its way again`);
    }
  }
  console.log(`${thrown} thrown on ${LAYOUTS.length} maps, ${fell} into a chasm`);
  assert.ok(thrown > 200);
});

test('six orbs on one spot hold nobody for ever, and lift nobody far', () => {
  const w = new World(map, 1) as any; pathPoint(map.paths[0], 60, P);
  for (let k = 0; k < 6; k++) w.placeTower(orb('fire'), P.x - P.tz * (8 + k * 0.2), P.z + P.tx * (8 + k * 0.2));
  assert.ok(w.towers.length >= 1);
  const is: number[] = []; for (let k = 0; k < 30; k++) is.push(w.spawn(ENEMY_INDEX.goblin, 0, 0, 1e9, 40 + k * 0.3));
  let high = 0, k = 0; const s0 = is.map((i) => w.eS[i]);
  for (; k < 40 * 60 && is.some((i) => w.eAlive[i] && w.eS[i] < 85); k++) { w.tick(1 / 40); w.lives = 99; for (const i of is) { w.eChill[i] = 0; high = Math.max(high, w.eAir[i] ? w.eY[i] - w.map.paths[0].y[0] : 0); } }
  const walk = (85 - s0[0]) / ENEMY_TYPES[0].speed;
  console.log(`under six orbs: ${(k / 40).toFixed(1)} s for a way of ${walk.toFixed(1)} s`);
  assert.ok(k / 40 < 4 * walk, `${k / 40} s for a way of ${walk} s`);
  assert.ok(high < 30);
});
