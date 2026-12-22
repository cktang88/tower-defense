// What a power in hand would do, shown on the battlefield: the thing itself as a ghost (one draw) and its reach as a ring
// laid over the ground (one draw). Nothing is drawn, and nothing computed, while no power is aimed.
import * as THREE from 'three/webgpu';
import { positionLocal, uniform, vec3, length, fract, atan, smoothstep, float, step } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Engine } from './engine';
import type { World } from '../sim/world';
import type { Aim } from '../game/powers';
import { floorAt } from '../sim/map';
import { ghostMaterial, uGhostValid, uTime } from './structures/materials';
import { kitVersion } from './structures/kit';
import { smelterMesh, smelterYaw } from './economy';
import { palisadeMesh } from './barricades';
import { militiaReady, postMesh } from './militia';
import type { HeroRenderer } from './hero';

/** every solid part of a model as one shape: positions and normals only */
function flat(root: THREE.Object3D): THREE.BufferGeometry {
  root.updateMatrixWorld(true);
  const parts: THREE.BufferGeometry[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.userData.noGhost) return;
    const src = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry, g = new THREE.BufferGeometry();
    for (const k of ['position', 'normal']) { const a = src.getAttribute(k), out = new Float32Array(a.count * 3); for (let i = 0; i < a.count; i++) { out[i * 3] = a.getX(i); out[i * 3 + 1] = a.getY(i); out[i * 3 + 2] = a.getZ(i); } g.setAttribute(k, new THREE.BufferAttribute(out, 3)); }
    parts.push(g.applyMatrix4(m.matrixWorld));
  });
  return mergeGeometries(parts, false)!;
}

const SEG = 72, RINGS = [0, 0.3, 0.6, 0.82, 0.93, 1];
/** a disc of radius 1 whose points are lifted onto the land; the rim and a light fill, readable on snow as on ash */
function groundRing() {
  const pos = new Float32Array((SEG * (RINGS.length - 1) + 1) * 3), index: number[] = [];
  const at = (r: number, k: number) => (r === 0 ? 0 : 1 + (r - 1) * SEG + (k % SEG));
  RINGS.forEach((q, r) => { for (let k = 0; k < (r ? SEG : 1); k++) { const i = at(r, k) * 3, a = (k / SEG) * Math.PI * 2; pos[i] = Math.cos(a) * q; pos[i + 2] = Math.sin(a) * q; } });
  for (let r = 1; r < RINGS.length; r++) for (let k = 0; k < SEG; k++) { index.push(at(r - 1, k), at(r, k + 1), at(r, k)); if (r > 1) index.push(at(r - 1, k), at(r - 1, k + 1), at(r, k + 1)); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setIndex(index);
  const uCol = uniform(new THREE.Color()), uR = uniform(10);
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, fog: false, side: THREE.DoubleSide, forceSinglePass: true });
  const d = length(positionLocal.xz), w = d.mul(uR), rim = smoothstep(uR.sub(0.42), uR.sub(0.3), w), dark = smoothstep(uR.sub(0.62), uR.sub(0.5), w).sub(rim).max(0);
  const dash = step(0.5, fract(atan(positionLocal.z, positionLocal.x).div(6.28318).mul(uR.mul(2).floor()).add(uTime.mul(0.4)))), inner = smoothstep(uR.sub(1.1), uR.sub(1), w).sub(smoothstep(uR.sub(0.85), uR.sub(0.75), w)).mul(dash);
  m.colorNode = uCol.mul(float(1).sub(dark)).add(vec3(inner.mul(0.25)));
  // the last 8 cm fade out, so neither the end of the disc nor its 72 corners show
  m.opacityNode = rim.mul(0.95).add(dark.mul(0.6)).add(inner.mul(0.8)).add(float(0.1).mul(float(1).sub(rim))).mul(uR.sub(w).div(0.08).clamp(0, 1));
  const mesh = new THREE.Mesh(geo, m);
  mesh.name = 'aim-ring'; mesh.renderOrder = 6; mesh.frustumCulled = false; mesh.visible = false;
  return { mesh, pos, uCol, uR };
}

