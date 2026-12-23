// Element mechanics: one test per rule (docs/design/elements.md).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { heightAt, canBuild, generateMap, pathPoint } from '../src/sim/map';
import { ENEMY_INDEX, ENEMY_TYPES } from '../src/sim/enemies';
import { World } from '../src/sim/world';
import { Surface, SURF, SURF_N, VERB, CORPSE_UNIT } from '../src/sim/surface';
import { adaptResistances, equipWave, planWave, refreshLanes } from '../src/sim/waves';
import type { ElementId, Recipe } from '../src/sim/components';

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

// ---------------------------------------------------------------- the verbs
/** a lone foe standing on road 0 at arc length s, walking normally */
const foe = (w: Any, kind: keyof typeof ENEMY_INDEX, s = 30, hp = 1e3, trait = 0) => { const i = w.spawn(ENEMY_INDEX[kind], 0, 0, hp, s, trait); w.eX[i] = P0(w, s).x; w.eZ[i] = P0(w, s).z; w.eLane[i] = 0; w.rebuildGrid(); return i; };
const P0 = (w: Any, s: number) => pathPoint(w.map.paths[0], s, { x: 0, z: 0, tx: 0, tz: 0 });
const run = (w: Any, sec: number, each?: () => void) => { for (let t = 0; t < sec; t += 0.05) { w.tick(0.05); each?.(); } };
/** cells across the road at arc length s */
const across = (w: Any, s: number) => { const p = P0(w, s), out = new Set<number>(); for (let u = -5; u <= 5; u += 0.5) out.add(w.surface.cell(p.x - p.tz * u, p.z + p.tx * u)); return [...out]; };
const flat = 22; // a stretch of road 0 clear of the chasm

test('fire: a lone goblin stops at a fire line until its nerve goes, a crowd barely pauses, the undead and heavies never do', () => {
  const pause = (kind: Any, crowd: number) => {
    const w = mk() as Any; w.surface.fuel.fill(0);
    const ids = Array.from({ length: crowd }, () => foe(w, kind, flat));
    w.tick(0.05);
    let stalled = 0;
    run(w, 6, () => { for (const k of across(w, flat + 5)) w.surface.ignite(k, 0.001, 0); if (Math.hypot(w.eVx[ids[0]], w.eVz[ids[0]]) < 0.4) stalled += 0.05; });
    return stalled;
  };
  const alone = pause('goblin', 1), packed = pause('goblin', 24);
  assert.ok(alone > VERB.nerve * 0.6 && alone < VERB.nerve, `alone ${alone}`);
  assert.ok(packed < alone * 0.6, `packed ${packed}`);
  assert.ok(pause('skeleton', 1) < 0.2 && pause('ogre', 1) < 0.2);
});

test('fire: ground catching light under a foe sends it back up the road, and never faster toward the gate', () => {
  const w = mk() as Any, i = foe(w, 'goblin', 30);
  run(w, 0.5);
  const s0 = w.eS[i];
  w.surface.fuel.fill(1);
  w.surface.ignite(w.surface.cell(w.eX[i], w.eZ[i]), 0.001, 0);
  run(w, 0.7);
  assert.ok(w.eS[i] < s0, `${w.eS[i]} vs ${s0}`);
});

test('frost: a statue holds every blow at full value and lets them land when it thaws', () => {
  const w = mk() as Any, i = foe(w, 'goblin', 30);
  for (let h = 0; h < 5; h++) w.applyStatus(i, 'frost', 1);
  assert.equal(w.eStatue[i], 1);
  const hp = w.eHp[i];
  w.hurt(i, 100, 'arcane', 0, false, 1); w.hurt(i, 50, 'arcane', 0, false, 1);
  assert.equal(w.eHp[i], hp); assert.equal(w.eIce[i], 150);
  run(w, VERB.statueTime + 0.2);
  assert.equal(w.eStatue[i], 0);
  assert.ok(Math.abs(hp - w.eHp[i] - 150) < 1, `lost ${hp - w.eHp[i]}`);
});

