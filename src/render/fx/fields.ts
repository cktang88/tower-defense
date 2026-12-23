// Persistent area fields. The singularity is the showpiece: an opaque black event-horizon sphere with a
// fresnel photon rim, a Keplerian-sheared accretion disc, a camera-facing gravitational-lensing halo, hundreds
// of in-spiralling plasma streaks and tumbling rock debris (all instanced, all orbit maths in the vertex
// shader), a floor vortex and a void stain. Look adapted from VFXPlayground2Gen2ThreeJS "Event Horizon"
// (HorizonMaterials.js: photon ring, accretion disc shear/bands, infall streaks; MIT, (c) 2026
// mohamedachrefelouafi), rewritten in TSL for instancing.
// Other fields (burn, ice, venom, static, arcane, gold) are composed from the shared pools.
import { flatAt, land } from './land';
import { floorAt } from '../../sim/map';
import { hypot } from './hypot';
import * as THREE from 'three/webgpu';
import {
  Fn, attribute, uniform, uniformArray, instanceIndex, hash, vec3, vec4, float, uv, exp, max, mix, smoothstep,
  cameraPosition, normalize, cross, dot, abs, pow, sin, cos, length, positionLocal, positionGeometry, positionWorld, atan, fract, clamp, varying, renderGroup, refract, reflect, floor } from 'three/tsl';
import { crowd } from '../horde/crowd';
import { crowdSun } from '../horde/crowdlight';
import { fnoise, noise } from './noise';
import { seen, tall } from './view';
import { flipOn } from './flame';
import { ss, rim, hem } from './tslutil';
import type { Field } from '../../sim/types';
import { LOOK } from './palette';
import type { FxPools } from './projectiles';
import { ADD, ALPHA } from './particles';
import { SPR } from './sprites';
import { DGLOW } from './decals';
import { GROUND, PatchRenderer, foothold, owns, sites, type Patch, type Site } from './patches';
import type { LightningSystem } from './lightning';
import { Air, groundAir } from './air';
import { BOIL, BoilPool } from './boil';
import type { FlipPool } from './flip';
import { InstPool } from '../horde/pool';
import { SFX, statusFxMaterial } from '../horde/statusfx';
import { CALM, FEW, MANY, might, mightOf, wildly } from './might';

const MAX_HOLES = 16;
const STREAKS = 140; // per hole
const ROCKS = 22; // per hole

