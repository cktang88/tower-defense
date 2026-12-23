import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { CameraRig, wheelZoom } from '../src/render/camera';
import { generateMap, heightAt } from '../src/sim/map';

const rig = (seed = 3) => { const c = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 900), r = new CameraRig(c), m = generateMap(seed); r.ground = (x, z) => heightAt(m, x, z); r.target.set(0, 0, 0); r.dist = r.wantDist = 62; return r; };
/** 1.2 s of play: pan and turn for 0.6 s, zoom in at a point, glide away */
const play = (fps: number) => {
  const r = rig();
  for (let k = 0; k < fps; k++) r.update(1 / fps);
  const at = (t: number, f: () => void) => events.push([t, f]), events: [number, () => void][] = [];
  at(0, () => { r.keys.add('w'); r.keys.add('q'); }); at(0.6, () => { r.keys.clear(); r.zoom(0.7, { x: 10, z: 5 }); }); at(1.6, () => { r.glide = { x: -20, z: 20 }; });
  for (let k = 0; k < fps * 2.6; k++) { while (events.length && events[0][0] <= k / fps + 1e-9) events.shift()![1](); r.update(1 / fps); }
  return r;
};

test('the same input moves the camera the same way at 30, 60 and 144 fps', () => {
  const a = play(60);
  for (const fps of [30, 144]) { const b = play(fps); assert.ok(a.cam.position.distanceTo(b.cam.position) < 0.6, `${fps} fps ends ${a.cam.position.distanceTo(b.cam.position).toFixed(2)} m away`); }
});

test('panning over ridges and past the fortress never jerks', () => {
  let worst = 0;
  for (const seed of [3, 5, 9]) for (const key of ['w', 'a', 's', 'd']) {
    const r = rig(seed), v = new THREE.Vector3(), last = new THREE.Vector3(), step = new THREE.Vector3(), prev = new THREE.Vector3();
    for (let k = 0; k < 60; k++) r.update(1 / 60);
    r.keys.add(key); r.keys.add('e'); last.copy(r.cam.position);
    for (let k = 0; k < 240; k++) {
      r.update(1 / 60); step.copy(r.cam.position).sub(last); last.copy(r.cam.position);
      if (k) { const jerk = v.copy(step).sub(prev).length(); worst = Math.max(worst, jerk); }
      prev.copy(step);
      assert.ok(r.cam.position.y > r.ground!(r.cam.position.x, r.cam.position.z) + 2.5, 'inside a hill');
    }
  }
  assert.ok(worst < 0.7, `speed changed by ${worst.toFixed(2)} m in one frame`);
});

test('zooming in keeps the point under the cursor in place', () => {
  const r = rig(); for (let k = 0; k < 120; k++) r.update(1 / 60);
  r.ground = null; const y = r.target.y; // flat, so only the zoom moves the view
  const P = new THREE.Vector3(8, y, 6), s = () => { r.cam.updateMatrixWorld(); return P.clone().project(r.cam); }, a = s();
  r.zoom(0.75, P);
  for (let k = 0; k < 90; k++) { r.update(1 / 60); const b = s(); assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 0.02); }
  assert.ok(Math.abs(r.dist - 46.5) < 0.1);
});

test('the camera keeps the angle the player chose, at every zoom, and never moves by itself', () => {
  for (const seed of [3, 5, 9]) for (const dist of [10, 24, 62, 120]) for (const pitch of [0.06, 0.3, 0.7, 1.2]) {
    const r = rig(seed); r.dist = r.wantDist = dist; r.pitch = pitch; r.yaw = 0.7;
    for (let k = 0; k < 240; k++) r.update(1 / 60);
    assert.ok(r.pitch === pitch && r.yaw === 0.7, 'turn and tilt belong to the player');
    const was = r.cam.position.clone(), dir = new THREE.Vector3(); r.cam.getWorldDirection(dir);
    for (let k = 0; k < 60; k++) r.update(1 / 60);
    assert.ok(was.distanceTo(r.cam.position) < 0.02, `drifts ${was.distanceTo(r.cam.position).toFixed(3)} m at zoom ${dist}, tilt ${pitch}`);
  }
});

test('on open ground the picture has exactly the tilt that was asked for, down to level', () => {
  const r = rig(); r.ground = () => 0;
  for (const dist of [10, 24, 62]) for (const pitch of [0.35, 0.6, 1]) {
    r.target.set(40, 0, 40); r.dist = r.wantDist = dist; r.pitch = pitch;
    for (let k = 0; k < 200; k++) r.update(1 / 60);
    const dir = new THREE.Vector3(); r.cam.getWorldDirection(dir);
    assert.ok(Math.abs(Math.asin(-dir.y) - pitch) < 0.01, `asked ${pitch}, got ${Math.asin(-dir.y).toFixed(2)} at zoom ${dist}`);
  }
});

test('the title may turn the camera, but a battle starts from the angle the player chose', () => {
  const r = new CameraRig(new THREE.PerspectiveCamera());
  const minute = () => { for (let k = 0; k < 3600; k++) { r.drift(1 / 60, 0.4); r.update(1 / 60); } };
  minute(); assert.ok(r.yaw > 1 && r.pitch < 0.5, 'the title turned it');
  r.giveBack(); assert.deepEqual([r.yaw, r.pitch], [0, 0.98], 'first battle: the usual angle');
  r.yaw = 0.7; r.pitch = 0.2; r.giveBack(); assert.deepEqual([r.yaw, r.pitch], [0.7, 0.2], 'a retry changes nothing');
  minute(); r.giveBack(); assert.deepEqual([r.yaw, r.pitch], [0.7, 0.2], 'back from the title: the angle the player had');
});

test('zoom goes by the distance scrolled: a notch is a small step, a trackpad swipe does not shoot in or out', () => {
  const notch = wheelZoom(100);
  assert.ok(notch > 1.05 && notch < 1.1, `a notch out is ${notch.toFixed(3)}`);
  assert.ok(Math.abs(wheelZoom(3, 1) - notch) < 0.01, 'a browser that counts in lines feels the same');
  assert.ok(Math.abs(notch * wheelZoom(-100) - 1) < 1e-9, 'in and out undo each other');
  // a light swipe: 40 small events, 350 px together. By the number of events it would have been 1.12^40, all the way out
  let f = 1; for (let k = 0; k < 40; k++) f *= wheelZoom(350 / 40);
  assert.ok(f > 1.2 && f < 1.45, `a swipe is ${f.toFixed(2)}`);
  let p = 1; for (let k = 0; k < 30; k++) p *= wheelZoom(-3, 0, true);
  assert.ok(p > 0.4 && p < 0.6, `a pinch is ${p.toFixed(2)}`);
  assert.ok(wheelZoom(5000) < 1.11, 'one wild event is still one notch');
  assert.ok(wheelZoom(100, 0, false, 0.6) < notch && wheelZoom(100, 0, false, 1.6) > notch, 'the setting is heard');
});
