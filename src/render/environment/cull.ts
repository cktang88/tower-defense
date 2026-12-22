// Scenery that nobody can see is not drawn: each family of trees, rocks or grass is one instanced draw, and only the ones in
// view are in it. Zoomed out, families switch to a coarse shape and grass thins out, so the land costs about the same at any
// zoom. The set is only rebuilt when the camera has moved a couple of metres; a margin covers the way there and long shadows.
import * as THREE from 'three/webgpu';
import { ScatterMesh } from '../instances';

/** what can be culled: three's own, or ours that share a shader */
export type Scattered = THREE.InstancedMesh | ScatterMesh;
const own = (m: Scattered): m is ScatterMesh => (m as ScatterMesh).isScatter === true;
export const shapeOf = (m: Scattered): THREE.BufferGeometry => own(m) ? m.shape : m.geometry;
export const shownOf = (m: Scattered): number => own(m) ? m.shown : m.count;
export const tintsOf = (m: Scattered): THREE.InstancedBufferAttribute | null => own(m) ? m.tints : m.instanceColor;
export const setShape = (m: Scattered, g: THREE.BufferGeometry): void => { if (own(m)) m.show(g); else m.geometry = g; };

/** beyond this distance to the ground the coarse shapes are used (metres) */
const FAR = 88;
const MARGIN = 9;

interface Family { mesh: Scattered; matrix: Float32Array; colour: Float32Array | null; r: number; near: THREE.BufferGeometry; far: THREE.BufferGeometry | null; thin: boolean }

