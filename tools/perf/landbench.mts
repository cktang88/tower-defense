// What building a land costs, step by step, in Node: node --import tsx tools/perf/landbench.mts [map] [land] [seed]
// One build per process, as a visitor has it: nothing is warmed up. ms per step, the longest slice, and a hash of the map and of every shape
// and place in the land, so that a faster way can be shown to make the same thing. `node --cpu-prof` gives the profile.
import { installGlobals } from '../lightrender/env.mts';
installGlobals();
import { createHash } from 'node:crypto';
import fs from 'node:fs';
const THREE = await import('three/webgpu');
const { generateMap, mapAhead } = await import('../../src/sim/map') as any;
const { environmentJob } = await import('../../src/render/environment/index');
const { provideRockShapes } = await import('../../src/render/environment/models') as any;
const carved = await import('../../src/render/environment/carved').catch(() => null) as any;
const buf = (f: string): ArrayBuffer => { const b = fs.readFileSync(new URL(`../../public/assets/models/env/${f}`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
provideRockShapes?.(buf('rocks.glb')); if (carved) for (const n of ['king', 'sword', 'skull']) carved.provideCarving(n, buf(`landmark-${n}.bin`));
// the game makes these before any land, in slices of their own (src/load/steps.ts)
(await import('../../src/render/environment/noiseTex')).getNoiseTexture(); (await import('../../src/render/environment/foliage')).foliageTexture();
const { Cover } = await import('../../src/render/environment/cover'), covers: any[] = [], done = Cover.prototype.done; Cover.prototype.done = function () { covers.push(this); done.call(this); };
const layout = Number(process.argv[2] ?? 0), biome = (process.argv[3] ?? 'barrows') as any, seed = Number(process.argv[4] ?? 3);
let dice = 1; Math.random = () => (dice = (dice * 16807) % 2147483647) / 2147483647; // a few corners are cut by chance: the same chance every time
const steps = new Map<string, [number, number]>(); let name = 'the map';
const slices: [number, string][] = [];
const run = (job: Generator<any, any>): any => {
  for (;;) {
    const a = performance.now(), r = job.next(), ms = performance.now() - a, s = steps.get(name) ?? [0, 0];
    slices.push([ms, `${name} ${slices.length}`]); steps.set(name, [s[0] + ms, Math.max(s[1], ms)]); if (r.done) return r.value; if (typeof r.value === 'string') name = r.value;
  }
};
if (mapAhead) run(mapAhead(seed, biome, layout));
const t = performance.now(), map = generateMap(seed, biome, layout); if (!mapAhead) steps.set(name, [performance.now() - t, performance.now() - t]);
name = 'shared';
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 2000); camera.position.set(0, 120, 80); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
const env = run(environmentJob({ scene, camera, quality: 'high', renderer: { shadowMap: { enabled: true }, toneMappingExposure: 1 } } as never, map));
let all = 0; for (const [ms] of steps.values()) all += ms;
const md = createHash('sha1'), say = (v: any): void => {
  if (v == null || typeof v === 'function') return;
  if (ArrayBuffer.isView(v)) md.update(new Uint8Array(v.buffer, v.byteOffset, v.byteLength)); else if (typeof v === 'object') for (const k of Object.keys(v)) { if (k !== 'rev') { md.update(k); say(v[k]); } } else md.update(String(v));
};
say(map); const mapHash = md.copy().digest('hex').slice(0, 10);
const look = createHash('sha1'); env.enter(); scene.traverse((o: any) => {
  look.update(o.name); const g = o.shape ?? o.geometry; if (!g) return;
  for (const [k, a] of Object.entries(g.attributes) as any) { look.update(k); const r = a.array ?? a.data.array; look.update(new Uint8Array(r.buffer, r.byteOffset, r.byteLength)); }
  for (const r of [g.index?.array, o.instanceMatrix?.array, o.tints?.array]) if (r) look.update(new Uint8Array(r.buffer, r.byteOffset, r.byteLength));
});
for (const c of covers) { look.update(c.data); look.update(c.shadeData); } // what the ground is painted from
if (process.env.JSON) console.log(JSON.stringify({ all, steps: [...steps], mapHash, look: look.digest('hex').slice(0, 10) }));
else { for (const [n, [ms, most]] of steps) console.log(`${ms.toFixed(0).padStart(6)} ms, longest slice ${most.toFixed(0).padStart(4)}  ${n}`); console.log('longest slices:', slices.sort((a, b) => b[0] - a[0]).slice(0, 12).map(([ms, n]) => `${ms.toFixed(0)} ${n}`).join(', ')); console.log(`${all.toFixed(0).padStart(6)} ms in all; map ${mapHash}, land ${look.digest('hex').slice(0, 10)}`); }
process.exit(0);
