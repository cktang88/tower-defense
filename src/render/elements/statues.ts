// Frost statues: a crust of cut ice from the feet to the hips of the foe, and three short shards beside it (a mesh, nothing on its
// skin). It never stands higher than half the body, so a frozen crowd still reads as heads and shoulders. The load it stores is shown
// in the ice itself: a glow climbs the cracks as eIce nears the foe's health, spikes push out of the crust, and at a full load (the
// thaw will kill it) the light turns from ice white to gold. Foes that only freeze for a moment get a lower crust and no gauge.
// Where they freeze shoulder to shoulder, they share: each keeps a crust that ends before its neighbour, and every 3 m one sheet of
// ice lies under them with three shards, turned to where nobody stands. One frozen in the air wears a lump of ice round its trunk.
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { InstPool } from '../horde/pool';
import { shard, xf, type V3 } from '../horde/geo';
import { getNoiseTexture } from '../environment/noiseTex';
import { ss } from '../fx/tslutil';
import { elementTime } from './ground';

type N = any;
const { Fn, attribute, positionGeometry, normalGeometry, normalLocal, vec2, vec3, vec4, float, sin, cos, pow, max, mix, abs, floor, step, atan, texture, saturate, normalize, dot, normalView, positionView, varying } = TSL as N;

/** how a piece of ice is worn: alone, in a crowd (no shards of its own), the sheet a crowd shares, round a flyer */
export const WORN = { ALONE: 0, CROWD: 1, SHEET: 2, FLYER: 3 } as const;
/** where the three shards of a sheet stand, on its radius 1: angle, height, lean outwards */
export const FEET = [[0.3, 0.92, 0.4], [2.5, 0.7, 0.6], [4.35, 0.8, 0.5]] as const, FOOT_R = 0.92;

/** radius 1, height 1; `root` = the point a load spike grows from; its last number: 0 the crust, 1 a load spike, 2 a shard at the feet */
export function statueGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, root: V3 = [0, 0, 0], grow = 0) => {
    const n = g.attributes.position.count, a = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) a.set([...root, grow], i * 4);
    g.setAttribute('root', new THREE.BufferAttribute(a, 4)); parts.push(g);
  };
  // a rough-hewn block: seven sides, each ring turned and pushed about so no two facets match
  const S = 7, prof: [number, number][] = [[1.0, 0], [0.98, 0.2], [0.8, 0.52], [0.78, 0.8], [0.42, 0.98], [0.0, 0.9]];
  const ring = (j: number, i: number): V3 => {
    const [r, y] = prof[j], a = ((i % S) / S) * Math.PI * 2 + j * 0.31, h = Math.sin(j * 12.9 + (i % S) * 78.2) * 43758.5, f = h - Math.floor(h);
    const rr = r * (0.88 + 0.24 * f); return [Math.sin(a) * rr, y + (j > 0 && j < 5 ? (f - 0.5) * 0.12 : 0), Math.cos(a) * rr];
  };
  const pos: number[] = [];
  for (let j = 0; j < prof.length - 1; j++) for (let i = 0; i < S; i++) {
    const a = ring(j, i), b = ring(j, i + 1), c = ring(j + 1, i), d = ring(j + 1, i + 1);
    pos.push(...a, ...b, ...c); if (j < prof.length - 2) pos.push(...b, ...d, ...c);
  }
  const block = new THREE.BufferGeometry(); block.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); block.computeVertexNormals();
  add(block);
  for (const [a, h, t] of FEET) { const p: V3 = [Math.sin(a) * FOOT_R, -0.03, Math.cos(a) * FOOT_R]; add(xf(shard(0.17, h, 5, 0.4), p, [Math.cos(a) * t, 0, -Math.sin(a) * t]), p, 2); }
  for (let i = 0; i < 6; i++) {
    const a = i * 2.4, y = 0.35 + (i / 6) * 0.3, r = 0.74, t = 0.95 - (i / 6) * 0.4, p: V3 = [Math.sin(a) * r, y, Math.cos(a) * r];
    add(xf(shard(0.12, 0.42 + (i % 2) * 0.14, 4, 0.3), p, [Math.cos(a) * t, 0, -Math.sin(a) * t]), p, 1);
  }
  return mergeGeometries(parts, false)!;
}

