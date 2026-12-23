// TowerRenderer: turns sim Towers into animated procedural models (see design.ts for the look).
import * as THREE from 'three/webgpu';
import type { Engine } from '../engine';
import type { Tower } from '../../sim/types';
import { heightReach } from '../../sim/recipe';
import type { Recipe } from '../../sim/components';
import { ELEMENTS } from '../../sim/components';
import { designTower, designKey, designCached, designCount, designJob, trimDesigns, recipeKey, type TowerDesign, type ParentId, type AnimSpec } from './design';
import { structureMaterial, ghostMaterial, uGhostValid, uTime, newState, makeRing, type StructState } from './materials';
import { SpritePool } from './particles';
import { markQuick } from '../post/ink';
import { loadKit } from './kit';
import { jobs, PRI, runNow } from '../../perf/scheduler';
import { GeoBuilder, hashStr } from './geo';
import type { MapData } from '../../sim/map';
import { drawnGround } from '../environment/ledges';
import { plinthAt, plinthGeo } from './plinth';
import { MUZZLE, type MuzzleSpec } from '../../sim/muzzles';
import { GIANT } from '../../sim/paths';
import { clusterJob, SHADOW_ONLY } from '../far';
import { Lamp } from '../lamps';
import { lightOf } from '../fx/fieldlamps';

interface PartInst { obj: THREE.Mesh; anim: AnimSpec; q0: THREE.Quaternion; p0: THREE.Vector3; angle: number; /** swing, draw: where it is now */ load?: number; selOnly: boolean; wreckOnly: boolean }
export interface TowerInst {
  /** the size it is drawn at (Tower.grown) */ grown?: number;
  /** what it throws on the ground round it */ lamp?: Lamp;
  design: TowerDesign; /** the plinth below it, and the spot it was made for */ foot?: THREE.Mesh; footAt?: string;
  root: THREE.Group;
  meshes: THREE.Mesh[];
  /** the simpler shapes, once they are made; `off`: the camera sees those */ far?: { mesh: THREE.Mesh; far: THREE.Mesh }[]; off?: boolean;
  head: THREE.Group | null; headY?: number;
  pitch: THREE.Group | null;
  recoil: THREE.Group | null;
  /** 0 just fired .. 1 ready again (Harpoon Gun) */
  load: number;
  muzzle: THREE.Object3D;
  crown: THREE.Object3D;
  parts: PartInst[];
  st: StructState;
  yaw: number;
  pitchA: number;
  emitAcc: number[];
  ventAcc: number;
  /** siege bookkeeping */
  hitPrev: number;
  wrecked: boolean;
  wispAcc: number;
  /** Spin-Up: smoothed barrel wind-up (0..1) that drives `wind` spins, and the steam accumulator */
  wind: number;
  steamAcc: number;
  /** muzzle contract (src/sim/muzzles.ts): the sim already turns the turret at its rig rate and spawns at
   * the tip of this exact pose, so the model follows t.aimYaw / t.aimPitch 1:1 (no extra smoothing or bias) */
  rig?: MuzzleSpec;
}

const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _d = new THREE.Vector3();
const _c = new THREE.Color();
const _hsl = { h: 0, s: 0, l: 0 };
/** Push a colour to full saturation at mid lightness (pale element colours would bloom to white). */
function saturate(c: THREE.Color): THREE.Color {
  c.getHSL(_hsl);
  return c.setHSL(_hsl.h, Math.max(_hsl.s, 0.85), Math.min(_hsl.l, 0.55));
}

/** Build the object hierarchy for a design. `mat` overrides the material (ghost). */
export function instantiate(design: TowerDesign, mat?: THREE.Material, shadows = true): TowerInst {
  const material = mat ?? structureMaterial();
  const st = newState();
  st.outline = 1;
  const root = new THREE.Group();
  root.scale.setScalar(design.scale);
  const meshes: THREE.Mesh[] = [];
  const mk = (g: THREE.BufferGeometry, cast = true) => {
    const m = new THREE.Mesh(g, material);
    m.castShadow = shadows && cast;
    m.receiveShadow = shadows;
    m.userData.st = st; m.userData.big = cast;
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
    if (p.selOnly || p.wreckOnly) m.visible = false;
    return { obj: m, anim: p.anim, q0: m.quaternion.clone(), p0: m.position.clone(), angle: Math.random() * 6, selOnly: !!p.selOnly, wreckOnly: !!p.wreckOnly };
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
    design, root, meshes, head, pitch, recoil, muzzle, crown, parts, st, yaw: 0, pitchA: 0, load: 1,
    emitAcc: design.emitters.map(() => Math.random()), ventAcc: 0, hitPrev: 0, wrecked: false, wispAcc: 0, wind: 0, steamAcc: 0,
  };
}

