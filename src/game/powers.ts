// The bottom bar's powers: what each one is, whether it can be used right now (and why not), and exactly where and over
// what area it would land. The bar, the battlefield preview, the input and the tests all ask here, so they cannot disagree.
import type { Game } from './game';
import type { Ability } from './run';
import { pactEffects } from './meta';
import { HOLD_CD, HOLD_RADIUS, HOLD_TIME, SHATTER_CD, SLAM_REACH } from '../sim/hero';
import { CHASM_FLOOR, FORTRESS, LEVEL_GAP, MAP_HALF, canBuild, floorAt, heightAt, pathPoint, pathSeg, roadAt, roadHere, roadName } from '../sim/map';
import { TOTAL_WAVES } from '../sim/waves';
import { POST_LEASH, VORTEX_REACH, WALL_HALF } from '../sim/world';

export type SpellId = 'meteorstorm' | 'singularity' | 'tempest' | 'zero';
export type PowerId = 'hero' | 'hshatter' | 'hhold' | 'barricade' | 'post' | 'smelter' | 'absorb' | SpellId;
export interface Power { id: PowerId; key: string; name: string; /** needs a click on the battlefield */ aim: boolean; /** what to click */ does: string; /** Shift keeps it in hand */ many?: boolean }

export const POWERS: Power[] = [
  { id: 'hero', key: 'G', name: 'Golem', aim: true, does: 'click where it should stand' },
  { id: 'hshatter', key: 'R', name: 'Slam', aim: false, does: '' },
  { id: 'hhold', key: 'H', name: 'Hold', aim: false, does: '' },
  { id: 'barricade', key: 'B', name: 'Barricade', aim: true, does: 'click a road', many: true },
  { id: 'post', key: 'M', name: 'Militia', aim: true, does: 'click a road', many: true },
  { id: 'smelter', key: 'K', name: 'Smelter', aim: true, does: 'click open ground', many: true },
  { id: 'absorb', key: 'J', name: 'Absorb', aim: true, does: 'click the tower that stays and grows' },
  { id: 'meteorstorm', key: 'Z', name: 'Meteor Storm', aim: true, does: 'click the horde' },
  { id: 'singularity', key: 'X', name: 'Collapse', aim: true, does: 'click the horde' },
  { id: 'tempest', key: 'C', name: 'Tempest', aim: true, does: 'click the horde' },
  { id: 'zero', key: 'V', name: 'Freeze', aim: true, does: 'click the horde' },
];
export const POWER = Object.fromEntries(POWERS.map((p) => [p.id, p])) as Record<PowerId, Power>;

export const MAX_WALLS = 6, MAX_POSTS = 4, MAX_SMELTERS = 4;
/** half the width of the forge-house on its plinth (render/economy.ts) */
export const SMELTER_R = 2.8;
/** each strike of a Meteor Storm lands within the spell's radius and blasts this far; the last falls after `METEOR_LAST` seconds */
export const METEOR_BLAST = 4.5, METEORS = 12, METEOR_LAST = 0.6 + (METEORS - 1) * 0.15;
/** a meteor takes at least this share of the full health of what it hits, so that a boss feels it: a storm takes 16% if every meteor hits, about 11% as a rule, and the burning ground a little more */
export const METEOR_SHARE = 0.13 / METEORS;
export const COLLAPSE_TIME = 5, FREEZE_TIME = 4, TEMPEST_MAX = 120;

// ------------------------------------------------------------------ can it be used?
export type Kind = 'ready' | 'cooling' | 'poor' | 'blocked';
export interface PowerState {
  kind: Kind;
  /** one short line: why it cannot be used, '' when it can */
  why: string;
  /** a word or a number for the foot of the slot when it is not the price */
  foot: string;
  /** share of the cooldown still to run */
  cd: number;
  /** share and seconds of its effect still to run (0: not running) */
  run: number; secs: number;
  price: number; coin: 'gold' | 'mana' | '';
}
const need = (n: number, what: string) => `${Math.ceil(n).toLocaleString('en')} more ${what} needed`;

