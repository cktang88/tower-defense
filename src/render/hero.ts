// The Foundry Golem: a hulking rune-bound stone construct with a molten core.
// Built procedurally from displaced rock primitives; animated on the CPU (one rig, so it's cheap).
import { Lamp } from './lamps';
import * as THREE from 'three/webgpu';
import type { Engine } from './engine';
import type { Hero } from '../sim/hero';
import type { ElementId } from '../sim/components';
import { mulberry32, valueNoise } from '../sim/rng';
import { kit, kitReady, loadKit, type KitId } from './structures/kit';
import { GeoBuilder, T } from './structures/geo';
import { mergeParts } from './merge';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { structureMaterial, newState } from './structures/materials';

// Once the CC0 kit is in, every boulder of the golem becomes a sculpted KayKit rock (stretched to the
// same size and squash) under the shared structure material (PBR stone detail, baked AO).
const ROCKS: KitId[] = ['rock_a', 'rock_b', 'rock_c'];
function kitRock(r: number, seed: number, squash: number[], tint: number): THREE.BufferGeometry | null {
  const k = kit(ROCKS[Math.abs(seed) % 3]);
  if (!k) return null;
  const b = new GeoBuilder(seed + 900);
  b.aoBase = -100;
  const c = k.box.getCenter(new THREE.Vector3());
  b.push(T(0, 0, 0, 0, seed * 1.7, 0, (2 * r * squash[0]) / k.size.x, (2 * r * squash[1]) / k.size.y, (2 * r * squash[2]) / k.size.z));
  b.add(k.geo, T(-c.x, -c.y, -c.z), { c: tint, vc: true, smooth: false, j: 0.06, r: 0.93 });
  b.pop();
  return b.build();
}

/** a lumpy, faceted boulder: icosahedron with low-frequency displacement and flat shading */
function rockGeo(r: number, seed: number, squash = [1, 1, 1]): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(r, 1);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n = valueNoise(x * 2.1 / r + seed, (y + z * 0.7) * 2.1 / r + seed * 0.37);
    const k = 0.82 + n * 0.32;
    pos.setXYZ(i, x * k * squash[0], y * k * squash[1], z * k * squash[2]);
  }
  const ng = g.index ? g.toNonIndexed() : g;
  ng.computeVertexNormals();
  if (ng !== g) g.dispose();
  return ng;
}

/** What the element of the nearest tower looks like on him: matter growing on shoulders and fists, never a tint over the body. */
const GROWTH: Record<ElementId, { spikes: boolean; color: number; rough: number; metal: number; glow: number } | null> = {
  arcane: null,
  fire: { spikes: false, color: 0x1c0f0b, rough: 0.95, metal: 0, glow: 0x6e1a02 }, // live coals
  frost: { spikes: true, color: 0xb9dcea, rough: 0.12, metal: 0, glow: 0x0a1c26 }, // ice
  poison: { spikes: false, color: 0x34481c, rough: 1, metal: 0, glow: 0 }, // moss
  lightning: { spikes: true, color: 0xb87333, rough: 0.35, metal: 0.45, glow: 0 }, // copper rods
  gravity: { spikes: true, color: 0x241a33, rough: 0.1, metal: 0.3, glow: 0x0a0418 }, // obsidian
  gold: { spikes: false, color: 0xd9a32c, rough: 0.3, metal: 0.5, glow: 0 }, // nuggets
};
/** a clump of `n` shards or lumps growing up and outward from a boulder of radius r */
function growth(spikes: boolean, n: number, r: number, seed: number): THREE.BufferGeometry {
  const rnd = mulberry32(seed), parts: THREE.BufferGeometry[] = [], up = new THREE.Vector3(0, 1, 0), d = new THREE.Vector3();
  if (!spikes) n *= 2;
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + rnd() * 0.7, tilt = k % 3 === 0 ? 0.2 : 0.5 + rnd() * 0.6, size = 0.7 + rnd() * 0.6;
    d.set(Math.cos(a) * Math.sin(tilt), Math.cos(tilt), Math.sin(a) * Math.sin(tilt));
    const g = spikes ? new THREE.CylinderGeometry(0, 0.17 * size, 1.05 * size, 5).toNonIndexed().translate(0, 0.42 * size, 0) : new THREE.IcosahedronGeometry(0.21 * size, 0).scale(1, 0.6, 1);
    g.deleteAttribute('uv');
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, d)).translate(d.x * r, d.y * r * 0.85, d.z * r);
    g.computeVertexNormals();
    parts.push(g);
  }
  return mergeGeometries(parts, false)!;
}
/** the wall of Hold the Line: slabs across the road, a gap in the middle for the golem */
const SLABS = [-5.2, -4.1, -2.9, -1.9, 1.9, 2.9, 4.1, 5.2];

