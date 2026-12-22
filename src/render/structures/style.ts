// Palettes: element → stone / trim metal / roof / crystal / banner colours.
import type { ElementId } from '../../sim/components';
import { ELEMENTS } from '../../sim/components';

export interface ElementStyle {
  id: ElementId;
  crystal: number; // crystal albedo
  glow: number; // emissive colour
  glowI: number; // emissive strength for crystals
  stone: number; stone2: number; stoneRough: number;
  trim: number; trimRough: number; trimMetal: number;
  roof: number; roof2: number;
  cloth: number;
}

export const STYLE: Record<ElementId, ElementStyle> = {
  fire: {
    id: 'fire', crystal: 0xff5a10, glow: 0xff7a22, glowI: 2.8,
    stone: 0x7c7468, stone2: 0x665f56, stoneRough: 0.85,
    trim: 0xc08a3c, trimRough: 0.35, trimMetal: 1,
    roof: 0x6e4034, roof2: 0x5a352c, cloth: 0x8e1b1b,
  },
  frost: {
    id: 'frost', crystal: 0x5fd0ff, glow: 0x45c2ff, glowI: 2.6,
    stone: 0x7a7a78, stone2: 0x65676a, stoneRough: 0.85,
    trim: 0xb6c2cf, trimRough: 0.3, trimMetal: 1,
    roof: 0x4f6a84, roof2: 0x445c74, cloth: 0x1e3a66,
  },
  lightning: {
    id: 'lightning', crystal: 0x7f9bff, glow: 0x5f86ff, glowI: 2.6,
    stone: 0x7a7468, stone2: 0x645f57, stoneRough: 0.85,
    trim: 0xc0703a, trimRough: 0.32, trimMetal: 1,
    roof: 0x4e5360, roof2: 0x444955, cloth: 0x26306e,
  },
  gravity: {
    id: 'gravity', crystal: 0x7a3cff, glow: 0x8a4dff, glowI: 3.0,
    stone: 0x4e4a50, stone2: 0x3e3a42, stoneRough: 0.7,
    trim: 0x34303c, trimRough: 0.4, trimMetal: 0.9,
    roof: 0x3e3648, roof2: 0x352e3e, cloth: 0x3a1d5a,
  },
  poison: {
    id: 'poison', crystal: 0x6cf03a, glow: 0x7dff4a, glowI: 2.8,
    stone: 0x767465, stone2: 0x605f53, stoneRough: 0.88,
    trim: 0x4d9a7e, trimRough: 0.5, trimMetal: 0.8,
    roof: 0x435745, roof2: 0x3a4c3c, cloth: 0x2e4a12,
  },
  arcane: {
    id: 'arcane', crystal: 0xff4df0, glow: 0xff4df0, glowI: 3.0,
    stone: 0x7a7470, stone2: 0x65605e, stoneRough: 0.85,
    trim: 0xc9c6d8, trimRough: 0.28, trimMetal: 1,
    roof: 0x533d6a, roof2: 0x47345c, cloth: 0x5a1a5e,
  },
  gold: {
    id: 'gold', crystal: 0xffc23a, glow: 0xffd23f, glowI: 2.8,
    stone: 0x7a7468, stone2: 0x645f57, stoneRough: 0.85,
    trim: 0xe0aa3e, trimRough: 0.25, trimMetal: 1,
    roof: 0x7a3a34, roof2: 0x66302b, cloth: 0x7a1a1a,
  },
};

export const IRON = 0x2b2b30;
export const IRON_HI = 0x4a4a52;
/** guns seen from above: barrel against turntable at least 3:1 (tests/muzzle.test.ts) */
export const GUN_STEEL = 0xbcc4d0, GUN_BRONZE = 0xd9a45c, GUN_TABLE = 0x6b4d33;
export const WOOD = 0x5a3e2a;
export const WOOD_DK = 0x3f2b1e;
export const BRONZE = 0xa06a32;
export const GOLD = 0xd8a43a;
export const MORTAR = 0x231f1c;

export const elementColor = (e: ElementId) => ELEMENTS[e].color;