test('frost: force shatters a statue and bursts what the ice held; statues are limited per cell and per road', () => {
  const w = mk() as Any, i = foe(w, 'goblin', 30), j = foe(w, 'orc', 31);
  for (let h = 0; h < 5; h++) w.applyStatus(i, 'frost', 1);
  w.hurt(i, 500, 'arcane', 0, false, 1);
  const hp = w.eHp[j];
  w.knock(i, 1, 0, 1);
  assert.equal(w.eAlive[i], 0);
  assert.ok(hp - w.eHp[j] >= 500, `neighbour lost ${hp - w.eHp[j]}`);
  const w2 = mk() as Any, ids: number[] = [];
  for (let n = 0; n < 60; n++) ids.push(foe(w2, 'goblin', 10 + n));
  w2.tick(0.05);
  for (const q of ids) for (let h = 0; h < 5; h++) w2.applyStatus(q, 'frost', 1);
  const n = ids.filter((q) => w2.eStatue[q]).length;
  assert.equal(n, VERB.statuesPerLane);
  assert.equal(new Set(ids.filter((q) => w2.eStatue[q]).map((q) => w2.surface.cell(w2.eX[q], w2.eZ[q]))).size, n, 'one per cell');
});

test('frost: ice keeps momentum (knockback slides further) and forces burrowers up', () => {
  const slide = (ice: boolean) => {
    const w = mk() as Any, i = foe(w, 'orc', 30); // too heavy to be lifted by this shove
    if (ice) for (const k of w.surface.kind.keys()) w.surface.glaze(k, 0);
    const p = P0(w, 30); w.tick(0.05); const x = w.eX[i], z = w.eZ[i];
    w.eVx[i] = -p.tz * 8; w.eVz[i] = p.tx * 8;
    let far = 0; run(w, 1.5, () => { far = Math.max(far, Math.abs((w.eX[i] - x) * -p.tz + (w.eZ[i] - z) * p.tx)); });
    return far;
  };
  const dry = slide(false), icy = slide(true);
  assert.ok(icy > dry * 2, `ice ${icy} dry ${dry}`);
  const w = mk() as Any, b = foe(w, 'burrower', 30); w.eBuried[b] = 1; w.eTimer[b] = 9;
  w.surface.glaze(w.surface.cell(w.eX[b], w.eZ[b]), 0); w.tick(0.05); w.tick(0.05);
  assert.equal(w.eBuried[b], 0);
});

const coil: Recipe = { delivery: 'arc', element: 'lightning', mods: [], when: 'none', what: 'nova' };
test('lightning: crowds lengthen the chain, wet foes carry it further, an insulated foe ends it', () => {
  const hops = (setup: (w: Any) => number[]) => { const w = mk() as Any, t = w.placeTower(coil, -80, -80), ids = setup(w); w.countCrowd(0); w.events.length = 0; w.chainFrom(t, w.eX[ids[0]], 1, w.eZ[ids[0]], ids[0], 2, 1, 'lightning', 0); return w.events.filter((e: Any) => e.t === 'arc').length; };
  assert.equal(hops((w) => [0, 4, 8, 12, 16].map((d) => foe(w, 'orc', 20 + d))), 2);
  assert.equal(hops((w) => Array.from({ length: 20 }, () => foe(w, 'orc', 20))), 2 + VERB.maxCrowdJumps);
  assert.equal(hops((w) => [0, 8].map((d) => foe(w, 'orc', 20 + d))), 0);
  assert.equal(hops((w) => [0, 8].map((d) => { const i = foe(w, 'orc', 20 + d); w.eWet[i] = 9; return i; })), 1);
  assert.equal(hops((w) => Array.from({ length: 20 }, (_, n) => foe(w, 'orc', 20, 1e3, n === 0 ? 3 : 0))), 0);
});

test('lightning: a chain passing a tower banks 0.8 s of double-speed fire in it, once a second', () => {
  const w = mk() as Any, i = foe(w, 'orc', 30), x = w.eX[i], z = w.eZ[i];
  const src = w.placeTower(coil, -80, -80), gun = w.placeTower({ ...coil, delivery: 'meteor', element: 'fire' }, x + 5, z);
  w.chainFrom(src, x, 1, z, i, 1, 1, 'lightning', 0);
  assert.equal(gun.bank, VERB.joltBank);
  gun.bank = 0; w.chainFrom(src, x, 1, z, i, 1, 1, 'lightning', 0);
  assert.equal(gun.bank, 0, 'cooldown');
  gun.bank = VERB.joltBank; gun.cooldown = 3; w.updateTowers(0.1);
  assert.ok(Math.abs(gun.cooldown - 2.8) < 1e-6);
});

