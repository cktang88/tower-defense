// Every key and mouse control, for the Field Guide's page and for the corner menu.
import type { StepId } from '../game/stages';

/** the key that opens the Field Guide, at the page of whatever is under the cursor */
export const GUIDE_KEY = '?';
export const KEY_HELP: [key: string, does: string, opensWith?: StepId][] = [
  ['Click', 'Place or select'], [GUIDE_KEY, 'Field Guide, at what is under the pointer'], ['Right-click', 'Look a thing up in the Field Guide'], ['Drag / W A S D', 'Move the view'], ['Right-drag / Q E', 'Turn and tilt'], ['Wheel', 'Zoom to the cursor'],
  ['1 to 6', 'Pick a tower'], ['F', 'Open the Forge', 'forge'], ['I', 'Your runes', 'forge'], ['P', 'Show or hide the road marks'], ['Y', 'Colour the map by tower damage', 'report'], ['Enter', 'Begin the wave'], ['Space', 'Pause'],
  ['U', 'Upgrade the tower', 'upgrade'], ['O', 'Overclock the tower', 'overclock'], ['T', 'Change its aim', 'aim'], ['N', 'Move the tower', 'move'], ['Delete', 'Sell the tower'],
  ['G', 'Move the Golem', 'golem'], ['R H', 'Golem: slam, hold', 'slam'], ['B', 'Barricade', 'barricade'], ['M', 'Militia', 'militia'], ['K', 'Smelter', 'smelter'], ['J', 'Absorb: one tower takes another', 'experiments'],
  ['Z X C V', 'Cast a spell', 'zero'], ['L', 'Route a gun to a Prism', 'prism'], ['Tab', 'Look at the next elite; Enter goes into its window'], ['Page Up, Page Down', 'Look from above, or from low down'], ['1 to 4', 'Choose a reward card'], ['Esc', 'Close, or open the menu'],
];
