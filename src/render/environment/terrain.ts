// Terrain mesh (heightfield + distant mountain skirt) and its procedural TSL ground material.
import { applyGroundLayers, plainElements } from '../elements/ground';
import { health } from '../health';
import * as THREE from 'three/webgpu';
import {
  Fn, float, vec2, hash, vec3, positionWorld, normalLocal, attribute, mix, smoothstep, max, min, exp, abs, pow, sin,
  clamp, length, select, fwidth, cameraPosition, atan, cameraViewMatrix, vec4, dot, uniform, output, texture, If, fract, step, dFdx, dFdy, normalWorldGeometry, property,
} from 'three/tsl';
import { GRID, CELL, MAP_HALF, FORTRESS, CHASM_FLOOR, type MapData } from '../../sim/map';
import { fbm, smoothstep as sstep, clamp as cl } from '../../sim/rng';
import { runNow } from '../../perf/scheduler';
import type { Layout, Hub } from './layout';
import type { BiomeStyle } from './biomes';
import { nz, col, bumpNormal, envTime, ss, type N } from './tsl';
import type { BakedGround } from './terrainBake';
import { GRADES } from '../post/grade';
import { surf, hexTile, planar, planar1, triplanar, hblend, MEAN, type SetId, type Surf } from './surfaces';

export function buildTerrainGeometry(L: Layout): THREE.BufferGeometry {
  const N = L.N;
  const pos = new Float32Array(N * N * 3);
  const nor = new Float32Array(N * N * 3);
  const road = new Float32Array(N * N);
  const H = L.heights;
  for (let gz = 0; gz < N; gz++) for (let gx = 0; gx < N; gx++) {
    const k = gz * N + gx;
    pos[k * 3] = gx * CELL - MAP_HALF;
    pos[k * 3 + 1] = H[k];
    pos[k * 3 + 2] = gz * CELL - MAP_HALF;
    const hl = H[gz * N + Math.max(0, gx - 1)], hr = H[gz * N + Math.min(N - 1, gx + 1)];
    const hd = H[Math.max(0, gz - 1) * N + gx], hu = H[Math.min(N - 1, gz + 1) * N + gx];
    const nx = (hl - hr), nzv = (hd - hu), ny = 2 * CELL;
    const il = 1 / Math.hypot(nx, ny, nzv);
    nor[k * 3] = nx * il; nor[k * 3 + 1] = ny * il; nor[k * 3 + 2] = nzv * il;
  }
  const idx = new Uint32Array(GRID * GRID * 6);
  let o = 0;
  for (let gz = 0; gz < GRID; gz++) for (let gx = 0; gx < GRID; gx++) {
    const a = gz * N + gx, b = a + 1, c = a + N, d = c + 1;
    // split along the shorter height diagonal to avoid sawtooth ridges
    if (Math.abs(H[a] - H[d]) < Math.abs(H[b] - H[c])) {
      idx[o++] = a; idx[o++] = c; idx[o++] = d; idx[o++] = a; idx[o++] = d; idx[o++] = b;
    } else {
      idx[o++] = a; idx[o++] = c; idx[o++] = b; idx[o++] = b; idx[o++] = c; idx[o++] = d;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  // misc attribute: road mask, road distance, cavity, wetness
  const misc = new Float32Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    misc[i * 4] = 0;
    misc[i * 4 + 1] = L.roadDist[i];
    misc[i * 4 + 2] = L.cavity[i];
    misc[i * 4 + 3] = L.wet[i];
  }
  g.setAttribute('aMisc', new THREE.BufferAttribute(misc, 4));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  void road;
  return g;
}

/**
 * The ground as the sun's shadow map draws it: a quarter of the triangles. Each corner is as low as the lowest ground around
 * it, so this shape lies on or under the real one everywhere and the ground never shades itself in blotches.
 */
export function shadowGround(L: Layout, g: THREE.BufferGeometry, every = 2): THREE.BufferGeometry {
  const n = GRID / every + 1, N = L.N, H = L.heights, f = new THREE.BufferGeometry(), idx = new Uint32Array((n - 1) ** 2 * 6);
  // the same attributes as the full ground, so the same shader
  for (const [name, a] of Object.entries(g.attributes) as [string, THREE.BufferAttribute][]) {
    const S = a.itemSize, out = new Float32Array(n * n * S);
    for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) for (let c = 0; c < S; c++) out[(z * n + x) * S + c] = a.array[(z * every * N + x * every) * S + c];
    if (name === 'position') for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
      let low = Infinity;
      for (let dz = 1 - every; dz < every; dz++) for (let dx = 1 - every; dx < every; dx++) low = Math.min(low, H[cl(z * every + dz, 0, GRID) * N + cl(x * every + dx, 0, GRID)]);
      out[(z * n + x) * 3 + 1] = low;
    }
    f.setAttribute(name, new THREE.BufferAttribute(out, S));
  }
  let o = 0;
  for (let z = 0; z < n - 1; z++) for (let x = 0; x < n - 1; x++) { const a = z * n + x, b = a + 1, c = a + n, d = c + 1; idx[o++] = a; idx[o++] = c; idx[o++] = b; idx[o++] = b; idx[o++] = c; idx[o++] = d; }
  f.setIndex(new THREE.BufferAttribute(idx, 1));
  return f;
}

export function fillRoadMask(g: THREE.BufferGeometry, map: MapData) {
  const misc = g.getAttribute('aMisc') as THREE.BufferAttribute;
  const arr = misc.array as Float32Array;
  for (let i = 0; i < map.roadMask.length; i++) arr[i * 4] = map.roadMask[i];
  misc.needsUpdate = true;
}

/** Distant mountains beyond the board so the world never ends at the board edge. */
export function buildSkirtGeometry(L: Layout, map: MapData, style: BiomeStyle): THREE.BufferGeometry { return runNow(skirtJob(L, map, style)); }

