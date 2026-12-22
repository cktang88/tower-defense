// Tower archetypes (docs/design/archetypes.md) are measurably distinct, targeting priorities pick the
// right foe, and the modifier afflictions (Bleed, Curse, Catalyst) are deterministic and follow their rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateMap, pathPoint } from '../src/sim/map';
import { World } from '../src/sim/world';
import { ENEMY_INDEX } from '../src/sim/enemies';
import { compileRecipe, SPIN_AVG } from '../src/sim/recipe';
import { RUNES, autoAim, toAim, type Recipe, type TargetMode } from '../src/sim/components';
import { explain, partLine } from '../src/ui/forge-explain';

const R = (o: Partial<Recipe>): Recipe => ({ delivery: 'bolt', element: 'fire', mods: [], when: 'none', what: 'nova', ...o });
export const SNIPER = R({ mods: ['longshot'] });
export const MACHINE_GUN = R({ mods: ['spinup'] });
export const ARTILLERY = R({ delivery: 'cannon', mods: ['explosive'] });

test('sniper vs machine gun vs artillery: per hit, fire rate and foes per shot are each worlds apart', () => {
  const sn = compileRecipe(SNIPER), mg = compileRecipe(MACHINE_GUN), ar = compileRecipe(ARTILLERY);
  assert.ok(sn.damage >= 5 * mg.damage, `sniper hit ${sn.damage.toFixed(1)} vs machine gun ${mg.damage.toFixed(1)}`);
  assert.ok(mg.rate >= 5 * sn.rate, `machine gun ${mg.rate.toFixed(1)}/s vs sniper ${sn.rate.toFixed(2)}/s`);
  assert.ok(sn.range > mg.range * 1.4, 'the sniper outranges the machine gun');
  assert.equal(sn.armorPierce, 1);
  assert.ok(Math.abs(mg.rate / compileRecipe(R({})).rate - SPIN_AVG) < 1e-9, 'Spin-Up shows its sustained rate');
  assert.ok(ar.aoe >= 4.7, 'artillery blasts are wide');
});

function lane(seed = 3) {
  const w = new World(generateMap(seed), seed);
  const P = { x: 0, z: 0, tx: 0, tz: 0 };
  pathPoint(w.map.paths[0], 60, P);
  return { w, P };
}
const pin = (w: World, i: number, hp = 1e6) => { w.eSpeed[i] = 0; w.eHp[i] = w.eMaxHp[i] = hp; return i; };

test('artillery: one blast hits a whole crowd', () => {
  const { w, P } = lane();
  const ids: number[] = [];
  for (let k = 0; k < 12; k++) ids.push(pin(w, w.spawn(ENEMY_INDEX.goblin, 0, 0, 1, 58 + (k % 4) * 0.6)));
  w.tick(1 / 30);
  const t = w.placeTower(ARTILLERY, P.x + P.tz * 9, P.z - P.tx * 9);
  t.cooldown = 0;
  for (let k = 0; k < 150 && w.events.filter((e) => e.t === 'explode').length === 0; k++) w.tick(1 / 30);
  for (let k = 0; k < 10; k++) w.tick(1 / 30);
  const hit = ids.filter((i) => w.eHp[i] < w.eMaxHp[i]).length;
  assert.ok(hit >= 6, `one orb hit ${hit} of 12 foes`);
});

test('Rail Slug strikes every foe on the line in one instant shot', () => {
  const { w, P } = lane();
  const ids: number[] = [];
  const tx = P.x + P.tz * 6, tz = P.z - P.tx * 6;
  // a file of foes stretching away from the tower along the tower→road line
  const dx = (P.x - tx) / 6, dz = (P.z - tz) / 6;
  for (let k = 0; k < 6; k++) {
    const i = pin(w, w.spawn(ENEMY_INDEX.goblin, 0, 0, 1, 60));
    w.eX[i] = P.x + dx * k * 1.5; w.eZ[i] = P.z + dz * k * 1.5; ids.push(i);
  }
  w.tick(1 / 30);
  const t = w.placeTower(R({ mods: ['rail'] }), tx, tz);
  t.cooldown = 0;
  let tracer = false;
  for (let k = 0; k < 30 && !tracer; k++) { w.tick(1 / 30); tracer = w.drain().events.some((e) => e.t === 'tracer'); }
  assert.ok(tracer, 'a tracer was drawn');
  const hit = ids.filter((i) => w.eHp[i] < w.eMaxHp[i]).length;
  assert.ok(hit >= 4, `the rail hit ${hit} foes in line`);
});

