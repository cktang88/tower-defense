// Boulder Cradle: a tower lets a great stone down onto the road beside it. The stone follows the road: faster downhill, tired uphill, slowed
// by every body it meets by that body's mass. It crushes who is under it, throws the rest aside (World.fling), and breaks on whoever is too
// heavy to throw. Which way it will go is worked out by the same physics before anything is paid for (`courses`).
import { ENEMY_TYPES } from './enemies';
import { CHASM_FLOOR, LEVEL_GAP, heightAt, overAt, pathPoint, pathSeg, type MapData, type Path } from './map';
import { hypot2 } from './fmath';
import { HOMEWARD, critOf } from './recipe';
import { DELIVERIES, type ElementId } from './components';
import { VERB } from './surface';
import { CHUTE, SLIDE, SNOW } from './paths';
import type { FxEvent, Tower } from './types';
import type { World } from './world';

/** m/s² on a thrown body (world.ts) */
const GRAVITY = 28;
export const ROLL = {
  /** pull of a slope, what a level road takes off a second, and drag by the square of the speed; the fastest it can go, and where it gives up */
  /** radius of an ordinary one, metres: most of the road's width; and in its cradle, where it still looks smaller */
  size: 2.1, bed: 1.36,
  pull: 20, flat: 0.35, drag: 0.003, max: 26, spent: 2.6,
  /** metres after which it has worn itself down */
  worn: 130,
  /** Ramjet: m/s² for every point */ push: 2.2,
  /** its weight against a goblin's 1: every body takes its share of the speed */
  weight: 160,
  /** how high and how far off the road it throws a goblin: at least so much, and so much more for every m/s it has; heavier ones less (World.fling) */
  up: 9.5, upBy: 0.45, out: 5.5, outBy: 0.75,
  /** down the chute, m/s; metres above the tower's foot it starts from; seconds between two stones of one release */
  chute: 9, lip: 2.6, gap: 0.55,
  /** a stone cannot be lifted onto a road more than this far above the cradle's foot */
  climb: 2.5,
  /** metres of road before the gate, and after a rift, where it goes no further */
  gate: 14, rift: 3,
  /** bodies on its way that let it go at once, and how long it waits for them once anybody is there */
  crew: 6, patience: 2.4,
  /** the least and the most its speed can make of a blow */
  soft: 0.35, hard: 2.6,
  /** share of the blow that juggernauts and bosses take: it is a weapon for crowds */
  giants: 0.85,
  /** wounds one blow leaves on who lives through it (Serrated Edge, Hex) */
  wounds: 4,
  /** the break-up: share of the blow */
  burst: 0.6,
  /** fire or ice the stone leaves, as a share of its blow; metres between two marks */
  trail: 0.1, mark: 1.3, /** seconds its fire burns: it dies out from the far end; and how far behind the stone it starts, in radii */ embers: 2.2, behind: 2,
  /** frost: growth a metre, and the most it grows to */
  snow: 0.012, snowMax: 1.7,
  /** a burn lasts three seconds however long the wait for the next stone was: so much of the usual one */
  burn: 0.3,
  /** metres between two blasts, or two fields, of a stone that leaves them; a blast's share of the blow, and a field's (it comes once in nine seconds, so it must be worth standing beside) */
  every: 4, blast: 2.6, ground: 2,
  /** Seeker: metres ahead it sees who is too heavy to throw, and goes round; how far off the middle it may go for that */
  see: 8, wide: 3.1,
  /** gravity: metres to each side it drags light enemies in from */
  drag2: 3.5,
  /** across the road: how far off the middle its banks throw it back, how much of the knock it keeps, and how strongly the hollow of the road pulls it in */
  bank: 1.3, spring: 0.62, hollow: 5,
  /** its fall, and what a hard landing gives back; higher than `hop` above the road it passes over them */
  fall: 28, bounce: 0.34, hop: 1.4,
  /** share of its health a barricade of yours loses when a boulder goes through it, and the speed the boulder keeps */
  ram: 0.1, rammed: 0.85, /** Ricochet: the least it leaves a big one with */ kick: 12,
  /** Ricochet: metres between two leaps, how hard it takes off (still low enough to run enemies over), and the share of its blow each landing deals round it, within so many metres */
  skip: 7, hopUp: 6.5, land: 0.4, shake: 4,
  /** Fracture: share of the blow, of the weight and of the size each piece has, how fast it leaves at least, and the leap over whoever broke the stone */
  piece: 0.85, /** bodies after which it falls apart by itself, and after which a hole opens in the thick of them (Singularity) */ crack: 12, thick: 7, light: 0.5, chip: 0.62, spring3: 11, leap: 8.5,
} as const;

/** one way a stone can take from a spot: along route `path` from arc length s in direction dir (1 to the gate, -1 up against the horde) */
export interface Course { /** what the tower remembers of it: road, direction and where it starts (pick) */ key: number; path: number; s: number; dir: 1 | -1; /** where it comes to rest on an empty road, if nobody is in the way */ end: number; length: number; score: number; x: number; z: number; y: number }

