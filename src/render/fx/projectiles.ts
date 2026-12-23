// Projectile visuals. Bolts: stretched camera-facing tracers (one instanced draw). Orbs: noise-displaced flame
// shell (instanced icosphere, TSL fbm, swept back along velocity like a comet) + plasma head sprite + ember /
// smoke trail particles. Shards: instanced crystal spikes aimed along velocity. Familiars: element wisps (the
// hounds are in areafx.ts). Mines: lobbed from the launcher lip, then a blinking rune. Lightning bolts also get a flickering jagged ribbon.
import { hypot } from './hypot';
import * as THREE from 'three/webgpu';
import {
  attribute, uniform, vec3, vec4, float, uv, exp, max, mix, smoothstep, cameraPosition, normalize, cross, dot, abs, pow,
  length, positionLocal, positionGeometry, positionWorld, clamp, Fn, sin, cos, renderGroup } from 'three/tsl';
import { fnoise } from './noise';
import { due } from './due';
import { ss, addGain, capHDR, rim } from './tslutil';
import type { Projectile } from '../../sim/types';
import { PSTYLE } from '../../sim/types';
import { LOOK } from './palette';
import type { ParticlePool } from './particles';
import { ADD, ALPHA } from './particles';
import type { SpritePool } from './sprites';
import { SPR } from './sprites';
import type { DecalPool } from './decals';
import { DGLOW } from './decals';
import type { RibbonPool } from './ribbons';
import { RIB } from './ribbons';
import { mineArc, MINE_FLIGHT, type Vec3 } from '../../sim/muzzles-area';
import { ELEMENTS_IN } from '../../sim/world';

function instGeo(src: THREE.BufferGeometry, capacity: number, names: string[]) {
  const geo = new THREE.InstancedBufferGeometry();
  geo.setIndex(src.index);
  geo.setAttribute('position', src.attributes.position);
  if (src.attributes.uv) geo.setAttribute('uv', src.attributes.uv);
  if (src.attributes.normal) geo.setAttribute('normal', src.attributes.normal);
  geo.instanceCount = 0;
  const arrays: Float32Array[] = [];
  const attrs: THREE.InstancedBufferAttribute[] = [];
  for (const n of names) {
    const arr = new Float32Array(capacity * 4);
    const a = new THREE.InstancedBufferAttribute(arr, 4);
    geo.setAttribute(n, a); arrays.push(arr); attrs.push(a);
  }
  return { geo, arrays, attrs };
}

function flush(attrs: THREE.InstancedBufferAttribute[], n: number) {
  if (n === 0) return;
  if (n) for (const a of attrs) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
}

export interface FxPools {
  add: ParticlePool; alpha: ParticlePool; sprites: SpritePool; glowDecals: DecalPool; ribbons: RibbonPool;
}

export class ProjectileRenderer {
  readonly group = new THREE.Group();
  private uTime = uniform(0).setGroup(renderGroup);
  // tracers
  private tr: ReturnType<typeof instGeo>; private trN = 0; private trCap: number;
  // orb shells
  private orb: ReturnType<typeof instGeo>; private orbN = 0; private orbCap: number;
  // shards
  private sh: ReturnType<typeof instGeo>; private shN = 0; private shCap: number;
  // spinning mortar shells (iron with element seams that crack open on Fracture / Detonator shells)
  private hl!: ReturnType<typeof instGeo>; private hlN = 0; private hlCap: number;
  /** crystals queued by FxRenderer for this frame (beam emitter crystals): x, y, z, size, r, g, b */
  private crystals: number[] = [];
  queueCrystal(x: number, y: number, z: number, size: number, c: readonly number[]) { if (this.crystals.length < 7 * 64) this.crystals.push(x, y, z, size, c[0], c[1], c[2]); }
  private jag = new Float32Array(3 * 8);
  private trailBudget = 1;
  budgetLevel: 0 | 1 | 2 = 0;
  /** boss clearance hook (FxRenderer): orbs over a boss drop halo/trail */
  bossNear: ((x: number, z: number) => boolean) | null = null;
  private lastOrbN = 0;
  private arcP: Vec3 = { x: 0, y: 0, z: 0 };

