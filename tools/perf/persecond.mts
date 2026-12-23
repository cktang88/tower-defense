// Do effects let things off per second, or per drawn frame? The same seconds of a late battle with every tower path are drawn at several
// frame rates, without a graphics card, and every spark, puff, bolt, flash and mark that is let off is counted, by who lets it off.
//   node --import tsx tools/perf/persecond.mts [30,60,144,240] [seconds=4]     tests/persecond.test.ts holds the rule
import { installGlobals, fakeCanvas } from '../lightrender/env.mts';
import { pathToFileURL } from 'node:url';
installGlobals();
const g = globalThis as any, noop: any = new Proxy(() => noop, { get: () => noop, set: () => true, apply: () => noop }), box = (): any => ({ ...fakeCanvas(64, 64), style: {}, clientWidth: 1280, clientHeight: 720, appendChild() {}, remove() {}, setAttribute() {}, getContext: () => noop });
g.document.createElement = box; g.document.createElementNS = box; g.document.body = box(); g.getComputedStyle = () => ({ position: 'relative' });
const THREE: any = await import('three/webgpu');
const { World } = await import('../../src/sim/world.ts'), { generateMap, canBuild, floorAt, pathPoint } = await import('../../src/sim/map.ts'), { ENEMY_TYPES, ENEMY_INDEX } = await import('../../src/sim/enemies.ts');
const { SIGNATURE_SPECS } = await import('../../src/sim/specs.ts'), { STEP } = await import('../../src/game/clock.ts');
const { FxRenderer } = await import('../../src/render/fx/index.ts'), { ParticlePool } = await import('../../src/render/fx/particles.ts'), { FlipPool } = await import('../../src/render/fx/flip.ts'), { LightningSystem } = await import('../../src/render/fx/lightning.ts') as any;
const { ElementFx } = await import('../../src/render/elements/index.ts'), { HordeRenderer } = await import('../../src/render/horde/index.ts'), { TowerRenderer } = await import('../../src/render/structures/towers.ts'), { SpritePool: TowerPool } = await import('../../src/render/structures/particles.ts') as any;

