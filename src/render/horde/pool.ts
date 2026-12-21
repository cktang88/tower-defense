// Growable instanced draw: a Mesh whose InstancedBufferGeometry carries vec4 per-instance attributes,
// interleaved in ONE instance buffer (WebGPU caps a pipeline at 8 vertex buffers).
// Write slot k, attribute a, component c at data[k * stride + a * 4 + c].
import * as THREE from 'three/webgpu';
import { MAX_ENEMIES } from '../../sim/types';

export class InstPool {
  mesh: THREE.Mesh;
  cap: number;
  count = 0;
  /** interleaved instance data, `stride` floats per instance */
  data: Float32Array;
  readonly stride: number;
  private geo: THREE.InstancedBufferGeometry;
  private ib!: THREE.InstancedInterleavedBuffer;

  constructor(private base: THREE.BufferGeometry, private names: string[], material: THREE.Material, cap = 256, radius = 300) {
    this.stride = names.length * 4;
    this.cap = cap;
    this.data = new Float32Array(0);
    this.geo = this.makeGeo(cap);
    this.mesh = new THREE.Mesh(this.geo, material);
    this.mesh.frustumCulled = false;
    this.base.boundingSphere = new THREE.Sphere(new THREE.Vector3(), radius);
  }

  private makeGeo(cap: number): THREE.InstancedBufferGeometry {
    const g = new THREE.InstancedBufferGeometry();
    for (const k of Object.keys(this.base.attributes)) g.setAttribute(k, this.base.attributes[k]);
    if (this.base.index) g.setIndex(this.base.index);
    const arr = new Float32Array(cap * this.stride);
    arr.set(this.data.subarray(0, Math.min(this.data.length, arr.length)));
    this.data = arr;
    this.ib = new THREE.InstancedInterleavedBuffer(arr, this.stride, 1);
    this.ib.setUsage(THREE.DynamicDrawUsage);
    this.names.forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(this.ib, 4, i * 4)));
    g.instanceCount = 0;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 300);
    g.boundingBox = new THREE.Box3(new THREE.Vector3(-300, -50, -300), new THREE.Vector3(300, 100, 300));
    return g;
  }

  /** make room for index n (call before writing slot n); returns false when the pool is full */
  ensure(n: number): boolean {
    if (n < this.cap) return true;
    let c = this.cap;
    while (c <= n) c *= 2;
    c = Math.min(c, MAX_ENEMIES);
    if (n >= c) return false;
    this.cap = c;
    // old geometry's instance buffer is abandoned (not disposed: dispose would free shared base buffers)
    this.geo = this.makeGeo(c);
    this.mesh.geometry = this.geo;
    return true;
  }

  commit(): void {
    this.geo.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    if (this.count === 0) return;
    this.ib.clearUpdateRanges();
    this.ib.addUpdateRange(0, this.count * this.stride);
    this.ib.needsUpdate = true;
  }
}
