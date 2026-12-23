// Wrecking Ball: an iron ball on a chain under the boom of a tall crane beside the road. It is a real pendulum that never stops: every body it
// strikes takes swing out of it by weight, and the winch puts it back. Damage and throw go with its speed at the moment of the blow. The line it
// swings along is the player's (`linesFrom`). Before every throw the landing is worked out, and nobody is ever knocked nearer to the gate.
import { ENEMY_TYPES } from './enemies';
import { CHASM_FLOOR, LEVEL_GAP, floorAt, heightAt, overAt, pathSeg, type MapData } from './map';
import { hypot2 } from './fmath';
import { IDLE, PLOUGH, ROUND } from './paths';
import { HOMEWARD, critOf, type TowerStats } from './recipe';
import { DELIVERIES, type ElementId } from './components';
import { FIELD, flight, leftFrom, spotAt, type Spot } from './spring';
import type { Tower } from './types';
import type { World } from './world';

const GRAVITY = 28;
export const WRECK = {
  /** the chain, metres; how far from upright it swings, radians, the least that is worth building, and to which it shrinks when something is built beside it; radius of the ball; air under it at the lowest point */
  chain: 8, wide: 0.9, least: 0.5, tight: 0.2, ball: 1.6, clear: 0.2,
  /** its weight against a goblin's 1; from so heavy a body it loses speed as two balls do, and may bounce back */
  mass: 34, heavy: 6,
  /** share of a full swing the winch puts back in one pass */
  wind: 0.42,
  /** speeds at which a goblin leaves, m/s, at a full swing: out and up; the least of both */
  out: 10, up: 10.5, soft: 0.4,
  /** below this share of its full speed it only leans on them; the most its speed can make of a blow */
  touch: 0.16, hard: 1.5,
  /** height of a goblin, metres: what it passes over it does not strike */
  tall: 1.5,
  /** seconds before the same ball can strike the same body again */
  again: 0.5,
  /** metres between the balls of a Volley, and what each of them weighs */
  apart: 3.1, small: 0.75,
  /** metres between two cranes' low points; metres the low point may lie from the middle of the road beside it so that the ball misses the mast */
  room: 6.5, lean: 5,
  /** metres of road left out at a rift and before the gate; metres the road may lie above or below the tower */
  rift: 4, gate: 12, climb: 4,
  /** Swell: gain with every pass; from a heavy one it loses so much of it */ swell: 0.12, burst: 0.5,
  /** Ramjet: gain in width of the swing for every point, and in the blow */ ram: 0.25, rush: 0.16,
  /** Lance Tip: how much less every body takes, for each enemy it would run through */ lance: 0.12,
  /** Ricochet: speed it springs back with from a heavy one, and the extra blow */ spring: 0.8, kick: 0.35,
  /** Seeker: metres the boom turns to where most of them are, and how fast */ seek: 4, slew: 3,
  /** Halo: radius of the circle */ ring: 3.6,
  /** Fracture: bodies a pass that send splinters; metres they reach; share of the blow */ chipped: 6, chips: 6, chip: 0.45,
  /** blasts a pass (Detonator), and their share of the blow */ blasts: 6, blast: 0.75, /** Mitosis: chance that a blow counts twice */ twice: 0.4,
  /** bowling: who is thrown strikes those he comes down on, so many of them (one more for each enemy the ball would run through), within so many metres, for this share of the blow */
  under: 5, near: 2, bowl: 0.9,
  /** an edge: so many a second go over it, and at most so many at once; the others are caught at the brink, take this many blows more and are flung back into the crowd */
  over: 2.6, overMost: 4, brink: 3,
  /** Spin-Up: gain in the beat with every pass that strikes somebody, and after how many it is at its fastest */ wound: 0.25, turns: 5,
  /** Event Horizon: metres the hole reaches; a wider one would empty a bridge */ hole: 4.6,
  /** how much further who is too heavy to throw is shoved, and a boss or Warlord */ shove: 4.5, lords: 2.6,
  /** element left on the ground where it struck first, share of the blow; metres round it */ ground: 0.3, patch: 1.7,
  /** a burn lasts longer than the wait for the next pass */ burn: 0.6,
} as const;

/** the head of the mast above the tower's foot, metres before the tower's own scale (its model, and the boom) */
export const MAST = 9.4;

export const chainOf = (s: TowerStats) => WRECK.chain * (s.range > DELIVERIES.wrecker.range * 1.35 ? 1.12 : 1);
export const ballOf = (s: TowerStats) => WRECK.ball * Math.pow(s.size / DELIVERIES.wrecker.size, 0.5) * (s.projectiles > 1 ? 0.82 : 1);
export const massOf = (s: TowerStats) => WRECK.mass * s.weight * (s.projectiles > 1 ? WRECK.small : 1);
export const wideOf = (s: TowerStats) => Math.min(1.35, WRECK.wide * (1 + WRECK.ram * s.accel));

