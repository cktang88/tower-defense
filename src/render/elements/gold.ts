// Gold on the ground and on the thieves: heaps of coins that grow and shrink with their value, the coins in flight
// from the kill to the heap, and a bulging sack on the back of every looter.
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { World } from '../../sim/world';
import type { FxEvent } from '../../sim/types';
import { InstPool } from '../horde/pool';
import { ModelBuilder, cyl, ellip, torus, xf } from '../horde/geo';
import { coinGeometry, Flyers, gemMaterial, GRAVITY } from './flyers';
import { crowd } from '../horde/crowd';
import { MARK, type Marks } from './marks';

type N = any;
const { Fn, attribute, positionGeometry, normalGeometry, normalLocal, vec3, vec4, float, sin, cos, mix } = TSL as N;
const rnd = Math.random;

/** a heap of struck coins, 1 m in radius and about 0.7 m high */
export function heapGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder(), cols = [0xe8a820, 0xffc23a, 0xc98a14, 0xf4b52a];
  let s = 5; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  b.add(xf(ellip(0.8, 0.42, 0.8, 9, 4, 0, Math.PI / 2), [0, 0, 0]), { c: 0xb87812, r: 0.5 }, { jit: 0.25 });
  for (let i = 0; i < 34; i++) {
    const u = (i + 0.5) / 34, rr = Math.sqrt(u) * 0.95, a = i * 2.39996, y = 0.45 * (1 - rr * rr) + 0.05, steep = rr * 0.55;
    b.add(xf(cyl(0.17, 0.17, 0.07, 7), [Math.sin(a) * rr, y, Math.cos(a) * rr], [Math.cos(a) * steep + (r() - 0.5) * 0.7, 0, -Math.sin(a) * steep + (r() - 0.5) * 0.7]), { c: cols[i % 4], r: 0.3 }, { jit: 0.05 });
  }
  for (const [x, z, t] of [[0.15, 0.1, 1.3], [-0.3, 0.2, 1.1]]) b.add(xf(cyl(0.18, 0.18, 0.07, 9), [x, 0.52, z], [t, x * 9, 0]), { c: 0xffd45a, r: 0.25 });
  return b.build();
}

/** a tied sack with coins bursting out of the top, 1 m tall, hung by its neck at the origin; +z is away from the back */
export function sackGeometry(): THREE.BufferGeometry {
  const b = new ModelBuilder(), cloth = { c: 0x9c7440, r: 0.95 };
  b.add(xf(ellip(0.46, 0.5, 0.42, 9, 7), [0, -0.42, 0.22]), cloth, { grad: 0.45, jit: 0.1 });
  b.add(xf(ellip(0.3, 0.3, 0.28, 8, 5), [0.05, -0.06, 0.2]), cloth, { jit: 0.1 });
  b.add(xf(torus(0.22, 0.045, 5, 10), [0.04, 0.08, 0.19], [Math.PI / 2, 0, 0]), { c: 0x4a2c14, r: 0.9 });
  b.add(xf(ellip(0.25, 0.13, 0.23, 8, 4, 0, Math.PI / 2), [0.04, 0.13, 0.19]), { c: 0xd8951a, r: 0.35 }, { jit: 0.2 });
  for (let i = 0; i < 6; i++) { const a = i * 1.05; b.add(xf(cyl(0.12, 0.12, 0.05, 7), [0.04 + Math.sin(a) * 0.17, 0.17, 0.19 + Math.cos(a) * 0.15], [Math.cos(a) * 0.8 + 0.3, a, -Math.sin(a) * 0.8]), { c: i % 2 ? 0xffc23a : 0xf0ab22, r: 0.3 }); }
  b.add(xf(cyl(0.13, 0.13, 0.02, 9), [0, -0.4, 0.63], [Math.PI / 2, 0, 0]), { c: 0xffc23a, r: 0.35 }); // the mint's mark, so it reads from behind
  return b.build();
}

