// Render-only scale boost per enemy type (index = ENEMY_TYPES index). Small units are drawn bigger so they
// read at gameplay zoom; hit logic is untouched. Dependency-free so the sim can import it to align hitY.
export const RENDER_SCALE: readonly number[] = [
  2.48, // goblin
  1.56, // orc
  1.4, // skeleton
  2.7, // imp
  1.1, // ogre
  1.2, // burrower
  1.7, // shaman
  1.15, // boss
  1.4, // wraith
  1.1, // juggernaut
];
