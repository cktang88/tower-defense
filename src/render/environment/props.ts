// Deterministic prop scattering (InstancedMesh per family), road dressing, braziers with a hard
// point-light budget, additive light pools, flame sprites and wind-swept grass tufts.
import { flameHeat, flipOn } from '../fx/flame';
import { pane } from '../fx/tslutil';
import { Lamp, shine } from '../lamps';
import * as THREE from 'three/webgpu';
import {
  float, vec2, vec3, vec4, uv, mix, sin, cos, length, instanceIndex, hash, instancedBufferAttribute, attribute, positionLocal,
  vertexColor, cameraPosition, varying, cameraViewMatrix, texture, uniform, dot,
} from 'three/tsl';
import { canBuild, FORTRESS, GORGE, MAP_HALF, CELL, LAYOUTS, roadAt, type MapData, overAt, overEdge } from '../../sim/map';
import { mulberry32, fbm } from '../../sim/rng';
import { runNow } from '../../perf/scheduler';
import type { Layout } from './layout';
import { fortressDist } from './layout';
import { Cover, pathToRoad, LITTER, LUSH, STONES, WORN } from './cover';
import type { BiomeStyle } from './biomes';
import { sunDirection } from './sky';
import { VEILS, SceneryCull, setShape, shapeOf, type Scattered } from './cull';
import { clustered } from '../far';
import { ScatterMesh, roomFor, roomy } from '../instances';
import { foliageMaterial } from './foliage';
import { farOf, propMaterial } from './propMat';
import { rockShapes, rockShapesNow, type RockShapes } from './models';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as G from './propGeo';
import { blown, breeze, gustAt } from './wind';
import { col, envTime, ss, nz, type N } from './tsl';

export interface PropsResult {
  objects: THREE.Object3D[];
  lights: Lamp[];
  /** nothing stands here; with `eye`, nothing hides this circle of ground from there either */
  clearArea(x: number, z: number, r: number, eye?: THREE.Vector3): void;
  /** the grass takes the colour of the painted ground it stands on: a square of half-size `half` about x, z */
  growOn(g: { look: THREE.Texture; form: THREE.Texture }, half: number, x?: number, z?: number): void;
  /** undo every clearArea */
  regrow(): void;
  /** draw only what this camera can see */
  see(camera: THREE.Camera): void;
  update(dt: number, t: number): void;
  dispose(): void;
  drawCalls: number;
}

/** the ground under what stands on it: how far (metres, at size 1), which kind, how much of it */
const GROUND_UNDER: [RegExp, number, number, number][] = [
  [/^(pines|oaks|dead-pines|dead-trees|bleached-trees)/, 4.2, LITTER, 0.72], [/^bushes/, 1.8, LITTER, 0.55], [/^(boulders|rock-clusters)/, 2.2, STONES, 0.6],
  [/^braziers/, 2.2, WORN, 0.95], [/^(ruin-walls|cottages)/, 5.5, WORN, 0.62], [/^(pillars|standing-stones)/, 1.7, WORN, 0.8], [/^graves/, 3.2, WORN, 0.58],
];

interface Inst { x: number; y: number; z: number; ry: number; s: number; tilt?: number; /** `tilt` is the slope it lies on, `ry` the way down */ lies?: true; sy?: number; /** how far it reaches to both sides along its x, and round that line, where one point won't do for clearArea */ wide?: number; pad?: number }


/** iPos of posAttr: x, y, z, size */
export function brazierFlameMaterial(S: BiomeStyle, posAttr: THREE.InstancedBufferAttribute): THREE.SpriteNodeMaterial {
  // normal alpha blending + capped colour: overlapping flames can't stack past ~0.9 (bloom threshold 0.85)
  const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
  m.fog = false;
  const pa: N = instancedBufferAttribute(posAttr);
  const i: N = instanceIndex.toFloat();
  const h: N = hash(i);
  const fl: N = sin(envTime.mul(11).add(h.mul(50))).mul(0.12).add(sin(envTime.mul(23).add(h.mul(20))).mul(0.08)).add(1);
  m.positionNode = pa.xyz.add(vec3(0, pa.w.mul(0.35), 0));
  m.scaleNode = vec2(pa.w.mul(0.85).mul(fl), pa.w.mul(1.5).mul(fl));
  const q: N = uv();
  const sway: N = sin(envTime.mul(7).add(h.mul(9)).add(q.y.mul(5))).mul(0.06).mul(q.y);
  const dx: N = q.x.sub(0.5).add(sway).mul(2);
  const yy: N = q.y;
  const body: N = ss(1.0, 0.2, length(vec2(dx.mul(float(1.4).add(yy.mul(1.6))), yy.mul(1.3).sub(0.35))));
  const flick: N = nz(vec2(q.x.mul(0.4).add(h.mul(7)), q.y.mul(0.4).sub(envTime.mul(0.7))), 1.0, 0.0).x; // every fire burns its own way
  const shape: N = body.mul(ss(0.03, 0.2, yy)).mul(ss(0.95, 0.7, yy)).mul(ss(0.25, 0.75, flick.add(float(1).sub(yy).mul(0.6))));
  const fcol: N = mix(col(S.torch).mul(0.55), col(0xffa040).mul(0.88), ss(0.45, 1.0, shape));
  // the recorded fire once it is in; both are cheap enough to go without a branch
  const heat: N = flameHeat(dx.mul(0.37), yy.mul(0.85), h, envTime), lit: N = mix(col(S.torch).mul(0.6), col(0xffc060), ss(0.2, 0.9, heat));
  m.colorNode = (mix as N)(vec4(fcol.min(vec3(0.9)).mul(shine), shape.mul(1.3).clamp(0, 0.95)), vec4(lit.min(vec3(0.95)).mul(shine), ss(0.02, 0.35, heat).mul(0.95).mul(pane(q.sub(0.5)))), flipOn);
  return m;
}
/** firelight on the land: the torch's hue, part of the way to pale yellow, so grass stays green in it. Toward white, it turned grey rock pink */
const glowOf = (S: BiomeStyle): THREE.Color => new THREE.Color(S.torch).lerp(new THREE.Color(0xfff0a0), 0.42);
/** warm light on the ground under a fire: it multiplies what is there, as light does, so grass and stones stay visible in it. lit: x how much of it this corner gets, y which fire */
export function lightPoolMaterial(S: BiomeStyle): THREE.MeshBasicNodeMaterial {
  const pm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  pm.fog = false;
  const r: N = length(uv().sub(0.5)).mul(2);
  const lit: N = varying(attribute('lit', 'vec2') as N);
  const pfl: N = sin(envTime.mul(9).add(lit.y.mul(40))).mul(0.1).add(0.9);
  pm.colorNode = vec4(col(glowOf(S).getHex()).mul(ss(0.94, 0.0, r).pow(1.5)).mul(2.0).mul(pfl).mul(lit.x), 1);
  // drawn a metre nearer than it is, on the same spot of the screen: no bump in the ground cuts it
  pm.positionNode = (mix as N)(positionLocal, cameraPosition, float(1).div(length((cameraPosition as N).sub(positionLocal))).min(0.1));
  return pm;
}

export function buildProps(L: Layout, map: MapData, S: BiomeStyle, lanterns: THREE.Vector3[], shadows: boolean, MAX_LIGHTS = 5): PropsResult { return runNow(propsJob(L, map, S, lanterns, shadows, MAX_LIGHTS)); }