const P = { x: 0, z: 0, tx: 0, tz: 0 };
/** how often a second a loaded cradle looks along its road */
const LOOKS = 5;
/** height of the road at arc length s */
export function roadY(p: Path, s: number): number {
  const k = pathSeg(p, s), n = p.y.length, j = Math.min(n - 1, k + 1), d = p.cum[j] - p.cum[k] || 1;
  return p.y[k] + (p.y[j] - p.y[k]) * Math.min(1, Math.max(0, (s - p.cum[k]) / d));
}
/** the slope a stone feels there: metres up for every metre on, over its own length */
function rise(p: Path, s: number, dir: number): number {
  let l = slopes.get(p); // every half metre, once a map: a spot under the cursor asks thousands of times
  if (!l) { l = new Float32Array(Math.ceil(p.length * 2) + 2); for (let k = 0; k < l.length; k++) l[k] = (roadY(p, k / 2 + 2.5) - roadY(p, k / 2 - 2.5)) / 5; slopes.set(p, l); }
  const at = Math.min(l.length - 2, Math.max(0, s * 2)), k = Math.floor(at);
  return (l[k] + (l[k + 1] - l[k]) * (at - k)) * dir;
}
const slopes = new WeakMap<Path, Float32Array>();
/** speed after dt on an empty road: the one place this is decided, for the stone and for the lit road alike */
export function rolled(p: Path, s: number, dir: number, v: number, dt: number, accel = 0): number {
  return Math.min(ROLL.max, v + (-ROLL.pull * rise(p, s, dir) - ROLL.flat - ROLL.drag * v * v + ROLL.push * accel) * dt);
}
/** how fast an ordinary stone leaves the chute: what order the ways come in must not change when a tower grows */
const USUAL = 11;
const over = (p: Path, s: number, dir: number) => (dir > 0 ? s >= p.length - ROLL.gate : s <= ROLL.rift);
/** how far a stone gets on an empty road */
export function runOut(p: Path, s0: number, dir: 1 | -1, v0: number, accel = 0, stop?: (s: number) => boolean): { end: number; pace: number } {
  let s = s0, v = v0, t = 0, looked = -1;
  const shut = () => { const k = Math.floor(s * 2); return k !== looked && stop!((looked = k, s)); };
  while (v > ROLL.spent && !over(p, s, dir) && Math.abs(s - s0) < ROLL.worn && t < 60 && !(stop && shut())) { v = rolled(p, s, dir, v, 1 / 60, accel); s += dir * v * (1 / 60); t += 1 / 60; }
  return { end: Math.min(p.length, Math.max(0, s)), pace: t > 0 ? Math.abs(s - s0) / t : 0 };
}

/**
 * Every way a stone can take from a cradle at (x, y, z) that reaches `range` metres to the road, the best first: far, fast, and against
 * the horde rather than after it. Roads that share the ground count once, roads that part give one course each.
 */
export function courses(map: MapData, x: number, y: number, z: number, range: number, v0: number, accel = 0, stop?: (p: Path, s: number) => boolean): Course[] {
  const out: (Course & { mx: number; mz: number; ex: number; ez: number })[] = [];
  for (const p of map.paths) {
    let best = -1, bd = 1e9;
    const close = () => { if (best < 0) return; const s = p.cum[best]; best = -1; bd = 1e9; for (const dir of [-1, 1] as const) add(p, s, dir); };
    for (let k = 0; k < p.y.length; k++) {
      const px = p.pts[k * 2], pz = p.pts[k * 2 + 1], d = hypot2(px - x, pz - z), g = d <= range ? heightAt(map, px, pz) : 0;
      const ok = d <= range && p.y[k] <= y + ROLL.climb && g > CHASM_FLOOR + 8 && !(p.lvl[k] && p.y[k] < g - 1) && !roofed(map, px, pz, p.y[k], y);
      if (!ok) close(); else if (d < bd) { bd = d; best = k; }
    }
    close();
  }
  function add(p: Path, s: number, dir: 1 | -1) {
    if (over(p, s, dir)) return;
    const usual = runOut(p, s, dir, USUAL);
    if (Math.abs(usual.end - s) < 8) return;
    const { end } = runOut(p, s, dir, v0, accel, stop && ((q) => stop(p, q))), length = Math.abs(end - s);
    pathPoint(p, s, P); const x0 = P.x, z0 = P.z;
    pathPoint(p, (s + usual.end) / 2, P); const mx = P.x, mz = P.z;
    pathPoint(p, usual.end, P);
    const c = { key: (p.id * 2 + (dir > 0 ? 1 : 0)) * 1000 + Math.round(s), path: p.id, s, dir, end, length, score: Math.abs(usual.end - s) * usual.pace * (dir < 0 ? 1.15 : 1), x: x0, z: z0, y: roadY(p, s), mx, mz, ex: P.x, ez: P.z };
    if (!out.some((o) => hypot2(o.x - c.x, o.z - c.z) < 2 && hypot2(o.mx - mx, o.mz - mz) < 2.5 && hypot2(o.ex - P.x, o.ez - P.z) < 3)) out.push(c);
  }
  return out.sort((a, b) => b.score - a.score || a.path - b.path);
}
/** the way a tower was told to take; the best one if it was told nothing, or if that way is gone */
export function pick(l: readonly Course[], way = -1): Course | null {
  let best: Course | null = null;
  if (way >= 0) for (const c of l) if (Math.floor(c.key / 1000) === Math.floor(way / 1000) && (!best || Math.abs(c.key - way) < Math.abs(best.key - way))) best = c;
  return best ?? l[0] ?? null;
}
/** a deck lies between the cradle and that piece of road */
const roofed = (map: MapData, x: number, z: number, roadY: number, y: number) => { const o = overAt(map, x, z); return o === o && o > roadY + 2 && y > o - 1; };

