// What a pixel costs: the real engine (createEngine: scene pass, post, shadows) drawing the real battlefield in plain Node.
//   node --import tsx tools/perf/pixelbench.mts [zooms=62,120,200] [out.png]     W=320 H=180  LR_BIOME=barrows|frost|inferno  LR_SEED=3
//   a view can also be zoom/pitch/yaw/x/z, such as 10/0.06/0.8/0/-20     FULL=1  also without the simpler shapes (out-full.png)     SHADOWS=1  is the picture the same with every shadow drawn?
//   COUNT=1  no times at all: draws, triangles, passes, drawn pixels and texture reads in the shaders of one frame, on the setting and (on High) as Medium sets it; exact on a busy machine too
//   SICK=60 with WAVE: ground effects in the thick of it, the view goes there
//   RUNGS=1,2,3,4,5  the same view as the automatic quality draws it at these steps; RUNG_OUT=name also the pictures
//   Q=high|ultra|low   Q_URL='terrain=full&...'  the page's own switches   PARTS='^firs,^outcrops'  what these cost     WAVE=6  a battle on the board (slow to set up)   SPLIT=1  cost of single parts   DRAWS=1  triangles per part (DRAWS=8: the largest 8)   MASK=1  the scene pass's targets
// SwiftShader runs the shaders on the processor, so "cpu ms" (this process, all threads, unaffected by other programs) ranks
// pixel shaders and passes against each other. It says nothing about milliseconds on a real card.
import { installGlobals, fakeCanvas } from '../lightrender/env.mts';
import { PNG } from 'pngjs';
import fs from 'node:fs';
const W = Number(process.env.W ?? 320), H = Number(process.env.H ?? 180);
installGlobals();
const g = globalThis as any;
{
  const ctx2d = new Proxy({}, { get: (o: any, k) => (k in o ? o[k] : () => ({ width: 0 })), set: (o: any, k, v) => { o[k] = v; return true; } });
  const mk = () => ({ ...fakeCanvas(W, H), style: {}, getContext: (k: string) => (k === '2d' ? ctx2d : null), appendChild() {}, remove() {}, setAttribute() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: W, height: H }) });
  g.document.createElement = mk; g.document.createElementNS = mk; g.document.body = mk(); g.getComputedStyle = () => ({ position: 'relative' });
  g.location = { search: `?${process.env.Q === 'low' ? 'quality=low&' : ''}${process.env.Q_URL ?? ''}`, href: 'http://localhost/' };
  g.innerWidth = W; g.innerHeight = H; g.devicePixelRatio = 1;
}
const views = (process.argv[2] ?? '62,120,200').split(',').map((v) => v.split('/').map(Number)), zooms = views.map((v) => v[0]), out = process.argv[3];
const biome = process.env.LR_BIOME ?? 'barrows', WAVE = Number(process.env.WAVE ?? 0);
const THREE = await import('three/webgpu');
const { createEngine } = await import('../../src/render/engine.ts');
const { heightAt, FORTRESS } = await import('../../src/sim/map.ts');
const { buildFortress, TowerRenderer } = await import('../../src/render/structures/index.ts');
await (await import('../structures-scenes/node-assets.mts')).useNodeAssets(THREE);
const engine = await createEngine(g.document.body, process.env.Q ?? 'high');
const { renderer, scene, camera } = engine as any;
Object.defineProperty(renderer.domElement, 'height', { get: () => 1102, set() {} }); // shapes are chosen as in a window of this height
process.env.LR_BIOME = biome;
const say = (s: string) => console.error(`[${(performance.now() / 1000).toFixed(0)} s] ${s}`);
say('engine');
const base = await ((await import('../lightrender/examples/environment.mts')).default as any)(THREE, engine);
const { env, map } = base;
const fortress = buildFortress(engine, FORTRESS.x, FORTRESS.h, FORTRESS.z); scene.add(fortress.group);
engine.setWorld(map, biome as any);
let extra = () => {}, army: { horde: any; w: any } | null = null;
say('battlefield');
if (WAVE) {
  const { lateGame } = await import('./stage.mts');
  const { HordeRenderer } = await import('../../src/render/horde/index.ts');
  const { FxRenderer } = await import('../../src/render/fx/index.ts');
  const { ElementFx } = await import('../../src/render/elements/index.ts');
  const { loadHordeAssetsNode } = await import('../horde/assets-node.mts');
  // LENS=beam:fire  three such towers beside the first road and wave 1 walking past them for LENS_S seconds, instead of a late wave. HEADS=1  how well a head stands out from what is behind it
  const laid: (() => void)[] = [], W2lay = (w: any, kind: string, x: number, y: number, z: number, element: string) => w.addField(kind, element, x, y, z, 5, 30, -1);
  let held = (): void => {};
  const lens = async (): Promise<any> => {
    const { World } = await import('../../src/sim/world.ts'), { canBuild } = await import('../../src/sim/map.ts'), { planWave, launchWave } = await import('../../src/sim/waves.ts');
    const w = new World(map, Number(process.env.LR_SEED ?? 3)) as any, [delivery, element] = process.env.LENS!.split(':'), p = map.paths[0]; let n = 0;
    for (let s = 45; s < p.length - 20 && n < 3; s += 4) { const k = Math.min(p.pts.length / 2 - 2, Math.round(s / p.length * (p.pts.length / 2))), x = p.pts[2 * k], z = p.pts[2 * k + 1]; for (const o of [7, -7, 9, -9]) if (canBuild(map, x + o, z) && w.towers.every((t: any) => Math.hypot(t.x - x - o, t.z - z) > 5)) { w.placeTower({ delivery, element, mods: [], when: 'none', what: 'nova' }, x + o, z); n++; break; } }
    w.recompileAll(); w.lives = w.maxLives = 1e9; launchWave(w, planWave(1, 3));
    for (let k = 0; k < 40 * Number(process.env.LENS_S ?? 45); k++) { w.tick(1 / 40); w.drain(); for (let i = 0; i < w.eCount; i++) if (w.eAlive[i] && w.eHp[i] < 500) w.eHp[i] = w.eMaxHp[i] = 900; }
    const live = [...Array(w.eCount).keys()].filter((i) => w.eAlive[i]);
    if (process.env.GROUNDS) { // GROUNDS=1  instead: each ground as three towers lay it, on its own stretch of road, 45 foes in it
      const E = ['fire', 'frost', 'poison', 'lightning', 'gravity'], F = ['burn', 'ice', 'venom', 'static', 'singularity'], spots: number[][] = [], ENEMY = (await import('../../src/sim/enemies.ts')).ENEMY_TYPES;
      w.fields.forEach((f: any) => { f.active = false; });
      for (let e = 0; e < 5; e++) { const s = [82, 160, 184, 208, 232][e]; // where neither tree nor hill stands before them
        const at = (d: number) => { const k = Math.min(p.pts.length / 2 - 2, Math.round((s + d) / p.length * (p.pts.length / 2))); return [p.pts[2 * k], p.pts[2 * k + 1]]; }, [x, z] = at(0); spots.push([x, z]);
        for (let i = 0; i < 45; i++) { const [a, b] = at(((i * 0.618) % 1) * 18 - 9); w.spawn(ENEMY.findIndex((d: any) => d.kind === (process.env.FLYERS ? 'imp' : i % 9 === 0 ? 'ogre' : i % 3 ? 'goblin' : 'skeleton')), 0, 0, 900, s + ((i * 0.618) % 1) * 18 - 9); }
        for (const d of [-5, 0, 5]) { const [a, b] = at(d), y = heightAt(map, a, b);
          for (let q = 0; q < 3; q++) laid.push(() => { if (e < 2) w.paintGround(a, y, b, 5, E[e], 90, w.towers[0].id); W2lay(w, F[e], a + q - 1, y, b, E[e]); }); }
      }
      if (process.env.FLYERS || process.env.ICED) { // FLYERS=1: imps in the air instead, burning, chilled (every third frozen), poisoned, shocked and held down; ICED=1: everyone on every stretch frozen, on bare road
        laid.length = 0; const A = ['eBurn', 'eChill', 'ePoison', 'eShock', 'eGrav'], place = [...Array(w.eCount).keys()].filter((i) => w.eAlive[i] && w.eHp[i] > 500 && i >= live.length - 1).map((i) => [i, w.eX[i], w.eZ[i]]);
        held = () => { for (const [i, x, z] of place) { let e = 0; for (let q = 1; q < 5; q++) if (Math.hypot(spots[q][0] - x, spots[q][1] - z) < Math.hypot(spots[e][0] - x, spots[e][1] - z)) e = q; w.eX[i] = x; w.eZ[i] = z; if (process.env.ICED) { w.eFrozen[i] = 2; w.eStatue[i] = i % 3 ? 0 : 1; w.eIce[i] = i % 9 ? 200 : 900; } else { w[A[e]][i] = 3; if (e === 2) w.ePoisonT[i] = 3; if (e === 1 && i % 3 === 0) w.eFrozen[i] = 2; } } };
      }
      laid.forEach((f) => f()); views.length = 0; const only = (process.env.GROUNDS === '1' ? '0,1,2,3,4' : process.env.GROUNDS!).split(',').map(Number); for (const k of only) views.push([Number(process.env.ZOOM ?? 62), 0.98, 0, ...spots[k]]); zooms.splice(0, 99, ...views.map((v) => v[0]));
    }
    const T = w.towers[1]; live.sort((a, b) => Math.hypot(w.eX[a] - T.x, w.eZ[a] - T.z) - Math.hypot(w.eX[b] - T.x, w.eZ[b] - T.z)); process.env.LR_TARGET ??= `${w.eX[live[0]]},${w.eZ[live[0]]}`;
    say(`${n} towers, ${live.length} foes, ${w.surface.active.length ?? w.surface.active.size} cells of living ground`);
    return { w };
  };
  const { w } = process.env.LENS ? await lens() : lateGame(WAVE, { alive: Number(process.env.ALIVE ?? 1500), seed: Number(process.env.LR_SEED ?? 3) });
  // FOES=600: only that many of them stay, evenly picked, so that two versions whose waves differ draw as many
  if (process.env.FOES) { const W3 = w as any, live = [...Array(w.eCount).keys()].filter((i) => W3.eAlive[i]), k = Number(process.env.FOES) / live.length; if (k < 1) live.forEach((i, n) => { if (Math.floor((n + 1) * k) === Math.floor(n * k)) W3.eAlive[i] = 0; }); say(`${live.length} foes, ${Math.min(live.length, Number(process.env.FOES))} kept`); }
  const horde = new HordeRenderer(engine, { assets: false }), a = await loadHordeAssetsNode(); horde.useAssets(a.models, a.anim); horde.setBiome(biome as any); army = { horde, w };
  const towers = new TowerRenderer(engine), fx = new FxRenderer(engine), elements = new ElementFx(engine);
  elements.attach(horde); elements.setWorld(map); fx.groundAt = (x, z) => heightAt(map, x, z);
  // SICK=60: that many fields of every kind where the crowd is thickest, and every foe in them burning, frozen, poisoned ...
  const SICK = Number(process.env.SICK ?? 0), KIND = [['burn', 'fire', 'eBurn', 2.4], ['venom', 'poison', 'ePoison', 4], ['static', 'lightning', 'eShock', 2], ['ice', 'frost', 'eChill', 4], ['singularity', 'gravity', 'eGrav', 2]] as const;
  const W2 = w as any, spots: { x: number; z: number; k: number }[] = [];
  if (SICK || process.env.GROUNDS) { await (await import('../fxbake/pictures.mts')).lightFires(THREE); if ((fx as any).flip) (fx as any).flip.ready = true; }
  if (SICK) {
    const live = [...Array(w.eCount).keys()].filter((i) => w.eAlive[i]), near = (i: number) => live.reduce((n, o) => n + +(Math.hypot(W2.eX[o] - W2.eX[i], W2.eZ[o] - W2.eZ[i]) < 18), 0);
    const mid = live.filter((_, i) => i % 23 === 0).sort((a, b) => near(b) - near(a))[0], x0 = W2.eX[mid], z0 = W2.eZ[mid]; process.env.LR_TARGET ??= `${x0},${z0}`;
    for (const i of live.sort((a, b) => Math.hypot(W2.eX[a] - x0, W2.eZ[a] - z0) - Math.hypot(W2.eX[b] - x0, W2.eZ[b] - z0))) { if (spots.length >= SICK) break; if (spots.every((s) => Math.hypot(s.x - W2.eX[i], s.z - W2.eZ[i]) > 3.2)) { W2.addField(KIND[spots.length % 5][0], KIND[spots.length % 5][1], W2.eX[i], W2.eY[i], W2.eZ[i], 2.8, 30, -1); spots.push({ x: W2.eX[i], z: W2.eZ[i], k: spots.length % 5 }); } }
    { const d = views[0][0], p = views[0][1] ?? 0.98, y = Math.max(0, heightAt(map, x0, z0)); camera.position.set(x0, y + 1.6 + Math.sin(p) * d, z0 + Math.cos(p) * d); camera.lookAt(x0, y + 1.6, z0); camera.updateMatrixWorld(); } // the horde is counted where it is seen: signs and stones step back in a thick pack
    say(`${spots.length} fields round ${x0.toFixed(0)},${z0.toFixed(0)}, ${near(mid)} foes within 18 m`);
  }
  const sicken = () => { held(); if (SICK) for (let i = 0; i < w.eCount; i++) if (w.eAlive[i]) for (const s of spots) if (Math.hypot(W2.eX[i] - s.x, W2.eZ[i] - s.z) < 3) { W2[KIND[s.k][2]][i] = KIND[s.k][3]; if (s.k === 1) W2.ePoisonT[i] = 3; break; } };
  let t = 10;
  for (let i = 0; i < 40; i++) {
    const dt = 1 / 40; t += dt; w.tick(dt); sicken(); const { events, numbers } = w.drain();
    elements.beginFrame(dt, t); horde.update(w, dt, t); towers.sync(w.towers, dt, t);
    fx.frame({ projectiles: w.projectiles, fields: w.fields, beams: w.beams, events, numbers, dt, time: t, alive: w.aliveCount, bosses: [], towers: w.towers } as any);
    elements.update(w, WAVE, dt, events);
  }
  const { setFxView } = await import('../../src/render/fx/view.ts');
  extra = () => { setFxView(camera); for (let i = 0; i < 2; i++) { t += 1e-4; horde.update(w, 1e-4, t); } };
}
say('foes, towers, effects');
for (const v of (engine as any).fx?.post?.waveData ?? []) v.w = 0; // the game's first update does this
const rt = new THREE.RenderTarget(W, H, { type: THREE.UnsignedByteType });
renderer.setRenderTarget(rt);
const cpu = () => { const c = process.cpuUsage(); return (c.user + c.system) / 1000; };
const finish = () => renderer.readRenderTargetPixelsAsync(rt, 0, 0, W, H) as Promise<Uint8Array>;
async function cost(n = 2): Promise<number> { // lowest of n: garbage collection and late compiles only ever add
  let best = Infinity;
  for (let i = 0; i < n; i++) { const c = cpu(); engine.render(); await finish(); best = Math.min(best, cpu() - c); }
  return best;
}
if (process.env.COUNT) {
  const B = renderer.backend, READS = /\btexture(Sample|Load|Gather)\w*\s*\(/g, shown = (n: number): string => (n / 1e6).toFixed(3);
  const { START, LOAD } = await import('../../src/perf/governor.ts'), { LOD2_SIZE_PER_100M, QUAD_SIZE_PER_100M } = await import('../../src/render/horde/levels.ts'), P = (engine as any).post;
  for (const set of P ? ['high', 'medium'] : ['low']) for (const [d, p = 0.98, yaw = 0, tx = 0, tz = 5] of views) {
    const l = LOAD[START[set as 'high'].load]; P?.setAO(set === 'high'); if (army) { army.horde.farSize = LOD2_SIZE_PER_100M * l.far; army.horde.quadSize = QUAD_SIZE_PER_100M * l.far; }
    const ty = Math.max(0, heightAt(map, tx, tz)); camera.position.set(tx + Math.sin(yaw) * Math.cos(p) * d, ty + 1.6 + Math.sin(p) * d, tz + Math.cos(yaw) * Math.cos(p) * d); camera.lookAt(tx, ty + 1.6, tz); camera.updateMatrixWorld();
    for (let k = 0; k < 300; k++) env.setShadowFocus(tx, tz, 60 + (k & 1)); env.update(0.016, 4); env.setShadowFocus(tx, tz, Math.min(110, Math.max(60, d * 0.9))); for (let k = 0; k < 90; k++) extra(); // the foes' shapes settle within their triangle budget
    engine.render(); await renderer.readRenderTargetPixelsAsync(rt, 0, 0, W, H); await new Promise((r) => setTimeout(r, 30));
    const by: Record<string, { draws: number; tris: number }> = {}, parts = new Map<string, [number, number]>(), reads = new Map<string, number>(); let passes = 0, px = 0, targets = 0;
    const draw = B.draw, begin = B.beginRender;
    B.beginRender = function (c: any) { passes++; const n = c.width * c.height / (W * H); px += n; if (process.env.PASSES) console.log(`  pass ${c.width}x${c.height} x${c.textures?.length ?? 0} ${c.textures?.map((t: any) => `${t.name}:${t.type}`).join(',')} samples ${c.sampleCount}`); targets += n * ((c.textures?.length ?? 1) || 0); return begin.call(this, c); };
    B.draw = function (ro: any, info: any) {
      const o = ro.object, G = o.geometry, v = ro.getDrawParameters?.(), n = v ? v.vertexCount / 3 * v.instanceCount : 0, kind = ro.camera?.isOrthographicCamera ? (o.isQuadMesh || (G?.attributes.position?.count ?? 9) <= 4 ? 'screen' : 'shadow') : 'scene';
      const q = by[kind] ??= { draws: 0, tris: 0 }; q.draws++; q.tris += n;
      const name = `${kind} ${o.name || o.parent?.name || ro.material?.name || o.type}`, e = parts.get(name) ?? [0, 0]; e[0]++; e[1] += n; parts.set(name, e);
      if (process.env.VERTS && /^scene (horde|trait)/.test(name)) { const g = o.geometry, vc = ro.pipeline?.vertexProgram?.code ?? '', one = g.index?.count ?? g.attributes.position.count; console.log(`  verts ${name}: ${one / 3} triangles from ${g.attributes.position.count} corners${g.index ? '' : ', not shared'}, ${Math.round(n * 3 / one)} drawn, ${(vc.match(/texture(Sample|Load)\w*\s*\(/g) ?? []).length} picture and ${(vc.match(/\.value\s*\[/g) ?? []).length} buffer reads a corner, ${vc.length} letters`); }
      const code = ro.pipeline?.fragmentProgram?.code; if (code && process.env.WGSL && name === `scene ${process.env.WGSL}`) fs.writeFileSync(process.env.WGSL_OUT!, code); if (code && kind !== 'shadow') { const c = (code.match(READS) ?? []).length; reads.set(name, Math.max(reads.get(name) ?? 0, c)); }
      return draw.call(this, ro, info);
    };
    engine.render(); await renderer.readRenderTargetPixelsAsync(rt, 0, 0, W, H); B.draw = draw; B.beginRender = begin;
    console.log(`COUNT ${biome} ${set} zoom ${d}: ${['scene', 'shadow', 'screen'].map((k) => `${k} ${by[k]?.draws ?? 0} draws ${shown(by[k]?.tris ?? 0)}M`).join(', ')}; ${passes} passes, ${px.toFixed(2)} screens of pixels, ${targets.toFixed(2)} with every target; reads in the shader: ground ${reads.get('scene terrain') ?? 0}, last pass ${Math.max(0, ...[...reads].filter(([k]) => k.startsWith('screen')).map(([, v]) => v))}`);
    if (Number(process.env.COUNT) > 1) console.log([...parts].sort((x, y) => y[1][1] - x[1][1]).slice(0, Number(process.env.COUNT)).map(([k, v]) => `  ${String(v[0]).padStart(3)} ${(v[1] / 1000).toFixed(1).padStart(8)}k ${k}  reads ${reads.get(k) ?? '-'}`).join('\n'));
  }
  process.exit(0);
}
const full = out && process.env.FULL ? new PNG({ width: W * zooms.length, height: H }) : null;
const keep = (to: PNG, z: number, px: Uint8Array): void => {
  const stride = px.length === W * H * 4 ? W * 4 : Math.ceil(W * 4 / 256) * 256;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = y * stride + x * 4, q = (y * W * zooms.length + z * W + x) * 4; for (let k = 0; k < 3; k++) to.data[q + k] = px[o + k]; to.data[q + 3] = 255; }
};
const png = out ? new PNG({ width: W * zooms.length, height: H }) : null;
const at = (process.env.LR_TARGET ?? '0,5').split(',').map(Number);
for (let z = 0; z < zooms.length; z++) {
  const [d, p = 0.98, yaw = 0, tx = at[0], tz = at[1]] = views[z], ty = Math.max(0, heightAt(map, tx, tz));
  camera.position.set(tx + Math.sin(yaw) * Math.cos(p) * d, ty + 1.6 + Math.sin(p) * d, tz + Math.cos(yaw) * Math.cos(p) * d); camera.lookAt(tx, ty + 1.6, tz); camera.updateMatrixWorld();
  fortress.update(0, 4, 1);
  for (let k = 0; k < 300; k++) env.setShadowFocus(tx, tz, 60 + (k & 1)); // past the first views, which draw every shadow once
  env.update(0.016, 4); env.setShadowFocus(tx, tz, Math.min(110, Math.max(60, d * 0.9))); extra();
  for (let i = 0; i < 2; i++) { engine.render(); await finish(); await new Promise((r) => setTimeout(r, 30)); }
  const all = await cost();
  let line = `${biome} zoom ${d}: ${all.toFixed(0)} cpu ms (${(all / (W * H / 1e6)).toFixed(0)} per Mpx)`;
  if (process.env.SPLIT) {
    const sun = scene.getObjectByName('sun');
    sun.shadow.autoUpdate = false; const noMap = await cost(); line += `\n    redrawing shadows ${(all - noMap).toFixed(0)}`;
    const names: Record<string, (o: any) => boolean> = { terrain: (o) => /^terrain/.test(o.name), sky: (o) => o.name === 'sky',
      'foes near': (o) => /^(horde|trait).*(0|sculpt)$/.test(o.name), 'all foes': (o) => /^(horde|trait|body|far-)/.test(o.name), 'effects: soil and pools': (o) => /^fx-(fields|air)/.test(o.name), 'all effects': (o) => /^fx|^element/.test(o.name),
      towers: (o) => o.name === 'towers', plants: (o) => /^(grass|pines|oaks|bushes|dead-trees|far-woods|birches)/.test(o.name) };
    for (const [k, f] of Object.entries(names)) { const hid: any[] = []; scene.traverse((o: any) => { if (f(o) && o.visible) { o.visible = false; hid.push(o); } }); await cost(1); line += `\n    ${k} ${(noMap - await cost()).toFixed(0)}`; hid.forEach((o) => { o.visible = true; }); }
    const kids = scene.children.filter((o: any) => o.visible && !o.isLight && o.name !== 'light-rig'); kids.forEach((o: any) => { o.visible = false; }); await cost(1);
    const empty = await cost(); line += `\n    everything drawn ${(noMap - empty).toFixed(0)}\n    post and an empty scene ${empty.toFixed(0)}`; kids.forEach((o: any) => { o.visible = true; });
    const P = (engine as any).post; // contact shading over bare ground: in the full view it drowns in the noise of everything else
    if (P?.setSteady) { // the whole view, by turns
      const mid = (v: number[]): number => v.sort((a, b) => a - b)[v.length >> 1], on: number[] = [], off: number[] = [];
      for (let k = 0; k < 5; k++) for (const s of [true, false]) { P.setSteady(s); await cost(1); (s ? on : off).push(await cost(2)); }
      P.setSteady(true); line += `\n    the steady picture ${(mid(on) - mid(off)).toFixed(0)} of ${mid(on).toFixed(0)}`;
    }
    if (P?.setAO) {
      const hid: any[] = []; scene.traverse((o: any) => { if ((o.isMesh || o.isSprite || o.isPoints) && o.visible && !/^terrain/.test(o.name)) { o.visible = false; hid.push(o); } });
      const on: number[] = [], off: number[] = []; for (let k = 0; k < 5; k++) for (const ao of [true, false]) { P.setAO(ao); await cost(1); (ao ? on : off).push(await cost(2)); }
      const mid = (v: number[]): number => v.sort((a, b) => a - b)[v.length >> 1]; P.setAO(true); hid.forEach((o) => { o.visible = true; });
      line += `\n    bare ground ${mid(on).toFixed(0)}, of it contact shading ${(mid(on) - mid(off)).toFixed(0)} (five times on ${on.map((v) => v.toFixed(0)).join(' ')}, off ${off.map((v) => v.toFixed(0)).join(' ')})`;
    }
    sun.shadow.autoUpdate = true;
  }
  if (process.env.RUNGS) { // what the automatic quality wins with each step (perf/governor.ts), and with OUT.png given the pictures
    const { PICTURE } = await import('../../src/perf/governor.ts'), { thrift } = await import('../../src/render/environment/plain.ts'), was = [camera.position.clone()];
    for (const n of process.env.RUNGS.split(',').map(Number)) {
      const p = PICTURE[n], P = (engine as any).post; P.setAO(p.ao); P.setGlare(p.glareEvery); thrift.set(p.relief, p.near, p.ground); camera.position.x += 3; env.update(0.016, 4); camera.position.copy(was[0]); env.update(0.016, 4);
      await cost(4); line += `\n    step ${n} ${(await cost(3)).toFixed(0)}`;
      if (process.env.RUNG_OUT) { engine.render(); const g = new PNG({ width: W, height: H }); g.data.set(await finish()); for (let i = 3; i < g.data.length; i += 4) g.data[i] = 255; fs.writeFileSync(`${process.env.RUNG_OUT}-${n}.png`, PNG.sync.write(g)); }
    }
  }
  if (process.env.PARTS) for (const part of process.env.PARTS.split(',')) { // what each of these saves when it is left out, its shadow too: PARTS='^firs,^outcrops'
    const hid: any[] = [], f = new RegExp(part); scene.traverse((o: any) => { if (f.test(o.name) && o.visible) { o.visible = false; hid.push(o); } });
    await cost(1); const without = await cost(3); hid.forEach((o) => { o.visible = true; }); await cost(1); const all = await cost(3), cast = hid.filter((o) => o.castShadow); cast.forEach((o) => { o.castShadow = false; }); await cost(1); line += `\n    ${part} ${(all - without).toFixed(0)}, of it shadow ${(all - await cost(3)).toFixed(0)}`; cast.forEach((o) => { o.castShadow = true; });
  }
  if (process.env.SHADOWS) {
    const heavy: any[] = []; for (const n of ['fortress', 'bridges']) scene.getObjectByName(n)?.traverse((o: any) => { if (o.userData.casts) heavy.push(o); });
    const was = heavy.map((o) => o.castShadow), a = (await (engine.render(), finish())).slice(); heavy.forEach((o) => { o.castShadow = true; });
    const b = await (engine.render(), finish()); heavy.forEach((o, i) => { o.castShadow = was[i]; });
    let n = 0, most = 0; for (let i = 0; i < a.length; i++) { const e = Math.abs(a[i] - b[i]); if (e > 2) n++; most = Math.max(most, e); }
    line += `\n    ${was.filter((v) => !v).length} of ${heavy.length} heavy things cast no shadow; with every shadow ${n} colour values differ, at most by ${most}`;
  }
  console.log(line);
  const triangles = (list: number): string => {
    const by = new Map<string, [number, number]>(), f = renderer.backend, d = f.draw;
    f.draw = function (ro: any, info: any) { const o = ro.object, g = o.geometry, n = Math.min(g?.drawRange?.count ?? Infinity, g?.index?.count ?? g?.attributes.position?.count ?? 0) / 3 * (o.count ?? (g?.isInstancedBufferGeometry ? g.instanceCount : 1)), k = `${ro.camera?.isOrthographicCamera ? 'shadow' : 'scene '} ${o.name || o.parent?.name || o.material?.name || o.type}`, b = by.get(k) ?? [0, 0]; b[0]++; b[1] += Number.isFinite(n) ? n : 0; by.set(k, b); return d.call(this, ro, info); };
    engine.render(); f.draw = d; let all = 0; for (const v of by.values()) all += v[1];
    return `${[...by.values()].reduce((a, v) => a + v[0], 0)} draws, ${(all / 1e6).toFixed(2)}M triangles` + [...by].sort((x, y) => y[1][1] - x[1][1]).slice(0, list).map(([k, v]) => `\n  ${String(v[0]).padStart(4)} ${(v[1] / 1000).toFixed(0).padStart(6)}k ${k}`).join('');
  };
  if (process.env.DRAWS) console.log(triangles(Number(process.env.DRAWS) > 1 ? Number(process.env.DRAWS) : 40));
  if (process.env.FULL) { // the same view without the simpler shapes of render/far.ts
    const back: (() => void)[] = [];
    scene.traverse((o: any) => { if (!o.name.endsWith('-far')) return; const m = o.parent, was = [o.layers.mask, o.castShadow, m.layers.mask, m.castShadow]; o.layers.mask = 2; o.castShadow = false; m.layers.mask = 1; m.castShadow = was[1]; back.push(() => { o.layers.mask = was[0]; o.castShadow = was[1]; m.layers.mask = was[2]; m.castShadow = was[3]; }); });
    engine.render(); await finish(); const t = await cost();
    console.log(`    with every shape in full: ${t.toFixed(0)} cpu ms, ${triangles(0)}`); if (full) keep(full, z, (engine.render(), await finish())); for (const f of back) f();
  }
  if (png) keep(png, z, (engine.render(), await finish()));
  if (process.env.HEADS && army) {
    const { horde: h, w } = army as any, a = (await (engine.render(), finish())).slice(); h.group.visible = false; const b = await (engine.render(), finish()); h.group.visible = true;
    const stride = a.length === W * H * 4 ? W * 4 : Math.ceil(W * 4 / 256) * 256, lin = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
    const lum = (p: Uint8Array, x: number, y: number, r: number) => { let s = 0, n = 0; for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const X = x + i, Y = y + j; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const o = Y * stride + X * 4; s += 0.2126 * lin(p[o]) + 0.7152 * lin(p[o + 1]) + 0.0722 * lin(p[o + 2]); n++; } return s / n + 0.05; };
    const all: number[] = [], on: number[] = []; const v = new THREE.Vector3();
    for (let i = 0; i < w.eCount; i++) { if (!w.eAlive[i]) continue; v.set(w.eX[i], w.eY[i] + h.status.ph[i] * 0.85, w.eZ[i]).project(camera); if (Math.abs(v.x) > 0.95 || Math.abs(v.y) > 0.95 || v.z > 1 || (process.env.GROUNDS && Math.hypot(w.eX[i] - tx, w.eZ[i] - tz) > 9)) continue;
      const x = Math.round((v.x + 1) / 2 * W), y = Math.round((1 - v.y) / 2 * H), p = lum(a, x, y, 1), q = lum(b, x, y, 5), at = y * stride + x * 4, c = Math.max(p, q) / Math.min(p, q); if (Math.abs(a[at] - b[at]) + Math.abs(a[at + 1] - b[at + 1]) + Math.abs(a[at + 2] - b[at + 2]) < 5) continue; /* behind a tree */ all.push(c); if (w.surface.kind[w.surface.cell(w.eX[i], w.eZ[i], w.eLvl[i])] > 0 || w.fields.some((f: any) => f.active && Math.hypot(f.x - w.eX[i], f.z - w.eZ[i]) < f.radius)) on.push(c); }
    const say2 = (l: number[]) => { l.sort((p, q) => p - q); return `${l.length} heads: middle ${(l[l.length >> 1] ?? 0).toFixed(2)}, worst quarter ${(l[l.length >> 2] ?? 0).toFixed(2)}`; };
    console.log(`  contrast at head height: ${say2(all)}; on affected ground ${say2(on)}`);
  }
}
if (process.env.MASK) { // what the scene pass left behind, averaged over the middle row
  const t = (engine as any).post.scenePass.renderTarget;
  for (let k = 0; k < t.textures.length; k++) { const a: any = await renderer.readRenderTargetPixelsAsync(t, 0, H >> 1, W, 1, k); const m = [0, 0, 0, 0]; for (let i = 0; i < W * 4; i++) m[i & 3] += a[i] / W; console.log('attachment', k, t.textures[k].name, a.constructor.name, a.length, m.map((v) => v.toFixed(3)).join(' ')); }
}
if (process.env.LIGHTS) { const l: string[] = []; scene.traverse((o: any) => { if (o.isLight) l.push(o.type); }); console.log('lights', l.join(' ')); }
if (png) fs.writeFileSync(out!, PNG.sync.write(png));
if (full) fs.writeFileSync(out!.replace('.png', '-full.png'), PNG.sync.write(full));
process.exit(0);
