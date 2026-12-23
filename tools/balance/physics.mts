// The three weapons that throw (Wrecking Ball, Spring Plate, Boulder Cradle) beside a Siege Orb, where a road is tight or runs by a drop, and where it is open and straight:
//   node --import tsx tools/balance/physics.mts [table|levels|boss] [weapons, comma separated]
// Health a second that a marching crowd loses, for 1000 gold, over 52 m of road, and (`back`) metres of road they are thrown back a second when it is turned for that; whoever falls into the gorge has lost all he had left. The spots were chosen by the shape of the
// road alone (`node ... spots` looks for them again): an edge within a throw, a bridge or a bend; and 30 straight metres without either.
import { World } from '../../src/sim/world';
import { generateMap, canBuild, heightAt, pathPoint, type MapData } from '../../src/sim/map';
import { ENEMY_INDEX, ENEMY_TYPES, type EnemyKind } from '../../src/sim/enemies';
import { linesFrom } from '../../src/sim/wrecker';
import { compileRecipe } from '../../src/sim/recipe';
import type { DeliveryId, ModId, Recipe } from '../../src/sim/components';
import { goldOf, measure, type Build } from './jobs.mts';

export interface Place { id: string; layout: number; x: number; z: number; path: number; s: number }
/** three good ones on three maps, and three open ones */
export const GOOD: Place[] = [
  { id: 'bridge', layout: 3, x: 49, z: 6, path: 0, s: 180 }, { id: 'bridge', layout: 4, x: 67, z: -3, path: 1, s: 89 }, { id: 'bend, drop', layout: 7, x: -44, z: 39, path: 1, s: 90 },
], OPEN: Place[] = [
  { id: 'open', layout: 0, x: 37, z: 39, path: 1, s: 108 }, { id: 'open', layout: 3, x: -14, z: 75, path: 0, s: 83 }, { id: 'open', layout: 6, x: -50, z: 63, path: 0, s: 56 },
];
const MAPS = new Map<number, MapData>(), mapOf = (l: number) => MAPS.get(l) ?? MAPS.set(l, generateMap(3, 'barrows', l)).get(l)!;
const P = { x: 0, z: 0, tx: 0, tz: 0 }, STEP = 1 / 30, HALF = 26;
const R = (delivery: DeliveryId, mods: ModId[] = [], element: Recipe['element'] = 'arcane'): Recipe => ({ delivery, element, mods, when: 'none', what: 'nova' });

/** shape of the road there: how far it turns in the 30 m around, degrees, and whether there is a bridge */
function shape(m: MapData, path: number, s: number) {
  pathPoint(m.paths[path], s - 15, P); const ax = P.tx, az = P.tz; let most = 1;
  for (let d = -15; d <= 15; d += 3) { pathPoint(m.paths[path], s + d, P); most = Math.min(most, P.tx * ax + P.tz * az); }
  pathPoint(m.paths[path], s, P);
  return { turn: Math.acos(Math.max(-1, most)) * 57.3, bridge: Math.min(...m.bridges.map((b) => Math.hypot(b.x - P.x, b.z - P.z)), 99), slope: Math.abs(heightAt(m, P.x, P.z)) };
}
export function spots() {
  const st = compileRecipe(R('wrecker')), good: Place[] = [], open: Place[] = [];
  for (let layout = 0; layout < 8; layout++) {
    const m = mapOf(layout), g: (Place & { n: number })[] = [], o: (Place & { n: number })[] = [];
    for (let x = -80; x <= 80; x += 3) for (let z = -60; z <= 84; z += 3) {
      if (!canBuild(m, x, z)) continue;
      const all = linesFrom(m, x, heightAt(m, x, z), z, 12, st, [], () => false), c = all[0]; if (!c || c.s < 45 || c.s > m.paths[c.path].length - 45 || c.wide < 0.88) continue;
      const q = shape(m, c.path, c.s), edges = all.filter((l) => l.edge).length, at = { id: '', layout, x, z, path: c.path, s: Math.round(c.s) };
      if (edges && (q.bridge < 14 || q.turn > 45)) g.push({ ...at, id: q.bridge < 14 ? 'bridge' : 'bend by a drop', n: edges });
      if (!edges && q.bridge > 30 && q.turn < 15) o.push({ ...at, id: 'open', n: -q.turn });
    }
    for (const [l, to] of [[g, good], [o, open]] as const) { l.sort((a, b) => b.n - a.n || a.x - b.x || a.z - b.z); if (l.length) to.push(l[Math.floor(l.length / 2)]); console.log(layout, l.length, JSON.stringify(l[Math.floor(l.length / 2)])); } // the middle one, not the best
  }
}

