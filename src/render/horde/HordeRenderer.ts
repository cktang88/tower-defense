// Instanced horde renderer: one draw per enemy type + shared overlays, synced from the HordeView SoA.
import * as THREE from 'three/webgpu';
import type { Engine } from '../engine';
import type { HordeView } from '../../sim/types';
import { MAX_ENEMIES } from '../../sim/types';
import { ENEMY_TYPES, AFFIX } from '../../sim/enemies';
import { FORTRESS } from '../../sim/map';
import { getModel, MODEL_COUNT, type ModelDef } from './models';
import { makeTypeMaterial, hordeTime, hordeRimCool, hordeFill, hordeEmisK, hordeDbg } from './material';
import { InstPool } from './pool';
import {
  iceShellGeometry, iceShellMaterial, shieldGeometry, shieldMaterial, moundGeometry, moundMaterial, hpBarMaterial, blobMaterial,
} from './overlays';

const BODY_ATTRS = ['iPos', 'iMot', 'iSt', 'iTint', 'iElite', 'iX'];
const OV_ATTRS = ['iPos', 'iSz'];

// Elite glow colour per affix bit (sRGB-ish linear values, pre-boosted)
const AFFIX_COL: [number, number, number][] = [
  [1.0, 0.78, 0.25], // champion gold
  [0.55, 0.6, 1.0], // shielded
  [1.0, 0.12, 0.15], // vampiric
  [0.45, 1.0, 0.3], // splitter
  [1.0, 0.95, 0.6], // hasted
  [0.4, 0.85, 1.0], // frozen soul
  [0.75, 0.35, 1.0], // teleporter
  [1.0, 0.4, 0.08], // molten
];
const ELITE_RGB = new Float32Array(256 * 3);
for (let f = 1; f < 256; f++) {
  let r = 0, g = 0, b = 0, n = 0;
  for (let k = 0; k < 8; k++) if (f & (1 << k)) { r += AFFIX_COL[k][0]; g += AFFIX_COL[k][1]; b += AFFIX_COL[k][2]; n++; }
  ELITE_RGB[f * 3] = r / n; ELITE_RGB[f * 3 + 1] = g / n; ELITE_RGB[f * 3 + 2] = b / n;
}

const BIG_TYPES = new Set(['ogre', 'boss', 'juggernaut']);
const SHAMAN = ENEMY_TYPES.findIndex((d) => d.kind === 'shaman');
const hash = (i: number): number => { let x = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16; return (x >>> 0) / 4294967296; };

export class HordeRenderer {
  readonly group = new THREE.Group();
  /** debug handle: scales all horde emissive (1 = normal) */
  readonly debugEmissive = hordeEmisK;
  /** debug handle: bitmask of emissive terms to disable (1 rim, 2 boss warm, 4 hairline, 8 fill, 16 burn, 32 flash, 64 part glow, 128 elite) */
  readonly debugTerms = hordeDbg;
  private bodies: InstPool[] = [];
  private models: ModelDef[] = [];
  private ice: InstPool;
  private shield: InstPool;
  private mound: InstPool;
  private bars: InstPool;
  private blobs: InstPool;
  private clock = new Float32Array(MAX_ENEMIES);
  private dyMax = new Float32Array(MAX_ENEMIES);
  private chip = new Float32Array(MAX_ENEMIES);
  private prevAlive = new Uint8Array(MAX_ENEMIES);
  private seed = new Float32Array(MAX_ENEMIES);
  private isBig: boolean[] = [];
  private isHeavy: boolean[] = [];
  private prevFlash = new Float32Array(MAX_ENEMIES);
  private pulseAt = new Float32Array(MAX_ENEMIES).fill(-99);

