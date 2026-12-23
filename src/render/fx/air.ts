// The air above burning, frozen, poisoned ... ground: every kind of ground has a dome of weather over it that monsters wade in.
//
// One picture of the whole board, a texel per metre and a slice per kind, says how deep inside such ground a place lies and how
// strong it is there. Fields of the towers and the cells the elements write (sim/surface.ts) are both drawn into it, so what
// touches flows together, and the drawn area is the area that works. Over it lie up to three sheets of 2 m tiles, one above the
// other: each corner reads the picture and rises to a dome, each pixel reads the noise a few times. A monster stands between
// the sheets, so its legs are deep in it and its head looks out, without any depth test of our own.
// Three thin layers whatever the number of fields, one draw call, and nothing is drawn where nothing lies.
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { crowdSun } from '../horde/crowdlight';
import { fxNoiseTexture } from './noise';
import { puffTexture } from './puffs';
import { flatAt, follows, land, landHeight, levelWith } from './land';
import { floorAt } from '../../sim/map';
import { InstPool } from '../horde/pool';
import { seen } from './view';
import { addGain, ss } from './tslutil';
import { might } from './might';

type N = any;
const { Fn, If, abs, attribute, cameraPosition, clamp, dot, float, fract, fwidth, length, log2, max, mix, normalize, positionGeometry, pow, texture, uniform, uniformArray, varying, varyingProperty, vec2, vec3, vec4, renderGroup } = TSL as N;

/** the first seven are GROUND of patches.ts */
export const AIR = { BURN: 0, ICE: 1, STATIC: 2, GRAVITY: 3, VENOM: 4, ARCANE: 5, GOLD: 6, STEAM: 7, CENSER: 8 } as const;
const KINDS = 9, SIDE = 200, HALF = SIDE / 2, TILE = 2, TILES = SIDE / TILE;
/** metres the picture can tell apart: from 1 m outside to 5 m inside */
const OUT = 1, SPAN = 6, UNIT = 255 / SPAN;
/** height of the dome over a wide field in metres, how far from the border it is full, how much it heaves; what is not here has no weather */
const SHAPE: Record<number, [number, number, number]> = {
  [AIR.BURN]: [3.6, 1.7, 0.6], [AIR.ICE]: [0.9, 1.1, 0.3], [AIR.STATIC]: [3, 1.9, 0.3], [AIR.GRAVITY]: [2.9, 2.8, 0.2], [AIR.VENOM]: [2.3, 1.7, 0.55],
  [AIR.ARCANE]: [2.6, 1.6, 0.3], [AIR.GOLD]: [1.5, 1.5, 0.3], [AIR.STEAM]: [3.8, 1.6, 0.8], [AIR.CENSER]: [2.2, 1.6, 0.5],
};
/**
 * What the billows are made of. dark: in the folds, low and high: the lit side near the ground and on top, glow: light that comes through them from
 * below. cover: how much the lowest and the highest sheet hide. thin: how torn those two are, 0 closed .. 1 shreds. flow: outwards, below 0 inwards and round.
 */
