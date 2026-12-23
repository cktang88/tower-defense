// Wrecking Ball: the swing itself, whom it knocks how far, that nobody ever comes down nearer to the gate, what stops it, and what the runes do (src/sim/wrecker.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world';
import { generateMap, canBuild, heightAt, pathPoint, type MapData } from '../src/sim/map';
import { ENEMY_INDEX, ENEMY_TYPES, type EnemyKind } from '../src/sim/enemies';
import { ALL_ELEMENTS, ALL_MODS, ALL_WHAT, ALL_WHEN, type ModId, type Recipe } from '../src/sim/components';
import { INERT } from '../src/sim/inert';
import { compileRecipe } from '../src/sim/recipe';
import { WRECK, ballOf, chainOf, linesFrom, type Line } from '../src/sim/wrecker';

const P = { x: 0, z: 0, tx: 0, tz: 0 }, DT = 1 / 40;
const R = (o: Partial<Recipe> = {}): Recipe => ({ delivery: 'wrecker', element: 'arcane', mods: [], when: 'none', what: 'nova', ...o });
const maps = Array.from({ length: 8 }, (_, l) => generateMap(3, 'barrows', l)), map = maps[0], bare = compileRecipe(R());
function* spots(m: MapData, step: number) {
  for (let x = -80; x <= 80; x += step) for (let z = -60; z <= 84; z += step) if (canBuild(m, x, z)) { const all = linesFrom(m, x, heightAt(m, x, z), z, 12, bare, [], () => false); if (all.length) yield { x, z, all }; }
}
function crane(r: Recipe = R(), turn = 0, m = map, want = (c: Line) => c.wide > 0.88 && !c.edge && c.s > 40) {
  for (const s of spots(m, 6)) {
    const c = s.all.find((q) => q.turn === turn && want(q));
    if (!c) continue;
    const w = new World(m, 5), t = w.placeTower(r, s.x, s.z)!; t.way = c.key;
    return { w, t, o: w.wreckers.lineOf(t)! };
  }
  throw new Error('no such spot');
}
/** n of a kind in the middle of the road under the ball, who do not walk */
function put(w: World, o: Line, kind: EnemyKind, n = 1, hpMul = 1e4, from = 0) {
  return Array.from({ length: n }, (_, k) => {
    const s = o.s - from + ((k % 3) - 1) * 0.5, i = w.spawn(ENEMY_INDEX[kind], o.path, 0, hpMul, s);
    pathPoint(w.map.paths[o.path], s, P); const off = ((k * 7) % 5) * 0.4 - 0.8;
    w.eX[i] = P.x - P.tz * off; w.eZ[i] = P.z + P.tx * off; w.eY[i] = o.y; w.eBuried[i] = 0; w.eTimer[i] = 30; w.eLane[i] = off; w.eSpeed[i] = 0.05;
    return i;
  });
}
const run = (w: World, secs: number, each?: () => void) => { for (let k = 0; k < secs / DT; k++) { for (const t of w.towers) t.hp = t.maxHp; w.tick(DT); w.drain(); each?.(); } };
const speed = (w: World, secs: number, id = 0) => { let top = 0; run(w, secs, () => { top = Math.max(top, Math.abs(w.towers[id].balls![0].v)); }); return top; };

test('it is a pendulum: it keeps its beat and its width, whatever the length of a step', () => {
  for (const dt of [1 / 60, 1 / 40, 1 / 30]) {
    const { w, t, o } = crane(); let wide = 0, turns = 0, was = 0;
    for (let k = 0; k < 40 / dt; k++) { w.tick(dt); w.drain(); const b = t.balls![0]; if (k * dt > 10) wide = Math.max(wide, Math.abs(b.a)); if (was * b.v < 0) turns++; was = b.v; }
    assert.ok(Math.abs(wide - o.wide) < 0.04, `swings ${wide.toFixed(2)} wide, not ${o.wide.toFixed(2)}, at ${dt.toFixed(3)}`);
    assert.ok(turns >= 15 && turns <= 18, `${turns} passes in 40 s`); // 0.45 a second for a small swing, a little slower for a wide one
  }
});

