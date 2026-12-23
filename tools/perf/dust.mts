// Who makes the haze: a late battle of Siege Orbs, Boulder Cradles and Gatlings, played through the real FxRenderer in Node.
//   [KIT=bolt:steelstorm,arc:thunderhead: level 9 towers with these paths instead]
//   [ORBS=8 BOULDERS=3 GUNS=8 ALIVE=2200 SEC=12 ZOOM=62 EL=fire,poison,frost,gravity] node --import tsx tools/perf/dust.mts [strip.png]
// Table: the share of the picture that smoke, dust and clouds cover, per function that lets them off, averaged and at most (worked out from
// their size, place and age; where they lie on top of each other the whole is less than the sum). "drawn": the same, read from the picture of the effects.
import { installGlobals, fakeCanvas } from '../lightrender/env.mts';
import { flipPictures } from '../fxbake/pictures.mts';
import { PNG } from 'pngjs';
import fs from 'node:fs';
installGlobals();
const g = globalThis as any, env = (k: string, d: number): number => Number(process.env[k] ?? d), W = 480, H = 270;
const noop: any = new Proxy(() => noop, { get: () => noop, set: () => true, apply: () => noop }), box = () => ({ style: {}, clientWidth: W, clientHeight: H, appendChild() {}, getContext: () => noop });
g.document.createElement = box; g.document.body = box(); g.getComputedStyle = () => ({ position: 'relative' });
const THREE: any = await import('three/webgpu');
const { FxRenderer } = await import('../../src/render/fx/index.ts'), { FlipPool } = await import('../../src/render/fx/flip.ts'), { ParticlePool } = await import('../../src/render/fx/particles.ts'), { FLIPS } = await import('../../src/render/fx/flips.ts');
const { updateCrowdLight } = await import('../../src/render/horde/crowdlight.ts'), { crowd } = await import('../../src/render/horde/crowd.ts');
const { World } = await import('../../src/sim/world.ts'), { generateMap, canBuild, heightAt } = await import('../../src/sim/map.ts'), { ENEMY_TYPES } = await import('../../src/sim/enemies.ts'), { planWave, launchWave } = await import('../../src/sim/waves.ts');
let s = 5; Math.random = () => ((s = (s * 16807) % 2147483647) / 2147483647);
const map = generateMap(3), w = new World(map, 3) as any, p = map.paths[0], half = p.length * 0.72, EL = (process.env.EL ?? 'fire,poison,fire,frost,fire,gravity').split(','), at = (d: number) => { const k = Math.min(p.pts.length / 2 - 2, Math.round(d / p.length * (p.pts.length / 2))); return [p.pts[2 * k], p.pts[2 * k + 1]]; };
const left: Record<string, number> = { cannon: env('ORBS', 8), boulder: env('BOULDERS', 3), bolt: env('GUNS', 8) }, MODS = (process.env.MODS ?? 'split,split,lingering').split(',').filter(Boolean);
for (let d = 0; d < 60; d += 2) for (const sg of [1, -1]) for (const o of [[7, 0], [-7, 0], [0, 7], [0, -7], [11, 0], [-11, 0], [0, 11], [0, -11]]) {
  const kind = Object.keys(left).sort((q, r) => left[r] - left[q])[0], [x, z] = at(half + d * sg); if (left[kind] <= 0 || !canBuild(map, x + o[0], z + o[1]) || w.towers.some((t: any) => Math.hypot(t.x - x - o[0], t.z - z - o[1]) < 4.3)) continue;
  const t = w.placeTower({ delivery: kind, element: EL[w.towers.length % EL.length], mods: kind === 'boulder' ? [] : MODS, when: 'none', what: 'nova' }, x + o[0], z + o[1]); if (t) { t.level = 8; left[kind]--; }
}
if (process.env.KIT) { // KIT=bolt:steelstorm,cannon:heavyshot: these instead, each with that path at level 9 (PATHS2=0: the old ones)
  (await import('../../src/sim/paths.ts')).PATHS.on = process.env.PATHS2 !== '0';
  const kit = process.env.KIT.split(','); let n = 0; for (const t of [...w.towers]) { const [d, spec] = kit[n++ % kit.length].split(':'); Object.assign(t.recipe, { delivery: d, mods: [] }); t.level = 9; t.specs = spec ? [spec] : []; if (spec === 'apotheosis') t.grown = 59; }
}
w.recompileAll(); w.lives = w.maxLives = 1e9; w.lastStandUsed = true; w.diff.hp = 6; launchWave(w, planWave(9, 3)); w.spawnQueue.length = 0;
const kinds = [['skeleton', 0.42], ['goblin', 0.7], ['orc', 0.88], ['imp', 0.93], ['shaman', 0.96], ['ogre', 0.995], ['juggernaut', 1]] as const, ALIVE = env('ALIVE', 2200);
const fill = (): void => { for (let i = 0; w.aliveCount < ALIVE && i < 3000; i++) { const u = Math.random(), kind = kinds.find((k) => u < k[1])![0]; if (w.spawn(ENEMY_TYPES.findIndex((d) => d.kind === kind), i % 5 === 0 ? i % map.paths.length : 0, 0, w.diff.hp, p.length * (i % 5 === 0 ? Math.random() * 0.8 : 0.56 + 0.28 * Math.random())) < 0) break; } };
fill();
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, W / H, 0.5, 900), [cx, cz] = at(half), D = env('ZOOM', 62), cy = heightAt(map, cx, cz); camera.position.set(cx, cy + Math.sin(0.98) * D, cz + Math.cos(0.98) * D); camera.lookAt(cx, cy, cz); camera.updateMatrixWorld();
const sun = new THREE.DirectionalLight(0xffcf8a, 3); sun.name = 'sun'; sun.position.set(-50, 70, -20); scene.add(sun, new THREE.HemisphereLight(0x9cb2d6, 0x64563e, 1.8)); updateCrowdLight(scene);
// ---- every cloud, by who let it off
interface Piece { x: number; y: number; z: number; r: number; r1: number; vy: number; born: number; life: number; a: number; who: string; pow: number; fade: () => number }
const pieces: Piece[] = [], tint = (r: number, gr: number, b: number): string => { const m = Math.max(r, gr, b), n = Math.min(r, gr, b); return m < 0.03 ? 'black' : (m - n) / m < 0.4 || (r >= gr * 0.98 && gr >= b * 0.95 && (m - n) / m < 0.72) ? 'grey' : gr >= r && gr > b ? 'green' : b >= r ? 'blue' : 'red'; }; let now = 0;
const OWN = new Set(['smoke', 'dust', 'emit', 'add', 'burst', 'cone', 'who', 'explode', 'event', 'frame', 'rise', 'make', 'mjs', 'mts']), who = (): string => { const l = new Error().stack!.split('\n').slice(2).map((q) => /at (?:[\w<>]+\.)?(\w+) /.exec(q)?.[1] ?? '').filter(Boolean); return l.find((q) => !OWN.has(q)) ?? 'event'; };
const add0 = FlipPool.prototype.add, emit0 = ParticlePool.prototype.emit;
FlipPool.prototype.add = function (this: any, name: any, x: number, y: number, z: number, size: number, c: any, thick: number, ...r: any[]): boolean {
  const n0 = this.high, had = this.arrays[0].slice(), ok = (add0 as any).call(this, name, x, y, z, size, c, thick, ...r), f = (FLIPS as any)[name], sp = Math.abs(r[2] ?? 1), P = this.arrays[0]; void n0;
  let i = -1; for (let k = 0; k < P.length; k += 4) if (P[k + 3] !== had[k + 3] || P[k] !== had[k]) { i = k; break; }
  if (ok && i >= 0 && !f.loop) { const C = this.arrays[2], S = this.arrays[1], birth = P[i + 3]; pieces.push({ x, y: y + f.look * S[i] / f.view * 0.6, z, r: S[i] * 0.3, r1: S[i] * 0.36, vy: 0, born: birth, life: S[i + 1], a: 0.75, who: `${who()} (${name}, ${tint(c[0], c[1], c[2])})`, pow: 1, fade: () => (P[i + 3] === birth ? Math.abs(C[i + 3]) : 0) }); void sp; } return ok;
};
ParticlePool.prototype.emit = function (this: any, ...a: any[]): void {
  const before = this.cursor; (emit0 as any).apply(this, a); const [x, y, z, , vy, , , s0, s1, , , r, gr, b, , mode] = a;
  if (before !== this.cursor && (mode === 0 || mode === 4) && this.mesh.renderOrder === 20 && Math.max(s0, s1) > 0.5) { const i = (this.cursor + this.capacity - 1) % this.capacity * 4, C = this.C[i + 3]; pieces.push({ x, y, z, r: this.S[i] * 0.38, r1: this.S[i + 1] * 0.38, vy: vy * 0.4, born: this.P[i + 3], life: this.V[i + 3], a: Math.abs(C) * 0.8, who: `${who()} (soft, ${tint(r, gr, b)})`, pow: 1.3, fade: () => 1 }); }
};
const fx: any = new FxRenderer({ scene, camera, quality: 'high', fx: null, renderer: { domElement: { parentElement: box() } } } as any); fx.flip.use(await flipPictures(THREE)); fx.groundAt = (x: number, z: number) => heightAt(map, x, z);
fx.foeAt = (i: number, q: number, o: any) => { if (!w.eAlive[i] || (q >= 0 && w.eSerial[i] !== q)) return false; o.x = w.eX[i]; o.y = w.hitY(i); o.z = w.eZ[i]; o.r = ENEMY_TYPES[w.eType[i]].radius * w.eScale[i] * 0.7; return true; };
if ('paved' in fx) { const { roadAt } = await import('../../src/sim/map.ts'); fx.paved = (x: number, z: number) => roadAt(map, x, z); }
const GX = 64, GY = 36, v = new THREE.Vector3(), sums = new Map<string, [number, number]>(), whole = [0, 0]; let samples = 0; const murk: any = await import('../../src/render/fx/murk.ts' as string).then((m) => m.murk, () => null);
const measure = (): void => {
  const by = new Map<string, Float32Array>(), all = new Float32Array(GX * GY);
  for (let i = pieces.length - 1; i >= 0; i--) {
    const q = pieces[i], k = (now - q.born) / q.life; if (k >= 1) { pieces.splice(i, 1); continue; } if (k < 0) continue;
    v.set(q.x, q.y + q.vy * (now - q.born), q.z).project(camera); const dist = Math.hypot(q.x - camera.position.x, q.y - camera.position.y, q.z - camera.position.z), r = (q.r + (q.r1 - q.r) * k) / dist / Math.tan(19 * Math.PI / 180) * GY / 2, a = q.a * q.fade() * (1 - k) ** q.pow * (murk ? murk.keep(k) : 1);
    let m = by.get(q.who); if (!m) by.set(q.who, (m = new Float32Array(GX * GY)));
    const X = (v.x + 1) / 2 * GX, Y = (1 - v.y) / 2 * GY;
    for (let j = Math.max(0, Math.floor(Y - r)); j <= Math.min(GY - 1, Math.ceil(Y + r)); j++) for (let e = Math.max(0, Math.floor(X - r)); e <= Math.min(GX - 1, Math.ceil(X + r)); e++) { const f = Math.min(1, Math.max(0, r - Math.hypot(e + 0.5 - X, j + 0.5 - Y) + 0.5)) * a, o = j * GX + e; m[o] += (1 - m[o]) * f; all[o] += (1 - all[o]) * f; }
  }
  const mean = (m: Float32Array): number => m.reduce((n, q) => n + q, 0) / m.length; samples++;
  for (const [k, m] of by) { const c = mean(m), o = sums.get(k) ?? [0, 0]; o[0] += c; o[1] = Math.max(o[1], c); sums.set(k, o); } const c = mean(all); whole[0] += c; whole[1] = Math.max(whole[1], c);
};
// ---- the picture of smoke, dust and fireballs alone
const renderer = new THREE.WebGPURenderer({ canvas: fakeCanvas(W, H), antialias: false, alpha: true }); (await import('../../src/render/lamps.ts')).useLampField(renderer); await renderer.init(); renderer.setClearColor(0x000000, 0);
const rt = new THREE.RenderTarget(W, H, { type: THREE.HalfFloatType }); renderer.setRenderTarget(rt); const num = THREE.DataUtils.fromHalfFloat, shots: Uint8Array[] = [], drawn: number[] = [];
const shoot = async (): Promise<void> => {
  const was: [any, boolean][] = []; fx.group.traverse((o: any) => { if (o !== fx.group && o.isMesh) { was.push([o, o.visible]); if (o !== fx.flip.mesh && o !== fx.alpha.mesh) o.visible = false; } });
  renderer.render(scene, camera); const px = await renderer.readRenderTargetPixelsAsync(rt, 0, 0, W, H) as Uint16Array, st = px.length === W * H * 4 ? W * 4 : Math.ceil(W * 8 / 256) * 128; for (const [o, k] of was) o.visible = k;
  let n = 0; const img = new Uint8Array(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = y * st + x * 4, c = [num(px[o]), num(px[o + 1]), num(px[o + 2])], a = Math.min(1, num(px[o + 3])); if (Math.max(...c) < 0.9) n += a; c.forEach((q, k) => { img[(y * W + x) * 3 + k] = 255 * Math.min(1, q + [0.12, 0.1, 0.06][k] * (1 - a)) ** (1 / 2.2); }); }
  drawn.push(n / W / H); shots.push(img);
};
/** what all effects cost: milliseconds of fx.frame(), triangles, pieces, draw calls, and screens' worth asked for by marks and flashes */
const cost = { ms: [] as number[], triangles: [] as number[], pieces: [] as number[], draws: [] as number[], screens: { glowDecals: [] as number[], darkDecals: [] as number[], sprites: [] as number[] } };
if (fx.paths) { const f0 = fx.paths.frame.bind(fx.paths); (cost as any).paths = []; fx.paths.frame = (...a: any[]) => { const t = performance.now(); f0(...a); (cost as any).paths.push(performance.now() - t); }; }
const who3 = new Map<string, [number, number]>();
// who makes the dark marks on the ground, in screens
const soots = new Map<string, number>(), { seen: shareOf } = await import('../../src/render/fx/view.ts'), decal0 = fx.decal;
fx.decal = function (this: any, dark: boolean, ...a: any[]) { const at = this.dCur; decal0.call(this, dark, ...a); if (dark && this.dCur !== at) this.decals[at].who = `${who()}:${a[6]}`; };
const SEC = env('SEC', 12), dt = 1 / 30; let t = 0, blasts = 0;
for (let f = 0; f < SEC / dt; f++) {
  t += dt; now = t; w.tick(dt); if (f % 15 === 0) fill();
  crowd.begin(); for (let i = 0; i < w.eCount; i++) if (w.eAlive[i]) crowd.add(w.eX[i], w.eZ[i]);
  const { events, numbers } = w.drain(); blasts += events.filter((e: any) => e.t === 'explode').length;
  const t0 = performance.now();
  fx.frame({ projectiles: w.projectiles, fields: w.fields, beams: w.beams, events, numbers, dt, time: t, alive: w.aliveCount, bosses: [], towers: w.towers, stones: w.stones, ...(process.env.KIT ? { cranes: { world: w, back: 0 } } : {}) });
  if (t > 3) { let tri = 0, calls = 0, quads = 0; fx.group.traverseVisible((o: any) => { if (!o.isMesh) return; const G = o.geometry, n = G.drawRange.count === Infinity ? (G.index?.count ?? G.attributes.position.count) : G.drawRange.count, k = o.isInstancedMesh ? o.count : G.isInstancedBufferGeometry ? G.instanceCount : 1; if (!(n * k > 0) || k === Infinity) return; tri += n * k / 3; const c = who3.get(o.name || o.parent?.name || o.type) ?? [0, 0]; c[0] += n * k / 3; c[1] = Math.max(c[1], n * k / 3); who3.set(o.name || o.parent?.name || o.type, c); quads += k; calls++; });
    cost.ms.push(performance.now() - t0); cost.triangles.push(tri); cost.pieces.push(quads); cost.draws.push(calls); for (const k of ['glowDecals', 'darkDecals', 'sprites'] as const) cost.screens[k].push(fx[k].cover?.asked ?? 0); }
  if (t > 3) for (const d of fx.decals) if (d.active && d.dark && (d.show ?? d.int) > 0.02) soots.set(d.who, (soots.get(d.who) ?? 0) + shareOf(d.x, d.y, d.z, d.r));
  if (t > 3 && f % 3 === 0) measure();
  if (t > 3 && f % 60 === 30) await shoot();
}
const pc = (n: number): string => (n * 100).toFixed(1).padStart(6) + ' %';
console.log(`${w.towers.map((q: any) => `${q.recipe.delivery}:${q.recipe.element}`).join(' ')}; ${w.aliveCount} foes, zoom ${D}, ${(blasts / SEC).toFixed(1)} blasts a second\n${'who'.padEnd(34)} average    most`);
for (const [k, c] of [...sums].sort((a, b) => b[1][0] - a[1][0])) if (c[0] / samples > 0.0003) console.log(k.padEnd(34), pc(c[0] / samples), pc(c[1]));
console.log('together'.padEnd(34), pc(whole[0] / samples), pc(whole[1])); console.log('drawn'.padEnd(34), pc(drawn.reduce((a, b) => a + b, 0) / drawn.length), pc(Math.max(...drawn)));
for (const [k, l] of [...Object.entries(cost).filter(([k]) => k !== 'screens'), ...Object.entries(cost.screens)] as [string, number[]][]) { const o = [...l].sort((a, b) => a - b); console.log(`cost ${k}`.padEnd(34), `${(l.reduce((a, b) => a + b, 0) / l.length).toFixed(2)} average, ${o[o.length >> 1]?.toFixed(2)} usually, ${o[Math.floor(o.length * 0.95)]?.toFixed(2)} in the worst 5 %`); }
console.log('dark marks, screens by whom (function:kind): ' + [...soots].sort((a, b) => b[1] - a[1]).slice(0, 9).map(([k, c]) => `${k} ${(c / cost.ms.length).toFixed(3)}`).join('  '));
console.log('triangles by mesh, average and most: ' + [...who3].sort((a, b) => b[1][0] - a[1][0]).slice(0, 9).map(([k, c]) => `${k} ${Math.round(c[0] / cost.ms.length)}/${Math.round(c[1])}`).join('  '));
if (process.argv[2]) { const n = Math.min(4, shots.length), png = new PNG({ width: W * n, height: H }); for (let k = 0; k < n; k++) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = (y * W * n + k * W + x) * 4, q = (y * W + x) * 3; png.data[o] = shots[k][q]; png.data[o + 1] = shots[k][q + 1]; png.data[o + 2] = shots[k][q + 2]; png.data[o + 3] = 255; } fs.writeFileSync(process.argv[2], PNG.sync.write(png)); }
process.exit(0);
