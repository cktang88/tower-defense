// Which mesh a foe gets: the richest its size on screen calls for, as long as the triangles last. With a few foes in view all
// of them are drawn from the detailed sculpt; in a horde the nearest keep it and the rest step down to the crowd mesh, the far
// mesh and at last a quad (impostor.ts).

/** a foe gets each level while its drawn height spans more than this many metres per 100 m of camera distance (1 m = 15.7 px on
 *  a 1080-line screen): near 63 px, crowd 41 px, far mesh 33 px, below that a quad */
export const LOD0_SIZE_PER_100M = 4, LOD2_SIZE_PER_100M = 2.6, QUAD_SIZE_PER_100M = 2.1;

/** triangles for all near, crowd and far meshes together, however many foes are on screen */
export const BUDGET = [200_000, 170_000, 120_000] as const;

/** Once a frame, from the triangles of the last one: when a level wants more than its share, the size it starts at rises, so
 *  the nearest keep it. Eased, and with hysteresis per foe in the renderer, so nobody flickers between two levels. */
export function ration(strict: number[], tris: ArrayLike<number>): void {
  for (let l = 0; l < 3; l++) {
    const c = tris[l], cap = BUDGET[l];
    strict[l] = Math.min(12, Math.max(1, strict[l] * (c > cap ? 1 + Math.min(0.25, (c / cap - 1) * 0.25) : c < cap * 0.75 ? 0.985 : 1)));
  }
}
