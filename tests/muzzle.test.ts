// Muzzle contract checks (src/sim/muzzles.ts): the sim's barrel tip matches the modelled barrel,
// aim converges on the target, and shots leave from the tip. Render-free (rung 1 of the ladder).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { designTower } from '../src/render/structures/design';
import { instantiate, animateInst } from '../src/render/structures/towers';
import { MUZZLE, barrelLength, muzzlePose, newPose } from '../src/sim/muzzles';
import type { DeliveryId, ModId, Recipe } from '../src/sim/components';
import { GUN_BRONZE, GUN_STEEL, GUN_TABLE } from '../src/render/structures/style';
import { aimError, contrast, gameplayCamera } from '../tools/lightrender/metrics.mts';
import { World } from '../src/sim/world';
import { generateMap, canBuild, pathPoint } from '../src/sim/map';
import { ENEMY_INDEX } from '../src/sim/enemies';

const MINE: DeliveryId[] = ['bolt', 'cannon', 'beam', 'arc', 'harpoon'];
// the archetype parts rebuild the weapon (barrelLength): the contract must follow every mix of them
const MOD_SETS: ModId[][] = [[], ['giant'], ['giant', 'giant', 'multishot'], ['longshot'], ['rail'], ['spinup'], ['longshot', 'longshot', 'giant'],
  ['longshot', 'rail'], ['spinup', 'rail', 'longshot'], ['pierce', 'spinup', 'serrated']];
const mat = new THREE.MeshBasicMaterial();
const pose = newPose;

test('muzzle contract matches the modelled barrel tip at every level (kit loaded, as in the game)', async () => {
  const { useNodeAssets } = await import('../tools/structures-scenes/node-assets.mts');
  await useNodeAssets(THREE);
  for (const d of MINE) for (const lv of [1, 3, 5, 8, 10]) for (const mods of MOD_SETS) {
    const r: Recipe = { delivery: d, element: 'fire', mods, when: 'none', what: 'recast' };
    const inst = instantiate(designTower(r, lv), mat, false);
    inst.root.position.set(10, 2, -5); inst.root.rotation.y = 0.4;
    const yaw = 0.9, pitch = d === 'cannon' ? 0.8 : 0.3;
    if (inst.head) inst.head.rotation.y = yaw - 0.4;
    if (inst.pitch) inst.pitch.rotation.x = -pitch;
    inst.root.updateMatrixWorld(true);
    const v = inst.muzzle.getWorldPosition(new THREE.Vector3());
    const o = muzzlePose(MUZZLE[d]!, lv, mods, 10, 2, -5, yaw, pitch, pose());
    const err = v.distanceTo(new THREE.Vector3(o.x, o.y, o.z));
    assert.ok(err < 0.02, `${d} L${lv} [${mods}] tip off by ${err.toFixed(3)} m (model ${v.toArray().map((n) => n.toFixed(2))} vs contract ${[o.x, o.y, o.z].map((n) => n.toFixed(2))})`);
  }
});

// ---- the sim side: aim converges, shots leave the tip along the barrel
function setup(d: DeliveryId, mods: ModId[] = []) {
  const w = new World(generateMap(3), 3);
  const P = { x: 0, z: 0, tx: 0, tz: 0 };
  pathPoint(w.map.paths[0], 60, P);
  let spot: { x: number; z: number } | null = null;
  for (let off = 7; off < 14 && !spot; off += 0.5) for (const sg of [1, -1]) {
    const x = P.x - P.tz * off * sg, z = P.z + P.tx * off * sg;
    if (canBuild(w.map, x, z)) { spot = { x, z }; break; }
  }
  assert.ok(spot, 'found a build spot');
  const t = w.placeTower({ delivery: d, element: 'fire', mods, when: 'none', what: 'recast' }, spot!.x, spot!.z);
  const e = w.spawn(ENEMY_INDEX.goblin, 0, 0, 1e4, 60);
  return { w, t, e };
}

