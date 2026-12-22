// Foundry militia: armoured spearmen holding a rally point, with a war banner at each post.
import * as THREE from 'three/webgpu';
import type { Engine } from './engine';
import { markInk, INK } from './post/ink';
import type { World, Post } from '../sim/world';
import { heightAt } from '../sim/map';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { loadUnit } from './structures/kit';

// CC0 KayKit Adventurers knight (rigged, bundled clips) replaces the primitive spearman once loaded.
let knight: { scene: THREE.Group; clips: THREE.AnimationClip[]; scale: number } | null = null;
let knightV = 0;
const KNIGHT_SHOW = new Set(['1H_Sword', 'Badge_Shield', 'Knight_Helmet', 'Knight_Cape', 'Knight_ArmLeft', 'Knight_ArmRight', 'Knight_Body', 'Knight_Head', 'Knight_LegLeft', 'Knight_LegRight']);
function requestKnight(): Promise<void> {
  return loadUnit('knight').then((u) => {
    if (!u || knight) return;
    u.scene.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.visible = KNIGHT_SHOW.has(o.name);
        o.castShadow = true;
        o.frustumCulled = false; // skinned bounds don't follow the animation
      }
    });
    const box = new THREE.Box3().setFromObject(u.scene);
    knight = { scene: u.scene, clips: u.clips, scale: 2.5 / Math.max(0.1, box.max.y - box.min.y) };
    knightV++;
  });
}

interface KnightRig { mixer: THREE.AnimationMixer; acts: Record<string, THREE.AnimationAction>; cur: string; swing: number; px: number; pz: number }
function knightMesh(): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  const k = cloneSkinned(knight!.scene) as THREE.Group;
  k.scale.setScalar(knight!.scale);
  body.add(k);
  const mixer = new THREE.AnimationMixer(k);
  const acts: Record<string, THREE.AnimationAction> = {};
  for (const c of knight!.clips) acts[c.name] = mixer.clipAction(c);
  for (const n of ['1H_Melee_Attack_Stab', 'Hit_A']) if (acts[n]) { acts[n].setLoop(THREE.LoopOnce, 1); acts[n].clampWhenFinished = false; }
  acts.Idle?.play();
  g.userData.rig = { mixer, acts, cur: 'Idle', swing: 0, px: NaN, pz: NaN } as KnightRig;
  const bar = new THREE.Group(); bar.name = 'bar'; bar.position.y = 3.0;
  const bb = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.14), hpBack); bb.renderOrder = 10;
  const bf = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.14), hpFill); bf.name = 'fill'; bf.renderOrder = 11; bf.position.z = 0.001;
  bar.add(bb, bf);
  g.add(bar);
  return g;
}
/** Cross-fade the rig to clip `name` (one-shot clips restart). */
function play(r: KnightRig, name: string, fade = 0.15) {
  const a = r.acts[name];
  if (!a || r.cur === name) return;
  a.reset().fadeIn(fade).play();
  r.acts[r.cur]?.fadeOut(fade);
  r.cur = name;
}

const steel = new THREE.MeshStandardMaterial({ color: 0xc2c8d0, roughness: 0.35, metalness: 0.6 });
const darkSteel = new THREE.MeshStandardMaterial({ color: 0x7a808a, roughness: 0.45, metalness: 0.6 });
const tabard = new THREE.MeshStandardMaterial({ color: 0x4a7ad0, roughness: 0.8 });
const leather = new THREE.MeshStandardMaterial({ color: 0x4a3322, roughness: 0.9 });
const wood = new THREE.MeshStandardMaterial({ color: 0x5c4030, roughness: 0.9 });
const gold = new THREE.MeshStandardMaterial({ color: 0xd8a84a, roughness: 0.35, metalness: 0.9, emissive: 0x3a2400 });
export const flagMat = new THREE.MeshStandardMaterial({ color: 0x4a7ad0, roughness: 0.75, side: THREE.DoubleSide });
const hpBack = new THREE.MeshBasicMaterial({ color: 0x1a1010, depthTest: false, transparent: true, opacity: 0.8 });
const hpFill = new THREE.MeshBasicMaterial({ color: 0x6ad05a, depthTest: false });

