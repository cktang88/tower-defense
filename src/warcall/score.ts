// What each host plays when it comes: three calls each, and a short sign by which it answers another host or an early wave.
// Time runs in beats of 0.75 s, four to a bar, because the wave's music (80 beats a minute, in D) takes over on the bar.
import { mulberry32 } from '../sim/rng';
import type { EnemyKind } from '../sim/enemies';
import { NEEDS, type Call } from './plan';
export { NEEDS };
import { BORE, Field, SR, filt, flute, hide, horn, metal, noise, rumble, screech, semis, shape, skull, take, throat, voice, wind, wings, type Bank, type Bore, type Buf, type HornNote, type Place, type Rnd, type Throat } from './synth';

export const BEAT = 0.75, BAR = 4 * BEAT;
/** the first heavy blow always falls here */
export const HIT = BAR;
const TAIL = 0.9;
/** how loud a call leaves: quieter than the arrival of a boss, louder than the battle's drums (LUFS, before the game's own bus) */
export const LOUD = { small: -21, large: -17.5, answer: -21, peak: 0.84 };

/** one host's band, standing on one side of the field */
class Band {
  constructor(readonly f: Field, readonly r: Rnd, readonly bank: Bank, readonly side: number, /** 0..1 */ readonly size: number) {}
  at(pan = 0, far = 0.15, wet?: number): Place { return { pan: this.side + pan, far, wet }; }
  in(a: number, b: number) { return a + (b - a) * this.r(); }
  put(b: Buf | null, t: number, g: number, p: Place = this.at()) { this.f.add(b, t, g, p); }
  smp(name: string, t: number, g: number, semi = 0, p = this.at()) { this.put(take(this.bank, name, semis(semi)), t, g, p); }
  horn(bore: Bore, t: number, g: number, n: HornNote, p = this.at()) { this.put(horn(this.r, this.bank, bore, n), t, g, p); }
  /** many throats on one syllable, nearly together: exact enough to be one will, loose enough to be many bodies */
  crowd(n: number, syl: string, t: number, dur: number, midi: number, g: number, o: Throat & { loose?: number; far?: number; spread?: number } = {}) {
    const { loose = 0.02, far = 0.25, spread = 0.7 } = o;
    for (let i = 0; i < n; i++) this.put(voice(this.r, syl, dur * this.in(0.9, 1.12), midi + this.in(-0.45, 0.45) + (i % 5 === 4 ? -12 : 0), { ...o, size: (o.size ?? 1) * this.in(0.93, 1.07) }), t + this.r() * loose * 2, g / Math.sqrt(n), this.at(this.in(-spread, spread), Math.min(1, far + this.r() * 0.15)));
  }
  /** a hide drum as tall as a man, struck by several at once */
  big(t: number, g: number, p = this.at()) { this.put(hide(this.r, this.bank, { f: 41, dec: 0.62, hit: 0.5, smp: 'great', rate: 1, real: 1.1 }), t, g, p); this.put(hide(this.r, this.bank, { f: 62, dec: 0.3, hit: 0.7, smp: 'drum', rate: 0.9 }), t + 0.008, g * 0.7, p); }
  skin(t: number, g: number, p = this.at()) { this.put(hide(this.r, this.bank, { f: 76, dec: 0.26, hit: 0.8, smp: 'hide', rate: 0.86 }), t, g, p); }
  /** a wall of shields struck with spear shafts: one blow of many hands */
  shields(t: number, g: number) {
    const slam = hide(this.r, this.bank, { f: 88, dec: 0.17, hit: 1.1, smp: 'slap', rate: 0.8 });
    for (let i = 0; i < 7; i++) this.put(slam, t + this.r() * 0.022, g * 0.42, this.at(-0.75 + i * 0.25, 0.12 + this.r() * 0.15));
    for (let i = 0; i < 4; i++) this.put(metal(this.r, this.in(190, 340), 0.16, 8), t + this.r() * 0.02, g * 0.16, this.at(this.in(-0.7, 0.7), 0.2));
    this.smp('brake', t, g * 0.3, -9); this.smp('clash', t, g * 0.16, -7); this.smp('drum', t, g * 0.6, 3);
  }
  bones(t0: number, t1: number, per: number, g: number) { for (let t = t0; t < t1; t += -Math.log(1 - this.r() * 0.98) / per) this.smp(`bone${1 + Math.floor(this.r() * 3)}`, t, g * this.in(0.4, 1), this.in(-7, 1), this.at(this.in(-0.8, 0.8), this.in(0.1, 0.5))); }
  /** pots, bones and stolen lids, far too fast */
  pots(t0: number, t1: number, step0: number, step1: number, g0: number, g1: number, skip = 0.2) {
    let n = 0; for (let t = t0; t < t1; n++) {
      const u = (t - t0) / (t1 - t0), a = n % 3 === 0 ? 1 : 0.55, g = (g0 + (g1 - g0) * u) * a;
      if (this.r() > skip || a === 1) { const k = this.r(), p = this.at(this.in(-0.6, 0.6), this.in(0.1, 0.35)); if (k < 0.45) this.smp('pot', t, g, this.in(-2, 7), p); else if (k < 0.75) this.smp('log', t, g * 0.8, this.in(2, 12), p); else if (k < 0.9) this.smp(`bone${1 + Math.floor(this.r() * 3)}`, t, g, 0, p); else this.smp('brake', t, g * 0.35, this.in(3, 9), p); if (a === 1) this.put(hide(this.r, this.bank, { f: this.in(150, 200), dec: 0.07, hit: 0.7 }), t, g * 0.5, p); }
      t += (step0 + (step1 - step0) * u) * this.in(0.94, 1.06);
    }
  }
  laugh(t: number, g: number, far = 0.2, semi = 0) { this.smp(`gob${1 + Math.floor(this.r() * 6)}`, t, g * 1.7, semi + this.in(-3, 2), this.at(this.in(-0.7, 0.7), far)); }
  chains(t0: number, t1: number, per: number, g: number) {
    for (let t = t0; t < t1; t += -Math.log(1 - this.r() * 0.98) / per) { const p = this.at(this.in(-0.35, 0.35), this.in(0.1, 0.3)), n = 2 + Math.floor(this.r() * 5); for (let i = 0; i < n; i++) { const link = take(this.bank, this.r() < 0.6 ? 'brake' : 'anvil', semis(this.in(5, 17)), this.in(0.05, 0.16)) ?? metal(this.r, this.in(900, 2600), this.in(0.02, 0.05), 6); this.put(link, t + i * this.in(0.02, 0.06), g * this.in(0.3, 1), p); if (this.r() < 0.4) this.put(filt(noise(this.r, 0.05), 'bp', this.in(1200, 3500), 2), t + i * 0.05, g * 0.5, p); } }
  }
  stones(t0: number, t1: number, per: (u: number) => number, g: number) {
    for (let t = t0; t < t1; ) { const u = (t - t0) / (t1 - t0), f = this.in(500, 2400), b = filt(noise(this.r, this.in(0.02, 0.07)), 'bp', f, 5); shape(b, [[0, 0], [0.002, 1], [b.length / SR, 0]]); const p = this.at(this.in(-0.8, 0.8), this.in(0.1, 0.5)); for (let j = 0, d = 0; j < 1 + this.r() * 4; j++, d += this.in(0.05, 0.13) / (j + 1)) this.put(b, t + d, (g * this.in(0.5, 1.4)) / (j + 1), p); t += -Math.log(1 - this.r() * 0.98) / Math.max(0.3, per(u)); }
  }
  shriek(t: number, g: number, semi: number, far: number, pan: number, dur = 0.9) {
    const hz = 900 * semis(semi), dn = this.in(4, 11);
    this.smp(`bat${1 + Math.floor(this.r() * 3)}`, t, g * 0.9, semi * 0.5 - 7, this.at(pan, far)); this.put(screech(this.r, dur, (u) => hz * semis(3 * Math.sin(u * 9) - dn * u), 1.7), t, g * 0.45, this.at(pan, far));
  }
  /** something flies over: out of one ear, into the other */
  pass(t: number, dur: number, from: number, to: number, g: number, rate = 8) {
    const n = 8, w = wings(this.r, dur, (u) => rate * (1.08 - 0.16 * u), 330), k = Math.floor(w.length / n);
    for (let i = 0; i < n; i++) { const a = Math.max(0, i * k - 400), piece = w.slice(a, Math.min(w.length, (i + 1) * k + 400)), u = (i + 0.5) / n; for (let j = 0; j < 800 && j < piece.length; j++) { if (i) piece[j] *= j / 800; if (i < n - 1) piece[piece.length - 1 - j] *= j / 800; } this.put(piece, t + a / SR, g * (0.25 + 0.75 * Math.sin(Math.PI * u)), this.at(from + (to - from) * u, 0.5 - 0.42 * Math.sin(Math.PI * u))); }
  }
  /** a choir that breathes more than it sings, sinking */
  shades(t: number, dur: number, notes: number[], fall: number, g: number, far = 0.4) {
    for (const m of notes) for (let i = 0; i < 3; i++) { const v = voice(this.r, i === 1 ? 'oua' : 'uo', dur, m + this.in(-0.2, 0.2), { breath: 0.35, attack: dur * 0.35, bend: (u) => -fall * u * u + 0.35 * Math.sin(u * dur * 31 + i * 2), size: 1.02 + i * 0.09 }); this.put(shape(v, [[0, 0], [dur * 0.4, 1], [dur * 0.85, 0.7], [dur, 0]]), t + this.r() * 0.15, g / Math.sqrt(notes.length * 3), this.at(this.in(-0.85, 0.85), far, 0.55)); }
  }
  heave(t: number, dur: number, g: number, hz0: number, hz1: number) { this.put(shape(rumble(this.r, dur, (u) => hz0 + (hz1 - hz0) * u, 0.55), [[0, 0], [dur * 0.6, 1], [dur * 0.8, 0.8], [dur, 0]]), t, g, this.at(0, 0.05, 0.1)); }
}

