// GPU particle pool: every particle's whole flight is a closed-form function of its age (exponential drag +
// gravity + floor clamp), so the CPU only writes a particle once, when it is born, into a ring buffer, and
// uploads just the slots written this frame. One draw call per pool.
// Technique adapted from spell-vfx-pack/src/fx/bursts.js (MIT, (c) 2026 Techartist).
import { murk } from './murk';
import { crowd } from '../horde/crowd';
import * as THREE from 'three/webgpu';
import {
  Fn, If, attribute, uniform, vec2, vec3, vec4, float, uv, exp, max, mix, smoothstep, cameraPosition,
  normalize, cross, sin, cos, length, clamp, dot, abs, pow, atan, renderGroup, fract, step } from 'three/tsl';
import { noise } from './noise';
import { Cover, seen, far } from './view';
import { ss, addGain, capHDR, rim, hem } from './tslutil';

/** additive pool modes */
export const ADD = { STREAK: 0, EMBER: 1, GLOW: 2, STAR: 3, FLAME: 4, RUNE: 5 } as const;
/** alpha pool modes */
export const ALPHA = { SMOKE: 0, CHUNK: 1, COIN: 2, DROP: 3, MIST: 4 } as const;

const STRIDE = 4;
/** screens' worth of particle area alive at once */
const MOST = 0.9;

export class ParticlePool {
  readonly mesh: THREE.Mesh;
  readonly capacity: number;
  private P: Float32Array; private V: Float32Array; private S: Float32Array; private C: Float32Array; private M: Float32Array;
  private attrs: THREE.InstancedBufferAttribute[];
  private cursor = 0; private grit = false;
  /** slots in use end here: the ring wraps back as soon as its first slot is free again, so only live ones are drawn */
  private high = 0;
  private geo: THREE.InstancedBufferGeometry;
  /** share of the screen all live smoke (or sparks) may cover, from their size and life */
  private live = 0; private last = 0;
  private now = 0;
  readonly uTime = uniform(0).setGroup(renderGroup);
  /** live particle budget multiplier (0..1), set by FxRenderer.setBudget */
  scale = 1;

  constructor(capacity: number, kind: 'add' | 'alpha') {
    this.capacity = capacity;
    const n = capacity * STRIDE;
    this.P = new Float32Array(n); this.V = new Float32Array(n); this.S = new Float32Array(n);
    this.C = new Float32Array(n); this.M = new Float32Array(n);
    for (let i = 0; i < capacity; i++) { this.P[i * 4 + 3] = -1e6; this.V[i * 4 + 3] = 1; this.S[i * 4 + 3] = 1; }
    const plane = new THREE.PlaneGeometry(1, 1);
    const geo = new THREE.InstancedBufferGeometry();
    geo.setIndex(plane.index);
    geo.setAttribute('position', plane.attributes.position);
    geo.setAttribute('uv', plane.attributes.uv);
    geo.instanceCount = 0; this.geo = geo;
    const mk = (name: string, arr: Float32Array) => {
      const a = new THREE.InstancedBufferAttribute(arr, 4);
      geo.setAttribute(name, a);
      return a;
    };
    this.attrs = [mk('aP', this.P), mk('aV', this.V), mk('aS', this.S), mk('aC', this.C), mk('aM', this.M)];
    this.grit = kind === 'alpha';
    const mat = kind === 'add' ? this.additiveMaterial() : this.alphaMaterial();
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = kind === 'add' ? 30 : 20;
  }

