// How packed the horde stands, for effects that must not bury it: ground foes counted in 4 m cells as they are drawn.
// Reads give the count of the previous frame, so the order foes are drawn in does not matter.
const N = 64, CELL = 4, HALF = (N * CELL) / 2;

export class CrowdGrid {
  private cur = new Uint16Array(N * N); private last = new Uint16Array(N * N);
  private k(x: number, z: number) { return Math.min(N - 1, Math.max(0, Math.floor((z + HALF) / CELL))) * N + Math.min(N - 1, Math.max(0, Math.floor((x + HALF) / CELL))); }
  /** foes counted last frame */
  total = 0; private n = 0;
  begin() { this.total = this.n; this.n = 0; const t = this.last; this.last = this.cur; this.cur = t; t.fill(0); }
  add(x: number, z: number) { this.n++; this.cur[this.k(x, z)]++; }
  /** the one whose place starts at A[o] */
  addFrom(A: Float32Array, o: number) { this.n++; this.cur[this.k(A[o], A[o + 2])]++; }
  /** foes in this spot's 4 x 4 m cell last frame, itself included */
  at(x: number, z: number) { return this.last[this.k(x, z)]; }
  /** foes within about r of it: whole cells */
  within(x: number, z: number, r: number) { let n = 0; for (let j = this.i(z - r); j <= this.i(z + r); j++) for (let i = this.i(x - r); i <= this.i(x + r); i++) n += this.last[j * N + i]; return n; }
  private i(v: number) { return Math.min(N - 1, Math.max(0, Math.floor((v + HALF) / CELL))); }
  /** the same, reaching over cell borders: the most crowded of the four corners 2 m away */
  packedNear(x: number, z: number) { return Math.max(this.packed(x - 2, z - 2), this.packed(x + 2, z - 2), this.packed(x - 2, z + 2), this.packed(x + 2, z + 2)); }
  /** how far fire, smoke and flashes step back here: 0 where at most one foe stands .. 1 from six in a cell on, over cell borders too */
  thin(x: number, z: number) { return Math.min(1, Math.max(0, (Math.max(this.at(x - 2, z - 2), this.at(x + 2, z - 2), this.at(x - 2, z + 2), this.at(x + 2, z + 2)) - 1) / 5)); }
  /** 1 up to `n` foes in the cell, then n / foes: the share that may carry a sign when the horde stands shoulder to shoulder */
  share(x: number, z: number, n: number) { return Math.min(1, n / Math.max(1, this.at(x, z))); }
  /** 0 in the open (up to 3 foes in the cell) .. 1 packed (10 and more) */
  packed(x: number, z: number) { return Math.min(1, Math.max(0, (this.at(x, z) - 3) / 7)); }
}
/** the running game's horde (written by HordeRenderer) */
export const crowd = new CrowdGrid();
