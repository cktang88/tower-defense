// The inspector's portrait at the game's real zoom: the inspected monster keeps its full-detail mesh.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { HordeRenderer } from '../src/render/horde';
import { ENEMY_TYPES } from '../src/sim/enemies';
import { MAX_ENEMIES } from '../src/sim/types';
import { loadHordeAssetsNode } from '../tools/horde/assets-node.mts';

test('the inspected monster is drawn at full detail however far the main camera is', async () => {
  const camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 900);
  camera.position.set(0, 150, 100);
  const horde = new HordeRenderer({ scene: new THREE.Scene(), camera, quality: 'low' } as never, { assets: false });
  const a = await loadHordeAssetsNode();
  horde.useAssets(a.models as never, a.anim as never);
  const v: any = { eCount: ENEMY_TYPES.length };
  for (const k of ['eAlive', 'eType', 'eAir', 'eBuried', 'ePhase', 'eAffix']) v[k] = new Uint16Array(MAX_ENEMIES);
  for (const k of ['eX', 'eY', 'eZ', 'eYaw', 'eHp', 'eMaxHp', 'eScale', 'eAnim', 'eSpin', 'eFlash', 'eFrozen', 'eChill', 'eBurn', 'ePoison', 'eShield', 'eDying', 'eVuln', 'eShock', 'eGrav']) v[k] = new Float32Array(MAX_ENEMIES);
  ENEMY_TYPES.forEach((_, i) => { v.eAlive[i] = 1; v.eType[i] = i; v.eScale[i] = 1; v.eHp[i] = v.eMaxHp[i] = 100; v.eX[i] = i * 3; });
  horde.update(v, 1 / 30, 0);
  const far = horde.lodCount[0], near = (i: number) => (horde as unknown as { skin: { count: number }[][] }).skin[i][0].count;
  assert.ok(far < ENEMY_TYPES.length, 'the crowd is on the distant mesh at this range');
  ENEMY_TYPES.forEach((d, i) => {
    horde.setCloseUp(i, i);
    horde.update(v, 1 / 30, 0.1);
    assert.equal(near(i), 1, `${d.kind}: full-detail mesh`);
  });
  horde.setCloseUp(-1);
  horde.update(v, 1 / 30, 0.2);
  assert.equal(horde.lodCount[0], far);
});
