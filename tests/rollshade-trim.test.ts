// The build leaves rollshade's unused spells out of the download (tools/rollshade-trim.mjs). What the game casts must stay whole.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three/webgpu';
import { ELEMENTS, MOVES, leaveOut, noiseInSlices, trimRollshade } from '../tools/rollshade-trim.mjs';
import { ROLLSHADE_ELEMENT } from '../src/render/fx/palette';

const src = fs.readFileSync(new URL('../node_modules/rollshade/index.js', import.meta.url), 'utf8'), cut = trimRollshade(src);

test('every spell the sim can cast, in every element, is still in the download', () => {
  const types = fs.readFileSync(new URL('../src/sim/types.ts', import.meta.url), 'utf8');
  const spells = [.../t: 'cast'; spell: ([^;]+);/.exec(types)![1].matchAll(/'(\w+)'/g)].map((m) => m[1]);
  assert.ok(spells.length >= 6);
  assert.deepEqual(spells.filter((s) => !MOVES.includes(s)), []);
  assert.deepEqual(Object.values(ROLLSHADE_ELEMENT).filter((e) => !ELEMENTS.includes(e)), []);
  for (const m of MOVES) assert.ok(cut.includes(`\n${m}.defaults = {`) && cut.includes(`\nfunction ${m}(ctx, p) {`), m);
});

test('only entries of tables and what runs loops and statuses are cut: nothing else is added or changed, and a different library stops the build', () => {
  const lines = leaveOut(src).split('\n'), all = src.split('\n'); let k = 0;
  for (const l of lines) { if (!l || /are left out of this build|^\tstatuses = \{ count: 0, /.test(l)) continue; while (k < all.length && all[k] !== l) k++; assert.ok(k++ < all.length, `not in the original, or out of order: ${l}`); }
  assert.ok(cut.length < src.length * 0.93);
  assert.throws(() => trimRollshade(src.replace('\nvar RANGES = {', '\nvar LIMITS = {')));
  assert.throws(() => trimRollshade(src.replace('\n\ttornado,', '')));
  assert.throws(() => trimRollshade(src.replace('\n\tloop(name, at', '\n\tplace(name, at')));
});

test('the noise picture painted in slices is the one the library paints', () => {
  const part = (s: string): string => s.slice(s.indexOf('//#region src/runtime/noise.ts'), s.indexOf('\nvar tnoise'));
  const theirs = new Function('THREE', `${part(src)}; return noiseTexture();`)(THREE) as THREE.DataTexture;
  const made = noiseInSlices(src), tail = made.slice(made.lastIndexOf('\nvar noisePainter;')).replace('export ', '');
  const [ours, paint] = new Function('THREE', `${part(made)}${tail}; return [noiseTexture(), paintNoise];`)(THREE) as [THREE.DataTexture, () => Generator<void, void>];
  let slices = 0; for (const g = paint(); !g.next().done;) slices++;
  assert.ok(slices > 20); assert.deepEqual(ours.image.data, theirs.image.data);
});
