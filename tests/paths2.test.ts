// The second set of tower paths (src/sim/paths.ts): each does what its card says, in the situation it is for.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world';
import { generateMap } from '../src/sim/map';
import { ENEMY_INDEX } from '../src/sim/enemies';
import { SPECS, SIGNATURE_SPECS, cardText, specsForTier } from '../src/sim/specs';
import { HOARD, AMBUSH, FASTEST, GIANT, NEW_PATHS, PATHS, STORM, TOLLS } from '../src/sim/paths';
import type { DeliveryId, ElementId, ModId } from '../src/sim/components';

const map = generateMap(5, 'barrows', 0), K = 60, px = map.paths[0].pts[K * 2], pz = map.paths[0].pts[K * 2 + 1];
/** runs `f` with the new paths on; the old ones are what a player has until all weapons are done */
const on = (name: string, f: () => void) => test(name, () => { const was = PATHS.on; PATHS.on = true; try { f(); } finally { PATHS.on = was; } });
type W = any;
const world = (): W => new World(map, 5);
const put = (w: W, d: DeliveryId, specs: string[], x: number, z: number, element: ElementId = 'gold', mods: ModId[] = []) => {
  const t = w.placeTower({ delivery: d, element, mods, when: 'none', what: 'nova' }, x, z); t.level = 9; t.specs = specs; t.maxHp = t.hp = 1e9; w.recompileAll(); return t; };
/** enemies pinned to their places, who never die unless `hp` says so */
const crowd = (w: W, at: [number, number][], hp = 1e6, kind = 'ogre') => at.map(([x, z]) => { const i = w.spawn((ENEMY_INDEX as any)[kind], 0, 0, 1, K); w.eHp[i] = w.eMaxHp[i] = hp; w.eArmor[i] = 0; w.eSpeed[i] = 0; return { i, x, z, lost: 0 }; });
type Pin = ReturnType<typeof crowd>[number];
const run = (w: W, pins: Pin[], secs: number, watch?: (e: any[]) => void) => { for (let s = 0; s < secs * 30; s++) {
  for (const p of pins) if (w.eAlive[p.i]) { w.eX[p.i] = p.x; w.eZ[p.i] = p.z; w.eAir[p.i] = 0; w.eVx[p.i] = w.eVz[p.i] = w.eVy[p.i] = 0; }
  const before = pins.map((p) => w.eHp[p.i]); w.tick(1 / 30); pins.forEach((p, k) => { p.lost += before[k] - w.eHp[p.i]; }); const e = w.drain?.(); watch?.(e?.events ?? w.events ?? []); } };

test('the new paths have old ids, and are off until all weapons are done', () => {
  const ids = [...SPECS, ...SIGNATURE_SPECS].map((s) => s.id);
  for (const id of Object.keys(NEW_PATHS)) assert.ok(ids.includes(id), `${id} is no old path`);
  assert.equal(PATHS.on, process.env.PATHS2 !== '0');
});
test('no card promises a gain in percent: what a path gives is 1.5× or a new thing it does', () => { for (const [id, p] of Object.entries(NEW_PATHS)) { assert.doesNotMatch(p.blurb, /\+\d|^\S*%/, id); for (const m of p.blurb.matchAll(/\d+% (\w+)/g)) assert.match(m[1], /slower|less/, id); } });

