// Headless simulation checks: run with `npm test`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateMap, canBuild, heightAt, FORTRESS, pathPoint as require_pathPoint } from '../src/sim/map';
import { ENEMY_INDEX } from '../src/sim/enemies';
import { World } from '../src/sim/world';
import { planWave, launchWave, adaptResistances, waveCount } from '../src/sim/waves';
import type { Recipe } from '../src/sim/components';

function findSpots(world: World, n: number) {
  const spots: { x: number; z: number }[] = [];
  const map = world.map;
  // spots near the roads, spread out
  for (const p of map.paths) for (let k = 0; k < p.pts.length / 2; k += 14) {
    const x = p.pts[k * 2], z = p.pts[k * 2 + 1];
    for (const off of [6, -6, 8, -8]) {
      const tx = x + off, tz = z + off * 0.5;
      if (canBuild(map, tx, tz) && spots.every((s) => Math.hypot(s.x - tx, s.z - tz) > 5)) { spots.push({ x: tx, z: tz }); break; }
    }
  }
  return spots.slice(0, n);
}

function runWaves(recipes: Recipe[], waves: number, seed = 3) {
  const map = generateMap(seed);
  const w = new World(map, seed);
  const spots = findSpots(w, 40);
  let si = 0;
  const log: string[] = [];
  for (let n = 1; n <= waves; n++) {
    // spend gold
    while (si < spots.length) {
      const r = recipes[si % recipes.length];
      const cost = 150;
      if (w.gold < cost) break;
      w.gold -= cost;
      w.placeTower(r, spots[si].x, spots[si].z);
      si++;
    }
    const plan = planWave(n, seed);
    launchWave(w, plan);
    let t = 0;
    while (w.waveActive() && t < 400) { w.tick(1 / 30); w.drain(); t += 1 / 30; }
    adaptResistances(w);
    log.push(`w${n} total=${plan.total} lives=${w.lives} gold=${Math.round(w.gold)} towers=${w.towers.length} kills=${w.stats.kills} t=${t.toFixed(0)}s`);
    if (w.lives <= 0) break;
  }
  return { w, log };
}

test('map generates sane terrain', () => {
  const map = generateMap(1);
  assert.equal(map.paths.length, 3);
  assert.ok(map.bridges.length >= 2, 'roads bridge the chasm');
  assert.ok(Math.abs(heightAt(map, FORTRESS.x, FORTRESS.z) - FORTRESS.h) < 0.5);
  for (const p of map.paths) assert.ok(p.length > 120);
});

test('wave curve escalates to thousands', () => {
  // act 1 opens as a swarm (~70 bodies), not a trickle, but wave 1 must stay beatable with one tower
  assert.ok(waveCount(1) >= 60 && waveCount(1) < 90);
  assert.ok(waveCount(10) > 300);
  assert.ok(waveCount(21) > 6000); // a road holds ~2,400 at once: late hordes grow in health
  for (let n = 2; n <= 30; n++) assert.ok(waveCount(n) > waveCount(n - 1), `wave ${n} is bigger than the last`);
});

test('towers kill goblins and enemies march to the fortress', () => {
  const recipes: Recipe[] = [
    { delivery: 'bolt', element: 'lightning', mods: ['chain'], when: 'none', what: 'nova' },
    { delivery: 'cannon', element: 'fire', mods: ['split'], when: 'none', what: 'nova' },
  ];
  const { w, log } = runWaves(recipes, 4);
  console.log(log.join('\n'));
  assert.ok(w.stats.kills > 100, 'killed stuff');
});

