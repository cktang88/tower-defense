// Shield-wall (TRAIT_BULWARK): shields stop blasts from the front, and nothing else.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world';
import { generateMap, heightAt } from '../src/sim/map';
import { ENEMY_INDEX } from '../src/sim/enemies';
import { TRAIT_BULWARK, TRAIT_BY_ID, VERB } from '../src/sim/surface';

/** a bearer at the origin facing -z (toward the gate) and a plain goblin `gap` metres behind it; returns the goblin's loss */
function scene(opts: { blast?: [number, number]; bearer?: [number, number]; gap?: number; shield?: boolean; act?: (w: World, at: { x: number; y: number; z: number }) => void }) {
  const w = new World(generateMap(3), 3) as any;
  const X = 0, Z = 40, y = heightAt(w.map, X, Z);
  const put = (type: number, x: number, z: number, equip: number) => {
    const i = w.spawn(type, 0, 0, 1000, 0, equip);
    w.eX[i] = X + x; w.eZ[i] = Z + z; w.eY[i] = y; w.eYaw[i] = Math.PI; // facing -z
    return i;
  };
  const [bx, bz] = opts.bearer ?? [0, 0];
  const b = put(ENEMY_INDEX.orc, bx, bz, opts.shield === false ? 0 : TRAIT_BULWARK), v = put(ENEMY_INDEX.goblin, 0, opts.gap ?? 1.5, 0);
  w.countCrowd(0); w.rebuildGrid(); w.drain();
  const hp = [w.eHp[b], w.eHp[v]];
  if (opts.act) opts.act(w, { x: X, y, z: Z });
  else { const [x, z] = opts.blast!; w.explode(X + x, y + 0.5, Z + z, 6, 100, 'arcane', 0, 1, 0, false); }
  return { w, bearer: hp[0] - w.eHp[b], foe: hp[1] - w.eHp[v], guards: w.drain().events.filter((e: any) => e.t === 'guard') };
}
const open = (blast: [number, number], gap?: number) => scene({ blast, gap, shield: false });

