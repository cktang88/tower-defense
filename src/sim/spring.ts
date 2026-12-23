// Spring Plate: an iron-shod plate on the road, joined by a chain to the counterweight of the tower beside it. When enough weight stands on it, it
// slams up and throws everybody on it high and far, the way the player turned it. The pull of the counterweight is shared: the more weight stands on
// the plate, the shorter the throw. Whoever comes down hurts himself and those he falls on. Where a throw ends is worked out by the same flight
// before anything is paid for (`waysFrom`), and a way that would end nearer to the gate is never offered.
import { ENEMY_TYPES } from './enemies';
import { CHASM_FLOOR, LEVEL_GAP, floorAt, heightAt, overAt, pathPoint, pathSeg, type MapData, type Path } from './map';
import { hypot2 } from './fmath';
import { PASS, SHOT } from './paths';
import { HOMEWARD, SIEGE, critOf, type TowerStats } from './recipe';
import { DELIVERIES, type ElementId } from './components';
import type { Tower } from './types';
import type { World } from './world';

const GRAVITY = 28;
export const PLATE = {
  /** half its side, metres; metres between the middles of two plates */
  half: 2.5, apart: 5.6,
  /** weight that sets it off (a goblin is 1, a Tusk Brute 3), after so many seconds; and weight that sets it off at once */
  trip: 3, wait: 0.4, full: 8,
  /** weight it throws all the way; with more on it the throw gets shorter, down to `least` of it */
  lift: 12, least: 0.3,
  /** how high it throws, as a share of how far */
  high: 0.5,
  /** weight counts by this power in speed: a brute of 3 flies half as far as a goblin, an ogre of 8 a quarter */
  heavy: 0.35,
  /** what no enemy resists more of: a Warlord moves a fifth of the way */
  min: 0.2,
  /** share of its damage the slam deals, and the fall; and what each enemy a body falls on takes, more from a heavier body */
  slam: 0.3, fall: 0.7, crash: 0.5, /** how many it falls on */ under: 2,
  /** a fall deals more the further the throw goes: all of its damage at so many metres, at least and at most this share */
  whole: 11, soft: 0.6, hard: 1.8,
  /** wounds a fall leaves (Serrated Edge, Hex) */
  wounds: 3,
  /** Volley and Boomerang: seconds between two plates, and until the second blow */
  gap: 0.14, again: 1.6, /** Volley: what each of several plates lifts */ small: 0.6,
  /** Swell: gain for every second since the last throw */
  swell: 0.07,
  /** Ramjet: gain in metres and in damage for every point */
  ram: 0.2, ramHit: 0.15,
  /** Seeker: metres a throw may be turned to where most of them are */
  seek: 4,
  /** Fracture: metres its splinters reach, and share of the blow */
  chips: 6, chip: 0.4,
  /** a burn lasts three seconds however long the wait for the next throw was */
  burn: 0.35,
  /** element left where they come down, share of the blow */
  ground: 0.35, /** metres round the spot */ patch: 2.4,
  /** metres the road beside the tower may lie above or below it; metres of road left out at a rift and before the gate */
  climb: 4, rift: 5, gate: 12,
  /** metres a throw may bring somebody nearer to the gate: the width of the plate */
  gain: 2,
} as const;

/** what stands on the plate flies this share of a goblin's way */
export const flies = (mass: number) => Math.max(PLATE.min, Math.pow(Math.max(1, mass), -2 * PLATE.heavy));
/** and this share of its height: the heaviest barely leave the ground */
const rises = (mass: number) => Math.pow(Math.max(1, mass), -2 * PLATE.heavy);
/** metres a goblin flies */
export const reachOf = (s: TowerStats) => (s.speed + s.knockback * 0.8) * (1 + PLATE.ram * s.accel);
/** weight it throws all the way */
export const liftOf = (s: TowerStats) => PLATE.lift * s.weight * (s.projectiles > 1 ? PLATE.small : 1);
export const halfOf = (s: TowerStats) => PLATE.half * Math.pow(s.size / DELIVERIES.spring.size, 0.4) * (s.projectiles > 1 ? 0.92 : 1);

export interface Spot { path: number; s: number; x: number; y: number; z: number; tx: number; tz: number }
export interface Landing { x: number; y: number; z: number; /** seconds in the air, and the height of the throw */ air: number; up: number; /** over the edge */ gone: boolean; /** metres of road it costs them; under 0 it brings them nearer */ back: number }
/** one way a plate can be turned: `turn` eighths of a circle from straight back up the road */
export interface Throw extends Spot { /** what the tower remembers of it: road, place and turn (pickThrow) */ key: number; turn: number; dx: number; dz: number; /** where a goblin comes down, and a Tusk Brute */ far: Landing; near: Landing; score: number }

const P = { x: 0, z: 0, tx: 0, tz: 0 };
const keyOf = (path: number, s: number, turn: number) => (path * 20000 + Math.round(s * 2)) * 8 + turn;
const spotOf = (key: number) => ({ turn: key % 8, s: (Math.floor(key / 8) % 20000) / 2, path: Math.floor(key / 160000) });

