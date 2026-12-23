// The ground the elements write on (docs/design/elements.md): a coarse 2 m grid with separate layers for the
// surface (fire, ice, water), static fuel baked from the biome, plague, fog, and per-tick counts of bodies and
// statues. Pure and deterministic: the only randomness is the World's rnd, passed in.
import { MAP_HALF, type MapData, type BiomeId, heightAt, roadAt, overAt, CHASM_FLOOR } from './map';
import { ALL_ELEMENTS, type ElementId } from './components';

export const SURF_CELL = 2;
export const SURF_N = Math.ceil((MAP_HALF * 2) / SURF_CELL); // 100
const CELLS = SURF_N * SURF_N;

export const SURF = { NONE: 0, FIRE: 1, ICE: 2, WATER: 3 } as const;
export type SurfKind = (typeof SURF)[keyof typeof SURF];

/** element verb tuning, shared by the World, the forge explainer, the Codex and the tests */
export const VERB = {
  // fire: Ignite
  /** ground fire burns for this share of the hit (or of the blast) per second */
  groundBurn: 1.2, blastBurn: 1,
  /** every foe that dies on burning ground feeds it: +35% heat each, up to 10 bodies, and it burns on */
  feed: 0.35, feedMax: 10,
  fireLife: 5, fireSpentLife: 2, fireEvery: 0.15, fireSpreadP: 0.18, fireKeep: 0.85, fireGens: 6,
  roadFuel: 0.25, corpseFuel: 0.12, nerve: 4, press: 0.15, panicTime: 0.8, panicCd: 5,
  // frost: Entomb
  iceLife: 6, iceSteer: 0.2, iceKnock: 3, statueTime: 3, statuesPerLane: 12, statuesPerCrowd: 0.1, shatterShare: 0.3, shatterR: 3,
  waterLife: 4, wetTime: 3,
  // steam
  fogTime: 4, fogSight: 8, fogSpeed: 0.6,
  // lightning: Conduct
  hop: 5, wireHop: 10, bodiesPerJump: 2, maxCrowdJumps: 6, joltR: 7, joltCd: 1, joltBank: 0.8,
  // venom: Infect
  shed: 0.65, plagueLife: 1, corpsePlague: 6, incubate: 0.2, incubateMax: 6,
  // gravity: Throw
  shove: 9, shoveCd: 0.5, groundTime: 3, edgeP: 0.35, crush: 0.25, crushHeavy: 3, crushR: 1.8, crushMax: 5,
  // arcane: Rewind
  rewindEvery: 5, rewindSec: 4, wardShred: 3,
  // gold: Tempt
  bountyCap: 3, pileThrow: 4, pileLife: 5, lureR: 9, lureMax: 20, lootTime: 2, lureTime: 6, spill: 0.5, purse: 0.2, piles: 48,
  /** a verb kill (shatter, ledge fall, flashfire) pays this share of the foe's bounty on top, whatever the element */
  spectacle: 1,
  // adaptation: carriers of a counter-trait
  traitResist: 0.8, smokeR: 4, murkRate: 0.4, wallSoak: 0.35, wallSelf: 0.6, wallDepth: 3.5, wallHalf: 1.8, cureR: 4, cureEvery: 3, dragR: 3, guardR: 4, anchorSoak: 0.4,
  // the shared delay limit (World.delay): 8 s of delay inside 20 s makes a foe Furious for 4 s
  delayMax: 8, delayWindow: 20, furyTime: 4,
} as const;

/** what the horde wears against each element once it has adapted (World.eTrait = ELEMENT_INDEX + 1) */
export const TRAITS: Record<ElementId, { name: string; text: string }> = {
  fire: { name: 'Wet hide', text: 'is not stopped by fire and puts out the flames it walks on' },
  frost: { name: 'Grit boots', text: 'freezes for a fifth of the time, and leaves grit that melts your ice' },
  lightning: { name: 'Insulated', text: 'ends any chain that reaches it' },
  gravity: { name: 'Chained', text: `knocked back only a fifth as far, but if it falls into the chasm it drags everyone within ${VERB.dragR}m down with it` },
  poison: { name: 'Plague doctor', text: `cures the sickest enemy within ${VERB.cureR}m every ${VERB.cureEvery}s` },
  arcane: { name: 'Anchored', text: `heals the arcane damage it takes, and most of what enemies take within ${VERB.guardR}m; none of them can be rewound` },
  gold: { name: 'Coin-taker', text: 'takes a whole coin pile without slowing down' },
};