on('Lookout reaches further and leaves alone who is close', () => {
  const w = world(), t = put(w, 'bolt', ['sharpshooter'], px, pz), r = t.stats.range, [near, far] = [crowd(w, [[px + 7, pz]])[0], crowd(w, [[px, pz + r * 0.95]])[0]];
  run(w, [near, far], 4); assert.equal(near.lost, 0); assert.ok(far.lost > 0);
  const w2 = world(), u = put(w2, 'arc', ['sharpshooter'], px, pz), a = crowd(w2, [[px + 7, pz]]); run(w2, a, 4); assert.equal(a[0].lost, 0, 'a Tesla too'); assert.ok(u);
});
on('Close Quarters: twice as many shots with somebody at its feet', () => {
  const shots = (d: number) => { const w = world(), t = put(w, 'bolt', ['barrage'], px, pz), c = crowd(w, [[px + d, pz]]); run(w, c, 6); return t.shotCounter; };
  const r = shots(3) / shots(9); assert.ok(r > 1.9 && r < 2.2, r.toFixed(2));
});
on('Vulture: half again the damage where another tower lit the fire, less everywhere else, and little of it on somebody big', () => {
  const lost = (specs: string[], burnt: boolean, own: ElementId = 'gold', kind = 'goblin') => { const w = world(), t = put(w, 'bolt', specs, px, pz, own), c = crowd(w, [[px + 8, pz]], 1e6, kind); let dealt = 0;
    for (let k = 0; k < 4; k++) { if (burnt) { w.eBurn[c[0].i] = 3; w.eBurnDps[c[0].i] = 1e-6; w.led.burnBy[c[0].i] = w.led.row(999); } run(w, c, 1); } dealt = t.damageDealt; return dealt; };
  const none = lost([], false), r = lost(['ruin'], true) / none, s = lost(['ruin'], false) / none, big = lost(['ruin'], true, 'gold', 'juggernaut') / lost([], false, 'gold', 'juggernaut'); assert.ok(r > 1.4 && r < 1.7, r.toFixed(2)); assert.ok(s > 0.6 && s < 0.8, s.toFixed(2)); assert.ok(big > 1.02 && big < 1.3, big.toFixed(2));
  const self = lost(['ruin'], false, 'fire') / lost([], false, 'fire'); assert.ok(self > 0.6 && self < 0.85, self.toFixed(2));
});
on('Ambush: ten quiet seconds are ten seconds at triple speed', () => {
  const w = world(), t = put(w, 'bolt', ['tempest'], px, pz); run(w, [], 20); assert.ok(Math.abs(t.saved - AMBUSH.most) < 0.1);
  const c = crowd(w, [[px + 8, pz]]), n0 = t.shotCounter; run(w, c, 5); const fast = t.shotCounter - n0; run(w, c, 8); const n1 = t.shotCounter; run(w, c, 5); const slow = t.shotCounter - n1;
  assert.ok(fast / slow > 2.8 && fast / slow < 3.2, `${fast} against ${slow}`);
});
on('Lone Giant grows in battle, and shrinks when a tower is built beside it', () => {
  const w = world(), t = put(w, 'cannon', ['apotheosis'], px, pz), d = t.stats.damage, r = t.stats.range;
  run(w, [], 30); assert.equal(t.stats.damage, d, 'not without enemies'); const c = crowd(w, [[px + 14, pz]]);
  run(w, c, GIANT.step * GIANT.most + 2); assert.ok(Math.abs(t.stats.damage / d - 1 - GIANT.big * GIANT.most) < 0.01); assert.ok(Math.abs(w.fed(t, marching(w, 1, 'goblin', 60)[0]) * (t.stats.damage / d) - 1 - GIANT.harder * GIANT.most) < 0.01, 'and small ones more'); assert.ok(Math.abs(t.stats.range / r - 1.5) < 0.01);
  put(w, 'bolt', [], px + 8, pz + 3); assert.equal(t.stats.damage, d);
});
on('Cataclysm Engine: the fiftieth death in its reach calls a meteor onto the thickest crowd, wherever that is', () => {
  const w = world(), t = put(w, 'harpoon', ['cataclysm'], px, pz), fx = map.paths[0].pts[4], fz = map.paths[0].pts[5];
  const far = crowd(w, Array.from({ length: 20 }, (_, k) => [fx + (k % 5) * 0.5, fz + (k >> 2) * 0.5] as [number, number]), 1e6, 'goblin'); w.mourners.push(t); let warns: any[] = [];
  const reach = w.effectiveRange(t); assert.ok(Math.hypot(fx - px, fz - pz) > reach);
  for (let n = 1; n <= TOLLS.deaths; n++) { run(w, far, 1 / 30, (e) => { warns.push(...e.filter((x) => x.t === 'meteorWarn')); }); const c = crowd(w, [[px + 5, pz]], 1, 'goblin')[0]; w.eX[c.i] = px + 5; w.eZ[c.i] = pz; w.hurt(c.i, 1e9, 'gold', 0, false, 9); if (n === TOLLS.deaths - 1) assert.equal(warns.length, 0); }
  warns.push(...w.events.filter((x: any) => x.t === 'meteorWarn')); run(w, far, 0.2, (e) => { warns.push(...e.filter((x) => x.t === 'meteorWarn')); }); warns = [...new Set(warns)];
  assert.equal(warns.length, 1); assert.ok(Math.hypot(warns[0].x - fx, warns[0].z - fz) < 6);
});
on('Sweep: it does not aim, sprays over a third of a circle, and leaves the rest alone', () => {
  const w = world(), t = put(w, 'bolt', ['beltfed'], px, pz), a: number[] = []; const mid = w.fanOf(t), at = (d: number): [number, number] => [px + Math.sin(mid + d) * 9, pz + Math.cos(mid + d) * 9];
  const c = crowd(w, [at(0), at(0.9), at(-0.9), at(Math.PI)]); run(w, c, 6, () => a.push(t.aimYaw));
  for (const k of [0, 1, 2]) assert.ok(c[k].lost > 0, `nobody at ${k} was hit`); assert.equal(c[3].lost, 0);
  assert.ok(Math.max(...a) - Math.min(...a) > 1.9); assert.ok(t.shotCounter > 1.8 * 6 * 9, `${t.shotCounter} shots`);
});
on('Ricochet Rounds: a tower beside the crowd sends them on to somebody new, twice as hard', () => {
  const go = (wall: boolean) => { const w = world(), t = put(w, 'bolt', ['ricochet'], px, pz), c = crowd(w, [[px + 10, pz], [px + 15, pz + 9]]); if (wall) put(w, 'prism', [], px + 14, pz + 2); t.stats.range = 12; t.stats.pierce = 0; run(w, c, 6); return c; };
  assert.equal(go(false)[1].lost, 0); const [first, second] = go(true); assert.ok(second.lost > 1.5 * first.lost, `${second.lost} against ${first.lost}`);
});
on('Storm of Steel: eight enemies all round are all hit, one alone gets three', () => {
  const ring = Array.from({ length: STORM.barrels }, (_, k) => [px + Math.sin((k * Math.PI) / 4) * 9, pz + Math.cos((k * Math.PI) / 4) * 9] as [number, number]);
  const w = world(), t = put(w, 'bolt', ['steelstorm'], px, pz), c = crowd(w, ring); let most = 0; run(w, c, 3, () => { most = Math.max(most, w.projectiles.length); }); for (const p of c) assert.ok(p.lost > 0);
  const w1 = world(), one = crowd(w1, [ring[0]]); put(w1, 'bolt', ['steelstorm'], px, pz); run(w1, one, 3); const w0 = world(), bare = crowd(w0, [ring[0]]); put(w0, 'bolt', [], px, pz); run(w0, bare, 3);
  assert.ok(one[0].lost > 0.75 * bare[0].lost && one[0].lost < bare[0].lost); assert.ok(t);
  // with Sweep it is eight fans: all round, without aiming
  const w2 = world(), all = crowd(w2, ring); put(w2, 'bolt', ['beltfed', 'steelstorm'], px, pz); run(w2, all, 5); for (const p of all) assert.ok(p.lost > 0);
});
on('faster paths together are never more than four times as fast', () => {
  const w = world(), t = put(w, 'bolt', ['barrage', 'tempest'], px, pz); t.saved = 9; crowd(w, [[px + 2, pz]]); w.tick(1 / 30); w.saved = 9; assert.ok(w.pace(t, 1 / 30, 17) <= FASTEST);
});
on('a path that would work against another is not offered', () => { assert.ok(!specsForTier(2, 'nova', ['resonantpulse']).some((s) => s.id === 'apotheosis')); assert.ok(specsForTier(2, 'nova', []).some((s) => s.id === 'apotheosis')); });

// ---- Siege Orb ----
const marching = (w: W, n: number, kind = 'goblin', s0 = 40, step = 0.6) => Array.from({ length: n }, (_, k) => { const i = w.spawn((ENEMY_INDEX as any)[kind], 0, 0, 1, s0 + k * step); w.eHp[i] = w.eMaxHp[i] = 1e6; return i; });
const go = (w: W, secs: number, watch?: (e: any[]) => void) => { for (let s = 0; s < secs * 30; s++) { w.tick(1 / 30); const e = w.drain().events; watch?.(e); } };
on('Crater: whoever walks into the pit is slowed to half, for five seconds', () => {
  const w = world(), t = put(w, 'cannon', ['heavyshot'], px, pz), i = marching(w, 1, 'goblin', 60)[0]; w.dig(w.eX[i], w.eY[i], w.eZ[i], 6, 5, 'gold', t.id); t.stats.range = 0.1;
  const s0 = w.eS[i]; go(w, 1); const slow = w.eS[i] - s0; go(w, 6); const s1 = w.eS[i]; go(w, 1); const free = w.eS[i] - s1; assert.ok(slow / free < 0.65 && slow / free > 0.4, `${slow.toFixed(2)} against ${free.toFixed(2)}`);
  const w2 = world(); put(w2, 'cannon', ['heavyshot'], px, pz); const c = crowd(w2, [[px + 12, pz]]); let pits = 0; run(w2, c, 8, (e) => { pits += e.filter((x) => x.t === 'pit').length; }); assert.ok(pits >= 2);
});
on('Cluster Shells: five bombs along fifteen metres of road', () => {
  const w = world(); put(w, 'cannon', ['clustershell'], px + 8, pz + 6); const c = crowd(w, [[px, pz]]); const lobs: any[] = []; run(w, c, 5, (e) => lobs.push(...e.filter((x) => x.t === 'lob' && x.delay > 0.3 && x.delay < 0.7)));
  assert.ok(lobs.length >= 5); const far = Math.hypot(lobs[0].x - lobs[4].x, lobs[0].z - lobs[4].z); assert.ok(far > 9 && far < 16, far.toFixed(1)); assert.ok(c[0].lost > 0);
});
on('The Big One: keeps its shells until the crowd is held, then all of them at once', () => {
  const w = world(), t = put(w, 'cannon', ['siegebreaker'], px, pz), at = Array.from({ length: 8 }, (_, k) => [px + 11 + (k % 3), pz + (k >> 1)] as [number, number]), c = crowd(w, at, 1e6, 'goblin');
  run(w, c, 9.5); assert.equal(t.shotCounter, 0); assert.ok(t.shells >= 3); const n = t.shells; let shots = 0;
  for (let k = 0; k < 10; k++) { for (const p of c) w.eStun[p.i] = 1; run(w, c, 1 / 30); shots = Math.max(shots, w.projectiles.filter((p: any) => p.kind === 'orb').length); } assert.equal(shots, n);
  assert.ok(Math.abs(w.projectiles[0].damage / t.stats.damage - HOARD.stuck) < 0.01);
});

