// Spring Plate: whom it throws, how far and where to, that a throw never helps anybody to the gate, and what the runes do (src/sim/spring.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world';
import { generateMap, canBuild, heightAt, pathPoint, type MapData } from '../src/sim/map';
import { ENEMY_INDEX, ENEMY_TYPES, type EnemyKind } from '../src/sim/enemies';
import { ALL_ELEMENTS, ALL_MODS, ALL_WHAT, ALL_WHEN, type ModId, type Recipe } from '../src/sim/components';
import { INERT } from '../src/sim/inert';
import { handThrow, turnWay, type Hand } from '../src/game/hand';
import type { Game } from '../src/game/game';
import { PLATE, flies, nextTurn, plateSpot, reachOf, waysFrom, type Throw } from '../src/sim/spring';

const P = { x: 0, z: 0, tx: 0, tz: 0 };
const R = (o: Partial<Recipe> = {}): Recipe => ({ delivery: 'spring', element: 'arcane', mods: [], when: 'none', what: 'nova', ...o });
const maps = Array.from({ length: 8 }, (_, l) => generateMap(3, 'barrows', l)), map = maps[0], none = () => false;
function* spots(m: MapData, step: number) {
  for (let x = -80; x <= 80; x += step) for (let z = -60; z <= 84; z += step) if (canBuild(m, x, z)) { const y = heightAt(m, x, z), at = plateSpot(m, x, y, z, 11, none); if (at) yield { x, y, z, at }; }
}
/** a tower whose plate throws the way `want` asks for */
function plate(r: Recipe = R(), want = (c: Throw) => c.turn === 0 && !c.far.gone && c.far.back > 8, m = map, seed = 5) {
  for (const s of spots(m, 6)) {
    const c = waysFrom(m, s.at, 13).find(want);
    if (!c || c.s < 30) continue;
    const w = new World(m, seed), t = w.placeTower(r, s.x, s.z)!;
    t.way = c.key;
    return { w, t, c: w.plates.throwOf(t)! };
  }
  throw new Error('no such spot');
}
/** they stand on the plate, or `from` metres before it */
function put(w: World, c: Throw, kind: EnemyKind, n = 1, from = 0, hpMul = 200) {
  const p = w.map.paths[c.path];
  return Array.from({ length: n }, (_, k) => {
    const s = c.s - from + ((k % 3) - 1) * 0.6, i = w.spawn(ENEMY_INDEX[kind], c.path, 0, hpMul, s);
    pathPoint(p, s, P); const off = ((k * 7) % 5) * 0.5 - 1;
    w.eX[i] = P.x - P.tz * off; w.eZ[i] = P.z + P.tx * off; w.eY[i] = c.y; w.eBuried[i] = 0; w.eTimer[i] = 30; w.eLane[i] = off;
    return i;
  });
}
interface Trip { high: number; far: number; flew: boolean; air: number }
/** runs, and tells how each of them flew the first time */
function watch(w: World, ids: number[], secs = 4, each?: () => void): Trip[] {
  const out = ids.map((i) => ({ high: 0, far: 0, flew: false, air: 0, x: w.eX[i], z: w.eZ[i], y: w.eY[i], was: false, done: false }));
  for (let k = 0; k < secs * 60; k++) {
    w.tick(1 / 60); each?.();
    ids.forEach((i, q) => {
      const o = out[q];
      if (o.done) return;
      if (w.eAir[i]) { o.was = o.flew = true; o.air += 1 / 60; o.high = Math.max(o.high, w.eY[i] - o.y); } else if (!o.was) { o.x = w.eX[i]; o.z = w.eZ[i]; o.y = w.eY[i]; } else o.done = true;
      if (o.was) o.far = Math.hypot(w.eX[i] - o.x, w.eZ[i] - o.z);
    });
  }
  return out;
}
const slow = (w: World, ids: number[]) => { for (const i of ids) w.eSpeed[i] = 0.2; return ids; };
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
/** one throw of these; the plate is the only thing that hurts */
const thrown = (kind: EnemyKind, n: number, r = R(), want?: (c: Throw) => boolean) => { const { w, c, t } = plate(r, want), ids = slow(w, put(w, c, kind, n)), v = watch(w, ids, 3.5); return { v, w, t, c, ids, far: mean(v.map((o) => o.far)), high: mean(v.map((o) => o.high)) }; };