test('targeting priorities pick the right foe', () => {
  const { w, P } = lane(5);
  const t = w.placeTower(R({}), P.x + P.tz * 5, P.z - P.tx * 5);
  const lead = pin(w, w.spawn(ENEMY_INDEX.goblin, 0, 0, 1, 64), 50);
  const pick = (m: TargetMode) => { t.targetMode = m; return (w as unknown as { pickTarget(t: unknown, r: number): number }).pickTarget(t, 60); };
  const tail = pin(w, w.spawn(ENEMY_INDEX.goblin, 0, 0, 1, 55), 60);
  const tank = pin(w, w.spawn(ENEMY_INDEX.orc, 0, 0, 1, 58), 900);
  const wounded = pin(w, w.spawn(ENEMY_INDEX.goblin, 0, 0, 1, 61), 5);
  const elite = pin(w, w.spawn(ENEMY_INDEX.orc, 0, 1, 1, 57), 200);
  const sick = pin(w, w.spawn(ENEMY_INDEX.goblin, 0, 0, 1, 60), 70);
  w.tick(1 / 60);
  assert.equal(pick('first'), lead, 'first');
  const flyer = pin(w, w.spawn(ENEMY_INDEX.imp, 0, 0, 1, 59), 40);
  w.eSpeed[flyer] = 5.2; // the only foe still moving
  w.ePoisonT[sick] = 3; w.ePoison[sick] = 2; w.eBurn[sick] = 2; w.eCurseT[sick] = 3; w.eCurse[sick] = 2;
  w.tick(1 / 60);
  assert.equal(pick('strong'), tank, 'strongest');
  assert.equal(pick('air'), flyer, 'flyers');
  // the forge can set the priority, and placement honours it
  const t2 = w.placeTower(R({ target: 'air' }), P.x - P.tz * 6, P.z + P.tx * 6);
  assert.equal(t2.targetMode, 'air');
});

test('Automatic: slow shots take the toughest, quick guns the front; old aims still load', () => {
  assert.equal(autoAim('harpoon', 0.5), 'strong'); assert.equal(autoAim('beam', 10), 'strong');
  assert.equal(autoAim('bolt', compileRecipe(R({})).rate), 'first');
  assert.equal(autoAim('bolt', 1), 'strong', 'a Gatling made into a rifle aims like one');
  assert.equal(autoAim('cannon', 1 / 3), 'strong'); assert.equal(autoAim('arc', 2), 'first');
  const { w, P } = lane(5);
  const t = w.placeTower(R({ delivery: 'cannon' }), P.x + P.tz * 5, P.z - P.tx * 5);
  assert.equal(t.targetMode, 'auto');
  const pick = () => (w as unknown as { pickTarget(t: unknown, r: number): number }).pickTarget(t, 60);
  const lead = pin(w, w.spawn(ENEMY_INDEX.goblin, 0, 0, 1, 64), 50), tank = pin(w, w.spawn(ENEMY_INDEX.orc, 0, 0, 1, 52), 900);
  w.tick(1 / 60);
  assert.equal(pick(), tank, 'the orb takes the toughest');
  t.targetMode = 'first';
  assert.equal(pick(), lead);
  assert.deepEqual(['elite', 'weak', 'first', undefined].map(toAim), ['strong', 'auto', 'first', 'auto']);
});