/** the plain word for each element, for warnings */
export const ELEMENT_WORD: Record<ElementId, string> = { fire: 'Fire', frost: 'Frost', lightning: 'Lightning', gravity: 'Gravity', poison: 'Poison', arcane: 'Arcane', gold: 'Gold' };

/** the one trait that answers a delivery, not an element: a tower shield against blasts */
export const TRAIT_BULWARK = 8;
/** and one that answers range: a smoking censer */
export const TRAIT_CENSER = 9;
/** TRAIT_CENSER's entry (drawn by render/elements) */
export const CENSER_TRAIT = { name: 'Censer-bearer', text: `walks in smoke that hides everyone within ${VERB.smokeR}m of it from towers more than ${VERB.fogSight}m away; a far gun that still finds someone fires much slower, until the bearer dies` };
/** World.eTrait -> what the foe wears (0 = nothing; 1..7 follow ALL_ELEMENTS; 8 = TRAIT_BULWARK, 9 = TRAIT_CENSER) */
export const TRAIT_BY_ID: ({ name: string; text: string } | undefined)[] = [undefined, ...ALL_ELEMENTS.map((e) => TRAITS[e]),
  { name: 'Shield-wall', text: 'a blast from the front barely hurts it or the enemies behind it, and cannot throw them' }, CENSER_TRAIT];

/** how well each biome's open ground burns (0..1); the trodden road burns alike everywhere (VERB.roadFuel) */
const FUEL: Record<BiomeId, number> = { barrows: 0.7, inferno: 0.45, frost: 0.12 };
/** corpse mass is stored in half units of EnemyDef.mass (goblin 2, ogre 16) and saturates at 255 */
export const CORPSE_UNIT = 0.5;

export class Surface {
  kind = new Uint8Array(CELLS);
  life = new Float32Array(CELLS);
  /** fire: burn damage per second */
  power = new Float32Array(CELLS);
  /** tower that last wrote the cell (damage credit) */
  owner = new Int32Array(CELLS);
  /** the ledger rows (src/sim/ledger.ts) that earn what this fire or plague does, and the one painting now */
  by = new Uint16Array(CELLS); plagueBy = new Uint16Array(CELLS); src = 0;
  /** fire: how many cells it has crept from the hit, and seconds it still counts as freshly lit (panics foes) */
  private gen = new Uint8Array(CELLS);
  /** fire: bodies burnt in this blaze (each makes it hotter, VERB.feed) */
  fed = new Uint8Array(CELLS);
  fresh = new Float32Array(CELLS);
  /** flammable fuel 0..1; burning spends it for the rest of the wave */
  fuel = new Float32Array(CELLS);
  private fuel0 = new Float32Array(CELLS);
  /**
   * Corpse mass lying in the cell (Corpse Strata reads it): units of CORPSE_UNIT enemy mass, 0..255.
   * Written by bury() for every foe that dies on the ground; cleared by reset() at the start of a wave.
   */
  corpse = new Uint8Array(CELLS);
  private buried: number[] = [];
  /** 1 where there is no floor to write on (the chasm) */
  pit = new Uint8Array(CELLS);
  /** venom per second a clean foe catches here, and seconds left */
  plague = new Float32Array(CELLS);
  plagueT = new Float32Array(CELLS);
  plagueOwner = new Int32Array(CELLS);
  /** steam: seconds of fog left */
  fog = new Float32Array(CELLS);
  fogCells = 0;
  /** censer smoke: the tick (World.countCrowd) a cell was last smoked; nothing to clear when the bearer dies */
  smoke = new Uint32Array(CELLS);
  smokeTick = 1;
  /** ground held still by an Anchored foe, stamped like the smoke */
  still = new Uint32Array(CELLS);
  stillCells = 0;
  smokeCells = 0;
  /** a new tick: last tick's smoke is gone */
  airOut() { this.smokeTick++; this.smokeCells = 0; this.stillCells = 0; }
  /** smoke the cells within r metres of a point */
  censer(x: number, z: number, r: number, lvl = 0) { this.smokeCells += this.stamp(this.smoke, x, z, r, lvl); }
  /** hold still the cells within r metres of an Anchored foe */
  anchor(x: number, z: number, r: number, lvl = 0) { this.stillCells += this.stamp(this.still, x, z, r, lvl); }
  private stamp(on: Uint32Array, x: number, z: number, r: number, lvl: number) {
    let fresh = 0;
    const n = Math.ceil(r / SURF_CELL);
    for (let dz = -n; dz <= n; dz++) for (let dx = -n; dx <= n; dx++) {
      if ((dx * dx + dz * dz) * SURF_CELL * SURF_CELL > r * r) continue;
      const k = this.cell(x + dx * SURF_CELL, z + dz * SURF_CELL, lvl);
      if (k >= 0 && on[k] !== this.smokeTick) { on[k] = this.smokeTick; fresh++; }
    }
    return fresh;
  }
  /** nothing further than VERB.fogSight can see into this cell */
  murky(k: number) { return this.fog[k] > 0 || this.smoke[k] === this.smokeTick; }
  /** ground bodies and statues standing in each cell (World.countCrowd, every tick) */
  crowd = new Uint16Array(CELLS);
  statues = new Uint8Array(CELLS);
  private on = new Uint8Array(CELLS);
  active: number[] = [];
  /** bumps whenever a cell changes (the overlay re-uploads its texture) */
  version = 0;
  private clock = 0;
  private spent = false;