test('light ones fly high and far, brutes less, ogres hop, a Juggernaut and a Warlord barely lift, and nobody on foot is immune', () => {
  const g = thrown('goblin', 5), s = thrown('skeleton', 4), o = thrown('orc', 3), ogre = thrown('ogre', 1), jug = thrown('juggernaut', 1), boss = thrown('boss', 1);
  assert.ok(g.high > 5 && g.far > 9, `goblins ${g.high.toFixed(1)} m up, ${g.far.toFixed(1)} m far`);
  for (const [a, b, what] of [[g, s, 'skeletons'], [s, o, 'brutes'], [o, ogre, 'ogre'], [ogre, jug, 'Juggernaut']] as const) assert.ok(a.high > b.high && a.far > b.far, `${what}: ${b.high.toFixed(1)} up, ${b.far.toFixed(1)} far after ${a.high.toFixed(1)} and ${a.far.toFixed(1)}`);
  assert.ok(ogre.high > 1 && ogre.high < 2.5 && ogre.far > 2.4, `an ogre hops: ${ogre.high.toFixed(1)} up, ${ogre.far.toFixed(1)} far`);
  assert.ok(jug.high < 1.2 && boss.high < 0.8, 'the heaviest barely leave the ground');
  for (const [v, what] of [[jug, 'Juggernaut'], [boss, 'Warlord']] as const) assert.ok(v.v[0].flew && v.far >= 0.19 * 13 * 0.8, `${what} moves a fifth of the way: ${v.far.toFixed(1)}`);
  for (const k of Object.keys(ENEMY_INDEX) as EnemyKind[]) assert.ok(flies(ENEMY_TYPES[ENEMY_INDEX[k]].mass) >= PLATE.min, k);
});

test('whoever is thrown takes damage, and so does whoever he falls on; flyers pass over it', () => {
  const { w, c, t } = plate(), ids = slow(w, put(w, c, 'goblin', 4));
  const p = w.map.paths[c.path], there = Array.from({ length: 12 }, (_, k) => { const s = c.s - 9 - k * 0.7, i = w.spawn(ENEMY_INDEX.goblin, c.path, 0, 200, s); pathPoint(p, s, P); w.eX[i] = P.x; w.eZ[i] = P.z; w.eSpeed[i] = 0; return i; });
  watch(w, ids, 3);
  for (const i of ids) assert.ok(w.eDmgTaken[i] >= t.stats.damage * 0.9, 'slam and fall');
  assert.ok(there.some((i) => w.eDmgTaken[i] > 0), 'somebody below was hit');
  const f = plate(), fly = put(f.w, f.c, 'imp', 6); f.w.tick(1 / 60);
  for (const i of fly) assert.ok(f.w.aloft(i));
  watch(f.w, fly, 1); assert.equal(f.t.shotCounter, 0, 'flyers do not set it off');
});

test('it waits for enough of them: a lone goblin walks over it, three set it off, an ogre at once', () => {
  const shots = (kind: EnemyKind, n: number, secs: number) => { const { w, c, t } = plate(); t.cooldown = 0; slow(w, put(w, c, kind, n)); watch(w, [], secs); return t.shotCounter; };
  for (const [kind, n, secs, want] of [['goblin', 1, 3, 0], ['goblin', 2, 3, 0], ['goblin', 4, 1, 1], ['orc', 1, 1, 1], ['ogre', 1, 0.25, 1]] as const) assert.equal(shots(kind, n, secs), want, `${n} ${kind}`);
});

test('the more stand on it, the shorter the throw; a counterweight lifts more', () => {
  const few = thrown('goblin', 6).far, many = thrown('goblin', 30).far, more = thrown('goblin', 30, R({ mods: ['giant'] })).far;
  assert.ok(many < 0.75 * few, `${many.toFixed(1)} against ${few.toFixed(1)}`);
  assert.ok(more > 1.2 * many, `${more.toFixed(1)} with Colossus`);
});

