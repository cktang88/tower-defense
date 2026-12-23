// The game's tone curve on the CPU, for tools that read a render target back.
import { film } from '../../src/render/environment/hours.ts';
const enc = (v: number) => Math.round(255 * Math.min(1, Math.max(0, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)));
/** three's ACESFilmicToneMapping at exposure `e`, then sRGB */
export function aces(r: number, g: number, b: number, e: number, out: number[]) {
  // a land lit at an hour of its own has the paintings' curve; examples/environment.mts says how far it is opened
  const own = Number(process.env.LR_FILM ?? 0); if (own) { out[0] = enc(film(r * own)); out[1] = enc(film(g * own)); out[2] = enc(film(b * own)); return; }
  const k = e / 0.6; r *= k; g *= k; b *= k;
  const f = (v: number) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081);
  const x = f(0.59719 * r + 0.35458 * g + 0.04823 * b), y = f(0.076 * r + 0.90834 * g + 0.01566 * b), z = f(0.0284 * r + 0.13383 * g + 0.83777 * b);
  out[0] = enc(1.60475 * x - 0.53108 * y - 0.07367 * z); out[1] = enc(-0.10208 * x + 1.10813 * y - 0.00605 * z); out[2] = enc(-0.00327 * x - 0.07276 * y + 1.07602 * z);
}