test('every delivery x element fires and deals damage without NaN', () => {
  const dels = ['bolt', 'cannon', 'beam', 'arc', 'nova', 'mine', 'summon', 'meteor'] as const;
  const els = ['fire', 'frost', 'lightning', 'gravity', 'poison', 'arcane', 'gold'] as const;
  const map = generateMap(2);
  for (const d of dels) for (const e of els) {
    const w = new World(map, 5);
    const spot = findSpots(w, 1)[0];
    w.placeTower({ delivery: d, element: e, mods: ['split', 'explosive', 'lingering', 'vortex', 'multishot'], when: 'kill', what: 'recast' }, spot.x, spot.z);
    // spawn a crowd right next to the tower on the nearest path
    for (let k = 0; k < 60; k++) {
      const i = w.spawn(k % 7 === 0 ? 1 : 0, 0, 0, 1, 0);
      w.eX[i] = spot.x + (Math.random() - 0.5) * 10; w.eZ[i] = spot.z + (Math.random() - 0.5) * 10;
    }
    for (let s = 0; s < 240; s++) { w.tick(1 / 30); w.drain(); }
    assert.ok(w.stats.damage > 0, `${d}/${e} dealt damage`);
    assert.ok(Number.isFinite(w.stats.damage), `${d}/${e} finite`);
    for (let i = 0; i < w.eCount; i++) if (w.eAlive[i]) assert.ok(Number.isFinite(w.eX[i]) && Number.isFinite(w.eY[i]), `${d}/${e} positions finite`);
  }
});

test('black hole lifts and flings light enemies', () => {
  const map = generateMap(2);
  const w = new World(map, 5);
  const spot = findSpots(w, 1)[0];
  const t = w.placeTower({ delivery: 'arc', element: 'gravity', mods: [], when: 'none', what: 'nova' }, spot.x, spot.z);
  t.disabled = 999;
  const p = map.paths[0];
  const ids: number[] = [];
  for (let k = 0; k < 40; k++) ids.push(w.spawn(0, 0, 0, 50, 60));
  for (let s = 0; s < 5; s++) w.tick(1 / 30);
  const cx = w.eX[ids[0]], cz = w.eZ[ids[0]];
  w.singularity(cx, heightAt(map, cx, cz) + 2, cz, 6, 2, 5, t.id);
  let maxAir = 0;
  for (let s = 0; s < 120; s++) { w.tick(1 / 30); let a = 0; for (const i of ids) a += w.eAir[i]; maxAir = Math.max(maxAir, a); }
  assert.ok(maxAir > 10, `lifted ${maxAir}`);
  void p;
});

test('recursive splitting cannon stays bounded', () => {
  const map = generateMap(2);
  const w = new World(map, 5);
  const spot = findSpots(w, 1)[0];
  w.placeTower({ delivery: 'cannon', element: 'fire', mods: ['split', 'split', 'split', 'multishot', 'rapid'], when: 'hit', what: 'recast' }, spot.x, spot.z);
  for (let k = 0; k < 400; k++) { const i = w.spawn(0, k % 3, 0, 20, 0); w.eX[i] = spot.x + (Math.random() - 0.5) * 16; w.eZ[i] = spot.z + (Math.random() - 0.5) * 16; }
  let peak = 0;
  for (let s = 0; s < 300; s++) { w.tick(1 / 30); w.drain(); peak = Math.max(peak, w.projectiles.length); }
  assert.ok(peak <= 6000, `peak projectiles ${peak}`);
  assert.ok(w.stats.kills > 50, `kills ${w.stats.kills}`);
});

test('specialisations and permanent multipliers survive recompile', async () => {
  const { SPEC_BY_ID, pendingSpecTier } = await import('../src/sim/specs');
  const map = generateMap(3);
  const w = new World(map, 3);
  let x = 0, z = 0;
  outer: for (let a = -60; a < 60; a += 3) for (let b = -40; b < 60; b += 3) if (canBuild(map, a, b)) { x = a; z = b; break outer; }
  const t = w.placeTower({ delivery: 'bolt', element: 'fire', mods: ['split'], when: 'none', what: 'nova' }, x, z);
  t.level = 6; w.recompile(t);
  const base = t.stats.damage;
  assert.equal(pendingSpecTier(t.level, t.specs), 0);
  t.specs = ['barrage', 'ruin']; t.dmgMul = 1.5;
  w.recompile(t);
  assert.ok(Math.abs(t.stats.damage - base * 1.5 * 0.85) < 1e-6);
  assert.equal(pendingSpecTier(t.level, t.specs), -1);
  assert.ok(SPEC_BY_ID.cataclysm);
});

