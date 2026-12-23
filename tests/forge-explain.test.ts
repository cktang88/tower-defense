// The forge's plain-English layer must say what the sim does. Numbers come from compileRecipe;
// "does nothing" claims are checked by running the real (deterministic) sim with and without the part.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateMap, canBuild, pathPoint } from '../src/sim/map';
import { World } from '../src/sim/world';
import { planWave, launchWave } from '../src/sim/waves';
import { compileRecipe } from '../src/sim/recipe';
import { ENEMY_INDEX } from '../src/sim/enemies';
import { ALL_DELIVERIES, ALL_MODS, RUNES, type Recipe, type ModId } from '../src/sim/components';
import { explain, callouts, netStats, inertReason, partLine, partTag, targetsPerShot, KEYWORDS, ELEMENT_GUIDE, REACTIONS } from '../src/ui/forge-explain';

const R = (o: Partial<Recipe>): Recipe => ({ delivery: 'bolt', element: 'fire', mods: [], when: 'none', what: 'nova', ...o });

test('sentence and flow carry the compiled numbers', () => {
  const r = R({ element: 'lightning', mods: ['split', 'chain'], when: 'kill', what: 'nova' });
  const s = compileRecipe(r);
  const e = explain(r);
  // lightning +1 chain; Conductor sits after Fracture so it rides in the payload
  assert.equal(s.chain, 1);
  assert.match(e.sentence, /^Fires a lightning bolt that pierces 2 enemies, chains to 1 more enemy and splits into 3/);
  assert.match(e.sentence, /copies carry Conductor/);
  assert.match(e.sentence, /on every kill, fires a lightning nova\.$/);
  assert.deepEqual(e.flow.map((f) => f.label), ['Fire', 'Hit', 'Pierce 2', 'Chain 1', 'Split ×3', 'Copies: Conductor', 'On Kill', 'Nova']);

  const v = R({ mods: ['multishot', 'multishot', 'pierce'] });
  const sv = compileRecipe(v);
  assert.equal(sv.projectiles, 5);
  assert.match(explain(v).sentence, /^Fires 5 fire bolts; each bolt pierces 10 enemies; ignores 50% of armour\.$/);
  assert.equal(targetsPerShot(v), 5 * (1 + 10));

  const c = R({ delivery: 'cannon', mods: ['split', 'split'] });
  assert.match(explain(c).sentence, /bursts in a 4\.2m blast and splits into 3, and those split again \(12 copies\)/);
  assert.match(explain(R({ delivery: 'nova', mods: ['lingering'] })).sentence, /^Pulses fire damage in a 9m ring; each pulse leaves 3s of fire ground\.$/);
});

test('part one-liners measure their numbers from compileRecipe', () => {
  assert.equal(partLine('mod', 'split').line, `Breaks into ${compileRecipe(R({ mods: ['split'] })).split} copies on impact (40% damage)${RUNES.again ? '; a heavy enemy alone takes +50%' : ''}`);
  assert.equal(partLine('mod', 'overcharge').line, '+80% damage, −29% fire rate');
  assert.equal(partLine('mod', 'explosive', 'cannon').line, 'Bigger blasts: area 4.2→5.9m');
  assert.equal(partTag('mod', 'multishot'), '+2 shots');
  for (const m of ['split', 'chain', 'pierce', 'bounce', 'explosive', 'lingering', 'vortex'] as ModId[]) for (const k of partLine('mod', m).kws) assert.ok(KEYWORDS[k], `${m} keyword ${k} has a definition`);
});

test('net stats match the compiler, with before→after deltas', () => {
  const a = R({}), b = R({ mods: ['rapid'] });
  const na = netStats(a), nb = netStats(b);
  assert.ok(Math.abs(nb.rate / na.rate - 1.4) < 1e-9);
  assert.ok(Math.abs(nb.hit / na.hit - 0.9) < 1e-9);
  assert.equal(nb.cost - na.cost, 40);
  // evolution +25% (World.recompile)
  const evo = R({ element: 'lightning', mods: ['chain'] });
  assert.ok(Math.abs(netStats(evo).hit - compileRecipe(evo).damage * 1.25) < 1e-9);
  // beams: the compiler's start-of-ramp DPS and the ramp it reaches (tests/dps.test.ts holds both to the sim)
  const beam = R({ delivery: 'beam' }), sb = compileRecipe(beam);
  assert.equal(netStats(beam).dps, sb.dps);
  assert.equal(netStats(beam).rampMax, 4);
  assert.ok(Math.abs(netStats(beam).hit - sb.damage * sb.rate / 10) < 1e-9);
  // a part that does nothing adds no DPS
  const orb = R({ delivery: 'cannon' });
  assert.equal(netStats({ ...orb, mods: ['pierce'] }).dps, netStats(orb).dps);
  assert.ok(netStats({ ...orb, mods: ['chain'] }).dps > netStats(orb).dps, 'Conductor arcs on from blasts');
});

