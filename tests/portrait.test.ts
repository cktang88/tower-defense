// The inspector's portrait as the game shows it: the real renderer's instance transforms (per-unit offset, turn, size
// jitter, gait), the real lens and window, the main camera at gameplay zoom. No drawing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { HordeRenderer, FACE_CENTRE } from '../src/render/horde/HordeRenderer';
import { InspectView } from '../src/render/inspect-view';
import { visualSize } from '../src/game/inspect';
import { ENEMY_TYPES } from '../src/sim/enemies';
import { MAX_ENEMIES } from '../src/sim/types';
import { loadHordeAssetsNode } from '../tools/horde/assets-node.mts';
// @ts-expect-error untyped tool module
import { HEAD } from '../tools/monsters/hero-paint.mjs';

const SLOTS = [3, 17, 40]; // three individuals: each slot has its own jitter
const DT = 1 / 30, YAW = 0.4;
const U16 = ['eAlive', 'eType', 'eAir', 'eBuried', 'ePhase', 'eAffix'];
const F32 = ['eX', 'eY', 'eZ', 'eYaw', 'eHp', 'eMaxHp', 'eScale', 'eAnim', 'eSpin', 'eFlash', 'eFrozen', 'eChill', 'eBurn', 'ePoison', 'eShield', 'eDying', 'eVuln', 'eShock', 'eGrav'];
const assets = await loadHordeAssetsNode();

function rig() {
  const camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 900), scene = new THREE.Scene();
  const engine = { scene, camera, quality: 'low' } as never;
  const horde = new HordeRenderer(engine, { assets: false });
  horde.useAssets(assets.models as never, assets.anim as never);
  const view = new InspectView(engine);
  view.portraitCam.aspect = 2.25; // the inspector's window
  const v: any = { eCount: 0 };
  for (const k of U16) v[k] = new Uint16Array(MAX_ENEMIES);
  for (const k of F32) v[k] = new Float32Array(MAX_ENEMIES);
  let time = 0;
  const spawn = (t: number, i: number) => { v.eAlive.fill(0); v.eDying.fill(0); v.eCount = i + 1; v.eAlive[i] = 1; v.eType[i] = t; v.eScale[i] = 1; v.eHp[i] = v.eMaxHp[i] = 100; v.eYaw[i] = YAW; v.eX[i] = v.eY[i] = v.eZ[i] = v.eBuried[i] = v.eAir[i] = v.eSpin[i] = 0; horde.setCloseUp(i, t); };
  /** one frame of the game: sim positions in, portrait camera out */
  const step = (t: number, i: number, speed: number, snap: boolean) => {
    time += DT; v.eX[i] += Math.sin(YAW) * speed * DT; v.eZ[i] += Math.cos(YAW) * speed * DT;
    camera.position.set(v.eX[i], 62 * Math.sin(0.98), v.eZ[i] + 62 * Math.cos(0.98)); // zoom 62
    horde.update(v, DT, time);
    const s = visualSize(v, i), f = { x: v.eX[i], y: v.eY[i], z: v.eZ[i], yaw: YAW, h: s.h, r: s.r, lift: s.lift, type: t };
    view.aim(f, DT, snap, horde.closeUpHead);
    return { f, cam: view.portraitCam, head: horde.closeUpHead ? new THREE.Vector3(horde.closeUpHead.x, horde.closeUpHead.y, horde.closeUpHead.z) : null };
  };
  return { horde, v, spawn, step, camera };
}

test('the tracked face is the middle of the sculpted face', () => {
  for (const d of ENEMY_TYPES) assert.deepEqual([...FACE_CENTRE[d.kind]], HEAD[d.kind].c, d.kind);
});