test('turret aim turns at the rig rate and converges on its target', () => {
  for (const d of ['bolt', 'cannon', 'arc', 'harpoon'] as DeliveryId[]) {
    const { w, t, e } = setup(d);
    t.cooldown = 99; t.aimTarget = e; // traverse only, no shots
    t.aimYaw = Math.atan2(w.eX[e] - t.x, w.eZ[e] - t.z) + 2.5;
    const rate = MUZZLE[d]!.yawRate, dt = 1 / 60;
    let prev = t.aimYaw, maxStep = 0;
    for (let k = 0; k < 120; k++) { w.tick(dt); let st = Math.abs(t.aimYaw - prev); st = Math.min(st, Math.PI * 2 - st); maxStep = Math.max(maxStep, st); prev = t.aimYaw; }
    let err = t.aimYaw - Math.atan2(w.eX[e] - t.x, w.eZ[e] - t.z); err -= Math.round(err / (Math.PI * 2)) * Math.PI * 2;
    assert.ok(Math.abs(err) < 0.05, `${d} yaw converged (err ${err.toFixed(3)})`);
    assert.ok(maxStep <= rate * dt + 1e-9, `${d} turns at most ${rate} rad/s (step ${maxStep.toFixed(4)})`);
  }
});

test('shots, beams and arcs leave the barrel tip along the barrel (aimError ~ 0)', () => {
  for (const d of MINE) {
    const { w, t } = setup(d);
    let done = false;
    for (let k = 0; k < 600 && !done; k++) {
      const before = w.projectiles.filter((p) => p.active).length;
      w.tick(1 / 60);
      const ev = w.drain().events;
      const tip = muzzlePose(MUZZLE[d]!, t.level, t.recipe.mods, t.x, t.y, t.z, t.aimYaw, t.aimPitch, newPose());
      const at = (x: number, y: number, z: number, what: string) => assert.ok(Math.hypot(x - tip.x, y - tip.y, z - tip.z) < 1e-3 * 5, `${d} ${what} at the tip (${[x, y, z].map((n) => n.toFixed(2))} vs ${[tip.x, tip.y, tip.z].map((n) => n.toFixed(2))})`);
      if (d === 'beam' && w.beams.length) {
        const b = w.beams[0];
        at(b.x0, b.y0, b.z0, 'beam');
        const err = aimError(new THREE.Vector3(tip.px, tip.py, tip.pz), new THREE.Vector3(tip.dx, tip.dy, tip.dz), new THREE.Vector3(b.x1, b.y1, b.z1));
        if (k > 60) { assert.ok(err < 0.03, `beam lens points at its target (${err.toFixed(3)} rad)`); done = true; }
        continue;
      }
      const arc = ev.find((x) => x.t === 'arc' && x.hop === 0);
      if (arc && arc.t === 'arc') { at(arc.x0, arc.y0, arc.z0, 'arc'); const yawErr = Math.abs(Math.atan2(arc.x1 - t.x, arc.z1 - t.z) - t.aimYaw); assert.ok(Math.min(yawErr, Math.PI * 2 - yawErr) < 1e-3, 'prong yawed at its target'); done = true; }
      const hp = ev.find((x) => x.t === 'harpoon');
      if (hp && hp.t === 'harpoon') {
        at(hp.x0, hp.y0, hp.z0, 'harpoon');
        const err = aimError(new THREE.Vector3(tip.x, tip.y, tip.z), new THREE.Vector3(tip.dx, tip.dy, tip.dz), new THREE.Vector3(hp.x1, hp.y1, hp.z1));
        assert.ok(err < 0.03, `the harpoon flies along the barrel (${err.toFixed(3)} rad)`); done = true; continue;
      }
      const mz = ev.find((x) => x.t === 'muzzle');
      const ps = w.projectiles.filter((p) => p.active);
      if (mz && mz.t === 'muzzle' && ps.length > before) {
        at(mz.x, mz.y, mz.z, 'muzzle flash');
        const p = ps[ps.length - 1];
        // back the projectile up to its spawn (it may have moved this tick)
        const vy0 = p.vy + (d === 'cannon' ? 28 * p.age : 0);
        at(p.x - p.vx * p.age, p.y - (p.vy + vy0) / 2 * p.age, p.z - p.vz * p.age, 'projectile spawn');
        const ang = new THREE.Vector3(tip.dx, tip.dy, tip.dz).angleTo(new THREE.Vector3(p.vx, vy0, p.vz));
        assert.ok(ang < 0.02, `${d} leaves along the barrel (${ang.toFixed(4)} rad) dir ${[tip.dx, tip.dy, tip.dz].map((n) => n.toFixed(2))} v ${[p.vx, vy0, p.vz].map((n) => n.toFixed(2))} pitch ${t.aimPitch.toFixed(2)}`);
        if (d === 'cannon') assert.ok(t.aimPitch > 0.6, `mortar lobs high (${t.aimPitch.toFixed(2)} rad)`);
        done = true;
      }
    }
    assert.ok(done, `${d} fired`);
  }
});

