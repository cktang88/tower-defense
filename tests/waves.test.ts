// Themed lanes: what the preview promises is what marches, and element choice stays a per-road question.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { equipShare, equipWave, answersTo, HELD_THEMES, planWave, airShare, AIR, refreshLanes, provoke, nextMenace, menaceMul, MENACE, waveCount, LANE_THEMES, laneResists, TOTAL_WAVES, type LaneThemeId, PUSH, gathering } from '../src/sim/waves';
import { Game } from '../src/game/game';
import { LAYOUTS, generateMap } from '../src/sim/map';
import { World } from '../src/sim/world';
import { TRAIT_BULWARK } from '../src/sim/surface';
import { ENEMY_INDEX, ENEMY_TYPES, AFFIX } from '../src/sim/enemies';
import { flightLines } from '../src/render/fx/flight';
import { MAX_DANGER } from '../src/game/danger';
import { MASTERS } from '../src/game/meta';
import { ALL_ELEMENTS, type ElementId } from '../src/sim/components';

const SEEDS = Array.from({ length: 24 }, (_, i) => i + 2);

test('lanes account for every body, and a themed road is mostly its own kind', () => {
  // the companies of the harder horde come on every road, whatever its theme, so its own kind is counted in the horde without them
  for (const seed of SEEDS) for (const roads of [2, 3]) for (let n = 1; n <= TOTAL_WAVES; n++) for (const calm of [true, false]) {
    const p = planWave(n, seed, 0, roads, false, undefined, calm);
    assert.equal(p.lanes.length, roads); assert.equal(!!p.companies, !calm && n >= PUSH.from);
    assert.ok(p.groups.every((g) => g.path < roads), 'nobody is sent down a road the map lacks');
    assert.equal(p.lanes.reduce((s, l) => s + l.bodies, 0), p.total);
    assert.equal(p.lanes.filter((l) => l.main).length, 1);
    for (const l of p.lanes) {
      if (!l.theme) { assert.equal(l.count, l.bodies); continue; }
      const kinds = LANE_THEMES[l.theme].kinds;
      const own = p.groups.filter((g) => g.path === l.path && (g.kind in kinds || (LANE_THEMES[l.theme!].cls === 'flyers' && g.hpMul !== undefined && !p.boss))) /* with those of the flock who walk */.reduce((s, g) => s + g.count, 0);
      if (calm) assert.ok(own / l.bodies >= 0.6, `wave ${n} seed ${seed}: ${own}/${l.bodies} of ${l.name} are its own`);
    }
  }
});

test('themes and mixed hosts share the run, and every theme turns up', () => {
  const seen = new Set<LaneThemeId>();
  for (const seed of SEEDS) {
    let themed = 0, mixed = 0;
    for (let n = 1; n <= TOTAL_WAVES; n++) for (const l of planWave(n, seed).lanes) { if (l.theme) { themed++; seen.add(l.theme); } else mixed++; }
    assert.ok(themed >= 20 && mixed >= 20, `seed ${seed}: ${themed} themed roads, ${mixed} mixed`);
    for (const n of [1, 2, 7, 14, 21]) assert.ok(planWave(n, seed).lanes.every((l) => !l.theme), `wave ${n} is mixed`);
  }
  for (const id of HELD_THEMES) assert.ok(!seen.has(id), `${id} is held back`);
  assert.equal(seen.size, Object.keys(LANE_THEMES).length - HELD_THEMES.size);
});

test('one wave per later act sends undead, flyers and heavies down separate roads', () => {
  for (const seed of SEEDS) for (const n of [11, 18]) {
    assert.deepEqual(planWave(n, seed).lanes.map((l) => LANE_THEMES[l.theme!].cls).sort(), ['flyers', 'heavies', 'undead']);
  }
  // two themed roads never ask the same question
  for (const seed of SEEDS) for (const n of [3, 6, 10, 13, 17, 20]) {
    const cls = planWave(n, seed).lanes.filter((l) => l.theme).map((l) => LANE_THEMES[l.theme!].cls);
    assert.equal(new Set(cls).size, cls.length);
  }
});

