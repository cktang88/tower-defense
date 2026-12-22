// Corpse Strata, grey box: the hills as plain lumps on the road, cracks that open and glow as a hill's time runs out.
// Stands in until the real art; reads the sim, never writes it. Only built with ?strata=1.
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { heightAt, pathPoint } from '../../sim/map';
import { STRATA } from '../../sim/strata';
import type { World } from '../../sim/world';

type N = any;
const { attribute, positionWorld, mx_worley_noise_vec2, smoothstep, float, vec3, mix } = TSL as N;
/** half-width of a hill, vertices across it, metres between rows */
const HALF = 5.2, ACROSS = 11, ROW = 1;

export class StrataGreybox {
  readonly mesh: THREE.Mesh;
  /** drawn height per road and station: the sim slides a hill a station (2 m) at a time, the eye should see it flow */
  private H: Float32Array[] = [];
  private rows: { path: number; s: number }[] = [];
  private base: Float32Array;
  private pos: THREE.BufferAttribute; private heat: THREE.BufferAttribute;
  private live = true;

  constructor(private w: World) {
    const xyz: number[] = [], index: number[] = [], P = { x: 0, z: 0, tx: 0, tz: 0 };
    w.map.paths.forEach((p, path) => {
      this.H.push(new Float32Array(Math.floor(p.length / STRATA.step) + 2));
      for (let s = 0, first = true; s <= p.length; s += ROW, first = false) {
        pathPoint(p, s, P);
        const a = xyz.length / 3;
        for (let j = 0; j < ACROSS; j++) { const u = (j / (ACROSS - 1) * 2 - 1) * HALF, x = P.x - P.tz * u, z = P.z + P.tx * u; xyz.push(x, heightAt(w.map, x, z), z); }
        if (!first) for (let j = 0; j < ACROSS - 1; j++) index.push(a + j, a + j - ACROSS, a + j + 1, a + j + 1, a + j - ACROSS, a + j + 1 - ACROSS);
        this.rows.push({ path, s });
      }
    });
    const G = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(xyz), 3); this.heat = new THREE.BufferAttribute(new Float32Array(xyz.length / 3), 1);
    // beside a bridge the ground is far below: the hill's foot stays near the deck
    this.base = Float32Array.from({ length: xyz.length / 3 }, (_, i) => Math.max(xyz[i * 3 + 1], xyz[(Math.floor(i / ACROSS) * ACROSS + (ACROSS >> 1)) * 3 + 1] - 1.2));
    this.pos.setUsage(THREE.DynamicDrawUsage); this.heat.setUsage(THREE.DynamicDrawUsage);
    G.setAttribute('position', this.pos); G.setAttribute('heat', this.heat); G.setIndex(index); G.computeVertexNormals();
    const M = new THREE.MeshStandardNodeMaterial({ roughness: 1, side: THREE.DoubleSide });
    const heat: N = attribute('heat', 'float'), cell: N = mx_worley_noise_vec2(positionWorld.mul(0.75));
    const crack: N = smoothstep(float(0.02).add(heat.mul(0.13)), 0, cell.y.sub(cell.x)).mul(smoothstep(0, 0.15, heat));
    M.colorNode = mix(vec3(0.3, 0.1, 0.075), vec3(0.46, 0.2, 0.15), cell.x);
    M.emissiveNode = vec3(1, 0.36, 0.07).mul(crack).mul(heat.mul(heat).mul(5).add(0.25));
    this.mesh = new THREE.Mesh(G, M); this.mesh.frustumCulled = false; this.mesh.name = 'strata-greybox'; this.mesh.castShadow = this.mesh.receiveShadow = true;
  }

  update(dt: number) {
    const st = this.w.strata, k = Math.min(1, dt * 14);
    let top = 0;
    this.H.forEach((h, path) => { for (let i = 0; i < h.length; i++) { h[i] += (st.height(path, i) - h[i]) * k; if (h[i] > top) top = h[i]; } });
    const on = top > 0.05;
    this.mesh.visible = on;
    if (!on && !this.live) return;
    this.live = on;
    const Y = this.pos.array as Float32Array, T = this.heat.array as Float32Array;
    this.rows.forEach((r, q) => {
      let h = this.at(r.path, r.s), t = 0;
      for (const d of st.dams) { // it bulges and cracks round the crest
        if (d.path !== r.path || d.held <= 0) continue;
        const near = Math.max(0, 1 - Math.abs(r.s - d.s) / 7), f = d.t / d.hold;
        t = Math.max(t, f * Math.min(1, near * 1.6)); h *= 1 + 0.25 * f * near;
      }
      for (let j = 0; j < ACROSS; j++) {
        const u = Math.abs(j / (ACROSS - 1) * 2 - 1), v = q * ACROSS + j;
        Y[v * 3 + 1] = this.base[v] - 0.15 + h * (1 - u ** 3); T[v] = t;
      }
    });
    this.pos.needsUpdate = this.heat.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }
  /** drawn height of the crest line at `s` metres along a road */
  at(path: number, s: number): number {
    const h = this.H[path], q = s / STRATA.step - 0.5, i = Math.floor(q), f = q - i;
    return (h[Math.max(0, i)] ?? 0) * (1 - f) + (h[Math.max(0, i + 1)] ?? 0) * f;
  }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.removeFromParent(); }
}
