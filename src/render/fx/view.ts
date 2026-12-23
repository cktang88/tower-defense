// What of an effect is worth drawing: in view, larger than a pixel or two, and within the share of the screen that its layer
// may cover. Shared by all effect pools; FxRenderer sets the camera once a frame.
import { hypot } from './hypot';
import type * as THREE from 'three/webgpu';
import { ViewCull } from '../horde/cull';

const cull = new ViewCull();
let on = false, wide = 0, cx = 0, cy = 0, cz = 0, k = 1, scr = 1;
/** pieces left out this frame and last: out of view, too small, over budget */
export const fxSkipped = { hidden: 0, small: 0, budget: 0, last: 0 };

/** 0 up to a zoom of 44 m, 1 from 58 m on: how much simpler pieces may be drawn that are a few pixels high there */
export const far = (): number => wide;

/** `ground`: the land, to know how far away the middle of the picture is */
export function setFxView(cam: THREE.PerspectiveCamera | null, ground?: ((x: number, z: number) => number) | null): void {
  fxSkipped.last = fxSkipped.hidden + fxSkipped.small + fxSkipped.budget;
  fxSkipped.hidden = fxSkipped.small = fxSkipped.budget = 0;
  on = !!cam?.isPerspectiveCamera; wide = 0;
  if (!cam || !on) return;
  cull.set(cam);
  const p = cam.position; cx = p.x; cy = p.y; cz = p.z;
  const t = Math.tan((cam.fov * Math.PI) / 360); k = 1 / t; scr = 1 / (4 * t * t * cam.aspect);
  const e = cam.matrixWorld.elements, dy = -e[9]; if (!ground || dy > -0.15) return; // looking at the sky or along the ground: as if near
  let d = -cy / dy; for (let i = 0; i < 2; i++) d = (ground(cx - e[8] * d, cz - e[10] * d) - cy) / dy; wide = Math.min(1, Math.max(0, (d - 44) / 14));
}

/** 0 = leave it out; else the share of the screen a disc of radius r there covers */
export function seen(x: number, y: number, z: number, r: number): number {
  if (!on) return 1e-6;
  if (cull.hidden(x, y, z, r + 1)) { fxSkipped.hidden++; return 0; }
  const d2 = (x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2, a = (r * r) / Math.max(1, d2);
  if (a * k * k < 1.2e-6) { fxSkipped.small++; return 0; } // about 1.2 px across at 1080 lines
  return Math.min(1, Math.PI * a * scr);
}

/** height on screen of something s metres tall, in pixels of a 720 line picture */
export function tall(x: number, y: number, z: number, s: number): number { return on ? (s * k * 360) / Math.max(1, hypot(x - cx, y - cy, z - cz)) : 999; }

/**
 * A layer's share of the screen. When last frame asked for more than `cap` screens, pieces are left out by their own seed,
 * so the same ones stay out and nothing flickers.
 */
export class Cover {
  private want = 0; private keep = 1;
  constructor(public cap: number) {}
  begin(): void { const k0 = this.want > this.cap ? this.cap / this.want : 1; this.keep += (k0 - this.keep) * (k0 < this.keep ? 0.5 : 0.05); this.want = 0; }
  /** share asked for so far this frame; and more of it, for pieces that are shown again as they were */
  get asked(): number { return this.want; }
  also(share: number): void { this.want += share; }
  /** false: over budget */
  take(share: number, seed: number): boolean {
    this.want += share;
    if (this.keep >= 0.999 || share < 2e-4) return true;
    const h = Math.abs(Math.sin(seed * 91.7 + 3.1) * 43758.5453);
    if (h - Math.floor(h) < this.keep) return true;
    fxSkipped.budget++;
    return false;
  }
}