test('every layout is walkable and leaves room to build', () => {
  for (const seed of [7, 2, 3, 5, 6, 9]) {
    const map = generateMap(seed);
    assert.ok(map.paths.length >= 2);
    let b = 0;
    for (let x = -88; x <= 88; x += 4) for (let z = -88; z <= 88; z += 4) if (canBuild(map, x, z)) b++;
    assert.ok(b > 300, `seed ${seed} buildable ${b}`);
    for (const p of map.paths) assert.ok(p.length > 120);
  }
});

test('bosses change phase at 66% and 33% health', () => {
  const map = generateMap(7);
  const w = new World(map, 7);

  const i = w.spawn(ENEMY_INDEX.boss, 2, 0, 1, 20);
  assert.ok(i >= 0);
  w.eHp[i] = w.eMaxHp[i] * 0.6; w.tick(1 / 30);
  assert.equal(w.ePhase[i], 1);
  w.eHp[i] = w.eMaxHp[i] * 0.3; w.tick(1 / 30);
  assert.equal(w.ePhase[i], 2);
  assert.ok(w.eShield[i] > 0);
  assert.ok(w.aliveCount > 8);
  assert.equal(w.announcements.length, 2);
});

test('elites roll for rare Keystones (pity-timed, capped per wave); bosses always yield one', async () => {
  const { coreForAffix, CORE_BY_ID, KEYSTONE_MAX_PER_WAVE } = await import('../src/sim/cores');
  const { AFFIX } = await import('../src/sim/enemies');
  assert.equal(coreForAffix(AFFIX.champion | AFFIX.molten, 0.9), 'pyreheart');
  const map = generateMap(7);
  const w = new World(map, 7);
  w.beginWave(7, 1);
  for (let k = 0; k < 60; k++) { const i = w.spawn(ENEMY_INDEX.orc, 0, AFFIX.champion | AFFIX.hasted, 1, 30); w.hurt(i, 1e9, 'arcane', 0, false, 1); w.tick(1 / 30); }
  assert.equal(w.essenceDrops, 60, 'every elite still pays essence');
  assert.equal(w.coreDrops.length, KEYSTONE_MAX_PER_WAVE, '60 elites still yield at most the per-wave cap');
  assert.ok(CORE_BY_ID.splinter && CORE_BY_ID.hydralaw);
  w.coreDrops.length = 0;
  w.beginWave(7, 2);
  const b = w.spawn(ENEMY_INDEX.boss, 0, 0, 1, 30);
  w.hurt(b, 1e12, 'arcane', 0, false, 1);
  for (let k = 0; k < 90 && w.eAlive[b]; k++) w.tick(1 / 30);
  assert.equal(w.coreDrops.length, 1, 'a boss always drops a Keystone');
});

test('blasts collapse bridges: enemies on the span fall, others wait, then it is rebuilt', () => {
  const map = generateMap(7);
  const w = new World(map, 7);
  const br = map.bridges[0];
  assert.ok(br, 'map has bridges');
  // put goblins on the bridge deck by walking the path to it
  const pathIdx = 0;
  const p = map.paths[pathIdx];
  let sOn = 0;
  for (let s = 0; s < p.length; s += 0.5) { const P = { x: 0, z: 0, tx: 0, tz: 0 }; (require_pathPoint as any)(p, s, P); if (w.bridgeAt(P.x, P.z) === 0) { sOn = s; break; } }
  assert.ok(sOn > 0);
  const onBridge = w.spawn(ENEMY_INDEX.orc, pathIdx, 0, 100, sOn + 2);
  const before = w.spawn(ENEMY_INDEX.orc, pathIdx, 0, 100, Math.max(0, sOn - 12));
  for (let k = 0; k < 40; k++) w.explode(br.x, 0, br.z, 5, 0, 'fire', 0, 1, 0, false);
  assert.ok(w.bridgeDown[0] > 0, 'collapsed');
  for (let k = 0; k < 30 * 4; k++) w.tick(1 / 30);
  assert.equal(w.eAlive[onBridge], 0, 'enemy on the span fell to its death');
  assert.equal(w.eAlive[before], 1, 'enemy before the gap waits');
  assert.ok(w.bridgeAt(w.eX[before], w.eZ[before]) < 0, 'and did not step onto the missing span');
  for (let k = 0; k < 30 * 16; k++) w.tick(1 / 30);
  assert.equal(w.bridgeDown[0], 0, 'rebuilt');
});

