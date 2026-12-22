// Persistent area fields. The singularity is the showpiece: an opaque black event-horizon sphere with a
// fresnel photon rim, a Keplerian-sheared accretion disc, a camera-facing gravitational-lensing halo, hundreds
// of in-spiralling plasma streaks and tumbling rock debris (all instanced, all orbit maths in the vertex
// shader), a floor vortex and a void stain. Look adapted from VFXPlayground2Gen2ThreeJS "Event Horizon"
// (HorizonMaterials.js: photon ring, accretion disc shear/bands, infall streaks; MIT, (c) 2026
// mohamedachrefelouafi), rewritten in TSL for instancing.
// Other fields (burn, ice, venom, static, arcane, gold) are composed from the shared pools.
import * as THREE from 'three/webgpu';
import {
  Fn, attribute, uniform, uniformArray, instanceIndex, hash, vec3, vec4, float, uv, exp, max, mix, smoothstep,
  cameraPosition, normalize, cross, dot, abs, pow, sin, cos, length, positionLocal, positionGeometry, positionWorld, atan, fract, clamp, varying, renderGroup } from 'three/tsl';
import { fnoise, noise } from './noise';
import { seen } from './view';
import { ss, rim, hem } from './tslutil';
import type { Field } from '../../sim/types';
import { LOOK } from './palette';
import type { FxPools } from './projectiles';
import { ADD, ALPHA } from './particles';
import { SPR } from './sprites';
import { DGLOW, DDARK, type DecalPool } from './decals';
import type { LightningSystem } from './lightning';

const MAX_HOLES = 16;
const STREAKS = 140; // per hole
const ROCKS = 22; // per hole

interface FieldState { seed: number; lastLife: number; acc: number; arcT: number; seen: number }

export class FieldRenderer {
  readonly group = new THREE.Group();
  private uTime = uniform(0).setGroup(renderGroup);
  private holes: THREE.Vector4[] = [];
  private holeB: THREE.Vector4[] = [];
  private uHoles; private uHoleB;
  private coreGeo: THREE.InstancedBufferGeometry; private shadowGeo: THREE.InstancedBufferGeometry; private discGeo: THREE.InstancedBufferGeometry;
  private streakGeo: THREE.InstancedBufferGeometry; private rockGeo: THREE.InstancedBufferGeometry;
  private crystalGeo: THREE.InstancedBufferGeometry;
  private crA: Float32Array; private crB: Float32Array; private crAttrs: THREE.InstancedBufferAttribute[];
  private crN = 0;
  private state = new WeakMap<Field, FieldState>();
  private frameNo = 0;
  budget = 1;
  /** boss clearance: returns 1 (no boss) .. ~0.35 (field overlaps a boss footprint); set by FxRenderer */
  bossDim: ((x: number, z: number, r: number) => number) | null = null;

