// The opening of a battle, played by horns and drums alone: an army far off across a valley, answered, falling into step, nearer, then the strike.
// Every sound is a recording of real instruments (tools/warcalls/bank.py); this file only says which one sounds when, how loud, how near and from which side.
// The forces differ by instrument, rhythm and pitch. No voices, ever.
import { mulberry32 } from '../sim/rng';
import type { EnemyKind } from '../sim/enemies';
import type { Call } from './plan';

/** the recordings and their length in seconds */
export const CLIPS = {
  // horns: low brass on D and A; the long horns of a festival in Bhutan; eight alphorns on G and D; a cow's horn; a ram's horn; a high and a very high hunting horn
  host: 4.8, iron: 2.3, long: 5.3, long2: 4.9, alp: 4.2, dry: 4.2, ram: 3.7, shrill: 2.4, far: 3.6,
  // drums: two strokes of each, so that no two in a row are the same
  great: 2.6, great2: 2.4, war: 1.2, war2: 1.1, field: 1.1, field2: 0.8, light: 0.55, light2: 0.5, frame: 1.4, frame2: 0.7, timp: 1.9, roll: 4.2, quake: 5.5, cym: 5,
} as const;
export type Clip = keyof typeof CLIPS;
export const HORNS: ReadonlySet<Clip> = new Set<Clip>(['host', 'iron', 'long', 'long2', 'alp', 'dry', 'ram', 'shrill', 'far']);
export interface Note { clip: Clip; /** s */ t: number; gain: number; /** 0 across the valley .. 1 before the gate */ near: number; /** -1 .. 1, beside the road it comes from */ pan: number; /** speed, and so pitch */ rate: number }
export interface Score { notes: Note[]; /** the music comes back here */ end: number; /** with the last echo */ length: number; /** heavy blows, for the dust at the gate */ hits: number[] }

const FOURTH = 4 / 3, TONE = 0.891, DOWN = 0.749; // a tone and a fourth lower: every horn stays on D, G, A or C, so nothing clashes with music in a minor key
/** rough length of a call before the strike, by its bars */
const PACE = { 2: 0, 3: 0.35, 4: 0.7, 5: 1 } as const;

class Field {
  notes: Note[] = []; hits: number[] = [];
  private r: () => number;
  constructor(seed: number, readonly side: number, readonly size: number) { this.r = mulberry32(seed); }
  put(clip: Clip, t: number, gain: number, near: number, pan = this.side * 0.6, rate = 1) { this.notes.push({ clip, t: Math.max(0, t), gain, near: Math.max(0, Math.min(1, near)), pan: Math.max(-0.9, Math.min(0.9, pan)), rate }); return this; }
  /** drums in step: one character is a sixteenth, X heavy, x light; from far to near, and louder. Hands differ a little every time. */
  drums(a: Clip, b: Clip, pattern: string, bpm: number, from: number, to: number, g0: number, g1: number, n0 = 0.15, n1 = 0.75, rate = 1) {
    const step = 15 / bpm;
    for (let i = 0; from + i * step < to - 0.02; i++) {
      const c = pattern[i % pattern.length]; if (c === '.') continue;
      const k = (i * step) / Math.max(0.1, to - from), hard = c === 'X';
      this.put(hard || i % 3 ? a : b, from + i * step + this.r() * 0.008, 1.3 * (g0 + (g1 - g0) * k) * (hard ? 1 : 0.5) * (0.92 + this.r() * 0.16), n0 + (n1 - n0) * k, this.side * 0.4 + (this.r() - 0.5) * 0.7, rate * (0.985 + this.r() * 0.03));
    }
    return this;
  }
  /** all of them at once, here */
  strike(t: number, g = 1) {
    this.hits.push(t); this.put('great', t, g, 1, -0.15).put('great2', t + 0.012, g * 0.8, 0.9, 0.2);
    if (this.size > 0.3) this.put('timp', t, g * 0.6, 0.8, 0.1); if (this.size > 0.6) this.put('war', t + 0.006, g * 0.6, 0.9, 0.35).put('war2', t + 0.01, g * 0.6, 0.9, -0.35);
    return this;
  }
}