test('light ones fly aside, brutes less, ogres and heavier ones are shoved a step, and nobody on foot is immune', () => {
  const far = (kind: EnemyKind) => { const { w, t, o } = crane(), [i] = put(w, o, kind); t.balls = undefined; const x = w.eX[i], z = w.eZ[i]; let most = 0, high = 0; run(w, 2, () => { most = Math.max(most, Math.hypot(w.eX[i] - x, w.eZ[i] - z)); high = Math.max(high, w.eY[i] - o.y); }); assert.ok(w.eDmgTaken[i] > 0, `${kind} is struck`); return { most, high }; };
  const g = far('goblin'), o = far('orc'), ogre = far('ogre'), jug = far('juggernaut'), boss = far('boss');
  assert.ok(g.most > 4 && g.high > 1.2, `a goblin: ${g.most.toFixed(1)} m, ${g.high.toFixed(1)} up`);
  assert.ok(o.most > 1 && o.most < 0.75 * g.most, `a brute: ${o.most.toFixed(1)} m`);
  for (const [v, k] of [[ogre, 'ogre'], [jug, 'juggernaut'], [boss, 'boss']] as const) assert.ok(v.most > 0.3 && v.most < o.most, `${k}: ${v.most.toFixed(2)} m`);
});

test('every body takes speed out of it, an ogre most of it, a Warlord throws it back; the winch puts it back', () => {
  const after = (kind: EnemyKind | null, n = 1, r = R()) => { const { w, t, o } = crane(r); if (kind) put(w, o, kind, n); t.balls = undefined; run(w, 0.2); let was = 0, v = 0; for (let k = 0; k < 90; k++) { t.hp = t.maxHp; w.tick(DT); w.drain(); const b = t.balls![0]; if (was && was * b.a < 0) { v = b.v * Math.sign(b.a); } was = b.a; if (v) break; } return { v, w, t }; };
  const free = after(null).v, few = after('goblin', 2).v, many = after('goblin', 14).v, big = after('goblin', 14, R({ mods: ['giant'] })).v;
  assert.ok(few < free && few > 0.8 * free, `two goblins: ${(few / free).toFixed(2)}`);
  assert.ok(many < 0.85 * free && many < few, `fourteen: ${(many / free).toFixed(2)}`);
  assert.ok(big / after(null, 1, R({ mods: ['giant'] })).v > many / free, 'a heavier ball loses less');
  const { w, t, o } = crane(); const ids = put(w, o, 'ogre'); t.balls = undefined; run(w, 1.35); const b = t.balls![0], w0 = Math.PI * t.stats.rate, share = () => Math.sqrt((b.v * b.v / 2 + w0 * w0 * (1 - Math.cos(b.a))) / (w0 * w0 * (1 - Math.cos(o.wide))));
  assert.ok(share() < 0.75, `an ogre leaves it ${share().toFixed(2)} of its swing`);
  for (const i of ids) { w.eAlive[i] = 0; w.aliveCount--; } run(w, 12); assert.ok(share() > 0.97, 'and it recovers');
});

test('whatever the place, the line and the crowd: nobody comes down nearer to the gate', () => {
  let n = 0, thrown = 0;
  for (const m of maps) for (const s of spots(m, 19)) for (const c of s.all.filter((_, k) => k % 2 === n % 2)) {
    n++;
    const w = new World(m, 7), t = w.placeTower(R(), s.x, s.z)!, h = w as unknown as { toGate(i: number): number }; t.way = c.key; w.lives = 1e6;
    const o = w.wreckers.lineOf(t)!; assert.equal(o.key, c.key, 'it swings along the line that was chosen');
    for (let k = 0; k < 14; k++) { const i = w.spawn(ENEMY_INDEX[k % 4 === 3 ? 'orc' : 'goblin'], c.path, 0, 1e4, Math.max(0.5, c.s - 5 + k * 0.6)); w.eBuried[i] = 0; }
    const was: number[] = [], air: number[] = [], x: number[] = [], z: number[] = [];
    run(w, 7, () => { for (let i = 0; i < w.eCount; i++) { if (!w.eAlive[i]) { air[i] = 0; continue; } if (w.eAir[i]) air[i] = 1; else { if (air[i] && Math.hypot(w.eX[i] - x[i], w.eZ[i] - z[i]) > 0.3) { thrown++; const near = was[i] - h.toGate(i); assert.ok(near < 1, `layout ${maps.indexOf(m)}, ${ENEMY_TYPES[w.eType[i]].kind} at ${c.s}, turn ${c.turn}: ${near.toFixed(1)} m nearer`); } air[i] = 0; was[i] = h.toGate(i); x[i] = w.eX[i]; z[i] = w.eZ[i]; } } });
  }
  assert.ok(n > 60 && thrown > 300, `${n} lines, ${thrown} throws`);
});

