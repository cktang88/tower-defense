// The element ground: what the sim's 100 x 100 surface grid (src/sim/surface.ts) looks like.
//
// GroundLayers eases every cell towards its state and packs the lot into two 100 x 100 RGBA8 textures; the terrain and
// bridge materials read them through applyGroundLayers(). The shader reads the grid with a smooth (B-spline)
// filter at a noise-warped position, so nothing on the ground shows a 2 m square.
//
//   A: r fire   g ice   b water  a plague
//   B: r burnt  g fog   b something lies near (GroundLayers.stir)  a smoke (Censer-bearers)
//
// The corpse layer (setLayer(CORPSE, ...)) is kept on the processor only: nothing draws it from the picture.
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { SOOT } from '../fx/soot';
import { SURF, SURF_N, type Surface } from '../../sim/surface';
import { MAP_HALF, CHASM_FLOOR, roadAt, type MapData } from '../../sim/map';
import { getNoiseTexture } from '../environment/noiseTex';
import { ss } from '../fx/tslutil';
import { landFlat } from '../fx/land';
import { hex } from '../fx/palette';
import { fxNoiseTexture } from '../fx/noise';
import type { Bend } from '../fx/air';

type N = any;
// TSL typings are too loose for this many mixed swizzles: use the untyped namespace
const {
  Fn, If, uniform, texture, vec2, vec3, vec4, mat4, float, mix, abs, sin, pow, exp, max, min, length, fwidth, log2, dot, saturate, mat2, fract, floor,
  cameraPosition, positionWorld, normalWorldGeometry, normalViewGeometry, cameraViewMatrix,
} = TSL as N;
const CELLS = SURF_N * SURF_N;
const c3 = (h: number): N => vec3(...hex(h));

/** clock of every element effect (world seconds, stops when the game is paused) */
export const elementTime: N = uniform(0).setGroup(TSL.renderGroup);
/** 1 while any cell holds something: the ground shader skips the whole block otherwise */
const groundLive: N = uniform(0);

const mkTex = (): THREE.DataTexture => {
  const t = new THREE.DataTexture(new Uint8Array(CELLS * 4), SURF_N, SURF_N, THREE.RGBAFormat);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.generateMipmaps = false; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true;
  return t;
};
export const texA = mkTex(), texB = mkTex();

export const FIRE = 0, ICE = 1, WATER = 2, PLAGUE = 3, BURNT = 4, FOG = 5, CORPSE = 6, SMOKE = 7;
const LAYERS = 8;
/** cells: the ragged warp of the shader moves a read by 1.2 at most, its smooth filter looks 2 further */
const REACH = 4;
/** what is left of a layer off the road */
const SMOULDER = 0.14;
/** seconds to appear and to fade, per layer */
const UP = [0.18, 0.3, 0.25, 0.45, 0.5, 0.35, 0.4, 0.3], DOWN = [0.55, 0.9, 1.4, 0.9, SOOT.secs, 1.0, 1.5, 0.45];

export class GroundLayers {
  /** eased value of every cell, 0..1: v[layer][cell] */
  readonly v = Array.from({ length: LAYERS }, () => new Float32Array(CELLS));
  private goal = Array.from({ length: LAYERS }, () => new Float32Array(CELLS));
  private on = new Uint8Array(CELLS);
  /** 1 on the road and a step beside it, 0 where nobody walks: fire that ran off through the grass there shows as scorched ground with embers, so that it buries neither the road nor the fight */
  readonly way = new Float32Array(CELLS).fill(1);
  setMap(map: MapData): void {
    for (let k = 0; k < CELLS; k++) {
      const x = (k % SURF_N + 0.5) * 2 - MAP_HALF, z = (((k / SURF_N) | 0) + 0.5) * 2 - MAP_HALF; let w = roadAt(map, x, z);
      for (let a = 0; a < 8; a++) w = Math.max(w, roadAt(map, x + Math.cos(a * 0.7854) * 1.6, z + Math.sin(a * 0.7854) * 1.6));
      this.way[k] = w;
    }
  }
  /** how high fire stands on a cell: none where it only smoulders */
  blaze(k: number): number { return Math.max(0, (this.v[FIRE][k] - SMOULDER) / (1 - SMOULDER)); }
  /** cells holding anything (the sprites iterate this) */
  readonly live: number[] = [];
  /** milliseconds the last update took */
  ms = 0;

