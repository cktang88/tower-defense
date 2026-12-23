// The plates of the Spring Plate on the road: an iron-shod timber plate on a hinge, two steel coils under its free end that stand up when it goes off,
// the bed it lies in, and the timber channel with the chain that joins it to its tower. Every part is one instanced mesh for all plates.
// Dust and splinters go through the shared particle pools (FxRenderer.plateAct).
import { hypot } from './hypot';
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Plate } from '../../sim/spring';
import type { Tower } from '../../sim/types';
import { ELEMENTS, type ElementId } from '../../sim/components';
import { GeoBuilder, T, box, chain, chamferBox, cyl } from '../structures/geo';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const { attribute, positionGeometry, float, vec3, mix, sin } = TSL as N;
const MOST = 48, COILS = MOST * 2, RAILS = 420;
/** half its side as it is modelled, how high the hinge lies, how far it opens, and how long a slam takes */
const H = 2.5, TOP = 0.34, OPEN = 1.02, SLAM = 0.075;
// paler than a tower's timber and iron: it lies flat on a dark road and is seen from above
const wood = { c: 0x94704a, r: 0.88, j: 0.2 }, dark = { c: 0x76573a, r: 0.92, j: 0.16 }, iron = { c: 0x4d4d53, r: 0.6, m: 0.25, j: 0.06 }, steel = { c: 0x7b7d84, r: 0.45, m: 0.3, j: 0.05 };
const glow = { c: 0x2a2622, r: 0.6, e: 1, ec: 0xffffff, j: 0 };

let ready: THREE.BufferGeometry | null = null;
/** made ahead in a slice of its own; the next panelGeo() is it */
export function panelAhead(): void { ready = panelGeo(); }
/** the plate itself, hinge at the origin along x, lying towards -z; its arrows point the way it throws */
export function panelGeo(): THREE.BufferGeometry {
  if (ready) { const g = ready; ready = null; return g; }
  const b = new GeoBuilder(71); b.aoBase = -100;
  for (let i = 0; i < 7; i++) b.add(chamferBox(0.66, 0.2, H * 2 - 0.16, 0.05), T(-2.04 + i * 0.68, 0, -H), i % 3 === 1 ? dark : wood);
  for (const z of [-0.42, -H, -2 * H + 0.62]) { // straps, with bolts
    b.add(chamferBox(H * 2 - 0.1, 0.09, 0.34, 0.03), T(0, 0.12, z), iron);
    for (let i = 0; i < 7; i++) b.add(cyl(0.07, 0.09, 0.08, 6), T(-2.04 + i * 0.68, 0.19, z), steel);
  }
  for (const x of [-1, 1]) b.add(chamferBox(0.2, 0.3, H * 2, 0.05), T(x * (H - 0.06), 0, -H), iron);
  b.add(chamferBox(H * 2 + 0.06, 0.36, 0.3, 0.06), T(0, 0, -2 * H + 0.1), steel); // the shoe at the free end
  for (const z of [-1.42, -2.72 - 0.75]) for (const x of [-1, 1]) { // two arrows let into the wood
    b.add(box(1.5, 0.05, 0.36), T(x * 0.52, 0.115, z - 0.36, 0, x * 0.72), iron);
    b.add(box(1.36, 0.06, 0.16), T(x * 0.52, 0.125, z - 0.36, 0, x * 0.72), glow);
  }
  for (const x of [-1.5, 1.5]) b.add(chamferBox(0.3, 0.3, 4.4, 0.05), T(x, -0.2, -H), dark); // bearers underneath, seen when it stands up
  for (const z of [-1.2, -3.6]) b.add(chamferBox(4.2, 0.12, 0.26, 0.03), T(0, -0.16, z), iron);
  return b.build();
}
/** the bed: sills, the hinge, the sockets of the coils; middle at the origin */
export function bedGeo(): THREE.BufferGeometry {
  const b = new GeoBuilder(72); b.aoBase = -100;
  b.add(box(H * 2 - 0.2, 0.1, H * 2 - 0.2), T(0, 0.03, 0), { c: 0x1d1814, r: 1, j: 0.05 });
  for (const x of [-1, 1]) {
    b.add(chamferBox(0.42, 0.36, H * 2 + 0.9, 0.07), T(x * (H + 0.2), 0.14, 0), dark);
    for (const z of [-1, 1]) { b.add(chamferBox(0.54, 0.44, 0.5, 0.06), T(x * (H + 0.2), 0.15, z * (H + 0.16)), iron); b.add(cyl(0.09, 0.13, 0.3, 6), T(x * (H + 0.2), 0.42, z * (H + 0.16)), steel); }
    b.add(cyl(0.34, 0.4, 0.14, 10), T(x * 1.05, 0.1, -1.75), iron);
    b.add(chamferBox(0.36, 0.44, 0.44, 0.06), T(x * 1.7, 0.24, H + 0.02), iron);
  }
  for (const z of [-1, 1]) b.add(chamferBox(H * 2 + 0.3, 0.26, 0.34, 0.06), T(0, 0.09, z * (H + 0.2)), wood);
  b.add(cyl(0.13, 0.13, H * 2 - 0.2, 8), T(0, TOP, H - 0.02, 0, 0, Math.PI / 2), steel);
  return b.build();
}
/** a steel coil one metre high, standing on the origin */
export function coilGeo(): THREE.BufferGeometry {
  const turns = 4.5, pts = Array.from({ length: 46 }, (_, i) => { const t = i / 45, a = t * turns * Math.PI * 2; return new THREE.Vector3(Math.cos(a) * 0.32, t, Math.sin(a) * 0.32); });
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, 0.06, 5), b = new GeoBuilder(73); b.aoBase = -100;
  return b.add(g, null, { ...steel, c: 0x9a9da2, smooth: true }).build();
}
/** a metre of the channel the chain runs in, along z from the origin */
export function railGeo(): THREE.BufferGeometry {
  const b = new GeoBuilder(74); b.aoBase = -100;
  for (const x of [-1, 1]) b.add(chamferBox(0.16, 0.24, 1.02, 0.04), T(x * 0.27, 0.08, 0.5), wood);
  b.add(box(0.4, 0.06, 1.02), T(0, 0.02, 0.5), { c: 0x201a15, r: 1, j: 0.05 });
  b.add(chamferBox(0.78, 0.1, 0.16, 0.03), T(0, 0.02, 0.12), iron);
  chain(b, new THREE.Vector3(0, 0.12, 0), new THREE.Vector3(0, 0.12, 1), 0, 0.2, steel);
  return b.build();
}

