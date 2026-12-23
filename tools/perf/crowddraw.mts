// What the crowd alone hands to the graphics card, per frame: draws, triangles, vertex runs, texture reads in the vertex shaders
// (reads written in the shader x vertices x foes) and bytes sent. The same late-game foes and cameras for any version:
//   node --import tsx tools/perf/crowddraw.mts [foes=2500,4600] [waves=17]   BY=1 per mesh, SENT=1 what the bytes are, OUT=name keeps the pictures and one shader      copy it into a worktree of the older commit
import fs from 'node:fs';
import { installGlobals, fakeCanvas } from '../lightrender/env.mts';
installGlobals();
process.on('unhandledRejection', () => {}); console.warn = console.error = () => {};
{ const g = globalThis as any, ctx = new Proxy({}, { get: (o: any, k) => (k in o ? o[k] : () => ({ width: 0 })), set: (o: any, k, v) => { o[k] = v; return true; } });
  g.document.createElement = () => ({ ...fakeCanvas(), style: {}, getContext: () => ctx, appendChild() {}, remove() {} }); }
const [foes = '2500,4600', waves = '17'] = process.argv.slice(2);
let dump = ''; let on = false, bytes = 0, writes = 0;
{ const q = (globalThis as any).GPUQueue.prototype, wb = q.writeBuffer, wt = q.writeTexture;
  q.writeBuffer = function (b: unknown, bo: number, d: any, off?: number, n?: number) { if (on) { writes++; bytes += n === undefined ? d.byteLength - (off ?? 0) * (d.BYTES_PER_ELEMENT ?? 1) : n * (d.BYTES_PER_ELEMENT ?? 1); } return wb.call(this, b, bo, d, off, n); };
  q.writeTexture = function (a: any, d: any, l: any, s: any) { if (on) { writes++; bytes += d.byteLength; } return wt.call(this, a, d, l, s); }; }