test('modifier order matters: mods after Split arm the fragments, not the shell', async () => {
  const { compileRecipe, payloadIndices } = await import('../src/sim/recipe');
  const before = compileRecipe({ delivery: 'bolt', element: 'fire', mods: ['explosive', 'homing', 'split'], when: 'none', what: 'nova' });
  const after = compileRecipe({ delivery: 'bolt', element: 'fire', mods: ['split', 'explosive', 'homing'], when: 'none', what: 'nova' });
  assert.ok(before.aoe > 0 && before.homing > 0 && !before.payload);
  assert.equal(after.aoe, 0);
  assert.equal(after.homing, 0);
  assert.ok(after.payload && after.payload.aoe > 0 && after.payload.homing > 5, 'payload is 25% stronger');
  assert.deepEqual(payloadIndices({ delivery: 'bolt', element: 'fire', mods: ['rapid', 'split', 'rapid', 'pierce'], when: 'none', what: 'nova' }), [3]);
  // fragments in the sim actually carry it
  const map = generateMap(7);
  const w = new World(map, 7);
  let x = 0, z = 0;
  outer: for (let a = -60; a < 60; a += 3) for (let b = -40; b < 60; b += 3) if (canBuild(map, a, b)) { x = a; z = b; break outer; }
  const t = w.placeTower({ delivery: 'bolt', element: 'fire', mods: ['split', 'homing'], when: 'none', what: 'nova' }, x, z);
  assert.ok(t.stats.payload);
});

test('the Foundry Golem walks to its post, punches foes and reforms after dying', () => {
  const map = generateMap(7);
  const w = new World(map, 7);
  const p = map.paths[2];
  const P = { x: 0, z: 0, tx: 0, tz: 0 };
  require_pathPoint(p, 120, P);
  w.commandHero(P.x, P.z);
  for (let k = 0; k < 30 * 20; k++) w.tick(1 / 30);
  assert.ok(Math.hypot(w.hero.x - P.x, w.hero.z - P.z) < 1.5, 'arrived');
  const e = w.spawn(ENEMY_INDEX.goblin, 2, 0, 1, 117);
  for (let k = 0; k < 30 * 2; k++) w.tick(1 / 30);
  assert.equal(w.eAlive[e], 0, 'punched');
  assert.ok(w.hero.run.kills >= 1);
  w.hero.hp = 1;
  for (let k = 0; k < 6; k++) w.spawn(ENEMY_INDEX.orc, 2, 0, 50, 118);
  for (let k = 0; k < 30 * 3; k++) w.tick(1 / 30);
  assert.ok(w.hero.respawn > 0, 'crumbled');
  for (let i = 0; i < w.eCount; i++) if (w.eAlive[i]) w.eHp[i] = 0.1;
  for (let k = 0; k < 30 * 60; k++) w.tick(1 / 30);
  assert.ok(Math.hypot(w.hero.x - P.x, w.hero.z - P.z) < 1.5, 'walked back to his post by himself');
});

