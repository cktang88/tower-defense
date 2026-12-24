// How much of the screen an effect bleaches: every kind of effect, the powers and the tower paths on dark ground and on snow through the
// real engine (scene, glow, film curve), at zoom 62. In plain Node.
//   [LAND=dark|snow ZOOM=62 REAL=1: the whole battlefield instead of its bare ground] node --import tsx tools/lightrender/glare.mts [--only regex] [--json out.json] [--sheet dir] [--all]
// Per moment: the most of the picture that is brighter than 0.9 (and was not without the effect), and for how long it was over 8 %.
// tests/glare.test.ts holds the limits. --all adds every tower path by itself and thirteen weapons at once (slow).
import { installGlobals, fakeCanvas } from './env.mts';
import { PNG } from 'pngjs';
import fs from 'node:fs';
const arg = (k: string): string | undefined => { const i = process.argv.indexOf(k); return i < 0 ? undefined : process.argv[i + 1] ?? ''; };
const W = Number(process.env.W ?? 320), H = W * 9 / 16, only = new RegExp(arg('--only') ?? '.'), sheet = arg('--sheet'), ALL = process.argv.includes('--all'), HZ = Number(process.env.HZ ?? 30);
export interface Glare { name: string; land: string; most: number; at: number; long: number }
installGlobals();
const g = globalThis as any, store: Record<string, string> = {};
g.localStorage ??= { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
{
  const ctx2d = new Proxy({}, { get: (o: any, k) => (k in o ? o[k] : () => ({ width: 0 })), set: (o: any, k, v) => { o[k] = v; return true; } });
  const mk = () => ({ ...fakeCanvas(W, H), style: {}, getContext: (k: string) => (k === '2d' ? ctx2d : null), appendChild() {}, remove() {}, setAttribute() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: W, height: H }) });
  g.document.createElement = mk; g.document.createElementNS = mk; g.document.body = mk(); g.getComputedStyle = () => ({ position: 'relative' });
  g.location = { search: '', href: 'http://localhost/' }; g.innerWidth = W; g.innerHeight = H; g.devicePixelRatio = 1;
}
let rs = 7; Math.random = () => ((rs = (rs * 16807) % 2147483647) / 2147483647);
const land = process.env.LAND ?? 'dark', biome = (process.env.LR_BIOME ??= land === 'snow' ? 'frost' : 'barrows');
const THREE: any = await import('three/webgpu');
const { createEngine } = await import('../../src/render/engine.ts'), { heightAt, floorAt, pathPoint, canBuild } = await import('../../src/sim/map.ts'), { FxRenderer } = await import('../../src/render/fx/index.ts');
const { World } = await import('../../src/sim/world.ts'), { ENEMY_TYPES, ENEMY_INDEX } = await import('../../src/sim/enemies.ts'), { METEORS, METEOR_BLAST } = await import('../../src/game/powers.ts');
const { SIGNATURE_SPECS } = await import('../../src/sim/specs.ts');
const engine: any = await createEngine(g.document.body, 'high'), { renderer, camera } = engine;
const real = !!process.env.REAL, { env, map } = real ? await ((await import('./examples/environment.mts')).default as any)(THREE, engine) : await plain();
/** the lie of the land in one colour, dark road or snow, under the sky and lamps of its hour: ten times as quick to draw as the battlefield (REAL=1) */
async function plain(): Promise<{ env: any; map: any }> {
  const { generateMap } = await import('../../src/sim/map.ts'), { buildSky } = await import('../../src/render/environment/sky.ts'), { BIOMES } = await import('../../src/render/environment/biomes.ts'), { atHour, hourOf } = await import('../../src/render/environment/hours.ts');
  const map = generateMap(3, biome as any); buildSky(engine, atHour(BIOMES[biome as 'frost'], hourOf(map.biome, map.layout)), (x: number, z: number) => heightAt(map, x, z));
  const geo = new THREE.PlaneGeometry(200, 200, 160, 160).rotateX(-Math.PI / 2), pos = geo.attributes.position; for (let i = 0; i < pos.count; i++) pos.setY(i, Math.max(-6, heightAt(map, pos.getX(i), pos.getZ(i)))); geo.computeVertexNormals();
  engine.scene.add(new THREE.Mesh(geo, new THREE.MeshStandardNodeMaterial({ color: land === 'snow' ? 0xd2dae4 : 0x4e453b, roughness: 1 })));
  return { map, env: { update() {}, setShadowFocus() {} } };
}
engine.setWorld(map, biome);
{ const w = engine.post.glow; w.setResolutionScale(w.getResolutionScale() * 1280 / W); } // halos as wide as on a screen of 1280, however small this picture is
const fx: any = new FxRenderer(engine); fx.groundAt = (x: number, z: number) => floorAt(map, x, z);
(await import('../../src/render/fx/land.ts')).setLand(map); // (a Pillow without AVIF, as on the test machine, cannot read the recorded fires: then the game's own stand-in for a missing picture is drawn)
if (!process.env.NOFLIP) try { fx.flip.use(await (await import('../fxbake/pictures.mts')).flipPictures(THREE)); } catch { console.log('drawn without the recorded fires: no reader for AVIF here'); }
// ---- the middle of a road, on open ground
const P = { x: 0, z: 0, tx: 0, tz: 0 }, path = map.paths[0]; let S = path.length * 0.5;
for (let s = path.length * 0.3; s < path.length * 0.75; s += 2) { pathPoint(path, s, P); if (heightAt(map, P.x, P.z) > -0.5 && [...Array(12)].every((_, a) => heightAt(map, P.x + Math.cos(a * 0.52) * 12, P.z + Math.sin(a * 0.52) * 12) > -2)) { S = s; break; } }
pathPoint(path, S, P); const cx = P.x, cz = P.z, cy = Math.max(0, heightAt(map, cx, cz)), D = Number(process.env.ZOOM ?? 62);
camera.position.set(cx, cy + Math.sin(0.98) * D, cz + Math.cos(0.98) * D); camera.lookAt(cx, cy, cz); camera.updateMatrixWorld();
const rt = new THREE.RenderTarget(W, H, { type: THREE.UnsignedByteType }); renderer.setRenderTarget(rt);
let t = 10; const none = { projectiles: [], fields: [], beams: [], numbers: [], alive: 50, bosses: [], towers: [] };
const step = (dt: number, events: any[], more: any = {}): void => { t += dt; engine.time.value = t; fx.frame({ ...none, events, dt, time: t, ...more }); };
const shot = async (): Promise<Uint8Array> => {
  env.update(0.016, 4); env.setShadowFocus(cx, cz, 60); engine.render(); const px = await renderer.readRenderTargetPixelsAsync(rt, 0, 0, W, H), row = px.length === W * H * 4 ? W * 4 : Math.ceil(W * 4 / 256) * 256, o = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) o.set(px.subarray(y * row, y * row + W * 4), y * W * 4); return o;
};
const luma = (o: Uint8Array, i: number): number => (o[i] * 0.299 + o[i + 1] * 0.587 + o[i + 2] * 0.114) / 255;
const bright = (o: Uint8Array, was: Uint8Array): number => { let n = 0; for (let i = 0; i < o.length; i += 4) if (luma(o, i) > 0.9 && luma(was, i) <= 0.9) n++; return n / W / H; };
const EL = ['fire', 'frost', 'lightning', 'gravity', 'poison', 'arcane', 'gold'] as const, at = { x: cx, y: cy + 0.6, z: cz };
// ---- the moments: [name, seconds, events at a time]
type Moment = [string, number, (sec: number, k: number) => any[] | { events: any[]; more: any }];
const once = (...e: any[]) => (_: number, k: number): any[] => (k ? [] : e), cast = (spell: string, element: string, power: number) => ({ t: 'cast', spell, element, x0: cx, y0: cy + 30, z0: cz + 10, x1: cx, y1: cy + 1, z1: cz, power });
const spread = (n: number, r: number) => Array.from({ length: n }, (_, k) => { const a = k * 2.4, q = r * Math.sqrt((k + 0.5) / n), x = cx + Math.cos(a) * q, z = cz + Math.sin(a) * q; return { x, z, y: Math.max(0, heightAt(map, x, z)) + 0.6 }; });
const moments: Moment[] = [];
for (const element of EL) {
  moments.push([`blast ${element}`, 0.8, once({ t: 'explode', ...at, element, radius: 5 })], [`siege ${element}`, 0.8, once({ t: 'explode', ...at, element, radius: 7, siege: 2 })], [`pulse ${element}`, 0.7, once({ t: 'nova', ...at, element, radius: 11 })],
    [`stone ${element}`, 0.8, once({ t: 'explode', ...at, element, radius: 7, slam: 1, stay: 3 })], [`mine ${element}`, 0.5, once({ t: 'explode', ...at, element, radius: 4, mine: true })],
    [`lance ${element}`, 0.6, once({ t: 'lance', x0: cx - 14, y0: cy + 9, z0: cz - 4, x1: cx, y1: cy + 1, z1: cz, element })], [`burst ${element}`, 1, once({ t: 'explode', ...at, y: cy + 6, element, radius: 5 }, { t: 'airburst', ...at, y: cy + 6, element, radius: 5 }, ...spread(5, 8).map((q, k) => ({ t: 'lob', ...q, radius: 3, delay: 0.35 + 0.08 * k, element })))],
    [`heartquake ${element}`, 0.8, once({ t: 'quake', ...at, radius: 13, element, towerId: 1 })], [`meteor ${element}`, 1.5, once({ t: 'meteorWarn', ...at, radius: 6, delay: 0.7, element })], [`cast meteor ${element}`, 2.2, once(cast('meteor', element, 1))],
    [`lightning ${element}`, 0.4, once(...spread(10, 9).map((q) => ({ t: 'arc', x0: cx, y0: cy + 18, z0: cz, x1: q.x, y1: q.y, z1: q.z, element })))], [`twelve blasts ${element}`, 0.9, (_, k) => (k < 12 ? [{ t: 'explode', ...spread(12, 12)[k], element, radius: 5 }] : [])]);
}
for (const s of ['nova', 'beam', 'tornado', 'storm', 'explosion', 'pillar']) moments.push([`cast ${s}`, 2, once(cast(s, s === 'storm' ? 'lightning' : 'fire', 1))]);
const storm = spread(METEORS, 9);
moments.push(['power Meteors', 3.4, (sec, k) => [...(k ? [] : [cast('meteor', 'fire', 3), ...storm.map((q, n) => ({ t: 'meteorWarn', ...q, radius: 4, delay: 0.6 + n * 0.15, element: 'fire' }))]), ...storm.filter((_, n) => { const d = 0.6 + n * 0.15; return d <= sec && d > sec - 1 / HZ; }).map((q) => ({ t: 'explode', ...q, radius: METEOR_BLAST, element: 'fire' }))]]);
moments.push(['power Collapse', 3, once(cast('tornado', 'gravity', 2))], ['power Tempest', 1.6, (sec, k) => (Math.floor(sec * 2) === Math.floor((sec - 1 / HZ) * 2) && k ? [] : [...(k ? [] : [cast('storm', 'lightning', 2)]), { t: 'tempest', x: cx, y: cy, z: cz, radius: 18, secs: 0.5 }, ...spread(60, 18).filter((_, i) => i % 8 === (k * 5) % 8).slice(0, 7).map((q) => ({ t: 'arc', x0: q.x + 2, y0: q.y + 26, z0: q.z - 3, x1: q.x, y1: q.y, z1: q.z, element: 'lightning', sky: true }))])], ['power Freeze', 2, once({ t: 'nova', ...at, radius: 14, element: 'frost' }, { ...cast('nova', 'frost', 2), y0: cy + 1, z0: cz })]);
// ---- tower paths on a crowd, played by the rules of the game
function siege(kit: [string, string, string][], sec: number): Moment[2] {
  let w: any, hold: any; const kinds = ['goblin', 'skeleton', 'orc', 'goblin', 'ogre'];
  return (_, k) => {
    if (!k) {
      w = new World(map, 3); w.lives = w.maxLives = 1e9; hold = 0;
      for (const [d, spec, element] of kit) { let best = 1e9, x = 0, z = 0; for (let s = -16; s <= 16; s += 2) for (const o of [-13, -10, -8, 8, 10, 13]) { pathPoint(path, S + s, P); const a = P.x - P.tz * o, b = P.z + P.tx * o, q = Math.abs(s) + Math.abs(o); if (q < best && canBuild(map, a, b) && !w.towers.some((u: any) => Math.hypot(u.x - a, u.z - b) < 5)) { best = q; x = a; z = b; } }
        const u = best < 1e9 && w.placeTower({ delivery: d, element, mods: [], when: 'none', what: 'nova' }, x, z); if (u) { u.level = 10; u.specs = spec.split('+'); hold++; } }
      w.recompileAll();
    }
    while (w.aliveCount < (kit.length > 1 ? 260 : 90)) { const n = w.spawn(ENEMY_INDEX[kinds[Math.floor(Math.random() * 5)] as 'goblin'], 0, 0, 1, Math.max(1, S - 16 + Math.random() * 26)); if (n < 0) break; pathPoint(path, w.eS[n], P); const o = Math.random() * 6 - 3; w.eX[n] = P.x - P.tz * o; w.eZ[n] = P.z + P.tx * o; w.eHp[n] = w.eMaxHp[n] = 6000; }
    w.tick(1 / HZ); const events = w.drain().events; void sec;
    fx.foeAt = (i: number, q: number, o: any) => { if (!w.eAlive[i] || (q >= 0 && w.eSerial[i] !== q)) return false; o.x = w.eX[i]; o.y = w.hitY(i); o.z = w.eZ[i]; o.r = ENEMY_TYPES[w.eType[i]].radius * w.eScale[i] * 0.7; return true; };
    return { events, more: { projectiles: w.projectiles, fields: w.fields, beams: w.beams, towers: w.towers, alive: w.aliveCount, cranes: { world: w }, stones: w.boulders?.stones } };
  };
}
if (ALL) {
  const EL4 = ['fire', 'frost', 'lightning', 'gravity', 'poison', 'arcane'];
  SIGNATURE_SPECS.forEach((s: any, i: number) => { if (s.delivery !== 'prism') moments.push([`path ${s.delivery}:${s.id}`, 14, siege([[s.delivery, s.id, EL4[i % 6]]], 14)]); });
  const three = (d: string): string => SIGNATURE_SPECS.filter((s: any) => s.delivery === d).map((s: any) => s.id).join('+');
  moments.push(['thirteen weapons', 24, siege(['cannon', 'arc', 'meteor', 'beam', 'summon', 'nova', 'cannon', 'arc', 'meteor', 'beam', 'mine', 'bolt', 'nova'].map((d, k) => [d, three(d), EL4[(k * 5 + 1) % 6]]), 24)]);
}
const out: Glare[] = [];
for (let k = 0; k < 3; k++) await shot();
// ---- --only lamps: a burning ball with the ceiling and without. A small one must keep its heart and its whole halo, a large one is held back
if (only.test('lamps') && process.argv.includes('--only')) for (const size of [0.4, 1.3, 9]) {
  const ball = new THREE.Mesh(new THREE.CircleGeometry(size, 48), new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(24, 13, 4) })), was = await shot(); ball.position.set(cx, cy + 4, cz); ball.lookAt(camera.position); engine.scene.add(ball);
  const seen: Uint8Array[] = []; for (const on of [0, 1]) { engine.post.debug.ceiling = on; await shot(); seen.push(await shot()); }
  let off = 0; for (let i = 0; i < seen[0].length; i++) off = Math.max(off, Math.abs(seen[0][i] - seen[1][i]) / 255); engine.scene.remove(ball);
  const q = { name: `lamp ${size} m`, most: bright(seen[1], was), free: bright(seen[0], was), off }; out.push(q as any); console.log(`${land} ${q.name.padEnd(28)} ${(q.most * 100).toFixed(1)} % above 0.9, ${(q.free * 100).toFixed(1)} % without the ceiling, which changes a pixel by ${(off * 100).toFixed(1)} % at most`);
}
for (const [name, sec, of] of moments) {
  if (!only.test(name)) continue;
  for (let k = 0; k < 130; k++) step(0.1, []);
  const was = await (await shot(), shot()), every = sec > 5 ? 4 : 1, frames: [number, number, Uint8Array][] = []; let long = 0, run = 0;
  for (let k = 0; k <= sec * HZ; k++) {
    const r = of(k / HZ, k); if (Array.isArray(r)) step(1 / HZ, r); else step(1 / HZ, r.events, r.more);
    if (k % every) continue; const o = await shot(), b = bright(o, was); frames.push([b, k / HZ, o]); run = b > 0.08 ? run + every / HZ : 0; long = Math.max(long, run);
  }
  const top = frames.reduce((a, b) => (b[0] > a[0] ? b : a)); out.push({ name, land, most: top[0], at: top[1], long });
  console.log(`${land} ${name.padEnd(28)} ${(top[0] * 100).toFixed(1).padStart(5)} % at ${top[1].toFixed(2)} s, over 8 % for ${long.toFixed(2)} s`);
  if (sheet) { // the brightest moment, and three more spread over the time it takes
    const show = [top, ...[0.25, 0.5, 0.75].map((q) => frames[Math.floor(q * (frames.length - 1))])], png = new PNG({ width: W * 4, height: H });
    show.forEach(([, , o], n) => { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const a = (y * W + x) * 4, b = (y * W * 4 + n * W + x) * 4; png.data[b] = o[a]; png.data[b + 1] = o[a + 1]; png.data[b + 2] = o[a + 2]; png.data[b + 3] = 255; } });
    fs.writeFileSync(`${sheet}/${land}-${name.replace(/\W+/g, '-')}.png`, PNG.sync.write(png));
  }
}
if (arg('--json')) fs.writeFileSync(arg('--json')!, JSON.stringify(out));
process.exit(0);