const THREE = await import('three/webgpu');
const { lateGame } = await import('./stage.mts'), { HordeRenderer } = await import('../../src/render/horde/HordeRenderer.ts'), { loadHordeAssetsNode } = await import('../horde/assets-node.mts');
// a shader that skips bones without weight reads only for the bones a vertex really hangs on
const reads4 = (vs: string) => /if \(\s*\(?[^\n]*skinWeight[^\n]*> 0/.test(vs), mean = new WeakMap<object, number>();
const bones = (w: any): number => { let m = mean.get(w); if (m === undefined) { let n = 0; for (let i = 0; i < w.count; i++) for (let q = 0; q < 4; q++) if (w.getComponent(i, q) > 0) n++; mean.set(w, (m = n / w.count)); } return m; };
const W = 1920, H = 1080;
for (const wave of waves.split(',').map(Number)) for (const alive of foes.split(',').map(Number)) {
  const { w, map } = lateGame(wave, { alive: 1, hp: 40 }) as any;
  // always the same foes, whatever a version's own waves hold: a fixed mix, packed on the three roads
  const MIX = [0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 2, 2, 2, 2, 3, 3, 5, 6, 8, 8, 0, 0, 1, 2, 4]; let left = 0;
  for (let i = 0; i < w.eCount; i++) if (w.eAlive[i]) { w.eAlive[i] = 0; w.aliveCount--; }
  for (let i = 0; i < alive; i++) if (w.spawn(i % 500 === 499 ? 9 : MIX[i % MIX.length], i % map.paths.length, 0, 1, 20 + (i / alive) * 160) < 0) left++;
  if (left) console.log(`${left} did not fit`);
  const renderer = new THREE.WebGPURenderer({ canvas: fakeCanvas(W, H), antialias: false }); await renderer.init();
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, W / H, 0.5, 900); scene.add(new THREE.DirectionalLight(0xffffff, 3), new THREE.HemisphereLight(0xffffff, 0x444444, 1));
  const horde = new HordeRenderer({ renderer, scene, camera, fx: null, post: null, quality: 'high', time: { value: 0 }, setWorld() {}, render() {}, resize() {} } as any, { assets: false });
  const a = await loadHordeAssetsNode(); horde.useAssets(a.models, a.anim); if (!(horde as any).group?.parent) scene.add((horde as any).group);
  renderer.setRenderTarget(new THREE.RenderTarget(W, H));
  const c = new Map<number, [number, number, number]>();
  for (let i = 0; i < w.eCount; i++) if (w.eAlive[i]) { const k = Math.floor(w.eX[i] / 12) * 1000 + Math.floor(w.eZ[i] / 12), q = c.get(k) ?? [0, 0, 0]; q[0]++; q[1] += w.eX[i]; q[2] += w.eZ[i]; c.set(k, q); }
  const b = [...c.values()].sort((x, y) => y[0] - x[0])[0], x = b[1] / b[0], z = b[2] / b[0];
  const be = renderer.backend as any, draw = be.draw; let by = new Map<string, number[]>();
  be.draw = function (ro: any, info: any) {
    if (on) { const g = ro.geometry, n = ro.object.count ?? g.instanceCount ?? 1, k = Number.isFinite(g.instanceCount) ? g.instanceCount : n, name = ro.object.name || '(other)', q = by.get(name) ?? [0, 0, 0, 0, 0];
      const sw = g.attributes.skinWeight, vs = String(ro.getNodeBuilderState().vertexShader), reads = (vs.match(/textureLoad\s*\(|textureSampleLevel\s*\(/g) ?? []).length * (sw && /if \(/.test(vs) && reads4(vs) ? bones(sw) / 4 : 1), v = g.attributes.position.count * k;
      if (/-lod0/.test(name)) dump = vs;
      q[0]++; q[1] += (g.index ? g.index.count : g.attributes.position.count) / 3 * k; q[2] += v; q[3] += v * reads; q[4] += k; by.set(name, q); }
    return draw.call(this, ro, info);
  };
  const sent = new Map<string, number>(), ua = be.updateAttribute, ub = be.updateBinding; let who = '';
  be.updateAttribute = function (a: any) { const q = a.data ?? a, b0 = bytes; ua.call(this, a); if (on) { const k = `${who || '?'} ${a.name || ''} ${q.constructor.name} of ${(q.array.byteLength / 1024).toFixed(0)} KiB`; sent.set(k, (sent.get(k) ?? 0) + bytes - b0); } };
  be.updateBinding = function (b: any) { const b0 = bytes; ub.call(this, b); if (on) sent.set(`uniforms ${b.name}`, (sent.get(`uniforms ${b.name}`) ?? 0) + bytes - b0); };
  { const r = renderer as any, d = r._renderObjectDirect; r._renderObjectDirect = function (o: any, ...q: any[]) { who = o.name || o.type; return d.call(this, o, ...q); }; }
  let t = 0;
  for (const dist of [62, 120, 200]) {
    camera.position.set(x, 1 + Math.sin(0.98) * dist, z + Math.cos(0.98) * dist); camera.lookAt(x, 1, z); camera.updateMatrixWorld();
    by = new Map(); sent.clear(); bytes = writes = 0; const N = 12;
    for (let f = -14; f < N; f++) { on = f >= 0; t += 1 / 60; horde.update(w, 1 / 60, t); renderer.render(scene, camera); await new Promise((r) => setTimeout(r, 0)); }
    on = false; const s = [...by.values()].reduce((p, q) => p.map((v, i) => v + q[i]), [0, 0, 0, 0, 0]).map((v) => v / N);
    console.log(`wave ${wave}  foes ${w.aliveCount}  zoom ${String(dist).padStart(3)}: draws ${s[0].toFixed(0).padStart(3)}  triangles ${(s[1] / 1e3).toFixed(0).padStart(5)}k  vertices ${(s[2] / 1e3).toFixed(0).padStart(5)}k  vertex texture reads ${(s[3] / 1e6).toFixed(2).padStart(6)}M  sent ${(bytes / N / 1024).toFixed(0).padStart(4)} KiB in ${(writes / N).toFixed(0)}`);
    if (process.env.SENT) for (const [k, v] of [...sent].sort((p, q) => q[1] - p[1]).slice(0, 9)) if (v > 0) console.log(`     ${(v / N / 1024).toFixed(1).padStart(6)} KiB  ${k}`);
    if (process.env.OUT) { const p = await renderer.readRenderTargetPixelsAsync(renderer.getRenderTarget()!, 0, 0, W, H); fs.writeFileSync(`${process.env.OUT}-${alive}-${dist}.raw`, Buffer.from(p.buffer, p.byteOffset, p.byteLength)); fs.writeFileSync(`${process.env.OUT}.wgsl`, dump); }
    if (process.env.BY) for (const [k, q] of [...by].sort((p, q) => q[1][1] - p[1][1]).slice(0, 14)) console.log(`     ${k.padEnd(26)} ${q.map((v) => Math.round(v / N)).join('  ')}`);
  }
}
process.exit(0);
