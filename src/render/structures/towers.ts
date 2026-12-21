// TowerRenderer: turns sim Towers into animated procedural models (see design.ts for the look).
import * as THREE from 'three/webgpu';
import type { Engine } from '../engine';
import type { Tower } from '../../sim/types';
import type { Recipe } from '../../sim/components';
import { ELEMENTS } from '../../sim/components';
import { designTower, designKey, recipeKey, type TowerDesign, type ParentId, type AnimSpec } from './design';
import { structureMaterial, ghostMaterial, uGhostValid, uTime, newState, makeRing, type StructState } from './materials';
import { SpritePool } from './particles';
import { hashStr } from './geo';

interface PartInst { obj: THREE.Mesh; anim: AnimSpec; q0: THREE.Quaternion; p0: THREE.Vector3; angle: number }
export interface TowerInst {
  design: TowerDesign;
  root: THREE.Group;
  meshes: THREE.Mesh[];
  head: THREE.Group | null;
  pitch: THREE.Group | null;
  recoil: THREE.Group | null;
  muzzle: THREE.Object3D;
  crown: THREE.Object3D;
  parts: PartInst[];
  st: StructState;
  yaw: number;
  pitchA: number;
  emitAcc: number[];
  ventAcc: number;
}

const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _c = new THREE.Color();

/** Build the object hierarchy for a design. `mat` overrides the material (ghost). */
export function instantiate(design: TowerDesign, mat?: THREE.Material, shadows = true): TowerInst {
  const material = mat ?? structureMaterial();
  const st = newState();
  const root = new THREE.Group();
  root.scale.setScalar(design.scale);
  const meshes: THREE.Mesh[] = [];
  const mk = (g: THREE.BufferGeometry, cast = true) => {
    const m = new THREE.Mesh(g, material);
    m.castShadow = shadows && cast;
    m.receiveShadow = shadows;
    m.userData.st = st;
    meshes.push(m);
    return m;
  };
  root.add(mk(design.base));
  let head: THREE.Group | null = null, pitch: THREE.Group | null = null, recoil: THREE.Group | null = null;
  if (design.head || design.pitch || design.recoil || design.parts.some((p) => p.parent !== 'root')) {
    head = new THREE.Group();
    head.position.copy(design.headPos);
    head.scale.setScalar(design.headScale);
    root.add(head);
    if (design.head) head.add(mk(design.head));
    pitch = new THREE.Group();
    pitch.position.copy(design.pitchPos);
    head.add(pitch);
    if (design.pitch) pitch.add(mk(design.pitch));
    recoil = new THREE.Group();
    pitch.add(recoil);
    if (design.recoil) recoil.add(mk(design.recoil));
  }
  const parentOf = (p: ParentId): THREE.Object3D => (p === 'head' ? head : p === 'pitch' ? pitch : p === 'recoil' ? recoil : root) ?? root;
  const parts: PartInst[] = design.parts.map((p) => {
    const m = mk(p.geo, p.shadow ?? false);
    m.position.copy(p.pos);
    if (p.rot) m.rotation.copy(p.rot);
    parentOf(p.parent).add(m);
    return { obj: m, anim: p.anim, q0: m.quaternion.clone(), p0: m.position.clone(), angle: Math.random() * 6 };
  });
  const muzzle = new THREE.Object3D();
  muzzle.position.copy(design.muzzle);
  parentOf(design.muzzleParent).add(muzzle);
  let crown = muzzle;
  if (design.crown) {
    crown = new THREE.Object3D();
    crown.position.copy(design.crown);
    parentOf(design.crownParent).add(crown);
  }
  return {
    design, root, meshes, head, pitch, recoil, muzzle, crown, parts, st, yaw: 0, pitchA: 0,
    emitAcc: design.emitters.map(() => Math.random()), ventAcc: 0,
  };
}

function angLerp(a: number, b: number, t: number) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

