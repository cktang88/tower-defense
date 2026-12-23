// Scenery that nobody can see is not drawn: each family of trees, rocks or grass is one instanced draw, and only the ones in
// view are in it. Zoomed out, families switch to a coarse shape and grass thins out, so the land costs about the same at any
// zoom. The set is only rebuilt when the camera has moved a couple of metres; a margin covers the way there and long shadows.
import * as THREE from 'three/webgpu';
import { ScatterMesh } from '../instances';
import { clustered } from '../far';
import { farOf } from './propMat';
import { goPlain, thrift } from './plain';

/** what can be culled: three's own, or ours that share a shader */
export type Scattered = THREE.InstancedMesh | ScatterMesh;
const own = (m: Scattered): m is ScatterMesh => (m as ScatterMesh).isScatter === true;
export const shapeOf = (m: Scattered): THREE.BufferGeometry => own(m) ? m.shape : m.geometry;
export const shownOf = (m: Scattered): number => own(m) ? m.shown : m.count;
export const tintsOf = (m: Scattered): THREE.InstancedBufferAttribute | null => own(m) ? m.tints : m.instanceColor;
export const setShape = (m: Scattered, g: THREE.BufferGeometry): void => { if (own(m)) m.show(g); else m.geometry = g; };

/** beyond this distance to the ground the coarse shapes are used (metres) */
const FAR = 88;
const MARGIN = 11;
/** ways of looking that a veil tells apart */
export const VEILS = 24;
/** what stands no higher than this casts no shadow from afar (metres) */
const LOW = 1.3;

interface Family { mesh: Scattered; /** its own material, and the cheap one for when it is far (plain.ts) */ full: THREE.Material; cheap: THREE.Material | null; matrix: Float32Array; colour: Float32Array | null; r: number; near: THREE.BufferGeometry; far: THREE.BufferGeometry | null; thin: boolean; sparse: boolean; /** how steeply to look past each piece, for each way of looking (props.ts, veilOf) */ veils?: Float32Array; /** height of the shape at size 1, for the veils */ high: number; /** it casts a shadow, and how high it stands (metres, the tallest of them) */ casts: boolean; tall: number; cells?: number; at: Float32Array | null }

/** The same shape with vertices merged on a grid of `cells` steps across: about a quarter of the triangles for a tree. */
export function coarse(g: THREE.BufferGeometry, cells = 11): THREE.BufferGeometry | null {
  g.computeBoundingBox();
  const size = g.boundingBox!.getSize(new THREE.Vector3());
  return clustered(g, Math.max(size.x, size.y, size.z) / cells || 1);
}

/** place and size of each piece, close together in memory */
function placed(M: Float32Array): Float32Array {
  const n = M.length / 16, at = new Float32Array(n * 4);
  for (let i = 0, o = 0; i < n; i++, o += 16) { at[i * 4] = M[o + 12]; at[i * 4 + 1] = M[o + 13]; at[i * 4 + 2] = M[o + 14]; at[i * 4 + 3] = Math.max(Math.abs(M[o]) + Math.abs(M[o + 1]) + Math.abs(M[o + 2]), Math.abs(M[o + 5])); }
  return at;
}

export class SceneryCull {
  private fam: Family[] = [];
  private dirty = true; /** the cheap material stands in (plain.ts) */ cheap = false; private ground = 1; private again = false;
  /** the coarse shapes are drawn */
  far = false;
  private at = new THREE.Vector3(1e9, 0, 0); private dir = new THREE.Vector3(); private d = new THREE.Vector3();
  private m = new THREE.Matrix4(); private planes = new Float64Array(16);
  /** where a shadow of something one metre high ends, from its foot (x, z): what stands out of view may still throw one into it */
  private cast = new THREE.Vector2(); private reach = new Float64Array(4);
  set sun(d: THREE.Vector3) { this.cast.set(-d.x / d.y, -d.z / d.y); this.dirty = true; }
  /** instances drawn / known (stats) */
  readonly count = { drawn: 0, all: 0 };

