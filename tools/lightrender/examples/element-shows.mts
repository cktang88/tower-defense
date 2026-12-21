// The staged moments of element-units.mts, one function per SHOW.
interface Stage { foe: (kind: string, x: number, z: number, set?: Record<string, number>) => number; w: any; ev: any[]; at: (s: number, fn: () => void) => void; every: (fn: (t: number) => void) => void; fx: any; map: any }

export const shows: Record<string, (s: Stage) => void> = {
  /** five loads, empty to lethal, then the middle one is broken at 1.2 s */
  statue({ foe, w, ev, at }) {
    [0, 30, 60, 90, 130].forEach((ice, k) => foe(['goblin', 'orc', 'goblin', 'skeleton', 'orc'][k], (k - 2) * 3.6, 0, { eStatue: 1, eFrozen: 3, eIce: ice }));
    foe('ogre', 12, 0, { eFrozen: 0.8 }); foe('orc', -11, 0);
    at(1.2, () => { w.eAlive[2] = 0; w.eDying[2] = 0.9; ev.push({ t: 'shatter', x: w.eX[2], y: 0, z: 0, scale: 2.6 }); });
  },
};