const TRAIL = 80, M = new THREE.Matrix4();

export class HeroRenderer {
  group = new THREE.Group();
  private body = new THREE.Group();
  private armL = new THREE.Group();
  private armR = new THREE.Group();
  private legL = new THREE.Group();
  private legR = new THREE.Group();
  private head = new THREE.Group();
  private core: THREE.Mesh;
  private coreMat: THREE.MeshStandardMaterial;
  private runeMat: THREE.MeshStandardMaterial;
  private ring: THREE.Mesh;
  private flag: THREE.Group;
  private light: Lamp | null = null;
  private walkPhase = 0;
  private alpha = 1;
  private kitted = false;
  private rocks: { m: THREE.Mesh; r: number; seed: number; squash: number[]; dark: boolean }[] = [];
  private grown: THREE.Mesh[] = [];
  private growMat = new THREE.MeshStandardMaterial({ flatShading: true });
  private element: ElementId = 'arcane';
  private spread = 0; // 0..1 arms out, holding
  private wall = new THREE.Group();
  private wallUp = 0;
  private trail: THREE.InstancedMesh;
  private kitMat = structureMaterial();
  private kitSt = newState();

  constructor(private engine: Engine) {
    const rnd = mulberry32(4242);
    const stone = new THREE.MeshStandardMaterial({ color: 0x6d6258, roughness: 0.92, metalness: 0.02, flatShading: true });
    const stoneDark = new THREE.MeshStandardMaterial({ color: 0x4a423c, roughness: 0.95, flatShading: true });
    const iron = new THREE.MeshStandardMaterial({ color: 0x3a3532, roughness: 0.55, metalness: 0.75 });
    this.coreMat = new THREE.MeshStandardMaterial({ color: 0x2a0a00, emissive: new THREE.Color(0xff7a1a), emissiveIntensity: 3.2, roughness: 0.4 });
    this.runeMat = new THREE.MeshStandardMaterial({ color: 0x1a0a04, emissive: new THREE.Color(0xff9a3a), emissiveIntensity: 2.2 });
    let lastRock: { r: number; seed: number; squash: number[] } | null = null;
    const rock = (r: number, seed: number, squash = [1, 1, 1]) => { lastRock = { r, seed, squash }; return rockGeo(r, seed, squash); };
    const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(geo, mat);
      if (lastRock) { this.rocks.push({ m, ...lastRock, dark: mat === stoneDark }); lastRock = null; }
      m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
      m.castShadow = true; m.receiveShadow = true;
      parent.add(m);
      return m;
    };
    // --- torso: a cracked boulder chest with a molten heart
    add(this.body, rock(1.25, 1, [1.15, 1.0, 0.85]), stone, 0, 3.3, 0);
    add(this.body, rock(0.95, 2, [1.3, 0.7, 0.9]), stoneDark, 0, 2.25, 0.05); // belly
    add(this.body, rock(0.7, 3, [1.4, 0.55, 1]), stoneDark, 0, 1.7, 0); // pelvis
    this.core = add(this.body, new THREE.IcosahedronGeometry(0.42, 1), this.coreMat, 0, 3.35, 0.92);
    // glowing fissures radiating from the core
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * Math.PI * 2;
      const len = 0.5 + rnd() * 0.5;
      const crack = add(this.body, new THREE.BoxGeometry(0.07, len, 0.06), this.runeMat, Math.cos(a) * (0.45 + len * 0.45), 3.35 + Math.sin(a) * (0.45 + len * 0.45), 0.98 - Math.abs(Math.cos(a)) * 0.12, 0, 0, a - Math.PI / 2);
      crack.castShadow = false;
    }
    // iron bands
    const band = add(this.body, new THREE.TorusGeometry(1.18, 0.09, 6, 18), iron, 0, 2.75, 0, Math.PI / 2, 0, 0);
    band.scale.set(1.1, 0.85, 1);
    // shoulder boulders + moss-less spikes
    for (const s of [-1, 1]) {
      add(this.body, rock(0.75, 4 + s, [1, 0.8, 1]), stone, s * 1.45, 4.1, -0.05);
      for (let k = 0; k < 3; k++) add(this.body, new THREE.ConeGeometry(0.16, 0.7 + k * 0.15, 5), stoneDark, s * (1.3 + k * 0.22), 4.65 + k * 0.05, -0.2 + k * 0.12, -0.3, 0, -s * (0.3 + k * 0.15));
    }
    // back: a forge chimney spewing embers (reads as "Foundry")
    add(this.body, new THREE.CylinderGeometry(0.22, 0.3, 1.1, 7), iron, 0.45, 4.4, -0.85, -0.25, 0, 0.1);
    add(this.body, new THREE.CylinderGeometry(0.16, 0.16, 0.12, 7), this.runeMat, 0.5, 4.95, -1.0, -0.25, 0, 0.1);
    // --- head: small, sunken between the shoulders, with burning eyes
    add(this.head, rock(0.48, 7, [1.1, 0.85, 1]), stone, 0, 0, 0);
    add(this.head, new THREE.BoxGeometry(0.9, 0.12, 0.25), stoneDark, 0, 0.16, 0.32); // brow
    for (const s of [-1, 1]) add(this.head, new THREE.SphereGeometry(0.08, 8, 6), this.coreMat, s * 0.2, 0.03, 0.42);
    this.head.position.set(0, 4.35, 0.45);
    this.body.add(this.head);
    // --- arms: huge stacked-boulder arms with iron-banded fists
    for (const [arm, s] of [[this.armL, -1], [this.armR, 1]] as const) {
      add(arm, rock(0.5, 10 + s, [0.9, 1.3, 0.9]), stone, 0, -0.7, 0);
      add(arm, rock(0.46, 12 + s, [0.9, 1.25, 0.9]), stoneDark, 0, -1.65, 0.1);
      add(arm, rock(0.62, 14 + s, [1.1, 0.95, 1.1]), stone, 0, -2.55, 0.15); // fist
      add(arm, new THREE.TorusGeometry(0.42, 0.07, 5, 14), iron, 0, -2.2, 0.12, Math.PI / 2, 0, 0);
      for (let k = 0; k < 3; k++) add(arm, new THREE.BoxGeometry(0.05, 0.4, 0.05), this.runeMat, 0.3 * s, -0.6 - k * 0.5, 0.3, 0, 0, 0.2 * s).castShadow = false;
      arm.position.set(s * 1.65, 4.0, 0);
      this.body.add(arm);
    }
    // --- legs: short pillars
    for (const [leg, s] of [[this.legL, -1], [this.legR, 1]] as const) {
      add(leg, rock(0.48, 20 + s, [1, 1.3, 1]), stoneDark, 0, -0.45, 0);
      add(leg, rock(0.55, 22 + s, [1.15, 0.7, 1.35]), stone, 0, -1.15, 0.12); // foot
      leg.position.set(s * 0.6, 1.5, 0);
      this.body.add(leg);
    }
    for (const [parent, x, y, z, n, r] of [[this.body, -1.45, 4.1, -0.05, 7, 0.62], [this.body, 1.45, 4.1, -0.05, 7, 0.62], [this.armL, 0, -2.55, 0.15, 6, 0.5], [this.armR, 0, -2.55, 0.15, 6, 0.5]] as const) {
      const seed = this.grown.length * 31 + 7, fist = parent !== this.body;
      const m = add(parent, growth(false, n, r, seed), this.growMat, x, y, z, fist ? Math.PI : 0);
      m.userData.shapes = [m.geometry, growth(true, n, r, seed)]; m.visible = false; m.userData.noGhost = true;
      this.grown.push(m);
    }
    this.group.add(this.body);
    this.body.scale.setScalar(1.05);
    // selection / command ring on the ground
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0.55, depthWrite: false });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(2.4, 2.75, 40), ringMat);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.12;
    this.ring.userData.noGhost = true;
    this.group.add(this.ring);
    // rally banner
    this.flag = new THREE.Group();
    add(this.flag, new THREE.CylinderGeometry(0.06, 0.06, 3.2, 6), iron, 0, 1.6, 0);
    const cloth = add(this.flag, new THREE.PlaneGeometry(1.2, 0.8), new THREE.MeshStandardMaterial({ color: 0x8a1a10, emissive: new THREE.Color(0x3a0800), side: THREE.DoubleSide, roughness: 0.8 }), 0.62, 2.75, 0);
    cloth.castShadow = false;
    add(this.flag, new THREE.OctahedronGeometry(0.16), this.coreMat, 0, 3.3, 0);
    engine.scene.add(this.flag);
    if (engine.quality !== 'low') {
      this.light = new Lamp(0xff7a2a, 6, 9, 2);
      this.light.position.set(0, 3.4, 1.4);
      this.body.add(this.light);
    }
    engine.scene.add(this.group);
    SLABS.forEach((x, k) => { const m = add(this.wall, rock(1, 40 + k, [0.75, 1.5 + (k % 3) * 0.25, 0.6]), stone, x, 0, ((k * 7) % 3) * 0.25 - 0.25, 0, k, (k % 2 ? 1 : -1) * 0.09); m.userData.x = x; });
    this.wall.visible = false; this.wall.name = 'golem-wall';
    engine.scene.add(this.wall);
    // where he is going, whoever sent him: arrowheads on the ground from his feet to the banner
    const tip = new THREE.Shape([new THREE.Vector2(-0.55, -0.4), new THREE.Vector2(0, 0.55), new THREE.Vector2(0.55, -0.4), new THREE.Vector2(0, -0.1)]);
    this.trail = new THREE.InstancedMesh(new THREE.ShapeGeometry(tip).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffb050, transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide }), TRAIL);
    this.trail.name = 'golem-trail'; this.trail.frustumCulled = false; this.trail.visible = false; this.trail.count = 0;
    engine.scene.add(this.trail);
    void loadKit();
  }

  /** Swap every procedural boulder for a sculpted kit rock (once, when the kit has loaded). */
  private applyKit() {
    this.kitted = true;
    for (const k of this.rocks) {
      const g = kitRock(k.r, k.seed, k.squash, k.dark ? 0x63666b : 0x8e9196);
      if (!g) continue;
      k.m.geometry.dispose();
      k.m.geometry = g;
      k.m.material = this.kitMat;
      k.m.userData.st = this.kitSt;
    }
    // 45 little meshes become about a dozen: one per limb and material
    const own = new Set<THREE.Object3D>([this.core, ...this.grown]);
    for (const limb of [this.body, this.head, this.armL, this.armR, this.legL, this.legR]) mergeParts(limb, own);
  }

  private wear(el: ElementId) {
    this.element = el;
    const g = GROWTH[el];
    for (const m of this.grown) { m.visible = !!g; if (g) m.geometry = m.userData.shapes[g.spikes ? 1 : 0]; }
    if (!g) return;
    this.growMat.color.set(g.color); this.growMat.emissive.set(g.glow); this.growMat.roughness = g.rough; this.growMat.metalness = g.metal;
  }

  /** `ground`: height of the land, for the wall and the way he is taking */
  /** a level without him, or a siege he has not joined yet */
  hide() { this.group.visible = this.flag.visible = false; if (this.light) this.light.intensity = 0; }

  update(h: Hero, dt: number, time: number, selected: boolean, ground: (x: number, z: number) => number = () => h.y) {
    if (!this.kitted && kitReady()) this.applyKit();
    if (h.element !== this.element) this.wear(h.element);
    this.showWall(h, dt, ground); this.showWay(h, ground);
    const dead = h.respawn > 0;
    // crumble / reform: sink into the ground and fade the core
    this.alpha += ((dead ? 0 : 1) - this.alpha) * Math.min(1, dt * 3);
    this.group.visible = this.alpha > 0.02;
    this.group.position.set(h.x, h.y - (1 - this.alpha) * 5.5, h.z);
    this.group.rotation.y += (((h.yaw - this.group.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * Math.min(1, dt * 8);
    // walk cycle
    if (h.walking) this.walkPhase += dt * 6.5;
    const w = h.walking ? 1 : 0;
    const sw = Math.sin(this.walkPhase) * w;
    this.legL.rotation.x = sw * 0.55;
    this.legR.rotation.x = -sw * 0.55;
    this.body.position.y = Math.abs(Math.cos(this.walkPhase)) * 0.18 * w;
    this.body.rotation.z = sw * 0.05;
    // slam: both fists overhead then crash down
    const s = h.slamAnim; // 1 → 0
    const raise = s > 0.55 ? (1 - s) / 0.45 : s / 0.55; // up then down
    const slamA = -raise * 2.6;
    // holding: arms out to both sides, leaning into the crowd; wider still for Hold the Line
    const out = dead || h.walking ? 0 : h.hold > 0 ? 1.15 : h.engaged > 0 ? 0.8 : 0;
    this.spread += (out - this.spread) * Math.min(1, dt * 7);
    const arms = this.spread * (1 - raise * 0.7);
    this.armL.rotation.z = -arms; this.armR.rotation.z = arms;
    this.armL.rotation.x = slamA - sw * 0.45 + (1 - w) * Math.sin(time * 1.3) * 0.05;
    this.armR.rotation.x = slamA + sw * 0.45 + (1 - w) * Math.sin(time * 1.3 + 1) * 0.05;
    this.body.rotation.x = (s > 0 && s < 0.55 ? 0.25 * (s / 0.55) : 0) + this.spread * 0.12;
    this.head.rotation.y = Math.sin(time * 0.7) * 0.25 * (1 - w);
    // molten heart pulses with health
    const hpF = h.hp / h.maxHp;
    this.coreMat.emissiveIntensity = (2 + Math.sin(time * 3.2) * 0.6 + (1 - hpF) * 2.5 + s * 4) * this.alpha;
    this.core.scale.setScalar(1 + Math.sin(time * 3.2) * 0.06);
    if (this.light) this.light.intensity = (5 + s * 18) * this.alpha;
    // rings and banner
    (this.ring.material as THREE.MeshBasicMaterial).opacity = (selected ? 0.8 : 0.35) * this.alpha;
    this.ring.scale.setScalar(selected ? 1 + Math.sin(time * 4) * 0.05 : 1);
    const away = Math.hypot(h.tx - h.x, h.tz - h.z) > 1.5;
    this.flag.visible = !dead && (away || selected);
    this.flag.position.set(h.tx, 0, h.tz);
    this.flag.position.y = h.y + (away ? 0 : -0.5);
  }

  private showWall(h: Hero, dt: number, ground: (x: number, z: number) => number) {
    const up = h.hold > 0.35 && h.respawn <= 0;
    if (up && this.wallUp < 0.01) {
      this.wall.position.set(h.x, 0, h.z); this.wall.rotation.y = h.wallYaw;
      const c = Math.cos(h.wallYaw), s = Math.sin(h.wallYaw);
      // each slab stands on the land under it; none hangs beside a bridge
      for (const m of this.wall.children) { const x = m.userData.x as number, y = ground(h.x + x * c, h.z - x * s); m.visible = Math.abs(y - h.y) < 3; m.userData.y = y; }
    }
    this.wallUp = up ? Math.min(1, this.wallUp + dt * 5) : Math.max(0, this.wallUp - dt * 2.5);
    this.wall.visible = this.wallUp > 0;
    if (this.wall.visible) for (const m of this.wall.children) m.position.y = (m.userData.y as number) + 0.9 - (1 - this.wallUp) * 3.4;
  }

  private showWay(h: Hero, ground: (x: number, z: number) => number) {
    // measured back from the banner, so the arrowheads stay put while he walks over them
    let n = 0, x = h.tx, z = h.tz, to = 1.5;
    if (h.respawn <= 0) for (let k = h.route.length - 4; k >= -2 && n < TRAIL; k -= 2) {
      const ax = k < 0 ? h.x : h.route[k], az = k < 0 ? h.z : h.route[k + 1], d = Math.hypot(ax - x, az - z), end = k < 0 ? d - 2 : d;
      if (d > 0.01) M.makeRotationY(Math.atan2(x - ax, z - az));
      for (; to < end && n < TRAIL; to += 2.2) { const px = x + ((ax - x) / d) * to, pz = z + ((az - z) / d) * to; M.setPosition(px, ground(px, pz) + 0.35, pz); this.trail.setMatrixAt(n++, M); }
      to -= d; x = ax; z = az;
    }
    this.trail.visible = n > 0; this.trail.count = n;
    if (n) this.trail.instanceMatrix.needsUpdate = true;
  }

  /** world height under the banner is updated by the caller (it knows the terrain) */
  setFlagGround(y: number) { this.flag.position.y = y; }

  /** while the player aims an order: the banner goes where the Golem would */
  pointAt(x: number, y: number, z: number) { this.flag.position.set(x, y, z); }

  dispose() {
    this.engine.scene.remove(this.group);
    this.engine.scene.remove(this.flag, this.wall, this.trail);
  }
}
