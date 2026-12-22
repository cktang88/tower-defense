// The heatmap's colours: blue, pale yellow, orange-red. Safe for the common kinds of colour blindness, and the number on the
// badge says the same without any colour. One list for the legend (CSS) and the board (render/heat.ts).
export const HEAT: readonly (readonly [number, number, number])[] = [[0x2c, 0x6f, 0xd8], [0x7f, 0xc4, 0xe8], [0xf6, 0xe7, 0x9a], [0xf9, 0x9a, 0x3c], [0xe0, 0x3a, 0x1c]];
export const HEAT_CSS = `linear-gradient(90deg, ${HEAT.map((c) => `rgb(${c.join()})`).join(', ')})`;
/** 0 cool .. 1 hot, as sRGB 0..1 */
export function heatColour(x: number): [number, number, number] {
  const p = Math.max(0, Math.min(1, x)) * (HEAT.length - 1), k = Math.min(HEAT.length - 2, Math.floor(p)), f = p - k;
  return [0, 1, 2].map((c) => (HEAT[k][c] + (HEAT[k + 1][c] - HEAT[k][c]) * f) / 255) as [number, number, number];
}
