// Lightning arcs: jagged branching polylines (recursive midpoint displacement + forked side branches),
// re-rolled every ~50 ms with a random flicker gain, drawn as camera-facing ribbons with a razor core.
// Branching approach inspired by VFXPlayground2Gen2ThreeJS "Tempest Crown" Lichtenberg growth (MIT,
// (c) 2026 mohamedachrefelouafi).
import { hypot } from './hypot';
import { crowd } from '../horde/crowd';
import { seen, tall } from './view';
import type { RibbonPool } from './ribbons';
import { RIB } from './ribbons';
import type { SpritePool } from './sprites';
import { SPR } from './sprites';
import type { ParticlePool } from './particles';
import { ADD } from './particles';
import type { RGB } from './palette';

const MAXP = 33; // main path points (2^5 + 1)
const MAXB = 4; // branches per arc
const BP = 9; // branch points
/** how thin a branch is at each of its points, for one of BP points and for a short one of half as many joints */
const TAPER = [BP, (BP + 1) / 2].map((n) => Float32Array.from({ length: n }, (_, k) => 1 - (k / (n - 1)) * 0.85));

interface Arc {
  active: boolean;
  x0: number; y0: number; z0: number; x1: number; y1: number; z1: number;
  col: RGB; edge: RGB; width: number;
  age: number; life: number; regen: number; gain: number;
  main: Float32Array; nMain: number;
  br: Float32Array[]; nBr: number[]; brCount: number;
  wMain: Float32Array;
}

export class LightningSystem {
  private arcs: Arc[] = [];
  private cursor = 0;
  private soft = new Float32Array(MAXP * 3);
  private off = new Float32Array(MAXP * 2);
  budget = 1;

  constructor(private ribbons: RibbonPool, private sprites: SpritePool, private add: ParticlePool, capacity = 160) {
    for (let i = 0; i < capacity; i++) {
      const br: Float32Array[] = []; const nBr: number[] = [];
      for (let b = 0; b < MAXB; b++) { br.push(new Float32Array(BP * 3)); nBr.push(0); }
      this.arcs.push({
        active: false, x0: 0, y0: 0, z0: 0, x1: 0, y1: 0, z1: 0, col: [1, 1, 1], edge: [1, 1, 1], width: 1,
        age: 0, life: 0, regen: 0, gain: 1, main: new Float32Array(MAXP * 3), nMain: 0, br, nBr, brCount: 0,
        wMain: new Float32Array(MAXP),
      });
    }
  }

  /** start an arc; life in seconds */
  /** global thinning when the screen is busy (set by FxRenderer) */
  widthMul = 1;

  spawn(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, col: RGB, edge: RGB, width = 1, life = 0.22) {
    // in a pack every second bolt is left out, and the rest are thinner and shorter: ten at once were one white blot
    const pk = crowd.thin(x1, z1); if (Math.random() < pk * 0.5) return; width *= 1 - 0.4 * pk; life *= 1 - 0.3 * pk;
    const a = this.arcs[this.cursor];
    this.cursor = (this.cursor + 1) % this.arcs.length;
    a.active = true;
    a.x0 = x0; a.y0 = y0; a.z0 = z0; a.x1 = x1; a.y1 = y1; a.z1 = z1;
    a.col = col; a.edge = edge; a.width = width; a.age = 0; a.life = life; a.regen = 0;
    this.build(a);
    // impact spark burst at the far end
    const n = Math.ceil(5 * this.budget * (1 - 0.6 * pk));
    for (let i = 0; i < n; i++) {
      this.add.emit(x1, y1, z1, (Math.random() - 0.5) * 10, Math.random() * 7, (Math.random() - 0.5) * 10, 0.25 + Math.random() * 0.2,
        0.12, 0.04, 14, 2.5, col[0], col[1], col[2], 1.8, ADD.STREAK, 0.035);
    }
  }