interface Look { dark: number[]; low: number[]; high: number[]; glow: number[]; cover: [number, number]; thin: [number, number]; flow: number }
const LOOKS: Look[] = [
  { dark: [0.006, 0.004, 0.004], low: [0.12, 0.06, 0.03], high: [0.1, 0.092, 0.088], glow: [2.2, 0.5, 0.05], cover: [0.3, 0.62], thin: [0.3, 0.72], flow: 0.7 }, // smoke over the flames, embers under it
  { dark: [0.03, 0.08, 0.13], low: [0.16, 0.26, 0.36], high: [0.5, 0.63, 0.74], glow: [0.03, 0.1, 0.16], cover: [0.56, 0.4], thin: [0.3, 0.66], flow: 1.5 }, // cold fog that runs off
  { dark: [0.008, 0.012, 0.04], low: [0.05, 0.07, 0.2], high: [0.1, 0.13, 0.3], glow: [0.3, 0.5, 2], cover: [0.42, 0.34], thin: [0.3, 0.66], flow: 0.4 }, // a small storm cloud, lit from inside
  { dark: [0.002, 0, 0.006], low: [0.05, 0.02, 0.11], high: [0.1, 0.05, 0.2], glow: [0.5, 0.16, 1.5], cover: [0.72, 0.4], thin: [0.2, 0.66], flow: -1.7 }, // drawn round and in
  { dark: [0.006, 0.014, 0.004], low: [0.045, 0.075, 0.022], high: [0.17, 0.22, 0.085], glow: [0.62, 1.25, 0.03], cover: [0.6, 0.5], thin: [0.34, 0.62], flow: 1.8 }, // murky, torn, runs off low: the pool under it is what shines
  { dark: [0.03, 0.004, 0.06], low: [0.2, 0.05, 0.32], high: [0.4, 0.14, 0.5], glow: [1, 0.25, 1.6], cover: [0.4, 0.26], thin: [0.35, 0.7], flow: -0.5 },
  { dark: [0.1, 0.045, 0.004], low: [0.55, 0.32, 0.04], high: [0.95, 0.68, 0.18], glow: [1.3, 0.7, 0.08], cover: [0.4, 0.3], thin: [0.3, 0.66], flow: 0.5 },
  { dark: [0.05, 0.065, 0.08], low: [0.2, 0.23, 0.26], high: [0.42, 0.46, 0.5], glow: [0.03, 0.05, 0.06], cover: [0.42, 0.36], thin: [0.24, 0.6], flow: 1 },
  { dark: [0.05, 0.04, 0.06], low: [0.3, 0.27, 0.32], high: [0.55, 0.5, 0.55], glow: [0.1, 0.04, 0.12], cover: [0.6, 0.6], thin: [0.15, 0.5], flow: 0.6 },
];
/** how much air and light is left in the middle of a field, by kind: 1 as much as at its edge */
const MIDDLE = [0.7, 0.12, 0.45, 0.8, 0.25, 0.6, 0.6, 0.45, 0.8];
/** per metre of the board: the place it looks at in the 2 m grid; per cell: the metres that look at it */
export interface Bend { x: Float32Array; z: Float32Array; from: Uint32Array; list: Uint32Array }
/** the element ground adds its cells here, once it is there (elements/groundfx.ts) */
export const groundAir: { add: ((a: Air) => void) | null } = { add: null };
/** how high the sheets lie in the dome */
const SHEET = [0.24, 0.6, 1];
/** seconds between two drawings of the picture, a little under two frames */
const REDRAW = 0.03;
/** metres (from 1 m outside) at which something begins to show */
const SHOW = 0.5;

export class Air {
  readonly pool: InstPool;
  readonly bytes = new Uint8Array(SIDE * SIDE * KINDS * 2);
  readonly pic = new THREE.DataArrayTexture(this.bytes, SIDE, SIDE, KINDS);
  private uTime = uniform(0).setGroup(renderGroup);
  private touched: number[] = []; private inUse = 0; private told = 0;
  /** this frame draws the picture anew. Weather creeps: every other frame of sixty a second is plenty, between them only the camera counts */
  private fresh = true; private drawnAt = -1;
  private tileOn = new Uint8Array(TILES * TILES * KINDS); private tiles: number[] = []; private tileY = new Float32Array(TILES * TILES * KINDS);
  private F = new Float32Array(2); private shown: number[] = [];
  /** sheets drawn: 3; 2 when the card is slow, 1 when the board is full */
  sheets = 3;
  /** a full board: only what is known by its air keeps it (cold fog, the pull, steam, smoke), one sheet over the inner part of a field, the smaller the more there are. 0 off .. 1 */
  set thrifty(v: number) { const on = v > 0; this.inset = on ? 0.6 + v : 0; this.uInset.value = this.inset; if (on) this.sheets = 1; }
  private inset = 0; private uInset = uniform(0).setGroup(renderGroup);
  private skip(kind: number): boolean { return !SHAPE[kind] || (this.inset > 0 && kind !== AIR.ICE && kind !== AIR.GRAVITY && kind !== AIR.STEAM && kind !== AIR.CENSER); }

