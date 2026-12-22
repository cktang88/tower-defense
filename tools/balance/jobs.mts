// Does every weapon have one job? Real damage a second, measured in the sim, of the best build each weapon can have:
//   node --import tsx tools/balance/jobs.mts [level=5] [slots=3] [weapons, comma separated] [elements]
//   boss    one juggernaut with its armour and 16k health, standing still at two thirds of the weapon's range
//   swarm   200 tough goblins marching over 40 m of road, 30 new ones a second at most: health taken, so overkill counts for nothing
//   JOB=boss or JOB=swarm shows only the one
// Every weapon is shown twice: the parts found for `boss` and the parts found for `swarm` (one modifier at a time, each tried in the sim).
import { World } from '../../src/sim/world';
import { generateMap, canBuild, pathPoint, heightAt } from '../../src/sim/map';
import { ENEMY_INDEX, ENEMY_TYPES } from '../../src/sim/enemies';
import type { EnemyKind } from '../../src/sim/enemies';
import { recipeCost } from '../../src/sim/recipe';
import { ALL_DELIVERIES, ALL_ELEMENTS, ALL_MODS, type DeliveryId, type ElementId, type ModId, type Recipe } from '../../src/sim/components';
import { specsForTier, SPEC_LEVELS } from '../../src/sim/specs';
import { INERT } from '../../src/sim/inert';