/** The same in slices: a family of props, or a few hundred tries at placing one, at a time. */
export function* propsJob(L: Layout, map: MapData, S: BiomeStyle, lanterns: THREE.Vector3[], shadows: boolean, MAX_LIGHTS = 5, cover = new Cover()): Generator<void, PropsResult> {
  const seed = map.seed;
  const rnd = mulberry32(seed * 131 + 17);
  const objects: THREE.Object3D[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const cull = new SceneryCull(); if (shadows) cull.sun = sunDirection(S);
  const registry: { mesh: Scattered; list: Inst[] }[] = [];

  const matStone = propMaterial(S, { grain: 1, instanced: true });
  const matWood = propMaterial(S, { grain: 0.5, sway: 0.18, coverage: 0.9, instanced: true, rough: 0.9 });
  const matWoodStill = propMaterial(S, { grain: 0.5, coverage: 0.5, instanced: true, rough: 0.9 }); // beams, not twigs: no sway
  const matFoliage = foliageMaterial(S, 0.6, true, shadows);
  mats.push(matStone, matWood, matWoodStill, matFoliage);
  // inferno: glossy volcanic glass / charcoal, lit normally; glow only inside thin fissures
  const matObsidian = propMaterial(S, { instanced: true, rough: 0.55, coverage: 0.5, emberCracks: true, scan: { id: 'Rock023', size: 3.4, contrast: 0.95 } }); // smooth and shiny they looked like plastic cones
  mats.push(matObsidian);

  const occupied: { x: number; z: number; r: number }[] = [];
  for (const b of map.blocked) if (b.r) occupied.push({ ...b, r: b.r + 0.6 }); // landmarks and town walls
  for (const l of map.landmarks) if (l.z === GORGE) for (let k = -2; k <= 2; k++) { const x = l.x + k * (l.kind === 'skeleton' ? 10 : 3); occupied.push({ x, z: map.chasmZ(x) + L.chasmHalfWidth(x) + 6, r: 6.5 }); } // no tree between it and the camera
  // by squares of 8 m, each with the things that reach into it: a wood is hundreds of trees and thousands of tries
  const squares: { x: number; z: number; r: number }[][] = Array.from({ length: 1024 }, () => []); let sorted = 0;
  const sq = (v: number): number => Math.max(0, Math.min(31, Math.floor(v / 8) + 16));
  const free = (x: number, z: number, r: number) => {
    for (; sorted < occupied.length; sorted++) { const o = occupied[sorted]; for (let j = sq(o.z - o.r); j <= sq(o.z + o.r); j++) for (let i = sq(o.x - o.r); i <= sq(o.x + o.r); i++) squares[j * 32 + i].push(o); }
    for (let j = sq(z - r); j <= sq(z + r); j++) for (let i = sq(x - r); i <= sq(x + r); i++) for (const o of squares[j * 32 + i]) if ((o.x - x) ** 2 + (o.z - z) ** 2 < (o.r + r) ** 2) return false;
    return true;
  };
  const inBoard = (x: number, z: number, m = 4) => Math.abs(x) < MAP_HALF - m && Math.abs(z) < MAP_HALF - m;
  const nearChasm = (x: number, z: number, pad = 2) => L.chasmDepth(x, z) > 0.01 || Math.abs(z - map.chasmZ(x)) < L.chasmHalfWidth(x) + pad;
  const portalsXZ = map.paths.map((p) => p.spawn);
  const nearPortal = (x: number, z: number, r = 16) => portalsXZ.some((s) => (s.x - x) ** 2 + (s.z - z) ** 2 < r * r);
  const okGround = (x: number, z: number, roadPad: number, maxSlope = 0.6) => !nearPortal(x, z, roadPad > 5 ? 18 : 10) &&
    inBoard(x, z) && L.roadDistAt(x, z) > roadPad && roadAt(map, x, z) < 0.05 && fortressDist(x, z) > FORTRESS.r + 4 &&
    !nearChasm(x, z) && L.slopeAt(x, z) < maxSlope;

  // road contract (tests/environment-road.test.ts): nothing over 0.4 m stands on the road surface or leans over it
  // at the gameplay pitch (0.98 rad) from any yaw; verge dressing (braziers, edge stones, tufts) is exempt
  const COT = 1 / Math.tan(0.98);
  const VERGE = /^(braziers|edge-stones|tufts|grass)/;
  // The Ring: the walled island (hill centre mirrors LAYOUTS 'The Ring' lift in sim/map.ts) stays clear of scatter
  const ISLAND = LAYOUTS[map.layout]?.name === 'The Ring' ? { x: 14, z: -30, R: 6.3 } : null;
  const clearOfRoad = (name: string, geo: THREE.BufferGeometry, list: Inst[]) => {
    if (ISLAND && !/^(grass|tufts|bushes)/.test(name)) list = list.filter((p) => Math.hypot(p.x - ISLAND.x, p.z - ISLAND.z) > ISLAND.R + 4);
    if (VERGE.test(name) || name === 'firs') return list; // the firs by the roads draw back instead (veilOf)
    geo.computeBoundingBox();
    const b = geo.boundingBox!;
    const rad = Math.max(-b.min.x, b.max.x, -b.min.z, b.max.z);
    return list.filter((p) => {
      const h = b.max.y * p.s * (p.sy ?? 1) + Math.abs(p.tilt ?? 0) * b.max.y * p.s;
      if (h < 0.4) return true;
      const r = rad * p.s * 0.7 + h * COT * 0.5;
      if (L.roadDistAt(p.x, p.z) < 3.0 + r) {
        // exact check around the footprint (the road may only pass on one side)
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * Math.PI * 2;
          if (L.roadDistAt(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r) < 3.0) return false;
        }
        if (L.roadDistAt(p.x, p.z) < 3.0) return false;
      }
      return true;
    });
  };
  const addFamily = (name: string, geo: THREE.BufferGeometry, mat: THREE.Material, list: Inst[], cast = true) => {
    list = clearOfRoad(name, geo, list);
    if (!list.length) { geo.dispose(); return; }
    const mesh: Scattered = /^(grass|tufts)$/.test(name) ? roomy(new THREE.InstancedMesh(geo, mat, roomFor(list.length)), list.length) : new ScatterMesh(geo, mat, list.length);
    mesh.name = name;
    // every one a little lighter or darker (by its own number, so it keeps its shade when others are culled)
    if (mesh instanceof ScatterMesh) list.forEach((p, i) => {
      const h = Math.sin((i + 13.7) * 12.9898) * 43758.5453, k = 0.87 + 0.25 * (h - Math.floor(h)), sun = cover.sunAt(p.x, p.z);
      for (let c = 0; c < 3; c++) mesh.tints.array[i * 3 + c] = k * (S.clouded[c] + (S.sunny[c] - S.clouded[c]) * sun); // and as sunny as the ground it stands on
    });
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    list.forEach((p, i) => {
      e.set(p.tilt ?? 0, p.ry, p.lies ? 0 : (p.tilt ?? 0) * 0.6, 'YXZ');
      q.setFromEuler(e);
      m4.compose(new THREE.Vector3(p.x, p.y, p.z), q, new THREE.Vector3(p.s, p.s * (p.sy ?? 1), p.s));
      mesh.setMatrixAt(i, m4);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = cast && shadows;
    mesh.receiveShadow = true;
    objects.push(mesh);
    geos.push(geo);
    registry.push({ mesh, list });
    // what stands here changes the ground round it
    const [, r, kind, much] = GROUND_UNDER.find(([n]) => n.test(name)) ?? [];
    if (r) for (const p of list) cover.stamp(p.x, p.z, r * p.s, kind!, much!, 0.1);
    if (!/^(grass|tufts|outcrops)$/.test(name)) {
      // where its lowest metre touches the ground, on a grid of 40 cm: small round things and long walls alike
      const P = geo.getAttribute('position'), foot = new Map<string, [number, number]>();
      for (let i = 0; i < P.count; i++) if (P.getY(i) < 0.9) foot.set(`${Math.round(P.getX(i) / 0.4)},${Math.round(P.getZ(i) / 0.4)}`, [P.getX(i), P.getZ(i)]);
      const feet = [...foot.values()], crown = /^(pines|oaks)/.test(name) ? 3.4 : /^bushes/.test(name) ? 1.9 : 0;
      for (const p of list) {
        const c = Math.cos(p.ry) * p.s, d = Math.sin(p.ry) * p.s;
        for (const [x, z] of feet) cover.dim(p.x + x * c + z * d, p.z - x * d + z * c, 0.75 + 0.35 * p.s, 0.75);
        if (crown) cover.dim(p.x, p.z, crown * p.s, 0.4); // the crown keeps some sky off as well
      }
    }
    return mesh;
  };

  // merge two variant geometries into one for a single draw call (instances pick via rotation only)
  const density = (x: number, z: number, s: number, o: number) => fbm(x * s, z * s, seed + o, 3);
  const pickN = function* (n: number, tries: number, accept: (x: number, z: number) => Inst | null, r: number): Generator<void, Inst[]> {
    const out: Inst[] = [];
    for (let i = 0; i < tries && out.length < n; i++) {
      if (i % 600 === 599) yield;
      const x = (rnd() * 2 - 1) * MAP_HALF, z = (rnd() * 2 - 1) * MAP_HALF;
      if (!free(x, z, r)) continue;
      const p = accept(x, z);
      if (p) { out.push(p); occupied.push({ x, z, r }); }
    }
    return out;
  };
  const at = (x: number, z: number, s: number, extra: Partial<Inst> = {}): Inst => ({ x, y: L.hAt(x, z), z, ry: rnd() * Math.PI * 2, s, ...extra });
  const edgeness = (x: number, z: number) => Math.max(Math.abs(x), Math.abs(z));

  // ---------- road dressing: braziers, fences, edge stones (deterministic walk along paths)
  const braziers: Inst[] = [], fences: Inst[] = [], edges: Inst[] = [];
  for (const p of map.paths) {
    const n = p.pts.length / 2;
    let lastBrazier = -30, side = 1;
    for (let i = 2; i < n - 2; i++) {
      if (i % 40 === 39) yield;
      const x = p.pts[i * 2], z = p.pts[i * 2 + 1];
      const tx = p.pts[i * 2 + 2] - p.pts[i * 2 - 2], tz = p.pts[i * 2 + 3] - p.pts[i * 2 - 1];
      const tl = Math.hypot(tx, tz) || 1;
      const nx = tz / tl, nz2 = -tx / tl;
      const s = p.cum[i];
      if (nearChasm(x, z, 5) || fortressDist(x, z) < FORTRESS.r + 3 || !inBoard(x, z, 6)) continue;
      // edge stones every ~1.4m both sides, with gaps
      if (i % 2 === 0) for (const sd of [-1, 1]) {
        // half density; stay tight to the road edge (half-width ~3 m + 1 m) so they line it, never litter fields
        if (rnd() < (S.snow > 0 ? 0.56 : 0.65)) continue;
        const d = 3.1 + rnd() * 0.45;
        const ex = x + nx * d * sd, ez = z + nz2 * d * sd;
        const rd = L.roadDistAt(ex, ez);
        if (rd < 2.9 || rd > 4.0) continue;
        const es = 0.7 + rnd() * 0.6;
        const inst = at(ex, ez, es, { ry: Math.atan2(tx, tz) + (rnd() - 0.5) * 0.5, tilt: (rnd() - 0.5) * 0.2 });
        if (S.snow > 0) inst.y -= 0.6 * 0.23 * es; // sunk ~60% into the snow
        edges.push(inst);
      }
      if (s - lastBrazier > 24 && fbm(x * 0.05, z * 0.05, seed + 2) > 0.35) {
        const d = 4.7;
        const bx = x + nx * d * side, bz = z + nz2 * d * side;
        if (L.roadDistAt(bx, bz) > 4.2 && L.slopeAt(bx, bz) < 0.5 && free(bx, bz, 1.5)) {
          braziers.push(at(bx, bz, 1, { ry: 0 }));
          occupied.push({ x: bx, z: bz, r: 1.5 });
          lastBrazier = s;
          side = -side;
        }
      }
      // fences on some stretches
      if (i % 4 === 0 && density(x, z, 0.04, 77) > 0.56) {
        for (const sd of [-1, 1]) {
          const d = 5.6 + rnd() * 0.4;
          const fx = x + nx * d * sd, fz = z + nz2 * d * sd;
          if (L.roadDistAt(fx, fz) < 5 || L.slopeAt(fx, fz) > 0.45 || !free(fx, fz, 1.2)) continue;
          fences.push(at(fx, fz, 1, { ry: Math.atan2(tx, tz) + Math.PI / 2 + (rnd() - 0.5) * 0.15, tilt: (rnd() - 0.5) * 0.08 }));
        }
      }
    }
  }
  // routes that share a road walk it once each: one row of kerb stones and one of fires is enough
  const thin = (list: Inst[], gap: number): void => { const kept: Inst[] = []; for (const p of list) if (!kept.some((q) => (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < gap * gap)) kept.push(p); list.splice(0, list.length, ...kept); };
  thin(braziers, 13); thin(edges, 1.05);
  // flank the fortress approach and bridge heads with braziers
  for (const a of [-0.9, 0.9]) {
    const bx = FORTRESS.x + Math.sin(a) * (FORTRESS.r + 2), bz = FORTRESS.z + Math.cos(a) * (FORTRESS.r + 2);
    if (L.roadDistAt(bx, bz) > 3.8) braziers.push(at(bx, bz, 1.1, { ry: 0 }));
  }
  // on snow the kerb stones keep only a dusting so they line the packed road crisply
  const matEdge = S.snow > 0 ? propMaterial(S, { grain: 1, instanced: true, coverage: 0.25 }) : matStone;
  if (matEdge !== matStone) mats.push(matEdge);
  yield;
  addFamily('edge-stones', G.edgeStoneGeo(S, seed), matEdge, edges, false);
  yield;
  addFamily('fences', G.fenceGeo(S, seed + 1), matWood, fences);
  yield;
  addFamily('braziers', G.brazierGeo(S, seed + 2), matStone, braziers);

  // ---------- The Descent's crag: rock ledges in broken bands, scree at its foot, a fallen watchtower beside the tip (the tip is a building site)
  const ledges: Inst[] = [], scree: Inst[] = [], watch: Inst[] = [], homes: Inst[] = [], blocks: Inst[] = [], cranes: Inst[] = [];
  if (map.over && LAYOUTS[map.layout]?.name === 'The Descent') {
    // past the gorge, on the way to the gate: a village the hosts have been through before, and the tower of its chapel on the other side of the road
    const flat = (x: number, z: number, most: number) => { let b = { x, z, k: 1e9 }; for (let r = 0; r <= most; r += 1) for (let a = 0; a < 12; a++) { const u = x + Math.cos(a * 0.5236) * r, v = z + Math.sin(a * 0.5236) * r, k = L.slopeAt(u, v) + r * 0.03 + (L.roadDistAt(u, v) < 8 ? 9 : 0); if (k < b.k) b = { x: u, z: v, k }; } return b; };
    const v0 = flat(-45, -36, 6), r1 = mulberry32(seed * 57 + 3);
    for (const [dx, dz] of [[-11, 5], [-1, 9], [9, 6], [12, -5], [1, -9], [-10, -7], [-22, -1], [-3, -20], [-19, 12]]) {
      const q = flat(v0.x + dx, v0.z + dz, 3), s = 0.95 + r1() * 0.3;
      if (L.roadDistAt(q.x, q.z) < 9 || q.k > 0.9 || !free(q.x, q.z, 4)) continue;
      homes.push({ x: q.x, z: q.z, y: L.hAt(q.x, q.z), ry: Math.atan2(v0.x - q.x, v0.z - q.z) + (r1() - 0.5) * 0.5, s, wide: 2 * s, pad: 1.8 }); occupied.push({ x: q.x, z: q.z, r: 4 });
    }
    occupied.push({ x: v0.x, z: v0.z, r: 5 });
    const ch = flat(44, -30, 8); watch.push({ x: ch.x, z: ch.z, y: L.hAt(ch.x, ch.z), ry: 0.5, s: 1.1, pad: 1.4 }); occupied.push({ x: ch.x, z: ch.z, r: 6 });
    const r2 = mulberry32(seed * 91 + 5), cx = 0, cz = 47, tip = L.hAt(cx, cz), out = (a: number, y: number) => { // where the slope passes height y, going out at angle a
      let r = 1; while (r < 24 && L.hAt(cx + Math.cos(a) * r, cz + Math.sin(a) * r) > y) r += 0.25;
      return { x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r };
    };
    const facing = (x: number, z: number) => Math.atan2(L.hAt(x - 1, z) - L.hAt(x + 1, z), L.hAt(x, z - 1) - L.hAt(x, z + 1));
    for (const [down, n, size] of [[3.4, 2, 0.75], [7.5, 3, 1.05], [11, 3, 1]]) for (let k = 0; k < n; k++) {
      if (r2() < 0.16) continue;
      const p = out(((k + 0.7 * r2() + down * 0.13) / n) * Math.PI * 2, tip - down - (r2() - 0.5) * 1.6);
      const ry = facing(p.x, p.z) + (r2() - 0.5) * 0.35, s = size * (0.8 + r2() * 0.45), sy = 0.85 + r2() * 0.5;
      if ([-3, 0, 3].some((t) => canBuild(map, p.x + Math.cos(ry) * t * s, p.z - Math.sin(ry) * t * s))) continue; // only where no tower can stand
      ledges.push({ x: p.x, z: p.z, y: L.hAt(p.x, p.z), ry, s, sy, wide: 4.5 * s, pad: 1.2 * s - 1 });
    }
    for (let k = 0; k < 55; k++) {
      const p = out((Math.floor(r2() * 7) + r2() * 0.5) / 7 * Math.PI * 2, tip - 9.5 - r2() * 5);
      scree.push({ x: p.x, z: p.z, y: L.hAt(p.x, p.z), ry: r2() * 6.28, s: 0.16 + r2() * r2() * 0.5, sy: 0.8 });
    }
    // the tower beside the tip is a landmark (landmarks.ts)
    for (let a = 0; a < 7; a++) occupied.push({ x: cx + (a - 3) * 4.4, z: cz, r: 7.5 }); // no bushes or graves on the rock
  }

  // nothing tall right before a high road: from the camera it would stand on it
  for (const d of map.over?.decks ?? []) for (let i = 0; i < d.pts.length; i += 9) occupied.push({ x: d.pts[i], z: d.pts[i + 1] + d.half + 3.4, r: 2.6 });

  // ---------- The Two Gates: what is left of the town inside the walls
  if (map.walls.length) {
    const r1 = mulberry32(seed * 57 + 3);
    for (const [x0, z0] of [[-46, 57], [-50, 47], [-41, 40], [-52, 34], [-46, 26], [-38, 20], [-53, 21], [47, 58], [54, 49], [48, 38], [56, 36], [50, 26], [57, 24], [40, 14], [-44, -12], [-51, -21], [-41, -27], [42, -12], [49, -22], [41, -30]]) {
      const x = x0 + (r1() - 0.5) * 3, z = z0 + (r1() - 0.5) * 3, s = 1.1 + r1() * 0.35;
      if (L.roadDistAt(x, z) < 8.5 || L.slopeAt(x, z) > 0.9 || nearChasm(x, z, 4) || !free(x, z, 4.2)) continue;
      homes.push({ x, z, y: L.hAt(x, z), ry: Math.atan2(-x, 40 - z) + (r1() - 0.5) * 0.7, s, wide: 2 * s, pad: 1.8 }); occupied.push({ x, z, r: 4.2 });
    }
  }

  // ---------- The Quarry: cranes at the rim that reach over the edge, cut blocks on the floor and the benches, spoil below the walls
  if (LAYOUTS[map.layout]?.name === 'The Quarry') {
    const r3 = mulberry32(seed * 77 + 9), clear = (x: number, z: number, d: number) => L.roadDistAt(x, z) > d && inBoard(x, z) && !nearChasm(x, z);
    for (const [x0, z0] of [[-19, 22], [35, 74], [-35, 78], [34, 28], [-40, 40], [44, 50]]) { // the nearest place to it where one can stand, the boom towards the pit
      let b: [number, number] | null = null;
      for (let r = 0; r <= 9 && !b; r += 1.5) for (let a = 0; a < 10 && !b; a++) { const x = x0 + Math.cos(a * 0.628) * r, z = z0 + Math.sin(a * 0.628) * r; if (clear(x, z, 8.5) && L.slopeAt(x, z) < 0.35 && L.hAt(x, z) > 9 && free(x, z, 3)) b = [x, z]; }
      if (b) { cranes.push(at(b[0], b[1], 1.6, { ry: Math.atan2(-b[0], 54 - b[1]) + (r3() - 0.5) * 0.3, pad: 0.8 })); occupied.push({ x: b[0], z: b[1], r: 5 }); }
    }
    for (let k = 0; k < 400 && blocks.length < 16; k++) {
      const a = r3() * Math.PI * 2, r = 6 + r3() * 34, x = Math.cos(a) * r * 1.3, z = 54 + Math.sin(a) * r;
      if (!clear(x, z, 5.6) || L.slopeAt(x, z) > 0.3 || !free(x, z, 2.6)) continue;
      blocks.push(at(x, z, 0.8 + r3() * 0.35)); occupied.push({ x, z, r: 2.6 });
    }
    for (let k = 0; k < 900 && scree.length < 130; k++) {
      const a = r3() * Math.PI * 2, r = 8 + r3() * 26, x = Math.cos(a) * r * 1.36, z = 54 + Math.sin(a) * r, s = L.slopeAt(x, z);
      if (s > 0.35 && s < 1.3 && clear(x, z, 4.2)) scree.push({ x, z, y: L.hAt(x, z), ry: r3() * 6.28, s: 0.2 + r3() * r3() * 0.7, sy: 0.8 });
    }
  }

  // ---------- ruins, standing stones, graves (clustered landmarks)
  const ruins: Inst[] = [], pillars: Inst[] = [], stones: Inst[] = [], graves: Inst[] = [];
  const landmark = (minRoad: number, maxRoad: number, r: number) => {
    for (let i = 0; i < 4000; i++) {
      const x = (rnd() * 2 - 1) * 82, z = (rnd() * 2 - 1) * 82;
      const rd = L.roadDistAt(x, z);
      if (rd < minRoad || rd > maxRoad || !okGround(x, z, minRoad, 0.35) || !free(x, z, r)) continue;
      return { x, z };
    }
    return null;
  };
  for (let k = 0; k < 7; k++) {
    const c = landmark(7, 16, 5);
    if (!c) continue;
    occupied.push({ x: c.x, z: c.z, r: 5 });
    const ang = rnd() * Math.PI * 2;
    ruins.push(at(c.x, c.z, 0.8 + rnd() * 0.4, { ry: ang, tilt: (rnd() - 0.5) * 0.05 }));
    const np = 1 + Math.floor(rnd() * 3);
    for (let j = 0; j < np; j++) {
      const px = c.x + Math.cos(ang) * (4 + j * 3), pz = c.z - Math.sin(ang) * (4 + j * 3);
      if (okGround(px, pz, 4.5, 0.5)) pillars.push(at(px, pz, 0.8 + rnd() * 0.4));
    }
  }
  for (let k = 0; k < 3; k++) {
    const c = landmark(10, 30, 7);
    if (!c) continue;
    occupied.push({ x: c.x, z: c.z, r: 7 });
    const cnt = 6 + Math.floor(rnd() * 3);
    const rad = 4 + rnd() * 1.5;
    for (let j = 0; j < cnt; j++) {
      if (rnd() < 0.12) continue;
      const a = (j / cnt) * Math.PI * 2;
      const sx = c.x + Math.cos(a) * rad, sz = c.z + Math.sin(a) * rad;
      stones.push(at(sx, sz, 0.8 + rnd() * 0.45, { ry: -a + Math.PI / 2 + Math.PI, tilt: (rnd() - 0.5) * 0.15 }));
    }
  }
  const nGraves = S.id === 'barrows' ? 16 : S.id === 'frost' ? 7 : 5;
  for (let k = 0; k < nGraves; k++) {
    const c = landmark(6, 22, 3);
    if (!c) continue;
    const g = at(c.x, c.z, 0.9 + rnd() * 0.3, { ry: rnd() * 0.6 });
    // nobody digs on a slope: the nearest level place, or none
    const level = (x: number, z: number): boolean => { const h = L.hAt(x, z); for (let i = 0; i < 8; i++) if (Math.abs(L.hAt(x + Math.cos(i * 0.785) * 2.6, z + Math.sin(i * 0.785) * 2.6) - h) > 0.35) return false; return true; };
    for (let i = 0; i < 160; i++) {
      const r = Math.sqrt(i), x = c.x + Math.cos(i * 2.4) * r, z = c.z + Math.sin(i * 2.4) * r;
      if (i && (L.roadDistAt(x, z) < 6 || !okGround(x, z, 6, 0.35) || !free(x, z, 3)) || !level(x, z)) continue;
      occupied.push({ x, z, r: 3 }); graves.push({ ...g, x, z, y: g.y + L.hAt(x, z) - L.hAt(c.x, c.z) }); break;
    }
  }
  yield;
  addFamily('ruin-walls', G.ruinWallGeo(S, seed + 30), matStone, ruins);
  yield;
  for (let k = 0; k < 3; k++) addFamily(`cut-blocks-${k}`, G.cutBlocksGeo(S, seed + 36 + k * 50, k), matStone, blocks.filter((_, i) => i % 3 === k)); // no two neighbours alike
  yield;
  addFamily('cranes', G.craneGeo(S, seed + 37), matWoodStill, cranes);
  yield;
  addFamily('cottages', G.cottageGeo(S, seed + 35), matStone, homes);
  yield;
  addFamily('watchtower', G.watchtowerGeo(S, seed + 34), matStone, watch);
  yield;
  addFamily('pillars', G.pillarGeo(S, seed + 31), matStone, pillars);
  yield;
  addFamily('standing-stones', G.standingStoneGeo(S, seed + 32), matStone, stones);
  yield;
  for (let k = 0; k < 3; k++) addFamily(`graves-${k}`, G.gravesGeo(S, seed + 33 + k * 50), matStone, graves.filter((_, i) => i % 3 === k));

  // people come to these places: a footpath leads to each from the nearest road
  for (const [i, p] of [...ruins, ...homes.slice(0, 3), ...graves, ...stones.filter((_, k) => k % 7 === 0)].entries()) pathToRoad(cover, L, p.x, p.z, seed + i);

  // ---------- trees
  // Woods, not an orchard: they stand close in groups with open ground between, big trees inside, small ones along the edge, and next to
  // none alone. Every map has its one big wood in another place, and the noise that makes the smaller ones is another too.
  const PLACES: Record<string, { wood: [number, number]; grove: [number, number] }> = {
    'The Three Roads': { wood: [64, 42], grove: [-46, 0] }, 'The Two Gates': { wood: [70, -42], grove: [-50, 48] }, 'The Quarry': { wood: [68, -4], grove: [-49, -7] },
    'The Crossing': { wood: [-68, -42], grove: [12, 35] }, 'The Coil': { wood: [32, -64], grove: [-20, 23] }, 'The Ring': { wood: [-34, -62], grove: [-44, -29] },
    'The Descent': { wood: [-66, 40], grove: [17, -49] }, 'The Braid': { wood: [-68, 0], grove: [37, 23] },
  };
  const place = PLACES[LAYOUTS[map.layout]?.name] ?? PLACES['The Three Roads'], shift = map.layout * 97.1 + 41;
  const round = (c: [number, number], wide: number, x: number, z: number): number => Math.exp(-((x - c[0]) ** 2 + (z - c[1]) ** 2) / wide);
  const inBig = (x: number, z: number): number => round(place.wood, 520, x, z), others = Object.values(PLACES).filter((q) => q !== place);
  const elsewhere = (x: number, z: number): number => others.reduce((a, q) => Math.max(a, round(q.wood, 420, x, z)), 0); // where the other maps have theirs, this one has only a few trees
  const woodAt = (x: number, z: number): number => { // over 0.58 is wood
    const own = inBig(x, z), small = density(x + shift, z, 0.027, 5) + 0.02 + 0.03 * ss01(62, 90, edgeness(x, z)) - 0.22 * elsewhere(x, z);
    return Math.max(small, 0.5 + 0.3 * own) - 0.25 * round(place.grove, 110, x, z);
  };
  const oaksAt = (x: number, z: number): number => density(x + shift, z, 0.03, 61) - 0.2 * inBig(x, z);
  const stems: Inst[] = [];
  const treeAccept = (minD: number, kind: 'fir' | 'oak', tall = 8.8, wide = 4.4, cone = kind === 'fir') => (x: number, z: number): Inst | null => {
    const chance = rnd(); if (chance > 0.95) return null;
    const w = woodAt(x, z), deep = ss01(0.58, 0.68, w), oak = w > 0.58 && oaksAt(x, z) > 0.56;
    if (chance > (w > 0.58 ? (oak === (kind === 'oak') ? 0.95 : 0.03) : 0.008) || !okGround(x, z, minD, 0.9)) return null;
    const p = at(x, z, 0.56 + deep * 0.26 + rnd() * 0.22, { tilt: (rnd() - 0.5) * 0.08 });
    return hidesRoad(map, L, p, tall * p.s, wide * p.s, cone) ? null : p;
  };
  // Where a wood ends: trees close by, and most of them on the same side. Undergrowth and fallen trunks lie there, so that no wood starts like a hedge.
  const woodEnds = (x: number, z: number): boolean => {
    let n = 0, sx = 0, sz = 0;
    for (const t of stems) { const dx = t.x - x, dz = t.z - z; if (Math.abs(dx) > 7.5 || Math.abs(dz) > 7.5) continue; const d = Math.hypot(dx, dz); if (d < 7.5) { n++; sx += dx / d; sz += dz / d; } }
    return n > 2 && Math.hypot(sx, sz) > n * 0.42;
  };
  // the big wood first, then the smaller ones with what is left
  const firs = function* (n: number, fir: (x: number, z: number) => Inst | null, r: number): Generator<void, Inst[]> {
    const big = yield* pickN(Math.round(n * 0.42), 14000, (x, z) => (inBig(x, z) > 0.3 ? fir(x, z) : null), r);
    return [...big, ...yield* pickN(n - big.length, 24000, fir, r)];
  };
  const edgeAccept = (minD: number, tall: number, wide: number, fallen = 0) => (x: number, z: number): Inst | null => {
    const chance = rnd(); if (chance > 0.9 || (chance > 0.004 && !woodEnds(x, z)) || !okGround(x, z, minD, 0.9)) return null;
    const down = rnd() < fallen && L.slopeAt(x, z) < 0.4, p = at(x, z, 0.62 + rnd() * 0.32, { tilt: down ? 1.42 + rnd() * 0.12 : (rnd() - 0.5) * 0.08 });
    if (down) p.y += 0.3 * p.s; // it lies on its trunk, not in the ground
    return hidesRoad(map, L, p, (down ? 1.6 : tall) * p.s, (down ? tall : wide) * p.s, false) ? null : p;
  };
  // scrub that hangs on in patches where a slope is too steep for trees, most of it in sight of the roads: no flank is bare from top to foot
  const scrub = (x: number, z: number): Inst | null => {
    const steep = L.slopeAt(x, z), hill = ISLAND ? Math.hypot(x - ISLAND.x, z - ISLAND.z) : 99;
    if (steep < 0.5 || steep > 1.9 || Math.abs(hill - (ISLAND?.R ?? 0)) < 1.3 || rnd() > (L.roadDistAt(x, z) < 20 ? 0.9 : 0.12) || density(x, z, 0.11, 77) < (hill < 13 ? 0.42 : 0.56) || !okGround(x, z, 4.4, 1.9)) return null;
    const p = at(x, z, 0.62 + rnd() * 0.45, { sy: 0.75 });
    p.y -= 0.3 * steep * p.s; // its lower side touches the slope too
    return hidesRoad(map, L, p, 1.1 * p.s, 1.3 * p.s, false) ? null : p;
  };
  // the warm patch of the paintings: a few yellow oaks by themselves in the middle of the board, where no road runs and nothing can be built
  const grove = function* (): Generator<void, Inst[]> {
    const out: Inst[] = [], want = 3 + (seed % 3), [cx, cz] = place.grove;
    for (let i = 0; i < 1600 && out.length < want; i++) {
      if (i % 300 === 299) yield;
      const [x0, z0] = out.length ? [out[0].x, out[0].z] : [cx, cz], r = Math.sqrt(rnd()) * (out.length ? 6.5 + i / 200 : 5 + i / 40), a = rnd() * Math.PI * 2, x = x0 + Math.cos(a) * r, z = z0 + Math.sin(a) * r;
      if (!free(x, z, 1.5) || !okGround(x, z, 10, 0.9) || (i < 1100 && canBuild(map, x, z))) continue;
      const p = at(x, z, 0.62 + rnd() * 0.2, { tilt: (rnd() - 0.5) * 0.08 });
      if (!hidesRoad(map, L, p, 8.8 * p.s, 4.4 * p.s, false)) { out.push(p); occupied.push({ x, z, r: 1.5 }); }
    }
    return out;
  };
  if (S.id === 'barrows') {
    yield;
    const warm = yield* grove();
    stems.push(...yield* firs(300, treeAccept(10, 'fir', 8.6, 2.95), 1.15)); addFamily('pines', G.topFirst(G.pineGeo(S, seed + 10, false, shadows)), matFoliage, stems.slice());
    yield;
    const oaks = [...warm, ...yield* pickN(70 - warm.length, 9000, treeAccept(9, 'oak'), 1.9)]; stems.push(...oaks); addFamily('oaks', G.leafyTreeGeo(S, seed + 11), matFoliage, oaks);
    yield;
    addFamily('dead-trees', G.deadTreeGeo(S, seed + 12), matWood, yield* pickN(40, 9000, edgeAccept(8, 5, 1.9, 0.6), 1.7));
    yield;
    const low = yield* pickN(160, 12000, edgeAccept(6.5, 1.5, 1.3), 0.8);
    addFamily('bushes', G.bushGeo(S, seed + 13), matFoliage, [...low, ...yield* pickN(120, 16000, scrub, 0.6)]);
  } else if (S.id === 'frost') {
    // conifers and snowy dead trees only (no broadleaf canopies in the frost biome)
    yield;
    stems.push(...yield* firs(420, treeAccept(10, 'fir', 8.6, 2.95), 1.15)); addFamily('pines', G.topFirst(G.pineGeo(S, seed + 10, false, shadows)), matFoliage, stems.slice());
    yield;
    addFamily('dead-pines', G.pineGeo(S, seed + 15, true), matWood, yield* pickN(70, 9000, edgeAccept(8, 8.6, 2.9), 1.5));
    yield;
    addFamily('dead-trees', G.deadTreeGeo(S, seed + 12), matWood, yield* pickN(40, 9000, edgeAccept(8, 5, 1.9, 0.6), 1.7));
    yield;
    addFamily('ice', G.spikeGeo(S, seed + 16, 'ice'), matStone, yield* pickN(30, 7000, (x, z) => (okGround(x, z, 6, 1) && rnd() < 0.35 ? at(x, z, 0.5 + rnd() * 0.7, { tilt: (rnd() - 0.5) * 0.3 }) : null), 2));
  } else {
    yield;
    addFamily('bleached-trees', G.deadTreeGeo(S, seed + 12, true), matWood, yield* firs(140, treeAccept(8, 'fir', 5.2, 2, false), 1.7));
    yield;
    addFamily('obsidian', G.spikeGeo(S, seed + 17, 'obsidian'), matObsidian, yield* pickN(150, 12000, (x, z) => (okGround(x, z, 6, 1.2) ? at(x, z, 0.6 + rnd() * 0.9, { tilt: (rnd() - 0.5) * 0.35 }) : null), 2.2));
    yield;
    addFamily('dead-pines', G.pineGeo(S, seed + 15, true), matWood, yield* pickN(90, 9000, treeAccept(8, 'fir', 8.6, 2.95), 1.5));
  }

  // ---------- the tall ones of the battle paintings, in groups on the banks and outside the bends, close to the roads: only where nothing can
  // be built, and where they hide no road from the usual side. Turned so that one would, it draws back (cull.ts). Dice of their own; Low goes without
  if (shadows && S.hour) {
    const dice = mulberry32(seed * 7 + 1311 + map.layout), tall: Inst[] = [], can: Inst[] = [], STEP = 1.9;
    let n = 0;
    for (let gz = -MAP_HALF + 6; gz < MAP_HALF - 6; gz += STEP) for (let gx = -MAP_HALF + 6; gx < MAP_HALF - 6; gx += STEP) {
      const x = gx + (dice() - 0.5) * 1.3, z = gz + (dice() - 0.5) * 1.3, d = L.roadDistAt(x, z), size = 0.85 + dice() * 0.3, ry = dice() * 6.28, tilt = (dice() - 0.5) * 0.06;
      if (d < 5 || d > 20 || density(x, z, 0.07, 57) <= 0.42 || !okGround(x, z, 5, 1.8) || canBuild(map, x, z) || !free(x, z, 0.9)) continue;
      if (++n % 40 === 0) yield;
      for (const big of [1.95, 1.5, 1.1]) { // the tallest that hides no road from the usual side
        const s = big * size, p: Inst = { x, z, y: L.hAt(x, z) - 0.25 * s, ry, s, tilt }, v = veilOf(map, L, p, 8.6 * s, 2.5 * s, 16, 21);
        let front = 0; for (let q = 16; q <= 20; q++) front = Math.max(front, v[q]);
        if (front < 0.62) { can.push(p); break; }
      }
    }
    // in groups: only where others can stand too, thick in some places and open in others
    for (const p of can) if (can.reduce((n, q) => n + ((q.x - p.x) ** 2 + (q.z - p.z) ** 2 < 25 ? 1 : 0), 0) > 3) tall.push(p); // they claim no ground: what is placed after them stays where it was
    addFamily('firs', G.topFirst(G.pineGeo(S, seed + 19, S.id === 'inferno')), S.id === 'inferno' ? matWood : matFoliage, tall);
  }

  // ---------- rocks
  // photoscanned rocks (Poly Haven CC0, tools/env-rocks.mjs): a few shape families, triplanar rock scan,
  // baked AO in the vertex colour. The procedural blob stands in until the GLB arrives.
  const rockTint = S.id === 'inferno' ? 0xbc906e : S.id === 'frost' ? 0x7a808a : 0x8a8474;
  const matRock = propMaterial(S, {
    instanced: true, rough: S.id === 'inferno' ? 0.7 : 0.88, coverage: 1.1, drifts: true,
    scan: { id: 'Rock023', size: 2.6, tint: rockTint, contrast: S.id === 'inferno' ? 0.7 : 0.9 },
  });
  mats.push(matRock);
  let disposed = false;
  const scanned = (name: string, list: Inst[], seedOff: number, cluster: boolean, build: (sh: RockShapes) => THREE.BufferGeometry | null) => {
    const mesh = addFamily(name, G.boulderGeo(S, seed + seedOff, cluster), matRock, list);
    if (!mesh) return;
    const use = (sh: RockShapes) => {
      if (disposed || !sh.size) return;
      const g = build(sh);
      if (!g) return;
      const old = shapeOf(mesh);
      setShape(mesh, g);
      cull.reshape(mesh, g);
      if (mesh instanceof ScatterMesh) mesh.forget(old);
      geos.push(g);
      old.dispose();
    };
    const now = rockShapesNow();
    if (now) use(now); else void rockShapes().then(use);
  };
  // bake a variant: scale to the procedural blob's footprint and sink the base into the ground
  const shape = (sh: RockShapes, id: string, sx: number, sy: number, dx = 0, dz = 0, ry = 0, sink = 0.18) => {
    const src = sh.get(id);
    if (!src) return null;
    const g = src.clone();
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(dx, -sink * sy, dz), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(sx, sy, sx)));
    return g;
  };
  // broken rock in the steep banks (ledges.ts), as in the battle paintings, and what fell from it at the foot. Dice of their own; Low goes without
  const fallen: Inst[] = [];
  if (L.clear) {
    const dice = mulberry32(seed * 11 + 507 + map.layout), rock: Inst[] = [], clear = L.clear;
    const open = (x: number, z: number): number => clear[Math.round((z + MAP_HALF) / CELL) * L.N + Math.round((x + MAP_HALF) / CELL)];
    // the banks along the roads first, the hills behind them after that
    const spots: [number, number][] = [];
    for (const p of map.paths) for (let i = 3, n = p.pts.length / 2; i < n - 3; i++) for (const side of [-1, 1]) {
      const tx = p.pts[i * 2 + 2] - p.pts[i * 2 - 2], tz = p.pts[i * 2 + 3] - p.pts[i * 2 - 1], d = (4.9 + dice() * 5) * side / (Math.hypot(tx, tz) || 1); spots.push([p.pts[i * 2] + tz * d, p.pts[i * 2 + 1] - tx * d]);
    }
    // the walls of the gorge, from its rim downwards
    for (let x = -MAP_HALF + 8; x < MAP_HALF - 8; x += 1.1) for (const side of [-1, 1]) spots.push([x + dice(), map.chasmZ(x) + side * (L.chasmHalfWidth(x) - 1.3 + dice() * 4.4)]);
    for (let z = 8 - MAP_HALF; z < MAP_HALF - 8; z += 2.7) for (let x = 8 - MAP_HALF; x < MAP_HALF - 8; x += 2.7) spots.push([x + dice() * 2, z + dice() * 2]);
    let i = 0;
    for (const [x, z] of spots) {
      if (++i % 300 === 0) yield;
      if (Math.max(Math.abs(x), Math.abs(z)) > MAP_HALF - 7 || L.slopeAt(x, z) < 0.6) continue;
      if (nearPortal(x, z, 9) || fortressDist(x, z) < FORTRESS.r + 3 || overEdge(map, x, z) < 4) continue;
      if (open(x, z) < 0.4 || rock.some((q) => (q.x - x) ** 2 + (q.z - z) ** 2 < (1.05 * (q.s + 0.4)) ** 2)) continue;
      let p: Inst | null = null; const deep = L.chasmDepth(x, z) > 0.3, most = (deep ? 1.1 : 0.85) + dice(), turn = (dice() - 0.5) * 0.3, slant = (dice() - 0.5) * 0.12;
      for (const s of [most, most * 0.72, most * 0.5, ...(deep || L.slopeAt(x, z) > 1.2 ? [most * 0.36] : [])]) {
        const e = (deep ? 0.8 : 1.7) * s, h = L.hAt(x, z), gx = (L.hAt(x + e, z) - L.hAt(x - e, z)) / (2 * e), gz = (L.hAt(x, z + e) - L.hAt(x, z - e)) / (2 * e), g = Math.hypot(gx, gz); if (g < 0.55) continue;
        const ry = Math.atan2(-gx, -gz) + turn, c = Math.cos(ry), d = Math.sin(ry), lean = Math.hypot(1, g), tall = Math.min(deep ? 3 : 1.4, Math.max(1, g)), run = 2.05 * s * tall * Math.hypot(1, tall) / (tall * lean); // steep: drawn out upwards, so that its steps stay level
        // no corner of it on a road or a building place, and the ground under it as even as the piece is: none sticks out into the air
        let ok = true, sink = 0; for (const [u, v] of [[-2.3 * s, 0], [2.3 * s, 0], [0, run], [0, -run], [-1.4 * s, run * 0.7], [1.4 * s, run * 0.7]]) { const X = x + u * c + v * d, Z = z + v * c - u * d, off = (L.hAt(X, Z) - (h - v * g)) * 1.41 / lean; if (L.roadDistAt(X, Z) < 3.9 || open(X, Z) < 0.3 || off < (v < 0 ? -3 : -1.4) * s || off > (deep ? 1.5 : 1) * s) { ok = false; break; } if (v >= 0) sink = Math.max(sink, (-off - 0.45 * s) * lean / 1.41); } // on a round hill it lies deeper, so that its ends are covered
        // one that would hide a road goes deeper into the hill, so that it looks out by half; if that is still too much, a smaller one may do
        if (ok && L.roadDistAt(x, z) < 34 && hidesRoad(map, L, { x: x - d * s, y: h - sink, z: z - c * s }, 1.7 * s, 1.6 * s, false)) {
          const deeper = Math.max(sink, 0.6 * s * lean / 1.41); if (hidesRoad(map, L, { x: x - d * s * 0.5, y: h, z: z - c * s * 0.5 }, 0.45 * s, 0.6 * s, false)) ok = false; else sink = deeper;
        }
        if (ok) { p = { x, y: h - sink, z, ry, s, sy: tall * (0.9 + dice() * 0.2), lies: true, tilt: Math.atan(g) - Math.atan(tall) + slant }; break; }
      }
      if (!p) continue;
      const { s } = p; if (rock.some((q) => (q.x - x) ** 2 + (q.z - z) ** 2 < ((deep ? 0.85 : 1.05) * (q.s + s)) ** 2)) continue;
      rock.push(p);
    }
    // what fell from the banks lies at their foot, along the roads
    for (const p of map.paths) for (let i = 3, n = p.pts.length / 2; i < n - 3; i++) for (const side of [-1, 1]) {
      const tx = p.pts[i * 2 + 2] - p.pts[i * 2 - 2], tz = p.pts[i * 2 + 3] - p.pts[i * 2 - 1], l = side / (Math.hypot(tx, tz) || 1), d = 4.3 + dice() * 1.5, s = 0.2 + dice() ** 2 * 0.24, x = p.pts[i * 2] + tz * d * l, z = p.pts[i * 2 + 1] - tx * d * l;
      if (dice() < 0.35 || p.lvl[i] || Math.max(Math.abs(x), Math.abs(z)) > MAP_HALF - 7 || L.roadDistAt(x, z) < 3.4 + 2 * s || L.slopeAt(x + tz * l * 2.2, z - tx * l * 2.2) < 0.7 || L.hAt(x + tz * l * 2.5, z - tx * l * 2.5) < L.hAt(x, z) + 1 || L.chasmDepth(x, z) > 0.05 || nearPortal(x, z, 9) || open(x, z) < 0.7 || overEdge(map, x, z) < 4) continue;
      fallen.push({ x, y: L.hAt(x, z), z, ry: dice() * 6.28, s: s * 2, sy: 0.7 + dice() * 0.5, tilt: (dice() - 0.5) * 0.5 });
    }
    addFamily('outcrops', G.topFirst(G.outcropGeo(seed + 71)), matRock, rock);
  }
  const BOULDERS = ['boulder', 'slab', 'mossy_1', 'mossy_2', 'mossy_4', 'mossy_5', 'rock07', 'stone'];
  const boulderList = yield* pickN(S.snow > 0 ? 70 : 200, 8000, (x, z) => (okGround(x, z, 4.5, 1.4) && rnd() < 0.5 + L.slopeAt(x, z) ? at(x, z, 0.5 + rnd() * 1.1, { sy: 0.7 + rnd() * 0.5 }) : null), 1.2);
  // none under a high road, through whose paving they would look, and none stuck to a rock face like a snail
  const lies = (steepest: number, reach: number) => (p: Inst): boolean => L.slopeAt(p.x, p.z) < steepest && overEdge(map, p.x, p.z) > reach * p.s;
  const loose = boulderList.filter(lies(0.72, 1.6));
  for (const [j, id] of BOULDERS.entries()) {
    yield;
    const sub = loose.filter((_, i) => i % BOULDERS.length === j);
    scanned(`boulders-${id}`, sub, 20 + j, false, (sh) => shape(sh, id, 1.25, 1.25 * (id === 'mossy_4' ? 0.7 : 1)));
  }
  // hundreds of them, a metre or so each: a third of the scan's corners is plenty
  if (fallen.length) scanned('fallen-stones', fallen, 26, false, (sh) => { const g = shape(sh, 'rock07', 1.25, 1.25); return g && (clustered(g, 0.5) ?? g); });
  const browned = (g: THREE.BufferGeometry) => { // the hill's own rock: a little warmer than loose boulders, its hollows not black
    const c = g.getAttribute('color'); if (c) for (let i = 0; i < c.count; i++) c.setXYZ(i, Math.sqrt(c.getX(i)) * 0.93, Math.sqrt(c.getY(i)) * 0.89, Math.sqrt(c.getZ(i)) * 0.82);
    return g;
  };
  scanned('crag-scree', scree, 60, false, (sh) => { const g = shape(sh, 'rock07', 1.25, 1.1); return g && browned(g); });
  // a ledge: slabs side by side along x, their backs in the hill, the front (+z) hanging out a little
  scanned('crag-ledges', ledges, 61, true, (sh) => {
    const r = mulberry32(seed * 7 + 61), parts: THREE.BufferGeometry[] = [];
    for (const [id, x, s, sy] of [['slab', 0.2, 3.5, 2.6], ['boulder', -2.8, 2.9, 2.2], ['mossy_1', 2.9, 2.8, 2], ['stone', 5, 2, 1.5], ['boulder', -5, 1.9, 1.4]] as [string, number, number, number][]) {
      const g = shape(sh, id, s, sy, x, 0.2 - Math.abs(x) * 0.3, r() * 6.28, 0.3); if (g) parts.push(browned(g));
    }
    const m = parts.length ? mergeGeometries(parts, false) : null;
    for (const g of parts) g.dispose();
    return m;
  });
  const clusterList = yield* pickN(90, 6000, (x, z) => (okGround(x, z, 6, 1.4) && L.slopeAt(x, z) > 0.25 ? at(x, z, 0.8 + rnd() * 0.8) : null), 2.5);
  const heaps = clusterList.filter(lies(0.95, 3));
  for (let j = 0; j < 3; j++) {
    yield;
    scanned(`rock-clusters-${j}`, heaps.filter((_, i) => i % 3 === j), 21 + j * 7, true, (sh) => {
      const r = mulberry32(seed * 7 + j);
      const ids = ['mossy_1', 'mossy_2', 'mossy_3', 'mossy_5', 'mossy_6', 'rock09', 'stone', 'rock07', 'boulder'];
      const parts: THREE.BufferGeometry[] = [];
      const n = 4 + Math.floor(r() * 3);
      for (let k = 0; k < n; k++) {
        const id = ids[Math.floor(r() * ids.length)];
        const sc = k === 0 ? 1.3 : 0.45 + r() * 0.5;
        const a = r() * Math.PI * 2, d = k === 0 ? 0 : 1.1 + r() * 1.3;
        const g = shape(sh, id, sc, sc * (0.7 + r() * 0.5), Math.cos(a) * d, Math.sin(a) * d, r() * 6.28);
        if (g) parts.push(g);
      }
      const merged = parts.length ? mergeGeometries(parts, false) : null;
      parts.forEach((g) => g.dispose());
      return merged;
    });
  }
  // jagged spikes lining the gorge rim and walls
  const spikes: Inst[] = [];
  for (let x = -94; x <= 94; x += 2.2) {
    for (const sd of [-1, 1]) {
      if (rnd() < 0.25) continue;
      const cz = map.chasmZ(x), hw = L.chasmHalfWidth(x);
      if (hw < 0 || map.chasm.water !== null) continue;
      const d = hw + (rnd() - 0.2) * 2.5;
      const sx = x + (rnd() - 0.5) * 1.5, sz = cz + sd * d;
      if (L.roadDistAt(sx, sz) < 6) continue;
      const y = Math.min(L.hAt(sx, sz), L.hAt(sx, sz - 1.5), L.hAt(sx, sz + 1.5)); // the lowest ground under it, so that none hangs in the air
      spikes.push({ x: sx, y: y - 0.2, z: sz, ry: rnd() * 6, s: 0.45 + rnd() * 0.7, tilt: sd * (0.05 + rnd() * 0.2) });
      // deeper shards on the walls

    }
  }
  yield;
  addFamily('gorge-spikes', G.spikeGeo(S, seed + 22, 'rock'), matStone, spikes);

  // ---------- grass tufts (lots, tiny, swaying). They have no colour of their own: each takes that of the painting where it stands
  const dab = (v: number[]): THREE.DataTexture => { const t = new THREE.DataTexture(new Uint8Array(v), 1, 1); t.needsUpdate = true; return t; };
  const mean = new THREE.Color(S.tuftA).lerp(new THREE.Color(S.tuftB), 0.3), blank = [dab([mean.r, mean.g, mean.b].map((v) => Math.sqrt(v * 0.7) * 255).concat(0)), dab([128, 128, 0, 0])];
  const lookAt: N = texture(blank[0]), formAt: N = texture(blank[1]), square: N = uniform(new THREE.Vector3(0, 0, MAP_HALF));
  {
    // the near ground of the paintings: stones that lie together, with long dry grass round them, most of it along the roads.
    // Dice of their own, so that everything else stays where it was; Low goes without
    const dice = mulberry32(seed + 977), stones: Inst[] = [], dry: Inst[] = [];
    const spots: [number, number][] = [];
    if (shadows && S.hour) {
      for (const p of map.paths) for (let i = 2, n = p.pts.length / 2; i < n - 2; i++) for (const side of [-1, 1]) {
        if (dice() > 0.62) continue;
        const tx = p.pts[i * 2 + 2] - p.pts[i * 2 - 2], tz = p.pts[i * 2 + 3] - p.pts[i * 2 - 1], d = (3.9 + dice() ** 1.8 * 6) * side / (Math.hypot(tx, tz) || 1);
        spots.push([p.pts[i * 2] + tz * d, p.pts[i * 2 + 1] - tx * d]);
      }
      for (let i = 0; i < 1500; i++) spots.push([(dice() * 2 - 1) * (MAP_HALF - 4), (dice() * 2 - 1) * (MAP_HALF - 4)]);
    }
    for (let i = 0; i < spots.length; i++) {
      if (i % 300 === 299) yield;
      const [x, z] = spots[i];
      if (L.roadDistAt(x, z) < 3.8 || !okGround(x, z, 3.8, 0.95) || !free(x, z, 0.5) || stones.some((q) => (q.x - x) ** 2 + (q.z - z) ** 2 < 5)) continue;
      const gx = (L.hAt(x + 0.8, z) - L.hAt(x - 0.8, z)) / 1.6, gz = (L.hAt(x, z + 0.8) - L.hAt(x, z - 0.8)) / 1.6, steep = Math.hypot(gx, gz); // at the foot of a bank they lie along it
      stones.push({ x, y: L.hAt(x, z), z, lies: true, tilt: Math.atan(steep), ry: steep > 0.12 ? Math.atan2(-gx, -gz) : dice() * 6.28, s: 0.55 + dice() ** 2 * 0.75 });
      for (let k = 0, n = Math.round(dice() * 4.4); k < n; k++) {
        const a = dice() * 6.28, r = 0.7 + dice() * 1.5, tx = x + Math.cos(a) * r, tz = z + Math.sin(a) * r; if (L.roadDistAt(tx, tz) < 3.7 || L.slopeAt(tx, tz) > 1) continue;
        dry.push({ x: tx, y: L.hAt(tx, tz) - 0.03, z: tz, ry: dice() * 6.28, s: 0.7 + dice() * 0.6 });
      }
    }
    addFamily('cobbles', G.cobblesGeo(S, seed + 41), matStone, stones, false);
    yield;
    const want = S.snow > 0 ? 0 : Math.round(26000 * S.tuftDensity);
    const list: Inst[] = [];
    for (let i = 0; i < want * 6 && list.length < want; i++) {
      if (i % 2000 === 1999) yield;
      const x = (rnd() * 2 - 1) * (MAP_HALF - 3), z = (rnd() * 2 - 1) * (MAP_HALF - 3);
      if (L.roadDistAt(x, z) < 3.4 || fortressDist(x, z) < FORTRESS.r || nearChasm(x, z, 0.5) || L.slopeAt(x, z) > 0.5) continue;
      // none on bare ground, most along its edge and in lush hollows, a loose cover elsewhere
      const bare = Math.max(cover.at(x, z, WORN), cover.at(x, z, STONES), cover.at(x, z, LITTER) * 0.75), seam = Math.min(1, bare * 4) * (1 - ss01(0.4, 0.62, bare));
      if (bare > 0.6 || rnd() > 0.16 + 0.75 * seam + 0.3 * cover.at(x, z, LUSH) + 0.2 * ss01(0.45, 0.7, density(x, z, 0.09, 41))) continue;
      list.push({ x, y: L.hAt(x, z) - 0.03, z, ry: rnd() * 6.28, s: 0.55 + rnd() * 0.75 + seam * 0.15 });
    }
    const m = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide });
    const sw: N = attribute('aSway', 'float'), p: N = positionLocal, on: N = p.xz.sub(square.xy).div(square.z.mul(2)).add(0.5);
    const under: N = varying(lookAt.sample(on).level(1.5).rgb), lie: N = (varying(formAt.sample(on).level(1).xy) as N).mul(2).sub(1);
    m.colorNode = mix(under.mul(under), vec3(mean.r, mean.g, mean.b).mul(0.55), 0.3).mul(vertexColor()).mul((varying(gustAt(p.xz).mul(sw).mul(breeze)) as N).mul(0.35).add(1)); // some green of its own, for those that lean out over earth and stone; bent blades catch the light, so a gust can be seen passing
    m.normalNode = cameraViewMatrix.mul(vec4(vec3(lie.x, float(1).sub(dot(lie, lie)).max(0.01).sqrt(), lie.y).normalize(), 0)).xyz.normalize(); // lit like the ground
    m.positionNode = p.add(blown(p, sw, 0.34, sw.mul(0.5)));
    mats.push(m);
    yield;
    const mesh = addFamily('grass', G.tuftGeo(seed + 40), m, list, false);
    if (mesh) mesh.receiveShadow = true;
    addFamily('tufts', G.dryGeo(seed + 42, S.snow > 0), m, dry, false);
  }

  // ---------- flames (sprites) over braziers, warm light pools on the ground
  const fireSpots: THREE.Vector3[] = braziers.map((b) => new THREE.Vector3(b.x, b.y + 1.45 * b.s, b.z));
  {
    const all = [...fireSpots, ...lanterns];
    const posAttr = new THREE.InstancedBufferAttribute(new Float32Array(all.length * 4), 4);
    all.forEach((v, i) => posAttr.setXYZW(i, v.x, v.y, v.z, i < fireSpots.length ? 1 : 0.35));
    if (fireSpots.length) {
      const m = brazierFlameMaterial(S, posAttr);
      const spr = new THREE.Sprite(m);
      (spr as any).count = fireSpots.length;
      spr.geometry = spr.geometry.toNonIndexed(); // private non-indexed quad (shared indexed sprite geo caused GL errors)
      geos.push(spr.geometry);
      spr.frustumCulled = false;
      spr.name = 'brazier-flames';
      spr.renderOrder = 7;
      objects.push(spr);
      mats.push(m);
    }
    // light pools, laid over the ground: a flat disc is cut off in a hard line wherever the land rises or falls
    const pm = lightPoolMaterial(S), pools = new THREE.Mesh(poolGeo(L, all.map((v, i) => i < fireSpots.length ? { x: v.x, y: L.hAt(v.x, v.z), z: v.z, size: 10 } : { x: v.x, y: v.y - 2.1, z: v.z, size: 6 })), pm);
    geos.push(pools.geometry);
    pools.name = 'light-pools';
    pools.renderOrder = 4;
    objects.push(pools);
    mats.push(pm);
  }

  // ---------- real point lights: farthest-point sample the fire spots + lanterns, max 8
  const lights: Lamp[] = [];
  {
    const cand = [...fireSpots.map((p) => ({ p, w: 1 })), ...lanterns.map((p) => ({ p, w: 0.7 }))];
    const chosen: typeof cand = [];
    if (cand.length) {
      // start closest to the board centre
      cand.sort((a, b) => a.p.lengthSq() - b.p.lengthSq());
      chosen.push(cand[0]);
      while (chosen.length < Math.min(MAX_LIGHTS, cand.length)) {
        let best = -1, bd = -1;
        for (let i = 0; i < cand.length; i++) {
          if (chosen.includes(cand[i])) continue;
          let d = 1e9;
          for (const c of chosen) d = Math.min(d, c.p.distanceToSquared(cand[i].p));
          if (d > bd) { bd = d; best = i; }
        }
        chosen.push(cand[best]);
      }
    }
    for (const c of chosen) {
      const l = new Lamp(glowOf(S), 14 * c.w, 12, 1.6);
      l.position.copy(c.p).add(new THREE.Vector3(0, 0.5, 0));
      l.castShadow = false;
      lights.push(l); // a description: the scene's lamp slots (sky.ts) take its place, colour and flicker
    }
  }

  if (ISLAND) {
    const gate = Math.atan2(FORTRESS.z - ISLAND.z, FORTRESS.x - ISLAND.x);
    const g = G.ringWallGeo(S, seed + 90, ISLAND.x, ISLAND.z, ISLAND.R, L.hAt, gate);
    const mWall = propMaterial(S, { grain: 1, coverage: 0.8 });
    const wall = new THREE.Mesh(g, mWall);
    wall.name = 'island-wall';
    wall.castShadow = shadows;
    wall.receiveShadow = true;
    objects.push(wall);
    geos.push(g);
    mats.push(mWall);
  }

  const drawCalls = objects.filter((o) => !(o instanceof Lamp)).length;
  const base = lights.map((l) => l.intensity);
  const veils: { mesh: Scattered; list: Inst[]; size: [number, number, boolean]; now: Float32Array; roads: Float32Array }[] = [];
  for (const { mesh, list } of registry) { const size = TALL[mesh.name]; if (!size) continue;
    const now = new Float32Array(list.length * VEILS);
    for (const [i, p] of list.entries()) { if (i % 40 === 39) yield; now.set(veilOf(map, L, p, size[0] * p.s * (p.sy ?? 1), size[1] * p.s, 0, VEILS, size[2]), i * VEILS); }
    veils.push({ mesh, list, size, now, roads: now.slice() });
  }
  // what is seen from afar, where merging corners on a grid would not do
  const afar: Record<string, () => THREE.BufferGeometry> = {
    grass: () => G.tuftGeo(seed + 40, true), outcrops: () => G.topFirst(G.outcropGeo(seed + 71, true)),
    ...(shadows && S.hour && { pines: () => G.topFirst(G.pineGeo(S, seed + 10, false, true, true)), ...(S.id !== 'inferno' && { firs: () => G.topFirst(G.pineGeo(S, seed + 19, false, true, true)) }) }),
  };
  for (const { mesh } of registry) { cull.add(mesh, { veils: veils.find((v) => v.mesh === mesh)?.now, high: TALL[mesh.name]?.[0], thin: /^(grass|tufts|cobbles)$/.test(mesh.name), sparse: /^(tufts|cobbles)$/.test(mesh.name), far: afar[mesh.name]?.(), cells: /^(watchtower|cottages)/.test(mesh.name) ? 34 : mesh.name === 'fallen-stones' ? 2 : undefined }); yield; }
  // the far materials' shaders are written while loading, not in the frame that first zooms out (warm.ts): one unseen piece of each
  { const seen = new Set<THREE.Material>(); for (const { mesh } of registry) { const f = farOf(mesh.material as THREE.Material); if (!f || seen.has(f) || !(mesh instanceof ScatterMesh)) continue; seen.add(f); const m = new ScatterMesh(shapeOf(mesh), f, 1); m.name = 'far-material'; m.visible = false; m.receiveShadow = true; objects.push(m); } }
  const whole = new Map<Scattered, Float32Array>();
  return {
    objects, lights, drawCalls,
    growOn(g, half, x = 0, z = 0) { lookAt.value = g.look; formAt.value = g.form; square.value.set(x, z, half); },
    clearArea(x, z, r, eye) {
      const y = L.hAt(x, z); let low = y; for (let a = 0; a < 12; a++) low = Math.min(low, L.hAt(x + Math.cos(a * 0.5236) * (r - 1), z + Math.sin(a * 0.5236) * (r - 1))); // on a slope its lower edge can be hidden when its middle is not
      for (const { mesh, list } of registry) {
        let changed = false;
        const M = cull.matrices(mesh)!, hides = eye && !/^(grass|tufts)/.test(mesh.name) ? shapeOf(mesh).getAttribute('position') : null;
        const gone = (i: number) => { if (!whole.has(mesh)) whole.set(mesh, M.slice()); M.fill(0, i * 16, i * 16 + 16); changed = true; };
        list.forEach((p, i) => {
          if (mesh.name === 'outcrops' && p.y + 1.5 * p.s < y) return; // rock in the bank below a tower stays: it carries the tower
          if (hides && M[i * 16 + 15] && (p.x - x) ** 2 + (p.z - z) ** 2 < 900 && (shades(hides, M, i * 16, eye!, x, y, z, r) || (low < y - 0.2 && shades(hides, M, i * 16, eye!, x, low, z, r)))) { gone(i); return; }
          const w = p.wide ?? 0, c = Math.cos(p.ry), d = -Math.sin(p.ry), t = w ? Math.max(-w, Math.min(w, (x - p.x) * c + (z - p.z) * d)) : 0, R = r + (p.pad ?? 0);
          if ((p.x + c * t - x) ** 2 + (p.z + d * t - z) ** 2 < R * R) gone(i);
        });
        if (changed) cull.touch();
      }
      // what stands here now is not to be hidden either: the trees round about learn to draw back for it
      for (const { list, size: [H, W], now } of veils) list.forEach((p, i) => {
        const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz); if (d > BEHIND || d < 0.5) return;
        const to = Math.atan2(dz, dx), wide = Math.atan2(W * p.s * 0.7 + 1.6, d) + Math.PI / VEILS, need = Math.atan2(p.y + H * p.s * 0.8 - y - 1, Math.max(1, d - 1));
        for (let a = 0; a < VEILS; a++) { const off = Math.abs(((a * Math.PI * 2 / VEILS - to) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI); if (off < wide) now[i * VEILS + a] = Math.max(now[i * VEILS + a], need); }
      });
      if (veils.length) cull.touch();
    },
    regrow() { for (const [m, a] of whole) cull.matrices(m)!.set(a); whole.clear(); for (const v of veils) v.now.set(v.roads); cull.touch(); },
    see(camera) { cull.update(camera); },
    update(_dt, t) {
      lights.forEach((l, i) => {
        l.intensity = base[i] * (0.82 + 0.12 * Math.sin(t * 9.3 + i * 1.7) + 0.06 * Math.sin(t * 23.1 + i * 3.1));
      });
    },
    dispose() {
      disposed = true;
      cull.dispose();
      for (const { mesh } of registry) if (mesh instanceof ScatterMesh) mesh.free();
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
      for (const l of lights) l.dispose();
    },
  };
}

