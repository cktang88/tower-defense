// Harpoons in flight and stuck in their mark. The blow itself is instant in the sim (World.railShot); what flies here
// takes a tenth of a second and then rides along in the enemy for as long as its armour lies open.
import { hypot } from './hypot';
import * as THREE from 'three/webgpu';
import type { FxEvent } from '../../sim/types';
import type { RGB } from './palette';

export type HarpoonEvent = Extract<FxEvent, { t: 'harpoon' }>;
/** where enemy slot `i` stands now and how thick it is; false when it is no longer the one with that serial (-1: any) */
export type FoeAt = (i: number, serial: number, out: { x: number; y: number; z: number; r: number }) => boolean;

interface Spear { on: boolean; e: HarpoonEvent; age: number; fly: number; landed: boolean; loose: number; ox: number; oy: number; oz: number; x: number; y: number; z: number; dx: number; dy: number; dz: number; r: number; col: RGB }
const MOST = 48, LEN = 2.6, HEAD = 0.75, CHAIN = 0.9;

function spearGeo(): THREE.BufferGeometry {
  // along +z with the point at 0: shaft, four-edged head, swept barbs
  const pos: number[] = [], nor: number[] = [];
  const add = (g: THREE.BufferGeometry, m: THREE.Matrix4) => { const f = g.toNonIndexed().applyMatrix4(m); pos.push(...f.attributes.position.array); nor.push(...f.attributes.normal.array); };
  const M = (x: number, y: number, z: number, rx: number, ry = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0)), new THREE.Vector3(1, 1, 1));
  add(new THREE.CylinderGeometry(0.085, 0.085, LEN - 0.6, 7), M(0, 0, -0.6 - (LEN - 0.6) / 2, Math.PI / 2));
  add(new THREE.ConeGeometry(0.24, 0.75, 4), M(0, 0, -0.375, Math.PI / 2));
  for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) add(new THREE.ConeGeometry(0.075, 0.6, 4), M(x * 0.24, y * 0.24, -0.85, -Math.PI / 2 + y * 0.55, x * 0.55));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

export class HarpoonFx {
  readonly group = new THREE.Group();
  foeAt: FoeAt | null = null;
  private list: Spear[] = [];
  private body: THREE.InstancedMesh; private bands: THREE.InstancedMesh;
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private p = new THREE.Vector3(); private s = new THREE.Vector3(); private d = new THREE.Vector3(); private c = new THREE.Color();
  private out = { x: 0, y: 0, z: 0, r: 0 };

  constructor() {
    const steel = new THREE.MeshStandardNodeMaterial({ color: 0xc9d0da, roughness: 0.45, metalness: 0.35, emissive: 0x3a4048 });
    this.body = new THREE.InstancedMesh(spearGeo(), steel, MOST);
    const ring = new THREE.CylinderGeometry(0.13, 0.13, 0.16, 8); ring.rotateX(Math.PI / 2); ring.translate(0, 0, -1.25);
    this.bands = new THREE.InstancedMesh(ring, new THREE.MeshBasicNodeMaterial({ color: 0xffffff }), MOST);
    for (let i = 0; i < MOST; i++) this.bands.setColorAt(i, this.c.set(1, 1, 1));
    for (const o of [this.body, this.bands]) { o.count = 0; o.visible = false; o.frustumCulled = false; this.group.add(o); }
  }

  add(e: HarpoonEvent, col: RGB) {
    if (this.list.length >= MOST) this.list.shift();
    const l = hypot(e.x1 - e.x0, e.y1 - e.y0, e.z1 - e.z0) || 1, o = this.out, at = !!this.foeAt?.(e.i, e.serial, o);
    this.list.push({ on: at, e, age: 0, fly: Math.min(0.14, 0.03 + l / 300), landed: false, loose: -1, ox: at ? e.x1 - o.x : 0, oy: at ? e.y1 - o.y : 0, oz: at ? e.z1 - o.z : 0,
      x: e.x0, y: e.y0, z: e.z0, dx: (e.x1 - e.x0) / l, dy: (e.y1 - e.y0) / l, dz: (e.z1 - e.z0) / l, r: at ? o.r : 0, col });
  }

