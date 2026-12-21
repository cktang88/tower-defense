// Growable instanced draw: a Mesh whose InstancedBufferGeometry carries vec4 per-instance attributes.
import * as THREE from 'three/webgpu';
import { MAX_ENEMIES } from '../../sim/types';

export class InstPool {
  mesh: THREE.Mesh;
  cap: number;
  count = 0;
  arrays: Float32Array[] = [];
  private geo: THREE.InstancedBufferGeometry;
  private attrs: THREE.InstancedBufferAttribute[] = [];

  constructor(private base: THREE.BufferGeometry, private names: string[], material: THREE.Material, cap = 256, radius = 300) {
    // draw non-indexed only: regrown instanced geometries never depend on a shared element buffer binding
    if (base.index) this.base = base.toNonIndexed();
    this.cap = cap;
    this.geo = this.makeGeo(cap);
    this.mesh = new THREE.Mesh(this.geo, material);
    this.mesh.frustumCulled = false;
    this.base.boundingSphere = new THREE.Sphere(new THREE.Vector3(), radius);
  }

  private makeGeo(cap: number): THREE.InstancedBufferGeometry {
    const g = new THREE.InstancedBufferGeometry();
    for (const k of Object.keys(this.base.attributes)) g.setAttribute(k, this.base.attributes[k]);
    const old = this.arrays;
    this.arrays = []; this.attrs = [];
    this.names.forEach((n, i) => {
      const arr = new Float32Array(cap * 4);
      if (old[i]) arr.set(old[i].subarray(0, Math.min(old[i].length, arr.length)));
      const a = new THREE.InstancedBufferAttribute(arr, 4);
      a.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(n, a);
      this.arrays.push(arr); this.attrs.push(a);
    });
    g.instanceCount = 0;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 300);
    g.boundingBox = new THREE.Box3(new THREE.Vector3(-300, -50, -300), new THREE.Vector3(300, 100, 300));
    return g;
  }

  /** make room for index n (call before writing slot n) */
  ensure(n: number): void {
    if (n < this.cap) return;
    let c = this.cap;
    while (c <= n) c *= 2;
    c = Math.min(c, MAX_ENEMIES);
    if (n >= c) return;
    this.cap = c;
    // old geometry's instance buffers are abandoned (not disposed: dispose would free shared base buffers)
    this.geo = this.makeGeo(c);
    this.mesh.geometry = this.geo;
  }

  commit(): void {
    this.geo.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    if (this.count === 0) return;
    for (const a of this.attrs) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.count * 4);
      a.needsUpdate = true;
    }
  }
}
