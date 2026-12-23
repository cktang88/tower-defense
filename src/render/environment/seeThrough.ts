// A landmark that stands between the camera and the roads goes see-through: most of its pixels are left out in a fixed pattern of 4 x 4, so nothing
// flickers and nothing has to be sorted. It keeps its shadow. Whole again as soon as the view is free.
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
type N = any;
const { Fn, If, Discard, uniform, positionWorld, screenCoordinate, floor, fract, vec4, bool } = TSL as N;

/** share of the road in the picture that must be hidden before it goes clear, and under which it comes back */
export const HIDES = { from: 0.08, to: 0.04 } as const;
/** how much of it is left out when clear: 13 of 16 pixels */
const MOST = 0.82;
const STEP = 2, BALL = 1.5;

export class SeeThrough {
  /** 0 whole, 1 clear */
  now = 0;
  private goal = 0; private hold = 0; private wait = 0; private t = 0;
  private u: N = uniform(new THREE.Vector4());
  private balls: number[] = []; private taken = new Set<number>();
  private road: Float32Array; private eye = new THREE.Vector3(1e9, 0, 0); private turn = new THREE.Quaternion(); private m = new THREE.Matrix4();
  /** what stands within r of x, z; `road`: points on the roads round about (x, y, z each) */
  constructor(private x: number, private z: number, private r: number, road: number[]) { this.road = new Float32Array(road); this.u.value.set(x, z, r * r, 0); }

  /** leaves pixels out of this material while clear */
  cut(m: THREE.Material): void {
    const mat = m as N, base: N = mat.colorNode, u = this.u;
    mat.maskShadowNode ??= mat.maskNode ?? bool(true); // the shadow stays whole (shadowcut.ts); leaves keep their shape in it
    mat.colorNode = Fn(() => {
      If(u.w.greaterThan(0), () => {
        const d: N = positionWorld.xz.sub(u.xy), c: N = floor(screenCoordinate.xy), k: N = fract(c.x.mod(4).mul(0.25).add(c.y.mod(4).mul(0.0625)).add(c.y.mod(2).mul(0.125)));
        If(d.dot(d).lessThan(u.z).and(k.lessThan(u.w)), () => { Discard(); });
      });
      return vec4(base.rgb, 1);
    })();
  }

  /** its outline for the CPU: balls wherever the shape has a surface */
  add(mesh: THREE.Mesh): void {
    mesh.updateWorldMatrix(true, false);
    const p = mesh.geometry.getAttribute('position'), I = mesh.geometry.index, n = I ? I.count : p.count, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), e = mesh.matrixWorld;
    const at = (i: number, v: THREE.Vector3): THREE.Vector3 => v.fromBufferAttribute(p, I ? I.getX(i) : i).applyMatrix4(e);
    for (let i = 0; i < n; i += 3) {
      at(i, a); at(i + 1, b).sub(a); at(i + 2, c).sub(a); if ((a.x - this.x) ** 2 + (a.z - this.z) ** 2 > this.r * this.r) continue;
      const k = Math.min(12, Math.ceil(Math.max(b.length(), c.length()) / STEP));
      for (let q = 0; q <= k; q++) for (let w = 0; w <= k - q; w++) {
        const x = Math.round((a.x + (b.x * q + c.x * w) / k) / STEP), y = Math.round((a.y + (b.y * q + c.y * w) / k) / STEP), z = Math.round((a.z + (b.z * q + c.z * w) / k) / STEP), key = (x + 512) * 1048576 + (y + 512) * 1024 + z + 512;
        if (!this.taken.has(key)) { this.taken.add(key); this.balls.push(x * STEP, y * STEP, z * STEP); }
      }
    }
    this.eye.x = 1e9;
  }

  /** the share of the road in the picture that it hides */
  share(cam: THREE.PerspectiveCamera): number {
    const E = cam.matrixWorld.elements, ex = E[12], ey = E[13], ez = E[14], R = this.road, B = this.balls, M = this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements;
    let seen = 0, hid = 0;
    for (let i = 0; i < R.length; i += 3) {
      const x = R[i], y = R[i + 1], z = R[i + 2], w = M[3] * x + M[7] * y + M[11] * z + M[15];
      if (w < 1 || Math.abs(M[0] * x + M[4] * y + M[8] * z + M[12]) > 0.9 * w || Math.abs(M[1] * x + M[5] * y + M[9] * z + M[13]) > 0.9 * w) continue;
      seen++; const dx = x - ex, dy = y - ey, dz = z - ez, far = Math.hypot(dx, dy, dz), ux = dx / far, uy = dy / far, uz = dz / far;
      // past the whole of it?
      const mx = this.x - ex, mz = this.z - ez, flat = Math.hypot(ux, uz) || 1, side = Math.abs(mx * uz - mz * ux) / flat; if (side > this.r) continue;
      for (let k = 0; k < B.length; k += 3) { const bx = B[k] - ex, by = B[k + 1] - ey, bz = B[k + 2] - ez, t = bx * ux + by * uy + bz * uz; if (t > 0 && t < far - 2 && bx * bx + by * by + bz * bz - t * t < BALL * BALL) { hid++; break; } }
    }
    return hid / Math.max(12, seen);
  }

  /** once a frame, by the clock on the wall: a player looks round while the game is paused too */
  look(cam: THREE.PerspectiveCamera, t = performance.now() / 1000): void {
    const dt = Math.min(0.25, Math.max(0, t - this.t)); this.t = t;
    this.hold = Math.max(0, this.hold - dt); this.wait -= dt;
    if (this.wait <= 0 && (this.eye.distanceToSquared(cam.position) > 1 || Math.abs(this.turn.dot(cam.quaternion)) < 0.99995)) {
      this.wait = 0.1; this.eye.copy(cam.position); this.turn.copy(cam.quaternion); cam.updateMatrixWorld();
      const s = this.share(cam), goal = s > HIDES.from ? 1 : s < HIDES.to ? 0 : this.goal;
      if (goal !== this.goal) { if (this.hold > 0) this.eye.x = 1e9; else { this.goal = goal; this.hold = 0.8; } } // not back and forth
    }
    if (this.now !== this.goal) { const d = dt / 0.45; this.now = this.goal > this.now ? Math.min(1, this.now + d) : Math.max(0, this.now - d); this.u.value.w = this.now * MOST; }
  }
}
