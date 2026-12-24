// The bottom bar's powers, driven through the code the keys, the bar and the clicks use (src/game/hand.ts): only one thing
// in hand, no gold or mana lost on a refused click, and the preview (src/game/powers.ts) tells what the sim then does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// the bar's own code imports its stylesheet
registerHooks({ load: (url, ctx, next) => (url.endsWith('.css') ? { format: 'module', source: '', shortCircuit: true } : next(url, ctx)) });

const store: Record<string, string> = {};
(globalThis as any).localStorage ??= { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } }; // eslint-disable-line @typescript-eslint/no-explicit-any

const { Game } = await import('../src/game/game');
const { POWERS, POWER, aimAt, powerState, smelterPlan, spellReach } = await import('../src/game/powers');
const { handKey, holding, spotWhy, clickSlack, takePower, takeTower, takeRoute, stepBack, tidy, useAt, useOn } = await import('../src/game/hand');
const { ENEMY_INDEX, ENEMY_TYPES } = await import('../src/sim/enemies');
const { ABILITIES } = await import('../src/game/run');
const { pathPoint, FORTRESS } = await import('../src/sim/map');
const { handLine, handTag, powerVals, aimLabel } = await import('../src/ui/powerbar');
type Hand = import('../src/game/hand').Hand;
type PowerId = import('../src/game/powers').PowerId;

const hand = (): Hand => ({ placing: null, selected: null, arming: null, grafting: null, routing: null });
const held = (h: Hand) => [h.placing, h.arming, h.grafting, h.routing].filter((v) => v !== null).length;
function make(gold = 5000, seed = 3) { const g = new Game(); g.newRun(seed); g.world.gold = gold; g.run.mana = 300; return g; }
function fight(g: InstanceType<typeof Game>) { g.startWave(); g.world.spawnQueue.length = 1; g.world.spawnQueue[0] = { ...g.world.spawnQueue[0], t: 1e9 } as never; return g; }
/** the first spot on a grid where `ok` holds */
function spot(g: InstanceType<typeof Game>, ok: (x: number, z: number) => boolean): [number, number] {
  for (let z = -70; z < 70; z += 1.5) for (let x = -70; x < 70; x += 1.5) if (ok(x, z)) return [x, z];
  throw new Error('no such spot');
}
const good = (g: InstanceType<typeof Game>, id: PowerId) => spot(g, (x, z) => aimAt(g, id, x, z).ok);
const bad = (g: InstanceType<typeof Game>, id: PowerId) => spot(g, (x, z) => !aimAt(g, id, x, z).ok);
const purse = (g: InstanceType<typeof Game>) => [g.world.gold, Math.round(g.run.mana)];

const { SPECS } = await import('../src/sim/specs');
test('one thing in hand, whatever is pressed after whatever', () => {
  const g = fight(make());
  const t = g.placeTower(g.run.blueprints[0], ...spot(g, (x, z) => g.canPlace(x, z)))!;
  const press: ((h: Hand) => unknown)[] = [...'123456kbmgzxcv'].map((k) => (h: Hand) => handKey(g, h, k));
  press.push((h) => { h.selected = t.id; takeRoute(g, h); }, (h) => { h.selected = t.id; takePower(g, h, 'absorb'); });
  for (const a of press) for (const b of press) { const h = hand(); a(h); b(h); assert.ok(held(h) <= 1, JSON.stringify(h)); }
});

test('the same key puts it down again; the keys G, R and H are free', () => {
  const g = fight(make());
  for (const p of POWERS.filter((q) => q.id !== 'absorb')) {
    const h = hand();
    assert.equal(handKey(g, h, p.key.toLowerCase())!.did, 'took'); assert.equal(h.arming, p.id);
    assert.equal(handKey(g, h, p.key.toLowerCase())!.did, 'dropped'); assert.equal(holding(h), false);
  }
  const h = hand(); handKey(g, h, 'k');
  for (const k of ['g', 'r', 'h']) assert.equal(handKey(g, h, k), null, k);
  assert.equal(h.arming, 'smelter');
});

