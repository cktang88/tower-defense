// What a tower would hit from here, shown while it is in the hand: the stretches of road inside its reach light up, and only
// those it has a clear line to (sightFrom in sim/map.ts: bridges and tunnels are stone). One draw; nothing while no tower is held.
import * as THREE from 'three/webgpu';
import { attribute, float, varying, vec3 } from 'three/tsl';
import { sightFrom, type MapData } from '../../sim/map';
import type { BridgeSpan } from '../environment/layout';
import { hem, ss } from '../fx/tslutil';
import { roadTop } from './plan';

/** half width of the light on the road, and how far above it */
const HALF = 2.7, UP = 0.22;

/** 1 for every road point a tower at (x, y, z) could hit, per route; pure, for the tests */
export function litRoad(map: MapData, x: number, y: number, z: number, range: number): Uint8Array[] {
  const on = map.over ? sightFrom(map, x, y, z, range) : map.paths.map((p) => new Uint8Array(p.y.length).fill(1));
  map.paths.forEach((p, i) => { for (let k = 0; k < on[i].length; k++) if ((p.pts[k * 2] - x) ** 2 + (p.pts[k * 2 + 1] - z) ** 2 > range * range) on[i][k] = 0; });
  return on;
}

export class ReachRenderer {
  private mesh: THREE.Mesh | null = null;
  private map: MapData | null = null;
  private lit = new THREE.BufferAttribute(new Float32Array(0), 1);
  /** where each route's points start in the buffer; -1: drawn by an earlier route that runs the same way */
  private first: Int32Array[] = [];
  private was = '';
  private material: THREE.MeshBasicNodeMaterial | null = null;
  constructor(private scene: THREE.Object3D) {}

  /** the mesh for a map; also called ahead by the loader, so the first press does not wait for it */
  build(map: MapData, bridges: readonly BridgeSpan[]): THREE.Mesh {
    if (this.mesh && this.map === map) return this.mesh;
    this.drop();
    const pos: number[] = [], side: number[] = [], index: number[] = [], done: { x: number; y: number; z: number }[] = [];
    let n = 0;
    this.first = map.paths.map((p) => {
      const at = new Int32Array(p.y.length).fill(-1), old = done.length;
      for (let k = 0; k < at.length; k++) {
        const x = p.pts[k * 2], z = p.pts[k * 2 + 1], y = roadTop(map, bridges, p, k);
        let twice = false;
        for (let q = 0; q < old && !twice; q++) twice = Math.abs(done[q].x - x) < 0.8 && Math.abs(done[q].z - z) < 0.8 && Math.abs(done[q].y - y) < 2;
        if (twice) continue;
        done.push({ x, y, z });
        const a = Math.max(0, k - 1) * 2, b = Math.min(at.length - 1, k + 1) * 2, dx = p.pts[b] - p.pts[a], dz = p.pts[b + 1] - p.pts[a + 1], l = Math.hypot(dx, dz) || 1;
        for (const s of [-1, 1]) { pos.push(x + (dz / l) * s * HALF, y + UP, z - (dx / l) * s * HALF); side.push(s); }
        if (k && at[k - 1] >= 0) index.push(n - 2, n, n - 1, n - 1, n, n + 1);
        at[k] = n; n += 2;
      }
      return at;
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 1));
    g.setAttribute('aLit', this.lit = new THREE.BufferAttribute(new Float32Array(n), 1)); this.lit.setUsage(THREE.DynamicDrawUsage);
    g.setIndex(index);
    if (!this.material) {
      const m = this.material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, forceSinglePass: true });
      const s = varying(attribute('aSide', 'float')).abs(), lit = varying(attribute('aLit', 'float'));
      // a quiet wash over the road and a finer line along both sides
      m.colorNode = vec3(1, 0.82, 0.42);
      m.opacityNode = float(0.2).add(ss(0.66, 0.78, s).mul(ss(0.92, 0.84, s)).mul(0.45)).mul(ss(0.25, 0.75, lit)).mul(hem(s));
      m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2;
    }
    const mesh = this.mesh = new THREE.Mesh(g, this.material);
    mesh.name = 'reach'; mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 1;
    this.map = map; this.was = '';
    this.scene.add(mesh);
    return mesh;
  }

  /** once a frame: the tower in the hand, or null */
  show(map: MapData, bridges: readonly BridgeSpan[], at: { x: number; y: number; z: number } | null, range = 0): void {
    if (!at || range <= 0) { if (this.mesh) this.mesh.visible = false; return; }
    const mesh = this.build(map, bridges), key = `${at.x.toFixed(1)},${at.y.toFixed(1)},${at.z.toFixed(1)},${range.toFixed(1)}`;
    mesh.visible = true;
    if (key === this.was) return;
    this.was = key;
    const A = this.lit.array as Float32Array;
    A.fill(0);
    litRoad(map, at.x, at.y, at.z, range).forEach((on, i) => { for (let k = 0; k < on.length; k++) { const q = this.first[i][k]; if (q >= 0 && on[k]) A[q] = A[q + 1] = 1; } });
    this.lit.needsUpdate = true;
  }
  private drop(): void { if (this.mesh) { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh = null; } }
}
