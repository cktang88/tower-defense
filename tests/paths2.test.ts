// The second set of tower paths (src/sim/paths.ts): each does what its card says, in the situation it is for.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world';
import { generateMap } from '../src/sim/map';
import { ENEMY_INDEX } from '../src/sim/enemies';
import { SPECS, SIGNATURE_SPECS, specsForTier } from '../src/sim/specs';
import { AMBUSH, FASTEST, GIANT, NEW_PATHS, PATHS, STORM, TOLLS } from '../src/sim/paths';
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
  if (process.env.PATHS2 !== '1') assert.equal(PATHS.on, false);
});
test('no card opens with a percentage', () => { for (const [id, p] of Object.entries(NEW_PATHS)) assert.doesNotMatch(p.blurb, /%/, id); });

on('Lookout reaches further and leaves alone who is close', () => {
  const w = world(), t = put(w, 'bolt', ['sharpshooter'], px, pz), r = t.stats.range, [near, far] = [crowd(w, [[px + 7, pz]])[0], crowd(w, [[px, pz + r * 0.95]])[0]];
  run(w, [near, far], 4); assert.equal(near.lost, 0); assert.ok(far.lost > 0);
  const w2 = world(), u = put(w2, 'arc', ['sharpshooter'], px, pz), a = crowd(w2, [[px + 7, pz]]); run(w2, a, 4); assert.equal(a[0].lost, 0, 'a Tesla too'); assert.ok(u);
});
on('Close Quarters: four times as many shots with somebody at its feet', () => {
  const shots = (d: number) => { const w = world(), t = put(w, 'bolt', ['barrage'], px, pz), c = crowd(w, [[px + d, pz]]); run(w, c, 6); return t.shotCounter; };
  const r = shots(3) / shots(9); assert.ok(r > 3.6 && r < 4.4, r.toFixed(2));
});
on('Vulture: twice the damage where another tower lit the fire, not where its own did', () => {
  const lost = (specs: string[], burnt: boolean, own: ElementId = 'gold') => { const w = world(), t = put(w, 'bolt', specs, px, pz, own), c = crowd(w, [[px + 8, pz]]); let dealt = 0;
    for (let k = 0; k < 4; k++) { if (burnt) { w.eBurn[c[0].i] = 3; w.eBurnDps[c[0].i] = 1e-6; w.led.burnBy[c[0].i] = w.led.row(999); } run(w, c, 1); } dealt = t.damageDealt; return dealt; };
  const r = lost(['ruin'], true) / lost(['ruin'], false); assert.ok(r > 1.85 && r < 2.15, r.toFixed(2));
  const self = lost(['ruin'], false, 'fire') / lost([], false, 'fire'); assert.ok(Math.abs(self - 1) < 0.1, self.toFixed(2));
});
on('Ambush: ten quiet seconds are ten seconds at triple speed', () => {
  const w = world(), t = put(w, 'bolt', ['tempest'], px, pz); run(w, [], 20); assert.ok(Math.abs(t.saved - AMBUSH.most) < 0.1);
  const c = crowd(w, [[px + 8, pz]]), n0 = t.shotCounter; run(w, c, 5); const fast = t.shotCounter - n0; run(w, c, 8); const n1 = t.shotCounter; run(w, c, 5); const slow = t.shotCounter - n1;
  assert.ok(fast / slow > 2.8 && fast / slow < 3.2, `${fast} against ${slow}`);
});
on('Lone Giant grows in battle, and shrinks when a tower is built beside it', () => {
  const w = world(), t = put(w, 'cannon', ['apotheosis'], px, pz), d = t.stats.damage, r = t.stats.range;
  run(w, [], 30); assert.equal(t.stats.damage, d, 'not without enemies'); const c = crowd(w, [[px + 14, pz]]);
  run(w, c, GIANT.step * GIANT.most + 2); assert.ok(Math.abs(t.stats.damage / d - 2.5) < 0.01); assert.ok(Math.abs(t.stats.range / r - 1.5) < 0.01);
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
on('Storm of Steel: eight enemies all round are all hit, one alone gets one round', () => {
  const ring = Array.from({ length: STORM.barrels }, (_, k) => [px + Math.sin((k * Math.PI) / 4) * 9, pz + Math.cos((k * Math.PI) / 4) * 9] as [number, number]);
  const w = world(), t = put(w, 'bolt', ['steelstorm'], px, pz), c = crowd(w, ring); let most = 0; run(w, c, 3, () => { most = Math.max(most, w.projectiles.length); }); for (const p of c) assert.ok(p.lost > 0);
  const w1 = world(), one = crowd(w1, [ring[0]]); put(w1, 'bolt', ['steelstorm'], px, pz); run(w1, one, 3); const w0 = world(), bare = crowd(w0, [ring[0]]); put(w0, 'bolt', [], px, pz); run(w0, bare, 3);
  assert.ok(one[0].lost < 0.6 * bare[0].lost); assert.ok(t);
  // with Sweep it is eight fans: all round, without aiming
  const w2 = world(), all = crowd(w2, ring); put(w2, 'bolt', ['beltfed', 'steelstorm'], px, pz); run(w2, all, 5); for (const p of all) assert.ok(p.lost > 0);
});
on('faster paths together are never more than four times as fast', () => {
  const w = world(), t = put(w, 'bolt', ['barrage', 'tempest'], px, pz); t.saved = 9; crowd(w, [[px + 2, pz]]); w.tick(1 / 30); w.saved = 9; assert.ok(w.pace(t, 1 / 30, 17) <= FASTEST);
});
on('a path that would work against another is not offered', () => { assert.ok(!specsForTier(2, 'nova', ['resonantpulse']).some((s) => s.id === 'apotheosis')); assert.ok(specsForTier(2, 'nova', []).some((s) => s.id === 'apotheosis')); });
