// Area-tower FX (nova / mine / summon / meteor): what lives ON the tower between shots and the familiars.
// - nova: the obelisk crystal charges up over the cooldown (glow swells, motes spiral in), then the pulse
//   (index.ts novaBody) drops from the crystal and rings out along the ground from the foot.
// - mine: the launcher lip glows with the next glyph as it reloads.
// - summon: one pip over the kennel door per familiar out hunting; the familiars themselves are little
//   element-tinted hounds that trot out of the door (duplicate = twins, giant = one big one).
// - meteor: a sigil spins over the lens while the dish charges; on firing it rises skyward.
// - mods on any of them: orbit = crystals circling the crown, vortex = a dark swirling core.
// Emitter points come from src/sim/muzzles-area.ts. All additive sprites go through the shared pools
// (addGain budget, sprite cap); boss proximity dims them like every other burst.
import { due } from './due';
import { hypot } from './hypot';
import { roomFor } from '../instances';
import * as THREE from 'three/webgpu';
import type { Projectile, Tower } from '../../sim/types';
import type { ElementId } from '../../sim/components';
import { emitterWorld, MUZZLES, type Vec3 } from '../../sim/muzzles-area';
import { LOOK } from './palette';
import { ADD, ALPHA, type ParticlePool } from './particles';
import { SPR, type SpritePool } from './sprites';

const rnd = Math.random;
const MAX_HOUNDS = 1200;
/** a familiar hound's stride (m at scale 1): cadence = speed / stride, so the feet don't skate */
export const HOUND_STRIDE = 0.95;
/** familiar body length at scale 1 (m); scale = max(0.9, size * 2.4) like the old spirit sprite */
export const HOUND_LEN = 1.0;

interface Sigil { active: boolean; x: number; y: number; z: number; age: number; life: number; el: ElementId; size: number }

export interface AreaPools { add: ParticlePool; alpha: ParticlePool; sprites: SpritePool }

