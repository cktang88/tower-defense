// Terrain mesh (heightfield + distant mountain skirt) and its procedural TSL ground material.
import { noBuildOver } from './nobuild';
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
import { CLOUDED, type Cover } from './cover';
import { nz, col, envTime, ss, type N } from './tsl';
import type { BakedGround } from './terrainBake';
import { GRADES } from '../post/grade';
import { surf, hexTile, planar1, triplanar, hblend, MEAN, type SetId, type Surf } from './surfaces';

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
    let nx = (hl - hr), nzv = (hd - hu); const ny = 2 * CELL;
    // a broken bank has hard edges: each point leans as the steeper of its two sides does, not as their middle
    if (L.clear && nx * nx + nzv * nzv > 1.2) { const h = H[k], a = hl - h, b = h - hr, c = hd - h, d = h - hu; nx = 2 * (Math.abs(a) > Math.abs(b) ? a : b); nzv = 2 * (Math.abs(c) > Math.abs(d) ? c : d); }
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
    // crags: small sharp ridges where the big ones are high, so that the skyline is broken and not a row of waves
    const crag = 1 - Math.abs(fbm(x * 0.045 + ridge * 2, z * 0.045 - ridge2 * 2, seed + 27, 3) * 2 - 1); m += crag * crag * crag * 24 * sstep(30, 80, m);
    m *= 1 - far * 0.6;
    // inferno: lower jagged ash ranges; frost: tall
    if (style.id === 'inferno') m *= 0.75;
    if (style.id === 'frost') m *= 1.12;
    m *= 1 - pass * 0.8;
    // Behind the castle the range steps back: from the field its crests stay below the castle's towers (tests/ridges.test.ts), and rise again to both sides.
    // `line` is the height of a sight line from a low eye on the field that just clears half the castle; the range keeps its shape and is only made small enough
    const back = FORTRESS.z - z; if (back > 0) { const d = Math.hypot(x, z), line = 8 + d * 0.1, k = (1 - sstep(0.45, 0.85, Math.abs(x) / d)) * sstep(0, 25, back); m += (line * Math.min(1, 0.06 + 0.5 * sstep(18, 95, m) + 0.5 * ridge2 * ridge2 * ridge2 + 0.25 * crag * crag * crag) - m) * k; }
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

/** roads whose stones are darker than what else is built there, so foes clear 3:1 on them: slate with grey trodden snow between, and basalt */
const PAVED: Partial<Record<BiomeStyle['id'], { cobble: number; road: number; roadDark: number; roadEdge: number }>> = {
  frost: { cobble: 0x3c414a, road: 0x68717d, roadDark: 0x414852, roadEdge: 0x6d7580 },
  inferno: { cobble: 0x453f3b, road: 0x493e36, roadDark: 0x352e2a, roadEdge: 0x8a7050 },
};

/** under a low sun that rakes along the road its stones are darker still: foes are seen from their shaded side then */
function paved(S: BiomeStyle): Pick<BiomeStyle, 'cobble' | 'road' | 'roadDark' | 'roadEdge'> {
  const p = PAVED[S.id] ?? S, k = !S.hour ? 1 : S.id === 'barrows' ? 0.55 : S.id === 'frost' ? 0.77 : 0.5, dim = (c: number): number => { if (k === 1) return c; const q = new THREE.Color(c).multiplyScalar(k), l = (q.r + q.g + q.b) / 3; return q.lerp(S.lava ? new THREE.Color(l * 0.78, l, l * 1.3) : S.snow > 0 ? new THREE.Color(l * 0.98, l, l * 1.02) : new THREE.Color(l * 0.94, l, l * 1.05), 0.8).getHex(); }; // earth and grey stone: warm light on brown stones made a red road
  return { cobble: dim(p.cobble), road: dim(p.road), roadDark: dim(p.roadDark), roadEdge: dim(p.roadEdge ?? p.cobble) };
}

