// Afterimages for Arcane's rewind: the foe's own mesh, frozen in the pose it was struck in, left standing where it was
// and dissolving into rising slices of violet light. One draw per monster kind, and only while one is alive.
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { ENEMY_TYPES } from '../../sim/enemies';
import { InstPool } from '../horde/pool';
import { animSkin } from '../horde/anim/skin';
import { ss } from '../fx/tslutil';
import { elementTime } from './ground';

type N = any;
const { Fn, attribute, vec3, vec4, float, sin, cos, pow, fract, saturate, normalize, dot, abs, varying, cameraPosition, positionWorld } = TSL as N;

/** what HordeRenderer knows about a kind's body */
export interface BodySource { geom: THREE.BufferGeometry; tex: THREE.Texture; modelHeight: number; height: number; hover: number; joints: string[] }

function ghostMaterial(b: BodySource): THREE.NodeMaterial {
  const iPos: N = attribute('iPos', 'vec4'), iSt: N = attribute('iSt', 'vec4');
  const m = new THREE.NodeMaterial();
  m.transparent = true; m.depthWrite = false;
  m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  const sk = animSkin(b.tex, 'iAnim', false);
  const rot = (p: N): N => { const s = sin(iPos.w), c = cos(iPos.w); return vec3(p.x.mul(c).add(p.z.mul(s)), p.y, p.z.mul(c).sub(p.x.mul(s))); };
  const nW: N = varying(rot(sk.normal)), hy: N = varying(sk.position.y.div(b.modelHeight));
  m.positionNode = Fn(() => {
    // slices slide apart sideways as it goes
    const cut = sin(sk.position.y.mul(9).add(iSt.z.mul(40))).mul(iSt.y.mul(iSt.y)).mul(0.35);
    return rot(sk.position.mul(iSt.x.mul(b.height / b.modelHeight))).add(vec3(cut, b.hover, 0)).add(iPos.xyz);
  })();
  m.fragmentNode = Fn(() => {
    const age: N = iSt.y, V = normalize(cameraPosition.sub(positionWorld));
    const f = pow(float(1).sub(abs(dot(normalize(nW), V))), 1.6);
    const slice = ss(0.5, 0.42, abs(fract(hy.mul(7).sub(elementTime.mul(0.8))).sub(0.5)));
    const gone = ss(age.mul(1.35).sub(0.3), age.mul(1.35).sub(0.12), hy.oneMinus().mul(0.0).add(hy)); // eaten away from the feet up
    const a = saturate(f.mul(0.6).add(0.38)).mul(gone).mul(slice.mul(0.35).add(0.65)).mul(ss(1, 0.7, age));
    return vec4(vec3(0.14, 0.03, 0.32).mul(a).add(vec3(1.0, 0.4, 1.9).mul(f.mul(0.95).add(slice.oneMinus().mul(0.35)).add(0.1)).mul(gone).mul(ss(1, 0.7, age))), a);
  })();
  return m;
}

const LIFE = 0.9;
export class Ghosts {
  private pools = new Map<number, InstPool>();
  private live: { t: number; x: number; y: number; z: number; yaw: number; scale: number; row: number; age: number; seed: number }[] = [];
  /** set by main.ts from the horde renderer */
  source: ((type: number) => BodySource | null) | null = null;
  constructor(private scene: THREE.Object3D) {}
  get count() { return this.live.length; }

  add(type: number, x: number, y: number, z: number, yaw: number, scale: number, row: number) {
    if (this.live.length >= 32) this.live.shift();
    this.live.push({ t: type, x, y, z, yaw, scale, row, age: 0, seed: Math.random() });
  }
  /** off when somebody else builds the shaders ahead (load/steps.ts, by way of mesh()) */
  auto = true;
  /** the afterimage mesh of a kind, made if its model is in */
  mesh(t: number): THREE.Mesh | null { const had = this.pools.has(t), p = this.pool(t); if (p && !had) p.commit(); return p?.mesh ?? null; }
  private pool(t: number): InstPool | null {
    let p = this.pools.get(t);
    if (!p) {
      const src = this.source?.(t);
      if (!src) return null;
      p = new InstPool(src.geom, ['iPos', 'iSt', 'iAnim'], ghostMaterial(src), 8);
      p.mesh.renderOrder = 6; p.mesh.name = 'rewind-ghosts';
      this.pools.set(t, p); this.scene.add(p.mesh);
    }
    return p;
  }
  /** shaders are built ahead, one kind every few frames once the models are in: the first rewind must not hitch */
  private warmed = 0; private tick = 0;
  private prewarm() {
    if (this.tick++ % 5) return;
    const p = this.pool(this.warmed);
    if (!p) { if (this.source?.(0) || this.tick > 5000) this.warmed++; return; } // models still loading, or a kind without one
    this.warmed++;
    p.data.fill(0, 0, 12); p.count = 1; p.commit(); // one instance of size 0
  }

  update(dt: number) {
    if (!this.live.length) {
      if (!this.auto) return;
      if (this.warmed < ENEMY_TYPES.length) this.prewarm();
      else if (this.warmed++ === ENEMY_TYPES.length) for (const p of this.pools.values()) { p.count = 0; p.commit(); }
      return;
    }
    for (const p of this.pools.values()) p.count = 0;
    let w = 0;
    for (const g of this.live) {
      if ((g.age += dt) >= LIFE) continue;
      this.live[w++] = g;
      const p = this.pool(g.t);
      if (!p) continue;
      const n = p.count;
      if (!p.ensure(n)) continue;
      p.count++;
      p.data.set([g.x, g.y, g.z, g.yaw, g.scale, g.age / LIFE, g.seed, 0, g.row, g.row, 0, 0], n * 12);
    }
    this.live.length = w;
    for (const p of this.pools.values()) p.commit();
  }
}