export interface Stone {
  /** serial number; enemies remember the last one that hit them, and the pieces of one stone share it */
  id: number; mark: number; towerId: number;
  path: number; s: number; dir: 1 | -1;
  /** metres off the middle of the road, and its radius */
  u: number; r: number; r0: number;
  /** its speed across the road, and metres it is off the ground (over a crest, off a hard landing) */
  uv: number; lift: number; /** the barricade it went through last */ rammed?: number;
  v: number; x: number; y: number; z: number;
  /** the way it moves (how it turns while it rolls is the renderer's business: fx/boulder.ts) */
  yaw: number;
  /** 0 on the chute, 1 rolling, 2 falling into the gorge */
  state: 0 | 1 | 2;
  /** seconds until it starts (the second stone of a release), then seconds on the chute */
  wait: number; t: number;
  /** where it started: chute top, and the spot on the road */
  sx: number; sy: number; sz: number; s0: number;
  vy: number; age: number; gen: number; went: number; dmg: number; weight: number;
  element: ElementId; element2?: ElementId;
  through: number; bounce: number; back: boolean; homing: boolean; /** one of a Landslide, on its way back */ slide?: boolean;
  /** which of a release it is; Longshot: the toughest enemy so far, by its health when met */
  nth: number; prey: number;
  /** metres in all; Snowball: how much it has grown; times it may still turn round, and how much stronger each makes it */ trek: number; fat: number; turns: number[]; home?: number;
  marked: number; crunchT: number; bodies: number; /** Ricochet: where it leapt last, and whether it is in such a leap */ leapt?: number; high?: boolean; hole: boolean; split: number;
}

/** what the stones need of the World that is nobody else's business */
interface Host {
  /** Longshot (RUNES.longshot): the share of the next hit that lands */ share: number;
  cover: number;
  rnd: () => number;
  eArcN: Uint8Array; eTimer: Float32Array;
  afflict(i: number, t: Tower, hit: number): void;
  takeQuery(): number[]; dropQuery(): void; nearAt(x: number, y: number, z: number, r: number, buried?: boolean): number[];
  applyStatus(i: number, el: ElementId, dmg: number, by: number, power?: number): void;
  isElite(i: number): boolean;
  paintGround(x: number, y: number, z: number, r: number, el: ElementId, dmg: number, owner: number, gen?: number, life?: number): void;
  addField(kind: string, el: ElementId, x: number, y: number, z: number, r: number, life: number, towerId: number): unknown;
  shotFired(t: Tower, gen: number): void;
  cataclysm(t: Tower, i: number, hit: number): void;
}

export class Boulders {
  stones: Stone[] = [];
  private next = 1;
  /** per enemy: the last stone that hit it */
  private mark: Int32Array;
  private seen = new Map<number, { key: string; list: Course[] }>();
  private h: Host;
  constructor(private w: World, max: number) { this.mark = new Int32Array(max); this.h = w as unknown as Host; }

  /** a new enemy in slot i */
  fresh(i: number) { this.mark[i] = 0; }

  /** the ways its stone can take from where the tower stands now: palisades and fallen bridges end them */
  waysOf(t: Tower): Course[] { return this.waysAt(t.id, t.x, t.y, t.z, this.w.effectiveRange(t), t.stats.speed, t.stats.accel); }
  /** the same for a spot that has no cradle yet (`id` -1: the one in the hand) */
  waysAt(id: number, x: number, y: number, z: number, range: number, speed: number, accel: number): Course[] {
    const w = this.w, key = `${x},${z},${range.toFixed(1)},${speed.toFixed(1)},${accel},${w.barricades.length},${w.anyBridgeDown ? w.bridgeDown.map((b) => (b > 0 ? 1 : 0)).join('') : ''}`;
    let e = this.seen.get(id);
    if (!e || e.key !== key) this.seen.set(id, e = { key, list: courses(w.map, x, y, z, range, speed, accel, (p, s) => this.ends(p, s)) });
    return e.list;
  }
  courseOf(t: Tower): Course | null { return pick(this.waysOf(t), t.way); }
  /** the next way for its stones; false when there is only one */
  turnTo(t: Tower): boolean {
    const l = this.waysOf(t), c = this.courseOf(t);
    if (!c || l.length < 2) return false;
    t.way = l[(l.indexOf(c) + 1) % l.length].key;
    return true;
  }
  /** no road there: its bridge is down */
  private ends(p: Path, s: number): boolean {
    pathPoint(p, s, P);
    return !p.lvl[pathSeg(p, s)] && this.w.groundH(P.x, P.z) < CHASM_FLOOR + 8;
  }
  /** the barricade it touches there */
  private wall(x: number, y: number, z: number, r: number) {
    return this.w.barricades.find((b) => Math.abs(b.y - y) < LEVEL_GAP && Math.abs((x - b.x) * Math.sin(b.yaw) + (z - b.z) * Math.cos(b.yaw)) < r && hypot2(x - b.x, z - b.z) < 5.5);
  }

