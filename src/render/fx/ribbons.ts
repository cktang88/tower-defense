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
  /** metres from the start to each point of the strip in hand */
  private run = new Float64Array(512);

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
  strip(pts: Float32Array, n: number, width: number, r: number, g: number, b0: number, intensity: number, style: number,
    widths?: Float32Array): boolean {
    if (n < 2 || this.nv + n * 2 > this.maxVerts || n > this.run.length) return false;
    const P = this.pos, U = this.ru, C = this.rc;
    const cx = this.cam.x, cy = this.cam.y, cz = this.cam.z;
    const D = this.run; let total = 0; D[0] = 0;
    for (let i = 1, k = 3; i < n; i++, k += 3) {
      const dx = pts[k] - pts[k - 3], dy = pts[k + 1] - pts[k - 2], dz = pts[k + 2] - pts[k - 1];
      total += Math.sqrt(dx * dx + dy * dy + dz * dz); D[i] = total;
    }
    if (total < 1e-4) return false;
    const base = this.nv, half = 0.5 * width; let ox = 0, oy = 0, oz = 0, q = base * 3, w = base * 4;
    for (let i = 0, k = 0; i < n; i++, k += 3) {
      const px = pts[k], py = pts[k + 1], pz = pts[k + 2], a = i > 0 ? k - 3 : k, b = i < n - 1 ? k + 3 : k;
      const tx = pts[b] - pts[a], ty = pts[b + 1] - pts[a + 1], tz = pts[b + 2] - pts[a + 2], vx = cx - px, vy = cy - py, vz = cz - pz;
      // side = tangent x view
      let sx = ty * vz - tz * vy, sy = tz * vx - tx * vz, sz = tx * vy - ty * vx;
      // where a bolt doubles back its side would flip over, and the strip fold into a blade
      const over = (sx * ox + sy * oy + sz * oz < 0 ? -1 : 1) / (Math.sqrt(sx * sx + sy * sy + sz * sz) || 1); ox = sx *= over; oy = sy *= over; oz = sz *= over;
      const hw = widths ? half * widths[i] : half; sx *= hw; sy *= hw; sz *= hw;
      P[q] = px - sx; P[q + 1] = py - sy; P[q + 2] = pz - sz; P[q + 3] = px + sx; P[q + 4] = py + sy; P[q + 5] = pz + sz; q += 6;
      const along = D[i], frac = along / total;
      U[w] = -1; U[w + 1] = along; U[w + 2] = frac; U[w + 3] = style; U[w + 4] = 1; U[w + 5] = along; U[w + 6] = frac; U[w + 7] = style;
      C[w] = r; C[w + 1] = g; C[w + 2] = b0; C[w + 3] = intensity; C[w + 4] = r; C[w + 5] = g; C[w + 6] = b0; C[w + 7] = intensity; w += 8;
    }
    this.nv += n * 2;
    this.join(base, n);
    return true;
  }
  /** the strip of `n` points just drawn once more, `share` as wide and in another colour: nothing is worked out twice */
  again(n: number, share: number, r: number, g: number, b: number, intensity: number) {
    const base = this.nv, from = base - n * 2;
    if (n < 2 || from < 0 || base + n * 2 > this.maxVerts) return;
    const P = this.pos, U = this.ru, C = this.rc, s = 0.5 + 0.5 * share, o = 0.5 - 0.5 * share;
    for (let i = 0, k = from * 3, q = base * 3; i < n; i++, k += 6, q += 6) for (let c = 0; c < 3; c++) {
      const l = P[k + c], h = P[k + 3 + c];
      P[q + c] = l * s + h * o; P[q + 3 + c] = l * o + h * s;
    }
    U.copyWithin(base * 4, from * 4, base * 4);
    for (let w = base * 4, end = w + n * 8; w < end; w += 4) { C[w] = r; C[w + 1] = g; C[w + 2] = b; C[w + 3] = intensity; }
    this.nv += n * 2;
    this.join(base, n);
  }
  private join(base: number, n: number) {
    const I = this.idx;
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
