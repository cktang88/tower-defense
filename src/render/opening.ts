// The picture a battlefield opens with, without a screen: what is in it, for the rules and the tests.
import * as THREE from 'three/webgpu';
import { heightAt, type MapData } from '../sim/map';
import type { Sight } from '../game/approach';
import { CameraRig } from './camera';

/** x and z of the middle, and how far away the camera is */
export type Look = [number, number, number];
/** the roads on their way to the gate: where the first towers go */
export const OPENING: Look = [0, -16, 92];

export function openingCamera(map: MapData, at: Look, aspect = 16 / 9): THREE.PerspectiveCamera {
  const rig = new CameraRig(new THREE.PerspectiveCamera(38, aspect, 0.5, 900));
  rig.ground = (x, z) => heightAt(map, x, z); rig.target.set(at[0], 0, at[1]); rig.dist = rig.wantDist = at[2];
  for (let k = 0; k < 90; k++) rig.update(1 / 60);
  rig.cam.updateMatrixWorld(); rig.cam.updateProjectionMatrix();
  return rig.cam;
}
/** is a place in this camera's picture, clear of its very edge? */
export function sightOf(cam: THREE.Camera): Sight {
  const m = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements;
  return (x, y, z) => {
    const q = m[3] * x + m[7] * y + m[11] * z + m[15];
    return q > 0 && Math.abs(m[0] * x + m[4] * y + m[8] * z + m[12]) < q * 0.96 && Math.abs(m[1] * x + m[5] * y + m[9] * z + m[13]) < q * 0.93;
  };
}