/** A tower's simpler shape: the sun's shadow map always draws it, the camera from afar. Vertices are merged on a grid of FAR_STEP metres */
const WINDOW = new THREE.Color(1, 0.5, 0.16);
const FAR_STEP = 0.2, FAR_PX = 3.5;
const plain = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry | null>();
export function* plainJob(list: THREE.BufferGeometry[], scale: number): Generator<void, void> {
  for (const g of list) {
    if (plain.has(g)) continue;
    const f = yield* clusterJob(g, FAR_STEP / scale, 0.25);
    plain.set(g, f); if (f) g.addEventListener('dispose', () => f.dispose());
    yield;
  }
}
/** hangs the simpler shapes below the full ones; both take turns by layer (render/far.ts) */
export function addPlain(inst: TowerInst): void {
  inst.far = [];
  for (const mesh of inst.meshes.slice()) {
    const g = plain.get(mesh.geometry); if (!g || !mesh.userData.big) continue;
    const far = new THREE.Mesh(g, mesh.material);
    far.castShadow = mesh.castShadow; far.receiveShadow = mesh.receiveShadow; far.userData.st = inst.st; far.layers.set(SHADOW_ONLY);
    mesh.castShadow = false; mesh.userData.cast = false; mesh.add(far); inst.meshes.push(far); inst.far.push({ mesh, far });
  }
}
const showPlain = (inst: TowerInst, off: boolean): void => { inst.off = off; for (const { mesh, far } of inst.far!) { mesh.layers.mask = off ? 0 : 1; far.layers.mask = (off ? 1 : 0) | (1 << SHADOW_ONLY); } };

/** The renderer holds on to what it made for a mesh until the mesh says it is done. The last few dozen say nothing yet:
 *  with nothing left to draw, their shader would be thrown away too and built again for the next tower */