/** how far the plate stands open (0 lying, 1 upright), `since` seconds after it went off, with `load` of the winding done; `twice`: it strikes again */
export function openAt(since: number, load: number, twice: boolean, again = 1.1): number {
  if (since < 0) return 0;
  if (since < SLAM) return since / SLAM;
  if (since < 0.5) return 1 + 0.09 * Math.exp(-since * 9) * Math.sin(since * 46);
  if (twice && since < again) return Math.max(0, 1 - ((since - 0.5) / (again - 0.62)) ** 2);
  // the winch takes it down tooth by tooth
  const k = Math.min(1, Math.max(0, load)) * 14, tooth = Math.floor(k), f = k - tooth;
  return Math.max(0, 1 - (tooth + f * f * (3 - 2 * f)) / 14);
}

/** timber and iron of GeoBuilder parts drawn many at a time; `tint`: the instanced attribute (colour, strength) their glowing parts shine in */
export function partMaterial(tint: string | null, loc?: string): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial(), k = attribute('mat', 'vec4'), at = loc ? attribute(loc, 'vec3') : positionGeometry;
  const dirt = float(0.9).add(sin(at.x.mul(5.1).add(at.z.mul(2.3))).mul(sin(at.z.mul(7.7))).mul(0.1));
  m.colorNode = mix(attribute('color', 'vec3'), vec3(0.2, 0.16, 0.12), 0.12).mul(dirt); m.roughnessNode = k.x; m.metalnessNode = k.y;
  if (tint) { const t = attribute(tint, 'vec4'); m.emissiveNode = t.xyz.mul(k.z).mul(t.w); }
  return m;
}