/** writes everything up to the strike and gives the time of the strike; `p` 0..1 how long it may take, `v` which of the three */
type Host = (f: Field, v: 0 | 1 | 2, p: number) => number;
const other = (f: Field) => (f.side > 0.2 ? -0.7 : f.side < -0.2 ? 0.7 : 0.6);
export const HOSTS: Record<EnemyKind, Host> = {
  // light drums at a run and one shrill horn
  goblin(f, v, p) {
    const T = 5.2 + 2 * p, bpm = [152, 160, 144][v];
    if (v === 2) f.put('shrill', 1.6, 0.6, 0.35); else f.put('shrill', 0, 0.55, 0.3);
    if (v === 1) f.put('shrill', 1.7, 0.5, 0.35, other(f), 1 / FOURTH * 1.0); if (v === 2) f.put('shrill', 3.2, 0.55, 0.5, other(f), TONE);
    f.drums('light', 'light2', ['X.xxX.xxX.xxXxxx', 'XxxxX.x.XxxxX.xx', 'X..xX..xX..xX.xx'][v], bpm, v === 2 ? 0 : 1.4, T, 0.35, 1.5, 0.25, 0.95);
    f.drums('war', 'war2', ['X.......X.......', 'X.....X.X.......', 'X...........X...'][v], bpm, T - 3, T, 0.4, 1, 0.4, 0.9, 1.12);
    f.put('shrill', T - 0.02, 0.6, 0.75); return T;
  },
  // drums as tall as a man, at walking pace, and the long horns
  orc(f, v, p) {
    const T = 5.9 + 2.5 * p, bpm = [66, 72, 60][v];
    f.put(v === 1 ? 'long2' : 'long', v === 2 ? 1.2 : 0, 0.75, 0.3); f.put(v === 1 ? 'long' : 'long2', v === 2 ? 4.2 : 3.4, 0.7, 0.4, other(f), v === 0 ? 1 : TONE);
    f.drums('great', 'great2', ['X.......X.....x.', 'X.....x.X.......', 'X.......X...x...'][v], bpm, v === 2 ? 0 : 2.6, T - 0.4, 0.3, 0.9, 0.15, 0.85);
    f.drums('war', 'war2', ['....x.......x.xx', '...x..x....x..x.', '......x.......xx'][v], bpm, T * 0.5, T - 0.2, 0.25, 0.7, 0.3, 0.85);
    f.put('host', T, 0.75, 0.75).put('long', T, 0.6, 0.8); return T;
  },
  // a slow dead march and one dry horn
  skeleton(f, v, p) {
    const T = 5.8 + 2.6 * p, bpm = [76, 70, 82][v];
    f.put('dry', v === 2 ? 1.8 : 0, 0.6, 0.35); if (v !== 0) f.put('dry', v === 1 ? 3.3 : 4.6, 0.55, 0.45, other(f), v === 1 ? TONE : 1);
    f.drums('field', 'field2', ['X...X...X...X.xx', 'X.......X...X...', 'X...x.x.X...x.x.'][v], bpm, v === 2 ? 0 : 1.9, T - 0.1, 0.3, 1, 0.15, 0.85);
    f.drums('great2', 'great', 'X.......X.......', bpm, T * 0.45, T - 0.5, 0.2, 0.6, 0.2, 0.7);
    f.put('dry', T, 0.6, 0.8).put('alp', T + 0.02, 0.5, 0.6); return T;
  },
  // a high horn very far away, a cymbal that rolls over; nothing marches
  imp(f, v, p) {
    const T = 5.4 + 1.8 * p;
    f.put('far', 0, 0.6, 0.12); f.put('far', [2.3, 2.9, 1.9][v], 0.55, 0.25, other(f), [TONE, 1, 1 / FOURTH][v]); if (v === 2) f.put('far', 3.9, 0.5, 0.35, 0, TONE);
    f.put('cym', T - 4.25, 0.75, 0.6, -f.side * 0.6); f.put('roll', T - 4.15, 0.5, 0.4);
    f.put('far', T, 0.6, 0.6).put('ram', T + 0.02, 0.45, 0.6, other(f)); return T;
  },
  // the slowest: one blow, nothing, one blow; the lowest horn there is
  ogre(f, v, p) {
    const T = 6.2 + 2.4 * p, gap = [2.6, 2.3, 2.9][v];
    f.put(v === 1 ? 'long2' : 'long', v === 2 ? 0.4 : 0, 0.8, 0.35, undefined, DOWN);
    for (let t = T - 0.15 * gap - gap, i = 0; t > 0.6; t -= gap, i++) { const k = 1 - i * 0.24; f.put(i % 2 ? 'great' : 'great2', t, 0.9 * k, 0.85 * k, undefined, 0.86); f.hits.push(t); if (v !== 0) f.put('great', t + (v === 1 ? 0.34 : 0.5), 0.45 * k, 0.8 * k, undefined, 0.9); }
    f.put(v === 1 ? 'long' : 'long2', T, 0.8, 0.8, undefined, DOWN).put('host', T, 0.6, 0.7, undefined, DOWN); return T;
  },
  // no horn: the ground shakes
  burrower(f, v, p) {
    const T = 5.6 + 2 * p;
    f.put('quake', Math.max(0, T - 5.4), 1, 0.6); if (T > 6.2) f.put('quake', 0, 0.45, 0.1, other(f), 1.15);
    const at = [[0.4, 1.9, 2.2, 3.7, 4.0, 5.0, 5.2, 5.4], [0.3, 1.5, 2.6, 3.5, 4.2, 4.75, 5.15, 5.45], [0.5, 0.75, 2.4, 2.65, 4.2, 4.45, 5.2, 5.45]][v];
    at.forEach((t, i) => f.put(i % 2 ? 'great2' : 'great', (t / 6) * T, 0.25 + i * 0.09, 0.15 + i * 0.1, (i % 2 ? 0.4 : -0.4), 0.82));
    f.drums('war', 'war2', 'xxxxxxxx', 140, T - 1.7, T - 0.25, 0.15, 0.6, 0.3, 0.8, 0.8); return T;
  },
  // frame drums that circle, a ram's horn over them
  shaman(f, v, p) {
    const T = 5.8 + 2.6 * p, bpm = [92, 84, 100][v];
    f.put('ram', v === 1 ? 2.2 : 0, 0.6, 0.3); f.put('ram', v === 1 ? 4.6 : 3.2, 0.55, 0.45, other(f), [1 / FOURTH, TONE, 1 / FOURTH][v]);
    f.drums('frame', 'frame2', ['X..x..x.X..xx.x.', 'X...x.x.X.x.x...', 'X.xX.xX.xX.xX.x.'][v], bpm, v === 1 ? 0 : 1.6, T - 0.1, 0.35, 1, 0.2, 0.9);
    f.drums('great2', 'great', 'X...............', bpm, T * 0.4, T - 0.8, 0.3, 0.55, 0.2, 0.7);
    f.put('ram', T, 0.55, 0.75).put('long2', T, 0.6, 0.6); return T;
  },
  // a horn that sinks, a gong of a drum, and the valley
  wraith(f, v, p) {
    const T = 5.8 + 1.8 * p;
    f.put(v === 1 ? 'alp' : 'ram', 0, 0.55, 0.1); f.put('ram', [2.6, 3, 2.2][v], 0.5, 0.2, other(f), [TONE, 1 / FOURTH, TONE][v]); f.put(v === 2 ? 'alp' : 'dry', [4.4, 5, 4][v], 0.4, 0.3, 0, v === 2 ? 1 : TONE);
    f.put('quake', T - 5.35, 0.45, 0.25).put('cym', T - 4.25, 0.35, 0.25); f.put('alp', T, 0.5, 0.45); return T;
  },
  // everything that is iron: short blasts on the beat of a march
  juggernaut(f, v, p) {
    const T = 8 + 2 * p, bpm = [64, 58, 70][v], bar = 240 / bpm;
    f.put('long', 0, 0.75, 0.3); f.put('iron', v === 2 ? 2.6 : 3.2, 0.6, 0.4, other(f)); if (v === 1) f.put('alp', 2, 0.45, 0.3, other(f));
    f.drums('great', 'great2', ['X.......X...X...', 'X.......X.......', 'X...X...X...X...'][v], bpm, 2.4, T - 1.4, 0.35, 0.95, 0.2, 0.85); f.drums('field', 'field2', 'x.xxx.xxx.xxxxxx', bpm, T * 0.45, T - 1.4, 0.2, 0.8, 0.25, 0.85);
    for (let t = T - 1.3 - bar, i = 0; i < 2 && t > 4.4; t -= bar, i++) f.put('iron', t, 0.7 - i * 0.15, 0.7 - i * 0.2, undefined, i ? TONE : 1);
    f.put('host', T, 0.85, 0.9).put('iron', T, 0.6, 1).put('long2', T, 0.6, 0.8); return T;
  },
  // all of it: a horn, the answer, the whole host, the roll, nothing at all, and the strike
  boss(f, v, p) {
    const T = 9.6 + 0.6 * p, o = other(f), bpm = [66, 72, 60][v];
    f.put('long', 0, 0.8, 0.25); f.put(['alp', 'long2', 'ram'][v] as Clip, 2.8, 0.65, 0.35, o); f.put('host', 4.2, 0.55, 0.45); f.put('long2', 4, 0.6, 0.5, -o, v === 1 ? 1 : TONE);
    f.drums('great', 'great2', ['X.......X.....x.', 'X.....x.X.......', 'X.......X...x...'][v], bpm, 3.4, T - 1.9, 0.3, 1, 0.15, 0.85); f.drums('war', 'war2', ['x.x.x.xxx.x.xxxx', 'x..xx.x.x..xx.xx', 'x.xxx.x.x.xxx.xx'][v], bpm, 5, T - 1.9, 0.2, 1, 0.25, 0.85);
    f.put('roll', T - 6, 0.9, 0.6).put('cym', T - 6.6, 0.35, 0.5); f.put('iron', T - 4.4, 0.6, 0.7, o, TONE);
    f.put('host', T, 0.95, 1).put('iron', T, 0.7, 1, -o).put('long', T, 0.7, 0.9).put('alp', T + 0.05, 0.4, 0.7, o); return T;
  },
};
/** by this one horn a force is known: it answers another host, and an early wave gets nothing else */
export const SIGN: Record<EnemyKind, { clip: Clip; rate: number; gain: number }> = {
  goblin: { clip: 'shrill', rate: 1, gain: 0.6 }, orc: { clip: 'long', rate: 1, gain: 0.8 }, skeleton: { clip: 'dry', rate: 1, gain: 0.65 }, imp: { clip: 'far', rate: 1, gain: 0.6 }, ogre: { clip: 'long2', rate: DOWN, gain: 0.85 },
  burrower: { clip: 'quake', rate: 1.1, gain: 0.9 }, shaman: { clip: 'ram', rate: 1, gain: 0.65 }, wraith: { clip: 'alp', rate: 1, gain: 0.6 }, juggernaut: { clip: 'iron', rate: 1, gain: 0.8 }, boss: { clip: 'long', rate: TONE, gain: 0.9 },
};

