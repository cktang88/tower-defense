// Area-tower emitter contract (src/sim/muzzles-area.ts): nova / mine / summon / meteor emit from the modelled
// crystal, launcher, door and telescope; aim converges on the target; mines land on the road. Render-free.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { designTower } from '../src/render/structures/design';
import { instantiate } from '../src/render/structures/towers';
import { emitterLocal, emitterWorld, mineArc, MINE_FLIGHT, MUZZLES, modelPitch, meteorSkyOrigin } from '../src/sim/muzzles-area';
import { generateMap, canBuild, roadAt, pathPoint, heightAt } from '../src/sim/map';
import { World } from '../src/sim/world';
import type { DeliveryId, Recipe, ModId } from '../src/sim/components';
import type { FxEvent } from '../src/sim/types';
import { aimError } from '../tools/lightrender/metrics.mts';

const AREA: DeliveryId[] = ['nova', 'mine', 'summon', 'meteor'];
const mat = new THREE.MeshBasicMaterial();
const rec = (delivery: DeliveryId, mods: ModId[] = []): Recipe => ({ delivery, element: 'fire', mods, when: 'none', what: 'nova' });

test('area contract matches the modelled emitter (crystal, launcher lip, portal, lens) at every level (kit loaded, as in the game)', async () => {
  const { useNodeAssets } = await import('../tools/structures-scenes/node-assets.mts');
  await useNodeAssets(THREE);
  for (const d of AREA) for (const lv of [1, 3, 5, 8, 10]) {
    const inst = instantiate(designTower(rec(d), lv), mat, false);
    const e = MUZZLES[d]!;
    const aimPitch = -0.2;
    if (inst.pitch && e.pitch) inst.pitch.rotation.x = -modelPitch(e, aimPitch);
    inst.root.updateMatrixWorld(true);
    const v = inst.muzzle.getWorldPosition(new THREE.Vector3());
    const c = emitterLocal(d, lv, aimPitch)!;
    const err = Math.hypot(v.x, v.y - c.up, v.z - c.fwd);
    // generous: the table is linear between sampled levels and the models are being rebuilt
    assert.ok(err < 0.35, `${d} L${lv}: emitter off by ${err.toFixed(2)} m (model ${v.toArray().map((n) => n.toFixed(2))} vs contract fwd ${c.fwd.toFixed(2)} up ${c.up.toFixed(2)}); regenerate with tools/structures-muzzles.mts`);
  }
});

function setup(delivery: DeliveryId, seed = 3, mods: ModId[] = []) {
  const map = generateMap(seed);
  const w = new World(map, seed);
  const p = map.paths[0];
  const pp = { x: 0, z: 0, tx: 0, tz: 0 };
  for (let s = 40; s < p.length - 20; s += 3) {
    pathPoint(p, s, pp);
    for (const off of [7, -7, 9, -9]) {
      const x = pp.x + pp.tz * off, z = pp.z - pp.tx * off;
      if (!canBuild(map, x, z)) continue;
      const t = w.placeTower(rec(delivery, mods), x, z);
      // a short column of grunts walking past the tower
      for (let k = 0; k < 12; k++) w.spawn(0, 0, 0, 30, Math.max(0, s - 14 - k));
      return { w, t, map, s };
    }
  }
  throw new Error('no spot');
}

function run(w: World, sec: number, onEvents?: (e: FxEvent[]) => void) {
  for (let i = 0; i < sec * 30; i++) { w.tick(1 / 30); const out = w.drain(); onEvents?.(out.events); }
}

test('mines leave the launcher lip, the launcher points at the drop spot, and they land on the road', () => {
  const { w, t, map } = setup('mine');
  let mines = 0, onRoad = 0, worst = 0;
  for (let i = 0; i < 30 * 8; i++) {
    w.tick(1 / 30); w.drain();
    for (const p of w.projectiles) {
      if (!p.active || p.kind !== 'mine' || p.age > 1 / 30 + 1e-6) continue; // just laid (projectiles are pooled)
      mines++;
      assert.ok(p.sx !== undefined, 'mine carries its launch point');
      const lip = emitterWorld(t);
      assert.ok(Math.hypot(p.sx! - lip.x, p.sy! - lip.y, p.sz! - lip.z) < 1e-6, 'launch point is the launcher lip');
      if (roadAt(map, p.x, p.z)) onRoad++;
      // the launcher's facing vs the landing spot (single-shot mines land exactly on the aimed spot)
      const err = aimError(new THREE.Vector3(t.x, 0, t.z), new THREE.Vector3(Math.sin(t.aimYaw), 0, Math.cos(t.aimYaw)), new THREE.Vector3(p.x, 0, p.z));
      worst = Math.max(worst, err);
      // the lob starts at the lip, ends on the mine and rises above both
      const a = mineArc({ x: p.sx!, y: p.sy!, z: p.sz! }, p, 0), b = mineArc({ x: p.sx!, y: p.sy!, z: p.sz! }, p, 1), m = mineArc({ x: p.sx!, y: p.sy!, z: p.sz! }, p, 0.5);
      assert.ok(Math.hypot(a.x - p.sx!, a.y - p.sy!, a.z - p.sz!) < 1e-9 && Math.hypot(b.x - p.x, b.y - p.y, b.z - p.z) < 1e-9);
      assert.ok(m.y > Math.max(p.sy!, p.y), 'lob arcs over');
    }
  }
  assert.ok(mines >= 3, `laid ${mines} mines`);
  assert.ok(onRoad / mines >= 0.8, `${onRoad}/${mines} mines on the road`);
  assert.ok(worst < 0.08, `launcher yaw off the drop spot by ${worst.toFixed(3)} rad`);
  assert.ok(MINE_FLIGHT > 0.2 && MINE_FLIGHT < 1);
});