export class PlateFx {
  readonly group = new THREE.Group();
  readonly panel: THREE.InstancedMesh; readonly bed: THREE.InstancedMesh; readonly coil: THREE.InstancedMesh; readonly rail: THREE.InstancedMesh;
  private tint: THREE.InstancedBufferAttribute;
  private went = new Map<string, { t: number; n: number }>();
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private q2 = new THREE.Quaternion(); private p = new THREE.Vector3(); private s = new THREE.Vector3(); private a = new THREE.Vector3(); private b = new THREE.Vector3(); private c = new THREE.Color();
  private basis = new THREE.Matrix4(); private ax = new THREE.Vector3(); private ay = new THREE.Vector3(); private az = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0); private readonly right = new THREE.Vector3(1, 0, 0);
  constructor() {
    const geo = panelGeo();
    this.tint = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
    geo.setAttribute('pTint', this.tint);
    const plain = partMaterial(null), mk = (n: string, g: THREE.BufferGeometry, mt: THREE.Material, most: number, shade = true) => { const o = new THREE.InstancedMesh(g, mt, most); o.name = n; o.count = 0; o.visible = false; o.frustumCulled = false; o.castShadow = shade; o.receiveShadow = true; this.group.add(o); return o; };
    this.panel = mk('fx-plates', geo, partMaterial('pTint'), MOST); this.bed = mk('fx-plate-beds', bedGeo(), plain, MOST, false); this.coil = mk('fx-plate-coils', coilGeo(), plain, COILS); this.rail = mk('fx-plate-rails', railGeo(), plain, RAILS, false);
  }
  /** a plate has gone off */
  snap(id: number, plate: number, time: number) {
    const k = `${id}:${plate}`, was = this.went.get(k); this.went.set(k, { t: time, n: was && time - was.t < 1.6 ? was.n + 1 : 0 });
    if (this.went.size > 200) this.went.clear();
  }

  private passed: { p: Plate; el: ElementId; t: number }[] = [];
  /** Relay: a second plate breaks out of the ground where a body comes down, throws it on and sinks back */
  pass(e: { x: number; y: number; z: number; yaw: number; r: number; element: ElementId }, time: number) {
    if (this.passed.some((o) => time - o.t < 0.5 && time >= o.t && (o.p.x - e.x) ** 2 + (o.p.z - e.z) ** 2 < 6)) return; // one plate for those who come down together
    const dx = Math.sin(e.yaw), dz = Math.cos(e.yaw); this.passed.push({ p: { x: e.x, y: e.y, z: e.z, tx: dx, tz: dz, dx, dz, half: e.r, rise: 0 }, el: e.element, t: time }); if (this.passed.length > 14) this.passed.shift();
  }

  /** `ghost`: the plate of a tower that is still in the hand */
  frame(towers: readonly Tower[], platesOf: (t: Tower) => readonly Plate[], ground: (x: number, z: number) => number, time: number, ghost?: { plates: readonly Plate[]; x: number; y: number; z: number; element: ElementId } | null) {
    let n = 0, c = 0, r = 0;
    const lay = (p: Plate, open: number, el: ElementId, bright: number) => {
      if (n >= MOST) return;
      const k = p.half / H;
      // its frame: z the way it throws, y square to the road
      this.az.set(p.dx, (p.dx * p.tx + p.dz * p.tz) * p.rise, p.dz).normalize(); this.ax.set(p.dz, 0, -p.dx); this.ax.y = (this.ax.x * p.tx + this.ax.z * p.tz) * p.rise; this.ax.normalize();
      this.ay.crossVectors(this.az, this.ax).normalize();
      this.q.setFromRotationMatrix(this.basis.makeBasis(this.ax, this.ay, this.az));
      this.p.set(p.x, p.y, p.z); this.s.setScalar(k);
      this.bed.setMatrixAt(n, this.m.compose(this.p, this.q, this.s));
      const at = (o: THREE.Vector3, x: number, y: number, z: number) => o.set(x, y, z).multiplyScalar(k).applyQuaternion(this.q).add(this.p);
      const turn = open * OPEN;
      // hinge at the end it throws towards: the other end flies up
      at(this.a, 0, TOP, H);
      this.panel.setMatrixAt(n, this.m.compose(this.a, this.q2.copy(this.q).multiply(new THREE.Quaternion().setFromAxisAngle(this.right, turn)), this.s));
      this.c.setHex(ELEMENTS[el].color); this.tint.setXYZW(n, this.c.r, this.c.g, this.c.b, bright);
      n++;
      if (open > 0.02) for (const x of [-1.05, 1.05]) if (c < COILS) {
        const far = H + 1.75; // from the hinge along the plate
        at(this.a, x, 0.1, -1.75); at(this.b, x, TOP - 0.16 + Math.sin(turn) * far, H - Math.cos(turn) * far);
        const l = this.b.sub(this.a).length();
        this.coil.setMatrixAt(c++, this.m.compose(this.a, this.q2.setFromUnitVectors(this.up, this.b.normalize()), this.s.set(k * 1.25, l, k * 1.25)));
        this.s.setScalar(k);
      }
    };
    const link = (x: number, y: number, z: number, p: Plate) => {
      const dx = p.x - x, dz = p.z - z, d = hypot(dx, dz) || 1, ux = dx / d, uz = dz / d, from = 1.2, to = d - p.half * 1.08, len = to - from, k = Math.max(1, Math.round(len));
      if (len < 0.4) return;
      const high = (f: number) => { const g = ground(x + ux * f, z + uz * f), l = y + (p.y - y) * (f / d); return Math.max(l - 1.5, Math.abs(g - l) < 1.5 ? g : l) + 0.04; };
      for (let i = 0; i < k && r < RAILS; i++) {
        const f0 = from + (len * i) / k, f1 = from + (len * (i + 1)) / k, y0 = high(f0), y1 = high(f1);
        this.a.set(x + ux * f0, y0, z + uz * f0); this.az.set(ux * (f1 - f0), y1 - y0, uz * (f1 - f0)); const l = this.az.length(); this.az.normalize();
        this.ax.set(uz, 0, -ux); this.ay.crossVectors(this.az, this.ax).normalize();
        this.rail.setMatrixAt(r++, this.m.compose(this.a, this.q2.setFromRotationMatrix(this.basis.makeBasis(this.ax, this.ay, this.az)), this.s.set(1, 1, l * 1.02)));
      }
    };
    for (const t of towers) {
      if (t.recipe.delivery !== 'spring') continue;
      const ps = platesOf(t), load = 1 - Math.min(1, Math.max(0, t.cooldown) * Math.max(0.05, t.stats.rate * (t.overclock ? 2 : 1)));
      ps.forEach((p, k) => {
        const w = this.went.get(`${t.id}:${k}`), since = w ? time - w.t : -1;
        // the arrows fill with light as it loads, and flare when it goes
        lay(p, w ? openAt(since, load, t.stats.returns && w.n === 0) : 0, t.recipe.element, t.disabled > 0 ? 0.1 : since >= 0 && since < 0.4 ? 3.4 : load >= 1 ? 1.5 + 0.35 * Math.sin(time * 3) : 0.15 + 0.7 * load * load);
      });
      if (ps.length) link(t.x, t.y, t.z, ps[0]);
    }
    this.passed = this.passed.filter((o) => time >= o.t && time - o.t < 1.5);
    for (const o of this.passed) { const age = time - o.t, down = Math.max(0, age - 0.9) / 0.6; lay({ ...o.p, y: o.p.y - down * 1.2 }, Math.min(1, age / 0.075) * (1 - down), o.el, 3.4 * Math.exp(-age * 2.5) + 0.3); }
    if (ghost) { for (const p of ghost.plates) lay(p, 0, ghost.element, 2); if (ghost.plates.length) link(ghost.x, ghost.y, ghost.z, ghost.plates[0]); }
    for (const [o, k] of [[this.panel, n], [this.bed, n], [this.coil, c], [this.rail, r]] as const) { o.count = k; o.visible = k > 0; if (k) o.instanceMatrix.needsUpdate = true; }
    if (n) this.tint.needsUpdate = true;
  }
  dispose() { for (const o of [this.panel, this.bed, this.coil, this.rail]) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } }
}