type Shape = 'smelter' | 'barricade' | 'post' | 'hero';
const SHAPES: Shape[] = ['smelter', 'barricade', 'post', 'hero'];
const OK = new THREE.Color(0.3, 1, 0.5), BAD = new THREE.Color(1, 0.16, 0.08);

export class AimRenderer {
  readonly group = new THREE.Group();
  private ring = groundRing();
  private ghost: THREE.Mesh;
  private shapes = new Map<string, THREE.BufferGeometry>();
  private was = { x: NaN, y: 0, z: NaN, r: 0 };
  constructor(engine: Engine, private hero?: HeroRenderer) {
    this.ghost = new THREE.Mesh(new THREE.BufferGeometry(), ghostMaterial());
    this.ghost.name = 'aim-ghost'; this.ghost.renderOrder = 8; this.ghost.visible = false;
    this.group.name = 'aim';
    this.group.add(this.ring.mesh);
    engine.scene.add(this.group);
  }
  /** build the shapes ahead (load/steps.ts), so the first press of K does not stall */
  *prepare(w: World): Generator<void> { for (const s of SHAPES) { this.shape(s, w); yield; } this.ghost.geometry = this.shape('smelter', w); this.group.add(this.ghost); }

  private shape(s: Shape, w: World): THREE.BufferGeometry {
    const id = s === 'smelter' ? w.smelterId : s === 'barricade' ? w.barricadeId : 0; // the very one that will stand there
    const key = `${s}${id}/${kitVersion()}${s === 'post' && militiaReady() ? 'm' : ''}`;
    let g = this.shapes.get(key);
    if (!g) {
      for (const [k, old] of this.shapes) if (k.startsWith(s)) { old.dispose(); this.shapes.delete(k); }
      g = flat(s === 'smelter' ? smelterMesh(id) : s === 'barricade' ? palisadeMesh(id) : s === 'hero' ? this.golem() : postMesh());
      this.shapes.set(key, g);
    }
    return g;
  }

  /** the golem as it stands, without where it stands */
  private golem(): THREE.Object3D { const o = new THREE.Group(); for (const c of this.hero?.group.children ?? []) o.add(c.clone()); return o; }

  /** once a frame with what is aimed, or null */
  show(w: World, a: Aim | null): void {
    const solid = a && SHAPES.includes(a.id as Shape);
    this.ghost.visible = !!solid;
    this.ring.mesh.visible = !!a && a.radius > 0;
    if (!a) { this.was.x = NaN; return; }
    if (solid) {
      const s = a.id as Shape;
      if (!this.ghost.parent) this.group.add(this.ghost);
      this.ghost.geometry = this.shape(s, w);
      this.ghost.position.set(a.x, a.y, a.z);
      this.ghost.rotation.y = s === 'smelter' ? smelterYaw(a.x, a.z) : s === 'barricade' ? a.yaw + Math.PI : s === 'hero' ? Math.atan2(a.x - w.hero.x, a.z - w.hero.z) : 0;
      uGhostValid.value = a.ok ? 1 : 0;
    }
    if (a.radius > 0) {
      this.ring.uCol.value.copy(a.ok ? OK : BAD);
      this.ring.uR.value = a.radius;
      if (this.was.x !== a.x || this.was.z !== a.z || this.was.r !== a.radius || this.was.y !== a.y) { this.drape(w, a.x, a.y, a.z, a.radius); this.was = { x: a.x, y: a.y, z: a.z, r: a.radius }; }
    }
  }
  private drape(w: World, x: number, y0: number, z: number, r: number): void {
    const p = this.ring.pos, low = -Math.min(5, r * 0.6);
    this.ring.mesh.position.set(x, y0 + 0.3, z); this.ring.mesh.scale.set(r, 1, r);
    // over a chasm the ring stays level with the spot aimed at
    for (let i = 0; i < p.length; i += 3) p[i + 1] = Math.max(low, floorAt(w.map, x + p[i] * r, z + p[i + 2] * r, y0 + 2) - y0);
    this.ring.mesh.geometry.attributes.position.needsUpdate = true;
  }
}
