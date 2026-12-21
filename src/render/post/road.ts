// Road + ground-height lookup for post-level path emphasis. One 257x257 RG half-float texture:
// R = road mask (map.roadMask), G = terrain height. Post reconstructs the world position of each
// pixel from depth, so only ground pixels on (or just beside) a road get framed; trees, towers and
// units standing over the road do not.
import * as THREE from 'three/webgpu';
import { GRID, MAP_HALF, type MapData } from '../../sim/map';

export const ROAD_TEX_SIZE = GRID + 1;

export function buildRoadTexture(map: MapData, into?: THREE.DataTexture): THREE.DataTexture {
  const n = ROAD_TEX_SIZE;
  const data = into ? (into.image.data as Uint16Array) : new Uint16Array(n * n * 2);
  for (let i = 0; i < n * n; i++) {
    data[i * 2] = THREE.DataUtils.toHalfFloat(map.roadMask[i]);
    data[i * 2 + 1] = THREE.DataUtils.toHalfFloat(map.heights[i]);
  }
  const tex = into ?? new THREE.DataTexture(data, n, n, THREE.RGFormat, THREE.HalfFloatType);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** world xz -> road texture uv (texel centres line up with heightfield vertices) */
export const ROAD_UV = { scale: (n: number) => (GRID / (2 * MAP_HALF)) / n, offset: (n: number) => (MAP_HALF * GRID / (2 * MAP_HALF) + 0.5) / n };
