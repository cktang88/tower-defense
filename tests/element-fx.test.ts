// Element effects without a GPU: what gets drawn, how much of it, and what it costs the CPU.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { generateMap, pathPoint } from '../src/sim/map';
import { Surface, SURF, SURF_N, TRAIT_BY_ID } from '../src/sim/surface';
import { GroundLayers, FIRE, ICE, BURNT, CORPSE } from '../src/render/elements/ground';
import { GroundFx } from '../src/render/elements/groundfx';
import { Statues } from '../src/render/elements/statues';
import { GoldFx, heapRadius } from '../src/render/elements/gold';
import { TraitProps, TRAIT_PROPS } from '../src/render/elements/props';
import { LabelGate, LABELS, LEARN, letterPx } from '../src/render/elements/callouts';
import { Moments } from '../src/render/elements/moments';
import { Resists, RESIST_CAP, START_GAP, ROOM } from '../src/render/elements/resist';
import { Marks, MARK, MARK_CAP } from '../src/render/elements/marks';
import { ElementUnits } from '../src/render/elements/units';
import { gameplayCamera } from '../tools/lightrender/metrics.mts';

const map = generateMap(3, 'barrows');
const p = pathPoint(map.paths[0], 70, { x: 0, z: 0, tx: 0, tz: 0 });

test('ground cells ease in and out, scorched earth fades once the fire is out', () => {
  const S = new Surface(map), g = new GroundLayers(), k = S.cell(p.x, p.z);
  S.fuel.fill(0); // nothing for the fire to creep over
  S.ignite(k, 10, 1);
  g.update(S, 0.05);
  assert.ok(g.v[FIRE][k] > 0.1 && g.v[FIRE][k] < 0.6, 'fire does not pop in');
  for (let t = 0; t < 8; t += 0.1) { S.update(0.1, () => 0.99); g.update(S, 0.1); }
  assert.equal(S.kind[k], SURF.NONE);
  assert.equal(g.v[FIRE][k], 0); assert.ok(g.v[BURNT][k] > 0.05, 'the mark is still there');
  for (let t = 0; t < 13; t += 0.1) g.update(S, 0.1);
  assert.equal(g.v[BURNT][k], 0); assert.equal(g.live.length, 0, 'a clean field costs nothing');
});

test('another agent can add a ground layer with setLayer alone', () => {
  const S = new Surface(map), g = new GroundLayers(), k = S.cell(p.x, p.z);
  g.setLayer(CORPSE, k, 0.5);
  for (let t = 0; t < 1; t += 0.1) g.update(S, 0.1);
  assert.equal(g.v[CORPSE][k], 0.5);
  g.setLayer(CORPSE, k, 0);
  for (let t = 0; t < 2; t += 0.1) g.update(S, 0.1);
  assert.equal(g.live.length, 0);
});

test('a field of fire and ice stays inside the sprite caps and cost little CPU time', () => {
  const S = new Surface(map), g = new GroundLayers(), fx = new GroundFx(new THREE.Scene(), map), cam = gameplayCamera(new THREE.Vector3(0, 0, 0), 120);
  for (let k = 0; k < SURF_N * SURF_N; k++) if (k % 100 < 50) S.ignite(k, 10, 1); else S.glaze(k, 1);
  for (let f = 0; f < 20; f++) { g.update(S, 0.05); fx.update(g, cam); }
  assert.ok(g.v[ICE].some((v) => v > 0.9));
  assert.ok(fx.sprites.count > 40 && fx.sprites.count < 700, `sprites ${fx.sprites.count}`);
  assert.ok(fx.crystals.count > 100 && fx.crystals.count < 550, `crystals ${fx.crystals.count}`);
  const ms: number[] = [];
  for (let f = 0; f < 30; f++) { g.update(S, 0.001); fx.update(g, cam); ms.push(g.ms + fx.ms); }
  const med = ms.sort((a, b) => a - b)[15];
  console.log(`# ground: 10,000 live cells cost ${med.toFixed(2)} ms`);
  assert.ok(med < 8, `${med} ms`);
});

