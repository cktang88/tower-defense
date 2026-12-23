// Faults of the maps by maths, no rendering: scenery in the way of who walks or flies, feet above or below what is drawn, building places
// inside scenery. It looks at the finished triangles, so nothing has to be told about a new prop.
//   node --import tsx tools/maps/audit.mts [layouts] [lands] [seeds]     e.g. 0,2 barrows 3
import fs from 'node:fs';
import * as THREE from 'three/webgpu';
import { ENEMY_TYPES } from '../../src/sim/enemies';
import { FORTRESS, LAYOUTS, MAP_HALF, canBuild, floorAt, generateMap, heightAt, overAt, pathPoint, type BiomeId, type MapData } from '../../src/sim/map';
import { buildEnvironment } from '../../src/render/environment/index';
import { computeLayout, type Layout } from '../../src/render/environment/layout';
import { shapeOf, shownOf, type Scattered } from '../../src/render/environment/cull';
import { provideRockShapes } from '../../src/render/environment/models';
import { provideCarving } from '../../src/render/environment/carved';

const buf = (f: string): ArrayBuffer => { const b = fs.readFileSync(new URL(`../../public/assets/models/env/${f}`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; };
let given = false;
/** the scanned rocks and carved landmarks the game loads */
export function shapes(): void { if (given) return; given = true; provideRockShapes(buf('rocks.glb')); for (const n of ['king', 'sword', 'skull'] as const) provideCarving(n, buf(`landmark-${n}.bin`)); }

export interface Built { map: MapData; L: Layout; env: ReturnType<typeof buildEnvironment>; objects: THREE.Object3D[] }
export function build(layout: number, biome: BiomeId, seed = 3): Built {
  shapes();
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 2000); camera.position.set(0, 120, 80); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
  const map = generateMap(seed, biome, layout), env = buildEnvironment({ scene, camera, quality: 'low', renderer: { shadowMap: { enabled: false }, toneMappingExposure: 1 } } as never, map);
  const objects: THREE.Object3D[] = []; scene.updateMatrixWorld(true); scene.traverse((o) => { if ((o as THREE.Mesh).isMesh || (o as unknown as { isScatter?: boolean }).isScatter) objects.push(o); });
  return { map, L: computeLayout(map), env, objects };
}

const V = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], M = new THREE.Matrix4();
/** every triangle of an object in the world */
export function eachTriangle(o: THREE.Object3D, f: (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, instance: number) => void): void {
  const m = o as Scattered, many = 'getMatrixAt' in m, g = many ? shapeOf(m) : (m as THREE.Mesh).geometry, P = g.getAttribute('position'), I = g.index;
  for (let i = 0, n = many ? shownOf(m) : 1; i < n; i++) {
    if (many) { m.getMatrixAt(i, M); if (!M.elements[15]) continue; M.premultiply(o.matrixWorld); } else M.copy(o.matrixWorld);
    for (let t = 0, T = I ? I.count : P.count; t < T; t += 3) {
      for (let k = 0; k < 3; k++) V[k].fromBufferAttribute(P, I ? I.getX(t + k) : t + k).applyMatrix4(M);
      f(V[0], V[1], V[2], i);
    }
  }
}
/** calls f(cell, height) for every cell of a grid (`d` metres) whose middle lies under or over the triangle, and for the triangle's corners */
const N = 400, D = (2 * MAP_HALF) / N, cell = (v: number): number => Math.floor((v + MAP_HALF) / D);
function raster(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, f: (k: number, y: number) => void): void {
  const i0 = Math.max(0, cell(Math.min(a.x, b.x, c.x))), i1 = Math.min(N - 1, cell(Math.max(a.x, b.x, c.x))), j0 = Math.max(0, cell(Math.min(a.z, b.z, c.z))), j1 = Math.min(N - 1, cell(Math.max(a.z, b.z, c.z)));
  const det = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z);
  if (Math.abs(det) > 1e-9) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const x = (i + 0.5) * D - MAP_HALF, z = (j + 0.5) * D - MAP_HALF, u = ((b.z - c.z) * (x - c.x) + (c.x - b.x) * (z - c.z)) / det, v = ((c.z - a.z) * (x - c.x) + (a.x - c.x) * (z - c.z)) / det;
    if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) f(j * N + i, u * a.y + v * b.y + (1 - u - v) * c.y);
  }
  // upright faces have no area from above: walk along their edges and down their middle
  for (const [p, q] of [[a, b], [b, c], [c, a]]) { const n = Math.min(60, Math.ceil(p.distanceTo(q) / 0.35)); for (let k = 0; k <= n; k++) { const i = cell(p.x + (q.x - p.x) * k / n), j = cell(p.z + (q.z - p.z) * k / n); if (i >= 0 && j >= 0 && i < N && j < N) f(j * N + i, p.y + (q.y - p.y) * k / n); } }
}

