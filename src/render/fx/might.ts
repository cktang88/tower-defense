// How wild the ground and what afflicts the monsters look: 1 = strong (the game), 2 = far too much.
export let might = 1;
export function setMight(v: number): void { might = v; }
/** the player asked for less motion: bolts stand longer and hardly jump */
export const CALM = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** how wild one field or one foe looks: `might` for a single one, up to 2 as more of the same piles up (pile: 0 alone .. 1 as much as there can be) */
export const mightOf = (pile: number): number => Math.min(2, might + Math.min(1, pile));
/** size of things for a might */
export const wildly = (m: number): number => 0.45 + 0.55 * m;
/** from this many fields on the board every one of them gets the small set, until there are `FEW` again */
export const MANY = 25, FEW = 18;