  /** a cradle at work: once its next stone is ready it lets it go when enough of them are on its way, or somebody has been there long enough */
  ready(t: Tower, dt: number): boolean {
    const w = this.w;
    if (Math.floor(w.time * LOOKS) === Math.floor((w.time - dt) * LOOKS)) return false;
    const c = this.courseOf(t);
    if (!c) return false;
    t.aimYaw = Math.atan2(c.x - t.x, c.z - t.z); // the cradle turns its lip to where the stone will land
    if (t.cooldown > 0) return false;
    const p = w.map.paths[c.path], far = Math.min(c.length, 55);
    let n = 0, first = -1;
    for (let d = 3; d <= far; d += 5) {
      pathPoint(p, c.s + c.dir * d, P);
      for (const i of w.nearAt(P.x, roadY(p, c.s + c.dir * d) + 1, P.z, 3, true)) if (!w.aloft(i)) { n++; if (first < 0) first = i; }
      if (n >= ROLL.crew) break;
    }
    if (!n) { t.held = 0; return false; }
    if (n < ROLL.crew && (t.held = (t.held ?? 0) + 1 / LOOKS) < ROLL.patience) return false;
    t.held = 0;
    this.release(t, c, first);
    return true;
  }

  private release(t: Tower, c: Course, first: number) {
    const s = t.stats, h = this.h, w = this.w;
    h.shotFired(t, 0);
    t.lastShot = w.time; t.shotCounter++;
    h.cataclysm(t, first, s.damage);
    const n = s.projectiles + (s.duplicate && h.rnd() < 0.25 * s.duplicate ? 1 : 0);
    for (let k = 0; k < n; k++) {
      const st = this.make(t, c.path, c.s, c.dir, s.damage, 0);
      st.nth = Math.min(k, s.projectiles - 1); st.wait = k * ROLL.gap; if (n > 1) st.r = st.r0 *= 0.85;
      st.hole = k === 0 && s.vortexEvery > 0 && t.shotCounter % Math.max(1, Math.round(s.vortexEvery / 2)) === 0;
    }
  }
  private make(t: Tower, path: number, s0: number, dir: 1 | -1, dmg: number, gen: number): Stone {
    const s = t.stats, r = ROLL.size * Math.sqrt(s.size / DELIVERIES.boulder.size), id = this.next++;
    const st: Stone = {
      id, mark: id, towerId: t.id, path, s: s0, dir, u: 0, uv: 0, lift: 0, r, r0: r, v: s.speed, x: t.x, y: t.y + ROLL.lip, z: t.z, yaw: 0, state: 0, wait: 0, t: 0,
      sx: t.x, sy: t.y + ROLL.lip, sz: t.z, s0, vy: 0, age: 0, gen, went: 0, dmg, weight: ROLL.weight * s.weight * (1 + 0.25 * s.pierce),
      element: t.recipe.element, element2: t.recipe.element2, through: s.through, bounce: Math.ceil(s.bounce / 3), back: s.returns || !!s.path.back, turns: gen > 0 ? [] : [...(s.path.back ? [s.path.back] : []), ...(s.returns ? [HOMEWARD] : [])], trek: 0, fat: 1, homing: s.homing > 0,
      nth: 0, prey: 0, marked: 0, crunchT: 0, bodies: 0, hole: false, split: s.split > 0 ? s.splitDepth : 0,
    };
    this.stones.push(st);
    return st;
  }

  /** the bonus cast Recast: a smaller stone from that spot, on along the tower's own course */
  recast(t: Tower, x: number, y: number, z: number, dmg: number, gen: number) {
    const c = this.courseOf(t);
    if (!c || this.stones.length > 120) return;
    const p = this.w.map.paths[c.path];
    let best = -1, bd = 25;
    for (let k = 0; k < p.y.length; k++) { const d = (p.pts[k * 2] - x) ** 2 + (p.pts[k * 2 + 1] - z) ** 2 + (Math.abs(p.y[k] - y) > 4 ? 99 : 0); if (d < bd) { bd = d; best = k; } }
    if (best < 0) return;
    const st = this.make(t, c.path, p.cum[best], c.dir, dmg, gen);
    st.state = 1; st.r = st.r0 *= 0.6; st.weight *= 0.4; st.split = 0; st.back = false; st.turns = [];
    this.place(st, p);
  }

