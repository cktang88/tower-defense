// The instruments of the war calls (docs/design/war-calls.md): horns, hides, throats, metal and stone as plain sums.
// No WebAudio in here: the same code runs in the game's worker, in the tests and in tools/warcalls/render.mts.
import { SR } from './plan';
export { SR };
export type Buf = Float32Array;
/** recordings by name, mono at SR; one that is missing is simply left out, the coded part still sounds */
export type Bank = Record<string, Buf | undefined>;
export type Rnd = () => number;
type Curve = number | ((u: number) => number);

const TAU = Math.PI * 2;
export const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
export const semis = (s: number) => Math.pow(2, s / 12);
const at = (c: Curve, u: number) => (typeof c === 'number' ? c : c(u));
export const len = (sec: number) => Math.max(1, Math.floor(sec * SR));

/** two-pole filter in place; the frequency may move over the length of the sound */
export function filt(b: Buf, type: 'lp' | 'hp' | 'bp' | 'shelf', f: Curve, q = 0.7): Buf {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0, b0 = 0, b1 = 0, b2 = 0, a1 = 0, a2 = 0;
  const moving = typeof f !== 'number';
  for (let i = 0; i < b.length; i++) {
    if (i === 0 || (moving && (i & 31) === 0)) {
      const w = (TAU * Math.min(SR * 0.47, Math.max(12, at(f, i / b.length)))) / SR, c = Math.cos(w), s = Math.sin(w), al = s / (2 * q);
      let a0 = 1 + al; a1 = -2 * c; a2 = 1 - al;
      if (type === 'lp') { b1 = 1 - c; b0 = b2 = b1 / 2; } else if (type === 'hp') { b1 = -1 - c; b0 = b2 = -b1 / 2; } else if (type === 'bp') { b0 = al; b1 = 0; b2 = -al; } else {
        const A = 1.2589, r = 2 * Math.sqrt(A) * al; // +4 dB above f, for the loudness measure
        b0 = A * (A + 1 + (A - 1) * c + r); b1 = -2 * A * (A - 1 + (A + 1) * c); b2 = A * (A + 1 + (A - 1) * c - r);
        a0 = A + 1 - (A - 1) * c + r; a1 = 2 * (A - 1 - (A + 1) * c); a2 = A + 1 - (A - 1) * c - r;
      }
      b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0;
    }
    const x = b[i], y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y; b[i] = y;
  }
  return b;
}
export function mix(...parts: [Buf, number][]): Buf {
  const o = new Float32Array(Math.max(...parts.map((p) => p[0].length)));
  for (const [b, g] of parts) for (let i = 0; i < b.length; i++) o[i] += b[i] * g;
  return o;
}
export const drive = (b: Buf, k: number): Buf => { const n = Math.tanh(k); for (let i = 0; i < b.length; i++) b[i] = Math.tanh(b[i] * k) / n; return b; };
/** loudness over time: [second, gain] points joined by lines; silent after the last */
export function shape(b: Buf, pts: [number, number][]): Buf {
  let k = 0;
  for (let i = 0; i < b.length; i++) {
    const t = i / SR;
    while (k < pts.length && pts[k][0] <= t) k++;
    const a = pts[k - 1], c = pts[k];
    b[i] *= !a ? (c ? c[1] * (c[0] > 0 ? t / c[0] : 1) : 0) : !c ? a[1] * Math.max(0, 1 - (t - a[0]) * 200) : a[1] + ((c[1] - a[1]) * (t - a[0])) / (c[0] - a[0]);
  }
  return b;
}
export const noise = (r: Rnd, sec: number): Buf => { const b = new Float32Array(len(sec)); for (let i = 0; i < b.length; i++) b[i] = r() * 2 - 1; return b; };
const peakTo = (b: Buf, v: number): Buf => { let p = 1e-9; for (const x of b) if (Math.abs(x) > p) p = Math.abs(x); for (let i = 0; i < b.length; i++) b[i] *= v / p; return b; };