/** one line a ball can swing along: `turn` eighths of a circle from straight across the road (0 across, 2 along) */
export interface Line extends Spot { key: number; turn: number; dx: number; dz: number; /** how far from upright it can swing there */ wide: number; /** it can knock a goblin over an edge */ edge: boolean; /** Full Circle: the ring it flies, round the crane itself */ ring?: { x: number; z: number; r: number } }
/** one ball as it hangs: its lowest point, the line, and where it is on it */
export interface Ball { /** Flywheel: empty swings behind it; Full Circle: how many times as fast it goes */ idle?: number; gear?: number; /** angle, and its speed */ a: number; v: number; /** passes so far, and whom it struck in this one with when */ pass: number; hit: number[]; at: number[]; /** Swell: how much it has grown, from 1 */ big: number; /** bodies struck in this pass */ n: number; /** Spin-Up: passes in a row that struck somebody */ wind?: number }
/** somebody in the air, and where and when he comes down on others */
export interface Flung { at: number; i: number; x: number; y: number; z: number; dx: number; dz: number; blow: number; gen: number }

const keyOf = (path: number, s: number, turn: number) => (path * 20000 + Math.round(s * 2)) * 8 + turn;
const spotOf = (key: number) => ({ turn: key % 8, s: (Math.floor(key / 8) % 20000) / 2, path: Math.floor(key / 160000) });

/** distance of (x, z) from the line through (px, pz) along (dx, dz), no longer than `l` to each side */
function offLine(x: number, z: number, px: number, pz: number, dx: number, dz: number, l: number): number {
  const u = Math.max(-l, Math.min(l, (x - px) * dx + (z - pz) * dz));
  return hypot2(x - px - dx * u, z - pz - dz * u);
}
interface Post { x: number; z: number }
/** how far it can swing there before a cliff, or something that was built, is in its way */
function room(map: MapData, at: Spot, dx: number, dz: number, s: TowerStats, posts: readonly Post[]): number {
  const L = chainOf(s), r = ballOf(s);
  let wide = wideOf(s);
  for (const p of posts) while (wide > 0.3 && offLine(p.x, p.z, at.x, at.z, dx, dz, L * Math.sin(wide)) < r + 1.1) wide -= 0.05;
  for (let a = 0.15; a <= wide; a += 0.05) for (const side of [-1, 1]) {
    const o = L * Math.sin(a) * side, low = at.y + WRECK.clear + L * (1 - Math.cos(a));
    if (heightAt(map, at.x + dx * o, at.z + dz * o) > low + 0.35) return a - 0.05;
  }
  return wide;
}
/** every line a crane at (x, y, z) can swing a ball along, across the road first */
export function linesFrom(map: MapData, x: number, y: number, z: number, range: number, s: TowerStats, posts: readonly Post[], taken: (x: number, y: number, z: number) => boolean, only?: { path: number; s: number }): Line[] {
  const spots: { at: Spot; d: number }[] = [];
  let near = 1e9;
  for (let i = 0; i < map.paths.length; i++) {
    const p = map.paths[i];
    if (only && only.path !== i) continue;
    for (let k = 0; k < p.y.length; k++) {
      const px = p.pts[k * 2], pz = p.pts[k * 2 + 1], d = hypot2(px - x, pz - z), q = p.cum[k], py = p.y[k];
      if (d > range || (only && Math.abs(q - only.s) > 2) || q < WRECK.rift || q > p.length - WRECK.gate || Math.abs(py - y) > WRECK.climb) continue;
      if ((p.lvl[k] ? py < heightAt(map, px, pz) - 1 : heightAt(map, px, pz) < CHASM_FLOOR + 8)) continue;
      const o = overAt(map, px, pz);
      if ((o === o && o > py + 2) || taken(px, py, pz)) continue; // no room for a chain under another road
      near = Math.min(near, d); spots.push({ at: spotAt(p, i, Math.round(q * 2) / 2), d });
    }
  }
  const out: Line[] = [], mast = [{ x, z }, ...posts];
  spots.sort((a, b) => a.d - b.d);
  for (let turn = 0; turn < 4; turn++) {
    let best: Line | null = null, score = -1e9;
    for (const { at, d } of only ? [{ at: spotAt(map.paths[only.path], only.path, only.s), d: 0 }] : spots) {
      if (d > near + WRECK.lean) break;
      const a = (turn * Math.PI) / 4, c = Math.cos(a), n = Math.sin(a), dx = -at.tz * c + at.tx * n, dz = at.tx * c + at.tz * n; // 0: square to the road, 2: along it
      const wide = room(map, at, dx, dz, s, mast);
      if (wide < (only ? WRECK.tight : WRECK.least)) continue;
      const v = Math.min(wide, WRECK.wide) * 10 - (d - near) * 0.5;
      if (v > score + 0.01) { score = v; best = { ...at, key: keyOf(at.path, at.s, turn), turn, dx, dz, wide, edge: edge(map, at, dx, dz) }; }
    }
    if (best) out.push(best);
  }
  return out;
}
/** does an ordinary blow in the middle of the road carry a goblin over an edge? */
const edge = (map: MapData, at: Spot, dx: number, dz: number) => [-1, 1].some((q) => flight(map, at.x, at.y, at.z, dx * q, dz * q, farOf(0.85), 1.6).gone);
/** metres a goblin is knocked at full speed */
const farOf = (k: number) => WRECK.out * k * ((2 * WRECK.up * k) / GRAVITY);
export const pickLine = (l: readonly Line[], way = -1): Line | null => (way >= 0 ? l.find((c) => c.turn === way % 8) : undefined) ?? l[0] ?? null;
export const nextLine = (l: readonly Line[], on: Line | null): Line | null => (!on || l.length < 2 ? null : l[(l.findIndex((c) => c.turn === on.turn) + 1) % l.length]);
/** where the ball is: middle of it, for the renderer and the preview too; `side` metres beside the line (Volley) */
export function ballAt(o: Line, L: number, r: number, a: number, side: number, out: { x: number; y: number; z: number }) {
  const u = Math.sin(a) * L;
  out.x = o.x + o.dx * u - o.dz * side; out.z = o.z + o.dz * u + o.dx * side; out.y = o.y + WRECK.clear + r + L * (1 - Math.cos(a));
  return out;
}
/** metres beside the line at which ball k of n hangs */
export const sideOf = (k: number, n: number) => (k - (n - 1) / 2) * WRECK.apart;