  constructor(map: MapData, biome: BiomeId = map.biome) { this.setBiome(map, biome); }

  /** bake the pits and the fuel; the game calls it again when an act changes the land */
  setBiome(map: MapData, biome: BiomeId) {
    for (let cz = 0; cz < SURF_N; cz++) for (let cx = 0; cx < SURF_N; cx++) {
      const x = cellX(cx), z = cellX(cz), k = cz * SURF_N + cx;
      this.pit[k] = heightAt(map, x, z) < CHASM_FLOOR + 8 ? 1 : 0;
      this.fuel0[k] = this.pit[k] ? 0 : roadAt(map, x, z) > 0.3 ? VERB.roadFuel : FUEL[biome];
    }
    for (const b of map.bridges) { // decks have a floor but nothing that burns
      const sn = Math.sin(b.angle), cs = Math.cos(b.angle);
      for (let a = -b.halfLength; a <= b.halfLength; a += 1) for (let u = -b.halfWidth; u <= b.halfWidth; u += 1) {
        const k = this.cell(b.x + sn * a + cs * u, b.z + cs * a - sn * u);
        if (k >= 0) this.fuel0[k] = 0;
      }
    }
    this.own = null;
    if (map.over) { // a cell under a deck belongs to the deck, and stone has nothing that burns
      this.own = new Uint8Array(CELLS);
      for (let k = 0; k < CELLS; k++) { const x = cellX(k % SURF_N), z = cellX((k / SURF_N) | 0); if (overAt(map, x, z) > heightAt(map, x, z) + 0.5) { this.own[k] = 1; this.fuel0[k] = 0; } }
    }
    this.fuel.set(this.fuel0);
  }

  /** the storey each cell belongs to, null where there is only one: nothing lies on the ground under a deck, or on the floor of a tunnel */
  own: Uint8Array | null = null;

  /** the cell at (x, z), -1 off the board; with a storey, only if the cell belongs to it */
  cell(x: number, z: number, lvl = -1): number {
    const cx = Math.floor((x + MAP_HALF) / SURF_CELL), cz = Math.floor((z + MAP_HALF) / SURF_CELL);
    if (cx < 0 || cz < 0 || cx >= SURF_N || cz >= SURF_N) return -1;
    const k = cz * SURF_N + cx;
    return lvl >= 0 && this.own !== null && this.own[k] !== lvl ? -1 : k;
  }

  private touch(k: number) { if (!this.on[k]) { this.on[k] = 1; this.active.push(k); } }
  private set(k: number, kind: SurfKind, life: number, power: number, owner: number) {
    if (this.kind[k] !== kind) this.version++;
    this.kind[k] = kind; this.life[k] = life; this.power[k] = power; this.owner[k] = owner; this.by[k] = this.src;
    this.touch(k);
  }