export function powerState(g: Game, id: PowerId): PowerState {
  const w = g.world, r = g.run, h = w.hero;
  const s: PowerState = { kind: 'ready', why: '', foot: '', cd: 0, run: 0, secs: 0, price: 0, coin: '' };
  const block = (why: string, foot: string) => { s.kind = 'blocked'; s.why = why; s.foot = foot; return s; };
  const pay = (price: number, coin: 'gold' | 'mana', have: number) => {
    s.price = price; s.coin = coin;
    if (have < price) { s.kind = 'poor'; s.why = need(price - have, coin); }
    return s;
  };
  switch (id) {
    case 'hero': case 'hshatter': case 'hhold': {
      if (h.respawn > 0) return block(`The Golem reforms in ${Math.ceil(h.respawn)} s`, `${Math.ceil(h.respawn)}s`);
      if (id === 'hhold' && h.hold > 0) { s.run = h.hold / HOLD_TIME; s.secs = h.hold; }
      const left = id === 'hshatter' ? h.cdShatter : id === 'hhold' ? h.cdHold : 0;
      if (left > 0) { s.kind = 'cooling'; s.cd = left / (id === 'hshatter' ? SHATTER_CD : HOLD_CD); s.foot = `${Math.ceil(left)}s`; s.why = `Ready again in ${Math.ceil(left)} s`; }
      return s;
    }
    case 'barricade': return w.barricades.length >= MAX_WALLS ? block(`All ${MAX_WALLS} barricades are standing`, 'max') : pay(g.barricadeCost(), 'gold', w.gold);
    case 'post': return w.posts.length >= MAX_POSTS ? block(`All ${MAX_POSTS} militia posts are manned`, 'max') : pay(g.postCost(), 'gold', w.gold);
    case 'smelter':
      if (pactEffects(r.pacts).noSmelter) return block('Forbidden by the Cold Furnace pact', 'banned');
      return w.smelters.length >= MAX_SMELTERS ? block(`All ${MAX_SMELTERS} smelters are built`, 'max') : pay(g.smelterCost(), 'gold', w.gold);
    case 'absorb':
      if (r.banned.includes('act:graft')) return block('Forbidden by the Purist’s Creed', 'banned');
      return w.towers.length < 2 ? block('You need two towers', 'needs 2') : pay(g.graftCost(), 'gold', w.gold);
    default: {
      const a = g.abilities.find((q) => q.id === id)!, c = g.casts[id];
      if (c && c.end > w.time) { s.secs = c.end - w.time; s.run = s.secs / c.time; }
      if (r.phase !== 'wave') { s.price = a.cost; s.coin = 'mana'; return block('Only during a wave', 'in waves'); }
      return pay(a.cost, 'mana', r.mana);
    }
  }
}
/** the same for a tower slot: '' or what is missing */
export function towerWhy(g: Game, i: number): string {
  const b = g.run.blueprints[i];
  return b && g.world.gold < g.towerPrice(b) ? need(g.towerPrice(b) - g.world.gold, 'gold') : '';
}

// ------------------------------------------------------------------ what a smelter earns
export interface SmelterPlan { /** gold after the wave being fought or prepared */ next: number; /** the wave whose pay covers its price; 0: never in this run */ even: number; inWaves: number }
export function smelterPlan(g: Game, cost = g.smelterCost()): SmelterPlan {
  const r = g.run, from = r.phase === 'wave' ? r.wave : r.wave + 1;
  let sum = 0, even = 0;
  // the last battle ends the run: its pay buys nothing
  for (let n = from; n < (r.endless ? from + 60 : g.level?.waves.length ?? TOTAL_WAVES) && !even; n++) if ((sum += g.smelterIncome(n)) >= cost) even = n;
  return { next: g.smelterIncome(from), even, inWaves: even ? even - from + 1 : 0 };
}