/** From the play camera's height, turned any way: does a tree stand between the eye and anyone on a road, the upper storey too? */
export function hidesRoad(map: MapData, L: Layout, p: { x: number; y: number; z: number }, H: number, wide: number, fir: boolean): boolean {
  if (L.roadDistAt(p.x, p.z) > 34 && overEdge(map, p.x, p.z) > 34) return false;
  const DOWN = Math.tan(0.98);
  for (let a = 0; a < 24; a++) { const c = Math.cos(a * Math.PI / 12), d = Math.sin(a * Math.PI / 12); for (let k = 1; k <= 4; k++) {
    const half = fir ? wide * (1 - k / 4) : k < 2 ? 0.2 : wide * 0.75;
    for (let t = 0; t < 30; t += 0.7) { // down the line of sight that passes this height of the tree
      const x = p.x + c * t, z = p.z + d * t, y = p.y + H * k / 4 - t * DOWN, g = L.hAt(x, z), o = overAt(map, x, z);
      if (o === o && y > o - 0.3 && y < o + 2.4) return true;
      if (y < g - 1.7) break;
      if (y < g + 2.2 && L.roadDistAt(x, z) < 3 + half) return true;
    }
  } }
  return false;
}

/** the tall ones: how high and how wide they are at size 1, and whether they end in a point */
const TALL: Record<string, [high: number, wide: number, cone: boolean]> = { firs: [8.6, 2.5, true], pines: [8.6, 2.5, true], 'dead-pines': [8.6, 1.8, true], oaks: [8.4, 3.6, false], 'dead-trees': [5, 1.4, false], 'bleached-trees': [5.2, 1.4, false] };
/** how far behind a tree a road can be and still be hidden by it, metres: from a hill, looking down as little as they draw back for (cull.ts) */
const BEHIND = 56;
/**
 * How steeply one must look down past a tree so that it hides nobody on a road: for each of VEILS ways the look can go (0: along +x, then towards +z),
 * the angle in radians. The trees near the roads draw back while the camera looks less steeply past them than that (cull.ts).
 */
