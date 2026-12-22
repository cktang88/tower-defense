// Where a foe is drawn. A column packed by the sim is a neat grid, so every foe is drawn a step off its place: always the
// same step for the same slot, so bars, marks, picking and effects that follow a foe ask here and land on it.
import { ENEMY_TYPES } from '../../sim/enemies';
import { MAX_ENEMIES } from '../../sim/types';

/** how far the small kinds are drawn off their place, in body radii from side to side; the heavy ones an eighth of that */
const STRAY = 1.7;

/** 0..1, the seed of everything that differs from foe to foe */
export const slotHash = (i: number): number => { let x = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16; return (x >>> 0) / 4294967296; };

export const BIG_TYPES = new Set(['ogre', 'boss', 'juggernaut']);
export const isHeavy = ENEMY_TYPES.map((d) => d.mass >= 8 || BIG_TYPES.has(d.kind));
const reach = Float32Array.from(ENEMY_TYPES, (d, t) => STRAY * d.radius * (isHeavy[t] ? 0.12 : 1));
const ox = new Float32Array(MAX_ENEMIES), oz = new Float32Array(MAX_ENEMIES);
for (let i = 0; i < MAX_ENEMIES; i++) { const h = slotHash(i); ox[i] = ((h * 7919.13) % 1) - 0.5; oz[i] = ((h * 3571.7) % 1) - 0.5; }

type Placed = { eX: ArrayLike<number>; eZ: ArrayLike<number>; eType: ArrayLike<number> };
export const drawnX = (w: Placed, i: number): number => w.eX[i] + ox[i] * reach[w.eType[i]];
export const drawnZ = (w: Placed, i: number): number => w.eZ[i] + oz[i] * reach[w.eType[i]];