test('every way it offers, on every map: nobody on foot comes down nearer to the gate, and most places have several', () => {
  let n = 0, single = 0, lost = 0;
  for (const m of maps) for (const s of spots(m, 17)) {
    const all = waysFrom(m, s.at, 13); n++;
    if (all.length < 2) single++;
    for (const c of all.filter((_, k) => k % 2 === n % 2)) {
      const w = new World(m, 7), t = w.placeTower(R(), s.x, s.z)!, h = w as unknown as { toGate(i: number): number }; t.way = c.key;
      const on = w.plates.throwOf(t)!; assert.equal(on.key, c.key, 'it throws the way that was chosen');
      const ids = [...put(w, on, 'goblin', 2), ...put(w, on, 'orc', 1), ...put(w, on, 'ogre', 1)], was = ids.map((i) => h.toGate(i)), air = ids.map(() => 0);
      for (let k = 0; k < 150; k++) {
        w.tick(1 / 60);
        ids.forEach((i, q) => {
          if (w.eAir[i]) air[q] = 1; else if (air[q] === 1) { air[q] = 2; const near = was[q] - h.toGate(i); assert.ok(near < PLATE.gain + 3.5, `layout ${maps.indexOf(m)} at ${c.s.toFixed(0)}, turn ${c.turn}: ${ENEMY_TYPES[w.eType[i]].kind} ${near.toFixed(1)} m nearer; shown ${c.far.back.toFixed(1)}, ${c.near.back.toFixed(1)}`); }
          if (air[q] < 2 && !w.eAir[i]) was[q] = h.toGate(i);
          if (!w.eAlive[i] && w.eY[i] < -5) lost++;
        });
      }
    }
  }
  assert.ok(n > 40, `${n} places`); assert.ok(single < 0.25 * n, `${single} of ${n} places have one way or none`);
  void lost;
});

test('over an edge: the light ones are gone, an ogre and a Warlord hop back up the road instead', () => {
  const edge = (c: Throw) => c.far.gone && c.near.gone;
  let found: ReturnType<typeof plate> | null = null, m = map;
  for (m of maps) { try { found = plate(R(), edge, m); break; } catch { /* no gorge beside this one's roads */ } }
  assert.ok(found, 'some map has a road beside a gorge');
  const g = put(found!.w, found!.c, 'goblin', 4); watch(found!.w, g, 5);
  assert.ok(g.filter((i) => !found!.w.eAlive[i]).length >= 3, 'goblins fall into it');
  for (const kind of ['ogre', 'juggernaut', 'boss'] as const) {
    const { w, c } = plate(R(), edge, m), [i] = put(w, c, kind), s = w.eS[i]; const [o] = watch(w, [i], 2);
    assert.ok(o.flew && w.eAlive[i] && w.eS[i] < s + 1, `${kind} stays on the road`);
  }
});

test('nobody is stranded: whoever lives through it walks on', () => {
  for (const turn of [0, 1, 2, 6, 7]) for (const m of maps.slice(0, 4)) {
    let o: ReturnType<typeof plate>; try { o = plate(R(), (c) => c.turn === turn && !c.far.gone && !c.near.gone, m); } catch { continue; }
    const { w, t, c } = o, ids = (['goblin', 'skeleton', 'shaman', 'orc', 'burrower', 'ogre', 'goblin'] as const).flatMap((k) => put(w, c, k)); watch(w, ids, 3.5); t.disabled = 1e9;
    const at = ids.map((i) => (w as unknown as { toGate(i: number): number }).toGate(i)); watch(w, ids, 14);
    ids.forEach((i, k) => { if (w.eAlive[i]) assert.ok((w as unknown as { toGate(i: number): number }).toGate(i) < at[k] - 4, `turn ${turn}, layout ${maps.indexOf(m)}: ${ENEMY_TYPES[w.eType[i]].kind} stands still`); });
  }
});

test('plates never lie on each other, and one that cannot lie anywhere throws nobody', () => {
  const w = new World(map, 1), at: [number, number][] = [];
  for (const s of spots(map, 4)) if (at.length < 25 && w.towers.every((o) => Math.hypot(o.x - s.x, o.z - s.z) > 3.9)) { const o = w.placeTower(R(), s.x, s.z)!, p = w.plates.platesOf(o)[0]; if (p) at.push([p.x, p.z]); else assert.equal(w.plates.throwOf(o), null); }
  assert.ok(at.length > 14, `${at.length} plates`);
  at.forEach((a, k) => at.slice(k + 1).forEach((b) => assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) > PLATE.apart - 0.4, `${Math.hypot(a[0] - b[0], a[1] - b[1]).toFixed(1)} m between two`)));
});