test('where the hosts share one road, a wave takes one theme everywhere', () => {
  for (const seed of SEEDS) for (let n = 1; n <= TOTAL_WAVES; n++) {
    assert.equal(new Set(planWave(n, seed, 0, 3, true).lanes.map((l) => l.theme)).size, 1);
    assert.equal(planWave(n, seed, 0, 1).lanes.length, 1);
  }
});

test('the opening is a swarm on every seed', () => {
  for (const seed of SEEDS) for (let n = 1; n <= 5; n++) {
    const p = planWave(n, seed);
    assert.ok(p.total >= 60, `wave ${n} seed ${seed}: ${p.total} bodies (curve ${waveCount(n)})`);
  }
});

test('the preview knows which elements a road shrugs off', () => {
  const lane = (theme: LaneThemeId | null) => laneResists({ path: 0, theme, name: '', kind: theme && (Object.keys(LANE_THEMES[theme].kinds)[0] as 'orc'), count: 1, bodies: 1, fliers: 0, bulwarks: 0, censers: 0, main: false, headline: '' }).sort();
  assert.deepEqual(lane('bone'), ['frost', 'poison']);
  assert.deepEqual(lane('wings'), ['fire']);
  assert.deepEqual(lane('hex'), ['arcane', 'frost', 'poison']);
  assert.deepEqual(lane('tide'), []);
  assert.deepEqual(lane(null), []);
});

test('the flight lines are the way fliers really go', () => {
  for (const layout of [0, 7]) {
    const map = generateMap(5, 'barrows', layout), w = new World(map, 5);
    // the first wave with a flier host
    const p = Array.from({ length: 300 }, (_, k) => planWave(8 + (k % 13), 2 + Math.floor(k / 13), 0, map.paths.length)).find((q) => q.lanes.some((l) => l.fliers > l.bodies / 2))!;
    const lines = flightLines(map, p);
    assert.ok(lines.length > 0);
    const lane = p.lanes.find((l) => l.fliers > l.bodies / 2)!;
    const i = w.spawn(ENEMY_INDEX.imp, lane.path);
    let off = 0;
    for (let t = 0; t < 20 && w.eAlive[i]; t += 0.05) {
      w.tick(0.05); w.drain();
      let d = 1e9;
      for (const s of lines) { // to the nearest point of the piece, however long the pieces are
        const dx = s.x1 - s.x0, dz = s.z1 - s.z0, k = Math.max(0, Math.min(1, ((w.eX[i] - s.x0) * dx + (w.eZ[i] - s.z0) * dz) / (dx * dx + dz * dz)));
        d = Math.min(d, Math.hypot(s.x0 + dx * k - w.eX[i], s.z0 + dz * k - w.eZ[i]));
      }
      off = Math.max(off, d);
    }
    assert.ok(off < 7, `an imp strays ${off.toFixed(1)} m from its line`);
  }
});

test('a road carrying gear against an element says so', () => {
  const p = planWave(9, 5);
  const g = p.groups.find((x) => x.path === 1 && x.count > 5)!;
  g.equip = 1; // ELEMENT_INDEX.fire + 1
  refreshLanes(p);
  assert.deepEqual(p.lanes[1].equipped, { element: 'fire', count: g.count });
  assert.equal(p.lanes[0].equipped, undefined);
});

test('no early wave is mostly fliers', () => {
  for (const seed of SEEDS) for (const [roads, byWave] of [[2, false], [3, false], [3, true]] as const) for (let n = 1; n <= 5; n++) {
    const p = planWave(n, seed, 0, roads, byWave), f = p.lanes.reduce((s, l) => s + l.fliers, 0);
    assert.ok(f <= p.total * 0.5, `wave ${n} seed ${seed}: ${f} of ${p.total} fly`);
  }
});