interface Host { /** about 2.4 s: how it answers */ sign(b: Band, t: number): void; calls: [Score, Score, Score] }
/** `end`: when the wave's music takes over */
type Score = (b: Band, end: number) => void;
const CARNYX = BORE.carnyx, crack = (up: number, back = 0) => (u: number) => (u < 0.3 ? 0 : u < 0.4 ? (up * (u - 0.3)) / 0.1 : up - back * (u - 0.4)) + 0.5 * Math.sin(u * 40);
const bars = (end: number) => Math.round(end / BAR);

const goblin: Host = {
  sign(b, t) { b.horn(BORE.shard, t, 0.34, { midi: 74, dur: 0.7, power: 1.2, rough: 0.5, bend: crack(6, 3), attack: 0.03 }); b.pots(t + 0.75, t + 2.1, 0.12, 0.075, 0.5, 0.9); for (let i = 0; i < 5; i++) b.laugh(t + b.in(0.5, 2.2), 0.5); b.crowd(6, 'ia', t + 0.75, 0.22, 67, 0.5, { size: 1.32, growl: 0.4 }); },
  calls: [
    (b, end) => { // the cracked horn, and everybody who heard it
      b.horn(BORE.shard, 0.05, 0.34, { midi: 74, dur: 0.8, power: 1.2, rough: 0.45, bend: crack(6, 4), attack: 0.03 }, b.at(0, 0.35));
      b.horn(BORE.shard, 1.45, 0.31, { midi: 74, dur: 0.9, power: 1.3, rough: 0.6, bend: crack(7, 9), attack: 0.03 }, b.at(0.1, 0.25));
      for (let t = 0.9; t < HIT; t += b.in(0.1, 0.34)) b.laugh(t, 0.14 + 0.13 * t, 0.7 - 0.17 * t);
      b.pots(1.6, HIT, 0.22, 0.11, 0.1, 0.45, 0.35);
      b.pots(HIT, end, 0.115, 0.072, 1, 0.5);
      for (let t = HIT, k = 0; t < end - 0.8; t += BEAT, k++) { b.crowd(8, k % 2 ? 'ha' : 'ie', t, 0.2, k % 2 ? 62 : 67, 0.85, { size: 1.32, growl: 0.45 }); if (k % 3 === 1) b.laugh(t + 0.4, 0.6); }
      for (let t = HIT + BEAT * 1.5; t < end - 1; t += BAR) b.horn(BORE.shard, t, 0.34, { midi: 73.6, dur: 0.75, power: 1.35, rough: 0.6, bend: crack(7, 6), attack: 0.03 }, b.at(-0.3, 0.12));
      b.laugh(end - 0.2, 0.45, 0.5);
    },
    (b, end) => { // one starts to beat a pot; it gets out of hand
      b.pots(0.05, HIT - 0.12, 0.42, 0.068, 0.3, 0.95, 0.05);
      for (let t = 1; t < HIT - 0.3; t += b.in(0.2, 0.5)) b.laugh(t, 0.3, 0.45);
      b.crowd(12, 'iaa', HIT, 0.85, 64, 1.1, { size: 1.3, growl: 0.6, loose: 0.05, bend: (u) => 5 * Math.sin(u * 3) });
      b.horn(BORE.shard, HIT + 0.05, 0.37, { midi: 74, dur: 1.1, power: 1.35, rough: 0.65, bend: (u) => 1.2 * Math.sign(Math.sin(u * 46)) - 2 * u }, b.at(-0.35)); b.horn(BORE.shard, HIT + 0.3, 0.31, { midi: 75.4, dur: 0.75, power: 1.3, rough: 0.6, bend: (u) => 1.4 * Math.sign(Math.sin(u * 39)) - 4 * u }, b.at(0.4));
      b.pots(HIT, end, 0.095, 0.07, 0.95, 0.35);
      for (let t = HIT + 2 * BEAT; t < end - 0.6; t += 2 * BEAT) { b.crowd(8, 'ie', t, 0.16, 69, 0.7, { size: 1.35, growl: 0.4 }); b.crowd(8, 'ia', t + BEAT / 2, 0.16, 66, 0.7, { size: 1.35, growl: 0.4 }); b.laugh(t + BEAT, 0.6); }
    },
    (b, end) => { // a rhyme they all know, in the voices of children who are not children
      const step = BEAT / 2, rhyme = ['ri', 'ka', 'ri', 'ka', 'ga', 'ri', 'kaa', ''];
      const say = (t: number, g: number, n: number, far: number) => rhyme.forEach((s, i) => { if (s) b.crowd(n, s, t + i * step, i === 6 ? 0.4 : 0.15, [62, 63, 62, 63, 69, 63, 62][i], g, { size: 1.34, growl: 0.35, far }); b.smp('pot', t + i * step, g * 0.6, i % 2 ? 5 : 0, b.at(0, far)); });
      say(0.05, 0.4, 3, 0.55); b.laugh(HIT - 0.3, 0.5, 0.3);
      for (let t = HIT; t < end - 1; t += BAR) { say(t, 1, 9, 0.18); b.pots(t, t + BAR, 0.1875, 0.1875, 0.5, 0.6, 0.4); b.smp('brake', t, 0.4, 2); }
      b.horn(BORE.shard, end - BAR + BEAT * 2.6, 0.37, { midi: 74, dur: 0.75, power: 1.3, rough: 0.6, bend: crack(6, 8), attack: 0.03 }); for (let i = 0; i < 6; i++) b.laugh(end - 1 + i * 0.18, 0.5 - i * 0.05, 0.2 + i * 0.1);
    },
  ],
};