/** a recording at another speed (and so another pitch), which may glide; null when it was not loaded */
export function take(bank: Bank, name: string, rate: Curve = 1, sec = 99): Buf | null {
  const s = bank[name];
  if (!s || s.length < 8) return null;
  const est = typeof rate === 'number' ? s.length / rate : s.length / Math.min(rate(0), rate(0.5), rate(1));
  const n = Math.min(len(sec), Math.floor(est)), o = new Float32Array(n);
  let p = 0, end = n;
  for (let i = 0; i < n; i++) {
    const j = Math.floor(p), f = p - j;
    if (j + 2 >= s.length) { end = i; break; }
    const a = s[j ? j - 1 : 0], b = s[j], c = s[j + 1], d = s[j + 2];
    o[i] = b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
    p += at(rate, i / n);
  }
  const fade = Math.min(end, len(0.03));
  for (let i = 0; i < fade; i++) o[end - 1 - i] *= i / fade;
  return o.subarray(0, Math.max(1, end));
}

// ------------------------------------------------------------------ lips and brass
/** what a horn is made of: the recorded brass under it and its own pitch, the resonances of its bell */
export interface Bore { body?: string; bodyMidi?: number; bell: [hz: number, q: number, gain: number][]; dark: number }
export const BORE = {
  /** thin, split, blown too hard by something small */
  shard: { body: 'bone', bodyMidi: 50, bell: [[1250, 4, 1.4], [2700, 5, 1]], dark: 6500 },
  /** a bronze boar's head on a long pole: nasal and rough */
  carnyx: { body: 'bone', bodyMidi: 50, bell: [[780, 3, 1], [1650, 5, 1.1], [3000, 6, 0.6]], dark: 5200 },
  ox: { body: 'horn', bodyMidi: 50, bell: [[330, 2, 0.9], [900, 3, 0.4]], dark: 2200 },
  /** forged, long, played by the ground as much as by lips */
  iron: { body: 'tuba', bodyMidi: 39, bell: [[240, 2, 0.8], [620, 4, 0.7], [1450, 6, 0.45]], dark: 2800 },
  great: { body: 'low', bodyMidi: 33, bell: [[190, 1.6, 0.8], [520, 3, 0.8], [1100, 4, 0.5]], dark: 3600 },
} satisfies Record<string, Bore>;
export interface HornNote { midi: number; dur: number; /** 0.6 soft to 1.35 blaring */ power?: number; /** 0..1, the fast flutter that makes a sound threatening */ rough?: number; bend?: (u: number) => number; attack?: number; release?: number }
/**
 * Loud brass steepens its own wave, which is what "blaring" is: here the wave is bent by its own last value, more the
 * harder it is blown. A recorded brass note at the same pitch lies under it.
 */
export function horn(r: Rnd, bank: Bank, bore: Bore, o: HornNote): Buf {
  const { midi, dur, power = 1, rough = 0.25, attack = 0.09, release = 0.22 } = o, n = len(dur + release), b = new Float32Array(n);
  const flutter = 31 + r() * 14, bend = o.bend ?? (() => 0), press = new Float32Array(n);
  let p = r(), y = 0, yy = 0, drift = 0, rp = r();
  for (let i = 0; i < n; i++) {
    const t = i / SR, u = Math.min(1, t / dur), e = t < attack ? Math.sin((t / attack) * Math.PI * 0.5) : t < dur ? 1 : Math.pow(Math.max(0, 1 - (t - dur) / release), 1.6);
    drift += (r() * 2 - 1 - drift) * 0.0004;
    const f = mtof(midi + bend(u) - 1.6 * Math.max(0, 1 - t / 0.08) + drift * 14 + (t > dur ? (-1.4 * (t - dur)) / release : 0));
    const swell = 0.82 + 0.18 * Math.sin(u * Math.PI);
    p += f / SR; rp += (flutter * (1 + drift * 8)) / SR;
    const s = Math.sin(TAU * p + e * swell * power * 1.25 * (y + yy) * 0.5); yy = y; y = s;
    press[i] = e * swell * (1 - rough * 0.75 * (0.5 + 0.5 * Math.sin(TAU * rp + Math.sin(TAU * rp * 0.5))));
    b[i] = s * press[i] + (r() * 2 - 1) * 0.02 * e;
  }
  const real = bore.body ? take(bank, bore.body, (u) => semis(midi + bend(Math.min(1, (u * n) / len(dur))) - bore.bodyMidi!), dur + release) : null;
  if (real) { peakTo(real, 1); for (let i = 0; i < n; i++) b[i] = b[i] * 0.45 + (i < real.length ? real[i] * 0.75 * press[i] : 0); }
  drive(b, 0.8 + power);
  const out = mix([b, 0.5], ...bore.bell.map(([hz, q, g]): [Buf, number] => [filt(b.slice(), 'bp', hz, q), g]));
  return filt(filt(out, 'lp', bore.dark * (0.5 + 0.5 * power), 0.7), 'hp', 40);
}

