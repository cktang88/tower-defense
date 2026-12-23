// "Can this hit flyers?" (src/sim/air.ts) against the live sim: every part, spell and defender is fired at a flyer held
// still beside it, and the test fails when the declared answer and the damage dealt disagree.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateMap, heightAt, FORTRESS } from '../src/sim/map';
import { World, fieldKindFor } from '../src/sim/world';
import { ENEMY_INDEX, ENEMY_TYPES, type EnemyKind } from '../src/sim/enemies';
import { ALL_DELIVERIES, ALL_ELEMENTS, ALL_MODS, ALL_TARGETS, ALL_WHAT, type Recipe } from '../src/sim/components';
import { INERT } from '../src/sim/inert';
import { compileRecipe } from '../src/sim/recipe';
import { planWave } from '../src/sim/waves';
import { ABILITIES } from '../src/game/run';
import { recipeAir, partAir, THING_AIR, flyerRoads, nearFlight, coverText, type AirLevel } from '../src/sim/air';

(globalThis as { localStorage?: unknown }).localStorage ??= { getItem: () => null, setItem() {}, removeItem() {}, clear() {} };
const map = generateMap(7);
const AT = { x: -4, z: -44 }; // the flattest open ground on the map: no slope lifts a shot by luck
const HP = 2e5;
const FLY: EnemyKind[] = ENEMY_TYPES.filter((d) => d.flying).map((d) => d.kind);
const R = (o: Partial<Recipe>): Recipe => ({ delivery: 'bolt', element: 'arcane', mods: [], when: 'none', what: 'nova', ...o });

const field = (seed = 1) => { const w = new World(map, seed); return w; };
function put(w: World, kind: EnemyKind, dx: number, dz: number) {
  const i = w.spawn(ENEMY_INDEX[kind], 0);
  w.eX[i] = AT.x + dx; w.eZ[i] = AT.z + dz; w.eY[i] = Math.max(0.5, heightAt(map, w.eX[i], w.eZ[i]));
  w.eSpeed[i] = 0; w.eMaxHp[i] = w.eHp[i] = HP;
  return i;
}
/** hold foe i where it is, never dragged down; returns what it lost since the last call */
function hold(w: World, i: number, dx: number, dz: number, aloft = true) {
  if (!w.eAlive[i]) return HP;
  const lost = HP - w.eHp[i];
  w.eX[i] = AT.x + dx; w.eZ[i] = AT.z + dz; w.eVx[i] = w.eVy[i] = w.eVz[i] = 0; w.eAir[i] = 0; w.eHp[i] = HP;
  if (aloft) w.eGround[i] = 0;
  return lost;
}
/** damage a tower does to a flyer 7 m away in `sec` seconds, alone or beside a walker (stops at the first hit) */
function shoot(r: Recipe, kind: EnemyKind, walker = false, sec = 14, crowd: [number, number][] = [[1.2, 7]]) {
  for (const seed of [1, 2]) {
    const w = field(seed);
    w.placeTower(r, AT.x, AT.z);
    const f = put(w, kind, 0, 7), gs = walker ? crowd.map(([x, z]) => put(w, 'goblin', x, z)) : [];
    for (let k = 0; k < sec * 30; k++) {
      const hit = hold(w, f, 0, 7);
      if (hit > 0) return hit;
      gs.forEach((g, j) => hold(w, g, ...crowd[j]));
      w.lives = 100; w.tick(1 / 30); w.drain();
    }
  }
  return 0;
}
const name = (r: Recipe) => [r.delivery, r.element, ...r.mods, r.when === 'none' ? '' : `${r.when}>${r.what}`, r.target ?? ''].filter(Boolean).join(' ');
/** the declared answer for a whole recipe holds against every kind of flyer */
function check(r: Recipe) {
  const a = recipeAir(r);
  for (const k of FLY) {
    const alone = shoot(r, k);
    if (a.level === 'yes') assert.ok(alone > 0, `${name(r)}: says it hits flyers, but a lone ${k} takes nothing`);
    else if (!a.through.length) { assert.equal(alone, 0, `${name(r)}: says it misses flyers on the flat, but hits a ${k}`); assert.equal(shoot(r, k, true), 0, `${name(r)}: hits a ${k} beside a walker`); }
  }
  return a.level;
}

