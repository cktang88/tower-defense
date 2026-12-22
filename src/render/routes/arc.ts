// Where a Spring Plate will throw them, shown while it is in the hand or looked at: the arc a goblin flies with a ring where it comes down, and the shorter
// one of a Tusk Brute. Gold on the road, red over an edge. Two tubes and two low rings in one mesh, rebuilt only when the way changes.
import * as THREE from 'three/webgpu';
import { attribute, float, fract, mix, time, varying, vec3 } from 'three/tsl';
import type { MapData } from '../../sim/map';
import { PLATE, flies, flight, type Throw } from '../../sim/spring';
import { ss } from '../fx/tslutil';

const SIDES = 6, ROUND = 40;
/** the points of the arc a body of this mass flies */
export function arcOf(map: MapData, t: Throw, reach: number, mass: number): THREE.Vector3[] {
  const l: THREE.Vector3[] = [];
  flight(map, t.x, t.y, t.z, t.dx, t.dz, reach * flies(mass), reach * PLATE.high * flies(mass), (x, y, z) => l.push(new THREE.Vector3(x, y + 0.5, z)));
  return l;
}

export class ArcRenderer {
  private mesh: THREE.Mesh | null = null;
  private was = '';
  private material: THREE.MeshBasicNodeMaterial | null = null;
  constructor(private scene: THREE.Object3D) {}

  show(map: MapData, ground: (x: number, z: number) => number, ts: readonly Throw[], reach = 0): void {
    if (!ts.length) { if (this.mesh) this.mesh.visible = false; return; }
    const key = `${ts.map((t) => t.key).join()},${reach.toFixed(1)}`;
    if (key !== this.was || !this.mesh) { this.was = key; this.build(map, ground, ts, reach); }
    this.mesh!.visible = true;
  }

  private build(map: MapData, ground: (x: number, z: number) => number, ts: readonly Throw[], reach: number) {
    const pos: number[] = [], run: number[] = [], look: number[] = [], index: number[] = [], up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3(), nor = new THREE.Vector3(), dir = new THREE.Vector3();
    for (const t of ts) for (const [mass, r, bright] of [[1, 0.2, 1], [3, 0.12, 0.6]] as const) {
      const l = arcOf(map, t, reach, mass), land = mass === 1 ? t.far : t.near, gone = land.gone ? 1 : 0, first = pos.length / 3;
      let d = 0;
      l.forEach((p, i) => {
        dir.copy(l[Math.min(l.length - 1, i + 1)]).sub(l[Math.max(0, i - 1)]).normalize(); side.crossVectors(dir, up).normalize(); nor.crossVectors(side, dir);
        if (i) d += p.distanceTo(l[i - 1]);
        for (let k = 0; k < SIDES; k++) { const a = (k / SIDES) * Math.PI * 2; pos.push(p.x + (side.x * Math.cos(a) + nor.x * Math.sin(a)) * r, p.y + (side.y * Math.cos(a) + nor.y * Math.sin(a)) * r, p.z + (side.z * Math.cos(a) + nor.z * Math.sin(a)) * r); run.push(d); look.push(bright, gone, 0); }
        if (i) for (let k = 0; k < SIDES; k++) { const a = first + (i - 1) * SIDES + k, b = first + (i - 1) * SIDES + ((k + 1) % SIDES); index.push(a, b, a + SIDES, b, b + SIDES, a + SIDES); }
      });
      if (gone) continue;
      // where they come down: a low wall of light that follows the ground and is nothing at its top
      const R = mass === 1 ? 2.4 : 1.3, at = pos.length / 3;
      for (let k = 0; k <= ROUND; k++) for (const h of [0, 1]) {
        const a = (k / ROUND) * Math.PI * 2, x = land.x + Math.cos(a) * R, z = land.z + Math.sin(a) * R, g = ground(x, z);
        pos.push(x, (Math.abs(g - land.y) < 1.5 ? g : land.y) + 0.08 + h * 1.1, z); run.push(0); look.push(bright, 0, h + 1);
        if (k && h) { const q = at + k * 2; index.push(q - 2, q, q - 1, q - 1, q, q + 1); }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aRun', new THREE.Float32BufferAttribute(run, 1)); g.setAttribute('aLook', new THREE.Float32BufferAttribute(look, 3)); g.setIndex(index);
    if (!this.material) {
      const m = this.material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, forceSinglePass: true });
      const look = varying(attribute('aLook', 'vec3')), q = fract(varying(attribute('aRun', 'float')).sub(time.mul(9)).div(3.2));
      const dash = ss(0, 0.08, q).mul(ss(0.72, 0.62, q)), wall = ss(0.5, 0.95, look.z), fade = float(2).sub(look.z).clamp(0, 1); // the wall fades out upwards
      m.colorNode = mix(vec3(1.25, 0.95, 0.42), vec3(1.6, 0.3, 0.14), look.y);
      m.opacityNode = mix(dash.mul(0.8).add(0.16), fade.mul(fade).mul(0.75), wall).mul(look.x);
    }
    if (this.mesh) { this.mesh.geometry.dispose(); this.mesh.geometry = g; } else {
      this.mesh = new THREE.Mesh(g, this.material); this.mesh.name = 'throw-arc'; this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; this.scene.add(this.mesh);
    }
  }
}