// soldiers are rendered ~1.35x life size so they read next to scaled-up horde units
const S = 1.35;

function soldierMesh(): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.8, 8), leather); legs.position.y = 0.4;
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.24, 0.75, 8), steel); torso.position.y = 1.15;
  const tab = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.85, 0.5), tabard); tab.position.set(0, 1.0, 0.02);
  const pauldL = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), steel); pauldL.position.set(-0.34, 1.48, 0);
  const pauldR = pauldL.clone(); pauldR.position.x = 0.34;
  const helm = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.23, 0.36, 10), darkSteel); helm.position.y = 1.72;
  const crest = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.36), new THREE.MeshStandardMaterial({ color: 0xb02a22, roughness: 0.8 })); crest.position.y = 1.98;
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.05, 0.05), gold); visor.position.set(0, 1.74, 0.22);
  body.add(legs, torso, tab, pauldL, pauldR, helm, crest, visor);
  // shield (left) and spear (right arm group so it can thrust)
  const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.08, 14), tabard);
  shield.rotation.x = Math.PI / 2; shield.position.set(-0.42, 1.05, 0.25);
  const boss = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), gold); boss.position.set(-0.42, 1.05, 0.3);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.035, 6, 18), steel); rim.position.copy(shield.position);
  body.add(shield, boss, rim);
  const arm = new THREE.Group(); arm.name = 'arm'; arm.position.set(0.38, 1.2, 0);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.6, 6), wood); shaft.rotation.x = Math.PI / 2 - 0.25; shaft.position.z = 0.5;
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.38, 6), steel); tip.rotation.x = Math.PI / 2 - 0.25; tip.position.set(0, 0.45, 1.75);
  arm.add(shaft, tip);
  body.add(arm);
  body.traverse((o) => { (o as THREE.Mesh).castShadow = true; });
  body.scale.setScalar(S);
  // health pip bar
  const bar = new THREE.Group(); bar.name = 'bar'; bar.position.y = 3.2;
  const bb = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.14), hpBack); bb.renderOrder = 10;
  const bf = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.14), hpFill); bf.name = 'fill'; bf.renderOrder = 11; bf.position.z = 0.001;
  bar.add(bb, bf);
  g.add(bar);
  return g;
}

function bannerMesh(): THREE.Group {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 4.2, 6), wood); pole.position.y = 2.1;
  const top = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.35, 6), gold); top.position.y = 4.35;
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.3, 6), wood); bar.rotation.z = Math.PI / 2; bar.position.set(0.62, 3.95, 0);
  const geo = new THREE.PlaneGeometry(1.2, 1.7, 6, 6); geo.translate(0.62, 3.1, 0);
  const flag = new THREE.Mesh(geo, flagMat); flag.name = 'flag';
  const emblem = new THREE.Mesh(new THREE.CircleGeometry(0.26, 12), gold); emblem.position.set(0.62, 3.25, 0.02);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.6, 0.3, 8), new THREE.MeshStandardMaterial({ color: 0x77716a, roughness: 0.9 })); base.position.y = 0.15;
  g.add(pole, top, bar, flag, emblem, base);
  g.traverse((o) => { (o as THREE.Mesh).castShadow = true; });
  return g;
}

/** a post as it stands when raised: its banner and three spearmen, for the ghost under the cursor */
export function postMesh(): THREE.Group {
  const g = new THREE.Group(), banner = bannerMesh();
  banner.position.x = BANNER_X; g.add(banner);
  for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI * 2, m = soldierMesh(); m.getObjectByName('bar')!.visible = false; m.position.set(Math.sin(a) * 1.6, 0, Math.cos(a) * 1.6); g.add(m); }
  return g;
}
/** the banner stands beside the rally point */
const BANNER_X = 3.2;
interface PostView { group: THREE.Group; banner: THREE.Group; soldiers: THREE.Group[]; flagBase: Float32Array }

export class MilitiaRenderer {
  private views = new Map<number, PostView>();
  private knightV = 0;
  private lastT = NaN;
  constructor(private engine: Engine, load = true) { if (load) void requestKnight(); }
  /** the armoured model; until it is in, a plain spearman stands in */
  loadKnight(): Promise<void> { return requestKnight(); }

