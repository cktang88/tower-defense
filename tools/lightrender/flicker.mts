// How much does the picture shimmer when the camera creeps? The real engine and battlefield in plain Node.
//   node --import tsx tools/lightrender/flicker.mts [views=62,120,150/0.4] [out-prefix]
// A 1080p view (a W x H part of it is drawn) is moved by fractions of a pixel. Each picture is lightly blurred, moved back and compared:
// whatever still changes is shimmer. Printed per kind of thing: mean and worst-twentieth change, in steps of 0..255.
// Under 1 nobody notices; above 3 it is what a player calls flicker. W=960 H=540  Q=high|ultra|low  LR_BIOME=barrows|frost|inferno  LR_TARGET=x,z  FOES=400
// STEPS=6 frames compared, after WARM=5  LIST=1 names what is in the scene  OFF=x,y the part that is drawn (0..1)  Q_URL='...' the page's own switches  SAY=1
// TRY='engine.post.debug.ink=0;;engine.post.debug.ink=1' measures once after each of these
// SERVE=file keeps the scene up for more (see the end)
// MASKS=dir keeps which pixels belong to which kind of thing between runs (fewer pictures to draw, and the same pixels compared before and after)
// <out>-<view>.png: the picture; <out>-<view>-moving.png: the last frame of the creep; <out>-<view>-shimmer.png: the change x8.
import { installGlobals, fakeCanvas } from './env.mts';
import { PNG } from 'pngjs';
import fs from 'node:fs';
const W = Number(process.env.W ?? 960), H = Number(process.env.H ?? 540), FW = 1920, FH = 1080, [views = '62,120,150/0.4', out] = process.argv.slice(2);
installGlobals(); const g = globalThis as any;
const say = (s: string) => { if (process.env.SAY) console.error(`[${(performance.now() / 1000).toFixed(0)} s] ${s}`); };
{
  const ctx2d = new Proxy({}, { get: (o: any, k) => (k in o ? o[k] : () => ({ width: 0 })), set: (o: any, k, v) => { o[k] = v; return true; } });
  const mk = () => ({ ...fakeCanvas(W, H), style: {}, getContext: (k: string) => (k === '2d' ? ctx2d : null), appendChild() {}, remove() {}, setAttribute() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: W, height: H }) });
  g.document.createElement = mk; g.document.createElementNS = mk; g.document.body = mk(); g.getComputedStyle = () => ({ position: 'relative' });
  g.location = { search: `?${process.env.Q_URL ?? ''}`, href: 'http://localhost/' }; g.innerWidth = W; g.innerHeight = H; g.devicePixelRatio = 1;
}
const biome = (process.env.LR_BIOME ??= 'barrows') as 'barrows', FOES = Number(process.env.FOES ?? 400);
let rs = 7; Math.random = () => ((rs = (rs * 16807) % 2147483647) / 2147483647); // the same picture every time
const THREE: any = await import('three/webgpu'), { createEngine } = await import('../../src/render/engine.ts'), { heightAt, FORTRESS, canBuild } = await import('../../src/sim/map.ts');
const { buildFortress, TowerRenderer } = await import('../../src/render/structures/index.ts'); await (await import('../structures-scenes/node-assets.mts')).useNodeAssets(THREE);
const engine: any = await createEngine(g.document.body, process.env.Q ?? 'high'), { renderer, scene, camera } = engine;
Object.defineProperty(renderer.domElement, 'height', { get: () => FH, set() {} }); // shapes are chosen as in the whole window
const { env, map } = await ((await import('./examples/environment.mts')).default as any)(THREE, engine);
const fortress = buildFortress(engine, FORTRESS.x, FORTRESS.h, FORTRESS.z); scene.add(fortress.group); engine.setWorld(map, biome);
say('battlefield');
const { RECIPES } = await import('../perf/stage.mts'), { World } = await import('../../src/sim/world.ts'), { ENEMY_TYPES } = await import('../../src/sim/enemies.ts'), { HordeRenderer } = await import('../../src/render/horde/index.ts'), { loadHordeAssetsNode } = await import('../horde/assets-node.mts');
const w: any = new World(map, 3), kinds = ['goblin', 'skeleton', 'goblin', 'orc', 'skeleton', 'goblin', 'shaman', 'skeleton', 'orc', 'imp', 'goblin', 'ogre'];
w.lives = w.maxLives = 1e9; let placed = 0;
for (const off of [7, -7]) for (const p of map.paths) for (let k = 4; k < p.pts.length / 2 && placed < 24; k += 9) { const x = p.pts[k * 2] + off, z = p.pts[k * 2 + 1] + off * 0.5; if (canBuild(map, x, z) && w.towers.every((o: any) => Math.hypot(o.x - x, o.z - z) > 6)) { const o = w.placeTower(RECIPES[placed % RECIPES.length], x, z); if (o) { o.level = 8; placed++; } } }
for (let i = 0; i < FOES; i++) { const n = i % map.paths.length; w.spawn(ENEMY_TYPES.findIndex((e: any) => e.kind === kinds[(i * 5 + n) % kinds.length]), n, 0, 40, map.paths[n].length * (0.1 + 0.85 * ((i * 0.618034) % 1))); }
const horde: any = new HordeRenderer(engine, { assets: false }), a = await loadHordeAssetsNode(); horde.useAssets(a.models, a.anim); horde.setBiome(biome);
const towers: any = new TowerRenderer(engine); let t = 10;
for (let i = 0; i < 30; i++) { t += 1 / 40; horde.update(w, 1 / 40, t); towers.sync(w.towers, 1 / 40, t); }
{ const { markInk, INK } = await import('../../src/render/post/ink.ts'); markInk(horde.group, INK.enemy); markInk(towers.group, INK.structure); markInk(fortress.group, INK.structure); } // as main.ts does: outlines, and what may have moved
say('foes and towers');
for (const v of engine.fx?.post?.waveData ?? []) v.w = 0;
if (process.env.LIST) { const seen = new Map<string, number>(); scene.traverse((o: any) => { if (o.isMesh) { let p = o, s = ''; while (p && p !== scene) { s = `${p.name || p.type}/${s}`; p = p.parent; } s = s.replace(/\d+/g, '#'); seen.set(s, (seen.get(s) ?? 0) + 1); } }); for (const [s, n] of seen) console.log(n, s); }