test('what cannot be paid cannot be picked, and says what is missing', () => {
  const g = fight(make(20)); g.run.mana = 10;
  for (const p of POWERS.filter((q) => q.id !== 'absorb')) {
    const h = hand(), o = takePower(g, h, p.id);
    assert.equal(o.did, 'refused', p.id); assert.match(o.why!, /^\d+ more (gold|mana) needed$/); assert.equal(holding(h), false);
    assert.equal(powerState(g, p.id).kind, 'poor');
  }
  assert.equal(takePower(g, hand(), 'smelter').why, '160 more gold needed');
  assert.equal(takeTower(g, hand(), 0).did, 'refused');
});

test('limits, hardships and the time between waves each give their reason', () => {
  const g = make(1e6), h = hand();
  assert.equal(takePower(g, h, 'zero').why, 'Only during a wave');
  while (g.world.smelters.length < 4) assert.ok(g.placeSmelter(...good(g, 'smelter')));
  while (g.world.posts.length < 4) assert.ok(g.placePost(...good(g, 'post')));
  while (g.world.barricades.length < 6) { const a = aimAt(g, 'barricade', ...good(g, 'barricade')); assert.ok(g.placeBarricade(a.x, a.z)); }
  for (const id of ['smelter', 'post', 'barricade'] as const) { assert.match(takePower(g, h, id).why!, /^All \d/); assert.equal(powerState(g, id).foot, 'max'); }
  const p = make(); p.run.hard = ['cold'];
  assert.match(takePower(p, h, 'smelter').why!, /Cold Furnace/);
  assert.equal(holding(h), false);
});

test('a click where it does not work costs nothing and keeps it in hand', () => {
  const g = fight(make());
  for (const id of ['smelter', 'barricade', 'post'] as const) {
    const h = hand(); takePower(g, h, id);
    const before = purse(g), o = useAt(g, h, ...bad(g, id), false)!;
    assert.equal(o.did, 'refused'); assert.ok(o.why); assert.deepEqual(purse(g), before); assert.equal(h.arming, id);
  }
  const h = hand(); takeTower(g, h, 0);
  const before = purse(g);
  assert.equal(useAt(g, h, ...spot(g, (x, z) => !g.canPlace(x, z)), false)!.did, 'refused'); assert.deepEqual(purse(g), before); assert.equal(h.placing, 0);
});

test('a click that works does it once; Shift keeps it in hand while it can be paid', () => {
  const g = fight(make());
  g.on(() => assert.equal(tidy(g, h, false), null, 'no complaint while it is being paid'));
  const h = hand();
  for (const id of ['smelter', 'barricade', 'post'] as const) {
    takePower(g, h, id);
    const cost = powerState(g, id).price, gold = g.world.gold;
    assert.equal(useAt(g, h, ...good(g, id), true)!.did, 'built'); assert.equal(g.world.gold, gold - cost); assert.equal(h.arming, id);
    assert.equal(useAt(g, h, ...good(g, id), false)!.did, 'built'); assert.equal(holding(h), false);
  }
  g.world.gold = powerState(g, 'smelter').price;
  takePower(g, h, 'smelter'); useAt(g, h, ...good(g, 'smelter'), true); assert.equal(holding(h), false, 'nothing left to pay with');
  takePower(g, h, 'tempest'); const mana = g.run.mana; assert.equal(useAt(g, h, 0, 0, true)!.did, 'cast'); assert.equal(g.run.mana, mana - 80); assert.equal(holding(h), false);
});

