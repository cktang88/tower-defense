// Marks on the board that carry a colour and a short number: one instanced draw, filled when something changes, nothing per
// frame but the eye's scale. MarkerBoard knows nothing about towers; Heatmap below lays out who did how much.
// Every shape fades to nothing inside its square (see tests/heat.test.ts), so no box ever shows.
import * as THREE from 'three/webgpu';
import { Fn, attribute, uniform, vec2, vec3, vec4, float, mix, max, floor, min, cameraPosition, cameraWorldMatrix, length, positionGeometry, varying, texture, step, fwidth } from 'three/tsl';
import { ss } from './fx/tslutil';
import { DIGITS, curve, line, type P } from './routes/glyphs';
import { roadTop, surface } from './routes/plan';
import type { BridgeSpan } from './environment/layout';
import { pathPoint, pathSeg, type MapData } from '../sim/map';
import { ROAD_BIN, type WaveRecord } from '../sim/ledger';
import type { Report } from '../game/towerstats';
import { heatColour } from '../game/heatscale';
import { jobs, PRI, type Task } from '../perf/scheduler';

type N = any; // TSL nodes
const lerp: N = mix;

export interface Marker {
  x: number; y: number; z: number;
  /** disc: glow with a rim, flat on the ground. spot: small flat dot. badge: number on a dark plate that faces the viewer */
  look: 'disc' | 'spot' | 'badge';
  /** radius in metres; a badge's half height, never smaller on screen than MIN_PX */
  size: number;
  /** sRGB, 0..1 */
  colour: readonly [number, number, number]; alpha?: number;
  /** badge: up to four of 0-9 % # */
  text?: string;
}
const CAP = 768, MIN_PX = 12, CW = 24, CH = 40, GLYPHS = '0123456789%#', LOOK = { badge: 0, disc: 1, spot: 2 };


const O: P[] = curve(0, 0, 0.23, 0.36, 0, 360, 20);
function glyph(c: string, x: number, y: number): number {
  if (c === '%') return Math.max(line(x, y, [[-0.2, -0.36], [0.2, 0.36]], 0.075), line(x, y, curve(-0.17, 0.21, 0.09, 0.11, 0, 360, 12), 0.07), line(x, y, curve(0.17, -0.21, 0.09, 0.11, 0, 360, 12), 0.07));
  if (c === '#') return Math.max(...([[[-0.07, -0.34], [0.0, 0.34]], [[0.12, -0.34], [0.19, 0.34]], [[-0.2, 0.13], [0.27, 0.13]], [[-0.25, -0.13], [0.22, -0.13]]] as P[][]).map((l) => line(x, y, l, 0.06)));
  return line(x, y, c === '0' ? O : DIGITS[Number(c) - 1], 0.095);
}
let atlas: THREE.DataTexture | null = null;
/** 12 characters side by side, distance to the stroke in the red channel */
function digits(): THREE.DataTexture {
  if (atlas) return atlas;
  const n = GLYPHS.length, w = CW * n, px = new Uint8Array(w * CH);
  for (let c = 0; c < n; c++) for (let j = 0; j < CH; j++) for (let i = 0; i < CW; i++) px[j * w + c * CW + i] = Math.max(0, Math.min(255, Math.round(glyph(GLYPHS[c], ((i + 0.5) / CW - 0.5) * 0.72, ((j + 0.5) / CH - 0.5) * 1.2) * 510 + 127.5)));
  atlas = new THREE.DataTexture(px, w, CH, THREE.RedFormat, THREE.UnsignedByteType);
  atlas.minFilter = atlas.magFilter = THREE.LinearFilter; atlas.needsUpdate = true; atlas.name = 'board-digits';
  return atlas;
}

export class MarkerBoard {
  readonly mesh: THREE.Mesh;
  private geo = new THREE.InstancedBufferGeometry();
  private arr = [0, 1, 2].map(() => new Float32Array(CAP * 4));
  private attrs: THREE.InstancedBufferAttribute[];
  private tint = new THREE.Color();
  readonly show = uniform(0);
  /** metres per CSS pixel, one metre from the eye */
  readonly px = uniform(0.001);

