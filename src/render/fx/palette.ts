// Per-element VFX palette (docs/research/art-bible.md §7): white-hot core, coloured body, dark edge.
// Colours are linear-ish RGB triplets in 0..1 (shaders multiply them into HDR).
import type { ElementId } from '../../sim/components';

export type RGB = [number, number, number];

const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
/** sRGB hex -> linear RGB (shaders work in linear space; the renderer encodes to sRGB at output) */
export const hex = (h: number): RGB => [lin(((h >> 16) & 255) / 255), lin(((h >> 8) & 255) / 255), lin((h & 255) / 255)];

export interface ElementLook {
  core: RGB;
  body: RGB;
  edge: RGB;
  /** secondary accent used for sparks / prismatic variation */
  accent: RGB;
  /** smoke / residue colour for alpha particles */
  smoke: RGB;
  /** UI / damage-number colour (CSS) */
  css: string;
}

/** sRGB 0..1 triplet -> linear */
export const srgb = (r: number, g: number, b: number): RGB => [lin(r), lin(g), lin(b)];

export const LOOK: Record<ElementId, ElementLook> = {
  fire: { core: hex(0xfff4c0), body: hex(0xff7a1e), edge: hex(0x8e1b1b), accent: hex(0xffc04a), smoke: hex(0x1a1214), css: '#FF7A1E' },
  frost: { core: hex(0xffffff), body: hex(0x7fd8ff), edge: hex(0x2a5a8a), accent: hex(0xd6f4ff), smoke: hex(0xbfe6ff), css: '#7FD8FF' },
  lightning: { core: hex(0xffffff), body: hex(0xf4f06a), edge: hex(0x6a7cff), accent: hex(0xb8c8ff), smoke: hex(0x30344a), css: '#F4F06A' },
  gravity: { core: hex(0x12081f), body: hex(0x6a3cff), edge: hex(0xc46bff), accent: hex(0x9a7bff), smoke: hex(0x0c0614), css: '#8A6BFF' },
  poison: { core: hex(0xd8ff9a), body: hex(0x8ce03c), edge: hex(0x2e4a12), accent: hex(0xc8ff6a), smoke: hex(0x3c5a18), css: '#8CE03C' },
  arcane: { core: hex(0xffffff), body: hex(0xc46bff), edge: hex(0x3a1a6a), accent: hex(0xff6be8), smoke: hex(0x24103a), css: '#C46BFF' },
  gold: { core: hex(0xfff8d0), body: hex(0xffc93c), edge: hex(0x8a5a10), accent: hex(0xfff1a8), smoke: hex(0x5a4010), css: '#FFC93C' },
};

/** rollshade element names for our elements */
export const ROLLSHADE_ELEMENT: Record<ElementId, string> = {
  fire: 'fire', frost: 'ice', lightning: 'thunder', gravity: 'dark', poison: 'poison', arcane: 'arcane', gold: 'light',
};

export const ELEMENT_INDEX: Record<ElementId, number> = { fire: 0, frost: 1, lightning: 2, gravity: 3, poison: 4, arcane: 5, gold: 6 };
