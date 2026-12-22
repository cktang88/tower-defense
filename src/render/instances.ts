// three sends an InstancedMesh of up to 1024 instances to the graphics card as a uniform block, the whole of it, every frame,
// changed or not. With room for more than that it uses a vertex buffer, uploaded only when it changes.
import type * as THREE from 'three/webgpu';

const UNIFORM_LIMIT = 1024;
/** capacity to ask for when `n` instances are needed */
export const roomFor = (n: number): number => Math.max(n, UNIFORM_LIMIT + 1);
/** draw only the first n */
export function roomy<T extends THREE.InstancedMesh>(m: T, n: number): T { m.count = n; return m; }