interface Host {
  rnd: () => number;
  afflict(i: number, t: Tower, hit: number): void;
  takeQuery(): number[]; dropQuery(): void; nearAt(x: number, y: number, z: number, r: number): number[];
  applyStatus(i: number, el: ElementId, dmg: number, by: number, power?: number): void;
  isElite(i: number): boolean;
  paintGround(x: number, y: number, z: number, r: number, el: ElementId, dmg: number, owner: number): void;
  addField(kind: string, el: ElementId, x: number, y: number, z: number, r: number, life: number, towerId: number): unknown;
  shotFired(t: Tower, gen: number): void;
  cataclysm(t: Tower, i: number, hit: number): void;
}
const O = { x: 0, y: 0, z: 0 }, V = { x: 0, z: 0 }, L = { x: 0, y: 0, z: 0, air: 0, gone: false };

export class Wreckers {
  private seen = new Map<number, { key: string; lines: Line[]; on: Line | null }>();
  private h: Host;
  constructor(private w: World) { this.h = w as unknown as Host; }
  reset() { this.seen.clear(); }

  /** the lines beside a spot that has no crane yet, or beside one that is about to be moved there (`id`) */
  linesAt(id: number, x: number, y: number, z: number, range: number, s: TowerStats, only?: { path: number; s: number }): Line[] {
    return linesFrom(this.w.map, x, y, z, range, s, this.w.towers.filter((o) => o.id !== id && hypot2(o.x - x, o.z - z) > 0.5 && hypot2(o.x - x, o.z - z) < 34), (px, py, pz) => this.taken(id, px, py, pz), only);
  }
  private taken(id: number, x: number, y: number, z: number): boolean {
    for (const o of this.w.towers) {
      if (o.recipe.delivery !== 'wrecker' || o.id === id) continue;
      const q = this.seen.get(o.id)?.on;
      if (q && hypot2(q.x - x, q.z - z) < WRECK.room && Math.abs(q.y - y) < LEVEL_GAP) return true;
    }
    return false;
  }
  private look(t: Tower) {
    let built = 0;
    for (const o of this.w.towers) built = (built * 31 + o.x * 7 + o.z * 13) % 1e9;
    const s = t.stats, key = () => `${t.x},${t.z},${t.way},${built},${s.projectiles},${s.size.toFixed(2)},${s.accel},${s.range.toFixed(1)},${s.path.round ? 1 : 0}`;
    let e = this.seen.get(t.id);
    if (e && e.key === key()) return e;
    const range = this.w.effectiveRange(t), was = t.way !== undefined && t.way >= 0 ? spotOf(t.way) : null;
    const lines = this.linesAt(t.id, t.x, t.y, t.z, range, s);
    let on = pickLine(lines, was?.turn);
    if (was) { // it stays where it was hung while the crane can reach it
      const kept = this.linesAt(t.id, t.x, t.y, t.z, range + 0.5, s, was).find((c) => c.turn === was.turn);
      if (kept && hypot2(kept.x - t.x, kept.z - t.z) <= range + 0.5) { on = kept; const k = lines.findIndex((c) => c.turn === kept.turn); if (k >= 0) lines[k] = kept; else lines.push(kept); }
    }
    if (on && s.path.round) on = { ...on, ring: { x: t.x, z: t.z, r: Math.max(ROUND.near, Math.min(ROUND.far, hypot2(on.x - t.x, on.z - t.z))) } };
    t.way = on ? on.key : -1;
    this.seen.set(t.id, (e = { key: key(), lines, on }));
    if (on) t.aimYaw = Math.atan2(on.x - t.x, on.z - t.z);
    return e;
  }
  linesOf(t: Tower): Line[] { return this.look(t).lines; }
  lineOf(t: Tower): Line | null { return this.look(t).on; }
  turnTo(t: Tower): boolean { const n = nextLine(this.linesOf(t), this.lineOf(t)); if (!n) return false; t.way = n.key; this.look(t); return true; }