test('shield-walls are on one road at most, not every wave, and named in the preview; companies bring some to any road', () => {
  for (const seed of SEEDS) for (let n = PUSH.from; n <= TOTAL_WAVES; n++) { // one of the five companies is a wall with fast ones behind it: it is counted on its road like the others
    const p = planWave(n, seed); for (const l of p.lanes) assert.equal(l.bulwarks, p.groups.filter((g) => g.path === l.path && g.equip === TRAIT_BULWARK).reduce((s, g) => s + g.count, 0));
  }
  for (const seed of SEEDS) {
    let waves = 0;
    for (let n = 1; n <= TOTAL_WAVES; n++) {
      const p = planWave(n, seed, 0, 3, false, new Set(), true), walled = p.lanes.filter((l) => l.bulwarks > 0);
      assert.ok(walled.length <= 1, `wave ${n} seed ${seed}: ${walled.length} walled roads`);
      assert.ok(n >= 5 || !walled.length);
      const smoky = p.lanes.filter((l) => l.censers > 0);
      assert.ok(smoky.length <= 1 && (n >= 9 || !smoky.length), `wave ${n} seed ${seed}: ${smoky.length} smoky roads`);
      assert.ok(!smoky.length || !smoky[0].bulwarks, 'never both on one road');
      if (walled.length) { waves++; assert.ok(walled[0].bulwarks / walled[0].bodies > 0.03 && walled[0].bulwarks / walled[0].bodies < 0.3, `${n}/${seed}: ${walled[0].bulwarks} of ${walled[0].bodies}`); }
    }
    assert.ok(waves >= 2 && waves <= 8, `seed ${seed}: ${waves} walled waves`);
  }
});

test('no siege units before their act', () => {
  for (const seed of SEEDS) for (let n = 1; n <= 12; n++) for (const g of planWave(n, seed).groups) {
    assert.ok(g.kind !== 'ogre' || n >= 8, `wave ${n} seed ${seed}: an ogre in act 1`);
    assert.ok(g.kind !== 'juggernaut', `wave ${n} seed ${seed}: a juggernaut`);
  }
});

test('the larger waves of Danger reach the lane preview', () => {
  const g = new Game();
  g.newRun(5, { danger: MAX_DANGER, layout: 4 });
  const plan = g.planFor(10, 5);
  assert.equal(plan.lanes.length, g.map.paths.length);
  assert.equal(plan.lanes.reduce((s, l) => s + l.bodies, 0), plan.total);
});

test("the layout's hp multiplier survives into the wave", () => {
  for (const layout of LAYOUTS.keys()) {
    const g = new Game();
    g.newRun(5, { layout });
    g.startWave();
    assert.ok(Math.abs(g.world.diff.hp - LAYOUTS[layout].hpMul * (PUSH.maps[layout] ?? 1)) < 1e-9, `${LAYOUTS[layout].name}: ${g.world.diff.hp}`);
  }
});

test('Menace: flawless waves call up more heavies in gear, up to a cap per act, and the purse stays put', () => {
  assert.equal(nextMenace(4, 9, 0, 0, 100), MENACE.on ? 4 : 0);
  MENACE.on = true;
  for (let n = 1; n < MENACE.from; n++) assert.equal(nextMenace(0, n, 0, 0, 100), 0, 'the opening is never held against anyone');
  assert.equal(nextMenace(3, 9, 0, 0, 100), 4);
  assert.equal(nextMenace(4, 9, 6, 19, 100), 4, 'a leak alone does not lower it');
  assert.equal(nextMenace(4, 9, 9, 30, 100), 3, 'and a disaster lowers it by one');
  for (const [act, last] of [[0, 6], [1, 13], [2, 20], [3, 40]]) assert.equal(nextMenace(12, last - 1, 0, 0, 100), MENACE.caps[act], `act ${act + 1} cap`);
  const gold = (p: ReturnType<typeof planWave>) => p.goldMul * p.groups.reduce((s, g) => s + g.count * ENEMY_TYPES[ENEMY_INDEX[g.kind]].gold, 0);
  const heavies = (p: ReturnType<typeof planWave>) => p.groups.filter((g) => g.hpMul === undefined && ((g.siege && g.kind === 'ogre') || g.affix & AFFIX.champion));
  for (const n of [5, 12, 21]) {
    const a = planWave(n, 5), b = planWave(n, 5);
    provoke(b, 6, 2);
    const count = (p: typeof a) => heavies(p).reduce((s, g) => s + g.count, 0);
    assert.ok(Math.abs(count(b) / count(a) - menaceMul(6)) < 0.4, `wave ${n}: ${count(a)} -> ${count(b)}`);
    assert.ok(Math.abs(gold(b) / gold(a) - 1) < 1e-6);
    assert.equal(b.groups.filter((g) => g.kind === 'boss').length, a.groups.filter((g) => g.kind === 'boss').length);
    const geared = heavies(b).filter((g) => g.equip === 2).reduce((s, g) => s + g.count, 0), extra = count(b) - count(a);
    assert.ok(geared >= extra / 2 && geared <= extra / 2 + heavies(a).length, `half the ${extra} extras in gear: ${geared}`);
  }
});

