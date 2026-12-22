// Camera-facing ribbon strips rebuilt on the CPU every frame (lightning arcs, beams, meteor trails). Joints are
// mitred by sharing one side vector per point, so additive strips do not double up at the bends.
// Crossed-strip lightning idea from VFXPlayground2Gen2ThreeJS TempestGeometry.createLightningPool (MIT,
// (c) 2026 mohamedachrefelouafi); here as a single camera-facing strip with a sharp core + wide glow.
import * as THREE from 'three/webgpu';
import {
  Fn, If, attribute, max, uniform, vec3, vec4, float, exp, mix, smoothstep, sin, abs, pow, renderGroup } from 'three/tsl';
import { fnoise, noise } from './noise';
import { ss, capHDR, addGain, rim } from './tslutil';

export const RIB = { BOLT: 0, BEAM: 1, TRAIL: 2 } as const;

export class RibbonPool {
  readonly mesh: THREE.Mesh;
  private maxVerts: number;
  private pos: Float32Array; private ru: Float32Array; private rc: Float32Array; private idx: Uint32Array;
  private posA: THREE.BufferAttribute; private ruA: THREE.BufferAttribute; private rcA: THREE.BufferAttribute; private idxA: THREE.BufferAttribute;
  private geo: THREE.BufferGeometry;
  private nv = 0; private ni = 0;
  readonly uTime = uniform(0).setGroup(renderGroup);
  private cam = new THREE.Vector3();

  constructor(maxVerts: number) {
    this.maxVerts = maxVerts;
    this.pos = new Float32Array(maxVerts * 3);
    this.ru = new Float32Array(maxVerts * 4);
    this.rc = new Float32Array(maxVerts * 4);
    this.idx = new Uint32Array(maxVerts * 3);
    const geo = new THREE.BufferGeometry();
    this.posA = new THREE.BufferAttribute(this.pos, 3);
    this.ruA = new THREE.BufferAttribute(this.ru, 4);
    this.rcA = new THREE.BufferAttribute(this.rc, 4);
    this.idxA = new THREE.BufferAttribute(this.idx, 1);
    geo.setAttribute('position', this.posA);
    geo.setAttribute('rU', this.ruA);
    geo.setAttribute('rC', this.rcA);
    geo.setIndex(this.idxA);
    geo.setDrawRange(0, 0);
    this.geo = geo;
    const rU = attribute('rU', 'vec4'), rC = attribute('rC', 'vec4');
    const mat = new THREE.NodeMaterial();
    mat.transparent = true; mat.depthWrite = false; mat.blending = THREE.AdditiveBlending; mat.side = THREE.DoubleSide; mat.forceSinglePass = true;
    const t = this.uTime;
    mat.fragmentNode = Fn(() => {
      const x = rU.x.toVar(); // -1..1 across
      const along = rU.y.toVar(); // metres
      const frac = rU.z.toVar(); // 0..1 along the strip
      const style = rU.w.toVar();
      const col = rC.xyz.toVar();
      const white = mix(col, vec3(1), 0.8).toVar();
      const out = vec3(0).toVar();
      If(style.lessThan(0.5), () => {
        // lightning: razor core, tinted inner glow, wide soft edge-colour halo
        const core = exp(x.mul(x).mul(-220)).mul(2.2);
        const inner = exp(x.mul(x).mul(-22)).mul(0.9);
        const halo = exp(abs(x).mul(-3.2)).mul(0.28);
        const ends = ss(0.0, 0.04, frac).mul(ss(1.0, 0.96, frac));
        out.assign(white.mul(core).add(col.mul(inner)).add(col.mul(halo)).mul(ends));
      });
      If(style.greaterThanEqual(0.5).and(style.lessThan(1.5)), () => {
        // beam: scrolling turbulent plasma around a white core with travelling pulses
        const n = fnoise(vec3(along.mul(0.35).sub(t.mul(6)), x.mul(1.5), t.mul(0.7)), 3, 2.0, 0.5);
        const edge = abs(x).add(n.mul(0.35));
        const body = ss(0.95, 0.15, edge);
        // white only on a hairline centre; the core itself stays saturated element colour
        const hair = exp(x.mul(x).mul(-260)).mul(0.9);
        const core = exp(x.mul(x).mul(-28)).mul(1.3);
        const pulse = pow(sin(along.mul(0.9).sub(t.mul(28))).mul(0.5).add(0.5), 6).mul(0.5);
        const fil = pow(float(1).sub(abs(noise(vec3(along.mul(0.8).sub(t.mul(10)), x.mul(4), 3.0)))), 10).mul(0.7);
        const start = ss(0.0, 0.03, frac);
        // brightest at the source and the target, faint across the middle (long beams must not paint the screen)
        const farFade = mix(float(0.2), float(1), max(ss(0.28, 0.0, frac), ss(0.62, 1.0, frac)));
        const sat = col.mul(core.mul(float(1).add(pulse)).add(body.mul(0.7)).add(fil.mul(body)));
        out.assign(white.mul(hair).add(sat).mul(start).mul(farFade));
      });
      If(style.greaterThanEqual(1.5), () => {
        // trail: fades toward the tail, noisy flame edge
        const n = noise(vec3(along.mul(0.5).add(t.mul(4)), x.mul(2), 1.0));
        const edge = abs(x).add(n.mul(0.3)).add(float(1).sub(frac).mul(0.5));
        const body = ss(1.0, 0.2, edge);
        const core = exp(x.mul(x).mul(-30)).mul(pow(frac, 2)).mul(2.0);
        out.assign(col.mul(body).mul(pow(frac, 1.5)).add(white.mul(core)));
      });
      return vec4(capHDR(out.mul(rC.w).mul(rim(abs(x))), 2.5).mul(addGain), 1);
    })();
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 35;
  }

