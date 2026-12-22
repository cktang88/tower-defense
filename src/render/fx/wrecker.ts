// What hangs from the mast of a Wrecking Ball: the boom that reaches out over the road, its stays, the yard, the chains link by link and the balls, and
// under each ball a soft shade on the ground that shows where it comes next. Every part is one instanced mesh for all cranes.
// The mast itself is the tower's model (design.ts). Dust and grit go through the shared particle pools (FxRenderer.ballAct).
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { MAST, WRECK, ballAt, ballOf, chainOf, sideOf, type Line } from '../../sim/wrecker';
import type { World } from '../../sim/world';
import type { Tower } from '../../sim/types';
import type { TowerStats } from '../../sim/recipe';
import { ELEMENTS, type ElementId } from '../../sim/components';
import { GeoBuilder, T, box, chamferBox, cyl, glyph, torus } from '../structures/geo';
import { partMaterial } from './spring';
import { PAD, rim } from './tslutil';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const { attribute, float, varying, length, positionGeometry, vec3 } = TSL as N;
const BALLS = 40, LINKS = BALLS * 26, BEAMS = 260, RODS = 160;
/** a link of the chain, metres */
const LINK = 0.46;
const wood = { c: 0x86643f, r: 0.88, j: 0.2 }, iron = { c: 0x4d4d53, r: 0.6, m: 0.25, j: 0.06 }, steel = { c: 0x7b7d84, r: 0.45, m: 0.3, j: 0.05 }, cast = { c: 0x3f4046, r: 0.52, m: 0.35, j: 0.05 };
const glow = { c: 0x2a2622, r: 0.6, e: 1, ec: 0xffffff, j: 0 };

/** the ball, radius 1, hanging from (0, 1, 0) */
export function ballGeo(): THREE.BufferGeometry {
  const b = new GeoBuilder(81); b.aoBase = -100;
  b.add(new THREE.IcosahedronGeometry(0.97, 3), T(0, 0, 0), { ...cast, smooth: true });
  for (const [rx, rz] of [[Math.PI / 2, 0], [0, 0], [0, Math.PI / 2]]) b.add(torus(0.975, 0.075, 5, 28), T(0, 0, 0, rx, rz, 0), iron);
  for (let i = 0; i < 4; i++) for (const y of [-1, 1]) { // a stud in every field between the bands
    const a = i * Math.PI / 2 + Math.PI / 4, c = 0.577;
    b.add(new THREE.ConeGeometry(0.15, 0.26, 6), new THREE.Matrix4().compose(new THREE.Vector3(Math.sin(a) * c * 1.42, y * c, Math.cos(a) * c * 1.42).multiplyScalar(0.98), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(Math.sin(a) * 1.42 * c, y * c, Math.cos(a) * 1.42 * c).normalize()), new THREE.Vector3(1, 1, 1)), steel);
  }
  for (let i = 0; i < 4; i++) glyph(b, T(Math.sin(i * Math.PI / 2) * 1.045, 0, Math.cos(i * Math.PI / 2) * 1.045, 0, i * Math.PI / 2), 0.62, 90 + i, glow);
  b.add(cyl(0.3, 0.42, 0.24, 10), T(0, 0.98, 0), iron);
  b.add(torus(0.17, 0.06, 5, 12), T(0, 1.2, 0), steel);
  return b.build();
}
/** one link, along y, its middle at the origin */
export function linkGeo(): THREE.BufferGeometry {
  const b = new GeoBuilder(82); b.aoBase = -100;
  return b.add(torus(0.15, 0.052, 5, 10), T(0, 0, 0, 0, 0, 0, 1, 1.75, 1), { ...steel, smooth: true }).build();
}
/** a metre of the boom along z from the origin: two timbers, laced with iron */
export function beamGeo(): THREE.BufferGeometry {
  const b = new GeoBuilder(83); b.aoBase = -100;
  for (const x of [-1, 1]) b.add(chamferBox(0.2, 0.42, 1.02, 0.05), T(x * 0.26, 0, 0.5), wood);
  b.add(chamferBox(0.86, 0.52, 0.14, 0.03), T(0, 0, 0.1), iron);
  b.add(box(0.1, 0.08, 1.1), T(0, 0.2, 0.55, 0, 0.5), iron);
  return b.build();
}
/** the yard: a metre of heavy beam along z, middle at the origin */
export function yardGeo(): THREE.BufferGeometry {
  const b = new GeoBuilder(84); b.aoBase = -100;
  b.add(chamferBox(0.42, 0.46, 1, 0.06), T(0, 0, 0), wood);
  for (const z of [-0.44, 0.44]) b.add(chamferBox(0.52, 0.56, 0.1, 0.03), T(0, 0, z), iron);
  return b.build();
}
/** the block a chain hangs from */
export function blockGeo(): THREE.BufferGeometry {
  const b = new GeoBuilder(85); b.aoBase = -100;
  for (const x of [-1, 1]) b.add(chamferBox(0.12, 0.8, 0.56, 0.04), T(x * 0.2, 0, 0), iron);
  b.add(cyl(0.3, 0.3, 0.26, 14), T(0, -0.08, 0, 0, 0, Math.PI / 2), steel);
  return b.build();
}
const rodGeo = () => { const b = new GeoBuilder(86); b.aoBase = -100; return b.add(cyl(0.05, 0.05, 1, 5), T(0, 0.5, 0), { c: 0x8d8474, r: 0.8, m: 0.2 }).build(); };