  constructor() {
    const g = this.geo;
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3));
    g.setIndex([0, 1, 2, 1, 3, 2]); g.instanceCount = 0;
    this.attrs = ['mA', 'mB', 'mC'].map((n, i) => { const a = new THREE.InstancedBufferAttribute(this.arr[i], 4); g.setAttribute(n, a); return a; });
    const A = attribute('mA', 'vec4'), B = attribute('mB', 'vec4'), C = attribute('mC', 'vec4');
    const mat = new THREE.NodeMaterial();
    mat.transparent = true; mat.depthWrite = false; mat.side = THREE.DoubleSide; mat.forceSinglePass = true; mat.fog = false;
    mat.blending = THREE.CustomBlending; mat.blendEquation = THREE.AddEquation; mat.blendSrc = THREE.OneFactor; mat.blendDst = THREE.OneMinusSrcAlphaFactor;
    const look: N = C.x, n: N = C.y, flat: N = step(0.5, look), toCam: N = cameraPosition.sub(A.xyz).toVar(), dist: N = length(toCam).toVar();
    const wide = mix(n.mul(0.5).add(0.6), float(1), flat), q = positionGeometry.xy;
    const size = mix(max(A.w, dist.mul(this.px).mul(MIN_PX)), A.w, flat);
    const cam: N = cameraWorldMatrix, right: N = lerp(cam.element(0).xyz, vec3(1, 0, 0), flat), up: N = lerp(cam.element(1).xyz, vec3(0, 0, -1), flat);
    const p: N = (A.xyz as N).add(right.mul(q.x.mul(size).mul(wide))).add(up.mul(q.y.mul(size)));
    // drawn nearer than it is, on the same spot of the screen: no slope cuts a glow, nothing hides a number
    mat.positionNode = lerp(p, cameraPosition, lerp(float(0.8), min(float(3).div(dist), 0.2), flat));
    const vQ: N = varying(vec2(q.x.mul(wide), q.y)), vCol = varying(vec4(B.rgb, B.w.mul(this.show))), vT = varying(vec4(look, n, C.z, C.w));
    mat.fragmentNode = Fn(() => {
      const r = length(vQ).toVar(), w: N = max(fwidth(vQ.x), fwidth(vQ.y)).toVar();
      const inside: N = ss(0.95, 0.84, r);
      // disc: a soft floor of light under the tower, and a rim that carries the colour
      const rim = ss(0.1, 0.03, r.sub(0.74).abs()), disc = max(rim.mul(0.95), float(1).sub(r.mul(r)).max(0).mul(0.5)).mul(inside);
      const spot = max(ss(0.26, 0.1, r.sub(0.62).abs()).mul(0.9), ss(0.62, 0.4, r).mul(0.28)).mul(inside);
      // badge: a dark plate with round ends, an edge in the colour, white figures
      const halfW = vT.y.mul(0.5).add(0.6).mul(0.87), px = vQ.x.abs().sub(halfW.sub(0.86)).max(0), d = float(0.86).sub(length(vec2(px, vQ.y))).toVar();
      const plate = ss(w.negate(), w, d).toVar(), core = ss(w.negate(), w, d.sub(0.15)), at = vQ.x.div(vT.y.mul(0.5)).mul(0.5).add(0.5).mul(vT.y).toVar(), i = floor(at);
      const code = floor(vT.z.div(floor(float(16).pow(i.clamp(0, 3)).add(0.5))).add(0.002)), ch = code.sub(floor(code.div(16)).mul(16));
      const uv = vec2(ch.add(at.sub(i).clamp(0.03, 0.97)).div(GLYPHS.length), vQ.y.div(1.5).add(0.5).clamp(0.02, 0.98));
      const s = texture(digits(), uv).r.sub(0.5).mul(0.5), e = w.mul(0.4).max(0.01), ink = ss(e.negate(), e, s.add(0.012)).mul(step(0, at)).mul(step(at, vT.y)).mul(step(vQ.y.abs(), 0.72)).mul(core);
      const face: N = lerp(vCol.rgb, vec3(0.006, 0.008, 0.012), core), badge: N = vec4(lerp(face, vec3(1), ink).mul(plate), plate);
      const isDisc = step(0.5, vT.x).mul(step(vT.x, 1.5)), isSpot = step(1.5, vT.x), a: N = lerp(disc, spot, isSpot);
      const flatMark: N = vec4(vCol.rgb.mul(a), a.mul(0.75)); // 'over': its colour and what it hides
      const both: N = lerp(badge, flatMark, isDisc.add(isSpot));
      return both.mul(vCol.w);
    })();
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 40; this.mesh.name = 'marker-board';
  }

  /** the only upload there is. Badges are drawn last, so nothing covers a number */
  set(list: readonly Marker[]): void {
    const [A, B, C] = this.arr, all = [...list.filter((m) => m.look !== 'badge'), ...list.filter((m) => m.look === 'badge')].slice(-CAP);
    all.forEach((m, i) => {
      const k = i * 4, t = (m.text ?? '').slice(0, 4), c = this.tint.setRGB(...m.colour, THREE.SRGBColorSpace);
      A[k] = m.x; A[k + 1] = m.y; A[k + 2] = m.z; A[k + 3] = m.size;
      B[k] = c.r; B[k + 1] = c.g; B[k + 2] = c.b; B[k + 3] = m.alpha ?? 1;
      C[k] = LOOK[m.look]; C[k + 1] = t.length; C[k + 2] = [...t].reduce((s, ch, j) => s + Math.max(0, GLYPHS.indexOf(ch)) * 16 ** j, 0); C[k + 3] = 0;
    });
    this.geo.instanceCount = all.length;
    for (const a of this.attrs) { a.clearUpdateRanges(); a.addUpdateRange(0, all.length * 4); a.needsUpdate = true; }
  }
  get count(): number { return this.geo.instanceCount; }
}