// ---- Focus Lens ----
on('Weld: it holds on out to twice its reach, but takes nobody new out there', () => {
  const w = world(), t = put(w, 'beam', ['lens'], px, pz), r = w.effectiveRange(t), c = crowd(w, [[px, pz + r * 0.8]]); run(w, c, 2); const a = c[0].lost; c[0].z = pz + r * 1.8; run(w, c, 2); assert.ok(c[0].lost > 1.5 * a);
  const w2 = world(); put(w2, 'beam', ['lens'], px, pz); const d = crowd(w2, [[px, pz + r * 1.8]]); run(w2, d, 2); assert.equal(d[0].lost, 0);
});
on('Crossed Beams: twice as hot with a second Focus Lens on the same enemy', () => {
  const play = (second: boolean, specs: string[]) => { const w = world(), t = put(w, 'beam', specs, px, pz); if (second) put(w, 'beam', [], px + 12, pz + 4); const c = crowd(w, [[px + 6, pz]]); run(w, c, 5); return t.damageDealt; };
  assert.ok(Math.abs(play(true, ['prism']) / play(false, ['prism']) - 1.6) < 0.1); assert.ok(Math.abs(play(true, []) / play(false, []) - 1) < 0.05);
});
on('Solar Lance: after four seconds more than twice all of it again in one blow, then a dark moment; Hex does not count for it', () => {
  const w = world(), t = put(w, 'beam', ['solarlance'], px, pz), c = crowd(w, [[px + 6, pz]]); run(w, c, 3.9); const before = c[0].lost; run(w, c, 0.3); const jump = c[0].lost - before; assert.ok(jump > 1.9 * before && jump < 2.8 * before, `${jump} after ${before}`);
  const a = c[0].lost; run(w, c, 0.9); assert.ok(c[0].lost - a < 0.02 * a, 'dark'); run(w, c, 2); assert.ok(c[0].lost > 1.05 * a, 'and back');
  const x = [0, 5].map((k) => { t.lanceT = 9; t.lanceSum = 100; w.eHp[c[0].i] = 1e6; w.eCurse[c[0].i] = k; const h = w.eHp[c[0].i]; w.gather(t, c[0].i, 1, 1, 1 / 30, px, 5, pz); return h - w.eHp[c[0].i]; }); assert.ok(Math.abs(x[0] - x[1]) < 0.01 * x[0], `${x}`);
});

// ---- Tesla Coil ----
on('Live Wire: whoever stands on the line to the next tower is struck, and without a tower there is no wire', () => {
  const play = (other: boolean) => { const w = world(), t = put(w, 'arc', ['overvolt'], px, pz); t.stats.range = 0.1; if (other) put(w, 'mine', [], px + 12, pz); t.stats.range = 0.1; const c = crowd(w, [[px + 6, pz], [px + 6, pz + 6]]); run(w, c, 3); return c; };
  const [on1, off1] = play(true); assert.ok(on1.lost > 0); assert.equal(off1.lost, 0); assert.equal(play(false)[0].lost, 0);
});
on('Long Arc: it reaches the next road, and hits harder for the longer way', () => {
  const play = (specs: string[], gap: number) => { const w = world(); put(w, 'arc', specs, px, pz); const c = crowd(w, [[px + 5, pz], [px + 5 + gap, pz]]); w.towers[0].stats.range = 8; run(w, c, 4); return c[1].lost; };
  assert.equal(play([], 12), 0); assert.ok(play(['conductor'], 12) > 1.4 * play(['conductor'], 4));
});
on('Thunderhead: the cloud leaves with the crowd, out of its reach', () => {
  const w = world(), t = put(w, 'arc', ['thunderhead'], px, pz), i = marching(w, 8, 'goblin', 54); go(w, 2); assert.ok(t.cloud, 'a cloud'); const r = w.effectiveRange(t); go(w, 14);
  assert.ok(t.cloud && Math.hypot(t.cloud.x - px, t.cloud.z - pz) > r, 'it went along'); const hp = i.map((j) => w.eHp[j]); t.stats.range = 0.1; go(w, 2); assert.ok(i.some((j, k) => w.eHp[j] < hp[k] - 1), 'and strikes there');
});

// ---- Harpoon Gun ----
on('Barbs: every harpoon in the enemy, from any gun, makes the next one harder', () => {
  const play = (specs: string[], others: number) => { const w = world(), t = put(w, 'harpoon', specs, px, pz); for (let k = 0; k < others; k++) put(w, 'harpoon', [], px + 6 * (k + 1), pz + 8); const c = crowd(w, [[px + 14, pz]], 1e7); run(w, c, 16); return t.damageDealt; };
  const bare = play([], 2), one = play(['barbs'], 0) / play([], 0), three = play(['barbs'], 2) / bare; assert.ok(one > 1.5 && three > one * 1.15 && three < 3.6, `${one.toFixed(2)} alone, ${three.toFixed(2)} with two more`);
});
on('Winch: an ogre goes back eight metres, then four, then two; three guns together do not hold anyone for good', () => {
  const w = world(); put(w, 'harpoon', ['x', 'winch'], px + 6, pz + 6); const i = marching(w, 1, 'ogre', 62)[0]; let back = 0, was = w.eS[i]; const pulls: number[] = []; let cur = 0;
  go(w, 9, () => { const d = was - w.eS[i]; was = w.eS[i]; if (d > 0.2) { cur += d; back += d; } else if (cur) { pulls.push(cur); cur = 0; } });
  assert.ok(pulls[0] > 6.5 && pulls[0] < 9, pulls.join()); assert.ok(pulls[1] < 0.65 * pulls[0]);
  for (const kind of ['ogre', 'boss']) { // from metre 40 to metre 90 of the road, past three of them
    const pass = (n: number) => { const v = world(); for (let k = 0; k < n; k++) put(v, 'harpoon', ['x', 'winch'], px + 12, pz + 12 + 5 * k); const j = marching(v, 1, kind, 40)[0]; let s = 0; while (v.eS[j] < 90 && s < 300) { go(v, 1); for (const t of v.towers) { t.hp = t.maxHp; } s++; } return s; };
    const free = pass(0), held = pass(3); assert.ok(held < 300, `${kind} never got past`); assert.ok(held < free * 2.6 + 15, `${kind}: ${held} s instead of ${free}`);
  }
});
on('Whaler: what one of the two suffers, the other suffers more than a third harder, as the card says, and small ones trip over the chain', () => {
  const w = world(), t = put(w, 'harpoon', ['whaler'], px, pz), c = crowd(w, [[px + 12, pz], [px + 12, pz + 8]]), g = crowd(w, [[px + 12, pz + 4]], 1e6, 'goblin'); let ties = 0, down = 0;
  run(w, [...c, ...g], 3, (e) => { ties += e.filter((x) => x.t === 'tie').length; if (w.eDown[g[0].i] > 0) down++; }); assert.ok(ties >= 1); assert.ok(down > 5, 'nobody tripped'); assert.ok(t);
  const a = w.eHp[c[1].i]; w.time += 0; w.hurt(c[0].i, 1000, 'arcane', 0, false, 9); const r = (a - w.eHp[c[1].i]) / 1000; assert.match(NEW_PATHS.whaler.blurb, /1\.4×/); assert.ok(r > 1.34 && r < 1.5, `${r}: the card must say so`);
});