const grunts = (b: Band, t: number, g: number, n = 5) => { for (let i = 0; i < n; i++) b.smp(`grunt${1 + Math.floor(b.r() * 4)}`, t + b.r() * 0.05, g / Math.sqrt(n) * 1.3, b.in(-9, -5), b.at(b.in(-0.6, 0.6), b.in(0.1, 0.35))); };
const BRUTE: Throat = { size: 0.84, growl: 0.75, breath: 0.12 };
const orc: Host = {
  sign(b, t) { b.big(t, 1); b.crowd(9, 'hru', t, 0.32, 38, 1, BRUTE); b.big(t + BEAT, 0.8); b.crowd(9, 'hru', t + BEAT, 0.32, 38, 1, BRUTE); b.big(t + 2 * BEAT, 1); b.crowd(12, 'gaa', t + 2 * BEAT, 0.6, 45, 1.2, BRUTE); grunts(b, t + 2 * BEAT, 0.6); },
  calls: [
    (b, end) => { // steps from behind the hills, an ox horn, then the whole column speaks with its feet
      for (let k = 0; k < 4; k++) b.big(0.05 + k * BEAT, 0.35 + k * 0.17, b.at(0, 0.75 - k * 0.17));
      b.horn(BORE.ox, 0.8, 0.6, { midi: 38, dur: 2, power: 0.95, rough: 0.35, attack: 0.5, bend: (u) => (u > 0.75 ? 7 : 0) }, b.at(0, 0.3));
      for (let t = HIT, k = 0; t < end - 0.4; t += BAR, k++) {
        const q = k === bars(end) - 2 ? 0.8 : 1;
        b.big(t, 1.15 * q); b.crowd(14, 'hrum', t, 0.42, 38, 1.1 * q, BRUTE); grunts(b, t, 0.5);
        b.big(t + BEAT, 0.7 * q); b.skin(t + BEAT * 1.5, 0.45);
        b.big(t + 2 * BEAT, 1 * q); b.crowd(14, k % 2 ? 'gor' : 'ga', t + 2 * BEAT, 0.34, 43, 1 * q, BRUTE); grunts(b, t + 2 * BEAT, 0.4);
        b.big(t + 3 * BEAT, 0.8 * q); b.crowd(14, 'ha', t + 3 * BEAT, 0.24, 45, 1.2 * q, { ...BRUTE, breath: 0.4 });
      }
    },
    (b, end) => { // one hoarse voice asks, a hundred answer
      const ask = (t: number, far: number) => { b.crowd(1, 'hoaa', t, 0.85, 50, 0.85, { ...BRUTE, growl: 0.9, size: 0.88, far, spread: 0.1, bend: (u) => 3 * Math.sin(u * 2.6) }); b.crowd(1, 'ra', t + 1.05, 0.45, 45, 0.8, { ...BRUTE, growl: 1, far, spread: 0.1 }); };
      const reply = (t: number, g: number) => { b.big(t, 1.15 * g); b.crowd(16, 'haa', t, 0.5, 45, 1.3 * g, { ...BRUTE, breath: 0.3 }); grunts(b, t, 0.6 * g, 7); };
      b.big(0.05, 0.35, b.at(0, 0.6)); ask(0.4, 0.3); reply(HIT, 1); b.big(HIT + BEAT / 2, 0.6); b.big(HIT + BEAT, 0.9);
      for (let t = HIT + 2 * BEAT; t < end - 1; t += BAR) { ask(t, 0.12); reply(t + 2 * BEAT, 1); b.big(t + 2.5 * BEAT, 0.6); reply(t + 3 * BEAT, 0.8); }
    },
    (b, end) => { // three, three, two: a stamp that does not stop for a wall
      b.big(0.05, 0.4, b.at(0, 0.6)); b.crowd(8, 'ooum', 0.05, 2.5, 38, 0.8, { ...BRUTE, growl: 0.5, attack: 0.9, far: 0.5 });
      for (let k = 0; k < 6; k++) b.skin(1.5 + k * 0.25, 0.2 + k * 0.1, b.at(0, 0.5 - k * 0.07));
      for (let t = HIT, k = 0; t < end - 0.4; t += BAR / 2, k++) {
        for (const [i, s] of [[0, 'hu'], [1.5, 'hu'], [3, 'ra']] as const) { b.big(t + (i * BEAT) / 2, i === 0 ? 1.15 : 0.85); b.crowd(12, s, t + (i * BEAT) / 2, i === 3 ? 0.34 : 0.22, i === 3 ? 45 : 38, 1.05, BRUTE); grunts(b, t + (i * BEAT) / 2, 0.45, 4); }
      }
      b.horn(BORE.ox, HIT + 0.1, 0.55, { midi: 45, dur: 1.9, power: 1.1, rough: 0.45, bend: (u) => (u > 0.55 ? -7 : 0) }, b.at(-0.2)); if (end > 8) b.horn(BORE.ox, end - BAR + 0.1, 0.5, { midi: 38, dur: 2.2, power: 1.05, rough: 0.5 }, b.at(0.2));
    },
  ],
};

