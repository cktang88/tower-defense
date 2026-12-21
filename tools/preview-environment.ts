// Standalone environment preview. URL: ?biome=barrows|frost|inferno&seed=N&fast=1&cam=x,y,z,tx,ty,tz&t=seconds
import * as THREE from 'three/webgpu';
import { createEngine } from '../src/render/engine';
import { generateMap, type BiomeId } from '../src/sim/map';
import { buildEnvironment } from '../src/render/environment';
import { surfacesReady } from '../src/render/environment/surfaces';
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
// ?hide=embers,light-pools -> debug: hide env objects by name
const hide = (new URLSearchParams(location.search).get("hide") || "").split(",");
env.group.traverse((o) => { if (o.name && hide.includes(o.name)) o.visible = false; });
// ?bridges=0:1:1,1:0:0.6  -> index:broken:crack
for (const spec of (new URLSearchParams(location.search).get('bridges') || '').split(',').filter(Boolean)) {
  const [i, b, c] = spec.split(':').map(Number);
  env.setBridgeState(i, b || 0, c || 0);
}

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
// shadow map focused on the look-at target like the game rig does (?focus=0 to keep the whole-map fit)
if (new URLSearchParams(location.search).get("focus") !== "0") env.setShadowFocus(target.x, target.z, 90);

const q = new URLSearchParams(location.search);
let time = Number(q.get('t') || 0);
const freeze = q.get('freeze') === '1';
const still = q.get('still') === '1'; // render a few frames, then freeze into an <img> (cheap, reliable headless screenshots)
let frames = 0;
let texturesLoaded = false;
surfacesReady().then(() => { texturesLoaded = true; });
let last = performance.now();
const hud = document.getElementById('hud')!;
if (q.get('hud') === '0') hud.style.display = 'none';
function frame() {
  const now = performance.now();
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!freeze) time += dt;
  engine.time.value = time;
  env.update(dt, time);
  engine.render();
  if (texturesLoaded) frames++; // only count frames once the surface scans are on the GPU
  if (frames === 3 && !still) {
    const info = engine.renderer.info;
    w.__stats = { calls: info.render.drawCalls, frameCalls: info.render.frameCalls, triangles: info.render.triangles, buildMs: Math.round(buildMs) };
    hud.textContent = `${biome} build ${Math.round(buildMs)}ms draws ${info.render.drawCalls} tris ${info.render.triangles}`;
    w.__ready = true;
  }
  if (still && frames === 8) {
    // freeze: copy the canvas into an <img> in the same task as the render (drawing buffer still valid)
    const info = engine.renderer.info;
    w.__stats = { calls: info.render.drawCalls, triangles: info.render.triangles, buildMs: Math.round(buildMs) };
    hud.textContent = `${biome} build ${Math.round(buildMs)}ms draws ${info.render.drawCalls} tris ${info.render.triangles}`;
    const img = new Image();
    img.src = engine.renderer.domElement.toDataURL('image/png');
    img.style.cssText = 'position:fixed;inset:0;width:100%;height:100%';
    img.onload = () => { document.body.insertBefore(img, hud); w.__ready = true; };
    return;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
