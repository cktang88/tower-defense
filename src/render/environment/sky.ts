// Sky dome (gradient + sun + TSL clouds), a sun with a map-fitted shadow camera, fill light, the lamp field (../lamps.ts),
// and a distance + height fog node (low mist pools in valleys and takes the abyss colour in the gorge).
import { Lamp, LampField, useLampField } from '../lamps';
import * as THREE from 'three/webgpu';
import {
  sin, length, float, vec2, vec3, positionLocal, positionWorld, positionView, uniform, normalize, dot, max, pow, mix, exp, clamp, abs,
} from 'three/tsl';
import { haze } from '../haze';
import { SHADOW_ONLY } from '../far';
import type { Engine } from '../engine';
import type { BiomeStyle } from './biomes';
import { nz, col, envTime, ss, type N } from './tsl';
import { lookingDown, opened, type Hour } from './hours';
import { useFilm } from '../post/film';
import { MAP_HALF } from '../../sim/map';

export interface SkyRig {
  group: THREE.Group;
  sky: THREE.Mesh;
  sun: THREE.DirectionalLight;
  sunDir: THREE.Vector3;
  update(camera: THREE.Camera): void;
  setShadowFocus(x: number, z: number, radius: number): void;
  /** light the scene with this sky (several can be built, one is active) */
  activate(): void;
  /** all lamps of the scene; update it once a frame */
  field: LampField;
  /** the scene's lamp slots */
  lights: Lamp[];
  dispose(): void;
}

export function sunDirection(S: BiomeStyle): THREE.Vector3 {
  const ce = Math.cos(S.sunElevation);
  return new THREE.Vector3(Math.cos(S.sunAzimuth) * ce, Math.sin(S.sunElevation), Math.sin(S.sunAzimuth) * ce).normalize();
}

/** Lamp slots in every world: gates and braziers share them, and a slot without a lamp stays dark. */
export const LAMPS = 8;

interface LightRig { sun: THREE.DirectionalLight; hemi: THREE.HemisphereLight; lamps: LampField; points: Lamp[]; fog: Record<'fog' | 'mist' | 'abyssA' | 'abyssB' | 'far' | 'density' | 'gorge' | 'band' | 'abyssK', N> }
const rigs = new WeakMap<THREE.Scene, LightRig>();