// ------------------------------------------------------------------ throats (invented syllables, no language)
const VOWEL: Record<string, [number, number, number]> = { a: [720, 1150, 2600], o: [430, 780, 2500], u: [310, 640, 2350], e: [500, 1650, 2550], i: [290, 2150, 2950] };
export interface Throat { /** 0..1 */ growl?: number; breath?: number; /** 0.7 huge, 1.35 small */ size?: number; bend?: (u: number) => number; attack?: number }
/** one throat, one syllable such as "hru", "ga" or "oum": first sound, a glide over the vowels, last sound */
export function voice(r: Rnd, syl: string, dur: number, midi: number, o: Throat = {}): Buf {
  const { growl = 0, breath = 0.08, size = 1, bend = () => 0 } = o;
  const m = /^([^aeiou]*)([aeiou]+)([^aeiou]*)$/.exec(syl)!, vow = [...m[2]].map((v) => VOWEL[v]), on = m[1], off = m[3];
  const n = len(dur + 0.12), src = new Float32Array(n), stop = /[kgt]/.test(on) ? 0.035 : 0, attack = o.attack ?? (on ? 0.03 : 0.06), roll = on.includes('r');
  const oq = 0.62 - growl * 0.12, sub = 26 + r() * 10;
  let p = r(), g0 = 0, drift = 0, odd = 1, last = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR - stop, u = Math.min(1, Math.max(0, t / dur));
    drift += (r() * 2 - 1 - drift) * 0.0006;
    p += mtof(midi + bend(u) + drift * 16 + 0.5 * Math.min(1, t / 0.1) - 0.8 * u) / SR;
    const ph = p % 1; if (ph < last) odd = -odd; last = ph;
    const x = ph / oq, g = ph < oq ? 6.75 * x * x * (1 - x) : 0; // the glottis opens slowly and shuts fast
    const e = t < 0 ? 0 : t < attack ? t / attack : t < dur ? 1 - 0.25 * u : Math.pow(Math.max(0, 1 - (t - dur) / 0.12), 2);
    const flap = roll && t < 0.13 ? 0.45 + 0.55 * Math.sin(TAU * 27 * t) : 1, h = on.includes('h') ? Math.max(0, 1 - t / 0.09) : 0;
    const rasp = 1 - growl * (0.3 * (odd > 0 ? 1 : 0) + 0.45 * (0.5 + 0.5 * Math.sin(TAU * sub * t + drift * 40)));
    src[i] = e * flap * rasp * (1 - h * 0.8) * (g - g0) * 7 + (r() * 2 - 1) * (e * (breath + growl * 0.12) + (t > 0 ? h * 0.35 : 0)) + (stop && i < len(stop) + 90 && i > len(stop) - 60 ? (r() * 2 - 1) * 0.5 : 0);
    g0 = g;
  }
  const f = (k: number) => (u: number) => { const q = Math.min(vow.length - 1.001, u * (vow.length - 1) * 1.15), j = Math.max(0, Math.floor(q)), a = vow[j], c = vow[Math.min(vow.length - 1, j + 1)]; return (a[k] + (c[k] - a[k]) * (q - j)) * size * (off === 'm' && u > 0.7 ? 0.7 : 1); };
  drive(src, 1 + growl * 1.5);
  const out = mix([filt(src.slice(), 'bp', f(0), 4.5), 1], [filt(src.slice(), 'bp', f(1), 7), 0.7], [filt(src.slice(), 'bp', f(2), 8), 0.32], [filt(src.slice(), 'lp', 320 * size, 0.7), 0.25]);
  if (off === 'm') shapeFrom(out, 0.65, 0.35);
  return out;
}
/** from a share of the sound on, quieter: lips closing */
const shapeFrom = (b: Buf, u0: number, g: number) => { for (let i = Math.floor(b.length * u0), n = i; i < b.length; i++) b[i] *= 1 + (g - 1) * Math.min(1, (i - n) / 800); };