// ---- Pulse Obelisk ----
on('Undertow: every third pulse brings small enemies nearer, and the near ones are hit harder', () => {
  const w = world(), t = put(w, 'nova', ['widepulse'], px, pz), i = marching(w, 1, 'goblin', 60)[0]; w.eSpeed[i] = 0; w.eX[i] = px + 7; w.eZ[i] = pz; const at: number[] = [];
  let was = 7; go(w, 6, () => { const d = Math.hypot(w.eX[i] - t.x, w.eZ[i] - t.z); at.push(was - d); was = d; }); assert.ok(Math.max(...at) > 0.05, 'dragged');
  const lost = (d: number) => { const v = world(); put(v, 'nova', ['widepulse'], px, pz); const c = crowd(v, [[px + d, pz]], 1e6, 'goblin'); run(v, c, 4); return c[0].lost; }; assert.ok(lost(2) > 1.8 * lost(8));
});
on('Undertow: three together do not hold a goblin for ever', () => {
  const pass = (n: number) => { const v = world(); for (let k = 0; k < n; k++) put(v, 'nova', ['widepulse'], px + 6, pz + 6 + 4 * k); const j = marching(v, 1, 'goblin', 40)[0]; let s = 0; while (v.eAlive[j] && v.eS[j] < 90 && s < 200) { go(v, 1); s++; } return s; };
  const free = pass(0), held = pass(3); assert.ok(held < 200 && held < free * 2.5 + 10, `${held} s instead of ${free}`);
});
on('Chorus: three times as fast with three towers in its circle', () => {
  const rate = (n: number) => { const w = world(), t = put(w, 'nova', ['resonantpulse'], px, pz); for (let k = 0; k < n; k++) put(w, 'mine', [], px + 4 + k, pz + 4); w.recompileAll(); return t.stats.rate; };
  assert.ok(Math.abs(rate(3) / rate(0) - 3) < 0.05); assert.equal(rate(5), rate(3));
});
on('Heartquake: the fifth pulse throws small enemies down, then four silent seconds', () => {
  const w = world(), t = put(w, 'nova', ['heartquake'], px, pz), c = crowd(w, [[px + 5, pz], [px + 10, pz]], 1e6, 'goblin'), when: number[] = []; let down = 0, n = 0;
  run(w, c, 16, (e) => { for (const x of e) { if (x.t === 'quake') when.push(w.time); if (x.t === 'nova') n++; } if (w.eDown[c[0].i] > 0) down++; });
  assert.ok(when.length >= 1 && down > 10); assert.ok(c[1].lost > 0, 'it reaches further'); const k = t.shotCounter, w2 = when[when.length - 1]; assert.ok(w2 > 0 && k >= 5);
});

// ---- Mine Layer ----
on('Crawlers: a mine runs from the tower into the crowd', () => {
  const w = world(), t = put(w, 'mine', ['shapedcharge'], px, pz), c = crowd(w, [[px + 9, pz], [px + 9, pz + 1]]); let near = 99, far = 0;
  run(w, c, 6, () => { for (const p of w.projectiles) if (p.active && p.kind === 'mine') { const d = Math.hypot(p.x - t.x, p.z - t.z); near = Math.min(near, d); far = Math.max(far, d); } }); assert.ok(near < 3 && far > 6, `${near} ${far}`); assert.ok(c[0].lost > 0);
});
on('Daisy Chain: three at a time, and one sets off the others, each harder', () => {
  const w = world(), t = put(w, 'mine', ['clustermine'], px, pz); const lay = (x: number) => { const p = w.newProj(t, x, w.groundH(x, pz) + 0.15, pz, 0, 0, 0, 0); p.kind = 'mine'; p.life = 30; p.speed0 = 0; return p; };
  t.stats.range = 0.1; const all = [lay(px + 4), lay(px + 8), lay(px + 12)]; const c = crowd(w, [[px + 4, pz]]); let clicks = 0; run(w, c, 2, (e) => { clicks += e.filter((x) => x.t === 'click').length; }); assert.equal(clicks, 3); assert.ok(all.every((p) => !p.active || p.passed <= 4));
});
on('Minefield: it lays with nobody there, no more than forty, and they leap at an ogre', () => {
  const w = world(), t = put(w, 'mine', ['minefield'], px, pz); w.spawn(ENEMY_INDEX.goblin, 0, 0, 1, 1); for (let k = 0; k < 60 * 30; k++) { w.tick(1 / 30); w.drain(); for (let j = 0; j < w.eCount; j++) if (w.eAlive[j]) { w.eSpeed[j] = 0; } }
  const n = w.projectiles.filter((p: any) => p.active && p.kind === 'mine').length; assert.ok(n > 25 && n <= 40, `${n} mines`);
  const m = w.projectiles.find((p: any) => p.active && p.kind === 'mine'), i = w.spawn(ENEMY_INDEX.ogre, 0, 0, 1, 50); w.eHp[i] = w.eMaxHp[i] = 1e6; w.eSpeed[i] = 0; w.eX[i] = m.x; w.eZ[i] = m.z; w.eY[i] = m.y;
  t.stats.range = 0.1; let hunting = 0; go(w, 3, () => { hunting = Math.max(hunting, w.projectiles.filter((p: any) => p.active && p.hunt === i).length); }); assert.ok(hunting >= 2, `${hunting} leapt`);
});

// ---- Familiar Kiln ----
const pets = (w: W) => w.projectiles.filter((p: any) => p.active && p.kind === 'familiar');
on('Guard Post: familiars keep to the road beside the Kiln and hold small enemies up, not for ever', () => {
  const w = world(), t = put(w, 'summon', ['pack'], px + 6, pz + 6), post = w.postOf(t), c = crowd(w, [[px + 16, pz + 6]]); run(w, c, 12); assert.ok(pets(w).length >= 2); for (const p of pets(w)) if (p.age > 4) assert.ok(Math.hypot(p.x - post.x, p.z - post.z) < 9);
  const pass = (n: number) => { const v = world(); for (let k = 0; k < n; k++) put(v, 'summon', ['pack'], px + 6, pz + 6 + 4 * k); const j = marching(v, 1, 'goblin', 40)[0]; let s = 0; while (v.eAlive[j] && v.eS[j] < 90 && s < 200) { go(v, 1); s++; } return s; };
  const free = pass(0), held = pass(3); assert.ok(held > free + 1 && held < free * 2.5 + 10, `${held} s instead of ${free}`);
});
on('Carrion: every second of the dead near the Kiln rises, whoever killed it', () => {
  const w = world(), t = put(w, 'summon', ['brood'], px, pz); t.stats.range = 14; t.stats.rate = 1e-6; t.cooldown = 1e6; const i = marching(w, 9, 'goblin', 60, 0.3); w.tick(1 / 30); for (const j of i) w.hurt(j, 1e9, 'gold', 0, false, 9); assert.equal(pets(w).length, 4);
});
on('Powder Kegs: one goes up, and those beside it too', () => {
  const w = world(), t = put(w, 'summon', ['alpha'], px, pz); t.stats.rate = 1e-6; t.cooldown = 1e6; const c = crowd(w, [[px + 9, pz]]); const make = (x: number) => { const p = w.newProj(t, x, w.groundH(x, pz) + 0.6, pz, 0, 0, 0, 0); p.kind = 'familiar'; p.life = 9; p.pierce = 13; p.homing = 0; w.familiarCount++; return p; };
  make(px + 7).life = 0.01; make(px + 8); make(px + 9.5); let n = 0; run(w, c, 1, (e) => { n += e.filter((x) => x.t === 'explode').length; }); assert.ok(n >= 3, `${n}`); assert.equal(pets(w).length, 0);
});

