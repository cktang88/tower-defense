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
  /** worn, paler stones along the road's edge: marks the path where the road itself is dark (default: a dark kerb) */
  roadEdge?: number;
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
  /** fog tint on the mountain skirt beyond the board (darker shadow haze instead of pale fog) */
  farShadow: number;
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
    sunAzimuth: -2.75, sunElevation: 0.88, sunDisk: 0xfff0c8,
    sunColor: 0xffcf8a, sunIntensity: 3.7,
    hemiSky: 0x7f9ccc, hemiGround: 0x2e2618, hemiIntensity: 0.6,
    backColor: 0x6a88c0, backIntensity: 0.35,
    exposure: 1.0,
    fogColor: 0x9a9488, fogDensity: 0.0024,
    mistColor: 0xa6aeb0, mistDensity: 0.05,
    grassA: 0x4f6a2c, grassB: 0x6f7a36, grassDry: 0x8f8448, moss: 0x3c5a26,
    dirt: 0x6b5338, dirtDark: 0x3e3022,
    rock: 0x7d776c, rockDark: 0x4a4640, rockWarm: 0x8a7558,
    // dark, damp slate: foes clear 3:1 on it in their own colours (tools/lightrender/road-tone.mts)
    road: 0x4a3f34, roadDark: 0x2a2622, cobble: 0x4b5358, roadEdge: 0x857b69,
    snow: 0, snowColor: 0xc8d0da, peakSnow: 0.9, ash: 0, ashColor: 0x3a3634, lavaCracks: 0,
    abyssA: 0x140c2c, abyssB: 0x4a3a80, abyssIntensity: 0.6, farShadow: 0x2c2e38, lava: false, wallGlow: 0x3a3070,
    particle: 0xb49cff,
    torch: 0xff8a2b, rune: 0x7cffd0, portalA: 0x9cff6e, portalB: 0x2a0a4a,
    tuftA: 0x5a7a2c, tuftB: 0x9a9a48, tuftDensity: 1,
    leafA: 0x6a7a2a, leafB: 0xb07a2a, bark: 0x4a3626,
  },
  frost: {
    id: 'frost',
    skyZenith: 0x5a6f8c, skyHorizon: 0xd6dde6, skyGround: 0x7a8494,
    cloudColor: 0xe8ecf2, cloudShadow: 0x8090a8, cloudCover: 0.85,
    sunAzimuth: -2.6, sunElevation: 0.66, sunDisk: 0xfff4e0,
    sunColor: 0xfff0dc, sunIntensity: 2.5,
    hemiSky: 0x9ab4e0, hemiGround: 0x3a4250, hemiIntensity: 0.77,
    backColor: 0x8aa0d0, backIntensity: 0.3,
    exposure: 0.92,
    fogColor: 0xa4b2c4, fogDensity: 0.0030,
    mistColor: 0xc8d6e6, mistDensity: 0.05,
    grassA: 0x5a6650, grassB: 0x707a60, grassDry: 0x8a8a70, moss: 0x4a5848,
    dirt: 0x5a5048, dirtDark: 0x38343a,
    rock: 0x6f7682, rockDark: 0x3c4250, rockWarm: 0x6a6670,
    road: 0x6a625a, roadDark: 0x3c3a3e, cobble: 0x6c7078,
    snow: 0.85, snowColor: 0xc8d0da, peakSnow: 1, ash: 0, ashColor: 0x3a3634, lavaCracks: 0,
    abyssA: 0x0a1a30, abyssB: 0x4fc8f0, abyssIntensity: 0.75, farShadow: 0x22304a, lava: false, wallGlow: 0x3a90d0,
    particle: 0xd8f4ff,
    torch: 0xff9a3c, rune: 0x6fe8ff, portalA: 0x6fe8ff, portalB: 0x0a1a40,
    tuftA: 0x8a8a6a, tuftB: 0xb4ae86, tuftDensity: 0.2,
    leafA: 0xc89a3a, leafB: 0xe0c060, bark: 0x3e3630,
  },
  inferno: {
    id: 'inferno',
    skyZenith: 0x1a0a10, skyHorizon: 0xa8301a, skyGround: 0x2a0c08,
    cloudColor: 0x5a1e16, cloudShadow: 0x1a0a0c, cloudCover: 0.8,
    sunAzimuth: -2.7, sunElevation: 0.85, sunDisk: 0xff9050,
    sunColor: 0xff9a68, sunIntensity: 3.2,
    hemiSky: 0x56506a, hemiGround: 0x4a2a20, hemiIntensity: 1.15,
    backColor: 0x4a5cff, backIntensity: 0.4,
    exposure: 1.05,
    fogColor: 0x2a1614, fogDensity: 0.0032,
    mistColor: 0x3a2420, mistDensity: 0.04,
    grassA: 0x2a2928, grassB: 0x363432, grassDry: 0x403c38, moss: 0x222120,
    dirt: 0x3a3430, dirtDark: 0x1e1c1b,
    rock: 0x46423f, rockDark: 0x1e1d1e, rockWarm: 0x4e3e34,
    road: 0x7a6c60, roadDark: 0x3a3430, cobble: 0x766c64,
    snow: 0, snowColor: 0xe8eef5, peakSnow: 0, ash: 0.6, ashColor: 0x4a4846, lavaCracks: 1,
    abyssA: 0x2a0600, abyssB: 0xc0400c, abyssIntensity: 1.2, farShadow: 0x24181a, lava: true, wallGlow: 0xff4a10,
    particle: 0xff9a30,
    torch: 0xff6a20, rune: 0xff3a1a, portalA: 0xff4a10, portalB: 0x200404,
    tuftA: 0x4a3a2a, tuftB: 0x6a4a30, tuftDensity: 0.35,
    leafA: 0x2a201a, leafB: 0x3a2a20, bark: 0x1c1614,
  },
};