test('the world moving on empties the hand, with a reason when the player was aiming', () => {
  const g = fight(make());
  const take = (id: PowerId) => { const h = hand(); takePower(g, h, id); return h; };
  let h = take('zero'); tidy(g, h, false); g.run.phase = 'build'; assert.equal(tidy(g, h, false)!.why, 'The wave is over'); assert.equal(holding(h), false);
  h = take('smelter'); tidy(g, h, false); g.startWave(); assert.equal(tidy(g, h, false), null); assert.equal(holding(h), false, 'a wave begins: the hand is free to look at foes and towers'); h = take('smelter'); assert.equal(tidy(g, h, false), null); assert.equal(h.arming, 'smelter', 'taken during the wave it stays');
  g.world.gold = 0; assert.match(tidy(g, h, false)!.why!, /more gold needed/); assert.equal(holding(h), false);
  h = take('smelter'); assert.equal(tidy(g, h, true), null); assert.equal(holding(h), false, 'the Forge or a menu covers the field');
  h = take('smelter'); g.run.phase = 'draft'; tidy(g, h, false); assert.equal(holding(h), false);
  g.run.phase = 'defeat'; h = hand(); h.arming = 'smelter'; tidy(g, h, false); assert.equal(holding(h), false);
});

test('what is in hand is named at the cursor, over the field with what to do, and one tower is placed a time', () => {
  const g = make(), h = hand(), name = () => 'Ember Bolt';
  assert.equal(handTag(g, h, name, true), '');
  for (const p of POWERS.filter((q) => q.id !== 'absorb')) {
    const full = handTag(fight(g), { ...hand(), arming: p.id }, name, true);
    assert.ok(full.includes(p.name) && full.includes('gi-') && full.toLowerCase().includes(`${p.does}, right-click to cancel`), p.id);
    assert.ok(!handTag(g, { ...hand(), arming: p.id }, name, false).includes('right-click'), 'over the interface only what it is');
  }
  g.world.gold = 5000; takeTower(g, h, 0);
  assert.match(handTag(g, h, name, true), /Ember Bolt.*Click open ground, right-click to cancel/);
  assert.equal(useAt(g, h, ...spot(g, (x, z) => g.canPlace(x, z)), true)!.did, 'built'); assert.equal(h.placing, 0, 'Shift keeps it');
  assert.equal(useAt(g, h, ...spot(g, (x, z) => g.canPlace(x, z)), false)!.did, 'built'); assert.equal(holding(h), false);
});

test('why it cannot stand there is two or three words', () => {
  const g = make(), seen = new Set<string>();
  g.world.placeBarricade(...good(g, 'barricade'));
  for (let x = -100; x <= 100; x += 4) for (let z = -100; z <= 100; z += 4) for (const id of ['smelter', 'barricade', 'post'] as const) { const a = aimAt(g, id, x, z); if (!a.ok) seen.add(a.why); }
  assert.ok(seen.size > 4); for (const why of seen) assert.ok(why.split(' ').length <= 3, why);
});

/** foes standing on a grid around (x, z) */
function crowd(g: InstanceType<typeof Game>, x: number, z: number, half: number, step: number) {
  const w = g.world, orc = ENEMY_INDEX.orc, out: number[] = [];
  for (let dx = -half; dx <= half; dx += step) for (let dz = -half; dz <= half; dz += step) {
    const i = w.spawn(orc, 0, 0);
    w.eX[i] = x + dx; w.eZ[i] = z + dz; w.eHp[i] = w.eMaxHp[i] = 1e7; w.eShield[i] = 0; w.eStun[i] = 1e6; out.push(i);
  }
  (w as unknown as { rebuildGrid(): void }).rebuildGrid();
  return out;
}
const HERE = { x: FORTRESS.x, z: FORTRESS.z + FORTRESS.r + 6 };
test('spells strike exactly the foes inside the ring', () => {
  for (const id of ['tempest', 'zero', 'singularity'] as const) {
    const g = fight(make()), w = g.world, x = HERE.x, z = HERE.z, all = crowd(g, x, z, 24, 4.1);
    const a = aimAt(g, id, x, z), hp = all.map((i) => w.eHp[i]);
    const inside = all.filter((i) => Math.hypot(w.eX[i] - a.x, w.eZ[i] - a.z) <= a.radius + ENEMY_TYPES[w.eType[i]].radius);
    assert.ok(inside.length > 10 && inside.length < all.length, `${id}: ${inside.length}`);
    const h = hand();
    takePower(g, h, id);
    assert.equal(useAt(g, h, x, z, false)!.did, 'cast');
    if (id === 'singularity') (w as unknown as { updateFields(dt: number): void }).updateFields(1 / 30);
    assert.deepEqual(all.filter((i, k) => w.eHp[i] < hp[k]), inside, id);
    assert.equal(a.foes, inside.length, id);
  }
});
test('every meteor of a storm lands and blasts inside the ring', () => {
  const g = fight(make()), h = hand(); takePower(g, h, 'meteorstorm');
  const a = aimAt(g, 'meteorstorm', 5, 5); useAt(g, h, 5, 5, false);
  const falls = (g.world as unknown as { pending: { x: number; z: number; radius: number }[] }).pending;
  assert.equal(falls.length, 12);
  for (const m of falls) assert.ok(Math.hypot(m.x - 5, m.z - 5) + m.radius <= a.radius + 1e-6);
  g.world.relics.eventHorizon = true;
  assert.equal(spellReach(g, g.abilities[1]), 14 * 1.5 * 1.3);
});

