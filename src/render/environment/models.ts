// CC0 photoscanned rock shapes (Poly Haven, simplified by tools/env-rocks.mjs into one small GLB).
// Geometry only: POSITION, NORMAL and baked AO in COLOR_0; surfaces come from the triplanar rock scan.
// Every shape is normalised: centred, bottom at y = 0, largest horizontal half-extent = 1.
import * as THREE from 'three/webgpu';
import { fetchBytes } from '../../load/net';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export type RockShapes = Map<string, THREE.BufferGeometry>;

const URL_ROCKS = `${(import.meta as any).env?.BASE_URL ?? '/'}assets/models/env/rocks.glb`;
let rocks: Promise<RockShapes> | null = null;
let loaded: RockShapes | null = null;
/** the shapes if they are in already */
export const rockShapesNow = (): RockShapes | null => loaded;

async function parse(buf: ArrayBuffer): Promise<RockShapes> {
  const gltf = await new GLTFLoader().parseAsync(buf, '');
  const out: RockShapes = new Map();
  gltf.scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const g = m.geometry;
    const n = g.getAttribute('position').count;
    // the prop material reads a per-vertex emissive; rocks have none
    g.setAttribute('aEmissive', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.computeBoundingSphere();
    out.set(m.name || o.name, g);
  });
  return out;
}

/** headless renders: hand over the GLB bytes before building the environment */
export function provideRockShapes(buf: ArrayBuffer) {
  rocks = parse(buf);
}

/** loads once and is shared by every biome (never dispose these geometries) */
export function rockShapes(): Promise<RockShapes> {
  if (!rocks && typeof location === 'undefined') rocks = Promise.resolve(new Map()); // Node tests: procedural stand-ins
  if (!rocks) {
    rocks = fetchBytes(URL_ROCKS)
      .then(parse)
      .then((m) => (loaded = m))
      .catch((e) => { console.warn('env rock shapes failed', e); return new Map() as RockShapes; });
  }
  return rocks;
}