  // ---- the swing ----
  /** one step of a crane; `tick`: the time that passes for it (haste, ice), `rate`: passes a second; not `wound`: a stunned one only swings to rest */
  swing(t: Tower, tick: number, rate: number, wound = true) {
    const o = this.lineOf(t), s = t.stats;
    if (!o || rate <= 0) return;
    const n = Math.min(7, s.projectiles), balls = (t.balls ??= []);
    while (balls.length < n) balls.push({ a: (balls.length % 2 ? -1 : 1) * o.wide * 0.999, v: 0, pass: 0, hit: [], at: [], big: 1, n: 0 });
    balls.length = n;
    t.cooldown = 0;
    if (s.homing > 0) this.lead(t, o, tick);
    t.over = Math.min(WRECK.overMost, (t.over ?? WRECK.overMost) + WRECK.over * tick);
    if (t.flung?.length) this.bowl(t);
    const steps = Math.max(1, Math.ceil(tick * 60 - 1e-6)), dt = tick / steps;
    for (let k = 0; k < n; k++) {
      const b = balls[k], beat = rate * (s.spinup ? 1 + WRECK.wound * (b.wind ?? 0) : 1), w0 = Math.PI * beat, full = w0 * w0 * (1 - Math.cos(o.wide)), top = Math.sqrt(2 * full);
      for (let q = 0; q < steps; q++) {
        if (s.orbit) this.round(t, b, w0, dt);
        else {
          const was = b.a, dir = b.v;
          b.v -= w0 * w0 * Math.sin(b.a) * dt;
          const lack = full - (0.5 * b.v * b.v + w0 * w0 * (1 - Math.cos(b.a)));
          if (!wound) b.v *= Math.max(0, 1 - 0.6 * dt);
          else if (lack > 0) { // the winch pulls the way it goes, so it never holds the ball up where it turns
            if (Math.abs(b.v) < 0.04 * top && Math.abs(b.a) < 0.06) b.v = (b.v < 0 ? -1 : 1) * 0.04 * top;
            b.v = Math.sign(b.v) * Math.sqrt(b.v * b.v + 2 * Math.min(lack, full * WRECK.wind * beat * dt * 1.6 * (Math.abs(b.v) / top)));
          }
          else b.v *= Math.max(0, 1 - 1.5 * dt * Math.min(1, -lack / full));
          b.a += b.v * dt;
          if (dir * b.v < 0) this.turned(t, b);
          if (was * b.a < 0) this.w.events.push({ t: 'wrecker', at: 'pass', id: t.id, x: o.x, y: o.y, z: o.z, r: ballOf(s), yaw: Math.atan2(o.dx * b.v, o.dz * b.v), n: b.n, force: Math.min(1.5, Math.abs(b.v) / top), element: t.recipe.element });
        }
        if (wound) this.strike(t, k, s.orbit ? w0 : top);
      }
    }
  }
  /** Halo: round in a circle; `a` is the way it has gone, `v` how fast it goes */
  private round(t: Tower, b: Ball, w0: number, dt: number) {
    const full = w0 * 0.8 * (t.stats.path.round ? (b.gear ??= 1) : 1);
    b.v = Math.min(full, Math.abs(b.v) + full * WRECK.wind * (t.stats.path.round ? 1 : 0.45) * dt);
    if (t.stats.path.round) { t.vast = b.gear! ** 2; t.vastT = this.w.time + 1; }
    b.a += b.v * dt;
    if (b.a >= Math.PI) { b.a -= Math.PI; this.idled(t, b); if (t.stats.path.round) b.gear = Math.min(ROUND.most, (b.gear ?? 1) + ROUND.each); this.wound(t, b); this.fatter(t, b); b.pass++; b.n = 0; b.hit.length = b.at.length = 0; }
  }
  private turned(t: Tower, b: Ball) {
    this.idled(t, b); this.wound(t, b); this.fatter(t, b); b.pass++; b.n = 0;
    for (let k = b.hit.length - 1; k >= 0; k--) if (this.w.time - b.at[k] > WRECK.again) { b.hit.splice(k, 1); b.at.splice(k, 1); }
  }
  /** Seeker: the boom turns, a step to either side along the road, to where most of them are */
  private lead(t: Tower, o: Line, dt: number) {
    const w = this.w, cx = o.x, cz = o.z;
    let n = 0, m = 0;
    if (Math.floor(w.time * 4) !== Math.floor((w.time - dt) * 4)) {
      for (const i of w.nearAt(cx, o.y + 1, cz, 9)) if (!w.aloft(i) && !w.eAir[i]) { n++; m += (w.eX[i] - cx) * o.tx + (w.eZ[i] - cz) * o.tz; }
      t.leadTo = n ? Math.max(-WRECK.seek, Math.min(WRECK.seek, m / n)) : 0;
    }
    const d = (t.leadTo ?? 0) - (t.lead ?? 0);
    t.lead = (t.lead ?? 0) + Math.max(-WRECK.slew * dt, Math.min(WRECK.slew * dt, d));
  }
  /** where ball k of a crane hangs now, and which way it goes (metres a second) */
  where(t: Tower, k: number, out: { x: number; y: number; z: number }, vel?: { x: number; z: number }): boolean {
    const o = this.lineOf(t), b = t.balls?.[k];
    if (!o || !b) return false;
    const s = t.stats, L = chainOf(s), r = ballOf(s) * this.grown(t, b), lead = t.lead ?? 0;
    if (s.orbit) {
      const n = t.balls!.length, a = (b.a + (b.pass % 2) * Math.PI) + (k * 2 * Math.PI) / n, c = Math.cos(a), q = Math.sin(a), R = WRECK.ring;
      if (o.ring) { // round the crane, over whatever road is there
        const g = o.ring, x = g.x + g.r * c, z = g.z + g.r * q, f = floorAt(this.w.map, x, z, o.y + 2);
        out.x = x; out.z = z; out.y = (Math.abs(f - o.y) < 3 ? f : o.y) + WRECK.clear + r + 0.15;
        if (vel) { vel.x = -q * b.v * g.r; vel.z = c * b.v * g.r; }
        return true;
      }
      out.x = o.x + R * c; out.z = o.z + R * q; out.y = o.y + WRECK.clear + r + 0.15;
      if (vel) { vel.x = -q * b.v * R; vel.z = c * b.v * R; }
    } else {
      ballAt(o, L, r, b.a, sideOf(k, t.balls!.length), out);
      if (vel) { const u = Math.cos(b.a) * L * b.v; vel.x = o.dx * u; vel.z = o.dz * u; }
    }
    out.x += o.tx * lead; out.z += o.tz * lead;
    return true;
  }
  /** Swell */
  grown(t: Tower, b: Ball): number { return t.stats.growing > 1 ? 1 + 0.4 * (b.big - 1) : 1; }
  /** Flywheel: what an empty swing saves, the next one with somebody in its way spends */
  private idled(t: Tower, b: Ball) { if (t.stats.path.idle) b.idle = b.n > 0 ? Math.max(0, (b.idle ?? 0) - 1) : Math.min(IDLE.most, (b.idle ?? 0) + 1); }
  private wound(t: Tower, b: Ball) { if (t.stats.spinup) b.wind = b.n > 0 ? Math.min(WRECK.turns, (b.wind ?? 0) + 1) : 0; }
  private fatter(t: Tower, b: Ball) { b.big = t.stats.growing > 1 ? Math.min(t.stats.growing, b.big + WRECK.swell) : 1; }