// ------------------------------------------------------------------ where would it land?
/** how far from the clicked spot a spell reaches: Game.castAbility strikes no further */
export function spellReach(g: Game, a: Ability): number {
  if (a.id === 'meteorstorm') return a.radius + METEOR_BLAST;
  if (a.id === 'singularity') return a.radius * (g.world.relics.eventHorizon ? 1.5 : 1) * VORTEX_REACH;
  return a.radius;
}
export interface Aim {
  id: PowerId;
  ok: boolean;
  /** why not in two words, '' when it would work */
  why: string;
  /** where it lands, which is not always where the cursor is (a palisade snaps to the middle of its road) */
  x: number; z: number; yaw: number;
  /** height of the ground or deck it lands on: roads can run above each other */
  y: number;
  /** reach drawn on the ground, 0: none */
  radius: number;
  /** foes in reach now, -1: does not matter */
  foes: number;
  /** a warning although it would work */
  note: string;
  /** index of the road it stands on, -1: none */
  road: number;
}

/** what stops a tower or a smelter from standing here; '' when nothing does (the same answer as Game.canPlace) */
export function buildWhy(g: Game, x: number, z: number): string {
  if (g.canPlace(x, z)) return '';
  if (g.level?.sites && canBuild(g.map, x, z)) return g.siteAt(x, z) ? 'Taken' : 'Not a glowing spot';
  if (!canBuild(g.map, x, z)) {
    if (Math.abs(x) > 88 || Math.abs(z) > 88) return 'Map edge';
    if (Math.hypot(x - FORTRESS.x, z - FORTRESS.z) < FORTRESS.r + 3) return 'Near fortress';
    for (let a = 0; a < 6; a++) if (roadAt(g.map, x + Math.cos(a) * 1.6, z + Math.sin(a) * 1.6) > 0.2) return 'On road';
    return heightAt(g.map, x, z) < CHASM_FLOOR + 10 ? 'Over chasm' : 'Too steep';
  }
  return g.world.towers.some((t) => (t.x - x) ** 2 + (t.z - z) ** 2 < 3.6 * 3.6) ? 'Near tower' : 'Near smelter';
}

const P = { x: 0, z: 0, tx: 0, tz: 0 };
/** nearest point on a road's middle line */
function nearestRoad(g: Game, x: number, z: number, y: number): { road: number; x: number; z: number; d: number } {
  const out = { road: -1, x, z, d: Infinity };
  g.map.paths.forEach((p, i) => {
    for (let s = 0; s < p.length; s += 1) {
      pathPoint(p, s, P);
      const d = Math.hypot(P.x - x, P.z - z);
      if (d < out.d && (g.map.over === null || Math.abs(p.y[pathSeg(p, s)] - y) < LEVEL_GAP)) { out.d = d; out.x = P.x; out.z = P.z; out.road = i; }
    }
  });
  return out;
}

function roadWhy(g: Game, x: number, z: number, y: number, wall: boolean): string {
  const w = g.world;
  if (!roadHere(g.map, x, z, y)) return 'Needs road';
  if (w.bridgeAt(x, z) >= 0) return 'On bridge';
  if (Math.hypot(x - FORTRESS.x, z - FORTRESS.z) < FORTRESS.r + 4) return 'Near gate';
  if (wall) {
    if (w.barricades.some((b) => Math.hypot(b.x - x, b.z - z) < 8)) return 'Near barricade';
    if (w.roadYaw(x, z, y) === null) return 'Road junction';
  } else if (w.posts.some((p) => Math.hypot(p.x - x, p.z - z) < 10)) return 'Near militia';
  return 'Not here';
}