test('one element left by bans: no gear against it, and every draft offers a second', () => {
  const g = new Game() as any;
  for (let seed = 2; seed < 14; seed++) {
    g.newRun(seed, { layout: 0 });
    for (const e of ['fire', 'frost']) { g.run.unlocked.delete(`element:${e}`); g.run.banned.push(`element:${e}`); }
    assert.deepEqual(g.usableElements(), ['lightning']);
    g.world.adaptive[ALL_ELEMENTS.indexOf('lightning')] = 0.5; g.run.menace = 5; g.run.wave = 10;
    assert.ok(g.planFor(11, seed).groups.every((q: any) => q.equip !== ALL_ELEMENTS.indexOf('lightning') + 1), 'no gear without an answer');
    const cards = g.rollSpoils(0), offer = cards.find((c: any) => c.kind === 'part' && c.id.startsWith('element:'));
    assert.ok(offer && !g.run.banned.includes(offer.id), `seed ${seed}: ${JSON.stringify(cards)}`);
    g.run.unlocked.add(offer.id);
    assert.ok(g.planFor(11, seed).groups.some((q: any) => q.equip === ALL_ELEMENTS.indexOf('lightning') + 1), 'and with one, the gear returns');
  }
});

test('gear is learnt on a handful before it can end a run, and there is always something else to build', () => {
  assert.ok(equipShare(0.1, 1) < 0.16 && equipShare(0.5, 1) <= 0.2, 'act 1 shows it');
  assert.ok(equipShare(0.1, 2) < equipShare(0.5, 2) && equipShare(0.5, 2) <= 0.4);
  assert.equal(equipShare(0.5, 3), 0.5);
  for (const seed of SEEDS) for (const el of ['fire', 'frost', 'lightning'] as const) for (const road of [0, 1, 2]) {
    const p = planWave(4, seed);
    equipWave(p, el, equipShare(0.1, 1), road); refreshLanes(p);
    assert.ok((p.lanes[road].equipped?.count ?? 0) <= 14, `wave 4 seed ${seed}: ${p.lanes[road].equipped?.count} geared foes`);
  }
  // every Master starts with an element the gear does not cover, whichever one they lean on
  for (const m of MASTERS) {
    const g = new Game();
    g.newRun(5, { loadout: { master: m.id, keepsakes: [] } });
    const has = (e: ElementId) => g.run.unlocked.has(`element:${e}`) && !g.run.banned.includes(`element:${e}`);
    for (const el of ALL_ELEMENTS.filter(has)) {
      const p = planWave(9, 5, 0, g.map.paths.length);
      equipWave(p, el, 0.4, 0); refreshLanes(p);
      for (const l of p.lanes.filter((q) => q.equipped)) assert.ok(answersTo(p, { ...l, theme: null, kind: null }, has).length > 0, `${m.id} leaning on ${el} has no second element`);
    }
  }
});

test('the last three in ten of a wave run, faster the fewer they are, and cold holds them half as well', () => {
  const pace = (left: number, chill = 0) => {
    const w = new World(generateMap(3), 3);
    const ids = Array.from({ length: 400 }, (_, k) => w.spawn(ENEMY_INDEX.orc, 0, 0, 1, 20 + k * 0.15));
    (w as any).host = 1000; // of a thousand
    for (const i of ids.slice(left)) w.hurt(i, 1e9, 'arcane', 0, false, 0);
    const i = ids[0]; for (let k = 0; k < 40; k++) { w.eChill[i] = chill; w.tick(1 / 40); }
    const from = w.eS[i]; for (let k = 0; k < 80; k++) { w.eChill[i] = chill; w.tick(1 / 40); }
    return (w.eS[i] - from) / 2;
  };
  const whole = pace(400), few = pace(100), last = pace(1);
  assert.ok(few > whole * 1.4 && last > few * 1.2 && last < whole * 2.6, `whole ${whole.toFixed(1)}, 100 left ${few.toFixed(1)}, last ${last.toFixed(1)} m/s`);
  assert.ok(pace(1, 9) / last > 0.6 && pace(400, 9) / whole < 0.4, `chilled: ${(pace(1, 9) / last).toFixed(2)} of its pace at the end, ${(pace(400, 9) / whole).toFixed(2)} before`);
});

