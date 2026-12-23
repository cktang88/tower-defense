// Which painting of a battle stands behind a loading screen (load/screen.ts), and which ones take turns on the title (ui/gallery.ts).
import { PAINTINGS } from '../ui/paintings';

/** the 4K file only where the window has more than 2560 pixels to show */
export const widthsFor = (ws: readonly number[]): readonly number[] => (typeof innerWidth === 'number' && innerWidth * devicePixelRatio > 2560 ? ws : ws.filter((w) => w <= 2560));
export const battlePictures = (): string[] => Object.keys(PAINTINGS).filter((n) => n.startsWith('battle-')).map((n) => n.slice(7));

/** the picture for a loading screen: a battle's own, or for a siege one that fits its land, another every run */
export function loadingPicture(level: string | undefined, biome: string, seed: number): string | undefined {
  const have = battlePictures(); if (level) return have.includes(level) ? level : undefined;
  const fit = (LANDS[biome] ?? LANDS.barrows).filter((n) => have.includes(n));
  return fit.length ? fit[Math.abs(seed) % fit.length] : undefined;
}
const LANDS: Record<string, string[]> = { barrows: ['light', 'wings', 'hand', 'tide', 'lean', 'drop', 'fronts'], frost: ['winter'], inferno: ['warlord', 'shelf'] };