  /** Fire lands on a cell; from `gen` fireGens on it does not creep over the grass, and it burns `most` seconds at most. 'steam': it met ice or water; 'flash': it lit plague; '' otherwise. */
  ignite(k: number, dps: number, owner: number, gen = 0, most = 9): 'steam' | 'flash' | '' {
    if (k < 0 || this.pit[k]) return '';
    const kd = this.kind[k];
    if (kd === SURF.ICE || kd === SURF.WATER) {
      if (kd === SURF.ICE) this.set(k, SURF.WATER, VERB.waterLife, 0, owner);
      this.steam(k);
      return 'steam';
    }
    const sick = this.plagueT[k] > 0;
    if (sick) { dps = Math.max(dps, this.plague[k]); this.plague[k] = 0; this.plagueT[k] = 0; gen = 0; }
    const fuelled = sick || this.fuel[k] > 0.05;
    const life = Math.min(most, fuelled ? VERB.fireLife : VERB.fireSpentLife);
    if (kd === SURF.FIRE) { this.life[k] = Math.max(this.life[k], life); if (dps > this.power[k]) { this.power[k] = dps; this.owner[k] = owner; this.by[k] = this.src; } }
    else { this.set(k, SURF.FIRE, life, dps, owner); this.fed[k] = 0; if (fuelled) this.fresh[k] = 0.3; this.gen[k] = gen; }
    this.fuel[k] = 0; this.spent = true;
    return sick ? 'flash' : '';
  }

  /** Frost lands on a cell. 'steam' when it put out a fire. */
  glaze(k: number, owner: number): 'steam' | '' {
    if (k < 0 || this.pit[k]) return '';
    if (this.kind[k] === SURF.FIRE) { this.set(k, SURF.WATER, VERB.waterLife, 0, owner); this.steam(k); return 'steam'; }
    this.set(k, SURF.ICE, VERB.iceLife, 0, owner);
    return '';
  }

  /** damage per second to whoever stands in the flames */
  heat(k: number) { return this.power[k] * (1 + VERB.feed * this.fed[k]); }

  /** a wet-hide walks through: the fire goes out */
  douse(k: number) { if (this.kind[k] === SURF.FIRE) this.set(k, SURF.WATER, 1, 0, this.owner[k]); }

  /** grit from spiked boots: the ice is gone */
  melt(k: number) { if (this.kind[k] === SURF.ICE) { this.kind[k] = SURF.NONE; this.version++; } }

