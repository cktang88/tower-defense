// Muzzle contract checks (src/sim/muzzles.ts): the sim's barrel tip matches the modelled barrel,
// aim converges on the target, and shots leave from the tip. Render-free (rung 1 of the ladder).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { designTower } from '../src/render/structures/design';
import { instantiate } from '../src/render/structures/towers';
import { MUZZLE, muzzlePose, newPose } from '../src/sim/muzzles';
import type { DeliveryId, ModId, Recipe } from '../src/sim/components';
import { aimError } from '../tools/lightrender/metrics.mts';

const MINE: DeliveryId[] = ['bolt', 'cannon', 'beam', 'arc'];
const mat = new THREE.MeshBasicMaterial();
const pose = newPose;

test('muzzle contract matches the modelled barrel tip at every level', () => {
  for (const d of MINE) for (const lv of [1, 3, 5, 8, 10]) for (const mods of [[], ['giant'], ['giant', 'giant', 'multishot']] as ModId[][]) {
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