test('every delivery, element, target and modifier: the recipe answer matches the sim', () => {
  const seen = new Set<AirLevel>();
  for (const delivery of ALL_DELIVERIES) {
    if (delivery === 'prism') continue; // fires nothing; see the routed gun below
    for (const element of ALL_ELEMENTS) seen.add(check(R({ delivery, element })));
    for (const m of ALL_MODS) if (!INERT[m]?.[delivery]) seen.add(check(R({ delivery, mods: [m] })));
    for (const target of ALL_TARGETS) assert.equal(partAir('target', target)!.level, 'yes');
  }
  for (const target of ALL_TARGETS) check(R({ target }));
  assert.deepEqual([...seen].sort(), ['no', 'part', 'yes']);
});

test('a Siege Orb leaves flyers alone: it neither aims at them nor hurts them', () => {
  const r = R({ delivery: 'cannon', element: 'fire' });
  assert.equal(recipeAir(r).level, 'no');
  for (const k of FLY) {
    const w = field(), t = w.placeTower(r, AT.x, AT.z), f = put(w, k, 0, 7);
    for (let n = 0; n < 240; n++) { hold(w, f, 0, 7); w.lives = 100; w.tick(1 / 30); w.drain(); }
    assert.equal(t.shotCounter ?? 0, 0, `fired at a lone ${k}`); assert.ok(!(t.aimTarget! >= 0), `aimed at a lone ${k}`);
    assert.equal(shoot(r, k, true), 0, `its blast on a walker hurt a ${k} above`);
  }
});

test('Halo takes flyers away, and only what its text names gives some back', () => {
  for (const m of ALL_MODS) check(R({ mods: ['orbit', m] }));
  for (const mods of [['explosive'], ['chain'], ['vortex']] as Recipe['mods'][]) {
    const r = R({ mods: ['orbit', ...mods] }), a = recipeAir(r);
    assert.equal(a.level, 'part'); assert.equal(a.through.length, 1);
    assert.ok(shoot(r, 'imp', true) > 0, `${name(r)}: ${a.through} should reach a flyer beside a walker`);
  }
  assert.equal(recipeAir(R({ mods: ['orbit', 'rail'] })).level, 'yes'); // rails are lines, not shots
  assert.match(recipeAir(R({ element: 'lightning', mods: ['orbit'] })).why, /Only Lightning can reach them/);
  assert.match(recipeAir(R({ mods: ['orbit'] })).why, /^Halo keeps .* Take Halo off to hit them\.$/);
  const riding = R({ mods: ['orbit', 'split', 'explosive'] }); // the blast rides in the copies
  assert.equal(recipeAir(riding).through.length, 1); assert.ok(shoot(riding, 'imp', true, 14, [[1.2, 7], [-3, 7], [3.5, 9], [0, 10], [-2, 4]]) > 0);
  assert.match(recipeAir(R({ mods: ['split', 'lingering'] })).why, /They pass over the ground it leaves\./);
  // a socket that adds a blast counts: the answer reads the tower's own stats
  const s = compileRecipe(R({ mods: ['orbit'] })); s.aoe = 2;
  assert.equal(recipeAir(R({ mods: ['orbit'] }), s).through.length, 1);
});

test('bonus casts reach flyers, all but shards from a kill', () => {
  for (const what of ALL_WHAT) {
    const lvl = partAir('what', what)!.level;
    assert.ok(shoot(R({ element: 'fire', when: 'timer', what }), 'imp') > 0);
    // killed beside a held flyer: the cast starts at the corpse, on the ground
    let got = 0;
    for (let seed = 1; seed < 4; seed++) {
      const w = field(seed), t = w.placeTower(R({ when: 'kill', what }), AT.x - 15, AT.z);
      const v = put(w, 'goblin', 0, 0), f = put(w, 'imp', 2.5, 0);
      t.stats.rate = 1e-6; t.cooldown = 99;
      w.tick(1 / 30); t.force = 0; w.hurt(v, 1e9, 'arcane', t.id, false, 0); // a sure kill: no share of what the tower can spread
     
      for (let k = 0; k < 90; k++) { got += hold(w, f, 2.5, 0); w.tick(1 / 30); w.drain(); }
    }
    assert.equal(got > 0, lvl === 'yes', `on kill, ${what}: declared ${lvl}, dealt ${got}`);
  }
  // On Shatter needs a flyer that can freeze
  const w = field(); const t = w.placeTower(R({ element: 'frost' }), AT.x, AT.z), f = put(w, 'imp', 0, 7);
  let froze = false; for (let k = 0; k < 300 && !froze; k++) { hold(w, f, 0, 7); w.tick(1 / 30); froze = w.eFrozen[f] > 0; }
  assert.ok(froze && t);
});