test('a statue shows its load, and one that shatters leaves no body', () => {
  const G = new THREE.Group(), st = new Statues(G), mk = new Marks(G), un = new ElementUnits(st, mk, new GoldFx(G, mk, () => 0), new Moments(mk), new TraitProps(G)), f = () => new Float32Array(4);
  const v: any = { ePoison: f(), eAir: f(), eY: f(), eFrozen: f(), eStatue: new Uint8Array(4), eIce: f(), eHp: f().fill(100) };
  v.eFrozen.set([3, 3, 0.8, 0]); v.eStatue.set([1, 1, 0, 0]); v.eIce.set([20, 500, 0, 0]);
  un.setClock(0.2); un.beginUnits();
  for (let i = 0; i < 4; i++) un.unit(v, i, i * 5, 0, 0, 0, 2.6, 1, 60);
  assert.equal(st.pool.count, 3);
  const load = (i: number) => st.pool.data[i * 8 + 6];
  assert.ok(Math.abs(load(0) - 0.2) < 1e-5 && load(1) > 1, 'a lethal load passes 1');
  assert.ok(st.pool.data[2 * 8 + 5] < st.pool.data[5] * 0.8 && st.pool.data[5] < 2.6 * 0.5, 'a statue to the hips, a heavy only to the knees');
  assert.ok(un.gone(0) && !un.gone(2) && !un.gone(3));
});

test('coins fly from the kill to the pile, the heap waits for them, and its size follows its worth', () => {
  const G = new THREE.Group(), mk = new Marks(G), gold = new GoldFx(G, mk, () => 0);
  const w: any = { piles: [{ x: 4, z: 0, value: 20, life: 5, chasers: 0 }] };
  gold.coins.begin(1);
  gold.update(w, 0.05, [{ t: 'death', x: 0, y: 0, z: 0, type: 0, element: 'gold', scale: 1 }], 5);
  assert.ok(gold.coins.pool.count >= 4);
  assert.equal(gold.heaps.count, 0, 'nothing lies there before the first coin lands');
  const D = gold.coins.pool.data, t = (4 - 1.5) / D[4];
  assert.ok(D[4] > 0 && t < 1, 'thrown towards the pile');
  for (let k = 0; k < 40; k++) gold.update(w, 0.05, [], 5);
  assert.equal(gold.heaps.count, 1);
  assert.ok(Math.abs(gold.heaps.data[4] - heapRadius(20)) < 0.02);
  assert.ok(heapRadius(4) * 2 * 17 > 25, 'a handful is 25 px wide at zoom 62');
});

test('a mass shove or a mass infection draws a handful of big signs, not one per foe', () => {
  const G = new THREE.Group(), mk = new Marks(G), mo = new Moments(mk), un = new ElementUnits(new Statues(G), mk, new GoldFx(G, mk, () => 0), mo, new TraitProps(G));
  const n = 400, f = () => new Float32Array(n), v: any = { ePoison: f().fill(3), eAir: f(), eY: f(), eFrozen: f(), eShoved: f().fill(0.5), eVx: f().fill(-8), eVz: f() };
  un.beginUnits();
  for (let i = 0; i < n; i++) un.unit(v, i, (i % 20) * 0.8, 0, Math.floor(i / 20) * 0.8, 0, 2.6, 1, 60);
  assert.ok(mo.live.length > 10 && mo.live.length < 160, `${mo.live.length} signs for 400 foes on 16 x 16 m`);
  for (let t = 0; t < 1.2; t += 0.1) mo.update(0.1);
  assert.equal(mo.live.length, 0);
});

test('every trait wears something that reads at the gameplay camera', () => {
  assert.equal(TRAIT_PROPS.length, TRAIT_BY_ID.length, 'a prop entry per TRAIT_BY_ID entry');
  const pr = new TraitProps(new THREE.Group()), pxPerM = 720 / (2 * Math.tan((38 * Math.PI) / 360) * 62), H = 1.1 * 2.48; // a goblin
  for (let t = 1; t < TRAIT_BY_ID.length; t++) {
    let px = 0, tris = 0;
    for (const { def, pool } of pr.pools[t]) {
      const g = pool.mesh.geometry, b = new THREE.Box3().setFromBufferAttribute(g.attributes.position as THREE.BufferAttribute), s = b.getSize(new THREE.Vector3());
      px = Math.max(px, Math.max(s.x, s.y, s.z) * H * def.size * pxPerM); tris += g.attributes.position.count / 3;
    }
    assert.ok(px >= 22, `${TRAIT_BY_ID[t]!.name}: ${px.toFixed(0)} px`);
    assert.ok(tris < 1100, `${TRAIT_BY_ID[t]!.name}: ${tris} triangles`);
  }
});

