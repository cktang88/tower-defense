// What stands on the element ground: flames and steam (one instanced sprite draw), ice crystals and the bubbles of sick
// ground (one instanced mesh draw each); its vapour is fx/air.ts. Reads the eased cells of GroundLayers, so sprites grow and die with the ground
// under them. Cells outside the view cost one multiply-add test; past the caps every n-th cell is skipped by a stable
// hash, so a field of 5,000 burning cells thins out evenly instead of losing one side.
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { floorAt, heightAt, roadAt, CHASM_FLOOR, type MapData } from '../../sim/map';
import { SURF_N, cellX } from '../../sim/surface';
import { getNoiseTexture } from '../environment/noiseTex';
import { InstPool } from '../horde/pool';
import { ModelBuilder, shard, xf } from '../horde/geo';
import { alight } from '../fx/patches';
import { crowd } from '../horde/crowd';
import { flameColour, flameHeat, flipOn } from '../fx/flame';
import { ss, addGain, rim, pane } from '../fx/tslutil';
import { AIR, groundAir } from '../fx/air';
import { tall } from '../fx/view';
import { flatAt } from '../fx/land';
import { BOIL, BoilPool } from '../fx/boil';
import { elementTime, ground, groundBend, FIRE, ICE, PLAGUE, FOG, SMOKE, type GroundLayers } from './ground';

type N = any;
const {
  Fn, If, attribute, positionGeometry, normalGeometry, normalLocal, cameraPosition, uv, vec2, vec3, vec4, float, sin, cos, fract, abs, max, pow, exp, length,
  normalize, cross, mix, texture, dot, saturate, normalView, positionView, cameraWorldMatrix,
} = TSL as N;

export const G = { FLAME: 0, STEAM: 1 } as const;
/** the weather over each layer of the ground */
const WEATHER = [[AIR.BURN, FIRE], [AIR.ICE, ICE], [AIR.VENOM, PLAGUE], [AIR.STEAM, FOG], [AIR.CENSER, SMOKE]] as const;
/** cells drawn per kind before thinning */
const CAP = { fire: 520, fog: 90, plague: 70, ice: 420 };

export const hash01 = (a: number, b: number): number => {
  let x = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35);
  x ^= x >>> 15; x = Math.imul(x, 0x2c1b3c6d); x ^= x >>> 12;
  return (x >>> 0) / 4294967296;
};

