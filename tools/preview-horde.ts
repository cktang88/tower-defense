// Preview: horde renderer. ?view=lineup|crowd|type|bosses|game|assault  ?ground=grass|snow|lava (game view)  ?type=N (with view=type)  ?fast=1  ?cam=x,y,z,tx,ty,tz  ?t=seconds (time offset)
import * as THREE from 'three/webgpu';
import { mx_noise_float, positionWorld, vec3, mix, float } from 'three/tsl';
import { createEngine } from '../src/render/engine';
import { flags } from '../src/flags';
import { HordeRenderer, getModel } from '../src/render/horde';
import { MAX_ENEMIES, type HordeView } from '../src/sim/types';
import { ENEMY_TYPES, AFFIX } from '../src/sim/enemies';
import { FORTRESS } from '../src/sim/map';

const q = new URLSearchParams(location.search);
const view = q.get('view') || 'lineup';
const one = Number(q.get('type') || 0);
const t0 = Number(q.get('t') || 0);

function makeView(n: number): HordeView {
  return {
    eCount: 0, eAlive: new Uint8Array(n), eType: new Uint8Array(n), eX: new Float32Array(n), eY: new Float32Array(n), eZ: new Float32Array(n),
    eYaw: new Float32Array(n), eHp: new Float32Array(n), eMaxHp: new Float32Array(n), eScale: new Float32Array(n), eAnim: new Float32Array(n),
    eAir: new Uint8Array(n), eSpin: new Float32Array(n), eFlash: new Float32Array(n), eFrozen: new Float32Array(n), eChill: new Float32Array(n),
    eBurn: new Float32Array(n), ePoison: new Float32Array(n), eShield: new Float32Array(n), eAffix: new Uint16Array(n), eBuried: new Uint8Array(n),
    eDying: new Float32Array(n),
  };
}

let s = 12345;
const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);