  constructor(private pools: FxPools, capacity = 4000) {
    this.trCap = capacity; this.orbCap = Math.min(1500, capacity); this.shCap = Math.min(2000, capacity); this.hlCap = Math.min(1500, capacity);
    const t = this.uTime;

    // ---- tracers ----
    const plane = new THREE.PlaneGeometry(1, 1);
    this.tr = instGeo(plane, this.trCap, ['tH', 'tT', 'tC']);
    {
      const H = attribute('tH', 'vec4'), T = attribute('tT', 'vec4'), Cc = attribute('tC', 'vec4');
      const mat = new THREE.NodeMaterial();
      mat.transparent = true; mat.depthWrite = false; mat.blending = THREE.AdditiveBlending; mat.side = THREE.DoubleSide; mat.forceSinglePass = true;
      const head = H.xyz, tail = T.xyz;
      const mid = head.add(tail).mul(0.5);
      const toCam = normalize(cameraPosition.sub(mid));
      const ax = head.sub(tail);
      const len = length(ax);
      const dir = ax.div(max(len, 0.0001));
      const side = normalize(cross(dir, toCam));
      const w = H.w;
      const c = uv().sub(0.5);
      // extend by half a width at both ends so the capsule caps fit
      mat.positionNode = mid.add(dir.mul(c.y.mul(len.add(w)))).add(side.mul(c.x.mul(w)));
      mat.fragmentNode = Fn(() => {
        const cc = uv().sub(0.5);
        const x = cc.x.mul(2);
        const y = cc.y.add(0.5); // 0 tail .. 1 head
        const fadeTail = pow(y, 1.6).mul(ss(0.03, 0.2, y));
        const core = exp(x.mul(x).mul(-70)).mul(fadeTail).mul(1.6);
        const glow = exp(abs(x).mul(-3.5)).mul(fadeTail).mul(0.7);
        const tip = exp(length(vec3(x, y.sub(0.86).mul(6), 0)).mul(-3)).mul(1.4);
        const col = Cc.xyz;
        const white = mix(col, vec3(1), 0.45);
        return vec4(white.mul(core.add(tip)).add(col.mul(glow)).mul(Cc.w).mul(ss(0.96, 0.89, y)).mul(rim(abs(x))).mul(addGain), 1);
      })();
      const m = new THREE.Mesh(this.tr.geo, mat); m.frustumCulled = false; m.renderOrder = 36;
      this.group.add(m);
    }

    // ---- orb flame shells ----
    const ico = new THREE.IcosahedronGeometry(1, 3);
    this.orb = instGeo(ico, this.orbCap, ['oA', 'oV', 'oC']);
    {
      const A = attribute('oA', 'vec4'), V = attribute('oV', 'vec4'), Cc = attribute('oC', 'vec4');
      const mat = new THREE.NodeMaterial();
      mat.transparent = true; mat.depthWrite = false; mat.blending = THREE.AdditiveBlending; mat.side = THREE.FrontSide;
      const n0 = normalize(positionLocal);
      const seed = V.w;
      const vdir = V.xyz;
      const speed = length(vdir);
      const back = vdir.div(max(speed, 0.001)).negate();
      const disp = fnoise(n0.mul(2.2).add(vec3(seed.mul(9), t.mul(-3.5), seed)), 2, 2.0, 0.5);
      const swell = float(1).add(disp.mul(0.2));
      const behind = max(dot(n0, back), 0);
      const sweep = back.mul(pow(behind, 2).mul(clamp(speed.mul(0.06), 0, 1.6)));
      mat.positionNode = A.xyz.add(n0.mul(swell).add(sweep).mul(A.w));
      mat.fragmentNode = Fn(() => {
        const nrm = normalize(positionWorld.sub(A.xyz));
        const view = normalize(cameraPosition.sub(positionWorld));
        const ndv = abs(dot(nrm, view));
        const fres = pow(float(1).sub(ndv), 1.6);
        const n = fnoise(nrm.mul(3.2).add(vec3(seed.mul(5), t.mul(-4.5), t.mul(0.7))), 3, 2.0, 0.55);
        const flame = ss(-0.25, 0.6, n);
        const col = Cc.xyz;
        const white = mix(col, vec3(1), 0.7);
        // inner face hot, silhouette licks in body colour
        // wispy: thin in the middle (the head sprite carries the core), licking flames at the silhouette
        const heat = flame.mul(ndv);
        const edgeCol = vec3(Cc.x.mul(0.9), Cc.y.mul(0.35), Cc.z.mul(0.25));
        // soft silhouette (no polygon outline): bright flame band just inside the limb, calmer centre
        const band = ss(0.0, 0.35, ndv).mul(float(1).sub(ss(0.55, 1.0, ndv).mul(0.5)));
        const c = mix(mix(edgeCol, col, ss(0.1, 0.5, heat)), white, ss(0.6, 1.0, heat)).mul(flame.mul(band).mul(1.5));
        return vec4(c.mul(Cc.w).mul(addGain), 1);
      })();
      const m = new THREE.Mesh(this.orb.geo, mat); m.frustumCulled = false; m.renderOrder = 34;
      this.group.add(m);
    }

    // ---- crystal shards ----
    const crystal = new THREE.OctahedronGeometry(1, 0);
    crystal.scale(0.32, 1.0, 0.32);
    const crystalNI = (crystal.index ? crystal.toNonIndexed() : crystal); crystalNI.computeVertexNormals();
    this.sh = instGeo(crystalNI, this.shCap, ['sA', 'sV', 'sC']);
    {
      const A = attribute('sA', 'vec4'), V = attribute('sV', 'vec4'), Cc = attribute('sC', 'vec4');
      const mat = new THREE.NodeMaterial();
      mat.transparent = false; mat.depthWrite = true;
      const dir = normalize(V.xyz.add(vec3(0, 0.0001, 0)));
      const ref = abs(dir.y).greaterThan(0.95).select(vec3(1, 0, 0), vec3(0, 1, 0));
      const sx = normalize(cross(ref, dir));
      const sz = cross(dir, sx);
      const lp = positionLocal;
      const world = sx.mul(lp.x).add(dir.mul(lp.y)).add(sz.mul(lp.z)).mul(A.w);
      mat.positionNode = A.xyz.add(world);
      const nl = attribute('normal', 'vec3');
      mat.fragmentNode = Fn(() => {
        const nw = normalize(sx.mul(nl.x).add(dir.mul(nl.y)).add(sz.mul(nl.z)));
        const view = normalize(cameraPosition.sub(positionWorld));
        const ndv = abs(dot(nw, view));
        const fres = pow(float(1).sub(ndv), 2.5);
        const facet = dot(nw, normalize(vec3(0.4, 1, 0.3))).mul(0.5).add(0.5);
        const col = Cc.xyz;
        // element-tinted glint, capped: crystals must not bloom into white blades
        const c = mix(col.mul(0.35), col, facet).add(mix(col, vec3(1), 0.25).mul(fres.mul(1.1))).mul(ss(-1.2, 0.8, positionGeometry.y).mul(1.1).add(0.12)); // dark tail, bright point
        return vec4(capHDR(c.mul(Cc.w), 1.4), 1);
      })();
      const m = new THREE.Mesh(this.sh.geo, mat); m.frustumCulled = false; m.renderOrder = 10;
      this.group.add(m);
    }
    this.buildShells();
  }