test('the inspected monster is drawn at full detail however far the main camera is', () => {
  const { horde, v, camera } = rig();
  camera.position.set(0, 150, 100);
  v.eCount = ENEMY_TYPES.length;
  ENEMY_TYPES.forEach((_, i) => { v.eAlive[i] = 1; v.eType[i] = i; v.eScale[i] = 1; v.eHp[i] = v.eMaxHp[i] = 100; v.eX[i] = i * 9; });
  horde.update(v, DT, 0);
  const far = horde.lodCount[0], near = (i: number) => (horde as unknown as { skin: { count: number }[][] }).skin[i][0].count;
  assert.ok(far < ENEMY_TYPES.length, 'the crowd is on the distant mesh at this range');
  ENEMY_TYPES.forEach((d, i) => { horde.setCloseUp(i, i); horde.update(v, DT, 0.1); assert.equal(near(i), 1, `${d.kind}: full-detail mesh`); });
  v.eX[1] = 3; horde.setCloseUp(0, 0); horde.update(v, DT, 0.15);
  assert.equal(near(1), 1, 'a friend beside it is in the picture: full mesh too');
  v.eX[1] = 9;
  horde.setCloseUp(-1); horde.update(v, DT, 0.2);
  assert.equal(horde.lodCount[0], far);
});

test('walking: every face stays in the middle half of the window while the camera holds steady', () => {
  const { v, spawn, step } = rig();
  ENEMY_TYPES.forEach((d, t) => {
    for (const i of SLOTS) {
      spawn(t, i);
      const camY = [9e9, -9e9], headY = [9e9, -9e9], tall = visualSize(v, i).h;
      for (let n = 0; n < 320; n++) {
        const { f, cam, head } = step(t, i, d.speed, n === 0);
        assert.ok(head, `${d.kind}: head tracked`);
        const y = cam.position.y - f.y, hy = head.y - f.y, q = head.project(cam);
        if (n < 20) continue; // the gait blends in
        assert.ok(Math.abs(q.x) < 0.5 && Math.abs(q.y) < 0.5, `${d.kind} #${i} frame ${n}: face at ${q.x.toFixed(2)}, ${q.y.toFixed(2)}`);
        if (n < 100) continue; // the camera has settled
        camY[0] = Math.min(camY[0], y); camY[1] = Math.max(camY[1], y); headY[0] = Math.min(headY[0], hy); headY[1] = Math.max(headY[1], hy);
      }
      const bob = headY[1] - headY[0], sway = camY[1] - camY[0];
      assert.ok(sway < Math.max(tall * 0.045, bob * 0.4), `${d.kind} #${i}: the lens bobs ${sway.toFixed(3)} m for a head bob of ${bob.toFixed(3)} m`);
    }
  });
});

test('switching to another monster frames it at once, not from where the last one stood', () => {
  const { horde, v } = rig(), view = new InspectView({ scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera() } as never);
  view.portraitCam.aspect = 2.25;
  v.eCount = 2;
  [0, 2].forEach((t, i) => { v.eAlive[i] = 1; v.eType[i] = t; v.eScale[i] = 1; v.eHp[i] = v.eMaxHp[i] = 100; v.eX[i] = i * 80 - 40; });
  let serial = -1;
  // the game's order (App.frame): draw the horde, then pick the close-up, then aim
  const frame = (i: number, n: number) => {
    horde.update(v, DT, n * DT);
    horde.setCloseUp(i, v.eType[i]);
    const s = visualSize(v, i);
    view.aim({ x: v.eX[i], y: 0, z: 0, yaw: 0, h: s.h, r: s.r, lift: s.lift, type: v.eType[i] }, DT, serial !== i, horde.closeUpHead);
    serial = i;
    const h = horde.closeUpHead;
    return h && new THREE.Vector3(h.x, h.y, h.z).project(view.portraitCam);
  };
  for (let n = 0; n < 10; n++) frame(0, n);
  frame(1, 10);
  for (let n = 11; n < 20; n++) { const q = frame(1, n); assert.ok(q && Math.abs(q.x) < 0.5 && Math.abs(q.y) < 0.5, `frame ${n}: ${q?.x.toFixed(2)}, ${q?.y.toFixed(2)}`); }
});