test('venom: passes between living foes through the ground, grows with the host, never fades in light foes, spares heavies, and only a fifth of it hurts the undead', () => {
  const w = mk() as Any, a = foe(w, 'goblin', 30, 1e5), b = foe(w, 'goblin', 30, 1e5), s = foe(w, 'skeleton', 30, 1e5), o = foe(w, 'ogre', 80, 1e5);
  w.applyStatus(a, 'poison', 100); w.applyStatus(o, 'poison', 100);
  const dose = w.eDose[a];
  run(w, 0.3);
  assert.ok(w.eDose[b] > 0 && Math.abs(w.eDose[b] - dose * VERB.shed) < 1e-3, 'neighbour catches a share');
  assert.ok(w.ePoison[s] > 0, 'the undead catch it too');
  const hp = w.eHp[s]; w.hurt(s, 100, 'poison', 0, false, 1, true); assert.ok(Math.abs(hp - w.eHp[s] - 20) < 0.01, 'and feel a fifth of it');
  run(w, 6);
  assert.equal(w.ePoison[o], 0, 'an ogre shakes it off');
  run(w, 12);
  assert.ok(Math.abs(w.ePoison[a] - dose * VERB.incubateMax) < 0.1, `grew to ${w.ePoison[a] / dose}`);
});

test('gravity: shoves foes back up the road, grounds flyers, and cannot hold a goblin forever', () => {
  const w = mk() as Any, i = foe(w, 'orc', 30);
  run(w, 0.5); const s0 = w.eS[i];
  w.applyStatus(i, 'gravity', 1); run(w, 0.25);
  assert.ok(w.eS[i] < s0);
  const f = w.spawn(ENEMY_INDEX.imp, 0, 0, 1e3, 5); w.rebuildGrid();
  assert.ok(w.aloft(f)); w.applyStatus(f, 'gravity', 1); assert.ok(!w.aloft(f));
  run(w, VERB.groundTime + 0.1); assert.ok(w.eAir[f] || w.aloft(f));
  const w2 = mk() as Any, g = foe(w2, 'orc', flat); let best = 0;
  run(w2, 45, () => { if (w2.eAlive[g]) { w2.applyStatus(g, 'gravity', 0.6); best = Math.max(best, w2.eS[g]); } });
  assert.ok(best > flat + 12, `held at ${best}`);
});

test('arcane: the 5th hit sends a foe back 4 s, wounds and all, once', () => {
  const w = mk() as Any, i = foe(w, 'orc', flat);
  run(w, 6);
  const s0 = w.eS[i], back = w.eSpeed[i] * VERB.rewindSec;
  w.hurt(i, 500, 'arcane', 0, false, 1); const hp = w.eHp[i];
  for (let h = 0; h < 5; h++) w.applyStatus(i, 'arcane', 1);
  assert.ok(s0 - w.eS[i] > back * 0.8 && s0 - w.eS[i] < back * 1.5, `went back ${s0 - w.eS[i]} of ${back}`);
  assert.equal(w.eHp[i], hp);
  const s1 = w.eS[i]; for (let h = 0; h < 10; h++) w.applyStatus(i, 'arcane', 1);
  assert.equal(w.eS[i], s1);
});

test('gold: coins land toward the tower, lure each living foe once, and a looter that leaks robs the vault', () => {
  const w = mk() as Any, i = foe(w, 'orc', 30), g0 = w.gold;
  const sk = foe(w, 'skeleton', 30);
  const p = P0(w, 30);
  w.dropCoins(p.x, heightAt(w.map, p.x, p.z), p.z, 40, { x: p.x - p.tz * 10, z: p.z + p.tx * 10 });
  assert.ok(Math.abs(Math.hypot(w.piles[0].x - p.x, w.piles[0].z - p.z) - VERB.pileThrow) < 0.01);
  run(w, 0.3); assert.equal(w.eLure[i], 0); assert.equal(w.eLure[sk], -1);
  run(w, 4); assert.ok(w.eCarry[i] > 0, 'looted'); assert.equal(w.eLured[i], 1);
  run(w, 2); assert.ok(w.gold > g0, 'the rest is banked');
  const v = w.gold, c = w.eCarry[i]; w.leak(i);
  assert.ok(Math.abs(v - w.gold - c) < 1e-6);
});

test('adaptation: an element that touches most of the horde brings its counter-units down the road where it worked', () => {
  const w = mk() as Any; w.waveBodies = 100; w.roadTouched[1 * 8 + 2] = 60; w.waveDamage.fire = 100; w.waveDamage.arcane = 200; w.waveNo = 9;
  assert.equal(adaptResistances(w), 'arcane');
  w.waveBodies = 100; w.roadTouched[1 * 8 + 2] = 60;
  assert.equal(adaptResistances(w), 'frost'); assert.equal(w.equipRoad[1], 2);
  const plan = planWave(10, 3, 0, 3, false, undefined, true), before = plan.groups.reduce((s, g) => s + g.count, 0);
  equipWave(plan, 'frost', 0.5, 2);
  assert.equal(plan.groups.reduce((s, g) => s + g.count, 0), before);
  const eq = plan.groups.filter((g) => g.equip);
  assert.ok(eq.length > 0 && eq.every((g) => g.equip === 2 && g.path % 3 === 2));
  equipWave(plan, 'fire', 0.5, 2); refreshLanes(plan);
  assert.deepEqual(plan.lanes.map((l) => l.equipped?.element), ['fire', undefined, 'frost']);
});