  private place(st: Stone, p: Path) {
    // the road is drawn with corners: across it, it looks a little ahead and behind, or it would jump sideways in every one
    pathPoint(p, st.s - 1.5, P); const x0 = P.x, z0 = P.z;
    pathPoint(p, st.s + 1.5, P); let tx = P.x - x0, tz = P.z - z0; const d = hypot2(tx, tz) || 1; tx /= d; tz /= d;
    pathPoint(p, st.s, P);
    st.x = P.x - tz * st.u; st.z = P.z + tx * st.u; st.y = roadY(p, st.s) + st.lift + st.r;
    st.yaw = Math.atan2(tx * st.dir, tz * st.dir);
  }

  update(dt: number) {
    if (!this.stones.length) return;
    const w = this.w, n0 = this.stones.length;
    for (let k = 0; k < n0; k++) {
      const st = this.stones[k], t = w.towerById(st.towerId);
      if (st.wait > 0) { st.wait -= dt; continue; }
      if (!t) { this.shed(st, 'spent'); continue; } // sold: its stones crumble
      st.age += dt;
      if (st.state === 0) this.slide(st, dt); else if (st.state === 2) this.fall(st, dt); else this.rollOn(st, t, dt);
    }
    this.stones = this.stones.filter((s) => s.id > 0);
  }
  /** down the chute onto the road */
  private slide(st: Stone, dt: number) {
    const p = this.w.map.paths[st.path];
    st.t += dt;
    pathPoint(p, st.s0, P);
    const dx = P.x - st.sx, dz = P.z - st.sz, y1 = roadY(p, st.s0) + st.r0, all = Math.max(0.35, hypot2(dx, dz) / ROLL.chute), f = Math.min(1, st.t / all), g = f * f * (0.5 + 0.5 * f);
    st.x = st.sx + dx * g; st.z = st.sz + dz * g; st.y = st.sy + (y1 - st.sy) * f * f;
    st.r = ROLL.bed + (st.r0 - ROLL.bed) * Math.min(1, f * 1.4);
    st.yaw = Math.atan2(dx, dz);
    if (f >= 1) { st.state = 1; st.vy = 3; this.place(st, p); this.say('thud', st); }
  }
  private fall(st: Stone, dt: number) {
    st.vy -= 28 * dt; st.y += st.vy * dt; st.x += Math.sin(st.yaw) * st.v * dt; st.z += Math.cos(st.yaw) * st.v * dt;
    if (st.y < CHASM_FLOOR + 2) st.id = -1;
  }

