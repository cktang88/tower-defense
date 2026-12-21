// Standalone environment preview. URL: ?biome=barrows|frost|inferno&seed=N&fast=1&cam=x,y,z,tx,ty,tz&t=seconds
import * as THREE from 'three/webgpu';
import { createEngine } from '../src/render/engine';
import { generateMap, type BiomeId } from '../src/sim/map';
import { buildEnvironment } from '../src/render/environment';
import { flags } from '../src/flags';

const w = window as unknown as { __ready: boolean; __env: unknown; __stats: unknown };
w.__ready = false;

const engine = await createEngine(document.getElementById('app')!);
const biome = (flags.biome || 'barrows') as BiomeId;
const map = generateMap(flags.seed || 1, biome);
const t0 = performance.now();
const env = buildEnvironment(engine, map);
const buildMs = performance.now() - t0;
w.__env = env;

const cam = engine.camera;
const target = new THREE.Vector3(0, 0, -8);
if (flags.cam) {
  const v = flags.cam.split(',').map(Number);
  cam.position.set(v[0], v[1], v[2]);
  target.set(v[3] ?? 0, v[4] ?? 0, v[5] ?? 0);
} else {
  // game-like high 3/4 view over the whole map
  cam.position.set(0, 150, 96);
}
cam.far = 1200;
cam.updateProjectionMatrix();
cam.lookAt(target);

const q = new URLSearchParams(location.search);
let time = Number(q.get('t') || 0);
const freeze = q.get('freeze') === '1';
const still = q.get('still') === '1'; // throttle to one frame every 1.5 s after warm-up (cheap headless screenshots)
let frames = 0;
let last = performance.now();
const hud = document.getElementById('hud')!;
function frame() {
  const now = performance.now();
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!freeze) time += dt;
  engine.time.value = time;
  env.update(dt, time);
  engine.render();
  frames++;
  if (frames === 3) {
    const info = engine.renderer.info;
    w.__stats = { calls: info.render.drawCalls, frameCalls: info.render.frameCalls, triangles: info.render.triangles, buildMs: Math.round(buildMs) };
    hud.textContent = `${biome} build ${Math.round(buildMs)}ms draws ${info.render.drawCalls} tris ${info.render.triangles}`;
    w.__ready = true;
  }
  if (still && frames >= 6) { setTimeout(() => requestAnimationFrame(frame), 1500); return; }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
