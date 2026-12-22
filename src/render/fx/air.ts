// The air above burning, frozen, poisoned ... ground: every kind of ground has a dome of weather over it that monsters wade in.
//
// One picture of the whole board, a texel per metre and a slice per kind, says how deep inside such ground a place lies and how
// strong it is there. Fields of the towers and the cells the elements write (sim/surface.ts) are both drawn into it, so what
// touches flows together, and the drawn area is the area that works. Over it lie up to three sheets of 4 m tiles, one above the
// other: each corner reads the picture and rises to a dome, each pixel reads the noise a few times. A monster stands between
// the sheets, so its legs are deep in it and its head looks out, without any depth test of our own.
// Three thin layers whatever the number of fields, one draw call, and nothing is drawn where nothing lies.
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { crowdSun } from '../horde/crowdlight';
import { fxNoiseTexture } from './noise';
import { puffTexture } from './puffs';
import { follows, landHeight } from './land';
import { InstPool } from '../horde/pool';
import { seen } from './view';
import { addGain, ss } from './tslutil';
import { might } from './might';

type N = any;
const { Fn, If, abs, attribute, cameraPosition, clamp, dot, float, fract, fwidth, length, log2, max, mix, normalize, positionGeometry, pow, texture, uniform, uniformArray, varying, varyingProperty, vec2, vec3, vec4, renderGroup } = TSL as N;

/** the first seven are GROUND of patches.ts */
export const AIR = { BURN: 0, ICE: 1, STATIC: 2, GRAVITY: 3, VENOM: 4, ARCANE: 5, GOLD: 6, STEAM: 7 } as const;
const KINDS = 8, SIDE = 200, HALF = SIDE / 2, TILE = 4, TILES = SIDE / TILE;
/** metres the picture can tell apart: from 1 m outside to 5 m inside */
const OUT = 1, SPAN = 6, UNIT = 255 / SPAN;
/** height of the dome over a wide field in metres, how far from the border it is full, how much it heaves; what is not here has no weather */
const SHAPE: Record<number, [number, number, number]> = { [AIR.VENOM]: [2.5, 2.2, 0.5] };
/** per metre of the board: the place it looks at in the 2 m grid; per cell: the metres that look at it */
export interface Bend { x: Float32Array; z: Float32Array; from: Uint32Array; list: Uint32Array }
/** the element ground adds its cells here, once it is there (elements/groundfx.ts) */
export const groundAir: { add: ((a: Air) => void) | null } = { add: null };
/** how high the sheets lie in the dome */
const SHEET = [0.24, 0.6, 1];

export class Air {
  readonly pool: InstPool;
  readonly bytes = new Uint8Array(SIDE * SIDE * KINDS * 2);
  readonly pic = new THREE.DataTexture(this.bytes, SIDE, SIDE * KINDS, THREE.RGFormat, THREE.UnsignedByteType);
  private uTime = uniform(0).setGroup(renderGroup);
  private touched: number[] = []; private wasEmpty = true;
  private tileOn = new Uint8Array(TILES * TILES * KINDS); private tiles: number[] = []; private tileY = new Float32Array(TILES * TILES * KINDS);
  private F = new Float32Array(2);
  /** sheets drawn: 3, or 2 when the card is slow or the board is full */
  sheets = 3;

  constructor() {
    this.pic.magFilter = this.pic.minFilter = THREE.LinearFilter; this.pic.generateMipmaps = false; this.pic.needsUpdate = true; this.pic.name = 'fx-air';
    const g = new THREE.PlaneGeometry(1, 1, TILE, TILE); g.rotateX(-Math.PI / 2); g.translate(0.5, 0, 0.5); g.deleteAttribute('uv'); g.deleteAttribute('normal');
    this.pool = new InstPool(g, ['aA', 'aB'], this.material(), 128);
    this.pool.mesh.name = 'fx-air'; this.pool.mesh.renderOrder = 12; this.pool.mesh.visible = false;
  }