  private rollOn(st: Stone, t: Tower, dt: number) {
    const w = this.w, h = this.h, s = t.stats, p = w.map.paths[st.path];
    st.v = rolled(p, st.s, st.dir, st.v, dt, s.accel);
    const step = st.v * dt, g0 = roadY(p, st.s);
    st.s += st.dir * step; st.went += step; st.trek += step;
    // up and down: it leaves the road over a crest, and comes back with a thud
    const g1 = roadY(p, st.s), along = (g1 - g0) / dt;
    st.vy -= ROLL.fall * dt;
    let foot = g0 + st.lift + st.vy * dt;
    if (foot <= g1) {
      const slam = along - st.vy; foot = g1; st.vy = along;
      if (slam > 2.5) { st.vy += slam * ROLL.bounce; if (slam > 4) this.say('thud', st); }
      if (st.high) { st.high = false; w.explode(st.x, st.y, st.z, ROLL.shake, st.dmg * ROLL.land * Math.ceil(s.bounce / 3), st.element, t.id, st.gen + 1, 0, false); }
      if (s.bounce > 0 && st.went - (st.leapt ?? 0) >= ROLL.skip) { st.leapt = st.went; st.high = true; st.vy = along + ROLL.hopUp; }
    }
    st.lift = foot - g1;
    // across: a bend throws it outwards, the hollow road draws it in, the banks throw it back; a Seeker rolls at them from side to side
    pathPoint(p, st.s, P); const tx = P.tx, tz = P.tz;
    pathPoint(p, st.s + st.dir * 4, P);
    let push = -ROLL.hollow * st.u - 1.2 * st.uv - ((P.tz * tx - P.tx * tz) / 4) * st.v * st.v * st.dir;
    if (st.homing) {
      let far = 1e9, want = 0; // the next one it has not met, whichever side it walks on
      let big = 1e9, round = 0, crowd = false; // it goes round a big one for the crowd behind it; a big one alone is what it rolls at
      for (const i of w.nearAt(st.x + tx * st.dir * ROLL.see * 0.5, st.y, st.z + tz * st.dir * ROLL.see * 0.5, ROLL.see * 0.6)) if (!w.aloft(i) && this.mark[i] !== st.mark && !w.eBuried[i]) {
        const at = (w.eX[i] - P.x) * -P.tz + (w.eZ[i] - P.z) * P.tx, on = ((w.eX[i] - st.x) * tx + (w.eZ[i] - st.z) * tz) * st.dir;
        if (on <= -1) continue;
        if (ENEMY_TYPES[w.eType[i]].mass < 6) crowd = true; else if (on < big) { big = on; round = at > 0 ? -ROLL.wide : ROLL.wide; want = Math.max(-2.4, Math.min(2.4, at)); }
      }
      if (big < 1e8 && crowd) want = round;
      if (big > 1e8) for (const i of w.nearAt(P.x, st.y, P.z, 4)) {
        if (w.aloft(i) || this.mark[i] === st.mark || w.eBuried[i]) continue;
        const dx = w.eX[i] - st.x, dz = w.eZ[i] - st.z, on = (dx * tx + dz * tz) * st.dir;
        if (on > 0 && on < far) { far = on; want = Math.max(-2.4, Math.min(2.4, (w.eX[i] - P.x) * -P.tz + (w.eZ[i] - P.z) * P.tx)); }
      }
      push = 60 * (want - st.u) - 14 * st.uv;
    }
    const bank = st.homing ? ROLL.wide : ROLL.bank;
    st.uv += push * dt; st.u += st.uv * dt;
    if (Math.abs(st.u) > bank) {
      const hit = Math.abs(st.uv); st.u = Math.sign(st.u) * bank;
      if (st.uv * st.u > 0) { st.uv *= -ROLL.spring; st.v *= 1 - Math.min(0.04, hit * 0.005); if (hit > 2) this.say('bump', st); }
    }
    this.place(st, p);
    // it grows: snow on an ice stone, Swell on any
    const snow = st.element === 'frost' || st.element2 === 'frost' ? Math.min(ROLL.snowMax, 1 + ROLL.snow * st.went) : 1, swell = s.growing > 1 ? Math.min(s.growing, 1 + st.age * 0.3) : 1, big = snow * swell * st.fat;
    st.r = Math.min(3.2, st.r0 * Math.sqrt(big));
    st.y = g1 + st.lift + st.r;
    if (!p.lvl[pathSeg(p, st.s)] && w.groundH(st.x, st.z) < CHASM_FLOOR + 8) { st.state = 2; st.vy = 0; this.say('spent', st); return; } // the bridge is gone
    // what it leaves on the road
    if (st.lift < 0.5 && st.went - st.marked >= ROLL.mark) {
      st.marked = st.went;
      const sx = Math.sin(st.yaw), sz = Math.cos(st.yaw), back = st.r * ROLL.behind;
      for (const v of [-0.5, 0.5]) { // as wide as the stone, and it does not creep over the rest of the road
        const bx = st.x - sx * back + sz * v * st.r, bz = st.z - sz * back - sx * v * st.r;
        h.paintGround(bx, st.y - st.r, bz, 1.2, st.element, st.dmg * ROLL.trail, t.id, VERB.fireGens, ROLL.embers);
        if (st.element2) h.paintGround(bx, st.y - st.r, bz, 1.2, st.element2, st.dmg * ROLL.trail * 0.5, t.id, VERB.fireGens, ROLL.embers);
      }
      if (s.lingering > 0 && st.gen === 0 && Math.floor(st.went / ROLL.every) !== Math.floor((st.went - ROLL.mark) / ROLL.every)) this.residue(st, t);
      if (s.blasts && st.gen === 0 && Math.floor(st.went / ROLL.every) !== Math.floor((st.went - ROLL.mark) / ROLL.every)) w.explode(st.x, st.y, st.z, s.aoe, st.dmg * ROLL.blast * s.blasts, st.element, t.id, 1, 0, false);
    }
    if (st.element === 'gravity' || st.element2 === 'gravity') this.dragIn(st, dt);
    if (st.lift < ROLL.hop && this.strike(st, t, big)) return;
    if (st.id < 0) return;
    const home = st.back && st.gen > 0 && (st.dir > 0 ? st.s >= st.s0 : st.s <= st.s0);
    // through your own barricade: it costs the wall some health and the boulder some speed, and planks and dust fly
    const b = this.wall(st.x, st.y, st.z, st.r);
    if (b && b.id !== st.rammed) { st.rammed = b.id; b.hp -= b.maxHp * ROLL.ram; b.hitT = 0.4; st.v *= ROLL.rammed; st.vy += 3; this.say('bump', st); }
    if (home) { if (!this.turn(st)) this.shed(st, 'spent'); }
    else if (st.v < (s.path.back && st.turns.length ? SLIDE.tired : ROLL.spent) || st.went > ROLL.worn || over(p, st.s, st.dir)) { if (!this.turn(st)) this.over(st, t); }
  }