  constructor() {
    this.pic.format = THREE.RGFormat; this.pic.type = THREE.UnsignedByteType; this.pic.magFilter = this.pic.minFilter = THREE.LinearFilter; this.pic.generateMipmaps = false; this.pic.needsUpdate = true; this.pic.name = 'fx-air';
    const g = new THREE.PlaneGeometry(1, 1, TILE, TILE); g.rotateX(-Math.PI / 2); g.translate(0.5, 0, 0.5); g.deleteAttribute('uv'); g.deleteAttribute('normal');
    this.pool = new InstPool(g, ['aA', 'aB'], this.material(), 128);
    this.pool.mesh.name = 'fx-air'; this.pool.mesh.renderOrder = 12; this.pool.mesh.visible = false;
  }

  begin(time: number): void {
    this.uTime.value = time;
    this.fresh = time <= this.drawnAt || time - this.drawnAt > REDRAW;
    if (!this.fresh) return;
    this.drawnAt = time; this.inUse = 0;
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
    if (v < UNIT * (SHOW + this.inset)) return;
    const x = i >> 1, z = j >> 1, l = i % TILE === 0 && x > 0 ? 1 : 0, r = i % TILE === TILE - 1 && x < TILES - 1 ? 1 : 0, u = j % TILE === 0 && z > 0 ? 1 : 0, d = j % TILE === TILE - 1 && z < TILES - 1 ? 1 : 0;
    for (let b = -u; b <= d; b++) for (let a = -l; a <= r; a++) {
      const k = (kind * TILES + z + b) * TILES + x + a;
      if (!this.tileOn[k]) { this.tileOn[k] = level ? 2 : 1; this.tiles.push(k); this.tileY[k] = y; }
    }
  }

  /** a round field. env: 0..1, it shrinks away from the border as it dies; power: 1 as usual, up to 2 */
  disc(kind: number, x: number, y: number, z: number, r: number, env: number, power = 1): void {
    if (!this.fresh || env <= 0.02 || this.skip(kind)) return;
    this.inUse |= 1 << kind; follows(x, y, z, r, this.F, 0);
    const level = this.F[0] === 0, p = Math.min(255, power * 127), R = r + OUT, j1 = Math.min(SIDE - 2, Math.floor(z + R + HALF));
    for (let j = Math.max(1, Math.floor(z - R + HALF)); j <= j1; j++) {
      const b = j + 0.5 - HALF - z, left = R * R - b * b; if (left <= 0) continue;
      // only the part of the row that the circle covers
      const a = Math.sqrt(left), i1 = Math.min(SIDE - 2, Math.ceil(x + a + HALF - 0.5) - 1);
      for (let i = Math.max(1, Math.floor(x - a + HALF - 0.5) + 1); i <= i1; i++) {
        const c = i + 0.5 - HALF - x, far = Math.sqrt(b * b + c * c), on = !land.map ? 1 : flatAt(x + c, z + b) * levelWith(floorAt(land.map, x + c, z + b, y) - y, far); // it does not hang down a bank
        if (on > 0.05) this.put(kind, i, j, Math.min(SPAN, R - far) * env * on * UNIT, p, y, level);
      }
    }
  }