  begin(time: number, camera: THREE.Camera) {
    this.nv = 0; this.ni = 0; this.uTime.value = time;
    camera.getWorldPosition(this.cam);
  }

  /**
   * Append a strip through `n` points (xyz packed in `pts`). width: full width (m) at each point is
   * width * (widths ? widths[i] : 1).
   */
  strip(pts: Float32Array, n: number, width: number, r: number, g: number, b: number, intensity: number, style: number,
    widths?: Float32Array) {
    if (n < 2 || this.nv + n * 2 > this.maxVerts) return;
    const P = this.pos, U = this.ru, C = this.rc, I = this.idx;
    const cx = this.cam.x, cy = this.cam.y, cz = this.cam.z;
    let along = 0;
    let totalLen = 0;
    for (let i = 1; i < n; i++) {
      const dx = pts[i * 3] - pts[i * 3 - 3], dy = pts[i * 3 + 1] - pts[i * 3 - 2], dz = pts[i * 3 + 2] - pts[i * 3 - 1];
      totalLen += Math.sqrt(dx * dx + dy * dy + dz * dz);
    }
    if (totalLen < 1e-4) return;
    const base = this.nv; let ox = 0, oy = 0, oz = 0;
    for (let i = 0; i < n; i++) {
      const px = pts[i * 3], py = pts[i * 3 + 1], pz = pts[i * 3 + 2];
      const i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1);
      let tx = pts[i1 * 3] - pts[i0 * 3], ty = pts[i1 * 3 + 1] - pts[i0 * 3 + 1], tz = pts[i1 * 3 + 2] - pts[i0 * 3 + 2];
      const tl = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      if (i > 0) {
        const dx = px - pts[i * 3 - 3], dy = py - pts[i * 3 - 2], dz = pz - pts[i * 3 - 1];
        along += Math.sqrt(dx * dx + dy * dy + dz * dz);
      }
      let vx = cx - px, vy = cy - py, vz = cz - pz;
      const vl = Math.sqrt(vx * vx + vy * vy + vz * vz) || 1; vx /= vl; vy /= vl; vz /= vl;
      // side = tangent x view
      let sx = ty * vz - tz * vy, sy = tz * vx - tx * vz, sz = tx * vy - ty * vx;
      const sl = Math.sqrt(sx * sx + sy * sy + sz * sz) || 1;
      const hw = 0.5 * width * (widths ? widths[i] : 1);
      // where a bolt doubles back its side would flip over, and the strip fold into a blade
      const over = sx * ox + sy * oy + sz * oz < 0 ? -1 : 1; ox = sx = over * sx / sl; oy = sy = over * sy / sl; oz = sz = over * sz / sl;
      sx *= hw; sy *= hw; sz *= hw;
      const v = this.nv;
      P[v * 3] = px - sx; P[v * 3 + 1] = py - sy; P[v * 3 + 2] = pz - sz;
      P[v * 3 + 3] = px + sx; P[v * 3 + 4] = py + sy; P[v * 3 + 5] = pz + sz;
      const frac = along / totalLen;
      U[v * 4] = -1; U[v * 4 + 1] = along; U[v * 4 + 2] = frac; U[v * 4 + 3] = style;
      U[v * 4 + 4] = 1; U[v * 4 + 5] = along; U[v * 4 + 6] = frac; U[v * 4 + 7] = style;
      C[v * 4] = r; C[v * 4 + 1] = g; C[v * 4 + 2] = b; C[v * 4 + 3] = intensity;
      C[v * 4 + 4] = r; C[v * 4 + 5] = g; C[v * 4 + 6] = b; C[v * 4 + 7] = intensity;
      this.nv += 2;
    }
    for (let i = 0; i < n - 1; i++) {
      const a = base + i * 2;
      const k = this.ni;
      I[k] = a; I[k + 1] = a + 1; I[k + 2] = a + 2;
      I[k + 3] = a + 1; I[k + 4] = a + 3; I[k + 5] = a + 2;
      this.ni += 6;
    }
  }

  end() {
    this.geo.setDrawRange(0, this.ni); this.mesh.visible = this.ni > 0;
    if (this.nv === 0) return;
    if (!this.ni) return;
    this.posA.clearUpdateRanges(); this.posA.addUpdateRange(0, this.nv * 3); this.posA.needsUpdate = true;
    this.ruA.clearUpdateRanges(); this.ruA.addUpdateRange(0, this.nv * 4); this.ruA.needsUpdate = true;
    this.rcA.clearUpdateRanges(); this.rcA.addUpdateRange(0, this.nv * 4); this.rcA.needsUpdate = true;
    this.idxA.clearUpdateRanges(); this.idxA.addUpdateRange(0, this.ni); this.idxA.needsUpdate = true;
  }

  dispose() { this.geo.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