async function main() {
  const engine = await createEngine(document.body);
  const { scene, camera } = engine;
  scene.background = new THREE.Color(0x1d2026);
  scene.fog = new THREE.Fog(0x1d2026, 80, 260);
  const gmat = new THREE.MeshStandardNodeMaterial({ roughness: 0.95 });
  const n = mx_noise_float(positionWorld.mul(0.15)).mul(0.5).add(mx_noise_float(positionWorld.mul(0.9)).mul(0.25));
  const G: Record<string, [number[], number[]]> = {
    dirt: [[0.075, 0.07, 0.05], [0.15, 0.135, 0.095]], grass: [[0.07, 0.11, 0.035], [0.16, 0.22, 0.07]],
    snow: [[0.62, 0.66, 0.72], [0.85, 0.88, 0.92]], lava: [[0.09, 0.03, 0.025], [0.2, 0.06, 0.03]],
  };
  const gc = G[q.get('ground') || 'dirt'] ?? G.dirt;
  gmat.colorNode = mix(vec3(...gc[0] as [number, number, number]), vec3(...gc[1] as [number, number, number]), n.add(0.5).clamp(0, 1)).mul(float(1));
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), gmat);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  scene.add(new THREE.HemisphereLight(0x9fb0c8, 0x2a2016, 1.2));
  const sun = new THREE.DirectionalLight(0xffd9a8, 3.2);
  sun.position.set(-30, 50, 35);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera as THREE.OrthographicCamera;
  sc.left = -45; sc.right = 45; sc.top = 45; sc.bottom = -45; sc.far = 200;
  scene.add(sun);

  const horde = new HordeRenderer(engine);
  if (q.get('ground') === 'lava') horde.setBiome('inferno');
  else if (q.get('ground') === 'snow') horde.setBiome('frost');
  (window as unknown as { __tris: number[] }).__tris = ENEMY_TYPES.map((_, t) => getModel(t).geom.attributes.position.count / 3);
  const v = makeView(MAX_ENEMIES);
  const labels: { i: number; el: HTMLDivElement }[] = [];
  const labelBox = document.getElementById('labels')!;
  const speed = new Float32Array(MAX_ENEMIES);
  const kind: number[] = []; // 0 static, 1 marcher

  const add = (type: number, x: number, z: number, yaw = 0): number => {
    const i = v.eCount++;
    v.eAlive[i] = 1; v.eType[i] = type; v.eX[i] = x; v.eZ[i] = z; v.eYaw[i] = yaw; v.eScale[i] = 1;
    v.eMaxHp[i] = ENEMY_TYPES[type].hp; v.eHp[i] = v.eMaxHp[i]; v.eAnim[i] = rnd() * 6.28;
    kind[i] = 0;
    return i;
  };

  if (view === 'lineup' || view === 'type') {
    const types = view === 'type' ? [one] : ENEMY_TYPES.map((_, i) => i);
    // lineup: small creatures in front, big ones behind
    const LINE: Record<number, [number, number]> = { 0: [-7.4, 3.2], 1: [-5.0, 3], 2: [-2.6, 3], 3: [-0.3, 3.6], 6: [2.0, 3], 8: [4.3, 3], 5: [7.2, 3.2], 4: [-8, -2.5], 7: [0, -3.8], 9: [8.6, -3.2] };
    types.forEach((t) => {
      const [px, pz] = view === 'type' ? [0, 0] : LINE[t];
      const i = add(t, px, pz, view === 'type' ? Number(q.get('yaw') || 0.5) : (t === 9 ? -0.5 : t === 5 ? -0.3 : 0.25));
      speed[i] = 0;
      const el = document.createElement('div');
      el.innerHTML = `${ENEMY_TYPES[t].name}<small>${t} · ${ENEMY_TYPES[t].kind}</small>`;
      labelBox.appendChild(el);
      labels.push({ i, el });
    });
    if (view === 'type') {
      const h = ENEMY_TYPES[one].height;
      const md = getModel(one);
      const d = Math.max(3.2, h * 2.1, md.radius * 4.2) * Number(q.get('zoom') || 1);
      const cy = h * 0.5 + md.spec.hover + Number(q.get('dy') || 0);
      camera.position.set(0, cy + d * 0.35, d);
      camera.lookAt(0, cy, 0);
    } else {
      camera.position.set(0, 9.5, 24);
      camera.lookAt(0, 2.2, 0);
    }
  } else if (view === 'bosses') {
    // act-1 warlord, act-3 warlord (champion = alt look), juggernaut, readable elites
    const row: [number, number, number, number, string][] = [
      [7, -6.5, -2, 0, 'Warlord (act 1)'], [7, 6.5, -2, AFFIX.champion, 'Warlord (act 3)'], [9, 0, 4.5, 0, 'Juggernaut'],
      [0, -8, 7, AFFIX.champion, 'champion'], [1, -5.6, 7.5, AFFIX.molten, 'molten'], [2, 5.4, 7.5, AFFIX.shielded, 'shielded'], [0, 8, 7, AFFIX.vampiric | AFFIX.hasted, 'vampiric'], [2, 10.5, 6, AFFIX.frozenSoul, 'frozen soul'], [0, -10.5, 6, AFFIX.hasted, 'hasted'],
    ];
    for (const [t, x, z, af, name] of row) {
      const i = add(t, x, z, 0.35 * Math.sign(-x || 1) * 0.6);
      v.eAffix[i] = af; if (af & AFFIX.champion) v.eScale[i] = 1.35;
      if (af & AFFIX.shielded) v.eShield[i] = 50;
      if (af) v.eHp[i] *= 0.6;
      const el = document.createElement('div'); el.innerHTML = name; labelBox.appendChild(el); labels.push({ i, el });
    }
    camera.position.set(0, 13, 27);
    camera.lookAt(0, 3.2, 0);
  } else if (view === 'game' || view === 'assault') {
    // game-distance camera (~85 m, FOV 38) over a marching column; assault = mob at the fortress gate
    const gate = view === 'assault';
    const cx = gate ? FORTRESS.x : 0, cz = gate ? FORTRESS.z + 21 : 0;
    const types = [0, 0, 0, 0, 0, 0, 1, 1, 2, 2, 3, 6, 8, 5];
    for (let k = 0; k < (gate ? 220 : 320); k++) {
      const t = k === 0 ? 7 : k === 1 ? 4 : k === 2 ? 9 : types[Math.floor(rnd() * types.length)];
      const i = add(t, cx + (rnd() - 0.5) * (gate ? 26 : 22), cz + (rnd() - 0.5) * (gate ? 10 : 60), gate ? Math.PI : 0);
      if (k < 3) { v.eX[i] = cx + (k - 1) * 9; v.eZ[i] = cz + (gate ? 3 : 10); }
      if (k >= 3 && rnd() < 0.05) { v.eAffix[i] = [AFFIX.champion, AFFIX.molten, AFFIX.shielded][Math.floor(rnd() * 3)]; v.eScale[i] = v.eAffix[i] & AFFIX.champion ? 1.35 : 1; }
      kind[i] = gate ? 0 : 1; speed[i] = ENEMY_TYPES[t].speed * 0.5;
    }
    const d = Number(q.get('dist') || 85), pitch = 0.95;
    camera.position.set(cx, Math.sin(pitch) * d, cz + Math.cos(pitch) * d);
    camera.lookAt(cx, 0, cz);
  } else if (view === 'attack') {
    // side view of a gate assault line (renderer blends the attack cycle in near FORTRESS)
    const row = [0, 0, 0, 1, 2, 6, 4, 0, 0, 3, 8];
    row.forEach((t, k) => {
      const i = add(t, -11 + k * 2.2 + (t === 4 ? 0.6 : 0), FORTRESS.z + 16, Math.PI);
      if (k === 2) v.eFlash[i] = 1;
      const el = document.createElement('div'); el.innerHTML = ENEMY_TYPES[t].kind; labelBox.appendChild(el); labels.push({ i, el });
    });
    camera.position.set(-6, 6, FORTRESS.z + 34);
    camera.lookAt(0, 1.5, FORTRESS.z + 16);
  } else if (view === 'status') {
    const st: [string, (i: number) => void][] = [
      ['normal', () => {}], ['hit flash', (i) => { v.eFlash[i] = 0.8; }], ['chilled', (i) => { v.eChill[i] = 5; }], ['frozen', (i) => { v.eFrozen[i] = 99; }],
      ['burning', (i) => { v.eBurn[i] = 99; }], ['poisoned', (i) => { v.ePoison[i] = 5; }], ['shielded', (i) => { v.eShield[i] = 50; v.eAffix[i] = AFFIX.shielded; v.eHp[i] *= 0.7; }],
      ['champion', (i) => { v.eAffix[i] = AFFIX.champion; v.eScale[i] = 1.2; v.eHp[i] *= 0.45; }], ['molten', (i) => { v.eAffix[i] = AFFIX.molten; v.eHp[i] *= 0.8; }],
      ['airborne', (i) => { v.eAir[i] = 1; v.eY[i] = 1.6; v.eSpin[i] = 2.2; }], ['dying', (i) => { v.eAlive[i] = 0; v.eDying[i] = 1; }],
    ];
    const ty = Number(q.get('type') || 1);
    st.forEach(([name, f], k) => {
      const i = add(ty, (k - (st.length - 1) / 2) * 1.75 - 0.9, 0, 0.3);
      f(i);
      const el = document.createElement('div'); el.innerHTML = name; labelBox.appendChild(el); labels.push({ i, el });
    });
    const bi = add(5, 9.6, 0, 0.3); v.eBuried[bi] = 1;
    const el = document.createElement('div'); el.innerHTML = 'buried'; labelBox.appendChild(el); labels.push({ i: bi, el });
    camera.position.set(0, 7, 17);
    camera.lookAt(0, 0.9, 0);
  } else {
    // marching crowd along -z toward the camera side, mixed statuses
    const mix = [0, 0, 0, 0, 0, 1, 1, 1, 2, 2, 2];
    for (let k = 0; k < 2000; k++) {
      const rt = rnd();
      const t = k < 6 ? [4, 9, 7, 5, 5, 4][k] : rt < 0.02 ? 8 : rt < 0.05 ? 3 : rt < 0.07 ? 6 : mix[Math.floor(rnd() * mix.length)];
      const i = add(t, (rnd() - 0.5) * 34, -70 + rnd() * 110, 0);
      if (k === 2) { v.eX[i] = 0; v.eZ[i] = -20; }
      kind[i] = 1;
      speed[i] = ENEMY_TYPES[t].speed * (0.8 + rnd() * 0.3);
      const r = rnd();
      if (r < 0.025) v.eFrozen[i] = 3;
      else if (r < 0.075) v.eBurn[i] = 3;
      else if (r < 0.13) v.ePoison[i] = 4;
      else if (r < 0.17) v.eChill[i] = 4;
      if (rnd() < 0.04) { v.eAffix[i] = [AFFIX.champion, AFFIX.molten, AFFIX.vampiric | AFFIX.hasted, AFFIX.frozenSoul, AFFIX.shielded][Math.floor(rnd() * 5)]; v.eScale[i] = 1.2; }
      if (rnd() < 0.015) v.eShield[i] = 40;
      if (rnd() < 0.3) v.eHp[i] = v.eMaxHp[i] * (0.2 + rnd() * 0.7);
      if (t === 5 && rnd() < 0.5) v.eBuried[i] = 1;
      if (rnd() < 0.025) { v.eAir[i] = 1; v.eY[i] = 2 + rnd() * 6; }
      if (k < 6) { v.eHp[i] = v.eMaxHp[i] * 0.6; }
    }
    camera.position.set(0, 42, 42);
    camera.lookAt(0, 0, -6);
  }
  if (flags.cam) { const c = flags.cam.split(',').map(Number); camera.position.set(c[0], c[1], c[2]); camera.lookAt(c[3], c[4], c[5]); }

  const tmp = new THREE.Vector3();
  let last = performance.now();
  let time = t0;
  let frames = 0;
  const loop = () => {
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    time += dt;
    for (let i = 0; i < v.eCount; i++) {
      const t = v.eType[i];
      if (kind[i] === 1) {
        if (v.eFrozen[i] > 0) continue;
        const sp = speed[i] * (v.eChill[i] > 0 ? 0.6 : 1);
        v.eZ[i] += sp * dt;
        if (v.eZ[i] > 40) v.eZ[i] -= 110;
        v.eAnim[i] += sp * dt * (6.28 / (0.9 * ENEMY_TYPES[t].height));
        if (v.eAir[i]) { v.eSpin[i] += dt * 4; v.eY[i] = 2 + Math.abs(Math.sin(time * 0.8 + i)) * 6; }
        v.eFlash[i] = Math.max(0, Math.sin(time * 2 + i * 1.7) * 30 - 29.4);
      } else {
        if (!v.eAlive[i] && v.eType[i] === v.eType[0]) { v.eDying[i] -= dt * 0.5; if (v.eDying[i] <= 0) { v.eDying[i] = 1; } }
        v.eAnim[i] += dt * 4.0 * (1.9 / ENEMY_TYPES[t].height + 0.3);
      }
    }
    horde.update(v, dt, time);
    engine.render();
    for (const l of labels) {
      const i = l.i;
      tmp.set(v.eX[i], v.eY[i] - 0.15, v.eZ[i] + ENEMY_TYPES[v.eType[i]].radius).project(camera);
      l.el.style.left = `${(tmp.x * 0.5 + 0.5) * innerWidth}px`;
      l.el.style.top = `${(-tmp.y * 0.5 + 0.5) * innerHeight}px`;
    }
    if (++frames === 3) (window as unknown as { __ready: boolean }).__ready = true;
    requestAnimationFrame(loop);
  };
  loop();
}
main();
