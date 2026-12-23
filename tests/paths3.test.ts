// The pieces the last paths of eight weapons add to the picture: there when they should be, gone when they are over, and never more than their mesh holds.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three/webgpu';
import { far, setFxView } from '../src/render/fx/view';
import { PathParts, standing, slabGeo, rockGeo3, kegGeo, flagGeo, splinterGeo, mineGeo } from '../src/render/fx/paths3';
import { ELEMENTS_IN } from '../src/sim/world';

const flat = () => 0, land = () => 0;
const tower = (o: object): any => ({ id: 1, x: 0, y: 0, z: 0, recipe: { delivery: 'nova', element: 'fire', mods: [] }, shotCounter: 0, disabled: 0, ...o, stats: { path: (o as any).path } });
const shot = (o: object): any => ({ active: true, kind: 'bolt', x: 0, y: 1, z: 0, vx: 10, vy: 0, vz: 0, size: 0.3, age: 0.2, towerId: 1, element: 'fire', ...o });
const now = (p: PathParts, k: keyof PathParts['n']) => (p.mesh.visible ? p.n[k] : 0);

test('a Heartquake drives slabs out of the ground and they are gone two seconds later', () => {
  const p = new PathParts(); p.on({ t: 'quake', x: 0, y: 0, z: 0, radius: 12, element: 'fire', towerId: 1 }, 5, land, () => undefined);
  p.frame({ projectiles: [] }, 5.6, flat); assert.ok(now(p, 'slab') > 35); p.frame({ projectiles: [] }, 7.5, flat); assert.equal(now(p, 'slab'), 0);
  p.on({ t: 'quake', x: 0, y: 0, z: 0, radius: 12 }, 8, land, () => undefined); p.frame({ projectiles: [] }, 8.5, flat); assert.equal(now(p, 'slab'), 0, "a Warlord's own does not");
});
test('the Obelisk gathers a slab a pulse', () => { const p = new PathParts(); for (const [n, want] of [[0, 0], [1, 1], [4, 4], [5, 0]]) { p.frame({ projectiles: [], towers: [tower({ shotCounter: n, path: { quake: 5 } })] }, 1, flat); assert.equal(now(p, 'slab'), want); } });
test('a Standing Stone stands as long as it blocks', () => { const p = new PathParts(); p.on({ t: 'rock', x: 0, y: 0, z: 0, radius: 2.6, stay: 5, element: 'frost' }, 1, land, () => undefined); for (const [t, n] of [[1.1, 1], [5.9, 1], [7, 0]]) { p.frame({ projectiles: [] }, t, flat); assert.equal(now(p, 'rock'), n, `at ${t}`); } });
test('pennants, kegs and splinters go only with their own path', () => {
  const p = new PathParts(), all = 7, shots = [shot({ kind: 'mine', vx: 0 }), shot({ kind: 'mine', vx: 0, hunt: 3 }), shot({ kind: 'familiar' }), shot({ all })];
  p.frame({ projectiles: shots, towers: [tower({ path: {} })] }, 1, flat); assert.deepEqual([now(p, 'flag'), now(p, 'keg'), now(p, 'splinter')], [0, 0, 0]);
  p.frame({ projectiles: shots, towers: [tower({ path: { field: 40, keg: true, white: true } })] }, 1, flat); assert.deepEqual([now(p, 'mine'), now(p, 'flag'), now(p, 'keg'), now(p, 'splinter')], [2, 0, 1, ELEMENTS_IN(all).length]);
  p.frame({ projectiles: Array.from({ length: 900 }, () => shot({ all })), towers: [tower({ path: { white: true } })] }, 1, flat); assert.equal(now(p, 'splinter'), 420);
});
test('rubble tumbles only beside the boulders of a Landslide', () => { let n = 0; const p = new PathParts(), lump = () => { n++; }, s = (slide: boolean): any => ({ id: 1, state: 1, wait: 0, slide, x: 0, y: 1, z: 0, r: 1.5, yaw: 0, went: 3, element: 'fire' }); p.frame({ projectiles: [], stones: [s(false)] }, 1, flat, undefined, lump); assert.equal(n, 0); p.frame({ projectiles: [], stones: [s(true)] }, 1, flat, undefined, lump); assert.equal(n, 9); });
test('every piece is light: under 700 triangles', () => { for (const g of [slabGeo(), rockGeo3(), kegGeo(), flagGeo(), splinterGeo(), mineGeo()]) assert.ok((g.index?.count ?? g.attributes.position.count) / 3 < 700); });
test('a slab shoots out, stands and sinks', () => { assert.equal(standing(0, 1), 0); assert.ok(standing(0.13, 1) > 1); assert.ok(Math.abs(standing(0.9, 1) - 1) < 0.01); assert.equal(standing(1.8, 1), 0); });
test('pieces get simpler only from about zoom 50 outwards', () => {
  const at = (zoom: number) => { const c = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 900); c.position.set(0, 3 + Math.sin(0.98) * zoom, Math.cos(0.98) * zoom); c.lookAt(0, 3, 0); c.updateMatrixWorld(); setFxView(c, () => 3); return far(); };
  const p = new PathParts(), corners = () => { p.frame({ projectiles: [shot({ kind: 'familiar' })], towers: [tower({ path: { keg: true } })] }, 1, flat); return p.mesh.geometry.drawRange.count; };
  assert.equal(at(40), 0); const near = corners(); assert.equal(at(62), 1); const off = corners(); setFxView(null);
  assert.ok(near === kegGeo().attributes.position.count && off > 0 && off < near / 3, `${near} ${off}`);
});
test('a Minefield has a pennant for each patch of up to eight mines, and it does not wander', () => {
  const p = new PathParts(), T = tower({ path: { field: 40 } }), mines = Array.from({ length: 40 }, (_, k) => shot({ kind: 'mine', vx: 0, x: (k % 10) * 1.8, z: Math.floor(k / 10) * 1.8 }));
  p.frame({ projectiles: mines, towers: [T] }, 1, flat); const n = now(p, 'flag'), at = JSON.stringify((p as any).flags.map((f: any) => [f.x, f.z])); assert.equal(now(p, 'mine'), 40); assert.ok(n >= 4 && n <= 8, `${n}`);
  for (let t = 1; t < 9; t++) { mines[t * 4].active = false; p.frame({ projectiles: mines, towers: [T] }, 1 + t, flat); } assert.ok(at.startsWith(JSON.stringify((p as any).flags.map((f: any) => [f.x, f.z])).slice(0, 9)));
  p.frame({ projectiles: [], towers: [T] }, 12, flat); assert.equal(now(p, 'flag') + now(p, 'mine'), 0);
});