/** the scans each biome's ground is made of */
interface GroundSet { ground: [SetId, number]; dirt: [SetId, number]; road: [SetId, number]; rock: [SetId, number]; snow: [SetId, number]; stones?: [SetId, number]; litter?: [SetId, number]; /** what lies on top seen close up, when that is not `ground` */ top?: [SetId, number] }
export const SETS: Record<string, GroundSet> = {
  barrows: { ground: ['Grass004', 2.4], stones: ['Gravel040s', 3.6], litter: ['Ground037', 2.6], dirt: ['Ground067', 2.6], road: ['Rock023', 2.6], rock: ['Rock023', 6], snow: ['Snow006', 3.2] },
  frost: { ground: ['Grass004', 2.4], top: ['Snow006', 3.2], stones: ['Gravel040', 3], litter: ['Gravel040', 2.4], dirt: ['Gravel040', 2.4], road: ['Rock023', 2.6], rock: ['Rock023', 6], snow: ['Snow006', 3.2] },
  inferno: { ground: ['Ground080', 3.4], stones: ['Gravel040s', 3.6], litter: ['Gravel040s', 2.6], dirt: ['Ground103', 2.6], road: ['Rock023', 2.6], rock: ['Rock023', 5], snow: ['Snow006', 3.2] },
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
function oldRoad(S: Pick<BiomeStyle, 'cobble' | 'road' | 'roadDark' | 'roadEdge'>, xz: N, roadD: N, grain: N, earth: { h: N; t: N }, earthTone: N, turf: { turf: N; turfH: N }, paint: boolean, rain: boolean, snowy: boolean): { c: N; h: N; t: N; pool: N } {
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
  c = c.mul(mix(float(snowy ? 0.8 : 0.7), float(1), side)); // dark where foes walk, so that they stand out; the dusty sides keep the road's course
  c = mix(c, turf.turf.mul(0.85), hblend(wants, earth.h, turf.turfH, 0.14).mul(mud));
  const h: N = max(top, level).toVar();
  // rain stands in the lowest mud, dark at its rim and with some sky in it
  let pool: N = float(0);
  if (rain) { pool = ss(0.0, 0.16, level.sub(top)).mul(ss(0.5, 0.36, earth.h)).mul(ss(0.5, 0.6, nz(xz, 15, 2.2).x)).toVar(); c = mix(c.mul(pool.mul(-0.45).add(1)), col(0x566068), ss(0.45, 0.8, pool).mul(0.75)); }
  const t: N = paint ? vec3(dFdx(h).div(dFdx(xz.x)), 0, dFdy(h).div(dFdy(xz.y))).mul(-0.16).clamp(-0.6, 0.6).mul(mud.mul(-0.5).add(1)) : vec3(0);
  return { c, h, t, pool: ss(0.45, 0.8, pool).max(rain ? ss(0.3, 0.75, rut).mul(ss(0.53, 0.64, nz(xz, 17, 3.1).x)).mul(ss(0.62, 0.46, earth.h)).mul(ss(0.75, 0.6, top)) : 0) }; // and in the ruts
}
/**
 * What time has done to a dark road (Frost, Canyon): frozen mud or dust in clods between the slabs, some of it brown and some blue, and what
 * the wind has blown over it. `blown`: how much of the land lies on it here, 0..1: in tongues over both edges, between the wheel tracks and
 * in the lowest places; least where foes walk, which stays dark so that they stand out.
 */
function wornRoad(road: { c: N; h: N }, xz: N, roadD: N, earthH: N, snowy: boolean): { c: N; blown: N } {
  const big: N = nz(xz, 7.3, 1.1).x, small: N = nz(xz, 2.3, 0.4).x, wide: N = nz(xz, 19, 2.3).x, lie: N = big.mul(0.55).add(small.mul(0.45)).sub(0.5).toVar();
  // two wheel tracks, pressed dark, with ridges of drier earth between and beside them; the slabs that still show are paler on top
  const track: N = exp(abs(roadD.add(lie.mul(0.7)).sub(1.35)).div(0.72).pow(2).negate()), clods: N = ss(0.2, 0.8, earthH).mul(1.3).add(0.4).mul(mix(float(1.5), float(snowy ? 0.56 : 0.6), track)).mul(ss(0.45, 0.95, road.h).mul(0.55).add(0.8)), hue: N = mix(snowy ? vec3(1.22, 1.02, 0.84) : vec3(1.25, 1, 0.79), snowy ? vec3(0.9, 1, 1.14) : vec3(1, 1, 1.02), ss(0.4, 0.62, wide.mul(0.6).add(big.mul(0.4))));
  const edge: N = ss(2.7, 3.35, roadD.add(lie.mul(2.6))), middle: N = ss(0.75, 0.25, roadD.add(lie.mul(1.4))).mul(snowy ? ss(0.3, 0.46, wide) : ss(0.36, 0.56, wide)).mul(snowy ? 0.85 : 0.6), low: N = ss(0.05, 0.22, lie.add(snowy ? 0.05 : 0).sub(road.h.sub(0.5).mul(0.35))).mul(snowy ? 0.8 : 0.25);
  return { c: road.c.mul(clods).mul(hue), blown: edge.max(middle).max(low).mul(ss(0.75, 0.35, road.h.sub(edge.mul(0.5))).mul(0.45).add(0.55)).toVar() };
}
const HUB_ROW = (row: N, hub: number, w: N): N => row.mul(w).add(hub);

/**
 * What the ground is made of, worked out from scratch: some sixty texture reads. `camDist` stands in for the distance to the
 * camera when the ground is baked (terrainBake.ts). Everything is world-space so there are no UV seams anywhere.
 */
export function groundNodes(style: BiomeStyle, seed: number, hubs: Hub[], camDist: N, cover?: Cover, paint = false): GroundNodes {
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
  // ---- CC0 surface scans (world-space, metres per tile); `D*` are detail ratios (scan / scan mean)
  // that multiply the palette colours, so the biome palette and macro variation stay in charge
  const SS = SETS[S.id] ?? SETS.barrows;
  const sDirt: Surf = surf(...SS.dirt);
  const sRock: Surf = surf(...SS.rock);
  const ratio = (sf: Surf, c: N, contrast: number | N): N => {
    const m = MEAN[sf.id];
    return mix(vec3(1), c.div(vec3(m[0], m[1], m[2])), contrast);
  };
  const tD = planar1(sDirt, xz.add(vec2(3.1, 1.7)));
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
  const DD: N = flatOnly(S.id === 'barrows' ? mix(vec3(dot(tD.c, LUMA).div(MEAN[sDirt.id][0] * 0.2126 + MEAN[sDirt.id][1] * 0.7152 + MEAN[sDirt.id][2] * 0.0722)), ratio(sDirt, tD.c, 1), 0.3).mul(0.6).add(0.4) : ratio(sDirt, tD.c, 0.6));
  // road spec: at gameplay distance the road reads as a low-frequency band (texture contrast ~0.08 of mean)
  // the painting is made from above, so its grain is stretched on steep faces: weaker there, and close up the frame lays its own over it (buildBakedMaterial)
  const DK: N = paint ? ratio(sRock, tK.c, flatK.mul(0.65).add(0.15)) : ratio(sRock, tK.c, 0.8), DS: N = flatOnly(ratio(sSnow, tS.c, 0.7));

  // ---- grass / earth
  const meadowN = meadowGround(S, SS, xz, cav, macro, macro2, cover, paint, flatK), ground: N = meadowN.color, dirtMask: N = meadowN.bare;

  // ---- rock on slopes / cliff faces, with strata bands
  // the face breaks out where the rock stands proud of the turf, and on bare crests
  const rockAmt: N = hblend(ss(S.lava || S.hour ? 0.1 : 0.16, S.lava ? 0.32 : S.hour ? 0.3 : 0.44, slope.add(rt.x.sub(0.5).mul(0.2))).max(ss(0.9, 2.2, cav.negate()).mul(ss(0.06, 0.2, slope)).mul(0.55)), meadowN.h, tK.h, 0.1)
    .max(ss(30, 44, P.y.add(rt.x.mul(8))).mul(ss(0.08, 0.25, slope)));
  // strata: discrete layers (each with its own tint), dark crevices between, warped by broad noise
  // fade strata detail out where it would alias (far mountains)
  const strataAA: N = float(1).sub(ss(0.12, 0.45, fwidth(P.y.div(1.7))));
  // strata contrast also fades with camera distance: far gorge walls read as soft rock, not stair-steps
  const strataNear: N = ss(150, 55, camDist).mul(0.65).add(0.35);
  const cliff: N = ss(0.45, 0.75, slope).mul(strataAA).mul(strataNear);
  const strataPhase: N = P.y.add(rt.x.sub(0.5).mul(6)).add(rt2.x.mul(0.6)).div(1.7);
  const layerId: N = strataPhase.floor();
  const lf: N = strataPhase.fract();
  const tint: N = hash(layerId.add(seed * 7.0));
  const tint2: N = hash(layerId.add(91.0 + seed));
  const crevice: N = ss(0.0, 0.35, lf).mul(ss(1.0, 0.75, lf));
  let rock: N = mix(col(S.rockDark), col(S.rock), mix(float(0.5), tint, strataAA.mul(ss(0.35, 0.65, slope).mul(0.75).add(0.25))).mul(0.55).add(rt2.x.mul(0.45)));
  rock = mix(rock, col(S.rockWarm), ss(0.6, 0.9, tint2).mul(0.6).mul(strataAA));
  // the canyon's sandstone lies in beds: cream, ochre and rust
  if (S.lava) rock = mix(rock, mix(mix(col(S.rockWarm), col(0xd2b083), ss(0.45, 0.7, tint)), col(0x9f6e4e), ss(0.72, 0.8, tint2)).mul(rt2.x.mul(0.3).add(0.8)), strataAA.mul(0.75));
  // high rock cools and lightens (alpine stone)
  rock = mix(rock, rock.mul(vec3(0.95, 1.0, 1.1)).mul(1.12), ss(20, 60, P.y));
  rock = rock.mul(mix(float(1), crevice.mul(0.25).add(0.75), cliff));
  rock = rock.mul(ss(0.0, 0.35, cracks).mul(0.15).add(0.85)).mul(DK);
  // lighter top lip of each ledge
  rock = rock.mul(ss(0.5, 0.75, lf).mul(ss(1.0, 0.8, lf)).mul(cliff).mul(0.1).add(1));
  // moss in the hollows of the stone, wherever it is not too steep to hold water
  if (S.id === 'barrows') rock = mix(rock, col(S.moss).mul(tK.h.mul(0.7).add(0.75)), ss(0.1, 0.3, nz(xz, 9, 1.4).x.sub(0.4).add(ss(0.62, 0.9, nrm.y).mul(0.3)).sub(tK.h.mul(0.45))).mul(0.8));
  // broken into blocks of very different sizes, each leaning its own way, so the sun picks out faces. The faces make the stone, not
  // the lines between them: those are thin, stop and start, and are missing over wide stretches. Even dark lines all over looked like dried
  // mud. None on flat ground, where earth lies over the rock
  const b1: N = nz(xz.add(vec2(det.sub(0.5), det2.sub(0.5)).mul(1.3)), 34, 0.6).toVar(), b2: N = nz(xz.add(det2.sub(0.5).mul(0.35)), 11, 1.9).toVar(), wide: N = nz(xz, 31, 2.7).x.toVar();
  const rnd = (v: N, k: number): N => fract(v.mul(k).add(0.37)), blocky: N = ss(0.08, 0.3, nrm.y).mul(ss(0.04, 0.14, slope)).toVar();
  const split: N = ss(-0.04, 0.04, rnd(b1.z, 9.3).add(wide.sub(0.5).mul(2.2)).sub(0.6)).toVar(); // broken small in some places, whole in others
  const joint: N = min(b1.y.mul(1.3), mix(float(1), b2.y, split)).add(tK.h.sub(0.5).mul(flatK).mul(0.05)).toVar();
  const open: N = ss(0.38, 0.58, nz(xz, 7, 0.9).x).mul(ss(0.7, 0.45, wide).mul(0.6).add(0.4)).mul(blocky).toVar();
  const lean: N = vec2(rnd(b1.z, 7.31), rnd(b1.z, 23.7)).sub(0.5).mul(1.15).add(vec2(rnd(b2.z, 7.31), rnd(b2.z, 23.7)).sub(0.5).mul(split.mul(0.9))).mul(blocky).toVar();
  const blockTone: N = rnd(b1.z, 41.3).mul(0.26).add(rnd(b2.z, 17.9).mul(split).mul(0.18)).add(0.78);
  rock = rock.mul(mix(vec3(1), mix(vec3(1.05, 1, 0.92), vec3(0.9, 1, 1.12), rnd(b1.z, 57.1)).mul(blockTone), blocky)).mul(ss(0.09, 0.015, joint).mul(open).mul(-0.55).add(1));
  if (S.id === 'barrows') rock = mix(rock, col(S.moss).mul(0.8), ss(0.13, 0.04, joint).mul(ss(0.45, 0.65, rt2.x)).mul(blocky).mul(0.6)); // moss in some joints
  const worn: N = ss(0, 0.2, joint), bevel: N = paint ? vec3(dFdx(worn).div(dFdx(xz.x)), 0, dFdy(worn).div(dFdy(xz.y))).mul(-0.22).clamp(-0.6, 0.6).mul(open.mul(0.45).add(blocky.mul(0.55))) : vec3(0); // rounded where they stand open
  const band: N = tint;
  // depth darkening into the gorge
  rock = rock.mul(mix(float(1), float(S.lava ? 0.85 : 0.4), ss(-2, CHASM_FLOOR, P.y)));

  let albedo: N = mix(ground, rock, rockAmt);
  // beyond the board no meadow: heath, the dark floor of the woods, and scree under the crags
  const beyond: N = max(abs(xz.x), abs(xz.y));
  if (S.id === 'barrows') {
    const hn: N = nz(xz, 67, 1.9).x.mul(0.6).add(rt.x.mul(0.4)), heath: N = mix(col(0x39402a), mix(col(0x5c4a35), col(0x6d5f3f), rt2.x), ss(0.4, 0.62, hn)).mul(det2.mul(0.5).add(0.72));
    const scree: N = ss(0.05, 0.2, slope.add(hn.sub(0.5).mul(0.22))).mul(float(1).sub(rockAmt)), wild: N = mix(heath, col(0x77726a).mul(rt2.x.mul(0.6).add(0.62)).mul(DK), scree.mul(0.85));
    albedo = mix(albedo, mix(wild, rock, rockAmt), ss(97, 116, beyond.add(rt.x.sub(0.5).mul(14))));
  }
  // non-lava gorges: everything darkens with depth so the walls recede into the abyss
  if (!S.lava) albedo = albedo.mul(mix(float(1), float(0.45), ss(-3, CHASM_FLOOR + 4, P.y)));

  // ---- road: cobbles, packed dirt, ruts, edges
  // road coverage from the continuous road-distance field (smooth, no per-cell stair-steps), ragged edge
  const edgeNoise: N = det.sub(0.5).mul(1.1).add(grain.sub(0.5).mul(0.45)).add(nz(xz, 1.9, 0.7).x.sub(0.5).mul(0.35));
  // crisp edge (~0.5 m ramp, small wobble) that lines up with post's kerb line at roadMask 0.5 (3.4 m)
  const rEdge: N = ss(3.4, 2.9, roadD.add(edgeNoise.mul(0.3))).max(roadMask.mul(ss(2.0, 3.2, roadD).oneMinus()));
  const pix: N = length(fwidth(xz)); // metres per pixel
  const road = oldRoad(paved(S), xz, roadD, ratio(sRock, tK.c, 0.75), tD, DD, S.snow > 0 ? { turf: col(S.snowColor).mul(DS), turfH: tS.h } : meadowN, paint, S.id === 'barrows', S.snow > 0);
  const packed: N = mix(col(S.road), col(S.roadDark), det2.mul(0.4)).mul(DD);
  const roadW: N = hblend(rEdge, meadowN.h, road.h, 0.12).mul(float(1).sub(rockAmt.mul(0.85)));
  const old = S.hour && S.id !== 'barrows' ? wornRoad(road, xz, roadD, tD.h, S.snow > 0) : null;
  // the land's own sand over it, darker where it is trodden in
  if (!(S.snow > 0)) albedo = mix(albedo, old ? mix(old.c, albedo.mul(ss(1.9, 3.3, roadD).mul(0.65).add(0.2)), old.blown) : road.c, roadW);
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
  const snowLine: N = ss(snowY, snowY + 14, P.y.add(det.mul(14)).add(rt.x.mul(8)).add(S.id === 'barrows' ? ss(-170, -330, xz.y).mul(24) : 0)); // the low range behind the castle passes for a high one far away
  // on the far peaks it lies on every shelf and runs down the gullies in streaks; the steep faces between are bare rock with a clear edge
  const gully: N = nz(vec2(xz.x.add(xz.y), P.y.mul(0.22)), 21, 0.6).x.sub(0.5);
  const peakFlat: N = ss(0.56, 0.66, nrm.y.add(gully.mul(0.5)).add(det.sub(0.5).mul(0.1)).add(P.y.sub(70).mul(0.0022).clamp(-0.05, 0.12)));
  // Snow lies as deep as wind and slope let it: thick in hollows and in the lee, blown thin on crests, and what stands higher
  // than it (tussocks, stones, ledges) looks out. Drifts run across the wind
  const wind: N = vec2(xz.x.mul(0.8).add(xz.y.mul(0.6)), xz.y.mul(0.8).sub(xz.x.mul(0.6)).mul(0.34)), drift: N = S.snow > 0 ? nz(wind, 13).x.mul(0.7).add(nz(wind, 4.1, 0.3).x.mul(0.3)) : float(0);
  const depth: N = nz(xz, 41, 0.8).x.sub(0.5).mul(1.4).add(0.6).add(drift.sub(0.5).mul(0.5)).add(cav.clamp(-1.5, 1.5).mul(0.2)).add(dot(nrm.xz, vec2(0.8, 0.6)).mul(0.7)).sub(slope.mul(1.5)).add(snowLine.mul(0.55));
  // where it thins out it still lies between the tussocks and stones, so a bare place has no hard border
  const under: N = mix(meadowN.h, tK.h, rockAmt), over: N = depth.sub(under.mul(0.55));
  const lies: N = S.snow > 0 ? ss(-0.05, 0.12, over).max(ss(-0.75, 0.0, over).mul(ss(0.72, 0.3, under)).mul(0.8)).mul(ss(0.42, 0.7, nrm.y)) : float(0);
  const snowAmt: N = (S.snow > 0 ? lies.mul(float(1).sub(rEdge.mul(0.8))) : peakFlat.mul(snowLine).mul(S.peakSnow))
    .mul(ss(-6, 0, P.y)).mul(float(1).sub(court.mul(0.5))).clamp(0, 1);
  let iced: N = float(0), snowCol: N = col(S.snowColor).mul(DS).mul(ss(-0.5, 1.5, cav.negate()).mul(0.1).add(0.9));
  if (S.snow > 0) {
    snowCol = snowCol.mul(mix(vec3(0.87, 0.93, 1.0), vec3(1.03, 1.02, 1), ss(0.3, 0.7, drift.sub(ss(0.2, 1.2, cav).mul(0.25)))));
    snowCol = snowCol.mul(mix(vec3(0.74, 0.85, 1.0), vec3(1), ss(0.0, 0.4, over))); // thin snow is bluer: its edge is a small slope away from the sun
    // meltwater frozen in the hollows: dark blue, with white cracks, swept bare here and there
    const ice: N = ss(0.2, 0.6, cav).mul(ss(0.9, 0.97, nrm.y)).mul(ss(0.42, 0.56, nz(xz, 23, 2.1).x)).mul(ss(4.2, 5.4, roadD));
    snowCol = mix(snowCol, frozen(xz, det), ice); iced = ice;
  }
  albedo = mix(albedo, snowCol, snowAmt);
  const swept: N = S.snow > 0 ? ss(3.35, 3.05, roadD.add(edgeNoise.mul(0.35))).mul(float(1).sub(rockAmt.mul(0.85))) : float(0);
  if (S.snow > 0) { // a road swept to dark slate between banks of ploughed snow, so foes clear 3:1 on it (tools/lightrender/road-tone.mts)
    const bank: N = ss(2.75, 3.1, roadD.add(edgeNoise.mul(0.5))).mul(ss(3.75, 3.2, roadD));
    // under an hour nobody has swept it: old snow lies over both edges and between the tracks, grey where it is trodden
    albedo = mix(albedo, old ? mix(old.c, snowCol.mul(ss(1.6, 3.3, roadD).mul(0.62).add(0.3)), old.blown) : mix(road.c, snowCol.mul(1.02), bank.mul(0.8)), swept);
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

  // ---- standing water: in the road's ruts, in level places of bare earth, and the frozen hollows. The baked ground lets the sky lie in it
  let water: N = float(0);
  if (S.id === 'barrows' && paint) {
    const stands: N = ss(0.975, 0.992, nrm.y).mul(ss(0.35, 0.8, dirtMask)).mul(ss(0.58, 0.44, tD.h)).mul(ss(0.48, 0.58, nz(xz, 13, 2.7).x)).mul(rEdge.oneMinus()).mul(court.oneMinus());
    albedo = albedo.mul(stands.mul(-0.5).add(1));
    albedo = albedo.mul(road.pool.mul(roadW).mul(-0.3).add(1));
    water = stands.max(road.pool.mul(roadW)).mul(plaza.oneMinus());
  }
  // ---- wetness near the gorge + baked cavity AO
  const wetAmt: N = wet.mul(float(1).sub(snowAmt.mul(0.8)));
  albedo = albedo.mul(mix(float(1), float(0.55), wetAmt));
  const ao: N = clamp(float(1).sub(cav.mul(0.16)), 0.42, 1.12);
  albedo = albedo.mul(ao);
  // contact shading by what stands here, and the light between the clouds
  // (drawn live, the ground has no picture to spare for it: an even light there)
  const sky: N = cover && paint ? texture(cover.shade, xz.div(MAP_HALF * 2).add(0.5)) : vec4(0, cover ? 0.75 : CLOUDED, 0, 0);
  albedo = albedo.mul(mix(vec3(1), vec3(0.4, 0.42, 0.48), sky.x)).mul(mix(vec3(...S.clouded), vec3(...S.sunny), sky.y));

  m.colorNode = albedo;
  m.roughnessNode = mix(mix(float(0.92), float(0.86), rockAmt), float(0.6), wetAmt.mul(0.7).mul(float(1).sub(rockAmt))).sub(snowAmt.mul(0.04)).sub(rEdge.mul(0.05));

  // scan normals (world space, UDN): planar layers on the ground, triplanar on rock; strength fades with
  // the pixel footprint so the relief never turns into stipple at gameplay range
  const tn = (t: N): N => vec3(t.x, 0, t.y.negate()).mul(flatK);
  let dn: N = tn(meadowN.t);
  dn = mix(dn, road.t.mul(flatK), roadW);
  dn = mix(dn, tn(tK.dn.xz.mul(vec2(1, -1))).mul(0.7), court.max(plaza)); // flagstones: rock, not the road's setts
  dn = mix(dn, (paint ? tK.dn.mul(flatK.mul(0.85).add(0.15)) : tK.dn).add(vec3(lean.x, 0, lean.y)).add(bevel), rockAmt);
  dn = mix(dn, tn(tS.t).mul(0.6).add(S.snow > 0 && paint ? vec3(dFdx(drift).div(dFdx(xz.x)), 0, dFdy(drift).div(dFdy(xz.y))).mul(-0.5).clamp(-0.25, 0.25) : vec3(0)), snowAmt);
  const nStr: N = float(1).sub(pixW.sub(0.03).div(0.12).clamp(0, 1).mul(0.7)).mul(float(1).sub(ss(40, 140, camDist).mul(0.6)));
  const nW: N = nrm.add(dn.mul(nStr).mul(0.9)).normalize();

  // ---- emissive: abyss glow on gorge walls, lava cracks
  const depthGlow: N = pow(ss(-3, CHASM_FLOOR + 1, P.y), float(2.2));
  let emi: N = col(S.wallGlow).mul(depthGlow).mul(S.abyssIntensity * 0.55).mul(band.mul(0.5).add(0.6));
  let heatOut: N = water.max(iced.mul(snowAmt).mul(0.6)); // no lava in these lands: its place in the picture says where water stands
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
  return { color: frameRoad(m.colorNode, roadMask.max(plaza), roadD, S.id), rough: m.roughnessNode, emissive: emi, normal: nW, road: rEdge.max(plaza), heat: heatOut, bare: S.snow > 0 ? float(1).sub(snowAmt) : dirtMask.max(rockAmt).clamp(0, 1) };
}

/**
 * Frozen water: dark and clear, with cracks that are sharp in the middle and milky round it, the same cracks once more, fainter and
 * to the side, as if deeper down, and rafts of trapped bubbles. (What makes ice look deep: gokayfem/glsl-studies, "Spruce ice lake", MIT)
 */
function frozen(xz: N, drift: N): N {
  const far = (d: N, w: number): N => exp(d.div(-w)), a: N = nz(xz, 31, 0.6).y, b: N = nz(xz, 12.5, 1.9).y, deep: N = nz(xz.add(vec2(0.42, 0.3)), 31, 0.6).y;
  const cracks: N = far(a, 0.018).mul(0.75).add(far(a, 0.12).mul(0.22)).add(far(b, 0.03).mul(0.3)).add(far(deep, 0.06).mul(0.2)).min(1);
  const bubbles: N = ss(0.5, 0.75, nz(xz, 3.4, 0.9).y).mul(ss(0.52, 0.66, nz(xz, 19, 2.6).x)).mul(0.22);
  return mix(mix(col(0x2c5468), col(0x5b93ab), drift.mul(0.7).add(0.1)), col(0xc6dbe6), cracks.add(bubbles).min(1));
}

/** Photoshop's overlay: a fine pattern breaks up the edge of a mask and leaves its 0 and its 1 alone (Andersson, Frostbite 2007) */
const overlay = (m: N, by: N): N => select(m.lessThan(0.5), m.mul(by).mul(2), float(1).sub(float(1).sub(m).mul(float(1).sub(by)).mul(2))).clamp(0, 1);

/**
 * Grassland. Where each ground lies comes from `cover` (cover.ts); the scans' own height decides, blade by blade and stone by
 * stone, which one shows in between.
 */
function meadowGround(S: BiomeStyle, SS: GroundSet, xz: N, cav: N, macro: N, macro2: N, cover: Cover | undefined, paint: boolean, flat: N): { color: N; bare: N; t: N; h: N; turf: N; turfH: N } {
  // a scan's pattern over the palette's colour: mostly its light and dark, a third of its own hues
  const rel = (sf: Surf, c: N, k: number): N => { const m = MEAN[sf.id], l: N = dot(c, LUMA).div(m[0] * 0.2126 + m[1] * 0.7152 + m[2] * 0.0722); return mix(vec3(1), mix(vec3(l), c.div(vec3(m[0], m[1], m[2])), 0.35), flat.mul(k)); };
  const sG = surf(...SS.ground), sD = surf(...SS.dirt), full = !!cover && paint; // drawn live, stones and litter are made of the earth's scan (see above)
  const sS = full ? surf(...SS.stones!) : sD, sL = full ? surf(...SS.litter!) : sD;
  const g = hexTile(sG, xz, 1), tuft = hexTile({ ...sG, size: sG.size * 4.5 }, xz, 2), d = hexTile(sD, xz, 3), st = full ? hexTile(sS, xz, 4) : d, l = full ? hexTile(sL, xz, 5) : d;
  const inside: N = ss(100, 97, max(abs(xz.x), abs(xz.y)));
  const cv: N = (cover ? texture(cover.tex, xz.add(vec2(nz(xz, 9.3, 2.2).x, nz(xz, 9.3, 0.6).x).sub(0.5).mul(5)).add(vec2(nz(xz, 2.9, 1.2).x, nz(xz, 2.9, 2.9).x).sub(0.5).mul(1.6)).div(MAP_HALF * 2).add(0.5)) as N : vec4(0, 0, 0, 0)).mul(inside);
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
  lay(overlay(cv.y, rough), mix(col(S.rockDark), col(S.rock), ss(0.2, 0.8, st.h)).mul(S.lava && S.hour ? vec3(1.02, 1.16, 1.02) : vec3(1)).mul(rel(sS, st.c, S.hour ? 0.85 : 0.6)), st.h, st.t, 0.1);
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
function roadLine(mask: N, biome: BiomeStyle['id'], over = (rgb: N): N => rgb): N {
  const G = GRADES[biome], w: N = fwidth(mask).mul(1.3).add(0.004);
  const line: N = float(1).sub(smoothstep(float(0), w, abs(mask.sub(0.5))));
  return vec4(over(mix((output as N).rgb, col(G.roadLineColor), line.mul(G.roadLine))), (output as N).a);
}

/** The ground worked out anew for every pixel of every frame: what is shown when it cannot be baked, and ?terrain=full. */
export function buildTerrainMaterial(style: BiomeStyle, seed: number, hubs: Hub[] = [], cover?: Cover): THREE.MeshStandardNodeMaterial {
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
export function buildBakedMaterial(style: BiomeStyle, b: BakedGround, half: number, x = 0, z = 0, rich = true): THREE.MeshLambertNodeMaterial {
  const m = new THREE.MeshLambertNodeMaterial();
  m.name = 'terrain-baked';
  const S = style, P: N = positionWorld, xz: N = P.xz, at: N = xz.sub(vec2(x, z)).div(half * 2).add(0.5), SS = SETS[S.id] ?? SETS.barrows;
  // the painting smears down steep faces: there only its broad colours are taken, and the stone is laid on below
  const A: N = (texture(b.look, at) as N).bias(ss(0.86, 0.62, (normalWorldGeometry as N).y).mul(groundDetail).mul(S.hour ? 3.5 : 0)), B: N = texture(b.form, at);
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
      const g: N = read(b.grain.turf, (SS.top ?? SS.ground)[1]), e: N = read(b.grain.earth, SS.dirt[1]), bare: N = B.z.mul(2).min(1);
      const k: N = mix(mix(g.z, e.z, bare), e.w, A.a).mul(2.5), way: N = mix(g.xy, e.xy, bare.max(A.a)).mul(2).sub(1), amt: N = near.mul(wall.oneMinus());
      c.mulAssign(mix(vec3(1), mix(vec3(k), vec3(k.pow(0.9), k, k.pow(1.25)), bare.max(A.a).oneMinus()), amt.mul(0.5))); // lit blades are yellower, the shade between them bluer
      bump.addAssign(vec3(way.x, 0, way.y.negate()).mul(amt.mul(A.a.mul(-0.6).add(0.9))));
    });
    If(face.greaterThan(0.01), () => {
      const size = SS.rock[1], at: N = abs(n.x).div(abs(n.x).add(abs(n.z)).add(1e-3)), side: N = ss(0.4, 0.6, at).toVar(), k: N = float(0).toVar();
      const beds: N = ss(0.6, 0.3, up).mul(S.hour ? 0.95 : 0.7).add(S.hour ? 0.05 : 0.3).toVar(); // the scan lies in beds: right on a cliff, wood grain on a slope
      If(side.lessThan(0.99), () => {
        const r: N = (texture(b.grain.rock, vec2(P.x, P.y.negate()).div(size)) as N).grad(vec2(dx.x, dx.y.negate()).div(size), vec2(dy.x, dy.y.negate()).div(size)).toVar();
        k.addAssign(r.z.mul(side.oneMinus())); bump.addAssign(vec3(r.x.mul(2).sub(1), r.y.mul(2).sub(1), 0).mul(side.oneMinus().mul(face).mul(beds)));
      });
      If(side.greaterThan(0.01), () => {
        const r: N = (texture(b.grain.rock, vec2(P.z, P.y.negate()).div(size)) as N).grad(vec2(dx.z, dx.y.negate()).div(size), vec2(dy.z, dy.y.negate()).div(size)).toVar();
        k.addAssign(r.z.mul(side)); bump.addAssign(vec3(0, r.y.mul(2).sub(1), r.x.mul(2).sub(1)).mul(side.mul(face).mul(beds)));
      });
      // on a slope that is no cliff the same scan is laid on much larger, from the side: a few wide cracks, and ledges that run across it. Fine lines there would shimmer; far off, and on Low, there is none
      const sheer: N = ss(0.5, 0.32, up).toVar(), lies: N = wall.mul(rich ? ss(0.3, 0.9, near) : 0).mul(B.z.mul(2).min(1)).toVar();
      If(lies.greaterThan(0.01), () => {
        const big = size * 4.6, east: N = side.greaterThan(0.5), l: N = (texture(b.grain.rock, select(east, P.zy, P.xy).div(big)) as N).grad(select(east, dx.zy, dx.xy).div(big), select(east, dy.zy, dy.xy).div(big)).toVar();
        c.mulAssign(mix(float(1), l.z.mul(2.5), lies.mul(0.85)));
        // on a sheer face the rock lies in beds: hard and pale, soft and dark, none level, each as thick as it likes. No picture is read for them
        const bed: N = P.y.add(l.w.sub(0.5).mul(1.8)).add(sin(P.x.mul(0.07).add(P.z.mul(0.05))).mul(1.6)).toVar(), hard: N = ss(-0.25, 0.3, sin(bed.mul(1.7)).add(sin(bed.mul(0.63).add(1.3)).mul(0.7)));
        c.mulAssign(mix(float(1), mix(vec3(0.6, 0.62, 0.66), vec3(2.1, 2, 1.82), hard), lies.mul(sheer).mul(ss(0.25, 0.6, l.w).mul(0.6).add(0.4))));
        // moss, or what else grows there, on the ledges that face up
        if (!(S.snow > 0) && !S.lava) c.assign(mix(c, col(S.moss).mul(l.z.mul(1.6).add(0.5)), ss(0.5, 0.66, l.w).mul(ss(0.5, 0.75, up)).mul(lies).mul(0.6)));
        bump.addAssign(vec3(0, l.y.mul(2).sub(1).mul(-0.9), 0).mul(lies));
      });
      c.mulAssign(mix(float(1), k.mul(2.5).pow(S.hour ? 1.4 : 1), face.mul(beds).mul(0.8)));
    });
    n.assign(n.add(bump).normalize());
    return c;
  })();
  let emi: N = col(S.wallGlow).mul(pow(ss(-3, CHASM_FLOOR + 1, P.y), float(2.2))).mul(S.abyssIntensity * 0.55 * 0.85);
  if (rich && S.hour && !(S.lavaCracks > 0)) { // the sky lies in standing water, the more the flatter one looks at it; nothing is read for it
    const w: N = ss(0.4, 0.75, B.z.mul(2).sub(1)), up: N = (cameraPosition as N).sub(P).normalize().y.clamp(0, 1), f: N = float(1).sub(up).pow(3).mul(0.75).add(0.15);
    emi = emi.add(mix(col(S.skyHorizon), mix(col(S.skyZenith), col(S.cloudShadow), 0.5).mul(1.5), ss(0.05, 0.45, up)).mul(w.mul(f)).mul(1 / S.exposure));
  }
  if (S.lavaCracks > 0) {
    const hot: N = B.z.mul(2).sub(1).max(0), heat: N = hot.mul(hot), pulse: N = sin(envTime.mul(1.3).add(P.x.mul(0.21)).add(P.z.mul(0.17))).mul(0.25).add(0.85);
    emi = emi.add(mix(col(0xff3a08), col(0xffb040), ss(0.55, 1, heat)).mul(heat).mul(pulse).mul(3 * S.lavaCracks))
      .add(col(0x1a1412).mul(0.9)).add(col(0x3a2016).mul(ss(-4, CHASM_FLOOR + 2, P.y)).mul(0.9));
  }
  const E = applyGroundLayers({ color: c, rough: float(0.9), emissive: emi, normal: n, road: A.a });
  m.colorNode = E.color; (m as N).emissiveNode = E.emissive;
  m.normalNode = (cameraViewMatrix as N).mul(vec4(E.normal, 0)).xyz.normalize();
  m.outputNode = roadLine(B.w, S.id, noBuildOver); // not on the live ground above: it already reads as many pictures as a browser allows
  return m;
}
