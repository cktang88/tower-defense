// three sends an InstancedMesh of up to 1024 instances to the graphics card as a uniform block, the whole of it, every frame,
// changed or not. With room for more than that it uses a vertex buffer, uploaded only when it changes.
import * as THREE from 'three/webgpu';
import { Fn, attribute, mat4, normalLocal, positionLocal, transformNormal } from 'three/tsl';

const UNIFORM_LIMIT = 1024;
/** capacity to ask for when `n` instances are needed */
export const roomFor = (n: number): number => Math.max(n, UNIFORM_LIMIT + 1);
/** draw only the first n */
export function roomy<T extends THREE.InstancedMesh>(m: T, n: number): T { m.count = n; return m; }

// three also writes and builds the shader of every InstancedMesh anew, even when material and layout are the same. A ScatterMesh
// carries its places and shades in the geometry instead, so all shapes that use one material (`placed`) use one shader.
type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

export class ScatterMesh extends THREE.Mesh<THREE.InstancedBufferGeometry> {
  readonly isScatter = true;
  readonly instanceMatrix: THREE.InstancedInterleavedBuffer;
  /** not called instanceColor: three would multiply by its own, which nobody fills in */
  readonly tints: THREE.InstancedBufferAttribute;
  private wraps = new Map<THREE.BufferGeometry, THREE.InstancedBufferGeometry>();
  /** the plain shape being drawn */
  shape!: THREE.BufferGeometry;
  constructor(shape: THREE.BufferGeometry, material: THREE.Material, readonly capacity: number) {
    super(undefined, material);
    this.instanceMatrix = new THREE.InstancedInterleavedBuffer(new Float32Array(capacity * 16), 16, 1);
    this.tints = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3).fill(1), 3);
    this.show(shape); this.shown = capacity;
  }
  /** draw this shape at the same places */
  show(shape: THREE.BufferGeometry): void {
    let g = this.wraps.get(shape);
    if (!g) {
      g = new THREE.InstancedBufferGeometry();
      for (const [k, a] of Object.entries(shape.attributes)) g.setAttribute(k, a);
      if (shape.index) g.setIndex(shape.index);
      for (let i = 0; i < 4; i++) g.setAttribute(`iPlace${i}`, new THREE.InterleavedBufferAttribute(this.instanceMatrix, 4, i * 4));
      g.setAttribute('iTint', this.tints);
      this.wraps.set(shape, g);
    }
    g.instanceCount = this.geometry?.instanceCount ?? this.capacity;
    this.shape = shape; this.geometry = g;
  }
  /** a shape that will not be drawn again */
  forget(shape: THREE.BufferGeometry): void { this.wraps.get(shape)?.dispose(); this.wraps.delete(shape); }
  /** how many are drawn: the first of them */
  get shown(): number { return this.geometry.instanceCount; }
  set shown(n: number) { this.geometry.instanceCount = n; }
  setMatrixAt(i: number, m: THREE.Matrix4): void { m.toArray(this.instanceMatrix.array as Float32Array, i * 16); }
  getMatrixAt(i: number, m: THREE.Matrix4): void { m.fromArray(this.instanceMatrix.array as Float32Array, i * 16); }
  free(): void { for (const g of this.wraps.values()) g.dispose(); this.wraps.clear(); }
}

/** Makes a material draw ScatterMeshes: puts every one in its place, then lets the material's own movement act on it. */
export function placed<M extends THREE.NodeMaterial>(m: M): M {
  const own = m.positionNode as N, colour = m.colorNode as N;
  const M: N = mat4(...([0, 1, 2, 3].map((i) => attribute(`iPlace${i}`, 'vec4')) as [N, N, N, N]));
  // also what the shadow pass uses
  m.positionNode = Fn(() => { positionLocal.assign(M.mul(positionLocal).xyz); return own ?? positionLocal; })() as N;
  const setup = m.setupPosition;
  // the facing has to be turned outside positionNode, or only the position's own sums would see it
  m.setupPosition = function (builder: N) { normalLocal.assign(transformNormal(normalLocal, M)); return setup.call(this, builder); };
  if (colour) m.colorNode = colour.mul(attribute('iTint', 'vec3'));
  return m;
}