test('Volley on a bend: every plate of the row keeps the same rule, and the hand shows them all', () => {
  let rows = 0;
  for (const m of maps) for (const s of spots(m, 21)) {
    const w = new World(m, 2), t = w.placeTower(R({ mods: ['multishot', 'multishot'] }), s.x, s.z)!, ps = w.plates.platesOf(t), ts = w.plates.throwsOf(t);
    assert.equal(ps.length, ts.length); if (ps.length > 1) rows++;
    for (const c of ts) assert.ok((c.far.gone || c.far.back > -PLATE.gain) && (c.near.gone || c.near.back > -PLATE.gain));
    const g = { world: new World(m, 2), run: { blueprints: [t.recipe] }, compile: () => t.stats } as unknown as Game;
    assert.equal(handThrow(g, { placing: 0 } as Hand, t.x, t.y, t.z)!.throws.length, ts.length);
  }
  assert.ok(rows > 10, `${rows} rows`);
});

test('it is turned: in the hand, standing, and it keeps its place when a rune changes how far it throws', () => {
  const { w, t, c } = plate(), all = w.plates.waysOf(t);
  const seen = new Set([c.turn]);
  for (let k = 0; k < all.length - 1; k++) { assert.ok(w.plates.turnTo(t)); seen.add(w.plates.throwOf(t)!.turn); }
  assert.equal(seen.size, all.length, 'every way has its turn');
  assert.ok(w.plates.turnTo(t)); assert.equal(w.plates.throwOf(t)!.turn, c.turn, 'and round again');
  t.recipe = R({ mods: ['accelerate'] }); w.recompile(t);
  const now = w.plates.throwOf(t)!; assert.ok(Math.abs(now.s - c.s) < 0.6 && Math.abs(now.dx - c.dx) < 0.01);
  assert.equal(nextTurn([c], c), null);
  const g = { world: w, run: { blueprints: [R()] }, compile: () => t.stats } as unknown as Game, h = { placing: 0 } as Hand;
  w.towers.length = 0; const a = handThrow(g, h, t.x, t.y, t.z)!; assert.ok(a.on && a.plates.length === 1, 'the hand shows plate and throw');
  assert.equal(turnWay(g, h, t.x, t.y, t.z), true); assert.notEqual(handThrow(g, h, t.x, t.y, t.z)!.on!.key, a.on!.key);
});

test('every rune does something here or is marked as doing nothing', () => {
  const run = (mods: ModId[]) => {
    const { w, c, t } = plate(R({ mods })); w.verbsOff = 127;
    const p = w.map.paths[c.path], ids: number[] = [];
    for (let k = 0; k < 40; k++) { const s = c.s - 14 + k * 0.4, i = w.spawn(ENEMY_INDEX[k % 4 ? 'goblin' : 'orc'], c.path, 0, 1, s); pathPoint(p, s, P); w.eX[i] = P.x; w.eZ[i] = P.z; w.eHp[i] = w.eMaxHp[i] = k % 5 ? 6000 : 60; w.eSpeed[i] = 0.5; ids.push(i); }
    watch(w, [], 55); return [t.damageDealt, ...ids.map((i) => w.eX[i])].map((v) => v.toFixed(2)).join();
  };
  const bare = run([]); assert.equal(run([]), bare, 'the same fight twice is the same');
  for (const m of ALL_MODS) if (m !== 'resonator' && m !== 'catalyst') assert.equal(run([m]) !== bare, !INERT[m]?.spring, m);
});

test('every element and every bonus runs', () => {
  for (const element of ALL_ELEMENTS) { const o = thrown('goblin', 5, R({ element })); assert.ok(o.t.damageDealt > 0, element); }
  for (const when of ALL_WHEN) for (const what of ALL_WHAT) if (when !== 'none') { const { w, c, t } = plate(R({ when, what, mods: ['duplicate'] })); put(w, c, 'goblin', 12, 0, 0.5); put(w, c, 'orc', 4, 2); watch(w, [], 9); assert.ok(t.damageDealt > 0, `${when} ${what}`); }
});

test('ten plates and three hundred enemies cost next to nothing', () => {
  const time = (n: number) => {
    const w = new World(map, 3); let k = 0;
    for (const s of spots(map, 5)) if (k < n && w.towers.every((o) => Math.hypot(o.x - s.x, o.z - s.z) > 6)) { w.placeTower(R({ mods: ['split', 'chain'] }), s.x, s.z); k++; }
    assert.equal(k, n);
    for (let i = 0; i < 300; i++) w.spawn(ENEMY_INDEX[i % 5 ? 'goblin' : 'orc'], i % map.paths.length, 0, 500, 15 + (i * 0.37) % 110);
    let best = 1e9; for (let r = 0; r < 6; r++) { const t0 = performance.now(); for (let q = 0; q < 60; q++) { w.tick(1 / 60); w.drain(); } best = Math.min(best, (performance.now() - t0) / 60); }
    return best;
  };
  time(0); const without = time(0), ten = time(10);
  assert.ok(ten < without + 1.5, `${ten.toFixed(2)} ms a step against ${without.toFixed(2)}`);
  assert.ok(reachOf(new World(map, 1).placeTower(R(), -60, 40)?.stats ?? ({ speed: 13, knockback: 0, accel: 0 } as never)) >= 13);
});