  private build(p: Post): PostView {
    const group = new THREE.Group();
    const banner = bannerMesh();
    group.add(banner);
    const soldiers = p.soldiers.map(() => { const m = knight ? knightMesh() : soldierMesh(); group.add(m); return m; });
    markInk(group, INK.ally);
    this.engine.scene.add(group);
    const flag = banner.getObjectByName('flag') as THREE.Mesh;
    const flagBase = Float32Array.from(flag.geometry.attributes.position.array as Float32Array);
    return { group, banner, soldiers, flagBase };
  }

  update(w: World, time: number, camera: THREE.Camera) {
    const dt = Number.isNaN(this.lastT) ? 0 : Math.min(0.1, Math.max(0, time - this.lastT));
    this.lastT = time;
    if (this.knightV !== knightV) {
      // knight arrived: rebuild every post with rigged soldiers
      this.knightV = knightV;
      for (const v of this.views.values()) this.engine.scene.remove(v.group);
      this.views.clear();
    }
    const live = new Set<number>();
    for (const p of w.posts) {
      live.add(p.id);
      let v = this.views.get(p.id);
      if (!v) { v = this.build(p); this.views.set(p.id, v); }
      // banner sits at the road edge beside the rally point
      v.banner.position.set(p.x + BANNER_X, heightAt(w.map, p.x + BANNER_X, p.z), p.z);
      const flag = v.banner.getObjectByName('flag') as THREE.Mesh;
      const pos = flag.geometry.attributes.position as THREE.BufferAttribute;
      for (let k = 0; k < pos.count; k++) {
        const bx = v.flagBase[k * 3], by = v.flagBase[k * 3 + 1];
        const f = Math.max(0, bx - 0.02);
        pos.setZ(k, Math.sin(time * 3.2 + bx * 3 + by) * 0.12 * f);
      }
      pos.needsUpdate = true;
      p.soldiers.forEach((so, k) => {
        const m = v!.soldiers[k];
        const dead = so.respawn > 0;
        m.visible = !dead;
        if (dead) return;
        m.position.set(so.x, heightAt(w.map, so.x, so.z), so.z);
        m.rotation.y = so.yaw;
        const rig = m.userData.rig as KnightRig | undefined;
        if (rig) {
          // clip choice: stab on a new swing, flinch on a hit, run when moving, else idle
          const sp = dt > 0 && !Number.isNaN(rig.px) ? Math.hypot(so.x - rig.px, so.z - rig.pz) / dt : 0;
          rig.px = so.x; rig.pz = so.z;
          const busy = (rig.cur === '1H_Melee_Attack_Stab' || rig.cur === 'Hit_A') && rig.acts[rig.cur].isRunning();
          if (so.swing > 0 && rig.swing <= 0) play(rig, '1H_Melee_Attack_Stab', 0.08);
          else if (so.hitT > 0 && !busy) play(rig, 'Hit_A', 0.08);
          else if (!busy) play(rig, sp > 0.6 ? 'Running_A' : 'Idle');
          rig.swing = so.swing;
          rig.mixer.update(dt);
        }
        const body = m.children[0];
        body.position.y = Math.abs(Math.sin(time * 9 + k)) * 0.05;
        body.rotation.z = so.hitT > 0 ? Math.sin(time * 60) * 0.06 : 0;
        const arm = body.getObjectByName('arm');
        if (arm) arm.position.z = so.swing > 0 ? Math.sin(so.swing * Math.PI) * 0.7 : 0;
        if (rig) body.position.y = 0;
        const bar = m.getObjectByName('bar')!;
        bar.visible = so.hp < so.maxHp - 1;
        bar.quaternion.copy(camera.quaternion);
        bar.quaternion.premultiply(m.quaternion.clone().invert());
        const fill = bar.getObjectByName('fill')!;
        const f = Math.max(0.001, so.hp / so.maxHp);
        fill.scale.x = f; fill.position.x = -(1 - f) / 2;
      });
    }
    for (const [id, v] of this.views) if (!live.has(id)) { this.engine.scene.remove(v.group); this.views.delete(id); }
  }
}