  private wake(k: number) { if (!this.on[k]) { this.on[k] = 1; this.live.push(k); this.stir(k, 1); } }

  /** how many live cells lie within REACH of each; the picture has a one (B.z) where any does. The rest of the ground, most of the
   *  screen in a fight, sees with one read that nothing lies there, instead of working out fifteen */
  private round = new Uint8Array(CELLS);
  private stir(k: number, by: 1 | -1): void {
    const cx = k % SURF_N, cz = (k / SURF_N) | 0, D = texB.image.data as Uint8Array, x1 = Math.min(SURF_N - 1, cx + REACH);
    for (let z = Math.max(0, cz - REACH); z <= Math.min(SURF_N - 1, cz + REACH); z++) for (let x = Math.max(0, cx - REACH); x <= x1; x++) {
      const q = z * SURF_N + x, n = this.round[q] += by; if (n === 0 || (n === 1 && by > 0)) { D[q * 4 + 2] = n ? 255 : 0; this.moved = true; }
    }
  }
  private moved = false;

  /** set the target of an extra layer (0..1); the cell eases to it and the textures upload by themselves */
  setLayer(layer: number, k: number, value: number) { this.goal[layer][k] = value; if (value > 0) this.wake(k); }

  clear() {
    for (const k of this.live) { this.on[k] = 0; for (let l = 0; l < LAYERS; l++) this.v[l][k] = this.goal[l][k] = 0; }
    this.live.length = 0; this.round.fill(0);
    (texA.image.data as Uint8Array).fill(0); (texB.image.data as Uint8Array).fill(0);
    texA.needsUpdate = texB.needsUpdate = true; groundLive.value = 0;
  }

  private due = 0; private odd = false;
  /** every other frame, with the time of both: things here fade over a good part of a second */
  update(S: Surface, dt: number) {
    this.due += dt; this.odd = !this.odd; if (this.odd && this.due < 0.03 && this.live.length) { this.ms = 0; return; }
    dt = this.due; this.due = 0;
    const t0 = performance.now();
    const G = this.goal, V = this.v, L = this.live;
    for (const k of S.active) this.wake(k);
    // smoke is a state: a cell is smoked while its stamp is this tick's
    const sm = S.smoke, tick = S.smokeTick;
    if (S.smokeCells > 0) for (let k = 0; k < CELLS; k++) if (sm[k] === tick) this.wake(k);
    if (!L.length) { groundLive.value = 0; this.ms = 0; return; }
    const A = texA.image.data as Uint8Array, B = texB.image.data as Uint8Array;
    let w = 0, changed = false;
    for (let a = 0; a < L.length; a++) {
      const k = L[a], kind = S.kind[k];
      const f = Math.min(1, 0.25 + S.life[k]); // a surface about to end thins out over its last second
      const way = this.way[k];
      G[FIRE][k] = kind === SURF.FIRE ? f * (SMOULDER + (1 - SMOULDER) * way) : 0;
      G[ICE][k] = kind === SURF.ICE ? f * (SMOULDER + (1 - SMOULDER) * way) : 0; // hoarfrost off the road
      G[WATER][k] = kind === SURF.WATER ? f : 0;
      G[PLAGUE][k] = S.plagueT[k] > 0 ? 0.3 + 0.7 * way : 0;
      G[FOG][k] = S.fog[k] > 0 ? Math.min(1, S.fog[k]) : 0;
      G[SMOKE][k] = sm[k] === tick ? 1 : 0;
      G[BURNT][k] = kind === SURF.FIRE ? 1 : 0; // once the fire is out the char fades: the land is never black by the end of a wave
      let any = 0;
      for (let l = 0; l < LAYERS; l++) {
        const g = G[l][k], v = V[l][k];
        if (g === v) { any += v; continue; }
        const step = dt / (g > v ? UP[l] : DOWN[l]);
        const n = V[l][k] = g > v ? Math.min(g, v + step) : Math.max(g, v - step);
        any += n + g; changed = true;
        // the outermost cells stay empty in the picture: the land beyond the board repeats them, as strips to the horizon
        const cx = k % SURF_N, cz = (k / SURF_N) | 0; if (cx < 1 || cz < 1 || cx >= SURF_N - 1 || cz >= SURF_N - 1) continue;
        if (l !== CORPSE) (l < 4 ? A : B)[k * 4 + (l & 3)] = n * 255;
      }
      if (any > 0) L[w++] = k; else { this.on[k] = 0; this.stir(k, -1); }
    }
    L.length = w;
    groundLive.value = 1;
    if (changed || this.moved) texA.needsUpdate = texB.needsUpdate = true;
    this.moved = false;
    this.ms = performance.now() - t0;
  }
}