const skeleton: Host = {
  sign(b, t) { b.shields(t, 1); b.horn(CARNYX, t + 0.35, 0.75, { midi: 50, dur: 1.5, power: 1.15, rough: 0.55, bend: (u) => (u < 0.45 ? 0 : 7) }); b.shields(t + 2 * BEAT, 0.9); b.shields(t + 2.5 * BEAT, 0.9); b.bones(t, t + 2.2, 7, 0.25); },
  calls: [
    (b, end) => { // the bronze throat climbs; then one blow, and nothing moves
      b.horn(CARNYX, 0.05, 0.6, { midi: 50, dur: 2.7, power: 1.1, rough: 0.5, attack: 0.25, bend: (u) => (u < 0.4 ? 0 : u < 0.72 ? 7 : 12) }, b.at(0, 0.3)); b.horn(CARNYX, 1.1, 0.45, { midi: 50, dur: 1.65, power: 1.05, rough: 0.6, bend: (u) => (u < 0.4 ? 0 : 7) }, b.at(0.45, 0.35));
      b.bones(0.8, HIT - 0.3, 5, 0.2);
      for (let t = HIT, k = 0; t < end - 0.4; t += BAR, k++) { b.shields(t, 1.15); b.shields(t + 2 * BEAT, 1); if (k % 2 === 0) b.shields(t + 3 * BEAT, 1); else { b.shields(t + 2.5 * BEAT, 0.8); b.shields(t + 3 * BEAT, 1); } if (k === 0) b.horn(CARNYX, t + 0.5 * BEAT, 0.7, { midi: 63, dur: 1, power: 1.3, rough: 0.7, bend: (u) => (u > 0.7 ? -1 : 0) }, b.at(-0.2, 0.1)); }
      b.bones(HIT + 1, end + 0.4, 6, 0.22);
    },
    (b, end) => { // two horns, one on each flank; between them, feet in step
      b.horn(CARNYX, 0.05, 0.65, { midi: 50, dur: 1.15, power: 1.1, rough: 0.5, bend: (u) => (u < 0.4 ? 0 : 7) }, b.at(-0.65, 0.3)); b.horn(CARNYX, 1.45, 0.65, { midi: 51, dur: 1.15, power: 1.15, rough: 0.55, bend: (u) => (u < 0.4 ? 0 : 7) }, b.at(0.65, 0.3));
      for (let t = HIT, k = 0; t < end - 0.3; t += BEAT, k++) { if (k % 4 === 0) b.shields(t, 1.15); else { b.smp('slap', t, 0.75, -3); b.smp('drum', t, 0.5, 2); b.bones(t, t + 0.12, 30, 0.35); } }
      b.horn(CARNYX, HIT + 0.06, 0.6, { midi: 57, dur: 1.7, power: 1.25, rough: 0.65 }, b.at(-0.6)); b.horn(CARNYX, HIT + 0.06, 0.6, { midi: 63, dur: 1.7, power: 1.25, rough: 0.65, bend: (u) => (u > 0.8 ? -1 : 0) }, b.at(0.6));
      if (end > 8) b.horn(CARNYX, end - BAR + BEAT, 0.55, { midi: 50, dur: 1.5, power: 1.1, rough: 0.55 }, b.at(-0.5, 0.3)); b.shields(end - 0.02, 0.7);
    },
    (b, end) => { // no horn at first. One blow. Wait. One blow.
      b.shields(0.05, 0.75); b.shields(0.05 + 2 * BEAT, 0.9); b.bones(0.6, 2.9, 3, 0.18);
      b.shields(HIT, 1.2); b.shields(HIT + BEAT / 2, 1); b.shields(HIT + BEAT, 1.2);
      b.horn(CARNYX, HIT + BEAT * 1.3, 0.75, { midi: 50, dur: 2, power: 1.3, rough: 0.65, bend: (u) => 13 * u * u }, b.at(0.1, 0.12));
      for (let t = HIT + BAR; t < end - 0.4; t += BAR) { b.shields(t, 1.1); b.shields(t + BEAT / 2, 0.9); b.shields(t + BEAT, 1.1); b.horn(CARNYX, t + 1.5 * BEAT, 0.6, { midi: 51, dur: 1.3, power: 1.15, rough: 0.6, bend: (u) => (u > 0.5 ? -1 : 0) }, b.at(-0.3, 0.2)); }
      b.bones(HIT + 1.5, end + 0.5, 8, 0.2);
    },
  ],
};

const imp: Host = {
  sign(b, t) { b.shriek(t, 0.8, 3, 0.25, -0.5); b.shriek(t + 0.3, 0.8, -1, 0.2, 0.5); b.pass(t + 0.2, 1.9, -0.9, 0.9, 1.1, 9); b.shriek(t + 1.1, 0.7, 6, 0.3, 0.1, 0.6); },
  calls: [
    (b, end) => { // one, high up, has seen you
      b.shriek(0.05, 0.4, 5, 0.75, 0.3, 1.2); b.pass(0.6, 2.4, 0.9, -0.5, 0.5, 7); b.shriek(1.6, 0.55, 2, 0.5, -0.4, 1);
      b.shriek(HIT - 0.05, 1.1, 0, 0.05, 0, 1.1); b.shriek(HIT + 0.03, 0.9, 6, 0.1, -0.6, 0.9); b.shriek(HIT + 0.09, 0.9, 1, 0.1, 0.6, 1);
      b.put(shape(wind(b.r, 1.1, (u) => 2200 * semis(-26 * u), 1.5), [[0, 0], [0.25, 1], [1.1, 0]]), HIT - 0.15, 0.7);
      for (let t = HIT + 0.3, k = 0; t < end - 0.8; t += BEAT, k++) { b.pass(t, 1.4, k % 2 ? 0.9 : -0.9, k % 2 ? -0.9 : 0.9, 1, 9 + b.r() * 3); if (k % 2) b.shriek(t + b.r() * 0.4, 0.65, b.in(-2, 7), b.in(0.1, 0.4), b.in(-0.8, 0.8), 0.7); }
      b.shriek(end - 0.4, 0.4, 4, 0.6, -0.5);
    },
    (b, end) => { // only wings at first, more and more, round and round
      for (let k = 0; k < 6; k++) b.pass(0.05 + k * 0.42, 1.5, k % 2 ? 0.9 : -0.9, k % 2 ? -0.9 : 0.9, 0.3 + k * 0.13, 6.5 + k * 0.8);
      for (let k = 0; k < 5; k++) b.shriek(HIT + k * 0.045, 0.85, -3 + k * 2.6, 0.08 + k * 0.04, -0.8 + k * 0.4, 1.1);
      for (let t = HIT + BEAT, k = 0; t < end - 0.7; t += BEAT / 1.5, k++) { b.pass(t, 1.1, b.in(-0.9, 0.9), b.in(-0.9, 0.9), 0.95, 10); if (k % 3 === 0) { b.shriek(t, 0.6, 7, 0.25, 0.7, 0.35); b.shriek(t + 0.19, 0.6, 7, 0.25, 0.7, 0.35); b.shriek(t + 0.6, 0.6, 3, 0.25, -0.7, 0.45); } }
    },
    (b, end) => { // they call from cliff to cliff, then fall
      b.shriek(0.05, 0.55, 4, 0.5, -0.8, 0.6); b.shriek(0.75, 0.55, 1, 0.5, 0.8, 0.6); b.shriek(1.4, 0.6, 5, 0.4, -0.8, 0.5); b.shriek(1.8, 0.6, 2, 0.4, 0.8, 0.5); b.shriek(2.15, 0.65, 6, 0.3, -0.8, 0.4); b.pass(1.6, 1.6, -0.9, 0.9, 0.7, 8);
      for (let t = HIT; t < end - 1; t += BAR) { b.put(screech(b.r, 1.7, (u) => 2300 * semis(-27 * u), 1.6), t, 0.55, b.at(-0.3, 0.08)); b.put(screech(b.r, 1.5, (u) => 1900 * semis(-24 * u), 1.6), t + 0.12, 0.5, b.at(0.35, 0.08)); b.shriek(t, 1, 0, 0.05, 0); b.pass(t + 1, 1.5, 0.9, -0.9, 1.2, 11); b.pass(t + 1.5, 1.4, -0.9, 0.9, 1, 10); b.shriek(t + 2.2, 0.55, 5, 0.3, 0.5, 0.5); }
    },
  ],
};

