// How much of the picture clouds may cover: smoke, dust and the coloured clouds of blasts together about a twelfth, however many
// go off at once. What is over it goes the oldest first: a cloud older than `cut` (a share of its life) thins out, and when even
// the young ones are too many, new ones stay away. Fire that burns on, ground effects and what clings to foes is not counted.
import * as THREE from 'three/webgpu';
import { renderGroup, uniform } from 'three/tsl';
import { ss } from './tslutil';

const X = 48, Y = 27, CELLS = X * Y, CUTS = [1, 0.75, 0.55, 0.4, 0.28, 0.18], FADE = 0.25;
const smooth = (k: number, cut: number): number => { const u = Math.min(1, Math.max(0, (k - cut) / FADE)); return 1 - u * u * (3 - 2 * u); };

export class Murk {
  /** the share of the picture all clouds together may cover */
  cap = 0.065;
  /** clouds this old (share of their life) begin to thin out; 1: none does */
  readonly cut = uniform(1).setGroup(renderGroup);
  /** the share they cover now, without what is thinned out; what new ones of this frame add */
  cover = 0; private fresh = 0;
  private through = CUTS.map(() => new Float32Array(CELLS).fill(1)); private m = new THREE.Matrix4(); private on = false; private aspect = 1.78; private f = 1; private dirty = false;

  begin(cam: THREE.PerspectiveCamera | null): void {
    if (this.dirty) for (const t of this.through) t.fill(1);
    this.dirty = false; this.fresh = 0; this.on = !!cam?.isPerspectiveCamera; if (!cam || !this.on) return;
    this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.aspect = cam.aspect; this.f = cam.projectionMatrix.elements[5];
  }
  /** a cloud of radius r (m) that hides `a` of what is behind it, k of its life gone */
  put(x: number, y: number, z: number, r: number, a: number, k: number): void {
    if (!this.on || a < 0.01) return;
    const e = this.m.elements, w = e[3] * x + e[7] * y + e[11] * z + e[15]; if (w < 1) return;
    const px = ((e[0] * x + e[4] * y + e[8] * z + e[12]) / w + 1) * 0.5 * X, py = (1 - (e[1] * x + e[5] * y + e[9] * z + e[13]) / w) * 0.5 * Y, q = (r * this.f) / w * 0.5, rx = (q / this.aspect) * X, ry = q * Y;
    if (px + rx < 0 || px - rx > X || py + ry < 0 || py - ry > Y) return;
    this.dirty = true;
    for (let j = Math.max(0, Math.floor(py - ry)); j <= Math.min(Y - 1, Math.floor(py + ry)); j++) for (let i = Math.max(0, Math.floor(px - rx)); i <= Math.min(X - 1, Math.floor(px + rx)); i++) {
      const dx = (i + 0.5 - px) / rx, dy = (j + 0.5 - py) / ry, veil = Math.min(1, Math.max(0, (1 - Math.sqrt(dx * dx + dy * dy)) * rx + 0.5)) * a * (1 - k); if (veil <= 0) continue;
      for (let c = 0; c < CUTS.length; c++) this.through[c][j * X + i] *= 1 - veil * smooth(k, CUTS[c]);
    }
  }
  /** after all of them: how old may they get? It closes in a tenth of a second and opens slowly, so nothing flickers */
  settle(dt: number): void {
    let goal = 1, had = 0, n = 0;
    if (this.dirty) for (let c = 0; c < CUTS.length; c++) {
      n = 0; const t = this.through[c]; for (let i = 0; i < CELLS; i++) n += 1 - t[i]; n /= CELLS; goal = CUTS[c];
      if (n <= this.cap) { if (c) goal += (CUTS[c - 1] - goal) * (this.cap - n) / Math.max(1e-6, had - n); break; }
      had = n;
    }
    const now = this.cut.value as number; this.cut.value = now + (goal - now) * (1 - Math.exp(-dt * (goal < now ? 25 : 2)));
    this.cover = n;
  }
  /** is there room for one more that will hide `share` of the picture? */
  room(share: number, times = 1): boolean {
    if (!this.on) return true; // no camera to judge by
    if (this.cover + this.fresh + share > this.cap * times) return false;
    this.fresh += share; return true;
  }
  /** what is left of a cloud, k of its life gone; and the same in a shader */
  keep(k: number): number { return smooth(k, this.cut.value as number); }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  left(k: any): any { return ss(0, FADE, k.sub(this.cut)).oneMinus(); }
}
/** the running game's clouds */
export const murk = new Murk();