/** one low throat singing two notes: a drone, and one of its own overtones picked out and moved */
export function throat(r: Rnd, dur: number, midi: number, tune: number[], rough = 0.4): Buf {
  const n = len(dur), src = new Float32Array(n), f0 = mtof(midi);
  let p = r(), g0 = 0, odd = 1, last = 0, drift = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR; drift += (r() * 2 - 1 - drift) * 0.0004;
    p += (f0 * (1 + drift * 0.3 + 0.004 * Math.sin(TAU * 4.6 * t))) / SR;
    const ph = p % 1; if (ph < last) odd = -odd; last = ph;
    const x = ph / 0.45, g = ph < 0.45 ? 6.75 * x * x * (1 - x) : 0;
    src[i] = (g - g0) * 8 * (odd > 0 ? 1 : 1 - rough) + (r() * 2 - 1) * 0.02; g0 = g;
  }
  const h = (u: number) => { const q = u * tune.length, j = Math.min(tune.length - 1, Math.floor(q)), a = tune[Math.max(0, j - 1)], k = Math.min(1, (q - j) * 6); return f0 * (a + (tune[j] - a) * k); };
  const over = filt(filt(src.slice(), 'bp', h, 26), 'bp', h, 12);
  const out = mix([filt(src.slice(), 'bp', 210, 2), 0.9], [filt(src.slice(), 'bp', 520, 4), 0.5], [over, 3.2]);
  return shape(out, [[0, 0], [0.35, 1], [Math.max(0.4, dur - 0.5), 0.9], [dur, 0]]);
}