/** the shade under a ball: a soft dark round that is nothing at its rim. `aShade`: its strength */
export function shadeMaterial(): THREE.MeshBasicNodeMaterial {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const r = length((positionGeometry as N).xz).mul(2).mul(PAD), k = float(1).sub(r).clamp(0, 1);
  m.colorNode = vec3(0.02, 0.018, 0.025); m.opacityNode = k.mul(k).mul(float(3).sub(k.mul(2))).mul(rim(r)).mul(varying(attribute('aShade', 'float')));
  return m;
}
export const shadeGeo = () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

export interface CraneGhost { /** where its ball hangs, in place of out at one end */ a?: number; /** a chain of another length, for a picture */ chain?: number; line: Line; stats: TowerStats; x: number; y: number; z: number; element: ElementId }

export class WreckerFx {
  readonly group = new THREE.Group();
  readonly ball: THREE.InstancedMesh; readonly link: THREE.InstancedMesh; readonly beam: THREE.InstancedMesh; readonly yard: THREE.InstancedMesh; readonly block: THREE.InstancedMesh; readonly rod: THREE.InstancedMesh; readonly shade: THREE.InstancedMesh;
  private tint: THREE.InstancedBufferAttribute; private dark: THREE.InstancedBufferAttribute;
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private q2 = new THREE.Quaternion(); private p = new THREE.Vector3(); private s = new THREE.Vector3(); private a = new THREE.Vector3(); private b = new THREE.Vector3(); private c = new THREE.Color();
  private basis = new THREE.Matrix4(); private ax = new THREE.Vector3(); private ay = new THREE.Vector3(); private az = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private n = { ball: 0, link: 0, beam: 0, yard: 0, block: 0, rod: 0, shade: 0 };
  constructor() {
    const g = ballGeo(), sg = shadeGeo();
    g.setAttribute('pTint', (this.tint = new THREE.InstancedBufferAttribute(new Float32Array(BALLS * 4), 4)));
    sg.setAttribute('aShade', (this.dark = new THREE.InstancedBufferAttribute(new Float32Array(BALLS), 1)));
    const plain = partMaterial(null), mk = (n: string, geo: THREE.BufferGeometry, mt: THREE.Material, most: number, shadow = true) => { const o = new THREE.InstancedMesh(geo, mt, most); o.name = n; o.count = 0; o.visible = false; o.frustumCulled = false; o.castShadow = shadow; o.receiveShadow = shadow; this.group.add(o); return o; };
    this.ball = mk('fx-wrecker-balls', g, partMaterial('pTint'), BALLS); this.link = mk('fx-wrecker-links', linkGeo(), plain, LINKS); this.beam = mk('fx-wrecker-booms', beamGeo(), plain, BEAMS);
    this.yard = mk('fx-wrecker-yards', yardGeo(), plain, BALLS); this.block = mk('fx-wrecker-blocks', blockGeo(), plain, BALLS); this.rod = mk('fx-wrecker-stays', rodGeo(), plain, RODS); this.shade = mk('fx-wrecker-shade', sg, shadeMaterial(), BALLS, false);
    this.shade.renderOrder = 2;
  }
  private put(o: THREE.InstancedMesh, k: keyof WreckerFx['n'], pos: THREE.Vector3, q: THREE.Quaternion, x: number, y = x, z = x): number {
    const i = this.n[k]; if (i >= o.instanceMatrix.count) return -1;
    o.setMatrixAt(i, this.m.compose(pos, q, this.s.set(x, y, z))); this.n[k]++; return i;
  }
  /** a turn whose z points along (x, y, z) and whose y is up as far as that goes */
  private along(x: number, y: number, z: number): THREE.Quaternion {
    this.az.set(x, y, z).normalize(); this.ax.crossVectors(this.up, this.az).normalize(); this.ay.crossVectors(this.az, this.ax);
    return this.q.setFromRotationMatrix(this.basis.makeBasis(this.ax, this.ay, this.az));
  }
  private stay(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, thick = 1) {
    this.a.set(x1 - x0, y1 - y0, z1 - z0); const l = this.a.length(); if (l < 0.01) return;
    this.q2.setFromUnitVectors(this.up, this.a.divideScalar(l)); this.put(this.rod, 'rod', this.p.set(x0, y0, z0), this.q2, thick, l, thick);
  }