test('it hangs where there is room: nearly every place beside a road has a line, and the ball never goes through its mast or another tower', () => {
  for (const m of maps) for (const s of spots(m, 13)) for (const c of s.all) {
    const L = chainOf(bare) * Math.sin(c.wide), u = Math.max(-L, Math.min(L, (s.x - c.x) * c.dx + (s.z - c.z) * c.dz));
    assert.ok(Math.hypot(s.x - c.x - c.dx * u, s.z - c.z - c.dz * u) > ballOf(bare) + 1, 'clear of the mast');
  }
  const { w, t, o } = crane(); const wide = o.wide, L = chainOf(bare);
  for (const d of [5.2, 6.2, 7.2]) for (const k of [1, -1]) { const x = o.x + o.dx * d * k, z = o.z + o.dz * d * k; if (Math.hypot(x - t.x, z - t.z) > 3 && canBuild(map, x, z) && w.towers.length < 2) w.placeTower(R({ delivery: 'bolt' }), x, z); }
  assert.equal(w.towers.length, 2);
  const now = w.wreckers.lineOf(t)!, p = w.towers[1], u = (p.x - now.x) * now.dx + (p.z - now.z) * now.dz;
  assert.equal(now.key, o.key, 'the line that was chosen stays'); assert.ok(now.wide < wide && L * Math.sin(now.wide) < Math.abs(u), 'it swings less far instead');
});

test('T turns it through its lines and back to the first', () => {
  const { w, t } = crane(), all = w.wreckers.linesOf(t).length, seen = new Set<number>();
  for (let k = 0; k < all; k++) { seen.add(t.way!); assert.ok(w.wreckers.turnTo(t)); }
  assert.equal(seen.size, all); assert.ok(all >= 3); assert.ok(seen.has(t.way!));
});

test('flyers pass over it, and it stays with the same seed the same', () => {
  const { w, t, o } = crane(); for (let k = 0; k < 6; k++) w.spawn(ENEMY_INDEX.imp, o.path, 0, 100, o.s - k); run(w, 5); assert.equal(t.damageDealt, 0);
  const play = () => { const q = crane(R({ mods: ['multishot', 'duplicate'] })); for (let k = 0; k < 30; k++) q.w.spawn(ENEMY_INDEX.goblin, q.o.path, 0, 50, q.o.s - k * 0.6); run(q.w, 12); return [q.t.damageDealt, ...q.t.balls!.map((b) => b.a), ...q.w.eX.slice(0, 30)]; };
  assert.deepEqual(play(), play());
});

/** what a crane does to a crowd that walks through */
function work(mods: ModId[], kind: EnemyKind = 'goblin', n = 40, hpMul = 40) {
  const { w, t, o } = crane(R({ mods })); let fields = 0, most = 0, holes = 0; for (let k = 0; k < n; k++) w.spawn(ENEMY_INDEX[kind], o.path, 0, hpMul, Math.max(1, o.s - 4 - k * 0.45));
  run(w, 24, () => { fields = Math.max(fields, w.fields.length); most = Math.max(most, t.balls!.length); holes = Math.max(holes, w.fields.filter((f) => f.kind === 'singularity').length); });
  return { t, w, fields, most, holes, dealt: t.damageDealt };
}
test('runes do on it what the cards say', () => {
  const base = work([]);
  assert.equal(work(['multishot']).most, 3);
  for (const m of ['split', 'chain', 'growing', 'explosive', 'giant', 'overcharge', 'return', 'accelerate'] as ModId[]) assert.ok(work([m]).dealt > 1.03 * base.dealt, `${m}: ${(work([m]).dealt / base.dealt).toFixed(2)}`);
  assert.ok(work(['lingering']).fields > base.fields); assert.ok(work(['vortex'], 'goblin', 120).holes > 0 && base.holes === 0);
  const ogres = (mods: ModId[]) => { const { w, t, o } = crane(R({ mods })); put(w, o, 'ogre'); run(w, 20); return t.damageDealt; };
  assert.ok(ogres(['bounce']) > 1.2 * ogres([]), 'Ricochet pays on heavy ones');
  const { w, t, o } = crane(R({ mods: ['orbit'] })), xs: number[] = [], at = { x: 0, y: 0, z: 0 };
  run(w, 12, () => { w.wreckers.where(t, 0, at); xs.push(Math.hypot(at.x - o.x, at.z - o.z)); });
  assert.ok(Math.max(...xs) - Math.min(...xs) < 0.01, 'Halo: a circle');
});
test('every pair of runes, every element and every bonus effect runs without a hitch', () => {
  const mods = ALL_MODS.filter((m) => !INERT[m]?.wrecker);
  mods.forEach((a, k) => { const b = mods[(k * 5 + 3) % mods.length], q = work([a, b], 'goblin', 16, 3); assert.ok(Number.isFinite(q.dealt) && q.dealt > 0, `${a} ${b}`); for (const x of q.t.balls!) assert.ok(Number.isFinite(x.a) && Number.isFinite(x.v)); });
  for (const element of ALL_ELEMENTS) for (const [k, when] of ALL_WHEN.entries()) { const { w, t, o } = crane(R({ element, when, what: ALL_WHAT[k % ALL_WHAT.length] })); put(w, o, 'goblin', 6, 2); run(w, 5); assert.ok(t.damageDealt > 0, `${element} ${when}`); }
});