/** The same shape with vertices merged on a grid of `cells` steps across: about a quarter of the triangles for a tree. */
export function coarse(g: THREE.BufferGeometry, cells = 11): THREE.BufferGeometry | null {
  const p = g.attributes.position as THREE.BufferAttribute, n = p.count, ix = g.index;
  if (Object.values(g.attributes).some((a) => (a as unknown as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute)) return null;
  g.computeBoundingBox();
  const b = g.boundingBox!, size = b.getSize(new THREE.Vector3()), h = Math.max(size.x, size.y, size.z) / cells || 1;
  const first = new Map<number, number>(), to = new Uint32Array(n), nrm = g.attributes.normal as THREE.BufferAttribute | undefined;
  for (let i = 0; i < n; i++) {
    // facing is part of the key, so thin leaves keep both sides
    const face = nrm ? (nrm.getX(i) > 0 ? 1 : 0) + (nrm.getY(i) > 0 ? 2 : 0) + (nrm.getZ(i) > 0 ? 4 : 0) : 0;
    const k = ((Math.round((p.getX(i) - b.min.x) / h) * 64 + Math.round((p.getY(i) - b.min.y) / h)) * 64 + Math.round((p.getZ(i) - b.min.z) / h)) * 8 + face;
    const f = first.get(k); if (f === undefined) { first.set(k, i); to[i] = i; } else to[i] = f;
  }
  const out: number[] = [], seen = new Set<string>(), cnt = ix ? ix.count : n, at = (i: number): number => to[ix ? ix.getX(i) : i];
  for (let t = 0; t < cnt; t += 3) {
    const a = at(t), c = at(t + 1), d = at(t + 2);
    if (a === c || c === d || a === d) continue;
    const key = [a, c, d].sort((x, y) => x - y).join(); if (seen.has(key)) continue;
    seen.add(key); out.push(a, c, d);
  }
  if (out.length > cnt * 0.6 || out.length < 24) return null;
  const f = new THREE.BufferGeometry(), slot = new Map<number, number>(), keep: number[] = [];
  const idx = out.map((v) => { let s = slot.get(v); if (s === undefined) { slot.set(v, (s = keep.length)); keep.push(v); } return s; });
  const list = ix ? keep : out; // stay indexed or not, like the original: the shader pipeline is shared
  for (const [name, a0] of Object.entries(g.attributes)) {
    const a = a0 as THREE.BufferAttribute, S = a.itemSize, arr = new (a.array.constructor as new (n: number) => Float32Array)(list.length * S);
    list.forEach((v, i) => { for (let c = 0; c < S; c++) arr[i * S + c] = a.array[v * S + c]; });
    f.setAttribute(name, new THREE.BufferAttribute(arr, S, a.normalized));
  }
  if (ix) f.setIndex(idx);
  return f;
}

export class SceneryCull {
  private fam: Family[] = [];
  private dirty = true;
  private at = new THREE.Vector3(1e9, 0, 0); private dir = new THREE.Vector3(); private d = new THREE.Vector3();
  private m = new THREE.Matrix4(); private planes = new Float64Array(16);
  /** instances drawn / known (stats) */
  readonly count = { drawn: 0, all: 0 };

  add(mesh: Scattered, o: { thin?: boolean } = {}): void {
    const n = shownOf(mesh);
    this.fam.push({
      mesh, matrix: (mesh.instanceMatrix.array as Float32Array).slice(0, n * 16), colour: tintsOf(mesh) ? (tintsOf(mesh)!.array as Float32Array).slice(0, n * 3) : null,
      ...this.shapes(shapeOf(mesh), n), thin: !!o.thin,
    });
    mesh.frustumCulled = false; // its instances are
  }
  private shapes(g: THREE.BufferGeometry, n: number): Pick<Family, 'r' | 'near' | 'far'> {
    g.computeBoundingSphere();
    const s = g.boundingSphere!, tris = (g.index?.count ?? g.attributes.position.count) / 3;
    return { r: s.center.length() + s.radius, near: g, far: tris > 150 && tris * n > 12000 ? coarse(g) : null };
  }
  /** a family got its real shape after it was added (rocks that were still downloading) */
  reshape(mesh: Scattered, g: THREE.BufferGeometry): void {
    const f = this.fam.find((q) => q.mesh === mesh);
    if (f) { f.far?.dispose(); Object.assign(f, this.shapes(g, f.matrix.length / 16)); this.dirty = true; }
  }
  /** a family's matrices, to edit (clearArea, regrow); call touch() after */
  matrices(mesh: Scattered): Float32Array | null { return this.fam.find((f) => f.mesh === mesh)?.matrix ?? null; }
  touch(): void { this.dirty = true; }

  update(cam: THREE.Camera): void {
    cam.updateMatrixWorld();
    const e = cam.matrixWorld.elements, p = this.d.set(e[12], e[13], e[14]);
    if (!this.dirty && p.distanceToSquared(this.at) < 4 && -(e[8] * this.dir.x + e[9] * this.dir.y + e[10] * this.dir.z) > 0.9997) return;
    this.dirty = false; this.at.copy(p); this.dir.set(-e[8], -e[9], -e[10]);
    const v = this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements, P = this.planes;
    for (let k = 0; k < 4; k++) {
      const row = k < 2 ? 0 : 1, sg = k & 1 ? -1 : 1, a = v[3] + sg * v[row], b = v[7] + sg * v[row + 4], c = v[11] + sg * v[row + 8], d = v[15] + sg * v[row + 12], l = Math.sqrt(a * a + b * b + c * c) || 1;
      P[k * 4] = a / l; P[k * 4 + 1] = b / l; P[k * 4 + 2] = c / l; P[k * 4 + 3] = d / l;
    }
    // how far the view looks: distance to the ground along the middle of the picture
    const look = this.dir.y < -0.05 ? Math.min(400, p.y / -this.dir.y) : 400, far = look > FAR, thinTo = Math.min(1, (70 / look) ** 1.5);
    this.count.drawn = this.count.all = 0;
    for (const f of this.fam) {
      const g = far && f.far ? f.far : f.near;
      if (shapeOf(f.mesh) !== g) setShape(f.mesh, g);
      const M = f.matrix, out = f.mesh.instanceMatrix.array as Float32Array, C = f.colour, co = C ? tintsOf(f.mesh)!.array as Float32Array : null, n = M.length / 16;
      let k = 0;
      for (let i = 0; i < n; i++) {
        const o = i * 16, s = Math.max(Math.abs(M[o]) + Math.abs(M[o + 1]) + Math.abs(M[o + 2]), Math.abs(M[o + 5]));
        if (s === 0 || (f.thin && thinTo < 1 && (i * 0.618034) % 1 > thinTo)) continue;
        const x = M[o + 12], y = M[o + 13], z = M[o + 14], R = -(f.r * s + MARGIN + 0.04 * look);
        if (P[0] * x + P[1] * y + P[2] * z + P[3] < R || P[4] * x + P[5] * y + P[6] * z + P[7] < R || P[8] * x + P[9] * y + P[10] * z + P[11] < R || P[12] * x + P[13] * y + P[14] * z + P[15] < R) continue;
        const q = k * 16; for (let c = 0; c < 16; c++) out[q + c] = M[o + c];
        if (co) { co[k * 3] = C![i * 3]; co[k * 3 + 1] = C![i * 3 + 1]; co[k * 3 + 2] = C![i * 3 + 2]; }
        k++;
      }
      this.count.drawn += k; this.count.all += n;
      if (own(f.mesh)) f.mesh.shown = k; else f.mesh.count = k;
      f.mesh.visible = k > 0;
      for (const [a, w] of [[f.mesh.instanceMatrix, 16], [tintsOf(f.mesh), 3]] as const) if (a && k) { a.clearUpdateRanges(); a.addUpdateRange(0, k * w); a.needsUpdate = true; }
    }
  }
  dispose(): void { for (const f of this.fam) { setShape(f.mesh, f.near); f.far?.dispose(); } }
}