  /** shared vertex logic: returns nodes used by both materials */
  private vertex() {
    const P = attribute('aP', 'vec4'), V = attribute('aV', 'vec4'), S = attribute('aS', 'vec4'), M = attribute('aM', 'vec4');
    const age = this.uTime.sub(P.w);
    const life = V.w;
    const t = clamp(age, 0, life);
    const f = t.div(life);
    const k = max(S.w, 0.0001);
    const decay = exp(k.mul(t).negate());
    const fly = float(1).sub(decay).div(k);
    const seed = M.w;
    // gentle curl-ish wander so clouds never move as one block
    const wob = vec3(sin(t.mul(2.3).add(seed.mul(40))), 0, cos(t.mul(1.9).add(seed.mul(57)))).mul(t).mul(0.35);
    const raw = P.xyz.add(V.xyz.mul(fly)).add(vec3(0, S.z.mul(-0.5).mul(t).mul(t), 0)).add(wob.mul(abs(S.z).lessThan(1).select(float(1), float(0.15))));
    const floorY = M.z;
    const landed = raw.y.lessThan(floorY);
    const pos = vec3(raw.x, max(raw.y, floorY), raw.z);
    const velRaw = V.xyz.mul(decay).add(vec3(0, S.z.negate().mul(t), 0));
    const vel = landed.select(vec3(0.0001, 0, 0), velRaw);
    const size = mix(S.x, S.y, f);
    const toCam = normalize(cameraPosition.sub(pos));
    const c = uv().sub(0.5);
    // spherical billboard with per-particle spin
    const right0 = normalize(cross(vec3(0, 1, 0), toCam));
    const up0 = cross(toCam, right0);
    const ang = seed.mul(6.283).add(t.mul(seed.sub(0.5).mul(3)));
    const ca = cos(ang), sa = sin(ang);
    const rx = c.x.mul(ca).sub(c.y.mul(sa)), ry = c.x.mul(sa).add(c.y.mul(ca));
    const spun = right0.mul(rx).add(up0.mul(ry)).mul(size);
    // velocity-stretched quad (streaks, drops)
    const vProj = vel.sub(toCam.mul(dot(vel, toCam)));
    const speed = length(vProj);
    const along = vProj.div(max(speed, 0.0001));
    const side = normalize(cross(along, toCam));
    const stretchLen = size.add(speed.mul(M.y));
    const stretched = side.mul(c.x.mul(size)).add(along.mul(c.y.mul(stretchLen)));
    const quad = M.y.greaterThan(0).select(stretched, spun);
    const alive = age.greaterThan(0).and(age.lessThan(life));
    const placed = alive.select(pos.add(quad), vec3(0, -9999, 0));
    return { age, f, seed, placed, mode: M.x, c };
  }