  constructor(private pools: FxPools, private dark: DecalPool, private lightning: LightningSystem) {
    for (let i = 0; i < MAX_HOLES; i++) { this.holes.push(new THREE.Vector4(0, -999, 0, 0)); this.holeB.push(new THREE.Vector4()); }
    this.uHoles = uniformArray(this.holes, 'vec4');
    this.uHoleB = uniformArray(this.holeB, 'vec4');
    const t = this.uTime;
    const L = LOOK.gravity;
    const body = vec3(...L.body), edge = vec3(...L.edge);

    // ---- event horizon core (opaque) ----
    {
      const s = new THREE.SphereGeometry(1, 40, 24);
      this.coreGeo = this.wrap(s);
      const H = el(this.uHoles, instanceIndex), B = el(this.uHoleB, instanceIndex);
      const mat = new THREE.NodeMaterial();
      // B.w < 0: a boss is under this hole -> shrink the opaque core so it cannot hide the boss
      const bossK = float(1).sub(clamp(B.w.mul(-4), 0, 1).mul(0.6));
      mat.positionNode = H.xyz.add(positionLocal.mul(H.w).mul(B.x).mul(bossK));
      mat.fragmentNode = Fn(() => {
        const n = normalize(positionWorld.sub(H.xyz));
        const v = normalize(cameraPosition.sub(positionWorld));
        const ndv = clamp(dot(n, v), 0, 1);
        const crisp = ss(0.16, 0.0, ndv);
        const shimmer = noise(n.mul(6).add(vec3(t.mul(3), 0, t.mul(-2.4)))).mul(0.25).add(0.9);
        const rim = mix(body, vec3(1, 0.92, 1), crisp).mul(crisp.mul(2.6)).mul(shimmer);
        const inner = ss(0.5, 0.0, ndv).mul(0.25);
        return vec4(rim.add(edge.mul(inner)).add(vec3(0.004, 0.0, 0.01)), 1);
      })();
      const m = new THREE.Mesh(this.coreGeo, mat); m.frustumCulled = false; m.renderOrder = 8;
      this.group.add(m);
      // shadow shell: soft black halo ~1.9x the horizon, so the void reads black against its own glow + bloom
      this.shadowGeo = this.wrap(s);
      const sm = new THREE.NodeMaterial();
      sm.transparent = true; sm.depthWrite = false; sm.blending = THREE.NormalBlending;
      sm.positionNode = H.xyz.add(positionLocal.mul(H.w).mul(B.x).mul(1.9).mul(bossK));
      sm.fragmentNode = Fn(() => {
        const n = normalize(positionWorld.sub(H.xyz));
        const v = normalize(cameraPosition.sub(positionWorld));
        const ndv = clamp(dot(n, v), 0, 1);
        return vec4(0.0, 0.0, 0.0, pow(ndv, 1.4).mul(0.92).mul(B.z));
      })();
      const smesh = new THREE.Mesh(this.shadowGeo, sm); smesh.frustumCulled = false; smesh.renderOrder = 28;
      this.group.add(smesh);
    }

    // ---- accretion disc (two tilted layers) ----
    {
      const ring = new THREE.RingGeometry(1.15, 3.4, 96, 6);
      ring.rotateX(-Math.PI / 2);
      this.discGeo = this.wrap(ring);
      const hi = instanceIndex.div(2);
      const layer = instanceIndex.mod(2).toFloat();
      const H = el(this.uHoles, hi), B = el(this.uHoleB, hi);
      const mat = new THREE.NodeMaterial();
      // alpha-over (not additive): the disc must stay violet/black over lava, snow or grass alike
      mat.transparent = true; mat.depthWrite = false; mat.blending = THREE.NormalBlending; mat.side = THREE.DoubleSide; mat.forceSinglePass = true;
      // B.w < 0 (boss under the hole): disc lies flat on the ground, B.w = y offset down to it
      const flat = clamp(B.w.mul(-4), 0, 1);
      const tilt = float(0.32).add(layer.mul(0.22)).add(B.y.mul(0.3)).mul(float(1).sub(flat));
      const yaw = B.y.mul(6.28).add(layer.mul(1.3));
      const lp = positionLocal.mul(float(1).add(layer.mul(0.2)));
      // tilt about x, then yaw
      const y1 = lp.y.mul(cos(tilt)).sub(lp.z.mul(sin(tilt))), z1 = lp.y.mul(sin(tilt)).add(lp.z.mul(cos(tilt)));
      const x2 = lp.x.mul(cos(yaw)).sub(z1.mul(sin(yaw))), z2 = lp.x.mul(sin(yaw)).add(z1.mul(cos(yaw)));
      mat.positionNode = H.xyz.add(vec3(0, B.w, 0)).add(vec3(x2, y1, z2).mul(H.w).mul(B.x));
      // seen from the side it would be a hard dashed line: it fades out before that
      const slant: ReturnType<typeof float> = ss(0.04, 0.3, varying(abs(dot(vec3(sin(tilt).mul(sin(yaw)).negate(), cos(tilt), sin(tilt).mul(cos(yaw))), normalize(cameraPosition.sub(H.xyz))))));
      mat.fragmentNode = Fn(() => {
        const rN = clamp(length(positionGeometry.xz).sub(1.15).div(2.25), 0, 1);
        const ang = atan(positionGeometry.z, positionGeometry.x);
        const spin = t.mul(2.2);
        // turns as one: with an inner rim that turns faster the bands wind up ever finer and shimmer within a minute
        const shear = spin.sub(rN.mul(6.4));
        const a1 = ang.sub(shear);
        const f1 = fnoise(vec3(cos(a1).mul(1.8), sin(a1).mul(1.8), rN.mul(4.4).add(layer.mul(3)).sub(t.mul(0.6))), 3, 2.0, 0.5);
        const band1 = sin(rN.mul(26).add(f1.mul(4.2)).sub(t.mul(2.2))).mul(0.5).add(0.5);
        const band2 = sin(rN.mul(34).add(a1.mul(2))).mul(0.5).add(0.5);
        const fil = pow(band1, 1.6).mul(0.8).add(pow(band2, 2.2).mul(0.4));
        const stream = ss(-0.2, 0.5, f1.add(float(1).sub(rN).mul(0.4)));
        const innerFade = ss(0.035, 0.1, rN);
        const outer = float(1).sub(ss(0.35, 1.0, rN.add(f1.mul(0.15))));
        const dens = innerFade.mul(outer).mul(float(0.1).add(fil.mul(stream))).add(exp(rN.mul(-6)).mul(0.6).mul(innerFade));
        // violet floor -> bright violet filaments; no white-hot mix. Inner filaments stay just above the bloom
        // threshold so the rim glows; the low-density floor is deep violet-black and occludes the ground.
        const floorC = vec3(0.025, 0.006, 0.06);
        const glowC = mix(body.mul(1.5), edge.mul(1.1), ss(0.35, 1.0, rN));
        const c = mix(floorC, glowC, clamp(fil.mul(stream).mul(1.4).add(exp(rN.mul(-6)).mul(0.8)), 0, 1));
        const a = clamp(dens.mul(mix(float(1.6), float(0.9), layer)).add(innerFade.mul(outer).mul(0.25)), 0, 0.92).mul(B.z).mul(slant).mul(hem(rN));
        return vec4(c, a);
      })();
      const m = new THREE.Mesh(this.discGeo, mat); m.frustumCulled = false; m.renderOrder = 31;
      this.group.add(m);
    }

    // ---- in-spiralling plasma streaks ----
    {
      const plane = new THREE.PlaneGeometry(1, 1);
      this.streakGeo = this.wrap(plane);
      const hi = instanceIndex.div(STREAKS);
      const H = el(this.uHoles, hi), B = el(this.uHoleB, hi);
      const h1 = hash(instanceIndex), h2 = hash(instanceIndex.add(7919)), h3 = hash(instanceIndex.add(15485));
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const orbit = (ph: any) => {
        const R = H.w.mul(B.x);
        const rad = mix(R.mul(4.2), R.mul(1.02), pow(ph, 1.3));
        const ang = h2.mul(6.283).add(pow(ph, 1.6).mul(9.0)).add(t.mul(0.4));
        const el = h3.sub(0.5).mul(1.6).mul(float(1).sub(pow(ph, 1.2).mul(0.85)));
        return H.xyz.add(vec3(cos(ang).mul(cos(el)), sin(el).mul(0.6), sin(ang).mul(cos(el))).mul(rad));
      };
      const ph = fract(t.mul(mix(float(0.35), float(0.7), h3)).add(h1));
      const head = orbit(ph), tail = orbit(max(ph.sub(0.06), 0));
      const mid = head.add(tail).mul(0.5);
      const toCam = normalize(cameraPosition.sub(mid));
      const ax = head.sub(tail);
      const len = length(ax);
      const dir = ax.div(max(len, 0.0001));
      const side = normalize(cross(dir, toCam));
      const c = uv().sub(0.5);
      const w = H.w.mul(0.09).mul(mix(float(0.6), float(1.4), h1));
      {
        const mat = new THREE.NodeMaterial();
        mat.transparent = true; mat.depthWrite = false; mat.blending = THREE.AdditiveBlending; mat.side = THREE.DoubleSide; mat.forceSinglePass = true;
        const alive = B.x.greaterThan(0.01);
        mat.positionNode = alive.select(mid.add(dir.mul(c.y.mul(len.add(w)))).add(side.mul(c.x.mul(w))), vec3(0, -999, 0));
        mat.fragmentNode = Fn(() => {
          const cc = uv().sub(0.5);
          const x = cc.x.mul(2), y = cc.y.add(0.5);
          const s = exp(x.mul(x).mul(-8)).mul(rim(abs(x))).mul(pow(y, 1.5)).mul(ss(0.03, 0.2, y)).mul(ss(0.96, 0.8, y));
          const near = pow(ph, 2.5);
          const col = mix(edge, mix(vec3(1, 0.95, 1), body, 0.3), near);
          const fade = ss(0.0, 0.15, ph).mul(ss(1.0, 0.92, ph));
          return vec4(col.mul(s).mul(fade).mul(mix(float(0.8), float(2.6), near)).mul(B.z), 1);
        })();
        const m = new THREE.Mesh(this.streakGeo, mat); m.frustumCulled = false; m.renderOrder = 32;
        this.group.add(m);
      }
    }

    // ---- tumbling debris rocks pulled in ----
    {
      const rock = new THREE.DodecahedronGeometry(1, 0);
      const rni = (rock.index ? rock.toNonIndexed() : rock); rni.computeVertexNormals();
      this.rockGeo = this.wrap(rni);
      const hi = instanceIndex.div(ROCKS);
      const H = el(this.uHoles, hi), B = el(this.uHoleB, hi);
      const h1 = hash(instanceIndex.add(31)), h2 = hash(instanceIndex.add(977)), h3 = hash(instanceIndex.add(4111));
      const ph = fract(t.mul(mix(float(0.12), float(0.3), h3)).add(h1));
      const R = H.w.mul(B.x);
      const rad = mix(R.mul(5.0), R.mul(1.1), pow(ph, 1.5));
      const ang = h2.mul(6.283).add(pow(ph, 1.7).mul(7.0));
      // lifted off the ground then dragged into the disc plane
      const y = mix(h3.mul(R).mul(1.5).sub(R.mul(0.6)), float(0), pow(ph, 2)).add(sin(ph.mul(3.14)).mul(R).mul(0.6));
      const centre = H.xyz.add(vec3(cos(ang).mul(rad), y, sin(ang).mul(rad)));
      const size = R.mul(mix(float(0.06), float(0.16), h1)).mul(ss(1.0, 0.85, ph)).mul(ss(0.0, 0.1, ph));
      const spin = t.mul(mix(float(2), float(7), h2)).add(h1.mul(10));
      const lp = positionLocal;
      const cs = cos(spin), sn = sin(spin);
      const rx = lp.x.mul(cs).sub(lp.y.mul(sn)), ry = lp.x.mul(sn).add(lp.y.mul(cs));
      const ry2 = ry.mul(cos(spin.mul(0.7))).sub(lp.z.mul(sin(spin.mul(0.7)))), rz2 = ry.mul(sin(spin.mul(0.7))).add(lp.z.mul(cos(spin.mul(0.7))));
      const mat = new THREE.NodeMaterial();
      const alive = B.x.greaterThan(0.01);
      mat.positionNode = alive.select(centre.add(vec3(rx, ry2, rz2).mul(size)), vec3(0, -999, 0));
      const nl = attribute('normal', 'vec3');
      mat.fragmentNode = Fn(() => {
        const nx = nl.x.mul(cs).sub(nl.y.mul(sn)), ny = nl.x.mul(sn).add(nl.y.mul(cs));
        const n = normalize(vec3(nx, ny.mul(cos(spin.mul(0.7))).sub(nl.z.mul(sin(spin.mul(0.7)))), ny.mul(sin(spin.mul(0.7))).add(nl.z.mul(cos(spin.mul(0.7))))));
        const key = max(dot(n, normalize(vec3(0.3, 1, 0.4))), 0);
        const toHole = normalize(H.xyz.sub(centre));
        const rim = pow(max(dot(n, toHole), 0), 1.5).mul(ph.mul(0.7).add(0.3)).mul(3.0);
        const rockCol = vec3(0.035, 0.028, 0.03);
        return vec4(rockCol.mul(key.mul(0.8).add(0.15)).add(body.mul(rim)), 1);
      })();
      const m = new THREE.Mesh(this.rockGeo, mat); m.frustumCulled = false; m.renderOrder = 9;
      this.group.add(m);
    }

    // ---- ice field crystals (immediate instanced) ----
    {
      const cr = new THREE.ConeGeometry(0.35, 1, 5, 1);
      cr.translate(0, 0.5, 0);
      const cni = (cr.index ? cr.toNonIndexed() : cr); cni.computeVertexNormals();
      const cap = 400;
      const geo = new THREE.InstancedBufferGeometry();
      geo.setAttribute('position', cni.attributes.position); geo.setAttribute('normal', cni.attributes.normal);
      geo.instanceCount = 0;
      this.crA = new Float32Array(cap * 4); this.crB = new Float32Array(cap * 4);
      const a1 = new THREE.InstancedBufferAttribute(this.crA, 4);
      const a2 = new THREE.InstancedBufferAttribute(this.crB, 4);
      geo.setAttribute('cA', a1); geo.setAttribute('cB', a2);
      this.crAttrs = [a1, a2];
      this.crystalGeo = geo;
      const cA = attribute('cA', 'vec4'), cB = attribute('cB', 'vec4');
      const mat = new THREE.NodeMaterial();
      const lp = positionLocal;
      // lean: cB.x = lean angle, cB.y = yaw
      const lean = cB.x, yaw = cB.y;
      const y1 = lp.y.mul(cos(lean)).sub(lp.x.mul(sin(lean))), x1 = lp.y.mul(sin(lean)).add(lp.x.mul(cos(lean)));
      const x2 = x1.mul(cos(yaw)).sub(lp.z.mul(sin(yaw))), z2 = x1.mul(sin(yaw)).add(lp.z.mul(cos(yaw)));
      mat.positionNode = cA.xyz.add(vec3(x2, y1, z2).mul(cA.w));
      const nl = attribute('normal', 'vec3');
      const fr = LOOK.frost;
      mat.fragmentNode = Fn(() => {
        const n = normalize(nl);
        const v = normalize(cameraPosition.sub(positionWorld));
        const fres = pow(float(1).sub(abs(dot(n, v))), 2.0);
        const key = max(dot(n, normalize(vec3(0.3, 1, 0.5))), 0);
        const base = mix(vec3(...fr.edge), vec3(...fr.body), key);
        const gl = sin(t.mul(2).add(cB.w.mul(20))).mul(0.5).add(0.5);
        // deep and dark at the foot, clear at the tip, with a cloudy vein inside: a flat colour looks like folded paper
        const g = positionGeometry, vein = pow(sin(g.x.mul(17).add(g.z.mul(23)).add(g.y.mul(9)).add(cB.w.mul(40))).mul(0.5).add(0.5), 4);
        const c = base.mul(0.55).add(vec3(...fr.body).mul(fres.mul(0.5))).add(vec3(...fr.core).mul(pow(fres, 3).mul(0.4).add(gl.mul(0.08))));
        return vec4(c.mul(mix(float(0.18), float(1.25), g.y.clamp(0, 1))).mul(vein.mul(0.5).add(0.85)).mul(cB.z), 1);
      })();
      const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = 7;
      this.group.add(m);
    }
  }

