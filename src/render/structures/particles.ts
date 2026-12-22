// Tiny CPU particle pool drawn as one instanced Sprite (one draw call): sparks, embers, smoke, flames.
// Modes: 'soft' = round glow dot; 'smoke' = noise-textured, rotating, soft-edged billboard puff that
// lights up at its base; 'flame' = noise-licked teardrop flame tongue (additive, hot core).
import * as THREE from 'three/webgpu';
import {
  instancedDynamicBufferAttribute, uv, float, smoothstep, vec2, vec3, vec4, instanceIndex, mx_noise_float, mix, sin, cos,
} from 'three/tsl';
import { uTime } from './materials';
import { rim, pane } from '../fx/tslutil';

export type SpriteMode = 'soft' | 'smoke' | 'flame';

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
  /** peak opacity multiplier (smoke mode) */
  alpha = 0.85;
  /** horizontal wind drift (m/s) applied to everything */
  windX = 0;
  windZ = 0;
  private mode: SpriteMode;

  constructor(n: number, additive: boolean, softness = 0.5, mode: SpriteMode = 'soft') {
    this.n = n;
    this.mode = mode;
    this.pos = new Float32Array(n * 4);
    this.col = new Float32Array(n * 4);
    this.vel = new Float32Array(n * 4);
    this.life = new Float32Array(n * 2);
    this.base = new Float32Array(n * 4);
    this.posAttr = new THREE.InstancedBufferAttribute(this.pos, 4);
    this.colAttr = new THREE.InstancedBufferAttribute(this.col, 4);
    const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
    if (additive) m.blending = THREE.AdditiveBlending;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const pa = instancedDynamicBufferAttribute(this.posAttr, 'vec4') as any;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ca = instancedDynamicBufferAttribute(this.colAttr, 'vec4') as any;
    m.positionNode = pa.xyz;
    m.scaleNode = pa.w;
    const seed = float(instanceIndex).mul(0.6180339).fract();
    if (mode === 'smoke') {
      // slowly rotating, noise-eroded puff; denser and darker at the core, wispy edge
      const rot = seed.mul(6.283).add(uTime.mul(seed.sub(0.5).mul(0.6)));
      const c0 = uv().sub(0.5);
      const ruv = vec2(c0.x.mul(cos(rot)).sub(c0.y.mul(sin(rot))), c0.x.mul(sin(rot)).add(c0.y.mul(cos(rot))));
      const q = vec3(ruv.mul(2.6), seed.mul(17).add(uTime.mul(0.12)));
      const n = mx_noise_float(q).mul(0.65).add(mx_noise_float(q.mul(2.3)).mul(0.35));
      const d = ruv.length().mul(2).add(n.mul(0.45));
      const dens = float(1).sub(smoothstep(0.25, 1.0, d)).mul(float(0.65).add(n.mul(0.7))).clamp(0, 1).mul(rim(c0.length().mul(2)));
      const shade = float(0.75).add(n.mul(0.45)).add(c0.y.mul(-0.5)); // lighter top, darker underside
      m.colorNode = vec4(ca.xyz.mul(shade), 1);
      m.opacityNode = ca.w.mul(dens);
    } else if (mode === 'flame') {
      // teardrop tongue: wide base, tapered licking tip; noise scrolls upward
      const p = uv();
      const n = mx_noise_float(vec3(p.x.mul(3.2), p.y.mul(2.4).sub(uTime.mul(2.8)), seed.mul(13)));
      const y = p.y; // 0 bottom .. 1 top
      const w = float(0.42).mul(float(1).sub(y.mul(0.85))).add(0.02);
      const x = p.x.sub(0.5).add(n.mul(0.12).mul(y));
      const edge = x.abs().div(w);
      const body = float(1).sub(smoothstep(0.55, 1.0, edge.add(n.mul(0.25)))).mul(smoothstep(0.0, 0.18, y)).mul(float(1).sub(smoothstep(0.55, 0.98, y.add(n.mul(0.2))))).mul(pane(p.sub(0.5)));
      const core = float(1).sub(smoothstep(0.0, 0.55, edge)).mul(float(1).sub(smoothstep(0.1, 0.6, y)));
      const col = mix(ca.xyz, vec3(1.0, 0.62, 0.22).mul(ca.x), core.mul(0.6)); // orange core, never white
      m.colorNode = vec4(col.mul(body), 1);
      m.opacityNode = ca.w.mul(body);
    } else {
      const d = uv().sub(0.5).length().mul(2);
      const soft = float(1).sub(smoothstep(float(1 - softness), float(0.94), d));
      const core = float(1).sub(smoothstep(0, 0.35, d)).mul(additive ? 0.8 : 0);
      m.colorNode = vec4(ca.xyz.mul(soft.add(core)), 1);
      m.opacityNode = ca.w.mul(soft);
    }
    this.sprite = new THREE.Sprite(m);
    this.sprite.count = n; // never under 2: three gives those another shader
    this.sprite.visible = false; // nothing yet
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
    this.live = this.n; this.sprite.visible = true;
  }

  /** Persistent mode: write sprite i directly (no simulation). Call `commit(n)` after writing 0..n-1. */
  set(i: number, x: number, y: number, z: number, size: number, c: THREE.Color, a: number) {
    const i4 = i * 4;
    this.pos[i4] = x; this.pos[i4 + 1] = y; this.pos[i4 + 2] = z; this.pos[i4 + 3] = size;
    this.col[i4] = c.r; this.col[i4 + 1] = c.g; this.col[i4 + 2] = c.b; this.col[i4 + 3] = a;
  }
  commit(n: number) {
    for (let i = n; i < 2; i++) this.pos[i * 4 + 3] = this.col[i * 4 + 3] = 0;
    this.sprite.count = Math.max(2, n); this.sprite.visible = n > 0;
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
  }

  update(dt: number) {
    if (!this.live) return;
    let alive = 0;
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
      this.life[i * 2] = age; alive++;
      const t = age / ml;
      this.vel[i4] *= drag; this.vel[i4 + 2] *= drag;
      this.vel[i4 + 1] = this.vel[i4 + 1] * drag - this.gravity * dt;
      this.pos[i4] += (this.vel[i4] + this.windX * t) * dt;
      this.pos[i4 + 1] += this.vel[i4 + 1] * dt;
      this.pos[i4 + 2] += (this.vel[i4 + 2] + this.windZ * t) * dt;
      this.pos[i4 + 3] = this.base[i4 + 3] * (1 + this.vel[i4 + 3] * t);
      const a = this.mode === 'smoke' ? Math.min(1, t * 6) * Math.pow(1 - t, 0.8) * this.alpha : Math.min(1, t * 8) * (1 - t) * (1 - t);
      this.col[i4] = this.base[i4]; this.col[i4 + 1] = this.base[i4 + 1]; this.col[i4 + 2] = this.base[i4 + 2];
      this.col[i4 + 3] = a;
    }
    if (!alive) { this.live = 0; this.sprite.visible = false; return; }
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
  }

  dispose() {
    (this.sprite.material as THREE.Material).dispose();
    this.sprite.removeFromParent();
  }
}
