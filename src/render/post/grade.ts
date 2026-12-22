// Colour grade + readability grade parameters per biome (art-bible §3.1/§3.2, research doc
// docs/research/readability-and-rendering.md). Two stages:
//  - scene grade (linear HDR, before bloom): background recedes (desaturated, slightly darker),
//    gameplay actors keep full colour, roads lift and get framed.
//  - display grade (after ACES, sRGB-encoded): lift / gamma / gain and a gentle S-curve.
import * as THREE from 'three/webgpu';
import type { BiomeId } from '../../sim/map';

export interface GradeStyle {
  /** shadow tint (sRGB hex), added to the toe as `lift` */
  shadow: number;
  lift: number;
  gamma: number;
  /** per-channel gain (display space) */
  gain: [number, number, number];
  /** S-curve amount 0..1 */
  contrast: number;
  /** background saturation and value multipliers (actors stay at 1) */
  bgSat: number;
  bgGain: number;
  /** actor saturation/value boost */
  actorSat: number;
  actorGain: number;
  /** road interior lift, shoulder darkening, edge line strength */
  roadLift: number;
  roadShoulder: number;
  roadLine: number;
  /** road line colour (sRGB hex) - a dark kerb on light ground, a warm-light kerb on dark ground */
  roadLineColor: number;
  /** distance haze: start/end metres and max amount */
  hazeNear: number;
  hazeFar: number;
  haze: number;
  /** AO strength */
  ao: number;
}

const base: GradeStyle = {
  shadow: 0x1c2a24, lift: 0.018, gamma: 1.0, gain: [1.02, 1.0, 0.97], contrast: 0.18,
  bgSat: 0.8, bgGain: 0.93, actorSat: 1.1, actorGain: 1.08,
  roadLift: 0.14, roadShoulder: 0.3, roadLine: 0.55, roadLineColor: 0x15110c,
  hazeNear: 150, hazeFar: 420, haze: 0.35, ao: 0.85,
};

export const GRADES: Record<BiomeId, GradeStyle> = {
  // a dark road between pale worn stones: no lift (it would eat the foes' contrast), and a light kerb line
  barrows: { ...base, bgSat: 1, bgGain: 0.9, lift: 0.028, actorGain: 1.15, roadLift: 0, roadLine: 0.08, roadLineColor: 0x8d8470 },
  frost: {
    ...base, shadow: 0x22304a, gain: [0.99, 1.0, 1.02], bgSat: 0.95, bgGain: 0.95,
    // dark slate between banks of snow needs no drawn line
    roadLift: 0, roadShoulder: 0.22, roadLine: 0, roadLineColor: 0x1a2030,
  },
  inferno: {
    ...base, gain: [1.0, 1.0, 1.0], bgSat: 0.96, bgGain: 1,
    // as in the Barrows: a dark road between pale worn stones
    roadLift: 0, roadLine: 0.08, roadLineColor: 0xb09470,
  },
};

export const toLinear = (hex: number) => new THREE.Color(hex); // three converts sRGB hex to linear working space