test('previews of what is built agree with the rules everywhere on the map', () => {
  for (const seed of [3, 8, 21]) {
    const g = make(1e6, seed), w = g.world;
    g.placeTower(g.run.blueprints[0], ...spot(g, (x, z) => g.canPlace(x, z))); g.placeSmelter(...good(g, 'smelter')); g.placePost(...good(g, 'post'));
    { const a = aimAt(g, 'barricade', ...good(g, 'barricade')); g.placeBarricade(a.x, a.z); }
    let walls = 0;
    for (let z = -90; z <= 90; z += 4.7) for (let x = -90; x <= 90; x += 4.7) {
      const s = aimAt(g, 'smelter', x, z), p = aimAt(g, 'post', x, z), b = aimAt(g, 'barricade', x, z);
      assert.equal(s.ok, g.canPlace(x, z)); assert.equal(p.ok, w.canPost(x, z)); assert.equal(b.ok, w.canBarricade(b.x, b.z));
      if (w.canBarricade(x, z)) assert.ok(b.ok, 'the snap never refuses a spot the rules allow');
      for (const a of [s, p, b]) assert.equal(a.ok, a.why === '');
      if (b.ok) { walls++; assert.equal(b.yaw, w.roadYaw(b.x, b.z)); }
    }
    assert.ok(walls > 5);
  }
});
test('a palisade stands where its ghost stood', () => {
  const g = make(), h = hand(), at = good(g, 'barricade'), a = aimAt(g, 'barricade', ...at); takePower(g, h, 'barricade'); useAt(g, h, ...at, false);
  const b = g.world.barricades[0]; assert.deepEqual([b.x, b.z, b.yaw], [a.x, a.z, a.yaw]);
  const p = { x: 0, z: 0, tx: 0, tz: 0 }; pathPoint(g.map.paths[a.road], 0, p);
  assert.ok(g.map.paths.some((q) => { for (let s = 0; s < q.length; s++) { pathPoint(q, s, p); if (Math.hypot(p.x - b.x, p.z - b.z) < 0.01) return true; } return false; }), 'on the middle of the road');
});
test('a smelter pays what its label promised, wave by wave', () => {
  const g = make(), plan = smelterPlan(g), cost = g.smelterCost();
  g.placeSmelter(...good(g, 'smelter'));
  const m = g.world.smelters[0];
  for (let n = 1; n <= plan.even; n++) {
    const before = m.paid;
    g.run.phase = 'build'; const next = smelterPlan(g).next;
    g.startWave(); (g as unknown as { finishWave(s: boolean): void }).finishWave(true);
    assert.equal(m.paid - before, next);
    assert.equal(m.paid >= cost, n === plan.even, `wave ${n}: ${m.paid} of ${cost}`);
  }
  g.run.wave = 19; g.run.phase = 'build'; assert.equal(smelterPlan(g).even, 0, 'too late to pay for itself');
});