const blow = (b: Band, t: number, g: number, far = 0.05) => {
  b.big(t, 1.3 * g, b.at(0, far, 0.35)); b.put(hide(b.r, b.bank, { f: 29, dec: 1.1, hit: 0.2, smp: 'great', rate: 0.72, real: 1.2 }), t, 1.2 * g, b.at(0, far, 0.4)); b.put(shape(rumble(b.r, 1.5, (u) => 110 - 60 * u), [[0, 1], [0.3, 0.7], [1.5, 0]]), t + 0.02, 0.55 * g, b.at(0, far));
};
const groan = (b: Band, t: number, g: number, semi: number, name = 'troll3', far = 0.12) => { b.smp(name, t, g, semi, b.at(0, far, 0.3)); b.smp(name, t + 0.03, g * 0.5, semi - 5, b.at(0.1, far)); };
const ogre: Host = {
  sign(b, t) { blow(b, t, 1); groan(b, t + 0.7, 0.8, -7, 'troll2'); blow(b, t + 2.1, 0.7, 0.2); },
  calls: [
    (b, end) => { // a blow. Nothing. A breath. A blow.
      blow(b, 0.05, 0.4, 0.7); b.put(shape(wind(b.r, 1.1, (u) => 380 + 200 * u, 2), [[0, 0], [0.8, 1], [1.1, 0]]), 1.6, 0.3);
      blow(b, HIT, 1.15); b.stones(HIT + 0.15, HIT + 1.4, (u) => 14 * (1 - u), 0.14); groan(b, HIT + 2 * BEAT, 0.95, -8);
      for (let t = HIT + BAR; t < end - 0.4; t += BAR) { blow(b, t, 1); if (t + BAR < end) groan(b, t + 2 * BEAT, 0.8, -9, 'troll1'); }
    },
    (b, end) => { // two feet: the second is heavier
      blow(b, 0.05, 0.3, 0.8); blow(b, 0.7, 0.4, 0.7); groan(b, 1.4, 0.4, -9, 'troll2', 0.6);
      for (let t = HIT; t < end - 0.4; t += BAR) { blow(b, t, 0.85); blow(b, t + 0.62, 1.15); b.stones(t + 0.7, t + 1.8, (u) => 12 * (1 - u), 0.12); groan(b, t + 2.6 * BEAT, 0.75, t > HIT ? -10 : -7, t > HIT ? 'troll3' : 'troll1'); }
    },
    (b, end) => { // it shouts first, the hills shout back, and then it walks
      blow(b, 0.05, 0.25, 0.8); groan(b, 0.08, 0.75, -6, 'troll2', 0.4); groan(b, 1.35, 0.3, -7, 'troll2', 0.85);
      b.smp('roar', HIT - 0.1, 0.9, 1, b.at(0, 0.1)); blow(b, HIT, 1.2);
      for (let t = HIT + 2 * BEAT, k = 0; t < end - 0.4; t += 2 * BEAT, k++) { blow(b, t, k % 2 ? 1 : 0.75); b.stones(t + 0.1, t + 0.8, () => 9, 0.1); } if (end > 8) groan(b, end - BAR + BEAT, 0.8, -9, 'troll3');
    },
  ],
};

const gnash = (b: Band, t: number, g: number, pan = 0) => { for (let i = 0; i < 3; i++) b.put(take(b.bank, 'grind', 0.4 + 0.1 * i, 0.16 + 0.05 * i), t + i * b.in(0.24, 0.34), g * 0.6, b.at(pan + i * 0.15, 0.25)); b.put(take(b.bank, 'jaw', 0.5, 1.6), t, g, b.at(pan, 0.25)); };
const burrower: Host = {
  sign(b, t) { b.heave(t, 2.3, 1.1, 60, 130); b.stones(t, t + 2.3, () => 13, 0.63); b.smp('roar', t + 0.7, 0.44, -10, b.at(0, 0.35)); gnash(b, t + 1.3, 0.5); },
  calls: [
    (b, end) => { // the ground begins to talk
      b.heave(0.03, HIT + 1.6, 1.2, 42, 130); b.stones(0.05, HIT, (u) => 2 + 22 * u * u, 0.63);
      b.put(hide(b.r, b.bank, { f: 34, dec: 0.9, hit: 0.3, smp: 'great', rate: 0.75 }), HIT, 1.2); b.smp('roar', HIT, 0.61, -11, b.at(0, 0.3)); b.smp('roar', HIT + 0.15, 0.33, -6, b.at(0.3, 0.5));
      b.stones(HIT, HIT + 1.3, (u) => 40 * (1 - u), 0.80);
      for (let t = HIT + 2 * BEAT, k = 0; t < end - 0.9; t += 2 * BEAT, k++) { b.heave(t - 0.2, 1.9, 0.85, 70, 95); gnash(b, t + 0.2, 0.55, k % 2 ? 0.5 : -0.5); b.stones(t, t + 1.3, () => 9, 0.50); }
      b.stones(end - 0.8, end + 0.6, (u) => 8 * (1 - u), 0.42);
    },
    (b, end) => { // knocking, from left to right, under your feet
      const knock = (t: number, pan: number, g: number) => { b.put(hide(b.r, b.bank, { f: 48, dec: 0.32, hit: 0.15, smp: 'great', rate: 0.95, real: 0.6 }), t, g, b.at(pan, 0.45, 0.3)); b.stones(t + 0.06, t + 0.4, () => 14, 0.2 * g); };
      b.heave(0.03, HIT + 0.5, 0.7, 45, 80); [0.3, 0.6, 0.9].forEach((t, i) => knock(t, -0.8 + i * 0.2, 0.7)); [1.65, 1.95, 2.25].forEach((t, i) => knock(t, 0.2 + i * 0.3, 0.9));
      for (let t = HIT; t < end - 0.8; t += BAR) { b.smp('roar', t, 0.55, -10 + b.in(-1, 1), b.at(0, 0.25)); b.put(hide(b.r, b.bank, { f: 34, dec: 0.9, smp: 'great', rate: 0.75 }), t, 1.1); b.stones(t, t + 1.5, (u) => 34 * (1 - u), 0.73); b.heave(t, 2.6, 0.9, 110, 60); gnash(b, t + 2 * BEAT, 0.6, 0.6); [2.6, 3, 3.4].forEach((q) => { if (t + q * BEAT < end) knock(t + q * BEAT, b.in(-0.8, 0.8), 0.7); }); }
    },
    (b, end) => { // sand running, then teeth
      b.stones(0.03, HIT - 0.55, (u) => 6 + 12 * u, 0.63); b.put(shape(filt(noise(b.r, 2.5), 'bp', 2600, 0.8), [[0, 0], [1.8, 0.5], [2.4, 0.6], [2.45, 0]]), 0.03, 0.16, b.at(0.2, 0.35)); b.heave(0.6, 1.95, 0.6, 40, 60);
      b.put(hide(b.r, b.bank, { f: 34, dec: 1, hit: 0.5, smp: 'great', rate: 0.7 }), HIT, 1.3); gnash(b, HIT, 0.8, -0.4); gnash(b, HIT + 0.25, 0.8, 0.5); b.smp('roar', HIT + 0.1, 0.61, -8, b.at(0, 0.2)); b.stones(HIT, HIT + 1, (u) => 40 * (1 - u), 0.73);
      for (let t = HIT + BAR - BEAT; t < end - 0.9; t += 2 * BEAT) { b.heave(t - 0.4, 2, 1, 55, 110); gnash(b, t + 0.3, 0.6, b.in(-0.7, 0.7)); b.stones(t, t + 1.4, () => 10, 0.53); }
    },
  ],
};

