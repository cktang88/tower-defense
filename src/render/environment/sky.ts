// Sky dome (gradient + sun + TSL clouds), key/fill/back lights with a map-fitted shadow camera,
// and a distance + height fog node (low mist pools in valleys and takes the abyss colour in the gorge).
import * as THREE from 'three/webgpu';
import {
  float, vec2, vec3, positionLocal, positionWorld, positionView, normalize, dot, max, pow, mix, exp, clamp, fog, abs,
} from 'three/tsl';
import type { Engine } from '../engine';
import type { BiomeStyle } from './biomes';
import { nz, col, envTime, ss, type N } from './tsl';
import { MAP_HALF } from '../../sim/map';

export interface SkyRig {
  group: THREE.Group;
  sky: THREE.Mesh;
  sun: THREE.DirectionalLight;
  sunDir: THREE.Vector3;
  update(camera: THREE.Camera): void;
  dispose(): void;
}

export function sunDirection(S: BiomeStyle): THREE.Vector3 {
  const ce = Math.cos(S.sunElevation);
  return new THREE.Vector3(Math.cos(S.sunAzimuth) * ce, Math.sin(S.sunElevation), Math.sin(S.sunAzimuth) * ce).normalize();
}

export function buildSky(engine: Engine, S: BiomeStyle): SkyRig {
  const group = new THREE.Group();
  group.name = 'sky-rig';
  const sunDir = sunDirection(S);

  // ---------- sky dome
  const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false });
  mat.fog = false;
  const d: N = normalize(positionLocal);
  const y: N = d.y;
  const sd: N = max(dot(d, vec3(sunDir.x, sunDir.y, sunDir.z)), 0);
  let sky: N = mix(col(S.skyHorizon), col(S.skyZenith), pow(ss(0.0, 0.75, y), float(0.55)));
  // haze band merges with the distance fog colour so far mountains melt into the sky
  sky = mix(sky, col(S.fogColor), ss(0.22, 0.0, y).mul(0.75));
  sky = mix(sky, col(S.skyGround), ss(0.0, -0.15, y));
  // sun glow
  sky = sky.add(col(S.sunColor).mul(pow(sd, float(6)).mul(0.35).add(pow(sd, float(48)).mul(0.6))));
  // clouds: flat layer projection
  const cuv: N = d.xz.div(y.add(0.18)).mul(70).add(vec2(envTime.mul(1.2), envTime.mul(0.4)));
  const c1: N = nz(cuv, 260).x;
  const c2: N = nz(cuv.add(vec2(13, 71)), 95, 0.6).x;
  const c3: N = nz(cuv, 31, 1.7).w;
  const cn: N = c1.mul(0.6).add(c2.mul(0.3)).add(c3.mul(0.1));
  const cover = 1 - S.cloudCover;
  const cloud: N = ss(cover * 0.9 + 0.1, cover * 0.9 + 0.38, cn).mul(ss(0.0, 0.12, y));
  const lit: N = ss(0.3, 0.85, c2.sub(c1.mul(0.4)).add(sd.mul(0.6)));
  let ccol: N = mix(col(S.cloudShadow), col(S.cloudColor), lit);
  ccol = ccol.add(col(S.sunColor).mul(pow(sd, float(10)).mul(0.9)).mul(ss(0.75, 0.3, cloud)));
  sky = mix(sky, ccol, cloud.mul(0.92));
  // sun disk (behind clouds)
  sky = sky.add(col(S.sunDisk).mul(ss(0.9985, 0.9995, sd)).mul(float(1).sub(cloud)).mul(6));
  if (S.id === 'inferno') {
    // embers glow from below on the cloud undersides
    sky = sky.add(col(0xff4010).mul(ss(0.35, 0.0, y)).mul(0.35));
  }
  mat.colorNode = sky;
  const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(800, 48, 24), mat);
  skyMesh.name = 'sky';
  skyMesh.frustumCulled = false;
  skyMesh.renderOrder = -10;
  group.add(skyMesh);

  // ---------- lights
  const sun = new THREE.DirectionalLight(S.sunColor, S.sunIntensity);
  sun.name = 'sun';
  const target = new THREE.Vector3(0, 0, -5);
  sun.position.copy(target).addScaledVector(sunDir, 260);
  sun.target.position.copy(target);
  sun.castShadow = engine.renderer.shadowMap.enabled;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera as THREE.OrthographicCamera;
  // fit the board (+ a margin for tall mountain edges) in light space
  const lightView = new THREE.Matrix4().lookAt(sun.position, target, new THREE.Vector3(0, 1, 0));
  const inv = lightView.clone().invert();
  const box = new THREE.Box3();
  for (const cx of [-102, 102]) for (const cy of [-22, 42]) for (const cz of [-102, 102]) {
    box.expandByPoint(new THREE.Vector3(cx, cy, cz).sub(sun.position).applyMatrix4(inv));
  }
  sc.left = box.min.x; sc.right = box.max.x; sc.bottom = box.min.y; sc.top = box.max.y;
  sc.near = Math.max(1, -box.max.z - 10); sc.far = -box.min.z + 10;
  sc.updateProjectionMatrix();
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.18;
  sun.shadow.radius = 2.5;
  group.add(sun, sun.target);

  const hemi = new THREE.HemisphereLight(S.hemiSky, S.hemiGround, S.hemiIntensity);
  group.add(hemi);
  const back = new THREE.DirectionalLight(S.backColor, S.backIntensity);
  back.position.set(-sunDir.x * 100, 60, -sunDir.z * 100);
  group.add(back);

  // ---------- fog: exp2 distance + valley mist (abyss tinted deep down)
  const scene = engine.scene;
  scene.fog = new THREE.FogExp2(S.fogColor, S.fogDensity);
  const dist: N = positionView.z.negate();
  const py: N = positionWorld.y;
  // distance fog thinned with altitude (fog *= exp(-y*0.08)) so peaks and spires rise out of the haze
  const hfall: N = exp(max(py, 0).mul(-0.08));
  const fd: N = float(1).sub(exp(dist.mul(S.fogDensity * 1.25).pow(2).negate())).mul(mix(float(0.3), float(1), hfall));
  // height fog anchored at terrain level: thick below the board (valleys, gorge), thinning upward,
  // ramped in with distance so the near play area stays clear while far ground gains aerial depth
  const hgt: N = clamp(exp(py.add(0.5).mul(-0.16)), 0, 1);
  const ground: N = hgt.mul(ss(40, 170, dist)).mul(0.6);
  // the gorge fills with mist that takes the abyss colour deeper down (any distance)
  const gorge: N = ss(-2, -18, py).mul(S.lava ? 0.78 : 0.62);
  const fm: N = ground.max(gorge);
  const mistCol: N = mix(col(S.mistColor), mix(col(S.abyssA).mul(1.5), col(S.abyssB).mul(S.lava ? 0.8 : 0.4 * Math.min(1, S.abyssIntensity) ** 2), ss(-9, -21, py)), ss(-1, -6, py));
  const total: N = float(1).sub(float(1).sub(fd).mul(float(1).sub(fm)));
  const fcol: N = mix(col(S.fogColor), mistCol, fm.div(fd.add(fm).add(1e-4)));
  // beyond the board edge the fog leans to a darker shadow haze so the skirt mountains read as
  // receding rock rather than a flat pale wedge
  const edgeOut: N = max(abs(positionWorld.x), abs(positionWorld.z)).sub(MAP_HALF);
  const fcol2: N = mix(fcol, col(S.farShadow), ss(-5, 70, edgeOut).mul(0.75).mul(float(1).sub(ss(-2, -10, py))));
  (scene as any).fogNode = fog(fcol2, total);
  engine.renderer.toneMappingExposure = S.exposure;

  return {
    group, sky: skyMesh, sun, sunDir,
    update(camera) {
      skyMesh.position.copy(camera.position);
    },
    dispose() {
      skyMesh.geometry.dispose();
      mat.dispose();
      sun.dispose();
      hemi.dispose();
      back.dispose();
    },
  };
}
