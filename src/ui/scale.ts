// How large the whole interface is drawn: the size the player chose, fitted to the screen.

/** the smallest screen the panels are laid out for, in their own pixels (1280 x 720 at 130%) */
export const ROOM = { w: 984, h: 553 };

/**
 * Zoom of the interface layer. A phone held sideways gets everything smaller instead of panels over each other;
 * a very large screen (4K shown at 1:1) gets everything larger, or the words would be a few millimetres high.
 */
export function fitZoom(chosen: number, w: number, h: number): number {
  return Math.min(chosen * Math.max(1, Math.min(w / 2560, h / 1440)), w / ROOM.w, h / ROOM.h);
}
export const uiZoom = (s: { uiScale?: number }): number => (typeof innerWidth === 'undefined' ? s.uiScale ?? 1 : fitZoom(s.uiScale ?? 1, innerWidth, innerHeight));
/** whether this screen gets the 2x pictures: a dense one, or a large one where everything is drawn larger than 1:1 (the same size as in skin.css) */
export const fine = (): boolean => devicePixelRatio > 1 || (innerWidth >= 2400 && innerHeight >= 1300);
/** held upright there is no room for a battlefield and its panels, whatever the size */
export const upright = (w = innerWidth, h = innerHeight): boolean => w < 620 && h > w;
/**
 * On a phone the Forge would be drawn at half its size and its words at 8 px. Below this it takes a layout of its own (`.small`, forge.css),
 * laid out for about 1055 x 487: the zoom of its panel on the screen, 0 where the usual one fits.
 */
export const smallForge = (w: number, h: number, shown: number): number => (shown >= 0.66 ? 0 : Math.min(0.8, w / 1000, h / 462));