const shaman: Host = {
  sign(b, t) { b.put(throat(b.r, 2.3, 38, [6, 8, 9, 8], 0.5), t, 0.8, b.at(0, 0.1)); b.smp('jaw', t, 0.6); b.put(flute(b.r, 1.3, 69, (u) => (u > 0.4 ? 6 : 0) - 2 * u, 0.6), t + 0.7, 0.35, b.at(0.3, 0.3)); for (let k = 0; k < 6; k++) b.smp('rattle', t + k * 0.375, 0.5, 0, b.at(k % 2 ? 0.4 : -0.4)); },
  calls: [
    (b, end) => { // one throat with two voices, and a hollow bone over it
      b.put(throat(b.r, end - 0.2, 38, [6, 6, 8, 9, 8, 6, 7, 8, 12, 9, 8, 6], 0.45), 0.03, 0.85, b.at(0, 0.12)); b.put(throat(b.r, end - 1.8, 38.35, [8, 6, 9, 8, 6, 8], 0.7), 1.4, 0.5, b.at(-0.4, 0.3));
      for (let t = 0.6, d = 0.6; t < HIT - 0.05; t += d, d *= 0.82) b.smp('rattle', t, 0.25 + t * 0.12, b.in(-2, 2), b.at(b.in(-0.5, 0.5), 0.3));
      b.smp('jaw', HIT, 0.95, -3); b.skin(HIT, 1.1); b.smp('bark', HIT, 0.6, -2);
      for (let t = HIT + BEAT * 0.4; t < end - 1.6; t += BAR) b.put(flute(b.r, 2, 69, (u) => (u < 0.3 ? 0 : u < 0.55 ? 6 : u < 0.75 ? 5 : -4 * (u - 0.75) * 4) + 0.3 * Math.sin(u * 60), 0.65), t, 0.42, b.at(0.35, 0.3));
      for (let t = HIT, k = 0; t < end - 0.2; t += BEAT, k++) { if (k) b.skin(t, k % 4 ? 0.45 : 0.95); b.skin(t + 0.2, 0.35); b.smp('rattle', t + BEAT / 2, 0.55, 0, b.at(k % 2 ? 0.5 : -0.5)); } b.smp('jaw', end - 0.1, 0.45, -6);
    },
    (b, end) => { // whispering, all round, and then all at once
      const w = b.bank.whis1 ? null : ['ki', 'ta', 'ku', 'sha', 'hi', 'tu'];
      if (w) for (let t = 0.1; t < HIT - 0.35; t += b.in(0.07, 0.16)) b.put(filt(voice(b.r, w[Math.floor(b.r() * 6)], 0.1, 50, { breath: 1.6, size: 1.1 }), 'hp', 900), t, 0.25 + 0.2 * t, b.at(b.in(-0.95, 0.95), 0.12));
      for (const [n, t, pan, semi] of [['whis1', 0.05, -0.9, -2], ['whis2', 0.35, 0.9, 0], ['whis1', 0.9, 0.5, 2], ['whis2', 1.2, -0.4, -4]] as const) { const x = take(b.bank, n, semis(semi), HIT - 0.15 - t); if (x) b.put(shape(x, [[0, 0.4], [x.length / SR - 0.02, 1.1], [x.length / SR, 0]]), t, 0.8, b.at(pan, 0.05, 0.2)); }
      if (end > 8) { b.smp('whis2', end - BAR, 0.5, -3, b.at(-0.8, 0.1)); b.smp('mutter', HIT + BAR, 0.75, -11, b.at(0.2, 0.15)); }
      b.smp('didge', 0.05, 0.55, 0.9, b.at(0, 0.3)); b.smp('jaw', HIT, 1, -4); b.skin(HIT, 1.2); b.crowd(7, 'oum', HIT, 1.9, 38, 1.1, { growl: 0.6, size: 0.95 });
      for (let t = HIT, k = 0; t < end - 0.3; t += BEAT / 2, k++) { b.smp(k % 2 ? 'rattle' : 'shake', t, k % 4 ? 0.35 : 0.6, 0, b.at(k % 2 ? 0.5 : -0.5)); if (k % 8 === 3 || k % 8 === 6) b.skin(t, 0.8); if (k % 8 === 0 && k) { b.skin(t, 1.1); b.crowd(7, 'oum', t, 1.8, k % 16 ? 39 : 38, 1, { growl: 0.6, size: 0.95 }); } if (k % 8 === 5) b.crowd(5, 'kai', t, 0.35, 45, 0.7, { growl: 0.5, breath: 0.4 }); }
    },
    (b, end) => { // the bone calls something, and it comes
      b.put(flute(b.r, 1.3, 74, (u) => (u < 0.5 ? 0 : -5) + 0.4 * Math.sin(u * 50), 0.7), 0.05, 0.4, b.at(-0.2, 0.5)); b.put(flute(b.r, 1.2, 75, (u) => (u < 0.45 ? 0 : -6) + 0.4 * Math.sin(u * 50), 0.8), 1.55, 0.45, b.at(0.3, 0.4)); b.smp('shake', 0.8, 0.3); b.smp('shake', 2.4, 0.5); b.smp('mutter', 0.2, 0.35, -9, b.at(0, 0.5));
      b.smp('didge', HIT, 1, 0.9, b.at(0, 0.1)); b.smp('bark', HIT, 0.9, 0); b.skin(HIT, 1.15); b.put(throat(b.r, end - HIT - 0.1, 38, [8, 9, 12, 9, 8, 6, 8], 0.65), HIT, 0.75);
      for (let t = HIT, k = 0; t < end - 0.2; t += BEAT, k++) { b.skin(t, 0.9); b.skin(t + BEAT * 0.66, 0.55); b.smp('log', t + BEAT * 0.33, 0.4, -5); b.smp('rattle', t + BEAT * 0.5, 0.5); if (k % 4 === 3) b.smp('bark', t, 0.7, -3); if (k % 4 === 2) b.smp('jaw', t, 0.5, -2, b.at(0.5)); }
    },
  ],
};

