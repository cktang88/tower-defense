// How hard does one tower hit? Real damage a second, measured in the sim on foes that cannot die:
//   node --import tsx tools/balance/maxed.mts steps            the winning void gatling, one part at a time
//   node --import tsx tools/balance/maxed.mts table [level] [slots] [weapons]   every weapon with every element, best parts for its price
//   node --import tsx tools/balance/maxed.mts same             each modifier taken once, twice, three times
// "one" is a lone juggernaut without its armour, "crowd" 100 goblins on 20 m of road beside the tower. Shares of a foe's own health (Longshot, crush, venom's cap) are left out.
const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem() {}, removeItem() {} };
import { Game } from '../../src/game/game';
import { World } from '../../src/sim/world';
import { generateMap, canBuild, pathPoint, heightAt } from '../../src/sim/map';
import { ENEMY_INDEX } from '../../src/sim/enemies';
import { recipeCost } from '../../src/sim/recipe';
import { ALL_DELIVERIES, ALL_ELEMENTS, ALL_MODS, type ModId, type Recipe } from '../../src/sim/components';
import { specsForTier, SPEC_LEVELS } from '../../src/sim/specs';
import { INERT } from '../../src/sim/inert';
import { RELIC_BY_ID } from '../../src/game/run';
import { bestMods, statsOf, worth } from './spammer.mts';

export interface Build { r: Recipe; level: number; specs?: string[]; cores?: string[]; relics?: string[] }
const map = generateMap(3), path = map.paths[0], STEP = 1 / 40;
const at = (() => { // open ground 7 m from the road
  const p = { x: 0, z: 0, tx: 0, tz: 0 };
  for (let s = 40; s < path.length - 40; s += 2) { pathPoint(path, s, p); for (const k of [1, -1]) { const x = p.x - p.tz * 7 * k, z = p.z + p.tx * 7 * k; if (canBuild(map, x, z) && Math.abs(heightAt(map, x, z) - heightAt(map, p.x, p.z)) < 2) return { x, z, s }; } }
  throw new Error('no spot');
})();
export function measure(b: Build, crowd: boolean, secs = 8, warm = 4) {
  const w = new World(map, 3) as any, p = { x: 0, z: 0, tx: 0, tz: 0 };
  for (const id of b.relics ?? []) RELIC_BY_ID[id].apply(w);
  const t = w.placeTower(b.r, at.x, at.z); t.level = b.level; t.specs = b.specs; t.cores = b.cores; t.hp = t.maxHp = 1e12; w.recompile(t);
  // the fight is at two thirds of the tower's range, as near as the road allows
  let mid = at.s, gap = 1e9; const reach = (b.r.delivery === 'nova' ? 0.5 : 0.67) * w.effectiveRange(t);
  for (let s = 20; s < path.length - 20; s += 1) { pathPoint(path, s, p); const g = Math.abs(Math.hypot(p.x - at.x, p.z - at.z) - reach); if (g < gap) { gap = g; mid = s; } }
  const n = crowd ? 100 : 1, home: [number, number, number][] = [];
  for (let k = 0; k < n; k++) {
    const s = crowd ? mid - 10 + (20 * k) / n : mid, i = w.spawn(crowd ? ENEMY_INDEX.goblin : ENEMY_INDEX.juggernaut, 0, 0, 1, s); // a goblin alone is blown out of the next blast
    pathPoint(path, s, p); const off = crowd ? (((k * 7) % 11) / 11) * 5 - 2.5 : 0;
    w.eX[i] = p.x - p.tz * off; w.eZ[i] = p.z + p.tx * off; w.eSpeed[i] = 0; w.eHp[i] = 1e15; w.eMaxHp[i] = 1; w.eArmor[i] = 0; home.push([w.eX[i], w.eZ[i], w.eY[i]]);
  }
  let d0 = 0;
  for (let k = 0; k < (warm + secs) / STEP; k++) {
    if (k === Math.round(warm / STEP)) d0 = t.damageDealt;
    if (k % 20 === 0) for (let i = 0; i < n; i++) { w.eX[i] = home[i][0]; w.eZ[i] = home[i][1]; w.eY[i] = home[i][2]; w.eAir[i] = 0; w.eVx[i] = w.eVz[i] = w.eVy[i] = 0; w.eHp[i] = 1e15; }
    w.tick(STEP); w.drain();
  }
  return (t.damageDealt - d0) / secs;
}
export const levelsCost = (n: number) => { let c = 0; for (let l = 1; l < n; l++) c += Math.round(36 * Math.pow(l, 1.3)); return c; };
const short = (n: number) => (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(0) + 'k' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : n.toFixed(0));
const R = (o: Partial<Recipe>): Recipe => ({ delivery: 'bolt', element: 'gravity', mods: [], when: 'none', what: 'nova', ...o });

