// Draws the marks of game/markers.ts: a ring on the ground and a badge above the tower, all in one instanced draw, and
// none when there is nothing to mark. Shapes are worked out in the shader and end well inside their squares.
import * as THREE from 'three/webgpu';
import { Fn, abs, attribute, cameraPosition, cameraWorldMatrix, float, fract, fwidth, length, max, min, mix, positionGeometry, sin, smoothstep, step, uniform, varying, vec3, vec4, atan } from 'three/tsl';
import { MEANING, type Marker, type Meaning } from '../game/markers';

const CAP = 256;
const ORDER: Meaning[] = ['spec', 'fit', 'level', 'keep', 'eat'];
export const RING_R = 3.1;
/** what is kept free round a ring: the ground under it is not flat and crowns are wide */
export const RING_CLEAR = RING_R + 1;
export interface Spot { x: number; y: number; z: number; /** height of the tower */ top: number; /** how the ground under the ring lies (lieOn) */ lie?: Lie }
/** a ring's plane: metres up per metre along x and z, and how far it is raised (or lowered, on a crest) so that it rests on the highest bump under its line */
export interface Lie { gx: number; gz: number; up: number }
const LEVEL: Lie = { gx: 0, gz: 0, up: 0 };
/** the plane through the ground under a ring's own line: a ring on a slope lies on it, not in it. Beside the chasm it stands out over the edge */
export function lieOn(ground: (x: number, z: number) => number, x: number, z: number, r = RING_R): Lie {
  const N = 16, y0 = ground(x, z), h: number[] = []; let gx = 0, gz = 0;
  for (let k = 0; k < N; k++) { const a = (k / N) * Math.PI * 2, d = Math.max(-r, ground(x + Math.cos(a) * r, z + Math.sin(a) * r) - y0); h.push(d); gx += d * Math.cos(a); gz += d * Math.sin(a); }
  gx *= 2 / N / r; gz *= 2 / N / r;
  let up = -3; for (let k = 0; k < N; k++) { const a = (k / N) * Math.PI * 2; up = Math.max(up, h[k] - (gx * Math.cos(a) + gz * Math.sin(a)) * r); }
  return { gx, gz, up: Math.min(up, 1.5) };
}

export class MarkerRenderer {
  readonly mesh: THREE.Mesh;
  private geo = new THREE.InstancedBufferGeometry();
  private a = new Float32Array(CAP * 4); private b = new Float32Array(CAP * 4); private c = new Float32Array(CAP * 4);
  private attrs: THREE.InstancedBufferAttribute[];
  private time = uniform(0);
  private key = '';