test('spawning, burrowing, tumbling, shoved, dying, gone: the camera never snaps and never enters the body', () => {
  const { v, spawn, step } = rig();
  ENEMY_TYPES.forEach((d, t) => {
    const i = SLOTS[t % 3];
    spawn(t, i); // inspected on its very first frame
    let last: THREE.Vector3 | null = null, n = 0;
    const run = (what: string, frames: number, speed: number, each: (k: number) => void = () => {}) => {
      for (let k = 0; k < frames; k++) {
        each(k);
        const { f, cam, head } = step(t, i, speed, n++ === 0), rel = cam.position.clone().sub(new THREE.Vector3(f.x, f.y, f.z)), at = `${d.kind} ${what} frame ${k}`;
        assert.ok(Number.isFinite(rel.length()), at);
        // relative to the monster the lens glides: no jump in one frame bigger than a fraction of its size
        if (last) assert.ok(rel.distanceTo(last) < f.h * 0.08 + 0.02, `${at}: jumped ${rel.distanceTo(last).toFixed(2)} m`);
        last = rel;
        assert.ok(rel.y >= 0.29, `${at}: ${rel.y.toFixed(2)} m above the feet`);
        const face = HEAD[d.kind].r * f.h / assets.models[d.kind].height;
        if (head) assert.ok(head.distanceTo(cam.position) > cam.near + face * 0.8, `${at}: near plane cuts the face`);
      }
    };
    run('spawning', 40, d.speed);
    run('burrowed', 45, d.speed, (k) => { v.eBuried[i] = k < 30 ? 1 : 0; });
    run('tumbling', 40, 0, (k) => { v.eAir[i] = k < 30 ? 1 : 0; v.eSpin[i] = k < 30 ? k * 0.3 : 0; v.eY[i] = k < 30 ? 6 * Math.sin(k / 30 * Math.PI) : 0; });
    run('shoved', 20, 0, (k) => { if (k < 8) v.eX[i] -= 14 * DT; });
    run('dying', 45, 0, (k) => { v.eAlive[i] = 0; v.eDying[i] = Math.max(0, 1 - k / 40); });
    run('gone', 30, 0);
  });
});

test('a click builds shaders for the monster and what it wears, never for the battlefield, and draws nothing until they are there', async () => {
  const scene = new THREE.Scene(), land = new THREE.Mesh(), body = new THREE.Mesh(), flames = new THREE.Mesh(), sun = new THREE.DirectionalLight();
  scene.add(land, body, flames, sun);
  const built: unknown[] = [], drawn: unknown[][] = [];
  const nothing = () => null;
  const renderer: any = new Proxy({
    compileAsync: async (o: unknown) => { built.push(o); },
    render: (root: THREE.Object3D, cam: THREE.Camera) => { if (root !== scene) return; const seen: unknown[] = []; scene.traverseVisible((o) => { if (o.layers.test(cam.layers)) seen.push(o); }); drawn.push(seen); },
    getClearColor: (c: unknown) => c, getSize: (v: unknown) => v, getPixelRatio: () => 1, toneMapping: THREE.NoToneMapping, outputColorSpace: THREE.SRGBColorSpace,
  }, { get: (t: any, k) => t[k] ?? nothing });
  const view = new InspectView({ scene, camera: new THREE.PerspectiveCamera(), renderer } as never);
  view.wears(flames);
  const rect = { x: 0, y: 0, w: 300, h: 140 };
  assert.equal(view.render(rect, null), false, 'no model yet: the stand-in stays');
  assert.equal(view.render(rect, body), false, 'its shader is on its way');
  await view.ensureWarm(body);
  assert.equal(view.render(rect, body), true);
  assert.ok(drawn[0].includes(body) && drawn[0].includes(sun) && !drawn[0].includes(land) && !drawn[0].includes(flames), 'the flames wait for theirs');
  await view.warmWorn();
  view.render(rect, body); view.render(rect, body);
  assert.ok(drawn[1].includes(flames) && !drawn[1].includes(land));
  assert.deepEqual(new Set(built), new Set([body, flames]));
  assert.equal(body.layers.mask, 1, 'the battle view keeps its own layers');
});

test('the painting behind the portrait is asked for by its file name, not in the words of a style sheet', async () => {
  const { readFileSync, existsSync } = await import('node:fs');
  assert.match(readFileSync('src/main.ts', 'utf8'), /setBackdrop\(homelandPicture\(/);
  assert.match(readFileSync('src/ui/homeland.ts', 'utf8'), /homelandPicture = .*homelandFile\(/);
  const { homelandOf } = await import('../src/game/lore'), { ENEMY_TYPES } = await import('../src/sim/enemies');
  for (const t of ENEMY_TYPES) assert.ok(existsSync(`public/assets/ui/key/home-${homelandOf(t.kind).id}-small.webp`), t.kind);
});