/** what is no obstacle: ground, sky, light, water, grass and what is meant to lie on a road */
export const SOFT = /^(terrain|skirt|ground|sky|far|abyss|chasm|water|mist|fog|grass|tufts|flames|light|glow|pool|edge-stones|deck-feet|horizon|stars|moon|sun|motes|embers|birds|smoke|haze|portal|rift|decal|mark)/;
export interface Fault { what: string; who: string; /** quarter square metres */ n: number; worst: number; at: string }
class Faults {
  all = new Map<string, Fault & { seen: Map<number, number> }>();
  add(what: string, who: string, size: number, x: number, z: number): void {
    const k = what + who, f = this.all.get(k) ?? { what, who, n: 0, worst: 0, at: '', seen: new Map<number, number>() }, c = cell(z) * N + cell(x); this.all.set(k, f);
    f.seen.set(c, Math.max(size, f.seen.get(c) ?? 0)); f.n = f.seen.size; f.worst = Math.max(f.worst, size);
  }
  list(): Fault[] { // the worst places, 10 m apart
    return [...this.all.values()].map(({ seen, ...f }) => {
      const out: number[][] = []; for (const [k, v] of [...seen].sort((a, b) => b[1] - a[1])) { const x = ((k % N) + 0.5) * D - MAP_HALF, z = (Math.floor(k / N) + 0.5) * D - MAP_HALF; if (out.length < 5 && !out.some((q) => Math.hypot(q[0] - x, q[1] - z) < 10)) out.push([x, z, v]); }
      return { ...f, at: out.map((q) => `${q[0].toFixed(0)},${q[1].toFixed(0)} (${q[2].toFixed(1)})`).join('  ') };
    }).sort((p, q) => q.n - p.n);
  }
}
const P = { x: 0, z: 0, tx: 0, tz: 0 };