/** the one grid of the running game */
export const ground = new GroundLayers();
/** how burnt the ground is there, 0..1 */
export function burntAt(x: number, z: number): number { const i = Math.floor((x + MAP_HALF) / 2), j = Math.floor((z + MAP_HALF) / 2); return i < 0 || j < 0 || i >= SURF_N || j >= SURF_N ? 0 : ground.v[BURNT][j * SURF_N + i]; }

/** B-spline read of a grid texture at grid coordinates `g` (texels): four bilinear taps, no visible cells */
function smoothGrid(tex: THREE.Texture, g: N): N {
  const p = g.sub(0.5), i = floor(p), f = fract(p);
  const f2 = f.mul(f), f3 = f2.mul(f), o = float(1).sub(f);
  const w0 = o.mul(o).mul(o).div(6), w1 = f3.mul(3).sub(f2.mul(6)).add(4).div(6), w3 = f3.div(6);
  const w2 = float(1).sub(w0).sub(w1).sub(w3);
  const s0 = w0.add(w1), s1 = w2.add(w3);
  const a = i.sub(0.5).add(w1.div(s0)), b = i.add(1.5).add(w3.div(s1));
  const at = (x: N, y: N): N => texture(tex, vec2(x, y).div(SURF_N)).level(0);
  return at(a.x, a.y).mul(s0.x).add(at(b.x, a.y).mul(s1.x)).mul(s0.y).add(at(a.x, b.y).mul(s0.x).add(at(b.x, b.y).mul(s1.x)).mul(s1.y));
}

/** where every metre of the board looks in the grid: `warp` of the ground shader below, worked out once on the CPU for what floats above it */
const bent: (Bend | undefined)[] = [];
/** straight: without the warp, for the layers that are read so (plague) */
export function groundBend(straight = false): Bend {
  const had = bent[+straight]; if (had) return had;
  const job = bendJob(straight); let r = job.next(); while (!r.done) r = job.next();
  return r.value;
}
/** the same in slices of about a millisecond: whole it takes 75 ms, which fell into the first seconds of the first wave with anything floating (load/steps.ts) */
export function* bendJob(straight = false): Generator<undefined, Bend, undefined> {
  const had = bent[+straight]; if (had) return had;
  const tex = getNoiseTexture(), D = tex.image.data as Uint16Array, W = tex.image.width, half = THREE.DataUtils.fromHalfFloat, S = 200;
  const nz = (x: number, z: number, s: number, rot: number, c: number): number => {
    const co = Math.cos(rot), si = Math.sin(rot), u = ((co * x + si * z) / s) * W - 0.5, v = ((co * z - si * x) / s) * W - 0.5, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
    const at = (p: number, q: number): number => half(D[(((q % W) + W) % W * W + ((p % W) + W) % W) * 4 + c]);
    return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
  };
  const bendBy = straight ? 0 : 3, x = new Float32Array(S * S), z = new Float32Array(S * S), from = new Uint32Array(CELLS + 1), cell = new Int32Array(S * S);
  for (let j = 0; j < S; j++) { if (j % 4 === 3) yield; for (let i = 0; i < S; i++) {
    const f = j * S + i, px = i + 0.5 - MAP_HALF, pz = j + 0.5 - MAP_HALF;
    x[f] = (px + (nz(px, pz, 13, 0.4, 0) + nz(px, pz, 4.6, 1.1, 3) * 0.5 - 0.75) * bendBy + MAP_HALF) / 2;
    z[f] = (pz + (nz(px + 7.7, pz + 3.1, 13, 2, 0) + nz(px, pz, 4.6, 1.1, 0) * 0.5 - 0.75) * bendBy + MAP_HALF) / 2;
    const cx = Math.floor(x[f]), cz = Math.floor(z[f]); cell[f] = cx < 0 || cz < 0 || cx >= SURF_N || cz >= SURF_N ? -1 : cz * SURF_N + cx;
    if (cell[f] >= 0) from[cell[f] + 1]++;
  } }
  for (let k = 0; k < CELLS; k++) from[k + 1] += from[k];
  const list = new Uint32Array(from[CELLS]), at = from.slice();
  for (let f = 0; f < S * S; f++) if (cell[f] >= 0) list[at[cell[f]]++] = f;
  return (bent[+straight] = { x, z, from, list });
}