  private strike(t: Tower, k: number, top: number) {
    const w = this.w, s = t.stats, b = t.balls![k], L = chainOf(s);
    const quick = Math.abs(b.v) / top;
    if (quick < WRECK.touch || (!s.orbit && L * (1 - Math.cos(b.a)) > 3.2)) return;
    this.where(t, k, O, V);
    const r = ballOf(s) * this.grown(t, b), near = w.nearAt(O.x, O.y, O.z, r + 1.6);
    if (!near.length) return;
    const x = O.x, y = O.y, z = O.z, vx = V.x, vz = V.z, speed = hypot2(vx, vz) || 1;
    const pace = s.orbit ? 1 : Math.sqrt((1 - Math.cos(this.lineOf(t)!.wide)) / (1 - Math.cos(WRECK.wide))); // a ball that has less room is slower at the bottom, one that swings wider is faster
    let most = -1, force = 0, struck = 0;
    for (const i of near.slice()) {
      if (!w.eAlive[i] || w.aloft(i) || w.eBuried[i] || w.eAir[i] || w.ePath[i] < 0) continue;
      const def = ENEMY_TYPES[w.eType[i]], size = def.radius * w.eScale[i], dx = w.eX[i] - x, dz = w.eZ[i] - z;
      if (dx * dx + dz * dz > (r + size * 0.7) ** 2 || y - r > w.eY[i] + Math.max(WRECK.tall, size * 3.2) || y + r < w.eY[i]) continue;
      if ((dx * vx + dz * vz) / speed < -0.6 * r) continue; // it has gone past
      const j = b.hit.indexOf(i);
      if (j >= 0) { if (!s.orbit || w.time - b.at[j] < 1) continue; b.at[j] = w.time; } else { b.hit.push(i); b.at.push(w.time); }
      const now = Math.abs(b.v) / top;
      if (now < WRECK.touch) break;
      this.blow(t, b, i, now * pace, vx / speed, vz / speed, dx, dz);
      if (def.mass > most) most = def.mass;
      force = Math.max(force, now); struck++;
      // what the body takes out of the swing
      if (def.mass >= WRECK.heavy) b.gear = 1;
      if (def.mass >= WRECK.heavy) b.big = 1 + (b.big - 1) * WRECK.burst;
      const m = def.mass, M = massOf(s) * (1 + WRECK.lance * s.pierce);
      if (m < WRECK.heavy) b.v *= M / (M + m);
      else if (s.path.plough) b.v *= PLOUGH.keep;
      else if (s.bounce > 0) { b.v = s.orbit ? b.v * WRECK.spring : -b.v * WRECK.spring; b.pass++; b.n = 0; if (!s.orbit) break; }
      else b.v *= Math.max(s.orbit ? 0.1 : -0.4, (M - m) / (M + m));
    }
    if (struck) w.events.push({ t: 'wrecker', at: 'hit', id: t.id, x, y, z, r, yaw: Math.atan2(vx, vz), n: struck, force: force * (most >= WRECK.heavy ? 1.4 : 1), heavy: most >= WRECK.heavy, element: t.recipe.element });
  }

