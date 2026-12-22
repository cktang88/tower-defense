// Road readability contract (docs/research/readability-and-rendering.md §4): nothing taller than 0.4 m stands
// on the road, and no prop overhangs the road surface at the gameplay pitch from any yaw. Render-free (rung 1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { generateMap, type BiomeId } from '../src/sim/map';
import { computeLayout } from '../src/render/environment/layout';
import { BIOMES } from '../src/render/environment/biomes';
import { shownOf, type Scattered } from '../src/render/environment/cull';
import type { ScatterMesh } from '../src/render/instances';
import { buildProps } from '../src/render/environment/props';

const PITCH = 0.98; // gameplay camera pitch (src/main.ts)
const ROAD_SURFACE = 3.0; // metres from the centre line where the paved / packed surface ends (terrain.ts rEdge)
// way-markers and verge dressing are placed on the verge on purpose and stay low
const EXEMPT = /^(braziers|edge-stones|tufts|grass|light-pools|flames)/;

export function roadIntrusions(seed: number, biome: BiomeId) {
  const map = generateMap(seed, biome);
  const L = computeLayout(map);
  const props = buildProps(L, map, BIOMES[biome], [], false);
  const bad: { family: string; x: number; z: number; h: number; d: number }[] = [];
  const m4 = new THREE.Matrix4(), box = new THREE.Box3(), cot = 1 / Math.tan(PITCH);
  for (const o of props.objects) {
    const mesh = o as Scattered;
    if (!((mesh as THREE.InstancedMesh).isInstancedMesh || (mesh as ScatterMesh).isScatter) || EXEMPT.test(mesh.name)) continue;
    mesh.geometry.computeBoundingBox();
    for (let i = 0; i < shownOf(mesh); i++) {
      mesh.getMatrixAt(i, m4);
      if (m4.elements[0] === 0 && m4.elements[5] === 0) continue; // cleared instance
      box.copy(mesh.geometry.boundingBox!).applyMatrix4(m4);
      const gb = mesh.geometry.boundingBox!;
      const cx = m4.elements[12], cz = m4.elements[14];
      const sx = Math.hypot(m4.elements[0], m4.elements[1], m4.elements[2]);
      const h = box.max.y - L.hAt(cx, cz);
      if (h < 0.4) continue;
      // footprint (bounding circle) grown by the screen-space lean of its top at the gameplay pitch
      const r = Math.max(-gb.min.x, gb.max.x, -gb.min.z, gb.max.z) * sx * 0.7 + h * cot * 0.5;
      let d = Infinity;
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        d = Math.min(d, L.roadDistAt(cx + Math.cos(a) * r, cz + Math.sin(a) * r));
      }
      d = Math.min(d, L.roadDistAt(cx, cz));
      if (d < ROAD_SURFACE) bad.push({ family: mesh.name, x: +cx.toFixed(1), z: +cz.toFixed(1), h: +h.toFixed(1), d: +d.toFixed(2) });
    }
  }
  props.dispose();
  return bad;
}

for (const biome of ['barrows', 'frost', 'inferno'] as BiomeId[]) {
  test(`no props stand on or overhang the road (${biome})`, () => {
    for (const seed of [1, 3, 7]) {
      const bad = roadIntrusions(seed, biome);
      assert.equal(bad.length, 0, `${biome} seed ${seed}: ${bad.length} intrusions, e.g. ${JSON.stringify(bad.slice(0, 6))}`);
    }
  });
}

test('the light of a brazier lies on the land: a flat pool is cut off in a hard line by every slope', () => {
  const map = generateMap(3, 'barrows'), L = computeLayout(map), pools = buildProps(L, map, BIOMES.barrows, [], false).objects.find((o) => o.name === 'light-pools') as THREE.Mesh;
  const p = pools.geometry.attributes.position, lit = pools.geometry.attributes.lit; let seen = 0;
  for (let i = 0; i < p.count; i++) if (lit.getX(i) > 0) { seen++; assert.ok(p.getY(i) > L.hAt(p.getX(i), p.getZ(i)), `corner ${i} is under the ground`); }
  assert.ok(seen > 500);
});