  private additiveMaterial() {
    const mat = new THREE.NodeMaterial();
    mat.transparent = true; mat.depthWrite = false; mat.blending = THREE.AdditiveBlending; mat.side = THREE.DoubleSide; mat.forceSinglePass = true;
    const v = this.vertex();
    mat.positionNode = v.placed;
    const C = attribute('aC', 'vec4');
    mat.fragmentNode = Fn(() => {
      const c = uv().sub(0.5).toVar();
      const r = length(c).mul(2).toVar();
      const shape = float(0).toVar();
      const hotMix = float(0).toVar();
      const mode = v.mode.toVar();
      const age = v.age.toVar(), seed = v.seed.toVar(), f = v.f.toVar();
      If(mode.lessThan(0.5), () => {
        // streak: thin bright capsule, brighter at the head
        const across = c.x.mul(2);
        const al = c.y.add(0.5);
        shape.assign(exp(across.mul(across).mul(-7)).mul(float(1).sub(pow(abs(c.y.mul(2)), 6))).mul(mix(float(0.25), float(1.3), al)));
        hotMix.assign(0.55);
      });
      If(mode.greaterThanEqual(0.5).and(mode.lessThan(1.5)), () => {
        // ember: hot pinpoint with halo, flickers
        const fl = sin(age.mul(23).add(seed.mul(60))).mul(0.35).add(0.75);
        shape.assign(exp(r.mul(r).mul(-30)).mul(1.15).add(exp(r.mul(-8)).mul(0.15)).mul(fl));
        hotMix.assign(0.5);
      });
      If(mode.greaterThanEqual(1.5).and(mode.lessThan(2.5)), () => {
        // soft glow puff (flash cores, magic motes, fireball body)
        shape.assign(exp(r.mul(r).mul(-5.5)).mul(0.9).add(exp(r.mul(r).mul(-30)).mul(0.8)));
        hotMix.assign(0.35);
      });
      If(mode.greaterThanEqual(2.5).and(mode.lessThan(3.5)), () => {
        // 4-point star glint
        const a = atan(c.y, c.x);
        const rays = pow(abs(cos(a.mul(2))), 40).mul(float(1).sub(r).max(0)).mul(1.6);
        shape.assign(rays.add(exp(r.mul(r).mul(-40)).mul(1.5)).add(exp(r.mul(-7)).mul(0.25)));
        hotMix.assign(0.6);
      });
      If(mode.greaterThanEqual(4.5), () => {
        // a letter nobody can read: a stem, two strokes that branch off it at a height of their own, sometimes a bar
        const s1 = fract(seed.mul(71.3)), s2 = fract(seed.mul(137.7)), s3 = fract(seed.mul(293.3)), x = c.x.mul(2), y = c.y.mul(2), u = x.mul(step(0.5, s3).mul(2).sub(1));
        const line = (d: any, on: any): any => exp(d.mul(d).mul(-190)).mul(on), arm = ss(-0.03, 0.03, u).mul(ss(0.48, 0.42, u)), bar = ss(0.48, 0.42, abs(x)); // eslint-disable-line @typescript-eslint/no-explicit-any
        const ink = line(x, ss(0.78, 0.7, abs(y))).add(line(y.sub(u.mul(0.9)).sub(s1.mul(0.4)).mul(0.75), arm)).add(line(y.add(u.mul(s2.mul(1.6).sub(0.8))).add(s1.mul(0.5)).mul(0.8), arm)).add(line(y.sub(s2).add(0.5), bar.mul(step(0.55, s2))));
        shape.assign(ink.min(1.2).mul(1.7).add(exp(r.mul(r).mul(-6)).mul(0.16)));
        hotMix.assign(0.8);
      });
      If(mode.greaterThanEqual(3.5).and(mode.lessThan(4.5)), () => {
        // flame lick: noise-eroded teardrop, used for fireball bodies and burning ground
        const n = noise(vec3(c.x.mul(3.2), c.y.mul(2.4).sub(age.mul(2.6)), seed.mul(13)));
        const tear = length(vec2(c.x.mul(2.1), c.y.mul(1.4).add(0.12))).mul(2);
        const body = ss(1.0, 0.25, tear.add(n.mul(0.55)));
        shape.assign(body.mul(1.1));
        hotMix.assign(ss(0.3, 1.0, body).mul(0.8));
      });
      const edge = mode.lessThan(0.5).select(rim(abs(c.x).mul(2)).mul(rim(abs(c.y).mul(2))), rim(r));
      const hot = float(1).sub(f).max(0);
      // element-tinted hot start (never pure white), HDR capped so stacks stay ~2 and keep their hue in bloom
      const col = mix(C.xyz, mix(C.xyz, vec3(1, 1, 1), 0.3), hot.mul(hot).mul(hotMix)).mul(hot.mul(0.8).add(0.6));
      const fade = ss(0.0, 0.03, age).mul(float(1).sub(ss(0.55, 1.0, f)));
      return vec4(capHDR(col.mul(shape).mul(edge).mul(fade).mul(C.w), 2.0).mul(addGain), 1);
    })();
    return mat;
  }