/** they fly through leaves and over low stones */ const PLANT = /^(pines|oaks|dead|bleached|bushes|pillars|standing|ruin|graves|rock|boulder|obsidian|ice|spike|fence|braziers|cottages|cut|crag|bridges|decks)/;
/** half the width that is walked, metres */ export const WALKED = 2.3;
export function faults(b: Built): Fault[] {
  const { map, L, env } = b, out = new Faults();
  // --- who walks: per cell the heights of the roads over it
  const road: number[][] = [], core: number[][] = [], fly: number[][] = [], at = (k: number): [number, number] => [((k % N) + 0.5) * D - MAP_HALF, (Math.floor(k / N) + 0.5) * D - MAP_HALF];
  for (const p of map.paths) for (let s = 1.5; s < p.length - 1.5; s += 0.4) {
    pathPoint(p, s, P); if (Math.hypot(P.x - FORTRESS.x, P.z - FORTRESS.z) < FORTRESS.r + 2 || Math.max(Math.abs(P.x), Math.abs(P.z)) > 86) continue; // in the gate's shadow, and in the rift
    const y0 = p.y[Math.min(p.y.length - 1, Math.round(s / p.length * (p.y.length - 1)))];
    const i0 = Math.round(s / p.length * (p.y.length - 1)), wide = p.lvl[Math.max(0, i0 - 3)] || p.lvl[i0] || p.lvl[Math.min(p.lvl.length - 1, i0 + 3)] ? 1.7 : WALKED; // a narrow deck: the crowd keeps to the planks
    for (let l = -wide; l <= wide; l += wide / 5) { const x = P.x - P.tz * l, z = P.z + P.tx * l, k = cell(z) * N + cell(x), y = floorAt(map, x, z, y0 + 1); const r = road[k] ??= []; if (!r.some((q) => Math.abs(q - y) < 1)) { r.push(y); if (Math.abs(l) < 1.7) (core[k] ??= []).push(y); } }
  }
  // --- who flies: from each rift straight to the gate
  for (const kind of ENEMY_TYPES.filter((d) => d.flying)) for (const p of map.paths.slice(0, map.rifts)) for (const side of [-2, 0, 2]) {
    let x = p.spawn.x + side, z = p.spawn.z, y = Math.max(floorAt(map, x, z), 0.5);
    for (let t = 0; t < 90; t += 1 / 60) {
      const dx = FORTRESS.x - x, dz = FORTRESS.z + FORTRESS.r * 0.5 - z, d = Math.hypot(dx, dz); if (d < FORTRESS.r) break;
      x += dx / d * kind.speed / 60; z += dz / d * kind.speed / 60; y += (Math.max(floorAt(map, x, z), 0.5) - y) * Math.min(1, 3 / 60);
      const under = y + (kind.alt ?? 0) - floorAt(map, x, z); if (under < 0.3) out.add('flies into the ground', kind.kind, 0.3 - under, x, z);
      if (Math.abs(x) < MAP_HALF && Math.abs(z) < MAP_HALF) { const r = fly[cell(z) * N + cell(x)] ??= []; if (!r.some((q) => Math.abs(q - y - (kind.alt ?? 0)) < 0.4)) r.push(y + (kind.alt ?? 0)); }
    }
  }
  // --- where towers stand
  const site = new Uint8Array(N * N); for (let k = 0; k < N * N; k++) { const [x, z] = at(k); site[k] = canBuild(map, x, z) ? 1 : 0; }
  const cleared = new Set(['pines', 'oaks']); void cleared;
  const top = new Float32Array(N * N).fill(-99); // what is drawn to walk on: ground, bridges, decks
  for (const o of b.objects) {
    const name = o.name || 'nameless', ground = /^terrain/.test(name), stone = /bridge|deck/.test(name) && !/feet|light|lantern/.test(name);
    if (SOFT.test(name) && !ground) continue;
    const mesh = o as THREE.Mesh, see = mesh.material && (mesh.material as THREE.Material).blending === THREE.AdditiveBlending; if (see || !o.visible) continue;
    const many = 'getMatrixAt' in o;
    if (!ground) eachTriangle(o, (p, q, r) => raster(p, q, r, (k, y) => {
      if (road[k]) for (const h of road[k]) if (y > h + 0.45 && y < h + 1.9) { const [x, z] = at(k); out.add('stands in the road', name, y - h, x, z); }
      if (fly[k] && !PLANT.test(name)) for (const h of fly[k]) if (y > h && y < h + 1.4) { const [x, z] = at(k); out.add('stands in the way of flyers', name, y - h, x, z); }
      if (!many && !stone && site[k]) { const [x, z] = at(k), up = y - heightAt(map, x, z); if (up > 0.5 && up < 7) out.add('stands where a tower can stand', name, up, x, z); }
    }));
    if (ground || stone) eachTriangle(o, (p, q, r) => raster(p, q, r, (k, y) => { if (core[k] && core[k].some((h) => Math.abs(y - h) < 1.6) && y > top[k]) top[k] = y; }));
  }
  // --- feet: every road height against what is drawn there
  for (let k = 0; k < N * N; k++) if (core[k]) {
    const [x, z] = at(k);
    if (top[k] < -90) { out.add('nothing under the feet', 'road', 1, x, z); continue; }
    const h = Math.max(...core[k]), off = h - top[k];
    if (off > 0.3) out.add('feet above the road', 'road', off, x, z); if (off < -0.3) out.add('feet in the road', 'road', -off, x, z);
  }
  // --- towers: how far the drawn ground falls away or rises under the foot of one
  for (let x = -88; x <= 88; x += 1.7) for (let z = -88; z <= 88; z += 1.7) if (canBuild(map, x, z)) {
    const y = heightAt(map, x, z); let lo = 0, hi = 0; for (let a = 0; a < 12; a++) { const u = L.hAt(x + Math.cos(a * 0.5236) * 1.5, z + Math.sin(a * 0.5236) * 1.5) - y; lo = Math.min(lo, u); hi = Math.max(hi, u); }
    if (lo < -1.7) out.add('tower hangs over', 'ground', -lo, x, z); if (hi > 1.2) out.add('tower sinks in', 'ground', hi, x, z);
  }
  void env; void overAt;
  return out.list();
}
if (process.argv[1]?.endsWith('audit.mts')) {
  const list = (i: number, all: string): string[] => (process.argv[i] ?? all).split(',');
  for (const l of list(2, '0,1,2,3,4,5,6,7')) for (const b of list(3, 'barrows,frost,inferno')) for (const s of list(4, '3')) {
    const t = performance.now(), q = faults(build(+l, b as BiomeId, +s)); console.log(`== ${LAYOUTS[+l].name}, ${b}, seed ${s} (${((performance.now() - t) / 1000).toFixed(1)} s)`);
    for (const f of q) console.log(`   ${f.what}: ${f.who} ${f.n}x, worst ${f.worst.toFixed(2)}: ${f.at}`);
  }
}