test('companies: four times a wave every road sends one at the same moment, never on a first siege or before wave 8', () => {
  PUSH.on = false; const calm = [7, 8, 13].map((n) => planWave(n, 5).total);
  PUSH.on = true;
  try {
    assert.equal(planWave(7, 5).total, calm[0]);
    assert.equal(planWave(8, 5, 0, 3, false, undefined, true).companies, undefined); // a first siege
    for (const seed of [2, 5, 11]) for (const roads of [2, 3]) for (const n of [9, 13, 16, 20]) {
      const p = planWave(n, seed, 0, roads), starts = new Map<number, Set<number>>();
      for (const g of p.groups) { const s = starts.get(g.start) ?? new Set(); s.add(g.path); starts.set(g.start, s); }
      assert.ok([...starts.values()].filter((s) => s.size === roads).length >= 4, `wave ${n}: four moments on all ${roads} roads`);
      assert.equal(p.lanes.reduce((s, l) => s + l.bodies, 0), p.total);
    }
  } finally { PUSH.on = true; }
});

test('scouts: a kind that comes in force is announced two waves ahead, and never on a first siege', () => {
  PUSH.scouts = true;
  try {
    let told = 0;
    for (const seed of [2, 5, 11, 13]) for (let n = 6; n <= TOTAL_WAVES; n++) {
      const q = gathering(n, seed); if (!q) continue;
      const early = planWave(n - 2, seed), soon = planWave(n - 1, seed);
      assert.ok(soon.gathers?.some((o) => o.kind === q.kind), `seed ${seed} wave ${n}: ${q.kind}`);
      assert.ok(early.gathers?.some((o) => o.kind === q.kind));
      assert.equal(planWave(n - 1, seed, 0, 3, false, undefined, true).gathers, undefined);
      told++;
    }
    assert.ok(told > 5 && told < 40, `${told}`);
  } finally { PUSH.scouts = false; }
});

test('at most half of what a wave can cost comes through the air, and in waves 7 and 8 from the same single side', () => {
  for (const L of [[2, true], [2, false], [3, true], [3, false]] as const) for (let s = 0; s < 40; s++) for (let n = 1; n <= TOTAL_WAVES; n++) {
    const p = planWave(n, 1000 + s * 577, 0, L[0], L[1]);
    assert.ok(airShare(p) <= 0.5 + 1e-9, `${L} seed ${s} wave ${n}: ${airShare(p)}`);
    if (n === 8) { const from = p.lanes.filter((l) => l.fliers); assert.equal(from.length, 1); assert.deepEqual(from.map((l) => l.path), planWave(7, 1000 + s * 577, 0, L[0], L[1]).lanes.filter((l) => l.fliers).map((l) => l.path)); }
  }
});
test('who is taken out of the air walks: as many lives, as much health', () => {
  const sum = (p: ReturnType<typeof planWave>) => p.groups.reduce((a, g) => { const d = ENEMY_TYPES[ENEMY_INDEX[g.kind]]; return [a[0] + g.count * d.lives, a[1] + g.count * d.hp * (g.hpMul ?? p.hpMul)]; }, [0, 0]);
  const was = AIR.share;
  try {
    for (const [n, seed] of [[10, 468841], [17, 127278]]) {
      AIR.share = 1; const flown = sum(planWave(n, seed, 0, 2, true)); AIR.share = was; const p = planWave(n, seed, 0, 2, true), now = sum(p);
      assert.ok(p.groups.some((g) => g.kind === 'skeleton' && g.hpMul !== undefined)); assert.equal(now[0], flown[0]); assert.ok(Math.abs(now[1] / flown[1] - 1) < 1e-6);
    }
  } finally { AIR.share = was; }
});