  constructor(scene: THREE.Scene) {
    const g = this.geo;
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = 0;
    const mk = (n: string, arr: Float32Array) => { const at = new THREE.InstancedBufferAttribute(arr, 4); g.setAttribute(n, at); return at; };
    this.attrs = [mk('mA', this.a), mk('mB', this.b), mk('mC', this.c)];
    /** A: place, and 0 ring or 1 badge. B: which meaning, phase of the pulse, size, and 1 for the two marks of Absorb (keep, eat): spec and fit with another sign */
    const A = attribute('mA', 'vec4') as any, B = attribute('mB', 'vec4') as any; // eslint-disable-line @typescript-eslint/no-explicit-any
    /** C: the slope a ring lies on */
    const C = attribute('mC', 'vec4') as any; // eslint-disable-line @typescript-eslint/no-explicit-any
    const m = new THREE.NodeMaterial();
    m.transparent = true; m.depthWrite = false; m.side = THREE.DoubleSide; m.forceSinglePass = true; m.fog = false;
    m.blending = THREE.CustomBlending; m.blendEquation = THREE.AddEquation; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor;
    const q = positionGeometry.xy, badge = A.w, toCam = cameraPosition.sub(A.xyz), dist = length(toCam);
    const pulse = sin(this.time.mul(2.4).add(B.y)).mul(0.5).add(0.5);
    // a badge has one size on screen at every zoom. The ring lies on the ground, and steps back where the camera is so near that it would frame the whole tower
    const half = dist.mul(B.z).mul(0.0165), near = mix(float(0.18), float(1), smoothstep(26, 48, dist));
    const up = (cameraWorldMatrix as any).element(1).xyz, right = (cameraWorldMatrix as any).element(0).xyz; // eslint-disable-line @typescript-eslint/no-explicit-any
    const flat = A.xyz.add(vec3(q.x, (q.x as any).mul(C.x).sub((q.y as any).mul(C.y)), q.y.negate()).mul(B.z)) as any, sign = A.xyz.add(right.mul(q.x).add(up.mul(q.y)).mul(half)); // eslint-disable-line @typescript-eslint/no-explicit-any
    const p = mix(flat, sign, badge) as any; // eslint-disable-line @typescript-eslint/no-explicit-any
    // drawn nearer than it is, on the same spot of the screen: no tower hides a badge, no bump in the ground cuts a ring
    m.positionNode = mix(p, cameraPosition, mix(min(float(1.6).div(dist), 0.2), float(0.8), badge));
    const vQ = varying(q) as any, vB = varying(vec4(badge, B.x, pulse, B.w)) as any, vNear = varying(near) as any; // eslint-disable-line @typescript-eslint/no-explicit-any
    m.fragmentNode = Fn(() => {
      const w = max(fwidth(vQ.x), fwidth(vQ.y)).toVar(), kind = vB.y, spec = float(1).sub(step(0.5, kind)), quiet = step(1.5, kind), fit = float(1).sub(spec).sub(quiet);
      const on = (d: any) => float(1).sub(smoothstep(w.negate(), w, d)); // eslint-disable-line @typescript-eslint/no-explicit-any
      const r = length(vQ).toVar(), x = abs(vQ.x), chev = (y0: number, wide: number, thick: number) => max(abs(vQ.y.sub(y0).add(x.mul(0.72))).sub(thick), x.sub(wide));
      // --- badge
      const diamond = x.add(abs(vQ.y)).sub(0.9), coin = mix(r.sub(0.84), diamond, fit);
      const two = min(chev(0.42, 0.46, 0.1), chev(0.04, 0.46, 0.1)), plus = min(max(x.sub(0.09), abs(vQ.y).sub(0.36)), max(abs(vQ.y).sub(0.09), x.sub(0.36))), one = chev(0.3, 0.52, 0.12);
      const glyph = mix(mix(mix(two, r.sub(0.36), vB.w), mix(plus, max(abs(vQ.y).sub(0.1), x.sub(0.4)), vB.w), fit), one, quiet);
      const plate = on(coin), rim = on(abs(coin.add(0.07)).sub(0.055)), dark = mix(plate, on(one.sub(0.11)), quiet).mul(0.88), light = max(on(glyph), rim.mul(float(1).sub(quiet)));
      // --- ring: spec has four teeth that point in, fit is dashed; both fade to nothing before the border
      const teeth = max(abs(x.sub(abs(vQ.y))).sub(r.sub(0.55).mul(0.55)), max(r.sub(0.8), float(0.55).sub(r))), dash = mix(float(1), step(0.4, fract(atan(vQ.y, vQ.x).div(6.28318).mul(12))), fit);
      const line = max(on(abs(r.sub(0.82)).sub(0.035)).mul(dash), on(teeth).mul(spec)), glow = float(1).sub(smoothstep(0, 0.115, abs(r.sub(0.82)))).mul(0.3).mul(vB.z), under = on(abs(r.sub(0.82)).sub(0.065)).mul(0.5);
      const isBadge = step(0.5, vB.x), power = mix(mix(float(0.62), float(1), vB.z).mul(vNear), mix(float(1), float(0.85), quiet), isBadge);
      const lit = mix(max(line, glow), light, isBadge).mul(power) as any, cover = mix(max(max(line.mul(0.9), under), glow.mul(0.4)), max(dark, light), isBadge).mul(mix(power, float(1), isBadge));
      const c = MEANING, col = mix(vec3(...rgb(c.spec.colour)), vec3(...rgb(c.fit.colour)), fit);
      return vec4((col as any).mul(lit), cover); // eslint-disable-line @typescript-eslint/no-explicit-any
    })();
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.name = 'tower-markers'; this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 7;
    scene.add(this.mesh);
  }

  /** the marks and where their towers stand; uploads only when something changed */
  set(list: readonly Marker[], at: (id: number) => Spot | null): void {
    let n = 0, key = '';
    const put = (x: number, y: number, z: number, badge: number, kind: number, phase: number, size: number, lie = LEVEL) => {
      if (n >= CAP) return;
      this.a.set([x, y, z, badge], n * 4); this.b.set([kind % 3, phase, size, kind > 2 ? 1 : 0], n * 4); this.c.set([lie.gx, lie.gz, 0, 0], n * 4); n++;
    };
    for (const m of list) {
      const s = at(m.id);
      if (!s) continue;
      const kind = ORDER.indexOf(m.meaning), phase = m.id * 0.7;
      key += `${m.id}${kind}${s.x.toFixed(1)}${s.top.toFixed(1)}|`;
      if (m.meaning !== 'level') { const lie = s.lie ?? LEVEL; put(s.x, s.y + 0.35 + lie.up, s.z, 0, kind, phase, RING_R / 0.82, lie); }
      put(s.x, s.y + s.top + (m.meaning === 'level' ? 1.1 : 1.8), s.z, 1, kind, phase, m.meaning === 'level' ? 0.6 : 1.1);
    }
    this.mesh.visible = n > 0;
    if (key === this.key) return;
    this.key = key; this.geo.instanceCount = n;
    for (const q of this.attrs) { q.clearUpdateRanges(); q.addUpdateRange(0, n * 4); q.needsUpdate = true; }
  }
  frame(time: number): void { this.time.value = time % 1000; }
}
const rgb = (h: number): [number, number, number] => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
