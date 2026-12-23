// What the new paths of Gatling, Siege Orb, Focus Lens, Tesla and Harpoon draw: something for each, nothing once it is over, and never without end.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PathFx } from '../src/render/fx/paths2';

const setup = () => {
  const n: Record<string, number> = {}, count = (k: string) => (...a: any[]) => { n[k] = (n[k] ?? 0) + 1; for (const v of a) if (typeof v === 'number') assert.ok(Number.isFinite(v), `${k} gets ${a}`); return true; };
  const pool = (k: string) => ({ emit: count(k), add: count(k), strip: count(k) });
  const h: any = { time: 1, looked: [1], gy: () => 0, add: pool('add'), alpha: pool('alpha'), sprites: pool('sprites'), ribbons: { strip: count('ribbons') }, glowDecals: pool('glow'), darkDecals: pool('dark'), share: () => 1,
    flash: count('flash'), decal: count('decal'), light: count('light'), burst: count('burst'), cone: count('cone'), spears: { foeAt: (i: number, _s: number, o: any) => { o.x = i * 6; o.y = 1; o.z = 5; o.r = 1; return i < 9; } } };
  const fx: any = new PathFx(h);
  const run = (towers: any[], secs = 0.05, w?: any) => { for (let t = 0; t < secs; t += 0.05) { h.time += 0.05; fx.begin(); fx.frame(towers, w, 0.05); fx.end(); } };
  return { n, fx, run, h };
};
const tower = (d: string, path: object, more: object = {}) => ({ id: 1, x: 0, y: 0, z: 0, level: 9, muzzleY: 4, aimYaw: 0, aimPitch: 0, firing: 1, disabled: 0, beamTarget: 1, aimTarget: 1, recipe: { delivery: d, element: 'fire', mods: [] }, stats: { path, range: 20, rate: 1 }, ...more });

test('every standing look draws something', () => {
  const list: [string, any, any?][] = [['sweep', tower('bolt', { sweep: true }, { fan: 1 })], ['storm of steel', tower('bolt', { ring: true })], ['the big one', tower('cannon', { hoard: 4 }, { shells: 3 })], ['solar lance', tower('beam', { lance: true }, { lanceT: 2 })],
    ['thunderhead', tower('arc', { cloud: true }, { cloud: { x: 1, y: 0, z: 2, i: 1, serial: 1 }, cloudT: 0.4 })], ['live wire', tower('arc', { wire: 14 }), { wiresOf: () => [tower('bolt', {}, { x: 9 })] }],
    ['cataclysm', tower('bolt', { tolls: true }, { tolls: 30 })], ['giant', tower('bolt', { giant: true }, { grown: 60 })], ['barbs', tower('harpoon', { barbs: true }), { eCount: 3, eAlive: [1, 1, 1], eSerial: [4, 5, 6], harpoonsIn: () => 5 }]];
  for (const [name, t, w] of list) { const { n, run, fx } = setup(); run([t], 0.05, w); assert.ok(Object.values(n).reduce((a, b) => a + b, 0) + fx.nLump + fx.nBall > 0, name); }
  const plain = setup(); plain.run([tower('bolt', {})]); assert.deepEqual(plain.n, {}, 'a tower without a path costs nothing');
});
test('chains and pits come, go again, and are never more than their meshes hold', () => {
  const { fx, run } = setup();
  for (let k = 0; k < 99; k++) { fx.tie({ a: k % 9, sa: 1, b: (k * 5) % 9, sb: 1, secs: 2, element: 'fire' }); fx.pit({ x: k * 9, y: 0, z: 0, radius: 3, stay: 2, element: 'fire' }); }
  run([]); assert.ok(fx.links.count > 0 && fx.links.count <= fx.links.instanceMatrix.count); assert.ok(fx.lumps.count > 0 && fx.lumps.count <= fx.lumps.instanceMatrix.count);
  run([], 2.2); assert.equal(fx.links.visible || fx.lumps.visible, false);
  fx.tie({ a: 1, sa: 1, b: 20, sb: 1, secs: 9, element: 'fire' }); run([]); assert.equal(fx.links.count, 0, 'a chain to a dead enemy falls');
  fx.haul({ towerId: 1, i: 2, serial: 1, secs: 1, element: 'fire' }); run([tower('harpoon', { winch: 8 })]); assert.ok(fx.links.count > 0, 'the winch has a chain');
});
test('the blow of the lance is over in half a second', () => {
  const { fx, n, run } = setup(); fx.lance({ x0: 0, y0: 9, z0: 0, x1: 9, y1: 1, z1: 0, element: 'fire' }); run([]); assert.ok(n.ribbons >= 2);
  run([], 0.7); const was = n.ribbons; run([]); assert.equal(n.ribbons, was);
});
test('the reach of a Sweep shows only on the tower somebody looks at', () => {
  const t = tower('bolt', { sweep: true }, { fan: 1 }), { n, run, h } = setup(); h.looked = [null, 7]; run([t], 1); assert.deepEqual(n, {}, 'nothing in battle'); h.looked = [null, 1]; run([t]); assert.ok(n.ribbons > 0, 'its fan under the pointer');
});
test('near and far clods are laid out alike in memory, so changing over builds no shader', () => {
  const { fx } = setup(), of = (g: any) => { const k = Object.keys(g.attributes).sort(); return [k, k.map((a) => k.findIndex((b) => g.attributes[b] === g.attributes[a]))]; }; assert.deepEqual(of(fx.few), of(fx.many));
});