/** The scene's lights and fog, made once. */
function rigFor(engine: Engine): LightRig {
  const scene = engine.scene, had = rigs.get(scene);
  if (had) return had;
  const group = new THREE.Group();
  group.name = 'light-rig';
  const sun = new THREE.DirectionalLight();
  sun.name = 'sun';
  sun.castShadow = engine.renderer.shadowMap.enabled;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.18;
  sun.shadow.radius = 4;
  sun.shadow.camera.layers.enable(SHADOW_ONLY); // simpler shapes stand in for the big ones
  const hemi = new THREE.HemisphereLight(), lamps = new LampField(); lamps.edged = engine.renderer.shadowMap.enabled;
  useLampField(engine.renderer);
  const points = Array.from({ length: LAMPS }, () => new Lamp(0xffffff, 0, 16, 1.6));
  group.add(sun, sun.target, hemi, lamps, ...points);
  scene.add(group);
  const c = (): N => uniform(new THREE.Color()), f = (): N => uniform(0);
  const U: LightRig['fog'] = { fog: c(), mist: c(), abyssA: c(), abyssB: c(), far: c(), density: f(), gorge: f(), band: f(), abyssK: f() };
  // fog: exp2 distance + valley mist (abyss tinted deep down)
  scene.fog = new THREE.FogExp2(0xffffff, 0);
  const dist: N = positionView.z.negate();
  const py: N = positionWorld.y;
  // distance fog thinned with altitude (fog *= exp(-y*0.08)) so peaks and spires rise out of the haze
  const hfall: N = exp(max(py, 0).mul(-0.08));
  const fd: N = float(1).sub(exp(dist.mul(U.density).pow(2).negate())).mul(mix(float(0.3), float(1), hfall));
  // height fog anchored at terrain level: thick below the board (valleys, gorge), thinning upward,
  // ramped in with distance so the near play area stays clear while far ground gains aerial depth
  const hgt: N = clamp(exp(py.add(0.5).mul(-0.16)), 0, 1);
  // readability: no low mist over the playfield itself (post adds aerial perspective further off, grade.ts); valley mist
  // only pools beyond the board edge, in the skirt valleys
  const edgeOut: N = max(abs(positionWorld.x), abs(positionWorld.z)).sub(MAP_HALF);
  const ground: N = hgt.mul(ss(40, 170, dist)).mul(0.6).mul(ss(-8, 18, edgeOut));
  // the gorge fills with mist that takes the abyss colour deeper down (any distance)
  const gorge: N = ss(-2, -18, py).mul(U.gorge);
  const fm: N = ground.max(gorge);
  const mistCol: N = mix(U.mist, mix(U.abyssA.mul(1.5), U.abyssB.mul(U.abyssK), ss(-9, -21, py)), ss(-1, -6, py));
  let total: N = float(1).sub(float(1).sub(fd).mul(float(1).sub(fm)));
  let fcol: N = mix(U.fog, mistCol, fm.div(fd.add(fm).add(1e-4)));
  // beyond the board edge the fog leans to a darker shadow haze so the skirt mountains read as
  // receding rock rather than a flat pale wedge
  // a pale mist band hanging at about half the gorge depth (non-lava biomes: the band is 0 over lava): gives the chasm a
  // readable middle layer instead of a flat void
  {
    // it rises and falls along the walls and fades slowly both ways, or it would draw a line round the gorge at one height
    const lift: N = sin(positionWorld.x.mul(0.13)).mul(1.6).add(sin(positionWorld.x.mul(0.047).add(positionWorld.z.mul(0.08))).mul(2.2));
    const bandAmt: N = exp(py.add(13).add(lift).div(7).pow(2).negate()).mul(U.band);
    const bandCol: N = mix(U.mist.mul(0.55), U.abyssA.mul(2.5), 0.35);
    fcol = mix(fcol, bandCol, bandAmt.div(total.add(bandAmt).add(1e-4)));
    total = float(1).sub(float(1).sub(total).mul(float(1).sub(bandAmt)));
  }
  const fcol2: N = mix(fcol, U.far, ss(-5, 70, edgeOut).mul(0.75).mul(float(1).sub(ss(-2, -10, py))));
  (scene as any).fogNode = haze(fcol2, total);
  const rig = { sun, hemi, lamps, points, fog: U };
  rigs.set(scene, rig);
  return rig;
}

/**
 * Buildings with many triangles go into the shadow map only when their shadow can fall on something in the picture. The
 * renderer itself keeps everything between the sun and the lit box, which for the fortress is most camera positions.
 */
const HEAVY = ['fortress', 'bridges'];
/** nothing lit lies lower: the gorge floor */
const DEEP = -22;
export class ShadowReach {
  private planes = new THREE.Frustum(); private m = new THREE.Matrix4(); private p = new THREE.Matrix4();
  constructor(private dir: THREE.Vector3) {}
  look(cam: THREE.Camera): void {
    cam.updateMatrixWorld();
    // a wider picture than is drawn: the shadow map may be a few frames old while the camera turns
    const e = this.p.copy(cam.projectionMatrix).elements; e[0] *= 0.75; e[5] *= 0.75;
    this.planes.setFromProjectionMatrix(this.m.multiplyMatrices(this.p, cam.matrixWorldInverse), cam.coordinateSystem);
  }
  /** can the shadow of anything in this box be in view? (never no when it can) */
  sees(b: THREE.Box3, h = Math.max(0, b.max.y - DEEP) / this.dir.y): boolean {
    const D = this.dir;
    // the box and the box slid down its own shadow: out of view if all of it is behind one side of the picture
    for (const { normal: n, constant: c } of this.planes.planes) {
      const top = n.x * (n.x > 0 ? b.max.x : b.min.x) + n.y * (n.y > 0 ? b.max.y : b.min.y) + n.z * (n.z > 0 ? b.max.z : b.min.z) + c;
      if (top + Math.max(0, -h * (n.x * D.x + n.y * D.y + n.z * D.z)) < -2) return false;
    }
    return true;
  }
}
/** Where a building's shadow falls, as boxes: the building itself, in layers of LAYER metres, and the ground its shadow lies on with TALL metres of what
 *  stands there, found along rays STEP metres apart. A low sun draws a shadow far out, but only a thin spire's, and most of it passes through the air */