const [tx, tz] = (process.env.LR_TARGET ?? '0,5').split(',').map(Number), ty = Math.max(0, heightAt(map, tx, tz)), [offX, offY] = (process.env.OFF ?? '0.5,0.5').split(',').map(Number);
camera.aspect = FW / FH;
const look = (d: number, p = 0.98, yaw = 0) => { camera.position.set(tx + Math.sin(yaw) * Math.cos(p) * d, ty + Math.sin(p) * d, tz + Math.cos(yaw) * Math.cos(p) * d); camera.lookAt(tx, ty, tz); camera.updateMatrixWorld(); env.update(0.016, 4); fortress.update(0, 4, 1); env.setShadowFocus(tx, tz, Math.min(110, Math.max(60, d * 0.9))); };
const move = (dx: number, dy: number) => { camera.setViewOffset(FW, FH, (FW - W) * offX + dx, (FH - H) * offY + dy, W, H); camera.updateProjectionMatrix(); };
const rt = new THREE.RenderTarget(W, H, { type: THREE.UnsignedByteType }); renderer.setRenderTarget(rt);
const shot = async (n = 1) => { const t0 = performance.now(); try { return await shot1(n); } finally { say(`picture ${((performance.now() - t0) / 1000).toFixed(1)} s`); } };
const shot1 = async (n: number) => {
  let px: any; for (let i = 0; i < n; i++) { engine.render(); px = await renderer.readRenderTargetPixelsAsync(rt, 0, 0, W, H); }
  const row = px.length === W * H * 4 ? W * 4 : Math.ceil(W * 4 / 256) * 256, o = new Uint8Array(W * H * 4); for (let y = 0; y < H; y++) o.set(px.subarray(y * row, y * row + W * 4), y * W * 4); return o;
};
const save = (name: string, f: (i: number) => [number, number, number]) => { const im = new PNG({ width: W, height: H }); for (let i = 0; i < W * H; i++) { const c = f(i); im.data[i * 4] = c[0]; im.data[i * 4 + 1] = c[1]; im.data[i * 4 + 2] = c[2]; im.data[i * 4 + 3] = 255; } fs.writeFileSync(`${out}-${name}.png`, PNG.sync.write(im)); };
/** border left out: the camera creeps this far at most */
const EDGE = 12;
/** brightness as shown, moved right and down by (fx, fy) of a pixel with a cubic, after smoothing 1-4-6-4-1 both ways: finer than that the move itself would show up as shimmer */
const soft = (o: Uint8Array, mx: number, my: number): Float32Array => {
  const ix = Math.floor(mx), iy = Math.floor(my), fx = mx - ix, fy = my - iy;
  const cubic = (f: number) => [((-f + 2) * f - 1) * f / 2, ((3 * f - 5) * f * f + 2) / 2, ((-3 * f + 4) * f + 1) * f / 2, (f - 1) * f * f / 2], blur = [1, 4, 6, 4, 1];
  /** the smoothing and the move in one: 8 taps, from 4 before to 3 after */
  const taps = (f: number) => { const c = cubic(1 - f), k = new Array(8).fill(0); blur.forEach((b, i) => c.forEach((v, j) => { k[i + j] += (b / 16) * v; })); return k; };
  const kx = taps(fx), ky = taps(fy), L = new Float32Array(W * H), r = new Float32Array(W * H), q = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) L[i] = 0.2126 * o[i * 4] + 0.7152 * o[i * 4 + 1] + 0.0722 * o[i * 4 + 2];
  for (let y = 0; y < H; y++) for (let x = EDGE; x < W - EDGE; x++) { let v = 0; for (let k = 0; k < 8; k++) v += L[y * W + x + k - 4 - ix] * kx[k]; r[y * W + x] = v; }
  for (let y = EDGE; y < H - EDGE; y++) for (let x = EDGE; x < W - EDGE; x++) { let v = 0; for (let k = 0; k < 8; k++) v += r[(y + k - 4 - iy) * W + x] * ky[k]; q[y * W + x] = v; }
  return q;
};
/** what each kind of thing is called in the scene */
const KINDS: [string, RegExp][] = [
  ['grass', /^grass$/], ['trees, bushes', /^(pines|oaks|dead-trees|bushes)/], ['rocks', /^(boulders|rock-clusters|gorge-spikes|edge-stones)/], ['ruins, fences', /^(ruin-walls|pillars|standing-stones|graves|fences|braziers|portal-gates)$/],
  ['fortress', /^fortress$/], ['bridges', /^bridges$/], ['towers', /^towers?$/], ['foes', /^horde$/], ['mountains', /^terrain-skirt$/], ['ground', /^terrain$/],
];
const STEPS = Number(process.env.STEPS ?? 6), WARM = Number(process.env.WARM ?? 5), TRY = (process.env.TRY ?? '').split(';;'), later = Object.getPrototypeOf(async () => {}).constructor, sun = scene.getObjectByName('sun');
const lab = { shot, look, move, W, H, out, keep: (name: string, o: Uint8Array) => save(name, (i) => [o[i * 4], o[i * 4 + 1], o[i * 4 + 2]]), walk(dt: number) { w.tick(dt); w.drain(); t += dt; horde.update(w, dt, t); } };
let no = 0;
async function measure(view: string, code: string, tag: string): Promise<void> {
  if (code) { console.log(`-- ${code.slice(0, 200)}`); await new later('engine', 'THREE', 'horde', 'towers', 'env', 'say', 'w', 'lab', code)(engine, THREE, horde, towers, env, console.log, w, lab); }
  const [d, p, yaw] = view.split('/').map(Number); look(d, p, yaw); move(0, 0); sun.shadow.autoUpdate = false; sun.shadow.needsUpdate = true;
  t += 1e-4; horde.update(w, 1e-4, t);
  const base = await shot(3); say(`view ${view}`);
  const n = W * H, sum = new Float32Array(n), sq = new Float32Array(n);
  for (let s = -WARM; s < STEPS; s++) { // a creeping camera: a third of a pixel a frame, slanting
    const fx = (s + WARM) * 0.37, fy = (s + WARM) * 0.23; move(fx, fy);
    if (s < 0) { await shot(); continue; }
    const raw = await shot(), q = soft(raw, fx, fy); if (out && s === STEPS - 1) save(`${tag}-moving`, (i) => [raw[i * 4], raw[i * 4 + 1], raw[i * 4 + 2]]); for (let k = 0; k < n; k++) { sum[k] += q[k]; sq[k] += q[k] * q[k]; }
  }
  move(0, 0);
  const dev = new Float32Array(n); for (let i = 0; i < n; i++) dev[i] = Math.sqrt(Math.max(0, sq[i] / STEPS - (sum[i] / STEPS) ** 2));
  const say1 = (name: string, on: (i: number) => boolean) => { const v: number[] = []; for (let y = EDGE; y < H - EDGE; y++) for (let x = EDGE; x < W - EDGE; x++) { const i = y * W + x; if (on(i)) v.push(dev[i]); } if (v.length < 60) return; v.sort((a, b) => a - b); console.log(`${view.padEnd(9)} ${name.padEnd(13)} ${(v.length / n * 100).toFixed(1).padStart(5)}%  mean ${(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2).padStart(5)}  p95 ${v[Math.floor(v.length * 0.95)].toFixed(1).padStart(5)}`); };
  say1('everything', () => true);
  // whose pixels: what changes when the thing is left out
  if (!process.env.QUICK) for (const [name, re] of KINDS) {
    const key = process.env.MASKS && `${process.env.MASKS}/${[biome, W, H, tx, tz, offX, offY, view, name].join('_').replace(/[^\w.-]/g, '-')}.bin`;
    if (key && fs.existsSync(key)) { const m = fs.readFileSync(key); if (m.length) say1(name, (i) => m[i] > 0); continue; }
    const off: any[] = []; scene.traverse((o: any) => { if (re.test(o.name)) o.traverse((x: any) => off.push([x, x.layers.mask])); }); if (!off.length) { if (key) fs.writeFileSync(key, ''); continue; }
    for (const [o] of off) o.layers.mask = 0; const bare = await shot(); for (const [o, m] of off) o.layers.mask = m;
    const own = new Uint8Array(n); for (let i = 0; i < n; i++) own[i] = Math.abs(base[i * 4] - bare[i * 4]) + Math.abs(base[i * 4 + 1] - bare[i * 4 + 1]) + Math.abs(base[i * 4 + 2] - bare[i * 4 + 2]) > 24 ? 1 : 0;
    if (key) fs.writeFileSync(key, own);
    say1(name, (i) => own[i] > 0);
  }
    if (out) { save(tag, (i) => [base[i * 4], base[i * 4 + 1], base[i * 4 + 2]]); save(`${tag}-shimmer`, (i) => { const v = Math.min(255, dev[i] * 8); return [v, v, v]; }); }
}
for (const view of views.split(',')) for (const code of TRY) await measure(view, code, view.replace(/\//g, '_') + (TRY.length > 1 ? `-${no++}` : ''));
// SERVE=file: stays up; whenever the file appears, its first line is a view, the rest is run and measured, and the file goes away ('run': only run)
for (const f = process.env.SERVE; f;) {
  if (!fs.existsSync(f)) { await new Promise((r) => setTimeout(r, 200)); continue; }
  const [view, ...code] = fs.readFileSync(f, 'utf8').split('\n'); if (view === 'quit') { fs.unlinkSync(f); break; }
  if (view === 'run') { await new later('engine', 'THREE', 'horde', 'say', 'w', 'lab', code.join('\n'))(engine, THREE, horde, console.log, w, lab).catch((e: any) => console.log(String(e?.stack ?? e))); console.log('== done'); fs.unlinkSync(f); continue; }
  await measure(view, code.join('\n'), `s${no++}`).catch((e) => console.log(String(e?.stack ?? e))); console.log('== done'); fs.unlinkSync(f);
}
process.exit(0);
