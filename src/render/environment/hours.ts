// The hour of the day a battle is fought at: where the sun stands, what colour its light, the sky, the clouds and the air have, and the
// film curve. The numbers are those of the battle paintings (tools/keyart/battles.py and paint_battles.py), so that the game looks like them.
// `?mood=0` in the address: the plain light of biomes.ts, to compare.
import { Color } from 'three/webgpu';
import type { BiomeId } from '../../sim/map';
import type { BiomeStyle } from './biomes';

export interface Hour {
  /** where the sun stands: right (+) or left of straight ahead, ahead, up */
  sun: [number, number, number]; sunColor: number; sunIntensity: number;
  /** light from the open sky */
  sky: number; skyIntensity: number;
  /** sky: low, high, round the sun; clouds: lit side, shade, cover 0..1 */
  low: number; high: number; disc: number; cloudLit: number; cloudDim: number; cover: number;
  /** air: its colour, its colour towards the sun, how thick */
  cool: number; warm: number; thick: number;
  exposure: number;
  /** how much brighter the picture gets looking straight down: less over pale land */
  eye: number;
}
/** the sun may not stand as low as in the paintings: seen from above the whole land would lie in the shade of its own hills */
const LOWEST = 0.38;

export const HOURS = {
  light: { sun: [0.55, 1, 0.16], sunColor: 0xffd4a0, sunIntensity: 9, sky: 0x94a4b2, skyIntensity: 2.6, low: 0xe8b685, high: 0x5f8ea3, disc: 0xffd592, cloudLit: 0xffdcab, cloudDim: 0x8197a5, cover: 0.48, cool: 0x93a9b2, warm: 0xffcb90, thick: 1, exposure: 1.5, eye: 0.4 },
  wings: { sun: [-0.5, 1, 0.45], sunColor: 0xcfdff0, sunIntensity: 4.5, sky: 0x8a9cb0, skyIntensity: 2.8, low: 0x93a5ac, high: 0x3d5561, disc: 0xcfdde0, cloudLit: 0xb9c8ce, cloudDim: 0x4a5a64, cover: 0.72, cool: 0x7d9098, warm: 0xb4c3c8, thick: 0.9, exposure: 1.7, eye: 0.4 },
  shelf: { sun: [-0.6, 1, 0.1], sunColor: 0xffca9e, sunIntensity: 8.5, sky: 0x93a3b4, skyIntensity: 3.4, low: 0xd98a55, high: 0x46626f, disc: 0xffb469, cloudLit: 0xffb27a, cloudDim: 0x5b6870, cover: 0.6, cool: 0x7b8a90, warm: 0xf0a065, thick: 0.9, exposure: 1.7, eye: 0.4 },
  tide: { sun: [-0.35, 1, 0.22], sunColor: 0xffdfb0, sunIntensity: 8.5, sky: 0x96a2aa, skyIntensity: 2.7, low: 0xecc890, high: 0x6b929d, disc: 0xffe3a6, cloudLit: 0xffe6ba, cloudDim: 0x8a9aa0, cover: 0.52, cool: 0x9cabaa, warm: 0xffd9a0, thick: 0.8, exposure: 1.5, eye: 0.4 },
  lean: { sun: [0.45, 1, 0.12], sunColor: 0xffd4a8, sunIntensity: 8.5, sky: 0x9aa2aa, skyIntensity: 3, low: 0xe6ab66, high: 0x8a9490, disc: 0xffcb80, cloudLit: 0xffd29a, cloudDim: 0x93897c, cover: 0.44, cool: 0xb3a287, warm: 0xf7bd7c, thick: 1, exposure: 1.4, eye: 0.4 },
  winter: { sun: [-0.5, 1, 0.18], sunColor: 0xffe8cc, sunIntensity: 5, sky: 0xa2b4c8, skyIntensity: 3, low: 0xe3cbb8, high: 0x7599b3, disc: 0xffe4c4, cloudLit: 0xfff0e0, cloudDim: 0x93a8bb, cover: 0.58, cool: 0xb6c6d4, warm: 0xf6dcc6, thick: 1.1, exposure: 1.15, eye: 0.15 },
  drop: { sun: [0.35, 1, 0.2], sunColor: 0xffd8ac, sunIntensity: 8.5, sky: 0x92a2ae, skyIntensity: 2.6, low: 0xe5b88a, high: 0x5e8798, disc: 0xffd9a0, cloudLit: 0xffe0b6, cloudDim: 0x7f949f, cover: 0.5, cool: 0x98abb0, warm: 0xffd2a0, thick: 1.3, exposure: 1.5, eye: 0.4 },
  // the burning sky, over pale sandstone: a glowing evening, never a dark one
  warlord: { sun: [0.3, 1, 0.1], sunColor: 0xffcfa0, sunIntensity: 7, sky: 0xb0b4bc, skyIntensity: 2.4, low: 0xf0a866, high: 0x6f95a8, disc: 0xffcf80, cloudLit: 0xffd09a, cloudDim: 0x9a8a88, cover: 0.5, cool: 0xb4a498, warm: 0xffc078, thick: 0.8, exposure: 1.3, eye: 0.05 },
} satisfies Record<string, Hour>;
export type HourId = keyof typeof HOURS;