export function spriteMaterial(): THREE.NodeMaterial {
  const iPos: N = attribute('iPos', 'vec4'), iSz: N = attribute('iSz', 'vec4'), T: N = elementTime;
  const m = new THREE.NodeMaterial();
  m.transparent = true; m.depthWrite = false; m.side = THREE.DoubleSide; m.forceSinglePass = true;
  // premultiplied "over": alpha 0 adds, alpha 1 covers
  m.blending = THREE.CustomBlending;
  m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor;
  m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  const P: N = iPos.xyz, seed: N = iPos.w, w: N = iSz.x, h: N = iSz.y, kind: N = iSz.z, k: N = iSz.w;
  m.positionNode = Fn(() => {
    const c: N = positionGeometry.xy.toVar();
    const toCam: N = normalize(cameraPosition.sub(P)).toVar();
    const R: N = normalize(cross(vec3(0, 1, 0), toCam)).toVar(), U: N = cross(toCam, R).toVar();
    const out: N = vec3(0, -9999, 0).toVar();
    If(kind.lessThan(0.5), () => {
      // tongue: rooted on the ground, leaning towards screen-up so it keeps its height from above and never lies down
      const y = c.y.add(0.5), up = normalize(vec3(0, 0.55, 0).add(cameraWorldMatrix.mul(vec4(0, 1, 0, 0)).xyz));
      const flick = sin(T.mul(7).add(seed.mul(40))).mul(0.1).add(sin(T.mul(17).add(seed.mul(13))).mul(0.05)).add(0.95);
      out.assign(P.add(cameraWorldMatrix.mul(vec4(1, 0, 0, 0)).xyz.mul(c.x.mul(w))).add(up.mul(y.mul(h).mul(flick))));
    }).Else(() => {
      const ph = fract(T.mul(0.22).add(seed));
      const ctr = P.add(vec3(sin(seed.mul(20).add(ph.mul(2.5))).mul(0.5), ph.mul(h), cos(seed.mul(17).add(ph.mul(2))).mul(0.5)));
      const a = seed.mul(6.28).add(ph.mul(seed.sub(0.5)).mul(1.6)), s = w.mul(ph.mul(0.7).add(0.65));
      const x = c.x.mul(cos(a)).sub(c.y.mul(sin(a))), y = c.x.mul(sin(a)).add(c.y.mul(cos(a)));
      out.assign(ctr.add(R.mul(x.mul(s))).add(U.mul(y.mul(s))));
    });
    return out;
  })();
  m.fragmentNode = Fn(() => {
    const c: N = uv().sub(0.5).toVar();
    const nz = (p: N): N => texture(getNoiseTexture(), p).level(1);
    const rgb: N = vec3(0).toVar(), a: N = float(0).toVar();
    const burn: N = flameHeat(c.x, c.y.add(0.5), seed, T).toVar();
    If(kind.lessThan(0.5).and(flipOn.greaterThan(0.5)), () => { const f = flameColour(burn); rgb.assign(f.rgb.mul(k).mul(addGain)); a.assign(f.a.mul(k)); }).ElseIf(kind.lessThan(0.5), () => {
      const y = c.y.add(0.5).toVar();
      // two scrolling sheets of noise tear the body into separate licks that thin and break off at the top
      const n1 = nz(vec2(c.x.mul(0.16).add(seed.mul(3.7)), y.mul(0.15).sub(T.mul(0.17)))).x.sub(0.5).toVar();
      const n2 = nz(vec2(c.x.mul(0.42).add(seed.mul(1.9)), y.mul(0.3).sub(T.mul(0.42)))).toVar();
      // the stem wavers more the higher it gets, and splits into two or three licks of different height
      const x = c.x.add(n1.mul(1.1).mul(y)).add(sin(y.mul(5).sub(T.mul(5)).add(seed.mul(30))).mul(0.05).mul(y)).toVar();
      const lick = (cx: number, tip: number, wd: number): N => {
        const v = y.div(tip), wid = ss(-0.05, 0.22, v).mul(pow(saturate(float(1).sub(v)), 0.8)).mul(wd).add(0.004);
        return ss(1.1, 0.2, abs(x.sub(float(cx).mul(y.add(0.45)))).div(wid).add(n2.x.sub(0.45).mul(1.4).mul(v.add(0.15)))).mul(ss(1, 0.9, v));
      };
      const s1 = fract(seed.mul(5.3)).mul(0.3);
      const body = max(lick(0.02, 1, 0.24), max(lick(-0.3, 0.62, 0.17), lick(0.27, 0.74, 0.17).mul(s1.add(0.7)))).mul(ss(0, 0.08, y)).toVar();
      const heat = body.mul(float(1.15).sub(y.mul(0.95))).toVar();
      const col = mix(mix(vec3(0.5, 0.03, 0.005), vec3(1.55, 0.36, 0.03), ss(0.12, 0.5, heat)), vec3(1.9, 1.25, 0.4), ss(0.6, 0.98, heat));
      rgb.assign(col.mul(body).mul(k).mul(addGain));
      a.assign(ss(0.1, 0.6, body).mul(0.7).mul(k));
    }).Else(() => {
      const ph = fract(T.mul(0.22).add(seed)).toVar();
      const r = length(c).mul(2).toVar();
      const n = nz(c.mul(0.3).add(vec2(seed.mul(5.1), seed.mul(2.3).add(T.mul(0.012))))).toVar();
      const d = ss(1.0, 0.15, r.add(n.x.sub(0.5).mul(1.5))).mul(rim(r)).mul(ss(0, 0.2, ph)).mul(ss(1, 0.55, ph)).toVar();
      const lit = saturate(c.y.mul(0.9).add(0.55).add(n.x.sub(0.5)));
      a.assign(d.mul(0.6).mul(k));
      rgb.assign(mix(vec3(0.3, 0.38, 0.46), vec3(0.95, 0.98, 1.0), lit).mul(a));
    });
    return vec4(rgb, a).mul(pane(c));
  })();
  return m;
}

/** a cluster of cut crystals, 1 m tall */
export function crystalCluster(): THREE.BufferGeometry {
  const b = new ModelBuilder(), ice = { c: 0x8fd6f2, r: 0.15 };
  for (const [x, z, r, h, tx, tz] of [[0, 0, 0.17, 1, 0.08, -0.05], [0.2, 0.08, 0.12, 0.66, 0.12, -0.5], [-0.16, 0.14, 0.11, 0.55, 0.45, 0.4], [-0.05, -0.2, 0.1, 0.45, -0.55, 0.1], [0.3, -0.12, 0.08, 0.35, -0.3, -0.8]]) b.add(xf(shard(r, h, 5, 0.6), [x, -0.05, z], [tx, x * 9, tz]), ice, { grad: 0.35, jit: 0.12 });
  return b.build();
}