/** iPos = x, y, z, yaw; iSz = width, height, glow, pitch */
function heapMaterial(): THREE.MeshStandardNodeMaterial {
  const m = gemMaterial([1.0, 0.72, 0.25], 0.22), iPos: N = attribute('iPos', 'vec4'), iSz: N = attribute('iSz', 'vec4');
  const rot = (p: N): N => {
    const sp = sin(iSz.w), cp = cos(iSz.w), y = p.y.mul(cp).sub(p.z.mul(sp)), z = p.y.mul(sp).add(p.z.mul(cp)), s = sin(iPos.w), c = cos(iPos.w);
    return vec3(p.x.mul(c).add(z.mul(s)), y, z.mul(c).sub(p.x.mul(s)));
  };
  m.positionNode = Fn(() => { normalLocal.assign(rot(normalGeometry)); return rot(positionGeometry.mul(vec3(iSz.x, iSz.y, iSz.x))).add(iPos.xyz); })();
  // cloth must not shine like the coins: the mat attribute's roughness tells them apart
  const rough = attribute('mat', 'vec3').x;
  m.roughnessNode = rough; m.emissiveNode = mix(m.emissiveNode as N, vec3(0), TSL.step(0.6, rough));
  m.colorNode = vec4(attribute('color', 'vec3'), 1); void float;
  return m;
}

/** heap radius in metres for a pile's worth: 0.8 m for a handful, about 2 m for a warlord's bounty */
export const heapRadius = (value: number) => Math.min(2.1, 0.62 + 0.26 * Math.log(1 + value));

export class GoldFx {
  readonly heaps: InstPool; readonly sacks: InstPool; readonly coins: Flyers;
  /** drawn size of each pile slot, easing to its worth; and the value seen last frame */
  private size: number[] = []; private had: number[] = []; private wait: number[] = [];

  constructor(scene: THREE.Object3D, private marks: Marks, private groundAt: (x: number, z: number) => number) {
    this.heaps = new InstPool(heapGeometry(), ['iPos', 'iSz'], heapMaterial(), 48);
    this.sacks = new InstPool(sackGeometry(), ['iPos', 'iSz'], heapMaterial(), 128);
    this.heaps.mesh.name = 'coin-heaps'; this.sacks.mesh.name = 'loot-sacks';
    scene.add(this.heaps.mesh, this.sacks.mesh);
    this.coins = new Flyers(scene, coinGeometry(), gemMaterial([1.0, 0.75, 0.3], 0.25), 320, 'coins-in-flight');
  }
  begin() { this.sacks.count = 0; }

  /** a looter's sack on its back, bigger the more it has taken */
  sack(x: number, y: number, z: number, yaw: number, H: number, R: number, carry: number, phase: number) {
    const n = this.sacks.count;
    if (!this.sacks.ensure(n)) return;
    this.sacks.count++;
    const A = this.sacks.data, o = n * 8, s = Math.min(1.5, 0.75 + H * 0.12) * (0.7 + Math.min(0.6, 0.12 * Math.log(1 + carry))) * (1 - 0.25 * crowd.packed(x, z));
    const back = R * 0.3, sx = Math.sin(yaw), sz = Math.cos(yaw), jog = Math.sin(phase * 2) * 0.05 * s;
    A[o] = x - sx * back; A[o + 1] = y + H * 0.74 + jog; A[o + 2] = z - sz * back; A[o + 3] = yaw + Math.PI + Math.sin(phase) * 0.12;
    A[o + 4] = s; A[o + 5] = s; A[o + 6] = 1; A[o + 7] = 0;
    if (n < 90) this.marks.add(MARK.GLINT, x - sx * (back + 0.3 * s), y + H * 0.8, z - sz * (back + 0.3 * s), (n * 0.37) % 1, 1.5, 1.5, 1);
  }