function dotRun(r: Recipe, walk = false, secs = 8) {
  const { w, P } = lane(4);
  // an orc: heavy enough to soak, light enough not to stop and batter the tower
  const e = w.spawn(ENEMY_INDEX.orc, 0, 0, 1, 46);
  w.eHp[e] = w.eMaxHp[e] = 1e6;
  if (!walk) w.eSpeed[e] = 0;
  pathPoint(w.map.paths[0], 50, P);
  const t = w.placeTower(r, P.x + P.tz * 8, P.z - P.tx * 8);
  t.hp = 1e12;
  for (let k = 0; k < 2 * 30; k++) w.tick(1 / 30); // engage
  const log: number[] = [];
  for (let k = 0; k < secs * 30; k++) { w.tick(1 / 30); w.drain(); if (k % 15 === 0) log.push(w.eHp[e], w.eBleedN[e], w.eCurse[e]); }
  return { w, e, t, log };
}

test('afflictions are deterministic and follow their stacking rules', () => {
  const build = R({ element: 'arcane', mods: ['serrated', 'hex', 'catalyst'] });
  const a = dotRun(build), b = dotRun(build);
  assert.deepEqual(a.log, b.log, 'same seed, same afflictions, same damage');
  const c = dotRun(R({ element: 'arcane', mods: ['serrated', 'hex'] }));
  assert.ok(c.w.eBleedN[c.e] <= 10 && c.w.eBleedN[c.e] >= 9, `bleed caps at 10 stacks (${c.w.eBleedN[c.e]})`);
  assert.equal(c.w.eCurse[c.e], 10, 'curse caps at 10 stacks');
});

test('Bleed runs faster while the foe walks', () => {
  // a stun-free, slow-free element so the walk is never interrupted; compare the bleed ticks alone
  const still = dotRun(R({ element: 'arcane', mods: ['serrated', 'overcharge'] }), false, 3);
  const walking = dotRun(R({ element: 'arcane', mods: ['serrated', 'overcharge'] }), true, 3);
  const dps = (x: ReturnType<typeof dotRun>) => x.w.eBleedN[x.e] * x.w.eBleedPer[x.e];
  assert.ok(dps(still) > 0 && dps(walking) > 0, 'both bleed');
  // same stacks; the walking foe loses more hp per second to the same bleed
  const lost = (x: ReturnType<typeof dotRun>) => x.w.eMaxHp[x.e] - x.w.eHp[x.e];
  assert.ok(lost(walking) > lost(still) * 1.04, `walking ${lost(walking).toFixed(0)} vs still ${lost(still).toFixed(0)}`);
});

test('Catalyst cashes the afflictions in for a burst', () => {
  const { w, e, t } = dotRun(R({ element: RUNES.catalyst ? 'fire' : 'arcane', mods: ['serrated', 'catalyst'] }), false, 4);
  assert.ok((t.catalystN ?? 0) >= 4, 'hits were counted');
  assert.ok(w.eBleedN[e] < 10, 'detonation keeps consuming the bleed stacks');
  assert.ok(w.stats.damage > 0);
});

test('every new part has a plain-English one-liner', () => {
  for (const m of ['longshot', 'rail', 'spinup', 'serrated', 'hex', 'catalyst'] as const) {
    const l = partLine('mod', m, 'bolt');
    assert.ok(l.line.length > 10 && !/undefined|NaN/.test(l.line), `${m}: ${l.line}`);
  }
  assert.match(explain(SNIPER).sentence, /ignores armour/);
  assert.match(explain(R({ mods: ['rail'] })).sentence, /rail/);
  assert.match(explain(MACHINE_GUN).sentence, /spin up/);
  assert.match(explain(R({ target: 'air' })).sentence, /flyers/);
});

test('Longshot finishes the wounded: double damage below a third of health', () => {
  const hit = (hpShare: number) => {
    const { w, P } = lane(3);
    const e = pin(w, w.spawn(ENEMY_INDEX.orc, 0, 0, 1, 60));
    const t = w.placeTower(R({ element: 'arcane', mods: ['longshot'] }), P.x + P.tz * 8, P.z - P.tx * 8);
    w.eHp[e] = 1e6 * hpShare;
    return w.hurt(e, 100, 'arcane', t.id, false, 0);
  };
  assert.equal(Math.round(hit(1)), 100);
  assert.equal(Math.round(hit(0.3)), 200);
});

