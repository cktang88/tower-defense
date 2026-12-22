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
  /** left to right: jolted tower (a post), rewind, shove, fresh infection, dragged-down imp, Furious orc, rewound mark, guard spark */
  verbs({ foe, w, ev, at }) {
    w.towers.push({ id: 1, x: -13, y: 0, z: 0 });
    const r = foe('orc', -3.5, 0, { yaw: 1.5 }), s = foe('goblin', 0.5, 0, { yaw: 1.5 }), p = foe('goblin', 4, 0);
    foe('imp', 7, 0, { eGround: 3 }); foe('orc', 10, 0, { eFury: 4 }); const g = foe('skeleton', 13, 0);
    at(1, () => { ev.push({ t: 'jolt', towerId: 1, x: -13, y: 5, z: 0 }); w.eX[r] = -9; w.eRewound[r] = 1; ev.push({ t: 'rewind', x0: -3.5, y0: 1.2, z0: 0, x1: -9, y1: 1.2, z1: 0 });
      w.eShoved[s] = 0.5; w.eVx[s] = -8; w.ePoison[p] = 3; ev.push({ t: 'guard', x: w.eX[g], y: 1.4, z: 0, x1: 14, y1: 1, z1: 0 }); });
  },
  /** the eight worn props, on KIND (default: a mix); BACK=1 turns them round */
  props({ foe, w, every }) {
    const mix = ['goblin', 'orc', 'skeleton', 'orc', 'skeleton', 'goblin', 'orc', 'skeleton'], back = process.env.BACK ? Math.PI : 0;
    for (let k = 0; k < 8; k++) foe(process.env.KIND ?? mix[k], (k - 3.5) * Number(process.env.GAP ?? 3), 0, { eTrait: k + 1, yaw: back + 0.45 });
    every(() => { for (let k = 0; k < 8; k++) w.eAnim[k] += 0.12; });
  },
  /** the five reactions at 1 s; the label shows for one of them (LABEL, default flashfire) */
  react({ foe, w, ev, at, fx }) {
    const names = ['steam', 'flashfire', 'shatter', 'livewire', 'grounding'], first = process.env.LABEL ?? 'flashfire';
    names.forEach((_, k) => foe(k === 4 ? 'imp' : 'goblin', (k - 2) * 7, 0, k === 4 ? { eGround: 3 } : {}));
    at(1, () => { for (const n of [first, ...names.filter((q) => q !== first)]) { const k = names.indexOf(n); ev.push({ t: 'reaction', name: n, x: (k - 2) * 7, y: k === 4 ? 6 : 1.5, z: 0 }); } });
    at(1, () => { w.eAlive[2] = 0; ev.push({ t: 'shatter', x: 0, y: 0, z: 0, scale: 2.6 }); }); void fx;
  },
  /** one cue per element on geared foes, the seventh on an ogre (CROWD=1: a pack under fire, all of it geared; EL = element or all; GUARD=1: beside a guard spark) */
  resist({ foe, w, ev, at, every, fx }) {
    const EL = ['fire', 'frost', 'lightning', 'gravity', 'poison', 'arcane', 'gold'], kinds = ['goblin', 'orc', 'skeleton', 'goblin', 'orc', 'imp', 'ogre'];
    const say = (i: number, element: string) => ev.push({ t: 'resist', x: w.eX[i], y: w.eY[i] + 1.5, z: w.eZ[i], element });
    if (process.env.CROWD) {
      const el = process.env.EL ?? 'fire'; let n = 0;
      for (let k = 0; k < 170; k++) foe(kinds[(k * 7) % 3], (k % 17) * 1.5 - 12 + Math.sin(k * 3.1) * 0.4, Math.floor(k / 17) * 1.5 - 7 + Math.cos(k * 1.7) * 0.4, { eTrait: k % 2 ? (el === 'all' ? k % 7 : EL.indexOf(el)) + 1 : 0 });
      every(() => { for (let k = 0; k < 6; k++) { const i = ((n += 38) % 85) * 2 + 1; say(i, el === 'all' ? EL[i % 7] : el); } });
      return;
    }
    if (process.env.GUARD) { // beside the Shield-wall's spark
      const a = foe('orc', -4, 0, { eTrait: 2 }), b = foe('orc', 4, 0, { eTrait: 8 });
      at(0.5, () => say(a, 'frost')); at(0.75, () => ev.push({ t: 'guard', x: w.eX[b], y: 2, z: 0, x1: 5, y1: 1, z1: 0 }));
      return;
    }
    EL.forEach((_, k) => foe(kinds[k], (k - 3) * Number(process.env.GAP ?? 4.7), 0, { eTrait: k + 1 }));
    // the caps are for the game: here all seven start together
    at(0.1, () => { (fx.resists as any).cues.push({ ...fx.resists.cues[0] }); }); // room for the seventh
    EL.forEach((e, k) => at(0.2 + k / 15, () => { (fx.resists as any).wait = 0; say(k, e); }));
  },
  /** a Censer-bearer among goblins; it dies at 1.4 s */
  smoke({ foe, w, at, every, ev }) {
    const S: any = w.surface; 
    const b = foe('goblin', 0, 0, { eTrait: 9 });
    for (let k = 0; k < 16; k++) foe(k % 3 ? 'goblin' : 'orc', Math.sin(k * 2.4) * (1.2 + k * 0.32), Math.cos(k * 2.4) * (1.2 + k * 0.32));
    every(() => { S.airOut(); if (w.eAlive[b]) for (let z = -4; z <= 4; z++) for (let x = -4; x <= 4; x++) if (x * x + z * z <= 16) { S.smoke[S.cell(x, z)] = S.smokeTick; S.smokeCells++; } for (let k = 0; k < 17; k++) w.eAnim[k] += 0.1; });
    at(1.4, () => { w.eAlive[b] = 0; w.eDying[b] = 0.9; ev.push({ t: 'death', x: 0, y: 0, z: 0, type: 0, element: 'fire', scale: 1 }); });
  },
};
