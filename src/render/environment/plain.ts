// How plain far things are drawn. Zooming out, the rock's scan and relief fade to their mean (propMat.ts, `plain`), and once nothing of
// them is left the cheap far material takes over: the picture on both sides of that moment is the same, so nothing pops.
import * as THREE from 'three/webgpu';
import { plain, relief } from './propMat';

/** metres to the middle of the view between which things go plain */
export const PLAIN = [80, 94] as const;
const ss01 = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** what the picture setting saves on the land (perf/quality.ts): metres nearer that things go plain and simple, and the share of the ground's stones and tufts */
export const thrift = { near: 0, ground: 1, set(rel: number, near: number, ground: number): void { relief.value = rel; this.near = near; this.ground = ground; } };
const v = new THREE.Vector3();

/** 0..1 for this camera: by the distance to the ground in the middle of the picture, and at its lower edge, so that nothing near the eye is plain when it looks along the land */
export function plainFor(cam: THREE.Camera, by = thrift.near): number {
  const e = cam.matrixWorld.elements, y = e[13], mid = -e[9] < -0.05 ? y / e[9] : 400;
  v.set(0, -1, 0.5).unproject(cam); const dx = v.x - e[12], dy = v.y - y, dz = v.z - e[14], low = dy < 0 ? (y / -dy) * Math.hypot(dx, dy, dz) : 400;
  return Math.min(ss01(PLAIN[0] - by, PLAIN[1] - by, mid), ss01(0.65 * (PLAIN[0] - by), 0.75 * (PLAIN[1] - by), low));
}
/** sets how plain things are; true when the far material may stand in */
export function goPlain(cam: THREE.Camera): boolean { plain.value = plainFor(cam); return plain.value >= 1; }
