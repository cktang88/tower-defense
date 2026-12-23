// The ground, the mountains round it and their woods are one mesh each, and most of it is behind the edge of the picture. Their triangles lie in
// rows from north to south, so the rows in view are one piece of the index: still one draw, and no buffer changes.
import * as THREE from 'three/webgpu';

const ROWS = 100, LOW = -30, HIGH = 130;
interface Land { mesh: THREE.Mesh; half: number; hole: number; first: Uint32Array; last: Uint32Array }

export class RowCull {
  private list: Land[] = []; private v = new THREE.Vector3(); /** what is seen of the land: x0, x1, z0, z1 */ readonly box = [0, 0, 0, 0];
  /** `half`: the land reaches from -half to half; `hole`: nothing of it lies within this many metres of the middle */
  add(mesh: THREE.Mesh, half: number, hole = 0): void {
    const g = mesh.geometry, p = g.attributes.position, P = p.array, I = g.index?.array, n = I ? I.length : p.count, first = new Uint32Array(ROWS).fill(n), last = new Uint32Array(ROWS);
    for (let t = 0; t < n; t += 3) {
      let a = 1e9, b = -1e9; for (let k = 0; k < 3; k++) { const z = P[(I ? I[t + k] : t + k) * 3 + 2]; if (z < a) a = z; if (z > b) b = z; }
      for (let r = this.row(a, half), e = this.row(b, half); r <= e; r++) { first[r] = Math.min(first[r], t); last[r] = Math.max(last[r], t + 3); }
    }
    this.list.push({ mesh, half, hole, first, last });
  }
  private row(z: number, half: number): number { return Math.max(0, Math.min(ROWS - 1, Math.floor((z + half) / (2 * half) * ROWS))); }
  look(cam: THREE.PerspectiveCamera): void {
    cam.updateMatrixWorld(); const e = cam.matrixWorld.elements, x = e[12], y = e[13], z = e[14], B = this.box, v = this.v;
    B[0] = B[2] = 1e9; B[1] = B[3] = -1e9;
    const see = (X: number, Z: number): void => { B[0] = Math.min(B[0], X); B[1] = Math.max(B[1], X); B[2] = Math.min(B[2], Z); B[3] = Math.max(B[3], Z); };
    if (y < HIGH) see(x, z);
    // the four edges of the view, where they pass through the heights that land can have
    for (let k = 0; k < 4; k++) {
      v.set(k & 1 ? 1.02 : -1.02, k & 2 ? 1.02 : -1.02, 0.5).unproject(cam); const dx = v.x - x, dy = v.y - y, dz = v.z - z, l = Math.hypot(dx, dy, dz);
      for (const h of [LOW, HIGH]) { const t = (h - y) / dy; if (t > 0) see(x + dx * Math.min(t, 2000 / l), z + dz * Math.min(t, 2000 / l)); else if (h === LOW) see(x + dx * 2000 / l, z + dz * 2000 / l); }
    }
    for (const { mesh, half, hole, first, last } of this.list) {
      mesh.visible = !(B[0] > -hole && B[1] < hole && B[2] > -hole && B[3] < hole); if (!mesh.visible) continue;
      let a = Infinity, b = 0; for (let r = this.row(B[2], half), e = this.row(B[3], half); r <= e; r++) { a = Math.min(a, first[r]); b = Math.max(b, last[r]); }
      mesh.geometry.setDrawRange(a < b ? a : 0, Math.max(0, b - a));
    }
  }
}
