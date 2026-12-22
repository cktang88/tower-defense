// The signs of the route guide as one small distance-field picture (R8, 4 x 4 cells): edges stay solid at any size, and an
// outline costs nothing extra. Cells: 0 arrow, 1 wings, 2 blob, 3 rift, 4 gate, 5..13 discs 1-9.
import * as THREE from 'three/webgpu';

export const CELL_PX = 48, CELLS = 4;
/** distance (in cell half widths) that the 0..1 range of the picture covers to either side of an edge */
export const RANGE = 0.5;
export const GLYPH = { ARROW: 0, WINGS: 1, BLOB: 2, RIFT: 3, GATE: 4, DIGIT: 4 } as const;

export type P = [number, number];
const seg = (x: number, y: number, a: P, b: P): number => {
  const vx = b[0] - a[0], vy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * vx + (y - a[1]) * vy) / (vx * vx + vy * vy || 1)));
  return Math.hypot(x - a[0] - vx * t, y - a[1] - vy * t);
};
export const line = (x: number, y: number, pts: P[], w: number): number => {
  let d = 9;
  for (let i = 1; i < pts.length; i++) d = Math.min(d, seg(x, y, pts[i - 1], pts[i]));
  return w - d;
};
/** signed distance to a closed outline, positive inside */
const poly = (x: number, y: number, pts: P[]): number => {
  let d = 9, inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    d = Math.min(d, seg(x, y, a, b));
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside ? d : -d;
};
export const curve = (cx: number, cy: number, rx: number, ry: number, a0: number, a1: number, n = 10): P[] =>
  Array.from({ length: n + 1 }, (_, i) => { const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180; return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry] as P; });

// x to the right, y forward (up on a disc); everything stays inside +-0.8 so outlines have room
const ARROW: P[] = [[0, 0.74], [0.8, -0.14], [0.8, -0.62], [0, 0.16], [-0.8, -0.62], [-0.8, -0.14]];
const WING: P[] = [[0, 0.62], [0.13, 0.26], [0.46, 0.4], [0.84, 0.02], [0.62, 0.02], [0.5, -0.2], [0.34, -0.06], [0.16, -0.3], [0, -0.62]];
const WINGS: P[] = [...WING, ...WING.slice(1, -1).reverse().map(([x, y]): P => [-x, y])];
const KEEP: P[] = [[-0.5, -0.5], [-0.5, 0.5], [-0.28, 0.5], [-0.28, 0.3], [-0.12, 0.3], [-0.12, 0.5], [0.12, 0.5], [0.12, 0.3], [0.28, 0.3], [0.28, 0.5], [0.5, 0.5], [0.5, -0.5], [0.16, -0.5], [0.16, -0.12], [-0.16, -0.12], [-0.16, -0.5]];
const D = 0.36, W = 0.23;
/** strokes of 1 to 9, about 0.5 wide and 0.75 tall */
export const DIGITS: P[][] = [
  [[-0.14, 0.22], [0.05, D], [0.05, -D]],
  [...curve(0, 0.15, W, 0.21, 165, -30), [-W, -D], [W, -D]],
  [...curve(0, 0.18, W, 0.18, 150, -80), ...curve(0, -0.17, W + 0.02, 0.19, 80, -150)],
  [[0.1, -D], [0.1, D], [-0.26, -0.12], [0.26, -0.12]],
  [[0.2, D], [-0.18, D], [-0.2, 0.05], ...curve(0, -0.13, W + 0.01, 0.23, 120, -140)],
  [...curve(0.24, -0.12, 0.47, 0.5, 100, 180, 6), ...curve(0, -0.14, W, 0.22, 180, -180, 16)],
  [[-W, D], [W, D], [-0.06, -D]],
  [...curve(0, 0.19, W - 0.03, 0.17, -90, 270, 14), ...curve(0, -0.17, W, 0.19, 90, -270, 14)],
  [...curve(0, 0.14, W, 0.22, 0, 360, 16), ...curve(-0.24, 0.12, 0.47, 0.5, 0, -80, 6)],
];
function field(cell: number, x: number, y: number): number {
  const r = Math.hypot(x, y);
  switch (cell) {
    case 0: return poly(x, y, ARROW);
    case 1: return poly(x, y, WINGS);
    case 2: return 0.7 - r;
    case 3: return Math.max(0.1 - Math.abs(r - 0.68), poly(x, y / 1.02 + 0.03, ARROW.map(([a, b]): P => [a * 0.5, b * 0.56])));
    case 4: return Math.max(0.09 - Math.abs(r - 0.76), poly(x, y, KEEP.map(([a, b]): P => [a * 0.86, b * 0.86])));
    default: return cell - GLYPH.DIGIT <= 9 ? Math.max(0.085 - Math.abs(r - 0.72), line(x, y, DIGITS[cell - GLYPH.DIGIT - 1], 0.095)) : -1;
  }
}

let made: THREE.DataTexture | null = null;
/** about 5 ms of work, in slices; made once */
export function* glyphJob(): Generator<void, THREE.DataTexture> {
  if (made) return made;
  const n = CELL_PX * CELLS, px = new Uint8Array(n * n);
  for (let c = 0; c < 14; c++) {
    const ox = (c % CELLS) * CELL_PX, oy = Math.floor(c / CELLS) * CELL_PX;
    for (let j = 0; j < CELL_PX; j++) for (let i = 0; i < CELL_PX; i++) {
      const d = field(c, ((i + 0.5) / CELL_PX) * 2 - 1, ((j + 0.5) / CELL_PX) * 2 - 1);
      px[(oy + j) * n + ox + i] = Math.max(0, Math.min(255, Math.round((d / RANGE) * 127.5 + 127.5)));
    }
    yield;
  }
  made = new THREE.DataTexture(px, n, n, THREE.RedFormat, THREE.UnsignedByteType);
  made.minFilter = made.magFilter = THREE.LinearFilter; made.needsUpdate = true; made.name = 'route-glyphs';
  return made;
}