const wraith: Host = {
  sign(b, t) { b.put(shape(wind(b.r, 2.3, (u) => 700 * semis(-12 * u), 5), [[0, 0], [0.7, 1], [2.3, 0]]), t, 0.5); b.shades(t, 2, [62, 63, 69], 4, 1.1, 0.25); b.put(skull(b.r, 0.8, (u) => 1500 * semis(-7 * u)), t + 1.2, 0.3, b.at(0.4, 0.4)); },
  calls: [
    (b, end) => { // they sing one chord and it sinks; then the wind stops
      b.put(shape(wind(b.r, HIT + 0.6, (u) => 420 + 700 * u, 5), [[0, 0], [1.5, 0.5], [HIT, 1], [HIT + 0.55, 0]]), 0.03, 0.5, b.at(-0.4)); b.shades(0.03, 3.4, [62, 69], 0, 0.7, 0.6);
      b.shades(HIT - 0.5, 3, [62, 63, 69, 74], 5, 1.5, 0.15); b.smp('gong', HIT, 0.5, -5, b.at(0, 0.4)); b.put(skull(b.r, 1.2, (u) => 1700 * semis(-9 * u)), HIT, 0.5, b.at(0.2, 0.25));
      for (let t = HIT + BAR; t < end - 0.9; t += BAR) { b.shades(t - 0.2, 2.6, t + BAR < end ? [57, 63, 68] : [50, 57], 6, 1.2, 0.3); b.put(shape(wind(b.r, 2.4, (u) => 900 * semis(-14 * u), 6), [[0, 0], [0.6, 1], [2.4, 0]]), t, 0.4, b.at(0.5)); }
      b.put(shape(filt(noise(b.r, 0.9), 'bp', (u) => 1100 - 500 * u, 1.2), [[0, 0], [0.3, 1], [0.9, 0]]), end - 0.6, 0.3, b.at(0.1, 0));
    },
    (b, end) => { // the skulls: a single one, and then all of them
      b.put(skull(b.r, 1.5, (u) => 1100 * semis(5 * Math.sin(u * 3) - 3 * u)), 0.05, 0.4, b.at(-0.5, 0.55)); b.put(shape(wind(b.r, HIT, 520, 6), [[0, 0], [1, 0.6], [HIT - 0.4, 0.8], [HIT - 0.1, 0]]), 0.03, 0.35);
      for (let i = 0; i < 9; i++) { const f = b.in(950, 1700); b.put(skull(b.r, b.in(1.2, 2.1), (u) => f * semis(3 * Math.sin(u * 3) - 8 * u)), HIT + b.r() * 0.12, 0.42, b.at(-0.9 + i * 0.22, b.in(0.05, 0.35))); } b.shades(HIT, 2.6, [50, 51, 57], 3, 1.1, 0.2); b.smp('gong', HIT, 0.45, -7, b.at(0, 0.3));
      for (let t = HIT + BAR; t < end - 0.8; t += BAR) { b.shades(t - 0.3, 2.6, [62, 63, 68], 6, 1, 0.3); for (let i = 0; i < 3; i++) { const f = b.in(1000, 1500); b.put(skull(b.r, 1, (u) => f * semis(-9 * u)), t + i * 0.45, 0.28, b.at(i - 1, 0.4)); } }
    },
    (b, end) => { // two choirs, each falling away from the other
      for (let t = 0.03, k = 0; t < end - 1.2; t += BAR / 2, k++) { const q = t < HIT - 0.1 ? 0.5 + 0.2 * k : 1.25; const side = new Band(b.f, b.r, b.bank, b.side + (k % 2 ? 0.45 : -0.45), b.size); side.shades(t, 2.1, k % 2 ? [63, 70] : [62, 69], 3 + k * 0.5, q, t < HIT - 0.1 ? 0.55 : 0.2); }
      b.put(shape(wind(b.r, end - 0.8, (u) => 600 + 300 * Math.sin(u * 14), 7), [[0, 0], [2, 0.6], [HIT, 1], [end - 2, 0.6], [end - 0.8, 0]]), 0.03, 0.4); b.smp('gong', HIT, 0.55, -5, b.at(0, 0.35)); b.shades(HIT, 2.2, [50, 57], 2, 1, 0.1); b.put(skull(b.r, 0.9, (u) => 1500 * semis(-10 * u)), HIT, 0.4);
    },
  ],
};

const strike = (b: Band, t: number, g: number, p = b.at(0.1, 0.12)) => { b.smp('anvil', t, 0.6 * g, -10, p); b.smp('brake', t, 0.7 * g, -7, p); b.put(metal(b.r, 172, 0.6, 8), t, 0.35 * g, p); };
const juggernaut: Host = {
  sign(b, t) { b.big(t, 1.2); strike(b, t, 0.9); b.chains(t + 0.2, t + 2.2, 5, 0.3); b.horn(BORE.iron, t + 0.3, 0.9, { midi: 38, dur: 1.6, power: 1.1, rough: 0.5 }); },
  calls: [
    (b, end) => { // chains take the strain; a horn as long as a wagon
      b.chains(0.05, HIT - 0.2, 5, 0.32); b.horn(BORE.iron, 0.3, 0.6, { midi: 38, dur: 2.4, power: 0.9, rough: 0.4, attack: 0.9 }, b.at(0, 0.35));
      for (let t = HIT, k = 0; t < end - 0.4; t += 2 * BEAT, k++) { b.big(t, 1.25); strike(b, t, k % 2 ? 0.6 : 1); b.chains(t + 0.5, t + 1.2, 6, 0.28); }
      b.horn(BORE.iron, HIT + 0.05, 1, { midi: 38, dur: 2.4, power: 1.2, rough: 0.55, bend: (u) => (u > 0.75 ? 1 : 0) }); if (end > 8) b.horn(BORE.iron, end - BAR + 0.05, 0.9, { midi: 39, dur: 2.2, power: 1.15, rough: 0.55, bend: (u) => (u > 0.5 ? -1 : 0) });
    },
    (b, end) => { // hammers riveting something that already moves
      for (let k = 0; k < 4; k++) strike(b, 0.05 + k * BEAT, 0.35 + k * 0.15, b.at(k % 2 ? 0.5 : -0.5, 0.6 - k * 0.12)); b.heave(0.2, 3.4, 0.6, 50, 90);
      for (let t = HIT, k = 0; t < end - 0.4; t += BAR, k++) { b.big(t, 1.3); strike(b, t, 1); strike(b, t + BEAT, 0.5, b.at(-0.5)); strike(b, t + 1.5 * BEAT, 0.5, b.at(0.5)); b.big(t + 2 * BEAT, 1.1); strike(b, t + 2 * BEAT, 0.8); b.chains(t + 2.5 * BEAT, t + 3.8 * BEAT, 7, 0.3); b.horn(BORE.iron, t + 0.1, 0.9, { midi: k % 2 ? 39 : 38, dur: 2.1, power: 1.2, rough: 0.6 }); b.horn(BORE.iron, t + 0.1, 0.5, { midi: k % 2 ? 46 : 45, dur: 1.9, power: 1.1, rough: 0.6 }, b.at(0.4)); }
    },
    (b, end) => { // it only breathes: out, and in
      b.horn(BORE.iron, 0.05, 0.7, { midi: 45, dur: 1.1, power: 1, rough: 0.5, bend: (u) => -7 * u }, b.at(0, 0.4)); b.chains(1.2, 2.6, 6, 0.3); b.put(shape(wind(b.r, 0.9, (u) => 300 + 500 * u, 2), [[0, 0], [0.7, 1], [0.9, 0]]), 2, 0.4);
      for (let t = HIT; t < end - 0.4; t += BAR) { b.big(t, 1.3); strike(b, t, 1); b.horn(BORE.iron, t + 0.04, 1.05, { midi: 45, dur: 1.5, power: 1.25, rough: 0.6, bend: (u) => (u < 0.3 ? 0 : -7) }); b.put(shape(wind(b.r, 1, (u) => 260 + 500 * u, 1.6), [[0, 0], [0.8, 1], [1, 0]]), t + 2 * BEAT, 0.35); b.chains(t + 2 * BEAT, t + 3.6 * BEAT, 6, 0.3); b.big(t + 3 * BEAT, 0.8); }
    },
  ],
};

