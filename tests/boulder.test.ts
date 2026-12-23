// Boulder Cradle: where its stones go, what they do to whom, and that nobody is left stranded (src/sim/boulder.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world';
import { generateMap, canBuild, pathPoint, heightAt, FORTRESS, CHASM_FLOOR, LEVEL_GAP, type MapData } from '../src/sim/map';
import { ENEMY_INDEX, type EnemyKind } from '../src/sim/enemies';
import { ALL_ELEMENTS, ALL_MODS, RUNES, ALL_WHAT, ALL_WHEN, type Recipe } from '../src/sim/components';
import { INERT } from '../src/sim/inert';
import { Quaternion, Vector3 } from 'three/webgpu';
import { litWays } from '../src/render/routes/reach';
import { handWays, turnWay, type Hand } from '../src/game/hand';
import type { Game } from '../src/game/game';
import { rollBy } from '../src/render/fx/boulder';
import { courses, pick, roadY, rolled, ROLL, type Course } from '../src/sim/boulder';

const P = { x: 0, z: 0, tx: 0, tz: 0 };
const R = (o: Partial<Recipe> = {}): Recipe => ({ delivery: 'boulder', element: 'fire', mods: [], when: 'none', what: 'nova', ...o });
const maps = Array.from({ length: 8 }, (_, l) => generateMap(3, 'barrows', l));
/** building spots beside the roads of a map, `step` metres apart */
function* spots(m: MapData, step = 9) {
  for (let x = -80; x <= 80; x += step) for (let z = -60; z <= 84; z += step) if (canBuild(m, x, z) && m.paths.some((p) => { for (let k = 0; k < p.y.length; k++) if (Math.hypot(p.pts[k * 2] - x, p.pts[k * 2 + 1] - z) < 10) return true; return false; })) yield { x, z, y: heightAt(m, x, z) };
}
const map = maps[0];
/** a cradle, and the way its stones go */
function cradle(r: Recipe = R(), m = map, pick = (c: Course) => c.length > 40 && c.dir < 0) {
  for (const s of spots(m, 6)) {
    const way = courses(m, s.x, s.y, s.z, 13, 11).find(pick);
    if (!way) continue;
    const w = new World(m, 5), t = w.placeTower(r, s.x, s.z)!;
    t.way = way.key;
    return { w, t, c: w.boulders.courseOf(t)! };
  }
  throw new Error('no such spot');
}
/** n of a kind standing along the course from `from` metres on, `gap` apart */
function line(w: World, c: Course, kind: EnemyKind, n: number, from = 10, gap = 1, hpMul = 1, spread = 0.5) {
  const p = w.map.paths[c.path], ids: number[] = [];
  for (let k = 0; k < n; k++) {
    const s = c.s + c.dir * (from + k * gap), i = w.spawn(ENEMY_INDEX[kind], c.path, 0, hpMul, s);
    pathPoint(p, s, P); const off = ((k * 7) % 5) * spread - 2 * spread;
    w.eX[i] = P.x - P.tz * off; w.eZ[i] = P.z + P.tx * off; w.eY[i] = roadY(p, s); w.eBuried[i] = 0; w.eLane[i] = off; ids.push(i);
  }
  return ids;
}
/** runs until the first stone is gone; what it said on the way */
function roll(w: World, secs = 25, each?: () => void) {
  const said: { at: string; n: number; v: number }[] = []; let begun = false;
  for (let k = 0; k < secs * 60; k++) {
    w.tick(1 / 60); each?.();
    const all = w.events.splice(0); for (const e of all) if (e.t === 'boulder') said.push({ at: e.at, n: e.n, v: e.v });
    if (w.boulders.stones.length) begun = true; else if (begun) break;
  }
  return said;
}
const hurtOf = (w: World, i: number) => w.eDmgTaken[i];