test('archetype guns: longer barrels, and every instant round leaves the tip straight along the barrel', () => {
  const len = (mods: ModId[]) => barrelLength(MUZZLE.bolt!, mods);
  assert.ok(len(['longshot']) > 1.8 * len([]), 'a sniper barrel is nearly twice as long');
  assert.ok(len(['longshot']) > len(['rail']) && len(['rail']) > len(['spinup']) && len(['spinup']) > len([]));
  for (const mods of [['longshot'], ['rail'], ['longshot', 'rail'], ['longshot', 'spinup'], ['spinup', 'rail']] as ModId[][]) {
    const { w, t } = setup('bolt', mods);
    let shots = 0, last = { x1: NaN, z1: NaN };
    for (let k = 0; k < 900 && shots < 5; k++) {
      w.tick(1 / 60);
      for (const ev of w.drain().events) {
        if (ev.t !== 'tracer') continue;
        const tip = muzzlePose(MUZZLE.bolt!, t.level, mods, t.x, t.y, t.z, t.aimYaw, t.aimPitch, newPose());
        if (shots > 0 && ev.x0 === last.x1 && ev.z0 === last.z1) continue; // a rail's second leg, along the ground behind the target
        shots++; last = ev;
        assert.ok(Math.hypot(ev.x0 - tip.x, ev.y0 - tip.y, ev.z0 - tip.z) < 5e-3, `[${mods}] tracer starts at the tip`);
        const err = aimError(new THREE.Vector3(tip.x, tip.y, tip.z), new THREE.Vector3(tip.dx, tip.dy, tip.dz), new THREE.Vector3(ev.x1, ev.y1, ev.z1));
        assert.ok(err < 0.02, `[${mods}] tracer runs along the barrel (aimError ${err.toFixed(4)} rad)`);
      }
    }
    assert.equal(shots, 5, `[${mods}] fired`);
  }
});

test('a foe standing inside a long barrel is still shot forwards', () => {
  const { w, t, e } = setup('bolt', ['longshot', 'rail']);
  w.eSpeed[e] = 0;
  w.eX[e] = t.x + 2.4; w.eZ[e] = t.z;
  let hit = false;
  for (let k = 0; k < 300 && !hit; k++) {
    w.eX[e] = t.x + 2.4; w.eZ[e] = t.z;
    w.tick(1 / 60);
    for (const ev of w.drain().events) if (ev.t === 'tracer') { hit = true; assert.ok(ev.x1 > ev.x0, 'the round flies outwards'); }
  }
  assert.ok(hit && w.eHp[e] < w.eMaxHp[e], 'and it connects');
});

test('the archetype silhouettes read at the gameplay camera, and Spin-Up turns, coasts and vents', () => {
  const build = (mods: ModId[]) => instantiate(designTower({ delivery: 'bolt', element: 'fire', mods, when: 'none', what: 'recast' }, 1), mat, false);
  const cam = gameplayCamera();
  const reach = (mods: ModId[]) => {
    const i = build(mods);
    i.head!.rotation.y = Math.PI / 2; // barrel across the screen
    i.root.updateMatrixWorld(true);
    const a = i.pitch!.getWorldPosition(new THREE.Vector3()).project(cam), b = i.muzzle.getWorldPosition(new THREE.Vector3()).project(cam);
    return Math.hypot((a.x - b.x) * 640, (a.y - b.y) * 360);
  };
  assert.ok(reach(['longshot']) > 25, `sniper barrel ${reach(['longshot']).toFixed(1)} px`);
  assert.ok(reach(['longshot']) > reach([]) + 14, 'and it is plainly longer than the short barrels');
  const gun = build(['spinup']);
  const p = gun.parts.find((q) => (q.anim.wind ?? 0) > 0)!;
  assert.ok(p && gun.design.steam.length >= 2, 'a wound-up barrel part and steam jackets');
  const turn = (wind: number) => { gun.wind = wind; const a0 = p.angle; animateInst(gun, 1 / 60, 0, 0, 0, 0, true); return p.angle - a0; };
  assert.ok(turn(1) > 20 * turn(0), 'full spin is a blur next to idle');
  assert.ok(turn(1) < Math.PI / 6 * 2, 'but under half a brass-steel repeat per frame, so it never appears to run backwards');
});

test('from above, a gun barrel stands out from its turntable', () => {
  for (const c of [GUN_STEEL, GUN_BRONZE]) assert.ok(contrast(new THREE.Color(c), new THREE.Color(GUN_TABLE)) >= 3);
});