export function* skirtJob(L: Layout, map: MapData, style: BiomeStyle): Generator<void, THREE.BufferGeometry> {
  const EXT = 460, STEP = 5;
  const n = Math.round((EXT * 2) / STEP) + 1;
  const pos: number[] = [], nor: number[] = [], misc: number[] = [];
  const seed = map.seed;
  // spawn ends of every path: the mountains open into low passes there so the horde isn't hidden
  // behind a wall of fogged rock when the camera looks out towards a portal
  const spawns = map.paths.map((p) => {
    const sx = p.pts[0], sz = p.pts[1];
    const l = Math.hypot(sx, sz) || 1;
    return { x: sx, z: sz, dx: sx / l, dz: sz / l };
  });
  const passAt = (x: number, z: number) => {
    let k = 0;
    for (const sp of spawns) {
      const rx = x - sp.x, rz = z - sp.z;
      const along = rx * sp.dx + rz * sp.dz;
      const lat = Math.abs(rx * sp.dz - rz * sp.dx);
      const w = 38 + Math.max(0, along) * 0.35;
      const v = Math.exp(-((lat / w) ** 2)) * sstep(-40, 10, along) * (1 - sstep(170, 300, along));
      k = Math.max(k, v);
    }
    return k;
  };
  const hfun = (x: number, z: number) => {
    const cx = cl(x, -MAP_HALF, MAP_HALF), cz = cl(z, -MAP_HALF, MAP_HALF);
    const base = L.hAt(cx, cz);
    const out = Math.max(Math.abs(x), Math.abs(z)) - MAP_HALF;
    const pass = passAt(x, z);
    // in a pass the ground keeps the board level much further out before the slopes begin
    const t = sstep(-6 + pass * 50, 70 + pass * 110, out);
    const ridge = 1 - Math.abs(fbm(x * 0.008 + 3, z * 0.008, seed + 21, 5) * 2 - 1);
    const big = fbm(x * 0.004, z * 0.004, seed + 33, 4);
    const far = sstep(200, 430, Math.hypot(x, z));
    const ridge2 = 1 - Math.abs(fbm(x * 0.022 + 7, z * 0.022, seed + 23, 4) * 2 - 1);
    let m = 26 + ridge * ridge * 95 * (0.4 + big) + ridge2 * ridge2 * ridge2 * 26 + fbm(x * 0.05, z * 0.05, seed + 5, 4) * 12;
    m *= 1 - far * 0.6;
    // inferno: lower jagged ash ranges; frost: tall
    if (style.id === 'inferno') m *= 0.75;
    if (style.id === 'frost') m *= 1.12;
    m *= 1 - pass * 0.8;
    const h = base + (m - base) * t;
    // dip slightly under the board edge so the board mesh always wins the overlap
    return out < 0 ? base - 0.6 : h;
  };
  const H: number[] = [];
  for (let j = 0; j < n; j++) { if (j % 8 === 7) yield; for (let i = 0; i < n; i++) H.push(hfun(-EXT + i * STEP, -EXT + j * STEP)); }
  for (let j = 0; j < n; j++) { if (j % 24 === 23) yield; for (let i = 0; i < n; i++) {
    const x = -EXT + i * STEP, z = -EXT + j * STEP;
    const h = H[j * n + i];
    pos.push(x, h, z);
    const hl = H[j * n + Math.max(0, i - 1)], hr = H[j * n + Math.min(n - 1, i + 1)];
    const hd = H[Math.max(0, j - 1) * n + i], hu = H[Math.min(n - 1, j + 1) * n + i];
    const v = new THREE.Vector3(hl - hr, 2 * STEP, hd - hu).normalize();
    nor.push(v.x, v.y, v.z);
    misc.push(0, 60, 0, 0);
  } }
  yield;
  const idx: number[] = [];
  const inner = MAP_HALF - 8;
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const x0 = -EXT + i * STEP, z0 = -EXT + j * STEP;
    // skip quads fully inside the board
    if (x0 > -inner && x0 + STEP < inner && z0 > -inner && z0 + STEP < inner) continue;
    const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
    idx.push(a, c, d, a, d, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aMisc', new THREE.Float32BufferAttribute(misc, 4));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

/** the scans each biome's ground is made of */
interface GroundSet { ground: [SetId, number]; dirt: [SetId, number]; road: [SetId, number]; rock: [SetId, number]; snow: [SetId, number]; stones?: [SetId, number]; litter?: [SetId, number] }
export const SETS: Record<string, GroundSet> = {
  barrows: { ground: ['Grass004', 2.4], stones: ['Gravel040s', 3.6], litter: ['Ground037', 2.6], dirt: ['Ground067', 2.6], road: ['Rock023', 2.6], rock: ['Rock023', 6], snow: ['Snow006', 3.2] },
  frost: { ground: ['Gravel040', 2.4], dirt: ['Gravel040', 2.4], road: ['PavingStones070', 2.1], rock: ['Rock023', 6], snow: ['Snow006', 3.2] },
  inferno: { ground: ['Gravel040', 2.6], dirt: ['Ground103', 2.6], road: ['PavingStones115B', 2.6], rock: ['Rock023', 5], snow: ['Snow006', 3.2] },
};
/** start fetching a biome's ground pictures before its material is built */
export function requestGround(biome: string): void { const { snow, ...rest } = SETS[biome] ?? SETS.barrows; for (const [id, size] of Object.values(rest)) surf(id, size); if (biome !== 'inferno') surf(...snow); }

/** The ground for browsers that refuse the full one (render/health.ts): vertex data, one picture of noise and the element tint. */
function plainTerrainMaterial(S: BiomeStyle): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial();
  m.name = 'terrain-plain';
  const P: N = positionWorld, nrm: N = normalLocal.normalize(), misc: N = attribute('aMisc', 'vec4'), n: N = nz(P.xz, 23, 0.4);
  const slope: N = float(1).sub(nrm.y), rockAmt: N = ss(0.3, 0.5, slope.add(n.x.sub(0.5).mul(0.3)));
  let c: N = mix(col(S.grassA), col(S.grassB), ss(0.3, 0.7, n.x)).mul(0.8);
  c = mix(c, mix(col(S.dirt), col(S.dirtDark), n.w), ss(0.55, 0.8, n.w).mul(0.5));
  c = mix(c, col(S.snowColor).mul(0.9), ss(0.55, 0.9, nrm.y).mul(S.snow));
  c = mix(c, mix(col(S.roadDark), S.snow > 0 ? col(0x444b56) : col(S.cobble), n.y.mul(0.5).add(0.25)), ss(3.4, 2.9, misc.y).max(misc.x));
  c = mix(c, mix(col(S.rockDark), col(S.rock), n.x), rockAmt);
  c = c.mul(clamp(float(1).sub(misc.z.mul(0.16)), 0.42, 1.12)).mul(mix(float(1), float(0.45), ss(-3, CHASM_FLOOR + 4, P.y)));
  const E = plainElements(c, nrm.y);
  m.colorNode = E.color; m.roughnessNode = float(0.9); m.metalnessNode = float(0);
  m.emissiveNode = E.emissive.add(col(S.wallGlow).mul(ss(-3, CHASM_FLOOR + 1, P.y).pow(2.2)).mul(S.abyssIntensity * 0.45));
  return m;
}

const LUMA = vec3(0.2126, 0.7152, 0.0722);
/** 0..1: how much of the scans' own grain the baked ground shows (set from the camera's distance) */
export const groundDetail = uniform(0);

export interface GroundNodes {
  color: N; rough: N; emissive: N;
  /** world space */
  normal: N;
  /** 0..1: how much this pixel is road or plaza */
  road: N;
  /** 0..1: how hot a lava crack is */
  heat: N;
  /** 0..1: bare earth, stones or litter instead of what grows here */
  bare: N;
}

/**
 * Round paving: courses of dressed stones about a middle, every stone its own shade, with mortar between, a pale kerb of long
 * stones and a darker course every third. `p` metres from the middle, `R` the outside. stone: 0 in the gaps, 1 on a stone.
 */
function paving(p: N, R: N, tone: N, gapCol: N, wobble: N, pix: N): { c: N; stone: N } {
  const W = 1.12, HUB = 1.5, h1 = (v: N): N => fract(sin(v).mul(43758.5453));
  const r: N = length(p), kerb: N = step(R.sub(0.95), r), body: N = R.sub(0.95).sub(HUB), rows: N = max(body.div(W).round(), 1), w: N = body.div(rows);
  const row: N = select(kerb.greaterThan(0.5), rows, r.sub(HUB).div(w).floor().max(-1)), inner: N = select(row.lessThan(0), float(0), HUB_ROW(row, HUB, w));
  const wide: N = select(row.lessThan(0), float(HUB), select(kerb.greaterThan(0.5), float(0.95), w)), mid: N = inner.add(wide.mul(0.5));
  const n: N = select(row.lessThan(0), float(6), mid.mul(6.2832).div(mix(float(1.55), float(2.3), kerb)).round().max(6));
  const a: N = atan(p.y, p.x).div(6.2832).add(0.5).mul(n).add(h1(row.mul(12.9).add(3.1))), cell: N = a.floor().mod(n), f: N = fract(a);
  const id: N = h1(cell.mul(78.233).add(row.mul(37.719)).add(1.7)), id2: N = h1(id.mul(91.7).add(0.3));
  const along: N = min(f, float(1).sub(f)).mul(r.mul(6.2832).div(n)), across: N = min(r.sub(inner), inner.add(wide).sub(r));
  const edge: N = min(along, across).add(wobble.sub(0.5).mul(0.07)).toVar(), soft: N = pix.mul(0.8).max(0.03);
  const stone: N = smoothstep(float(0.06).sub(soft), float(0.06).add(soft), edge);
  const course: N = float(1).sub(step(0.5, abs(row.mod(3).sub(1)))).mul(float(1).sub(kerb)).mul(0.24); // every third course is darker
  const shade: N = id.mul(0.42).add(0.66).sub(course).add(kerb.mul(0.24)).mul(ss(0.05, 0.32, edge).mul(0.22).add(0.78)); // worn round at the edges
  const hue: N = mix(vec3(1.06, 1.0, 0.9), vec3(0.94, 0.99, 1.07), id2);
  return { c: mix(gapCol, tone.mul(shade).mul(hue), stone), stone };
}

/**
 * An old paved road: slabs of odd shapes about a metre across, worn hollow by wheels. Everything has a height, and earth lies
 * where it is lower than the stones: first in the gaps, then in the ruts and over sunken slabs, and over all of them toward the
 * sides, where grass comes in. t: slope (world space)
 */
function oldRoad(S: BiomeStyle, xz: N, roadD: N, grain: N, earth: { h: N; t: N }, earthTone: N, turf: { turf: N; turfH: N }, paint: boolean): { c: N; h: N; t: N } {
  const q: N = nz(xz, 11.5, 0.25).toVar(), edge: N = q.y, id: N = q.z, id2: N = fract(id.mul(7.31).add(0.17)), id3: N = fract(id.mul(23.7).add(0.61));
  const rut: N = exp(abs(roadD.sub(1.15)).div(0.36).pow(2).negate()).toVar(), side: N = ss(1.75, 3.15, roadD.add(id.sub(0.5).mul(1.0))).toVar();
  const muddy: N = nz(xz, 47, 1.3).x.mul(0.6).add(nz(xz, 12, 0.4).x.mul(0.4)).sub(0.5);
  const round: N = ss(0, 0.45, edge), top: N = id2.sub(0.5).mul(0.26).add(0.5).add(round.mul(0.25)).sub(rut.mul(0.3)).mul(ss(0.03, 0.2, edge)).toVar();
  const level: N = muddy.mul(1.9).add(0.18).add(side.mul(0.6)).add(rut.mul(0.17)).add(earth.h.sub(0.5).mul(0.3)).toVar();
  const mud: N = ss(-0.07, 0.07, level.sub(top)).toVar();
  let stone: N = col(S.cobble).mul(id3.mul(0.55).add(0.75)).mul(mix(vec3(1.07, 1.0, 0.9), vec3(0.94, 1.0, 1.06), id2)).mul(grain).mul(round.mul(0.35).add(0.68)).mul(float(1).sub(rut.mul(0.26)));
  stone = mix(stone, col(S.roadEdge ?? S.cobble).mul(grain).mul(round.mul(0.3).add(0.6)), side.mul(0.55)); // drier and dusty at the sides, where no wheel goes
  const soil: N = mix(col(S.roadDark), col(S.road), ss(0.15, 0.7, earth.h).mul(0.8).add(0.2)).mul(earthTone).mul(float(1).sub(rut.mul(0.18)));
  let c: N = mix(stone, soil, mud);
  const wants: N = ss(2.5, 3.5, roadD.add(muddy.mul(1.2))).mul(0.85).max(ss(0.75, 0.2, roadD).mul(ss(-0.08, 0.12, muddy)).mul(0.5)); // between the ruts too, where the road is little used
  c = mix(c, turf.turf.mul(0.85), hblend(wants, earth.h, turf.turfH, 0.14).mul(mud));
  const h: N = max(top, level).toVar();
  const t: N = paint ? vec3(dFdx(h).div(dFdx(xz.x)), 0, dFdy(h).div(dFdy(xz.y))).mul(-0.16).clamp(-0.6, 0.6).mul(mud.mul(-0.5).add(1)) : vec3(0);
  return { c, h, t };
}
const HUB_ROW = (row: N, hub: number, w: N): N => row.mul(w).add(hub);

/**
 * What the ground is made of, worked out from scratch: some sixty texture reads. `camDist` stands in for the distance to the
 * camera when the ground is baked (terrainBake.ts). Everything is world-space so there are no UV seams anywhere.
 */
export function groundNodes(style: BiomeStyle, seed: number, hubs: Hub[], camDist: N, cover?: THREE.Texture, paint = false): GroundNodes {
  const m = {} as Record<'colorNode' | 'roughnessNode', N>;
  const S = style;
  const P: N = positionWorld;
  const xz: N = P.xz;
  const nrm: N = normalLocal.normalize();
  const misc: N = attribute('aMisc', 'vec4');
  const roadMask: N = misc.x, roadD: N = misc.y, cav: N = misc.z, wet: N = misc.w;
  const slope: N = float(1).sub(nrm.y);

  // ---- noise samples
  const macro: N = nz(xz, 150).x;
  const macro2: N = nz(xz.add(vec2(37, 11)), 61, 0.7).x;
  // triplanar weights (sharpened); ground detail is projected per-axis so cliffs/gorge walls never stretch
  const w0: N = pow(abs(nrm), vec3(6));
  const w: N = w0.div(w0.x.add(w0.y).add(w0.z));
  const tp = (s: number, rot: number): N => {
    const a = nz(P.zy, s, rot), b = nz(P.xz, s, rot), c = nz(P.xy, s, rot);
    return a.mul(w.x).add(b.mul(w.y)).add(c.mul(w.z));
  };
  const det: N = tp(11, 1.3).x;
  // fine octaves are low-passed by the pixel footprint (they dithered into stipple at gameplay range)
  const pixW: N = length(fwidth(P));
  const det2: N = mix(float(0.5), tp(3.1, 2.1).w, ss(0.16, 0.05, pixW).mul(0.7).add(0.3));
  const grain: N = mix(float(0.5), tp(1.3, 0.4).w, ss(0.07, 0.02, pixW));
  // very broad hue/value drift so large fields never look uniform
  const macro3: N = nz(xz.add(vec2(311, 97)), 420, 0.2).x;

  // triplanar rock (world-space, blended by the normal)
  const tri = (s: number, rot: number): N => {
    const a = nz(P.zy, s, rot), b = nz(P.xz, s, rot), c = nz(P.xy, s, rot);
    return a.mul(w.x).add(b.mul(w.y)).add(c.mul(w.z));
  };
  const rt: N = tri(21, 0.3); // broad variation
  const rt2: N = tri(5.5, 1.1); // surface
  // stretched triplanar worley for vertical cracks / blocky facets on the side planes
  const crk = (s: number): N => {
    const a = nz(P.zy.mul(vec2(1, 0.4)), s, 0.0).y, c = nz(P.xy.mul(vec2(1, 0.4)), s, 0.0).y, b = nz(P.xz, s, 0.5).y;
    return a.mul(w.x).add(b.mul(w.y)).add(c.mul(w.z));
  };
  const cracks: N = crk(8);
  const cracks2: N = crk(4.5);
  // ---- CC0 surface scans (world-space, metres per tile); `D*` are detail ratios (scan / scan mean)
  // that multiply the palette colours, so the biome palette and macro variation stay in charge
  const SS = SETS[S.id] ?? SETS.barrows;
  const sGround: Surf = surf(...SS.ground), sDirt: Surf = surf(...SS.dirt), sRoad: Surf = surf(...SS.road);
  const sRock: Surf = surf(...SS.rock);
  const ratio = (sf: Surf, c: N, contrast: number | N): N => {
    const m = MEAN[sf.id];
    return mix(vec3(1), c.div(vec3(m[0], m[1], m[2])), contrast);
  };
  const tG = planar(sGround, xz);
  const tD = planar1(sDirt, xz.add(vec2(3.1, 1.7)));
  const tR = planar(sRoad, xz);
  const tK = triplanar(sRock, P, nrm);
  // sixteen pictures a shader is all some browsers give: Barrows has snow on its far mountains only, which have no `cover`
  const hasSnow = S.snow > 0 || (S.peakSnow > 0 && !cover);
  // the inferno has no snow anywhere: its shader only wants the palette entry, so the picture is not fetched
  const sSnow: Surf = hasSnow ? surf(...SS.snow) : ({ id: SS.snow[0], size: SS.snow[1] } as Surf);
  const tS = hasSnow ? planar1(sSnow, xz) : { c: vec3(MEAN.Snow006[0], MEAN.Snow006[1], MEAN.Snow006[2]), t: vec2(0, 0), h: float(0.5) };
  // the surroundings stay low-contrast so actors and the road pop; the road keeps its full scan contrast
  // planar (top-down) scans stretch into vertical streaks on steep faces: fade them to flat there
  // (rock is triplanar and takes over on cliffs anyway)
  const flatK: N = ss(0.5, 0.78, nrm.y);
  const flatOnly = (d: N): N => mix(vec3(1), d, flatK);
  const DG: N = flatOnly(ratio(sGround, tG.c, 0.55)), DD: N = flatOnly(S.id === 'barrows' ? mix(vec3(dot(tD.c, LUMA).div(MEAN[sDirt.id][0] * 0.2126 + MEAN[sDirt.id][1] * 0.7152 + MEAN[sDirt.id][2] * 0.0722)), ratio(sDirt, tD.c, 1), 0.3).mul(0.6).add(0.4) : ratio(sDirt, tD.c, 0.6)), DR: N = ratio(sRoad, tR.c, mix(float(0.9), float(0.3), ss(25, 85, camDist)));
  // road spec: at gameplay distance the road reads as a low-frequency band (texture contrast ~0.08 of mean)
  // the painting is made from above, so its grain is stretched on steep faces: weaker there, and close up the frame lays its own over it (buildBakedMaterial)
  const DK: N = paint ? ratio(sRock, tK.c, flatK.mul(0.3).add(0.5)) : ratio(sRock, tK.c, 0.8), DS: N = flatOnly(ratio(sSnow, tS.c, 0.7));

  // ---- grass / earth
  let ground: N, dirtMask: N, meadowN: { t: N; h: N; turf: N; turfH: N } | null = null;
  if (S.id === 'barrows') {
    const M = meadowGround(S, SS, xz, cav, macro, macro2, cover, paint, flatK);
    ground = M.color; dirtMask = M.bare; meadowN = M;
  } else {
    ground = mix(col(S.grassA), col(S.grassB), ss(0.3, 0.7, macro));
    ground = mix(ground, col(S.grassDry), ss(0.5, 0.75, macro2).mul(0.7));
    ground = mix(ground, col(S.moss), ss(0.2, 1.4, cav).mul(0.8));
    ground = ground.mul(det.mul(0.3).add(0.85)).mul(DG);
    ground = ground.mul(mix(vec3(1.08, 1.02, 0.9), vec3(0.88, 0.95, 1.06), macro3)).mul(macro3.mul(0.2).add(0.9));
    // sunlit meadow patches, darker clover clumps and tiny flower specks for density
    const meadow: N = nz(xz.add(vec2(71, 29)), 19, 2.4).x;
    ground = mix(ground, ground.mul(vec3(1.18, 1.14, 0.8)), ss(0.55, 0.75, meadow).mul(0.7));
    ground = mix(ground, ground.mul(0.72), ss(0.62, 0.8, nz(xz, 6.5, 0.9).w).mul(0.5));
    // dirt patches and worn banks
    dirtMask = ss(0.62, 0.78, macro2.mul(0.55).add(det.mul(0.45)).add(slope.mul(0.9)))
      .max(ss(4.4, 3.4, roadD).mul(0.4));
    const dirtCol: N = mix(col(S.dirt), col(S.dirtDark), det2.mul(0.5)).mul(DD);
    ground = mix(ground, dirtCol, hblend(dirtMask.clamp(0, 1), tG.h, tD.h, 0.18));
  }

  // ---- rock on slopes / cliff faces, with strata bands
  const rockAmt: N = (meadowN
    // the face breaks out where the rock stands proud of the turf, and on bare crests
    ? hblend(ss(0.16, 0.44, slope.add(rt.x.sub(0.5).mul(0.2))).max(ss(0.9, 2.2, cav.negate()).mul(ss(0.06, 0.2, slope)).mul(0.55)), meadowN.h, tK.h, 0.1)
    : ss(0.3, 0.5, slope.add(rt.x.sub(0.5).mul(0.3))))
    .max(ss(30, 44, P.y.add(rt.x.mul(8))).mul(ss(0.08, 0.25, slope)));
  // strata: discrete layers (each with its own tint), dark crevices between, warped by broad noise
  // fade strata detail out where it would alias (far mountains)
  const strataAA: N = float(1).sub(ss(0.12, 0.45, fwidth(P.y.div(1.7))));
  // strata contrast also fades with camera distance: far gorge walls read as soft rock, not stair-steps
  const strataNear: N = ss(150, 55, camDist).mul(0.65).add(0.35);
  const cliff: N = ss(0.4, 0.7, slope).mul(strataAA).mul(strataNear);
  const strataPhase: N = P.y.add(rt.x.sub(0.5).mul(6)).add(rt2.x.mul(0.6)).div(1.7);
  const layerId: N = strataPhase.floor();
  const lf: N = strataPhase.fract();
  const tint: N = hash(layerId.add(seed * 7.0));
  const tint2: N = hash(layerId.add(91.0 + seed));
  const crevice: N = ss(0.0, 0.35, lf).mul(ss(1.0, 0.75, lf));
  let rock: N = mix(col(S.rockDark), col(S.rock), mix(float(0.5), tint, strataAA).mul(0.55).add(rt2.x.mul(0.45)));
  rock = mix(rock, col(S.rockWarm), ss(0.6, 0.9, tint2).mul(0.6).mul(strataAA));
  // high rock cools and lightens (alpine stone)
  rock = mix(rock, rock.mul(vec3(0.95, 1.0, 1.1)).mul(1.12), ss(20, 60, P.y));
  rock = rock.mul(mix(float(1), crevice.mul(0.25).add(0.75), cliff));
  rock = rock.mul(ss(0.0, 0.35, cracks).mul(0.15).add(0.85)).mul(DK);
  // lighter top lip of each ledge
  rock = rock.mul(ss(0.5, 0.75, lf).mul(ss(1.0, 0.8, lf)).mul(cliff).mul(0.1).add(1));
  const band: N = tint;
  // depth darkening into the gorge
  rock = rock.mul(mix(float(1), float(S.lava ? 0.62 : 0.4), ss(-2, CHASM_FLOOR, P.y)));

  let albedo: N = mix(ground, rock, rockAmt);
  // non-lava gorges: everything darkens with depth so the walls recede into the abyss
  if (!S.lava) albedo = albedo.mul(mix(float(1), float(0.45), ss(-3, CHASM_FLOOR + 4, P.y)));

  // ---- road: cobbles, packed dirt, ruts, edges
  // road coverage from the continuous road-distance field (smooth, no per-cell stair-steps), ragged edge
  const edgeNoise: N = det.sub(0.5).mul(1.1).add(grain.sub(0.5).mul(0.45)).add(nz(xz, 1.9, 0.7).x.sub(0.5).mul(0.35));
  // crisp edge (~0.5 m ramp, small wobble) that lines up with post's kerb line at roadMask 0.5 (3.4 m)
  const rEdge: N = ss(3.4, 2.9, roadD.add(edgeNoise.mul(0.3))).max(roadMask.mul(ss(2.0, 3.2, roadD).oneMinus()));
  const cob: N = nz(xz, 9.5, 0.25);
  const sm01 = (t: N): N => { const c = clamp(t, 0, 1); return c.mul(c).mul(float(3).sub(c.mul(2))); };
  // anti-aliasing: widen the gap/dome transitions by the screen-space footprint of the worley edge
  // field and fade cobble relief/contrast out as a pixel approaches the size of a stone
  const fwc: N = fwidth(cob.y).max(1e-4);
  const pix: N = length(fwidth(xz)); // metres per pixel
  const cobSharp: N = ss(0.11, 0.035, pix).mul(ss(0.22, 0.06, fwc));
  const gw: N = fwc.mul(1.5).max(0.13);
  const cobGap: N = mix(float(0.7), sm01(cob.y.sub(float(0.17).sub(gw)).div(gw.mul(2))), cobSharp);
  const cobId: N = cob.z;
  const missing: N = ss(0.5, 0.62, nz(xz, 27, 0.9).x.add(det2.mul(0.25))); // broken / dug-out patches
  const rut: N = exp(abs(roadD.sub(1.15)).div(0.32).pow(2).negate());
  const centre: N = ss(2.7, 2.1, roadD);
  const dome: N = mix(float(0.55), sm01(cob.y.div(fwc.add(0.55))), cobSharp);
  const stoneCol: N = col(S.cobble).mul(DR);
  const packed: N = mix(col(S.road), col(S.roadDark), det2.mul(0.4)).mul(DD);
  const cobbleHere: N = hblend(centre.mul(float(1).sub(missing.mul(0.6))).mul(float(1).sub(rut.mul(0.5))), tD.h, tR.h, 0.1);
  let roadCol: N = mix(packed, stoneCol, cobbleHere);
  roadCol = mix(roadCol, col(S.roadDark).mul(0.8).mul(DD), rut.mul(0.35).mul(float(1).sub(cobbleHere)));
  // readability: a darker border band of set kerb/grit right at the edge, then a worn pale shoulder outside
  const border: N = ss(2.55, 2.85, roadD).mul(ss(3.45, 3.15, roadD));
  roadCol = S.roadEdge !== undefined
    ? mix(roadCol, col(S.roadEdge).mul(DR).mul(nz(xz, 9.5, 0.25).z.mul(0.7).add(0.5)), // set stones, some sunk or gone, so it is a worn edge and not a painted line
      ss(2.6, 2.95, roadD.add(edgeNoise.mul(0.6))).mul(ss(3.6, 3.2, roadD)).mul(ss(0.34, 0.52, nz(xz, 17, 1.9).x)).mul(0.8))
    : mix(roadCol, col(S.roadDark).mul(0.55).mul(DR), border.mul(0.8));
  const old = meadowN ? oldRoad(S, xz, roadD, ratio(sRock, tK.c, 0.75), tD, DD, meadowN, paint) : null;
  if (old) roadCol = old.c;
  const roadW: N = old ? hblend(rEdge, meadowN!.h, old.h, 0.12).mul(float(1).sub(rockAmt.mul(0.85))) : hblend(rEdge, tG.h, tR.h.max(tD.h), 0.08).mul(float(1).sub(rockAmt.mul(0.85)));
  albedo = mix(albedo, roadCol, roadW);
  // verge (spec §4.3): a narrow band of darker, more saturated ground right outside the edge, no pale
  // shoulder (post darkens the shoulder and draws the kerb; a pale band here made roads read wide and blurry)
  const verge: N = ss(3.1, 3.5, roadD).mul(ss(4.6, 3.8, roadD.add(edgeNoise.mul(0.5)))).mul(float(1).sub(rockAmt));
  albedo = mix(albedo, albedo.mul(vec3(0.8, 0.82, 0.74)), verge.mul(0.6));

  // ---- fortress courtyard flagstones
  const fd: N = length(xz.sub(vec2(FORTRESS.x, FORTRESS.z)));
  const court: N = ss(FORTRESS.r - 0.45, FORTRESS.r - 0.7, fd.add(edgeNoise.mul(0.15))).mul(ss(0.75, 0.9, nrm.y));
  const stoneTone: N = col(S.cobble).mul(ratio(sRock, tK.c, 0.45)).mul(det2.mul(0.25).add(0.85));
  // earth trodden over the stones here and there: it belongs to the roads that meet on it
  const trodden: N = ss(0.52, 0.78, nz(xz, 13, 1.1).x.add(det2.sub(0.5).mul(0.35))).mul(0.6);
  const laid = paving(xz.sub(vec2(FORTRESS.x, FORTRESS.z)), float(FORTRESS.r - 0.6), stoneTone, col(S.roadDark).mul(0.45), det, pix);
  albedo = mix(albedo, mix(laid.c, packed.mul(0.85), trodden), court);

  // ---- snow, ash, peaks
  const snowY = S.id === 'frost' ? 16 : S.id === 'barrows' ? 52 : 999;
  const snowLine: N = ss(snowY, snowY + 14, P.y.add(det.mul(14)).add(rt.x.mul(8)));
  const flatness: N = ss(0.55, 0.9, nrm.y.add(det.sub(0.5).mul(0.4)));
  const peakFlat: N = ss(0.35, 0.7, nrm.y.add(det.sub(0.5).mul(0.4)));
  const snowAmt: N = flatness.mul(float(S.snow).mul(float(1).sub(rEdge.mul(0.8)))).max(peakFlat.mul(snowLine).mul(S.peakSnow))
    .mul(ss(-6, 0, P.y)).mul(float(1).sub(court.mul(0.5))).clamp(0, 1);
  const snowCol: N = col(S.snowColor).mul(DS).mul(ss(-0.5, 1.5, cav.negate()).mul(0.1).add(0.9));
  albedo = mix(albedo, snowCol, snowAmt);
  if (S.snow > 0) {
    // a road swept to wet slate between snowbanks: crisp edge (small noise, tight ramp), dark blue-grey base so foes
    // clear 3:1 on it in their own colours (tools/lightrender/road-tone.mts), slightly lighter ice in the ruts, a ridge of ploughed snow along each edge
    const fEdge: N = ss(3.35, 3.05, roadD.add(edgeNoise.mul(0.35)));
    const packedSnow: N = col(0x32363e).mul(det2.mul(0.18).add(grain.mul(0.1)).add(0.86));
    let fr: N = mix(packedSnow, col(0x444b56).mul(grain.mul(0.08).add(0.92)), rut.mul(0.75));
    fr = mix(fr, packedSnow.mul(0.72), ss(0.2, 0.0, rut).mul(ss(1.6, 0.4, roadD)).mul(0.25)); // darker crown
    // a few cobbles show through where the snow is worn away
    fr = fr.mul(ratio(sRoad, tR.c, 0.35));
    fr = mix(fr, stoneCol.mul(0.6), cobbleHere.mul(ss(0.6, 0.72, tR.h.add(det2.mul(0.3)))).mul(0.6));
    const bank: N = ss(2.7, 3.1, roadD).mul(ss(3.75, 3.2, roadD));
    fr = mix(fr, snowCol.mul(1.02), bank.mul(0.85));
    albedo = mix(albedo, fr, fEdge.mul(float(1).sub(rockAmt.mul(0.85))));
  }
  if (S.ash > 0) {
    const ashAmt: N = ss(0.35, 0.7, macro2.add(det.mul(0.4)).sub(0.2)).mul(S.ash).mul(float(1).sub(rockAmt.mul(0.5)));
    albedo = mix(albedo, col(S.ashColor).mul(grain.mul(0.3).add(0.75)), ashAmt.mul(float(1).sub(rEdge.mul(0.6))));
  }

  // ---- junction plazas (crossroads, merges, loop crossings, the Ring's island top): flagstones + kerb ring
  let plaza: N = float(0);
  if (hubs.length) {
    // the nearest one: xy how far from its middle, z its radius
    let near: N = vec3(1e3, 1e3, 0);
    for (const hb of hubs) { const q: N = vec3(xz.sub(vec2(hb.x, hb.z)), hb.r); near = select(length(q.xy).sub(q.z).lessThan(length(near.xy).sub(near.z)), q, near); }
    near = near.toVar();
    const hubD: N = length(near.xy).sub(near.z);
    plaza = ss(0.12, -0.12, hubD.add(edgeNoise.mul(0.12))).mul(ss(0.6, 0.8, nrm.y)).mul(float(1).sub(court));
    let pc: N = paving(near.xy, near.z, stoneTone, col(S.roadDark).mul(0.45), det, pix).c;
    pc = mix(pc, packed.mul(0.85), trodden);
    if (S.snow > 0) pc = mix(pc, snowCol, ss(0.55, 0.8, det2).mul(0.35));
    albedo = mix(albedo, pc, plaza);
  }

  // ---- wetness near the gorge + baked cavity AO
  const wetAmt: N = wet.mul(float(1).sub(snowAmt.mul(0.8)));
  albedo = albedo.mul(mix(float(1), float(0.55), wetAmt));
  const ao: N = clamp(float(1).sub(cav.mul(0.16)), 0.42, 1.12);
  albedo = albedo.mul(ao);

  m.colorNode = albedo;
  m.roughnessNode = mix(mix(float(0.92), float(0.86), rockAmt), float(0.6), wetAmt.mul(0.7).mul(float(1).sub(rockAmt))).sub(snowAmt.mul(0.04)).sub(rEdge.mul(0.05));

  // ---- height for bump
  const hRock: N = crevice.mul(0.12).mul(cliff).add(rt2.x.mul(0.3)).add(rt.x.mul(0.25));
  const hRoad: N = dome.mul(0.07).add(cobGap.mul(0.03)).mul(cobbleHere).mul(cobSharp).sub(rut.mul(0.08));
  const hGround: N = det.mul(0.05).add(grain.mul(0.02));
  const hFlag: N = laid.stone.mul(0.05);
  let h: N = mix(hGround, hRock, rockAmt);
  h = mix(h, hRoad, rEdge);
  h = mix(h, hFlag, court.max(plaza));
  h = mix(h, grain.mul(0.015), snowAmt);
  // scan normals (world space, UDN): planar layers on the ground, triplanar on rock; strength fades with
  // the pixel footprint so the relief never turns into stipple at gameplay range
  const tn = (t: N): N => vec3(t.x, 0, t.y.negate()).mul(flatK);
  let dn: N = meadowN ? tn(meadowN.t) : mix(tn(tG.t), tn(tD.t), dirtMask.clamp(0, 1));
  dn = mix(dn, old ? old.t.mul(flatK) : tn(tR.t).mul(1.4), roadW);
  dn = mix(dn, tn(tK.dn.xz.mul(vec2(1, -1))).mul(0.7), court.max(plaza)); // flagstones: rock, not the road's setts
  dn = mix(dn, tK.dn, rockAmt);
  dn = mix(dn, tn(tS.t).mul(0.6), snowAmt);
  const nStr: N = float(1).sub(pixW.sub(0.03).div(0.12).clamp(0, 1).mul(0.7)).mul(float(1).sub(ss(40, 140, camDist).mul(0.6)));
  const nW: N = nrm.add(dn.mul(nStr).mul(0.9)).normalize();
  void bumpNormal; void h;

  // ---- emissive: abyss glow on gorge walls, lava cracks
  const depthGlow: N = pow(ss(-3, CHASM_FLOOR + 1, P.y), float(2.2));
  let emi: N = col(S.wallGlow).mul(depthGlow).mul(S.abyssIntensity * 0.55).mul(band.mul(0.5).add(0.6));
  let heatOut: N = float(0);
  if (S.lavaCracks > 0) {
    const warp: N = vec2(det.sub(0.5), det2.sub(0.5)).mul(1.6);
    const cr: N = nz(xz.add(warp.mul(2.5)), 24, 0.8);
    const fine: N = nz(xz.add(warp), 7.5, 1.9);
    const patch: N = ss(0.67, 0.77, macro2.add(det.sub(0.5).mul(0.25))).mul(ss(0.8, 0.95, nrm.y));
    // main fissures (wide, readable from the RTS camera) + fine secondary cracks + soft glow halo
    // veins live on slopes/cliffs and along road shoulders; flat build ground keeps only ~25%
    const veinZone: N = ss(0.12, 0.35, slope).max(ss(9, 5, roadD)).mul(0.75).add(0.25);
    const crack: N = ss(0.09, 0.015, cr.y).add(ss(0.07, 0.0, fine.y).mul(0.05)).mul(patch).mul(veinZone);
    const halo: N = ss(0.45, 0.0, cr.y).mul(patch).mul(0.08).mul(veinZone);
    const away: N = float(1).sub(rEdge).mul(float(1).sub(court)).mul(float(1).sub(rockAmt.mul(0.6)));
    const pulse: N = sin(envTime.mul(1.3).add(macro.mul(30))).mul(0.25).add(0.85);
    const lavaC: N = mix(col(0xff3a08), col(0xffb040), ss(0.07, 0.0, cr.y));
    emi = emi.add(lavaC.mul(crack.add(halo)).mul(away).mul(pulse).mul(3.0 * S.lavaCracks));
    // faint molten seams along some strata boundaries of the cliffs, broken up, stronger lower down
    const seam: N = float(1).sub(crevice).pow(3).mul(cliff).mul(ss(0.5, 0.72, tint2)).mul(ss(0.38, 0.62, det))
      .mul(ss(8, -14, P.y).mul(0.75).add(0.25));
    emi = emi.add(col(0xff4a10).mul(seam).mul(pulse).mul(0.55 * S.lavaCracks));
    heatOut = crack.add(halo).mul(away).add(seam.mul(0.18)).clamp(0, 1);
    // lift the black floor: a faint warm ambient so shadowed basalt reads ~#1a1412, never pure black
    emi = emi.add(col(0x1a1412).mul(0.9));
    // the cracks themselves are black-hot crust around the glow
    m.colorNode = albedo.mul(float(1).sub(ss(0.3, 0.05, cr.y).mul(patch).mul(away).mul(veinZone).mul(0.6)));
    // warm fill deep in the gorge so the floor and the units on it never crush to black
    emi = emi.add(col(0x3a2016).mul(ss(-4, CHASM_FLOOR + 2, P.y)).mul(0.9));
  }
  void seed; void select; void min; void max; void smoothstep;
  return { color: frameRoad(m.colorNode, roadMask.max(plaza), roadD, S.id), rough: m.roughnessNode, emissive: emi, normal: nW, road: rEdge.max(plaza), heat: heatOut, bare: dirtMask.clamp(0, 1).mul(float(1).sub(snowAmt)) };
}

/** Photoshop's overlay: a fine pattern breaks up the edge of a mask and leaves its 0 and its 1 alone (Andersson, Frostbite 2007) */
const overlay = (m: N, by: N): N => select(m.lessThan(0.5), m.mul(by).mul(2), float(1).sub(float(1).sub(m).mul(float(1).sub(by)).mul(2))).clamp(0, 1);

/**
 * Grassland. Where each ground lies comes from `cover` (cover.ts); the scans' own height decides, blade by blade and stone by
 * stone, which one shows in between.
 */
function meadowGround(S: BiomeStyle, SS: GroundSet, xz: N, cav: N, macro: N, macro2: N, cover: THREE.Texture | undefined, paint: boolean, flat: N): { color: N; bare: N; t: N; h: N; turf: N; turfH: N } {
  // a scan's pattern over the palette's colour: mostly its light and dark, a third of its own hues
  const rel = (sf: Surf, c: N, k: number): N => { const m = MEAN[sf.id], l: N = dot(c, LUMA).div(m[0] * 0.2126 + m[1] * 0.7152 + m[2] * 0.0722); return mix(vec3(1), mix(vec3(l), c.div(vec3(m[0], m[1], m[2])), 0.35), flat.mul(k)); };
  const sG = surf(...SS.ground), sD = surf(...SS.dirt), full = !!cover && paint; // drawn live, stones and litter are made of the earth's scan (see above)
  const sS = full ? surf(...SS.stones!) : sD, sL = full ? surf(...SS.litter!) : sD;
  const g = hexTile(sG, xz, 1), tuft = hexTile({ ...sG, size: sG.size * 4.5 }, xz, 2), d = hexTile(sD, xz, 3), st = full ? hexTile(sS, xz, 4) : d, l = full ? hexTile(sL, xz, 5) : d;
  const inside: N = ss(100, 97, max(abs(xz.x), abs(xz.y)));
  const cv: N = (cover ? texture(cover, xz.add(vec2(nz(xz, 9.3, 2.2).x, nz(xz, 9.3, 0.6).x).sub(0.5).mul(5)).add(vec2(nz(xz, 2.9, 1.2).x, nz(xz, 2.9, 2.9).x).sub(0.5).mul(1.6)).div(MAP_HALF * 2).add(0.5)) as N : vec4(0, 0, 0, 0)).mul(inside);
  const rough: N = nz(xz, 6.1, 0.9).x.mul(0.6).add(nz(xz, 2.2, 1.7).x.mul(0.4)).sub(0.5).mul(1.9).add(0.5).clamp(0.08, 0.92);
  // what grows: greener and darker where water gathers, straw-coloured on the crests, one slow drift over the whole land
  const gh: N = g.h.mul(0.45).add(tuft.h.mul(0.55));
  let c: N = mix(col(S.grassA), col(S.grassB), ss(0.25, 0.8, macro.mul(0.5).add(tuft.h.mul(0.5))));
  c = mix(c, col(S.grassDry), ss(0.15, 1.5, cav.negate()).mul(0.5).add(ss(0.52, 0.78, macro2).mul(0.22)));
  c = mix(c, col(S.moss), cv.z.mul(0.75));
  c = c.mul(rel(sG, g.c, 0.6)).mul(rel(sG, tuft.c, 0.55));
  const turf: N = c = c.toVar();
  let h: N = gh, t: N = g.t.add(tuft.t.mul(0.9)), bare: N = float(0);
  const lay = (mask: N, colour: N, height: N, slope: N, crisp: number): void => {
    const w: N = hblend(mask, h, height, crisp).toVar();
    c = mix(c, colour, w).mul(float(1).sub(w.mul(w.oneMinus()).mul(4).mul(0.12))); // a little shade under the edge
    h = mix(h, height, w); t = mix(t, slope, w); bare = max(bare.mul(w.oneMinus()), w);
  };
  lay(overlay(cv.w, rough), mix(col(S.dirtDark), col(S.moss), ss(0.3, 0.7, rough).mul(0.6)).mul(1.5).mul(rel(sL, l.c, 0.65)), l.h, l.t, 0.16);
  lay(overlay(cv.x, rough), mix(col(S.dirt), col(S.dirtDark), ss(0.7, 0.2, d.h).mul(0.6)).mul(rel(sD, d.c, 0.6)), d.h, d.t, 0.12);
  lay(overlay(cv.y, rough), mix(col(S.rockDark), col(S.rock), ss(0.2, 0.8, st.h)).mul(rel(sS, st.c, 0.6)), st.h, st.t, 0.1);
  return { color: c, bare, t, h, turf, turfH: gh };
}

/** The road stands out: lifted, in full colour, with a darker shoulder (the kerb line is drawn live: roadLine). */
function frameRoad(c: N, mask: N, dist: N, biome: BiomeStyle['id']): N {
  const G = GRADES[biome], shoulder: N = ss(6.2, 4.0, dist).mul(ss(0.5, 0.15, mask));
  // post takes some colour out of everything that is not an actor: the road gets it back ahead of time
  const full: N = mix(vec3(dot(c, LUMA)), c, mix(float(1), float(1 / G.bgSat), mask.mul(0.75))).max(vec3(0));
  return full.mul(mask.mul(G.roadLift).add(1)).mul(float(1).sub(shoulder.mul(G.roadShoulder)));
}
/** a crisp line along the road's edge, about as wide at any zoom; goes over the finished picture */
function roadLine(mask: N, biome: BiomeStyle['id']): N {
  const G = GRADES[biome], w: N = fwidth(mask).mul(1.3).add(0.004);
  const line: N = float(1).sub(smoothstep(float(0), w, abs(mask.sub(0.5))));
  return vec4(mix((output as N).rgb, col(G.roadLineColor), line.mul(G.roadLine)), (output as N).a);
}

/** The ground worked out anew for every pixel of every frame: what is shown when it cannot be baked, and ?terrain=full. */
export function buildTerrainMaterial(style: BiomeStyle, seed: number, hubs: Hub[] = [], cover?: THREE.Texture): THREE.MeshStandardNodeMaterial {
  if (health.plainGround) return plainTerrainMaterial(style);
  const m = new THREE.MeshStandardNodeMaterial();
  m.name = 'terrain';
  const g = groundNodes(style, seed, hubs, length((cameraPosition as N).sub(positionWorld)), cover);
  // element surfaces (fire, ice, water, plague) lie over everything above
  const E = applyGroundLayers({ color: g.color, rough: g.rough, emissive: g.emissive, normal: g.normal, road: g.road });
  m.colorNode = E.color; m.roughnessNode = E.rough; m.emissiveNode = E.emissive; m.metalnessNode = float(0);
  m.normalNode = (cameraViewMatrix as N).mul(vec4(E.normal, 0)).xyz.normalize();
  m.outputNode = roadLine(g.road, style.id);
  return m;
}

/** The baked ground (terrainBake.ts): two pictures of the whole map, light, and whatever the elements have put on it. `x`, `z`: its middle */
export function buildBakedMaterial(style: BiomeStyle, b: BakedGround, half: number, x = 0, z = 0): THREE.MeshLambertNodeMaterial {
  const m = new THREE.MeshLambertNodeMaterial();
  m.name = 'terrain-baked';
  const S = style, P: N = positionWorld, xz: N = P.xz, at: N = xz.sub(vec2(x, z)).div(half * 2).add(0.5), SS = SETS[S.id] ?? SETS.barrows;
  const A: N = texture(b.look, at), B: N = texture(b.form, at);
  const n: N = property('vec3', 'groundWay'), near: N = groundDetail; // `n` is set in the function below, whose own variables all start outside its branches
  // The painting has a dot every 5 cm, and none to spare on a steep face. So close up, flat ground gets its grain from two
  // small tiles (terrainBake.ts: grain), and steep faces from a third, laid on from the side. Few pixels need both, and from
  // further away (groundDetail = 0) none is read
  const c: N = (Fn as N)(() => {
    const slope: N = B.xy.mul(2).sub(1).toVar(), dx: N = dFdx(P).toVar(), dy: N = dFdy(P).toVar(), up: N = (normalWorldGeometry as N).y;
    n.assign(vec3(slope.x, float(1).sub(dot(slope, slope)).max(0.0025).sqrt(), slope.y));
    const c: N = A.rgb.mul(A.rgb).toVar(), wall: N = ss(0.8, 0.55, up).toVar(), face: N = wall.mul(near).toVar(), bump: N = vec3(0).toVar();
    If(near.greaterThan(0.01).and(wall.lessThan(0.99)), () => {
      const read = (t: THREE.Texture, size: number): N => (texture(t, xz.div(size)) as N).grad(dx.xz.div(size), dy.xz.div(size)).toVar();
      const g: N = read(b.grain.turf, SS.ground[1]), e: N = read(b.grain.earth, SS.dirt[1]), bare: N = B.z.mul(2).min(1);
      const k: N = mix(mix(g.z, e.z, bare), e.w, A.a).mul(2.5), way: N = mix(g.xy, e.xy, bare.max(A.a)).mul(2).sub(1), amt: N = near.mul(wall.oneMinus());
      c.mulAssign(mix(vec3(1), mix(vec3(k), vec3(k.pow(0.9), k, k.pow(1.25)), bare.max(A.a).oneMinus()), amt.mul(0.5))); // lit blades are yellower, the shade between them bluer
      bump.addAssign(vec3(way.x, 0, way.y.negate()).mul(amt.mul(A.a.mul(-0.6).add(0.9))));
    });
    If(face.greaterThan(0.01), () => {
      const size = SS.rock[1], at: N = abs(n.x).div(abs(n.x).add(abs(n.z)).add(1e-3)), side: N = ss(0.4, 0.6, at).toVar(), k: N = float(0).toVar();
      If(side.lessThan(0.99), () => {
        const r: N = (texture(b.grain.rock, vec2(P.x, P.y.negate()).div(size)) as N).grad(vec2(dx.x, dx.y.negate()).div(size), vec2(dy.x, dy.y.negate()).div(size)).toVar();
        k.addAssign(r.z.mul(side.oneMinus())); bump.addAssign(vec3(r.x.mul(2).sub(1), r.y.mul(2).sub(1), 0).mul(side.oneMinus().mul(face)));
      });
      If(side.greaterThan(0.01), () => {
        const r: N = (texture(b.grain.rock, vec2(P.z, P.y.negate()).div(size)) as N).grad(vec2(dx.z, dx.y.negate()).div(size), vec2(dy.z, dy.y.negate()).div(size)).toVar();
        k.addAssign(r.z.mul(side)); bump.addAssign(vec3(0, r.y.mul(2).sub(1), r.x.mul(2).sub(1)).mul(side.mul(face)));
      });
      c.mulAssign(mix(float(1), k.mul(2.5), face.mul(0.8)));
    });
    n.assign(n.add(bump).normalize());
    return c;
  })();
  let emi: N = col(S.wallGlow).mul(pow(ss(-3, CHASM_FLOOR + 1, P.y), float(2.2))).mul(S.abyssIntensity * 0.55 * 0.85);
  if (S.lavaCracks > 0) {
    const hot: N = B.z.mul(2).sub(1).max(0), heat: N = hot.mul(hot), pulse: N = sin(envTime.mul(1.3).add(P.x.mul(0.21)).add(P.z.mul(0.17))).mul(0.25).add(0.85);
    emi = emi.add(mix(col(0xff3a08), col(0xffb040), ss(0.55, 1, heat)).mul(heat).mul(pulse).mul(3 * S.lavaCracks))
      .add(col(0x1a1412).mul(0.9)).add(col(0x3a2016).mul(ss(-4, CHASM_FLOOR + 2, P.y)).mul(0.9));
  }
  const E = applyGroundLayers({ color: c, rough: float(0.9), emissive: emi, normal: n, road: A.a });
  m.colorNode = E.color; (m as N).emissiveNode = E.emissive;
  m.normalNode = (cameraViewMatrix as N).mul(vec4(E.normal, 0)).xyz.normalize();
  m.outputNode = roadLine(B.w, S.id);
  return m;
}