/** Drive turret aim, recoil and animated parts. */
export function animateInst(inst: TowerInst, dt: number, time: number, aimYaw: number, aimPitch: number, firing: number, active: boolean) {
  const d = inst.design;
  const k = 1 - Math.exp(-dt * 14);
  if (inst.head && d.aims) {
    if (active) inst.yaw = angLerp(inst.yaw, aimYaw - inst.root.rotation.y, k);
    inst.head.rotation.y = inst.yaw;
  }
  if (inst.pitch) {
    const target = THREE.MathUtils.clamp(aimPitch + d.pitchBias, d.pitchMin, d.pitchMax);
    if (active) inst.pitchA += (target - inst.pitchA) * k;
    else inst.pitchA += (d.pitchMin - 0.15 - inst.pitchA) * k * 0.3; // droop when disabled
    inst.pitch.rotation.x = -inst.pitchA;
  }
  if (inst.recoil) {
    const f = firing * firing;
    inst.recoil.position.z = -f * d.recoilDist;
  }
  const spd = active ? 1 : 0.08;
  for (const p of inst.parts) {
    const a = p.anim;
    switch (a.kind) {
      case 'spin':
        p.angle += ((a.speed ?? 1) + (a.fire ?? 0) * firing) * dt * spd;
        _q.setFromAxisAngle(a.axis ?? THREE.Object3D.DEFAULT_UP, p.angle);
        p.obj.quaternion.copy(p.q0).multiply(_q);
        break;
      case 'bob':
        p.obj.position.y = p.p0.y + Math.sin(time * (a.speed ?? 1) * 6.283 + p.angle) * (a.amp ?? 0.1);
        break;
      case 'pulse': {
        const s = 1 + Math.sin(time * (a.speed ?? 1) * 6.283) * (a.amp ?? 0.2) * 0.5 + firing * (a.amp ?? 0.2);
        p.obj.scale.setScalar(s);
        p.obj.position.y = p.p0.y + Math.sin(time * 1.3 + p.angle) * 0.06;
        break;
      }
      case 'stamp': {
        // ram slams down on fire, then winds back up
        const f = firing;
        const slam = f > 0.7 ? 1 : f / 0.7;
        p.obj.position.y = p.p0.y - (a.amp ?? 0.5) * slam * slam + Math.sin(time * 1.5) * 0.02;
        break;
      }
    }
  }
}

export interface Preview extends THREE.Group { userData: { update(dt: number, time: number): void; design: TowerDesign } }

/** Standalone animated model for the Arcane Forge UI. Call `group.userData.update(dt, time)` each frame. */
export function buildTowerPreview(recipe: Recipe, level = 1, specs: readonly string[] = []): Preview {
  const inst = instantiate(designTower(recipe, level, specs), undefined, false);
  { const l = Math.max(1, Math.min(10, Math.round(level))); inst.st.lv = (l - 5) * 0.09 + (l >= 7 ? 0.25 : 0); }
  const g = inst.root as Preview;
  g.userData.design = inst.design;
  g.userData.update = (dt: number, time: number) => {
    uTime.value = time;
    animateInst(inst, dt, time, Math.sin(time * 0.6) * 0.9, 0.15 + Math.sin(time * 0.9) * 0.15, Math.max(0, Math.sin(time * 3)) ** 8, true);
  };
  return g;
}

export class TowerRenderer {
  private engine: Engine;
  readonly group = new THREE.Group();
  private insts = new Map<number, TowerInst>();
  private seen = new Set<number>();
  private sparks = new SpritePool(700, true, 0.6);
  private smoke = new SpritePool(360, false, 0.9, 'smoke');
  private halos = new SpritePool(256, true, 1.0);
  private selRing = makeRing(new THREE.Color(1.0, 0.75, 0.32).multiplyScalar(1.6), { fill: 0.35, edge: 0.12 });
  private hovRing = makeRing(new THREE.Color(0.9, 0.85, 0.7), { fill: 0.15, edge: 0.08 });
  private rangeRing = makeRing(new THREE.Color(0.9, 0.8, 0.55), { fill: 0.16, edge: 0.18 });
  private ghostRing = makeRing(new THREE.Color(0.4, 1.0, 0.6), { fill: 0.2, edge: 0.18 });
  private ghost: TowerInst | null = null;
  private ghostKey = '';
  private selected: number | null = null;
  private hover: number | null = null;
  private rangeId: number | null = null;
  private towers: Tower[] = [];
  private shadows: boolean;