// ---- Sky Anchor ----
on('Starfall: six in a row along thirty metres', () => {
  const w = world(); put(w, 'meteor', ['starfall'], px, pz); const c = crowd(w, [[px + 14, pz]]), m: any[] = []; run(w, c, 3, (e) => m.push(...e.filter((x) => x.t === 'meteorWarn'))); assert.ok(m.length >= 6); const far = Math.hypot(m[0].x - m[5].x, m[0].z - m[5].z); assert.ok(far > 15 && far < 31, far.toFixed(1));
});
on('Standing Stone: small enemies stop before the rock, for no longer than it stands; three of them never close the road', () => {
  const w = world(), t = put(w, 'meteor', ['crater'], px, pz); t.stats.range = 0.1; const p = w.map.paths[0]; const [x, z] = [p.pts[2 * 60], p.pts[2 * 60 + 1]]; w.setRock(t, x, z, w.groundH(x, z)); w.setRock(t, x, z, w.groundH(x, z)); assert.equal(w.rocks.length, 1);
  const at = p.cum[60], i = marching(w, 1, 'goblin', at - 5)[0]; go(w, 4.5); assert.ok(w.eS[i] < at + 0.5 && w.eS[i] > at - 4, `${w.eS[i] - at}`); go(w, 5); assert.ok(w.eS[i] > at + 2, `${w.eS[i] - at}`);
  const pass = (n: number) => { const v = world(); for (let k = 0; k < n; k++) put(v, 'meteor', ['crater'], px + 6, pz + 6 + 4 * k); const j = marching(v, 1, 'goblin', 40)[0]; let s = 0; while (v.eAlive[j] && v.eS[j] < 90 && s < 200) { go(v, 1); s++; } return s; };
  assert.ok(pass(3) < pass(0) * 2.5 + 10);
});
on('Extinction Event: the same place, stronger every time, four times at most', () => {
  const w = world(), t = put(w, 'meteor', ['extinction'], px, pz), c = crowd(w, [[px + 14, pz], [px + 15, pz], [px + 14, pz + 1], [px + 15, pz + 1]]), m: any[] = []; run(w, c, 24, (e) => m.push(...e.filter((x) => x.t === 'meteorWarn')));
  assert.equal(t.anvil.n, 4); assert.ok(m.every((q) => Math.hypot(q.x - m[0].x, q.z - m[0].z) < 0.01)); assert.ok(m[3].radius > 1.3 * m[0].radius);
});

// ---- Boulder Cradle ----
const roll = (specs: string[], n = 0) => { const w = world(), t = put(w, 'boulder', specs, px + 8, pz + 6); t.cooldown = 1e6; const c = w.boulders.courseOf(t); const st = w.boulders.make(t, c.path, c.s, c.dir, t.stats.damage, 0); st.state = 1; const ids = Array.from({ length: n }, (_, k) => { const i = marching(w, 1, 'goblin', c.s + c.dir * (4 + k))[0]; w.eSpeed[i] = 0; return i; }); return { w, t, st, ids, hp: (i: number) => 1e6 - w.eHp[i] }; };
on('Long Chute: the same stone hits far harder after thirty metres', () => {
  const hit = (trek: number) => { const r = roll(['longchute'], 1); r.st.trek = trek; go(r.w, 1.2); return r.hp(r.ids[0]); }; assert.ok(hit(30) > 3.5 * hit(0), `${hit(30)} against ${hit(0)}`);
});
on('Snowball: small enemies make it stronger and do not slow it', () => {
  const a = roll(['ironbound'], 12), b = roll([], 12); go(a.w, 2); go(b.w, 2); assert.ok(a.st.fat > 1.5 && a.st.fat <= 2.5); assert.ok(a.st.v > b.st.v + 0.3, `${a.st.v} ${b.st.v}`);
});
on('Landslide: three roll back over the road, once, and then they are gone', () => {
  const { w, st } = roll(['landslide']), dir = st.dir, d = st.dmg; let turned = 0, most = 0, wide = 0; go(w, 60, () => { if (st.dir !== dir) { turned++; const l = w.boulders.stones; most = Math.max(most, l.length); if (l.length > 1) wide = Math.max(wide, Math.max(...l.map((q: any) => q.u)) - Math.min(...l.map((q: any) => q.u))); } }); assert.ok(turned > 10); assert.equal(most, 3); assert.ok(wide > 3, `${wide}`); assert.ok(Math.abs(st.dmg / d - 1.1) < 0.01); assert.equal(st.turns.length, 0); assert.equal(w.boulders.stones.length, 0);
});

// ---- Spring Plate ----
const plate = (specs: string[], n = 8, kind = 'goblin') => { const w = world(), t = put(w, 'spring', specs, px + 6, pz + 6); const p = w.plates.platesOf(t)[0]; assert.ok(p, 'there is a plate'); const ids = Array.from({ length: n }, (_, k) => { const i = marching(w, 1, kind, 60)[0]; w.eX[i] = p.x + (k % 3) - 1; w.eZ[i] = p.z + ((k / 3) | 0) - 1; w.eY[i] = p.y; return i; }); return { w, t, p, ids }; };
on('Long Lever: twice as far, but five at most', () => {
  const far = (specs: string[]) => { const { w, p, ids } = plate(specs); let up = 0; const from = ids.map((i) => w.eAlive[i]); go(w, 2, () => { up = Math.max(up, ids.filter((i) => w.eAir[i]).length); }); assert.ok(from); return { up, d: Math.max(...ids.map((i) => Math.hypot(w.eX[i] - p.x, w.eZ[i] - p.z))) }; };
  const a = far(['longlever']), b = far([]); assert.ok(a.up <= 5 && a.up >= 3, `${a.up}`); assert.equal(b.up, 8); assert.ok(a.d > 1.3 * b.d, `${a.d} against ${b.d}`);
});
on('Human Cannonballs: every landing is a blast', () => { const { w } = plate(['counterweight']); let n = 0; go(w, 3, (e) => { n += e.filter((x) => x.t === 'explode').length; }); assert.ok(n >= 6, `${n}`); });
on('Relay: a second plate and a third throw them on, never nearer to the gate, and nobody is held for ever', () => {
  const { w, ids } = plate(['twinplates']), s0 = Math.max(...ids.map((i) => w.eS[i])); let on2 = 0; go(w, 6, (e) => { on2 += e.filter((x) => x.t === 'spring' && x.at === 'snap' && x.plate === 9).length; }); assert.ok(on2 >= 5, `${on2}`); assert.ok(Math.max(...ids.filter((i) => w.eAlive[i]).map((i) => w.eS[i])) < s0 + 4);
  const pass = (n: number) => { const v = world(); for (let k = 0; k < n; k++) put(v, 'spring', ['twinplates'], px + 6, pz + 6 + 7 * k); const js = marching(v, 6, 'goblin', 40); let s = 0; while (js.some((j) => v.eAlive[j] && v.eS[j] < 90) && s < 200) { go(v, 1); s++; } return s; };
  assert.ok(pass(3) < pass(0) * 3 + 15, `${pass(3)} s instead of ${pass(0)}`);
});