/** the flight of a body: thrown from (x, y, z) along (dx, dz), `far` metres on level ground and `high` metres up */
export function flight(map: MapData, x: number, y: number, z: number, dx: number, dz: number, far: number, high: number, path?: (x: number, y: number, z: number) => void): Omit<Landing, 'back'> {
  const up = Math.sqrt(2 * GRAVITY * high), out = (far * GRAVITY) / (2 * up), dt = 1 / 30;
  let vy = up, t = 0, floor = y;
  for (;;) {
    path?.(x, y, z);
    vy -= GRAVITY * dt; x += dx * out * dt; z += dz * out * dt; t += dt;
    floor = floorAt(map, x, z, y + 1); y += vy * dt;
    if (y <= CHASM_FLOOR + 5 || t > 6 || (y <= floor && vy < 0)) break;
  }
  const gone = floor < CHASM_FLOOR + 8;
  if (!gone) y = floor;
  path?.(x, y, z);
  return { x, y, z, air: t, up: high, gone };
}

/** metres of road left from where somebody of route `own` at arc length s goes on when he comes down at (x, y, z): as World finds the road again */
export function leftFrom(map: MapData, own: number, s0: number, x: number, y: number, z: number): number {
  let best = 1e9, left = 0;
  for (const p of map.paths) {
    if (map.over === null && p.id !== map.paths[own].id) continue;
    for (let k = 0; k < p.y.length; k++) {
      if (map.over === null ? Math.abs(p.cum[k] - s0) > 30 : Math.abs(p.y[k] - y) > LEVEL_GAP) continue;
      const d = hypot2(p.pts[k * 2] - x, p.pts[k * 2 + 1] - z) + (p === map.paths[own] ? 0 : 8);
      if (d < best) { best = d; left = p.length - p.cum[k]; }
    }
  }
  return left;
}

const bent = (tx: number, tz: number, turn: number) => { const a = (turn * Math.PI) / 4, c = Math.cos(a), s = Math.sin(a); return [-tx * c + tz * s, -tz * c - tx * s] as const; };

export const spotAt = (p: Path, path: number, s: number): Spot => { pathPoint(p, s, P); return { path, s, x: P.x, y: roadY(p, s), z: P.z, tx: P.tx, tz: P.tz }; };
/** the road beside a tower at (x, y, z) where a plate can lie, the nearest first */
export function plateSpot(map: MapData, x: number, y: number, z: number, range: number, taken: (x: number, y: number, z: number) => boolean): Spot | null {
  let best: Spot | null = null, bd = range;
  for (let i = 0; i < map.paths.length; i++) {
    const p = map.paths[i];
    for (let k = 0; k < p.y.length; k++) {
      const px = p.pts[k * 2], pz = p.pts[k * 2 + 1], d = hypot2(px - x, pz - z);
      if (d >= bd - 0.01) continue;
      const s = p.cum[k], py = p.y[k], g = heightAt(map, px, pz);
      if (s < PLATE.rift || s > p.length - PLATE.gate || Math.abs(py - y) > PLATE.climb || (p.lvl[k] ? py < g - 1 : g < CHASM_FLOOR + 8) || roofed(map, px, pz, py) || taken(px, py, pz)) continue;
      bd = d; best = { path: i, s, x: px, y: py, z: pz, tx: 0, tz: 0 };
    }
  }
  return best && spotAt(map.paths[best.path], best.path, Math.round(best.s * 2) / 2); // to the half metre a tower remembers, so that what the hand shows is what it does
}
/** too little room above it to throw anybody */
const roofed = (map: MapData, x: number, z: number, y: number) => { const o = overAt(map, x, z); return o === o && o > y + 2; };