test('gravity: a thrown body lands on the horde and hurts it by a share of its own max health', () => {
  const w = mk() as Any, big = foe(w, 'orc', 30, 1e3), g = foe(w, 'goblin', 30, 1e5);
  w.eAir[big] = 1; w.eY[big] += 3; w.eVy[big] = -8; w.eTouch[big] = 8; w.eX[g] = w.eX[big]; w.eZ[g] = w.eZ[big]; w.rebuildGrid();
  const hp = w.eHp[g]; run(w, 0.5);
  assert.ok(Math.abs(hp - w.eHp[g] - w.eMaxHp[big] * VERB.crush) < 5, `lost ${hp - w.eHp[g]}`);
});

test('the abyss: a foe that lands anywhere on the chasm floor dies (high spots used to strand it there)', () => {
  const w = mk() as Any, s: Surface = w.surface;
  let tried = 0;
  for (let k = 0; k < s.pit.length && tried < 60; k += 7) if (s.pit[k]) {
    const i = w.spawn(ENEMY_INDEX.orc, 0, 0, 1e6, 30); tried++;
    w.eX[i] = -99 + (k % SURF_N) * 2; w.eZ[i] = -99 + ((k / SURF_N) | 0) * 2; w.eY[i] = -5; w.eAir[i] = 1;
  }
  run(w, 6);
  assert.equal(w.aliveCount, 0);
});

test('fire: foes that die in the flames make them hotter, up to a limit; a new blaze starts cold', () => {
  const s = mk().surface, k = roadCell(s, mk());
  s.ignite(k, 10, 1); assert.equal(s.heat(k), 10);
  s.bury(k, 1); s.bury(k, 1); assert.ok(Math.abs(s.heat(k) - 10 * (1 + 2 * VERB.feed)) < 1e-6);
  for (let n = 0; n < 50; n++) s.bury(k, 1);
  assert.ok(Math.abs(s.heat(k) - 10 * (1 + VERB.feedMax * VERB.feed)) < 1e-6);
  for (let t = 0; t < 200; t++) s.update(0.05, () => 0.99);
  s.ignite(k, 10, 1); assert.equal(s.heat(k), 10);
});

test('no element can hold a light foe in place: hit ten times a second for a minute, it still reaches the gate end', () => {
  for (const el of ['fire', 'frost', 'lightning', 'gravity', 'poison', 'arcane', 'gold'] as ElementId[]) {
    const w = mk() as Any, i = foe(w, 'orc', flat, 1e6); // clear of the chasm: falling is a kill, not a hold
    let stall = 0, worst = 0, high = 0;
    run(w, 40, () => {
      if (!w.eAlive[i]) return;
      w.eMaxHp[i] = w.eHp[i] = 1e8;
      w.near(w.eX[i], w.eZ[i], 0.1);
      w.explode(w.eX[i], w.eY[i] + 0.5, w.eZ[i], 2, 0.01, el, 0, 1, 1, false);
      high = Math.max(high, w.eY[i] - w.groundH(w.eX[i], w.eZ[i]));
      if (w.eFury[i] > 0) stall = 0; else stall += 0.05;
      worst = Math.max(worst, stall);
    });
    if (['frost', 'lightning', 'gravity'].includes(el)) assert.ok(worst < 21, `${el}: never Furious for ${worst}s`);
    assert.ok(high < 12, `${el}: thrown ${high} m up`);
  }
});