/** cut ice for instanced meshes: iPos = x, y, z, yaw; iSz = width, height, 0..1 glow, seed */
export function iceMeshMaterial(): THREE.MeshStandardNodeMaterial {
  const iPos: N = attribute('iPos', 'vec4'), iSz: N = attribute('iSz', 'vec4');
  const m = new THREE.MeshStandardNodeMaterial();
  const rot = (p: N): N => { const s = sin(iPos.w), c = cos(iPos.w); return vec3(p.x.mul(c).add(p.z.mul(s)), p.y, p.z.mul(c).sub(p.x.mul(s))); };
  m.positionNode = Fn(() => { normalLocal.assign(rot(normalGeometry)); return rot(positionGeometry.mul(vec3(iSz.x, iSz.y, iSz.x))).add(iPos.xyz); })();
  const fres = pow(float(1).sub(saturate(dot(normalView, normalize(positionView.negate())))), 2);
  m.colorNode = vec4(attribute('color', 'vec3').mul(positionGeometry.y.mul(0.6).add(0.5)), 1);
  m.roughnessNode = float(0.12); m.metalnessNode = float(0);
  m.emissiveNode = vec3(0.25, 0.55, 0.75).mul(fres.mul(0.9).add(0.08)).add(vec3(0.2, 0.3, 0.36).mul(ss(0.6, 1, positionGeometry.y)));
  return m;
}

export class GroundFx {
  readonly group = new THREE.Group();
  readonly sprites = new InstPool(new THREE.PlaneGeometry(1, 1), ['iPos', 'iSz'], spriteMaterial(), 512);
  readonly crystals = new InstPool(crystalCluster(), ['iPos', 'iSz'], iceMeshMaterial(), 256);
  /** ground height per cell, looked up once */
  private y = new Float32Array(SURF_N * SURF_N).fill(NaN);
  /** how much of a cell is road, looked up once; and the fire as the smoke and glow over it see it */
  private paved = new Float32Array(SURF_N * SURF_N).fill(NaN); private low = new Float32Array(SURF_N * SURF_N);
  /** bubbles on sick ground */
  readonly boil = new BoilPool(elementTime, 'element-boil', 90, true);
  private vp = new THREE.Matrix4();
  private n = [0, 0, 0, 0];
  ms = 0;

  /** fire that stands up, per cell */
  private blaze = new Float32Array(SURF_N * SURF_N);
  constructor(scene: THREE.Scene, private map: MapData) {
    ground.setMap(map);
    this.group.name = 'element-ground';
    this.sprites.mesh.renderOrder = 5;
    this.group.add(this.sprites.mesh, this.crystals.mesh, this.boil.pool.mesh);
    groundAir.add = (a) => { for (const [kind, layer] of WEATHER) if (ground.live.length) a.cells(kind, layer === FIRE ? this.banked() : ground.v[layer], SURF_N, ground.live, (k) => this.floor(k), groundBend(layer === PLAGUE)); };
    scene.add(this.group);
  }
  setMap(map: MapData) { this.map = map; this.y.fill(NaN); this.paved.fill(NaN); ground.setMap(map); this.blaze.fill(0); }

  /** its shape far away is a round picture: too small ones are left out, there is enough else that boils */
  private bubble(x: number, y: number, z: number, r: number, seed: number, rate: number, k: number): void { if (tall(x, y, z, r * 2) > 9) this.boil.add(BOIL.GROUND, x, y - 0.06, z, r, seed, rate, k); }

  /** height of the floor in a cell */
  private floor(k: number): number { const y = this.y[k]; return y === y ? y : (this.y[k] = floorAt(this.map, cellX(k % SURF_N), cellX((k / SURF_N) | 0))); }

  /** stone has little to burn: fire stays low on the road, so the road and the feet on it can be seen */
  private road(k: number): number { const r = this.paved[k]; return r === r ? r : (this.paved[k] = Math.min(1, roadAt(this.map, cellX(k % SURF_N), cellX((k / SURF_N) | 0)) * 1.5)); }
  private banked(): Float32Array { const F = this.blaze, L = this.low.fill(0); for (const k of ground.live) if (F[k] > 0.02) L[k] = F[k] * (1 - this.road(k)); return L; }

  private put(p: InstPool, x: number, y: number, z: number, s: number, w: number, h: number, kind: number, k: number) {
    const n = p.count;
    if (!p.ensure(n)) return;
    p.count++;
    const A = p.data, o = n * 8;
    A[o] = x; A[o + 1] = y; A[o + 2] = z; A[o + 3] = s; A[o + 4] = w; A[o + 5] = h; A[o + 6] = kind; A[o + 7] = k;
  }