/** what a click at (x, z) with this power would do; `at`: the height clicked, where roads run above each other. Free of side effects. */
export function aimAt(g: Game, id: PowerId, x: number, z: number, at?: number): Aim {
  const w = g.world, y = floorAt(g.map, x, z, at);
  const a: Aim = { id, ok: true, why: '', x, y, z, yaw: 0, radius: 0, foes: -1, note: '', road: -1 };
  switch (id) {
    case 'absorb': break; // works on towers, not on ground: hand.ts useOn
    case 'smelter': a.why = buildWhy(g, x, z); a.radius = SMELTER_R; break;
    case 'barricade': {
      const near = nearestRoad(g, x, z, y);
      a.road = near.road;
      // anywhere on the road puts it across the middle, so nobody walks round the end
      if (near.d < WALL_HALF && w.canBarricade(near.x, near.z, y + 1)) { a.x = near.x; a.z = near.z; a.y = floorAt(g.map, a.x, a.z, y + 1); }
      else if (!w.canBarricade(x, z, y)) a.why = roadWhy(g, x, z, y, true);
      a.yaw = w.roadYaw(a.x, a.z, a.y) ?? 0;
      break;
    }
    case 'post': if (!w.canPost(x, z, y)) a.why = roadWhy(g, x, z, y, false); a.radius = POST_LEASH; a.road = nearestRoad(g, x, z, y).road; break;
    case 'hero': {
      const [tx, tz, whole] = heroPath(g, x, z, y);
      a.x = tx; a.z = tz; a.y = floorAt(g.map, tx, tz, whole ? y + 1 : w.hero.y + 1); a.radius = SLAM_REACH;
      if (!whole) a.note = 'No way across the chasm: he stops here';
      break;
    }
    case 'hshatter': case 'hhold': a.x = w.hero.x; a.y = w.hero.y; a.z = w.hero.z; a.radius = id === 'hhold' ? HOLD_RADIUS : SLAM_REACH; a.foes = groundFoes(g, a.x, a.y, a.z, a.radius); break;
    default: {
      a.radius = spellReach(g, g.abilities.find((q) => q.id === id)!);
      a.foes = w.near(x, z, a.radius).length;
      if (id === 'tempest') a.foes = Math.min(a.foes, TEMPEST_MAX);
      if (!a.foes) a.note = 'Nobody in reach';
    }
  }
  a.ok = !a.why;
  return a;
}
function groundFoes(g: Game, x: number, y: number, z: number, r: number): number {
  let n = 0;
  for (const i of g.world.nearAt(x, y, z, r)) if (!g.world.eAir[i] && !g.world.aloft(i)) n++;
  return n;
}
/** the golem walks straight, or by road and bridge round a chasm; where there is no way at all he stops at the edge */
function heroPath(g: Game, x: number, z: number, y: number): [number, number, boolean] {
  const h = g.world.hero, lim = MAP_HALF - 4;
  const tx = Math.max(-lim, Math.min(lim, x)), tz = Math.max(-lim, Math.min(lim, z)), dx = tx - h.x, dz = tz - h.z, d = Math.hypot(dx, dz);
  if (g.world.golemRoute(tx, tz, y)) return [tx, tz, true];
  if (g.map.over !== null) return [h.x, h.z, false]; // no way up there or down there from where he stands
  for (let s = 0.5; s < d; s += 0.5) if (g.world.groundH(h.x + (dx / d) * s, h.z + (dz / d) * s) <= CHASM_FLOOR + 10) { const b = Math.max(0, s - 0.75); return [h.x + (dx / d) * b, h.z + (dz / d) * b, false]; }
  return d > 0 && g.world.groundH(tx, tz) <= CHASM_FLOOR + 10 ? [h.x, h.z, false] : [tx, tz, true];
}

/** the road's name and how many of the coming wave walk it */
export function roadNews(g: Game, road: number): { name: string; foes: number } {
  const p = g.map.paths[road], l = g.run.plan.lanes.find((q) => q.path === road);
  return { name: p ? roadName(p) : '', foes: l ? l.bodies - l.fliers : 0 };
}
