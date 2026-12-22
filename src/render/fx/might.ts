// How wild the ground and what afflicts the monsters look: 1 = strong (the game), 2 = far too much.
export let might = 1;
export function setMight(v: number): void { might = v; }
/** the player asked for less motion: bolts stand longer and hardly jump */
export const CALM = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