/** would it bring somebody nearer who flies shorter, further or from the side of the plate? */
function helps(map: MapData, at: Spot, dx: number, dz: number, reach: number, left: number): boolean {
  for (let d = 2; d < reach * 1.2; d += 2) for (let o = -2; o <= 2; o += 2) {
    const x = at.x + dx * d - dz * o, z = at.z + dz * d + dx * o, y = floorAt(map, x, z, at.y + 1);
    if (y > CHASM_FLOOR + 8 && leftFrom(map, at.path, at.s, x, y, z) < left - PLATE.gain) return true;
  }
  return false;
}
/** every way a plate there can throw without helping anybody along, the best first: over an edge, then far back. Looked up once per spot and reach, as the hand asks every frame */
export function waysFrom(map: MapData, at: Spot, reach: number): readonly Throw[] {
  let m = known.get(map); if (!m) known.set(map, m = new Map());
  const key = `${at.path},${at.s},${reach.toFixed(3)}`; let l = m.get(key);
  if (!l) { if (m.size > 3000) m.clear(); m.set(key, l = throwsFrom(map, at, reach)); }
  return l;
}
const known = new WeakMap<MapData, Map<string, readonly Throw[]>>();
function throwsFrom(map: MapData, at: Spot, reach: number): Throw[] {
  const out: Throw[] = [], left = map.paths[at.path].length - at.s;
  for (let turn = 0; turn < 8; turn++) {
    const [dx, dz] = bent(at.tx, at.tz, turn);
    const land = (mass: number): Landing => {
      const l = flight(map, at.x, at.y, at.z, dx, dz, reach * flies(mass), reach * PLATE.high * rises(mass));
      return { ...l, back: l.gone ? 0 : leftFrom(map, at.path, at.s, l.x, l.y, l.z) - left };
    };
    const far = land(1), near = land(3);
    if ((!far.gone && far.back < -PLATE.gain) || (!near.gone && near.back < -PLATE.gain)) continue;
    if (helps(map, at, dx, dz, reach, left)) continue;
    out.push({ ...at, key: keyOf(at.path, at.s, turn), turn, dx, dz, far, near, score: (far.gone ? 40 : Math.min(38, far.back)) + (near.gone ? 20 : Math.min(18, near.back)) - Math.min(turn, 8 - turn) * 0.1 });
  }
  return out.sort((a, b) => b.score - a.score || a.turn - b.turn);
}
/** which way it throws, in words: along the road, or to which side of it. No two turns of one plate say the same */
export function wayWords(c: Pick<Throw, 'turn' | 'dx' | 'dz' | 'tx' | 'tz'>): string {
  if (c.turn === 0) return 'back up the road';
  if (c.turn === 4) return 'on down the road';
  const along = c.dx * c.tx + c.dz * c.tz, x = c.dx - along * c.tx, z = c.dz - along * c.tz;
  const side = Math.abs(x) > Math.abs(z) ? (x < 0 ? 'west' : 'east') : z < 0 ? 'north' : 'south';
  return c.turn === 2 || c.turn === 6 ? `sideways, to the ${side}` : `${c.turn === 1 || c.turn === 7 ? 'back' : 'on'} and to the ${side}`;
}
/** the way that was asked for; the best one if none was, or if it is not to be had there */
export const pickThrow = (l: readonly Throw[], way = -1): Throw | null => (way >= 0 ? l.find((c) => c.turn === way % 8) : undefined) ?? l[0] ?? null;

/** the plates of a tower: the one that was turned, and with Volley its neighbours up and down the road, each as near to that way as is no help to anybody where it lies */
export function layPlates(map: MapData, on: Throw, s: TowerStats, taken: (x: number, y: number, z: number) => boolean = () => false): { plates: Plate[]; throws: Throw[] } {
  const p = map.paths[on.path], half = halfOf(s), reach = reachOf(s), plates: Plate[] = [], throws: Throw[] = [], off = (c: Throw) => Math.min((c.turn - on.turn + 8) % 8, (on.turn - c.turn + 8) % 8);
  for (let k = 0; k < Math.min(7, s.projectiles); k++) {
    const q = Math.round((on.s + (k % 2 ? -1 : 1) * Math.ceil(k / 2) * (half * 2 + 0.5)) * 2) / 2;
    if (k && (q < PLATE.rift || q > p.length - PLATE.gate)) continue;
    const at = k ? spotAt(p, on.path, q) : on;
    if (k && (floorAt(map, at.x, at.z, at.y + 1) < at.y - 2 || roofed(map, at.x, at.z, at.y) || taken(at.x, at.y, at.z))) continue;
    const c = k ? [...waysFrom(map, at, reach)].sort((a, b) => off(a) - off(b) || b.score - a.score)[0] : on;
    if (!c) continue;
    throws.push(c); plates.push({ x: at.x, y: at.y, z: at.z, tx: at.tx, tz: at.tz, dx: c.dx, dz: c.dz, half, rise: (roadY(p, q + half) - roadY(p, q - half)) / (2 * half) });
  }
  return { plates, throws };
}
/** one plate on the road, for the renderer too */
export interface Plate { x: number; y: number; z: number; tx: number; tz: number; dx: number; dz: number; half: number; /** the slope of the road along its tangent */ rise: number }

interface Host {
  share: number;
  rnd: () => number;
  eArcN: Uint8Array; eNextShove: Float32Array;
  afflict(i: number, t: Tower, hit: number): void;
  takeQuery(): number[]; dropQuery(): void; nearAt(x: number, y: number, z: number, r: number): number[];
  applyStatus(i: number, el: ElementId, dmg: number, by: number, power?: number): void;
  isElite(i: number): boolean;
  paintGround(x: number, y: number, z: number, r: number, el: ElementId, dmg: number, owner: number): void;
  addField(kind: string, el: ElementId, x: number, y: number, z: number, r: number, life: number, towerId: number): unknown;
  shotFired(t: Tower, gen: number): void;
  cataclysm(t: Tower, i: number, hit: number): void;
}
interface Snap { towerId: number; plate: number; wait: number; dmg: number; force: number; hole: boolean }
/** heavies are shoved no more often than this (World: HEAVY_SHOVE) */
const HEAVY_SHOVE = 3, LOOKS = 10;

