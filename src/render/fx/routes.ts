// Refraction Circuits, made visible (src/sim/refraction.ts): the light-lines a routed tower fires along, pulses of
// light running down them, the spectral fan thrown off a gem when a shot bends, and the preview line while the
// player drags a route. One instanced draw call of camera-facing strips. Premultiplied blending: the core adds
// light like the other FX, but a dark rim underneath keeps the line readable on snow, where additive light vanishes.
import * as THREE from 'three/webgpu';
import { Fn, attribute, uniform, vec3, vec4, float, exp, mix, max, cameraPosition, normalize, cross, length, abs, pow, fract, positionGeometry, varying } from 'three/tsl';
import { ss, addGain } from './tslutil';
import { LOOK, hex, type RGB } from './palette';
import { PRISM_LENS_Y, isRoutable } from '../../sim/refraction';
import type { ElementId } from '../../sim/components';
import type { Tower } from '../../sim/types';
import type { FlightSeg } from './flight';

export const LINE = { ROUTE: 0, RAY: 1, PREVIEW: 2, SOLID: 3 } as const;
/** order of the light a lens splits: the same seven hues as the jewels on its ring (structures/design.ts) */
export const SPECTRUM: RGB[] = [0xff3b30, 0xff9a1f, 0xffe23d, 0x3ee06a, 0x2fc8ff, 0x4a6bff, 0xc04bff].map(hex);
const OK: RGB = hex(0x8dffb0), BAD: RGB = hex(0xff4a3a), CAND: RGB = hex(0xffe9a8), FLIGHT: RGB = hex(0xff6fa8);
const CAP = 640;

/** What the player is doing with routes this frame (main.ts fills it from the UI state). */
export interface RoutePreview {
  /** lines that would exist: a drag in progress, or what placing the ghost would link */
  lines: { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; ok: boolean; from: ElementId; to?: ElementId }[];
  /** gems the route may go to */
  rings: { x: number; y: number; z: number; hot: boolean }[];
}

interface Ray { x: number; y: number; z: number; dx: number; dy: number; dz: number; len: number; col: RGB; age: number; life: number; w: number }

export class RouteFx {
  readonly mesh: THREE.Mesh;
  private A = new Float32Array(CAP * 4); private B = new Float32Array(CAP * 4); private C = new Float32Array(CAP * 4); private D = new Float32Array(CAP * 4);
  private attrs: THREE.InstancedBufferAttribute[];
  private geo = new THREE.InstancedBufferGeometry();
  private n = 0;
  private rays: Ray[] = [];
  private lastFlash = new Map<number, number>();
  private uTime = uniform(0);
  /** selected tower: its whole circuit is lit, the rest dims */
  selected: number | null = null;
  preview: RoutePreview | null = null;
  /** where next wave's fliers will pass (fx/flight.ts), shown while building */
  flights: FlightSeg[] | null = null;
  budget = 1;

