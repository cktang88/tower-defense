// Written by tools/fxbake/bake.py: where each flipbook lies in the pictures, and how it is played. `view`, `look`: width of the
// picture and height of its middle, in units of the simulation; `ground`: the line of the ground in it, from below;
// `fit`: at 8 ages, how much of the picture is filled (half its width, lowest and highest line).
export const FLIPS = {
  blast: { x: 0.0, y: 0.0, cell: 0.09375, cols: 6, frames: 36, life: 1.8, power: 1.7, loop: false as boolean, view: 3.95, look: 0.76, ground: 0.3850, fit: [[0.289, 0.154, 0.69], [0.384, 0.074, 0.759], [0.467, 0.017, 0.801], [0.5, 0.0, 0.85], [0.5, 0.0, 0.897], [0.5, 0.0, 0.928], [0.5, 0.0, 0.96], [0.5, 0.0, 0.98]] },
  fire: { x: 0.5625, y: 0.0, cell: 0.0625, cols: 7, frames: 28, life: 1.2, power: 1, loop: true as boolean, view: 2.3, look: 0.86, ground: 0.1812, fit: [[0.267, 0.054, 0.946], [0.299, 0.052, 0.838], [0.301, 0.05, 0.872], [0.272, 0.064, 0.921], [0.267, 0.061, 0.963], [0.268, 0.068, 0.987], [0.268, 0.06, 0.971], [0.268, 0.052, 0.971]] },
  sheet: { x: 0.75, y: 0.5625, cell: 0.0625, cols: 4, frames: 28, life: 1.2, power: 1, loop: true as boolean, view: 3.5, look: 1.25, ground: 0.1955, fit: [[0.455, 0.107, 0.713], [0.464, 0.098, 0.714], [0.464, 0.098, 0.706], [0.473, 0.105, 0.762], [0.473, 0.113, 0.786], [0.464, 0.106, 0.785], [0.464, 0.106, 0.691], [0.455, 0.107, 0.705]] },
  puff: { x: 0.5625, y: 0.3125, cell: 0.0625, cols: 7, frames: 28, life: 1.4, power: 1.5, loop: false as boolean, view: 2.5, look: 0.85, ground: 0.2967, fit: [[0.313, 0.148, 0.743], [0.384, 0.085, 0.845], [0.429, 0.048, 0.905], [0.482, 0.026, 0.966], [0.5, 0.016, 0.992], [0.5, 0.007, 1.0], [0.5, 0.007, 1.0], [0.5, 0.024, 1.0]] },
  dust: { x: 0.0, y: 0.5625, cell: 0.09375, cols: 8, frames: 32, life: 1.5, power: 1.6, loop: false as boolean, view: 3.9, look: 0.3, ground: 0.4540, fit: [[0.337, 0.21, 0.743], [0.343, 0.199, 0.759], [0.354, 0.172, 0.787], [0.396, 0.135, 0.813], [0.443, 0.083, 0.829], [0.497, 0.04, 0.877], [0.5, 0.028, 0.889], [0.5, 0.028, 0.888]] },
} satisfies Record<string, { fit: number[][]; [k: string]: unknown }>;
export type FlipName = keyof typeof FLIPS;