  private alphaMaterial() {
    const mat = new THREE.NodeMaterial();
    mat.transparent = true; mat.depthWrite = false; mat.blending = THREE.NormalBlending; mat.side = THREE.DoubleSide; mat.forceSinglePass = true;
    const v = this.vertex();
    mat.positionNode = v.placed;
    const C = attribute('aC', 'vec4');
    mat.fragmentNode = Fn(() => {
      const c = uv().sub(0.5).toVar();
      const r = length(c).mul(2).toVar();
      const col = vec3(0).toVar();
      const a = float(0).toVar();
      const mode = v.mode.toVar();
      const age = v.age.toVar(), seed = v.seed.toVar(), f = v.f.toVar();
      const fadeIn = ss(0.0, 0.06, age).toVar();
      If(mode.lessThan(0.5), () => {
        // smoke: billowing noise puff, darker underneath, thins as it ages
        const n = noise(vec3(c.x.mul(3.0), c.y.mul(3.0), seed.mul(17).add(age.mul(0.35))));
        const n2 = noise(vec3(c.x.mul(7.0), c.y.mul(7.0), seed.mul(5).sub(age.mul(0.6))));
        // radial clamp: noise can pull the threshold below r at the quad corners -> visible square edges
        const dens = ss(1.0, 0.15, r.add(n.mul(0.45)).add(n2.mul(0.15))).mul(rim(r));
        const lit = clamp(c.y.mul(0.9).add(0.85).add(n2.mul(0.2)), 0.45, 1.3);
        col.assign(C.xyz.mul(lit));
        a.assign(dens.mul(C.w).mul(pow(float(1).sub(f), 1.3)).mul(fadeIn).mul(murk.left(f)));
      });
      If(mode.greaterThanEqual(0.5).and(mode.lessThan(1.5)), () => {
        // chunk: angular rock / bone / ice fragment with fake key light
        const ang = atan(c.y, c.x);
        const rad = float(0.345).add(sin(ang.mul(3).add(seed.mul(21))).mul(0.075)).add(sin(ang.mul(5).add(seed.mul(9))).mul(0.045));
        const d = length(c);
        const inside = float(1).sub(ss(rad.sub(0.03), rad, d));
        const facet = sin(ang.mul(3).add(seed.mul(21)).add(1.2)).mul(0.25);
        const lit = clamp(float(0.8).add(c.y.mul(1.3)).sub(c.x.mul(0.6)).add(facet), 0.25, 1.6);
        const rim = ss(rad.sub(0.1), rad.sub(0.02), d).mul(0.35);
        col.assign(C.xyz.mul(lit).add(C.xyz.mul(rim)));
        a.assign(inside.mul(C.w).mul(float(1).sub(ss(0.8, 1.0, f))));
      });
      If(mode.greaterThanEqual(1.5).and(mode.lessThan(2.5)), () => {
        // coin: spinning gold disc with darker rim and a glint as it faces the camera
        const ph = age.mul(11).add(seed.mul(20));
        const w = max(abs(cos(ph)), 0.14);
        const q = vec2(c.x.div(w), c.y);
        const d = length(q).mul(2);
        const inside = ss(0.94, 0.82, d);
        const rimDark = ss(0.58, 0.76, d).mul(0.45);
        const face = float(0.95).add(c.y.mul(0.9)).sub(rimDark);
        const glint = ss(0.16, 0.0, abs(c.x.add(c.y.mul(0.6)).sub(sin(ph).mul(0.9)))).mul(w).mul(1.5); // a bar of light sweeps over the face as it turns; the whole face at once was a white dot
        col.assign(C.xyz.mul(face).add(vec3(1, 0.95, 0.75).mul(glint)));
        a.assign(inside.mul(float(1).sub(ss(0.8, 1.0, f))));
      });
      If(mode.greaterThanEqual(2.5).and(mode.lessThan(3.5)), () => {
        // drop: glossy liquid blob (blood, ichor, venom)
        // (round at the head, drawn out thin behind; every one bulges in its own way)
        const wob = sin(c.y.mul(9).add(seed.mul(40))).mul(0.05).mul(seed.add(0.4)), slim = mix(float(2.6), float(1.2), ss(-0.42, 0.24, c.y));
        const d = length(vec2(c.x.add(wob).mul(2).mul(slim), c.y.sub(0.06).mul(2.15)));
        const inside = ss(0.94, 0.7, d).mul(hem(r.min(1)));
        const spec = exp(length(c.sub(vec2(-0.1, 0.2))).mul(-34)).mul(0.9);
        // venom is nearly black and only its edge glows acid, like the pools it comes from
        const venom = step(C.x.mul(1.4), C.y).mul(step(C.z.mul(2), C.y));
        const body = C.xyz.mul(float(0.8).add(c.y)), shade = clamp(c.y.mul(0.9).sub(c.x.mul(1.6)).add(0.45), 0.06, 1), slime = vec3(0.02, 0.06, 0.005).add(vec3(0.46, 0.93, 0.03).mul(pow(ss(0.2, 0.95, d), 2)).mul(shade));
        col.assign(mix(body, slime, venom).add(spec));
        a.assign(inside.mul(C.w).mul(float(1).sub(ss(0.7, 1.0, f))));
      });
      If(mode.greaterThanEqual(3.5), () => {
        // mist / coloured cloud: soft noisy, self-lit
        const n = noise(vec3(c.x.mul(2.4), c.y.mul(2.4), seed.mul(11).add(age.mul(0.5))));
        const n2 = noise(vec3(c.x.mul(6.0), c.y.mul(6.0), seed.mul(7).sub(age.mul(0.8))));
        const dens = ss(1.0, 0.0, r.add(n.mul(0.7)).add(n2.mul(0.35))).mul(rim(r));
        col.assign(C.xyz.mul(float(0.95).add(n.mul(0.4)).add(n2.mul(0.25)).add(c.y.mul(0.35))));
        a.assign(dens.mul(C.w).mul(ss(0.0, 0.2, f)).mul(float(1).sub(ss(0.5, 1.0, f))));
      });
      return vec4(col, a);
    })();
    return mat;
  }

