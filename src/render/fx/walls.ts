// Open cylinders, immediate mode: expanding nova shock walls, light pillars (level-up, meteor impact column,
// tornado). Scrolling fbm streaks, bright at the base, fading upward.
import * as THREE from 'three/webgpu';
import { renderGroup, Fn, If, attribute, uniform, vec3, vec4, float, uv, exp, mix, pow, positionLocal, sin, cos } from 'three/tsl';
import { fnoise } from './noise';
import { seen } from './view';
import { ss, addGain, hem } from './tslutil';

export const WALL = { SHOCK: 0, PILLAR: 1, VORTEX: 2 } as const;

export class WallPool {
  readonly mesh: THREE.Mesh;
  private A: Float32Array; private B: Float32Array; private Cc: Float32Array;
  private attrs: THREE.InstancedBufferAttribute[];
  private geo: THREE.InstancedBufferGeometry;
  private n = 0;
  readonly uTime = uniform(0).setGroup(renderGroup);

  constructor(private capacity: number) {
    this.A = new Float32Array(capacity * 4); this.B = new Float32Array(capacity * 4); this.Cc = new Float32Array(capacity * 4);
    const cyl = new THREE.CylinderGeometry(1, 1, 1, 48, 1, true);
    cyl.translate(0, 0.5, 0);
    const geo = new THREE.InstancedBufferGeometry();
    geo.setIndex(cyl.index); geo.setAttribute('position', cyl.attributes.position); geo.setAttribute('uv', cyl.attributes.uv);
    geo.instanceCount = 0;
    const mk = (name: string, arr: Float32Array) => {
      const a = new THREE.InstancedBufferAttribute(arr, 4); geo.setAttribute(name, a); return a;
    };
    this.attrs = [mk('wA', this.A), mk('wB', this.B), mk('wC', this.Cc)];
    this.geo = geo;
    const wA = attribute('wA', 'vec4'), wB = attribute('wB', 'vec4'), wC = attribute('wC', 'vec4');
    const mat = new THREE.NodeMaterial();
    mat.transparent = true; mat.depthWrite = false; mat.blending = THREE.AdditiveBlending; mat.side = THREE.DoubleSide; mat.forceSinglePass = true;
    const lp = positionLocal;
    // vortex walls twist and pinch toward the bottom
    const isV = wC.z.greaterThan(1.5);
    const tw = lp.y.mul(2.5).add(this.uTime.mul(3)).mul(isV.select(float(1), float(0)));
    const pinch = isV.select(mix(float(0.35), float(1.15), pow(lp.y, 0.7)), float(1));
    const x = lp.x.mul(cos(tw)).sub(lp.z.mul(sin(tw))), z = lp.x.mul(sin(tw)).add(lp.z.mul(cos(tw)));
    mat.positionNode = vec3(wA.x.add(x.mul(wA.w).mul(pinch)), wA.y.add(lp.y.mul(wC.x)), wA.z.add(z.mul(wA.w).mul(pinch)));
    const t = this.uTime;
    mat.fragmentNode = Fn(() => {
      const u = uv().toVar();
      const h = u.y.toVar(); // 0 bottom .. 1 top
      const p = wC.y.toVar();
      const kind = wC.z.toVar();
      const col = wB.xyz.toVar();
      const white = mix(col, vec3(1), 0.7).toVar();
      const out = vec3(0).toVar();
      // round the cylinder the noise has to meet itself again: its tile is 16 wide
      If(kind.lessThan(0.5), () => {
        const n = fnoise(vec3(u.x.mul(32), h.mul(2).sub(t.mul(3)), wC.w), 2, 2.0, 0.5);
        const streak = ss(-0.2, 0.6, n);
        const v = pow(float(1).sub(h), 2.2).mul(streak.mul(0.8).add(0.3));
        out.assign(mix(col, white, pow(float(1).sub(h), 6)).mul(v).mul(pow(float(1).sub(p), 1.5)).mul(1.6));
      });
      If(kind.greaterThanEqual(0.5).and(wC.z.lessThan(1.5)), () => {
        const n = fnoise(vec3(u.x.mul(16), h.mul(3).sub(t.mul(5)), wC.w), 3, 2.0, 0.5);
        const v = ss(-0.3, 0.7, n).mul(ss(1.0, 0.3, h)).mul(ss(0.0, 0.05, h));
        const env = ss(0.0, 0.12, p).mul(ss(1.0, 0.55, p));
        out.assign(mix(col, white, 0.35).mul(v.mul(1.4).add(exp(h.mul(-6)).mul(0.8))).mul(env));
      });
      If(kind.greaterThanEqual(1.5), () => {
        const n = fnoise(vec3(u.x.mul(16).add(h.mul(3)), h.mul(4).sub(t.mul(4)), wC.w), 3, 2.0, 0.5);
        const v = ss(-0.1, 0.6, n).mul(ss(1.0, 0.6, h)).mul(ss(0.0, 0.15, h));
        const env = ss(0.0, 0.1, p).mul(ss(1.0, 0.8, p));
        out.assign(mix(col.mul(0.5), white, n.mul(0.5)).mul(v).mul(env).mul(1.2));
      });
      return vec4(out.mul(wB.w).mul(hem(h)).mul(addGain), 1);
    })();
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 33;
  }

  begin(time: number) { this.n = 0; this.uTime.value = time; }

  add(x: number, y: number, z: number, radius: number, height: number, r: number, g: number, b: number, intensity: number, kind: number, progress: number, seed = 0) {
    if (this.n >= this.capacity || intensity <= 0.01 || !seen(x, y + height * 0.5, z, Math.max(radius, height * 0.5))) return;
    const i = this.n * 4;
    this.A[i] = x; this.A[i + 1] = y; this.A[i + 2] = z; this.A[i + 3] = radius;
    this.B[i] = r; this.B[i + 1] = g; this.B[i + 2] = b; this.B[i + 3] = intensity;
    this.Cc[i] = height; this.Cc[i + 1] = progress; this.Cc[i + 2] = kind; this.Cc[i + 3] = seed;
    this.n++;
  }

  end() {
    this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0;
    if (this.n === 0) return;
    if (this.n) for (const a of this.attrs) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * 4); a.needsUpdate = true; }
  }

  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
