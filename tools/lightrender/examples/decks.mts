// Viaducts and tunnel mouths on plain ground, without textures or trees: seconds instead of minutes.
//   LR_OPEN=0..1 opens the paving over the road below; LR_LAYOUT=4 LR_SEED=3 LR_TARGET=x,z LR_DIST=60 LR_ANGLE=degrees round the target, or LR_CAM=x,y,z,tx,ty,tz
import type * as T from 'three/webgpu';
import { generateMap, heightAt, roadAt, pathPoint, pathSeg, MAP_HALF, CHASM_FLOOR } from '../../../src/sim/map.ts';
import { layoutJob } from '../../../src/render/environment/layout.ts';
import { applyDeckFade, decksJob, footMaterial } from '../../../src/render/environment/decks.ts';
import { buildBridgesGeometry } from '../../../src/render/environment/bridges.ts';
import { BIOMES } from '../../../src/render/environment/biomes.ts';
import { runNow } from '../../../src/perf/scheduler.ts';
import { gameplayCamera } from '../metrics.mts';

export default async (THREE: typeof T, TSL: typeof import('three/tsl')) => {
  const E = process.env, map = generateMap(Number(E.LR_SEED ?? 3), (E.LR_BIOME ?? 'barrows') as never, Number(E.LR_LAYOUT ?? 4)), S = BIOMES[map.biome], L = runNow(layoutJob(map));
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x9fb4c8);
  const n = 400, g = new THREE.PlaneGeometry(200, 200, n, n).rotateX(-Math.PI / 2), P = g.getAttribute('position'), C = new Float32Array(P.count * 3);
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), z = P.getZ(i), y = L.hAt(x, z), r = roadAt(map, x, z), s = L.slopeAt(x, z);
    P.setY(i, y);
    const c = y < CHASM_FLOOR + 8 ? [0.03, 0.03, 0.06] : r > 0.5 ? [0.16, 0.11, 0.07] : s > 0.8 ? [0.2, 0.19, 0.17] : [0.12, 0.17, 0.07];
    C.set(c, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.computeVertexNormals();
  const ground = new THREE.Mesh(g, new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 1 })); ground.receiveShadow = ground.castShadow = true;
  scene.add(ground);
  const decks = runNow(decksJob(map, L, S)), mat = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.9 });
  const open = new THREE.MeshStandardNodeMaterial({ roughness: 0.9 }); open.colorNode = TSL.attribute('color', 'vec3');
  const fade = applyDeckFade(open, decks.spans); decks.spans.forEach((_, i) => fade(i, Number(E.LR_OPEN ?? 0)));
  if (decks.foot) scene.add(new THREE.Mesh(decks.foot, footMaterial()));
  for (const geo of [decks.geo, buildBridgesGeometry(L, S, map.seed).geo]) if (geo) { const m = new THREE.Mesh(geo, geo === decks.geo ? open : mat); m.castShadow = m.receiveShadow = true; scene.add(m); }
  if (decks.dark) scene.add(new THREE.Mesh(decks.dark, new THREE.MeshBasicNodeMaterial({ color: 0 })));
  console.log('deck vertices', decks.geo?.getAttribute('position').count, 'mouths', decks.mouths.length);
  // a file of foes as posts, tall ones among them, to judge size and what the stone hides
  const q = { x: 0, z: 0, tx: 0, tz: 0 };
  map.paths.forEach((p, k) => { for (let s = 8, i = 0; s < p.length - 6; s += 3.2, i++) {
    pathPoint(p, s, q); const big = i % 14 === 7, h = big ? 7.5 : 1.6, m = new THREE.Mesh(new THREE.CapsuleGeometry(big ? 1.6 : 0.45, h * 0.6, 4, 10), new THREE.MeshStandardNodeMaterial({ color: [0xff6a30, 0x3a90ff, 0x50d060][p.road % 3] }));
    m.position.set(q.x, (p.lvl[pathSeg(p, s)] ? p.y[pathSeg(p, s)] : heightAt(map, q.x, q.z)) + h / 2, q.z); m.castShadow = true; scene.add(m);
  } void k; });
  const sun = new THREE.DirectionalLight(0xfff0d8, 4); sun.position.set(-60, 90, 40); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.002; sun.shadow.normalBias = 0.2;
  Object.assign(sun.shadow.camera, { left: -MAP_HALF, right: MAP_HALF, top: MAP_HALF, bottom: -MAP_HALF, near: 1, far: 300 });
  scene.add(sun, new THREE.HemisphereLight(0xbcd0ff, 0x554a3a, 1.6));
  let camera: T.PerspectiveCamera;
  const [tx, tz] = (E.LR_TARGET ?? '0,0').split(',').map(Number);
  if (E.LR_CAM) { const v = E.LR_CAM.split(',').map(Number); camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 2000); camera.position.set(v[0], v[1], v[2]); camera.lookAt(v[3], v[4], v[5]); }
  else {
    camera = gameplayCamera(new THREE.Vector3(tx, 0, tz), Number(E.LR_DIST ?? 60)) as T.PerspectiveCamera;
    if (E.LR_ANGLE) { const a = (Number(E.LR_ANGLE) * Math.PI) / 180, d = camera.position.clone().sub(new THREE.Vector3(tx, 0, tz)).applyAxisAngle(new THREE.Vector3(0, 1, 0), a); camera.position.set(tx, 0, tz).add(d); camera.lookAt(tx, 0, tz); }
  }
  camera.updateMatrixWorld();
  return { scene, camera, shadows: true };
};