export function veilOf(map: MapData, L: Layout, p: { x: number; y: number; z: number }, H: number, wide: number, from = 0, to = VEILS, cone = true): Float32Array {
  const out = new Float32Array(VEILS), high = p.y + H + 25; /* over the bottom of the gorge */ if (L.roadDistAt(p.x, p.z) > BEHIND && !map.over) return out;
  for (let a = from; a < to; a++) { const c = Math.cos(a * Math.PI * 2 / VEILS), d = Math.sin(a * Math.PI * 2 / VEILS); let most = 0;
    for (let t = 1; t < BEHIND;) {
      const x = p.x + c * t, z = p.z + d * t, o = map.over ? overAt(map, x, z) : NaN, far = L.roadDistAt(x, z) - 3;
      if (far < wide || o === o) { const g = far < wide ? L.hAt(x, z) : 0;
        for (let k = 1; k <= 4; k++) { const top = p.y + H * k / 4;
          if (far < (cone ? wide * (1.02 - k / 4) : wide * 0.75)) most = Math.max(most, (top - g) / t);
          if (o === o) most = Math.max(most, (top - o) / t); } }
      t += map.over ? 1.2 : Math.max(1.2, far - wide); // no road nearer than that
      if (most * t > high) break; // further off nothing can need a steeper look
    }
    out[a] = Math.atan(most); }
  return out;
}

