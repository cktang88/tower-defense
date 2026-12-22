// How much of a packed late-wave lane the TOWERS' shots, bursts and beams hide (FxRenderer; coverage.mts measures the status
// and element signs). Eight towers of one element stand by the thickest part of a real wave 19 and fire for a few seconds;
// a dozen moments are compared with the same picture without effects.
//   node --import tsx tools/lightrender/shot-coverage.mts [element,...] [outdir]      exits 1 when a mean is over a third
import { installGlobals, fakeCanvas } from './env.mts';
installGlobals();
{ const g = globalThis as any, c2 = new Proxy({}, { get: (o: any, k) => (k in o ? o[k] : () => ({ width: 0 })), set: (o: any, k, v) => { o[k] = v; return true; } });
  const mk = () => ({ ...fakeCanvas(), style: {}, getContext: () => c2, appendChild() {}, remove() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 }) });
  g.document.createElement = mk; g.document.body = mk(); g.getComputedStyle = () => ({ position: 'relative' }); }
const THREE = await import('three/webgpu');
const { stage } = await import('./stage.mts');
const { FxRenderer } = await import('../../src/render/fx/index.ts');
const { PNG } = await import('pngjs'); const fs = await import('node:fs');
const LIMIT = 0.34, W = 1280, H = 720, MOMENTS = 10;
const els = (process.argv[2] ?? 'fire,frost,lightning,gravity,poison,arcane,gold').split(','), out = process.argv[3];
let bad = 0, time = 200;
const s = await stage(THREE, { wave: 19, seed: 3, seconds: 24, env: false, w: W, h: H }), { w, game: g, scene, camera, horde, fx: el2 } = s;
const look = { x: camera.position.x, z: camera.position.z - Math.cos(0.98) * 62 }; // the spot the stage looks at
// the crowd must outlast seven elements: five foes in six do not die
for (let i = 0; i < w.eCount; i++) if (w.eAlive[i] && i % 6) w.eHp[i] = w.eMaxHp[i] = 1e9;
const renderer = new THREE.WebGPURenderer({ canvas: fakeCanvas(W, H), antialias: false }); await renderer.init();
const rt = new THREE.RenderTarget(W, H, { type: THREE.UnsignedByteType });
el2.group.visible = false; const gf = scene.getObjectByName('element-ground'); if (gf) gf.visible = false;
const eng = { renderer: { domElement: fakeCanvas(W, H) }, scene, camera, fx: null, quality: 'low' } as any, fx = new FxRenderer(eng), group = scene.getObjectByName('FxRenderer')!;
fx.groundAt = () => 0;
for (const el of els) {
  for (const t of [...w.towers]) w.removeTower(t.id);
  w.projectiles.length = 0; w.fields.length = 0; let n = 0;
  for (let r = 6; r < 22 && n < 8; r += 2) for (let a = 0; a < 12 && n < 8; a++) {
    const x = look.x + Math.sin(a * 0.52) * r, z = look.z + Math.cos(a * 0.52) * r;
    if (!g.canPlace(x, z)) continue;
    const t = w.placeTower({ delivery: ['cannon', 'nova', 'bolt', 'arc', 'beam', 'cannon', 'meteor', 'bolt'][n], element: el, mods: n % 3 === 0 ? ['explosive', 'multishot'] : ['rapid'], when: n % 2 ? 'kill' : 'none', what: 'nova' }, x, z);
    if (t) { t.level = 8; n++; }
  }
  w.recompileAll();
  let sum = 0, worst = 0, pic: Uint8Array | null = null;
  const shoot = async (on: boolean) => { group.visible = on; for (const k of ['blobs', 'bars', 'shield', 'dust']) (horde as any)[k].mesh.visible = false; (horde as any).status.pool.mesh.visible = false; renderer.setRenderTarget(rt); renderer.render(scene, camera); return (await renderer.readRenderTargetPixelsAsync(rt, 0, 0, W, H)) as Uint8Array; };
  for (let m = 0; m < MOMENTS; m++) {
    for (let k = 0; k < 24; k++) {
      time += 1 / 40; w.tick(1 / 40); const o = w.drain();
      fx.frame({ projectiles: w.projectiles, fields: w.fields, beams: w.beams, events: o.events, numbers: [], dt: 1 / 40, time, alive: w.aliveCount, towers: w.towers, bosses: [] });
      fx.setBudget(w.aliveCount > 6000 ? 2 : w.aliveCount > 2500 ? 1 : 0);
    }
    s.horde.update(w, 1 / 40, time);
    const a = await shoot(false), b = await shoot(true); let foe = 0, hid = 0;
    for (let i = 0; i < a.length; i += 4) { if (a[i] + a[i + 1] + a[i + 2] < 36) continue; foe++; if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > 40) hid++; }
    const c = hid / Math.max(1, foe); sum += c; if (c > worst) { worst = c; pic = b.slice(); }
  }
  const mean = sum / MOMENTS; if (mean > LIMIT) bad++;
  console.log(`${el.padEnd(10)} hides ${(mean * 100).toFixed(0)}% on average, ${(worst * 100).toFixed(0)}% at worst (${n} towers)${mean > LIMIT ? '   OVER A THIRD' : ''}`);
  if (out && pic) { const png = new PNG({ width: W, height: H }); for (let i = 0; i < pic.length; i++) png.data[i] = i % 4 === 3 ? 255 : pic[i]; fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(`${out}/${el}.png`, PNG.sync.write(png)); }
}
process.exit(bad ? 1 : 0);
