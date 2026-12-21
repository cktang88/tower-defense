// Textured close-up monsters (tools/monsters/hero.mjs): no rendering. Framing is in tests/portrait.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseHordeGlb } from '../src/render/horde/skinned';
import { ENEMY_TYPES } from '../src/sim/enemies';

const DIR = 'public/assets/models/horde/';
const man = JSON.parse(fs.readFileSync('public/assets/anim/manifest.json', 'utf8'));
const read = (f: string) => { const b = fs.readFileSync(f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const baked = ENEMY_TYPES.map((d, t) => ({ d, t })).filter(({ d }) => fs.existsSync(`${DIR}hero/${d.kind}.glb`));

test('close-up models share the crowd model scale and rig, stay in budget and come with their maps', () => {
  assert.ok(baked.length > 0);
  for (const { d } of baked) {
    const crowd = parseHordeGlb(read(`${DIR}${d.kind}.glb`), d.kind), m = parseHordeGlb(read(`${DIR}hero/${d.kind}.glb`), d.kind);
    assert.ok(Math.abs(m.height - crowd.height) < 1e-3 * crowd.height, `${d.kind}: height ${m.height} vs ${crowd.height}`);
    const g = m.lods[0].geom, uv = g.attributes.uv, j = g.attributes.skinIndex;
    assert.ok(m.lods[0].tris < 32000, `${d.kind}: ${m.lods[0].tris} tris`);
    for (let i = 0; i < uv.count; i++) assert.ok(uv.getX(i) >= 0 && uv.getX(i) <= 1 && uv.getY(i) >= 0 && uv.getY(i) <= 1, `${d.kind}: uv`);
    let mj = 0; for (let i = 0; i < j.array.length; i++) mj = Math.max(mj, j.array[i]);
    assert.ok(mj < man.types[d.kind].joints, `${d.kind}: joint ${mj}`);
    for (const s of ['c', 'n', 'm']) assert.ok(fs.statSync(`${DIR}hero/${d.kind}_${s}.avif`).size > 4000, `${d.kind}_${s}`);
  }
});