function box(w: number, h: number, d: number, x: number, y: number, z: number, rx = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx);
  g.translate(x, y, z);
  return g;
}
function merge(parts: THREE.BufferGeometry[]) {
  // tiny merge (positions + normals + index) so we need no addons
  let nv = 0, ni = 0;
  for (const p of parts) { nv += p.attributes.position.count; ni += p.index!.count; }
  const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), idx = new Uint32Array(ni);
  let ov = 0, oi = 0;
  for (const p of parts) {
    pos.set(p.attributes.position.array as Float32Array, ov * 3);
    nrm.set(p.attributes.normal.array as Float32Array, ov * 3);
    const src = p.index!.array;
    for (let i = 0; i < src.length; i++) idx[oi + i] = src[i] + ov;
    ov += p.attributes.position.count; oi += src.length;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

/** Hound geometry, +z forward, feet at y=0, ~1 m long. Exported for the part render / tests. */
export function houndGeometry() {
  const body = merge([
    box(0.36, 0.34, 0.62, 0, 0.55, 0),            // torso
    box(0.3, 0.3, 0.3, 0, 0.72, 0.4),             // head
    box(0.18, 0.14, 0.2, 0, 0.66, 0.6),           // snout
    box(0.08, 0.16, 0.06, -0.1, 0.9, 0.36),       // ears
    box(0.08, 0.16, 0.06, 0.1, 0.9, 0.36),
    box(0.08, 0.08, 0.36, 0, 0.68, -0.44, -0.5),  // tail
  ]);
  const leg = box(0.1, 0.42, 0.1, 0, -0.21, 0);   // pivot at the hip (top)
  const glow = merge([
    box(0.06, 0.05, 0.03, -0.08, 0.77, 0.56),     // eyes
    box(0.06, 0.05, 0.03, 0.08, 0.77, 0.56),
    box(0.1, 0.1, 0.5, 0, 0.75, -0.02),           // element crest along the spine
  ]);
  return { body, leg, glow };
}

const HIPS: [number, number][] = [[-0.13, 0.22], [0.13, 0.22], [-0.13, -0.22], [0.13, -0.22]];
const HIP_Y = 0.42;
const LEG_PHASE = [0, Math.PI, Math.PI, 0]; // trot: diagonal pairs

export class AreaTowerFx {
  readonly group = new THREE.Group();
  private body: THREE.InstancedMesh; private legs: THREE.InstancedMesh; private glow: THREE.InstancedMesh;
  private sigils: Sigil[] = [];
  private m4 = new THREE.Matrix4(); private q = new THREE.Quaternion(); private v = new THREE.Vector3(); private s = new THREE.Vector3();
  private qa = new THREE.Quaternion(); private qb = new THREE.Quaternion(); private ax = new THREE.Vector3(1, 0, 0); private ay = new THREE.Vector3(0, 1, 0);
  private c = new THREE.Color();
  private e: Vec3 = { x: 0, y: 0, z: 0 };
  private counts = new Map<number, number>();
  budget = 1;
  /** boss dimming hook from FxRenderer (1 clear .. 0.35 over a boss) */
  bossDim: ((x: number, z: number, r: number) => number) | null = null;
  ground: ((x: number, z: number) => number) | null = null;

  constructor(private pools: AreaPools) {
    const g = houndGeometry();
    const lit = new THREE.MeshStandardNodeMaterial({ roughness: 0.75, metalness: 0.05 });
    const glowM = new THREE.MeshBasicNodeMaterial();
    this.body = new THREE.InstancedMesh(g.body, lit, roomFor(MAX_HOUNDS));
    this.legs = new THREE.InstancedMesh(g.leg, lit, roomFor(MAX_HOUNDS * 4));
    this.glow = new THREE.InstancedMesh(g.glow, glowM, roomFor(MAX_HOUNDS));
    for (const m of [this.body, this.legs, this.glow]) {
      m.count = 0; m.frustumCulled = false; m.castShadow = false;
      m.setColorAt(0, new THREE.Color(1, 1, 1));
      this.group.add(m);
    }
    this.body.name = 'fx-hounds'; this.legs.name = 'fx-hound-legs'; this.glow.name = 'fx-hound-glow';
    for (let i = 0; i < 24; i++) this.sigils.push({ active: false, x: 0, y: 0, z: 0, age: 0, life: 1, el: 'fire', size: 1 });
  }

  /** the meteor dish fired: a sigil leaves the lens and climbs skyward */
  sigil(x: number, y: number, z: number, el: ElementId, size = 1) {
    let s = this.sigils.find((q) => !q.active);
    if (!s) s = this.sigils[0];
    s.active = true; s.x = x; s.y = y; s.z = z; s.age = 0; s.life = 0.75; s.el = el; s.size = size;
  }

  frame(towers: Tower[] | undefined, projectiles: Projectile[], time: number, dt: number) {
    const { add, alpha, sprites } = this.pools;
    // ---- familiars: hounds + per-kennel counts
    this.counts.clear();
    let nb = 0, nl = 0;
    const mods = new Map<number, Tower>();
    if (towers) for (const t of towers) mods.set(t.id, t);
    for (const p of projectiles) {
      if (!p.active || p.kind !== 'familiar') continue;
      this.counts.set(p.towerId, (this.counts.get(p.towerId) ?? 0) + 1);
      const t = mods.get(p.towerId);
      const twins = t ? t.stats.duplicate > 0 : false;
      const giant = t ? t.recipe.mods.includes('giant') : false;
      const S0 = Math.max(0.9, p.size * 2.4) * (giant ? 0.85 : 1); // Colossus already doubles p.size
      const n = twins ? 2 : 1;
      const yaw = Math.atan2(p.vx, p.vz);
      const sp = hypot(p.vx, p.vz);
      const gy = this.ground ? this.ground(p.x, p.z) : p.y - 1;
      // step out of the door: grow from the doorway over the first 0.3 s
      const emerge = Math.min(1, 0.35 + p.age / 0.3 * 0.65);
      for (let k = 0; k < n && nb < MAX_HOUNDS; k++) {
        const S = S0 * (twins ? 0.8 : 1) * emerge;
        const off = twins ? (k ? 0.32 : -0.32) * S0 : 0;
        const x = p.x + Math.cos(yaw) * off, z = p.z - Math.sin(yaw) * off;
        const cadence = sp / (HOUND_STRIDE * S); // strides per second
        const ph = (time * cadence + (p.gen + k) * 0.37 + (p.towerId % 7) * 0.13) * Math.PI * 2;
        const bob = Math.abs(Math.sin(ph)) * 0.06 * S;
        this.q.setFromAxisAngle(this.ay, yaw);
        this.v.set(x, gy + bob, z); this.s.setScalar(S);
        this.m4.compose(this.v, this.q, this.s);
        this.body.setMatrixAt(nb, this.m4); this.glow.setMatrixAt(nb, this.m4);
        const L = LOOK[p.element];
        // body: element colour, darkened so the hound is a lit solid (not a glow); crest/eyes carry the glow
        this.c.setRGB(0.25 + L.body[0] * 0.55, 0.25 + L.body[1] * 0.55, 0.25 + L.body[2] * 0.55);
        if (p.element === 'gravity') this.c.setRGB(0.22, 0.14, 0.36);
        this.body.setColorAt(nb, this.c);
        const L2 = p.element2 ? LOOK[p.element2] : L;
        this.c.setRGB(L2.core[0] * 0.5 + L2.body[0] * 1.6, L2.core[1] * 0.5 + L2.body[1] * 1.6, L2.core[2] * 0.5 + L2.body[2] * 1.6);
        this.glow.setColorAt(nb, this.c);
        for (let l = 0; l < 4 && nl < MAX_HOUNDS * 4; l++) {
          const swing = Math.sin(ph + LEG_PHASE[l]) * Math.min(0.7, 0.15 + sp * 0.06);
          this.qb.setFromAxisAngle(this.ax, swing);
          this.qa.copy(this.q).multiply(this.qb);
          const hx = HIPS[l][0] * S, hz = HIPS[l][1] * S;
          this.v.set(x + Math.cos(yaw) * hx + Math.sin(yaw) * hz, gy + bob + HIP_Y * S, z - Math.sin(yaw) * hx + Math.cos(yaw) * hz);
          this.m4.compose(this.v, this.qa, this.s);
          this.legs.setMatrixAt(nl, this.m4);
          this.c.setRGB(0.18 + L.body[0] * 0.35, 0.18 + L.body[1] * 0.35, 0.18 + L.body[2] * 0.35);
          this.legs.setColorAt(nl, this.c);
          nl++;
        }
        nb++;
      }
      // a soft element aura and paw dust so the pack reads at gameplay zoom
      sprites.add(p.x, gy + 0.6 * S0, p.z, S0 * 2.4, L0(p.element)[0], L0(p.element)[1], L0(p.element)[2], 0.22, SPR.GLOW);
      if (rnd() < 0.25 * this.budget * dt * 30) alpha.emit(p.x, gy + 0.1, p.z, -p.vx * 0.1, 0.4, -p.vz * 0.1, 0.6, 0.25 * S0, 0.7 * S0, -0.2, 2, 0.32, 0.27, 0.2, 0.35, ALPHA.SMOKE);
    }
    for (const [m, n] of [[this.body, nb], [this.glow, nb], [this.legs, nl]] as const) {
      m.count = n; m.visible = n > 0;
      if (!n) continue;
      m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, n * 16); m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) { m.instanceColor.clearUpdateRanges(); m.instanceColor.addUpdateRange(0, n * 3); m.instanceColor.needsUpdate = true; }
    }

    // ---- per-tower states
    if (towers) for (const t of towers) {
      const d = t.recipe.delivery;
      if (!MUZZLES[d] || t.wrecked) continue;
      const L = LOOK[t.recipe.element];
      const e = emitterWorld(t, this.e);
      const dim = this.bossDim ? this.bossDim(t.x, t.z, 2) : 1;
      const rate = Math.max(0.05, t.stats.rate * (t.overclock ? 2 : 1));
      const charge = t.disabled > 0 ? 0 : Math.min(1, Math.max(0, 1 - t.cooldown * rate));
      if (d === 'nova') {
        // crystal charges up: swelling glow, a star that sharpens at full charge, motes spiralling in
        const c2 = charge * charge;
        sprites.add(e.x, e.y, e.z, 1.2 + c2 * 2.6, L.body[0], L.body[1], L.body[2], (0.25 + 0.75 * c2) * dim, SPR.GLOW);
        if (charge > 0.6) sprites.add(e.x, e.y, e.z, 1 + c2 * 2.2, L.core[0], L.core[1], L.core[2], (charge - 0.6) * 2 * dim, SPR.STAR, 4, 1, time * 0.5);
        if (rnd() < charge * 0.9 * this.budget * dt * 30) {
          const a = rnd() * 6.283, r = 2.2, life = 0.45;
          add.emit(e.x + Math.cos(a) * r, e.y - 1.2 + rnd() * 1.5, e.z + Math.sin(a) * r, -Math.cos(a) * r / life + Math.sin(a) * 2, 1.2 / life, -Math.sin(a) * r / life - Math.cos(a) * 2, life, 0.16, 0.05, 0, 0.2, L.body[0], L.body[1], L.body[2], 1.1 * dim, ADD.STREAK, 0.04);
        }
      } else if (d === 'mine') {
        // the next glyph glows on the chute lip as it reloads
        sprites.add(e.x, e.y + 0.1, e.z, 0.5 + charge * 0.6, L.body[0], L.body[1], L.body[2], (0.2 + 0.6 * charge) * dim, SPR.RING, time * 2, 1, t.id * 0.1);
      } else if (d === 'summon') {
        // one pip over the door per familiar out hunting (8 max, then the row brightens)
        const n = this.counts.get(t.id) ?? 0;
        const shown = Math.min(8, n);
        const fx = Math.sin(t.aimYaw), fz = Math.cos(t.aimYaw);
        for (let i = 0; i < shown; i++) {
          const o = (i - (shown - 1) / 2) * 0.32;
          sprites.add(e.x + fz * o, e.y + 1.0 + t.level * 0.08, e.z - fx * o, 0.34, L.body[0], L.body[1], L.body[2], (n > 8 ? 1.4 : 1) * dim, SPR.STAR, 4, 1, i * 0.3);
        }
        // the door glows hotter as the next familiar is baked
        sprites.add(e.x, e.y, e.z, 1.2 + charge, L.body[0], L.body[1], L.body[2], 0.25 * charge * dim, SPR.GLOW);
      } else if (d === 'meteor') {
        // a sigil spins over the lens while the dish charges
        sprites.add(e.x, e.y + 0.3, e.z, 0.6 + charge * 1.2, L.body[0], L.body[1], L.body[2], (0.15 + 0.7 * charge * charge) * dim, SPR.RING, time * 1.5, 1, t.id * 0.1);
      }
      // ---- mods shown on the tower
      const top = t.y + Math.max(e.y - t.y, 3) + 1.2;
      if (t.stats.orbit) {
        for (let k = 0; k < 3; k++) {
          const a = time * 1.6 + (k * Math.PI * 2) / 3, r = 1.7;
          sprites.add(t.x + Math.sin(a) * r, top - 0.6 + Math.sin(time * 2 + k) * 0.2, t.z + Math.cos(a) * r, 0.55, L.body[0], L.body[1], L.body[2], 0.9 * dim, SPR.STAR, 4, 1.6, a);
        }
      }
      if (t.stats.vortexEvery > 0) {
        // dark swirling core: lensing ring + dark smoke spiralling into the centre
        const G = LOOK.gravity;
        sprites.add(t.x, top, t.z, 2.2, G.edge[0], G.edge[1], G.edge[2], 0.7 * dim, SPR.LENS, 0, 1, time * 0.3);
        if (rnd() < 0.7 * this.budget * dt * 30) {
          const a = rnd() * 6.283, r = 1.3;
          alpha.emit(t.x + Math.cos(a) * r, top + (rnd() - 0.5) * 0.4, t.z + Math.sin(a) * r, -Math.cos(a) * 2 + Math.sin(a) * 3, 0, -Math.sin(a) * 2 - Math.cos(a) * 3, 0.5, 0.45, 0.1, 0, 0.5, 0.03, 0.01, 0.06, 0.8, ALPHA.SMOKE);
        }
      }
    }

    // ---- skyward sigils
    for (const s of this.sigils) {
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= s.life) { s.active = false; continue; }
      const k = s.age / s.life, L = LOOK[s.el];
      const y = s.y + 22 * k * k + 2 * k;
      sprites.add(s.x, y, s.z, (1.4 + k * 1.6) * s.size, L.body[0], L.body[1], L.body[2], 1.2 * (1 - k * 0.6), SPR.RING, time * 6, 1, 0.3);
      sprites.add(s.x, y, s.z, 2.4 * s.size, L.core[0], L.core[1], L.core[2], 0.5 * (1 - k), SPR.GLOW);
      for (let n = due(0.8, dt); n > 0; n--) add.emit(s.x + (rnd() - 0.5) * 0.4, y, s.z + (rnd() - 0.5) * 0.4, 0, -2, 0, 0.4, 0.2, 0.05, 0, 1, L.body[0], L.body[1], L.body[2], 1.2, ADD.STAR);
    }
  }

  dispose() {
    for (const m of [this.body, this.legs, this.glow]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
  }
}

function L0(el: ElementId) { return LOOK[el].body; }