  /** the ball meets enemy i: `quick` is its share of its full speed, (ux, uz) the way it goes, (ox, oz) where the body stands from its middle */
  private blow(t: Tower, b: Ball, i: number, quick: number, ux: number, uz: number, ox: number, oz: number, gen = 0, plain = 0) {
    const w = this.w, h = this.h, s = t.stats, el = t.recipe.element, by = w.led.row(t.id), def = ENEMY_TYPES[w.eType[i]], heavy = def.mass >= WRECK.heavy, first = b.n === 0;
    if (gen === 0) {
      if (first) { t.firing = 1; t.lastShot = w.time; t.shotCounter++; h.shotFired(t, 0); h.cataclysm(t, i, s.damage); }
      b.n++;
    }
    const x = w.eX[i], y = w.eY[i], z = w.eZ[i];
    const homeward = s.returns && b.pass % 2 === 1 ? 1 + 2 * HOMEWARD : 1;
    let hit = plain || s.damage * Math.min(s.path.round ? ROUND.hard : WRECK.hard, Math.max(0.3, quick)) * homeward * b.big * (1 + WRECK.rush * s.accel) * (s.beside < 1 && !first ? s.beside : 1) * (heavy && s.bounce > 0 ? 1 + WRECK.kick : 1) * (heavy && s.path.plough ? PLOUGH.harder : 1) * (1 + IDLE.each * (b.idle ?? 0));
    if (gen === 0 && first && b.idle === IDLE.most) w.explode(O.x, w.eY[i] + 0.5, O.z, IDLE.quake, hit * IDLE.share, el, t.id, 1, 3, false);
    if (b.idle) { t.vast = 1 + IDLE.each * b.idle; t.vastT = w.time + 0.5; }
    w.eLastTower[i] = t.id;
    if (gen === 0 && s.duplicate && h.rnd() < WRECK.twice * s.duplicate) hit *= 2;
    // who stands beside its middle glances off to that side
    const oy = Math.max(WRECK.soft, Math.min(1.25, quick)) * Math.sqrt(s.weight) * (1 + s.knockback * 0.06), l = hypot2(ox, oz) || 1, across = (ox / l) * -uz + (oz / l) * ux;
    const fell = this.knock(t, i, ux - uz * across * 0.7, uz + ux * across * 0.7, WRECK.out * oy, WRECK.up * oy, by);
    if (fell === 2) hit *= 1 + WRECK.brink;
    if (!w.eAlive[i]) return;
    const crit = h.rnd() < s.crit + (s.eliteCrit > 0 && h.isElite(i) ? s.eliteCrit : 0);
    h.applyStatus(i, el, hit, by, el === 'fire' ? WRECK.burn : 1);
    if (t.recipe.element2) h.applyStatus(i, t.recipe.element2, hit * 0.5, by, t.recipe.element2 === 'fire' ? WRECK.burn : 1);
    w.hurt(i, hit * (crit ? critOf(s) : 1), el, t.id, crit, gen);
    if (fell && L.gone === false && gen < 2) (t.flung ??= []).push({ at: w.time + L.air, i, x: L.x, y: L.y, z: L.z, dx: L.x - x, dz: L.z - z, blow: hit * WRECK.bowl * Math.sqrt(Math.max(1, def.mass)), gen: gen + 1 });
    if (w.eAlive[i] && (s.bleed > 0 || s.curse > 0 || s.catalystEvery > 0 || s.shred > 0)) h.afflict(i, t, hit);
    if (gen === 0 && first) {
      h.paintGround(x, y, z, WRECK.patch, el, hit * WRECK.ground, t.id);
      if (t.recipe.element2) h.paintGround(x, y, z, WRECK.patch, t.recipe.element2, hit * WRECK.ground * 0.5, t.id);
      if (s.lingering > 0) for (const e of s.elements) h.addField(FIELD[e], e, x, y, z, 2.8, s.lingering, t.id);
      if (s.vortexEvery > 0 && t.shotCounter % s.vortexEvery === 0) w.singularity(x, y + 1, z, WRECK.hole, 1.8, s.damage * 0.35, t.id);
    }
    if (s.split > 0 && gen === 0 && b.n <= WRECK.chipped) this.splinters(t, i, x, y, z, hit, gen);
    if (s.blasts > 0 && gen === 0 && b.n <= WRECK.blasts) w.explode(x, y + 0.8, z, s.aoe, hit * WRECK.blast * s.blasts, el, t.id, 1, 0, false);
    if (s.chain > 0) w.chainFrom(t, x, y + 1, z, i, s.chain, hit * s.chainFalloff, el, gen + 1);
    const wh = s.trigger.when;
    if ((wh === 'hit' && h.rnd() < s.trigger.chance) || (wh === 'crit' && crit)) w.fireTrigger(t, x, y + 0.8, z, gen, i);
  }
  /** knocks i along (dx, dz), or where that would bring it nearer to the gate, to the other side, back up its road, or only up */
  private knock(t: Tower, i: number, dx: number, dz: number, out: number, up: number, by: number): 0 | 1 | 2 {
    const w = this.w, def = ENEMY_TYPES[w.eType[i]], was = w.eS[i];
    if (def.mass >= WRECK.heavy) { w.fling(i, dx, dz, out * (def.kind === 'boss' || def.kind === 'juggernaut' ? WRECK.lords : WRECK.shove) * (t.stats.path.plough ? PLOUGH.shove : 1), up, by); return 0; }
    const map = w.map, path = w.ePath[i], p = map.paths[path], k = 1 / Math.sqrt(Math.max(1, def.mass)), left = p.length - was;
    const g = pathSeg(p, was), j = Math.min(p.y.length - 1, g + 1), lx = p.pts[j * 2] - p.pts[g * 2], lz = p.pts[j * 2 + 1] - p.pts[g * 2 + 1], ll = hypot2(lx, lz) || 1, tx = lx / ll, tz = lz / ll;
    const d = hypot2(dx, dz) || 1, on = (dx * tx + dz * tz) / d, sx = dx / d - tx * on, sz = dz / d - tz * on, sl = hypot2(sx, sz) || 1;
    const far = out * k * ((2 * up * k) / GRAVITY), high = (up * k) ** 2 / (2 * GRAVITY);
    let caught = false;
    const lands = (ax: number, az: number) => { const f = flight(map, w.eX[i], w.eY[i], w.eZ[i], ax, az, far, high); L.x = f.x; L.y = f.y; L.z = f.z; L.air = f.air; L.gone = f.gone; if (f.gone) { if ((t.over ?? 0) >= 1) return true; caught = true; return false; } return leftFrom(map, path, was, f.x, f.y, f.z) >= left - 0.4; };
    // the way it was struck without the part that leads on; the other side; back; or up on the spot
    const tries: [number, number][] = on > 0 ? [[sx / sl - tx * 0.12, sz / sl - tz * 0.12], [-sx / sl - tx * 0.3, -sz / sl - tz * 0.3], [-tx, -tz]] : [[dx / d, dz / d], [-tx, -tz]];
    // struck somewhat towards a drop, he goes over it, as long as the ball has the swing for one more
    { const q = sx * dx + sz * dz >= 0 ? 1 : -1, ax = (sx / sl) * q, az = (sz / sl) * q;
      if (flight(map, w.eX[i], w.eY[i], w.eZ[i], ax, az, far, high).gone) { if ((t.over ?? 0) >= 1) tries.unshift([ax, az]); else caught = true; } }
    let ok = tries.find(([ax, az]) => { const q = hypot2(ax, az) || 1; return lands(ax / q, az / q); });
    if (!ok) { ok = [-tx, -tz]; out = 0.4; L.x = w.eX[i]; L.y = w.eY[i]; L.z = w.eZ[i]; L.air = (2 * up * k) / GRAVITY; L.gone = false; }
    if (w.fling(i, ok[0], ok[1], out, up, by)) { w.eTossS[i] = was; w.eKick[i] = w.eVy[i]; w.eTurn[i] = (Math.PI * 2) / ((2 * up * k) / GRAVITY) * (w.eVy[i] / (up * k)); if (L.gone) t.over = (t.over ?? 1) - 1; return caught ? 2 : 1; }
    return 0;
  }
  /** those who come down now, on whoever stands there */
  private bowl(t: Tower) {
    const w = this.w, s = t.stats, el = t.recipe.element, by = w.led.row(t.id);
    for (let q = 0; q < t.flung!.length; q++) {
      const f = t.flung![q]; if (w.time < f.at) continue;
      t.flung!.splice(q--, 1);
      const hits = w.nearAt(f.x, f.y + 0.8, f.z, WRECK.near).slice();
      let n = 0, sum = 0;
      for (const j of hits) {
        if (n >= WRECK.under + s.pierce) break;
        if (j === f.i || !w.eAlive[j] || w.eAir[j] || w.eBuried[j] || w.aloft(j)) continue;
        n++; w.eLastTower[j] = t.id;
        this.h.applyStatus(j, el, f.blow, by, el === 'fire' ? WRECK.burn : 1);
        const was = w.eDmgAcc[j], had = w.eHp[j], shown = w.numbers.length;
        w.hurt(j, f.blow, el, t.id, false, f.gen);
        // one number for the landing, not lost in the sum over the crowd
        if (w.eAlive[j]) { sum += Math.max(0, w.eDmgAcc[j] - was); w.eDmgAcc[j] = was; } else { sum += Math.max(0, had); w.numbers.length = Math.min(w.numbers.length, shown); }
        if (w.eAlive[j] && n < 3 && ENEMY_TYPES[w.eType[j]].mass < WRECK.heavy) w.fling(j, f.dx, f.dz, 0.4, 5, by); // it loses its feet, and no road
      }
      if (sum >= 1 && w.numbers.length < 300) w.numbers.push({ x: f.x, y: f.y + 1.4, z: f.z, amount: sum, crit: false, own: true, element: el });
      if (n) w.events.push({ t: 'spring', at: 'crash', id: t.id, plate: 0, x: f.x, y: f.y, z: f.z, r: 1.1, yaw: Math.atan2(f.dx, f.dz), n, element: el });
    }
  }