  constructor() {
    const q = new THREE.BufferGeometry();
    q.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 0, 1, 0, 1, -1, 0, 1, 1, 0], 3));
    this.geo.setAttribute('position', q.attributes.position);
    this.geo.setIndex([0, 1, 2, 1, 3, 2]);
    this.geo.instanceCount = 0;
    const mk = (name: string, arr: Float32Array) => { const a = new THREE.InstancedBufferAttribute(arr, 4); a.setUsage(THREE.DynamicDrawUsage); this.geo.setAttribute(name, a); return a; };
    this.attrs = [mk('lA', this.A), mk('lB', this.B), mk('lC', this.C), mk('lD', this.D)];
    const lA = attribute('lA', 'vec4'), lB = attribute('lB', 'vec4'), lC = attribute('lC', 'vec4'), lD = attribute('lD', 'vec4');
    const mat = new THREE.NodeMaterial();
    mat.transparent = true; mat.depthWrite = false; mat.side = THREE.DoubleSide; mat.forceSinglePass = true;
    // rgb adds, alpha hides what is behind (material.premultipliedAlpha would multiply rgb by alpha once more)
    mat.blending = THREE.CustomBlending; mat.blendEquation = THREE.AddEquation; mat.blendSrc = THREE.OneFactor; mat.blendDst = THREE.OneMinusSrcAlphaFactor;
    const u = positionGeometry.x, v = positionGeometry.y;
    const p = mix(lA.xyz, lB.xyz, u);
    const dir = lB.xyz.sub(lA.xyz);
    const toCam = cameraPosition.sub(p);
    // never thinner than about three pixels, however far out the camera is
    const hw = max(lA.w, length(toCam).mul(0.0026));
    const side = normalize(cross(normalize(dir), normalize(toCam)));
    mat.positionNode = p.add(side.mul(v.mul(hw)));
    const vU = varying(u), vV = varying(v), vLen = varying(length(dir));
    const t = this.uTime;
    mat.fragmentNode = Fn(() => {
      const x = abs(vV).toVar(), along = vU.mul(vLen).toVar();
      const mode = lD.w.toVar(), I = lC.w.toVar(), flow = lB.w.toVar();
      // the colour turns into the lens's element over the last stretch
      const col = mix(lC.xyz, lD.xyz, ss(0.72, 1.0, vU)).toVar();
      const core = exp(x.mul(x).mul(-26)), glow = exp(x.mul(x).mul(-5)).mul(0.35);
      const rim = ss(1.0, 0.45, x);
      // light runs toward the lens: a sharp head with a fading tail every 6 m
      const f = fract(along.div(6).sub(t.mul(flow)));
      const pulse = pow(f, 7).mul(ss(1.0, 0.985, f));
      const route = core.mul(pulse.mul(2.6).add(0.55)).add(glow.mul(pulse.mul(1.6).add(0.5)));
      const ray = core.mul(1.6).add(glow).mul(pow(float(1).sub(vU), 1.4));
      const dash = ss(0.42, 0.5, fract(along.div(1.6).sub(t.mul(flow))));
      const prev = core.mul(1.4).add(glow).mul(dash.mul(0.85).add(0.15));
      const solid = core.add(glow);
      const isRay = ss(0.5, 0.6, mode).mul(ss(1.5, 1.4, mode)), isPrev = ss(1.5, 1.6, mode).mul(ss(2.5, 2.4, mode)), isSolid = ss(2.5, 2.6, mode);
      const isRoute = float(1).sub(isRay).sub(isPrev).sub(isSolid);
      const k = route.mul(isRoute).add(ray.mul(isRay)).add(prev.mul(isPrev)).add(solid.mul(isSolid));
      const white = mix(col, vec3(1), core.mul(pulse.mul(isRoute).add(isRay.mul(0.35)).mul(0.6)));
      const a = rim.mul(0.62).mul(float(1).sub(isRay)).mul(I.min(1)).mul(mix(float(1), dash, isPrev));
      return vec4(white.mul(k).mul(I).mul(mix(float(1), addGain, isRay)), a);
    })();
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 34;
    this.mesh.name = 'fx-routes';
  }

  private line(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, w: number, c0: RGB, c1: RGB, I: number, flow: number, mode: number) {
    if (this.n >= CAP) return;
    const k = this.n++ * 4;
    this.A[k] = x0; this.A[k + 1] = y0; this.A[k + 2] = z0; this.A[k + 3] = w;
    this.B[k] = x1; this.B[k + 1] = y1; this.B[k + 2] = z1; this.B[k + 3] = flow;
    this.C[k] = c0[0]; this.C[k + 1] = c0[1]; this.C[k + 2] = c0[2]; this.C[k + 3] = I;
    this.D[k] = c1[0]; this.D[k + 1] = c1[1]; this.D[k + 2] = c1[2]; this.D[k + 3] = mode;
  }

  /**
   * A shot bent at lens `id`: seven rays of the spectrum fan out around the way out, a short streak marks the way in.
   * Returns false when this lens flashed a moment ago (a Gatling bends nine shots a second).
   */
  flash(id: number, time: number, x: number, y: number, z: number, from: ElementId, ix: number, iy: number, iz: number, ox: number, oy: number, oz: number): boolean {
    const last = this.lastFlash.get(id);
    if (last !== undefined && time >= last && time - last < (this.budget < 0.5 ? 0.3 : 0.13)) return false;
    this.lastFlash.set(id, time);
    const ol = Math.hypot(ox, oy, oz) || 1, il = Math.hypot(ix, iy, iz) || 1;
    const dx = ox / ol, dy = oy / ol, dz = oz / ol;
    // fan in the plane of the way out and the horizontal
    let sx = -dz, sz = dx; const sl = Math.hypot(sx, sz) || 1; sx /= sl; sz /= sl;
    const n = this.budget < 0.5 ? 3 : SPECTRUM.length;
    for (let i = 0; i < n; i++) {
      const h = n === 3 ? i * 3 : i;
      const a = (h / 6 - 0.5) * 1.05, ca = Math.cos(a), sa = Math.sin(a);
      this.rays.push({ x, y, z, dx: dx * ca + sx * sa, dy: dy * ca, dz: dz * ca + sz * sa, len: 6 - Math.abs(a) * 2.4, col: SPECTRUM[h], age: 0, life: 0.28, w: 0.24 });
    }
    this.rays.push({ x, y, z, dx: -ix / il, dy: -iy / il, dz: -iz / il, len: 2.6, col: LOOK[from].body, age: 0, life: 0.16, w: 0.26 });
    if (this.rays.length > 220) this.rays.splice(0, this.rays.length - 220);
    return true;
  }

  frame(towers: Tower[] | undefined, time: number, dt: number) {
    this.n = 0;
    this.uTime.value = time;
    if (towers && towers.some((t) => t.recipe.delivery === 'prism')) {
      const lit = this.selected !== null ? this.circuitOf(towers, this.selected) : null;
      for (const t of towers) {
        if (t.link === undefined || t.link < 0 || !isRoutable(t.recipe.delivery)) continue;
        const L = towers.find((o) => o.id === t.link);
        if (!L || L.recipe.delivery !== 'prism') continue;
        const prism = t.recipe.delivery === 'prism';
        const dead = t.disabled > 0 || L.disabled > 0;
        const live = t.firing > 0.02;
        const I = dead ? 0.18 : (lit ? (lit.has(t.id) ? 1.25 : 0.3) : live ? 0.85 : 0.6);
        const y0 = t.y + (prism ? PRISM_LENS_Y : t.muzzleY);
        // start just outside the source's own crown so the line leaves the tower, and end on the gem's near face
        const dx = L.x - t.x, dy = L.y + PRISM_LENS_Y - y0, dz = L.z - t.z, d = Math.hypot(dx, dy, dz) || 1;
        const s = Math.min(1.1, d * 0.2) / d, e = Math.min(0.5, d * 0.1) / d;
        this.line(t.x + dx * s, y0 + dy * s, t.z + dz * s, L.x - dx * e, L.y + PRISM_LENS_Y - dy * e, L.z - dz * e, 0.2,
          LOOK[t.recipe.element].body, LOOK[L.recipe.element].body, I, dead ? 0 : live ? 2.4 : 0.55, LINE.ROUTE);
      }
    }
    if (this.flights) for (const s of this.flights) this.line(s.x0, s.y0, s.z0, s.x1, s.y1, s.z1, 0.3 + 0.35 * s.I, FLIGHT, FLIGHT, 0.4 + 0.9 * s.I, 0.5, LINE.PREVIEW);
    const P = this.preview;
    if (P) {
      for (const l of P.lines) {
        const c0 = l.ok ? LOOK[l.from].body : BAD, c1 = l.ok ? (l.to ? LOOK[l.to].body : OK) : BAD;
        this.line(l.x0, l.y0, l.z0, l.x1, l.y1, l.z1, 0.26, c0, c1, 1.2, l.ok ? 1.6 : 0, LINE.PREVIEW);
      }
      for (const r of P.rings) this.ring(r.x, r.y, r.z, r.hot ? 2.3 : 1.9 + 0.12 * Math.sin(time * 4), r.hot ? OK : CAND, r.hot ? 1.5 : 0.8);
    }
    let w = 0;
    for (const r of this.rays) {
      r.age += dt;
      if (r.age >= r.life) continue;
      this.rays[w++] = r;
      const k = r.age / r.life, out = 0.35 + 0.65 * Math.min(1, k * 3), tail = 0.35 + k * k * r.len * 0.55;
      this.line(r.x + r.dx * tail, r.y + r.dy * tail, r.z + r.dz * tail, r.x + r.dx * (tail + r.len * out), r.y + r.dy * (tail + r.len * out), r.z + r.dz * (tail + r.len * out), r.w, r.col, r.col, 2.8 * (1 - k), 0, LINE.RAY);
    }
    this.rays.length = w;
    this.geo.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
    if (this.n) for (const a of this.attrs) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * 4); a.needsUpdate = true; }
  }

  private ring(x: number, y: number, z: number, r: number, c: RGB, I: number) {
    const N = 20;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2, b = ((i + 1.08) / N) * Math.PI * 2;
      this.line(x + Math.sin(a) * r, y, z + Math.cos(a) * r, x + Math.sin(b) * r, y, z + Math.cos(b) * r, 0.14, c, c, I, 0, LINE.SOLID);
    }
  }

  /** every tower on the same circuit as `id`: upstream feeders and the lenses downstream */
  private circuitOf(towers: Tower[], id: number): Set<number> | null {
    const set = new Set<number>([id]);
    let t = towers.find((o) => o.id === id);
    if (!t) return null;
    while (t && t.link !== undefined && t.link >= 0 && !set.has(t.link)) { set.add(t.link); const n: number = t.link; t = towers.find((o) => o.id === n); }
    const up = [id];
    while (up.length) { const k = up.pop()!; for (const o of towers) if (o.link === k && !set.has(o.id)) { set.add(o.id); up.push(o.id); } }
    // a tower that neither feeds nor is fed has no circuit: leave the others as they are
    return set.size > 1 ? set : null;
  }
}
