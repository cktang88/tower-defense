// Refraction Circuits (src/sim/refraction.ts + World): routed shots fly into a Prism Lens, take its element,
// Focus and modifiers, and leave for the lens's target or the next lens. Deterministic and O(1) per shot.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PATHS } from '../src/sim/paths';
import { generateMap, canBuild, floorOf, pathPoint } from '../src/sim/map';
import { World } from '../src/sim/world';
import { ENEMY_INDEX } from '../src/sim/enemies';
import { lensOf, applyLens, carrier, circuit, lensLine, FOCUS, ATTUNED, PRISM_LENS_Y } from '../src/sim/refraction';
import type { Recipe, ElementId, DeliveryId, ModId } from '../src/sim/components';

const R = (o: Partial<Recipe>): Recipe => ({ delivery: 'bolt', element: 'fire', mods: [], when: 'none', what: 'nova', ...o });
const P = (element: ElementId, mods: ModId[] = []): Recipe => R({ delivery: 'prism', element, mods });

test('a lens re-elements the shot, keeps the old element second, and focuses it', () => {
  const c = carrier('fire', 10);
  applyLens(c, lensOf(P('frost')));
  assert.equal(c.element, 'frost');
  assert.equal(c.element2, 'fire');
  assert.ok(Math.abs(c.damage - 10 * (1 + FOCUS)) < 1e-9);
  const a = carrier('frost', 10);
  applyLens(a, lensOf(P('frost')));
  assert.equal(a.element, 'frost');
  assert.equal(a.element2, undefined, 'an attuned lens adds no second element');
  assert.ok(Math.abs(a.damage - 10 * (1 + ATTUNED)) < 1e-9);
  // modifiers add to the shot
  const m = carrier('fire', 10);
  applyLens(m, lensOf(P('lightning', ['explosive', 'pierce', 'chain'])));
  assert.equal(m.aoe, 3); assert.equal(m.pierce, 3); assert.equal(m.chain, 2);
  // two lenses: the shot carries the last two elements it touched
  const k = circuit('fire', [P('frost'), P('poison', ['split'])]);
  assert.equal(k.carrier.element, 'poison'); assert.equal(k.carrier.element2, 'frost');
  assert.equal(k.copies, 3);
  assert.match(lensLine(P('frost', ['split'])), /turns frost, splits into 3/);
  // the Law of Refraction doubles Focus
  assert.ok(Math.abs(lensOf(P('fire'), 1, true).focus - (1 + 2 * FOCUS)) < 1e-9);
});

/** a world with a road, a gun at `gx` metres from the road, a prism beside the road, and rooted dummies */
function rig(delivery: DeliveryId, prismMods: ModId[] = [], prismEl: ElementId = 'frost', foes = 6) {
  const map = generateMap(3);
  const w = new World(map, 3);
  w.bonuses.critBonus = -1;
  const p = map.paths[0];
  const pt = { x: 0, z: 0, tx: 0, tz: 0 };
  for (let s = 40; s < p.length - 40; s += 3) {
    pathPoint(p, s, pt);
    const nx = -pt.tz, nz = pt.tx; // road normal
    // prism 7 m off the road, the gun 13.5 m behind it (20.5 m from the foes: out of reach for a Gatling on its own)
    const px = pt.x + nx * 7, pz = pt.z + nz * 7, gx = pt.x + nx * 20.5, gz = pt.z + nz * 20.5;
    if (!canBuild(map, px, pz) || !canBuild(map, gx, gz) || floorOf(map, gx, gz) > 4) continue; // from a hill it would reach them by itself
    for (let k = 0; k < foes; k++) {
      const e = w.spawn(ENEMY_INDEX.ogre, 0, 0, 1, s - 2 + k);
      w.eSpeed[e] = 0; w.eHp[e] = w.eMaxHp[e] = 1e6;
    }
    const gun = w.placeTower(R({ delivery, element: 'fire' }), gx, gz);
    const prism = w.placeTower(P(prismEl, prismMods), px, pz);
    gun.hp = prism.hp = 1e12;
    return { w, gun, prism };
  }
  throw new Error('no spot');
}
const run = (w: World, secs: number) => { for (let t = 0; t < secs; t += 1 / 30) { w.tick(1 / 30); w.drain(); } };