const LAYER = 4, STEP = 4, TALL = 12;
export function* shadowBoxes(meshes: THREE.Mesh[], D: THREE.Vector3, ground: (x: number, z: number) => number): Generator<void, THREE.Box3[]> {
  const by: THREE.Box3[] = [], v = [0, 1, 2].map(() => new THREE.Vector3());
  for (const m of meshes) {
    const p = m.geometry.attributes.position, I = m.geometry.index; m.updateWorldMatrix(true, false);
    for (let t = 0, n = I ? I.count : p.count; t < n; t += 3) {
      if (t % 9000 === 8997) yield;
      for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(p, I ? I.getX(t + k) : t + k).applyMatrix4(m.matrixWorld);
      const b = by[Math.max(0, Math.floor((Math.max(v[0].y, v[1].y, v[2].y) - DEEP) / LAYER))] ??= new THREE.Box3(); for (const q of v) b.expandByPoint(q);
    }
  }
  const layers = Object.values(by), on = new Map<string, THREE.Box3>();
  for (const { min, max } of layers) for (let x0 = min.x; x0 < max.x + STEP; x0 += STEP, yield) for (let z0 = min.z; z0 < max.z + STEP; z0 += STEP) for (let h = 0; h < (max.y - DEEP) / D.y; h += STEP / 2) {
    const x = Math.min(x0, max.x) - D.x * h, z = Math.min(z0, max.z) - D.z * h, g = ground(x, z);
    if (max.y - D.y * h < g - 1.5) break; // even the top is under the ground from here on
    if (min.y - D.y * h > g + TALL) continue; // still in the air
    const k = `${Math.round(x / 6)},${Math.round(z / 6)}`, b = on.get(k) ?? new THREE.Box3(); on.set(k, b);
    b.expandByPoint(v[0].set(x - STEP / 2, g - 1.5, z - STEP / 2)); b.expandByPoint(v[0].set(x + STEP / 2, Math.min(g + TALL, max.y - D.y * h + 1.5), z + STEP / 2));
  }
  return [...layers, ...on.values()];
}
class HeavyCasters {
  private list: { mesh: THREE.Object3D; box: THREE.Box3; castle: boolean }[] = []; private falls: THREE.Box3[] | null = null; private work: Generator<void, THREE.Box3[]> | null = null; private made = ''; private calls = 0; private found = 0; private reach: ShadowReach;
  constructor(private scene: THREE.Object3D, private dir: THREE.Vector3, private ground?: (x: number, z: number) => number) { this.reach = new ShadowReach(dir); }
  look(cam: THREE.Camera): void {
    // the first views draw everything once, so that no shadow shader is left to be built during a wave
    if (++this.calls < 120) return;
    if (this.calls - this.found > 600 || !this.found) {
      this.found = this.calls; this.list = [];
      for (const n of HEAVY) this.scene.getObjectByName(n)?.traverse((o) => {
        if (!(o as THREE.Mesh).geometry || !(o.castShadow || o.userData.casts)) return;
        o.userData.casts = true; // remembered: the next land's sky must find it too
        this.list.push({ mesh: o, box: new THREE.Box3().setFromObject(o), castle: n === 'fortress' && !!this.ground });
      });
      const castle = this.list.filter((l) => l.castle).map((l) => l.mesh as THREE.Mesh), key = castle.map((m) => m.geometry.uuid).join();
      if (key !== this.made) { this.made = key; this.falls = null; this.work = castle.length ? shadowBoxes(castle, this.dir, this.ground!) : null; }
    }
    this.reach.look(cam);
    const step = this.work?.next(); if (step?.done) { this.falls = step.value; this.work = null; } // a little each time; drawn until it is known
    const near = !this.falls || this.falls.some((b) => this.reach.sees(b, 0));
    for (const { mesh, box, castle } of this.list) mesh.castShadow = (near || !castle) && this.reach.sees(box);
  }
}