test('parts whose own effect misses flyers', () => {
  // Residue: the field each element leaves
  for (const element of ALL_ELEMENTS) for (const kind of ['imp', 'goblin'] as const) {
    const w = field(), t = w.placeTower(R({ element }), AT.x - 15, AT.z), f = put(w, kind, 0, 0);
    t.stats.rate = 1e-6; t.cooldown = 99; w.tick(1 / 30); hold(w, f, 0, 0);
    (w as unknown as { addField(...a: unknown[]): void }).addField(fieldKindFor(element), element, AT.x, heightAt(map, AT.x, AT.z), AT.z, 3, 4, t.id);
    let got = 0;
    for (let k = 0; k < 120; k++) { got += hold(w, f, 0, 0) + w.eChill[f] + (w.eFrozen[f] > 0 ? 1 : 0); w.tick(1 / 30); w.drain(); }
    if (kind === 'goblin') assert.ok(got > 0, `${element} ground hurts walkers`);
    else assert.equal(got > 0, partAir('mod', 'lingering', R({ element }))!.level === 'yes', `Residue of ${element} against a flyer: ${got}`);
  }
  // Brittle Hex: 6 shards from a kill beside it
  for (const kind of [...FLY, 'goblin'] as EnemyKind[]) {
    let got = 0;
    for (let seed = 1; seed < 6; seed++) {
      const w = field(seed), t = w.placeTower(R({ element: 'frost', mods: ['shatter'] }), AT.x - 15, AT.z), v = put(w, 'goblin', 0, 0), f = put(w, kind, 2.5, 0);
      t.stats.rate = 1e-6; t.cooldown = 99; w.tick(1 / 30); hold(w, f, 2.5, 0);
      t.force = 0; w.hurt(v, 1e9, 'frost', t.id, false, 0);
      for (let k = 0; k < 40; k++) { got += hold(w, f, 2.5, 0); w.tick(1 / 30); w.drain(); }
    }
    assert.equal(got > 0, kind === 'goblin', `Brittle Hex shards against a ${kind}: ${got}`);
  }
  // burning or icy road: only walkers feel it
  for (const element of ['fire', 'frost'] as const) for (const kind of ['imp', 'goblin'] as const) {
    const w = field(), f = put(w, kind, 0, 0);
    (w as unknown as { paintGround(...a: unknown[]): void }).paintGround(AT.x, heightAt(map, AT.x, AT.z), AT.z, 4, element, 50, -1);
    w.tick(1 / 30); w.tick(1 / 30);
    assert.equal(w.eCell[f] >= 0, kind === 'goblin', `${kind} touches the ground`);
  }
  for (const [e, lvl] of [['fire', 'part'], ['frost', 'part'], ['poison', 'part'], ['gold', 'part'], ['lightning', 'yes'], ['gravity', 'yes'], ['arcane', 'yes']] as const) assert.equal(partAir('element', e)!.level, lvl);
  assert.equal(partAir('mod', 'homing', R({ delivery: 'beam' })), null, 'a part that does nothing has no answer');
});

