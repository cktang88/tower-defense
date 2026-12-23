// What a rung of the picture ladder takes away goes slowly, so that no step shows: every share moves to its new value over a second and a half.

/** shares of the picture that can be given up in part */
export interface Thrift {
  /** how much of a rock's scanned relief is shown */ relief: number;
  /** how many metres nearer things are drawn as if they were far (render/environment/plain.ts, cull.ts) */ near: number;
  /** how many of the stones and tufts along the roads stand */ ground: number;
  /** strength of the contact shading; at 0 its passes are not drawn */ ao: number;
}
/** all of the way takes this long, seconds */
export const EASE = 1.5;
const SPAN: Thrift = { relief: 1, near: 34, ground: 1, ao: 1 };

export class Eased {
  readonly now: Thrift;
  constructor(at: Thrift) { this.now = { relief: at.relief, near: at.near, ground: at.ground, ao: at.ao }; }
  /** one frame of `dt` seconds towards `to`; true while something moves */
  step(to: Thrift, dt: number): boolean {
    let moves = false; const by = Math.min(dt, 0.05) / EASE;
    for (const k in SPAN) { const q = k as keyof Thrift, d = to[q] - this.now[q], most = SPAN[q] * by; if (d === 0) continue; moves = true; this.now[q] = Math.abs(d) <= most ? to[q] : this.now[q] + Math.sign(d) * most; }
    return moves;
  }
}
