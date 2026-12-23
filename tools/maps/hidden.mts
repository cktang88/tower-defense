// Do trees, outcrops and landmarks hide foes? Rays from the camera to points 0.8 m over the roads and 2.5 m over towers (18 m apart here),
// against the pieces just as they are drawn for that camera. What the land itself covers does not count.
//   node --import tsx tools/maps/hidden.mts [maps=0,1,..7] [biome=barrows] [seed=3]      WHO=1: which of them, at the low angles too
import * as THREE from 'three/webgpu';
import { buildProps } from '../../src/render/environment/props';
import { computeLayout } from '../../src/render/environment/layout';
import { generateMap, canBuild, LAYOUTS } from '../../src/sim/map';
import { BIOMES } from '../../src/render/environment/biomes';
import { atHour, hourOf } from '../../src/render/environment/hours';
import { shapeOf, shownOf } from '../../src/render/environment/cull';
import { landmarksJob, type LandmarkParts } from '../../src/render/environment/landmarks';
import { HIDES } from '../../src/render/environment/seeThrough';
import { provideCarving } from '../../src/render/environment/carved';
import { runNow } from '../../src/perf/scheduler';
import { gameplayCamera } from '../lightrender/metrics.mts';
import fs from 'node:fs';
for (const n of ['king', 'sword', 'skull'] as const) { const b = fs.readFileSync(new URL(`../../public/assets/models/env/landmark-${n}.bin`, import.meta.url)); provideCarving(n, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); }
const [which = '0,1,2,3,4,5,6,7', biome = 'barrows', seed = '3'] = process.argv.slice(2);
for (const l of which.split(',').map(Number)) {
  const map = generateMap(Number(seed), biome as never, l), L = computeLayout(map, true), props: any = buildProps(L, map, atHour(BIOMES[biome as never], hourOf(biome as never, l)), [], true);
  const mine = props.objects.filter((o: any) => /^(firs|outcrops|pines|oaks|dead-|bleached)/.test(o.name)), who: Record<string, number> = {}, marks = runNow(landmarksJob(map, L, BIOMES[biome as never])) as LandmarkParts, ray = new THREE.Raycaster(), roads: number[][] = [], places: number[][] = [];
  for (const p of map.paths) for (let i = 4; i < p.pts.length / 2 - 4; i += 5) if (!p.lvl[i]) for (const u of [-1.8, 0, 1.8]) roads.push([p.pts[i * 2] + u, p.pts[i * 2 + 1], 0.8]);
  for (let x = -80; x <= 80; x += 18) for (let z = -80; z <= 80; z += 18) if (canBuild(map, x, z)) places.push([x, z, 2.5]);
  await new Promise((q) => setTimeout(q, 0)); const stones: any[] = []; for (const o of marks.objects) o.traverse((q: any) => { if (q.isMesh && q.name !== 'landmark-far') { q.updateWorldMatrix(true, false); const m = new THREE.Mesh(q.geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); m.matrixAutoUpdate = false; m.matrixWorld.copy(q.matrixWorld); m.name = 'landmark'; stones.push(m); } });
  let line = LAYOUTS[l].name.padEnd(16);
  for (const [zoom, pitch] of [[50, 0.4], [55, 0.5], [25, 0.8], [62, 0.98], [120, 0.98]]) for (const [what, pts] of [['road', roads], ['towers', places]] as const) {
    if (what === 'towers') for (const [x, z] of pts) props.clearArea(x, z, 3.2); else props.regrow(); // as the game does when a tower goes up
    let seen = 0, hid = 0, worst = 0;
    for (let turn = 0; turn < 8; turn++) { let s = 0, h = 0; for (const [tx, tz] of [[-40, -40], [0, -40], [40, -40], [-40, 10], [0, 10], [40, 10], [0, 50]]) {
      const cam = gameplayCamera(new THREE.Vector3(tx, Math.max(0, L.hAt(tx, tz)), tz), zoom, pitch, turn * Math.PI / 4, 16 / 9); cam.updateMatrixWorld(); props.see(cam); const clear = (marks.clear?.share(cam) ?? 0) > HIDES.from;
      const solid = mine.map((o: any) => { const n = shownOf(o), m = new THREE.InstancedMesh(shapeOf(o), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), Math.max(1, n)); (m.instanceMatrix.array as Float32Array).set((o.instanceMatrix.array as Float32Array).subarray(0, n * 16)); m.name = o.name; m.count = o.visible ? n : 0; m.computeBoundingSphere(); return m; });
      for (const [x, z, up] of pts) {
        const P = new THREE.Vector3(x, L.hAt(x, z) + up, z), N = P.clone().project(cam); if (Math.abs(N.x) > 0.95 || Math.abs(N.y) > 0.95 || N.z > 1) continue;
        const d = P.clone().sub(cam.position), far = d.length(); d.normalize();
        let land = false; for (let t = 1.5; t < Math.min(60, far); t += 0.6) { const X = P.x - d.x * t, Z = P.z - d.z * t, Y = P.y - d.y * t; if (Math.max(Math.abs(X), Math.abs(Z)) > 99) break; if (Y < L.hAt(X, Z)) { land = true; break; } } if (land) continue;
        s++; ray.set(cam.position, d); ray.far = far - 0.6; const hit = ray.intersectObjects([...solid, ...clear ? [] : stones], false)[0]; if (hit) { h++; const k = `${zoom}/${pitch} ${what} ${hit.object.name}`; who[k] = (who[k] ?? 0) + 1; }
      }
      solid.forEach((m: any) => m.dispose());
    } seen += s; hid += h; worst = Math.max(worst, h / Math.max(1, s)); }
    line += ` | ${zoom}/${pitch} ${what} ${(hid / seen * 100).toFixed(1)}% (worst turn ${(worst * 100).toFixed(1)}%)`;
  }
  console.log(line); if (process.env.WHO) console.log('   ', Object.entries(who).sort().map(([k, n]) => `${k} ${n}`).join(' | '));
}
process.exit(0);