  /** set the time base for particles born this frame */
  begin(time: number) {
    this.live *= Math.exp(-Math.max(0, time - this.last) / 0.9); this.last = time;
    this.now = time;
    this.uTime.value = time;
  }

  /**
   * Spawn one particle. grav: m/s² downward (negative = rises). drag: 1/s. stretch: seconds of velocity the quad is
   * stretched along (0 = round, spinning). floorY: lowest height it may sink to.
   */
  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, s0: number, s1: number,
    grav: number, drag: number, r: number, g: number, b: number, a: number, mode: number, stretch = 0, floorY = -1e4, delay = 0) {
    // where foes stand the big soft pieces are fewer, smaller and gone sooner: what is left out cannot hide anybody
    if ((s0 > 0.5 || s1 > 0.5) && life > 0) {
      const pk = crowd.thin(x, z);
      if (pk > 0) { if (Math.random() < pk * 0.7) return; const k = 1 - 0.35 * pk; s0 *= k; s1 *= k; life *= 1 - 0.5 * pk; }
    }
    const share = seen(x, y, z, Math.max(s0, s1) * 0.5 + Math.min(4, (Math.abs(vx) + Math.abs(vy) + Math.abs(vz)) * 0.12));
    if (!share) return;
    const big = Math.max(s0, s1), body = share * Math.min(1, (big * big) / 4);
    if (this.grit && mode === ALPHA.CHUNK && big < 0.9 && Math.random() < 0.5 * far()) return; // from far off half the clods look the same
    if (this.live > MOST && body > 1e-5) return; // the screen is full of it
    this.live += body * Math.min(1, life / 0.9);
    if (this.cursor > 0 && this.cursor >= this.high && this.free(0)) this.cursor = 0;
    const i = this.cursor * 4;
    const P = this.P, V = this.V, S = this.S, C = this.C, M = this.M;
    P[i] = x; P[i + 1] = y; P[i + 2] = z; P[i + 3] = this.now + delay;
    V[i] = vx; V[i + 1] = vy; V[i + 2] = vz; V[i + 3] = life;
    S[i] = s0; S[i + 1] = s1; S[i + 2] = grav; S[i + 3] = drag;
    C[i] = r; C[i + 1] = g; C[i + 2] = b; C[i + 3] = a;
    M[i] = mode; M[i + 1] = stretch; M[i + 2] = floorY; M[i + 3] = Math.random();
    this.touch(this.cursor);
    this.cursor = (this.cursor + 1) % this.capacity;
    if (this.cursor > this.high) this.high = this.cursor; else if (this.cursor === 0) this.high = this.capacity;
  }

  private free(k: number): boolean { return this.P[k * 4 + 3] + this.V[k * 4 + 3] < this.now; }
  /** written slots, as up to four runs */
  private runs: [number, number][] = [];
  private touch(k: number): void {
    const r = this.runs[this.runs.length - 1];
    if (r && r[1] === k) r[1] = k + 1; else this.runs.push([k, k + 1]);
  }

  /** upload only the slots written since the last upload, and draw only up to the last live one */
  end() {
    for (let n = 0; n < 400 && this.high > 0 && this.free(this.high - 1); n++) this.high--;
    if (this.cursor > this.high) this.cursor = this.high;
    this.geo.instanceCount = this.high; this.mesh.visible = this.high > 0;
    if (!this.runs.length) return;
    // ranges accumulate until the renderer uploads them (it clears them), so several sim frames between two
    // renders (fast-forward, hidden tab) still upload everything; too many -> one full upload
    for (const at of this.attrs) {
      if (at.updateRanges.length > 12) { at.clearUpdateRanges(); at.addUpdateRange(0, at.array.length); }
      else for (const [a, b] of this.runs) at.addUpdateRange(a * STRIDE, (b - a) * STRIDE);
      at.needsUpdate = true;
    }
    this.runs.length = 0;
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