/** the paintings' film curve, colour by colour (three's ACES turns amber pale and lets it run into red); `x` with the exposure in it. On the graphics card: post/film.ts */
export const FILM = 0.72;
export const film = (x: number): number => Math.min(1, Math.max(0, (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)));
/** 0..1: how much the camera looks down. `back`: the height part of its own z axis */
export const lookingDown = (back: number): number => { const d = Math.min(1, Math.max(0, (back - 0.25) / 0.5)); return d * d * (3 - 2 * d); };
/** the eye gets used to it: looking down on the shaded land it opens, against the bright sky it closes */
export const opened = (h: Hour, down: number): number => h.exposure * FILM * (1 + h.eye * down);

const flag = (): string | null => { try { return new URLSearchParams(location.search).get('mood'); } catch { return null; } };
/** the hour each map has in the first act, in the order of the maps */
const FIRST: HourId[] = ['shelf', 'light', 'tide', 'wings', 'lean', 'drop', 'light', 'tide'];
let picked: HourId | null = null;
/** a battle of the campaign brings its own hour; null: by the map */
export function pickHour(id: string | null | undefined): void { picked = id && id in HOURS ? id as HourId : null; }
/** null: no hours at all, the plain light */
export function hourOf(biome: BiomeId, layout: number): Hour | null {
  const f = flag(); if (f === '0') return null;
  if (f && f in HOURS) return HOURS[f as HourId];
  return HOURS[picked ?? (biome === 'frost' ? 'winter' : biome === 'inferno' ? 'warlord' : FIRST[layout % FIRST.length])];
}

/** a land's palette in the light of an hour */
export function atHour(S: BiomeStyle, h: Hour | null): BiomeStyle {
  if (!h) return S;
  const [x, z, y] = h.sun, dim = (c: number): number => new Color(c).multiplyScalar(0.72).getHex(), deep = (k: number): number => new Color(h.cool).multiplyScalar(k).getHex();
  return {
    ...S, hour: h, sunAzimuth: Math.atan2(-z, x), sunElevation: Math.max(LOWEST, Math.atan2(y, Math.hypot(x, z))), sunColor: h.sunColor, sunIntensity: h.sunIntensity, sunDisk: h.disc,
    hemiSky: h.sky, hemiIntensity: h.skyIntensity, exposure: h.exposure, skyHorizon: h.low, skyZenith: h.high, cloudColor: h.cloudLit, cloudShadow: h.cloudDim, cloudCover: h.cover,
    fogColor: h.cool, mistColor: h.cool, farShadow: h.cool, fogDensity: S.fogDensity * 0.4,
    ...(S.id === 'barrows' ? { dirt: dim(S.dirt), dirtDark: dim(S.dirtDark), rock: dim(0x68645c), rockDark: dim(0x403d38), rockWarm: dim(0x655a49) } : {}), // bare slopes that face the sun would be the brightest thing in the land
    ...(S.lava ? {} : { abyssA: deep(0.22), abyssB: deep(0.07) }), // the gorge fills with this air, not with a colour of its own
  };
}