  private steam(k: number) {
    const cx = k % SURF_N, cz = (k / SURF_N) | 0;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (cx + dx < 0 || cz + dz < 0 || cx + dx >= SURF_N || cz + dz >= SURF_N) continue;
      const j = k + dz * SURF_N + dx;
      if (this.fog[j] <= 0) { this.fogCells++; this.version++; }
      this.fog[j] = VERB.fogTime;
      this.touch(j);
    }
  }

  shed(k: number, dps: number, life: number, owner: number, by = 0) {
    if (k < 0 || dps <= 0 || this.pit[k] || this.kind[k] === SURF.FIRE) return;
    if (this.plagueT[k] <= 0) { this.plague[k] = 0; this.version++; }
    if (dps > this.plague[k]) { this.plague[k] = dps; this.plagueOwner[k] = owner; this.plagueBy[k] = by; }
    if (life > this.plagueT[k]) this.plagueT[k] = life;
    this.touch(k);
  }

  /** a foe of this mass died on the ground here: its body lies in the cell and feeds the next fire */
  bury(k: number, mass: number, units = Math.max(1, Math.round(mass / CORPSE_UNIT))) {
    if (k < 0 || this.pit[k]) return;
    if (this.corpse[k] === 0) this.buried.push(k);
    this.corpse[k] = Math.min(255, this.corpse[k] + units);
    this.fuel[k] = Math.min(1, this.fuel[k] + VERB.corpseFuel);
    if (this.kind[k] === SURF.FIRE) { if (this.fed[k] < VERB.feedMax) this.fed[k]++; this.life[k] = Math.max(this.life[k], VERB.fireLife); }
    this.spent = true;
  }

  /** corpse mass as [cell, mass, cell, mass, ...]: piles outlast a wave, so they go into the save */
  saveCorpses(): number[] { const out: number[] = []; for (let k = 0; k < CELLS; k++) if (this.corpse[k]) out.push(k, this.corpse[k]); return out; }
  loadCorpses(a: number[]) { this.corpse.fill(0); this.buried.length = 0; for (let i = 0; i < a.length; i += 2) { this.corpse[a[i]] = a[i + 1]; this.buried.push(a[i]); } }

  /** start of a wave: every surface and corpse clears and the grass has grown back */
  reset(keepCorpses = false) {
    for (const k of this.active) { this.kind[k] = 0; this.life[k] = 0; this.power[k] = 0; this.fresh[k] = 0; this.plague[k] = 0; this.plagueT[k] = 0; this.fog[k] = 0; this.on[k] = 0; }
    if (!keepCorpses) { for (const k of this.buried) this.corpse[k] = 0; this.buried.length = 0; }
    this.active.length = 0;
    this.fogCells = 0; this.clock = 0;
    if (this.spent) this.fuel.set(this.fuel0);
    this.spent = false;
    this.version++;
  }

  /** a span fell: whatever lay on it is gone */
  clearCell(k: number) { if (k < 0) return; this.corpse[k] = 0; if (this.on[k]) { this.kind[k] = 0; this.plagueT[k] = 0; this.plague[k] = 0; if (this.fog[k] > 0) { this.fog[k] = 0; this.fogCells--; } this.version++; } }

  /** Age every surface and let fire creep: over fuel by chance and at most fireGens cells, over plague always. */
  update(dt: number, rnd: () => number) {
    const A = this.active;
    if (!A.length) return;
    this.clock += dt;
    if (this.clock >= VERB.fireEvery) {
      this.clock -= VERB.fireEvery;
      for (let a = 0, n = A.length; a < n; a++) {
        const k = A[a];
        if (this.kind[k] !== SURF.FIRE || this.life[k] <= 0) continue;
        const cx = k % SURF_N, cz = (k / SURF_N) | 0, g = this.gen[k];
        for (let d = 0; d < 4; d++) {
          const nx = cx + (d === 0 ? 1 : d === 1 ? -1 : 0), nz = cz + (d === 2 ? 1 : d === 3 ? -1 : 0);
          if (nx < 0 || nz < 0 || nx >= SURF_N || nz >= SURF_N) continue;
          const j = nz * SURF_N + nx;
          if (this.kind[j] !== SURF.NONE || (this.own !== null && this.own[j] !== this.own[k])) continue;
          this.src = this.by[k];
          if (this.plagueT[j] > 0) { if (this.fresh[k] <= 0.15) this.ignite(j, this.power[k], this.owner[k]); }
          else if (g < VERB.fireGens && this.fuel[j] > 0.05 && rnd() < this.fuel[j] * VERB.fireSpreadP) this.ignite(j, this.power[k] * VERB.fireKeep, this.owner[k], g + 1);
        }
      }
    }
    let w = 0;
    for (let a = 0; a < A.length; a++) {
      const k = A[a];
      if (this.fresh[k] > 0) this.fresh[k] -= dt;
      if (this.kind[k] !== SURF.NONE && (this.life[k] -= dt) <= 0) { this.kind[k] = SURF.NONE; this.power[k] = 0; this.version++; }
      if (this.plagueT[k] > 0 && (this.plagueT[k] -= dt) <= 0) { this.plagueT[k] = 0; this.plague[k] = 0; this.version++; }
      if (this.fog[k] > 0 && (this.fog[k] -= dt) <= 0) { this.fog[k] = 0; this.fogCells--; this.version++; }
      if (this.kind[k] !== SURF.NONE || this.plagueT[k] > 0 || this.fog[k] > 0) A[w++] = k;
      else { this.on[k] = 0; this.fresh[k] = 0; }
    }
    A.length = w;
  }

  count(kind: SurfKind): number { let c = 0; for (const k of this.active) if (this.kind[k] === kind) c++; return c; }
}

export const cellX = (c: number) => -MAP_HALF + (c + 0.5) * SURF_CELL;