  /** coins from a to b in `tf` seconds */
  throwCoins(ax: number, ay: number, az: number, bx: number, by: number, bz: number, n: number, spread: number, tf = 0.55) {
    for (let i = 0; i < n; i++) {
      const a = rnd() * 6.283, r = Math.sqrt(rnd()) * spread, t = tf * (0.85 + rnd() * 0.45);
      const tx = bx + Math.cos(a) * r, tz = bz + Math.sin(a) * r;
      this.coins.emit(ax, ay, az, (tx - ax) / t, (GRAVITY * t) / 2 + (by - ay) / t, (tz - az) / t, t + 0.35 + rnd() * 0.5, 0.42 + rnd() * 0.14, by + 0.06, rnd(), (rnd() - 0.5) * 0.4, i * 0.018);
    }
  }

  events(evs: readonly FxEvent[]) {
    let banked = 0;
    for (const e of evs) if (e.t === 'coins') {
      const y = e.y + 0.3;
      if (e.amount > 0) { // home to the vault: the heap leaps up and is gone
        if (banked++ > 5) continue;
        const n = Math.min(10, 4 + Math.round(e.amount / 12));
        for (let i = 0; i < n; i++) this.coins.emit(e.x + (rnd() - 0.5), y, e.z + (rnd() - 0.5), (rnd() - 0.5) * 1.6, 10 + rnd() * 4, (rnd() - 0.5) * 1.6, 0.45 + rnd() * 0.15, 0.45, -999, rnd(), 0, i * 0.02);
        this.marks.add(MARK.GLINT, e.x, y + 1.2, e.z, 0.2, 3, 3, 1);
      } else this.throwCoins(e.x, e.y + 1.4, e.z, e.x, e.y, e.z - 3, Math.min(14, 6 + Math.round(-e.amount / 10)), 1.6, 0.7); // robbed: spilled through the gate
    }
  }

  update(w: World, dt: number, evs: readonly FxEvent[], life: number) {
    const H = this.heaps; H.count = 0;
    for (let p = 0; p < w.piles.length; p++) {
      const q = w.piles[p], had = this.had[p] ?? 0;
      if (q.value > had + 0.5) {
        // new or growing: find the kill it came from and throw the coins across
        let best: Extract<FxEvent, { t: 'death' }> | null = null, bd = 8 * 8;
        for (const e of evs) if (e.t === 'death') { const d = (e.x - q.x) ** 2 + (e.z - q.z) ** 2; if (d < bd) { bd = d; best = e; } }
        const y = this.groundAt(q.x, q.z);
        if (best) { this.throwCoins(best.x, best.y + 1.2, best.z, q.x, y, q.z, Math.min(12, 4 + Math.round((q.value - had) / 6)), heapRadius(q.value) * 0.6); if (had <= 0) this.wait[p] = 0.5; }
      }
      this.had[p] = q.value;
      if (q.value <= 0) { this.size[p] = 0; continue; }
      if ((this.wait[p] ?? 0) > 0) { this.wait[p] -= dt; this.size[p] = 0; continue; } // still in the air
      const goal = heapRadius(q.value), s = (this.size[p] = (this.size[p] ?? 0) + (goal - (this.size[p] ?? 0)) * Math.min(1, dt * 9));
      const y = this.groundAt(q.x, q.z), n = H.count;
      if (!H.ensure(n)) break;
      H.count++;
      const A = H.data, o = n * 8;
      A[o] = q.x; A[o + 1] = y - 0.02; A[o + 2] = q.z; A[o + 3] = q.x * 3.7; A[o + 4] = s; A[o + 5] = s * 1.15; A[o + 6] = 1; A[o + 7] = 0;
      this.marks.add(MARK.TIMER, q.x, y + 0.09, q.z, 0, s * 3.1, 0, 1, 0, 0, 1, Math.max(0, q.life / life));
      for (let g = 0; g < 3; g++) this.marks.add(MARK.GLINT, q.x + Math.sin(g * 2.1 + p) * s * 0.5, y + 0.45 * s + g * 0.15, q.z + Math.cos(g * 2.1 + p) * s * 0.5, (g * 0.31 + p * 0.17) % 1, 2.1, 2.1, 1);
    }
    this.had.length = this.size.length = w.piles.length;
  }
  commit() { this.heaps.commit(); this.sacks.commit(); this.coins.commit(); }
}