/** side: -1 left .. 1 right, of the leading force; side2 of the second */
export function score(c: Call, side = 0, side2 = 0): Score {
  const size = c.boss ? 1 : c.size, f = new Field(c.seed ^ 0x5bd1, side, size), T = HOSTS[c.host](f, c.variant, PACE[c.bars]);
  if (c.second && !c.boss) { const s = SIGN[c.second]; f.put(s.clip, T * 0.56, s.gain * 0.75, 0.4, side2 ? side2 * 0.8 : other(f), s.rate); } // the other force answers from its road
  if (size > 0.55 && c.host !== 'burrower' && c.host !== 'imp' && c.host !== 'wraith') f.put('host', T, 0.35 + 0.4 * size, 0.6, -side * 0.5, c.host === 'ogre' ? DOWN : 1); // the bigger the horde, the more throats
  for (let i = 0; i < c.marks; i++) f.put('timp', T - 0.26 * (c.marks - i), 0.5 + 0.1 * i, 0.8, 0.1); // champions: one, two or three strokes before the blow
  f.strike(T, c.host === 'wraith' || c.host === 'imp' ? 0.55 : 1);
  if (c.host === 'goblin') f.put('war', T + 0.2, 0.6, 0.9, 0.2, 1.1).put('war2', T + 0.4, 0.7, 0.9, -0.2, 1.1);
  return done(f, 2);
}
/** a wave called on the heels of the last: one horn and one blow, over the music */
export function sign(c: Call, side = 0): Score {
  const f = new Field(c.seed ^ 0x77, side, c.size), s = SIGN[c.host];
  f.put(s.clip, 0, s.gain, 0.55, undefined, s.rate); f.put('great', 0.02, 0.8, 0.8, undefined, c.host === 'ogre' ? 0.86 : 1); f.hits.push(0.02);
  return done(f, 1.6);
}
function done(f: Field, early: number): Score {
  const last = Math.max(...f.notes.map((n) => n.t + CLIPS[n.clip] / n.rate));
  return { notes: f.notes.sort((a, b) => a.t - b.t), end: last - early, length: last + 1.6, hits: f.hits.sort((a, b) => a - b) };
}
/** the recordings a call needs */
export const needs = (s: Score) => [...new Set(s.notes.map((n) => n.clip))];
