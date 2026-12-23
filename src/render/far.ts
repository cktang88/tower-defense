// A simpler shape for big merged buildings: what the sun's shadow map always draws (its texels are 8 cm and more), and what
// the camera sees once a step of the grid is no more than a few pixels.
import * as THREE from 'three/webgpu';
import { runNow } from '../perf/scheduler';

/** Drawn into the shadow map only: the sun's shadow camera looks at this layer too (environment/sky.ts), the others do not. */
export const SHADOW_ONLY = 1;

const SLICE = 60000;
/**
 * The same shape with vertices merged on a grid of `h`; null when that leaves out less than `worth` of its triangles.
 * It has the same attributes, and is indexed or not like the original, so it needs no shader of its own.
 */
export const clustered = (g: THREE.BufferGeometry, h: number, worth = 0.4): THREE.BufferGeometry | null => runNow(clusterJob(g, h, worth));
/** the same in slices: the fortress has 700,000 corners */
export function* clusterJob(g: THREE.BufferGeometry, h: number, worth = 0.4): Generator<void, THREE.BufferGeometry | null> {
  const p = g.attributes.position as THREE.BufferAttribute, n = p.count, ix = g.index;
  if (Object.values(g.attributes).some((a) => (a as unknown as { isInterleavedBufferAttribute?: boolean }).isInterleavedBufferAttribute)) return null;
  if (!g.boundingBox) g.computeBoundingBox();
  const b = g.boundingBox!, P = p.array, N = g.attributes.normal?.array;
  const first = new Map<number, number>(), to = new Uint32Array(n);
  for (let i = 0, o = 0; i < n; i++, o += 3) {
    if (i % SLICE === SLICE - 1) yield;
    // facing is part of the key, so thin leaves keep both sides
    const face = N ? (N[o] > 0 ? 1 : 0) + (N[o + 1] > 0 ? 2 : 0) + (N[o + 2] > 0 ? 4 : 0) : 0;
    const k = ((Math.round((P[o] - b.min.x) / h) * 8192 + Math.round((P[o + 1] - b.min.y) / h)) * 8192 + Math.round((P[o + 2] - b.min.z) / h)) * 8 + face;
    const f = first.get(k); if (f === undefined) { first.set(k, i); to[i] = i; } else to[i] = f;
  }
  const out: number[] = [], own: number[] = [], seen = new Set<number>(), cnt = ix ? ix.count : n, at = (i: number): number => to[ix ? ix.getX(i) : i];
  for (let t = 0; t < cnt; t += 3) {
    if (t % (SLICE * 3) === SLICE * 3 - 3) yield;
    const a = at(t), c = at(t + 1), d = at(t + 2);
    if (a === c || c === d || a === d) continue;
    const lo = Math.min(a, c, d), hi = Math.max(a, c, d);
    if (n < 131072) { const key = (lo * 131072 + (a + c + d - lo - hi)) * 131072 + hi; if (seen.has(key)) continue; seen.add(key); }
    out.push(a, c, d); if (!ix) own.push(t, t + 1, t + 2);
  }
  if (out.length > cnt * (1 - worth) || out.length < 24) return null;
  const f = new THREE.BufferGeometry(), slot = new Map<number, number>(), keep: number[] = [];
  const idx = ix ? out.map((v) => { let s = slot.get(v); if (s === undefined) { slot.set(v, (s = keep.length)); keep.push(v); } return s; }) : null;
  for (const [name, a0] of Object.entries(g.attributes)) {
    yield;
    const a = a0 as THREE.BufferAttribute, S = a.itemSize, list = ix ? keep : name === 'position' ? out : own /* a moved corner keeps its colour */, arr = new (a.array.constructor as new (n: number) => Float32Array)(list.length * S);
    for (let i = 0; i < list.length; i++) for (let c = 0; c < S; c++) arr[i * S + c] = a.array[list[i] * S + c];
    f.setAttribute(name, new THREE.BufferAttribute(arr, S, a.normalized));
  }
  if (idx) f.setIndex(idx);
  return f;
}

/** pixels a step of the grid may cover before the full shape is shown; corners move by about half a step */
const STEP_PX = 3.5;

/** Buildings with a simpler shape beside the full one. The two take turns by layer, so whoever owns `visible` never notices. */
export class FarShapes {
  private list: { mesh: THREE.Mesh; far: THREE.Mesh; cast?: THREE.Mesh }[] = []; private box = new THREE.Box3(); private off = false; private p = new THREE.Vector3();
  /** `h`: the grid's step in metres; `shade`: a coarser one for the shadow map alone */
  constructor(private h: number, private shade = 0) {}
  /** call it again when the mesh gets another geometry */
  add(mesh: THREE.Mesh): void { runNow(this.addJob(mesh)); }
  *addJob(mesh: THREE.Mesh): Generator<void, void> {
    this.drop(mesh);
    mesh.updateWorldMatrix(true, false);
    const g = yield* clusterJob(mesh.geometry, this.h / mesh.matrixWorld.getMaxScaleOnAxis());
    if (!g) return;
    const far = new THREE.Mesh(g, mesh.material);
    far.name = `${mesh.name || mesh.parent?.name || 'building'}-far`;
    far.castShadow = mesh.castShadow || !!mesh.userData.casts; far.receiveShadow = mesh.receiveShadow; far.userData = { ...mesh.userData };
    mesh.castShadow = false; delete mesh.userData.casts;
    const s = this.shade ? yield* clusterJob(g, this.shade / mesh.matrixWorld.getMaxScaleOnAxis(), 0.25) : null, cast = s ? new THREE.Mesh(s, mesh.material) : undefined;
    if (cast) { cast.name = `${far.name}-shadow`; cast.castShadow = far.castShadow; cast.receiveShadow = far.receiveShadow; cast.userData = { ...far.userData }; cast.layers.set(SHADOW_ONLY); far.castShadow = false; delete far.userData.casts; mesh.add(cast); }
    mesh.add(far); this.list.push({ mesh, far, cast });
    this.box.makeEmpty(); for (const l of this.list) this.box.union(new THREE.Box3().setFromObject(l.mesh));
    this.show();
  }
  drop(mesh: THREE.Mesh): void {
    const k = this.list.findIndex((l) => l.mesh === mesh); if (k < 0) return;
    const { far, cast } = this.list.splice(k, 1)[0], by = cast ?? far;
    mesh.castShadow = by.castShadow || !!by.userData.casts; if (cast) { mesh.remove(cast); cast.geometry.dispose(); } mesh.layers.mask = 1; mesh.remove(far); far.geometry.dispose();
  }
  private show(): void { for (const { mesh, far, cast } of this.list) { mesh.layers.mask = this.off ? 0 : 1; far.layers.mask = (this.off ? 1 : 0) | (cast ? 0 : 1 << SHADOW_ONLY); } }
  /** once a frame; `height`: of the picture, in pixels */
  look(cam: THREE.PerspectiveCamera, height: number): void {
    const d = this.box.distanceToPoint(this.p.setFromMatrixPosition(cam.matrixWorld)), px = (this.h * height) / (Math.max(1, d) * 2 * Math.tan((cam.fov * Math.PI) / 360));
    const off = px < STEP_PX * (this.off ? 1.08 : 1);
    if (off !== this.off) { this.off = off; this.show(); }
  }
  get far(): boolean { return this.off; }
  dispose(): void { for (const { mesh } of this.list.slice()) this.drop(mesh); }
}
