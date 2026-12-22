// Render-free visual checks: answer "is it big / aligned / visible enough?" with maths, not pixels.
// Use from tests or scripts (node --import tsx). Pure three maths: no GPU, no browser.
import * as THREE from 'three/webgpu';

/** The default gameplay camera: 56° pitch, 120 m away, 50° vertical FOV, 720 px tall. */
export function gameplayCamera(target = new THREE.Vector3(), dist = 120, pitch = 0.98, yaw = 0, aspect = 16 / 9) {
  const cam = new THREE.PerspectiveCamera(38, aspect, 0.5, 2000); // the lens of src/render/engine.ts
  cam.position.set(target.x + Math.sin(yaw) * Math.cos(pitch) * dist, target.y + Math.sin(pitch) * dist, target.z + Math.cos(yaw) * Math.cos(pitch) * dist);
  cam.lookAt(target); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
  return cam;
}

/** On-screen height and width in pixels of an object's world bounding box. */
export function projectedPx(obj: THREE.Object3D, cam: THREE.Camera, viewH = 720, aspect = 16 / 9) {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  const v = new THREE.Vector3();
  for (let i = 0; i < 8; i++) {
    v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(cam);
    x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
  }
  return { w: ((x1 - x0) / 2) * viewH * aspect, h: ((y1 - y0) / 2) * viewH, box };
}

/** Angle (radians) between where a barrel points and the direction to its target: muzzle alignment checks. */
export function aimError(pivot: THREE.Vector3, barrelDir: THREE.Vector3, target: THREE.Vector3) {
  return barrelDir.clone().normalize().angleTo(target.clone().sub(pivot).normalize());
}

/** Relative luminance and WCAG-style contrast between two sRGB colours: actor vs ground readability. */
export function luminance(c: THREE.Color) { const l = (x: number) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); return 0.2126 * l(c.r) + 0.7152 * l(c.g) + 0.0722 * l(c.b); }
export function contrast(a: THREE.Color, b: THREE.Color) { const la = luminance(a), lb = luminance(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); }