export type Tally = Map<string, number>;
let now: Tally = new Map(), seeded = 7; const real = Math.random, roll = (): number => ((seeded = (seeded * 16807) % 2147483647) / 2147483647);
/** the pools' own functions and the helpers that call them many times: whoever called those is the one */
const OWN = /^(emit|add|spawn|burst|cone|smoke|dust|flash|decal|wall|g\.<computed>|Object\.<anonymous>|who|spark|puff|chunk)$/;
function who(): string {
  for (const l of new Error('').stack!.split('\n').slice(3)) { const m = /at (?:async )?(?:new )?(?:[\w<>$]+\.)?([\w<>$]+)(?: \[as \w+\])? \(.*\/([\w-]+)\.m?ts[^:]*:(\d+)/.exec(l); if (m && !OWN.test(m[1]) && m[2] !== 'persecond') return `${m[2]}.${m[1]}:${m[3]}`; }
  return '?';
}
function tap(proto: any, name: string, tag: string): void { if (!proto?.[name]) throw new Error(`no ${tag}.${name}`); const f = proto[name]; proto[name] = function (...a: any[]) { const k = `${tag} ${who()}`; now.set(k, (now.get(k) ?? 0) + 1); return f.apply(this, a); }; }
tap(ParticlePool.prototype, 'emit', 'spark'); tap(FlipPool.prototype, 'add', 'cloud'); tap(LightningSystem.prototype, 'spawn', 'bolt'); tap(TowerPool.prototype, 'emit', 'tower'); for (const k of ['flash', 'decal', 'wall']) tap((FxRenderer as any).prototype, k, k);

const map = generateMap(3), EL = ['fire', 'frost', 'lightning', 'gravity', 'poison', 'arcane', 'gold'], MODS = [['homing'], ['bounce'], ['split'], ['explosive'], ['lingering'], ['vortex'], ['chain'], []];
/** the battle at `fps` pictures a second for `sec` seconds, then 50 pictures with the time standing still */
export function battle(fps: number, sec: number): { moving: Tally; still: Tally } {
  seeded = 7; Math.random = roll;
  try {
    const w: any = new World(map, 3), path = map.paths[0], P = { x: 0, z: 0, tx: 0, tz: 0 }, mid = path.length * 0.55; w.lives = w.maxLives = 1e9;
    SIGNATURE_SPECS.forEach((s: any, i: number) => {
      if (s.delivery === 'prism') return;
      for (let d = 0; d < 60; d++) for (const o of [8, -8, 12, -12]) { pathPoint(path, mid + (d % 2 ? -d : d), P); const x = P.x - P.tz * o, z = P.z + P.tx * o; if (!canBuild(map, x, z) || w.towers.some((t: any) => Math.hypot(t.x - x, t.z - z) < 4.4)) continue; const t = w.placeTower({ delivery: s.delivery, element: EL[i % 7], mods: MODS[i % 8], when: 'none', what: 'nova' }, x, z); if (t) { t.level = 9; t.specs = [s.id]; } return; }
    });
    w.recompileAll();
    const kinds = ['goblin', 'skeleton', 'orc', 'imp', 'goblin', 'shaman', 'ogre'], fill = (): void => { for (let k = 0; w.aliveCount < 420 && k < 500; k++) { const n = w.spawn(ENEMY_INDEX[kinds[k % 7] as 'goblin'], 0, 0, 40, mid - 30 + ((k * 0.618) % 1) * 70); if (n < 0) break; } };
    fill(); for (let k = 0; k < 160; k++) { w.tick(STEP); w.drain(); }
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 900); pathPoint(path, mid, P); const y = floorAt(map, P.x, P.z); camera.position.set(P.x, y + 65, P.z + 43); camera.lookAt(P.x, y, P.z); camera.updateMatrixWorld();
    const engine: any = { scene, camera, quality: 'high', fx: null, time: { value: 0 }, renderer: { shadowMap: { enabled: false }, domElement: { parentElement: box() } } };
    const fx: any = new FxRenderer(engine), towers: any = new TowerRenderer(engine), horde: any = new HordeRenderer(engine, { assets: false }), el: any = new ElementFx(engine); el.attach(horde); el.setWorld(map);
    fx.flip.use([0, 1, 2].map(() => new THREE.DataTexture(new Uint8Array(4), 1, 1))); fx.groundAt = (x: number, z: number) => floorAt(map, x, z); fx.towerLookup = (id: number) => w.towerById(id);
    fx.foeAt = (i: number, q: number, o: any) => { if (!w.eAlive[i] || (q >= 0 && w.eSerial[i] !== q)) return false; o.x = w.eX[i]; o.y = w.hitY(i); o.z = w.eZ[i]; o.r = ENEMY_TYPES[w.eType[i]].radius * w.eScale[i] * 0.7; return true; };
    let t = 10, owed = 0;
    const draw = (dt: number): void => {
      t += dt; engine.time.value = t; el.beginFrame(dt, t); horde.update(w, dt, t); towers.sync(w.towers, dt, t); const out = w.drain();
      fx.frame({ cranes: { world: w, back: 0 }, stones: w.boulders.stones, projectiles: w.projectiles, fields: w.fields, beams: w.beams, events: out.events, numbers: [], dt, time: t, alive: w.aliveCount, bosses: [], towers: w.towers }); el.update(w, 9, dt, out.events);
    };
    const play = (n: number): void => { for (let k = 0; k < n; k++) { for (owed += 1 / fps; owed >= STEP - 1e-9; owed -= STEP) w.tick(STEP); draw(1 / fps); } };
    now = new Map(); play(Math.round(fps * 1)); // the sparks of the first second only fill the pools
    now = new Map(); play(Math.round(fps * sec)); const moving = now;
    now = new Map(); draw(0); now = new Map(); for (let k = 0; k < 50; k++) draw(0); return { moving, still: now };
  } finally { Math.random = real; }
}
export const sum = (t: Tally): number => [...t.values()].reduce((a, b) => a + b, 0);
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const rates = (process.argv[2] ?? '30,60,144,240').split(',').map(Number), sec = Number(process.argv[3] ?? 4), all = rates.map((f) => battle(f, sec)), keys = new Set(all.flatMap((a) => [...a.moving.keys(), ...a.still.keys()]));
  const row = (k: string, v: number[], still: number): void => console.log(k.padEnd(48), v.map((n) => String(n).padStart(7)).join(''), `  x${(v[v.length - 1] / Math.max(1, v[0])).toFixed(2)}`, still ? `  standing still: ${still}` : '');
  console.log('let off in'.padEnd(48), rates.map((r) => `${r}/s`.padStart(7)).join('')); row('all', all.map((a) => sum(a.moving)), sum(all[0].still));
  for (const k of [...keys].sort((a, b) => (all[all.length - 1].moving.get(b) ?? 0) - (all[all.length - 1].moving.get(a) ?? 0))) { const v = all.map((a) => a.moving.get(k) ?? 0), s = all[0].still.get(k) ?? 0; if (s || process.env.ALL || (Math.max(...v) > 20 && Math.max(...v) > 1.25 * Math.max(1, Math.min(...v)))) row(k, v, s); }
  process.exit(0);
}