  add(mesh: Scattered, o: { thin?: boolean; /** a pixel or two from afar: most are left out there */ sparse?: boolean; veils?: Float32Array; /** how high the shape is at size 1, for the veils */ high?: number; /** how fine the far shape stays: walls laid in courses crumple at the usual 11 */ cells?: number; /** the shape for afar, if it is not to be made from the near one */ far?: THREE.BufferGeometry } = {}): void {
    const n = shownOf(mesh);
    this.fam.push({
      mesh, full: mesh.material as THREE.Material, cheap: farOf(mesh.material as THREE.Material), matrix: (mesh.instanceMatrix.array as Float32Array).slice(0, n * 16), colour: tintsOf(mesh) ? (tintsOf(mesh)!.array as Float32Array).slice(0, n * 3) : null,
      ...this.shapes(shapeOf(mesh), n, o.cells), ...(o.far && { far: o.far }), thin: !!o.thin, sparse: !!o.sparse, veils: o.veils, high: o.high ?? 0, casts: mesh.castShadow, tall: this.height(mesh, n), cells: o.cells, at: null,
    });
    mesh.frustumCulled = false; // its instances are
  }
  private height(mesh: Scattered, n: number): number {
    const g = shapeOf(mesh), M = mesh.instanceMatrix.array; g.computeBoundingBox(); const b = g.boundingBox!; let most = 0;
    for (let i = 0; i < n * 16; i += 16) most = Math.max(most, Math.max(-b.min.x, b.max.x) * Math.abs(M[i + 1]) + b.max.y * Math.abs(M[i + 5]) + Math.max(-b.min.z, b.max.z) * Math.abs(M[i + 9]));
    return most;
  }
  private shapes(g: THREE.BufferGeometry, n: number, cells?: number): Pick<Family, 'r' | 'near' | 'far'> {
    g.computeBoundingSphere();
    const s = g.boundingSphere!, tris = (g.index?.count ?? g.attributes.position.count) / 3;
    return { r: s.center.length() + s.radius, near: g, far: tris > 150 && tris * n > 12000 ? coarse(g, cells) : null };
  }
  /** a family got its real shape after it was added (rocks that were still downloading) */
  reshape(mesh: Scattered, g: THREE.BufferGeometry): void {
    const f = this.fam.find((q) => q.mesh === mesh);
    if (f) { f.far?.dispose(); Object.assign(f, this.shapes(g, f.matrix.length / 16, f.cells)); this.dirty = true; }
  }
  /** a family's matrices, to edit (clearArea, regrow); call touch() after */
  matrices(mesh: Scattered): Float32Array | null { return this.fam.find((f) => f.mesh === mesh)?.matrix ?? null; }
  touch(): void { this.dirty = true; }