test('a blast in front of the wall is soaked for the foe behind it, and less so for the bearer', () => {
  const s = scene({ blast: [0, -1.5] }), o = open([0, -1.5]);
  assert.ok(Math.abs(s.foe / o.foe - VERB.wallSoak) < 0.02, `${s.foe} vs ${o.foe}`);
  assert.ok(Math.abs(s.bearer / o.bearer - VERB.wallSelf) < 0.02);
  assert.equal(s.guards.length, 1);
});
test('a blast that strikes the bearer itself is soaked too', () => {
  const s = scene({ blast: [0, 0] }), o = open([0, 0]);
  assert.ok(Math.abs(s.foe / o.foe - VERB.wallSoak) < 0.02);
  assert.ok(Math.abs(s.bearer / o.bearer - VERB.wallSelf) < 0.02);
});
test('braced feet: the wall and the foes behind it are not blown off the road', () => {
  const push = (shield: boolean) => scene({ shield, act: (w, at) => { w.explode(at.x, at.y + 0.5, at.z - 1.5, 6, 100, 'arcane', 0, 1, 4, false); } }).w as any;
  const speed = (w: any) => [...w.eAlive].flatMap((a: number, i: number) => (a ? [Math.hypot(w.eVx[i], w.eVz[i])] : []));
  assert.ok(speed(push(true)).every((v) => v === 0));
  assert.ok(speed(push(false)).some((v) => v > 0.5));
});
test('a blast behind the wall is a real answer', () => {
  for (const at of [[0, 1.5], [0, 3], [0, 0.8]] as [number, number][]) assert.equal(scene({ blast: at }).foe, open(at).foe);
});
test('a bearer off to the side shields nobody, nor does one on the far side of the blast', () => {
  assert.equal(scene({ blast: [0, -1.5], bearer: [3.6, 0] }).foe, open([0, -1.5]).foe);
  assert.equal(scene({ blast: [0, -1.5], bearer: [0, -3] }).foe, open([0, -1.5]).foe);
});
test('direct hits and Pulse Obelisks go straight through', () => {
  const direct = (w: any) => { const v = [...w.eType].findIndex((t: number, i: number) => w.eAlive[i] && t === ENEMY_INDEX.goblin); w.hurt(v, 100, 'arcane', 0, false, 1); };
  assert.equal(scene({ act: direct }).foe, scene({ act: direct, shield: false }).foe);
  const pulse = (w: any, at: any) => { const t = w.placeTower({ delivery: 'nova', element: 'arcane', mods: [], when: 'none', what: 'nova' }, at.x, at.z - 2); w.rnd = () => 0.5; w.nova(t, at.x, at.y, at.z - 1.5, 6, 100, 0); };
  const s = scene({ act: pulse });
  assert.ok(s.foe > 0); assert.equal(s.foe, scene({ act: pulse, shield: false }).foe); assert.equal(s.guards.length, 0);
});
test('at most 8 guard events a tick, and the first explains itself once', () => {
  const { w } = scene({ blast: [0, -1.5] });
  for (let k = 0; k < 30; k++) w.explode(0, w.eY[0] + 0.5, 38.5, 6, 1, 'arcane', 0, 1, 0, false);
  assert.ok(w.drain().events.filter((e: any) => e.t === 'guard').length <= 7);
  assert.equal(w.announcements.filter((a: string) => /Shield-wall/.test(a)).length, 1);
  assert.equal(TRAIT_BY_ID[TRAIT_BULWARK]!.name, 'Shield-wall');
});
test('a geared foe says it shrugged a hit off: once a second each, six a tick at most, never for its burn', () => {
  const w = new World(generateMap(3), 3) as any;
  const ids = Array.from({ length: 20 }, () => w.spawn(ENEMY_INDEX.goblin, 0, 0, 1000, 0, 1)); // wet-hides
  const plain = w.spawn(ENEMY_INDEX.goblin, 0, 0, 1000);
  w.countCrowd(0); w.drain();
  const cues = () => w.drain().events.filter((e: any) => e.t === 'resist').length;
  w.hurt(plain, 10, 'fire', 0, false, 1); w.hurt(ids[0], 10, 'frost', 0, false, 1); w.hurt(ids[0], 10, 'fire', 0, false, 1, true);
  assert.equal(cues(), 0);
  w.hurt(ids[0], 10, 'fire', 0, false, 1); w.hurt(ids[0], 10, 'fire', 0, false, 1);
  assert.equal(cues(), 1);
  for (const i of ids) w.hurt(i, 10, 'fire', 0, false, 1);
  assert.equal(cues(), 5);
});
test('Anchored: Arcane wounds close on it and mostly on those beside it, until the anchor falls', () => {
  const w = new World(generateMap(3), 3) as any, put = (x: number, equip: number) => { const i = w.spawn(ENEMY_INDEX.goblin, 0, 0, 1000, 0, equip); w.eX[i] = x; w.eZ[i] = 40; return i; };
  const anchor = put(0, 6), near = put(2.5, 0), far = put(12, 0);
  w.countCrowd(0);
  const loss = (i: number, el: string) => { const h = w.eHp[i]; w.hurt(i, 100, el, 0, false, 1); return h - w.eHp[i]; };
  const full = loss(far, 'arcane');
  assert.ok(Math.abs(loss(anchor, 'arcane') / full - (1 - VERB.traitResist)) < 0.01);
  assert.ok(Math.abs(loss(near, 'arcane') / full - VERB.anchorSoak) < 0.01);
  assert.ok(loss(anchor, 'fire') > full * 0.9 && loss(near, 'fire') > full * 0.9, 'another element breaks it');
  w.kill(anchor, 'fire', 0, 0, false); w.countCrowd(0);
  assert.ok(Math.abs(loss(near, 'arcane') / full - 1) < 0.01);
});