  /** Fracture: iron splinters fly off the blow */
  private splinters(t: Tower, i: number, x: number, y: number, z: number, blow: number, gen: number) {
    const w = this.w, s = t.stats, el = t.recipe.element;
    w.nearAt(x, y + 1, z, WRECK.chips);
    const hits = this.h.takeQuery();
    let n = 0;
    for (let k = 0; k < hits.length && n < s.split * Math.max(1, s.splitDepth); k++) {
      const j = hits[(k * 7 + i) % hits.length];
      if (j === i || !w.eAlive[j] || w.eBuried[j]) continue;
      n++; w.eLastTower[j] = t.id;
      w.events.push({ t: 'spring', at: 'chip', id: t.id, plate: 0, x, y: y + 0.6, z, r: 1, yaw: Math.atan2(w.eX[j] - x, w.eZ[j] - z), n: 1, element: el });
      this.h.applyStatus(j, el, blow * WRECK.chip * 0.5, w.led.row(t.id), el === 'fire' ? WRECK.burn : 1);
      w.hurt(j, blow * WRECK.chip, el, t.id, false, gen + 1);
    }
    this.h.dropQuery();
  }
  /** Recast: a blow on that spot, the way the ball goes */
  recast(t: Tower, x: number, y: number, z: number, dmg: number, gen: number) {
    const o = this.lineOf(t), b = t.balls?.[0];
    if (!o || !b) return;
    const way = b.v < 0 ? -1 : 1;
    for (const i of this.w.nearAt(x, y, z, ballOf(t.stats) + 0.8).slice()) {
      const w = this.w;
      if (!w.eAlive[i] || w.aloft(i) || w.eBuried[i] || w.eAir[i] || w.ePath[i] < 0) continue;
      this.blow(t, b, i, 0.7, o.dx * way, o.dz * way, w.eX[i] - x, w.eZ[i] - z, Math.max(1, gen), dmg);
    }
  }
}
