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
    id: 'fire', crystal: 0xff5a10, glow: 0xff7a22, glowI: 3.2,
    stone: 0x857669, stone2: 0x6c5f55, stoneRough: 0.9,
    trim: 0xc08a3c, trimRough: 0.35, trimMetal: 1,
    roof: 0x5c2a1f, roof2: 0x47201a, cloth: 0x8e1b1b,
  },
  frost: {
    id: 'frost', crystal: 0x5fd0ff, glow: 0x45c2ff, glowI: 2.6,
    stone: 0x939fab, stone2: 0x7a8794, stoneRough: 0.8,
    trim: 0xb6c2cf, trimRough: 0.3, trimMetal: 1,
    roof: 0x3d5a78, roof2: 0x31496a, cloth: 0x1e3a66,
  },
  lightning: {
    id: 'lightning', crystal: 0x9fb0ff, glow: 0x8c9cff, glowI: 3.0,
    stone: 0x7c776d, stone2: 0x66625a, stoneRough: 0.88,
    trim: 0xc0703a, trimRough: 0.32, trimMetal: 1,
    roof: 0x3b414d, roof2: 0x30353f, cloth: 0x26306e,
  },
  gravity: {
    id: 'gravity', crystal: 0x7a3cff, glow: 0x8a4dff, glowI: 3.4,
    stone: 0x433b4d, stone2: 0x342d3d, stoneRough: 0.42,
    trim: 0x34303c, trimRough: 0.4, trimMetal: 0.9,
    roof: 0x231d2c, roof2: 0x1b1722, cloth: 0x3a1d5a,
  },
  poison: {
    id: 'poison', crystal: 0x6cf03a, glow: 0x7dff4a, glowI: 2.8,
    stone: 0x6d7363, stone2: 0x575e50, stoneRough: 0.92,
    trim: 0x4d9a7e, trimRough: 0.5, trimMetal: 0.8,
    roof: 0x2e4232, roof2: 0x253628, cloth: 0x2e4a12,
  },
  arcane: {
    id: 'arcane', crystal: 0xff4df0, glow: 0xff4df0, glowI: 3.0,
    stone: 0x8f879b, stone2: 0x766f84, stoneRough: 0.8,
    trim: 0xc9c6d8, trimRough: 0.28, trimMetal: 1,
    roof: 0x3f2a58, roof2: 0x33224a, cloth: 0x5a1a5e,
  },
  gold: {
    id: 'gold', crystal: 0xffc23a, glow: 0xffd23f, glowI: 2.8,
    stone: 0xab9c7b, stone2: 0x948667, stoneRough: 0.85,
    trim: 0xe0aa3e, trimRough: 0.25, trimMetal: 1,
    roof: 0x6a2622, roof2: 0x561d1a, cloth: 0x7a1a1a,
  },
};

export const IRON = 0x2b2b30;
export const IRON_HI = 0x4a4a52;
export const WOOD = 0x5a3e2a;
export const WOOD_DK = 0x3f2b1e;
export const BRONZE = 0xa06a32;
export const GOLD = 0xd8a43a;
export const MORTAR = 0x231f1c;

export const elementColor = (e: ElementId) => ELEMENTS[e].color;