  begin(time: number): void {
    this.uTime.value = time;
    for (const o of this.touched) this.bytes[o] = this.bytes[o + 1] = 0;
    for (const k of this.tiles) this.tileOn[k] = 0;
    this.touched.length = this.tiles.length = 0;
  }

  private put(kind: number, i: number, j: number, v: number, p: number, y: number, level: boolean): void {
    const o = ((kind * SIDE + j) * SIDE + i) * 2, B = this.bytes, was = B[o];
    if (!was) this.touched.push(o);
    // where two overlap it is deeper and stronger; the border stays where it was
    const both = Math.min(was, v) - UNIT * OUT;
    B[o] = Math.min(255, Math.max(was, v) + (both > 0 ? both * 0.25 : 0));
    B[o + 1] = Math.min(255, Math.max(B[o + 1], p) + (both > 0 ? 14 : 0));
    if (v < UNIT * 0.2) return;
    const x = Math.floor(i / TILE), z = Math.floor(j / TILE), l = i % TILE === 0 && x > 0 ? 1 : 0, r = i % TILE === TILE - 1 && x < TILES - 1 ? 1 : 0, u = j % TILE === 0 && z > 0 ? 1 : 0, d = j % TILE === TILE - 1 && z < TILES - 1 ? 1 : 0;
    for (let b = -u; b <= d; b++) for (let a = -l; a <= r; a++) {
      const k = (kind * TILES + z + b) * TILES + x + a;
      if (!this.tileOn[k]) { this.tileOn[k] = level ? 2 : 1; this.tiles.push(k); this.tileY[k] = y; }
    }
  }

  /** a round field. env: 0..1, it shrinks away from the border as it dies; power: 1 as usual, up to 2 */
  disc(kind: number, x: number, y: number, z: number, r: number, env: number, power = 1): void {
    if (!SHAPE[kind] || env <= 0.02) return;
    follows(x, y, z, r, this.F, 0);
    const level = this.F[0] === 0, p = Math.min(255, power * 127), i1 = Math.min(SIDE - 2, Math.floor(x + r + OUT + HALF)), j1 = Math.min(SIDE - 2, Math.floor(z + r + OUT + HALF));
    for (let j = Math.max(1, Math.floor(z - r - OUT + HALF)); j <= j1; j++) for (let i = Math.max(1, Math.floor(x - r - OUT + HALF)); i <= i1; i++) {
      const d = Math.min(SPAN - OUT, r - Math.hypot(i + 0.5 - HALF - x, j + 0.5 - HALF - z));
      if (d > -OUT) this.put(kind, i, j, (d + OUT) * env * UNIT, p, y, level);
    }
  }

  /**
   * A layer of the element ground: `v` holds 0..1 per 2 m cell, `n` cells a side; `y`: height of the floor in a cell.
   * The ground shader bends its cells with noise so that no square shows; `bend` says where each metre really looks.
   */
  cells(kind: number, v: Float32Array, n: number, live: readonly number[], y: (k: number) => number, bend: Bend, power = 1): void {
    if (!SHAPE[kind]) return;
    for (const k of live) {
      if (v[k] < 0.02) continue;
      const h = y(k), cx = k % n, cz = (k / n) | 0; follows(cx * 2 + 1 - HALF, h, cz * 2 + 1 - HALF, 2, this.F, 0);
      const level = this.F[0] === 0;
      for (let e = bend.from[k]; e < bend.from[k + 1]; e++) {
        const f = bend.list[e], gx = bend.x[f] - 0.5, gz = bend.z[f] - 0.5, i = Math.floor(gx), j = Math.floor(gz), a = gx - i, b = gz - j; if (i < 1 || j < 1 || i >= n - 2 || j >= n - 2) continue;
        const o = j * n + i, m = (v[o] * (1 - a) + v[o + 1] * a) * (1 - b) + (v[o + n] * (1 - a) + v[o + n + 1] * a) * b;
        this.put(kind, f % SIDE, (f / SIDE) | 0, Math.max(0, 0.25 + m * 2.6) * UNIT, power * 127, h, level);
      }
    }
  }

