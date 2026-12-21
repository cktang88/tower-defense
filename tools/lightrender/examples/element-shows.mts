// The staged moments of element-units.mts, one function per SHOW.
interface Stage { foe: (kind: string, x: number, z: number, set?: Record<string, number>) => number; w: any; ev: any[]; at: (s: number, fn: () => void) => void; every: (fn: (t: number) => void) => void; fx: any; map: any }

export const shows: Record<string, (s: Stage) => void> = {
  /** five loads, empty to lethal, then the middle one is broken at 1.2 s */
  statue({ foe, w, ev, at }) {
    [0, 30, 60, 90, 130].forEach((ice, k) => foe(['goblin', 'orc', 'goblin', 'skeleton', 'orc'][k], (k - 2) * 3.6, 0, { eStatue: 1, eFrozen: 3, eIce: ice }));
    foe('ogre', 12, 0, { eFrozen: 0.8 }); foe('orc', -11, 0);
    at(1.2, () => { w.eAlive[2] = 0; w.eDying[2] = 0.9; ev.push({ t: 'shatter', x: w.eX[2], y: 0, z: 0, scale: 2.6 }); });
  },
  /** a kill at 0.3 s throws its bounty; other heaps of rising worth; three looters */
  gold({ foe, w, ev, at }) {
    w.piles.push({ x: -8, z: 0, value: 5, life: 5, chasers: 0 }, { x: -4, z: 1, value: 30, life: 3, chasers: 0 }, { x: 0.5, z: 1, value: 120, life: 2, chasers: 0 });
    foe('goblin', 4, 0, { eCarry: 4, yaw: 2.6 }); foe('orc', 7, 0, { eCarry: 40, yaw: 2.4 }); foe('skeleton', 10, 0, { eCarry: 15, yaw: 0.8 });
    at(1.2, () => { w.piles.push({ x: 1, z: 6, value: 25, life: 5, chasers: 0 }); ev.push({ t: 'death', x: -5, y: 0, z: 6, type: 0, element: 'gold', scale: 1 }); });
    at(2.2, () => { ev.push({ t: 'coins', x: -4, y: 0, z: 1, amount: 30 }); w.piles[1].value = 0; });
  },
};
