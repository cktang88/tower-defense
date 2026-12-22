// One MP3 as a stream of short stretches: fetched once, decoded eight seconds at a time off the main thread, so that a piece of three
// minutes never lies unpacked in memory. Every frame stands alone (tools/music/bake.py), so any stretch can be decoded by itself.
const FRAME = 1152, RATE = 44100, SPAN = 306 /* frames, about 8 s */;
export const SLICE = (SPAN * FRAME) / RATE;
/** what a slice holds in front of its own beginning: the decoder's run-up, and the seam that is blended with the slice before */
export const RUNUP = (3 * FRAME) / RATE;
const KBPS = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];

export class Stream {
  private data = new Uint8Array(0); private have = 0; private scan = -1; private done = false;
  private frames: number[] = [];
  private slices = new Map<number, Promise<AudioBuffer>>();
  private waiting: (() => void)[] = [];
  failed = false; lastUse = 0;
  readonly loaded: Promise<void>;

  constructor(url: string) {
    this.loaded = this.load(url).catch(() => { this.failed = true; this.data = new Uint8Array(0); this.frames = []; }).then(() => { this.done = true; this.wake(); });
  }
  private wake() { const w = this.waiting; this.waiting = []; for (const f of w) f(); }
  private async load(url: string) {
    const r = await fetch(url, { priority: 'low' } as RequestInit);
    if (!r.ok || !r.body || /html/.test(r.headers.get('content-type') ?? '')) throw new Error('no music here');
    const rd = r.body.getReader();
    for (;;) {
      const { done, value } = await rd.read(); if (done) break;
      if (this.have + value.length > this.data.length) { const n = new Uint8Array(Math.max(1 << 20, this.data.length * 2, this.have + value.length)); n.set(this.data.subarray(0, this.have)); this.data = n; }
      this.data.set(value, this.have); this.have += value.length; this.index(); this.wake();
    }
    if (!this.frames.length) throw new Error('not an MP3');
    this.data = this.data.slice(0, this.have); // what doubling left over
  }
  /** the first byte of every frame that has arrived */
  private index() {
    const d = this.data;
    if (this.scan < 0) {
      if (this.have < 10) return;
      this.scan = d[0] === 0x49 && d[1] === 0x44 && d[2] === 0x33 ? 10 + ((d[6] << 21) | (d[7] << 14) | (d[8] << 7) | d[9]) : 0;
    }
    while (this.scan + 4 <= this.have) {
      const i = this.scan;
      if (d[i] !== 0xff || (d[i + 1] & 0xfe) !== 0xfa || !KBPS[d[i + 2] >> 4]) break; // MPEG 1 layer III only; anything else ends the piece
      this.frames.push(i); this.scan = i + Math.floor((144000 * KBPS[d[i + 2] >> 4]) / RATE) + ((d[i + 2] >> 1) & 1);
    }
  }
  /** seconds, once it is all here */
  get length() { return this.done ? (this.frames.length * FRAME) / RATE : Infinity; }

  /** slice k (it begins at k * SLICE, its first sound RUNUP earlier); null when the piece ends before it or could not be loaded */
  async slice(k: number, ctx: BaseAudioContext): Promise<AudioBuffer | null> {
    const a = k * SPAN - 3, b = (k + 1) * SPAN + 2;
    while (!this.done && this.frames.length <= b) await new Promise<void>((f) => this.waiting.push(f));
    if (this.failed || k * SPAN >= this.frames.length) return null;
    let p = this.slices.get(k);
    if (!p) {
      const end = b < this.frames.length ? this.frames[b] : Math.min(this.scan, this.have), quiet = Math.max(0, -a);
      // the first slice gets silence in front, so that every slice is built alike: three copies of its first frame, muted by the blend
      const body = this.data.slice(this.frames[Math.max(0, a)], end), head = this.data.subarray(this.frames[0], this.frames[1]);
      const raw = new Uint8Array(quiet * head.length + body.length); for (let i = 0; i < quiet; i++) raw.set(head, i * head.length); raw.set(body, quiet * head.length);
      p = ctx.decodeAudioData(raw.buffer); this.slices.set(k, p);
      p.catch(() => { this.failed = true; });
      if (this.slices.size > 3) this.slices.delete(this.slices.keys().next().value!);
    }
    return p.catch(() => null);
  }
}