  constructor(engine: Engine) {
    this.engine = engine;
    this.shadows = engine.renderer.shadowMap.enabled;
    this.group.name = 'towers';
    engine.scene.add(this.group);
    this.sparks.gravity = 6;
    this.sparks.drag = 0.92;
    this.smoke.gravity = -0.5;
    this.smoke.drag = 0.97;
    this.smoke.windX = 0.7;
    this.smoke.alpha = 0.7;
    this.group.add(this.halos.sprite, this.sparks.sprite, this.smoke.sprite, this.selRing.mesh, this.hovRing.mesh, this.rangeRing.mesh, this.ghostRing.mesh);
    this.selRing.mesh.visible = this.hovRing.mesh.visible = this.rangeRing.mesh.visible = this.ghostRing.mesh.visible = false;
  }

  sync(towers: Tower[], dt: number, time: number): void {
    uTime.value = time;
    this.towers = towers;
    this.seen.clear();
    for (const t of towers) {
      this.seen.add(t.id);
      let inst = this.insts.get(t.id);
      const lv = Math.max(1, Math.min(10, Math.round(t.level)));
      const key = designKey(t.recipe, lv, t.specs);
      if (inst && inst.design.key !== key) {
        const keep = { yaw: inst.yaw, pitchA: inst.pitchA };
        this.remove(t.id);
        inst = this.add(t);
        inst.yaw = keep.yaw; inst.pitchA = keep.pitchA;
        this.burst(t.x, t.y + inst.design.height * 0.5, t.z, ELEMENTS[t.recipe.element].glow, 40, 4);
      }
      if (!inst) inst = this.add(t);
      inst.root.position.set(t.x, t.y, t.z);
      const st = inst.st;
      st.heat = Math.min(1, Math.max(0, t.heat / 100));
      st.over = t.overclock ? 1 : 0;
      st.disabled = t.disabled > 0 ? 1 : 0;
      st.fire = Math.max(0, Math.min(1, t.firing));
      st.lv = (lv - 5) * 0.09 + (lv >= 7 ? 0.25 : 0);
      st.sel = t.id === this.selected ? 1 : t.id === this.hover ? 0.5 : 0;
      animateInst(inst, dt, time, t.aimYaw, t.aimPitch, st.fire, !st.disabled);
      inst.root.updateMatrixWorld(true);
      this.effects(inst, dt);
    }
    for (const id of [...this.insts.keys()]) if (!this.seen.has(id)) this.remove(id);
    // crown halos: one soft additive glow per tower in its element colour (reads at max zoom-out)
    let hi = 0;
    for (const t of towers) {
      const inst = this.insts.get(t.id);
      if (!inst || hi >= this.halos.n) continue;
      inst.crown.getWorldPosition(_v);
      const st = inst.st;
      const k = st.disabled ? 0.15 + 0.15 * Math.random() : 0.5 + 0.12 * Math.sin(time * 2.2 + st.phase) + st.fire * 0.35 + st.over * 0.15;
      const evo = inst.design.evolution ? 1 : 0;
      _c.setHex(ELEMENTS[t.recipe.element].color).multiplyScalar(k * (0.65 + t.level * 0.07 + evo * 0.3));
      this.halos.set(hi++, _v.x, _v.y, _v.z, 2.2 + t.level * 0.14 + st.fire * 0.8 + evo * 1.4, _c, 1);
      if (evo && hi < this.halos.n) {
        // evolutions get a wide gold corona behind the element glow
        _c.setRGB(1, 0.78, 0.35).multiplyScalar(0.2 + 0.06 * Math.sin(time * 1.7 + st.phase));
        this.halos.set(hi++, _v.x, _v.y, _v.z, 5.2, _c, 1);
      }
    }
    this.halos.commit(hi);
    this.sparks.update(dt);
    this.smoke.update(dt);
    this.updateRings(towers);
  }