export interface GroundIn {
  /** ground colour, roughness, emissive and world normal before the elements touch it */
  color: N; rough: N; emissive: N; normal: N;
  /** 0..1: how much this pixel is road; effects stay thinner there so the road keeps its shape */
  road: N;
  /** a bridge: the land under it does not count */
  deck?: boolean;
}

/** 1 on flat land, 0 on a bank, read at the corners: the terrain's pixels have no texture to spare */
const onFlat = (): N => TSL.varying(landFlat(positionWorld.x, positionWorld.z));

/** Lay the element layers over a ground material's colour, roughness, emissive and world-space normal. */
export function applyGroundLayers(o: GroundIn): { color: N; rough: N; emissive: N; normal: N } {
  const P: N = positionWorld, xz: N = P.xz, T: N = elementTime;
  const pix: N = length(fwidth(xz)).max(1e-3);
  const level: N = o.deck ? null : onFlat();
  const M: N = Fn(() => {
    // assigned, not `toVar(input)`: that is built where it is first read, which would be inside the branch below, and
    // every pixel outside the branch would then be black
    const col: N = vec3(0).toVar(), rough: N = float(0).toVar(), emi: N = vec3(0).toVar(), nrm: N = vec3(0, 1, 0).toVar();
    col.assign(o.color); rough.assign(o.rough); emi.assign(o.emissive); nrm.assign(o.normal);
    const rd: N = saturate(o.road).toVar(), pixV = pix.toVar();
    // the gorge floor under a bridge shares its cells with the deck: nothing lands down there
    const near: N = float(0).toVar();
    If(groundLive.greaterThan(0.5).and(P.y.greaterThan(CHASM_FLOOR + 8)), () => { near.assign((texture(texB, xz.add(MAP_HALF).div(MAP_HALF * 2)) as N).level(0).z); });
    If(near.greaterThan(0.01), () => {
      const nz = (p: N, s: number, rot = 0): N => { // explicit mip: we are inside a branch
        const q = rot ? mat2(Math.cos(rot), -Math.sin(rot), Math.sin(rot), Math.cos(rot)).mul(p.div(s)) : p.div(s);
        return texture(getNoiseTexture(), q).level(max(log2(pixV.mul(512 / s)), 0));
      };
      const big: N = nz(xz, 13, 0.4).toVar(), mid: N = nz(xz, 4.6, 1.1).toVar();
      const warp = vec2(big.x.add(mid.w.mul(0.5)), nz(xz.add(vec2(7.7, 3.1)), 13, 2.0).x.add(mid.x.mul(0.5))).sub(0.75).mul(3); // at most two metres off the cell that burns, mostly less than one
      const g = xz.add(warp).add(MAP_HALF).div((MAP_HALF * 2) / SURF_N).toVar();
      const A: N = smoothGrid(texA, g).toVar(), B: N = smoothGrid(texB, g).toVar();
      const fray = mid.x.sub(0.5).mul(0.3).add(mid.w.sub(0.5).mul(0.12)).toVar();
      const up = ss(0.35, 0.65, nrm.y).mul(o.deck ? 1 : level).toVar(); // none on banks
      const ragged = (v: N): N => v.add(fray.mul(ss(0.02, 0.2, v)));
      const mask = (v: N): N => ss(0.17, 0.27, ragged(v)).mul(up);
      const V = cameraPosition.sub(P).normalize().toVar();

      // ---- burnt: charcoal, blown ash and, while it is still hot, coals in the cracks
      If(B.x.add(A.x).greaterThan(0.01), () => {
        const b = max(B.x, A.x).toVar(), m = mask(b).toVar();
        const ash = ss(0.52, 0.72, big.w.mul(0.5).add(mid.x.mul(0.5)));
        const old = max(B.x, ss(0, 0.2, A.x)).toVar(), most = mix(float(SOOT.dark), float(SOOT.road), rd); // it only takes a share of the ground's own light, so the land and the road stay what they are
        const char = col.mul(mix(vec3(1.02, 1, 0.98), vec3(1.12, 1.12, 1.14), ash)).mul(float(1).sub(most));
        const singe = ss(0.05, 0.2, ragged(b)).mul(up).mul(float(1).sub(m)); // a browner, wider scorched rim
        col.assign(mix(col, col.mul(vec3(0.86, 0.78, 0.68)), singe.mul(old).mul(mix(float(1), float(0.5), rd))));
        col.assign(mix(col, char, m.mul(old)));
        rough.assign(mix(rough, float(0.97), m));
        const f = ss(0.22, 0.34, ragged(A.x)).mul(up).toVar();
        const vein = ss(0.42, 0.04, nz(xz, 6.2, 0.7).y);
        const flow = nz(xz.add(vec2(T.mul(0.35), T.mul(-0.22))), 5.3, 1.9).x;
        // it eats outward along its border; behind it the cracks still glow here and there, never as bright as a foe
        const front = ss(0.22, 0.34, ragged(A.x)).mul(ss(0.66, 0.36, ragged(A.x)));
        const heat = vein.mul(ss(0.42, 0.7, flow).mul(0.45).add(0.1)).add(front.mul(ss(0.3, 0.6, flow)).mul(0.5)).mul(f).mul(mix(float(1), float(0.3), rd)).toVar(); // low on the road: the paving and the feet on it stay in sight
        emi.addAssign(mix(vec3(0.75, 0.07, 0.008), vec3(1.55, 0.5, 0.06), ss(0.25, 0.8, heat)).mul(heat).mul(0.95));
        // off the road: embers that wake and die on charred ground
        const ember = ss(0.6, 0.74, nz(xz, 2.3, 0.5).w).mul(ss(0.4, 0.66, flow)).mul(ss(0.03, 0.12, A.x)).mul(up).mul(float(1).sub(f));
        emi.addAssign(vec3(0.95, 0.17, 0.02).mul(ember).mul(0.7));
      });

      // ---- plague: a boiling pool like the towers' (fx/patches.ts): moving light on its bed, a wet shine, foam along the shore
      // read straight, not through the ragged warp: slime creeps in round, slow lobes
      const sick = smoothGrid(texA, xz.add(MAP_HALF).div((MAP_HALF * 2) / SURF_N)).w.toVar();
      If(sick.greaterThan(0.01), () => {
        const sn = (p: N): N => texture(fxNoiseTexture(), p.div(16)).level(0).mul(2).sub(1);
        const l1 = sn(xz.mul(0.62).add(vec2(T.mul(0.05), T.mul(-0.03)))).toVar(), l2 = sn(xz.mul(1.5).sub(vec2(T.mul(0.06), T.mul(0.04)))).toVar();
        // the shore wanders a good metre off the cells, so that a block of them has no corners
        const l0 = sn(xz.mul(0.26).add(4)).toVar(), way = l0.yz.mul(1.5).add(l1.yz.mul(0.7)), pool = min(smoothGrid(texA, xz.add(way).add(MAP_HALF).div((MAP_HALF * 2) / SURF_N)).w, sick.mul(1.6)).toVar();
        const v = pool.add(l0.x.mul(0.34).add(l1.x.mul(0.26)).add(l2.x.mul(0.08)).mul(ss(0.02, 0.25, pool))).toVar(), m = ss(0.24, 0.29, v).mul(up).toVar(), deep = ss(0.3, 0.7, v).toVar();
        const lip = ss(0.24, 0.3, v).mul(ss(0.42, 0.32, v)); // it stands a little proud of the ground: a fat, bright lip
        const r1 = float(1).sub(abs(sn(xz.mul(0.75).add(vec2(T.mul(0.13), l1.y.mul(0.5)))).x)), r2 = float(1).sub(abs(sn(xz.mul(1.1).sub(vec2(T.mul(0.1), T.mul(0.12)))).x));
        const web = pow(saturate(r1.mul(r2)), 9);
        col.assign(mix(col, mix(vec3(0.03, 0.06, 0.006), vec3(0.004, 0.012, 0.003), deep), m.mul(0.96)));
        emi.addAssign(vec3(0.5, 0.95, 0.03).mul(web.mul(1.5).add(pow(lip, 2).mul(0.45))).mul(m));
        rough.assign(mix(rough, float(0.08), m));
        nrm.assign(nrm.add(vec3(l1.y.mul(0.22).add(l2.y.mul(0.22)), 0, l1.x.mul(0.22).add(l2.x.mul(0.22))).mul(m)).normalize());
      });

      // ---- water: a dark, rippling sheet that holds the sky
      If(A.z.greaterThan(0.01), () => {
        const m = mask(A.z).toVar();
        const r1 = nz(xz.add(T.mul(0.55)), 5.1, 0.3).toVar(), r2 = nz(xz.sub(vec2(T.mul(0.4), T.mul(-0.5))), 3.7, 1.8).toVar();
        nrm.assign(mix(nrm, vec3(r1.x.sub(r2.x).mul(0.5), 1, r1.w.sub(r2.w).mul(0.5)).normalize(), m));
        const fres = pow(float(1).sub(saturate(dot(nrm, V))), 3);
        col.assign(mix(col, col.mul(vec3(0.3, 0.42, 0.52)).add(vec3(0.006, 0.02, 0.035)), m.mul(0.92)));
        const spark = ss(0.6, 0.8, r1.x.add(r2.x).mul(0.5).add(r1.w.mul(0.2)));
        emi.addAssign(vec3(0.42, 0.56, 0.68).mul(fres.mul(0.6).add(spark.mul(0.35))).mul(m).mul(0.6));
        rough.assign(mix(rough, float(0.08), m));
      });

      // ---- ice: clear blue glaze, white cracks and a feathered rim of frost
      If(A.y.greaterThan(0.01), () => {
        const cr = nz(xz, 15, 0.9).toVar(), cr2 = nz(xz, 6.1, 2.2).toVar(), plate = nz(xz, 12, 2.7);
        // the sheet ends along straight-sided plates, not along noise: noise here reads as surf round a pond
        const v = A.y.add(plate.z.sub(0.5).mul(0.24).mul(ss(0.02, 0.2, A.y))).toVar();
        const m = ss(0.19, 0.225, v).mul(up).toVar();
        const crack = max(ss(0.09, 0.015, cr.y), ss(0.07, 0.01, cr2.y).mul(ss(0.45, 0.65, big.x)).mul(0.6));
        const deep = mix(c3(0x071c2a), c3(0x15394c), saturate(cr.z.mul(0.45).add(big.x.mul(0.7))));
        const rim = ss(0.31, 0.225, v).mul(m).toVar(); // a hand's breadth of rime on the lip
        // beyond it, hoarfrost creeps over the ground in thin needles that die out
        const needles = ss(0.5, 0.68, nz(xz.add(warp.mul(0.4)), 2.7, 0.6).w).mul(0.75).add(ss(0.56, 0.7, mid.w).mul(0.35));
        const creep = needles.mul(ss(0.03, 0.2, v)).mul(up).mul(float(1).sub(m));
        col.assign(mix(col, deep, m.mul(mix(float(0.92), float(0.82), rd))));
        col.assign(mix(col, c3(0xe4f6ff), max(crack.mul(0.5).mul(m), max(rim.mul(0.55), saturate(creep).mul(0.5)))));
        nrm.assign(mix(nrm, vec3(cr.z.sub(0.5).mul(0.22).add(mid.x.sub(0.5).mul(0.1)), 1, fract(cr.z.mul(7.3)).sub(0.5).mul(0.22)).normalize(), m.mul(0.85)));
        const fres = pow(float(1).sub(saturate(dot(nrm, V))), 2.5);
        // broad sky sheen that slides with the camera, one plate at a time
        const sheen = exp(abs(fract(cr.z.mul(3.1).add(dot(V.xz, vec2(1.6, 1.1)))).sub(0.5)).mul(-9));
        emi.addAssign(vec3(0.4, 0.62, 0.78).mul(fres.mul(0.45).add(sheen.mul(0.07))).mul(m).mul(float(1).sub(rim)));
        rough.assign(mix(rough, float(0.1), m.mul(float(1).sub(rim.mul(0.7)))));
      });

      // the road's edge shows through whatever lies on it (post draws its kerb on top)
      const kerb = rd.mul(float(1).sub(rd)).mul(4), cover = max(max(A.x, A.y), max(A.z, A.w));
      col.mulAssign(float(1).sub(kerb.mul(ss(0.1, 0.3, cover)).mul(0.45)));

      // ---- censer smoke: a cold violet shade with slow whorls and a dashed hem, so the hidden ground has an edge
      If(B.w.greaterThan(0.01), () => {
        const v = B.w.add(fray.mul(0.35)), m = ss(0.2, 0.45, v).mul(up).toVar();
        const wh = nz(xz.add(vec2(T.mul(0.5), T.mul(0.28))), 9.5, 0.8).x.add(nz(xz.sub(vec2(T.mul(0.3), T.mul(-0.4))), 6.1, 2.3).x).mul(0.5);
        col.assign(mix(col, mix(c3(0x2b2536), c3(0x6f6688), ss(0.35, 0.65, wh)), m.mul(0.5)));
        const hem = ss(0.16, 0.24, v).mul(ss(0.38, 0.28, v)).mul(up), dash = ss(0.42, 0.5, fract(xz.x.add(xz.y).mul(0.42).add(T.mul(0.25))));
        col.assign(mix(col, c3(0xb9a8e0), hem.mul(dash).mul(0.6)));
      });

    });
    return mat4(vec4(col, rough), vec4(emi, 1), vec4(nrm, 0), vec4(0, 0, 0, 1));
  })();
  const R: N = M.toVar();
  return { color: R.element(0).xyz, rough: R.element(0).w, emissive: R.element(1).xyz, normal: R.element(2).xyz };
}