// ---- Wrecking Ball ----
on('Flywheel: empty swings make the next one up to three times as strong', () => {
  const w = world(), t = put(w, 'wrecker', ['flywheel'], px + 6, pz + 6); w.spawn(ENEMY_INDEX.goblin, 0, 0, 1, 1); go(w, 12); assert.equal(t.balls[0].idle, 3);
  const o = w.wreckers.lineOf(t), one = (specs: string[], rest: number) => { const v = world(), u = put(v, 'wrecker', specs, px + 6, pz + 6); go(v, rest); const q = v.wreckers.lineOf(u), c = crowd(v, [[q.x, q.z]], 1e6, 'goblin'); run(v, c, 2.6); return c[0].lost; };
  assert.ok(o); assert.ok(one(['flywheel'], 12) > 1.6 * one([], 12));
});
on('Dead Weight: an ogre no longer stops the ball', () => {
  const least = (specs: string[]) => { const v = world(), u = put(v, 'wrecker', specs, px + 6, pz + 6); go(v, 8); const q = v.wreckers.lineOf(u), c = crowd(v, [[q.x, q.z]]); let hits = 0; run(v, c, 12, (e) => { hits += e.filter((x) => x.t === 'wrecker' && x.at === 'hit').length; }); return { hits, lost: c[0].lost }; };
  const a = least(['deadweight']), b = least([]); assert.ok(a.hits >= b.hits); assert.ok(a.lost > 1.8 * b.lost, `${a.lost} ${b.lost}`);
});
on('Full Circle: the ball goes round the crane, and faster', () => {
  const w = world(), t = put(w, 'wrecker', ['twinballs'], px + 6, pz + 6), at = { x: 0, y: 0, z: 0 }, seen = new Set<number>(); w.spawn(ENEMY_INDEX.goblin, 0, 0, 1, 1); go(w, 30, () => { if (w.wreckers.where(t, 0, at)) { const a = Math.atan2(at.x - t.x, at.z - t.z); seen.add(Math.floor(((a + Math.PI) / Math.PI) * 3.999)); const d = Math.hypot(at.x - t.x, at.z - t.z); assert.ok(d > 5 && d < 10.5); } });
  assert.equal(seen.size, 8); assert.ok(t.balls[0].gear > 2);
});

on('Flywheel: at its strongest the blow shakes the ground round it', () => {
  const v = world(), u = put(v, 'wrecker', ['flywheel'], px + 6, pz + 6); go(v, 12); const q = v.wreckers.lineOf(u), c = crowd(v, [[q.x, q.z]], 1e6, 'goblin'); let n = 0; run(v, c, 1.5, (e) => { n += e.filter((x) => x.t === 'explode').length; }); assert.ok(n >= 1);
});
on('Crawlers: a mine goes off twice', () => {
  const w = world(), t = put(w, 'mine', ['shapedcharge'], px, pz), c = crowd(w, [[px + 9, pz], [px + 9, pz + 1]]); t.cooldown = 0; const own = () => w.projectiles.filter((p: any) => p.active && p.kind === 'mine'); for (let k = 0; k < 90 && !own().length; k++) run(w, c, 0.04); t.cooldown = 1e9; own().slice(1).forEach((p: any) => w.killProj(p)); let n = 0; const p = own()[0]; assert.ok(p); run(w, c, 8, () => { if (p.active && p.again) n++; }); assert.ok(n > 0, 'it ran on'); assert.equal(own().length, 0);
});
on('Cataclysm Engine: a death counts for one of them only', () => { const w = world(), a = put(w, 'nova', ['cataclysm'], px, pz), b = put(w, 'nova', ['cataclysm'], px + 5, pz + 5); a.stats.rate = b.stats.rate = 1e-6; a.stats.range = b.stats.range = 30; const i = marching(w, 10, 'goblin', 60, 0.3); w.tick(1 / 30); for (const j of i) w.hurt(j, 1e9, 'gold', 0, false, 9); assert.equal((a.tolls ?? 0) + (b.tolls ?? 0), 10); });

