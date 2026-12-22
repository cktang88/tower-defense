import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseHordeGlb } from '../src/render/horde/skinned';
import { ENEMY_TYPES } from '../src/sim/enemies';
// @ts-expect-error untyped tool module
import { FAR } from '../tools/monsters/far.mjs';

test('every kind carries a far-crowd mesh: a fraction of the triangles, the same size, kits kept apart, one strong joint', () => {
  for (const { kind } of ENEMY_TYPES) {
    const b = fs.readFileSync(`public/assets/models/horde/${kind}.glb`), m = parseHordeGlb(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, kind);
    assert.equal(m.lods.length, 3, `${kind}: run node tools/monsters/far.mjs`);
    const [, mid, far] = m.lods;
    assert.ok(far.tris < mid.tris * ((FAR.kinds[kind] ?? FAR.share) + 0.11), `${kind}: ${far.tris} of ${mid.tris} tris`);
    const top = (g: typeof far.geom) => { let y = 0; const p = g.attributes.position; for (let i = 0; i < p.count; i++) y = Math.max(y, p.getY(i)); return y; };
    assert.ok(Math.abs(top(far.geom) / top(mid.geom) - 1) < 0.1, `${kind}: height ${top(far.geom)} vs ${top(mid.geom)}`);
    const ix = far.geom.index!, kit = far.geom.attributes.variant, w = far.geom.attributes.skinWeight;
    for (let t = 0; t < ix.count; t += 3) { const k = kit.getX(ix.getX(t)); assert.ok(kit.getX(ix.getX(t + 1)) === k && kit.getX(ix.getX(t + 2)) === k, `${kind}: a triangle spans two kits`); }
    for (let v = 0; v < w.count; v++) assert.ok(w.getX(v) >= Math.max(w.getY(v), w.getZ(v), w.getW(v)));
  }
});