/** The sky of the battle paintings (tools/keyart/paint_battles.py): low, high and round the sun, clouds with a lit side and a shaded one. */
function paintedSky(d: N, sun: THREE.Vector3, h: Hour): N {
  const flat = Math.hypot(sun.x, sun.z), S = new THREE.Vector3(sun.x / flat, h.sun[2] / Math.hypot(h.sun[0], h.sun[1]), sun.z / flat).normalize(); // it is painted where the hour has it, lower than the shadows say
  const y: N = d.y.toVar(), away: N = length(vec3(d.x.sub(S.x), y.sub(S.y).mul(1.4), d.z.sub(S.z))).toVar(), near: N = exp(away.mul(-13)), wide: N = exp(away.mul(-3.4)).toVar(), high: N = ss(0, 0.36, y).toVar();
  const open: N = col(h.low).mul(high.oneMinus().mul(0.85)).add(col(h.high).mul(high.mul(0.8))).add(col(h.disc).mul(wide.mul(0.6).add(near.mul(1.6))));
  // heaps on a ceiling: more cloud towards the sun than here means this side is in shade
  const at: N = d.xz.div(y.max(0).add(0.16)).mul(46).add(vec2(envTime.mul(0.9), envTime.mul(0.3))).toVar(), to = vec2(S.x, S.z);
  const heap = (p: N): N => nz(p, 210).x.mul(0.6).add(nz(p.add(vec2(13, 71)), 77, 0.6).x.mul(0.28)).add(nz(p, 27, 1.7).x.mul(0.12));
  const here: N = heap(at).toVar(), there: N = heap(at.add(to.mul(11))), edge = 0.74 - h.cover * 0.5;
  const cloud: N = ss(edge, edge + 0.2, here).mul(ss(0.02, 0.1, y)).toVar(), lit: N = here.sub(there).mul(4.5).add(0.5).clamp(0, 1.4).mul(cloud.mul(-0.45).add(1.15));
  return mix(open, col(h.cloudLit).mul(lit).mul(wide.mul(1.3).add(0.3)).add(col(h.cloudDim).mul(0.46)), cloud.mul(0.9));
}