  /** `hit`: a harpoon arrives now; `chain`: the line back to the gun, `k` 1 to 0 */
  frame(dt: number, ground: ((x: number, z: number) => number) | null, hit: (e: HarpoonEvent, dx: number, dy: number, dz: number) => void,
    trail: (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: RGB, k: number) => void, chain: (e: HarpoonEvent, x: number, y: number, z: number, k: number) => void) {
    let w = 0, n = 0;
    for (const s of this.list) {
      s.age += dt;
      const e = s.e, o = this.out;
      let size = 1;
      if (s.age < s.fly) {
        const k = s.age / s.fly;
        s.x = e.x0 + (e.x1 - e.x0) * k; s.y = e.y0 + (e.y1 - e.y0) * k; s.z = e.z0 + (e.z1 - e.z0) * k;
        trail(e.x0 + (s.x - e.x0) * 0.4, e.y0 + (s.y - e.y0) * 0.4, e.z0 + (s.z - e.z0) * 0.4, s.x, s.y, s.z, s.col, 1);
      } else {
        const after = s.age - s.fly;
        if (!s.landed) { s.landed = true; s.x = e.x1; s.y = e.y1; s.z = e.z1; hit(e, s.dx, s.dy, s.dz); }
        if (after < 0.16) trail(e.x0 + (e.x1 - e.x0) * (0.4 + after * 3.7), e.y0 + (e.y1 - e.y0) * (0.4 + after * 3.7), e.z0 + (e.z1 - e.z0) * (0.4 + after * 3.7), e.x1, e.y1, e.z1, s.col, 1 - after / 0.16);
        if (s.loose < 0 && s.on && after < e.stick && this.foeAt?.(e.i, e.serial, o)) { s.x = o.x + s.ox; s.y = o.y + s.oy; s.z = o.z + s.oz; }
        else if (s.loose < 0) s.loose = 0;
        if (s.loose >= 0) { // its mark fell, or the barbs gave way: it drops and is gone
          s.loose += dt;
          const g = (ground ? ground(s.x, s.z) : 0) + 0.15;
          s.y = Math.max(Math.min(s.y, g), s.y - s.loose * 14 * dt); s.dy += (-0.25 - s.dy) * Math.min(1, dt * 8);
          size = Math.min(1, (0.9 - s.loose) * 4);
          if (s.loose >= 0.9) continue;
        } else if (after < CHAIN) chain(e, s.x - s.dx * (LEN - HEAD), s.y - s.dy * (LEN - HEAD), s.z - s.dz * (LEN - HEAD), 1 - after / CHAIN);
      }
      this.list[w++] = s;
      const deep = s.landed && s.loose < 0 ? HEAD - s.r : 0; // the head is in the flesh, the shaft stands out of it
      this.p.set(s.x + s.dx * deep, s.y + s.dy * deep, s.z + s.dz * deep);
      this.q.setFromUnitVectors(FORWARD, this.d.set(s.dx, s.dy, s.dz).normalize());
      this.s.setScalar(size * Math.min(1.5, 0.8 + e.size * 0.4));
      this.m.compose(this.p, this.q, this.s);
      this.body.setMatrixAt(n, this.m); this.bands.setMatrixAt(n, this.m); this.bands.setColorAt(n, this.c.setRGB(s.col[0], s.col[1], s.col[2]));
      n++;
    }
    this.list.length = w;
    for (const o of [this.body, this.bands]) { o.count = n; o.visible = n > 0; if (n) o.instanceMatrix.needsUpdate = true; }
    if (n && this.bands.instanceColor) this.bands.instanceColor.needsUpdate = true;
  }
}
const FORWARD = new THREE.Vector3(0, 0, 1);