  /**
   * A layer of the element ground: `v` holds 0..1 per 2 m cell, `n` cells a side; `y`: height of the floor in a cell.
   * The ground shader bends its cells with noise so that no square shows; `bend` says where each metre really looks.
   */
  cells(kind: number, v: Float32Array, n: number, live: readonly number[], y: (k: number) => number, bend: Bend, power = 1): void {
    if (!this.fresh || this.skip(kind)) return;
    this.inUse |= 1 << kind;
    for (const k of live) {
      if (v[k] < 0.02) continue;
      const h = y(k), cx = k % n, cz = (k / n) | 0; follows(cx * 2 + 1 - HALF, h, cz * 2 + 1 - HALF, 2, this.F, 0);
      const level = this.F[0] === 0;
      for (let e = bend.from[k]; e < bend.from[k + 1]; e++) {
        const f = bend.list[e], gx = bend.x[f] - 0.5, gz = bend.z[f] - 0.5, i = Math.floor(gx), j = Math.floor(gz), a = gx - i, b = gz - j; if (i < 1 || j < 1 || i >= n - 2 || j >= n - 2) continue;
        const o = j * n + i, m = (flatAt((f % SIDE) + 0.5 - HALF, ((f / SIDE) | 0) + 0.5 - HALF)) * (v[o] * (1 - a) + v[o + 1] * a) * (1 - b) + (v[o + n] * (1 - a) + v[o + n + 1] * a) * b;
        this.put(kind, f % SIDE, (f / SIDE) | 0, Math.max(0, 0.25 + m * 2.6) * UNIT, power * 127, h, level);
      }
    }
  }

  end(): void {
    const p = this.pool; p.count = 0;
    const send = this.fresh ? this.inUse | this.told : 0; // only the slices that something lies in, or lay in last time
    if (send) { this.told = this.inUse; for (let k = 0; k < KINDS; k++) if (send >> k & 1) this.pic.addLayerUpdate(k); this.pic.needsUpdate = true; }
    const S = this.tiles, shown = this.shown; shown.length = 0;
    for (const k of S) { const x = (k % TILES) * TILE - HALF, z = (Math.floor(k / TILES) % TILES) * TILE - HALF; if (seen(x + TILE / 2, this.tileY[k], z + TILE / 2, TILE)) shown.push(k); }
    const n = shown.length > 900 ? 1 : this.sheets; // half the picture under it: one sheet
    for (let s = 3 - n; s < 3; s++) for (const k of shown) { // all of the lowest sheet first
      if (!p.ensure(p.count)) break;
      const D = p.data, o = p.count++ * 8;
      D[o] = (k % TILES) * TILE - HALF; D[o + 1] = this.tileY[k]; D[o + 2] = (Math.floor(k / TILES) % TILES) * TILE - HALF; D[o + 3] = Math.floor(k / (TILES * TILES));
      D[o + 4] = n === 3 ? SHEET[s] : n === 1 ? 0.55 : s === 2 ? 0.9 : 0.36; D[o + 5] = this.tileOn[k] === 1 ? 1 : 0; D[o + 6] = might; D[o + 7] = n === 3 ? 1 : n === 1 ? 1.5 : 1.35;
    }
    p.commit();
  }

