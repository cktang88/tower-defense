// Tiny CPU particle pool drawn as one instanced Sprite (one draw call): sparks, embers, smoke.
import * as THREE from 'three/webgpu';
import { instancedDynamicBufferAttribute, uv, float, smoothstep, vec4 } from 'three/tsl';

export class SpritePool {
  readonly sprite: THREE.Sprite;
  private pos: Float32Array; // x y z size
  private col: Float32Array; // r g b a
  private vel: Float32Array; // vx vy vz grow
  private life: Float32Array; // age, maxLife
  private base: Float32Array; // r g b size0
  private posAttr: THREE.InstancedBufferAttribute;
  private colAttr: THREE.InstancedBufferAttribute;
  private next = 0;
  private live = 0;
  readonly n: number;
  drag = 0.9;
  gravity = 0;

  constructor(n: number, additive: boolean, softness = 0.5) {
    this.n = n;
    this.pos = new Float32Array(n * 4);
    this.col = new Float32Array(n * 4);
    this.vel = new Float32Array(n * 4);
    this.life = new Float32Array(n * 2);
    this.base = new Float32Array(n * 4);
    this.posAttr = new THREE.InstancedBufferAttribute(this.pos, 4).setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.InstancedBufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage);
    const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
    if (additive) m.blending = THREE.AdditiveBlending;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const pa = instancedDynamicBufferAttribute(this.posAttr, 'vec4') as any;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ca = instancedDynamicBufferAttribute(this.colAttr, 'vec4') as any;
    m.positionNode = pa.xyz;
    m.scaleNode = pa.w;
    const d = uv().sub(0.5).length().mul(2);
    const soft = float(1).sub(smoothstep(float(1 - softness), float(1), d));
    const core = float(1).sub(smoothstep(0, 0.35, d)).mul(additive ? 0.8 : 0);
    m.colorNode = vec4(ca.xyz.mul(soft.add(core)), 1);
    m.opacityNode = ca.w.mul(soft);
    this.sprite = new THREE.Sprite(m);
    this.sprite.count = n;
    this.sprite.frustumCulled = false;
    this.sprite.renderOrder = additive ? 10 : 9;
  }

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, color: THREE.Color, grow = 0) {
    const i = this.next;
    this.next = (this.next + 1) % this.n;
    const i4 = i * 4;
    this.pos[i4] = x; this.pos[i4 + 1] = y; this.pos[i4 + 2] = z; this.pos[i4 + 3] = size;
    this.vel[i4] = vx; this.vel[i4 + 1] = vy; this.vel[i4 + 2] = vz; this.vel[i4 + 3] = grow;
    this.base[i4] = color.r; this.base[i4 + 1] = color.g; this.base[i4 + 2] = color.b; this.base[i4 + 3] = size;
    this.life[i * 2] = 0; this.life[i * 2 + 1] = life;
    this.live = Math.max(this.live, this.n);
  }

  /** Persistent mode: write sprite i directly (no simulation). Call `commit(n)` after writing 0..n-1. */
  set(i: number, x: number, y: number, z: number, size: number, c: THREE.Color, a: number) {
    const i4 = i * 4;
    this.pos[i4] = x; this.pos[i4 + 1] = y; this.pos[i4 + 2] = z; this.pos[i4 + 3] = size;
    this.col[i4] = c.r; this.col[i4 + 1] = c.g; this.col[i4 + 2] = c.b; this.col[i4 + 3] = a;
  }
  commit(n: number) {
    for (let i = n; i < this.n; i++) { this.pos[i * 4 + 3] = 0; this.col[i * 4 + 3] = 0; }
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
  }

  update(dt: number) {
    if (!this.live) return;
    const drag = Math.pow(this.drag, dt * 10);
    for (let i = 0; i < this.n; i++) {
      const i4 = i * 4;
      const ml = this.life[i * 2 + 1];
      if (ml <= 0) continue;
      let age = this.life[i * 2] + dt;
      if (age >= ml) {
        this.life[i * 2 + 1] = 0;
        this.pos[i4 + 3] = 0;
        this.col[i4 + 3] = 0;
        continue;
      }
      this.life[i * 2] = age;
      this.vel[i4] *= drag; this.vel[i4 + 2] *= drag;
      this.vel[i4 + 1] = this.vel[i4 + 1] * drag - this.gravity * dt;
      this.pos[i4] += this.vel[i4] * dt;
      this.pos[i4 + 1] += this.vel[i4 + 1] * dt;
      this.pos[i4 + 2] += this.vel[i4 + 2] * dt;
      const t = age / ml;
      this.pos[i4 + 3] = this.base[i4 + 3] * (1 + this.vel[i4 + 3] * t);
      const a = Math.min(1, t * 8) * (1 - t) * (1 - t);
      this.col[i4] = this.base[i4]; this.col[i4 + 1] = this.base[i4 + 1]; this.col[i4 + 2] = this.base[i4 + 2];
      this.col[i4 + 3] = a;
    }
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
  }

  dispose() {
    (this.sprite.material as THREE.Material).dispose();
    this.sprite.removeFromParent();
  }
}