test('ten cranes in a crowd of three hundred cost next to nothing', () => {
  const cost = (n: number) => {
    const w = new World(map, 1), at: { x: number; z: number }[] = []; w.lives = 1e6;
    if (n) for (const s of spots(map, 4)) if (at.length < n && at.every((q) => Math.hypot(q.x - s.x, q.z - s.z) > 9)) { at.push(s); w.placeTower(R(), s.x, s.z); }
    for (let k = 0; k < 300; k++) w.spawn(ENEMY_INDEX.goblin, k % map.paths.length, 0, 1e6, 8 + k * 0.25);
    run(w, 3); const l: number[] = []; for (let k = 0; k < 400; k++) { const t0 = performance.now(); w.tick(DT); w.drain(); l.push(performance.now() - t0); }
    return l.sort((a, b) => a - b)[200];
  };
  cost(10); const none = Math.min(cost(0), cost(0)), ten = Math.min(cost(10), cost(10));
  assert.ok(ten < none + 0.6, `${ten.toFixed(2)} ms against ${none.toFixed(2)}`);
});

test('who is knocked away hurts those he comes down on', () => {
  const { w, t, o } = crane(); put(w, o, 'goblin'); t.balls = undefined; const by: number[] = []; let due = 0, n = 0, most = 0;
  for (let k = 0; k < 4 / DT; k++) {
    w.tick(DT); for (const e of w.drain().events) if (e.t === 'spring' && e.at === 'crash') { n = Math.max(n, e.n ?? 0); most = Math.max(most, ...by.map((j) => w.eMaxHp[j] - w.eHp[j])); }
    const f = t.flung?.[0]; if (due || !f) continue;
    due = f.at; for (let a = 0; a < 8; a++) { const j = w.spawn(ENEMY_INDEX.goblin, 0, 0, 1e4, o.s); w.eX[j] = f.x + Math.cos(a) * 0.9; w.eZ[j] = f.z + Math.sin(a) * 0.9; w.eY[j] = f.y; w.eSpeed[j] = 0; by.push(j); }
  }
  assert.ok(due > 0, 'the ball threw him');
  assert.ok(n >= 3 && n <= WRECK.under && most > 0, `he came down on ${n} of 8`);
});

test('Spin-Up: a pass that strikes makes the next one faster, one that strikes nobody ends it', () => {
  const { w, t, o } = crane(R({ mods: ['spinup'] })); put(w, o, 'goblin').forEach((i) => { w.eHp[i] = w.eMaxHp[i] = 1e9; });
  let most = 0; run(w, 25, () => { most = Math.max(most, t.balls?.[0].wind ?? 0); });
  assert.ok(most >= 1 && most <= WRECK.turns, `wound up ${most}`);
  for (let i = 0; i < w.eCount; i++) if (w.eAlive[i]) w.eX[i] += 60;
  run(w, 8); assert.equal(t.balls![0].wind, 0, 'it runs down');
});
