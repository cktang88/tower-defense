// The horde inside a hill (The Descent): nobody sees them there, so the hill tells. Dust jumps off its back where they
// walk, it rumbles, a number stands over it, and torchlight grows in the vault they are about to come out of.
import * as THREE from 'three/webgpu';
import { positionWorld, uniform, vec3, smoothstep, length } from 'three/tsl';
import { heightAt, type MapData } from '../../sim/map';
import type { World } from '../../sim/world';
import { Lamp } from '../lamps';
import type { Mouth } from './decks';

/** the mouth the torches shine out of, and how brightly (0..1) */
const torchAt = uniform(new THREE.Vector3(0, -99, 0)), torch = uniform(0);
/** the back of a vault: black, with firelight on it while the horde comes near */
export function nightMaterial(): THREE.MeshBasicNodeMaterial {
  const m = new THREE.MeshBasicNodeMaterial({ fog: false });
  const near = smoothstep(0, 9, length(positionWorld.sub(torchAt))).oneMinus();
  m.colorNode = vec3(1, 0.42, 0.11).mul(near.mul(near).mul(torch).mul(1.1)) as any; // eslint-disable-line @typescript-eslint/no-explicit-any
  return m;
}

/** stretches of a road inside a hill, by arc length */
export interface Bore { path: number; a: number; b: number }
export function bores(map: MapData): Bore[] {
  const out: Bore[] = [];
  if (map.over) for (const p of map.paths) for (let k = 0, a = -1; k < p.y.length; k++) {
    const inn = p.lvl[k] === 1 && p.y[k] < heightAt(map, p.pts[k * 2], p.pts[k * 2 + 1]) - 1;
    if (inn && a < 0) a = p.cum[k];
    if (!inn && a >= 0) { out.push({ path: p.id, a, b: p.cum[k] }); a = -1; }
  }
  return out;
}
export interface Inside { /** how many are in there */ n: number; /** metres the first one still has to walk; 1e9: nobody */ first: number; /** one of them, somewhere along the way */ x: number; z: number }
/** who is in the hill now; `pick` 0..1 chooses the one the dust falls from */
export function inside(w: World, list: readonly Bore[], pick: number, out: Inside): Inside {
  out.n = 0; out.first = 1e9;
  for (let i = 0; i < w.eCount; i++) {
    if (!w.eAlive[i] || w.eLvl[i] !== 1) continue;
    for (const b of list) if (b.path === w.ePath[i] && w.eS[i] > b.a && w.eS[i] < b.b) {
      out.n++; out.first = Math.min(out.first, b.b - w.eS[i]);
      if (out.n === 1 || pick * out.n < 1) { out.x = w.eX[i]; out.z = w.eZ[i]; pick = (pick * 7.13 + 0.37) % 1; }
      break;
    }
  }
  return out;
}

export interface HillFrame { dt: number; w: World; camera: THREE.Camera; zoom: number; /** over the board, no menu */ on: boolean; paused: boolean }
export class HillFeel {
  private lamp = new Lamp(0xff8a35, 0, 24, 1.6);
  private el = document.createElement('div');
  private map: MapData | null = null; private list: Bore[] = []; private top = new THREE.Vector3(); private v = new THREE.Vector3();
  private seen: Inside = { n: 0, first: 1e9, x: 0, z: 0 };
  private age = 0; private puff = 0; private level = 0; private t = 0; private text = '';
  constructor(scene: THREE.Object3D, ui: HTMLElement, private dust: (x: number, y: number, z: number, n: number) => void, private rumble: (level: number) => void) {
    scene.add(this.lamp); this.el.id = 'hillcount'; ui.prepend(this.el);
  }
  private open(map: MapData, mouths: readonly Mouth[]): void {
    this.map = map; this.list = bores(map); this.level = 0; this.seen.n = 0;
    const b = this.list[0]; if (!b) return;
    const at = (path: number, s: number) => { const c = map.paths[path].cum; let k = 0; while (k < c.length - 1 && c[k] < s) k++; return k; };
    const p = map.paths[b.path], e = at(b.path, b.b);
    const out = mouths.reduce<Mouth | null>((x, q) => (!x || Math.hypot(q.x - p.pts[e * 2], q.z - p.pts[e * 2 + 1]) < Math.hypot(x.x - p.pts[e * 2], x.z - p.pts[e * 2 + 1]) ? q : x), null);
    if (out) { this.lamp.position.set(out.x + out.dx * 2, out.y + 4.5, out.z + out.dz * 2); torchAt.value.set(out.x - out.dx * 1.2, out.y + 2, out.z - out.dz * 1.2); }
    // over the middle of the hill, between all the ways in and the way out
    let x = 0, z = 0; for (const q of this.list) { const o = map.paths[q.path], k = at(q.path, (q.a + q.b) / 2); x += o.pts[k * 2] / this.list.length; z += o.pts[k * 2 + 1] / this.list.length; }
    this.top.set(x, heightAt(map, x, z) + 1.5, z);
  }
  frame(f: HillFrame, mouths: readonly Mouth[]): void {
    if (this.map !== f.w.map) this.open(f.w.map, mouths);
    if (!this.list.length) { if (this.text) { this.text = ''; this.el.classList.remove('on'); this.lamp.intensity = 0; torch.value = 0; this.rumble(0); } return; }
    this.t += f.dt;
    if ((this.age -= f.dt) <= 0) {
      this.age = 0.2; inside(f.w, this.list, Math.random(), this.seen);
      const n = f.on ? this.seen.n : 0;
      this.rumble(n && !f.paused ? Math.min(1, 0.25 + n / 160) : 0);
      const text = n ? `${n} in the hill` : '';
      if (text !== this.text) { this.text = text; if (n) this.el.textContent = text; this.el.classList.toggle('on', !!n); }
    }
    const S = this.seen, goal = S.n ? Math.max(0.12, 1 - Math.max(0, S.first - 2) / 26) : 0;
    this.level += (goal - this.level) * (1 - Math.exp(-f.dt * 3));
    const fl = this.level * (0.86 + 0.09 * Math.sin(this.t * 9.1) + 0.05 * Math.sin(this.t * 23.7));
    this.lamp.intensity = fl < 0.02 ? 0 : fl * 46; torch.value = fl;
    if (S.n && f.on && !f.paused && (this.puff -= f.dt) <= 0) { this.puff = Math.max(0.12, 0.7 - S.n / 150); this.dust(S.x + (Math.random() - 0.5) * 4, heightAt(this.map!, S.x, S.z) + 0.1, S.z + (Math.random() - 0.5) * 4, S.n); }
    if (this.text) {
      this.v.copy(this.top).project(f.camera as THREE.PerspectiveCamera);
      const off = this.v.z > 1 || Math.abs(this.v.x) > 0.95 || Math.abs(this.v.y) > 0.9;
      this.el.style.transform = off ? 'translate(-999px,-999px)' : `translate(${(((this.v.x + 1) / 2) * innerWidth / f.zoom).toFixed(1)}px,${(((1 - this.v.y) / 2) * innerHeight / f.zoom).toFixed(1)}px) translate(-50%,-100%)`;
    }
  }
}