  constructor(private engine: Engine) {
    this.group.name = 'horde';
    const shadows = engine.quality !== 'low';
    for (let t = 0; t < MODEL_COUNT; t++) {
      const m = getModel(t);
      this.models.push(m);
      const pool = new InstPool(m.geom, BODY_ATTRS, makeTypeMaterial({ spec: m.spec, height: m.height }), t === 7 ? 4 : 256);
      pool.mesh.castShadow = shadows;
      pool.mesh.receiveShadow = shadows;
      pool.mesh.name = `horde-${ENEMY_TYPES[t]?.kind ?? t}`;
      if (m.spec.ghost) pool.mesh.renderOrder = 2;
      this.bodies.push(pool);
      this.group.add(pool.mesh);
      this.isBig.push(BIG_TYPES.has(ENEMY_TYPES[t]?.kind ?? ''));
      this.isHeavy.push((ENEMY_TYPES[t]?.mass ?? 0) >= 8 || BIG_TYPES.has(ENEMY_TYPES[t]?.kind ?? ''));
    }
    for (let i = 0; i < MAX_ENEMIES; i++) this.seed[i] = hash(i);
    const blobGeo = new THREE.PlaneGeometry(1, 1);
    const bm = blobMaterial(); bm.side = THREE.DoubleSide;
    this.blobs = new InstPool(blobGeo, OV_ATTRS, bm, 512);
    this.blobs.mesh.renderOrder = 1;
    this.ice = new InstPool(iceShellGeometry(), OV_ATTRS, iceShellMaterial(), 64);
    this.ice.mesh.renderOrder = 3;
    this.mound = new InstPool(moundGeometry(), OV_ATTRS, moundMaterial(), 64);
    this.mound.mesh.receiveShadow = shadows;
    this.shield = new InstPool(shieldGeometry(), OV_ATTRS, shieldMaterial(), 64);
    this.shield.mesh.renderOrder = 4;
    this.bars = new InstPool(new THREE.PlaneGeometry(1, 1), OV_ATTRS, hpBarMaterial(), 64);
    this.bars.mesh.renderOrder = 10;
    for (const p of [this.blobs, this.mound, this.ice, this.shield, this.bars]) this.group.add(p.mesh);
    engine.scene.add(this.group);
  }

  /** Biome-aware readability: on red/dark inferno ground the faction rim shifts toward cool cyan-white. */
  setBiome(biome: string): void {
    hordeRimCool.value = biome === 'inferno' ? 0.45 : biome === 'frost' ? 0.0 : 0.1;
    hordeFill.value = biome === 'inferno' ? 0.42 : biome === 'frost' ? 0.03 : 0.1;
  }

