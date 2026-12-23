import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three/webgpu';
import { generateMap, LAYOUTS } from '../src/sim/map';
import { BIOMES } from '../src/render/environment/biomes';
import { carvedLook, decodeCarving, provideCarving, type Carving } from '../src/render/environment/carved';
import { computeLayout } from '../src/render/environment/layout';
import { landmarksJob, type LandmarkParts } from '../src/render/environment/landmarks';
import { runNow } from '../src/perf/scheduler';
import { gameplayCamera } from '../tools/lightrender/metrics.mts';

const bytes = (n: Carving): ArrayBuffer => { const b = fs.readFileSync(new URL(`../public/assets/models/env/landmark-${n}.bin`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
const tris = (g: THREE.BufferGeometry): number => (g.index?.count ?? g.getAttribute('position').count) / 3;

test('carved landmarks: whole files, right way out, at most 12,000 triangles and 140 kB', () => {
  const look = carvedLook(BIOMES.barrows, [0.2, 0.2, 0.2]);
  for (const n of ['king', 'sword', 'skull'] as const) {
    const b = bytes(n), g = decodeCarving(b, look(n), new THREE.Matrix4()), p = g.getAttribute('position'), q = g.getAttribute('normal'), I = g.index!;
    assert.ok(tris(g) <= 12000 && b.byteLength < 140 * 1024, `${n}: ${tris(g)} triangles, ${b.byteLength} bytes`);
    let out = 0; const a = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3(), m = new THREE.Vector3(), e = new THREE.Vector3();
    for (let i = 0; i < I.count; i += 3) { a.fromBufferAttribute(p, I.getX(i)); c.fromBufferAttribute(p, I.getX(i + 1)).sub(a); d.fromBufferAttribute(p, I.getX(i + 2)).sub(a); m.fromBufferAttribute(q, I.getX(i)); for (const k of [1, 2]) m.add(e.fromBufferAttribute(q, I.getX(i + k))); if (c.cross(d).dot(m) > 0) out++; }
    assert.ok(out > I.count / 3 * 0.95, `${n}: ${out} of ${I.count / 3} faces look outwards`);
  }
});

test('every landmark stands, in at most three draws, and lets go of what it made', async () => {
  for (const n of ['king', 'sword', 'skull'] as const) provideCarving(n, bytes(n));
  for (let l = 0; l < LAYOUTS.length; l++) {
    const map = generateMap(3, 'barrows', l), parts = runNow(landmarksJob(map, computeLayout(map), BIOMES.barrows)) as LandmarkParts;
    await new Promise((r) => setTimeout(r, 0));
    let n = 0, sum = 0; for (const o of parts.objects) o.traverse((q) => { const g = (q as THREE.Mesh).geometry; if (!g || q.name === 'landmark-far') return; n++; sum += tris(g); assert.ok([...(g.getAttribute('position').array as Float32Array)].every(Number.isFinite), LAYOUTS[l].name); });
    assert.ok(n <= 3 && sum < 45000, `${LAYOUTS[l].name}: ${n} draws, ${sum} triangles`);
    if (map.landmarks.some((q) => q.kind === 'colossus' || q.kind === 'sword')) assert.ok(sum > 9000 && sum <= 12000, `${LAYOUTS[l].name}: the figure with all that stands round it has ${sum} triangles`);
    if (process.env.SHOW) console.log(LAYOUTS[l].name, n, sum);
    parts.dispose();
  }
});

test('the quarry walls stay off the road: nothing knee-high within 3 m of its middle', () => {
  for (const seed of [3, 11, 29]) {
    const l = LAYOUTS.findIndex((q) => q.name === 'The Quarry'), map = generateMap(seed, 'barrows', l), L = computeLayout(map), parts = runNow(landmarksJob(map, L, BIOMES.barrows)) as LandmarkParts;
    const mesh = parts.objects.find((o) => o.name === 'landmark') as THREE.Mesh, p = mesh.geometry.getAttribute('position'); let worst = 9, at = '';
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), d = L.roadDistAt(x, z); if (p.getY(i) > L.hAt(x, z) + 0.5 && d < worst) { worst = d; at = `${x.toFixed(1)}, ${z.toFixed(1)}`; } }
    if (process.env.SHOW) console.log(seed, worst.toFixed(2), at);
    assert.ok(worst > 3, `seed ${seed}: ${worst.toFixed(2)} m at ${at}`); parts.dispose();
  }
});

test('the statue goes clear where it stands before the roads, also while the game is paused, and stays whole from the usual side', async () => {
  provideCarving('king', bytes('king'));
  const map = generateMap(3, 'barrows', 0), L = computeLayout(map), parts = runNow(landmarksJob(map, L, BIOMES.barrows)) as LandmarkParts; await new Promise((r) => setTimeout(r, 0));
  const c = parts.clear!, cam = (d: number, pitch: number, yaw: number) => gameplayCamera(new THREE.Vector3(3, 0, 8), d, pitch, yaw), look = (q: THREE.PerspectiveCamera, from: number) => { for (let t = from; t < from + 3; t += 0.1) c.look(q, t); return c.now; };
  assert.equal(look(cam(50, 0.5, 1.9), 0), 1); assert.equal(look(cam(62, 0.98, 0), 10), 0); assert.equal(look(cam(120, 0.98, 0), 20), 0);
  parts.dispose();
});