test('a gun out of reach fires through the prism and its shots land as the lens element', () => {
  const { w, gun, prism } = rig('bolt');
  assert.equal(gun.link, prism.id, 'placing a Prism adopts the unrouted gun in range');
  run(w, 6);
  assert.ok(w.stats.refractions > 20, `shots refracted (${w.stats.refractions})`);
  assert.ok(gun.damageDealt > 0, 'the gun gets the credit');
  assert.ok(w.stats.damageByElement.frost > 0, 'refracted shots hit as frost');
  assert.ok((prism.refracts ?? 0) > 0 && prism.xp > 0, 'the lens counts refractions and earns XP');
  // unrouted, the same gun cannot reach the foes at all
  const b = rig('bolt');
  b.w.route(b.gun.id, -1);
  run(b.w, 6);
  const near = Math.min(...Array.from({ length: 6 }, (_, k) => Math.hypot(b.w.eX[k] - b.gun.x, b.w.eZ[k] - b.gun.z)));
  if (b.w.effectiveRange(b.gun) < near - 1) assert.equal(b.gun.damageDealt, 0); // the road may bend towards it
  else assert.ok(b.gun.damageDealt < gun.damageDealt * 1.2);
});

test('routed shots never clip terrain or the horde on the way to the lens', () => {
  const { w, prism } = rig('cannon');
  let seen = 0;
  for (let t = 0; t < 8; t += 1 / 30) {
    w.tick(1 / 30); w.drain();
    for (const p of w.projectiles) if (p.active && p.route >= 0) { seen++; assert.ok(p.lensN === 0 && p.route === prism.id); }
  }
  assert.ok(seen > 0, 'lobbed orbs fly the route');
  assert.ok(w.stats.refractions > 0, 'lobbed orbs reach the lens');
});

test('zaps and beams relay through the lens too', () => {
  for (const d of ['arc', 'beam'] as DeliveryId[]) {
    const { w, gun } = rig(d);
    run(w, 5);
    assert.ok(gun.damageDealt > 0, `${d} deals damage through the circuit`);
    assert.ok(w.stats.damageByElement.frost > 0, `${d} lands as frost`);
  }
});

test('a Fracture lens fans each shot into three that spread over the crowd', () => {
  const plain = rig('bolt');
  const fan = rig('bolt', ['split']);
  run(plain.w, 5); run(fan.w, 5);
  let hitPlain = 0, hitFan = 0;
  for (let i = 0; i < plain.w.eCount; i++) if (plain.w.eAlive[i] && plain.w.eHp[i] < plain.w.eMaxHp[i]) hitPlain++;
  for (let i = 0; i < fan.w.eCount; i++) if (fan.w.eAlive[i] && fan.w.eHp[i] < fan.w.eMaxHp[i]) hitFan++;
  assert.ok(hitFan > hitPlain, `fanned shots spread (${hitFan} foes hit vs ${hitPlain})`);
});

test('routes form a forest: no cycles, chained prisms pass the shot on', () => {
  const { w, gun, prism } = rig('bolt');
  const b = w.placeTower(P('poison'), prism.x + 3, prism.z + 3);
  assert.ok(w.route(prism.id, b.id), 'a prism routes into another prism');
  assert.ok(!w.route(b.id, prism.id), 'the cycle back is refused');
  assert.ok(!w.route(gun.id, gun.id), 'a tower cannot route into itself');
  run(w, 6);
  assert.ok(w.stats.damageByElement.poison > 0, 'the second lens sets the final element');
  assert.equal(gun.link, prism.id);
  // selling a lens drops routed shots back to plain fire without errors
  w.removeTower(prism.id);
  run(w, 2);
  assert.ok(w.routeOf(gun) === null);
});

test('no circuit target: the gun fires directly as usual', () => {
  const { w, gun, prism } = rig('bolt');
  // the gun walks up to the road; the lens goes blind (its own range shrinks to nothing)
  w.removeTower(gun.id);
  const g2 = w.placeTower(R({ delivery: 'bolt' }), (gun.x + prism.x) / 2 + (prism.x - gun.x) * 0.3, (gun.z + prism.z) / 2 + (prism.z - gun.z) * 0.3);
  assert.equal(g2.link, prism.id, 'a new gun routes into the nearest Prism in range');
  prism.stats.range = 0.1;
  run(w, 3);
  assert.ok(g2.damageDealt > 0);
  assert.equal(w.stats.refractions, 0);
});