// ------------------------------------------------------------------ hides, bronze, iron, stone, air
export interface Hide { f: number; dec: number; /** the slap of the stick */ hit?: number; smp?: string; rate?: number; real?: number }
/** a struck skin: its first two tones falling as it settles, the slap, and a recorded drum over it */
export function hide(r: Rnd, bank: Bank, { f, dec, hit = 0.4, smp, rate = 1, real = 0.9 }: Hide): Buf {
  const n = len(dec * 4.2), b = new Float32Array(n), j = 1 + (r() - 0.5) * 0.04;
  let p = 0, q = 0.2, lp = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR, k = f * j * (1 + 1.1 * Math.exp(-t / 0.02) + 0.12 * Math.exp(-t / 0.15));
    p += k / SR; q += (k * 1.59) / SR; lp += (r() * 2 - 1 - lp) * 0.16;
    b[i] = Math.sin(TAU * p) * Math.exp(-t / dec) + Math.sin(TAU * q) * 0.35 * Math.exp(-t / (dec * 0.4)) + lp * hit * 2.2 * Math.exp(-t / 0.022);
    b[i] *= Math.min(1, i / 24);
  }
  drive(b, 1.5);
  const s = smp ? take(bank, smp, rate * j) : null;
  return s ? mix([b, 0.7], [s, real]) : b;
}
const RATIO = [1, 1.47, 2.09, 2.56, 3.39, 4.13, 5.41, 6.7];
/** struck metal: partials that belong to no chord, the high ones gone first */
export function metal(r: Rnd, f: number, dec: number, parts = 7): Buf {
  const n = len(Math.min(5, dec * 5)), b = new Float32Array(n);
  for (let k = 0; k < parts; k++) {
    const w = (TAU * f * RATIO[k] * (1 + (r() - 0.5) * 0.05)) / SR, d = Math.exp(-1 / (SR * (dec / (1 + k * 0.55)))), c = 2 * Math.cos(w) * d, dd = d * d;
    if (w > 2.9) break;
    let y1 = 0, y2 = 0, x = (Math.sin(w) * (0.5 + r() * 0.5)) / (1 + k * 0.35);
    for (let i = 0; i < n; i++) { const y = c * y1 - dd * y2 + x; x = 0; y2 = y1; y1 = y; b[i] += y; }
  }
  for (let i = 0; i < 40 && i < n; i++) b[i] *= i / 40;
  return peakTo(b, 1);
}
/** the ground itself: noise below hearing's floor, heaving */
export function rumble(r: Rnd, dur: number, hz: Curve, heave = 0.5): Buf {
  const b = noise(r, dur), sway = 1.7 + r();
  filt(filt(b, 'lp', hz, 1.4), 'lp', hz, 0.9); peakTo(b, 1);
  let s = 0; for (let i = 0; i < b.length; i++) { s += (r() * 2 - 1 - s) * 0.0002; b[i] *= 1 - heave * (0.5 + 0.5 * Math.sin(TAU * sway * (i / SR) + s * 60)); }
  return drive(b, 1.6);
}
export const wind = (r: Rnd, dur: number, hz: Curve, q = 4): Buf => peakTo(filt(filt(noise(r, dur), 'bp', hz, q), 'bp', hz, 1.2), 1);
/** beating leather: puffs of air, the down stroke louder */
export function wings(r: Rnd, dur: number, rate: Curve, hz = 420): Buf {
  const b = filt(noise(r, dur), 'bp', hz * (0.8 + r() * 0.5), 1.1);
  let p = r(); for (let i = 0; i < b.length; i++) { p += at(rate, i / b.length) / SR; const k = p % 1; b[i] *= k < 0.4 ? Math.sin((k / 0.4) * Math.PI) ** 2 : 0.25 * Math.sin(((k - 0.4) / 0.6) * Math.PI) ** 2; }
  return peakTo(b, 1);
}
/** a scream through a small throat: high, bent by itself until it tears, fluttering 60 to 110 times a second */
export function screech(r: Rnd, dur: number, hz: Curve, tear = 1.5): Buf {
  const n = len(dur), b = new Float32Array(n), fl = 60 + r() * 50; let p = 0, y = 0, d = 0;
  for (let i = 0; i < n; i++) {
    const u = i / n; d += (r() * 2 - 1 - d) * 0.01;
    p += (at(hz, u) * (1 + d * 0.25)) / SR; y = Math.sin(TAU * p + tear * y);
    b[i] = y * (0.55 + 0.45 * Math.sin((TAU * fl * i) / SR)) * Math.min(1, u * 14) * Math.pow(1 - u, 0.7) + (r() * 2 - 1) * 0.12 * (1 - u);
  }
  return filt(b, 'bp', (u) => at(hz, u) * 1.4, 0.8);
}
/** a hollow bone: more breath than tone, and it splits upwards when blown too hard */
export function flute(r: Rnd, dur: number, midi: number, bend: (u: number) => number = () => 0, breath = 0.5): Buf {
  const n = len(dur), b = new Float32Array(n), hz = (u: number) => mtof(midi + bend(u)); let p = 0, d = 0;
  for (let i = 0; i < n; i++) { const u = i / n; d += (r() * 2 - 1 - d) * 0.001; p += (hz(u) * (1 + d * 0.12)) / SR; b[i] = (Math.sin(TAU * p) + 0.22 * Math.sin(TAU * 2 * p) + 0.12 * Math.sin(TAU * 3.01 * p)) * (0.8 + d * 3); }
  const air = peakTo(filt(noise(r, dur), 'bp', hz, 9), 1);
  return shape(mix([b, 0.7], [air, breath]), [[0, 0], [0.07, 1], [dur * 0.7, 0.8], [dur, 0]]);
}
/** clay skulls blown by the hundred: wind that has learnt to scream */
export function skull(r: Rnd, dur: number, hz: Curve): Buf {
  const b = noise(r, dur), fl = 70 + r() * 35;
  const out = mix([filt(b.slice(), 'bp', hz, 9), 2.4], [filt(b.slice(), 'bp', (u) => at(hz, u) * 2.6, 7), 1]);
  for (let i = 0; i < out.length; i++) { const u = i / out.length; out[i] *= (0.6 + 0.4 * Math.sin((TAU * fl * i) / SR)) * Math.sin(Math.PI * Math.pow(u, 0.6)); }
  return peakTo(drive(peakTo(out, 1), 2), 1);
}