export class Plates {
  /** blows still to come: the other plates of a Volley, the second blow of a Boomerang */
  snaps: Snap[] = [];
  /** per enemy: the tower whose throw it is in, the damage its fall deals, bounces left, how often a bonus cast has been passed on */
  private from: Int32Array; private blow: Float32Array; private hops: Uint8Array; private gen: Uint8Array; /** Relay: a second plate waits where it lands */ private on2: Uint8Array;
  private marked = new Map<number, { t: number; hole: boolean }>();
  private seen = new Map<number, { on: Throw | null; ways: readonly Throw[]; plates: Plate[]; throws: Throw[] }>();
  private h: Host;
  constructor(private w: World, max: number) {
    this.from = new Int32Array(max); this.blow = new Float32Array(max); this.hops = new Uint8Array(max); this.gen = new Uint8Array(max); this.on2 = new Uint8Array(max);
    this.h = w as unknown as Host;
  }
  /** a new enemy in slot i */
  fresh(i: number) { this.from[i] = 0; }
  reset() { this.snaps.length = 0; this.marked.clear(); this.from.fill(0); }

  // ---- where the plate lies and how it is turned ----
  /** the ways a plate can be turned beside a spot that has no tower yet, or beside one that is about to be moved there (`id`) */
  waysAt(id: number, x: number, y: number, z: number, range: number, reach: number): readonly Throw[] {
    this.settle();
    const at = plateSpot(this.w.map, x, y, z, range, (px, py, pz) => this.taken(id, px, py, pz));
    return at ? waysFrom(this.w.map, at, reach) : [];
  }
  /** all the plates of a tower in the hand that would throw like `on`: as they will lie, clear of palisades and of other plates */
  row(id: number, on: Throw, s: TowerStats) { return layPlates(this.w.map, on, s, (x, y, z) => this.taken(id, x, y, z, id >= 0)); }
  /** lays what stands before a new one looks for room: after loading nobody may have asked for it yet */
  private settle() { const t = this.w.towers.find((o) => o.recipe.delivery === 'spring'); if (t) this.look(t); }
  /** does something lie there? `side`: what is asked for is a second plate of tower `id`, which gives way to those of older towers and to every first plate */
  private taken(id: number, x: number, y: number, z: number, side = false): boolean {
    for (const o of this.w.towers) {
      if (o.recipe.delivery !== 'spring' || o.id === id || o.way === undefined || o.way < 0) continue;
      if ((!side || o.id < id) && this.seen.get(o.id)?.plates.some((q) => hypot2(q.x - x, q.z - z) < PLATE.apart - 0.4 && Math.abs(q.y - y) < LEVEL_GAP)) return true;
      const q = spotOf(o.way), p = this.w.map.paths[q.path];
      if (!p) continue;
      pathPoint(p, q.s, P);
      if (hypot2(P.x - x, P.z - z) < PLATE.apart && Math.abs(p.y[pathSeg(p, q.s)] - y) < LEVEL_GAP) return true;
    }
    for (const b of this.w.barricades) if (hypot2(b.x - x, b.z - z) < 4 && Math.abs(b.y - y) < LEVEL_GAP) return true;
    return false;
  }
  /** what decides where every plate lies, in one number: towers that have one, their reach, and the palisades */
  private lie(): number {
    let h = 7;
    const add = (v: number) => { h = (Math.imul(h, 31) + Math.round(v * 16)) | 0; };
    for (const t of this.w.towers) if (t.recipe.delivery === 'spring') { add(t.id); add(t.x); add(t.z); add(t.way ?? -2); add(this.w.effectiveRange(t)); add(reachOf(t.stats)); add(t.stats.projectiles); add(t.stats.size); }
    for (const b of this.w.barricades) { add(b.id); add(b.x); add(b.z); }
    return h;
  }
  private laid: number | null = null;
  /** Lays all plates anew when a tower, a rune or a palisade has changed: first every tower's own, then the rows of Volley from the oldest tower on. It
   *  must not matter in what order things came to be: a run that is loaded has the same plates as before. */
  private look(t: Tower) {
    if (this.laid !== this.lie() || !this.seen.has(t.id)) {
      const all = this.w.towers.filter((o) => o.recipe.delivery === 'spring' || o === t).sort((a, b) => a.id - b.id), on = new Map<number, ReturnType<Plates['main']>>();
      this.seen.clear();
      for (let k = 0, was = NaN; k < 6; k++) { const now = all.reduce((h, o) => (Math.imul(h, 31) + (o.way ?? -2)) | 0, 7); if (now === was) break; was = now; for (const o of all) on.set(o.id, this.main(o)); } // one that gave up its place leaves it to those before it
      for (const o of all) {
        const m = on.get(o.id)!;
        this.seen.set(o.id, { ...m, ...(m.on ? layPlates(this.w.map, m.on, o.stats, (x, y, z) => this.taken(o.id, x, y, z, true)) : { plates: [], throws: [] }) });
        if (m.on) o.aimYaw = Math.atan2(m.on.x - o.x, m.on.z - o.z);
      }
      this.laid = this.lie();
    }
    return this.seen.get(t.id)!;
  }
  /** its first plate: it stays where it was laid while the tower can reach it */
  private main(t: Tower) {
    const s = t.stats, range = this.w.effectiveRange(t), map = this.w.map;
    let at: Spot | null = null, turn = -1;
    if (t.way !== undefined && t.way >= 0) {
      const q = spotOf(t.way), p = map.paths[q.path]; turn = q.turn;
      if (p) { const o = spotAt(p, q.path, q.s); if (hypot2(o.x - t.x, o.z - t.z) <= range + 0.5) at = o; }
    }
    at ??= plateSpot(map, t.x, t.y, t.z, range, (x, y, z) => this.taken(t.id, x, y, z));
    const ways = at ? waysFrom(map, at, reachOf(s)) : [], on = pickThrow(ways, turn);
    t.way = on ? on.key : -1;
    return { on, ways };
  }
  waysOf(t: Tower): readonly Throw[] { return this.look(t).ways; }
  platesOf(t: Tower): Plate[] { return this.look(t).plates; }
  /** how each of them throws */
  throwsOf(t: Tower): Throw[] { return this.look(t).throws; }
  throwOf(t: Tower): Throw | null { return this.look(t).on; }
  /** turns it to the next way round; false when there is only one */
  turnTo(t: Tower): boolean { const n = nextTurn(this.waysOf(t), this.throwOf(t)); if (!n) return false; t.way = n.key; this.look(t); return true; }