test('golem: big enemies stop for him, Hold the Line closes the road, Slam throws them back, and it is counted', () => {
  const map = generateMap(7);
  const w = new World(map, 7);
  const P = { x: 0, z: 0, tx: 0, tz: 0 };
  require_pathPoint(map.paths[2], 110, P);
  const stand = () => { w.hero.x = w.hero.tx = w.hero.px = P.x; w.hero.z = w.hero.tz = w.hero.pz = P.z; w.hero.slamCd = 99; };
  stand(); w.tick(1 / 30);
  const ogre = w.spawn(ENEMY_INDEX.ogre, 2, 0, 200, 100);
  for (let k = 0; k < 30 * 12; k++) w.tick(1 / 30);
  assert.ok(w.eS[ogre] < 112, 'the ogre fights him');
  assert.equal(w.hero.round.held, 1);
  const before = w.eS[ogre];
  assert.ok(w.heroShatter());
  assert.equal(w.eAir[ogre], 1, 'thrown');
  assert.equal(w.heroShatter(), false, 'on cooldown');
  for (let k = 0; k < 30; k++) w.tick(1 / 30);
  assert.ok(w.eAlive[ogre] === 0 || w.eS[ogre] < before - 4, `back up the road: ${before} to ${w.eS[ogre]}`);
  // a crowd larger than his grip gets round him, unless he holds the line
  const past = (hold: boolean) => {
    const v = new World(map, 7); Object.assign(v.hero, { x: P.x, z: P.z, tx: P.x, tz: P.z, px: P.x, pz: P.z, slamCd: 99, maxHp: 1e9, hp: 1e9 });
    v.tick(1 / 30); v.hero.hp = v.hero.maxHp;
    for (let k = 0; k < 60; k++) v.spawn(ENEMY_INDEX.skeleton, 2, 0, 1e4, 100 + (k % 6));
    if (hold) v.heroHold();
    for (let k = 0; k < 30 * 5; k++) v.tick(1 / 30);
    let n = 0; for (let i = 0; i < v.eCount; i++) if (v.eAlive[i] && v.eS[i] > 113) n++;
    return n;
  };
  assert.ok(past(false) > 20, `squeeze past: ${past(false)}`);
  assert.equal(past(true), 0, 'nobody gets past');
});

test('golem left alone: he goes after whoever slips past, and tunnellers come up at his feet', () => {
  const w = new World(generateMap(7), 7), road = 2, len = w.map.paths[road].length;
  for (const kind of ['ogre', 'burrower'] as const) {
    w.beginWave(7, 1);
    const i = w.spawn(ENEMY_INDEX[kind], road, 0, 1, len - 33);
    w.eBuried[i] = kind === 'burrower' ? 1 : 0; w.eTimer[i] = 60;
    for (let k = 0; k < 30 * 60 && w.eAlive[i]; k++) w.tick(1 / 30);
    assert.equal(w.stats.leaked, 0, `${kind} never reached the gate`);
    assert.ok(w.hero.round.held === 1 && (kind !== 'ogre' || w.hero.round.saved >= 1), `${kind}: ${JSON.stringify(w.hero.round)}`);
  }
});

test('palisades block the march, take damage, and break', () => {
  const w = new World(generateMap(5), 5);
  w.heroEnabled = false;
  const p = { x: 0, y: 0, z: 0, tx: 0, tz: 0 } as any;
  require_pathPoint(w.map.paths[0], 40, p);
  assert.ok(w.canBarricade(p.x, p.z), 'can place on road');
  const b = w.placeBarricade(p.x, p.z, 300);
  assert.ok(b);
  assert.ok(!w.canBarricade(p.x + 1, p.z + 1), 'spacing enforced');
  for (let k = 0; k < 20; k++) w.spawn(ENEMY_INDEX.orc, 0, 0, 100, 20 + k * 0.5);
  let minHp = 300;
  let maxLeakS = 0;
  for (let t = 0; t < 120 * 30 && w.barricades.length; t++) {
    w.tick(1 / 30);
    if (w.barricades.length) { minHp = Math.min(minHp, w.barricades[0].hp); for (let i = 0; i < w.eS.length; i++) if (w.eAlive[i] && w.ePath[i] === 0) maxLeakS = Math.max(maxLeakS, w.eS[i]); }
  }
  assert.ok(minHp < 300, 'barricade took damage');
  assert.ok(maxLeakS <= 41.5, `nobody slipped past the standing wall (furthest s ${maxLeakS.toFixed(1)})`);
  assert.equal(w.barricades.length, 0, 'barricade eventually broke');
});

