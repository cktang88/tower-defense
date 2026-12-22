// CPU cost of each loading job in Node, without a browser: node --import tsx tools/perf/loadbench.mts
// Reports processor time, not wall time, so a busy machine doesn't distort it.
import { installGlobals } from '../lightrender/env.mts';
installGlobals();
import fs from 'node:fs';
const THREE = await import('three/webgpu');
const { generateMap } = await import('../../src/sim/map');
const { World } = await import('../../src/sim/world');
const cpu = () => { const c = process.cpuUsage(); return (c.user + c.system) / 1000; };
const rows: [string, number][] = [];
const time = async <T,>(n: string, f: () => T | Promise<T>): Promise<T> => { const a = cpu(); const r = await f(); rows.push([n, cpu() - a]); return r; };
const { computeLayout } = await import('../../src/render/environment/layout');
const T = await import('../../src/render/environment/terrain');
const { BIOMES } = await import('../../src/render/environment/biomes');
const { buildChasm } = await import('../../src/render/environment/chasm');
const { buildBridgesGeometry } = await import('../../src/render/environment/bridges');
const { buildPortals } = await import('../../src/render/environment/portals');
const { buildProps } = await import('../../src/render/environment/props');
const { buildRoadTexture } = await import('../../src/render/post/road');
const { useNodeAssets } = await import('../structures-scenes/node-assets.mts');
void World; void THREE;
for (const pass of ['cold', 'warm']) {
  const map = await time(`${pass} map generation`, () => generateMap(3, 'barrows'));
  const L = await time(`${pass} map layout`, () => computeLayout(map));
  const S = BIOMES.barrows;
  const g = await time(`${pass} terrain mesh`, () => T.buildTerrainGeometry(L));
  await time(`${pass} road mask`, () => T.fillRoadMask(g, map));
  await time(`${pass} terrain skirt`, () => T.buildSkirtGeometry(L, map, S));
  await time(`${pass} terrain material`, () => T.buildTerrainMaterial(S, map.seed, L.hubs));
  await time(`${pass} gorge`, () => buildChasm(L, map, S));
  const b = await time(`${pass} bridges`, () => buildBridgesGeometry(L, S, map.seed));
  await time(`${pass} portals`, () => buildPortals(L, map, S));
  await time(`${pass} props`, () => buildProps(L, map, S, b.lanterns, true, 5));
  try { await time(`${pass} post road texture`, () => buildRoadTexture(map)); } catch (e) { console.log('road', String(e)); }
}
const { getModel, MODEL_COUNT } = await import('../../src/render/horde/models');
for (let t = 0; t < MODEL_COUNT; t++) await time(`stand-in monster ${t}`, () => getModel(t));
const { parseHordeGlb } = await import('../../src/render/horde/skinned');
for (const k of ['goblin', 'orc', 'boss']) { const f = fs.readFileSync(`public/assets/models/horde/${k}.glb`); await time(`parse ${k}`, () => parseHordeGlb(f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) as ArrayBuffer, k)); }
const { buildFortress } = await import('../../src/render/structures/fortress');
const { designTower } = await import('../../src/render/structures/design');
const eng = { renderer: { shadowMap: { enabled: true } }, scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera(), quality: 'high' } as any;
const kitMod = await import('../../src/render/structures/kit'); void kitMod;
await time('kit load', () => useNodeAssets(THREE));
const f = await time('fortress with kit', () => buildFortress(eng, 0, 5, 60));
await time('fortress kit rebuild', () => f.update(0.01, 0, 1));
for (const d of ['bolt', 'cannon', 'beam', 'nova', 'meteor', 'summon'] as const) for (const lv of [1, 2]) await time(`tower ${d} L${lv}`, () => designTower({ delivery: d, element: 'fire', mods: [], when: 'none', what: 'nova' } as any, lv));
for (const [n, ms] of rows) console.log(ms.toFixed(0).padStart(6), n);
process.exit(0);