test('combos and warnings', () => {
  const titles = (r: Recipe) => callouts(r).map((c) => c.title);
  assert.ok(titles(R({ element: 'fire', element2: 'frost' })).includes('Steam'));
  assert.ok(titles(R({ element: 'fire', element2: 'poison' })).includes('Flashfire'));
  assert.ok(titles(R({ element: 'frost' })).includes('Needs a hammer'));
  assert.ok(titles(R({ element: 'frost', delivery: 'cannon' })).includes('Shatter'), 'a Siege Orb breaks its own statues');
  assert.ok(titles(R({ element: 'gravity', when: 'hit', what: 'chain' })).includes('Gauss'));
  assert.ok(titles(R({ delivery: 'beam', mods: ['homing'] })).includes('Seeker does nothing'));
  assert.ok(!titles(R({ delivery: 'cannon', mods: ['chain'] })).includes('Conductor does nothing'), 'blasts chain');
  assert.ok(!titles(R({ delivery: 'arc', when: 'hit', what: 'nova' })).some((t) => /never fires/.test(t)), 'zaps roll On Hit');
  assert.ok(titles(R({ when: 'shatter', what: 'nova' })).includes('Needs frozen enemies'));
  assert.ok(titles(R({ mods: ['multishot', 'split'] })).some((t) => /3 shots × 3 copies/.test(t)));
  assert.ok(titles(R({ element: 'lightning' })).includes('Next: Stormgun'));
});

// ---- the "does nothing" table against the live sim --------------------------------------------
function damageDealt(r: Recipe, seconds = 24) {
  const seed = 3, map = generateMap(seed);
  const w = new World(map, seed);
  const p = map.paths[0];
  let spot: { x: number; z: number } | null = null;
  for (let k = 20; k < p.pts.length / 2 && !spot; k += 3) for (const off of [5, -5, 7, -7]) {
    const x = p.pts[k * 2] + off, z = p.pts[k * 2 + 1];
    if (canBuild(map, x, z)) { spot = { x, z }; break; }
  }
  w.placeTower(r, spot!.x, spot!.z);
  launchWave(w, planWave(3, seed));
  for (let t = 0; t < seconds; t += 1 / 30) { w.tick(1 / 30); w.drain(); }
  return w.stats.damage;
}

test('modifiers the forge calls inert change nothing in the sim; working ones do', () => {
  const inert: [Recipe, ModId][] = [
    [R({ delivery: 'beam' }), 'homing'],
    [R({ delivery: 'beam' }), 'bounce'],
    [R({ delivery: 'arc', element: 'lightning' }), 'split'],
    [R({ delivery: 'nova' }), 'multishot'],
    [R({ delivery: 'mine' }), 'pierce'],
  ];
  for (const [r, m] of inert) {
    const withMod = { ...r, mods: [m] };
    assert.ok(inertReason(withMod, m), `${m} on ${r.delivery} is flagged`);
    const base = damageDealt(r);
    assert.ok(base > 0, `${r.delivery} engages the wave`);
    assert.equal(damageDealt(withMod), base, `${m} on ${r.delivery} really does nothing`);
  }
  const live: [Recipe, ModId][] = [[R({}), 'chain'], [R({ delivery: 'cannon' }), 'chain'], [R({ delivery: 'beam' }), 'pierce'], [R({ delivery: 'nova' }), 'explosive']];
  for (const [r, m] of live) {
    const withMod = { ...r, mods: [m] };
    assert.equal(inertReason(withMod, m), null, `${m} on ${r.delivery} is not flagged`);
    assert.notEqual(damageDealt(withMod), damageDealt(r), `${m} on ${r.delivery} changes the fight`);
  }
});