  private build(a: Arc) {
    const dx = a.x1 - a.x0, dy = a.y1 - a.y0, dz = a.z1 - a.z0;
    const len = hypot(dx, dy, dz) || 1;
    // no more joints than can be seen: from high up one to about nine pixels of a 1080 line picture
    const px1 = tall((a.x0 + a.x1) / 2, (a.y0 + a.y1) / 2, (a.z0 + a.z1) / 2, 1), len1 = len * px1;
    const segs = len > 10 && len1 > 190 ? 32 : len > 4 && len1 > 90 ? 16 : 8;
    const n = segs + 1;
    const P = a.main;
    // perpendicular basis
    let px = -dz, py = 0, pz = dx; let pl = hypot(px, py, pz);
    if (pl < 1e-3) { px = 1; py = 0; pz = 0; pl = 1; }
    px /= pl; pz /= pl;
    const qx = (dy * pz - dz * py) / len, qy = (dz * px - dx * pz) / len, qz = (dx * py - dy * px) / len;
    for (let i = 0; i < n; i++) { const f = i / segs; P[i * 3] = a.x0 + dx * f; P[i * 3 + 1] = a.y0 + dy * f; P[i * 3 + 2] = a.z0 + dz * f; }
    // midpoint displacement
    const off = this.off; off.fill(0);
    let step = segs, amp = len * 0.16;
    while (step > 1) {
      const h = step >> 1;
      for (let i = h; i < n; i += step) {
        const l = i - h, r = i + h;
        off[i * 2] = (off[l * 2] + off[r * 2]) * 0.5 + (Math.random() - 0.5) * amp;
        off[i * 2 + 1] = (off[l * 2 + 1] + off[r * 2 + 1]) * 0.5 + (Math.random() - 0.5) * amp;
      }
      step = h; amp *= 0.55;
    }
    for (let i = 0; i < n; i++) {
      P[i * 3] += px * off[i * 2] + qx * off[i * 2 + 1];
      P[i * 3 + 1] += py * off[i * 2] + qy * off[i * 2 + 1];
      P[i * 3 + 2] += pz * off[i * 2] + qz * off[i * 2 + 1];
      a.wMain[i] = 0.75 + 0.25 * Math.sin(i * 1.7) * Math.random();
    }
    a.nMain = n;
    // branches
    a.brCount = len > 2 ? Math.min(MAXB, 1 + Math.floor(Math.random() * (len > 8 ? 4 : 2.5))) : 0;
    for (let b = 0; b < a.brCount; b++) {
      const at = 1 + Math.floor(Math.random() * (n - 3));
      const B = a.br[b];
      let bx = P[at * 3], by = P[at * 3 + 1], bz = P[at * 3 + 2];
      const bl = len * (0.18 + Math.random() * 0.25);
      // direction: forward + sideways kick
      const s1 = (Math.random() - 0.5) * 1.6, s2 = (Math.random() - 0.5) * 1.6;
      let ux = dx / len + px * s1 + qx * s2, uy = dy / len + py * s1 + qy * s2 - 0.2, uz = dz / len + pz * s1 + qz * s2;
      const ul = hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
      const nb = bl * px1 > 48 ? BP : TAPER[1].length, sl = bl / (nb - 1);
      for (let k = 0; k < nb; k++) {
        B[k * 3] = bx; B[k * 3 + 1] = by; B[k * 3 + 2] = bz;
        bx += ux * sl + (Math.random() - 0.5) * sl * 0.9;
        by += uy * sl + (Math.random() - 0.5) * sl * 0.9;
        bz += uz * sl + (Math.random() - 0.5) * sl * 0.9;
      }
      a.nBr[b] = nb;
    }
    a.gain = 0.6 + Math.random() * 0.7;
  }

  frame(dt: number) {
    for (const a of this.arcs) {
      if (!a.active) continue;
      a.age += dt;
      if (a.age >= a.life) { a.active = false; continue; }
      const half = Math.sqrt((a.x1 - a.x0) ** 2 + (a.y1 - a.y0) ** 2 + (a.z1 - a.z0) ** 2) * 0.6;
      if (seen((a.x0 + a.x1) / 2, (a.y0 + a.y1) / 2, (a.z0 + a.z1) / 2, half) === 0) continue;
      a.regen -= dt;
      if (a.regen <= 0) { this.build(a); a.regen = 0.045 + Math.random() * 0.03; }
      const f = a.age / a.life;
      const fade = f < 0.15 ? 1 : 1 - (f - 0.15) / 0.85;
      const I = a.gain * fade * 1.3;
      const c = a.col, e = a.edge;
      // glow halo in edge colour, then body
      // (the wide halo follows a rounded path: round every kink it would lie over itself in bright blades)
      const S = this.soft, m = a.main, q = a.nMain > 16 ? 4 : 2, w = q >> 1; let k = 0;
      for (let i = 0; i < a.nMain; i += q) { for (let c = 0; c < 3; c++) { let v = 0, d = 0; for (let j = Math.max(0, i - w); j <= Math.min(a.nMain - 1, i + w); j++) { v += m[j * 3 + c]; d++; } S[k * 3 + c] = i === 0 || i >= a.nMain - 1 ? m[i * 3 + c] : v / d; } k++; }
      this.ribbons.strip(S, k, a.width * this.widthMul * 2.2, e[0], e[1], e[2], I * 0.55, RIB.BOLT);
      this.ribbons.strip(a.main, a.nMain, a.width * this.widthMul * 0.9, c[0], c[1], c[2], I, RIB.BOLT, a.wMain);
      for (let b = 0; b < a.brCount; b++) {
        if (this.ribbons.strip(a.br[b], a.nBr[b], a.width * this.widthMul * 0.9, e[0], e[1], e[2], I * 0.6, RIB.BOLT, TAPER[a.nBr[b] === BP ? 0 : 1])) this.ribbons.again(a.nBr[b], 0.5, c[0], c[1], c[2], I * 0.8);
      }
      // thin arcs end in a point, only a thick one in a glare; it sits a little up, or the ground would cut it straight across
      const g = a.width * this.widthMul, s1 = g * (a.width > 0.8 ? 3 : 1.5), s0 = g * (a.width > 0.8 ? 2.5 : 1.2);
      this.sprites.add(a.x1, a.y1 + s1 * 0.3, a.z1, s1, (c[0] + e[0]) / 2, (c[1] + e[1]) / 2, (c[2] + e[2]) / 2, I * 0.8, SPR.GLOW, 0, 1, a.gain);
      if (a.y0 - a.y1 < 25) this.sprites.add(a.x0, a.y0 + s0 * 0.3, a.z0, s0, (c[0] + e[0]) / 2, (c[1] + e[1]) / 2, (c[2] + e[2]) / 2, I * (a.width > 0.8 ? 0.4 : 0.2), SPR.GLOW); // many arcs leave from one spot: their glows add up
    }
  }
}