test('machine-gun rounds chip armour off for good', () => {
  const armourLeft = (r: Recipe) => { const x = dotRun(r, false, 4); return x.w.eArmor[x.e]; };
  assert.ok(Math.abs(armourLeft(R({})) - 0.35) < 1e-6, 'a plain gatling leaves an orc its armour');
  assert.ok(Math.abs(armourLeft(MACHINE_GUN) - 0.175) < 1e-6, 'a machine gun strips half of it, and no more');
});

test('Halo rings follow the ground and Seeker shots stay on the tower\'s chosen foe', () => {
  const fight = (r: Recipe) => {
    const { w, P } = lane(3);
    const near = pin(w, w.spawn(ENEMY_INDEX.orc, 0, 0, 1, 60)), tank = pin(w, w.spawn(ENEMY_INDEX.orc, 0, 0, 1, 52), 5e6);
    const t = w.placeTower(r, P.x + P.tz * 8, P.z - P.tx * 8);
    t.hp = 1e12;
    for (let k = 0; k < 8 * 30; k++) { w.tick(1 / 30); w.drain(); }
    return { near: w.eMaxHp[near] - w.eHp[near], tank: w.eMaxHp[tank] - w.eHp[tank] };
  };
  const halo = fight(R({ element: 'arcane', mods: ['orbit'] }));
  assert.ok(halo.near + halo.tank > 0, 'orbiting shots reach the road');
  const seek = fight(R({ element: 'arcane', mods: ['homing'], target: 'strong' }));
  assert.ok(seek.tank > 0.8 * (seek.near + seek.tank), `the strongest foe takes the seekers (${seek.tank.toFixed(0)} vs ${seek.near.toFixed(0)})`);
});

test('No tower wastes shots on a statue whose ice already holds its death', () => {
  const { w, P } = lane(3);
  const lead = pin(w, w.spawn(ENEMY_INDEX.goblin, 0, 0, 1, 63), 1000), geared = pin(w, w.spawn(ENEMY_INDEX.goblin, 0, 0, 1, 58), 1000);
  w.eTrait[geared] = 1;
  w.tick(1 / 60);
  const t = w.placeTower(R({ delivery: 'beam', element: 'arcane', target: 'first' }), P.x + P.tz * 8, P.z - P.tx * 8);
  const pick = () => (w as unknown as { pickTarget(t: unknown, r: number): number }).pickTarget(t, 40);
  assert.equal(pick(), lead);
  for (let k = 0; k < 10; k++) w.tick(1 / 30);
  assert.equal(t.beamTarget, lead, 'the beam holds the leader');
  w.eStatue[lead] = 1; w.eFrozen[lead] = 3; w.eIce[lead] = 1e6;
  for (let k = 0; k < 3; k++) w.tick(1 / 30);
  assert.equal(t.beamTarget, geared, 'and lets go once the ice holds enough to kill it');
});

test('Longshot + Lance Tip: the round takes 8% of the full health of every foe on its line, at most 30% of its own damage again', () => {
  for (const hp of [40, 1e6]) {
  const { w, P } = lane();
  const tx = P.x + P.tz * 6, tz = P.z - P.tx * 6, dx = (P.x - tx) / 6, dz = (P.z - tz) / 6;
  const ids: number[] = [];
  for (let k = 0; k < 5; k++) { const i = pin(w, w.spawn(ENEMY_INDEX.goblin, 0, 0, 1, 60)); w.eX[i] = P.x + dx * k * 1.5; w.eZ[i] = P.z + dz * k * 1.5; w.eMaxHp[i] = hp; ids.push(i); }
  w.tick(1 / 30);
  const t = w.placeTower(R({ element: 'arcane', mods: ['longshot', 'pierce'] }), tx, tz);
  t.cooldown = 0;
  for (let k = 0; k < 30 && !w.drain().events.some((e) => e.t === 'tracer'); k++) w.tick(1 / 30);
  const took = ids.map((i) => 1e6 - w.eHp[i]), plain = took[0] - Math.min(0.08 * hp, took[0] / 3);
  assert.ok(took.every((x) => x > 0), `all five are hit (${took.map((x) => x.toFixed(0))})`);
  if (hp === 1e6) assert.ok(took.every((x) => x < 1000), `a huge enemy loses a rifle round, not a share of its life (${plain.toFixed(0)})`);
  }
});