  update(g: GroundLayers, cam: THREE.PerspectiveCamera) {
    const t0 = performance.now();
    const S = this.sprites, C = this.crystals, F = this.blaze, I = g.v[ICE], Q = g.v[PLAGUE], M = g.v[FOG];
    S.count = C.count = 0; this.boil.begin();
    const e = this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements;
    // thin out by last frame's visible counts: stable while the picture is
    const keep = [CAP.fire, CAP.fog, CAP.plague, CAP.ice].map((c, i) => c / Math.max(c, this.n[i]));
    this.n.fill(0);
    for (const k of g.live) F[k] = g.blaze(k);
    for (const k of g.live) {
      const f = F[k], ic = I[k], q = Q[k], fog = M[k];
      if (f + ic + q + fog <= 0.02) continue;
      const cx = cellX(k % SURF_N), cz = cellX((k / SURF_N) | 0);
      const y = this.floor(k);
      if (y < CHASM_FLOOR + 8) continue;
      const w = e[3] * cx + e[7] * y + e[11] * cz + e[15];
      if (w < 1 || Math.abs(e[0] * cx + e[4] * y + e[8] * cz + e[12]) > w * 1.1 + 6 || Math.abs(e[1] * cx + e[5] * y + e[9] * cz + e[13]) > w * 1.1 + 6) continue;
      const h = hash01(k, 1), h2 = hash01(k, 2), h3 = hash01(k, 3), jx = cx + (h - 0.5) * 1.7, jz = cz + (h2 - 0.5) * 1.7;
      if (flatAt(jx, jz) < 0.5 && y - heightAt(this.map, cx, cz) < 1.2) continue; // nothing stands on a bank
      const pick = hash01(k, 9), pk = crowd.packed(cx, cz), // among a packed crowd everything stays below the shoulders
        room = 1 - crowd.thin(cx, cz) * 0.75; // and where foes stand at all, three flames in four and most of the steam stay away
      if (f > 0.02) {
        this.n[0]++;
        // tongues stand along the border, where it eats on, and on the verge; a few taller ones in the middle. On the road itself they are few and low
        const rd = this.road(k), rim = Math.min(F[k - 1], F[k + 1], F[k - SURF_N], F[k + SURF_N]) < 0.25 || (rd < 0.4 && Math.max(this.road(k - 1), this.road(k + 1), this.road(k - SURF_N), this.road(k + SURF_N)) > 0.6);
        if (pick < keep[0] * room * (rim ? 0.9 : 0.17) * (1 - 0.6 * rd) && !alight(cx, cz)) { // where a tower's own fire burns, that one's flames are enough
          const s = (0.45 + 0.55 * f) * (1 - 0.2 * pk) * (1 - 0.35 * rd), high = (rim ? 3 + 2.4 * h3 * h3 : 4 + 1.8 * h3) * (1 - 0.35 * pk) * s, kf = Math.min(1, f * 1.4);
          this.put(S, jx, y - 0.1, jz, h * 7 + h2, high * (0.5 + 0.2 * h2), high, G.FLAME, kf);
          if (rim && keep[0] >= 1 && h2 > 0.55 && pk < 0.4 && rd < 0.4) this.put(S, cx - (h - 0.5) * 1.9, y - 0.1, cz - (h2 - 0.5) * 1.9, h2 * 7 + h3, 1.1 * s, 1.5 * s, G.FLAME, kf);
        }
      }
      if (fog > 0.02) { this.n[1]++; if (pick < keep[1] * room * 0.45) this.put(S, jx, y + 0.4, jz, h * 3 + h3, (2.3 + h2) * (0.6 + 0.4 * room), 3.6 - 1.2 * pk, G.STEAM, fog * 0.75 * (1 - 0.6 * pk)); /* wisps, not a wall: the ground shows between them */ }
      if (q > 0.02) {
        this.n[2]++;
        if (pick < keep[2]) {
          const r = (0.2 + 0.28 * h2) * Math.sqrt(q);
          const big = h3 > 0.85 ? r * 1.8 : r;
          this.bubble(jx, y, jz, big, h, h3 > 0.85 ? 0.36 : 0.5 + h2 * 0.4, q);
          if (h3 < 0.55) this.bubble(cx - (h - 0.5) * 1.8, y, cz - (h2 - 0.5) * 1.8, r * 0.7, h2, 0.6 + h * 0.4, q);
        }
      }
      if (ic > 0.02 && h3 > 0.55) { this.n[3]++; if (pick < keep[3]) { const s = (0.4 + h2 * 0.45) * ic; this.put(C, jx, y - 0.05, jz, h * 6.28, s * 1.15, s, 0, h); } }
    }
    S.commit(); C.commit(); this.boil.end();
    this.ms = performance.now() - t0;
  }
  dispose(scene: THREE.Scene) { scene.remove(this.group); }
}
