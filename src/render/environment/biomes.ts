// Per-biome look: palettes, lights, fog, sky and abyss. Hex values are sRGB (see art-bible §3.2/§4).
import type { BiomeId } from '../../sim/map';

export interface BiomeStyle {
  id: BiomeId;
  // sky
  skyZenith: number;
  skyHorizon: number;
  skyGround: number;
  cloudColor: number;
  cloudShadow: number;
  cloudCover: number; // 0..1
  sunAzimuth: number; // radians, 0 = +x, PI/2 = +z (towards camera)
  sunElevation: number; // radians
  sunDisk: number; // visible disk colour
  // lights
  sunColor: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  backColor: number; // weak counter light (no shadow)
  backIntensity: number;
  exposure: number;
  // fog
  fogColor: number;
  fogDensity: number;
  mistColor: number; // low height-fog tint
  mistDensity: number;
  // ground
  grassA: number;
  grassB: number;
  grassDry: number;
  moss: number;
  dirt: number;
  dirtDark: number;
  rock: number;
  rockDark: number;
  rockWarm: number;
  road: number;
  roadDark: number;
  cobble: number;
  snow: number; // ground snow cover 0..1
  snowColor: number;
  peakSnow: number; // snow caps on mountains 0..1
  ash: number; // ash cover 0..1
  ashColor: number;
  lavaCracks: number; // 0..1 emissive cracks in the ground
  // abyss
  abyssA: number; // deep colour
  abyssB: number; // bright glow
  abyssIntensity: number;
  lava: boolean;
  wallGlow: number; // emissive glow colour on gorge walls
  particle: number; // rising mist / embers colour
  // magic & fire
  torch: number;
  rune: number;
  portalA: number;
  portalB: number;
  // grass tufts
  tuftA: number;
  tuftB: number;
  tuftDensity: number;
  // foliage
  leafA: number;
  leafB: number;
  bark: number;
}

export const BIOMES: Record<BiomeId, BiomeStyle> = {
  barrows: {
    id: 'barrows',
    skyZenith: 0x3d5a7a, skyHorizon: 0xf0b779, skyGround: 0x40382c,
    cloudColor: 0xffd9a8, cloudShadow: 0x6b5d68, cloudCover: 0.55,
    sunAzimuth: -2.75, sunElevation: 0.75, sunDisk: 0xfff0c8,
    sunColor: 0xffd59a, sunIntensity: 3.1,
    hemiSky: 0x8fa6c8, hemiGround: 0x3a3020, hemiIntensity: 0.85,
    backColor: 0x6a88c0, backIntensity: 0.35,
    exposure: 1.0,
    fogColor: 0x9a9488, fogDensity: 0.0024,
    mistColor: 0x9aa8a8, mistDensity: 0.035,
    grassA: 0x4f6a2c, grassB: 0x6f7a36, grassDry: 0x8f8448, moss: 0x3c5a26,
    dirt: 0x6b5338, dirtDark: 0x3e3022,
    rock: 0x7d776c, rockDark: 0x4a4640, rockWarm: 0x8a7558,
    road: 0x8f7a5a, roadDark: 0x5c4b36, cobble: 0x8e8578,
    snow: 0, snowColor: 0xe8eef5, peakSnow: 0.35, ash: 0, ashColor: 0x3a3634, lavaCracks: 0,
    abyssA: 0x140c2c, abyssB: 0x7a4cf0, abyssIntensity: 1.35, lava: false, wallGlow: 0x5a3cc0,
    particle: 0xb49cff,
    torch: 0xff8a2b, rune: 0x7cffd0, portalA: 0x9cff6e, portalB: 0x2a0a4a,
    tuftA: 0x5a7a2c, tuftB: 0x9a9a48, tuftDensity: 1,
    leafA: 0x6a7a2a, leafB: 0xb07a2a, bark: 0x4a3626,
  },
  frost: {
    id: 'frost',
    skyZenith: 0x5a6f8c, skyHorizon: 0xd6dde6, skyGround: 0x7a8494,
    cloudColor: 0xe8ecf2, cloudShadow: 0x8090a8, cloudCover: 0.85,
    sunAzimuth: -2.6, sunElevation: 0.52, sunDisk: 0xfff4e0,
    sunColor: 0xdfe8ff, sunIntensity: 2.4,
    hemiSky: 0xb4c8e6, hemiGround: 0x485060, hemiIntensity: 1.1,
    backColor: 0x8aa0d0, backIntensity: 0.3,
    exposure: 0.92,
    fogColor: 0xa4b2c4, fogDensity: 0.0030,
    mistColor: 0xc8d6e6, mistDensity: 0.05,
    grassA: 0x5a6650, grassB: 0x707a60, grassDry: 0x8a8a70, moss: 0x4a5848,
    dirt: 0x5a5048, dirtDark: 0x38343a,
    rock: 0x6f7682, rockDark: 0x3c4250, rockWarm: 0x6a6670,
    road: 0x6a625a, roadDark: 0x3c3a3e, cobble: 0x6c7078,
    snow: 0.85, snowColor: 0xeef4fb, peakSnow: 1, ash: 0, ashColor: 0x3a3634, lavaCracks: 0,
    abyssA: 0x0a1a30, abyssB: 0x4fc8f0, abyssIntensity: 1.5, lava: false, wallGlow: 0x3a90d0,
    particle: 0xd8f4ff,
    torch: 0xff9a3c, rune: 0x6fe8ff, portalA: 0x6fe8ff, portalB: 0x0a1a40,
    tuftA: 0x8a8a6a, tuftB: 0xb4ae86, tuftDensity: 0.2,
    leafA: 0xc89a3a, leafB: 0xe0c060, bark: 0x3e3630,
  },
  inferno: {
    id: 'inferno',
    skyZenith: 0x1a0a10, skyHorizon: 0xa8301a, skyGround: 0x2a0c08,
    cloudColor: 0x5a1e16, cloudShadow: 0x1a0a0c, cloudCover: 0.8,
    sunAzimuth: -2.7, sunElevation: 0.58, sunDisk: 0xff9050,
    sunColor: 0xff7a40, sunIntensity: 3.4,
    hemiSky: 0x7a4050, hemiGround: 0x8a3410, hemiIntensity: 1.25,
    backColor: 0x4a5cff, backIntensity: 0.4,
    exposure: 1.05,
    fogColor: 0x4a1a12, fogDensity: 0.0032,
    mistColor: 0x5a1c10, mistDensity: 0.04,
    grassA: 0x4a3e32, grassB: 0x5a4636, grassDry: 0x6a523a, moss: 0x3a322a,
    dirt: 0x4e382a, dirtDark: 0x2a1e18,
    rock: 0x5a4c48, rockDark: 0x2a2224, rockWarm: 0x6a4432,
    road: 0x8a6a52, roadDark: 0x45322a, cobble: 0x7a6a60,
    snow: 0, snowColor: 0xe8eef5, peakSnow: 0, ash: 0.6, ashColor: 0x6a605c, lavaCracks: 1,
    abyssA: 0x3a0800, abyssB: 0xff6a10, abyssIntensity: 3.0, lava: true, wallGlow: 0xff4a10,
    particle: 0xff9a30,
    torch: 0xff6a20, rune: 0xff3a1a, portalA: 0xff4a10, portalB: 0x200404,
    tuftA: 0x4a3a2a, tuftB: 0x6a4a30, tuftDensity: 0.35,
    leafA: 0x2a201a, leafB: 0x3a2a20, bark: 0x1c1614,
  },
};