test('a reaction is named the first three times ever, then once a wave at most, never two at once', () => {
  const g = new LabelGate(); let saves = 0; g.learnt = () => saves++;
  let until = 0; const by: Record<string, number>[] = [];
  /** 60 s of battle with every reaction going off all the time */
  const wave = (n: number): void => {
    g.wave = n; const said: Record<string, number> = {}; by.push(said);
    for (let t = n * 100; t < n * 100 + 60; t += 0.1) for (const name of LABELS) {
      const life = g.allow(name, t); if (!life) continue;
      assert.ok(t >= until, 'never two at once'); until = t + life; said[name] = (said[name] ?? 0) + 1;
    }
  };
  for (let n = 1; n <= 4; n++) wave(n);
  for (const name of LABELS) { assert.equal(by[0][name], LEARN.times, `${name} is learnt in the first wave`); for (const w of by.slice(1)) assert.equal(w[name], 1, `${name}: once a wave`); }
  assert.equal(saves, LEARN.times * LABELS.length);
  // the next siege, and the next visit: the player still knows them
  const later = new LabelGate(); later.made = { ...g.made }; later.wave = 1; let k = 0;
  for (let t = 0; t < 60; t += 0.1) if (later.allow('steam', t)) k++;
  assert.equal(k, 1);
  later.reset(); assert.ok(later.allow('steam', 100), 'a new siege counts its waves anew');
  assert.ok(letterPx(720, false) < 14 && letterPx(720, true) < 17 && letterPx(390, false) >= 11, 'small, and still readable on a phone');
});

test('10,000 foes with every sign at once stay inside the caps and cost little CPU time', () => {
  const G = new THREE.Group(), mk = new Marks(G), mo = new Moments(mk), st = new Statues(G), pr = new TraitProps(G), gold = new GoldFx(G, mk, () => 0), un = new ElementUnits(st, mk, gold, mo, pr);
  const n = 10000, f = () => new Float32Array(n), v: any = { eType: new Uint8Array(n), eAnim: f(), ePoison: f(), eAir: f(), eY: f(), eFrozen: f(), eStatue: f(), eIce: f(), eHp: f().fill(9), eCarry: f(), eTrait: new Uint8Array(n), eRewound: f(), eFury: f(), eShoved: f(), eGround: f(), eVx: f(), eVz: f() };
  for (let i = 0; i < n; i++) { // a third plain, half of the rest equipped, the others spread over the signs
    const k = i % 12;
    if (k < 4) v.eTrait[i] = 1 + (i % 8); else if (k === 4) v.eFury[i] = 2; else if (k === 5) v.eCarry[i] = 5; else if (k === 6) v.eRewound[i] = 1; else if (k === 7) v.ePoison[i] = 3;
    if (i % 200 === 0) { v.eFrozen[i] = 2; v.eStatue[i] = 1; }
  }
  const ms: number[] = [];
  for (let q = 0; q < 24; q++) {
    un.setClock(1 / 60); const t0 = performance.now();
    un.beginUnits(); for (let i = 0; i < n; i++) un.unit(v, i, (i % 100) * 1.5, 0, Math.floor(i / 100) * 1.5, 0, 2.6, 1, 50 + (i % 70));
    mo.update(1 / 60); mk.commit(); st.commit(); pr.commit(); gold.commit(); ms.push(performance.now() - t0);
  }
  const med = ms.sort((a, b) => a - b)[12];
  console.log(`# units: 10,000 foes cost ${med.toFixed(2)} ms, ${mk.pool.count} marks`);
  assert.ok(mk.pool.count <= MARK_CAP);
  assert.ok(med < 12, `${med} ms`);
});