  /** everything it touches this tick; true when it broke */
  private strike(st: Stone, t: Tower, big: number): boolean {
    const w = this.w, h = this.h, s = t.stats, by = w.led.row(t.id);
    w.nearAt(st.x, st.y, st.z, st.r, true);
    const hits = h.takeQuery(), fx = Math.sin(st.yaw), fz = Math.cos(st.yaw);
    const rest = (s as { beside?: number }).beside ?? 1;
    let crushed = 0, arcs = 0, broke = false;
    for (const i of hits) {
      if (this.mark[i] === st.mark || !w.eAlive[i] || w.aloft(i) || (w.eAir[i] && w.eY[i] > st.y)) continue;
      this.mark[i] = st.mark;
      if (w.eBuried[i]) { w.eBuried[i] = 0; h.eTimer[i] = 2.2; } // so much weight reaches down to a burrower and squeezes it out
      const def = ENEMY_TYPES[w.eType[i]], heavy = def.mass >= 6, dx = w.eX[i] - st.x, dz = w.eZ[i] - st.z, side = dx * fz - dz * fx;
      const crit = h.rnd() < s.crit + (s.eliteCrit > 0 && h.isElite(i) ? s.eliteCrit : 0);
      const pace = Math.max(ROLL.soft, Math.min(ROLL.hard, st.v / 9)) * big * (s.path.run ? CHUTE.soft + (CHUTE.hard - CHUTE.soft) * Math.max(0, Math.min(1, (st.trek - CHUTE.weak) / (CHUTE.strong - CHUTE.weak))) : 1);
      // Longshot: the toughest one it has met takes the blow, the others a share
      let share = 1;
      if (rest < 1) { if (st.nth === 0 && w.eMaxHp[i] > st.prey) st.prey = w.eMaxHp[i]; else share = rest; }
      if (s.path.run || s.path.snow || s.path.back) { t.vast = (pace / 1.2) * (st.gen ? 2 : 1); t.vastT = w.time + 1; }
      const blow = st.dmg * pace * (heavy && s.path.back && st.gen ? SLIDE.big : 1) * (def.mass >= 8 ? ROLL.giants : 1) * (crit ? critOf(s) : 1), x = w.eX[i], y = w.hitY(i), z = w.eZ[i];
      w.eLastTower[i] = t.id;
      if (st.element === 'arcane') h.eArcN[i] = 99; // one blow of a stone is all it takes
      const back = w.eRewound[i];
      h.applyStatus(i, st.element, blow * share, by, st.element === 'fire' ? ROLL.burn : 1);
      if (st.element2) h.applyStatus(i, st.element2, blow * share * 0.5, by, st.element2 === 'fire' ? ROLL.burn : 1);
      // off the road with them, dead or alive, to whichever side they stood
      const throwIt = () => back === w.eRewound[i] && w.fling(i, fx * 0.4 + fz * Math.sign(side || (i & 1 ? 1 : -1)), fz * 0.4 - fx * Math.sign(side || (i & 1 ? 1 : -1)), ROLL.out + st.v * ROLL.outBy + s.knockback, ROLL.up + st.v * ROLL.upBy + s.knockback * 0.5, by);
      // before the blow, so that the dead fly too: each turns over once or twice and lies there for a moment (as an orb throws, World.toss)
      if (!heavy && throwIt()) { w.eKick[i] = w.eVy[i]; w.eTurn[i] = ((1 + (i % 3) * 0.5) * Math.PI * 2 * GRAVITY) / (2 * w.eVy[i]); }
      if (rest < 1) h.share = share;
      w.hurt(i, blow, st.element, t.id, crit, st.gen);
      const dead = !w.eAlive[i];
      if (!dead && (s.bleed > 0 || s.curse > 0)) for (let k = 1; k < ROLL.wounds; k++) h.afflict(i, t, blow * share);
      if (!dead && heavy) throwIt();
      st.bodies++; crushed++; st.uv -= Math.sign(side) * st.dir * Math.min(2.5, (st.v * def.mass) / st.weight);
      if (s.chain > 0 && arcs++ < 2) w.chainFrom(t, x, y, z, i, s.chain, blow * share * s.chainFalloff, st.element, st.gen + 1);
      const wh = s.trigger.when;
      if ((wh === 'hit' && h.rnd() < s.trigger.chance) || (wh === 'crit' && crit)) w.fireTrigger(t, x, y, z, st.gen, i);
      if (!heavy && s.path.snow) st.fat = Math.min(SNOW.most, st.fat + SNOW.each);
      else if (!heavy && s.path.run && st.trek > CHUTE.strong) { /* nothing small stops it now */ }
      else if (!heavy) st.v *= (st.weight * big) / (st.weight * big + def.mass);
      else if (dead) st.v *= 0.6;
      else if (st.through > 0) { st.through--; st.v *= 0.6; }
      else if (st.bounce > 0) { st.bounce--; this.reverse(st, 0.75, i); st.v = Math.max(st.v, ROLL.kick); st.vy += 4; break; }
      else { if (!this.turn(st, i)) { this.shatter(st, t); broke = true; } break; }
      if (st.id < 0) break;
    }
    h.dropQuery();
    if (st.hole && st.bodies >= ROLL.thick && st.id > 0) { st.hole = false; w.singularity(st.x, st.y + 1, st.z, 5.5, 3, st.dmg * 0.35, t.id); }
    if (!broke && st.split > 0 && st.bodies >= ROLL.crack && st.id > 0) { this.shatter(st, t); broke = true; }
    if (crushed && w.time >= st.crunchT) { st.crunchT = w.time + 0.09; this.say('crunch', st, crushed); }
    return broke;
  }
  /** rolls back the way it came, and meets everybody anew */
  private reverse(st: Stone, keep: number, off = -1) { st.went = 0; st.marked = 0; st.leapt = 0; st.rammed = undefined; st.dir = st.dir > 0 ? -1 : 1; st.v *= keep; st.mark = this.next++; if (off >= 0) this.mark[off] = st.mark; }
  /** Boomerang: instead of ending it comes home, once */
  private turn(st: Stone, off = -1): boolean {
    if (!st.back || !st.turns.length) return false;
    this.reverse(st, 1, off); st.gen = 1; st.v = Math.max(st.v, st.turns[0] === SLIDE.harder ? SLIDE.kick : ROLL.kick); const slide = st.turns[0] === SLIDE.harder; st.dmg *= st.turns.shift()!; st.slide = slide; const from = st.home ?? st.s0; st.home = st.s; st.s0 = from; // it ends where it started; after a second turn, where it turned first
    if (slide) for (let k = 1; k < SLIDE.stones; k++) { const q: Stone = { ...st, id: this.next, mark: this.next++, u: (k % 2 ? 1 : -1) * SLIDE.apart, uv: 0, s: st.s - st.dir * 1.5 * k, turns: [], back: false, hole: false, split: 0 }; this.stones.push(q); this.place(q, this.w.map.paths[q.path]); }
    return true;
  }
  /** came to a stop, or to the end of its road */
  private over(st: Stone, t: Tower) { if (st.split > 0 || st.hole) this.shatter(st, t); else { if (t.stats.lingering > 0) this.residue(st, t); this.shed(st, 'spent'); } }
  /** broke on something: its pieces do a last bit of damage all round, and Fracture sends three on */
  private shatter(st: Stone, t: Tower) {
    const w = this.w, s = t.stats, pace = Math.max(0.6, Math.min(1.6, st.v / 9));
    if (st.id < 0) return;
    this.shed(st, 'break');
    w.explode(st.x, st.y - st.r + 0.6, st.z, s.aoe * (st.r / ROLL.size), st.dmg * ROLL.burst * pace, st.element, t.id, st.gen + 1, 2 + s.knockback, false);
    if (s.lingering > 0) this.residue(st, t);
    if (st.hole) w.singularity(st.x, st.y + 1, st.z, 5.5, 3, st.dmg * 0.35, t.id);
    const many = this.next; // one of them is enough for anybody
    if (st.split > 0 && st.gen < 4) for (let k = -1; k <= 1; k++) {
      const c = this.make(t, st.path, st.s, st.dir, st.dmg * ROLL.piece, st.gen + 1);
      c.state = 1; c.s0 = st.s0; c.r = c.r0 = st.r0 * ROLL.chip; c.weight = st.weight * ROLL.light; c.u = Math.max(-1.7, Math.min(1.7, st.u + k)); c.uv = k * 4; c.lift = 0.6; c.vy = ROLL.leap - Math.abs(k); c.v = Math.max(ROLL.spring3, st.v) + k * 1.2;
      c.mark = many; c.split = st.split - 1; c.back = false; c.through = 1;
      this.place(c, w.map.paths[st.path]);
    }
  }
  private residue(st: Stone, t: Tower) {
    const el = st.element, kind = ({ fire: 'burn', frost: 'ice', poison: 'venom', lightning: 'static', gravity: 'singularity', gold: 'gold', arcane: 'arcane' } as const)[el];
    const f = this.h.addField(kind, el, st.x, st.y - st.r + 0.2, st.z, 2.8, t.stats.lingering, t.id) as { dmg?: number } | null;
    if (f && kind !== 'singularity') f.dmg = st.dmg * ROLL.ground;
  }
  private dragIn(st: Stone, dt: number) {
    const w = this.w, fx = Math.sin(st.yaw), fz = Math.cos(st.yaw);
    for (const i of w.nearAt(st.x + fx * 1.5, st.y, st.z + fz * 1.5, st.r + ROLL.drag2)) {
      if (this.mark[i] === st.mark || w.eAir[i] || w.eBuried[i] || w.aloft(i) || w.eStatue[i] || ENEMY_TYPES[w.eType[i]].mass >= 6) continue;
      const side = (w.eX[i] - st.x) * fz - (w.eZ[i] - st.z) * fx, k = Math.max(-1, Math.min(1, side)) * 5 * dt;
      w.eX[i] -= fz * k; w.eZ[i] += fx * k;
    }
  }
  private shed(st: Stone, at: 'break' | 'spent') { if (st.id < 0) return; this.say(at, st); st.id = -1; }
  private say(at: Extract<FxEvent, { t: 'boulder' }>['at'], st: Stone, n = 1) {
    this.w.events.push({ t: 'boulder', at, id: st.id, x: st.x, y: st.y, z: st.z, r: st.r, v: st.v, yaw: st.yaw, n, element: st.element });
  }

  save() { return this.stones.map((s) => ({ ...s })); }
  load(all: Stone[]) { this.stones = all.map((s) => ({ ...s, trek: s.trek ?? 0, fat: s.fat ?? 1, turns: s.turns ?? (s.back && !s.gen ? [HOMEWARD] : []) })); this.next = 1 + all.reduce((m, s) => Math.max(m, s.id, s.mark), 0); this.mark.fill(0); this.seen.clear(); }
  /** a clean start of a wave: nothing here depends on what was seen before */
  reset() { this.next = 1; this.mark.fill(0); this.seen.clear(); this.stones.length = 0; }
}