test('the circuit is deterministic', () => {
  const a = rig('bolt', ['split', 'explosive']), b = rig('bolt', ['split', 'explosive']);
  run(a.w, 6); run(b.w, 6);
  assert.equal(a.w.stats.damage, b.w.stats.damage);
  assert.equal(a.w.stats.refractions, b.w.stats.refractions);
});

test('the lens crystal sits where routed shots meet it', () => {
  const { w, prism } = rig('bolt');
  assert.equal(prism.muzzleY, PRISM_LENS_Y);
  assert.deepEqual(w.lensPoint(prism), { x: prism.x, y: prism.y + PRISM_LENS_Y, z: prism.z });
});

test('performance: 10k foes, 24 routed guns and 8 prisms stay cheap', () => {
  const map = generateMap(3);
  const w = new World(map, 3);
  const p = map.paths[0];
  const pt = { x: 0, z: 0, tx: 0, tz: 0 };
  for (let k = 0; k < 10000; k++) { const e = w.spawn(ENEMY_INDEX.goblin ?? 0, k % 3, 0, 1, 10 + (k % 200)); if (e >= 0) { w.eHp[e] = w.eMaxHp[e] = 1e6; } }
  let prisms = 0, guns = 0;
  for (let s = 30; s < p.length - 30 && (prisms < 8 || guns < 24); s += 5) {
    pathPoint(p, s, pt);
    const nx = -pt.tz, nz = pt.tx;
    for (const [d, off] of [[6, 1], [12, 1], [12, -1]] as const) {
      const x = pt.x + nx * d * off, z = pt.z + nz * d * off;
      if (!canBuild(map, x, z) || w.towers.some((t) => Math.hypot(t.x - x, t.z - z) < 4)) continue;
      if (d === 6 && prisms < 8) { w.placeTower(P('frost', ['split', 'explosive']), x, z); prisms++; }
      else if (d === 12 && guns < 24) { w.placeTower(R({ delivery: 'bolt', mods: ['rapid'] }), x, z); guns++; }
    }
  }
  run(w, 2);
  const t0 = performance.now();
  run(w, 3);
  const ms = (performance.now() - t0) / 90;
  assert.ok(w.stats.refractions > 100, `refracting (${w.stats.refractions})`);
  assert.ok(ms < 120, `tick ${ms.toFixed(1)} ms`);
});

test('the modelled gem sits exactly where the sim bends shots, at every level', async () => {
  const { designTower } = await import('../src/render/structures/design');
  for (let lv = 1; lv <= 10; lv++) {
    const d = designTower(P('frost', ['split']), lv);
    assert.ok(Math.abs(d.muzzle.y * d.scale - PRISM_LENS_Y) < 1e-6, `L${lv} lens at ${d.muzzle.y * d.scale}`);
    const gem = d.parts.find((p) => p.anim.kind === 'spin' && Math.abs(p.pos.y - d.muzzle.y) < 1e-6);
    assert.ok(gem && gem.pos.x === 0 && gem.pos.z === 0, 'the gem spins on the lens point');
    gem.geo.computeBoundingBox();
    const b = gem.geo.boundingBox!;
    assert.ok(b.max.y > 0.9 && b.min.y < -0.7, 'the gem surrounds the lens point');
  }
});

test('route rules say why a route is refused, and routes die with their lens', () => {
  const { w, gun, prism } = rig('bolt');
  assert.equal(w.routeBlock(gun, prism), null);
  assert.equal(w.routeBlock(gun, gun), 'self');
  assert.equal(w.routeBlock(prism, gun), 'target', 'only a Prism bends shots');
  // stack towers on one spot: only the rule under test can refuse
  const at = (r: Recipe) => w.placeTower(r, prism.x + 0.5, prism.z);
  assert.equal(w.routeBlock(at(R({ delivery: 'nova' })), prism), 'source');
  const far = w.placeTower(R({}), prism.x + 40, prism.z);
  assert.equal(w.routeBlock(far, prism), 'range');
  const chain = [prism]; // prism -> p1 -> p2 -> p3: four lenses, the limit
  for (let i = 0; i < 3; i++) { const p = at(P('fire')); assert.ok(w.route(chain[i].id, p.id)); chain.push(p); }
  assert.equal(w.routeBlock(chain[3], prism), 'loop');
  assert.equal(w.routeBlock(chain[3], at(P('gold'))), 'depth', 'a fifth lens downstream');
  assert.equal(w.routeBlock(at(P('gold')), prism), 'depth', 'a fifth lens upstream');
  assert.equal(w.routeBlock(gun, prism), null, 'a gun may still enter a full chain');
  // selling the lens frees the gun; the ghost preview matches what placing does
  gun.link = prism.id;
  w.removeTower(prism.id);
  assert.equal(gun.link, -1);
  const b = rig('bolt');
  b.gun.link = -1;
  assert.deepEqual(b.w.autoRoutes(b.prism).map(([a, c]) => [a.id, c.id]), [[b.gun.id, b.prism.id]]);
  assert.deepEqual(b.w.autoRoutes(b.gun).map(([a, c]) => [a.id, c.id]), [[b.gun.id, b.prism.id]]);
});

