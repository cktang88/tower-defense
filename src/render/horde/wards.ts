// Which shamans show their ward ring. Each used to draw its own, and a warband of them became a web of circles larger than the
// band. Now a shaman inside the middle of a ring that is already drawn adds none: a cluster reads as one to three circles
// round its edge. The ones that had a ring keep it while they stay apart, so rings do not hop from shaman to shaman.
const KEEP = 4.5, NEW = 7;

export class WardRings {
  private had = new Float32Array(3 * 64); private nHad = 0;
  private now = new Float32Array(3 * 64); private n = 0;

  begin(): void { const t = this.had; this.had = this.now; this.nHad = this.n; this.now = t; this.n = 0; }

  /** should the shaman in this slot draw its ring this frame? (call once per shaman per frame) */
  show(slot: number, x: number, z: number): boolean {
    if (this.n >= 64) return false;
    let kept = false;
    for (let k = 0; k < this.nHad; k++) if (this.had[k * 3 + 2] === slot) { kept = true; break; }
    const r = kept ? KEEP * KEEP : NEW * NEW, N = this.now;
    for (let k = 0; k < this.n; k++) if ((N[k * 3] - x) ** 2 + (N[k * 3 + 1] - z) ** 2 < r) return false;
    // a newcomer also waits for the rings of last frame that have not come up yet in this one
    if (!kept) for (let k = 0; k < this.nHad; k++) if ((this.had[k * 3] - x) ** 2 + (this.had[k * 3 + 1] - z) ** 2 < r) return false;
    N[this.n * 3] = x; N[this.n * 3 + 1] = z; N[this.n * 3 + 2] = slot; this.n++;
    return true;
  }
}