test('the bar tells the states apart by more than colour', () => {
  const g = fight(make(100)); g.run.mana = 85;
  const h = hand(); takePower(g, h, 'barricade'); g.casts.tempest = { end: g.world.time + 3, time: 4 };
  const v: Record<string, string> = {}; powerVals(g, h, v);
  assert.match(v['barricade|class'], / aim/); assert.match(v['smelter|class'], /is-poor.* poor/); assert.equal(v['smelter-ft'], '180');
  assert.match(v['tempest|class'], /running/); assert.doesNotMatch(v['tempest|class'], / aim/); assert.equal(v['tempest-ft'], '3s');
  assert.match(v['meteorstorm|class'], /poor/); assert.match(v['tempest|class'], /is-ready/);
  assert.equal(Object.keys(v).filter((k) => k.endsWith('|class') && / aim/.test(v[k])).length, 1);
  const name = () => 'Fire Cannon';
  assert.equal(handLine(null, name), '', 'what is in hand is said once, at the cursor');
  assert.match(handLine(takePower(g, h, 'smelter'), name), /✕ <b>Smelter:<\/b> 80 more gold needed/);
  for (const p of POWERS) if (p.id !== 'absorb') assert.ok(aimLabel(g, aimAt(g, p.id, 0, 0)).length > 10 && POWER[p.id].does);
});

const { towerMarkers, nextSpec, MEANING } = await import('../src/game/markers');
test('marks: the strongest meaning, one a tower, the quiet one only between waves or under the cursor', () => {
  const g = make(1e6), ids: number[] = [];
  for (let k = 0; k < 4; k++) ids.push(g.placeTower(g.run.blueprints[0], ...spot(g, (x, z) => g.canPlace(x, z)))!.id);
  const t = (k: number) => g.world.towerById(ids[k])!;
  t(0).level = 3; t(1).level = 3; t(2).level = 10; t(2).specs = [0, 1, 2].map((tier) => SPECS.find((q) => q.tier === tier)!.id);
  const v = { fits: new Set([ids[1]]), hover: null as number | null, busy: false }, seen = () => towerMarkers(g, v).map((m) => m.meaning);
  assert.deepEqual(seen(), ['spec', 'fit', 'level'], 'the finished tower has none');
  g.run.phase = 'wave'; assert.deepEqual(seen(), ['spec', 'fit']);
  v.hover = ids[3]; assert.deepEqual(seen(), ['spec', 'fit', 'level']);
  g.world.gold = 0; assert.deepEqual(seen(), ['spec', 'fit']);
  assert.equal(nextSpec(g, null), ids[0]); assert.equal(nextSpec(g, ids[0]), ids[1]); assert.equal(nextSpec(g, ids[1]), ids[0]);
  for (const id of ids) { g.world.towerById(id)!.level = 3; g.world.towerById(id)!.specs = []; } g.world.gold = 0;
  assert.deepEqual(towerMarkers(g, { ...v, fits: null, away: (q) => -q.id }).map((m) => m.id), ids.slice(1), 'only the three nearest the middle of the screen');
  assert.equal(new Set(Object.values(MEANING).map((m) => m.shape)).size, 5);
  assert.deepEqual(towerMarkers(g, { ...v, absorb: { keep: ids[0], eat: ids[2] } }).map((m) => m.meaning), ['keep', 'eat'], 'Absorb in hand: only its two towers');
});