  // ---- the blow ----
  /** a loaded plate: has it gone off? The wait for the next blow, or 0 */
  ready(t: Tower, dt: number, wait: number): number {
    const w = this.w;
    if (Math.floor(w.time * LOOKS) === Math.floor((w.time - dt) * LOOKS)) return 0;
    const plates = this.platesOf(t);
    if (!plates.length || t.cooldown > 0) return 0;
    let on = 0, first = -1;
    for (const p of plates) for (const i of this.on(p)) { on += ENEMY_TYPES[w.eType[i]].mass; if (first < 0) first = i; }
    if (on < PLATE.trip) { t.held = 0; return 0; }
    if (on < PLATE.full && (t.held = (t.held ?? 0) + 1 / LOOKS) < PLATE.wait - 1e-6) return 0;
    const s = t.stats, h = this.h, swell = s.growing > 1 ? Math.min(s.growing, 1 + PLATE.swell * (w.time - (t.lastShot ?? -9))) : 1;
    t.held = 0; t.firing = 1; t.lastShot = w.time; t.shotCounter++;
    h.shotFired(t, 0); h.cataclysm(t, first, s.damage);
    const hole = s.vortexEvery > 0 && t.shotCounter % s.vortexEvery === 0, dmg = s.damage * (1 + PLATE.ramHit * s.accel) * swell;
    plates.forEach((_, k) => this.snaps.push({ towerId: t.id, plate: k, wait: k * PLATE.gap, dmg, force: swell, hole: hole && k === 0 }));
    if (s.returns) plates.forEach((_, k) => this.snaps.push({ towerId: t.id, plate: k, wait: PLATE.again + k * PLATE.gap, dmg: dmg * HOMEWARD, force: HOMEWARD * swell, hole: false }));
    return s.duplicate && h.rnd() < 0.25 * s.duplicate ? PLATE.again + 0.4 : wait;
  }
  /** who stands on it */
  private on(p: Plate): number[] {
    const w = this.w, out: number[] = [];
    for (const i of w.nearAt(p.x, p.y + 1, p.z, p.half * 1.42)) {
      if (w.aloft(i) || w.eBuried[i] || w.eAir[i] || w.ePath[i] < 0) continue;
      const x = w.eX[i] - p.x, z = w.eZ[i] - p.z;
      if (Math.abs(x * p.dx + z * p.dz) < p.half + 0.3 && Math.abs(x * p.dz - z * p.dx) < p.half + 0.3) out.push(i);
    }
    return out;
  }
  update(dt: number) {
    if (!this.snaps.length) return;
    const due: Snap[] = [];
    for (const s of this.snaps) if ((s.wait -= dt) <= 0) due.push(s);
    if (!due.length) return;
    this.snaps = this.snaps.filter((s) => s.wait > 0);
    for (const s of due) {
      const t = this.w.towerById(s.towerId), p = t?.recipe.delivery === 'spring' ? this.platesOf(t)[s.plate] : undefined; // sold or reforged meanwhile: nothing left to snap
      if (!t || !p) continue;
      const on = this.on(p);
      this.w.events.push({ t: 'spring', at: 'snap', id: t.id, plate: s.plate, x: p.x, y: p.y, z: p.z, r: p.half, yaw: Math.atan2(p.dx, p.dz), n: on.length, element: t.recipe.element });
      if (s.hole) this.marked.set(t.id, { t: this.w.time - 9, hole: true });
      this.hurl(t, on, p, s.dmg, s.force, 0);
    }
  }
  /** Recast: whoever stands round that spot is thrown the way the plate throws */
  recast(t: Tower, x: number, y: number, z: number, dmg: number, gen: number) {
    const o = this.throwOf(t), w = this.w;
    if (!o) return;
    const on = w.nearAt(x, y, z, PLATE.half * 0.9).filter((i) => !w.aloft(i) && !w.eBuried[i] && !w.eAir[i] && w.ePath[i] >= 0);
    this.hurl(t, on, { ...o, half: PLATE.half, rise: 0 }, dmg, 0.6, gen);
  }

