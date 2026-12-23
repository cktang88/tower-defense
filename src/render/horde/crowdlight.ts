// The crowd's own cheap light: one sun, the back light, sky and ground, added up directly instead of through three's full lit
// material with its lamps, shadow lookups and reflections. Quads (impostor.ts) and crowd meshes (skinned.ts) share it, so a
// foe does not change brightness when it changes from one to the other.
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { LampField } from '../lamps';
import { BIOMES } from '../environment/biomes';
import { GRADES } from '../post/grade';
import { crowdEdgeTint, crowdGain, hordeFill, hordeValue } from './material';

type N = any;
const { uniform, max, dot, mix, float, smoothstep, vec3 } = TSL as N;

const sunDir = uniform(new THREE.Vector3(0, 1, 0)), sunCol = uniform(new THREE.Color()), backDir = uniform(new THREE.Vector3(0, 1, 0)), backCol = uniform(new THREE.Color());
const sky = uniform(new THREE.Color()), earth = uniform(new THREE.Color());

/** the same sun and sky for smoke (fx/flip.ts) */
export const crowdSun = { dir: sunDir, sun: sunCol, sky, earth };

/** colour of a surface `base` facing `n` (world), readability lift included; the counterpart of hordeFragment() */
export function crowdLit(base: N, n: N): N {
  const dark = float(1).sub(smoothstep(0.2, 0.6, dot(base, vec3(0.2126, 0.7152, 0.0722)))).mul(0.85).add(0.15);
  const body = base.mul(mix(float(1), hordeValue, dark));
  const E = sunCol.mul(max(dot(n, sunDir), 0)).add(backCol.mul(max(dot(n, backDir), 0))).add(mix(earth, sky, n.y.mul(0.5).add(0.5)));
  return body.mul(E).mul(0.88 / Math.PI).add(body.mul(dark).mul(hordeFill)).mul(crowdGain);
}

let rig: { scene: THREE.Scene; sun: THREE.DirectionalLight | null; back: THREE.DirectionalLight | null; hemi: THREE.HemisphereLight | null; field?: LampField } | null = null;
const luma = (c: THREE.Color): number => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b, tmp = new THREE.Color();
/** light on a foe seen from above, half of it turned to the sun */
const onFoe = (sun: number, si: number, hemi: number, hi: number): number => luma(tmp.setHex(sun)) * si * 0.5 + luma(tmp.setHex(hemi)) * hi;
/** how much brighter than that a foe is under an hour, no more: a whole crowd in the running game adds up, and burned out to white at twice this */
const CLEAR: Record<string, number> = { barrows: 1.2, frost: 1.2, inferno: 1.0 };
/** ... and how strong the sun's edge round it is: small and thin foes are mostly outline */
const EDGE: Record<string, number> = { barrows: 1.5, frost: 1.6, inferno: 1.5 };
let edgeK = 1.5;
/** Foes were painted for the plain light of their land (biomes.ts). An hour (hours.ts) brings a stronger sun and opens the film,
 *  and the crowd, which knows no shadow, would burn out to white. So it is lit in the hour's colours but as brightly as it was painted for.
 *  exposure: what the post stack multiplies a foe with before the film curve; 0 without hours. post false (Low): the renderer's own exposure. */
export function exposeCrowd(biome: string, exposure: number, post = true): void {
  const B = BIOMES[biome as keyof typeof BIOMES] ?? BIOMES.barrows, G = GRADES[biome as keyof typeof GRADES] ?? GRADES.barrows;
  edgeK = exposure ? EDGE[biome] ?? 1.5 : 1.5;
  if (!exposure || !rig?.sun || !rig.hemi) { crowdGain.value = 1; return; }
  const was = onFoe(B.sunColor, B.sunIntensity, B.hemiSky, B.hemiIntensity) * B.exposure * (post ? G.actorGain : 1);
  crowdGain.value = (CLEAR[biome] ?? 1) * was / ((luma(rig.sun.color) * rig.sun.intensity * 0.5 + luma(rig.hemi.color) * rig.hemi.intensity) * exposure);
}

/** once a frame: copy the scene's sun, back light and sky */
export function updateCrowdLight(scene: THREE.Scene): void {
  if (!rig || rig.scene !== scene) {
    const r = { scene, sun: null as THREE.DirectionalLight | null, back: null as THREE.DirectionalLight | null, hemi: null as THREE.HemisphereLight | null, field: undefined as LampField | undefined };
    scene.traverse((o: N) => { if (o.isHemisphereLight) r.hemi ??= o; else if (o.isLampField) r.field = o; else if (o.isDirectionalLight) { if (!r.sun && (o.name === 'sun' || o.castShadow)) r.sun = o; else r.back ??= o; } });
    if (!r.sun) { r.sun = r.back; r.back = null; }
    if (!r.sun && !r.hemi) return; // not lit yet
    rig = r;
  }
  const set = (d: N, c: N, l: THREE.DirectionalLight): void => { d.value.copy(l.position).sub(l.target.position).normalize(); c.value.copy(l.color).multiplyScalar(l.intensity); };
  if (rig.sun) set(sunDir, sunCol, rig.sun);
  if (rig.back) set(backDir, backCol, rig.back);
  const edge = rig.field?.edge.value, top = edge ? Math.max(edge.r, edge.g, edge.b) : 0;
  if (top > 0) crowdEdgeTint.value.copy(edge!).multiplyScalar(edgeK / top); else crowdEdgeTint.value.setRGB(0.94, 0.97, 1);
  if (rig.hemi) { sky.value.copy(rig.hemi.color).multiplyScalar(rig.hemi.intensity); earth.value.copy(rig.hemi.groundColor).multiplyScalar(rig.hemi.intensity); }
}