test('shrugged-off blows: a few cues spread over the pack, whatever the sim reports, and none for what is out of view', () => {
  const mk = new Marks(new THREE.Group()), rs = new Resists(mk), cam = gameplayCamera(new THREE.Vector3(0, 0, 0), 62), n = 400;
  const f = (g: (i: number) => number) => Float32Array.from({ length: n }, (_, i) => g(i)), at = (i: number) => (i % 20) * 1.2 - 12;
  const w: any = { eCount: n, eAlive: f(() => 1), eType: f(() => 0), eX: f(at), eY: f(() => 0), eZ: f((i) => Math.floor(i / 20) * 1.2 - 12), eScale: f(() => 1), eSerial: f((i) => i) };
  const say = (i: number): any => ({ t: 'resist', x: w.eX[i], y: 1.1, z: w.eZ[i], element: 'frost' });
  const seen = new Set<number>(); let starts = 0, most = 0, k = 0;
  const sec = 6, slots = rs.cues.slice();
  for (let t = 0; t < sec; t += 1 / 60) {
    const was = rs.cues.map((c) => c.t);
    mk.begin(); mk.open(); rs.update(w, 1 / 60, Array.from({ length: 6 }, () => say((k += 7) % n)), cam);
    rs.cues.forEach((c, i) => { if (c.t < was[i]) { starts++; seen.add(c.foe); } });
    const live = rs.cues.filter((c) => c.t < 0.9);
    assert.equal(mk.pool.count, live.length); most = Math.max(most, live.length);
    for (const a of live) for (const b of live) assert.ok(a === b || Math.hypot(a.x - b.x, a.z - b.z) >= ROOM);
  }
  assert.ok(most >= 3 && most <= RESIST_CAP, `${most} at once`);
  assert.ok(starts <= sec / START_GAP + 1, `${starts} starts for ${6 * 60 * sec} events`);
  assert.ok(seen.size > starts * 0.7, 'spread over the pack');
  assert.deepEqual(rs.cues, slots, 'the pool is reused, never grown');
  const o = mk.pool.data; assert.equal(o[6], MARK.RESIST); assert.equal(o[3], 1, 'carries its element');
  assert.ok(o[4] * 0.52 * (720 / (2 * Math.tan((38 * Math.PI) / 360) * 62)) > 25, 'the symbol is over 25 px at zoom 62');
  rs.reset(); w.eX[0] = 90;
  rs.update(w, 1, [say(0)], cam); assert.equal(rs.live, 0);
  rs.update(w, 1, [say(210)], cam); assert.equal(rs.live, 1);
});

test('fire on the outermost cells never reaches the picture\'s border, which is repeated over the land beyond the board', async () => {
  const { GroundLayers } = await import('../src/render/elements/ground'), { Surface, SURF_N, SURF } = await import('../src/sim/surface'), { generateMap } = await import('../src/sim/map');
  const g = new GroundLayers(), S = new Surface(generateMap(3, 'barrows'));
  for (const k of [0, SURF_N * 40, SURF_N * 40 + 1, SURF_N * 41 - 1]) { S.kind[k] = SURF.FIRE; S.life[k] = 5; if (!S.active.includes(k)) S.active.push(k); }
  g.update(S, 1);
  const { texA } = await import('../src/render/elements/ground') as any, A = texA.image.data as Uint8Array;
  assert.ok(A[(SURF_N * 40 + 1) * 4] > 100, 'one cell in, it burns');
  for (let i = 0; i < SURF_N; i++) for (const k of [i, i * SURF_N, i * SURF_N + SURF_N - 1, (SURF_N - 1) * SURF_N + i]) for (let c = 0; c < 4; c++) assert.equal(A[k * 4 + c], 0);
  g.clear();
});

test('a foe with nothing to show may take the short way: the same calls and the same memory as the long one', () => {
  const N = 40, log: string[][] = [[], []], f = () => new Float32Array(N);
  const spy = (l: string[], name: string): any => new Proxy({}, { get: (_, k) => (...a: unknown[]) => { l.push(`${name}.${String(k)} ${a.join()}`); } });
  const [a, b]: any[] = log.map((l) => new ElementUnits(spy(l, 'statues'), spy(l, 'marks'), spy(l, 'gold'), spy(l, 'moments'), spy(l, 'props')));
  const v: any = { eCount: N, ePoison: f(), eAir: f(), eGrav: f(), eY: f(), eFrozen: f(), eStatue: new Uint8Array(N), eIce: f(), eHp: f().fill(9), eYaw: f(), eShoved: f(), eVx: f().fill(3), eVz: f(), eTrait: new Uint8Array(N), eFury: f(), eAnim: f(), eType: new Uint8Array(N), eAlive: f().fill(1) };
  let r = 7, short = 0; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 60; k++) {
    for (const n of ['ePoison', 'eAir', 'eGrav', 'eFrozen', 'eShoved', 'eFury', 'eStatue']) for (let i = 0; i < N; i++) if (rnd() < 0.08) v[n][i] = rnd() < 0.7 ? 0 : 1;
    for (const u of [a, b]) { u.setClock(0.02); u.beginUnits(); }
    for (let i = 0; i < N; i++) {
      const yaw = rnd() * 6; a.unit(v, i, i, 0, k, yaw, 2, 1, 50);
      if (b.plain(v, i)) { b.yaw[i] = yaw; short++; } else b.unit(v, i, i, 0, k, yaw, 2, 1, 50);
    }
  }
  assert.ok(short > 400, `${short} went the short way`); assert.deepEqual(log[1], log[0]);
  for (const n of ['iceAge', 'inIce', 'wasSick', 'wasShoved', 'yaw']) assert.deepEqual(b[n], a[n], n);
});