  private add(t: Tower): TowerInst {
    const inst = instantiate(designTower(t.recipe, t.level, t.specs), undefined, this.shadows);
    // vary the masonry orientation per tower so neighbours don't look stamped (keep the front sigil visible)
    if (!inst.design.aims) inst.root.rotation.y = ((hashStr(String(t.id)) % 5) - 2) * 0.25;
    else inst.root.rotation.y = (hashStr(String(t.id)) % 8) * (Math.PI / 4) * 0.25;
    inst.yaw = t.aimYaw - inst.root.rotation.y;
    inst.root.userData.towerId = t.id;
    this.group.add(inst.root);
    this.insts.set(t.id, inst);
    return inst;
  }

  private remove(id: number) {
    const inst = this.insts.get(id);
    if (!inst) return;
    inst.root.removeFromParent();
    this.insts.delete(id);
  }

  private effects(inst: TowerInst, dt: number) {
    const d = inst.design, st = inst.st;
    const root = inst.root;
    // ambient emitters (chimney smoke, embers, sparks, bubbles)
    for (let i = 0; i < d.emitters.length; i++) {
      const e = d.emitters[i];
      inst.emitAcc[i] += e.rate * dt * (st.disabled ? 0.2 : 1);
      while (inst.emitAcc[i] >= 1) {
        inst.emitAcc[i] -= 1;
        _v.copy(e.pos).applyMatrix4(root.matrixWorld);
        _c.setHex(e.color);
        const r = Math.random;
        switch (e.kind) {
          case 'smoke': this.smoke.emit(_v.x + (r() - 0.5) * 0.2, _v.y, _v.z + (r() - 0.5) * 0.2, (r() - 0.5) * 0.3, 0.9 + r() * 0.4, (r() - 0.5) * 0.3, 3.2, 0.5, _c.multiplyScalar(0.8), 3.5); break;
          case 'ember': this.sparks.emit(_v.x, _v.y, _v.z, (r() - 0.5) * 0.8, 1.5 + r() * 1.5, (r() - 0.5) * 0.8, 1.2, 0.09, _c.multiplyScalar(4), -0.5); break;
          case 'spark': {
            const a = r() * 6.283;
            this.sparks.emit(_v.x, _v.y, _v.z, Math.cos(a) * 2.5, 1 + r() * 2, Math.sin(a) * 2.5, 0.35, 0.08, _c.multiplyScalar(6), -0.6);
            break;
          }
          case 'bubble': this.sparks.emit(_v.x + (r() - 0.5) * 0.4, _v.y, _v.z + (r() - 0.5) * 0.4, 0, 0.4 + r() * 0.3, 0, 0.9, 0.07, _c.multiplyScalar(2.5), 1.5); break;
        }
      }
    }
    // heat: sparks + heat haze smoke from vents; disabled: thick smoke + sputtering sparks
    const hot = st.heat > 0.55 ? (st.heat - 0.55) / 0.45 : 0;
    const rate = st.disabled ? 10 : hot * 14 + st.over * 3;
    if (rate > 0 && d.vents.length) {
      inst.ventAcc += rate * dt;
      while (inst.ventAcc >= 1) {
        inst.ventAcc -= 1;
        const vp = d.vents[(Math.random() * d.vents.length) | 0];
        _v.copy(vp).applyMatrix4(root.matrixWorld);
        const r = Math.random;
        if (st.disabled || r() < 0.35) {
          _c.setRGB(0.15, 0.14, 0.13);
          this.smoke.emit(_v.x + (r() - 0.5) * 0.5, _v.y, _v.z + (r() - 0.5) * 0.5, (r() - 0.5) * 0.5, 1.2 + r(), (r() - 0.5) * 0.5, 2.5, 0.7, _c, 3);
        }
        if (!st.disabled || r() < 0.2) {
          const a = r() * 6.283;
          _c.setRGB(1, 0.45 + r() * 0.3, 0.1).multiplyScalar(5);
          this.sparks.emit(_v.x, _v.y, _v.z, Math.cos(a) * 2, 2 + r() * 3, Math.sin(a) * 2, 0.6 + r() * 0.4, 0.07, _c, -0.5);
        }
      }
    }
  }