export interface Foes { kinds: EnemyKind[]; hp: number; flow: number }
/** health a second lost by those who march by, in the best of the directions the weapon can be turned */
export function crowd(at: Place, b: Build, f: Foes, secs = 30, seed = 5): { v: number; way: number; fell: number; back: number } {
  const m = mapOf(at.layout), ways = (() => { const w = new World(m, 5) as any, t = w.placeTower(b.r, at.x, at.z); t.level = b.level; t.specs = b.specs; w.recompile(t);
    const d = b.r.delivery; return d === 'wrecker' ? w.wreckers.linesOf(t).map((q: any) => q.key) : d === 'spring' ? w.plates.waysOf(t).map((q: any) => q.key) : d === 'boulder' ? w.boulders.waysOf(t).map((q: any) => q.key) : [undefined]; })() as (number | undefined)[];
  let best = { v: 0, way: 0, fell: 0, back: 0 };
  for (const way of ways) {
    const w = new World(m, seed) as any, t = w.placeTower(b.r, at.x, at.z); if (way !== undefined) t.way = way; t.level = b.level; t.specs = b.specs; w.lives = 1e9; w.recompile(t);
    const hp: number[] = [], ser: number[] = [], on: number[] = []; let took = 0, due = 0, n = 0, back = 0;
    for (let k = 0; k < (secs + 12) / STEP; k++) {
      for (due += f.flow * STEP; due >= 1; due--) {
        const kind = f.kinds[n++ % f.kinds.length], i = w.spawn(ENEMY_INDEX[kind], at.path, 0, 1, Math.max(0, at.s - HALF)); if (i < 0) continue;
        const h = f.hp * (ENEMY_TYPES[ENEMY_INDEX[kind]].hp / 30); pathPoint(m.paths[at.path], w.eS[i], P); const off = ((n * 7) % 11) / 11 * 5 - 2.5; w.eX[i] = P.x - P.tz * off; w.eZ[i] = P.z + P.tx * off;
        w.eMaxHp[i] = w.eHp[i] = hp[i] = h; ser[i] = w.eSerial[i]; on[i] = w.eS[i]; w.eBuried[i] = 0;
      }
      w.tick(STEP); w.drain(); w.gold = 0; t.hp = t.maxHp = 1e12;
      for (let i = 0; i < w.eCount; i++) if (hp[i] > 0) {
        const here = w.eAlive[i] && w.eSerial[i] === ser[i], now = here ? w.eHp[i] : 0;
        if (k * STEP >= 12) took += Math.max(0, hp[i] - now);
        if (here) { if (k * STEP >= 12 && w.eS[i] < on[i]) back += on[i] - w.eS[i]; on[i] = w.eS[i]; }
        hp[i] = now;
        if (here && w.eS[i] > at.s + HALF) { w.eAlive[i] = 0; w.aliveCount--; w.free.push(i); hp[i] = 0; }
      }
    }
    const top = Math.max(best.back, back / secs); best.back = top;
    if (took / secs > best.v) best = { v: took / secs, way: way ?? 0, fell: w.stats.fellToDeath, back: top };
  }
  return best;
}
/** a good set for each: level 5, three modifiers, one path */
export const SETS: Partial<Record<DeliveryId, [ModId[], string][]>> = {
  wrecker: [[['multishot', 'giant', 'vortex'], 'flywheel'], [['multishot', 'multishot', 'giant'], 'flywheel'], [['spinup', 'giant', 'chain'], 'flywheel']],
  spring: [[['multishot', 'longshot', 'giant'], 'longlever'], [['multishot', 'growing', 'return'], 'longlever'], [['multishot', 'giant', 'vortex'], 'longlever']],
  boulder: [[['multishot', 'lingering', 'serrated'], 'longchute'], [['multishot', 'growing', 'split'], 'longchute'], [['multishot', 'giant', 'vortex'], 'longchute']],
  cannon: [[['explosive', 'multishot', 'split'], 'heavyshot'], [['explosive', 'split', 'overcharge'], 'heavyshot'], [['multishot', 'giant', 'vortex'], 'heavyshot']],
};
export const EARLY: Foes = { kinds: ['goblin', 'goblin', 'goblin', 'orc'], hp: 60, flow: 10 }, LATER: Foes = { kinds: ['goblin', 'goblin', 'goblin', 'orc'], hp: 350, flow: 14 };

