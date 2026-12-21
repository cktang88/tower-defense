// Element effects without a GPU: what gets drawn, how much of it, and what it costs the CPU.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { generateMap, pathPoint } from '../src/sim/map';
import { Surface, SURF, SURF_N } from '../src/sim/surface';
import { GroundLayers, FIRE, ICE, BURNT, CORPSE } from '../src/render/elements/ground';
import { GroundFx } from '../src/render/elements/groundfx';
import { Statues } from '../src/render/elements/statues';
import { Marks } from '../src/render/elements/marks';
import { ElementUnits } from '../src/render/elements/units';
import { gameplayCamera } from '../tools/lightrender/metrics.mts';

const map = generateMap(3, 'barrows');
const p = pathPoint(map.paths[0], 70, { x: 0, z: 0, tx: 0, tz: 0 });

test('ground cells ease in and out, scorched earth stays for the wave and heals at the next', () => {
  const S = new Surface(map), g = new GroundLayers(), k = S.cell(p.x, p.z);
  S.fuel.fill(0); // nothing for the fire to creep over
  S.ignite(k, 10, 1);
  g.update(S, 0.05, 1);
  assert.ok(g.v[FIRE][k] > 0.1 && g.v[FIRE][k] < 0.6, 'fire does not pop in');
  for (let t = 0; t < 8; t += 0.1) { S.update(0.1, () => 0.99); g.update(S, 0.1, 1); }
  assert.equal(S.kind[k], SURF.NONE);
  assert.equal(g.v[FIRE][k], 0); assert.equal(g.v[BURNT][k], 1);
  for (let t = 0; t < 7; t += 0.1) g.update(S, 0.1, 2);
  assert.equal(g.v[BURNT][k], 0); assert.equal(g.live.length, 0, 'a clean field costs nothing');
});

test('another agent can add a ground layer with setLayer alone', () => {
  const S = new Surface(map), g = new GroundLayers(), k = S.cell(p.x, p.z);
  g.setLayer(CORPSE, k, 0.5);
  for (let t = 0; t < 1; t += 0.1) g.update(S, 0.1, 1);
  assert.equal(g.v[CORPSE][k], 0.5);
  g.setLayer(CORPSE, k, 0);
  for (let t = 0; t < 2; t += 0.1) g.update(S, 0.1, 1);
  assert.equal(g.live.length, 0);
});

test('a field of fire and ice stays inside the sprite caps and cost little CPU time', () => {
  const S = new Surface(map), g = new GroundLayers(), fx = new GroundFx(new THREE.Scene(), map), cam = gameplayCamera(new THREE.Vector3(0, 0, 0), 120);
  for (let k = 0; k < SURF_N * SURF_N; k++) if (k % 100 < 50) S.ignite(k, 10, 1); else S.glaze(k, 1);
  for (let f = 0; f < 20; f++) { g.update(S, 0.05, 1); fx.update(g, cam); }
  assert.ok(g.v[ICE].some((v) => v > 0.9));
  assert.ok(fx.sprites.count > 300 && fx.sprites.count < 700, `sprites ${fx.sprites.count}`);
  assert.ok(fx.crystals.count > 100 && fx.crystals.count < 550, `crystals ${fx.crystals.count}`);
  const ms: number[] = [];
  for (let f = 0; f < 30; f++) { g.update(S, 0.001, 1); fx.update(g, cam); ms.push(g.ms + fx.ms); }
  const med = ms.sort((a, b) => a - b)[15];
  console.log(`# ground: 10,000 live cells cost ${med.toFixed(2)} ms`);
  assert.ok(med < 8, `${med} ms`);
});

test('a statue shows its load, and one that shatters leaves no body', () => {
  const st = new Statues(new THREE.Group()), un = new ElementUnits(st, new Marks(new THREE.Group())), f = () => new Float32Array(4);
  const v: any = { eFrozen: f(), eStatue: new Uint8Array(4), eIce: f(), eHp: f().fill(100) };
  v.eFrozen.set([3, 3, 0.8, 0]); v.eStatue.set([1, 1, 0, 0]); v.eIce.set([20, 500, 0, 0]);
  un.setClock(0.2); un.beginUnits();
  for (let i = 0; i < 4; i++) un.unit(v, i, i * 5, 0, 0, 0, 2.6, 1, 60);
  assert.equal(st.pool.count, 3);
  const load = (i: number) => st.pool.data[i * 8 + 6];
  assert.ok(Math.abs(load(0) - 0.2) < 1e-5 && load(1) > 1, 'a lethal load passes 1');
  assert.ok(st.pool.data[2 * 8 + 5] < st.pool.data[5] * 0.5, 'a heavy is only crusted to the knees');
  assert.ok(un.gone(0) && !un.gone(2) && !un.gone(3));
});