  /** the throw itself */
  private hurl(t: Tower, on: number[], p: Plate, dmg: number, force: number, gen: number) {
    if (!on.length) return;
    const w = this.w, h = this.h, s = t.stats, by = w.led.row(t.id), lift = liftOf(s) * Math.max(1, force);
    if (s.path.few && on.length > s.path.few) on = [...on].sort((a, b) => w.eS[b] - w.eS[a]).slice(0, s.path.few);
    let all = 0, prey = -1;
    for (const i of on) { all += Math.min(PLATE.lift, ENEMY_TYPES[w.eType[i]].mass); if (prey < 0 || w.eMaxHp[i] > w.eMaxHp[prey]) prey = i; }
    const pull = Math.max(PLATE.least, Math.min(1, lift / all)) * Math.min(1, force), reach = reachOf(s) * pull;
    let dx = p.dx * reach, dz = p.dz * reach;
    const fell = Math.max(PLATE.soft, Math.min(PLATE.hard, Math.sqrt(reach / PLATE.whole)));
    const ahead = p.dx * p.tx + p.dz * p.tz;
    if (s.homing > 0 && !flight(w.map, p.x, p.y, p.z, p.dx, p.dz, reach, reach * PLATE.high).gone) { // to where most of them are
      let n = 0, mx = 0, mz = 0;
      for (const i of w.nearAt(p.x + dx, p.y + 1, p.z + dz, PLATE.seek + 1.5)) if (!w.aloft(i) && !on.includes(i)) { n++; mx += w.eX[i]; mz += w.eZ[i]; }
      if (n) {
        mx = mx / n - p.x - dx; mz = mz / n - p.z - dz;
        const l = hypot2(mx, mz), k = l > PLATE.seek ? PLATE.seek / l : 1, on2 = ((dx + mx * k) * p.tx + (dz + mz * k) * p.tz);
        if (on2 < 1) { dx += mx * k; dz += mz * k; }
      }
    }
    for (const i of on) {
      if (!w.eAlive[i]) continue;
      const def = ENEMY_TYPES[w.eType[i]], mass = def.mass, heavy = mass >= 6;
      w.eLastTower[i] = t.id;
      // the hinge is at the end it throws towards, and the free end throws further; the same for the same enemy, so that nothing random moves
      const lever = 1 + 0.16 * Math.max(-1, Math.min(1, -((w.eX[i] - p.x) * p.dx + (w.eZ[i] - p.z) * p.dz) / p.half)), odd = 0.94 + (((i * 7919) % 97) / 97) * 0.12;
      const far = flies(mass) * lever * odd, high = reach * PLATE.high * rises(mass) * lever * odd;
      let mx = dx * far, mz = dz * far;
      if (heavy && (ahead > 0.1 || this.drops(p, w.eX[i] + mx, w.eY[i], w.eZ[i] + mz))) { const l = hypot2(mx, mz); mx = -p.tx * l; mz = -p.tz * l; } // too heavy to go over an edge: it hops back up the road
      const up = Math.sqrt(2 * GRAVITY * high), air = (2 * up) / GRAVITY, l = hypot2(mx, mz) || 1, was = w.eS[i];
      let flew: boolean;
      if (heavy) {
        if (w.eStatue[i]) { w.fling(i, mx, mz, 0, 1, by); continue; }
        flew = w.time >= h.eNextShove[i] && w.delay(i, air + 0.3);
        if (flew) { h.eNextShove[i] = w.time + HEAVY_SHOVE; w.led.shove(i, by); w.eAir[i] = 1; w.ePanic[i] = 0; w.eVx[i] = mx / air; w.eVz[i] = mz / air; w.eVy[i] = up; w.eKick[i] = up; w.eTurn[i] = 0.001; }
      } else {
        const own = Math.sqrt(Math.max(1, mass)); // fling's speeds are a goblin's
        flew = w.fling(i, mx, mz, (l / air) * own, up * own, by);
        if (flew) { w.eKick[i] = w.eVy[i]; w.eTurn[i] = (Math.max(1, Math.round(air * SIEGE.turns)) * Math.PI * 2 * (w.eVy[i] / up)) / air; w.delay(i, SIEGE.lie - 0.3 + (0.5 * l) / Math.max(1, w.eSpeed[i])); }
      }
      if (!w.eAlive[i]) continue;
      w.eTossS[i] = was;
      const share = s.beside < 1 && i !== prey ? s.beside : 1, blow = dmg * share;
      this.from[i] = flew ? t.id : 0; this.blow[i] = blow * fell; this.hops[i] = s.bounce > 0 ? Math.min(2, Math.ceil(s.bounce / 8)) : 0; this.gen[i] = gen; this.on2[i] = flew && !heavy && s.path.relay ? PASS.times : 0; if (s.path.relay || s.path.shot) { t.vast = 2.5; t.vastT = w.time + 6; }
      w.hurt(i, blow * PLATE.slam, t.recipe.element, t.id, false, gen);
      if (!flew && w.eAlive[i]) this.fallen(i, t, blow * fell, gen); // it kept its feet: the blow is all it gets
    }
  }
  private drops(p: Plate, x: number, y: number, z: number): boolean { return floorAt(this.w.map, x, z, y + 1) < Math.min(p.y, y) - 3; }