  update(v: HordeView, dt: number, time: number): void {
    hordeTime.value = time;
    for (const p of this.bodies) p.count = 0;
    this.ice.count = this.shield.count = this.mound.count = this.bars.count = this.blobs.count = 0;
    const n = Math.min(v.eCount, MAX_ENEMIES);
    for (let i = 0; i < n; i++) {
      const alive = v.eAlive[i] === 1;
      const dying = v.eDying[i];
      if (!alive) {
        this.prevAlive[i] = 0;
        if (!(dying > 0)) { this.dyMax[i] = 0; continue; }
        if (dying > this.dyMax[i]) this.dyMax[i] = dying;
      } else {
        if (!this.prevAlive[i]) { this.clock[i] = this.seed[i] * 10; this.chip[i] = 1; this.dyMax[i] = 0; this.prevAlive[i] = 1; this.pulseAt[i] = -99; this.prevFlash[i] = 0; }
      }
      const t = v.eType[i];
      const body = this.bodies[t];
      if (!body) continue;
      const m = this.models[t];
      const frozen = v.eFrozen[i] > 0;
      if (alive && !frozen) this.clock[i] += dt;
      // render-only jitter from the instance hash: ±8% scale, ±0.15 rad yaw, small lateral offset
      // so overlapping sim positions don't stack into one rigid blob
      const hs = this.seed[i], h2 = (hs * 7919.13) % 1, h3 = (hs * 3571.7) % 1;
      const jr = m.radius * 0.35;
      const x = v.eX[i] + (h2 - 0.5) * jr, y = v.eY[i], z = v.eZ[i] + (h3 - 0.5) * jr, yaw = v.eYaw[i] + (h2 - h3) * 0.3;
      const sc = (v.eScale[i] || 1) * m.spec.boost * (0.92 + ((hs * 977.3) % 1) * 0.16); // render-only boost: hit logic uses eScale
      const dissolve = alive ? 0 : 1 - Math.min(1, dying / (this.dyMax[i] || 1));
      const hpFrac = v.eMaxHp[i] > 0 ? Math.max(0, Math.min(1, v.eHp[i] / v.eMaxHp[i])) : 1;

      if (v.eBuried[i] && alive) {
        const k = this.mound.count++;
        this.mound.ensure(k);
        const a = this.mound.arrays;
        a[0][k * 4] = x; a[0][k * 4 + 1] = y; a[0][k * 4 + 2] = z; a[0][k * 4 + 3] = yaw;
        a[1][k * 4] = m.radius * 0.95 * sc; a[1][k * 4 + 1] = 0; a[1][k * 4 + 2] = this.seed[i] * 20; a[1][k * 4 + 3] = 0;
        continue;
      }

      const k = body.count++;
      body.ensure(k);
      const A = body.arrays, o = k * 4;
      A[0][o] = x; A[0][o + 1] = y; A[0][o + 2] = z; A[0][o + 3] = yaw;
      A[1][o] = sc; A[1][o + 1] = v.eAir[i] ? v.eSpin[i] : 0; A[1][o + 2] = v.eAnim[i]; A[1][o + 3] = this.clock[i];
      // hit flash as a short pulse with a cooldown, so sustained fire can't keep a unit white; heavies capped
      const fl = v.eFlash[i];
      if (fl > this.prevFlash[i] + 0.05 && time - this.pulseAt[i] > 0.35) this.pulseAt[i] = time;
      this.prevFlash[i] = fl;
      const pulse = Math.max(0, 1 - (time - this.pulseAt[i]) / 0.14);
      A[2][o] = pulse * (this.isHeavy[t] ? 0.25 : 1); A[2][o + 1] = frozen ? 1 : 0; A[2][o + 2] = v.eBurn[i] > 0 ? Math.min(1, 0.35 + v.eBurn[i] * 0.3) * (this.isHeavy[t] ? 0.4 : 1) : 0; // big bodies: fire licks, not a full-body wash A[2][o + 3] = dissolve;
      const aff = v.eAffix[i] & 255;
      A[3][o] = Math.min(1, v.eChill[i] / 5); A[3][o + 1] = Math.min(1, v.ePoison[i] / 5); A[3][o + 2] = this.seed[i]; A[3][o + 3] = aff ? ((aff & AFFIX.champion) ? 1.6 : 1.1) : 0;
      A[4][o] = ELITE_RGB[aff * 3]; A[4][o + 1] = ELITE_RGB[aff * 3 + 1]; A[4][o + 2] = ELITE_RGB[aff * 3 + 2]; A[4][o + 3] = 0;
      // gate assault: blend into the attack cycle when close to the fortress
      const gd = Math.hypot(x - FORTRESS.x, z - FORTRESS.z);
      const atk = alive && !frozen ? Math.max(0, Math.min(1, (FORTRESS.r + 11 - gd) / 6)) : 0;
      A[5][o] = atk; A[5][o + 1] = (aff & AFFIX.champion) ? 1 : 0; A[5][o + 2] = aff; A[5][o + 3] = Math.max(0, Math.min(1, (3.5 - y) / 3)); // low-ground lift: road valleys/gorges sit at y≈1 under higher cliffs and fall into shadow

      const R = m.radius * sc, Hh = m.height * sc;
      const hov = m.spec.hover;
      // contact blob
      if (dissolve < 0.9) {
        const b = this.blobs.count++;
        this.blobs.ensure(b);
        const B = this.blobs.arrays, q = b * 4;
        B[0][q] = x; B[0][q + 1] = y; B[0][q + 2] = z; B[0][q + 3] = 0;
        // elites/bosses get a glowing ground ring around the shadow (gold champion, red warlord)
        const ring = !alive ? 0 : t === 7 ? 2 : hov > 0 ? 0 : (aff & AFFIX.champion) ? 1 : (aff & AFFIX.molten) ? 4 : (aff & AFFIX.vampiric) ? 6
          : (aff & AFFIX.frozenSoul) ? 5 : (aff & AFFIX.hasted) ? 7 : 0;
        const bs = R * (hov > 0 ? 1.7 : 2.6);
        B[1][q] = ring ? bs * 1.45 : bs; B[1][q + 1] = (hov > 0 ? 0.45 : 0.8) * (1 - dissolve); B[1][q + 2] = ring; B[1][q + 3] = ring ? 1 / 1.45 : 1;
      }
      // shaman: one faint aura ring at its ward radius (6 m, see World shaman ward)
      if (alive && t === SHAMAN) {
        const b = this.blobs.count++;
        this.blobs.ensure(b);
        const B = this.blobs.arrays, q = b * 4;
        B[0][q] = x; B[0][q + 1] = y; B[0][q + 2] = z; B[0][q + 3] = 0;
        B[1][q] = (6 / 0.86) * 2; B[1][q + 1] = 0; B[1][q + 2] = 3; B[1][q + 3] = 1;
      }
      // warlord telegraph: red ring stamped on the ground ahead of it
      if (alive && t === 7) {
        const b = this.blobs.count++;
        this.blobs.ensure(b);
        const B = this.blobs.arrays, q = b * 4, ah = R * 2.6;
        B[0][q] = x + Math.sin(yaw) * ah; B[0][q + 1] = y; B[0][q + 2] = z + Math.cos(yaw) * ah; B[0][q + 3] = 0;
        B[1][q] = R * 1.7; B[1][q + 1] = 0; B[1][q + 2] = 2; B[1][q + 3] = 1;
      }
      if (!alive) continue;
      if (frozen) {
        const c = this.ice.count++;
        this.ice.ensure(c);
        const C = this.ice.arrays, q = c * 4;
        C[0][q] = x; C[0][q + 1] = y + hov - 0.05; C[0][q + 2] = z; C[0][q + 3] = this.seed[i] * 6.28;
        C[1][q] = R * 1.05; C[1][q + 1] = Hh * 0.92; C[1][q + 2] = 0; C[1][q + 3] = Math.min(1, v.eFrozen[i] * 5);
      }
      if (v.eShield[i] > 0 && (aff & AFFIX.shielded)) {
        const s = this.shield.count++;
        this.shield.ensure(s);
        const S = this.shield.arrays, q = s * 4;
        S[0][q] = x; S[0][q + 1] = y + hov + Hh * 0.5; S[0][q + 2] = z; S[0][q + 3] = 0;
        S[1][q] = Math.max(R * 1.2, Hh * 0.4); S[1][q + 1] = Hh * 0.58; S[1][q + 2] = 0; S[1][q + 3] = 1;
      }
      // health bar: damaged elites / big types
      const showBar = hpFrac < 0.999 && (v.eAffix[i] !== 0 || this.isBig[t]);
      // chip (delayed white) bar decays toward hp
      if (this.chip[i] < hpFrac) this.chip[i] = hpFrac; else this.chip[i] = Math.max(hpFrac, this.chip[i] - dt * 0.6);
      if (showBar) {
        const h = this.bars.count++;
        this.bars.ensure(h);
        const Hb = this.bars.arrays, q = h * 4;
        Hb[0][q] = x; Hb[0][q + 1] = y + hov + Hh + 0.35 + Hh * 0.04; Hb[0][q + 2] = z; Hb[0][q + 3] = hpFrac;
        Hb[1][q] = Math.max(1.0, R * 1.5); Hb[1][q + 1] = t === 7 ? 2 : (v.eAffix[i] ? 1 : 0); Hb[1][q + 2] = this.chip[i]; Hb[1][q + 3] = 0;
      }
    }
    for (const p of this.bodies) p.commit();
    this.ice.commit(); this.shield.commit(); this.mound.commit(); this.bars.commit(); this.blobs.commit();
  }

  dispose(): void {
    this.engine.scene.remove(this.group);
    for (const p of [...this.bodies, this.ice, this.shield, this.mound, this.bars, this.blobs]) {
      (p.mesh.material as THREE.Material).dispose();
      p.mesh.geometry.dispose();
    }
  }
}