/** iPos = x, y, z, yaw; iSz = radius, height, load 0..1.2, how far the ice has formed 0..1 + 2 x how it is worn */
export function statueMaterial(): THREE.MeshStandardNodeMaterial {
  const iPos: N = attribute('iPos', 'vec4'), iSz: N = attribute('iSz', 'vec4'), root: N = attribute('root', 'vec4');
  const m = new THREE.MeshStandardNodeMaterial({ transparent: true, side: THREE.FrontSide });
  const load: N = saturate(iSz.z), full: N = ss(0.98, 1.02, iSz.z), worn: N = floor(iSz.w.div(2)), form: N = iSz.w.sub(worn.mul(2)), is = (k: number): N => step(abs(worn.sub(k)), 0.5);
  const rot = (p: N): N => { const s = sin(iPos.w), c = cos(iPos.w); return vec3(p.x.mul(c).add(p.z.mul(s)), p.y, p.z.mul(c).sub(p.x.mul(s))); };
  m.positionNode = Fn(() => {
    const p: N = positionGeometry, load1 = step(abs(root.w.sub(1)), 0.5), foot = step(1.5, root.w), crust = float(1).sub(load1).sub(foot);
    const g = ss(0.12, 1.0, load).mul(1.1).mul(is(WORN.ALONE).add(is(WORN.CROWD))).mul(load1).add(foot.mul(is(WORN.ALONE).add(is(WORN.SHEET)))).add(crust);
    const body = mix(p.mul(vec3(1, mix(1, 0.1, is(WORN.SHEET)), 1)), vec3(p.x.mul(0.8), p.y.mul(0.5).add(0.28), p.z.mul(0.8)), is(WORN.FLYER));
    const q = mix(mix(root.xyz.mul(vec3(0.9, 1, 0.9)), p, g), body, crust);
    normalLocal.assign(rot(normalGeometry));
    return rot(q.mul(vec3(iSz.x, iSz.y, iSz.x)).mul(vec3(form.mul(0.3).add(0.7), form, form.mul(0.3).add(0.7)))).add(iPos.xyz);
  })();
  const lp: N = varying(positionGeometry), V = normalize(positionView.negate()), ndv = saturate(dot(normalView, V));
  const fres = pow(float(1).sub(ndv), 2.2);
  const uvw = vec2(atan(lp.x, lp.z).mul(0.055).add(iPos.w), lp.y.mul(0.1));
  const nz: N = texture(getNoiseTexture(), uvw), nz2: N = texture(getNoiseTexture(), uvw.mul(2.3).add(0.37));
  const vein = ss(0.12, 0.02, nz.y), hair = ss(0.08, 0.01, nz2.y);
  // the glow stands in the ice like water in a glass, with a ragged surface; `lit` is 1 below it
  const lit = ss(load.mul(1.12).add(0.03), load.mul(1.12).sub(0.05), lp.y.add(nz.x.sub(0.5).mul(0.25))).mul(ss(0.01, 0.06, load));
  const cool = vec3(0.45, 0.95, 1.35), gold = vec3(1.7, 0.7, 0.08);
  const hue = mix(cool, gold, full);
  const breathe = sin(elementTime.mul(2.2).add(iPos.w.mul(5))).mul(0.12).mul(full).add(1);
  m.colorNode = vec4(mix(mix(mix(vec3(0.16, 0.42, 0.6), vec3(0.62, 0.86, 0.97), ss(0.1, 0.9, normalView.y.mul(0.6).add(0.4))), vec3(0.95, 0.48, 0.07), full.mul(lit).mul(0.8)), vec3(0.95), max(vein.mul(0.55), hair.mul(0.35))), 1);
  m.roughnessNode = float(0.12); m.metalnessNode = float(0);
  m.emissiveNode = vec3(0.3, 0.6, 0.8).mul(fres.mul(0.65).add(0.04))
    .add(hue.mul(lit).mul(vein.mul(1.5).add(hair.mul(0.6)).add(0.22)).mul(breathe));
  m.opacityNode = saturate(fres.mul(0.5).add(0.36).add(max(vein, hair.mul(0.6)).mul(0.35)).add(lit.mul(0.12)).add(step(0.5, root.w).mul(0.35)));
  return m;
}

/** a crowd counts in cells of this size, and each has one sheet */
const CELL = 3, HASH = 2048, cellOf = (x: number, z: number): number => ((Math.floor(x / CELL) * 73 + Math.floor(z / CELL) * 1021) % HASH + HASH) % HASH;

