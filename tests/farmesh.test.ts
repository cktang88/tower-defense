import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseHordeGlb } from '../src/render/horde/skinned';
import { ENEMY_TYPES, ENEMY_INDEX } from '../src/sim/enemies';
import { RENDER_SCALE } from '../src/render/horde/scale';
import { Vector3 } from 'three/webgpu';

// the most of the crowd mesh a far mesh may keep; two rare kinds need more: six thin legs, and a staff longer than its owner
// (kinds with a body built by hand, tools/monsters/crowd/, count triangles instead: their crowd mesh is already lean)
const MOST: Record<string, number> = {}, BUILT: Record<string, [number, number]> = { goblin: [520, 265], orc: [520, 265], skeleton: [520, 265], burrower: [520, 310], ogre: [520, 290], imp: [520, 265], shaman: [520, 265], wraith: [520, 265], juggernaut: [1000, 620] };

test('every kind carries a far-crowd mesh: a fraction of the triangles, the same size, kits kept apart, one strong joint', () => {
  for (const { kind } of ENEMY_TYPES) {
    const b = fs.readFileSync(`public/assets/models/horde/${kind}.glb`), m = parseHordeGlb(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, kind);
    assert.equal(m.lods.length, 3, `${kind}: run node tools/monsters/far.mjs`);
    const [, mid, far] = m.lods;
    const built = BUILT[kind]; assert.ok(built ? mid.tris <= built[0] && far.tris <= built[1] : far.tris < mid.tris * (MOST[kind] ?? 0.45), `${kind}: ${far.tris} of ${mid.tris} tris`);
    const top = (g: typeof far.geom) => { let y = 0; const p = g.attributes.position; for (let i = 0; i < p.count; i++) y = Math.max(y, p.getY(i)); return y; };
    assert.ok(Math.abs(top(far.geom) / top(mid.geom) - 1) < 0.1, `${kind}: height ${top(far.geom)} vs ${top(mid.geom)}`);
    const ix = far.geom.index!, kit = far.geom.attributes.variant, w = far.geom.attributes.skinWeight;
    for (let t = 0; t < ix.count; t += 3) { const k = kit.getX(ix.getX(t)); assert.ok(kit.getX(ix.getX(t + 1)) === k && kit.getX(ix.getX(t + 2)) === k, `${kind}: a triangle spans two kits`); }
    for (let v = 0; v < w.count; v++) assert.ok(w.getX(v) >= Math.max(w.getY(v), w.getZ(v), w.getW(v)));
  }
});

// Thin shafts vanish from simplified meshes and leave the spearhead floating: the crowd carries them as whole four-sided bars.
test('spears and axes keep their shaft in the crowd: a whole bar in both crowd meshes, at least 1.4 px wide at zoom 62', () => {
  const PX = 720 / (2 * Math.tan((19 * Math.PI) / 180) * 62); // pixels per metre
  for (const [kind, long] of [['goblin', 0.6], ['orc', 1], ['skeleton', 1.5]] as const) {
    const t = ENEMY_INDEX[kind], b = fs.readFileSync(`public/assets/models/horde/${kind}.glb`), m = parseHordeGlb(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, kind);
    const scale = (ENEMY_TYPES[t].height * RENDER_SCALE[t]) / m.height;
    const j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()), bin = 28 + b.readUInt32LE(12);
    const mark = (lod: number) => { const c = j.accessors[j.meshes[lod].primitives[0].attributes._VARIANT], w = j.bufferViews[c.bufferView]; return (i: number) => b[bin + (w.byteOffset ?? 0) + (c.byteOffset ?? 0) + i * (w.byteStride ?? 4) + 1]; };
    for (const [name, lod] of [['near', 1], ['far', 2]] as const) {
      const { geom } = m.lods[lod], p = geom.attributes.position, ix = geom.index!, bar = mark(lod), bars = new Set<number>();
      for (let i = 0; i < ix.count; i++) if (bar(ix.getX(i)) === 1) bars.add(ix.getX(i));
      assert.equal(bars.size, 8, `${kind} ${name}: ${bars.size} bar corners`);
      const q = [...bars].map((i) => new Vector3().fromBufferAttribute(p, i)), d = q.slice(1).map((r) => r.distanceTo(q[0])).sort((x, y) => x - y);
      assert.ok(d[0] * scale * PX > 1.4, `${kind} ${name}: ${(d[0] * scale * PX).toFixed(2)} px wide`);
      assert.ok(d[6] > long, `${kind} ${name}: ${d[6].toFixed(2)} long`);
    }
  }
});

// A simplified blade became a flat pale slab across the body: blades are exact plates (P.blade), marked 2, and dark but for the cutting edge.
test('blades keep their outline and their dark iron in both crowd meshes', () => {
  for (const [kind, kits] of [['goblin', [1, 4]], ['orc', [1, 8]], ['skeleton', [2, 8]]] as const) {
    const b = fs.readFileSync(`public/assets/models/horde/${kind}.glb`), m = parseHordeGlb(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, kind);
    const j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()), bin = 28 + b.readUInt32LE(12);
    for (const lod of [1, 2]) for (const bit of kits) {
      const { geom } = m.lods[lod], c = j.accessors[j.meshes[lod].primitives[0].attributes._VARIANT], w = j.bufferViews[c.bufferView], at = bin + (w.byteOffset ?? 0) + (c.byteOffset ?? 0), corners = new Set<number>();
      for (let t = 0; t < geom.index!.count; t++) { const i = geom.index!.getX(t), o = at + i * (w.byteStride ?? 4); if (b[o + 1] === 2 && ((b[o] - 10) & bit)) corners.add(i); }
      assert.ok(corners.size >= 12, `${kind} lod${lod} kit ${bit}: ${corners.size} blade corners`);
      const col = geom.attributes.color, sum = [...corners].reduce((s, i) => s + (col.getX(i) + col.getY(i) + col.getZ(i)) / 3, 0) / corners.size;
      assert.ok(sum < 0.4, `${kind} lod${lod} kit ${bit}: blade value ${sum.toFixed(2)}`);
    }
  }
});
