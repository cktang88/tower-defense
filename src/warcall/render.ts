// Plays a score (score.ts) into memory, off the main thread: recordings, distance and the valley, at a set loudness.
import { mulberry32 } from '../sim/rng';
import type { Clip, Score } from './score';

export const SR = 32000;
/** loudest three seconds of a call as it leaves (LUFS), for a scouting party and for the whole horde; `peak` it never passes */
export const LOUD = { small: -19, large: -15.5, sign: -20, peak: 0.95 };
export type Bank = Partial<Record<Clip, AudioBuffer>>;

/** a wide valley between cliffs: a soft tail that grows darker, and six answers from farther and farther walls, each to its own side */
export function valley(sr = SR): [Float32Array, Float32Array] {
  const n = Math.floor(sr * 3.2), out: [Float32Array, Float32Array] = [new Float32Array(n), new Float32Array(n)], r = mulberry32(41);
  const cliffs = [[0.19, 0.5, -0.5], [0.33, 0.42, 0.6], [0.56, 0.4, 0.2], [0.88, 0.28, -0.7], [1.31, 0.2, 0.7], [1.9, 0.12, -0.2]];
  for (let c = 0; c < 2; c++) {
    let a = 0, b = 0, d = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr, k = 1 - Math.exp((-2 * Math.PI * (350 + 3200 * Math.exp(-t * 2.4))) / sr); // the air takes the high tones first
      let g = 0.16 * Math.exp(-t * 1.9) * Math.min(1, t / 0.05);
      for (const [at, v, pan] of cliffs) if (t > at) g += v * 0.55 * Math.exp(-(t - at) / 0.035) * Math.min(1, (t - at) / 0.004) * (1 + (c ? pan : -pan));
      a += k * ((r() * 2 - 1) * g - a); b += k * (a - b); d += 0.02 * (b - d); out[c][i] = (b - d) * Math.min(1, (n - i) / (0.3 * sr));
    }
  }
  let e = 0; for (const x of out) for (const v of x) e += v * v; e = Math.sqrt(e / 2); for (const x of out) for (let i = 0; i < n; i++) x[i] /= e; return out;
}

/** the loudest `win` seconds in LUFS (BS.1770 weighting, no gate) */
export function loudness(L: Float32Array, R: Float32Array, sr = SR, win = 3): number {
  const e = new Float32Array(Math.ceil(L.length / (sr / 10)) + 1);
  for (const x of [L, R]) {
    // the two filters of the standard: a shelf of 4 dB above 1.5 kHz, and a high-pass at 38 Hz
    const A = 10 ** (3.99984385 / 40), w = (2 * Math.PI * 1681.97) / sr, al = Math.sin(w) / (2 * 0.70717), c = Math.cos(w), q = 2 * Math.sqrt(A) * al, a0 = A + 1 - (A - 1) * c + q;
    const b0 = (A * (A + 1 + (A - 1) * c + q)) / a0, b1 = (-2 * A * (A - 1 + (A + 1) * c)) / a0, b2 = (A * (A + 1 + (A - 1) * c - q)) / a0, a1 = (2 * (A - 1 - (A + 1) * c)) / a0, a2 = (A + 1 - (A - 1) * c - q) / a0;
    const k = Math.tan((Math.PI * 38.1355) / sr), Q = 0.500327, m = 1 + k / Q + k * k, h1 = (2 * (k * k - 1)) / m, h2 = (1 - k / Q + k * k) / m;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0, z1 = 0, z2 = 0;
    for (let i = 0; i < x.length; i++) { const v = x[i], y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2, z = y - 2 * y1 + y2 - h1 * z1 - h2 * z2; x2 = x1; x1 = v; y2 = y1; y1 = y; z2 = z1; z1 = z; e[Math.floor((i * 10) / sr)] += z * z; }
  }
  const n = Math.min(e.length, Math.round(win * 10)); let s = 0, top = 0; for (let i = 0; i < e.length; i++) { s += e[i]; if (i >= n) s -= e[i - n]; top = Math.max(top, s); }
  return -0.691 + 10 * Math.log10(top / (win * sr) + 1e-12);
}

let ir: AudioBuffer | null = null;
export async function render(s: Score, bank: Bank, lufs: number): Promise<AudioBuffer> {
  const c = new OfflineAudioContext(2, Math.ceil(s.length * SR), SR);
  if (!ir) { const v = valley(); ir = new AudioBuffer({ length: v[0].length, numberOfChannels: 2, sampleRate: SR }); ir.copyToChannel(v[0] as Float32Array<ArrayBuffer>, 0); ir.copyToChannel(v[1] as Float32Array<ArrayBuffer>, 1); }
  const out = c.createDynamicsCompressor(); out.threshold.value = -9; out.knee.value = 8; out.ratio.value = 3; out.attack.value = 0.006; out.release.value = 0.22; out.connect(c.destination);
  const hall = c.createConvolver(); hall.normalize = false; hall.buffer = ir; hall.connect(out);
  const blow = Math.max(1, ...s.hits);
  for (const n of s.notes) {
    const buf = bank[n.clip]; if (!buf) continue;
    const src = c.createBufferSource(), g = c.createGain(), air = c.createBiquadFilter(), pan = c.createStereoPanner(), dry = c.createGain(), wet = c.createGain();
    src.buffer = buf; src.playbackRate.value = n.rate; g.gain.value = n.gain * (0.22 + 0.78 * n.near) * (0.55 + 0.45 * Math.min(1, n.t / blow)); // what is far is faint, and the whole army swells towards the blow
    air.type = 'lowpass'; air.Q.value = 0.5; air.frequency.value = Math.min(15000, 1100 * 2 ** (4 * n.near));
    pan.pan.value = n.pan; dry.gain.value = 0.3 + 0.7 * n.near; wet.gain.value = 0.85 - 0.5 * n.near;
    src.connect(g).connect(air).connect(pan); pan.connect(dry).connect(out); pan.connect(wet).connect(hall); src.start(n.t);
  }
  const b = await c.startRendering(), L = b.getChannelData(0), R = b.getChannelData(1); let p = 1e-6; for (const x of [L, R]) for (const v of x) if (Math.abs(v) > p) p = Math.abs(v);
  const k = Math.min(10 ** ((lufs - loudness(L, R)) / 20), LOUD.peak / p), fade = Math.floor(SR * 0.4);
  for (const x of [L, R]) for (let i = 0; i < x.length; i++) x[i] *= k * Math.min(1, (x.length - i) / fade);
  return b;
}
export async function loadClip(url: string): Promise<AudioBuffer> {
  const b = await new OfflineAudioContext(1, 1, SR).decodeAudioData(await (await fetch(url)).arrayBuffer()), x = onset(b.getChannelData(0));
  const o = new AudioBuffer({ length: x.length, numberOfChannels: 1, sampleRate: SR }); o.copyToChannel(x as Float32Array<ArrayBuffer>, 0); return o;
}
/** from its first sound on: MP3 puts a little silence in front, and every browser a different amount */
export function onset(x: Float32Array): Float32Array {
  let p = 0; for (const v of x) p = Math.max(p, Math.abs(v));
  let i = 0; while (i < x.length && Math.abs(x[i]) < p * 0.01) i++;
  return x.slice(Math.max(0, i - 32));
}