export interface Build { r: Recipe; level: number; specs?: string[]; cores?: string[] }
export const LONERS: readonly string[] = ['beam', 'harpoon'];
// The Three Roads: the one map whose roads stay as they are, so that a rebuilt map changes no numbers here
export const field = (seed = 3) => generateMap(seed, 'barrows', 0);
const map = field(), path = map.paths[0], STEP = 1 / 30, SWARM_HP = 250, SWARM = 200, HALF = 20, FLOW = 30;
const at = (() => { // open ground 7 m from the road
  const p = { x: 0, z: 0, tx: 0, tz: 0 };
  for (let s = 40; s < path.length - 40; s += 2) { pathPoint(path, s, p); for (const k of [1, -1]) { const x = p.x - p.tz * 7 * k, z = p.z + p.tx * 7 * k; if (canBuild(map, x, z) && Math.abs(heightAt(map, x, z) - heightAt(map, p.x, p.z)) < 2) return { x, z, s }; } }
  throw new Error('no spot');
})();
export function measure(b: Build | Build[], job: 'boss' | 'swarm', secs = 40, warm = 5): number {
  const w = new World(map, 3) as any, p = { x: 0, z: 0, tx: 0, tz: 0 }, all = Array.isArray(b) ? b : [b];
  let reach = 99;
  const ts = all.map((o, n) => {
    const t = w.placeTower(o.r, at.x + (n % 2) * 0.01 * n, at.z); t.level = o.level; t.specs = o.specs; t.cores = o.cores; t.hp = t.maxHp = 1e12; w.recompile(t);
    reach = Math.min(reach, (o.r.delivery === 'nova' ? 0.5 : 0.67) * w.effectiveRange(t)); return t;
  });
  let mid = at.s, gap = 1e9;
  for (let s = 20; s < path.length - 20; s += 1) { pathPoint(path, s, p); const g = Math.abs(Math.hypot(p.x - at.x, p.z - at.z) - reach); if (g < gap) { gap = g; mid = s; } }
  // a boulder goes one way: the one that leads to them, as a player would choose
  for (const t of ts) if (t.recipe.delivery === 'boulder') { const l = w.boulders.waysOf(t), to = l.find((c: any) => c.path === 0 && (mid - c.s) * c.dir > 0); if (to) t.way = to.key; }
  // a plate throws whoever stands on it: the tough one stands there
  for (const t of ts) if (t.recipe.delivery === 'spring') { const o = w.plates.throwOf(t); if (o && job === 'boss') mid = o.s; }
  for (const t of ts) if (t.recipe.delivery === 'wrecker') { const o = w.wreckers.lineOf(t); if (o) mid = o.s; } // and under the ball
  const n = job === 'swarm' ? SWARM : 1, slot: number[] = [], hp: number[] = [], home: number[][] = [];
  const put = (k: number, first = false) => {
    const s = job === 'swarm' ? mid - HALF + (first ? (2 * HALF * k) / n : 0) : mid, i = w.spawn(job === 'swarm' ? ENEMY_INDEX.goblin : ENEMY_INDEX.juggernaut, 0, 0, 1, s);
    pathPoint(path, s, p); const off = job === 'swarm' ? (((k * 7) % 11) / 11) * 5 - 2.5 : 0;
    w.eX[i] = p.x - p.tz * off; w.eZ[i] = p.z + p.tx * off; if (job === 'boss') w.eSpeed[i] = 0;
    w.eMaxHp[i] = job === 'swarm' ? SWARM_HP : 16000; w.eHp[i] = hp[k] = job === 'swarm' ? SWARM_HP : 1e6;
    slot[k] = i; home[k] = [w.eX[i], w.eZ[i], w.eY[i], w.eSerial[i]];
  };
  for (let k = 0; k < n; k++) put(k, true);
  let took = 0, due = 0;
  const ticks = (warm + secs) / STEP;
  for (let f = 0; f < ticks; f++) {
    w.tick(STEP); w.drain();
    if (w.gold > 1e4) w.gold = 0;
    due = Math.min(3, due + FLOW * STEP);
    for (let k = 0; k < n; k++) {
      if (hp[k] < 0) { if (due >= 1) { due--; put(k); } continue; }
      const i = slot[k], here = w.eAlive[i] && w.eSerial[i] === home[k][3], now = here ? w.eHp[i] : 0;
      if (f * STEP >= warm) took += Math.max(0, hp[k] - now);
      if (!here) { if (job === 'boss') put(k); else hp[k] = -1; }
      else { hp[k] = now; if (job === 'swarm') { if (w.eS[i] > mid + HALF) { w.eAlive[i] = 0; w.aliveCount--; w.free.push(i); hp[k] = -1; } } else if (f % 15 === 0) { w.eX[i] = home[k][0]; w.eZ[i] = home[k][1]; w.eY[i] = home[k][2]; w.eAir[i] = 0; w.eVx[i] = w.eVz[i] = w.eVy[i] = 0; } if (job === 'boss') w.eHp[i] = hp[k] = 1e6; }
    }
  }
  void ts;
  return took / secs;
}
/** damage a second to goblins of this health walking past, twelve a second, mean of two maps; `kinds` take turns, each with its own share of health. At 1500 most of them outlive the walk: what burns on or spreads shows here */
export function walk(b: Build, hp = 1500, secs = 20, kinds: readonly EnemyKind[] = ['goblin'], seeds: readonly number[] = [3, 7], flow = 12): number {
  let sum = 0;
  for (const seed of seeds) {
    const m = field(seed), w = new World(m, seed) as any, p = { x: 0, z: 0, tx: 0, tz: 0 }; let t: any, s0 = 0;
    for (let s = 50; !t && s < 140; s += 2) for (const o of [7, -7, 8, -8]) { pathPoint(m.paths[0], s, p); const x = p.x + p.tz * o, z = p.z - p.tx * o; if (canBuild(m, x, z)) { t = w.placeTower(b.r, x, z); s0 = s; break; } }
    t.level = b.level; t.specs = b.specs; t.cores = b.cores; t.hp = t.maxHp = 1e12; w.recompile(t);
    for (let k = 0, due = 0, n = 0; k < secs / STEP; k++) {
      for (due += flow * STEP; due >= 1; due--) { const kind = kinds[n++ % kinds.length], i = w.spawn(ENEMY_INDEX[kind], 0, 0, 1, s0 - 26); if (i >= 0) w.eMaxHp[i] = w.eHp[i] = hp * (ENEMY_TYPES[ENEMY_INDEX[kind]].hp / ENEMY_TYPES[ENEMY_INDEX.goblin].hp); }
      w.tick(STEP); w.drain();
      for (let i = 0; i < w.eCount; i++) if (w.eAlive[i] && w.eS[i] > s0 + 26) { w.eAlive[i] = 0; w.aliveCount--; w.free.push(i); }
    }
    sum += w.stats.damage / secs;
  }
  return sum / seeds.length;
}
export const levelsCost = (n: number) => { let c = 0; for (let l = 1; l < n; l++) c += Math.round(36 * Math.pow(l, 1.3)); return c; };
export const goldOf = (b: Build) => recipeCost(b.r) + levelsCost(b.level);
/** the best parts a weapon can carry for one job: per gold, modifier after modifier, then its paths */
export function best(d: DeliveryId, e: ElementId, job: 'boss' | 'swarm', level: number, slots: number, quick = job === 'boss' ? 14 : 3): { b: Build; v: number } {
  const score = (b: Build) => measure(b, job, quick, 4) / goldOf(b);
  let b: Build = { r: { delivery: d, element: e, mods: [], when: 'none', what: 'nova' }, level }, v = score(b);
  const paths = () => { for (let tier = 0; tier < 3 && level >= SPEC_LEVELS[tier]; tier++) {
    const o = specsForTier(tier, d).map((s) => { const c = { ...b, specs: [...(b.specs ?? []).slice(0, tier), s.id] }; return { c, v: score(c) }; }).sort((x, y) => y.v - x.v)[0];
    b = o.c; v = o.v;
  } };
  paths();
  for (let n = 0; n < slots; n++) {
    let top: { c: Build; v: number } | null = null;
    for (const m of ALL_MODS) if (!INERT[m]?.[d] && m !== 'resonator') { const c = { ...b, r: { ...b.r, mods: [...b.r.mods, m] as ModId[] } }, x = score(c); if (!top || x > top.v) top = { c, v: x }; }
    if (!top || top.v <= v) break;
    b = top.c; v = top.v;
  }
  if (b.r.mods.length) { b = { ...b, specs: [] }; paths(); }
  return { b, v };
}
const short = (n: number) => (n >= 1e4 ? (n / 1e3).toFixed(0) + 'k' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : n.toFixed(0));
if (import.meta.url === `file://${process.argv[1]}`) {
  const level = Number(process.argv[2] || 5), slots = Number(process.argv[3] || 3), only = process.argv[4]?.split(','), els = (process.argv[5]?.split(',') ?? ALL_ELEMENTS) as ElementId[];
  console.log('weapon'.padEnd(9), 'built for'.padEnd(9), 'gold'.padStart(5), 'boss'.padStart(7), 'swarm'.padStart(7), 'boss/1kg'.padStart(9), 'swarm/1kg'.padStart(10), '  parts');
  for (const d of ALL_DELIVERIES) if (d !== 'prism' && (!only || only.includes(d))) for (const job of (process.env.JOB ? [process.env.JOB] : ['boss', 'swarm']) as ('boss' | 'swarm')[]) {
    // the swarm is slow to measure: only the elements asked for, or two that differ
    const of = (job === 'swarm' && !process.argv[5] ? ['lightning', 'gravity'] as ElementId[] : els).map((e) => best(d, e, job, level, slots)).sort((a, b) => b.v - a.v)[0].b;
    const g = goldOf(of), one = measure(of, 'boss'), many = measure(of, 'swarm', 20);
    console.log(d.padEnd(9), job.padEnd(9), String(g).padStart(5), short(one).padStart(7), short(many).padStart(7), short((one * 1000) / g).padStart(9), short((many * 1000) / g).padStart(10), ' ', of.r.element, of.r.mods.join(','), '|', (of.specs ?? []).join(','));
  }
}