  private material(): THREE.NodeMaterial {
    const A: N = attribute('aA', 'vec4'), B: N = attribute('aB', 'vec4'), t: N = this.uTime;
    const shapes: N = uniformArray(Array.from({ length: KINDS }, (_, k) => new THREE.Vector3(...(SHAPE[k] ?? [0, 1, 0]))), 'vec3');
    const col3 = (k: 'dark' | 'low' | 'high' | 'glow'): N => uniformArray(LOOKS.map((l) => new THREE.Vector3(...(l[k] as [number, number, number]))), 'vec3');
    const DARK = col3('dark'), LOW = col3('low'), HIGH = col3('high'), GLOW = col3('glow'), HOW: N = uniformArray(LOOKS.map((l) => new THREE.Vector4(l.cover[0], l.cover[1], l.thin[0], l.thin[1])), 'vec4'), FLOW: N = uniformArray(LOOKS.map((l) => l.flow), 'float');
    const MID: N = uniformArray(MIDDLE, 'float');
    const nz = (p: N): N => texture(fxNoiseTexture(), p.div(16)).level(float(0)).mul(2).sub(1);
    /** x: metres inside, y: strength */
    const read = (w: N, kind: N): N => texture(this.pic, w.add(HALF).div(SIDE)).depth(kind.add(0.5).toInt()).level(float(0)).xy.mul(vec2(SPAN, 2)).sub(vec2(OUT, 0));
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
      const w: N = at.xz, pix: N = length(fwidth(w)).toVar(), q: N = read(w, kindF).toVar(), d: N = q.x.sub(this.uInset), out: N = vec4(0).toVar();
      If(d.greaterThan(-0.46), () => {
        const V: N = normalize(cameraPosition.sub(at)), nn: N = normalize(vN).toVar(), sun: N = crowdSun.dir;
        // two copies that take turns, each carried outwards from the middle: the stuff pours over the border for ever
        const a0 = fract(t.mul(0.24)), b0 = fract(a0.add(0.5)), turn = abs(a0.mul(2).sub(1)), wind = vec2(t.mul(0.045), t.mul(-0.03)), foot = pix;
        const puff = (p: N, size: number): N => texture(puffTexture(), p.div(size)).level(max(log2(foot.mul(256 / size)).add(0.6), 0.8));
        const p = w.add(lay.mul(vec2(3.7, 1.9))).add(wind).toVar(), K: N = kindF.add(0.5).toInt().toVar(), how: N = HOW.element(K).toVar(), fl: N = FLOW.element(K).toVar(), o = vF.mul(fl).add(vec2(vF.y.negate(), vF.x).mul(fl.min(0).mul(1.2))).toVar();
        const big = mix(puff(p.sub(o.mul(a0)), 8.7), puff(p.sub(o.mul(b0)).add(vec2(2.3, 3.9)), 8.7), turn).toVar();
        const small = puff(p.mul(1.13).sub(o.mul(0.4)).add(vec2(t.mul(0.13), t.mul(0.21))), 4.3).toVar();
        const h = big.x.mul(0.76).add(small.x.mul(0.24)).toVar();
        const nb = normalize(vec3(nn.x.mul(0.8).sub(big.y.sub(0.5).mul(2.4)).sub(small.y.sub(0.5).mul(0.6)), 0.75, nn.z.mul(0.8).sub(big.z.sub(0.5).mul(2.4)).sub(small.z.sub(0.5).mul(0.6)))).toVar();
        const fold = ss(0.1, 0.7, h).toVar(), day = clamp(dot(nb, sun).mul(0.75).add(0.25), 0, 1).mul(fold.mul(0.75).add(0.25)).toVar();
        // lit billows, dark in the folds, with light from the ground where they are thin
        const th = mix(how.z, how.w, lay), dens = ss(th, th.add(0.22), h.mul(0.6).add(big.w.mul(0.4))).toVar();
        const hem = mix(ss(-0.75, 0.35, d.add(h.mul(0.7)).sub(0.3)), ss(0, 1, d.add(h.mul(0.8)).sub(0.45)), ss(0.2, 0.6, lay)).mul(ss(-0.45, -0.2, d)).toVar();
        const core = mix(float(1), MID.element(K), ss(0.45, 1.5, d)).toVar(); // the middle stays dark and clear, so whoever stands in it can be seen
        const slant = ss(0.02, 0.4, dot(nn, V)); // no hard outline where the sheet turns away
        const a = dens.mul(hem).mul(mix(how.x, how.y, lay)).mul(few).mul(slant).mul(q.y.mul(0.35).add(0.65)).mul(wild.mul(0.3).add(0.7)).mul(core).min(0.94).toVar();
        const light = crowdSun.sun.mul(day.mul(1.15)).add(mix(crowdSun.earth, crowdSun.sky, nb.y.mul(0.5).add(0.5)).mul(fold.mul(0.7).add(0.3))).div(Math.PI);
        const col = mix(DARK.element(K), mix(LOW.element(K), HIGH.element(K), lay), fold).mul(light).add(GLOW.element(K).mul(fold.oneMinus()).mul(0.28)).mul(core);
        const glow = GLOW.element(K).mul(ss(0.55, 0.2, h)).mul(ss(0.5, 0.15, lay)).mul(ss(0, 1, d)).mul(0.5).mul(core);
        out.assign(vec4(col.mul(a).add(glow.mul(addGain).mul(hem).mul(wild)), a));
      });
      return out;
    })();
    return m;
  }
  dispose(): void { this.pic.dispose(); this.pool.mesh.geometry.dispose(); (this.pool.mesh.material as THREE.Material).dispose(); }
}