test('refract events carry the way in and the way out', () => {
  for (const d of ['bolt', 'arc', 'beam'] as DeliveryId[]) {
    const { w, gun, prism } = rig(d);
    let seen = 0;
    for (let k = 0; k < 240; k++) {
      w.tick(1 / 30);
      for (const e of w.drain().events) {
        if (e.t !== 'refract') continue;
        seen++;
        assert.ok(e.ix * (prism.x - gun.x) + e.iz * (prism.z - gun.z) > 0, `${d}: comes in from the gun`);
        assert.ok(Math.hypot(e.ox, e.oz) > 0.1 && e.oy < 0, `${d}: leaves down toward the road`);
      }
    }
    assert.ok(seen > 0, `${d} refracts`);
  }
});

test('route control: the game routes, refuses with a reason, and the starting kit holds a Prism', async () => {
  const store: Record<string, string> = {};
  (globalThis as Record<string, unknown>).localStorage ??= { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
  const { Game } = await import('../src/game/game');
  const g = new Game(); g.newRun(5);
  assert.ok(g.run.blueprints.some((b) => b.delivery === 'prism' && g.recipeUnlocked(b)), 'a Prism blueprint from the first minute');
  const said: string[] = [];
  g.toast = (t: string) => { said.push(t); };
  const w = g.world;
  const gun = w.placeTower(R({}), 0, 0), near = w.placeTower(P('frost', ['split']), 10, 0), far = w.placeTower(P('gold'), 60, 0), kiln = w.placeTower(R({ delivery: 'summon' }), 4, 0);
  assert.equal(gun.link, near.id);
  assert.ok(g.routeTower(gun.id, -1)); assert.equal(gun.link, -1);
  assert.ok(!g.routeTower(gun.id, far.id)); assert.match(said.at(-1)!, /^Too far: the Prism is 60 m away and the Gatling reaches \d+ m\.$/);
  assert.ok(!g.routeTower(kiln.id, near.id)); assert.match(said.at(-1)!, /no aimed shot/);
  assert.ok(!g.taughtRoutes());
  assert.ok(g.routeTower(gun.id, near.id)); assert.equal(gun.link, near.id); assert.ok(g.taughtRoutes());
  // reforging the lens into a gun drops the route; back into a Prism adopts the gun again
  w.gold = 1e5;
  g.reforge(near.id, R({ delivery: 'cannon' })); assert.equal(gun.link, -1);
  g.reforge(near.id, P('frost')); assert.equal(gun.link, near.id);
});

test('a lens lays Bleed and Curse and sets off Catalyst on every kind of shot', () => {
  for (const d of ['bolt', 'cannon', 'arc', 'beam'] as DeliveryId[]) {
    const { w } = rig(d, ['serrated', 'hex']);
    let bleed = 0, curse = 0;
    for (let k = 0; k < 300; k++) { w.tick(1 / 30); w.drain(); for (let i = 0; i < w.eCount; i++) { bleed = Math.max(bleed, w.eBleedN[i]); curse = Math.max(curse, w.eCurse[i]); } }
    assert.ok(bleed > 0 && curse > 0, `${d}: bleed ${bleed}, curse ${curse}`);
  }
  // an unrouted gun next to it lays nothing
  const plain = rig('cannon', ['serrated', 'hex']);
  plain.w.route(plain.gun.id, -1);
  run(plain.w, 6);
  assert.equal(Math.max(...plain.w.eCurse.subarray(0, plain.w.eCount)), 0);
  const c = carrier('fire'); applyLens(c, lensOf(P('fire', ['catalyst']))); assert.equal(c.catalyst, 4);
});

test('gun-only modifiers say they do nothing in a lens, and Rail guns are not routed by themselves', async () => {
  const { LENS_INERT } = await import('../src/sim/refraction');
  for (const m of ['longshot', 'rail', 'spinup'] as ModId[]) assert.ok(LENS_INERT[m], m);
  for (const m of ['serrated', 'hex', 'catalyst'] as ModId[]) assert.ok(!LENS_INERT[m], m);
  const { w, prism } = rig('bolt');
  const rail = w.placeTower(R({ mods: ['rail'] }), prism.x + 1, prism.z);
  assert.equal(rail.link, -1);
  assert.ok(w.route(rail.id, prism.id), 'by hand it may');
});

test('Ramjet in a lens keeps a lobbed shell on its mark', () => {
  const dealt = (mods: ModId[]) => { const { w, gun } = rig('cannon', mods, 'frost', 1); run(w, 20); return gun.damageDealt; };
  assert.ok(dealt(['accelerate']) >= dealt([]), 'as many hits, and harder ones');
});

test('a chain fires from the furthest lens that sees a foe', () => {
  const { w, gun, prism } = rig('bolt');
  // a second lens out of sight of the road, further along the chain
  const blind = w.placeTower(P('gold'), prism.x + 0.5, prism.z);
  assert.ok(w.route(prism.id, blind.id));
  blind.stats.range = 0.01;
  run(w, 5);
  assert.ok((prism.refracts ?? 0) > 5 && (blind.refracts ?? 0) === 0, 'the near lens fires for the blind one');
  assert.ok(gun.damageDealt > 0);
  // once the far lens sees them, shots go on through both
  w.recompile(blind);
  run(w, 3);
  assert.ok((blind.refracts ?? 0) > 5);
});

test('a varied chain beats a repeated one, and order matters', () => {
  const rich = P('frost', ['pierce', 'chain', 'bounce']), plain = P('poison', ['overcharge']);
  const a = circuit('fire', [rich, plain]).perCopy, b = circuit('fire', [plain, rich]).perCopy;
  assert.ok(a > b * 1.1, `the lens with the most modifiers goes first (${a.toFixed(2)} vs ${b.toFixed(2)})`);
  // one lens alone is worth what it always was
  assert.ok(Math.abs(circuit('fire', [P('frost')]).perCopy - (1 + FOCUS)) < 1e-9);
  // same modifiers, but a new element at each step
  const same = circuit('fire', [P('frost'), P('frost')]).perCopy, varied = circuit('fire', [P('frost'), P('poison')]).perCopy;
  assert.ok(Math.abs(same - (1 + FOCUS) * (1 + ATTUNED)) < 1e-9);
  assert.ok(Math.abs(varied - (1 + FOCUS) * (1 + FOCUS + 0.25)) < 1e-9);
});

/** the paths from before 23 December 2026 (PATHS2=0); the new ones have tests/paths2.test.ts and paths3.test.ts */
const old = (name: string, f: () => void) => test(name, () => { const was = PATHS.on; PATHS.on = false; try { f(); } finally { PATHS.on = was; } });
old('a Prism\'s own level-up paths work on the lens', () => {
  const lens = (...specs: string[]) => { const { w, prism, gun } = rig('bolt'); prism.specs = specs; w.recompileAll(); void gun; return { w, prism, L: w.lensFor(prism) }; };
  const base = lens().L;
  assert.equal(lens('beamsplitter').L.twin, 0.5);
  assert.ok(Math.abs(lens('longfocus').prism.stats.range / lens().prism.stats.range - 1.35) < 1e-9);
  assert.ok(Math.abs(lens('choir').L.focus - base.focus - 0.1) < 1e-9, 'one kind of gun feeds it');
  assert.equal(lens('spectrumcrown').L.rich, base.rich * 2);
  assert.ok(Math.abs(lens('whitelight').L.damageMul / base.damageMul - 1.5) < 1e-9);
  // Afterimage charges while idle and spends an echo per shot
  const { w, prism } = lens('afterimage');
  const r = prism.stats.range; prism.stats.range = 0.01;
  run(w, 3);
  assert.ok((prism.charge ?? 0) > 4, `charged ${prism.charge}`);
  prism.stats.range = r;
  run(w, 3);
  assert.ok((prism.charge ?? 0) < 1, 'and spent');
});
