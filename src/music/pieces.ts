// The soundtrack: twelve orchestral pieces by Lennart Hassels (CC BY 4.0), cut by tools/music/bake.py, and what plays when.
// Everything counts in bars of the piece as it was published; the tempos are measured (docs/research/music.md, section 10).

interface FileDef { bpm: number; beats: number; /** the bar the file begins with */ first: number }
export const FILES = {
  'musica-immortalium': { bpm: 105, beats: 3, first: 0 },
  'these-forlorn-lands': { bpm: 92, beats: 4, first: 0 },
  'the-ragged-coast': { bpm: 110, beats: 4, first: 0 },
  'ancestries-origins': { bpm: 92, beats: 3, first: 0 },
  'the-iron-vow': { bpm: 136, beats: 4, first: 0 },
  caravan: { bpm: 88, beats: 4, first: 0 },
  'ancient-monolith': { bpm: 115, beats: 4, first: 24 },
  'ancient-monolith-calm': { bpm: 115, beats: 4, first: 0 },
  'the-broken': { bpm: 140, beats: 4, first: 9 },
  'false-overseer': { bpm: 105, beats: 4, first: 0 },
  betrayal: { bpm: 132, beats: 4, first: 0 },
  'new-beginnings': { bpm: 115, beats: 4, first: 0 },
  'safe-haven': { bpm: 120, beats: 4, first: 72 },
} satisfies Record<string, FileDef>;
export type FileId = keyof typeof FILES;

/** where the first beat of a file lies: the sound's own attack and what the MP3 coder puts in front */
const LEAD = 0.055;
export const barOf = (f: FileId) => (60 / FILES[f].bpm) * FILES[f].beats;
/** second of the file at which a bar begins */
export const at = (f: FileId, bar: number) => LEAD + (bar - FILES[f].first) * barOf(f);

export interface Part {
  file: FileId;
  /** bar at which it begins the first time */
  enter: number;
  /** last bar + 1; from there back to `back`, over `blend` seconds, or on to the next part of the scene */
  end: number; back?: number; blend?: number;
}
export const PARTS = {
  title: { file: 'musica-immortalium', enter: 0, end: 112, back: 18, blend: 1.7 },
  forlorn: { file: 'these-forlorn-lands', enter: 0, end: 44 },
  coast: { file: 'the-ragged-coast', enter: 0, end: 78 },
  ancestries: { file: 'ancestries-origins', enter: 0, end: 64 },
  vow: { file: 'the-iron-vow', enter: 0, end: 72 },
  vowEnd: { file: 'the-iron-vow', enter: 72, end: 100 },
  caravan: { file: 'caravan', enter: 0, end: 70, back: 14, blend: 0.4 },
  monolith: { file: 'ancient-monolith', enter: 24, end: 107, back: 44, blend: 1.4 },
  monolithCalm: { file: 'ancient-monolith-calm', enter: 0, end: 20, back: 2, blend: 1.4 },
  broken: { file: 'the-broken', enter: 9, end: 116, back: 12, blend: 1.2 },
  overseer: { file: 'false-overseer', enter: 0, end: 41, back: 17, blend: 2 },
  betrayal: { file: 'betrayal', enter: 0, end: 71, back: 23, blend: 1 },
  beginnings: { file: 'new-beginnings', enter: 0, end: 59, back: 5, blend: 1.6 },
  /** the end of the same piece, in D major */
  beginningsDawn: { file: 'new-beginnings', enter: 48, end: 59, back: 32, blend: 1.6 },
  haven: { file: 'safe-haven', enter: 72, end: 93 },
} satisfies Record<string, Part>;
export type PartId = keyof typeof PARTS;
export const part = (p: PartId): Part => PARTS[p];

export type Scene =
  | 'title' | 'map' | 'guide' | 'forge' | 'barrows' | 'frost' | 'inferno'
  | 'light' | 'heavy' | 'last' | 'boss' | 'warlord' | 'victory' | 'defeat';

export interface Cue {
  /** played one after another; a part with `back` stays */
  parts: readonly PartId[];
  /** loudness in LUFS with the slider where it stands at first; in battle 1 to 2 dB of it go with the low end */
  lufs: number;
  /** comes at once (on the next bar) and does not wait for the last scene to have had its time */
  now?: true;
  /** begins at its first bar every time instead of going on where it stopped */
  fresh?: true;
  /** a battle: the low end makes room for cannon and meteor */
  battle?: true;
  /** seconds the player must have been there before the music follows */
  settle?: number;
  /** the crossfade into it, in seconds */
  blend: number;
}
export const CUES: Record<Scene, Cue> = {
  title: { parts: ['title'], lufs: -21, now: true, blend: 2.5 },
  map: { parts: ['beginnings'], lufs: -23, settle: 1.5, blend: 2.5 },
  guide: { parts: ['ancestries', 'vow'], lufs: -28, settle: 4, blend: 3 },
  forge: { parts: ['beginnings'], lufs: -24, settle: 6, blend: 2.5 },
  barrows: { parts: ['forlorn', 'coast'], lufs: -24, blend: 3 },
  frost: { parts: ['ancestries', 'vow'], lufs: -24, blend: 3 },
  inferno: { parts: ['caravan'], lufs: -24, blend: 3 },
  light: { parts: ['monolith'], lufs: -17.5, battle: true, blend: 1.5 },
  heavy: { parts: ['broken'], lufs: -18.5, battle: true, settle: 2, blend: 1.5 },
  last: { parts: ['monolithCalm'], lufs: -22, battle: true, settle: 2, blend: 2.5 },
  boss: { parts: ['overseer'], lufs: -17.5, now: true, fresh: true, battle: true, blend: 1 },
  warlord: { parts: ['betrayal'], lufs: -17, now: true, fresh: true, battle: true, blend: 1 },
  victory: { parts: ['haven', 'beginningsDawn'], lufs: -20, now: true, fresh: true, blend: 1.5 },
  defeat: { parts: ['vowEnd'], lufs: -21, now: true, fresh: true, blend: 2 },
};
/** every file comes out of the bake at this loudness */
export const FILE_LUFS = -16.4;
