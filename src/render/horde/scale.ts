// Render-only scale boost per enemy type (index = ENEMY_TYPES index). Small units are drawn bigger so they
// read at gameplay zoom; hit logic is untouched. Dependency-free so the sim can import it to align hitY.
export const RENDER_SCALE: readonly number[] = [
  2.15, // goblin
  1.25, // orc
  1.3, // skeleton
  2.45, // imp
  1.1, // ogre
  1.2, // burrower
  1.52, // shaman
  1.15, // boss
  1.25, // wraith
  1.1, // juggernaut
];