export class Statues {
  readonly pool = new InstPool(statueGeometry(), ['iPos', 'iSz'], statueMaterial(), 64);
  private head = new Int32Array(HASH).fill(-1); private next = new Int32Array(256); private used: number[] = [];
  /** which way the sheet of a cell is turned, and in which frame it lay there last: it must not turn when one of them thaws */
  private turned = new Float32Array(HASH); private lay = new Int32Array(HASH).fill(-9); private frame = 0;
  constructor(scene: THREE.Object3D) { this.pool.mesh.name = 'statues'; this.pool.mesh.renderOrder = 3; scene.add(this.pool.mesh); }
  begin() { this.pool.count = 0; this.frame++; }
  /** left: seconds of ice left; load: stored damage over health; flyer: it hangs in the air */
  add(x: number, y: number, z: number, yaw: number, H: number, R: number, statue: boolean, load: number, left: number, age: number, flyer = false) {
    const n = this.pool.count;
    if (!this.pool.ensure(n)) return;
    this.pool.count++;
    const A = this.pool.data, o = n * 8, form = Math.min(1, age / 0.16) * (left < 0.12 ? left / 0.12 : 1);
    A[o] = x; A[o + 1] = y - (flyer ? 0 : 0.06); A[o + 2] = z; A[o + 3] = yaw;
    A[o + 4] = flyer ? Math.min(R, H * 0.4) : Math.max(R * 0.9, H * 0.26); A[o + 5] = H * (flyer ? 0.9 : statue ? 0.46 : 0.34); A[o + 6] = statue ? load : 0; A[o + 7] = 0.05 + 0.95 * form + (flyer ? 2 * WORN.FLYER : 0);
  }
  /** those who froze side by side share their ice */
  private share() {
    const P = this.pool, n = P.count, H = this.head; if (this.next.length < n) this.next = new Int32Array(n * 2);
    const N = this.next, U = this.used; U.length = 0;
    for (let i = 0; i < n; i++) { const o = i * 8; if (P.data[o + 7] >= 2 * WORN.FLYER) continue; const c = cellOf(P.data[o], P.data[o + 2]); if (H[c] < 0) U.push(c); N[i] = H[c]; H[c] = i; }
    // each crust ends where its neighbour's begins
    for (let i = 0; i < n; i++) {
      const A = P.data, o = i * 8; if (A[o + 7] >= 2 * WORN.FLYER) continue;
      let near = 9; for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) for (let j = H[cellOf(A[o] + dx * CELL, A[o + 2] + dz * CELL)]; j >= 0; j = N[j]) if (j !== i) near = Math.min(near, (A[j * 8] - A[o]) ** 2 + (A[j * 8 + 2] - A[o + 2]) ** 2);
      near = Math.sqrt(near); if (near < 2.4) { A[o + 4] = Math.min(A[o + 4], Math.max(0.3, near * 0.5)); A[o + 7] += 2 * WORN.CROWD; }
    }
    // and every cell with three or more of them gets its sheet
    for (const c of U) {
      let m = 0, x = 0, y = 0, z = 0, h = 99, form = 0; const A = P.data;
      for (let j = H[c]; j >= 0; j = N[j]) { const o = j * 8; if (A[o + 7] < 2) continue; m++; x += A[o]; y += A[o + 1]; z += A[o + 2]; h = Math.min(h, A[o + 5]); form = Math.max(form, A[o + 7] - 2 * WORN.CROWD); }
      if (m < 3) continue; x /= m; y /= m; z /= m;
      if (this.lay[c] < this.frame - 2) { // turned so that its shards stand where nobody does, and not beside a neighbour's
        let best = -1; for (let k = 0; k < 12; k++) {
          const yaw = k * 0.5236; let free = 9;
          for (const [a] of FEET) { const fx = x + Math.sin(a + yaw) * SHEET_R * FOOT_R, fz = z + Math.cos(a + yaw) * SHEET_R * FOOT_R;
            for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) for (let j = H[cellOf(fx + dx * CELL, fz + dz * CELL)]; j >= 0; j = N[j]) free = Math.min(free, Math.sqrt((A[j * 8] - fx) ** 2 + (A[j * 8 + 2] - fz) ** 2));
            for (let j = n; j < P.count; j++) for (const [b] of FEET) free = Math.min(free, Math.sqrt((A[j * 8] + Math.sin(b + A[j * 8 + 3]) * SHEET_R * FOOT_R - fx) ** 2 + (A[j * 8 + 2] + Math.cos(b + A[j * 8 + 3]) * SHEET_R * FOOT_R - fz) ** 2));
          }
          if (free > best) { best = free; this.turned[c] = yaw; }
        }
      }
      this.lay[c] = this.frame; if (!P.ensure(P.count)) continue;
      const B = P.data, o = P.count++ * 8; B[o] = x; B[o + 1] = y; B[o + 2] = z; B[o + 3] = this.turned[c]; B[o + 4] = SHEET_R; B[o + 5] = h; B[o + 6] = 0; B[o + 7] = form + 2 * WORN.SHEET;
    }
    for (const c of U) H[c] = -1;
  }
  commit() { this.share(); this.pool.commit(); }
}
/** a sheet reaches this far, m */
export const SHEET_R = 1.35;