/** how hot each tower is, 0..1: the best tower is 1; the square root keeps the small ones apart */
export const heatOf = (v: number, best: number): number => (best > 0 ? Math.sqrt(Math.max(0, v) / best) : 0);

/** a glow and a number for every tower, a spot where enemies fell, and how many got through */
export function heatMarkers(rep: Report, rec: WaveRecord | undefined, by: 'damage' | 'value', map: MapData, bridges: readonly BridgeSpan[], at: (id: number) => { x: number; y: number; z: number; /** height of the tower */ top: number } | null): Marker[] {
  const out: Marker[] = [], q = { x: 0, z: 0, tx: 0, tz: 0 }, val = (t: Report['rows'][number]) => (by === 'damage' ? t.dealt : t.perGold);
  if (rec) {
    const most = rec.roads.reduce((m, r) => r.reduce((a, v, k) => (k ? Math.max(a, v) : a), m), 0);
    rec.roads.forEach((r, p) => {
      const path = map.paths[p]; if (!path) return;
      for (let k = 1; k < r.length; k++) if (r[k] >= most * 0.02 && r[k] > 0) {
        pathPoint(path, (k - 0.5) * ROAD_BIN, q);
        out.push({ x: q.x, y: roadTop(map, bridges, path, pathSeg(path, (k - 0.5) * ROAD_BIN)) + 0.15, z: q.z, look: 'spot', size: 0.6 + 1.6 * Math.sqrt(r[k] / most), colour: [0.96, 0.96, 0.96], alpha: 0.85 });
      }
      if (r[0] > 0) { pathPoint(path, path.length - 6 - p * 5, q); out.push({ x: q.x, y: surface(map, bridges, q.x, q.z) + 2.5, z: q.z, look: 'badge', size: 0.9, colour: [1, 1, 1], text: String(Math.min(9999, r[0])) }); }
    });
  }
  const best = rep.rows.reduce((m, t) => Math.max(m, val(t)), 0), sum = rep.total || 1;
  const order = [...rep.rows].sort((a, b) => val(b) - val(a) || a.rank - b.rank);
  order.forEach((t, k) => {
    const c = at(t.id); if (!c) return;
    const colour = heatColour(heatOf(val(t), best));
    out.push({ x: c.x, y: c.y + 0.25, z: c.z, look: 'disc', size: 4.2, colour, alpha: 0.95 });
    out.push({ x: c.x, y: c.y + c.top + 1.4, z: c.z, look: 'badge', size: 0.8, colour, text: by === 'value' ? `#${Math.min(999, k + 1)}` : `${Math.round((t.dealt / sum) * 100)}%` });
  });
  return out;
}

/** switched on and off by the report (ui/summary.ts). Until it is first asked for there is no mesh, no texture and no shader */
export class Heatmap {
  private board: MarkerBoard | null = null;
  private task: Task | null = null;
  private key = '';
  constructor(private scene: THREE.Object3D, private warm: (m: THREE.Mesh) => Promise<void> | null) {}
  /** `key` names what is shown; `make` runs only when it changes */
  frame(on: boolean, key: string, make: () => Marker[], camera: THREE.PerspectiveCamera, height: number, dt: number): void {
    if (on && !this.board && !this.task) this.task = jobs.add('tower heatmap', () => this.build(), { priority: PRI.soon });
    const b = this.board;
    if (!b) return;
    if (on && key !== this.key) { this.key = key; b.set(make()); }
    const goal = on ? 1 : 0, s = b.show.value;
    if (!on && s === 0) return;
    b.show.value = Math.abs(goal - s) < 0.02 ? goal : s + (goal - s) * (1 - Math.exp(-dt * 9));
    b.px.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, height);
    b.mesh.visible = b.show.value > 0;
  }
  private *build(): Generator<unknown, void> {
    const b = new MarkerBoard(); yield;
    yield this.warm(b.mesh) ?? undefined;
    this.scene.add(b.mesh); this.board = b;
  }
}
