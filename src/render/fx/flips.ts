// Written by tools/fxbake/bake.py: where each flipbook lies in the pictures, and how it is played. `view`, `look`: width of the
// picture and height of its middle, in units of the simulation; `ground`: the line of the ground in it, from below.
export const FLIPS = {
  blast: { x: 0.0, y: 0.0, cell: 0.09375, cols: 6, frames: 36, life: 1.8, power: 1.7, loop: false as boolean, view: 3.95, look: 0.76, ground: 0.3850 },
} as const;
export type FlipName = keyof typeof FLIPS;