// ---- Prism ----
const circuit = (specs: string[], guns: [string, number, number, string?][], who: [number, number][], kind = 'ogre', before?: string) => {
  const w = world(), L = put(w, 'prism', specs, px, pz), g = guns.map(([d, x, z, el]) => { const t = put(w, d, [], px + x, pz + z); if (el) t.recipe = { ...t.recipe, element: el }; return t; });
  const first = before ? put(w, 'prism', [], px - 6, pz) : null; if (first) first.link = L.id; for (const t of g) t.link = (first ?? L).id; w.recompileAll(); return { w, L, g, c: crowd(w, who, 1e6, kind) };
};
on('Beamsplitter: the second enemy gets as much as the first, and one alone gets no more than before', () => {
  const two: [number, number][] = [[px + 9, pz], [px + 9, pz + 5]], play = (s: string[], who: [number, number][]) => { const r = circuit(s, [['harpoon', -8, 0]], who); run(r.w, r.c, 12); return r.c.map((x) => x.lost); };
  const [a, b] = play(['beamsplitter'], two); assert.ok(a > 0 && b > 0.5 * a, `${a} ${b}`); const one = play(['beamsplitter'], [two[0]])[0] / play([], [two[0]])[0]; assert.ok(Math.abs(one - 1) < 0.1, `${one}`);
});
on('Long Focus: a gun at the other end of the map may fire through it, and hits twice as hard; none does so unasked', () => {
  const w = world(), L = put(w, 'prism', ['longfocus'], px, pz), far = map.paths[0].pts, t = put(w, 'bolt', [], far[4], far[5]); assert.equal(w.routeBlock(t, L), null); assert.equal(w.autoRoutes(t).length, 0);
  L.specs = []; w.recompileAll(); assert.equal(w.routeBlock(t, L), 'range'); L.specs = ['longfocus']; w.recompileAll(); assert.ok(Math.abs(w.bent(t, L, 0, false).mul - 2) < 1e-6);
});
on('Choir: what comes together leaves as one shot with all the damage', () => {
  const r = circuit(['choir'], [['bolt', -8, 0], ['bolt', -8, 4], ['bolt', -8, -4]], [[px + 9, pz]]); const seen = new Set<any>(); let most = 0, one = r.g[0].stats.damage; go(r.w, 6, () => { for (const p of r.w.projectiles) if (p.active && p.route < 0 && p.lensN > 0) { seen.add(p); most = Math.max(most, p.damage); } });
  assert.ok(most > 6 * one, `${most} of ${one}`); assert.ok(r.L.refracts <= 11 && r.L.refracts >= 6, `${r.L.refracts}`);
});
on('Afterimage: twenty quiet seconds are a hundred copies, and they are used up', () => {
  const r = circuit(['afterimage'], [['bolt', -8, 0]], []); go(r.w, 21); assert.equal(r.L.charge, 100); const c = crowd(r.w, [[px + 9, pz], [px + 9, pz + 3], [px + 12, pz], [px + 9, pz - 3]]); run(r.w, c, 8); assert.ok(r.L.charge < 5); assert.ok(c.every((x) => x.lost > 0));
});
on('Spectrum Crown: only what comes from another Prism splits, towards three', () => {
  const who: [number, number][] = [[px + 9, pz], [px + 9, pz + 4], [px + 9, pz - 4]], hit = (before?: string) => { const r = circuit(['spectrumcrown'], [['harpoon', -10, 4]], who, 'ogre', before); let n = 0; const seen = new Set<any>(); go(r.w, 3, () => { for (const p of r.w.projectiles) if (p.active && p.route < 0 && p.lensN > 0) seen.add(p); n = seen.size; }); return n / Math.max(1, r.g[0].shotCounter); };
  assert.ok(hit('prism') > 2 * hit(), `${hit('prism')} against ${hit()}`);
});
on('White Light: one shot burns, chills and poisons, whichever gun fired it, and raises no steam', () => {
  const r = circuit(['whitelight'], [['harpoon', -8, 0, 'fire'], ['bolt', -8, 4, 'frost'], ['bolt', -8, -4, 'poison']], [[px + 9, pz]]); r.g[1].cooldown = r.g[2].cooldown = 1e9; assert.equal(r.w.lensFor(r.L).all, r.w.feeds(r.L)); const i = r.c[0].i; let cold = 0; run(r.w, r.c, 6, () => { cold = Math.max(cold, r.w.eChill[i] + r.w.eFrozen[i]); });
  assert.ok(r.w.eBurnDps[i] > 0); assert.ok(r.w.ePoison[i] > 0 || r.w.eDose[i] > 0); assert.ok(cold > 0); assert.ok(r.L.lensTarget >= 0, 'it still sees them');
});
test('a harpoon that a Prism bends hurts whom the Prism aims at', () => { const was = PATHS.on; PATHS.on = false; try { const r = circuit([], [['harpoon', -8, 0]], [[px + 9, pz]]); run(r.w, r.c, 12); assert.ok(r.c[0].lost > 2 * r.g[0].stats.damage, `${r.c[0].lost}`); } finally { PATHS.on = was; } });
on('the renderer hears of a bounce, an air burst, a stage and a hoard', () => {
  const heard = new Set<string>(), hear = (e: any[]) => { for (const x of e) heard.add(x.t); };
  { const w = world(), c = crowd(w, [[px + 10, pz], [px + 15, pz + 9]]), t = put(w, 'bolt', ['ricochet'], px, pz); put(w, 'prism', [], px + 14, pz + 2); t.stats.range = 12; t.stats.pierce = 0; run(w, c, 4, hear); }
  { const w = world(), c = crowd(w, [[px + 14, pz]]); put(w, 'cannon', ['clustershell', 'apotheosis'], px, pz); run(w, c, 14, hear); }
  { const w = world(), c = crowd(w, [[px + 14, pz]]); put(w, 'cannon', ['siegebreaker'], px, pz); run(w, c, 40, hear); }
  for (const t of ['ricochet', 'airburst', 'grow', 'hoard']) assert.ok(heard.has(t), t);
});
on('Whaler: two in one chain who die of each other are two dead, not three', () => {
  const w = world(), [a, b, c] = crowd(w, [[px, pz], [px + 4, pz], [px + 40, pz]], 100, 'ogre').map((p) => p.i), kill = w.kill.bind(w);
  w.eHp[b] = 50; w.ties.push({ a, sa: w.eSerial[a], b, sb: w.eSerial[b], left: 9, tick: 9, towerId: 0 });
  w.kill = (i: number, ...r: any[]) => { kill(i, ...r); if (i === b) w.hurt(a, 1e6, 'fire', 0, false, 9); }; // its death is a blast that reaches the other
  w.hurt(a, 1e6, 'gold', 0, false, 0);
  assert.deepEqual([w.eAlive[a], w.eAlive[b], w.eAlive[c]], [0, 0, 1]); assert.equal(w.aliveCount, 1); assert.equal(w.stats.kills, 2);
});
on('Cataclysm Engine: one meteor in ten seconds, however many die, and it breaks no statue', () => {
  const w = world(), t = put(w, 'nova', ['cataclysm'], px, pz); t.stats.rate = 1e-6; t.stats.range = 30; let warned = 0;
  for (let s = 0; s < 19; s++) { const i = marching(w, 60, 'goblin', 60, 0.2); w.tick(1 / 30); for (const j of i.slice(0, 55)) w.hurt(j, 1e9, 'gold', 0, false, 9); go(w, 1); for (const e of w.drain().events) if (e.t === 'meteorWarn') { warned++; assert.ok(e.toll); } }
  assert.ok(warned <= 2, `${warned} meteors`); assert.ok((t.tolls ?? 0) <= 50);
});
on('every way a path kills counts for the Cataclysm Engine and for Carrion, whoever it belongs to', () => {
  const dead = (d: DeliveryId, id: string, slay: (w: W, t: any, i: number) => void) => {
    const w = world(), bell = put(w, 'nova', ['cataclysm'], px, pz + 3), kiln = put(w, 'summon', ['brood'], px + 3, pz), t = put(w, d, [id], px + 6, pz + 6); for (const u of w.towers) { u.stats.rate = 1e-6; u.cooldown = 1e6; }
    const [c] = crowd(w, [[px + 4, pz + 4]], 1, 'goblin'); w.eX[c.i] = c.x; w.eZ[c.i] = c.z; w.eY[c.i] = w.groundH(c.x, c.z); w.mourners = [bell, kiln]; w.stepGrid?.(); let tolled = 0, rose = 0; w.toll = () => { tolled++; }; w.rise = () => { rose++; };
    slay(w, t, c.i); for (let s = 0; s < 20 && w.eAlive[c.i]; s++) { w.eX[c.i] = c.x; w.eZ[c.i] = c.z; w.tick(1 / 40); w.mourners = [bell, kiln]; }
    assert.equal(w.eAlive[c.i], 0, `${id}: it lives`); return [tolled, rose];
  };
  const shot = (w: W, t: any, i: number, kind: string) => { const p = w.newProj(t, w.eX[i], w.eY[i] + 0.4, w.eZ[i], 0, kind === 'orb' ? -5 : 0, 0, 0); p.kind = kind; p.life = kind === 'familiar' ? 0.01 : 9; p.damage = 1e6; p.homing = 0; return p; };
  assert.deepEqual(dead('beam', 'solarlance', (w, t, i) => { t.lanceT = 9; t.lanceSum = 1e6; w.gather(t, i, 1e4, 1, 1 / 30, px, 5, pz); }), [1, 1], 'Solar Lance');
  assert.deepEqual(dead('harpoon', 'whaler', (w, t, i) => { const o = w.spawn(ENEMY_INDEX.ogre, 0, 0, 1, K); w.eHp[o] = w.eMaxHp[o] = 1e9; w.ties.push({ a: o, sa: w.eSerial[o], b: i, sb: w.eSerial[i], left: 9, tick: 9, towerId: t.id }); w.hurt(o, 1e5, 'gold', 0, false, 9); }), [1, 1], 'Whaler');
  assert.deepEqual(dead('summon', 'alpha', (w, t, i) => { shot(w, t, i, 'familiar'); w.familiarCount++; }), [1, 1], 'Powder Kegs');
  assert.deepEqual(dead('mine', 'clustermine', (w, t, i) => { shot(w, t, i, 'mine').passed = 2; }), [1, 1], 'Daisy Chain');
  assert.deepEqual(dead('cannon', 'siegebreaker', (w, t, i) => { shot(w, t, i, 'orb').aoe = 3; }), [1, 1], 'The Big One');
});

