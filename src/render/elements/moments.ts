// The short scenes of the verbs: a tower drinking a jolt, a foe torn back in time, a shove, a fresh infection, a caught
// blow. Each is one to four marks that live well under a second. A new scene next to a fresh one of the same kind is
// dropped (`gap`), so a mass shove draws a handful of big waves and not two hundred small ones.
import { crowd } from '../horde/crowd';
import { hypot } from '../fx/hypot';
import { MARK, type Marks } from './marks';

interface Moment { kind: number; x: number; y: number; z: number; seed: number; w: number; h: number; k: number; dx: number; dy: number; dz: number; life: number; t: number; grow: number; vx: number; vy: number; vz: number }
const MAX = 220;
const rnd = Math.random;

export class Moments {
  readonly live: Moment[] = [];
  constructor(private marks: Marks) {}

  /** grow: size change over its life (metres); delay: seconds before it starts */
  add(kind: number, x: number, y: number, z: number, w: number, h: number, life: number, o: { k?: number; dx?: number; dy?: number; dz?: number; grow?: number; delay?: number; /** metres it drifts over its life, easing out */ vx?: number; vy?: number; vz?: number } = {}) {
    if (this.live.length < MAX) this.live.push({ kind, x, y, z, seed: rnd(), w, h, k: o.k ?? 1, dx: o.dx ?? 0, dy: o.dy ?? 0, dz: o.dz ?? 1, life, t: -(o.delay ?? 0), grow: o.grow ?? 0, vx: o.vx ?? 0, vy: o.vy ?? 0, vz: o.vz ?? 0 });
  }
  /** is there no moment of this kind within r metres that began less than `sec` ago? */
  gap(kind: number, x: number, z: number, r: number, sec: number): boolean {
    for (const m of this.live) if (m.kind === kind && m.t < sec && (m.x - x) ** 2 + (m.z - z) ** 2 < r * r) return false;
    return true;
  }

  /** lightning gathers round a tower's head and snaps shut: the shot it bought follows at once */
  jolt(x: number, y: number, z: number, footY: number) {
    this.add(MARK.COLLAR, x, y + 0.2, z, 6.5, 0, 0.32, { grow: -4.6 });
    this.add(MARK.COLLAR, x, footY + 0.25, z, 2.4, 0, 0.45, { grow: 3.6, k: 0.8 });
    this.add(MARK.COLLAR, x, (y + footY) / 2, z, 4.2, 0, 0.8, { grow: -1.2, k: 0.7, delay: 0.12 });
  }
  /** from where it was struck, back along the road to where it stood */
  private dials = 0;
  rewind(x0: number, y0: number, z0: number, g0: number, x1: number, y1: number, z1: number, g1: number) {
    const far = hypot(x1 - x0, z1 - z0);
    this.add(MARK.LINK, x0, y0, z0, 0.65, Math.min(3, far * 0.18), 0.75, { dx: x1, dy: y1, dz: z1 });
    // in a dense crowd one clock in three, and fainter: side by side they become a tangle
    const pk = Math.max(crowd.packed(x1, z1), crowd.packed(x0, z0)); if (pk > 0.15 && this.dials++ % 3) return;
    this.add(MARK.DIAL, x1, g1 + 0.12, z1, 5.2, 0, 0.95, { k: 1 - 0.45 * pk });
    this.add(MARK.DIAL, x0, g0 + 0.11, z0, 4.6, 0, 0.5, { grow: -3.4, k: 0.8 - 0.4 * pk });
  }
  shove(x: number, y: number, z: number, dx: number, dz: number, R: number) {
    if (!this.gap(MARK.WAVE, x, z, 3.2, 0.25)) return;
    this.add(MARK.WAVE, x - dx * 1.2, y + 0.14, z - dz * 1.2, 5 + R * 2, 0, 0.55, { dx, dz });
    for (let i = 0; i < 2; i++) this.add(MARK.PUFF, x + (rnd() - 0.5) * 1.6, y + 0.5, z + (rnd() - 0.5) * 1.6, 2.4, 2.0, 0.7, { dx: 0.22, dy: 0.18, dz: 0.15, k: 0.7 });
  }
  infect(x: number, y: number, z: number, H: number) {
    if (!this.gap(MARK.SPORE, x, z, 2.5, 0.3)) return;
    const w = Math.min(5.5, 2 + H * 0.55);
    this.add(MARK.SPORE, x, y + H * 0.6, z, w, w, 0.75);
  }
  /** the bearer is down: its smoke is sucked back into the falling censer and is gone */
  smokeFalls(x: number, y: number, z: number) {
    for (let i = 0; i < 9; i++) {
      const a = i * 0.698 + rnd() * 0.3, r = 2.4 + rnd() * 1.4, sx = Math.sin(a) * r, sz = Math.cos(a) * r;
      this.add(MARK.VEIL, x + sx, y + 0.9, z + sz, 3, 2.6, 0.55, { vx: -sx, vy: -0.6, vz: -sz, grow: -2.3, k: 0.9, delay: rnd() * 0.08 });
    }
    this.add(MARK.HUSH, x, y + 0.14, z, 8.6, 0, 0.75);
    this.add(MARK.GLINT, x, y + 0.8, z, 2.6, 2.6, 0.6, { delay: 0.35 });
  }
  guard(x: number, y: number, z: number) {
    if (!this.gap(MARK.GUARD, x, z, 1.5, 0.2)) return;
    this.add(MARK.GUARD, x, y + 0.6, z, 2.2, 2.2, 0.4);
  }

  update(dt: number) {
    const L = this.live; let w = 0;
    for (const m of L) {
      m.t += dt;
      if (m.t >= m.life) continue;
      L[w++] = m;
      if (m.t < 0) continue;
      const u = m.t / m.life, e = 1 - (1 - u) * (1 - u);
      const fade = m.kind === MARK.LINK || m.kind === MARK.DIAL || m.kind === MARK.COLLAR ? Math.min(1, u * 8, (1 - u) * 3.5) : 1;
      this.marks.add(m.kind, m.x + m.vx * e, m.y + m.vy * e, m.z + m.vz * e, m.seed, m.w + m.grow * e, m.h, m.k * fade, m.dx, m.dy, m.dz, u);
    }
    L.length = w;
  }
}