  end(): void {
    const p = this.pool; p.count = 0;
    if (this.touched.length || !this.wasEmpty) this.pic.needsUpdate = true;
    this.wasEmpty = !this.touched.length;
    const S = this.tiles, shown: number[] = [];
    for (const k of S) { const x = (k % TILES) * TILE - HALF, z = (Math.floor(k / TILES) % TILES) * TILE - HALF; if (seen(x + 2, this.tileY[k], z + 2, 4)) shown.push(k); }
    const n = this.sheets;
    for (let s = 3 - n; s < 3; s++) for (const k of shown) { // all of the lowest sheet first
      if (!p.ensure(p.count)) break;
      const D = p.data, o = p.count++ * 8;
      D[o] = (k % TILES) * TILE - HALF; D[o + 1] = this.tileY[k]; D[o + 2] = (Math.floor(k / TILES) % TILES) * TILE - HALF; D[o + 3] = Math.floor(k / (TILES * TILES));
      D[o + 4] = n === 3 ? SHEET[s] : s === 2 ? 0.9 : 0.36; D[o + 5] = this.tileOn[k] === 1 ? 1 : 0; D[o + 6] = might; D[o + 7] = n === 3 ? 1 : 1.35;
    }
    p.commit();
  }

  private material(): THREE.NodeMaterial {
    const A: N = attribute('aA', 'vec4'), B: N = attribute('aB', 'vec4'), t: N = this.uTime;
    const shapes: N = uniformArray(Array.from({ length: KINDS }, (_, k) => new THREE.Vector3(...(SHAPE[k] ?? [0, 1, 0]))), 'vec3');
    const nz = (p: N): N => texture(fxNoiseTexture(), p.div(16)).level(float(0)).mul(2).sub(1);
    /** x: metres inside, y: strength */
    const read = (w: N, kind: N): N => texture(this.pic, vec2(w.x.add(HALF).div(SIDE), clamp(w.y.add(HALF), 0.5, SIDE - 0.5).add(kind.mul(SIDE)).div(SIDE * KINDS))).level(float(0)).xy.mul(vec2(SPAN, 2)).sub(vec2(OUT, 0));
    const m = new THREE.NodeMaterial();
    m.transparent = true; m.depthWrite = false; m.side = THREE.DoubleSide; m.forceSinglePass = true;
    m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor;
    m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
    const kindF: N = varying(A.w), lay: N = varying(B.x), wild: N = varying(B.z), few: N = varying(B.w), vN: N = varyingProperty('vec3', 'vAirN'), vF: N = varyingProperty('vec2', 'vAirF'), at: N = varyingProperty('vec3', 'vAirP');
    m.positionNode = Fn(() => {
      const w: N = A.xz.add((positionGeometry as N).xz.mul(TILE)).toVar(), K: N = shapes.element(A.w.add(0.5).toInt()).toVar();
      const rise = (q: N): N => { const c = clamp(q.x.add(0.1).div(K.y), 0, 1); return pow(c.mul(float(2).sub(c)), 0.5).mul(K.x).mul(q.y.mul(0.65).add(0.35)); };
      const q0 = read(w, A.w).toVar(), qx = read(w.add(vec2(0.8, 0)), A.w).toVar(), qz = read(w.add(vec2(0, 0.8)), A.w).toVar();
      const h0 = rise(q0).toVar(), hx = rise(qx), hz = rise(qz);
      const n0 = nz(w.mul(0.42).add(vec2(t.mul(0.35), t.mul(-0.27)))).toVar();
      const g = mix(A.y, landHeight(w.x, w.y), B.y);
      const y = g.add(h0.mul(B.x).mul(float(1).add(n0.x.mul(K.z)).add(B.z.sub(1).mul(0.55)))).add(0.07);
      vN.assign(vec3(h0.sub(hx).mul(1.25), 1, h0.sub(hz).mul(1.25)));
      vF.assign(vec2(q0.x.sub(qx.x), q0.x.sub(qz.x)).mul(1.25)); // the way out
      const p = vec3(w.x, y, w.y).toVar(); at.assign(p);
      return p.add(normalize(cameraPosition.sub(p)).mul(0.25));
    })();
    m.fragmentNode = Fn(() => {
      const w: N = at.xz, pix: N = length(fwidth(w)).toVar(), q: N = read(w, kindF).toVar(), d: N = q.x, out: N = vec4(0).toVar();
      If(d.greaterThan(-0.9), () => {
        const V: N = normalize(cameraPosition.sub(at)), nn: N = normalize(vN).toVar(), sun: N = crowdSun.dir;
        // two copies that take turns, each carried outwards from the middle: the stuff pours over the border for ever
        const a0 = fract(t.mul(0.24)), b0 = fract(a0.add(0.5)), turn = abs(a0.mul(2).sub(1)), wind = vec2(t.mul(0.045), t.mul(-0.03)), foot = pix;
        const puff = (p: N, size: number): N => texture(puffTexture(), p.div(size)).level(max(log2(foot.mul(256 / size)).add(0.6), 0.8));
        const p = w.add(lay.mul(vec2(3.7, 1.9))).add(wind).toVar(), o = vF.mul(0.9).toVar();
        const big = mix(puff(p.sub(o.mul(a0)), 8.7), puff(p.sub(o.mul(b0)).add(vec2(2.3, 3.9)), 8.7), turn).toVar();
        const small = puff(p.mul(1.13).sub(o.mul(0.4)).add(vec2(t.mul(0.13), t.mul(0.21))), 4.3).toVar();
        const h = big.x.mul(0.76).add(small.x.mul(0.24)).toVar();
        const nb = normalize(vec3(nn.x.mul(0.8).sub(big.y.sub(0.5).mul(2.4)).sub(small.y.sub(0.5).mul(0.6)), 0.75, nn.z.mul(0.8).sub(big.z.sub(0.5).mul(2.4)).sub(small.z.sub(0.5).mul(0.6)))).toVar();
        const fold = ss(0.1, 0.7, h).toVar(), day = clamp(dot(nb, sun).mul(0.75).add(0.25), 0, 1).mul(fold.mul(0.75).add(0.25)).toVar();
        // poison: heavy yellow-green billows, dark in the folds, a sour glow from the pool where they are thin
        const th = mix(float(0.06), float(0.6), lay), dens = ss(th, th.add(0.22), h.mul(0.6).add(big.w.mul(0.4))).toVar();
        const hem = mix(ss(-0.75, 0.35, d.add(h.mul(0.7)).sub(0.3)), ss(0, 1, d.add(h.mul(0.8)).sub(0.45)), ss(0.2, 0.6, lay)).mul(ss(-0.85, -0.6, d)).toVar();
        const slant = ss(0.02, 0.4, dot(nn, V)); // no hard outline where the sheet turns away
        const a = dens.mul(hem).mul(mix(float(0.7), float(0.62), lay)).mul(few).mul(slant).mul(q.y.mul(0.35).add(0.65)).mul(wild.mul(0.3).add(0.7)).min(0.92).toVar();
        const light = crowdSun.sun.mul(day.mul(1.15)).add(mix(crowdSun.earth, crowdSun.sky, nb.y.mul(0.5).add(0.5)).mul(fold.mul(0.7).add(0.3))).div(Math.PI);
        const col = mix(vec3(0.02, 0.085, 0.004), mix(vec3(0.26, 0.5, 0.03), vec3(0.62, 0.74, 0.1), lay), fold).mul(light).add(vec3(0.1, 0.2, 0.004).mul(fold.oneMinus()).mul(0.6));
        const glow = vec3(0.2, 0.46, 0.015).mul(ss(0.55, 0.2, h)).mul(ss(0.5, 0.15, lay)).mul(ss(0, 1, d)).mul(0.5);
        out.assign(vec4(col.mul(a).add(glow.mul(addGain).mul(hem).mul(wild)), a));
      });
      return out;
    })();
    return m;
  }
  dispose(): void { this.pic.dispose(); this.pool.mesh.geometry.dispose(); (this.pool.mesh.material as THREE.Material).dispose(); }
}