test('a plate that found no road in reach is laid as soon as its tower reaches one, not only after closing the page', async () => {
  const { World } = await import('../src/sim/world'), { generateMap, canBuild } = await import('../src/sim/map');
  const map = generateMap(5, 'barrows', 0), w = new World(map, 5); let seen = 0;
  for (let k = 0; k < 4000 && !seen; k++) {
    const x = ((k * 37) % 150) - 75, z = ((k * 53) % 140) - 60; if (!canBuild(map, x, z)) continue;
    const t = w.placeTower({ delivery: 'spring', element: 'fire', mods: [], when: 'none', what: 'nova' }, x, z);
    if (!w.plates.platesOf(t).length) { t.stats.range += 12; if (w.plates.waysAt(-1, x, t.y, z, w.effectiveRange(t), 7).length) { seen++; assert.ok(w.plates.platesOf(t).length, 'laid'); } }
    w.towers.splice(w.towers.indexOf(t), 1);
  }
  assert.ok(seen, 'found such a place');
});

test('a tower reforged into a Spring Plate has its plate at once: a wall put up before anybody looks does not move it', async () => {
  const store: Record<string, string> = {}; (globalThis as any).localStorage ??= { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
  const { Game } = await import('../src/game/game'); const g = new Game(); g.newRun(5, { layout: 0 }); g.world.gold = 1e6; let seen = 0;
  for (let k = 0; k < 4000 && !seen; k++) {
    const x = ((k * 37) % 120) - 60, z = ((k * 53) % 120) - 60, t = g.placeTower({ delivery: 'bolt', element: 'fire', mods: [], when: 'none', what: 'nova' }, x, z);
    if (t && g.reforge(t.id, R())) { seen++; assert.ok(t.way !== undefined && t.way >= 0, 'laid'); }
  }
  assert.ok(seen);
});

test('a new plate finds the row of a Volley there also when nobody has asked for that row yet', () => {
  const map = generateMap(5, 'barrows', 0); let tried = 0;
  for (let k = 0; k < 4000 && tried < 12; k++) {
    const x = ((k * 37) % 150) - 75, z = ((k * 53) % 140) - 60; if (!canBuild(map, x, z)) continue;
    const w = new World(map, 5), t = w.placeTower(R({ mods: ['multishot', 'multishot'] }), x, z); w.plates.platesOf(t); if (t.way! < 0) continue;
    const v = new World(map, 5), u = v.placeTower(R({ mods: ['multishot', 'multishot'] }), x, z); u.way = t.way; tried++; // as from a save
    assert.deepEqual(v.plates.waysAt(-1, x + 6, t.y, z, 14, 7).map((q) => q.key), w.plates.waysAt(-1, x + 6, t.y, z, 14, 7).map((q) => q.key));
  }
  assert.ok(tried > 3);
});

test('a plate that found no room looks again when another one gives up its place', () => {
  const map = generateMap(5, 'barrows', 0); let again = 0;
  for (let k = 0; k < 4000 && again < 3; k++) {
    const x = ((k * 37) % 150) - 75, z = ((k * 53) % 140) - 60; if (!canBuild(map, x, z)) continue;
    const w = new World(map, 5), a = w.placeTower(R(), x, z), b = w.placeTower(R(), x + 4, z), full = b.stats; b.stats = { ...full, range: 0.5 };
    for (let r = 4; r < 14 && !(a.way! >= 0); r += 0.25) { a.way = -1; a.stats = { ...a.stats, range: r }; w.plates.platesOf(a); } // it reaches one place and no more
    if (a.way! < 0) continue;
    const spot = a.way; a.way = -1; b.way = spot; b.stats = full; w.plates.platesOf(a); if (a.way !== -1 || b.way !== spot) continue; // the other one lies there
    b.stats = { ...full, range: 0.5 }; w.plates.platesOf(a); again++;
    assert.equal(b.way, -1); assert.equal(a.way, spot, `tower at ${x}, ${z}`);
  }
  assert.ok(again > 0);
});