  update(cam: THREE.Camera): void {
    cam.updateMatrixWorld();
    const cheap = goPlain(cam); if (cheap !== this.cheap) { this.cheap = cheap; for (const f of this.fam) f.mesh.material = (cheap && f.cheap) || f.full; }
    // stones and tufts go and come a few at a time. The simpler shapes wait until the camera moves, which hides the change
    if (Math.abs(this.ground - thrift.ground) > 0.03 || (thrift.ground === 1 && this.ground !== 1)) { this.ground = thrift.ground; this.again = true; }
    const e = cam.matrixWorld.elements, p = this.d.set(e[12], e[13], e[14]);
    if (!this.dirty && !this.again && p.distanceToSquared(this.at) < 4 && -(e[8] * this.dir.x + e[9] * this.dir.y + e[10] * this.dir.z) > 0.9997) return;
    if (this.dirty) for (const f of this.fam) f.at = null;
    this.dirty = this.again = false; this.at.copy(p); this.dir.set(-e[8], -e[9], -e[10]);
    const v = this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements, P = this.planes;
    for (let k = 0; k < 4; k++) {
      const row = k < 2 ? 0 : 1, sg = k & 1 ? -1 : 1, a = v[3] + sg * v[row], b = v[7] + sg * v[row + 4], c = v[11] + sg * v[row + 8], d = v[15] + sg * v[row + 12], l = Math.sqrt(a * a + b * b + c * c) || 1;
      P[k * 4] = a / l; P[k * 4 + 1] = b / l; P[k * 4 + 2] = c / l; P[k * 4 + 3] = d / l;
      this.reach[k] = Math.max(0, P[k * 4] * this.cast.x + P[k * 4 + 2] * this.cast.y - P[k * 4 + 1]);
    }
    // how far the view looks: distance to the ground along the middle of the picture
    const look = this.dir.y < -0.05 ? Math.min(400, p.y / -this.dir.y) : 400, far = this.far = look > FAR - thrift.near, thinTo = Math.min(1, (70 / look) ** 1.5);
    this.count.drawn = this.count.all = 0;
    const level = Math.min(1, Math.max(0, (this.dir.y + 0.3) / 0.1)); // looking along the ground (under 12 degrees) everything stands; from 17 on, what hides a road draws back
    for (const f of this.fam) {
      const g = far && f.far ? f.far : f.near;
      if (shapeOf(f.mesh) !== g) setShape(f.mesh, g);
      if (f.casts) f.mesh.castShadow = !far || f.tall > LOW; // a knee-high stone's shadow is a pixel or two from there
      const [w0, w1, w2, w3] = f.thin ? [0, 0, 0, 0] : this.reach;
      const M = f.matrix, out = f.mesh.instanceMatrix.array as Float32Array, C = f.colour, co = C ? tintsOf(f.mesh)!.array as Float32Array : null, n = M.length / 16;
      const at = f.at ??= placed(M), few = (far && f.sparse ? thinTo * 0.4 : thinTo) * this.ground, thinned = f.thin && few < 1, off = MARGIN + 0.04 * look;
      let k = 0;
      for (let i = 0; i < n; i++) {
        const o = i * 16, s = at[i * 4 + 3];
        if (s === 0 || (thinned && (i * 0.618034) % 1 > few)) continue;
        const x = at[i * 4], y = at[i * 4 + 1], z = at[i * 4 + 2], r = f.r * s, R = -(r + off);
        if (P[0] * x + P[1] * y + P[2] * z + P[3] < R - r * w0 || P[4] * x + P[5] * y + P[6] * z + P[7] < R - r * w1 || P[8] * x + P[9] * y + P[10] * z + P[11] < R - r * w2 || P[12] * x + P[13] * y + P[14] * z + P[15] < R - r * w3) continue;
        let size = thinned ? Math.min(1, (few - (i * 0.618034) % 1) / 0.06) : 1; // the next to go are already small
        if (f.veils && level < 1) {
          const dx = x - p.x, dz = z - p.z, a = (Math.atan2(dz, dx) / (Math.PI * 2) + 1) * VEILS, a0 = Math.floor(a), need = Math.max(f.veils[i * VEILS + a0 % VEILS], f.veils[i * VEILS + (a0 + 1) % VEILS]);
          size *= Math.max(level, Math.min(1, (Math.atan2(p.y - y - f.high * M[o + 5], Math.hypot(dx, dz)) - need) / 0.06 + 1)); if (size <= 0.02) continue;
        }
        const q = k * 16; for (let c = 0; c < 16; c++) out[q + c] = c < 12 ? M[o + c] * size : M[o + c];
        if (co) { co[k * 3] = C![i * 3]; co[k * 3 + 1] = C![i * 3 + 1]; co[k * 3 + 2] = C![i * 3 + 2]; }
        k++;
      }
      this.count.drawn += k; this.count.all += n;
      if (own(f.mesh)) f.mesh.shown = k; else f.mesh.count = k;
      f.mesh.visible = k > 0;
      for (const [a, w] of [[f.mesh.instanceMatrix, 16], [tintsOf(f.mesh), 3]] as const) if (a && k) { a.clearUpdateRanges(); a.addUpdateRange(0, k * w); a.needsUpdate = true; }
    }
  }
  dispose(): void { for (const f of this.fam) { f.mesh.material = f.full; setShape(f.mesh, f.near); f.far?.dispose(); } }
}