test('gold: the first hit shakes a purse loose as bait, paid out of the foe\'s own bounty; stooping looters are exposed', () => {
  const pay = (hit: boolean) => {
    const w = mk() as Any, p = P0(w, flat); w.waveGoldMul = 10;
    w.placeTower({ delivery: 'bolt', element: 'gold', mods: [], when: 'none', what: 'nova' }, p.x - p.tz * 12, p.z + p.tx * 12).disabled = 1e9;
    const i = foe(w, 'orc', flat), g = w.gold;
    if (hit) { w.applyStatus(i, 'gold', 1); w.applyStatus(i, 'gold', 1); w.eGoldMul[i] = 1; assert.equal(w.piles.length, 1); }
    w.hurt(i, 1e9, 'arcane', 0, false, 1); run(w, VERB.pileLife + 1);
    return w.gold - g;
  };
  assert.ok(Math.abs(pay(true) - pay(false)) < 1e-6, 'bait is not extra income');
  const w = mk() as Any, i = foe(w, 'orc', flat), p = P0(w, flat);
  w.dropCoins(p.x, heightAt(w.map, p.x, p.z), p.z, 40); let exposed = 0; run(w, 4, () => { if (w.eVuln[i] > 0) exposed += 0.05; });
  assert.ok(exposed > VERB.lootTime * 0.8 && exposed < VERB.lootTime + 0.5, `${exposed}`);
});

test('gravity: a body thrown at something too heavy to move hits it three times as hard', () => {
  const lost = (kind: 'orc' | 'ogre') => {
    const w = mk() as Any, big = foe(w, 'orc', flat, 1e3), g = foe(w, kind, flat, 1e6);
    w.eAir[big] = 1; w.eY[big] += 3; w.eVy[big] = -8; w.eTouch[big] = 8; w.eX[g] = w.eX[big]; w.eZ[g] = w.eZ[big]; w.rebuildGrid();
    const hp = w.eHp[g]; run(w, 0.5); return hp - w.eHp[g];
  };
  const res = 1 - (ENEMY_TYPES[ENEMY_INDEX.ogre].resist.gravity ?? 0);
  assert.ok(Math.abs(lost('ogre') / lost('orc') - VERB.crushHeavy * res) < 0.1);
});

test('every weapon lays its second element too', () => {
  for (const d of ['bolt', 'cannon', 'beam', 'arc', 'nova', 'mine', 'summon', 'meteor', 'harpoon'] as const) {
    const map = generateMap(3), w = new World(map, 3), p = { x: 0, z: 0, tx: 0, tz: 0 }; pathPoint(map.paths[0], 90, p);
    const t = w.placeTower({ delivery: d, element: 'fire', element2: 'poison', mods: [], when: 'none', what: 'nova' }, p.x - p.tz * 6, p.z + p.tx * 6)!;
    const i = w.spawn(ENEMY_INDEX.juggernaut, 0, 0, 1, 90); w.eHp[i] = w.eMaxHp[i] = 1e7; w.eSpeed[i] = 0;
    let sick = false; for (let k = 0; k < 20 * 30 && !sick; k++) { w.tick(1 / 30); w.drain(); t.hp = t.maxHp; sick = w.ePoisonT[i] > 0; }
    assert.ok(sick, `${d}: burns but never poisons`);
  }
});

test('pools of static in a dense crowd: hundreds stand in them, but not hundreds of chains fly, and the harm is the same', () => {
  const map = generateMap(3, 'barrows', 0), w = new World(map, 3), P = { x: 0, z: 0, tx: 0, tz: 0 }; let t = null as ReturnType<World['placeTower']> | null;
  for (let k = 0; k < 4000 && !t; k++) { const x = ((k * 37) % 120) - 60, z = ((k * 53) % 120) - 60; if (canBuild(map, x, z)) t = w.placeTower({ delivery: 'cannon', element: 'lightning', mods: ['lingering'], when: 'none', what: 'nova' }, x, z); }
  t!.disabled = 1e9; pathPoint(map.paths[0], 80, P);
  for (let k = 0; k < 400; k++) { const i = w.spawn(0, 0, 0, 1e6, 80); w.eX[i] = P.x + ((k * 7) % 20) * 0.2 - 2; w.eZ[i] = P.z + ((k * 13) % 20) * 0.2 - 2; w.eStun[i] = 9; }
  const add = (w as unknown as { addField(...a: unknown[]): unknown }).addField.bind(w); for (let k = 0; k < 10; k++) add('static', 'lightning', P.x, heightAt(map, P.x, P.z), P.z, 4, 1, t!.id);
  let arcs = 0, most = 0; for (let k = 0; k < 40; k++) { w.tick(1 / 40); const n = w.events.filter((e) => e.t === 'arc').length; arcs += n; most = Math.max(most, n); w.events.length = 0; }
  assert.ok(arcs > 0, 'it sparks'); assert.ok(most <= 10 * 4 * 9, `${most} arcs in one step`);
  assert.ok(Math.abs(t!.damageDealt / 11439 - 1) < 0.1, `${t!.damageDealt.toFixed(0)} damage; a chain for each enemy did 11439`);
});
