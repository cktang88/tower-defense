// Words for Refraction Circuits, shared by the game's toasts and the interface (no DOM, no CSS).
import type { World } from '../sim/world';
import type { Tower } from '../sim/types';
import type { Recipe, ElementId, DeliveryId } from '../sim/components';
import { MAX_LENSES, type RouteBlock } from '../sim/refraction';

export const ADJ: Record<ElementId, string> = { fire: 'fire', frost: 'frost', lightning: 'lightning', gravity: 'gravity', poison: 'venom', arcane: 'arcane', gold: 'gold' };
const SHORT: Record<DeliveryId, string> = { bolt: 'Gatling', cannon: 'Siege Orb', beam: 'Focus Lens', arc: 'Tesla Coil', nova: 'Pulse Obelisk', mine: 'Mine Layer', summon: 'Familiar Kiln', meteor: 'Sky Anchor', harpoon: 'Harpoon Gun', boulder: 'Boulder Cradle', spring: 'Spring Plate', wrecker: 'Wrecking Ball', prism: 'Prism' };
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
export const towerName = (t: { recipe: Recipe }) => `${cap(ADJ[t.recipe.element])} ${SHORT[t.recipe.delivery]}`;

/** a refused route, in words the player can act on */
export function blockText(w: World, why: RouteBlock, src: Tower, lens: Tower): string {
  switch (why) {
    case 'source': return `A ${SHORT[src.recipe.delivery]} has no aimed shot to bend. Route a Gatling, Siege Orb, Tesla Coil, Focus Lens or Harpoon Gun.`;
    case 'self': return 'A Prism cannot feed itself.';
    case 'target': return `A ${SHORT[lens.recipe.delivery]} cannot bend shots. Pick a Prism.`;
    case 'loop': return 'That would send the light round in a circle.';
    case 'depth': return `A shot can pass at most ${MAX_LENSES} Prisms.`;
    case 'range': return `Too far: the Prism is ${Math.round(Math.hypot(lens.x - src.x, lens.z - src.z))} m away and the ${SHORT[src.recipe.delivery]} reaches ${Math.floor(w.effectiveRange(src))} m.`;
  }
}
