/** A double click where one is enough. Its second click must not reach what came up under the pointer (the Forge's next step, the button
 * behind a reward card), nor take back the choice the first one made. Fast clicks on one and the same button (levels, speed, +1) all count. */
const CHOICES = ['pick', 'pickrune', 'draft'];
let first = '';
/** `detail` is the browser's count of clicks at one spot, 0 from the keyboard. True: leave this click out */
export function strayClick(detail: number, act: string): boolean {
  if (detail < 2) { first = act; return false; }
  return act !== first || CHOICES.includes(act);
}