  private burst(x: number, y: number, z: number, hex: number, n: number, speed: number) {
    _c.setHex(hex).multiplyScalar(5);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, u = Math.random() * 2 - 1;
      const s = Math.sqrt(1 - u * u);
      this.sparks.emit(x, y, z, Math.cos(a) * s * speed, Math.abs(u) * speed + 1, Math.sin(a) * s * speed, 0.9, 0.12, _c, -0.3);
    }
  }

  private updateRings(towers: Tower[]) {
    const find = (id: number | null) => (id == null ? undefined : towers.find((t) => t.id === id));
    const sel = find(this.selected);
    const ring = (r: ReturnType<typeof makeRing>, t: Tower | undefined, radius: number) => {
      r.mesh.visible = !!t;
      if (t) { r.mesh.position.set(t.x, t.y + 0.1, t.z); r.set(radius); }
    };
    ring(this.selRing, sel, sel ? this.insts.get(sel.id)!.design.footprint * this.insts.get(sel.id)!.design.scale + 0.8 : 1);
    const hov = this.hover !== this.selected ? find(this.hover) : undefined;
    ring(this.hovRing, hov, hov ? this.insts.get(hov.id)!.design.footprint * this.insts.get(hov.id)!.design.scale + 0.6 : 1);
    const rt = find(this.rangeId);
    ring(this.rangeRing, rt, rt ? rt.stats.range : 1);
    if (rt) {
      _c.setHex(ELEMENTS[rt.recipe.element].glow).multiplyScalar(1.1);
      this.rangeRing.uCol.value.copy(_c);
      this.rangeRing.mesh.position.y = rt.y + 0.3;
    }
  }

  setSelected(id: number | null): void { this.selected = id; }
  setHover(id: number | null): void { this.hover = id; }
  showRange(id: number | null): void { this.rangeId = id; }

  showGhost(recipe: Recipe | null, x: number, y: number, z: number, valid: boolean, range: number): void {
    if (!recipe) {
      if (this.ghost) this.ghost.root.visible = false;
      this.ghostRing.mesh.visible = false;
      return;
    }
    const key = recipeKey(recipe);
    if (!this.ghost || this.ghostKey !== key) {
      if (this.ghost) this.ghost.root.removeFromParent();
      this.ghost = instantiate(designTower(recipe, 1), ghostMaterial(), false);
      this.ghost.root.traverse((o) => { (o as THREE.Mesh).renderOrder = 8; });
      this.ghostKey = key;
      this.group.add(this.ghost.root);
    }
    this.ghost.root.visible = true;
    this.ghost.root.position.set(x, y, z);
    const t = this.engine.time.value;
    animateInst(this.ghost, 0.016, t, t * 0.8, 0.1, 0, true);
    uGhostValid.value = valid ? 1 : 0;
    this.ghostRing.mesh.visible = true;
    this.ghostRing.mesh.position.set(x, y + 0.3, z);
    this.ghostRing.set(range);
    this.ghostRing.uCol.value.setRGB(valid ? 0.4 : 1.0, valid ? 1.0 : 0.25, valid ? 0.6 : 0.2);
  }

  muzzleWorld(id: number, out: THREE.Vector3): THREE.Vector3 {
    const inst = this.insts.get(id);
    if (!inst) {
      const t = this.towers.find((tt) => tt.id === id);
      return t ? out.set(t.x, t.y + t.muzzleY, t.z) : out;
    }
    inst.muzzle.updateWorldMatrix(true, false);
    return inst.muzzle.getWorldPosition(out);
  }

  /** Root object of a tower (for picking / outlines); null if unknown. */
  object(id: number): THREE.Object3D | null { return this.insts.get(id)?.root ?? null; }

  dispose(): void {
    for (const id of [...this.insts.keys()]) this.remove(id);
    if (this.ghost) this.ghost.root.removeFromParent();
    this.sparks.dispose();
    this.smoke.dispose();
    this.halos.dispose();
    for (const r of [this.selRing, this.hovRing, this.rangeRing, this.ghostRing]) { r.mesh.removeFromParent(); r.material.dispose(); }
    this.group.removeFromParent();
  }
}