  /** enemy i has come down (World.enemyAirborne) */
  landed(i: number) {
    const id = this.from[i];
    if (!id) return;
    this.from[i] = 0;
    const w = this.w, t = w.towerById(id);
    if (!t) return;
    const def = ENEMY_TYPES[w.eType[i]], s = t.stats, x = w.eX[i], y = w.eY[i], z = w.eZ[i], vx = w.eVx[i] * 5, vz = w.eVz[i] * 5, blow = this.blow[i], gen = this.gen[i], el = t.recipe.element, by = w.led.row(id);
    if (def.mass >= 6) w.eDown[i] = 0;
    // what the throw leaves behind, once
    const m = this.marked.get(id);
    if (gen === 0 && (!m || w.time - m.t > PLATE.again * 0.8)) {
      this.marked.set(id, { t: w.time, hole: false });
      this.h.paintGround(x, y, z, PLATE.patch, el, blow * PLATE.ground, id);
      if (t.recipe.element2) this.h.paintGround(x, y, z, PLATE.patch, t.recipe.element2, blow * PLATE.ground * 0.5, id);
      if (s.lingering > 0) for (const e of s.elements) this.h.addField(FIELD[e], e, x, y, z, 2.8, s.lingering, id);
      if (m?.hole) w.singularity(x, y + 1, z, 5.5, 3, s.damage * 0.35, id);
    }
    // those it falls on
    w.nearAt(x, y + 0.8, z, s.aoe);
    const hits = this.h.takeQuery(), most = PLATE.under + s.pierce;
    const crash = blow * PLATE.crash * Math.min(1.8, Math.sqrt(Math.max(1, def.mass)));
    let n = 0;
    for (const j of hits) {
      if (n >= most) break;
      if (j === i || !w.eAlive[j] || w.eAir[j] || w.eBuried[j] || w.aloft(j)) continue;
      n++;
      w.eLastTower[j] = id;
      this.h.applyStatus(j, el, crash, by, el === 'fire' ? PLATE.burn : 1);
      w.hurt(j, crash, el, id, false, gen);
      if (w.eAlive[j] && n < 3 && ENEMY_TYPES[w.eType[j]].mass <= def.mass) w.fling(j, w.eX[j] - x || vx, w.eZ[j] - z || vz, 3, 6, by); // it bowls them over
    }
    this.h.dropQuery();
    w.events.push({ t: 'spring', at: 'crash', id, plate: 0, x, y, z, r: def.radius * w.eScale[i], yaw: Math.atan2(vx, vz), n, element: el });
    if (s.split > 0) this.splinters(t, i, x, y, z, blow, gen);
    if (s.path.shot) w.explode(x, y + 0.6, z, SHOT.radius, blow * SHOT.share, el, id, gen + 1, 2, false);
    if (this.on2[i]) { this.on2[i]--; if (w.eAlive[i] && this.sendOn(i, t, vx, vz, blow, gen)) return; }
    if (w.eAlive[i]) this.fallen(i, t, blow, gen);
    if (w.eAlive[i] && this.hops[i] > 0) { // Ricochet: up again, half as far
      this.hops[i]--; w.eDown[i] = 0; w.eSteady[i] = 0;
      const own = Math.sqrt(Math.max(1, def.mass)), v = hypot2(vx, vz), up = Math.max(6, Math.min(12, v)) / own;
      if (def.mass < 6 && v > 1 && !this.over(x + (vx / v) * 7, y, z + (vz / v) * 7) && w.fling(i, vx, vz, Math.min(7, v * 0.7) * own, up * own, by)) { w.eKick[i] = w.eVy[i]; w.eTurn[i] = 9; w.eTossS[i] = w.eS[i]; this.from[i] = id; this.blow[i] = blow * 0.6; }
    }
  }
  /** Relay: the second plate throws it on the way it came, or back up its road if that would help it */
  private sendOn(i: number, t: Tower, vx: number, vz: number, blow: number, gen: number): boolean {
    const w = this.w, def = ENEMY_TYPES[w.eType[i]], own = Math.sqrt(Math.max(1, def.mass)), v = hypot2(vx, vz); if (v < 1) return false;
    const x = w.eX[i], y = w.eY[i], z = w.eZ[i], p = w.map.paths[w.ePath[i]], reach = reachOf(t.stats) * flies(def.mass) * 0.9, high = reach * PLATE.high * 0.8;
    let dx = vx / v, dz = vz / v; const left = leftFrom(w.map, w.ePath[i], w.eS[i], x, y, z), f = flight(w.map, x, y, z, dx, dz, reach, high);
    if (!f.gone && leftFrom(w.map, w.ePath[i], w.eS[i], f.x, f.y, f.z) < left) { pathPoint(p, w.eS[i], P); dx = -P.tx; dz = -P.tz; }
    const up = Math.sqrt(2 * GRAVITY * high), air = (2 * up) / GRAVITY, down = w.eDown[i], steady = w.eSteady[i]; w.eDown[i] = 0; w.eSteady[i] = 0;
    if (!w.fling(i, dx, dz, (reach / air) * own, up * own, w.led.row(t.id))) { w.eDown[i] = down; w.eSteady[i] = steady; return false; }
    w.eKick[i] = w.eVy[i]; w.eTurn[i] = 9; w.eTossS[i] = w.eS[i]; this.from[i] = t.id; this.blow[i] = blow * PASS.harder; this.gen[i] = gen;
    w.events.push({ t: 'spring', at: 'snap', id: t.id, plate: 9, x, y, z, r: PLATE.half * 0.8, yaw: Math.atan2(dx, dz), n: 1, element: t.recipe.element });
    this.fallen(i, t, blow, gen);
    return true;
  }
  private over(x: number, y: number, z: number) { return floorAt(this.w.map, x, z, y + 1) < CHASM_FLOOR + 8; }