on('the card of a weapon speaks of that weapon only, and claims no blind spot for a pulse', () => {
  const say = (id: string, d: DeliveryId) => cardText([...SPECS, ...SIGNATURE_SPECS].find((s) => s.id === id)!, d);
  assert.match(say('sharpshooter', 'cannon'), /cannot aim/); assert.doesNotMatch(say('sharpshooter', 'nova'), /aim/);
  const w = world(); put(w, 'nova', ['sharpshooter'], px, pz); const c = crowd(w, [[px + 5, pz]]); run(w, c, 6); assert.ok(c[0].lost > 0, 'and the pulse does strike who is close');
  for (const id of ['apotheosis', 'cataclysm']) for (const d of ['bolt', 'cannon', 'beam', 'harpoon'] as DeliveryId[]) assert.doesNotMatch(say(id, d), /Focus Lens|Harpoon/);
  assert.match(say('apotheosis', 'beam'), /1\.65× damage\./); assert.match(say('cataclysm', 'harpoon'), /strongest/); assert.match(say('cataclysm', 'bolt'), /crowd/);
});

on('a Prism does not take a sweeping Gatling by itself: it would stop sweeping; by hand it may', () => {
  const w = world(), t = put(w, 'bolt', ['beltfed'], px - 8, pz), plain = put(w, 'bolt', [], px - 8, pz + 5); assert.ok(t.stats.path.sweep);
  const L = put(w, 'prism', [], px, pz); assert.ok(!(t.link >= 0)); assert.equal(plain.link, L.id);
  t.link = L.id; w.recompileAll(); assert.ok(!t.stats.path.sweep); t.link = -1; w.recompileAll(); assert.ok(t.stats.path.sweep);
});
on('who dies under the meteor of a Cataclysm Engine rises for Carrion, and does not feed the Engine', () => {
  const w = world(), bell = put(w, 'nova', ['cataclysm'], px, pz + 3), kiln = put(w, 'summon', ['brood'], px + 3, pz); for (const u of w.towers) { u.stats.rate = 1e-6; u.cooldown = 1e6; }
  const c = crowd(w, [[px + 4, pz + 4], [px + 4.5, pz + 4], [px + 4, pz + 4.5], [px + 4.5, pz + 4.5]], 1, 'goblin'); let rose = 0, tolled = 0; const rise = w.rise.bind(w), toll = w.toll.bind(w);
  w.rise = (t: any, ...a: any[]) => { assert.equal(t, kiln); rose++; rise(t, ...a); }; w.toll = (t: any) => { tolled++; toll(t); };
  w.meteor(bell, px + 4, pz + 4, 5, 1e6, 1); w.pending[w.pending.length - 1].toll = true; run(w, c, 3);
  assert.ok(c.every((q) => !w.eAlive[q.i])); assert.deepEqual([rose, tolled], [4, 0]);
});
on('Extinction Event is not offered beside Starfall, where it would do nothing', () => {
  const ids = (has: string[]) => specsForTier(2, 'meteor', has).map((s) => s.id); assert.ok(ids(['crater']).includes('extinction')); assert.ok(!ids(['starfall']).includes('extinction')); assert.ok(ids(['starfall']).length > 0, 'something is left to choose');
});
on('Crawlers and Minefield on one tower: both cards say what the pair really does', () => {
  const say = (id: string, has: string[]) => cardText(SIGNATURE_SPECS.find((s) => s.id === id)!, 'mine', has);
  assert.match(say('minefield', ['shapedcharge']), /wait at the tower/); assert.match(say('minefield', ['clustermine']), /leap at it/);
  assert.match(say('shapedcharge', ['shapedcharge', 'minefield']), /explode once.*up to 2×/); assert.match(say('shapedcharge', []), /explode twice.*up to 5×/);
  const w = world(), t = put(w, 'mine', ['shapedcharge', 'minefield'], px + 8, pz); go(w, 40); const m = w.projectiles.filter((p: any) => p.active && p.kind === 'mine');
  assert.ok(m.length > 20 && m.length <= 40, `${m.length} wait`); assert.ok(m.every((p: any) => Math.hypot(p.x - t.x, p.z - t.z) < 5), 'at the tower');
});

on('every card is short, and says 1.5× and never "half as far again", which reads like a loss', () => {
  for (const s of [...SPECS, ...SIGNATURE_SPECS]) for (const d of (s.delivery ? [s.delivery] : ['bolt', 'cannon', 'nova', 'beam', 'boulder']) as DeliveryId[]) for (const has of [[], ['minefield'], ['shapedcharge']]) {
    const t = cardText(s, d, has), n = t.split(/\s+/).length; assert.ok(n <= 28, `${s.id}: ${n} words`); assert.ok(t.split(/\. /).length <= 3, `${s.id}: too many sentences`);
    assert.doesNotMatch(t, /half (as|again)|(third|quarter|half) (as|again|farther)|as \w+ again/i, s.id);
  }
});
on('the numbers on the cards are what one hit does: Vulture, Ambush, Lone Giant, Crater, Winch', () => {
  // what the paths add to one hit, on a small enemy, a big one, and with the condition of the card
  const hit = (d: DeliveryId, id: string, kind: 'goblin' | 'ogre', set: (w: any, t: any, i: number) => void) => { const w = world(), t = put(w, d, [id], px, pz), i = crowd(w, [[px + 12, pz]], 1, kind)[0].i; set(w, t, i); t.stats.far = t.stats.ail = 0; return w.fed(t, i) as number; };
  const near = (a: number, b: number, why: string) => assert.ok(Math.abs(a - b) < 0.02, `${why}: ${a}, the card says ${b}`), say = (id: string, d: DeliveryId) => cardText(SPECS.concat(SIGNATURE_SPECS).find((s) => s.id === id)!, d);
  const ice = (w: any, _t: any, i: number) => { w.eFrozen[i] = 1; w.led.iceBy[i] = 99; };
  near(hit('bolt', 'ruin', 'goblin', ice), 1.5, 'Vulture'); near(hit('harpoon', 'ruin', 'ogre', ice), 1.5, 'Vulture, Harpoon Gun'); near(hit('bolt', 'ruin', 'ogre', ice), 1.125, 'Vulture, big: a quarter'); near(hit('bolt', 'ruin', 'goblin', () => {}), 0.7, 'Vulture, others');
  assert.match(say('ruin', 'bolt'), /1\.5× damage to small enemies.*30% less/); assert.match(say('ruin', 'harpoon'), /1\.5× damage to enemies/);
  near(hit('cannon', 'heavyshot', 'goblin', (w, _t, i) => { w.eMire[i] = w.time + 1; }), 1.6, 'Crater'); assert.match(say('heavyshot', 'cannon'), /1\.6× damage/);
  near(hit('harpoon', 'winch', 'ogre', (w, _t, i) => { w.winched.set(w.eSerial[i], 1); }), 2, 'Winch'); assert.match(say('winch', 'harpoon'), /2× damage/);
  for (const [d, k] of [['bolt', 1.85], ['harpoon', 1.65]] as const) {
    const w = world(), t = put(w, d, ['apotheosis'], px, pz), was = [t.stats.damage, t.stats.range]; t.grown = 60; w.recompile(t); const i = crowd(w, [[px + 12, pz]], 1, 'goblin')[0].i; t.stats.far = t.stats.ail = 0;
    near((t.stats.damage / was[0]) * w.fed(t, i), k, `Lone Giant, ${d}`); near(t.stats.range / was[1], 1.5, 'its range'); assert.ok(say('apotheosis', d).includes(`${k}×`));
  }
});