/** the plain ground's version (render/health.ts): each element as a flat tint, so what lies where can still be read */
export function plainElements(color: N, up: N): { color: N; emissive: N } {
  const st = positionWorld.xz.add(MAP_HALF).div(MAP_HALF * 2), A: N = texture(texA, st), B: N = texture(texB, st);
  const on = groundLive.mul(ss(0.35, 0.65, up)).mul(onFlat()).mul(positionWorld.y.greaterThan(CHASM_FLOOR + 8).select(1, 0));
  const m = (v: N): N => ss(0.15, 0.45, v).mul(on);
  let c = mix(color, c3(0x2a2420), m(B.x).mul(0.8));
  c = mix(c, c3(0x5d6a12), m(A.w).mul(0.75)); c = mix(c, c3(0x1c3a4c), m(A.z).mul(0.8)); c = mix(c, c3(0x215671), m(A.y).mul(0.75)); c = mix(c, c3(0x4a4460), m(B.w).mul(0.5));
  // embers between dark clods, not one flat orange
  const glow: N = ss(0.42, 0.68, (texture(getNoiseTexture(), positionWorld.xz.div(9)) as N).x);
  return { color: mix(c, c3(0x1a120e), m(A.x).mul(0.8)), emissive: vec3(0.9, 0.2, 0.025).mul(m(A.x).mul(glow.mul(0.6).add(0.05))) };
}

/** Bridge decks: the same layers over a finished stone material, keeping its own bump. */
export function layElementsOnDeck(m: THREE.MeshStandardNodeMaterial): void {
  const bump: N = m.normalNode ?? normalViewGeometry;
  const E = applyGroundLayers({ color: m.colorNode, rough: m.roughnessNode, emissive: m.emissiveNode, normal: normalWorldGeometry, road: float(1), deck: true });
  m.colorNode = E.color; m.roughnessNode = E.rough; m.emissiveNode = E.emissive;
  m.normalNode = bump.add(cameraViewMatrix.mul(vec4(E.normal.sub(normalWorldGeometry), 0)).xyz).normalize();
}
