// Which foes can the camera see? Four side planes and the near plane, tested as spheres. The camera may still move after the
// horde is written (follow, shake), so the sphere gets a margin that grows with distance.
import * as THREE from 'three/webgpu';

export class ViewCull {
  private p = new Float64Array(20);
  private m = new THREE.Matrix4();
  private cx = 0; private cy = 0; private cz = 0;

  set(cam: THREE.Camera): void {
    cam.updateMatrixWorld();
    const e = this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements;
    // left, right, bottom, top: row 4 +- row 1 / 2; near: row 4 (w > 0)
    const P = this.p;
    for (let k = 0; k < 5; k++) {
      const row = k < 2 ? 0 : 1, sg = k & 1 ? -1 : 1, q = k * 4;
      let a = e[3], b = e[7], c = e[11], d = e[15];
      if (k < 4) { a += sg * e[row]; b += sg * e[row + 4]; c += sg * e[row + 8]; d += sg * e[row + 12]; }
      const l = Math.sqrt(a * a + b * b + c * c) || 1;
      P[q] = a / l; P[q + 1] = b / l; P[q + 2] = c / l; P[q + 3] = d / l;
    }
    const w = cam.matrixWorld.elements;
    this.cx = w[12]; this.cy = w[13]; this.cz = w[14];
  }

  /**
   * hidden() for foe i, one metre up, radius from its type: plain arrays and integers in, so no number is boxed on the way
   * (ten thousand calls a frame were half a megabyte of garbage)
   */
  foe(X: Float32Array, Y: Float32Array, Z: Float32Array, i: number, radii: Float32Array, type: number): boolean {
    const P = this.p, x = X[i], y = Y[i] + 1, z = Z[i], R = -(radii[type] + 0.03 * (Math.abs(x - this.cx) + Math.abs(y - this.cy) + Math.abs(z - this.cz)));
    return P[0] * x + P[1] * y + P[2] * z + P[3] < R || P[4] * x + P[5] * y + P[6] * z + P[7] < R
      || P[8] * x + P[9] * y + P[10] * z + P[11] < R || P[12] * x + P[13] * y + P[14] * z + P[15] < R
      || P[16] * x + P[17] * y + P[18] * z + P[19] < R;
  }

  /** true when a sphere of radius r around the point is outside the view */
  hidden(x: number, y: number, z: number, r: number): boolean {
    const P = this.p, R = -(r + 0.03 * (Math.abs(x - this.cx) + Math.abs(y - this.cy) + Math.abs(z - this.cz)));
    return P[0] * x + P[1] * y + P[2] * z + P[3] < R || P[4] * x + P[5] * y + P[6] * z + P[7] < R
      || P[8] * x + P[9] * y + P[10] * z + P[11] < R || P[12] * x + P[13] * y + P[14] * z + P[15] < R
      || P[16] * x + P[17] * y + P[18] * z + P[19] < R;
  }
}
