// The effects on the real battlefield, through the real engine (scene pass, masks, bloom, grade), in plain Node on WebGPU.
//   node --import tsx tools/lightrender/world.mts <out-prefix> [bursts,shots,spells,spell,foes,battle,battle1,patches] [zooms=62] [ages=0.25, or 'peak' by itself: when the screen rushes hardest]
// Writes <out>-<what>-<zoom>-<age>.png: the picture, and below it the difference from the same view without the effects, x20.
// A piece that shows its border is a rectangle there. LR_BIOME=barrows|frost|inferno  LR_TARGET=x,z  W=640 H=360  Q=high  SAY=1  LR_THREE=1
import { installGlobals, fakeCanvas } from './env.mts';
import { PNG } from 'pngjs';
import { luminance } from './metrics.mts';
import fs from 'node:fs';
const W = Number(process.env.W ?? 640), H = Number(process.env.H ?? 360), [out = 'world', what = 'bursts,shots,spells,foes', zooms = '62', ages = '0.25'] = process.argv.slice(2);
installGlobals();
const say = (s: string) => { if (process.env.SAY) console.error(`[${(performance.now() / 1000).toFixed(0)} s] ${s}`); };
const g = globalThis as any;
{
  const ctx2d = new Proxy({}, { get: (o: any, k) => (k in o ? o[k] : () => ({ width: 0 })), set: (o: any, k, v) => { o[k] = v; return true; } });
  const mk = () => ({ ...fakeCanvas(W, H), style: {}, getContext: (k: string) => (k === '2d' ? ctx2d : null), appendChild() {}, remove() {}, setAttribute() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: W, height: H }) });
  g.document.createElement = mk; g.document.createElementNS = mk; g.document.body = mk(); g.getComputedStyle = () => ({ position: 'relative' });
  g.location = { search: '', href: 'http://localhost/' }; g.innerWidth = W; g.innerHeight = H; g.devicePixelRatio = 1;
}
let rs = 7; Math.random = () => ((rs = (rs * 16807) % 2147483647) / 2147483647);
const THREE: any = await import('three/webgpu');
const { createEngine } = await import('../../src/render/engine.ts');
const { heightAt } = await import('../../src/sim/map.ts');
const { FxRenderer } = await import('../../src/render/fx/index.ts');
const { World } = await import('../../src/sim/world.ts');
const { ENEMY_TYPES } = await import('../../src/sim/enemies.ts');
const engine: any = await createEngine(g.document.body, (process.env.Q ?? 'high') as any), { renderer, camera } = engine, biome = (process.env.LR_BIOME ??= 'barrows');
const { env, map } = await ((await import('./examples/environment.mts')).default as any)(THREE, engine);
if (process.env.LR_THREE) delete engine.renderer._nodes.updateForRender; // values brought up to date three's own way: the picture must be the same (render/lessupdates.ts)
engine.setWorld(map, biome);
if (process.env.SHADE) engine.scene.traverse((o: any) => { if (o.isDirectionalLight) o.intensity = 0; }); // the whole land in shade, to measure foes there
const fx: any = new FxRenderer(engine); fx.groundAt = (x: number, z: number) => heightAt(map, x, z);
const EL = ['fire', 'frost', 'lightning', 'gravity', 'poison', 'arcane', 'gold'] as const;
const [tx, tz] = (process.env.LR_TARGET ?? '0,5').split(',').map(Number), p = 0.98, ty = Math.max(0, heightAt(map, tx, tz));
let d = 62;
/** place i of `cols` a row, spread over what this zoom shows */
const at = (i: number, cols = 7) => { const s = d / 62, x = tx + ((i % cols) - (cols - 1) / 2) * 8.4 * s, z = tz + (Math.floor(i / cols) - 1.3) * 10 * s; return { x, z, y: Math.max(0, heightAt(map, x, z)) }; };
let ev: any[] = [], still: any = {}, later = (_dt: number, _t: number, _on: boolean) => {}, foes: any = null;
const SPELLS = ['meteor', 'nova', 'tornado', 'storm', 'explosion', 'pillar'] as const;
let only = -1; // the one spell to cast, or all six
async function spells(n: number): Promise<void> {
  SPELLS.forEach((spell, i) => { if (n === 1 ? i !== Math.max(0, only) : i >= n) return; const a = at(i * 2 + (i > 2 ? 2 : 0), 6); ev.push({ t: 'cast', spell, element: EL[i], x0: a.x - 4, y0: a.y + 8, z0: a.z, x1: a.x, y1: a.y, z1: a.z, power: 1 }); });
}
async function set(show: string): Promise<void> {
  if (show === 'patches') return patches();
  if (show.startsWith('battle')) { await set('foes'); const was = later; later = (dt, t) => was(dt, t, false); await spells(show === 'battle1' ? 1 : 6); return; } // spells over foes that suffer nothing
ev = []; still = { projectiles: [], fields: [], beams: [] };
if (show === 'bursts') {
  EL.forEach((element, i) => ev.push({ t: 'explode', ...at(i), element, radius: 2.4 }, { t: 'nova', ...at(i + 7), element, radius: 3.2 }, { t: 'hit', ...at(i + 14), element, size: 1.4, crit: i % 2 === 0 }, { t: 'meteorWarn', ...at(i + 21), element, radius: 2.4, delay: 1.2 }));
  ev.push({ t: 'quake', ...at(17), radius: 5 }, { t: 'gold', ...at(15), amount: 9 }, { t: 'shatter', ...at(19), scale: 1.5 });
} else if (show === 'shots') {
  EL.forEach((element, i) => {
    const a = at(i), b = at(i + 7), c = at(i + 14), e = at(i + 21), kind = (['bolt', 'orb', 'shard', 'familiar', 'mine', 'bolt', 'orb'] as const)[i];
    still.projectiles.push({ active: true, element, x: a.x, y: a.y + 2, z: a.z, vx: 26, vy: 0, vz: 6, size: 0.6, life: 2, age: 0.5, kind, style: 1 << i, gen: 0, towerId: 1, px: a.x - 1, py: a.y + 2, pz: a.z - 0.3 });
    still.fields.push({ active: true, kind: (['burn', 'ice', 'static', 'singularity', 'venom', 'arcane', 'gold'] as const)[i], element, ...b, y: b.y + (i === 3 ? 2 : 0), radius: 3, life: 3, maxLife: 5, towerId: 1 });
    still.beams.push({ x0: c.x - 3, y0: c.y + 3, z0: c.z, x1: c.x + 3, y1: c.y + 1, z1: c.z + 1, width: 0.4, element, intensity: 1, src: 0 });
    ev.push({ t: 'arc', x0: e.x - 3, y0: e.y + 3, z0: e.z, x1: e.x + 3, y1: e.y + 1, z1: e.z, element }, { t: 'muzzle', towerId: 1, x: e.x, y: e.y + 2, z: e.z + 2, element, delivery: 'cannon', dx: 1, dy: 0, dz: 0, size: 1.4 });
  });
} else if (show.startsWith('spell')) await spells(show === 'spell' ? 1 : 6);
else { // the same foes with and without what afflicts them
  const { HordeRenderer } = await import('../../src/render/horde/index.ts'), { ElementFx } = await import('../../src/render/elements/index.ts'), { loadHordeAssetsNode } = await import('../horde/assets-node.mts');
  if (foes) { foes(); return; }
  const w: any = new World(map, 3), horde: any = new HordeRenderer(engine, { assets: false }), a = await loadHordeAssetsNode(); horde.useAssets(a.models, a.anim); horde.setBiome(biome as any);
  const el: any = new ElementFx(engine); el.attach(horde); el.setWorld(map);
  const SIGNS = [['eBurn', 3], ['eChill', 3], ['eFrozen', 3], ['ePoison', 4], ['eShield', 60], ['eShock', 2], ['eGrav', 2]] as const, kinds = ['goblin', 'orc', 'skeleton', 'ogre'];
  for (let i = 0; i < 28; i++) w.spawn(ENEMY_TYPES.findIndex((e) => e.kind === kinds[Math.floor(i / 7)]), 0, 0, 1e3, 40);
  foes = () => { for (let k = 0; k < 28; k++) { const q = at(k); w.eX[k] = q.x; w.eY[k] = q.y; w.eZ[k] = q.z; } };
  foes();
  later = (dt, t, on) => { for (let i = 0; i < 28; i++) { const [k, v] = SIGNS[i % 7]; w[k][i] = on ? v : 0; if (k === 'ePoison') w.ePoisonT[i] = on ? 3 : 0; } el.beginFrame(dt, t); horde.update(w, dt, t); el.update(w, 5, dt, on ? ev.splice(0) : []); };
}
}
for (const v of engine.fx?.post?.waveData ?? []) v.w = 0;
/** ground patches of five elements under the same foes: one patch behind, ten on top of each other in front */
const PATCH = [['burn', 'fire'], ['ice', 'frost'], ['static', 'lightning'], ['singularity', 'gravity'], ['venom', 'poison']] as const, CROWD = ['goblin', 'skeleton', 'ogre'] as const, PR = 3.6;
const heap = Array.from({ length: 10 }, (_, k) => ({ x: tx + ((k % 5) - 2) * 12.5, z: tz + (k < 5 ? -10 : 6), kind: k % 5, n: k < 5 ? 1 : 10 }));
let herd: any = null; const stands: { x: number; y: number; z: number; kind: number; heap: number; tall: number }[] = [];
async function patches(): Promise<void> {
  ev = []; still = { projectiles: [], fields: [], beams: [] };
  for (const h of heap) for (let i = 0; i < h.n; i++) {
    const a = i * 2.4, q = h.n > 1 ? 0.55 * Math.sqrt(i) : 0, x = h.x + Math.cos(a) * q, z = h.z + Math.sin(a) * q, [kind, element] = PATCH[h.kind];
    still.fields.push({ active: true, kind, element, x, z, y: Math.max(0, heightAt(map, x, z)) + (kind === 'singularity' ? 2.2 : 0), radius: PR, life: 4, maxLife: 5, towerId: 1 });
  }
  const { HordeRenderer } = await import('../../src/render/horde/index.ts'), { loadHordeAssetsNode } = await import('../horde/assets-node.mts');
  if (!process.env.PROPS) engine.scene.traverse((o: any) => { if (o.isMesh && o.parent?.name === 'environment' && !/terrain|bridge|skirt/.test(o.name)) o.layers.set(9); }); // nothing stands in front of the foes (PROPS=1: trees and all)
  if (herd) { herd.group.visible = true; return; }
  const w: any = new World(map, 3), a = await loadHordeAssetsNode(); herd = new HordeRenderer(engine, { assets: false }); herd.useAssets(a.models, a.anim); herd.setBiome(biome as any);
  heap.forEach((h, k) => [0, 1, 0, 1, 2, 0, 1].forEach((kind, i) => {
    const b = i * 1.05 + 0.4, q = kind === 2 ? 0.9 : 2.3, x = h.x + Math.cos(b) * q, z = h.z + Math.sin(b) * q, n = stands.length;
    w.spawn(ENEMY_TYPES.findIndex((e) => e.kind === CROWD[kind]), 0, 0, 1e3, 40); w.eX[n] = x; w.eZ[n] = z; w.eY[n] = Math.max(0, heightAt(map, x, z));
    stands.push({ x, y: w.eY[n], z, kind, heap: k, tall: kind === 2 ? 3 : 1.6 });
  }));
  later = (dt, t) => { herd.update(w, dt, t); };
}
/** how far each kind of foe stands out from the ground it stands on (contrast() of the mean colours): with = the picture, bare = without foes */
function measure(withFoes: Uint8Array, bare: Uint8Array): void {
  const v = new THREE.Vector3(), px = (x: number, y: number, z: number) => { v.set(x, y, z).project(camera); return [(v.x * 0.5 + 0.5) * W, (0.5 - v.y * 0.5) * H]; };
  const lum = (o: Uint8Array, i: number) => luminance(new THREE.Color(o[i] / 255, o[i + 1] / 255, o[i + 2] / 255)), body = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) body[i] = Math.abs(withFoes[i * 4] - bare[i * 4]) + Math.abs(withFoes[i * 4 + 1] - bare[i * 4 + 1]) + Math.abs(withFoes[i * 4 + 2] - bare[i * 4 + 2]) > 30 ? 1 : 0;
  const rows: string[] = [];
  heap.forEach((h, k) => {
    const y = Math.max(0, heightAt(map, h.x, h.z)), [cx, cy] = px(h.x, y, h.z), [ex] = px(h.x + PR * 0.85, y, h.z), [, ey] = px(h.x, y, h.z + PR * 0.85), rx = ex - cx, ry = ey - cy;
    let g = 0, gn = 0; const f = [0, 0, 0], fn = [0, 0, 0], all: number[][] = [[], [], []];
    for (let y = Math.max(0, Math.floor(cy - ry)); y <= Math.min(H - 1, cy + ry); y++) for (let x = Math.max(0, Math.floor(cx - rx)); x <= Math.min(W - 1, cx + rx); x++) if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1) { const i = y * W + x; if (!body[i]) { g += lum(withFoes, i * 4); gn++; } }
    for (const s of stands) if (s.heap === k) { // the upper two thirds of the body: the foot is in its own shadow
      const [x0, y0] = px(s.x, s.y + s.tall * 0.35, s.z), [, y1] = px(s.x, s.y + s.tall, s.z), hw = Math.max(2, (y0 - y1) * 0.35);
      for (let y = Math.max(0, Math.round(y1)); y <= Math.min(H - 1, y0); y++) for (let x = Math.max(0, Math.round(x0 - hw)); x <= Math.min(W - 1, x0 + hw); x++) { const i = y * W + x; if (body[i]) { const L = lum(withFoes, i * 4); all[s.kind].push(L); f[s.kind] += L; fn[s.kind]++; } }
    }
    const G = g / Math.max(1, gn);
    rows.push(`${PATCH[h.kind][0]} x${h.n}: ground ${G.toFixed(3)}  ` + CROWD.map((c, i) => { const F = f[i] / Math.max(1, fn[i]); const lit = all[i].sort((a, b) => b - a).slice(0, Math.ceil(all[i].length / 2)), T = lit.reduce((a, b) => a + b, 0) / Math.max(1, lit.length), K = (v: number) => ((Math.max(v, G) + 0.05) / (Math.min(v, G) + 0.05)).toFixed(1); return `${c} ${K(F)}, lit side ${K(T)} (${fn[i]} px)`; }).join('  '));
  });
  console.log(rows.join('\n'));
}
let t = 10;
const step = (dt: number, events: any[], on: boolean) => { t += dt; fx.frame({ projectiles: on ? still.projectiles : [], fields: on ? still.fields : [], beams: on ? still.beams : [], events, numbers: [], dt, time: t, alive: 50, bosses: [], towers: [] }); later(dt, t, on); };
const rt = new THREE.RenderTarget(W, H, { type: THREE.UnsignedByteType }); renderer.setRenderTarget(rt);
const shot = async (n: number) => {
  let px: any; env.update(0.016, 4); env.setShadowFocus(tx, tz, Math.min(110, Math.max(60, d * 0.9)));
  for (let i = 0; i < n; i++) { engine.render(); px = await renderer.readRenderTargetPixelsAsync(rt, 0, 0, W, H); await new Promise((r) => setTimeout(r, 30)); }
  const row = px.length === W * H * 4 ? W * 4 : Math.ceil(W * 4 / 256) * 256, o = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) o.set(px.subarray(y * row, y * row + W * 4), y * W * 4);
  return o;
};
/** when the screen rushes hardest after these events, found by playing them once unseen */
const peak = () => {
  const X = (engine.fx as any)?.post; let best = 0, when = 0;
  for (let k = 1; k <= 180; k++) { step(1 / 60, k === 1 ? ev : [], true); if (X.zoomAmount.value > best) { best = X.zoomAmount.value; when = k / 60; } }
  for (let k = 0; k < 400; k++) step(1 / 30, [], false);
  return { best, when };
};
for (const zoom of zooms.split(',')) for (const show of what.split(',')) {
  d = Number(zoom); camera.position.set(tx, ty + Math.sin(p) * d, tz + Math.cos(p) * d); camera.lookAt(tx, ty, tz); camera.updateMatrixWorld();
  await set(show);
  for (let k = 0; k < 400; k++) step(1 / 30, [], false); // what the last ones left behind is gone
  say(`${show} at ${zoom}`);
  let hardest = ages.includes('peak') ? peak() : { best: 0, when: 0 };
  if (ages.includes('peak') && show === 'battle1') { // the heaviest of the six by itself
    let w = 0; for (let i = 0; i < 6; i++) { only = i; ev = []; await spells(1); const q = peak(); say(`${SPELLS[i]} rushes ${q.best.toFixed(4)} at ${q.when.toFixed(2)} s`); if (i === 0 || q.best > hardest.best) { hardest = q; w = i; } }
    only = w; ev = []; await spells(1);
  }
  if (herd) herd.group.visible = false;
  const empty = await shot(3); if (herd) herd.group.visible = true; let gone = 0;
  step(1 / 60, show === 'foes' ? [] : ev, true);
  for (const age of ages.split(',')) {
    const upTo = age === 'peak' ? hardest.when - 1 / 60 : Number(age);
    for (; gone < upTo - 1e-6; gone += 1 / 60) step(1 / 60, [], true);
    { const X = (engine.fx as any)?.post; if (X) say(`rush ${X.zoomAmount.value.toFixed(4)} colour split ${X.chroma.value.toFixed(4)} flash ${X.flashAmount.value.toFixed(3)} before the caps`); }
    if (show === 'patches') herd.group.visible = false;
    const bare = show === 'patches' ? await shot(2) : null; if (bare) herd.group.visible = true;
    const full = await shot(/^spell|battle/.test(show) ? 5 : 2), q = new PNG({ width: W, height: H * 2 }), n = full.length;
    if (bare) { say(`foes against the ground, ${show} at ${zoom}`); measure(full, bare); fx.group.visible = false; const plain = await shot(2); fx.group.visible = true; say('the same without any patch'); measure(plain, empty); }
    for (let i = 0; i < n; i++) { q.data[i] = i % 4 === 3 ? 255 : full[i]; q.data[n + i] = i % 4 === 3 ? 255 : Math.min(255, Math.abs(full[i] - empty[i]) * 20); }
    fs.writeFileSync(`${out}-${show}-${zoom}-${age}.png`, PNG.sync.write(q)); say(`${out}-${show}-${zoom}-${age}.png`);
  }
}
process.exit(0);