  /** `back`: seconds the drawn moment lies before the last step of the sim; `scale`: of a tower's model */
  frame(w: World, towers: readonly Tower[], ground: (x: number, z: number) => number, back: number, scale: (t: Tower) => number, ghost?: CraneGhost | null) {
    for (const k of Object.keys(this.n) as (keyof WreckerFx['n'])[]) this.n[k] = 0;
    for (const t of towers) if (t.recipe.delivery === 'wrecker') { const o = w.wreckers.lineOf(t); if (o) this.crane(o, t.stats, t.x, t.y, t.z, scale(t), t.recipe.element, t, w, ground, back); }
    if (ghost) this.crane(ghost.line, ghost.stats, ghost.x, ghost.y, ghost.z, 1, ghost.element, null, w, ground, 0, ghost.a, ghost.chain);
    for (const k of Object.keys(this.n) as (keyof WreckerFx['n'])[]) { const o = this[k]; o.count = this.n[k]; o.visible = o.count > 0; if (o.count) o.instanceMatrix.needsUpdate = true; }
    if (this.n.ball) { this.tint.needsUpdate = true; this.dark.needsUpdate = true; }
  }
  private crane(o: Line, s: TowerStats, tx: number, ty: number, tz: number, scale: number, el: ElementId, t: Tower | null, w: World, ground: (x: number, z: number) => number, back: number, hang = o.wide * 0.75, L = chainOf(s)) {
    const n = Math.min(7, s.projectiles), r0 = ballOf(s), lead = t?.lead ?? 0, high = o.y + WRECK.clear + r0 + L, px = o.x + o.tx * lead, pz = o.z + o.tz * lead;
    const hx = tx, hy = ty + MAST * scale, hz = tz, dx = px - hx, dy = high + 0.75 - hy, dz = pz - hz, l = Math.hypot(dx, dy, dz), k = Math.max(1, Math.round(l));
    for (let i = 0; i < k; i++) this.put(this.beam, 'beam', this.p.set(hx + (dx * i) / k, hy + (dy * i) / k, hz + (dz * i) / k), this.along(dx, dy, dz), 1, 1, l / k);
    const top = hy + 2.3 * scale;
    for (const f of [0.55, 0.97]) for (const side of [-1, 1]) this.stay(hx, top, hz, hx + dx * f + (dz / l) * 0.3 * side, hy + dy * f + 0.2, hz + dz * f - (dx / l) * 0.3 * side);
    this.put(this.yard, 'yard', this.p.set(px, high + 0.62, pz), this.along(-o.dz, 0, o.dx), 1, 1, n > 1 ? (n - 1) * WRECK.apart + 1 : 1.3);
    for (let b = 0; b < n; b++) {
      const side = sideOf(b, n), x = px - o.dz * side, z = pz + o.dx * side, B = t?.balls?.[b], r = B ? r0 * w.wreckers.grown(t!, B) : r0;
      this.put(this.block, 'block', this.p.set(x, high + 0.1, z), this.along(o.dx, 0, o.dz), 1);
      if (s.orbit && t && B) { const v = B.v; B.a -= v * back; w.wreckers.where(t, b, this.b as THREE.Vector3); B.a += v * back; }
      else { ballAt(o, L, r, B ? B.a - B.v * back : b % 2 ? -hang : hang, side, this.b); this.b.x += o.tx * lead; this.b.z += o.tz * lead; }
      // the chain, from the block to the ring of the ball
      const cx = this.b.x - x, cy = this.b.y - high, cz = this.b.z - z, len = Math.hypot(cx, cy, cz), links = Math.max(3, Math.round((len - r * 1.2) / LINK));
      this.a.set(-cx / len, -cy / len, -cz / len);
      this.q.setFromUnitVectors(this.up, this.a);
      const i = this.put(this.ball, 'ball', this.p.copy(this.b), this.q, r);
      const hot = B ? 0.5 + 1.2 * Math.min(1, Math.abs(B.v) / (Math.PI * s.rate)) : 1;
      if (i >= 0) { this.c.setHex(ELEMENTS[el].color); this.tint.setXYZW(i, this.c.r, this.c.g, this.c.b, t && t.disabled > 0 ? 0.1 : hot); }
      const step = (len - r * 1.2) / links;
      for (let j = 0; j < links; j++) {
        const d = r * 1.2 + (j + 0.5) * step;
        this.q2.setFromAxisAngle(this.up, (j % 2) * Math.PI / 2).premultiply(this.q);
        this.put(this.link, 'link', this.p.set(this.b.x + this.a.x * d, this.b.y + this.a.y * d, this.b.z + this.a.z * d), this.q2, 1, step / LINK * 1.02, 1);
      }
      const g = ground(this.b.x, this.b.z), y = Math.abs(g - o.y) < 2.5 ? g : o.y, up = Math.max(0, this.b.y - r - y);
      if (up < 9) { const j = this.put(this.shade, 'shade', this.p.set(this.b.x, y + 0.12, this.b.z), this.q2.identity(), (r * 2.5 + up * 0.35) * PAD); if (j >= 0) this.dark.setX(j, 0.62 / (1 + up * 0.22)); }
    }
  }
  dispose() { for (const o of [this.ball, this.link, this.beam, this.yard, this.block, this.rod, this.shade]) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } }
}