if (import.meta.url === `file://${process.argv[1]}`) {
  const what = process.argv[2] ?? 'table', ds = (process.argv[3]?.split(',') ?? ['cannon', 'wrecker', 'spring', 'boulder']) as DeliveryId[], pad = (v: unknown, n = 8) => String(v).padStart(n);
  if (what === 'spots') spots();
  if (what === 'table') {
    console.log('health lost a second per 1000 gold'.padEnd(36), ...[...GOOD, ...OPEN].map((p) => pad(`${p.layout} ${p.id}`, 17)), pad('good', 8), pad('open', 8), pad('back good', 9), pad('back open', 9));
    for (const [name, foes] of [['bare', EARLY], ['set', LATER]] as const) for (const d of ds) {
      const builds: Build[] = name === 'bare' ? [{ r: R(d), level: 1 }] : SETS[d]!.map(([mods, spec]) => ({ r: R(d, mods), level: 5, specs: [spec] }));
      const v = [...GOOD, ...OPEN].map((p) => builds.map((b) => { const q = crowd(p, b, foes); return { v: (q.v * 1000) / goldOf(b), fell: q.fell, back: (q.back * 1000) / goldOf(b) }; }).sort((a, b) => b.v - a.v)[0]);
      const mean = (l: { v: number }[]) => Math.round(l.reduce((a, q) => a + q.v, 0) / l.length), thrown = (l: { back: number }[]) => Math.round(l.reduce((a, q) => a + q.back, 0) / l.length);
      console.log(`${d} ${name}`.padEnd(36), ...v.map((q) => pad(`${Math.round(q.v)} (${q.fell} fell)`, 17)), pad(mean(v.slice(0, GOOD.length))), pad(mean(v.slice(GOOD.length))), pad(thrown(v.slice(0, GOOD.length)), 9), pad(thrown(v.slice(GOOD.length)), 9));
    }
  }
  if (what === 'levels') for (const d of ds) { // what levels and paths add, per tower, against one level and no path, on a good and an open spot
    const sig = { wrecker: ['flywheel', 'deadweight', 'twinballs'], spring: ['longlever', 'counterweight', 'twinplates'], boulder: ['longchute', 'ironbound', 'landslide'], cannon: ['heavyshot', 'clustershell', 'siegebreaker'] }[d as string]!;
    const hard: Foes = { ...LATER, hp: 3000 };
    for (const p of [GOOD[0], OPEN[1]]) { const f = (level: number, specs: string[]) => crowd(p, { r: R(d), level, specs }, hard).v, one = f(1, []); console.log(d.padEnd(8), p.id.padEnd(8), 'bare', Math.round(one), 'level 5', (f(5, []) / one).toFixed(2), 'level 10', (f(10, []) / one).toFixed(2), '| paths at level 10:', sig.map((_, k) => (f(10, sig.slice(0, k + 1)) / one).toFixed(2)).join(' ')); }
  }
  if (what === 'boss') { const lens = (1000 * measure({ r: R('beam', ['accelerate', 'accelerate', 'growing']), level: 5, specs: ['lens'] }, 'boss', 15, 5)); const g = goldOf({ r: R('beam', ['accelerate', 'accelerate', 'growing']), level: 5 });
    for (const d of ds) for (const [mods, spec] of [...SETS[d]!, [['longshot', 'bounce', 'serrated'] as ModId[], 'sharpshooter'] as [ModId[], string]]) { const b = { r: R(d, mods), level: 5, specs: [spec] }; console.log(d.padEnd(8), mods.join('+').padEnd(34), 'share of a Focus Lens per gold', ((1000 * measure(b, 'boss', 25, 5)) / goldOf(b) / (lens / g)).toFixed(3)); } }
}