const lordHorn = (b: Band, t: number, g: number, n: HornNote, p = b.at(0, 0.08, 0.4)) => { b.horn(BORE.great, t, g, n, p); b.horn(BORE.iron, t + 0.02, g * 0.55, { ...n, rough: 0.5 }, p); b.horn(BORE.great, t + 0.03, g * 0.35, { ...n, midi: n.midi + 12.05, power: (n.power ?? 1) * 0.9 }, p); };
const doom = (b: Band, t: number, g: number) => { blow(b, t, g); b.smp('gong', t, 0.8 * g, -5, b.at(0, 0.2)); strike(b, t, 0.5 * g); };
const boss: Host = {
  sign(b, t) { lordHorn(b, t, 1, { midi: 38, dur: 1.9, power: 1.25, rough: 0.5 }); doom(b, t, 0.8); },
  calls: [
    (b, end) => { // everything is silent; one horn; and then they all answer to it
      lordHorn(b, 0.12, 0.85, { midi: 38, dur: 2.5, power: 1.05, rough: 0.35, attack: 0.7 }); doom(b, HIT, 1.2);
      lordHorn(b, HIT + BEAT, 1, { midi: 38, dur: 2, power: 1.25, rough: 0.5, bend: (u) => (u < 0.4 ? 0 : u < 0.75 ? 1 : 7) });
      for (let t = 2 * BAR; t < end - BAR - 0.1; t += BAR) { doom(b, t, 0.8); b.crowd(16, 'hoo', t + BEAT, 0.7, 38, 1.2, { ...BRUTE }); grunts(b, t + BEAT, 0.5, 7); b.big(t + BEAT, 0.9); b.big(t + 2 * BEAT, 1); b.crowd(16, 'raa', t + 2 * BEAT, 0.8, 45, 1.3, { ...BRUTE }); b.big(t + 3 * BEAT, 0.8); }
      lordHorn(b, end - BAR, 1, { midi: 38, dur: 2.6, power: 1.3, rough: 0.55, bend: (u) => (u < 0.3 ? 7 : u < 0.5 ? 1 : 0) }); doom(b, end - BAR, 1.1);
    },
    (b, end) => { // three blows, and he names himself
      doom(b, 0.1, 0.55); lordHorn(b, 1, 0.8, { midi: 26, dur: 1.8, power: 1.1, rough: 0.3, attack: 0.5 }, b.at(0, 0.25, 0.5)); doom(b, HIT, 1.2); lordHorn(b, HIT + 0.05, 1, { midi: 38, dur: 2.5, power: 1.3, rough: 0.5, bend: (u) => (u < 0.5 ? 0 : 6) });
      for (let t = 2 * BAR; t < end - 0.4; t += BAR) { doom(b, t, 0.9); if ((t / BAR) % 2 < 0.5) { lordHorn(b, t + BEAT, 0.95, { midi: 39, dur: 1.9, power: 1.25, rough: 0.55, bend: (u) => (u > 0.5 ? -1 : 0) }); } else { b.crowd(18, 'hroo', t + BEAT, 1.3, 38, 1.4, { ...BRUTE }); groan(b, t + BEAT, 0.6, -7); b.big(t + 2 * BEAT, 0.8); b.big(t + 3 * BEAT, 1); } }
    },
    (b, end) => { // his host drums him in, and stops dead when he sounds
      for (let k = 0; k < 11; k++) b.skin(0.05 + k * 0.23, 0.25 + k * 0.06, b.at(0, 0.6 - k * 0.04)); b.crowd(12, 'oum', 0.05, 2.4, 38, 0.8, { ...BRUTE, attack: 1.4, far: 0.5 });
      doom(b, HIT, 1.25); lordHorn(b, HIT + 0.5 * BEAT, 1.05, { midi: 38, dur: 2.1, power: 1.3, rough: 0.55, bend: (u) => (u < 0.35 ? 0 : 7) });
      for (let t = 2 * BAR; t < end - BAR - 0.1; t += BAR) { for (const q of [0, 0.75, 1.5, 2, 3]) b.big(t + q * BEAT, q ? 0.85 : 1.2); b.crowd(16, 'hra', t, 0.4, 38, 1.2, BRUTE); b.crowd(16, 'hra', t + 2 * BEAT, 0.4, 45, 1.2, BRUTE); grunts(b, t, 0.5); grunts(b, t + 2 * BEAT, 0.5); lordHorn(b, t + 2.4 * BEAT, 0.6, { midi: 45, dur: 1, power: 1.1, rough: 0.5 }); }
      lordHorn(b, end - BAR, 1.05, { midi: 39, dur: 2.5, power: 1.3, rough: 0.6, bend: (u) => (u > 0.45 ? -1 : 0) }); doom(b, end - BAR, 1.15);
    },
  ],
};

export const HOSTS: Record<EnemyKind, Host> = { goblin, orc, skeleton, imp, ogre, burrower, shaman, wraith, juggernaut, boss };

export interface Rendered { L: Buf; R: Buf; /** seconds: when the music comes back in */ end: number; /** seconds of the heavy blows, for the dust at the gate */ hits: number[] }
/** seconds from the start until the wave's music takes over */
export const lasts = (c: Call) => c.bars * BAR;
/** the whole call; `side` and `side2` say where the hosts stand, -1 left .. 1 right */
export function render(c: Call, bank: Bank, side = 0, side2 = side): Rendered {
  const end = lasts(c), f = new Field(end + TAIL), r = mulberry32(c.seed), b = new Band(f, r, bank, side * 0.55, c.size);
  HOSTS[c.host].calls[c.variant](b, end);
  // the second host answers from its own road, in the gap before the last bar; one host on several roads answers itself
  const other = c.second ?? (c.road2 !== c.road ? c.host : null), to = c.bars < 3 ? end - BAR + 1.4 : end - BAR * (c.bars > 3 ? 1.5 : 1) + 0.2;
  if (other) { const far = new Field(end + TAIL), q = new Band(far, r, bank, side2 * 0.75, c.size); HOSTS[other].sign(q, to); f.lay(far, c.second ? 0.8 : 0.6); }
  // the champions' iron: one, two or three clear strokes
  const iron = new Band(f, r, bank, side * 0.55, 1);
  for (let i = 0; i < c.marks; i++) { const t = HIT + BEAT * (1.5 + i * 0.33); iron.put(metal(r, 587, 0.9, 6), t, 0.3, iron.at(0.25, 0.15, 0.4)); iron.smp('anvil', t, 0.35, 0, iron.at(0.25, 0.15, 0.4)); }
  return { ...f.finish(LOUD.small + (LOUD.large - LOUD.small) * (c.boss ? 1 : c.size), LOUD.peak), end, hits: hitsOf(end) };
}
/** a wave called early: only the host's sign, over whatever still plays */
export function renderAnswer(c: Call, bank: Bank, side = 0): Rendered {
  const f = new Field(3.6), b = new Band(f, mulberry32(c.seed ^ 0x5a5a), bank, side * 0.55, c.size);
  HOSTS[c.host].sign(b, 0.05);
  return { ...f.finish(LOUD.answer + (c.boss ? 2 : 0), LOUD.peak), end: 0, hits: [0.05] };
}
const hitsOf = (end: number) => { const h: number[] = []; for (let t = HIT; t < end - 0.1; t += BAR) h.push(t); return h; };