test('one Meteor Storm takes 10 to 20% of a Warlord who stands in the middle, whatever his health: never less, never more', () => {
  const a = ABILITIES.find((q) => q.id === 'meteorstorm')!;
  const first = new Game(); first.newRun(7);
  const waves = Array.from({ length: 21 }, (_, k) => k + 1).filter((n) => first.planFor(n, 0).groups.some((q) => q.kind === 'boss')); assert.ok(waves.length > 1);
  for (const wave of waves) {
    const took = Array.from({ length: 30 }, (_, n) => {
      const g = new Game(); g.newRun(7); g.run.wave = wave; g.run.phase = 'wave'; g.run.mana = 300; // new ground each time: the last storm's still burns
      const w = g.world, plan = g.planFor(wave, 0), hpMul = plan.groups.find((q) => q.kind === 'boss')!.hpMul ?? plan.hpMul;
      for (let k = 0; k < n; k++) w.rnd();
      const i = w.spawn(ENEMY_INDEX.boss, 0, 0, hpMul), x = w.eX[i], z = w.eZ[i];
      assert.ok(g.castAbility(a, x, z));
      for (let k = 0; k < 120; k++) { w.eX[i] = x; w.eZ[i] = z; w.tick(1 / 30); w.drain(); }
      return 1 - w.eHp[i] / w.eMaxHp[i];
    }).sort((p, q) => p - q), mean = took.reduce((p, q) => p + q, 0) / 30, all = `wave ${wave}: ${took[0].toFixed(3)} to ${took[29].toFixed(3)}, ${mean.toFixed(3)} as a rule`;
    if (process.env.T) console.log(all);
    assert.ok(took[29] <= 0.2 && took[0] >= 0.1, all);
  }
});

test('the four spells are used for different things: how long each lasts, and what a Tempest does in its ten seconds', () => {
  const g = fight(make()), w = g.world, x = HERE.x, z = HERE.z, end = (id: string) => { g.run.mana = 300; g.castAbility(g.abilities.find((a) => a.id === id)!, 60, 60); return g.casts[id].time; };
  const secs = ['meteorstorm', 'zero', 'singularity', 'tempest'].map(end); assert.deepEqual(secs.map(Math.round), [2, 4, 6, 10]);
  for (let k = 0; k < 480; k++) w.tick(1 / 40); // those are over
  const all = crowd(g, x, z, 10, 4.1); for (const i of all) { w.eMaxHp[i] = w.eHp[i] = 1e6; w.eSpeed[i] = 0; w.eShield[i] = 500; } const big = all[0]; w.eType[big] = ENEMY_INDEX.ogre;
  w.events.length = 0; g.run.mana = 300; g.castAbility(g.abilities.find((a) => a.id === 'tempest')!, x, z);
  assert.ok(all.slice(1).every((i) => w.eShield[i] === 0), 'shields of small ones are gone'); assert.ok(w.eShield[big] > 0, 'a big one keeps his');
  assert.ok(w.events.some((e) => e.t === 'arc' && e.sky), 'bolts out of the sky'); const log: number[] = [];
  for (let k = 0; k < 440; k++) { const was = w.eHp[all[1]]; w.tick(1 / 40); if (w.eHp[all[1]] < was) log.push(k); }
  assert.ok(log.length >= 15, `struck ${log.length} times`); assert.ok(log.at(-1)! > 360 && log.at(-1)! < 400, `the last after ${log.at(-1)! / 40} s`);
});

test('a green tower in the hand can be set down: the preview and the click ask the same, and a click that slips is no drag', () => {
  for (const own of [false, true]) { // a new one, and one picked up to move
    let green = 0, red = 0;
    const g = make(50000), at = spot(g, (x, z) => g.canPlace(x, z)), t = g.placeTower(g.run.blueprints[0], ...at)!;
    for (let k = 0; k < 160; k++) {
      const x = -60 + (k * 37.3) % 120, z = -60 + (k * 53.9) % 120, h: Hand = { ...hand(), ...(own ? { moving: t.id } : { placing: 0 }) }, why = spotWhy(g, h, x, z), o = useAt(g, h, x, z, false)!;
      assert.equal(o.did, why ? 'refused' : 'built', `${x.toFixed(1)}, ${z.toFixed(1)}: ${why || 'green'} and then ${o.why ?? o.did}`); if (why) red++; else green++;
      g.world.gold = 1e6;
    }
    assert.ok(green > 5 && red > 5, `${green} green, ${red} red`);
  }
  const g = make(0); assert.ok(spotWhy(g, { ...hand(), placing: 0 }, ...spot(g, (x, z) => g.canPlace(x, z))), 'no gold is not green');
  assert.ok(clickSlack({ ...hand(), placing: 0 }) >= 20); assert.ok(clickSlack(hand()) <= 6);
});