  private buildShells() {
    const ico = new THREE.IcosahedronGeometry(1, 2);
    const icoNI = ico.toNonIndexed(); icoNI.computeVertexNormals();
    this.hl = instGeo(icoNI, this.hlCap, ['hA', 'hR', 'hC']);
    const A = attribute('hA', 'vec4'), R = attribute('hR', 'vec4'), Cc = attribute('hC', 'vec4');
    const mat = new THREE.NodeMaterial();
    mat.transparent = false; mat.depthWrite = true;
    // tumble: rotate the local sphere about R.xyz by R.w (Rodrigues)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rot = (v: any) => {
      const k = R.xyz, c = cos(R.w), s = sin(R.w);
      return v.mul(c).add(cross(k, v).mul(s)).add(k.mul(dot(k, v).mul(float(1).sub(c))));
    };
    mat.positionNode = A.xyz.add(rot(positionLocal).mul(A.w));
    mat.fragmentNode = Fn(() => {
      const n0 = normalize(positionGeometry); // shell-local: the seams ride with the spin
      const crack = Cc.w;
      const w = float(0.06).add(crack.mul(0.14));
      // banded mortar shell: equator band + two meridians, plus a rune cap ring near the nose
      const seam = max(max(ss(w, 0, abs(n0.y)), ss(w.mul(0.8), 0, abs(n0.x))), max(ss(w.mul(0.8), 0, abs(n0.z)), ss(0.05, 0, abs(n0.y.sub(0.72)))));
      const nw = normalize(positionWorld.sub(A.xyz));
      const view = normalize(cameraPosition.sub(positionWorld));
      const lam = dot(nw, normalize(vec3(0.4, 1, 0.3))).mul(0.5).add(0.5);
      const rim = pow(float(1).sub(abs(dot(nw, view))), 3);
      const iron = vec3(0.05, 0.048, 0.046).mul(lam.mul(1.6).add(0.25)).add(vec3(0.12, 0.11, 0.1).mul(rim));
      const glow = Cc.xyz.mul(float(1.2).add(crack.mul(2.2)));
      return vec4(capHDR(mix(iron, glow, seam), 2.2), 1);
    })();
    const m = new THREE.Mesh(this.hl.geo, mat); m.frustumCulled = false; m.renderOrder = 11;
    this.group.add(m);
  }

  /** mines still in the air: each touches down once */
  private aloft = new WeakSet<Projectile>();
  frame(list: Projectile[], time: number, dt: number) {
    this.uTime.value = time;
    const crowd = Math.min(1, 60 / Math.max(1, this.lastOrbN));
    this.trN = 0; this.orbN = 0; this.shN = 0; this.hlN = 0;
    const { add, alpha, sprites, glowDecals, ribbons } = this.pools;
    let orbs = 0, lightningBolts = 0, total = 0;
    for (let i = 0; i < list.length; i++) { const p = list[i]; if (!p.active) continue; total++; if (p.kind === 'orb') orbs++; }
    // keep trail emission bounded: about 700 trail particles in a sixtieth of a second at full budget
    const cap = [700, 350, 140][this.budgetLevel];
    this.trailBudget = Math.min(1, cap / Math.max(1, orbs * 3 + total * 0.4));
    const tb = this.trailBudget;
    const TA = this.tr.arrays, OA = this.orb.arrays, SA = this.sh.arrays, HA = this.hl.arrays;
    // emitter crystals queued by the beam pass: upright, slowly bobbing
    const Q = this.crystals;
    for (let q = 0; q + 6 < Q.length && this.shN < this.shCap; q += 7) {
      const k = 4 * this.shN;
      SA[0][k] = Q[q]; SA[0][k + 1] = Q[q + 1] + Math.sin(time * 3 + q) * 0.05; SA[0][k + 2] = Q[q + 2]; SA[0][k + 3] = Q[q + 3];
      SA[1][k] = Math.sin(time * 1.7 + q) * 0.15; SA[1][k + 1] = 1; SA[1][k + 2] = Math.cos(time * 1.3 + q) * 0.15; SA[1][k + 3] = 0;
      SA[2][k] = Q[q + 4]; SA[2][k + 1] = Q[q + 5]; SA[2][k + 2] = Q[q + 6]; SA[2][k + 3] = 1.4;
      this.shN++;
    }
    Q.length = 0;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (!p.active) continue;
      // White Light: it runs through the colours of everything it carries, core and tail out of step
      const many = p.all ? ELEMENTS_IN(p.all) : null, turn = many ? Math.floor(p.age * 14 + i) : 0;
      const L = LOOK[many ? many[turn % many.length] : p.element];
      const L2 = many ? LOOK[many[(turn + 1) % many.length]] : p.element2 ? LOOK[p.element2] : L;
      const sp = hypot(p.vx, p.vy, p.vz);
      const seed = (i * 0.618) % 1;
      if (p.kind === 'bolt') {
        if (this.trN >= this.trCap) continue;
        const w = Math.max(p.size * 3.2, 0.5);
        // tail: previous position, pushed back so the streak reads at speed
        let dx = p.x - p.px, dy = p.y - p.py, dz = p.z - p.pz;
        let dl = hypot(dx, dy, dz);
        if (dl < 1e-3) { dx = p.vx; dy = p.vy; dz = p.vz; dl = sp || 1; }
        const trail = Math.min(Math.max(sp * 0.07, 1.2), 4.5) * (0.6 + Math.min(p.size, 1) * 1.2);
        const k = 4 * this.trN;
        TA[0][k] = p.x; TA[0][k + 1] = p.y; TA[0][k + 2] = p.z; TA[0][k + 3] = w;
        TA[1][k] = p.x - dx / dl * trail; TA[1][k + 1] = p.y - dy / dl * trail; TA[1][k + 2] = p.z - dz / dl * trail; TA[1][k + 3] = seed;
        const isL = p.element === 'lightning';
        TA[2][k] = L2.body[0]; TA[2][k + 1] = L2.body[1]; TA[2][k + 2] = L2.body[2]; TA[2][k + 3] = isL ? 1.3 : 1.1;
        this.trN++;
        const st = p.style ?? 0;
        const ux = dx / dl, uy = dy / dl, uz = dz / dl;
        // mod looks (PSTYLE): the head shape says what the bolt will do
        if (st & PSTYLE.PIERCE && this.shN < this.shCap) {
          // Lance Tip: a crystal spear head riding the tracer
          const q = 4 * this.shN, S = Math.max(p.size * 3.4, 0.6);
          SA[0][q] = p.x - ux * S * 0.3; SA[0][q + 1] = p.y - uy * S * 0.3; SA[0][q + 2] = p.z - uz * S * 0.3; SA[0][q + 3] = S;
          SA[1][q] = ux; SA[1][q + 1] = uy; SA[1][q + 2] = uz; SA[1][q + 3] = seed;
          SA[2][q] = L.body[0]; SA[2][q + 1] = L.body[1]; SA[2][q + 2] = L.body[2]; SA[2][q + 3] = 1.2;
          this.shN++;
        }
        if (st & PSTYLE.SPLIT && this.trN + 2 <= this.trCap) {
          // Fracture: a forked head, two prongs splaying ahead of the shaft
          let sx = uz, sz = -ux; const sl = hypot(sx, sz) || 1; sx /= sl; sz /= sl;
          const fl = Math.max(0.5, trail * 0.3);
          for (const sg of [-1, 1]) {
            const q = 4 * this.trN;
            TA[0][q] = p.x + ux * fl * 0.6 + sx * sg * fl * 0.45; TA[0][q + 1] = p.y + uy * fl * 0.6; TA[0][q + 2] = p.z + uz * fl * 0.6 + sz * sg * fl * 0.45; TA[0][q + 3] = w * 0.6;
            TA[1][q] = p.x - ux * fl * 0.3; TA[1][q + 1] = p.y - uy * fl * 0.3; TA[1][q + 2] = p.z - uz * fl * 0.3; TA[1][q + 3] = seed;
            TA[2][q] = L.accent[0]; TA[2][q + 1] = L.accent[1]; TA[2][q + 2] = L.accent[2]; TA[2][q + 3] = 1.0;
            this.trN++;
          }
        }
        if (st & PSTYLE.HOMING) {
          // Seeker: a spinning rune at the head; motes left in place draw the curve it steers along
          sprites.add(p.x, p.y, p.z, w * 2.6, L.accent[0], L.accent[1], L.accent[2], 1.0, SPR.RING, 0, 1, (time * 2 + seed) % 1);
          for (let n = due(0.8 * tb, dt); n > 0; n--) add.emit(p.x, p.y, p.z, 0, 0.2, 0, 0.45, w * 0.7, w * 0.15, 0, 1, L.body[0], L.body[1], L.body[2], 1.1, ADD.STAR);
        }
        if (st & PSTYLE.BOUNCE) {
          // Ricochet: a hard white-hot spark that sheds glints
          sprites.add(p.x, p.y, p.z, w * 2.4, L.core[0], L.core[1], L.core[2], 1.1, SPR.STAR, 4, 1, (time * 3 + seed) % 1);
          for (let n = due(0.5 * tb, dt); n > 0; n--) add.emit(p.x, p.y, p.z, (Math.random() - 0.5) * 7, (Math.random() - 0.2) * 7, (Math.random() - 0.5) * 7, 0.2, 0.1, 0.02, 10, 3, L.core[0], L.core[1], L.core[2], 1.4, ADD.STREAK, 0.03);
        }
        // element trail cues the generic branch below doesn't cover
        if (p.element === 'frost') for (let n = due(0.35 * tb, dt); n > 0; n--) {
          alpha.emit(p.x, p.y, p.z, -p.vx * 0.02, 0.2, -p.vz * 0.02, 0.7, w * 0.5, w * 1.4, -0.2, 1.5, 0.75, 0.88, 0.95, 0.35, ALPHA.MIST);
          add.emit(p.x, p.y, p.z, (Math.random() - 0.5), -0.5, (Math.random() - 0.5), 0.5, 0.1, 0.02, 2, 1, L.accent[0], L.accent[1], L.accent[2], 1.0, ADD.STAR);
        } else if (p.element === 'poison') for (let n = due(0.3 * tb, dt); n > 0; n--) {
          alpha.emit(p.x, p.y, p.z, p.vx * 0.05, -0.5, p.vz * 0.05, 0.6, w * 0.35, w * 0.25, 14, 0.5, 0.25, 0.6, 0.03, 0.95, ALPHA.DROP, 0.03, -1e4);
        } else if (p.element === 'gravity') {
          sprites.add(p.x - ux * trail * 0.5, p.y - uy * trail * 0.5, p.z - uz * trail * 0.5, w * 2.2, L.edge[0], L.edge[1], L.edge[2], 0.18 * tb, SPR.LENS, 0, 1, seed);
        } else if (p.element === 'arcane') for (let n = due(0.3 * tb, dt); n > 0; n--) {
          add.emit(p.x, p.y, p.z, 0, 0.4, 0, 0.5, w * 0.9, w * 0.3, -0.5, 1, L.accent[0], L.accent[1], L.accent[2], 1.0, ADD.STAR);
        }
        sprites.add(p.x, p.y, p.z, w * 3.2, L.body[0], L.body[1], L.body[2], 0.9, SPR.GLOW);
        if (isL && lightningBolts < [300, 150, 60][this.budgetLevel]) {
          lightningBolts++;
          // jagged mini-bolt along the trail, re-rolled every frame = natural flicker
          const segs = 5;
          const len = trail * 1.6;
          for (let s = 0; s <= segs; s++) {
            const f = s / segs;
            const j = (s === 0 || s === segs) ? 0 : 0.35 * w * 2;
            this.jag[s * 3] = p.x - ux * len * f + (Math.random() - 0.5) * j;
            this.jag[s * 3 + 1] = p.y - uy * len * f + (Math.random() - 0.5) * j;
            this.jag[s * 3 + 2] = p.z - uz * len * f + (Math.random() - 0.5) * j;
          }
          ribbons.strip(this.jag, segs + 1, w * 1.6, L.edge[0], L.edge[1], L.edge[2], 1.2, RIB.BOLT);
          for (let n = due(0.25 * tb, dt); n > 0; n--) add.emit(p.x, p.y, p.z, (Math.random() - 0.5) * 6, (Math.random() - 0.2) * 6, (Math.random() - 0.5) * 6, 0.18, 0.12, 0.05, 6, 3, L.body[0], L.body[1], L.body[2], 1.5, ADD.STREAK, 0.03);
        } else if (p.element === 'gold') for (let n = due(0.12 * tb, dt); n > 0; n--) {
          alpha.emit(p.x, p.y, p.z, -p.vx * 0.05, 2, -p.vz * 0.05, 0.8, 0.35, 0.35, 16, 0.5, 1.0, 0.5, 0.06, 1, ALPHA.COIN);
        } else for (let n = due(0.1 * tb, dt); n > 0; n--) {
          add.emit(p.x, p.y, p.z, -p.vx * 0.05, -p.vy * 0.05 + (p.element === 'fire' ? 2 : 0.5), -p.vz * 0.05, 0.3, w * (p.element === 'fire' ? 1.6 : 0.6), 0.05, -1, 2, L2.body[0], L2.body[1], L2.body[2], 0.9, p.element === 'fire' ? ADD.FLAME : ADD.EMBER);
        }
      } else if (p.kind === 'orb') {
        if (this.orbN >= this.orbCap) continue;
        const nearB = this.bossNear ? this.bossNear(p.x, p.z) : false;
        const R0 = Math.max(p.size, 0.25);
        // tower-fired cannon orbs (sim style set) are mortar shells: a spinning iron shell inside the element flame
        const shell = p.style !== undefined && this.hlN < this.hlCap;
        const R = shell ? R0 * 0.85 : R0;
        if (shell) {
          const st = p.style!;
          const q = 4 * this.hlN;
          // tumble forward: axis = velocity x up
          let ax = p.vz, az = -p.vx; const al = hypot(ax, az) || 1; ax /= al; az /= al;
          const splits = (st & (PSTYLE.SPLIT | PSTYLE.EXPLOSIVE)) !== 0;
          // Fracture / Detonator shells crack open on the way down: seams widen and blaze before they burst
          const crack = splits ? Math.min(1, Math.max(0, -p.vy / 12)) : 0;
          HA[0][q] = p.x; HA[0][q + 1] = p.y; HA[0][q + 2] = p.z; HA[0][q + 3] = R0 * 0.62;
          HA[1][q] = ax; HA[1][q + 1] = 0; HA[1][q + 2] = az; HA[1][q + 3] = p.age * (st & PSTYLE.GIANT ? 6 : 11) + seed * 6.28;
          HA[2][q] = L.body[0]; HA[2][q + 1] = L.body[1]; HA[2][q + 2] = L.body[2]; HA[2][q + 3] = crack;
          this.hlN++;
          if (crack > 0.3) for (let n = due(crack * 0.9 * tb, dt); n > 0; n--) {
            // fragments shed from the opening seams
            const a = Math.random() * 6.283, sp = 3 + Math.random() * 4;
            alpha.emit(p.x, p.y, p.z, p.vx * 0.6 + Math.cos(a) * sp, p.vy * 0.6 + 1, p.vz * 0.6 + Math.sin(a) * sp, 0.6, R0 * 0.25, R0 * 0.2, 20, 0.3, 0.06, 0.05, 0.05, 1, ALPHA.CHUNK);
            add.emit(p.x, p.y, p.z, Math.cos(a) * sp, 1, Math.sin(a) * sp, 0.3, R0 * 0.35, 0.03, 4, 2, L.accent[0], L.accent[1], L.accent[2], 1.4, ADD.STREAK, 0.04);
          }
          if (st & PSTYLE.EXPLOSIVE) for (let n = due(0.8 * tb, dt); n > 0; n--) {
            // Detonator fuse: sparks spitting from the tail
            add.emit(p.x - p.vx * 0.02, p.y - p.vy * 0.02, p.z - p.vz * 0.02, -p.vx * 0.2 + (Math.random() - 0.5) * 4, 2 + Math.random() * 3, -p.vz * 0.2 + (Math.random() - 0.5) * 4, 0.25, 0.12, 0.02, 8, 2, 1, 0.75, 0.3, 1.6, ADD.STAR);
          }
        }
        const k = 4 * this.orbN;
        OA[0][k] = p.x; OA[0][k + 1] = p.y; OA[0][k + 2] = p.z; OA[0][k + 3] = R * 1.15 * (0.7 + 0.3 * crowd);
        OA[1][k] = p.vx; OA[1][k + 1] = p.vy; OA[1][k + 2] = p.vz; OA[1][k + 3] = seed;
        OA[2][k] = L.body[0]; OA[2][k + 1] = L.body[1]; OA[2][k + 2] = L.body[2]; OA[2][k + 3] = (nearB ? 0.5 : 1.0) * (0.45 + 0.55 * crowd) * (shell ? 0.6 : 1);
        this.orbN++;
        if (p.element === 'gravity') {
          sprites.add(p.x, p.y, p.z, R * 3.6, L.edge[0], L.edge[1], L.edge[2], 1.0, SPR.LENS, 0, 1, seed);
          // inward streaks: things fall into it
          for (let n = due(0.9 * tb, dt); n > 0; n--) {
            const ax = Math.random() * 2 - 1, ay = Math.random() * 2 - 1, az = Math.random() * 2 - 1, al = hypot(ax, ay, az) || 1;
            const r = R * 3.5, life = 0.25;
            const spd = r / life * 1.2;
            add.emit(p.x + ax / al * r, p.y + ay / al * r, p.z + az / al * r, -ax / al * spd + p.vx, -ay / al * spd + p.vy, -az / al * spd + p.vz, life, 0.12, 0.03, 0, 0.5, L.edge[0], L.edge[1], L.edge[2], 1.3, ADD.STREAK, 0.04);
          }
        } else {
          if (!shell) sprites.add(p.x, p.y, p.z, R * 2.2 * (0.7 + 0.3 * crowd), L.body[0], L.body[1], L.body[2], (nearB ? 0.5 : 1.0) * (0.5 + 0.5 * crowd), SPR.ORB, 0, 1, seed);
        }
        // halo only while orbs are few (a swarm of split fragments must not become a sheet of glowing dots)
        if (!nearB && crowd > 0.5) sprites.add(p.x, p.y, p.z, R * 4.5, L.body[0], L.body[1], L.body[2], 0.25 * crowd, SPR.GLOW);
        // trail: flame licks + embers (+ smoke for fire), rate scales with size, thinned by crowd / boss
        const rate = (10 + R * 26) * tb * Math.min(dt, 0.1) * crowd * (nearB ? 0.3 : 1);
        let nEm = Math.floor(rate) + (Math.random() < rate % 1 ? 1 : 0);
        while (nEm-- > 0) {
          const jx = (Math.random() - 0.5) * R, jy = (Math.random() - 0.5) * R, jz = (Math.random() - 0.5) * R;
          const C = Math.random() < 0.5 ? L.body : L2.accent;
          add.emit(p.x + jx, p.y + jy, p.z + jz, -p.vx * 0.15 + jx * 2, -p.vy * 0.15 + jy * 2 + 1, -p.vz * 0.15 + jz * 2, 0.35 + Math.random() * 0.25,
            R * 1.4, R * 0.3, -2, 2.5, C[0], C[1], C[2], 0.9, (p.element === 'fire' || p.element === 'arcane') ? ADD.FLAME : ADD.GLOW);
          if (p.element === 'frost' && Math.random() < 0.4) alpha.emit(p.x + jx, p.y + jy, p.z + jz, jx, 0.3, jz, 1.0 + Math.random() * 0.6, R * 0.8, R * 2.4, -0.2, 1.2, 0.55, 0.7, 0.85, 0.35, ALPHA.MIST);
          if (Math.random() < 0.15) add.emit(p.x + jx, p.y + jy, p.z + jz, jx * 5, jy * 5 + 1.5, jz * 5, 0.5 + Math.random() * 0.6, 0.16, 0.04, 2, 1.5, L2.accent[0], L2.accent[1], L2.accent[2], 1.1, ADD.EMBER);
          if (p.element === 'fire' && Math.random() < 0.35) alpha.emit(p.x, p.y, p.z, 0, 1.2, 0, 1.2 + Math.random() * 0.8, R * 1.2, R * 3.2, -0.6, 1, 0.012, 0.009, 0.008, 0.6, ALPHA.SMOKE);
          if (p.element === 'poison' && Math.random() < 0.6) alpha.emit(p.x + jx, p.y + jy, p.z + jz, p.vx * 0.2, -0.5, p.vz * 0.2, 0.7, R * 0.45, R * 0.3, 14, 0.5, 0.25, 0.6, 0.03, 0.95, ALPHA.DROP, 0.03, -1e4);
        }
      } else if (p.kind === 'shard') {
        if (this.shN >= this.shCap) continue;
        const k = 4 * this.shN;
        const S = Math.max(p.size * 1.6, 0.35);
        SA[0][k] = p.x; SA[0][k + 1] = p.y; SA[0][k + 2] = p.z; SA[0][k + 3] = S;
        SA[1][k] = p.vx; SA[1][k + 1] = p.vy; SA[1][k + 2] = p.vz; SA[1][k + 3] = seed;
        SA[2][k] = L.body[0]; SA[2][k + 1] = L.body[1]; SA[2][k + 2] = L.body[2]; SA[2][k + 3] = 1.0;
        this.shN++;
        sprites.add(p.x, p.y, p.z, S * 3, L.body[0], L.body[1], L.body[2], 0.5, SPR.GLOW);
        for (let n = due(0.6 * tb, dt); n > 0; n--) add.emit(p.x, p.y, p.z, -p.vx * 0.1, -p.vy * 0.1, -p.vz * 0.1, 0.35, S * 0.5, 0.02, 1, 3, L.accent[0], L.accent[1], L.accent[2], 1.2, ADD.STAR);
      } else if (p.kind === 'familiar') {
        // the hound itself is a lit mesh (areafx.ts); here just its element wisps
        const S = Math.max(p.size * 2.4, 0.9);
        for (let n = due(0.5 * tb, dt); n > 0; n--) add.emit(p.x, p.y, p.z, -p.vx * 0.2 + (Math.random() - 0.5), 0.8, -p.vz * 0.2 + (Math.random() - 0.5), 0.5, S * 0.3, 0.05, -1.5, 2, L2.body[0], L2.body[1], L2.body[2], 1.0, p.element === 'fire' ? ADD.FLAME : ADD.EMBER);
      } else if (p.kind === 'mine') {
        const R = Math.max(p.size * 2.2, 1.0);
        if (p.sx !== undefined && p.age < MINE_FLIGHT) {
          this.aloft.add(p);
          // in flight: the glow of the shell that is lobbed from the launcher lip (muzzles-area.ts mineArc); the shell itself is in paths3.ts
          const f = p.age / MINE_FLIGHT;
          const a = mineArc({ x: p.sx, y: p.sy!, z: p.sz! }, p, f, this.arcP);
          sprites.add(a.x, a.y, a.z, R * 1.1, L.body[0], L.body[1], L.body[2], 0.35, SPR.GLOW);
          for (let n = due(0.7 * tb, dt); n > 0; n--) add.emit(a.x, a.y, a.z, 0, 0.3, 0, 0.3, 0.18, 0.04, 0, 1, L.accent[0], L.accent[1], L.accent[2], 1.1, ADD.STAR);
          continue;
        }
        if (this.aloft.delete(p)) {
          // touchdown: a dust puff and a ring of sparks as the glyph bites into the road
          for (let k = 0; k < 6; k++) { const a = k * 1.047 + seed; alpha.emit(p.x, p.y + 0.1, p.z, Math.cos(a) * 2, 0.6, Math.sin(a) * 2, 0.6, 0.3, 0.9, 0, 3, 0.3, 0.26, 0.2, 0.5, ALPHA.SMOKE); }
          sprites.add(p.x, p.y + 0.2, p.z, R * 2, L.body[0], L.body[1], L.body[2], 0.9, SPR.STAR, 6);
        }
        const blink = Math.sin(time * 6.5 + seed * 30) > 0.2 ? 1 : 0.3;
        // armed: a shell half buried in thrown-up earth (paths3.ts); only its heart shines, and blinks
        sprites.add(p.x, p.y + 0.2, p.z, 1.1, L.body[0], L.body[1], L.body[2], 0.75 * blink, SPR.GLOW);
      }
    }
    this.tr.geo.instanceCount = this.trN; flush(this.tr.attrs, this.trN);
    this.orb.geo.instanceCount = this.orbN;
    this.lastOrbN = this.orbN; flush(this.orb.attrs, this.orbN);
    this.sh.geo.instanceCount = this.shN; flush(this.sh.attrs, this.shN);
    this.hl.geo.instanceCount = this.hlN; flush(this.hl.attrs, this.hlN);
  }

  dispose() {
    this.group.traverse((o) => { if ((o as THREE.Mesh).isMesh) { (o as THREE.Mesh).geometry.dispose(); ((o as THREE.Mesh).material as THREE.Material).dispose(); } });
  }
}