// ------------------------------------------------------------------ the field it all happens in
export interface Place { /** -1 left .. 1 right */ pan?: number; /** 0 at the gate .. 1 beyond the hills: duller, fainter, more echo */ far?: number; wet?: number }
/** a stereo recording of a valley: everything is laid on it, the cliffs answer, and it leaves at a set loudness */
export class Field {
  readonly L: Buf; readonly R: Buf; private send: Buf;
  constructor(sec: number) { const n = len(sec); this.L = new Float32Array(n); this.R = new Float32Array(n); this.send = new Float32Array(n); }
  add(b: Buf | null, t: number, gain: number, { pan = 0, far = 0.15, wet }: Place = {}) {
    if (!b) return;
    const k = Math.floor((t + far * 0.02) * SR), a = ((Math.max(-1, Math.min(1, pan)) + 1) * Math.PI) / 4, dry = gain * (1 - far * 0.72), l = Math.cos(a) * dry * 1.3, r = Math.sin(a) * dry * 1.3, s = gain * (wet ?? 0.16 + far * 0.5);
    const c = 1 - Math.exp((-TAU * (800 + 13000 * (1 - far) ** 2)) / SR); let y = 0;
    for (let i = Math.max(0, -k); i < b.length && i + k < this.L.length; i++) { y += (b[i] - y) * c; this.L[i + k] += y * l; this.R[i + k] += y * r; this.send[i + k] += y * s; }
  }
  /** another field on top of this one */
  lay(o: Field, g: number) { for (const [a, b] of [[this.L, o.L], [this.R, o.R], [this.send, o.send]]) for (let i = 0; i < a.length && i < b.length; i++) a[i] += b[i] * g; }
  /** the valley's answer, then `lufs` loud and never above `peak` */
  finish(lufs: number, peak = 0.84): { L: Buf; R: Buf; gain: number } {
    const { L, R, send } = this, n = L.length;
    filt(send, 'hp', 70); filt(send, 'lp', 4200);
    // two cliffs, one after the other, and a far one
    for (const [d, gl, gr] of [[0.29, 0.34, 0.1], [0.47, 0.08, 0.28], [0.86, 0.12, 0.13]]) { const k = len(d); for (let i = k; i < n; i++) { L[i] += send[i - k] * gl; R[i] += send[i - k] * gr; } }
    const D = [1493, 1741, 2011, 2389, 2707, 3049, 3511, 3907], lines = D.map((d) => new Float32Array(d)), pos = D.map(() => 0), lp = D.map(() => 0), fb = D.map((d) => Math.pow(10, (-3 * d) / SR / 2.3));
    for (let i = 0; i < n; i++) {
      let sum = 0, l = 0, r = 0;
      for (let k = 0; k < 8; k++) { const y = lines[k][pos[k]]; lp[k] += (y - lp[k]) * 0.42; sum += lp[k]; if (k & 1) r += lp[k]; else l += lp[k]; }
      for (let k = 0; k < 8; k++) { lines[k][pos[k]] = send[i] * 0.5 + (lp[k] - sum * 0.25) * fb[k]; if (++pos[k] >= D[k]) pos[k] = 0; }
      L[i] += l * 0.36; R[i] += r * 0.36;
    }
    filt(L, 'hp', 44); filt(R, 'hp', 44);
    for (const x of [L, R]) overtones(x);
    opening(L, R);
    const g = Math.pow(10, (lufs - loudness(L, R)) / 20);
    for (let i = 0; i < n; i++) { L[i] *= g; R[i] *= g; }
    limit(L, R, peak);
    const fade = len(0.35); for (let i = 0; i < fade; i++) { const q = (i / fade) ** 2; L[n - 1 - i] *= q; R[n - 1 - i] *= q; }
    return { L, R, gain: g };
  }
}
/** small loudspeakers have nothing below 200 Hz: bass blows get overtones there, from which the ear hears the low note anyway */
function overtones(x: Buf) {
  const low = filt(x.slice(), 'lp', 190), h = new Float32Array(x.length); let env = 0;
  for (let i = 0; i < x.length; i++) { const a = Math.abs(low[i]); env = a > env ? env + (a - env) * 0.02 : env * 0.9997; const q = low[i] / (env + 1e-4); h[i] = env * (Math.tanh(q * 2.6 + 0.5) - 0.46); }
  filt(filt(h, 'hp', 210), 'lp', 950); for (let i = 0; i < x.length; i++) x[i] += h[i] * 2;
}
/** a call that creeps in is still heard at once: its first moments are lifted to 19 dB under its loudest, by 16 dB at most */
function opening(L: Buf, R: Buf) {
  const N = len(0.3), rms = (k: number) => { let s = 0; for (let i = k; i < k + N; i++) s += L[i] * L[i] + R[i] * R[i]; return Math.sqrt(s / N); };
  let top = 0; for (let k = 0; k + N <= L.length; k += N) top = Math.max(top, rms(k));
  const up = Math.min(6.3, Math.max(1, (top * 0.112) / (rms(0) + 1e-6))), a = len(0.3), b = len(1);
  if (up > 1) for (let i = 0; i < b; i++) { const u = i < a ? 1 : 1 - (i - a) / (b - a), q = Math.pow(up, u * u * (3 - 2 * u)); L[i] *= q; R[i] *= q; }
}
/** holds the peaks down without a click: the gain moves in straight lines between blocks of 2 ms */
function limit(L: Buf, R: Buf, top: number) {
  const N = 64, m = Math.ceil(L.length / N), g = new Float32Array(m + 1).fill(1);
  for (let b = 0; b < m; b++) { let p = 1e-9; for (let i = b * N; i < Math.min(L.length, b * N + N); i++) p = Math.max(p, Math.abs(L[i]), Math.abs(R[i])); const q = Math.min(1, top / p); g[b] = Math.min(g[b], q); g[b + 1] = Math.min(g[b + 1], q); }
  for (let b = 1; b <= m; b++) g[b] = Math.min(g[b], g[b - 1] * 1.012 + 0.0004);
  for (let b = m - 1; b >= 0; b--) g[b] = Math.min(g[b], g[b + 1] * 1.35);
  for (let i = 0; i < L.length; i++) { const b = Math.floor(i / N), u = (i % N) / N, q = g[b] + (g[b + 1] - g[b]) * u; L[i] *= q; R[i] *= q; }
}
/** loudness as broadcasters measure it (ITU-R BS.1770: weighted for the ear, quiet stretches left out) */
export function loudness(L: Buf, R: Buf): number {
  const w = [L, R].map((x) => filt(filt(x.slice(), 'shelf', 1680, 0.707), 'hp', 38, 0.5)), N = len(0.1), e: number[] = [];
  for (let k = 0; k + 4 * N <= L.length; k += N) { let s = 0; for (const x of w) for (let i = k; i < k + 4 * N; i++) s += x[i] * x[i]; e.push(s / (4 * N)); }
  const lk = (s: number) => -0.691 + 10 * Math.log10(s + 1e-12), mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  const a = e.filter((s) => lk(s) > -70), gate = lk(mean(a)) - 10;
  return lk(mean(a.filter((s) => lk(s) > gate)));
}
