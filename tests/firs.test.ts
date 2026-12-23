// Firs under a low sun (propGeo.ts pineGeo): full and layered as in the battle paintings, within a budget of corners.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { outcropGeo, pineGeo, topFirst } from '../src/render/environment/propGeo';
import { BIOMES } from '../src/render/environment/biomes';
import { atHour, hourOf } from '../src/render/environment/hours';

test('firs are dark within and paler at the hem, no wider than before, and cheap', () => {
  for (const id of ['barrows', 'frost'] as const) {
    const old = pineGeo(BIOMES[id], 17), g = pineGeo(atHour(BIOMES[id], hourOf(id, 0)), 17), p = g.getAttribute('position'), c = g.getAttribute('color'), sum = [0, 0], n = [0, 0];
    assert.ok(p.count / 3 <= 400, `${id}: ${p.count / 3} triangles`);
    for (let i = 0; i < p.count; i++) { const y = p.getY(i), r = Math.hypot(p.getX(i), p.getZ(i)); if (y < 2 || y > 6) continue; const k = r < 0.4 ? 0 : r > 1.1 ? 1 : -1; if (k >= 0) { sum[k] += c.getY(i); n[k]++; } }
    assert.ok(sum[1] / n[1] > 1.6 * (sum[0] / n[0]), `${id}: hem ${(sum[1] / n[1]).toFixed(3)} against ${(sum[0] / n[0]).toFixed(3)} within`);
    assert.equal(pineGeo(atHour(BIOMES[id], hourOf(id, 0)), 17, false, false).getAttribute('position').count, old.getAttribute('position').count, 'Low keeps its cheaper tree');
    old.computeBoundingBox(); g.computeBoundingBox(); assert.ok(g.boundingBox!.max.x < old.boundingBox!.max.x * 1.12 && g.boundingBox!.max.y < old.boundingBox!.max.y * 1.05);
  }
});

test('from afar firs and broken rock have a third to half of the triangles, in the same outline; top first changes no triangle', () => {
  const S = atHour(BIOMES.barrows, hourOf('barrows', 0)), tris = (g: { index: { count: number } | null; attributes: Record<string, { count: number }> }): number => (g.index?.count ?? g.attributes.position.count) / 3;
  for (const [near, far] of [[pineGeo(S, 5), pineGeo(S, 5, false, true, true)], [outcropGeo(7), outcropGeo(7, true)]] as const) {
    assert.ok(tris(far) < tris(near) * 0.56, `${tris(far)} of ${tris(near)}`);
    near.computeBoundingBox(); far.computeBoundingBox();
    for (const k of ['x', 'y', 'z'] as const) assert.ok(Math.abs(far.boundingBox!.max[k] - near.boundingBox!.max[k]) < 0.75 && Math.abs(far.boundingBox!.min[k] - near.boundingBox!.min[k]) < 0.75, `${k}: ${far.boundingBox!.min[k].toFixed(2)}..${far.boundingBox!.max[k].toFixed(2)} for ${near.boundingBox!.min[k].toFixed(2)}..${near.boundingBox!.max[k].toFixed(2)}`);
    const plain = near.attributes.position.array.slice(), n = tris(near), t = topFirst(near), P = t.attributes.position, I = t.index!;
    assert.equal(tris(t), n); assert.ok(P.count < n * 3 * 0.9, 'corners are shared');
    for (let k = 0; k < n; k++) for (let c = 0; c < 3; c++) for (let q = 0; q < 3; q++) assert.equal(P.array[I.getX(k * 3 + c) * 3 + q], plain[((n - 1 - k) * 3 + c) * 3 + q]);
  }
});
