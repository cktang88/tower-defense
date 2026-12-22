// The barricade and the militia: right size beside the foes, no dearer than the foes, damage that can be read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { palisadeGeometry, stageAt, STAGES, VARIANTS } from '../src/render/structures/palisade';
import { dyePost, postGeometry } from '../src/render/structures/muster';
import { MilitiaRenderer, MILITIA_HEIGHT } from '../src/render/militia';
import { loadMilitiaNode } from '../tools/structures-scenes/militia-node.mts';
import { ENEMY_TYPES, ENEMY_INDEX } from '../src/sim/enemies';
import { RENDER_SCALE } from '../src/render/horde/scale';

const seen = (k: 'goblin' | 'ogre' | 'orc') => ENEMY_TYPES[ENEMY_INDEX[k]].height * RENDER_SCALE[ENEMY_INDEX[k]];
const tris = (g: THREE.BufferGeometry) => (g.index ? g.index.count : g.getAttribute('position').count) / 3;

test('barricade: taller than a goblin, shorter than two, as wide as the road it blocks', () => {
  for (let v = 0; v < VARIANTS; v++) {
    const g = palisadeGeometry(v, 0), b = g.boundingBox!;
    assert.ok(b.max.y > seen('goblin') * 1.3 && b.max.y < seen('goblin') * 2, `${b.max.y} m`);
    assert.ok(Math.abs(b.max.x - b.min.x - 11) < 0.8, 'width');
    assert.ok(b.min.y < -0.2, 'its foot is in the ground');
    assert.ok(tris(g) < 7200, `${tris(g)} triangles`); // an orc's full mesh
    assert.ok(tris(palisadeGeometry(v, 0, true)) < 1800);
  }
});

test('barricade: every stage of damage has less wall above a goblin\'s head than the one before', () => {
  assert.deepEqual([1, 0.8, 0.5, 0.3, 0.05].map(stageAt), [0, 1, 2, 3, 4]);
  for (let v = 0; v < VARIANTS; v++) {
    const high = Array.from({ length: STAGES }, (_, s) => { const p = palisadeGeometry(v, s).getAttribute('position'); let n = 0; for (let i = 0; i < p.count; i++) if (p.getY(i) > 2.7) n++; return n; });
    for (let s = 1; s < STAGES; s++) assert.ok(high[s] < high[s - 1], `variant ${v}: ${high}`);
    assert.ok(high[STAGES - 1] < high[0] * 0.35, `variant ${v}: ${high}`);
  }
});

test('militia: a man stands as tall as an orc, costs no more than one, and all men share one shader', async () => {
  assert.ok(Math.abs(MILITIA_HEIGHT - seen('orc')) < 0.25);
  assert.ok(tris(postGeometry()) < 3500, `banner post: ${tris(postGeometry())} triangles`);
  const g = globalThis as any, ctx = new Proxy({}, { get: () => () => ({ width: 0 }), set: () => true }); // eslint-disable-line @typescript-eslint/no-explicit-any
  const el = () => ({ width: 1, height: 1, style: {}, getContext: () => ctx, addEventListener() {}, removeEventListener() {} });
  g.document ??= { createElement: el, createElementNS: el }; // the shared grain texture is drawn on a canvas
  await loadMilitiaNode();
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(), men = new MilitiaRenderer({ scene, camera, quality: 'high' } as any, false); // eslint-disable-line @typescript-eslint/no-explicit-any
  await men.load();
  const man = (x: number) => ({ x, z: 0, ox: 0, oz: 0, yaw: 0, hp: 60, maxHp: 100, respawn: 0, swing: 0, hitT: 0 });
  const posts = Array.from({ length: 4 }, (_, i) => ({ id: i + 1, x: i * 20, z: 0, dmg: 1, soldiers: [man(i * 20), man(i * 20 + 2), man(i * 20 + 4)] }));
  const w = { posts, foot: () => 0, map: { heights: new Float32Array(1 << 20) } } as any; // eslint-disable-line @typescript-eslint/no-explicit-any
  men.update(w, 0, camera);
  const group = scene.getObjectByName('militia')!, count = (n: string) => ((group.getObjectByName(n) as THREE.Mesh).geometry as THREE.InstancedBufferGeometry).instanceCount;
  assert.equal(count('militia-lod0') + count('militia-lod1'), 12); assert.equal(count('militia-health'), 12);
  const [near, far] = ['militia-lod0', 'militia-lod1'].map((n) => group.getObjectByName(n) as THREE.Mesh);
  assert.ok(tris(near.geometry) <= 7200 && tris(far.geometry) <= 720, `${tris(near.geometry)} / ${tris(far.geometry)}`);
  assert.equal(near.material, far.material, 'one shader for both');
  // the fallen lie for a moment, then are gone until they are back on their feet
  for (const p of posts) for (const s of p.soldiers) { s.respawn = 10; s.hp = 0; }
  let t = 0; const run = (sec: number) => { for (let k = 0; k < sec * 30; k++) men.update(w, (t += 1 / 30), camera); };
  run(1); assert.equal(count('militia-lod0') + count('militia-lod1'), 12); assert.equal(count('militia-health'), 0);
  run(2.5); assert.equal(count('militia-lod0') + count('militia-lod1'), 0);
  for (const p of posts) for (const s of p.soldiers) { s.respawn = 0; s.hp = 100; }
  run(0.2); assert.equal(count('militia-lod0') + count('militia-lod1'), 12);
});

test('militia banner: takes the colour won with Goals and gives it back', () => {
  const col = postGeometry().getAttribute('color'), was = Float32Array.from(col.array);
  dyePost(new THREE.Color(0x208030));
  let green = 0; for (let i = 0; i < col.count; i++) if (Math.abs(col.getY(i) - was[i * 3 + 1]) > 1e-6) { green++; assert.ok(col.getY(i) > col.getX(i) && col.getY(i) > col.getZ(i)); }
  assert.ok(green > 200 && green < col.count / 3, `${green} of ${col.count}`);
  dyePost(null);
  for (let i = 0; i < was.length; i++) assert.ok(Math.abs((col.array as Float32Array)[i] - was[i]) < 1e-5);
});
