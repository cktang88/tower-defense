// The pictures on "Choose the Battlefield": every map as it looks in the game, its landmark in view, the roads drawn lightly over it.
//   node --import tsx tools/ui/maps.mts <out-dir> [layout,layout...]     then     MAPS=<out-dir> python3 tools/ui/bake.py maps
// Run both again when a map changes. Writes map-<n>.png (tools/lightrender, about 40 s each, three at a time) and map-<n>.json: the roads in its pixels.
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import * as THREE from 'three/webgpu';
import { generateMap, floorAt, LAYOUTS } from '../../src/sim/map.ts';

/** where the picture is taken from and looks at: x, y, z each */
const VIEW: Record<string, number[]> = {
  'The Three Roads': [22, 66, 84, 8, 0, 8], 'The Two Gates': [0, 78, 118, 0, 0, 38], 'The Quarry': [0, 104, 104, 0, 0, 40], 'The Crossing': [4, 78, 92, 1, 0, 14],
  'The Coil': [30, 66, 84, 20, 0, 16], 'The Ring': [22, 72, 66, 10, 0, -8], 'The Descent': [-14, 66, 104, -3, 6, 34], 'The Braid': [2, 70, 106, 1, 0, 28],
};
const [dir, only] = [process.argv[2] ?? '/tmp/maps', process.argv[3]?.split(',').map(Number)], W = 1440, H = 810; // the renderer's own shape; bake.py cuts the sides off
fs.mkdirSync(dir, { recursive: true });
const shoot = (n: number): Promise<void> => new Promise((ok, no) => {
  const v = VIEW[LAYOUTS[n].name], cam = new THREE.PerspectiveCamera(38, W / H, 0.5, 2000); cam.position.set(v[0], v[1], v[2]); cam.lookAt(v[3], v[4], v[5]); cam.updateMatrixWorld();
  const m = generateMap(3, 'barrows', n), at = new THREE.Vector3(), eye = cam.position;
  const seen = (x: number, y: number, z: number): boolean => { for (let k = 1; k < 24; k++) { const t = k / 24 * 0.35, qx = x + (eye.x - x) * t, qz = z + (eye.z - z) * t; if (floorAt(m, qx, qz, 99) > y + (eye.y - y) * t + 0.4) return false; } return true; };
  const roads = m.paths.map((p) => Array.from({ length: Math.floor(p.y.length / 2) }, (_, i) => { // x, y, half the road's width there, 1 when nothing hides it
    const k = i * 2, x = p.pts[k * 2], z = p.pts[k * 2 + 1], y = p.y[k]; at.set(x, y, z).project(cam); const px = (at.x + 1) / 2 * W, py = (1 - at.y) / 2 * H, d = Math.hypot(eye.x - x, eye.y - y, eye.z - z);
    return [px, py, (H / 2 / Math.tan(19 * Math.PI / 180)) * 1.5 / d, at.z < 1 && seen(x, y + 0.5, z) ? 1 : 0, p.lvl[k]].map((q) => +q.toFixed(1));
  }));
  fs.writeFileSync(`${dir}/map-${n}.json`, JSON.stringify({ roads }));
  execFile('node', ['--import', 'tsx', 'tools/lightrender/shot.mts', 'tools/lightrender/examples/environment.mts', `${dir}/map-${n}.png`, String(W), String(H)], { env: { ...process.env, LR_ACES: '1', LR_SEED: '3', LR_LAYOUT: String(n), LR_CAM: v.join() }, maxBuffer: 1e8 }, (e) => (fs.existsSync(`${dir}/map-${n}.png`) ? ok() : no(e)));
});
const todo = LAYOUTS.map((_, n) => n).filter((n) => !only || only.includes(n));
await Promise.all([0, 1, 2].map(async () => { for (let n; (n = todo.shift()) !== undefined; ) { fs.rmSync(`${dir}/map-${n}.png`, { force: true }); await shoot(n); console.log('map', n); } }));
