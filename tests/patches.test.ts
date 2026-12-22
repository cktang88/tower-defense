// Ground that burns, freezes or poisons: ten patches on one place must look like one (src/render/fx/patches.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GROUND, MAX_NEAR, MAX_PATCHES, NEAR_EACH, depthIn, mergePatches, owns, sites, type Patch } from '../src/render/fx/patches';
import { MAX_FLAMES } from '../src/render/fx/fields';

let seed = 5; const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
const patch = (x: number, z: number, r = 3, env = 1, kind: number = GROUND.BURN, hurts = true): Patch => ({ kind, x, y: 0, z, r, env, hurts, under: false, slot: 0, near: [] });
/** how many patches draw the spot, and how strongly it should show */
const drawn = (kept: Patch[], x: number, z: number): number => kept.filter((p) => owns(p, x, z)).length;
const inside = (all: Patch[], x: number, z: number): boolean => all.some((p) => Math.hypot(p.x - x, p.z - z) < p.r - 0.12);

for (const [what, n, spread] of [['one', 1, 0], ['ten on one place', 10, 1.5], ['sixty in a heap', 60, 7], ['two hundred along the road', 200, 45]] as const)
  test(`every spot of burning ground is drawn once, never twice: ${what}`, () => {
    const all = Array.from({ length: n }, () => patch(rnd() * spread, rnd() * spread * 0.5, 2.5 + rnd() * 1.5)), kept = mergePatches(all);
    let bare = 0, spots = 0;
    for (let x = -4; x < spread + 4; x += 0.31) for (let z = -4; z < spread * 0.5 + 4; z += 0.31) {
      const k = drawn(kept, x, z); assert.ok(k <= 1, `${k} patches draw ${x}, ${z}`);
      if (inside(all, x, z)) { spots++; if (!k) bare++; }
    }
    assert.ok(spots > 100 && bare / spots < (n > 100 ? 0.005 : 0.0005), `${bare} of ${spots} spots that burn do not show it`);
    assert.ok(kept.length <= MAX_PATCHES && kept.every((p) => p.near.length <= NEAR_EACH) && kept.reduce((a, p) => a + p.near.length, 0) <= MAX_NEAR, 'the shader is told of all overlaps');
  });

test('ten patches on one place have the flames of one, and a battlefield on fire has no more than the cap', () => {
  const count = (all: Patch[]) => sites(mergePatches(all), GROUND.BURN, 1.5, 0.6, 0.07, MAX_FLAMES).length;
  const one = count([patch(0, 0)]), ten = count(Array.from({ length: 10 }, () => patch(0, 0)));
  assert.ok(one >= 3, `${one} flames`); assert.equal(ten, one);
  const heap = count(Array.from({ length: 10 }, (_, i) => patch(Math.cos(i) * 0.6, Math.sin(i) * 0.6)));
  assert.ok(heap <= one * 1.6, `${heap} flames on ten patches, ${one} on one`);
  assert.equal(count(Array.from({ length: 300 }, () => patch(rnd() * 120, rnd() * 120))), MAX_FLAMES);
});

test('the edge runs round all of them together', () => {
  const kept = mergePatches([patch(0, 0), patch(3, 0)]);
  assert.equal(kept.length, 2);
  for (const p of kept) assert.ok(depthIn(p, 1.5, 0) > 1.4, 'where they meet is well inside');
  assert.ok(Math.abs(depthIn(kept[0], -2.9, 0) - 0.1) < 1e-6 || Math.abs(depthIn(kept[1], -2.9, 0) - 0.1) < 1e-6);
});

test('a patch that fades out does not take a fresh one with it, and a harmless mark never hides one that hurts', () => {
  const old = patch(0, 0, 4, 0.2), fresh = patch(0, 0, 3, 1);
  assert.deepEqual(mergePatches([old, fresh]).length, 2);
  const mark = patch(0, 0, 5, 1, GROUND.BURN, false), hot = patch(0, 0, 3);
  assert.ok(mergePatches([mark, hot]).includes(hot));
  assert.equal(mergePatches([patch(0, 0, 3), patch(0, 0, 3, 1, GROUND.ICE)]).length, 2, 'other elements are another matter');
});

test('four hundred patches are merged in a few milliseconds', () => {
  const all = Array.from({ length: 400 }, () => patch(rnd() * 90, rnd() * 90, 3)); mergePatches(all);
  const t = process.cpuUsage(); for (let i = 0; i < 10; i++) mergePatches(all);
  const ms = process.cpuUsage(t).user / 1e4; console.log(`# ${ms.toFixed(2)} ms`); assert.ok(ms < 12, `${ms.toFixed(1)} ms`);
});
