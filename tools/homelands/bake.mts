// Bakes the homeland dioramas shown by the monster inspector ("go to his village").
//   node --import tsx tools/homelands/bake.mts <warrens|tuskhold|barrow|hellgate|anvilwrack> <raw-dir> [W] [H]
//   python3 tools/homelands/grade.py <raw-dir>/<id> public/assets/ui/homelands [--preview out.png]
// Renders the 3D scene three times with stacked depth ranges (far, middle, near) into HDR colour + view depth; the
// grading script paints sky, smoke, haze, glow and tone, and writes one WebP per layer so the page can move in parallax.
import { installGlobals, fakeCanvas } from '../lightrender/env.mts';
import fs from 'node:fs';
import path from 'node:path';

installGlobals();
const [id, rawDir, ws = '1840', hs = '1035'] = process.argv.slice(2);
if (!id || !rawDir) { console.error('usage: bake.mts <homeland> <raw-dir> [W] [H]'); process.exit(2); }
const W = Number(ws), H = Number(hs);
const THREE = await import('three/webgpu');
const { mrt, output, vec4, positionView, float } = await import('three/tsl');
const { buildHomeland } = await import('./scenes.mts');
const t0 = performance.now();
const S = await buildHomeland(id, W / H);
const { scene, camera } = S;
const renderer = new THREE.WebGPURenderer({ canvas: fakeCanvas(W, H), antialias: false });
await renderer.init();
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.setClearColor(0x000000, 0);
scene.background = null;
const rt = new THREE.RenderTarget(W, H, { type: THREE.HalfFloatType, count: 2, samples: 4 });
rt.textures[0].name = 'output'; rt.textures[1].name = 'dep';
renderer.setMRT(mrt({ output, dep: vec4(positionView.z.negate(), 1, 0, float(1)) }) as never);
const out = path.join(rawDir, id);
fs.mkdirSync(out, { recursive: true });
const cuts = [0.3, ...S.cuts, 3000]; // near, near|middle, middle|far, far; ranges overlap a little so parallax opens no seam
const names = ['fg', 'mid', 'bg'];
/** half floats, rows unpadded */
async function read(ti: number): Promise<Uint16Array> {
  const px = await renderer.readRenderTargetPixelsAsync(rt, 0, 0, W, H, ti) as unknown as Uint16Array;
  const row = W * 4, stride = px.length === W * H * 4 ? row : (Math.ceil((row * 2) / 256) * 256) / 2;
  const o = new Uint16Array(W * H * 4);
  for (let y = 0; y < H; y++) o.set(px.subarray(y * stride, y * stride + row), y * row);
  return o;
}
for (let k = 2; k >= 0; k--) {
  camera.near = k < 2 && k > 0 ? cuts[k] * 0.95 : k ? cuts[k] * 0.9 : cuts[0]; camera.far = cuts[k + 1]; camera.updateProjectionMatrix();
  renderer.setRenderTarget(rt);
  renderer.render(scene, camera);
  if (k === 2) renderer.render(scene, camera); // the first frame warms texture mips and shadow maps
  for (const [ti, n] of [[0, 'c'], [1, 'd']] as const) {
    const px = await read(ti);
    fs.writeFileSync(path.join(out, `${names[k]}.${n}.f16`), Buffer.from(px.buffer, px.byteOffset, px.byteLength));
  }
  console.log(names[k], ((performance.now() - t0) / 1000).toFixed(1), 's');
}
// project the smoke, flame and light anchors so the painter can place them
camera.updateMatrixWorld();
const v = new THREE.Vector3();
const F = H / (2 * Math.tan((camera.fov * Math.PI) / 360));
const proj = (p: [number, number, number]) => {
  v.set(...p).applyMatrix4(camera.matrixWorldInverse); const d = -v.z;
  return { x: W / 2 + (v.x * F) / d, y: H / 2 - (v.y * F) / d, d, ppm: F / d };
};
const dir = new THREE.Vector3(); camera.getWorldDirection(dir);
const look = { ...S.look } as Record<string, any>;
if (look.shaft) look.shaft = [proj(look.shaft[0]), proj(look.shaft[1]), look.shaft[2], look.shaft[3]];
fs.writeFileSync(path.join(out, 'meta.json'), JSON.stringify({
  id, W, H, look, cuts: S.cuts, horizon: H / 2 + F * Math.tan(Math.asin(dir.y)),
  smoke: S.smoke.map((s) => ({ ...s, ...proj(s.at) })), glows: S.glows.map((g) => ({ ...g, ...proj(g.at) })),
}));
console.log('done', out, ((performance.now() - t0) / 1000).toFixed(1), 's');
process.exit(0);