/** a tower beside a packed road: weak foes that die (kill effects) among sturdy ones that show everything else */
function arena(r: Recipe, seconds = 12) {
  const map = generateMap(3), w = new World(map, 3), P = { x: 0, z: 0, tx: 0, tz: 0 };
  w.verbsOff = 127; // this measures modifiers: fire scattering the crowd would hide what they do
  let spot: { x: number; z: number } | null = null, s0 = 60;
  for (; !spot; s0 += 4) for (const off of [5, -5, 6, -6]) {
    pathPoint(map.paths[0], s0, P);
    if (canBuild(map, P.x + P.tz * off, P.z - P.tx * off)) { spot = { x: P.x + P.tz * off, z: P.z - P.tx * off }; break; }
  }
  const t = w.placeTower(r, spot.x, spot.z);
  t.hp = t.maxHp = 1e9; if (t.recipe.delivery === 'beam') t.targetMode = 'first'; // the toughest first would never kill, and some modifiers only work on a kill
  for (let k = 0; k < 40; k++) {
    const e = w.spawn(ENEMY_INDEX[k % 2 ? 'orc' : 'goblin'], 0, 0, 1, s0 - 16 + k * 0.6);
    w.eHp[e] = w.eMaxHp[e] = k < 26 && k % 4 ? 4000 : 60; w.eSpeed[e] = 0.4;
  }
  if (r.delivery === 'boulder') { seconds *= 3; const e = w.spawn(ENEMY_INDEX.ogre, 0, 0, 1, s0 - 18); w.eHp[e] = w.eMaxHp[e] = 4e4; w.eSpeed[e] = 0.4; } // one every 9 seconds, and some modifiers only work on who is too heavy to throw
  if (r.delivery === 'wrecker') { seconds *= 4; const o = w.wreckers.lineOf(t)!, e = w.spawn(ENEMY_INDEX.ogre, 0, 0, 1, o.s); w.eHp[e] = w.eMaxHp[e] = 4e5; w.eSpeed[e] = 0.1; } // one pass every 2 seconds, and Ricochet only works on who is as heavy as an ogre
  if (r.delivery === 'spring') seconds *= 6; // one throw every 7 seconds, and some modifiers only work on every fourth
  if (r.delivery === 'harpoon') seconds *= 5; // one shot every 4 seconds
  for (let k = 0; k < seconds * 30; k++) { w.tick(1 / 30); w.drain(); }
  return w.stats.damage;
}

test('no silent duds: on every weapon each modifier either changes the fight or is flagged as doing nothing', () => {
  const wrong: string[] = [];
  for (const d of ALL_DELIVERIES) {
    if (d === 'prism') continue; // a lens fires nothing itself: tests/refraction.test.ts
    const base = arena(R({ delivery: d }));
    assert.ok(base > 0, `${d} fights`);
    for (const m of ALL_MODS) {
      if (m === 'resonator' && RUNES.resonance) continue; // it helps the neighbours and costs its own tower nothing: tests/runes.test.ts
      if (m === 'catalyst' && RUNES.catalyst) continue; // it waits for a second affliction: tests/runes.test.ts
      const r = R({ delivery: d, mods: [m] }), same = arena(r) === base, flagged = !!inertReason(r, m);
      if (same !== flagged) wrong.push(`${d}+${m}: ${same ? 'does nothing but is not flagged' : 'flagged as inert but works'}`);
    }
  }
  assert.deepEqual(wrong, []);
});

test('every element says in one plain sentence what it does, where to build it and what it cannot do', () => {
  for (const [e, g] of Object.entries(ELEMENT_GUIDE)) {
    assert.ok(g.does.length <= 80, `${e}: "${g.does}" is ${g.does.length} characters`);
    assert.ok(/^(Build|Aim) (it|one) /.test(g.spot) && g.weak.length > 10, e);
    for (const k of g.kws) assert.ok(KEYWORDS[k], `${e}: ${k}`);
    assert.ok(callouts(R({ element: e as Recipe['element'] })).some((c) => c.title === 'Where to build'), e);
  }
  for (const q of REACTIONS) assert.ok(KEYWORDS[q.kw], q.kw);
});

test('Mitosis on a Familiar Kiln says the same in the sentence, in the flow and on the rune', () => {
  const e = explain({ delivery: 'summon', element: 'fire', mods: ['duplicate'], when: 'none', what: 'nova' } as Recipe), all = JSON.stringify(e);
  assert.match(all, /split in two when they kill/); assert.doesNotMatch(all, /after two hits|Two hits/);
});