  private wrap(src: THREE.BufferGeometry) {
    const g = new THREE.InstancedBufferGeometry();
    if (src.index) g.setIndex(src.index);
    g.setAttribute('position', src.attributes.position);
    if (src.attributes.uv) g.setAttribute('uv', src.attributes.uv);
    if (src.attributes.normal) g.setAttribute('normal', src.attributes.normal);
    g.instanceCount = 0;
    return g;
  }

  frame(fields: Field[], time: number, dt: number, flash: (x: number, y: number, z: number, size: number, col: readonly number[], intensity: number, life: number) => void) {
    this.uTime.value = time;
    this.frameNo++;
    const { add, alpha, sprites, glowDecals } = this.pools;
    let nh = 0;
    this.crN = 0;
    const B = this.budget;
    for (let fi = 0; fi < fields.length; fi++) {
      const f = fields[fi];
      if (!f.active) continue;
      let st = this.state.get(f);
      if (!st || f.life > st.lastLife + 0.05) {
        st = { seed: Math.random(), lastLife: f.life, acc: 0, arcT: 0, seen: this.frameNo };
        this.state.set(f, st);
      }
      st.lastLife = f.life; st.seen = this.frameNo;
      const L = LOOK[f.element];
      const age = f.maxLife - f.life;
      const grow = Math.min(1, age / 0.35);
      const fade = Math.min(1, f.life / 0.5);
      const R = f.radius;
      const bd = this.bossDim ? this.bossDim(f.x, f.z, f.kind === 'singularity' ? Math.max(0.5, R * 0.2) * 2 : R) : 1;
      const env = grow * fade * bd;
      const seed = st.seed;
      const gy = f.y + 0.05;
      switch (f.kind) {
        case 'singularity': {
          if (nh >= MAX_HOLES || !seen(f.x, f.y + 2, f.z, R * 1.2)) break;
          // horizon radius: a fraction of the pull radius
          const hr = Math.max(0.5, R * 0.2);
          const ease = grow < 1 ? 1 - Math.pow(1 - grow, 3) : 1;
          const collapse = f.life < 0.25 ? f.life / 0.25 : 1;
          this.holes[nh].set(f.x, f.y + Math.max(1.6, hr * 2.2), f.z, hr);
          const cy = f.y + Math.max(1.6, hr * 2.2);
          this.holeB[nh].set(ease * (0.4 + 0.6 * collapse), seed, env, bd < 0.99 ? -(cy - gy - 0.15) : 0);
          sprites.add(f.x, cy, f.z, hr * 4.2 * ease, L.edge[0], L.edge[1], L.edge[2], 1.0 * env, SPR.LENS, 0, 1, seed);
          glowDecals.add(f.x, gy + 0.02, f.z, R * 1.05, L.body[0], L.body[1], L.body[2], 0.75 * env, DGLOW.VORTEX, 0, time * 0.3, seed);
          this.dark.add(f.x, gy, f.z, R * 0.9, 0.02, 0.0, 0.04, 0.9 * env, DDARK.VOID);
          // dust sucked off the ground toward the centre
          st.acc += dt * 30 * B * env;
          while (st.acc >= 1) {
            st.acc -= 1;
            const a = Math.random() * 6.283, rr = R * (0.6 + Math.random() * 0.5);
            const x = f.x + Math.cos(a) * rr, z = f.z + Math.sin(a) * rr;
            const life = 0.9 + Math.random() * 0.5;
            // aim: velocity so that drag carries it to the centre (k = 1.5)
            const k = 1.5, d = rr * 0.9 * k / (1 - Math.exp(-k * life));
            alpha.emit(x, gy + 0.2, z, (f.x - x) / rr * d + Math.sin(a) * 3, 2 + Math.random() * 2, (f.z - z) / rr * d - Math.cos(a) * 3, life,
              0.6 + R * 0.08, 0.2, -1.5, k, 0.02, 0.012, 0.03, 0.45, ALPHA.SMOKE, 0, f.y);
            add.emit(x, gy + 0.5, z, (f.x - x) / rr * d, 4 + Math.random() * 3, (f.z - z) / rr * d, life * 0.8, 0.14, 0.05, -2, k, L.edge[0], L.edge[1], L.edge[2], 1.6, ADD.STREAK, 0.05);
          }
          if (f.life < dt * 1.5) flash(f.x, cy, f.z, hr * 10, L.edge, 3, 0.35);
          nh++;
          break;
        }
        case 'burn': {
          glowDecals.add(f.x, gy, f.z, R, L.body[0], L.body[1], L.body[2], 1.3 * env, DGLOW.LAVA, 0, seed * 6, seed);
          this.dark.add(f.x, gy - 0.01, f.z, R * 1.15, 0.03, 0.02, 0.02, 0.85 * env, DDARK.SCORCH, 0, 0, seed);
          const nf = Math.min(16, Math.max(3, Math.round(R * 2.2 * B + 1)));
          for (let i = 0; i < nf; i++) {
            const h = fract1(seed * 31.7 + i * 0.6180339);
            const h2 = fract1(seed * 17.3 + i * 0.7548776);
            const a = h * 6.283, rr = Math.sqrt(h2) * R * 0.78;
            const flick = 0.75 + 0.25 * Math.sin(time * (7 + h * 6) + i * 3.1);
            const hgt = (0.9 + h2 * 1.4) * Math.min(1.6, 0.5 + R * 0.25) * flick * env;
            sprites.add(f.x + Math.cos(a) * rr, gy - 0.1, f.z + Math.sin(a) * rr, hgt * 1.0, L.body[0], L.body[1], L.body[2], 1.0 * env, SPR.FLAME, 0, 1.5, h + i);
          }
          st.acc += dt * R * 3 * B * env;
          while (st.acc >= 1) {
            st.acc -= 1;
            const a = Math.random() * 6.283, rr = Math.sqrt(Math.random()) * R * 0.8;
            add.emit(f.x + Math.cos(a) * rr, gy + 0.3, f.z + Math.sin(a) * rr, (Math.random() - 0.5) * 1.5, 2.5 + Math.random() * 3, (Math.random() - 0.5) * 1.5, 0.9 + Math.random() * 0.8,
              0.14, 0.04, -1, 1.2, L.accent[0], L.accent[1], L.accent[2], 1.1, ADD.EMBER);
            if (Math.random() < 0.3) alpha.emit(f.x + Math.cos(a) * rr, gy + 1.2, f.z + Math.sin(a) * rr, 0.3, 1.4, 0.2, 2.2, 0.8, 2.6, -0.4, 0.8, 0.01, 0.008, 0.007, 0.5, ALPHA.SMOKE);
          }
          break;
        }
        case 'ice': {
          glowDecals.add(f.x, gy, f.z, R, L.body[0], L.body[1], L.body[2], 0.6 * env, DGLOW.FROST, 0, seed * 6, seed);
          this.dark.add(f.x, gy - 0.01, f.z, R * 1.05, 0.45, 0.62, 0.75, 0.8 * env, DDARK.RIME, 0, 0, seed);
          const nc = Math.min(18, Math.max(4, Math.round(R * 2.4)));
          for (let i = 0; i < nc && this.crN < 400; i++) {
            const h = fract1(seed * 13.1 + i * 0.6180339), h2 = fract1(seed * 7.7 + i * 0.7548776), h3 = fract1(seed * 3.3 + i * 0.5698403);
            const a = h * 6.283, rr = Math.sqrt(h2) * R * 0.85;
            const k = this.crN * 4;
            const sz = (0.5 + h3 * 1.1) * Math.min(1.5, 0.5 + R * 0.2) * (grow < 1 ? grow : 1) * (f.life < 0.6 ? f.life / 0.6 : 1);
            this.crA[k] = f.x + Math.cos(a) * rr; this.crA[k + 1] = f.y - 0.1; this.crA[k + 2] = f.z + Math.sin(a) * rr; this.crA[k + 3] = sz;
            this.crB[k] = (h3 - 0.5) * 0.9 + (rr / R) * 0.5; this.crB[k + 1] = a; this.crB[k + 2] = 1.0; this.crB[k + 3] = h;
            this.crN++;
          }
          st.acc += dt * R * 3 * B * env;
          while (st.acc >= 1) {
            st.acc -= 1;
            const a = Math.random() * 6.283, rr = Math.sqrt(Math.random()) * R;
            alpha.emit(f.x + Math.cos(a) * rr, gy + 0.3, f.z + Math.sin(a) * rr, 0.2, 0.25, 0.1, 2.4, R * 0.35, R * 0.7, 0, 0.5, 0.1, 0.2, 0.32, 0.09, ALPHA.MIST);
            if (Math.random() < 0.5) add.emit(f.x + Math.cos(a) * rr, gy + 0.4 + Math.random(), f.z + Math.sin(a) * rr, 0, 0.3, 0, 0.6, 0.35, 0.05, 0, 1, 0.9, 0.97, 1, 1.4, ADD.STAR);
          }
          break;
        }
        case 'venom': {
          // ground-hugging and translucent (<= ~0.35): units, bosses especially, must read through it
          const onBoss = bd < 0.99;
          const Rv = onBoss ? R * 0.55 : R;
          glowDecals.add(f.x, gy, f.z, Rv, L.body[0], L.body[1], L.body[2], 0.35 * env, DGLOW.VENOM, 0, seed * 6, seed);
          const nc = onBoss ? 0 : Math.min(5, Math.max(2, Math.round(R * 0.6)));
          for (let i = 0; i < nc; i++) {
            const h = fract1(seed * 9.1 + i * 0.6180339), h2 = fract1(seed * 5.3 + i * 0.7548776);
            const a = h * 6.283 + time * 0.15 * (h2 - 0.5), rr = Math.sqrt(h2) * R * 0.6;
            sprites.add(f.x + Math.cos(a) * rr, gy + 0.35, f.z + Math.sin(a) * rr, R * (0.5 + h2 * 0.3), L.edge[0] * 2, L.body[1], L.body[2], 0.07 * env, SPR.CLOUD, 0, 0.5, h * 10);
          }
          st.acc += dt * Rv * 3 * B * env;
          while (st.acc >= 1) {
            st.acc -= 1;
            const a = Math.random() * 6.283, rr = Math.sqrt(Math.random()) * Rv * 0.85;
            const x = f.x + Math.cos(a) * rr, z = f.z + Math.sin(a) * rr;
            alpha.emit(x, gy + 0.2, z, (Math.random() - 0.5) * 0.6, 0.15, (Math.random() - 0.5) * 0.6, 2.2, Math.min(1.4, R * 0.25), Math.min(2.6, R * 0.5), 0, 0.6, 0.09, 0.22, 0.02, 0.14, ALPHA.MIST);
            if (Math.random() < 0.6) add.emit(x, gy + 0.1, z, 0, 0.8 + Math.random(), 0, 0.7, 0.22, 0.32, 0, 1, L.core[0], L.core[1], L.core[2], 1.1, ADD.GLOW);
          }
          break;
        }
        case 'static': {
          glowDecals.add(f.x, gy, f.z, R, L.body[0], L.body[1], L.body[2], 1.2 * env, DGLOW.STATIC, 0, 0, seed);
          glowDecals.add(f.x, gy, f.z, R, L.edge[0], L.edge[1], L.edge[2], 0.5 * env, DGLOW.GLOW, 0, 0, seed);
          st.arcT -= dt;
          if (st.arcT <= 0) {
            st.arcT = (0.06 + Math.random() * 0.1) / Math.max(0.3, B);
            const a = Math.random() * 6.283, rr = Math.random() * R * 0.8;
            const a2 = a + (Math.random() - 0.5) * 2.5, rr2 = Math.random() * R * 0.9;
            this.lightning.spawn(f.x + Math.cos(a) * rr, gy + 0.2, f.z + Math.sin(a) * rr, f.x + Math.cos(a2) * rr2, gy + 0.2 + Math.random() * 1.5, f.z + Math.sin(a2) * rr2,
              L.body, L.edge, 0.35, 0.12);
          }
          break;
        }
        case 'arcane': {
          glowDecals.add(f.x, gy, f.z, R, L.body[0], L.body[1], L.body[2], 1.2 * env, DGLOW.RUNE, 0, time * 0.5, seed);
          glowDecals.add(f.x, gy, f.z, R * 0.6, L.accent[0], L.accent[1], L.accent[2], 0.8 * env, DGLOW.RUNE, 0, -time * 0.8, seed + 1);
          st.acc += dt * R * 6 * B * env;
          while (st.acc >= 1) {
            st.acc -= 1;
            const a = Math.random() * 6.283, rr = Math.sqrt(Math.random()) * R * 0.9;
            const C = Math.random() < 0.5 ? L.body : L.accent;
            add.emit(f.x + Math.cos(a) * rr, gy + 0.2, f.z + Math.sin(a) * rr, 0, 2 + Math.random() * 2, 0, 1.0, 0.3, 0.05, -1, 1, C[0], C[1], C[2], 1.5, ADD.STAR);
          }
          break;
        }
        case 'gold': {
          glowDecals.add(f.x, gy, f.z, R, L.body[0], L.body[1], L.body[2], 1.0 * env, DGLOW.SPARKLE, 0, 0, seed);
          st.acc += dt * R * 3 * B * env;
          while (st.acc >= 1) {
            st.acc -= 1;
            const a = Math.random() * 6.283, rr = Math.sqrt(Math.random()) * R * 0.8;
            if (Math.random() < 0.4) alpha.emit(f.x + Math.cos(a) * rr, gy + 0.3, f.z + Math.sin(a) * rr, (Math.random() - 0.5) * 2, 5 + Math.random() * 3, (Math.random() - 0.5) * 2, 1.4, 0.35, 0.35, 16, 0.3, 1.0, 0.5, 0.06, 1, ALPHA.COIN, 0, f.y + 0.1);
            add.emit(f.x + Math.cos(a) * rr, gy + 0.5 + Math.random(), f.z + Math.sin(a) * rr, 0, 0.6, 0, 0.6, 0.5, 0.05, 0, 1, L.accent[0], L.accent[1], L.accent[2], 1.6, ADD.STAR);
          }
          break;
        }
      }
    }
    for (let i = nh; i < MAX_HOLES; i++) this.holeB[i].x = 0;
    this.coreGeo.instanceCount = nh;
    this.shadowGeo.instanceCount = nh;
    this.discGeo.instanceCount = nh * 2;
    this.streakGeo.instanceCount = nh * Math.round(STREAKS);
    this.rockGeo.instanceCount = nh * ROCKS;
    this.crystalGeo.instanceCount = this.crN;
    if (this.crN) for (const a of this.crAttrs) { a.clearUpdateRanges(); a.addUpdateRange(0, this.crN * 4); a.needsUpdate = true; }
  }

  dispose() {
    this.group.traverse((o) => { if ((o as THREE.Mesh).isMesh) { (o as THREE.Mesh).geometry.dispose(); ((o as THREE.Mesh).material as THREE.Material).dispose(); } });
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function el(arr: any, i: any): ReturnType<typeof vec4> { return arr.element(i); }

function fract1(x: number) { return x - Math.floor(x); }
