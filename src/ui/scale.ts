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
/** held upright there is no room for a battlefield and its panels, whatever the size */
export const upright = (w = innerWidth, h = innerHeight): boolean => w < 620 && h > w;