test('act boundary offers a branching road whose oath applies', async () => {
  const store: Record<string, string> = {};
  (globalThis as any).localStorage ??= { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
  const { Game } = await import('../src/game/game');
  const g = new Game();
  g.newRun(11);
  g.run.wave = 6; (g as any).finishWave();
  assert.notEqual(g.run.draft?.[0]?.kind, 'road', 'mid-act spoils are normal');
  g.skipDraft();
  g.run.wave = 7; (g as any).finishWave();
  assert.equal(g.run.phase, 'draft');
  assert.equal(g.run.draft?.[0]?.kind, 'road');
  const idx = g.run.draft!.findIndex((c) => c.kind === 'road');
  const id = (g.run.draft![idx] as { id: string }).id;
  g.chooseDraft(idx);
  assert.equal(g.run.road, id);
  if (id === 'bones') assert.ok(g.run.plan.elites >= 3);
});

test('resonance crystals amplify neighbouring towers', () => {
  const map = generateMap(5);
  const w = new World(map, 5);
  const base: Recipe = { delivery: 'bolt', element: 'fire', mods: [], when: 'none', what: 'nova' };
  const a = w.placeTower(base, 0, 0);
  const d0 = a.stats.damage, r0 = a.stats.rate;
  w.placeTower({ ...base, mods: ['resonator'] } as Recipe, 6, 0);
  assert.equal(a.resonance, 1);
  assert.ok(Math.abs(a.stats.damage - d0 * 1.2) < 1e-6 && Math.abs(a.stats.rate - r0 * 1.1) < 1e-6);
  const far = w.placeTower(base, 40, 0);
  assert.equal(far.resonance ?? 0, 0);
  w.removeTower(w.towers[1].id);
  assert.equal(a.resonance, 0);
  assert.ok(Math.abs(a.stats.damage - d0) < 1e-6);
});

test('militia hold the road, kill foes, fall and respawn', () => {
  const w = new World(generateMap(5), 5);
  w.heroEnabled = false;
  const p = { x: 0, y: 0, z: 0, tx: 0, tz: 0 } as any;
  require_pathPoint(w.map.paths[0], 40, p);
  assert.ok(w.canPost(p.x, p.z));
  const post = w.placePost(p.x, p.z, 200, 40);
  assert.ok(!w.canPost(p.x + 2, p.z));
  for (let k = 0; k < 30; k++) w.spawn(ENEMY_INDEX.goblin, 0, 0, 3, 20 + k * 0.4);
  let kills = 0, died = false, respawned = false, maxS = 0;
  for (let t = 0; t < 60 * 30; t++) {
    w.tick(1 / 30);
    kills = post.soldiers.reduce((s2, so) => s2 + so.kills, 0);
    if (post.soldiers.some((so) => so.respawn > 0)) died = true;
    if (died && post.soldiers.every((so) => so.respawn <= 0)) respawned = true;
    if (t < 5 * 30) for (let i = 0; i < w.eS.length; i++) if (w.eAlive[i] && w.ePath[i] === 0) maxS = Math.max(maxS, w.eS[i]);
  }
  assert.ok(kills > 3, `militia killed ${kills}`);
  assert.ok(maxS < 44, `front held for the first seconds (furthest ${maxS.toFixed(1)})`);
  assert.ok(!died || respawned, 'fallen soldiers return');
});

test('every delivery has its own signature path at each tier', async () => {
  const { specsForTier, SIGNATURE_SPECS } = await import('../src/sim/specs');
  const { compileRecipe } = await import('../src/sim/recipe');
  for (const d of ['bolt', 'cannon', 'beam', 'arc', 'nova', 'mine', 'summon', 'meteor'] as const) {
    for (const tier of [0, 1, 2]) {
      const opts = specsForTier(tier, d);
      assert.equal(opts.length, 3, `${d} tier ${tier}`);
      const sig = opts.find((o) => o.delivery === d)!;
      const s = compileRecipe({ delivery: d, element: 'fire', mods: [], when: 'none', what: 'nova' }, 5, undefined as any);
      const before = JSON.stringify(s);
      sig.apply(s);
      assert.notEqual(JSON.stringify(s), before, `${sig.id} changes stats`);
    }
  }
  assert.equal(SIGNATURE_SPECS.length, 30);
  // a Prism has two paths of its own at each tier and none of the generic ones, which would do nothing for it
  for (const tier of [0, 1, 2]) assert.deepEqual(specsForTier(tier, 'prism').map((o) => o.delivery), ['prism', 'prism']);
});

test('smelters pay gold after each wave and block building', async () => {
  const store: Record<string, string> = {};
  (globalThis as any).localStorage ??= { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
  const { Game } = await import('../src/game/game');
  const g = new Game();
  g.newRun(11);
  g.world.gold = 2000;
  let spot: { x: number; z: number } | null = null;
  for (let x = -60; x < 60 && !spot; x += 3) for (let z = -60; z < 60 && !spot; z += 3) if (g.canPlace(x, z)) spot = { x, z };
  assert.ok(spot && g.placeSmelter(spot.x, spot.z));
  assert.ok(!g.canPlace(spot!.x + 1, spot!.z), 'no tower on top of a smelter');
  const before = g.world.gold;
  g.run.wave = 3; (g as any).finishWave(true);
  assert.equal(g.world.gold - before >= g.smelterIncome(), true);
});

test('heavy foes besiege roadside towers; wrecks are rebuilt', () => {
  const w = new World(generateMap(5), 5);
  w.heroEnabled = false;
  const p = { x: 0, y: 0, z: 0, tx: 0, tz: 0 } as any;
  require_pathPoint(w.map.paths[0], 45, p);
  const t = w.placeTower({ delivery: 'bolt', element: 'fire', mods: [], when: 'none', what: 'nova' }, p.x + p.tz * 2, p.z - p.tx * 2);
  t.disabled = 1e9; // a silent tower so the ogres live
  for (let k = 0; k < 4; k++) w.spawn(ENEMY_INDEX.ogre, 0, 0, 50, 35 + k);
  let wrecked = false;
  for (let s = 0; s < 90 * 30 && !wrecked; s++) { w.tick(1 / 30); wrecked = !!t.wrecked; }
  assert.ok(wrecked, `tower wrecked (hp ${t.hp})`);
  w.repairTowers();
  assert.ok(!t.wrecked && t.disabled === 0 && t.hp === t.maxHp);
});

test('elite and air targeting prefer their prey', () => {
  const w = new World(generateMap(5), 5);
  w.heroEnabled = false;
  const p = { x: 0, y: 0, z: 0, tx: 0, tz: 0 } as any;
  require_pathPoint(w.map.paths[0], 40, p);
  const t = w.placeTower({ delivery: 'bolt', element: 'fire', mods: [], when: 'none', what: 'nova' }, p.x + p.tz * 5, p.z - p.tx * 5);
  w.spawn(ENEMY_INDEX.goblin, 0, 0, 100, 42);
  const elite = w.spawn(ENEMY_INDEX.orc, 0, 1, 100, 38);
  const flyer = w.spawn(ENEMY_INDEX.imp, 0, 0, 100, 37);
  w.tick(1 / 30);
  const pick = (m: typeof t.targetMode) => { t.targetMode = m; return (w as any).pickTarget(t, 40); };
  assert.equal(pick('elite'), elite);
  assert.equal(pick('air'), flyer);
});

test("the Heart's Last Stand fires once when lives fall to 35%", () => {
  const w = new World(generateMap(4), 4);
  w.heroEnabled = false;
  const ids: number[] = [];
  for (let k = 0; k < 12; k++) {
    const i = w.spawn(ENEMY_INDEX.orc, 0, 0, 1, 0);
    w.eX[i] = FORTRESS.x + 10 + (k % 4); w.eZ[i] = FORTRESS.z + 10 + Math.floor(k / 4); ids.push(i);
  }
  w.tick(1 / 30);
  assert.equal(w.lastStandUsed, false, 'no trigger at full lives');
  w.lives = Math.floor(w.maxLives * 0.3);
  w.tick(1 / 30);
  assert.ok(w.lastStandUsed, 'triggered');
  assert.ok(w.frenzyT > 14, 'towers frenzied');
  assert.ok(ids.some((i) => !w.eAlive[i] || w.eHp[i] < w.eMaxHp[i]), 'foes at the gate were blasted');
  w.frenzyT = 0; w.lives = 5; w.tick(1 / 30);
  assert.equal(w.frenzyT, 0, 'only once per run');
});