test('every spot by a road on every map has a way for a stone, and none ends at the gate', () => {
  let n = 0, bare = 0;
  for (const m of maps) for (const s of spots(m, 11)) {
    const l = courses(m, s.x, s.y, s.z, 13, 11); n++;
    if (!l.length) { bare++; continue; }
    for (const c of l) {
      pathPoint(m.paths[c.path], c.end, P);
      assert.ok(Math.hypot(P.x - FORTRESS.x, P.z - FORTRESS.z) > FORTRESS.r * 0.6, 'short of the gate');
      assert.ok(c.end >= 0 && c.end <= m.paths[c.path].length - ROLL.gate + 1);
      assert.ok(Math.hypot(c.x - s.x, c.z - s.z) <= 13.5);
    }
  }
  assert.ok(n > 80 && bare / n < 0.05, `${bare} of ${n} spots have none`);
});
test('downhill it gathers speed, uphill it loses it, on the level it slowly tires', () => {
  let up = 0, down = 0, flat = 0;
  for (const m of maps) for (const p of m.paths) for (let s = 10; s < p.length - 10; s += 3) for (const dir of [1, -1] as const) {
    const g = (roadY(p, s + dir * 2.5) - roadY(p, s - dir * 2.5)) / 5, v = rolled(p, s, dir, 9, 1);
    if (g > 0.08) { up++; assert.ok(v < 8); } else if (g < -0.08) { down++; assert.ok(v > 9); } else if (Math.abs(g) < 0.005) { flat++; assert.ok(v < 9 && v > 7.5); }
  }
  assert.ok(up > 20 && down > 20 && flat > 20);
});
test('it rolls by its real circumference and keeps to the road, on every map', () => {
  for (const m of maps) {
    const { w, t, c } = cradle(R(), m, (q) => q.length > 25);
    line(w, c, 'goblin', 1, 32, 1, 1e6);
    const p = m.paths[c.path]; let steps = 0;
    let was: { x: number; z: number } | null = null; const q = new Quaternion(), foot = new Vector3();
    roll(w, 30, () => {
      const st = w.boulders.stones[0]; if (!st || st.state !== 1) return;
      pathPoint(p, st.s, P);
      assert.ok(Math.hypot(st.x - P.x, st.z - P.z) < 2.2, 'on the road');
      const up = st.y - st.r - roadY(p, st.s); assert.ok(up > -0.02 && up < 2, `never in the road, and no higher than a leap: ${up}`);
      if (was) { // the point that touches the road stands still while the stone rolls over it
        const dx = st.x - was.x, dz = st.z - was.z; q.identity(); rollBy(q, dx, dz, st.r);
        foot.set(0, -st.r, 0).applyQuaternion(q);
        assert.ok(Math.hypot(foot.x + dx, foot.z + dz) < 0.03 + Math.hypot(dx, dz) * 0.1, `slides ${foot.x + dx} ${foot.z + dz}`);
      }
      was = { x: st.x, z: st.z }; steps++;
    });
    assert.ok(steps > 60, `${m.paths.length} ${t.id}`);
  }
});
test('an empty road: it comes to rest where the lit road said it would', () => {
  for (const m of maps) {
    const { w, c } = cradle(R(), m, (q) => q.length > 25);
    line(w, c, 'goblin', 1, 30, 1, 1e6); // one body, so it is let go
    let s = 0; roll(w, 40, () => { const st = w.boulders.stones[0]; if (st) s = st.s; });
    assert.ok(Math.abs(s - c.end) < 6 + 0.1 * c.length, `${s} for ${c.end}`);
  }
});
test('small ones are crushed, middle ones thrown aside, both slow it by their mass', () => {
  const { w, c } = cradle();
  const g = line(w, c, 'goblin', 14, 8, 1.2);
  const said = roll(w), dead = g.filter((i) => !w.eAlive[i]).length;
  assert.ok(dead >= 11, `${dead} of 14 goblins`);
  assert.ok(said.some((e) => e.at === 'crunch'));
  const slow = (kind: EnemyKind) => { const x = cradle(); line(x.w, x.c, kind, 10, 8, 1, 1e6); let v = 99; roll(x.w, 25, () => { const st = x.w.boulders.stones[0]; if (st && st.bodies >= 8 && v === 99) v = st.v; }); return v; };
  const a = slow('goblin'), b = slow('orc');
  assert.ok(a > b && b < 9, `${a} ${b}`);
  const x = cradle(), o = line(x.w, x.c, 'orc', 10, 8, 1, 1e6); let flew = new Set<number>();
  roll(x.w, 25, () => { for (const i of o) if (x.w.eAir[i]) flew.add(i); });
  assert.ok(flew.size >= 8, `${flew.size} orcs flew`);
});
test('it breaks on an ogre, a juggernaut and a boss, and does not go on behind them', () => {
  for (const kind of ['ogre', 'juggernaut', 'boss'] as const) {
    const { w, c } = cradle(), [big] = line(w, c, kind, 1, 14, 1, 100), after = line(w, c, 'orc', 5, 24, 1, 1e6);
    line(w, c, 'goblin', 6, 6, 0.5);
    const said = roll(w);
    assert.ok(said.some((e) => e.at === 'break'), kind);
    assert.ok(hurtOf(w, big) > 0, `${kind} felt it`);
    assert.ok(after.every((i) => hurtOf(w, i) === 0), `${kind} shields who is behind`);
  }
});
test('flyers are out of reach; a burrower under the road is squeezed out and hurt', () => {
  const { w, c } = cradle(), f = line(w, c, 'imp', 5, 8, 1, 1e6), b = line(w, c, 'burrower', 3, 14, 1, 1e6);
  line(w, c, 'orc', 6, 20, 1, 1e6);
  let up = 0;
  roll(w, 25, () => { for (const i of b) { if (hurtOf(w, i) === 0) { w.eBuried[i] = 1; w.eTimer[i] = 99; } else if (!w.eBuried[i]) up++; } });
  for (const i of f) assert.equal(hurtOf(w, i), 0);
  assert.ok(b.some((i) => hurtOf(w, i) > 0) && up > 0);
});
test('it goes through your own barricades, right where it lands and further on: they lose some health, it goes on', () => {
  for (const d of [0, 20]) {
    const { w, t, c } = cradle(), p = map.paths[c.path], far = c.length;
    pathPoint(p, c.s + c.dir * d, P);
    const b = w.placeBarricade(P.x, P.z, 1000); t.hp = t.maxHp = 1e12;
    assert.equal(w.boulders.courseOf(t)!.length, far, 'the lit road goes on behind it');
    const g = line(w, c, 'goblin', 8, d + 6, 0.6, 1e6); let went = 0;
    const bumps = roll(w, 9, () => { b.hp = Math.max(b.hp, 1); const st = w.boulders.stones[0]; if (st) went = Math.max(went, st.went); }).filter((e) => e.at === 'bump');
    assert.ok(bumps.length > 0 && b.hp < 1000 && went > d + 8, `${d}: ${went} m, the wall has ${b.hp}`);
    assert.ok(g.some((i) => hurtOf(w, i) > 0), 'and hits whoever is behind it');
  }
});
test('a fallen bridge swallows it', () => {
  for (const m of maps) if (m.bridges.length) {
    const near = (q: Course) => { for (let d = 8; d < q.length - 6; d++) { pathPoint(m.paths[q.path], q.s + q.dir * d, P); if (m.bridges.some((g) => Math.hypot(P.x - g.x, P.z - g.z) < 1.5)) return true; } return false; };
    let b; try { b = cradle(R(), m, near); } catch { continue; }
    const over = b.c.length;
    for (let k = 0; k < m.bridges.length; k++) b.w.bridgeDown[k] = 30;
    b.w.tick(1 / 60);
    assert.ok(b.w.boulders.courseOf(b.t)!.length < over, 'the lit road ends at the gap');
    return;
  }
});
test('nobody is stranded: whoever lives through it walks on to the gate', () => {
  for (const m of maps) { // one whom a fall put ahead runs back up the road first: that is no standing still
    const { w, c } = cradle(R({ element: 'gravity' }), m, (q) => q.length > 25), all = line(w, c, 'orc', 24, 6, 1, 1e4);
    roll(w, 20); w.towers.length = 0;
    for (let k = 0; k < 60 * 8; k++) w.tick(1 / 60);
    const s0 = all.map((i) => w.eS[i]), at = all.map((i) => [w.eX[i], w.eZ[i], w.eBack[i]]);
    for (let k = 0; k < 60 * 12; k++) w.tick(1 / 60);
    all.forEach((i, k) => { if (w.eAlive[i]) assert.ok(w.eS[i] > s0[k] + 2 || (at[k][2] && Math.hypot(w.eX[i] - at[k][0], w.eZ[i] - at[k][1]) > 5), `one stands still at ${w.eS[i]}`); });
  }
});
test('every element does its own thing to the road or the enemies', () => {
  for (const element of ALL_ELEMENTS) {
    const { w, c } = cradle(R({ element })), ids = line(w, c, 'orc', 12, 8, 1, 1e5);
    let mark = false, r = 0;
    roll(w, 25, () => {
      const st = w.boulders.stones[0]; if (st) r = Math.max(r, st.r);
      for (const i of ids) if (w.eBurn[i] > 0 || w.eChill[i] > 0 || w.eFrozen[i] > 0 || w.ePoison[i] > 0 || w.eDose[i] > 0 || w.eShock[i] > 0 || w.eGrav[i] > 0 || w.eRewound[i] > 0 || w.eTouch[i] > 0) mark = true;
    });
    assert.ok(mark, element);
    if (element === 'frost') assert.ok(r > 2.2, `the ice stone grows: ${r}`);
  }
});
/** all the damage it does in half a minute to a mixed company: marching and mortal, or a wall of enemies that stands for ever */
function worth(r: Recipe, wall: boolean | 'behind' | 'wide' | 'lone' = false) {
  let all = 0;
  if (wall) {
    const { w, t, c } = cradle(r), ids = wall === 'lone' ? line(w, c, 'juggernaut', 1, 14, 2, 1e6) : wall === 'wide' ? line(w, c, 'goblin', 46, 8, 1, 1e6, 1.3).concat(line(w, c, 'orc', 14, 54, 1, 1e6, 1.3)) : wall === 'behind' ? [...line(w, c, 'ogre', 1, 14, 2, 1e6), ...line(w, c, 'goblin', 30, 17, 0.7, 1e6, 1.3)] : [...line(w, c, 'goblin', 30, 8, 0.6, 1e6, 1.3), ...line(w, c, 'orc', 14, 12, 1, 1e6, 1.3), ...line(w, c, 'ogre', 1, 34, 2, 1e6)], home = ids.map((i) => [w.eX[i], w.eY[i], w.eZ[i], w.eS[i]]);
    for (let k = 0; k < 36 * 60; k++) {
      if (k % 60 === 0) ids.forEach((i, j) => { [w.eX[i], w.eY[i], w.eZ[i], w.eS[i]] = home[j]; w.eAir[i] = 0; w.eVx[i] = w.eVy[i] = w.eVz[i] = 0; w.eSpeed[i] = 0; });
      w.tick(1 / 60);
    }
    return t.damageDealt;
  }
  for (const seed of [1, 2]) {
    const { w, t, c } = cradle(r); w.rnd = (() => { let q = seed * 99991; return () => ((q = (q * 16807) % 2147483647) / 2147483647); })();
    line(w, c, 'goblin', 20, 8, 0.6, 1, 1.3); line(w, c, 'orc', 14, 12, 1, 1, 1.3); line(w, c, 'ogre', 2, 24, 2, 4); line(w, c, 'goblin', 16, 30, 0.6);
    t.shotCounter = 3; // the next one is the fourth
    let secs = 0; for (; secs < 34 * 60; secs++) w.tick(1 / 60);
    all += t.damageDealt;
  }
  return all;
}
test('every rune that is not marked as useless here makes a difference', () => {
  { // a twin is a matter of luck: count the stones
    const { w, c } = cradle(R({ mods: ['duplicate', 'duplicate'] })), all = new Set<number>(); let n = 0;
    for (let k = 0; k < 60 * 120; k++) { if (k % 600 === 0) line(w, c, 'goblin', 8, 25, 0.5); w.tick(1 / 60); for (const st of w.boulders.stones) all.add(st.id); w.events.length = 0; } n = w.towers[0].shotCounter;
    assert.ok(all.size > n * 1.15, `${all.size} stones in ${n} releases`);
  }
  const plain = worth(R()), base = worth(R(), true), own = { split: 'behind', homing: 'behind', accelerate: 'wide' } as Record<string, 'behind' | 'wide'>, usual = { behind: worth(R(), 'behind'), wide: worth(R(), 'wide') }; // who a rune is meant for: a crowd behind an ogre, a long loose column assert.ok(plain > 0);
  const weak: string[] = [];
  for (const m of ALL_MODS) {
    if (INERT[m]?.boulder || m === 'resonator' || m === 'duplicate') continue;
    const b = worth(R({ mods: [m] }), true) / base, a = b < 1.04 || process.env.SHOW ? worth(R({ mods: [m] })) / plain : 0, d = own[m] ? worth(R({ mods: [m] }), own[m]) / usual[own[m]] : 0, v = Math.max(a, b, d);
    // ground that burns adds nothing to one who burns already: Lingering is for the others
    if (m === 'lingering') { const v = worth(R({ element: 'poison', mods: [m] }), true) / worth(R({ element: 'poison' }), true); if (process.env.SHOW) console.log('poison', v.toFixed(2)); if (v > 1.04) continue; }
    if (m === 'shatter') { const ice = worth(R({ element: 'frost', mods: [m] })) / worth(R({ element: 'frost' })); if (process.env.SHOW) console.log('on ice', ice.toFixed(2)); if (ice > 1.04) continue; }
    // Longshot's full blow is for one big enemy, and what it sets alight burns weaker: the blow itself is what counts
    if (m === 'longshot' && RUNES.longshot) { const v = worth(R({ element: 'arcane', mods: [m] }), 'lone') / worth(R({ element: 'arcane' }), 'lone'); if (process.env.SHOW) console.log('against one', v.toFixed(2)); if (v > 1.04) continue; }
    // a Catalyst wants two ailments on one enemy: with a single one it does nothing, and its card says so
    if (m === 'catalyst' && RUNES.catalyst) { const two = { element: 'poison', element2: 'fire' } as const, v = worth(R({ ...two, mods: [m] }), true) / worth(R(two), true); if (process.env.SHOW) console.log('two ailments', v.toFixed(2)); if (v > 1.04) continue; }
    if (process.env.SHOW) console.log(m.padEnd(12), a.toFixed(2), b.toFixed(2), d.toFixed(2));
    if (v < 1.04) weak.push(`${m} ${v.toFixed(2)}`);
  }
  if (process.env.SHOW) for (const e of ALL_ELEMENTS) console.log(e, (worth(R({ element: e })) / plain).toFixed(2), (worth(R({ element: e }), true) / base).toFixed(2));
  assert.deepEqual(weak, []);
});
test('every bonus runs, and Recast sends a small stone on', () => {
  for (const when of ALL_WHEN) for (const what of ALL_WHAT) {
    const { w, c } = cradle(R({ when, what, element: 'frost' })); line(w, c, 'goblin', 30, 6, 0.6);
    let most = 0; roll(w, 12, () => { most = Math.max(most, w.boulders.stones.length); });
    if (when === 'kill' && what === 'recast') assert.ok(most > 1);
    assert.ok(most < 150);
  }
});
test('a stone on its way is saved and loaded', () => {
  const { w, c } = cradle(); line(w, c, 'orc', 12, 8, 1, 1e5);
  while (!w.boulders.stones.some((s) => s.state === 1)) w.tick(1 / 60);
  const kept = JSON.parse(JSON.stringify(w.snapshot())); assert.equal(kept.stones.length, 1);
  w.boulders.stones.length = 0; w.boulders.load(kept.stones);
  assert.equal(w.boulders.stones.length, 1); roll(w, 40); assert.equal(w.boulders.stones.length, 0);
});
test('the road it will take is lit, brightest and with arrows for the way chosen', () => {
  for (const m of maps) for (const s of [...spots(m, 14)].slice(0, 12)) {
    const all = courses(m, s.x, s.y, s.z, 13, 11), on = pick(all); if (!on) continue;
    const { lit, run } = litWays(m, all, on), p = m.paths[on.path]; let n = 0;
    for (let k = 0; k < p.y.length; k++) { const d = (p.cum[k] - on.s) * on.dir; if (d > 0 && d < on.length) { n++; assert.ok(lit[on.path][k] > 0.4 && Math.abs(run[on.path][k] - d) < 0.02); } }
    assert.ok(n > 3);
    for (const c of all) if (c !== on) assert.ok(Math.max(...lit[c.path]) <= 1);
  }
});
test('T sends it another way: in the hand, standing, and after a save', () => {
  const { w, t } = cradle(), all = w.boulders.waysOf(t); assert.ok(all.length > 1);
  const was = w.boulders.courseOf(t); assert.ok(w.boulders.turnTo(t)); assert.notEqual(w.boulders.courseOf(t), was);
  const g = { world: w, run: { blueprints: [R()] }, compile: () => t.stats } as unknown as Game, h = { placing: 0 } as Hand;
  const a = handWays(g, h, t.x, t.y, t.z)!; assert.ok(a.on === a.all[0]);
  assert.ok(turnWay(g, h, t.x, t.y, t.z)); assert.equal(handWays(g, h, t.x, t.y, t.z)!.on!.key, a.all[1].key);
  for (let k = 1; k < a.all.length; k++) turnWay(g, h, t.x, t.y, t.z);
  assert.equal(handWays(g, h, t.x, t.y, t.z)!.on, handWays(g, h, t.x, t.y, t.z)!.all[0], 'and round again');
});
void LEVEL_GAP;

test('whom it throws aside walks on from where he stood, not from the start of the road', () => {
  let thrown = 0;
  for (const m of [maps[0], maps[3], maps[7]]) {
    const { w, c } = cradle(R(), m), ids = line(w, c, 'skeleton', 14, 8, 1.2, 1e4), from = ids.map((i) => w.eS[i]), flew = ids.map(() => false);
    for (let k = 0; k < 30 * 9; k++) {
      w.tick(1 / 30); w.events.length = 0;
      ids.forEach((i, n) => { if (w.eAir[i] && !flew[n]) { flew[n] = true; from[n] = w.eS[i]; } else if (flew[n] && !w.eAir[i] && w.eAlive[i] && from[n] >= 0) { thrown++; assert.ok(w.eS[i] > from[n] - 30, `thrown at ${from[n].toFixed(0)} m, now at ${w.eS[i].toFixed(0)} m`); from[n] = -1; } });
    }
  }
  assert.ok(thrown > 5, `${thrown} thrown`);
});