test('familiars step out of the kennel door, which faces the road', () => {
  const { w, t, map } = setup('summon');
  // the door looks at the road: a point 5-9 m out along the facing is road
  let road = false;
  for (let d = 3; d <= 10; d += 0.5) if (roadAt(map, t.x + Math.sin(t.aimYaw) * d, t.z + Math.cos(t.aimYaw) * d)) road = true;
  assert.ok(road, 'kennel door faces a road');
  const yaw0 = t.aimYaw;
  const door = emitterWorld(t);
  let n = 0;
  for (let i = 0; i < 30 * 8; i++) {
    w.tick(1 / 30); w.drain();
    for (const p of w.projectiles) {
      if (!p.active || p.kind !== 'familiar' || p.age > 1 / 30 + 1e-6) continue; // just summoned
      n++;
      assert.ok(Math.hypot(p.sx! - door.x, p.sz! - door.z) < 1e-6, 'familiar origin is the door');
      // leaves through the door, not through the back wall: still in front of the kennel
      const fx = (p.x - t.x) * Math.sin(yaw0) + (p.z - t.z) * Math.cos(yaw0);
      assert.ok(fx > 0.5, `familiar in front of the door (fwd ${fx.toFixed(2)})`);
    }
  }
  assert.equal(t.aimYaw, yaw0, 'kennel never turns');
  assert.ok(n >= 1, 'summoned');
});

test('meteor: the telescope aims at the target, the fall streak runs along the aim, the sigil leaves the lens', () => {
  const { w, t } = setup('meteor');
  const warns: Extract<FxEvent, { t: 'meteorWarn' }>[] = [];
  const casts: Extract<FxEvent, { t: 'cast' }>[] = [];
  run(w, 10, (ev) => { for (const e of ev) { if (e.t === 'meteorWarn' && e.towerId === t.id) warns.push(e); if (e.t === 'cast') casts.push(e); } });
  assert.ok(warns.length >= 1, 'called a meteor');
  for (const e of warns) {
    // the streak's horizontal direction equals the tower -> target bearing (both measured from the tower)
    const streak = new THREE.Vector3(e.x - e.sx!, 0, e.z - e.sz!);
    const err = aimError(new THREE.Vector3(t.x, 0, t.z), streak, new THREE.Vector3(e.x, 0, e.z));
    assert.ok(err < 0.35, `streak vs aim ${err.toFixed(2)} rad`);
    assert.ok(e.sy! > e.y + 30, 'falls from high up');
  }
  const last = warns[warns.length - 1];
  const yawErr = aimError(new THREE.Vector3(t.x, 0, t.z), new THREE.Vector3(Math.sin(t.aimYaw), 0, Math.cos(t.aimYaw)), new THREE.Vector3(last.x, 0, last.z));
  assert.ok(yawErr < 0.05, `telescope yaw off target by ${yawErr.toFixed(3)}`);
  const sky = meteorSkyOrigin(last.x, last.y, last.z, t.aimYaw, last.radius);
  assert.ok(Math.hypot(sky.x - last.sx!, sky.z - last.sz!) < 1e-6);
  const lens = emitterWorld(t);
  assert.ok(casts.some((c) => Math.hypot(c.x0 - lens.x, c.y0 - lens.y, c.z0 - lens.z) < 1.5), 'sigil cast leaves the lens');
});

test('meteor split fragments are telegraphed out of the parent crater', () => {
  const { w, t } = setup('meteor', 3, ['split']);
  const frags: Extract<FxEvent, { t: 'meteorWarn' }>[] = [];
  run(w, 10, (ev) => { for (const e of ev) if (e.t === 'meteorWarn' && e.towerId === undefined && e.sy !== undefined && e.sy - e.y < 10) frags.push(e); });
  assert.ok(frags.length >= 3, `${frags.length} fragments`);
  void t;
});

test('nova pulses are tagged with their tower: crystal emitter above, ring at the obelisk foot', () => {
  const { w, t, map } = setup('nova');
  const novas: Extract<FxEvent, { t: 'nova' }>[] = [];
  const muzzles: Extract<FxEvent, { t: 'muzzle' }>[] = [];
  run(w, 8, (ev) => { for (const e of ev) { if (e.t === 'nova' && e.towerId === t.id) novas.push(e); if (e.t === 'muzzle' && e.towerId === t.id) muzzles.push(e); } });
  assert.ok(novas.length >= 2, `${novas.length} pulses`);
  for (const e of novas) assert.ok(Math.abs(e.gy! - heightAt(map, t.x, t.z)) < 1e-6 && e.x === t.x && e.z === t.z);
  const crystal = emitterWorld(t);
  for (const m of muzzles) assert.ok(Math.hypot(m.x - crystal.x, m.y - crystal.y, m.z - crystal.z) < 1e-6, 'charge flash at the crystal');
  assert.ok(crystal.y - t.y > 6, 'crystal is on top of the obelisk');
});