function retire(old: THREE.Mesh[], inst: TowerInst): void {
  old.push(...inst.meshes);
  while (old.length > 64) (old.shift() as unknown as THREE.EventDispatcher<{ dispose: object }>).dispatchEvent({ type: 'dispose' });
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
    if (active) inst.yaw = angLerp(inst.yaw, aimYaw - inst.root.rotation.y, inst.rig ? 1 : k); // aim hook: 1:1 with the sim rig
    inst.head.rotation.y = inst.yaw;
  }
  if (inst.pitch) {
    const r = inst.rig; // aim hook: the sim's pitch is already the clamped barrel elevation (mortar: launch angle)
    const target = r ? THREE.MathUtils.clamp(aimPitch, r.pitchMin, r.pitchMax) : THREE.MathUtils.clamp(aimPitch + d.pitchBias, d.pitchMin, d.pitchMax);
    if (active) inst.pitchA += (target - inst.pitchA) * (r ? 1 : k);
    else inst.pitchA += (d.pitchMin - 0.15 - inst.pitchA) * k * 0.3; // droop when disabled
    inst.pitch.rotation.x = -inst.pitchA;
  }
  if (inst.recoil) {
    // a siege gun is thrown back hard and creeps forward again while the next orb comes up
    const wait = d.creep && inst.load < 1 ? 1 - inst.load : 0, f = d.creep ? Math.max(firing * firing, 0.8 * wait) : firing * firing;
    inst.recoil.position.z = -f * d.recoilDist;
    if (d.creep && inst.head) {
      // the whole carriage hops off its bed with the shot, comes down, and the barrel sinks to be loaded and lifts again to its mark
      const jump = Math.max(0, Math.sin(Math.min(1, (1 - firing) * 1.35) * Math.PI)) * (firing > 0 ? 1 : 0);
      inst.head.position.y = (inst.headY ??= inst.head.position.y) + 0.5 * jump;
      if (inst.pitch) inst.pitch.rotation.x += 0.55 * Math.sin(Math.PI * Math.min(1, wait * 1.15)) ** 2;
    }
  }
  const spd = active ? 1 : 0.08;
  for (const p of inst.parts) {
    const a = p.anim;
    switch (a.kind) {
      case 'spin':
        p.angle += ((a.speed ?? 1) + (a.fire ?? 0) * firing + (a.wind ?? 0) * inst.wind) * dt * spd;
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
      case 'swing': case 'draw': { // down in one blow, up again as the winch turns; it trembles where it stops
        const a0 = a.amp ?? 0, a1 = a.rise ?? 0, f = inst.load * inst.load * (3 - 2 * inst.load), to = a0 + (a1 - a0) * f;
        p.load = p.load === undefined ? to : p.load + (to - p.load) * (1 - Math.exp(-dt * 24));
        if (a.kind === 'draw') p.obj.scale.y = Math.max(0.1, p.load);
        else p.obj.rotation.x = p.load + 0.09 * firing * firing * Math.sin(time * 44);
        break;
      }
      case 'load': {
        const f = Math.max(0, (inst.load - 0.3) / 0.7);
        p.obj.visible = f > 0;
        p.obj.position.z = p.p0.z - (a.amp ?? 1) * (1 - f) * (1 - f);
        if (a.rise) p.obj.position.y = p.p0.y + a.rise * (1 - f) * (1 - f);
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
  const g = inst.root as Preview, d0 = inst.design;
  g.userData.design = inst.design;
  g.userData.update = (dt: number, time: number) => {
    uTime.value = time;
    { const c = time % 7; inst.wind = c < 2 ? c / 2 : c < 6 ? 1 : 7 - c; inst.st.heat = d0.steam.length ? 0.7 * Math.max(0, c < 6 ? (c - 2) / 4 : 7 - c) : 0; } // Spin-Up: wind up, hold, vent
    if (recipe.delivery === 'cannon') { const q = (time * 3 - Math.PI / 2) / (2 * Math.PI); inst.load = Math.min(1, (q - Math.floor(q)) * 1.3); }
    if (recipe.delivery === 'harpoon' || recipe.delivery === 'boulder' || recipe.delivery === 'spring') { const q = (time * 3 - Math.PI / 2) / (2 * Math.PI); inst.load = Math.min(1, (q - Math.floor(q)) * 1.3); inst.wind = inst.load < 1 ? 1 : 0; }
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
  private selRing = makeRing(new THREE.Color(1.0, 0.75, 0.32).multiplyScalar(1.1), { fill: 0.18, edge: 0.07 });
  private hovRing = makeRing(new THREE.Color(0.9, 0.85, 0.7).multiplyScalar(0.8), { fill: 0.08, edge: 0.05 });
  private rangeRing = makeRing(new THREE.Color(0.9, 0.8, 0.55), { fill: 0.08, edge: 0.1 });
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
    void loadKit(); // CC0 kit pieces: towers rebuild with them once loaded (design keys carry the kit version)
    this.shadows = engine.renderer.shadowMap.enabled;
    this.group.name = 'towers';
    engine.scene.add(this.group);
    this.sparks.gravity = 6;
    this.sparks.drag = 0.92;
    this.smoke.gravity = -0.5;
    this.smoke.drag = 0.97;
    this.smoke.windX = 0.7;
    this.smoke.alpha = 0.7;
    markQuick(this.halos.sprite, false); // stands where its tower stands
    this.group.add(this.halos.sprite, this.sparks.sprite, this.smoke.sprite, this.selRing.mesh, this.hovRing.mesh, this.rangeRing.mesh, this.ghostRing.mesh);
    this.selRing.mesh.visible = this.hovRing.mesh.visible = this.rangeRing.mesh.visible = this.ghostRing.mesh.visible = false;
  }

  /** Build at most one not-yet-cached design per frame: the next level of each placed tower, so a
   *  mid-wave level-up finds its geometry ready instead of hitching 30-120 ms in designTower (cold cost,
   *  see tools/structures-scenes/design-bench.mts). Runs only while no tower has fired for 1.5 s (between
   *  waves), so the build itself never lands in a fight. */
  private lastBusy = -1e9;
  private prewarm(towers: Tower[], time: number) {
    for (const inst of this.insts.values()) if (inst.st.fire > 0.01) { this.lastBusy = time; break; }
    if (this.later ? this.building.size > 0 : time - this.lastBusy < 1.5) return;
    for (const t of towers) {
      const lv = Math.max(1, Math.min(10, Math.round(t.level)));
      if (lv >= 10) continue;
      if (designCached(designKey(t.recipe, lv + 1, t.specs))) continue;
      if (this.later) this.design(t.recipe, lv + 1, t.specs, PRI.normal); else designTower(t.recipe, lv + 1, t.specs);
      return;
    }
  }

  /** the game sets this: designs are built in slices by the scheduler, and a tower keeps its old look until the new one is there */
  later = false;
  private building = new Set<string>();
  private design(r: Tower['recipe'], lv: number, specs: readonly string[] | undefined, priority: number): void {
    const key = designKey(r, lv, specs);
    if (this.building.has(key)) return;
    this.building.add(key);
    // specs is copied: the sim may add to it while the job runs
    void jobs.add('tower design', () => designJob({ ...r, mods: [...r.mods] }, lv, [...(specs ?? [])]), { priority }).done.then(() => { if (designCached(key)) this.building.delete(key); }); // one that failed is not tried every frame
  }

  /** Warm the level-1 designs of blueprints the player can place (call at run start / on blueprint change). */
  prewarmBlueprints(recipes: readonly Tower['recipe'][]) {
    for (const r of recipes) designTower(r, 1);
  }

  sync(towers: Tower[], dt: number, time: number): void {
    uTime.value = time;
    this.towers = towers;
    this.prewarm(towers, time);
    this.seen.clear();
    for (const t of towers) {
      this.seen.add(t.id);
      let inst = this.insts.get(t.id);
      const lv = Math.max(1, Math.min(10, Math.round(t.level)));
      const key = designKey(t.recipe, lv, t.specs);
      if (inst && inst.design.key !== key && this.later && !designCached(key)) this.design(t.recipe, lv, t.specs, PRI.now);
      else if (inst && inst.design.key !== key) {
        const keep = { yaw: inst.yaw, pitchA: inst.pitchA, key: inst.design.key };
        this.remove(t.id);
        inst = this.add(t);
        inst.yaw = keep.yaw; inst.pitchA = keep.pitchA;
        // level / spec / evolution change (not just the kit arriving): celebrate
        if (keep.key.split('#k')[0] !== key.split('#k')[0]) this.burst(t.x, t.y + inst.design.height * 0.5, t.z, ELEMENTS[t.recipe.element].glow, 40, 4);
      }
      if (!inst) inst = this.add(t);
      inst.root.position.set(t.x, t.y, t.z); this.footing(inst, t);
      if (inst.grown !== (t.grown ?? 0)) { inst.grown = t.grown ?? 0; inst.root.scale.setScalar(inst.design.scale * (1 + 0.35 * Math.min(1, inst.grown / (GIANT.step * GIANT.most)))); } // a Lone Giant
      this.look(inst);
      const st = inst.st;
      this.siege(inst, t, dt, time);
      const venting = (t.vent ?? 0) > 0;
      // Spin-Up: the barrels glow with spin heat, stay red while they vent, and coast to a crawl
      st.heat = Math.min(1, Math.max(0, t.heat / 100, (t.spinHeat ?? 0) / 145, venting ? 0.7 * Math.min(1, t.vent!) : 0));
      if (t.stats.spinup) inst.wind += ((venting ? 0 : t.spin ?? 0) - inst.wind) * Math.min(1, dt * (venting ? 5 : 8));
      if (t.recipe.delivery === 'harpoon' || t.recipe.delivery === 'boulder' || t.recipe.delivery === 'spring') { // the winch turns until the next one lies ready
        inst.load = 1 - Math.min(1, Math.max(0, t.cooldown) * Math.max(0.05, t.stats.rate * (t.overclock ? 2 : 1)));
        inst.wind += ((inst.load < 1 && !t.disabled ? 1 : 0) - inst.wind) * Math.min(1, dt * 6);
      } else if (t.recipe.delivery === 'cannon') { // the next orb rises in the barrel: when it glows at the mouth, the gun is ready
        inst.load = 1 - Math.min(1, Math.max(0, t.cooldown) * Math.max(0.05, t.stats.rate * (t.overclock ? 2 : 1)));
      }
      if (inst.lamp) inst.lamp.intensity = inst.wrecked || t.disabled > 0 ? 0 : 24 + lv + (t.overclock ? 5 : 0);
      st.over = t.overclock ? 1 : 0;
      st.disabled = t.disabled > 0 ? 1 : 0;
      st.fire = Math.max(0, Math.min(1, t.firing));
      st.lv = (lv - 5) * 0.09 + (lv >= 7 ? 0.25 : 0);
      st.sel = t.id === this.selected ? 1 : t.id === this.hover ? 0.5 : 0;
      if (!inst.wrecked) animateInst(inst, dt, time, t.aimYaw, t.aimPitch, st.fire, !st.disabled);
      const focus = !inst.wrecked && (t.id === this.selected || t.id === this.hover);
      for (const p of inst.parts) if (p.selOnly) p.obj.visible = focus;
      inst.root.updateMatrixWorld(true);
      this.effects(inst, dt);
      if (venting && !inst.wrecked) this.steam(inst, dt);
    }
    for (const id of [...this.insts.keys()]) if (!this.seen.has(id)) this.remove(id);
    this.trim(towers);
    // crown halos: one soft additive glow per tower in its element colour (reads at max zoom-out)
    let hi = 0;
    for (const t of towers) {
      const inst = this.insts.get(t.id);
      if (!inst || inst.wrecked || hi >= this.halos.n) continue;
      inst.crown.getWorldPosition(_v);
      const st = inst.st;
      const k = st.disabled ? 0.15 + 0.15 * Math.random() : 0.5 + 0.12 * Math.sin(time * 2.2 + st.phase) + st.fire * 0.35 + st.over * 0.15;
      const evo = inst.design.evolution ? 1 : 0;
      // element-tinted (fully saturated) and capped so the crown halo reads as colour, never a white blob
      saturate(_c.setHex(ELEMENTS[t.recipe.element].color)).multiplyScalar(Math.min(0.55, k * (0.32 + t.level * 0.02 + evo * 0.08)));
      this.halos.set(hi++, _v.x, _v.y, _v.z, 1.8 + t.level * 0.1 + st.fire * 0.6 + evo * 1.0, _c, 1);
      if (evo && hi < this.halos.n) {
        // evolutions get a wide gold corona behind the element glow
        _c.setRGB(1, 0.78, 0.35).multiplyScalar(0.12 + 0.04 * Math.sin(time * 1.7 + st.phase));
        this.halos.set(hi++, _v.x, _v.y, _v.z, 3.6, _c, 1);
      }
    }
    this.halos.commit(hi);
    this.sparks.update(dt);
    this.smoke.update(dt);
    this.updateRings(towers);
  }

  /** the ground towers stand on */ map: MapData | null = null;
  /** where the ground falls away under a tower, its plinth goes on down to it */
  /** the plinth under a tower on a slope, made for its place and size; it stays put when the tower turns */
  private footing(inst: TowerInst, t: Tower) {
    const k = inst.root.scale.x, at = `${t.x},${t.y},${t.z},${k}`;
    if (this.map && inst.footAt !== at) {
      inst.footAt = at; inst.foot?.removeFromParent(); inst.foot?.geometry.dispose(); inst.foot = undefined;
      const ground = drawnGround(this.map), r = 1.8 * k, p = plinthAt(ground, t.x, t.y, t.z, r);
      if (p) { const f = inst.foot = new THREE.Mesh(plinthGeo(ground, t.x, t.y, t.z, r, p), structureMaterial()); f.scale.setScalar(1 / k); f.position.y = -p.deep / k; f.castShadow = false; f.receiveShadow = this.shadows; f.userData.st = inst.st; inst.root.add(f); }
    }
    if (inst.foot) inst.foot.rotation.y = -inst.root.rotation.y;
  }

  private add(t: Tower): TowerInst {
    const inst = instantiate(designTower(t.recipe, t.level, t.specs), undefined, this.shadows);
    inst.rig = MUZZLE[t.recipe.delivery]; // aim / muzzle hook (src/sim/muzzles.ts)
    // vary the masonry orientation per tower so neighbours don't look stamped (keep the front sigil visible)
    if (!inst.design.aims) inst.root.rotation.y = ((hashStr(String(t.id)) % 5) - 2) * 0.25;
    else inst.root.rotation.y = (hashStr(String(t.id)) % 8) * (Math.PI / 4) * 0.25;
    // area-tower hook (src/sim/muzzles-area.ts, facing 'body'): the kennel's door faces the road the sim picked
    if (t.recipe.delivery === 'summon') inst.root.rotation.y = t.aimYaw;
    inst.yaw = t.aimYaw - inst.root.rotation.y;
    inst.root.userData.towerId = t.id;
    this.group.add(inst.root);
    if (this.engine.post) { // its furnace, runes and windows light the ground and the air round it (Low goes without)
      const l = inst.lamp = new Lamp(0xffffff, 0, 15, 1.7); l.hollow = 2.2; l.position.set(0, 3 / inst.design.scale, 0); lightOf(t.recipe.element, l.color).lerp(WINDOW, 0.3); inst.root.add(l);
    }
    this.insts.set(t.id, inst);
    return inst;
  }

  private making = false;
  private look(inst: TowerInst): void {
    if (!inst.far) {
      if (inst.wrecked) return;
      const want = inst.meshes.filter((m) => m.userData.big).map((m) => m.geometry), todo = want.filter((g) => !plain.has(g));
      if (!todo.length) addPlain(inst);
      else if (!this.later) { runNow(plainJob(todo, inst.design.scale)); addPlain(inst); }
      else if (!this.making) { this.making = true; void jobs.add('tower from afar', () => plainJob(todo, inst.design.scale), { priority: PRI.normal }).done.then(() => { this.making = false; }); }
      if (!inst.far) return;
    }
    const cam = this.engine.camera, d = cam.position.distanceTo(inst.root.position), px = (FAR_STEP * this.engine.renderer.domElement.height) / (Math.max(1, d) * 2 * Math.tan((cam.fov * Math.PI) / 360));
    const off = px < FAR_PX * (inst.off ? 1.08 : 1);
    if (off !== !!inst.off) showPlain(inst, off);
  }

  private remove(id: number) {
    const inst = this.insts.get(id);
    if (!inst) return;
    inst.root.removeFromParent(); inst.foot?.geometry.dispose();
    this.insts.delete(id);
    retire(this.retired, inst);
  }
  private retired: THREE.Mesh[] = []; private oldGhosts: THREE.Mesh[] = [];
  /** the recipes in the player's hand: their first level stays ready, for the ghost under the cursor */
  rack: () => readonly Tower['recipe'][] = () => [];
  /** Models nobody will need: levels a tower has outgrown, towers that were sold. Every tower may ask for its next level too (prewarm),
   *  so those stay. Up to a megabyte each and again on the card: with 60 to spare,
   *  towers took 72 MB of it at the end of a siege, 5 in a fresh page */
  private trim(towers: Tower[]) {
    const rack = this.rack();
    if (designCount() <= towers.length * 2 + rack.length + 10) return;
    const keep = new Set<string>([...this.insts.values()].map((i) => i.design.key));
    if (this.ghost) keep.add(this.ghost.design.key);
    for (const t of towers) for (const up of [0, 1]) keep.add(designKey(t.recipe, t.level + up, t.specs));
    for (const r of rack) keep.add(designKey(r, 1));
    trimDesigns(keep, keep.size + 4);
  }

  /** Siege: hit jolt + dust, cracks/scorch + smoke wisp below half hp, slumped smouldering stump when wrecked. */
  private siege(inst: TowerInst, t: Tower, dt: number, time: number) {
    const st = inst.st, root = inst.root, d = inst.design;
    const frac = t.maxHp ? Math.max(0, (t.hp ?? t.maxHp) / t.maxHp) : 1;
    const wrecked = !!t.wrecked;
    st.dmg = frac < 0.5 ? 0.35 + (0.5 - frac) * 1.3 : 0;
    const cut = d.height * 0.4;
    if (wrecked !== inst.wrecked) {
      inst.wrecked = wrecked;
      st.wreck = wrecked ? 1 : 0;
      st.cut = wrecked ? cut : 1e4;
      // the turret head and anything perched above the stump is gone; low rings stay, frozen and dark
      if (inst.head) inst.head.visible = !wrecked;
      for (const p of inst.parts) {
        if (p.wreckOnly) p.obj.visible = wrecked;
        else if (!p.selOnly && p.obj.parent === root) p.obj.visible = !wrecked || p.p0.y < cut - 0.3;
      }
      // the wrecked material cuts the shell open along a jagged break (same meshes, same draw calls)
      const mat = structureMaterial(wrecked);
      for (const m of inst.meshes) {
        m.material = mat;
        if (m.userData.cast === undefined) m.userData.cast = m.castShadow;
        m.castShadow = wrecked ? false : m.userData.cast;
      }
      _v.set(0, cut, 0).applyMatrix4(root.matrixWorld);
      if (wrecked) this.dust(_v.x, t.y + 0.6, _v.z, 26, 2.2);
      else this.burst(_v.x, _v.y, _v.z, ELEMENTS[t.recipe.element].glow, 40, 4); // rebuilt
    }
    // slump: a fixed per-tower lean and sink while wrecked
    const h = hashStr(String(t.id));
    root.rotation.x = wrecked ? 0.03 + (h % 7) * 0.006 : 0;
    root.rotation.z = wrecked ? ((h >> 3) % 2 ? 1 : -1) * (0.03 + ((h >> 5) % 5) * 0.006) : 0;
    if (wrecked) root.position.y -= 0.1;
    // jolt on each blow
    const hit = t.hitT ?? 0;
    if (hit > 0) {
      const k = Math.min(1, hit / 0.15);
      root.position.x += Math.sin(time * 97) * 0.09 * k;
      root.position.z += Math.cos(time * 83) * 0.09 * k;
      root.rotation.x += Math.sin(time * 71) * 0.03 * k;
      if (hit > inst.hitPrev + 0.02 || inst.hitPrev <= 0) {
        const a = Math.random() * 6.283, rr = d.footprint * d.scale * 0.8;
        this.dust(t.x + Math.cos(a) * rr, t.y + 0.8 + Math.random() * 1.2, t.z + Math.sin(a) * rr, 7, 1.4);
      }
    }
    inst.hitPrev = hit;
    // smoke: thin wisp when badly damaged, heavier smouldering from a wrecked stump
    const rate = wrecked ? 4 : st.dmg > 0 ? 1.5 + st.dmg * 2 : 0;
    if (rate > 0) {
      inst.wispAcc += rate * dt;
      while (inst.wispAcc >= 1) {
        inst.wispAcc -= 1;
        const r = Math.random;
        if (wrecked) _v.set((r() - 0.5) * 1.2, cut, (r() - 0.5) * 1.2).applyMatrix4(root.matrixWorld);
        else inst.crown.getWorldPosition(_v);
        const g = wrecked ? 0.26 + r() * 0.08 : 0.2;
        _c.setRGB(g, g * 0.97, g * 0.94);
        this.smoke.emit(_v.x, _v.y, _v.z, (r() - 0.5) * 0.25, 0.5 + r() * 0.3, (r() - 0.5) * 0.25, wrecked ? 3.2 : 2.4, wrecked ? 0.5 : 0.3, _c, wrecked ? 2.2 : 1.6);
      }
    }
  }

  /** Stone dust puff plus a few pale grit flecks. */
  private dust(x: number, y: number, z: number, n: number, speed: number) {
    const r = Math.random;
    for (let i = 0; i < n; i++) {
      const a = r() * 6.283;
      const g = 0.42 + r() * 0.15;
      _c.setRGB(g, g * 0.94, g * 0.86);
      this.smoke.emit(x + (r() - 0.5) * 0.4, y + (r() - 0.5) * 0.4, z + (r() - 0.5) * 0.4, Math.cos(a) * speed * (0.4 + r()), r() * speed * 0.6, Math.sin(a) * speed * (0.4 + r()), 0.9 + r() * 0.6, 0.35 + r() * 0.25, _c, 1.8);
    }
    _c.setRGB(1, 0.85, 0.6).multiplyScalar(1.4);
    for (let i = 0; i < (n >> 2) + 2; i++) {
      const a = r() * 6.283;
      this.sparks.emit(x, y, z, Math.cos(a) * speed * 1.6, 1 + r() * 2.5, Math.sin(a) * speed * 1.6, 0.35, 0.06, _c, -2);
    }
  }

  /** Spin-Up overheat: white steam jets off the barrel jackets for the whole vent. */
  private steam(inst: TowerInst, dt: number) {
    const V = inst.design.steam, r = Math.random;
    if (!V.length) return;
    const pitched = inst.design.muzzleParent === 'recoil' && !!inst.pitch;
    const M = (pitched ? inst.pitch! : inst.design.muzzleParent === 'head' && inst.head ? inst.head : inst.root).matrixWorld;
    inst.steamAcc += dt * 46;
    while (inst.steamAcc >= 1) {
      inst.steamAcc -= 1;
      const v = V[(r() * V.length) | 0];
      _d.set(Math.sign(v.x) || r() - 0.5, 0.35, 0).transformDirection(M);
      _v.copy(v).applyMatrix4(M);
      const g = 0.72 + r() * 0.2, sp = 1.6 + r() * 1.6;
      _c.setRGB(g, g, g * 1.03);
      this.smoke.emit(_v.x, _v.y, _v.z, _d.x * sp + (r() - 0.5) * 0.5, 1.1 + r() * 1.3, _d.z * sp + (r() - 0.5) * 0.5, 0.9 + r() * 0.6, 0.34 + r() * 0.2, _c, 2.6);
    }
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
          case 'ember': this.sparks.emit(_v.x, _v.y, _v.z, (r() - 0.5) * 0.8, 1.5 + r() * 1.5, (r() - 0.5) * 0.8, 1.2, 0.09, _c.multiplyScalar(2.2), -0.5); break;
          case 'spark': {
            const a = r() * 6.283;
            this.sparks.emit(_v.x, _v.y, _v.z, Math.cos(a) * 2.5, 1 + r() * 2, Math.sin(a) * 2.5, 0.35, 0.08, _c.multiplyScalar(2.4), -0.6);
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
          _c.setRGB(1, 0.4 + r() * 0.25, 0.08).multiplyScalar(2.4);
          this.sparks.emit(_v.x, _v.y, _v.z, Math.cos(a) * 2, 2 + r() * 3, Math.sin(a) * 2, 0.6 + r() * 0.4, 0.07, _c, -0.5);
        }
      }
    }
  }

  private burst(x: number, y: number, z: number, hex: number, n: number, speed: number) {
    saturate(_c.setHex(hex)).multiplyScalar(2.4);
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
    ring(this.rangeRing, rt, rt ? rt.stats.range * heightReach(rt.y, rt.recipe.delivery) : 1);
    if (rt) {
      _c.setHex(ELEMENTS[rt.recipe.element].glow).multiplyScalar(0.75);
      this.rangeRing.uCol.value.copy(_c);
      this.rangeRing.mesh.position.y = rt.y + 0.3;
    }
  }

  setSelected(id: number | null): void { this.selected = id; }
  setHover(id: number | null): void { this.hover = id; }
  /** how high a tower stands, for what floats above it */
  topOf(id: number): number { return this.insts.get(id)?.design.height ?? 5; }
  showRange(id: number | null): void { this.rangeId = id; }

  showGhost(recipe: Recipe | null, x: number, y: number, z: number, valid: boolean, range: number): void {
    if (!recipe) {
      if (this.ghost) this.ghost.root.visible = false;
      this.ghostRing.mesh.visible = false;
      return;
    }
    const key = recipeKey(recipe);
    if (!this.ghost || this.ghostKey !== key) {
      if (this.ghost) { this.ghost.root.removeFromParent(); retire(this.oldGhosts, this.ghost); }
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
