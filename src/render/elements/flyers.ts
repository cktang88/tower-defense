// Small solid things thrown through the air: ice shards and coins. A ring buffer of launch data; the vertex shader
// flies, spins, lands and shrinks them, so a burst costs one write per piece and nothing per frame after that.
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { InstPool } from '../horde/pool';
import { ModelBuilder, cyl, shard, xf } from '../horde/geo';
import { ss } from '../fx/tslutil';
import { elementTime } from './ground';

type N = any;
const { Fn, attribute, positionGeometry, normalGeometry, normalLocal, vec3, vec4, float, sin, cos, min, max, sqrt, pow, normalize, dot, saturate, normalView, positionView } = TSL as N;
export const GRAVITY = 22;

/** a struck coin, 1 m across: rim, sunk face, raised boss */
export function coinGeometry(seg = 9): THREE.BufferGeometry {
  const b = new ModelBuilder(), g = { c: 0xe8a820, r: 0.3 };
  b.add(xf(cyl(0.5, 0.5, 0.16, seg), [0, -0.08, 0]), g, { jit: 0.08 });
  b.add(xf(cyl(0.36, 0.36, 0.02, seg), [0, 0.08, 0]), { c: 0xb87812, r: 0.4 }, { jit: 0.04 });
  b.add(xf(cyl(0.2, 0.12, 0.05, 5), [0, 0.09, 0]), { c: 0xffcf4a, r: 0.25 }, { jit: 0.04 });
  return b.build();
}
export function shardGeometry(): THREE.BufferGeometry {
  return new ModelBuilder().add(xf(shard(0.26, 1.2, 4, 0.4), [0, -0.5, 0], [0, 0.4, 0], [1, 1, 0.55]), { c: 0x9fe0f6, r: 0.1 }, { jit: 0.2 }).build();
}

/** gold and ice share a look recipe: vertex colour, tight highlight, a rim that stands in for reflections */
export function gemMaterial(rim: [number, number, number], fill: number): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial();
  const fres = pow(float(1).sub(saturate(dot(normalView, normalize(positionView.negate())))), 2);
  const col = attribute('color', 'vec3');
  m.colorNode = vec4(col, 1); m.roughnessNode = float(0.28); m.metalnessNode = float(0.1);
  m.emissiveNode = col.mul(fill).add(vec3(...rim).mul(fres).mul(0.6)).add(vec3(...rim).mul(pow(saturate(normalView.y.mul(0.8).add(normalView.z.mul(0.4))), 14)).mul(0.7));
  return m;
}

export class Flyers {
  readonly pool: InstPool;
  private cur = 0; private until = 0; private dirty = false; private now = 0;
  constructor(scene: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.MeshStandardNodeMaterial, readonly cap: number, name: string) {
    const A: N = attribute('iPos', 'vec4'), B: N = attribute('iVel', 'vec4'), C: N = attribute('iMisc', 'vec4');
    mat.positionNode = Fn(() => {
      const age = elementTime.sub(A.w), vy = B.y, floor = C.y;
      // flight ends when it meets the floor; it lies there for the rest of its life
      const land = vy.add(sqrt(max(vy.mul(vy).add(A.y.sub(floor).mul(2 * GRAVITY)), 0))).div(GRAVITY);
      const t = min(age, land).toVar(), u = age.div(B.w);
      const p = A.xyz.add(vec3(B.x.mul(t), vy.mul(t).sub(t.mul(t).mul(GRAVITY / 2)), B.z.mul(t)));
      const rest = age.greaterThan(land);
      const a1 = C.z.mul(6.28).add(t.mul(C.z.mul(9).add(7))), a2 = rest.select(C.w, t.mul(C.z.mul(-8).sub(5)));
      const rot = (q: N): N => {
        const s = sin(a2), c = cos(a2), y = q.y.mul(c).sub(q.z.mul(s)), z = q.y.mul(s).add(q.z.mul(c)), s1 = sin(a1), c1 = cos(a1);
        return vec3(q.x.mul(c1).add(z.mul(s1)), y, z.mul(c1).sub(q.x.mul(s1)));
      };
      const s = C.x.mul(ss(1, 0.72, u)).mul(ss(0, 0.03, u));
      normalLocal.assign(rot(normalGeometry));
      return age.lessThan(B.w).and(age.greaterThanEqual(0)).select(p.add(rot(positionGeometry).mul(s)), vec3(0, -9999, 0));
    })();
    this.pool = new InstPool(geo, ['iPos', 'iVel', 'iMisc'], mat, cap);
    this.pool.mesh.name = name; this.pool.mesh.visible = false;
    scene.add(this.pool.mesh);
  }
  /** lie: tilt it rests at (a coin 0, a shard about 1.4) */
  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, floor: number, seed: number, lie: number, delay = 0) {
    const A = this.pool.data, o = this.cur * 12;
    A[o] = x; A[o + 1] = y; A[o + 2] = z; A[o + 3] = this.now + delay; A[o + 4] = vx; A[o + 5] = vy; A[o + 6] = vz; A[o + 7] = life; A[o + 8] = size; A[o + 9] = floor; A[o + 10] = seed; A[o + 11] = lie;
    this.cur = (this.cur + 1) % this.cap;
    this.pool.count = Math.max(this.pool.count, this.cur || this.cap);
    this.until = Math.max(this.until, this.now + delay + life); this.dirty = true;
  }
  begin(now: number) { this.now = now; }
  commit() {
    if (this.dirty) { this.pool.commit(); this.dirty = false; }
    this.pool.mesh.visible = this.pool.count > 0 && this.now < this.until;
  }
}