if (import.meta.url === `file://${process.argv[1]}`) {
  const mode = process.argv[2] ?? 'table';
  const row = (name: string, b: Build, prev?: [number, number]) => {
    const one = measure(b, false), many = measure(b, true);
    console.log(name.padEnd(46), short(one).padStart(7), prev ? `x${(one / prev[0]).toFixed(2)}`.padStart(7) : ''.padStart(7), short(many).padStart(8), prev ? `x${(many / prev[1]).toFixed(2)}`.padStart(7) : '');
    return [one, many] as [number, number];
  };
  if (mode === 'steps') {
    console.log('step'.padEnd(46), 'one'.padStart(7), ''.padStart(7), 'crowd'.padStart(8));
    const mods: ModId[] = [], b: Build = { r: R({ element: 'frost' }), level: 1 };
    let was = row('Gatling, frost (the plainest)', b);
    b.r = R({}); was = row('+ gravity instead', b, was);
    for (const m of (process.argv[3] ?? 'spinup,rail,rapid,rapid,rapid,pierce,multishot').split(',') as ModId[]) { mods.push(m); b.r = R({ mods: [...mods] }); was = row(`+ ${m}`, b, was); }
    for (const l of [4, 7, 10]) { b.level = l; was = row(`level ${l}`, b, was); }
    for (const s of ['beltfed', 'tempest', 'steelstorm']) { b.specs = [...(b.specs ?? []), s]; was = row(`path: ${s}`, b, was); }
    for (const c of ['overdrive', 'gambler']) { b.cores = [...(b.cores ?? []), c]; was = row(`Keystone: ${c}`, b, was); }
    for (const c of ['whetstone', 'whetstone', 'whetstone', 'clockwork', 'clockwork', 'eye']) { b.relics = [...(b.relics ?? []), c]; was = row(`relic: ${c}`, b, was); }
  } else if (mode === 'same') {
    for (const [d, e] of [['bolt', 'gravity'], ['arc', 'gravity'], ['cannon', 'fire']] as const) for (const m of ALL_MODS) if (!INERT[m]?.[d] && m !== 'resonator') {
      const v = [0, 1, 2, 3].map((n) => measure({ r: R({ delivery: d, element: e, mods: Array<ModId>(n).fill(m) }), level: 1 }, true, 6, 3));
      console.log(d.padEnd(7), m.padEnd(11), v.map((x, k) => (k ? `x${(x / v[0]).toFixed(2)}` : short(x)).padStart(8)).join(''));
    }
  } else {
    const level = Number(process.argv[3] || 10), slots = Number(process.argv[4] || 3 + Math.floor((level - 1) / 2)), g = new Game(), own = (m: ModId) => m !== 'resonator' && m !== 'longshot';
    g.newRun(3);
    const only = process.argv[5]?.split(',');
    console.log('tower'.padEnd(18), 'gold'.padStart(5), 'one'.padStart(7), 'crowd'.padStart(7), 'one/1kg'.padStart(8), 'crowd/1kg');
    for (const d of ALL_DELIVERIES) if (d !== 'prism' && (!only || only.includes(d))) for (const e of ALL_ELEMENTS) {
      let r = bestMods(g, d, e, 3, own), specs: string[] = [];
      for (let pass = 0; pass < 2; pass++) {
        specs = [];
        for (let tier = 0; tier < 3 && level >= SPEC_LEVELS[tier]; tier++) { const v = (id: string) => worth(statsOf(g, r, level, [...specs, id]), r); specs.push(specsForTier(tier, d).map((s) => s.id).sort((a, b) => v(b) - v(a))[0]); }
        r = bestMods(g, d, e, slots, own, level, specs, [], levelsCost(level));
      }
      const gold = recipeCost(r) + levelsCost(level), b = { r, level, specs }, one = measure(b, false), many = measure(b, true);
      console.log(`${d}/${e}`.padEnd(18), String(gold).padStart(5), short(one).padStart(7), short(many).padStart(7), short((one * 1000) / gold).padStart(8), short((many * 1000) / gold).padStart(8), ' ', r.mods.join(','), '|', specs.join(','));
    }
  }
}
