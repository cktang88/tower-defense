// Which mesh a foe gets: the richest its size on screen calls for, as long as the triangles last. With a few foes in view all
// of them are drawn from the detailed sculpt; in a horde the nearest keep it and the rest step down to the crowd mesh, the far
// mesh and at last a quad (impostor.ts).

/** a foe gets each level while its drawn height spans more than this many metres per 100 m of camera distance (1 m = 15.7 px on
 *  a 1080-line screen): near 31 px, crowd 16 px, far mesh 7 px. So up to a thousand or two are all real bodies
 *  at any zoom; quads are for the hordes that go over the budget below */
export const LOD0_SIZE_PER_100M = 2, LOD2_SIZE_PER_100M = 1, QUAD_SIZE_PER_100M = 0.45;

/** triangles for all near, crowd and far meshes together, however many foes are on screen; times the picture setting's share (perf/governor.ts) */
export const BUDGET = [600_000, 450_000, 250_000] as const;

/** from 75 to 135 m small foes are drawn up to this much larger, as bodies and as quads (impostor.ts) alike, so they can be made out */
export const GROW = 0.18;
export const farGrow = (dist: number, tall: number): number => { const k = Math.min(1, Math.max(0, (dist - 75) / 60)); return 1 + GROW * k * k * (3 - 2 * k) * Math.min(1, Math.max(0, (3.4 - tall) / 1.4)); };

/** Once a frame, from the triangles of the last one: when a level wants more than its share, the size it starts at rises, so
 *  the nearest keep it. Eased, and with hysteresis per foe in the renderer, so nobody flickers between two levels. */
export function ration(strict: number[], tris: ArrayLike<number>, share = 1): void {
  for (let l = 0; l < 3; l++) {
    const c = tris[l], cap = BUDGET[l] * share;
    strict[l] = Math.min(12, Math.max(1, strict[l] * (c > cap ? 1 + Math.min(0.25, (c / cap - 1) * 0.25) : c < cap * 0.75 ? 0.985 : 1)));
  }
}
