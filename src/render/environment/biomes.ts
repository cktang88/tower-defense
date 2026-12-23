// Per-biome look: palettes, lights, fog, sky and abyss. Hex values are sRGB (see art-bible §3.2/§4).
import type { BiomeId } from '../../sim/map';

export interface BiomeStyle {
  id: BiomeId;
  /** the hour this palette is lit at (hours.ts); none: the plain light below */
  hour?: import('./hours').Hour;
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
  /** what the ground's and the trees' colours are multiplied by under a cloud, and in the sun between them (linear) */
  clouded: [number, number, number];
  sunny: [number, number, number];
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
    sunAzimuth: -2.75, sunElevation: 0.66, sunDisk: 0xfff0c8, // low enough for long shadows
    sunColor: 0xffd598, sunIntensity: 6.6,
    hemiSky: 0x90b8ff, hemiGround: 0x84704a, hemiIntensity: 2.8, // the sky fills the shade: cliffs and foes there keep their shape
    backColor: 0x6a88c0, backIntensity: 0.35,
    exposure: 1.1,
    clouded: [0.64, 0.74, 0.92], sunny: [1.22, 1.12, 0.94],
    fogColor: 0x8ea2c0, fogDensity: 0.0016,
    mistColor: 0xa6aeb0, mistDensity: 0.05,
    grassA: 0x47582c, grassB: 0x5c6535, grassDry: 0x6a643f, moss: 0x374c28,
    dirt: 0x625646, dirtDark: 0x3d352b,
    rock: 0x70695c, rockDark: 0x4e4942, rockWarm: 0x73634c,
    // dark, damp slate: foes clear 3:1 on it in their own colours (tools/lightrender/road-tone.mts)
    road: 0x463f37, roadDark: 0x2a2724, cobble: 0x4d4b47, roadEdge: 0x857b69,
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
    sunAzimuth: -2.6, sunElevation: 0.58, sunDisk: 0xfff4e0,
    sunColor: 0xffe2b8, sunIntensity: 4.4,
    hemiSky: 0x9cc0ff, hemiGround: 0x6a7488, hemiIntensity: 1.7,
    backColor: 0x8aa0d0, backIntensity: 0.3,
    exposure: 1.25,
    clouded: [0.7, 0.81, 0.97], sunny: [1.06, 1.02, 0.97],
    fogColor: 0xa8bcd8, fogDensity: 0.0020,
    mistColor: 0xc8d6e6, mistDensity: 0.05,
    grassA: 0x5a584b, grassB: 0x6b6758, grassDry: 0x7a7464, moss: 0x4b4f40,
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
    // a sunlit volcanic canyon: clear warm sky, pale sandstone, a dark road, golden lava. Never night, never blood red.
    skyZenith: 0x4f86b8, skyHorizon: 0xffd9a0, skyGround: 0x8a6a4c,
    cloudColor: 0xfff0d8, cloudShadow: 0xb89a90, cloudCover: 0.4,
    sunAzimuth: -2.7, sunElevation: 0.7, sunDisk: 0xfff2d0,
    sunColor: 0xffdda8, sunIntensity: 5.2,
    hemiSky: 0xa4c8ff, hemiGround: 0x8a6e50, hemiIntensity: 1.8,
    backColor: 0x7aa0d8, backIntensity: 0.35,
    exposure: 1.2,
    clouded: [0.78, 0.82, 0.92], sunny: [1.08, 1.04, 0.98],
    fogColor: 0xd2c0ac, fogDensity: 0.0016,
    mistColor: 0xe0c4a0, mistDensity: 0.03,
    grassA: 0xa08562, grassB: 0xb0966f, grassDry: 0xc0a780, moss: 0x8c8048,
    dirt: 0xb08c62, dirtDark: 0x806248,
    rock: 0x9c7e64, rockDark: 0x5e4a40, rockWarm: 0xb08458,
    road: 0x4a4039, roadDark: 0x2c2724, cobble: 0x504b49, roadEdge: 0xb89a74,
    snow: 0, snowColor: 0xe8eef5, peakSnow: 0, ash: 0.15, ashColor: 0x94806a, lavaCracks: 0.35,
    abyssA: 0x5a2408, abyssB: 0xff9a28, abyssIntensity: 1.1, farShadow: 0x7a6250, lava: true, wallGlow: 0xffa040,
    particle: 0xffd070,
    torch: 0xffa040, rune: 0x5fe0d0, portalA: 0xffa830, portalB: 0x3a1a30,
    tuftA: 0x8a8040, tuftB: 0xb8a458, tuftDensity: 0.6,
    leafA: 0x7c8038, leafB: 0xb08a3a, bark: 0x5e4630,
  },
};