/** does a shape, seen from `eye`, cover any of the circle r round x, z (its ground at y)? Each corner is thrown onto that ground along the line of sight */
function shades(P: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, M: Float32Array, o: number, eye: THREE.Vector3, x: number, y: number, z: number, r: number): boolean {
  for (let k = 0; k < P.count; k++) {
    const a = P.getX(k), b = P.getY(k), c = P.getZ(k), vy = M[o + 1] * a + M[o + 5] * b + M[o + 9] * c + M[o + 13];
    if (vy < y - 0.5 || vy > eye.y - 1) continue; // under the ground
    const f = (eye.y - y) / (eye.y - vy), vx = M[o] * a + M[o + 4] * b + M[o + 8] * c + M[o + 12], vz = M[o + 2] * a + M[o + 6] * b + M[o + 10] * c + M[o + 14];
    if ((eye.x + (vx - eye.x) * f - x) ** 2 + (eye.z + (vz - eye.z) * f - z) ** 2 < r * r) return true;
  }
  return false;
}

/** one patch of ground per fire, its corners on the land or on the deck of a bridge; a step up or down gets no light */
export function poolGeo(L: Layout, fires: { x: number; y: number; z: number; size: number }[]): THREE.BufferGeometry {
  const M = 12, V = (M + 1) ** 2, n = Math.max(1, fires.length), pos = new Float32Array(n * V * 3), at = new Float32Array(n * V * 2), lit = new Float32Array(n * V * 2), index: number[] = [];
  const ground = (x: number, z: number) => {
    for (const b of L.bridges) { const rx = x - b.x, rz = z - b.z, t = rx * b.dx + rz * b.dz; if (t > b.t0 && t < b.t1 && Math.abs(rx * b.dz - rz * b.dx) <= b.halfWidth + 0.3) return Math.max(b.deckY(t), L.hAt(x, z)); }
    return L.hAt(x, z);
  };
  fires.forEach((f, i) => {
    for (let j = 0; j < V; j++) {
      const u = (j % (M + 1)) / M, v = Math.floor(j / (M + 1)) / M, x = f.x + (u - 0.5) * f.size, z = f.z + (v - 0.5) * f.size, y = ground(x, z), o = i * V + j, k = Math.min(1, Math.max(0, (3.2 - Math.abs(y - f.y)) / 2.4));
      pos.set([x, y + 0.1, z], o * 3); at.set([u, v], o * 2); lit.set([k * k * (3 - 2 * k), (i * 0.618) % 1], o * 2);
      if (u < 1 && v < 1) index.push(o, o + M + 1, o + 1, o + 1, o + M + 1, o + M + 2);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(at, 2)); g.setAttribute('lit', new THREE.BufferAttribute(lit, 2)); g.setIndex(index);
  return g;
}

function ss01(a: number, b: number, v: number) {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

void cos; void float;