export function buildSky(engine: Engine, S: BiomeStyle, ground?: (x: number, z: number) => number): SkyRig {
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
  if (S.hour) sky = paintedSky(d, sunDir, S.hour);
  else if (S.id === 'inferno') {
    // a little of the lava's gold low in the sky
    sky = sky.add(col(0xffb050).mul(ss(0.3, 0.0, y)).mul(0.12));
  }
  mat.colorNode = sky;
  const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(800, 48, 24), mat);
  skyMesh.name = 'sky';
  skyMesh.frustumCulled = false;
  skyMesh.renderOrder = 100; // last of the solid things: only the pixels nothing covers
  group.add(skyMesh);

  // ---------- lights and fog: one set per scene, shared by every world. The renderer rebuilds the shader of everything
  // on screen when a light or the fog node is replaced, so a new world only changes their values (see rigFor).
  const rig = rigFor(engine), sun = rig.sun, sc = sun.shadow.camera as THREE.OrthographicCamera;
  // light-space axes (constant: the sun direction never changes within a biome)
  const lv = new THREE.Matrix4().lookAt(sunDir, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0));
  const axR = new THREE.Vector3().setFromMatrixColumn(lv, 0);
  const axU = new THREE.Vector3().setFromMatrixColumn(lv, 1);
  const focus = new THREE.Vector3(Infinity, 0, 0);
  let focusR = -1;
  /** fit the ortho shadow camera to a box around (x, z) of half-size r (snapped to shadow texels) */
  const fitShadow = (x: number, z: number, r: number) => {
    const f = new THREE.Vector3(x, 0, z);
    const target = f.clone();
    sun.position.copy(target).addScaledVector(sunDir, 260);
    sun.target.position.copy(target);
    sun.updateMatrixWorld();
    sun.target.updateMatrixWorld();
    const lightView = new THREE.Matrix4().lookAt(sun.position, target, new THREE.Vector3(0, 1, 0));
    const inv = lightView.clone().invert();
    const box = new THREE.Box3();
    for (const cx of [x - r, x + r]) for (const cy of [-22, 42]) for (const cz of [z - r, z + r]) {
      box.expandByPoint(new THREE.Vector3(cx, cy, cz).sub(sun.position).applyMatrix4(inv));
    }
    // snap the window to whole texels so moving the focus doesn't make shadow edges crawl
    const tx = (box.max.x - box.min.x) / sun.shadow.mapSize.x, ty = (box.max.y - box.min.y) / sun.shadow.mapSize.y;
    const md = (v: number, m: number) => ((v % m) + m) % m;
    const ox = md(f.dot(axR) + box.min.x, tx), oy = md(f.dot(axU) + box.min.y, ty);
    sc.left = box.min.x - ox; sc.right = box.max.x - ox; sc.bottom = box.min.y - oy; sc.top = box.max.y - oy;
    sc.near = Math.max(1, -box.max.z - (S.hour ? 60 : 10)); // a low sun: trees uphill of the box throw their shadows far into it
    sc.far = -box.min.z + 10;
    sc.updateProjectionMatrix();
  };
  const heavy = new HeavyCasters(engine.scene, sunDir, ground);
  const setShadowFocus = (x: number, z: number, r: number) => {
    heavy.look(engine.camera);
    r = Math.max(30, Math.min(110, r));
    if (Math.abs(x - focus.x) < 0.5 && Math.abs(z - focus.z) < 0.5 && Math.abs(r - focusR) < 0.5) return;
    focus.set(x, 0, z); focusR = r;
    fitShadow(x, z, r);
  };
  /** make this the sky the scene is lit by */
  const activate = () => {
    sun.color.setHex(S.sunColor); sun.intensity = S.sunIntensity;
    rig.hemi.color.setHex(S.hemiSky); rig.hemi.groundColor.setHex(S.hemiGround); rig.hemi.intensity = S.hemiIntensity;
    rig.lamps.back.value.setHex(S.backColor).multiplyScalar(S.backIntensity);
    rig.lamps.backDir.value.set(-sunDir.x * 100, 60, -sunDir.z * 100).normalize();
    rig.lamps.edge.value.setHex(S.sunColor).multiplyScalar(S.hour ? S.sunIntensity * 0.16 : 0); rig.lamps.edgeDir.value.set(sunDir.x, 0, sunDir.z).normalize();
    rig.lamps.gain.value = !S.hour ? 1 : !engine.post ? 2 : S.snow > 0 ? 1.7 : 2.8; // snow gives back five times the light grass does
    const U = rig.fog;
    U.fog.value.setHex(S.fogColor); U.mist.value.setHex(S.mistColor); U.abyssA.value.setHex(S.abyssA); U.abyssB.value.setHex(S.abyssB); U.far.value.setHex(S.farShadow);
    U.density.value = S.fogDensity * 1.25; U.gorge.value = S.lava ? 0.78 : S.hour ? 0.3 : 0.62; U.band.value = S.lava || S.hour ? 0 : 0.27; // an hour's mist is drawn by the last pass (post/air.ts)
    U.abyssK.value = S.lava ? 0.8 : 0.4 * Math.min(1, S.abyssIntensity) ** 2;
    const f = engine.scene.fog as THREE.FogExp2; f.color.setHex(S.fogColor); f.density = S.fogDensity;
    engine.renderer.toneMappingExposure = S.exposure;
    if (S.hour && !engine.post) useFilm(engine.renderer); // Low has no last pass: its film curve is the renderer's own
    // default: the whole board (+ margin for tall edges) until the game supplies a focus
    focusR = -1;
    fitShadow(0, -5, 102);
  };

  return {
    group, sky: skyMesh, sun, sunDir,
    setShadowFocus, activate, lights: rig.points, field: rig.lamps,
    update(camera) {
      skyMesh.position.copy(camera.position);
      if (S.hour && !engine.post) engine.renderer.toneMappingExposure = opened(S.hour, lookingDown(camera.matrixWorld.elements[9]));
    },
    dispose() {
      skyMesh.geometry.dispose();
      mat.dispose();
    },
  };
}