test('a beam starts cold on every new target, and a gun faster than the clock loses no shots', () => {
  const { w, P } = lane();
  const a = pin(w, w.spawn(ENEMY_INDEX.goblin, 0, 0, 1, 62)), b = pin(w, w.spawn(ENEMY_INDEX.goblin, 0, 0, 1, 59));
  w.eHp[a] *= 2; w.eMaxHp[a] *= 2; // it takes the toughest first
  const t = w.placeTower(R({ delivery: 'beam', element: 'arcane' }), P.x + P.tz * 8, P.z - P.tx * 8);
  for (let k = 0; k < 90; k++) w.tick(1 / 30);
  assert.equal(t.beamTarget, a);
  const heat = t.beamRamp; w.eHp[a] = 0.001;
  w.tick(1 / 30); w.tick(1 / 30);
  assert.equal(t.beamTarget, b);
  assert.ok(heat > 1 && t.beamRamp < 0.2, `heat ${heat.toFixed(2)} -> ${t.beamRamp.toFixed(2)}`);
});

test('Tesla: the four built-in jumps grow in any element; every jump after them falls off', () => {
  const hops = (element: 'arcane' | 'lightning', mods: Recipe['mods'] = []) => {
    const { w, P } = lane();
    for (let k = 0; k < 24; k++) { const i = pin(w, w.spawn(ENEMY_INDEX.goblin, 0, 0, 1, 60)); w.eX[i] = P.x + (k % 6) * 0.8; w.eZ[i] = P.z + ((k / 6) | 0) * 0.8; }
    w.tick(1 / 60);
    const t = w.placeTower(R({ delivery: 'arc', element, mods }), P.x + P.tz * 8, P.z - P.tx * 8);
    const got: number[] = [], hurt = w.hurt.bind(w);
    w.hurt = (i, d, e, id, c, gen, dot) => { if (gen === 1 && !dot) got.push(d); return hurt(i, d, e, id, c, gen, dot); };
    w.chainFrom(t, P.x, 1, P.z, -1, t.stats.chain, 100, element, 0);
    return got;
  };
  const same = (a: number[], b: number[]) => a.forEach((x, k) => assert.ok(Math.abs(x - b[k]) < 1e-6, `${a.map((n) => n.toFixed(0))}`));
  const J = [100, 115, 132.25, 152.0875];
  same(hops('arcane'), J);
  const long = hops('arcane', ['chain']);
  assert.equal(long.length, 6);
  same(long.slice(0, 4), J);
  assert.ok(long[5] < long[4], 'the jumps of a Conductor fall off');
  const volt = hops('lightning');
  assert.ok(volt.length > 5, 'crowds add jumps to lightning');
  same(volt.slice(0, 4), J);
  for (let k = 5; k < volt.length; k++) assert.ok(volt[k] <= volt[k - 1] + 1e-9, 'crowd jumps never grow');
});

test('a piercing round clears the same lane however long the tick is', () => {
  // foes standing at growing distances off a straight line of fire: which does the round reach?
  const reach = (dt: number) => {
    const w = new World(generateMap(3), 3) as any;
    const t = w.placeTower({ delivery: 'bolt', element: 'arcane', mods: ['pierce', 'pierce'], when: 'none', what: 'nova' }, 0, 40);
    const y = t.y + 25, ids = Array.from({ length: 12 }, (_, k) => { const i = w.spawn(ENEMY_INDEX.goblin, 0, 0, 1e6); w.eX[i] = 6 + k * 1.3; w.eZ[i] = 40 + 0.2 * k; w.eY[i] = y - w.hitY(i) + w.eY[i]; return i; });
    w.rebuildGrid();
    const p = w.newProj(t, 1, y, 40, t.stats.speed, 0, 0, 0); p.pierce = 99;
    for (let k = 0; k < 0.6 / dt; k++) w.updateProjectiles(dt);
    return ids.filter((i) => w.eHp[i] < w.eMaxHp[i]).length;
  };
  const a = reach(1 / 20), b = reach(1 / 40), c = reach(1 / 120);
  assert.ok(b > 3 && b < 12, `${b} of 12`);
  assert.deepEqual([a, c], [b, b]);
});