test('defenders reach flyers only once gravity has dragged them down', () => {
  for (const aloft of [true, false]) {
    const w = field(), f = put(w, 'imp', 0, 2); w.placePost(AT.x, AT.z, 400, 20);
    let got = 0;
    for (let k = 0; k < 120; k++) { got += hold(w, f, 0, 2, aloft); if (!aloft) w.eGround[f] = 2; w.tick(1 / 30); w.drain(); }
    assert.equal(got > 0, !aloft, `militia against a flyer ${aloft ? 'in the air' : 'on the ground'}: ${got}`);
  }
  for (const k of ['militia', 'palisade', 'laststand'] as const) assert.equal(THING_AIR[k].level, 'no');
  // the Last Stand spares them
  const w = field(), f = put(w, 'imp', 0, 0), g = put(w, 'goblin', 0, 0);
  for (const i of [f, g]) { w.eX[i] = FORTRESS.x; w.eZ[i] = FORTRESS.z - 20; }
  (w as unknown as { rebuildGrid(): void }).rebuildGrid(); w.lastStand();
  assert.equal(w.eHp[f], HP); assert.ok(w.eHp[g] < HP);
  // a palisade across its way does not slow it
  const p = field(); p.placeBarricade(AT.x, AT.z, 500); const i = p.spawn(ENEMY_INDEX.imp, 0); p.eX[i] = AT.x; p.eZ[i] = AT.z;
  p.tick(1 / 30); const d0 = Math.hypot(p.eX[i] - FORTRESS.x, p.eZ[i] - FORTRESS.z);
  for (let k = 0; k < 60; k++) p.tick(1 / 30);
  assert.ok(d0 - Math.hypot(p.eX[i] - FORTRESS.x, p.eZ[i] - FORTRESS.z) > 6);
});

test('every Cataclysm spell hits flyers', async () => {
  const { Game } = await import('../src/game/game');
  for (const a of ABILITIES) {
    assert.equal(THING_AIR[a.id].level, 'yes');
    const g = new Game(); g.newRun(7); g.run.phase = 'wave'; g.run.mana = 300;
    const w = g.world, i = w.spawn(ENEMY_INDEX.imp, 0);
    const x = w.eX[i], z = w.eZ[i]; w.eMaxHp[i] = w.eHp[i] = HP;
    w.tick(1 / 30); assert.ok(g.castAbility(a, x, z));
    for (let k = 0; k < 120; k++) { w.eX[i] = x; w.eZ[i] = z; w.tick(1 / 30); w.drain(); }
    assert.ok(w.eHp[i] < HP, `${a.name} hits a flyer`);
  }
});

test('a Prism bends shots onto flyers', () => {
  const w = field();
  const lens = w.placeTower(R({ delivery: 'prism' }), AT.x, AT.z), gun = w.placeTower(R({}), AT.x - 6, AT.z);
  assert.ok(gun.link === lens.id || w.route(gun.id, lens.id));
  const f = put(w, 'imp', 0, 14); let got = 0;
  for (let k = 0; k < 300; k++) { got += hold(w, f, 0, 14); w.tick(1 / 30); w.drain(); }
  assert.ok(got > 0 && (lens.refracts ?? 0) > 0);
});

test('the wave preview counts flyers per road and the towers that can meet them', () => {
  // flyers really take the straight line it measures against
  const w = field(), i = w.spawn(ENEMY_INDEX.imp, 0);
  for (let k = 0; k < 30 * 60 && w.eAlive[i]; k++) { assert.ok(nearFlight(map, 0, w.eX[i], w.eZ[i], 5), 'an imp left its line'); w.tick(1 / 30); w.lives = 100; }
  let plan = planWave(3, 1); for (let s = 1; !plan.lanes.some((l) => l.fliers); s++) plan = planWave(3 + (s % 9), s);
  const lane = plan.lanes.find((l) => l.fliers)!, road = map.paths[lane.path].spawn;
  const mid = { x: (road.x + FORTRESS.x) / 2, z: (road.z + FORTRESS.z) / 2 };
  const tower = (r: Recipe, x: number, z: number) => ({ recipe: r, stats: compileRecipe(r), x, z, id: 1 });
  const see = (ts: ReturnType<typeof tower>[]) => { const q = flyerRoads(map, plan, ts, (t) => t.stats.range).find((x) => x.path === lane.path)!; return coverText(q, ts.length); };
  assert.equal(flyerRoads(map, plan, [], () => 0).reduce((a, q) => a + q.flyers, 0), plan.lanes.reduce((a, l) => a + l.fliers, 0));
  assert.match(see([]).text, /No tower/);
  assert.match(see([tower(R({}), road.x * 9, road.z * 9)]).text, /^None of your towers can hit them/);
  assert.equal(see([tower(R({}), mid.x, mid.z)]).text, 'Your tower can hit them.');
  assert.equal(see([tower(R({ mods: ['orbit'] }), mid.x, mid.z)]).level, 'part');
});