  /** the hurt of the fall itself */
  private fallen(i: number, t: Tower, blow: number, gen: number) {
    const w = this.w, h = this.h, s = t.stats, el = t.recipe.element, by = w.led.row(t.id), hit = blow * PLATE.fall, x = w.eX[i], y = w.hitY(i), z = w.eZ[i];
    const crit = h.rnd() < s.crit + (s.eliteCrit > 0 && h.isElite(i) ? s.eliteCrit : 0);
    w.eLastTower[i] = t.id;
    h.applyStatus(i, el, hit, by, el === 'fire' ? PLATE.burn : 1);
    if (t.recipe.element2) h.applyStatus(i, t.recipe.element2, hit * 0.5, by, t.recipe.element2 === 'fire' ? PLATE.burn : 1);
    w.hurt(i, hit * (crit ? critOf(s) : 1), el, t.id, crit, gen);
    if (w.eAlive[i] && (s.bleed > 0 || s.curse > 0 || s.catalystEvery > 0 || s.shred > 0)) for (let k = 0; k < PLATE.wounds && w.eAlive[i]; k++) h.afflict(i, t, hit);
    if (s.blasts > 0 && gen === 0) w.explode(x, y, z, s.aoe, hit * 0.35 * s.blasts, el, t.id, 1, 0, false);
    if (s.chain > 0) w.chainFrom(t, x, y, z, i, s.chain, hit * s.chainFalloff, el, gen + 1);
    const wh = s.trigger.when;
    if ((wh === 'hit' && h.rnd() < s.trigger.chance) || (wh === 'crit' && crit)) w.fireTrigger(t, x, y, z, gen, i);
  }
  /** Fracture: what the falling body smashes flies about */
  private splinters(t: Tower, i: number, x: number, y: number, z: number, blow: number, gen: number) {
    const w = this.w, s = t.stats, el = t.recipe.element;
    w.nearAt(x, y + 1, z, PLATE.chips);
    const hits = this.h.takeQuery();
    let n = 0;
    for (let k = 0; k < hits.length && n < s.split * Math.max(1, s.splitDepth); k++) {
      const j = hits[(k * 7 + i) % hits.length];
      if (j === i || !w.eAlive[j] || w.eBuried[j]) continue;
      n++; w.eLastTower[j] = t.id;
      w.events.push({ t: 'spring', at: 'chip', id: t.id, plate: 0, x, y: y + 0.6, z, r: 1, yaw: Math.atan2(w.eX[j] - x, w.eZ[j] - z), n: 1, element: el });
      this.h.applyStatus(j, el, blow * PLATE.chip * 0.5, w.led.row(t.id), el === 'fire' ? PLATE.burn : 1);
      w.hurt(j, blow * PLATE.chip, el, t.id, false, gen + 1);
    }
    this.h.dropQuery();
  }
}
/** the next way round the circle, so that the button turns the plate and does not jump about */
export function nextTurn(l: readonly Throw[], on: Throw | null): Throw | null {
  if (!on || l.length < 2) return null;
  for (let k = 1; k < 8; k++) { const n = l.find((c) => c.turn === (on.turn + k) % 8); if (n) return n; }
  return null;
}
export const FIELD: Record<ElementId, string> = { fire: 'burn', frost: 'ice', poison: 'venom', lightning: 'static', gravity: 'singularity', gold: 'gold', arcane: 'arcane' };
/** height of the road at arc length s */
function roadY(p: Path, s: number): number {
  const k = pathSeg(p, s), j = Math.min(p.y.length - 1, k + 1), d = p.cum[j] - p.cum[k] || 1;
  return p.y[k] + (p.y[j] - p.y[k]) * Math.min(1, Math.max(0, (s - p.cum[k]) / d));
}