interface FieldState { seed: number; lastLife: number; acc: number; arcT: number; seen: number; patch: Patch | null; env: number; show: number; pile: number }
const KIND: Record<Field['kind'], number> = { burn: GROUND.BURN, ice: GROUND.ICE, static: GROUND.STATIC, singularity: GROUND.GRAVITY, venom: GROUND.VENOM, arcane: GROUND.ARCANE, gold: GROUND.GOLD };
/** flames and crystals on the whole battlefield, however much of it burns or freezes */
export const MAX_FLAMES = 48, MAX_CRYSTALS = 120, MAX_BUBBLES = 180, MAX_STUFF = 900;
/** sour vapour thrown up from poisoned ground, and its drops */
const BILE = [0.1, 0.14, 0.04], SLIME = [0.3, 0.55, 0.02];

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
  private spikes: { x: number; y: number; z: number; s: number; lean: number; yaw: number; born: number; life: number; k: number; girth?: number }[] = [];
  private state = new WeakMap<Field, FieldState>();
  private frameNo = 0;
  budget = 1;
  /** how much was put into the tower that made a field, 0 (bare) .. 1; set by FxRenderer */
  power: ((towerId: number) => number) | null = null;
  /** a full board: every field gets the small set */
  private many = false; private live = 0; private places = 0;
  /** boss clearance: returns 1 (no boss) .. ~0.35 (field overlaps a boss footprint); set by FxRenderer */
  bossDim: ((x: number, z: number, r: number) => number) | null = null;

  readonly patches = new PatchRenderer();
  /** the domes of weather over all of it, and the bubbles of poisoned ground */
  readonly air = new Air();
  readonly boil = new BoilPool(this.uTime, 'fx-boil', MAX_BUBBLES);
  /** walls of fire, arcs, floating stones, curtains of light: the sprites the monsters wear, on the ground */
  readonly stuff = new InstPool(new THREE.PlaneGeometry(1, 1), ['iPos', 'iSz', 'iDir'], statusFxMaterial(this.uTime), 128);
  flip: FlipPool | null = null;
  private spots: Site[] = [];
  private shown: Field[] = [];

  constructor(private pools: FxPools, private lightning: LightningSystem) {
    this.stuff.mesh.name = 'fx-stuff'; this.stuff.mesh.renderOrder = 12.5; this.stuff.mesh.visible = false;
    this.group.add(this.patches.mesh, this.boil.pool.mesh, this.air.pool.mesh, this.stuff.mesh);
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
        const a = clamp(dens.mul(mix(float(1.1), float(0.6), layer)).add(innerFade.mul(outer).mul(0.08)), 0, 0.6).mul(B.z).mul(slant).mul(hem(rN));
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
      // six-sided, a little thicker at the shoulder, with a tip that sits off the middle: 24 triangles
      const at = (k: number, r: number, y: number): number[] => { const w = (k % 6) * 1.0472, q = r * (1 + 0.16 * Math.sin(w * 2.3 + 1)); return [Math.cos(w) * q, y, Math.sin(w) * q]; };
      const pts: number[] = [], tip = [0.05, 1, 0.03];
      for (let k = 0; k < 6; k++) {
        const y0 = 0.66 + 0.09 * Math.sin(k * 2.1), y1 = 0.66 + 0.09 * Math.sin(((k + 1) % 6) * 2.1), a0 = at(k, 0.15, -0.1), a1 = at(k + 1, 0.15, -0.1), b0 = at(k, 0.19, y0), b1 = at(k + 1, 0.19, y1);
        pts.push(...a0, ...b0, ...a1, ...a1, ...b0, ...b1, ...b0, ...tip, ...b1);
      }
      const cni = new THREE.BufferGeometry(); cni.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); cni.computeVertexNormals();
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
      const wide = cB.z, y1 = lp.y.mul(cos(lean)).sub(lp.x.mul(wide).mul(sin(lean))), x1 = lp.y.mul(sin(lean)).add(lp.x.mul(wide).mul(cos(lean))); // cB.z: girth
      const x2 = x1.mul(cos(yaw)).sub(lp.z.mul(wide).mul(sin(yaw))), z2 = x1.mul(sin(yaw)).add(lp.z.mul(wide).mul(cos(yaw)));
      mat.positionNode = cA.xyz.add(vec3(x2, y1, z2).mul(cA.w));
      // the facet turns with its crystal
      const nl = attribute('normal', 'vec3'), ny = nl.y.mul(cos(lean)).sub(nl.x.mul(sin(lean))), nx = nl.y.mul(sin(lean)).add(nl.x.mul(cos(lean)));
      const facet = varying(vec3(nx.mul(cos(yaw)).sub(nl.z.mul(sin(yaw))), ny, nx.mul(sin(yaw)).add(nl.z.mul(cos(yaw)))));
      const fr = LOOK.frost, seedV = varying(cB.w);
      mat.fragmentNode = Fn(() => {
        const n = normalize(facet).toVar(), v = normalize(cameraPosition.sub(positionWorld)).toVar(), g = positionGeometry;
        const fres = pow(float(1).sub(clamp(dot(n, v), 0, 1)), 3), sun = crowdSun.dir as any; // eslint-disable-line @typescript-eslint/no-explicit-any
        // The way light takes through it: bent at the facet, then caught by the planes inside. Where it lands jumps from facet to
        // facet and slides as the camera turns, which is what tells ice from blue paper
        const d = refract(v.negate(), n, 0.76), q = g.add(d.mul(0.35)).add(seedV.mul(3)).toVar();
        const p1 = abs(fract(dot(q, vec3(2.1, 1.3, 1.7))).sub(0.5)).mul(2), p2 = abs(fract(dot(q, vec3(-1.6, 2.4, 1.1))).sub(0.5)).mul(2);
        const inside = p1.mul(0.55).add(p2.mul(0.45)), day = clamp(dot(n, sun), 0, 1), through = pow(clamp(dot(d, sun), 0, 1), 2);
        const deep = vec3(0.05, 0.22, 0.4), clear = vec3(...fr.body).mul(0.62);
        const c = mix(deep, clear, clamp(inside.mul(inside).mul(0.75).add(day.mul(0.4)).add(through.mul(0.5)), 0, 1)).toVar();
        c.addAssign(vec3(0.75, 0.92, 1).mul(fres.mul(0.55).add(pow(clamp(dot(reflect(v.negate(), n), sun), 0, 1), 24).mul(1.1)))); // sky on its edges, a glint of the sun
        // one side in the light, one in the shade, and no two facets alike: a spear all of one blue looks cut from paper
        const around = atan(g.z, g.x).div(1.0472).add(6.001), lot = fract(sin(floor(around).mul(37.7).add(floor(g.y.add(0.34)).mul(17.3)).add(floor(seedV.mul(91)))).mul(437.5));
        c.mulAssign(day.mul(1.05).add(clamp(n.y, 0, 1).mul(0.25)).add(0.12).mul(lot.mul(0.9).add(0.5)));
        c.assign(mix(c, vec3(0.012, 0.055, 0.1).add(vec3(0.2, 0.5, 0.62).mul(pow(p2, 5).mul(0.5))), ss(0.62, 0.1, g.y).mul(0.72))); // clear at the root: one sees into its dark
        c.assign(mix(c, vec3(0.95, 1.05, 1.12).mul(lot.mul(0.35).add(0.75)), ss(0.6, 0.95, g.y.add(p1.mul(0.12))))); // white at the tip
        c.addAssign(vec3(0.7, 0.95, 1.1).mul(ss(0.84, 0.97, abs(fract(around).sub(0.5)).mul(2))).mul(ss(0.05, 0.4, g.y)).mul(0.75)); // light runs along its edges
        const rime = ss(0.13, 0.0, g.y.add(p2.mul(0.08))); // white where it broke through the ground
        return vec4(mix(c, vec3(0.55, 0.68, 0.78).mul(day.mul(0.7).add(0.45)), rime.mul(0.7)), 1);
      })();
      const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = 7;
      this.group.add(m);
    }
  }

  /** crystals that burst out of the ground, lean away from the middle and break after a moment */
  erupt(x: number, y: number, z: number, R: number, n: number, now: number, ground?: ((x: number, z: number) => number) | null, upright = 0): void {
    for (let i = 0; i < n && this.spikes.length < 140; i++) {
      const u = Math.sqrt((i + 0.4) / n), a = i * 2.39996 + Math.random() * 0.5, r = R * u * 0.8 * (1 - 0.6 * upright), px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, h = ground ? ground(px, pz) : y;
      this.spikes.push({ x: px, y: Math.abs(h - y) < 2.5 ? h : y, z: pz, s: Math.min(1.15, R * (0.42 - 0.22 * u)) * (0.75 + Math.random() * 0.5), lean: (0.12 + u * 0.75) * (1 - upright), yaw: a, born: now + u * 0.09, life: 0.75 + Math.random() * 0.45, k: Math.random() });
    }
  }
  /** one long crystal; girth 1 is the shape of the others, less is thinner. born: a moment of the effects' clock, life: seconds */
  spear(x: number, y: number, z: number, length: number, girth: number, lean: number, yaw: number, born: number, life: number): void {
    if (this.spikes.length < 200) this.spikes.push({ x, y, z, s: length, lean, yaw, born, life, k: Math.random(), girth });
  }
  private drawSpikes(now: number): void {
    let w = 0;
    for (const c of this.spikes) {
      const t = now - c.born, left = c.life - t;
      if (left <= 0) { // it breaks: splinters where it stood
        const long = c.girth !== undefined, rnd = Math.random; // a long one bursts along its whole length, and glitters
        if (long || rnd() < 0.6 * this.budget) for (let i = 0, n = long ? Math.round(3 + 5 * this.budget) : 2; i < n; i++) {
          const h = c.s * (long ? 0.15 + 0.75 * rnd() : 0.4), q = Math.sin(c.lean) * h, px = c.x + Math.cos(c.yaw) * q, pz = c.z + Math.sin(c.yaw) * q, py = c.y + Math.cos(c.lean) * h, d = c.s * (long ? 0.05 + rnd() * 0.07 : 0.16), w = 0.4 + rnd() * 0.5;
          this.pools.alpha.emit(px, py, pz, (rnd() - 0.5) * 6, 1 + rnd() * 4, (rnd() - 0.5) * 6, 0.6 + rnd() * 0.3, d, d * 0.7, 20, 0.6, 0.12 + 0.45 * w, 0.36 + 0.42 * w, 0.58 + 0.34 * w, 1, ALPHA.CHUNK, long ? 0.09 : 0, c.y);
          if (long && i % 3 === 0) this.pools.add.emit(px, py, pz, (rnd() - 0.5) * 3, 1 + rnd() * 2, (rnd() - 0.5) * 3, 0.3 + rnd() * 0.25, 0.7, 0.1, 6, 1, 0.6, 0.9, 1, 1.2, ADD.STAR);
        }
        continue;
      }
      this.spikes[w++] = c;
      if (t <= 0 || this.crN >= 400) continue;
      const u = Math.min(1, t / 0.13), up = (1 - (1 - u) ** 3) * (1 + 0.14 * Math.sin(u * Math.PI)), k = this.crN++ * 4, s = c.s * up * Math.min(1, 0.55 + left * 5);
      this.crA[k] = c.x; this.crA[k + 1] = c.y - 0.06 - (left < 0.1 ? (0.1 - left) * 3 * c.s : 0); this.crA[k + 2] = c.z; this.crA[k + 3] = s;
      this.crB[k] = c.lean; this.crB[k + 1] = c.yaw; this.crB[k + 2] = c.girth ?? 1; this.crB[k + 3] = c.k;
    }
    this.spikes.length = w;
  }

  /** the pool breaks open: slime flies, sour vapour rolls up */
  private gush(x: number, y: number, z: number, R: number, k: number, might = mightOf(0)): void {
    const n = Math.round((4 + 14 * k) * might * Math.max(0.4, this.budget)), rnd = Math.random;
    for (let i = 0; i < n; i++) {
      const a = rnd() * 6.283, q = R * 0.7 * Math.sqrt(rnd()), v = 0.6 + rnd() * R * 0.8;
      this.pools.alpha.emit(x + Math.cos(a) * q, y + 0.2, z + Math.sin(a) * q, Math.cos(a) * v, 4.5 + rnd() * (3 + 2 * might), Math.sin(a) * v, 0.9 + rnd() * 0.4, 0.14 + rnd() * 0.2, 0.08, 13, 0.25, SLIME[0], SLIME[1], SLIME[2], 0.95, ALPHA.DROP, 0.035, y);
    }
    if (this.flip?.ready) this.flip.add('puff', x, y - 0.2, z, R * (0.55 + 0.25 * k) * (0.5 + 0.5 * might), BILE, 0.75, SLIME, 0, 0.75 + rnd() * 0.25, 0, (rnd() - 0.5) * 0.6);
  }

  private put(kind: number, x: number, y: number, z: number, seed: number, w: number, h: number, k: number, dx = 0, dy = 0, dz = 0, prm = 0): void {
    if (kind !== SFX.DEBRIS && land.map && flatAt(x, z) < 0.35 && Math.abs(y - floorAt(land.map, x, z, y)) < 4) return; // nothing stands on a bank
    const p = this.stuff, n = p.count; if (n >= MAX_STUFF || !p.ensure(n)) return; p.count++;
    const D = p.data, o = n * 12;
    D[o] = x; D[o + 1] = y; D[o + 2] = z; D[o + 3] = seed; D[o + 4] = w; D[o + 5] = h; D[o + 6] = kind; D[o + 7] = k; D[o + 8] = dx; D[o + 9] = dy; D[o + 10] = dz; D[o + 11] = prm;
  }
  /** a bolt that leaps from the ground over the dome and back: five jagged pieces. It stands a quarter of a second and jumps elsewhere */
  private leap(x: number, y: number, z: number, R: number, seed: number, time: number, k: number, might: number, cage = false): void {
    const run = time * (2.6 + seed * 1.6) * (CALM ? 0.35 : 1) + seed * 40, id = Math.floor(run), f = run - id, h = (n: number): number => fract1(Math.sin(id * 12.9898 + seed * 311.7 + n * 78.233) * 43758.5453);
    const a = h(1) * 6.283, b = a + (cage ? 2.5 + h(2) * 1.3 : 1.6 + h(2) * 3), r0 = R * (cage ? 0.92 : 0.35 + 0.6 * h(3)), r1 = R * (cage ? 0.92 : 0.35 + 0.6 * h(4)), top = cage ? 2 + 0.7 * h(5) : Math.min(3.4, 1.1 + R * 0.55) * (0.55 + 0.6 * h(5)), on = Math.min(1, f * 12, (1 - f) * 3) * k;
    let px = x + Math.cos(a) * r0, pz = z + Math.sin(a) * r0, py = y; const qx = x + Math.cos(b) * r1, qz = z + Math.sin(b) * r1;
    for (let s = 1; s <= 5; s++) {
      const u = s / 5, j = s < 5 ? 0.5 : 0, nx = x + Math.cos(a) * r0 * (1 - u) + (qx - x) * u + (h(10 + s) - 0.5) * j, nz = z + Math.sin(a) * r0 * (1 - u) + (qz - z) * u + (h(20 + s) - 0.5) * j, ny = y + top * Math.sin(u * Math.PI) ** 0.7 + (h(30 + s) - 0.5) * j;
      this.put(SFX.ARC, px, py, pz, fract1(seed + s * 0.37), 0.85 * (0.5 + 0.5 * might), 0, on, nx, ny, nz); px = nx; py = ny; pz = nz;
    }
    for (let s = 0; s < 3; s++) this.put(SFX.SPARK, qx, y + 0.1, qz, fract1(seed * 3 + s * 0.31), 0.4, 1.2, on, Math.sin(s * 2 + a), 0.8, Math.cos(s * 2 + a));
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
    const B = this.budget, P = this.patches;
    P.begin(time, dt); this.air.begin(time); this.boil.begin(); this.stuff.count = 0;
    this.shown.length = 0; this.live = 0;
    for (const f of fields) if (f.active) this.live++;
    if (this.places) this.live = Math.min(this.live, this.places); // ten of a kind on one place are one
    this.many = this.live > (this.many ? FEW : MANY);
    for (const f of fields) {
      if (!f.active) continue;
      let st = this.state.get(f);
      if (!st || f.life > st.lastLife + 0.05) {
        st = { seed: Math.random(), lastLife: f.life, acc: 0, arcT: 0, seen: this.frameNo, patch: null, env: 0, show: -1, pile: 0 };
        this.state.set(f, st);
        if (this.many) { /* the blow that made it is sign enough */ } else if (f.kind === 'venom') this.gush(f.x, f.y, f.z, f.radius, 1);
        else if (f.kind === 'burn' && this.flip?.ready) this.flip.add('fire', f.x, f.y - 0.2, f.z, f.radius * 0.95 * (0.45 + 0.55 * might), LOOK.fire.smoke, 0.6, LOOK.fire.body, 1, 1, 0, 0);
        else if (f.kind === 'ice') this.erupt(f.x, f.y, f.z, f.radius * 0.8, Math.round(8 * might), time, P.ground);
      }
      st.lastLife = f.life; st.seen = this.frameNo;
      const R = f.radius, grow = Math.min(1, (f.maxLife - f.life) / 0.35), hole = f.kind === 'singularity';
      const bd = this.bossDim ? this.bossDim(f.x, f.z, hole ? Math.max(0.5, R * 0.2) * 2 : R) : 1;
      st.env = Math.min(1, f.life / 0.5) * bd;
      // it spreads from the middle; a hole hangs in the air, its patch lies on the ground
      const y = hole && P.ground ? P.ground(f.x, f.z) : f.y;
      st.patch = P.add(KIND[f.kind], f.x, y + 0.05, f.z, R * (1 - (1 - grow) ** 3), st.env, st.patch);
      st.env *= grow;
      // it swells up as it breaks out, then settles
      this.air.disc(KIND[f.kind], f.x, y, f.z, st.patch.r, Math.min(1, f.life / 0.7), 1 + 0.95 * Math.max(0, 1 - (f.maxLife - f.life) / 0.7) + 0.5 * st.pile);
      if (hole || f.kind === 'arcane') { // black holes and rune circles: of several on one place, one is shown
        const twin = this.shown.some((o) => o.kind === f.kind && o.radius >= R * 0.8 && hypot(o.x - f.x, o.z - f.z) < R * 0.6);
        if (!twin) this.shown.push(f);
        st.show = st.show < 0 ? (twin ? 0 : 1) : Math.max(0, Math.min(1, st.show + (twin ? -4 : 4) * dt));
      }
    }
    const kept = P.merge(); this.places = 0; for (const p of kept) if (p.hurts && !p.under) this.places++;
    for (const f of fields) { // more of a kind on one place, a well-fed tower, another kind mixed in: all of it makes the ground wilder
      const st = f.active ? this.state.get(f) : undefined; if (!st?.patch) continue;
      const mixed = fields.some((o) => o.active && o.kind !== f.kind && (o.x - f.x) ** 2 + (o.z - f.z) ** 2 < (0.5 * (o.radius + f.radius)) ** 2);
      const goal = Math.min(1, (st.patch.pile ?? 0) + (this.power?.(f.towerId) ?? 0) + (mixed ? 0.3 : 0)); st.pile += (goal - st.pile) * Math.min(1, dt * 6); st.patch.pile = st.pile;
    }
    groundAir.add?.(this.air); this.air.sheets = B < 0.5 ? 2 : 3; this.air.thrifty = this.many ? Math.max(0.05, Math.min(1, (this.live - FEW) / 40)) : 0; this.air.end();

    // flames and crystals stand on fixed spots, mostly along the edge
    const F = LOOK.fire.body, stand = (q: Site) => { const h = P.ground?.(q.x, q.z); if (h !== undefined && Math.abs(h - q.y) < 2.5) q.y = h; };
    const real = flipOn.value > 0.5; // recorded fire moves by itself and has a shape worth its size
    for (const q of sites(kept, GROUND.BURN, 1.5, 0.7, real ? 0.15 : 0.05, Math.round((this.many ? 14 : MAX_FLAMES) * Math.max(0.4, B)), this.spots)) {
      stand(q); const wild = wildly(mightOf(q.pile));
      if (!real && fract1(q.h * 71.3) < crowd.thin(q.x, q.z) * 0.8) continue;
      const h2 = fract1(q.h * 37.7), hgt = (real ? (1.9 + h2 * 1.5) * (q.d > 1.3 ? 1.25 : 1) : (1.0 + h2 * 0.8) * (0.8 + 0.2 * Math.sin(time * (7 + q.h * 6) + h2 * 20))) * q.env;
      if (real && q.h < 0.55) this.put(SFX.SHEET, q.x, q.y - 0.2, q.z, h2 * 5 + q.h, (2.7 + 1.5 * h2) * wild * (this.many ? 0.8 : 1) * Math.min(1, 0.45 + q.d * 0.5), hgt * 0.95 * wild, q.env);
      else if (real) this.put(SFX.TONGUE, q.x, q.y - 0.12, q.z, q.h * 9, hgt * 0.8 * wild, hgt * 1.5 * wild, q.env);
      else sprites.add(q.x, q.y - 0.12, q.z, hgt, F[0], F[1], F[2], q.env, SPR.FLAME, 0, 1.5, q.h * 9);
    }
    for (const q of sites(kept, GROUND.ICE, 1.5, 0.62, 0.26, this.many ? 60 : MAX_CRYSTALS - 30, this.spots)) {
      if (q.d > 1.3 && fract1(q.h * 53.1) < 0.85 * crowd.thin(q.x, q.z)) continue; // among foes only a few: they are to stand out
      stand(q);
      const wild = wildly(mightOf(q.pile)), h2 = fract1(q.h * 37.7), k = this.crN * 4;
      this.crA[k] = q.x; this.crA[k + 1] = q.y - 0.15; this.crA[k + 2] = q.z; this.crA[k + 3] = (0.5 + h2 * h2 * 0.5) * Math.min(1.2, wild) * (q.d < 1.3 ? 1.15 : 0.8) * q.env; // to the hips of a goblin
      this.crB[k] = (h2 - 0.5) * 0.9; this.crB[k + 1] = q.h * 6.283; this.crB[k + 2] = 0.6 + 0.35 * fract1(q.h * 91.3); this.crB[k + 3] = q.h;
      this.crN++;
    }

    for (const q of sites(kept, GROUND.VENOM, 0.95, 0.95, 0.62, Math.round(MAX_BUBBLES * 0.7 * Math.max(0.35, B)), this.spots)) {
      stand(q);
      const m = mightOf(q.pile), h2 = fract1(q.h * 37.7), h3 = fract1(q.h * 91.3), huge = h3 > 0.8 && q.d < 1.1, // the big ones along the shore: the middle is where the foes must show
        r = (0.26 + 0.3 * h2) * Math.min(1, 0.45 + q.d * 0.4) * Math.sqrt(q.env) * (huge ? 2.1 : 1) * (q.d < 1.1 ? wildly(m) : 0.7);
      if (tall(q.x, q.y, q.z, r * 2) < 22) this.put(SFX.BUBBLE, q.x, q.y + r * 0.35, q.z, q.h, r, huge ? 0.36 : 0.5 + h2 * 0.45, q.env, 0, r * 0.3, 0); // a small one is a round picture
      else this.boil.add(BOIL.GROUND, q.x, q.y - 0.06, q.z, r, q.h, huge ? 0.36 : 0.5 + h2 * 0.45, q.env);
      if (h3 < 0.3 * m) this.put(SFX.BUBBLE, q.x + h2 - 0.5, q.y + 0.4, q.z + h3 - 0.5, h2, 0.09 + 0.12 * h2, 0.3 + h2 * 0.2, q.env, 0, 2.6 + 1.6 * h3, 0);
    }
    this.boil.end();

    // ---- static: stones float up out of the crackling ground, and small arcs jump up between them
    for (const q of sites(kept, GROUND.STATIC, 1.35, 0.7, 0.5, Math.round(70 * Math.max(0.4, B)), this.spots)) {
      stand(q); const wild = wildly(mightOf(q.pile)), h2 = fract1(q.h * 37.7), h3 = fract1(q.h * 91.3), up = 0.5 + 1.5 * h3;
      if (fract1(q.h * 53.1) < 0.7 * crowd.packed(q.x, q.z)) continue; // the stones stay out of a thick pack
      this.put(SFX.DEBRIS, q.x, q.y + up * q.env, q.z, h2, 0.22 + 0.3 * h2, 1, q.env, 0.25, 0.35, 0, h2 < 0.5 ? 1.4 : -1.1);
      if (h3 > 0.45) { const run = time * (CALM ? 1 : 5) + q.h * 30, id = Math.floor(run), b = fract1(id * 0.618 + q.h * 7) * 6.283, l = 0.5 + h2; this.put(SFX.ARC, q.x + Math.cos(b) * l, q.y, q.z + Math.sin(b) * l, fract1(id * 0.37 + h2), 0.6 * wild, 0, 0.8 * q.env, q.x, q.y + up, q.z); }
    }

    for (let fi = 0; fi < fields.length; fi++) {
      const f = fields[fi];
      if (!f.active) continue;
      const st = this.state.get(f)!, own = st.patch!, L = LOOK[f.element], R = f.radius, env = st.env, seed = st.seed, gy = own.y, m = mightOf(own.pile ?? 0), wild = wildly(m);
      /** things that rise from the ground do so where this patch is the one that draws it, so overlaps do not add up */
      const rise = (perSecond: number, reach: number, make: (x: number, z: number) => void) => {
        st.acc += dt * perSecond * B * env;
        while (st.acc >= 1) {
          st.acc -= 1;
          const a = Math.random() * 6.283, rr = Math.sqrt(Math.random()) * R * reach, x = f.x + Math.cos(a) * rr, z = f.z + Math.sin(a) * rr;
          if (owns(own, x, z) && foothold(own, x, z)) make(x, z);
        }
      };
      // where two kinds of ground meet, something happens between them
      if (f.kind === 'burn' && this.flip?.ready && Math.random() < dt * (this.many ? 0.4 : 2.2) * B) for (const o of fields) {
        const d = o.active && (o.kind === 'venom' || o.kind === 'ice') ? hypot(o.x - f.x, o.z - f.z) : 1e9; if (d > (R + o.radius) * 0.85) continue;
        const u = R / (R + o.radius) + (Math.random() - 0.5) * 0.3, x = f.x + (o.x - f.x) * u, z = f.z + (o.z - f.z) * u, s = Math.min(R, o.radius);
        if (o.kind === 'venom') { this.flip.add('fire', x, gy - 0.2, z, s * 0.9 * wild, BILE, 0.5, [0.5, 1, 0.08], 1, 1.1, 0, (Math.random() - 0.5) * 0.4); this.gush(x, gy, z, s * 0.6, 0.3); } // the vapour catches fire, green
        else this.flip.add('puff', x, gy - 0.1, z, s * (0.95 - 0.35 * crowd.thin(x, z)) * 0.6 * wild, [0.17, 0.21, 0.25], 0.34 - 0.16 * crowd.thin(x, z), [0.1, 0.12, 0.14], 0, 1.4, 0, (Math.random() - 0.5) * 0.5); // steam shoots up
        break;
      }
      switch (f.kind) {
        case 'singularity': {
          if (nh >= MAX_HOLES || st.show <= 0.01 || !seen(f.x, f.y + 2, f.z, R * 1.2)) break;
          // horizon radius: a fraction of the pull radius
          const grow = Math.min(1, (f.maxLife - f.life) / 0.35), hr = Math.max(0.5, R * 0.2), sh = st.show;
          const ease = (1 - Math.pow(1 - grow, 3)) * sh, collapse = f.life < 0.25 ? f.life / 0.25 : 1;
          const cy = f.y + Math.max(1.6, hr * 2.2), onBoss = !!this.bossDim && this.bossDim(f.x, f.z, hr * 2) < 0.99;
          this.holes[nh].set(f.x, cy, f.z, hr);
          this.holeB[nh].set(ease * (0.4 + 0.6 * collapse), seed, env * sh, onBoss ? -(cy - f.y - 0.2) : 0);
          sprites.add(f.x, cy, f.z, hr * 4.2 * ease, L.edge[0], L.edge[1], L.edge[2], 1.0 * env * sh, SPR.LENS, 0, 1, seed);
          // dust sucked off the ground toward the centre
          st.acc += dt * 30 * B * env * sh;
          while (st.acc >= 1) {
            st.acc -= 1;
            const a = Math.random() * 6.283, rr = R * (0.6 + Math.random() * 0.5);
            const x = f.x + Math.cos(a) * rr, z = f.z + Math.sin(a) * rr;
            const life = 0.9 + Math.random() * 0.5;
            // aim: velocity so that drag carries it to the centre (k = 1.5)
            const k = 1.5, d = rr * 0.9 * k / (1 - Math.exp(-k * life));
            alpha.emit(x, gy + 0.2, z, (f.x - x) / rr * d + Math.sin(a) * 3, 2 + Math.random() * 2, (f.z - z) / rr * d - Math.cos(a) * 3, life,
              0.6 + R * 0.08, 0.2, -1.5, k, 0.02, 0.012, 0.03, 0.3, ALPHA.SMOKE, 0, f.y);
            add.emit(x, gy + 0.5, z, (f.x - x) / rr * d, 4 + Math.random() * 3, (f.z - z) / rr * d, life * 0.8, 0.14, 0.05, -2, k, L.edge[0], L.edge[1], L.edge[2], 1.6, ADD.STREAK, 0.05);
          }
          // stones and clods torn loose circle inwards, each on its own height
          for (let i = 0, n = Math.round((8 + R * 2.4) * Math.max(0.4, B) * wild * (1 - 0.7 * crowd.packedNear(f.x, f.z))); i < n; i++) {
            const h = fract1(seed * 7 + i * 0.618), h2 = fract1(h * 37.7), ph = fract1(time * (0.1 + 0.1 * h2) + h), k = Math.min(1, ph * 6, (1 - ph) * 6) * env * sh;
            this.put(SFX.DEBRIS, f.x, gy + 0.3 + (cy - gy) * ph * ph + h2 * 1.4 * (1 - ph), f.z, h, 0.3 + 0.45 * h2, 0, k, R * (1 - 0.8 * ph), 0.2, 0, 0.7 + h2 * 0.9);
          }
          if (f.life < dt * 1.5 && sh > 0.5) flash(f.x, cy, f.z, hr * 10, L.edge, 3, 0.35);
          nh++;
          break;
        }
        case 'burn':
          rise(R * 3.2 * wild, 0.9, (x, z) => {
            add.emit(x, gy + 0.3, z, (Math.random() - 0.5) * 1.5, 2 + Math.random() * 2.5, (Math.random() - 0.5) * 1.5, 0.9 + Math.random() * 0.8, 0.12, 0.04, -1, 1.2, L.accent[0], L.accent[1], L.accent[2], 0.9, ADD.EMBER);
          });
          break;
        case 'ice':
          if (!own.under) {
            // a few larger ones, leaning out: no higher than the hips of the small ones that walk there. And a cold swirl that climbs round them
            for (let i = 0, n = Math.min(MAX_CRYSTALS - this.crN, this.many ? 3 : 5); i < n; i++) {
              const h = fract1(seed + i * 0.618), h2 = fract1(h * 57.3), a = seed * 6.283 + i * 2.4, q = R * (0.3 + 0.5 * h), o = this.crN++ * 4;
              this.crA[o] = f.x + Math.cos(a) * q; this.crA[o + 1] = gy - 0.15; this.crA[o + 2] = f.z + Math.sin(a) * q; this.crA[o + 3] = (0.8 + 0.35 * h2) * Math.min(1.2, wild) * env;
              this.crB[o] = 0.1 + 0.3 * h; this.crB[o + 1] = a; this.crB[o + 2] = 0.65 + 0.2 * h2; this.crB[o + 3] = h;
            }
            for (let i = 0, n = this.many ? 0 : 5; i < n; i++) { const u = fract1(time * (CALM ? 0.05 : 0.16) + i / n + seed), a = time * 1.3 + i * 1.26 + seed * 6, q = R * (0.85 - 0.5 * u); this.put(SFX.VAPOUR, f.x + Math.cos(a) * q, gy + 0.2 + 1.9 * u, f.z + Math.sin(a) * q, fract1(seed + i * 0.37), R * 0.42, 0.5, 0.75 * env * Math.min(1, u * 5, (1 - u) * 3), -Math.sin(a) * 1.8, 0, Math.cos(a) * 1.8, 1); }
          }
          rise(R * 5, 1, (x, z) => { // it snows on it, glittering
            add.emit(x, gy + 2.2 + Math.random() * 1.4, z, 0.5 * (Math.random() - 0.3), -0.7, 0.4 * (Math.random() - 0.5), 2 + Math.random(), 0.16 + Math.random() * 0.14, 0.1, 0.4, 0.4, 0.85, 0.95, 1, 0.9, Math.random() < 0.4 ? ADD.STAR : ADD.EMBER);
          });
          break;
        case 'venom':
          // acid light stands over it in shafts that wander
          for (let i = 0, n = this.many ? 0 : Math.round(3 + R * 0.6); i < n && !own.under; i++) { const h = fract1(seed + i * 0.618), a = i * 2.4 + seed * 6 + Math.sin(time * 0.5 + i) * 0.5, r = R * (0.25 + 0.6 * h); this.put(SFX.BEAM, f.x + Math.cos(a) * r, gy, f.z + Math.sin(a) * r, h, R * 0.75, (2 + 1.8 * h) * wild, 0.55 * env, 0.3, 0.72, 0.015); }
          if (!own.under) for (let i = 0, n = this.many ? 1 : 6; i < n; i++) { // bubbles rise out of it and burst, and what was in them hangs in the air
            const h = fract1(seed + i * 0.618), a = i * 2.4 + seed * 6, r = R * (0.2 + 0.6 * h);
            this.put(SFX.BUBBLE, f.x + Math.cos(a) * r, gy + 0.3, f.z + Math.sin(a) * r, h, (0.24 + 0.2 * fract1(h * 37.7)) * wild, 0.35 + 0.2 * h, env, 0, 2.4 + h, 0);
            if (i % 2 === 0 && !this.many) this.put(SFX.VAPOUR, f.x + Math.cos(a) * r, gy + 0.9, f.z + Math.sin(a) * r, h, R * 0.42 * wild, 1.7, 0.7 * env, Math.cos(a) * 0.6, 0, Math.sin(a) * 0.6);
          }
          rise(R * (this.many || own.under ? 0.12 : 0.5) * m, 0.75, (x, z) => this.gush(x, gy, z, 0.8 + Math.random() * 0.5, 0.35, m)); // now and then the pool throws up a gout
          break;
        case 'static': // bolts leap over it from edge to edge
          if (own.under) break;
          for (let i = 0, n = this.many ? 0 : Math.max(2, Math.round((1.2 + R * 0.9) * Math.max(0.5, B) * wild)); i < n; i++) this.leap(f.x, gy, f.z, R, fract1(seed + i * 0.618), time, env, m);
          for (let i = 0, n = this.many ? 1 : 3; i < n; i++) this.leap(f.x, gy, f.z, R, fract1(seed * 3 + i * 0.41), time, env, m, true); // a cage of them, from rim to rim over the top
          for (let i = 0, n = this.many ? 2 : 5; i < n; i++) { const a = i * 2.4 + Math.floor(time * 2.3 + i * 0.3) * 1.7, q = R * 0.9; this.put(SFX.SPARK, f.x + Math.cos(a) * q, gy + 0.1, f.z + Math.sin(a) * q, fract1(seed + i * 0.31), 0.42, 1.5, env, Math.cos(a), 0.75, Math.sin(a)); } // sparks jump beyond it
          break;
        case 'arcane':
          if (st.show > 0.01) glowDecals.add(f.x, gy, f.z, R * (this.many ? 0.92 : 1), L.body[0], L.body[1], L.body[2], 0.6 * env * st.show, DGLOW.RUNE, 0, time * 0.5, seed);
          // curtains of light stand on the circle and turn with it
          if (st.show > 0.01) for (let i = 0; i < 9; i += this.many ? 3 : 1) { const a = i * 0.698 + time * 0.5, h = fract1(seed + i * 0.618); this.put(SFX.BEAM, f.x + Math.cos(a) * R * 0.86, gy, f.z + Math.sin(a) * R * 0.86, h, R * 0.62, (2 + 1.4 * h) * wild, 0.75 * env * st.show, L.body[0], L.body[1], L.body[2]); }
          rise(R * 3, 0.9, (x, z) => {
            const C = Math.random() < 0.5 ? L.body : L.accent;
            add.emit(x, gy + 0.2, z, 0, 2 + Math.random() * 2, 0, 1.0, 0.25, 0.05, -1, 1, C[0], C[1], C[2], 1.2, ADD.STAR);
          });
          break;
        case 'gold':
          for (let i = 0; i < (this.many ? 0 : 5) && !own.under; i++) { const h = fract1(seed + i * 0.618), a = i * 1.2566 + seed * 6; this.put(SFX.BEAM, f.x + Math.cos(a) * R * 0.5, gy, f.z + Math.sin(a) * R * 0.5, h, R * 0.7, (2 + 1.6 * h) * wild, 0.4 * env, L.body[0], L.body[1], L.body[2]); }
          rise(R * 2, 0.8, (x, z) => {
            if (Math.random() < 0.4) alpha.emit(x, gy + 0.3, z, (Math.random() - 0.5) * 2, 5 + Math.random() * 3, (Math.random() - 0.5) * 2, 1.4, 0.35, 0.35, 16, 0.3, 1.0, 0.5, 0.06, 1, ALPHA.COIN, 0, f.y + 0.1);
            add.emit(x, gy + 0.5 + Math.random(), z, 0, 0.6, 0, 0.6, 0.4, 0.05, 0, 1, L.accent[0], L.accent[1], L.accent[2], 1.3, ADD.STAR);
          });
          break;
      }
    }
    P.end(); this.stuff.commit();
    for (let i = nh; i < MAX_HOLES; i++) this.holeB[i].x = 0;
    this.coreGeo.instanceCount = nh;
    this.shadowGeo.instanceCount = nh;
    this.discGeo.instanceCount = nh * 2;
    this.streakGeo.instanceCount = nh * Math.round(STREAKS);
    this.rockGeo.instanceCount = nh * ROCKS;
    this.drawSpikes(time);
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
