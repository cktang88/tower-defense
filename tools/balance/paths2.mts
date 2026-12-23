// Every new path (src/sim/paths.ts) against the best old one of its tier: in the situation it is made for, and in four ordinary ones
// (a crowd and a Juggernaut, walking past and standing still). A level 9 tower with that one path only.
//   node --import tsx tools/balance/paths2.mts bolt,cannon [path,path] [sets]
import { World } from '../../src/sim/world';
import { canBuild, generateMap, heightAt, pathPoint } from '../../src/sim/map';
import { ENEMY_INDEX } from '../../src/sim/enemies';
import { goldOf } from './jobs.mts';
import { NEW_PATHS, PATHS } from '../../src/sim/paths';
import { SPEC_BY_ID, specsForTier } from '../../src/sim/specs';
import type { DeliveryId, ElementId, ModId } from '../../src/sim/components';
type W = any; type T = any;
export interface Scene { /** metres from the road */ far?: number; who: [string, number][]; /** metres between two of them along the road */ gap?: number; /** they come in squads of so many, half a metre apart, `gap` metres between squads */ squad?: number; walk?: boolean; secs?: number; /** quiet seconds before */ rest?: number;
  /** other towers: weapon, metres along the road, metres off it (minus: the other side), path */ mates?: [DeliveryId, number, number, string?][]; each?: (w: W, ids: number[], t: T) => void; start?: (w: W, t: T) => void; hp?: number; /** they come again when they are through */ again?: boolean; wide?: number }
const map = generateMap(5, 'barrows', 0), road = map.paths[0], P = { x: 0, z: 0, tx: 0, tz: 0 };
/** a straight, level stretch */
const MID = (() => { let best = 60, low = Infinity; for (let s = 50; s < road.length - 50; s += 2) { let bend = 0; pathPoint(road, s, P); const a = Math.atan2(P.tx, P.tz); for (const d of [-20, -10, 10, 20]) { pathPoint(road, s + d, P); bend += Math.abs(Math.sin(Math.atan2(P.tx, P.tz) - a)); } for (const o of [6, 7, 14, -6, -7, 9]) if (off(s, o) === null) bend += 0.5; for (const o of [7, -7, 8]) for (const q of [-6, 6]) if (off(s + q, o) === null) bend += 0.2; if (bend < low) { low = bend; best = s; } } return best; })();
function off(s: number, o: number): [number, number] | null { pathPoint(road, s, P); const x = P.x - P.tz * o, z = P.z + P.tx * o; return canBuild(map, x, z) ? [x, z] : null; }
const near = (s: number, o: number): [number, number] => { for (const e of [0, 1, -1, 2, -2, 3, -3]) for (const q of [0, 1, -1, 2, -2, 4, -4, 6, -6, 9, -9]) { const p = off(s + q, o + Math.sign(o) * e) ?? off(s + q, -(o + Math.sign(o) * e)); if (p) return p; } throw new Error(`no place ${o} m from the road`); };
export function play(d: DeliveryId, specs: string[], on: boolean, sc: Scene, seed = 31, el: ElementId = 'fire', mods: ModId[] = []): number {
  PATHS.on = on;
  const w = new World(map, seed) as W, [x, z] = near(MID, sc.far === 11 && ['nova', 'spring', 'wrecker', 'boulder'].includes(d) ? 7 : sc.far ?? 7), r = { delivery: d, element: el, mods, when: 'none', what: 'nova' };
  const t = w.placeTower(r, x, z) as T; t.level = 9; t.specs = specs; t.maxHp = t.hp = 1e12;
  for (const [k, s, o, path] of sc.mates ?? []) { const [a, b] = near(MID + s, o), u = w.placeTower({ ...r, mods: [], delivery: k }, a, b) as T; u.level = 9; u.specs = path ? [path] : []; u.maxHp = u.hp = 1e12; }
  w.recompileAll(); sc.start?.(w, t);
  for (let k = 0; k < (sc.rest ?? 0) * 30; k++) { w.tick(1 / 30); w.drain(); }
  const list = sc.who.flatMap(([k, n]) => Array<string>(n).fill(k)), gap = sc.gap ?? 0.5, squad = sc.squad ?? 1, len = (Math.ceil(list.length / squad) - 1) * gap, wide = sc.wide ?? 4;
  const born = (k: string, j: number) => { const s = sc.walk ? MID - 45 - len + Math.floor(j / squad) * gap + (j % squad) * 0.5 : MID - len / 2 + j * gap, i = w.spawn((ENEMY_INDEX as any)[k], 0, 0, 1, Math.max(1, s)), o = list.length > 1 ? (((j * 7) % 11) / 11 - 0.5) * wide : 0;
    w.eHp[i] = w.eMaxHp[i] = sc.hp ?? 1e6; w.eGoldMul[i] = 0; pathPoint(road, Math.max(1, s), P); w.eX[i] = P.x - P.tz * o; w.eZ[i] = P.z + P.tx * o; w.eY[i] = heightAt(map, w.eX[i], w.eZ[i]); w.eLane[i] = o; if (!sc.walk) w.eSpeed[i] = 0; return i; };
  let ids = list.map(born); const at = ids.map((i) => [w.eX[i], w.eZ[i]]), secs = sc.secs ?? (sc.walk ? 45 : 15), from = t.damageDealt;
  for (let k = 0; k < secs * 30; k++) {
    sc.each?.(w, ids, t); w.tick(1 / 30); w.drain(); t.hp = 1e12; w.lives = w.maxLives; for (const u of w.towers) u.hp = 1e12;
    ids.forEach((i, j) => { if (!w.eAlive[i]) { if (sc.again) ids[j] = born(list[j], j); return; } if (sc.walk) return; if (sc.hp === undefined) w.eHp[i] = 1e6; w.eX[i] = at[j][0]; w.eZ[i] = at[j][1]; w.eStuck[i] = 0; if (w.eAir[i]) { w.eAir[i] = 0; w.eY[i] = heightAt(map, w.eX[i], w.eZ[i]); } w.eVx[i] = w.eVy[i] = w.eVz[i] = 0; });
  }
  return t.damageDealt - from;
}
const CROWD: [string, number][] = [['goblin', 50]], BIG: [string, number][] = [['juggernaut', 1]], hold = (w: W, ids: number[]) => { for (const i of ids) if (w.eAlive[i]) w.eStun[i] = Math.max(w.eStun[i], 0.2); };
/** a strong set of runes: a path is done when it fits with these and without any */
const STRONG: ModId[] = ['accelerate', 'hex', 'longshot', 'overcharge'];
const SINGLE = ['beam', 'harpoon'];
export const PLAIN: Record<string, Scene> = { 'crowd walks': { who: CROWD, walk: true }, 'crowd stands': { who: CROWD, gap: 0.3, far: 11 }, 'big one walks': { who: BIG, walk: true }, 'big one stands': { who: BIG, far: 11 } };
const own = (d: DeliveryId): [string, number][] => (SINGLE.includes(d) ? BIG : CROWD);
/** the situation each path is made for */
export const MADE: Record<string, (d: DeliveryId) => Scene> = {
  sharpshooter: (d) => ({ who: own(d), walk: true, far: 14 }),
  barrage: (d) => ({ who: own(d), gap: 0.3, far: 6 }),
  ruin: (d) => ({ who: own(d), gap: 0.3, each: (w, ids) => { for (const i of ids) { w.kindled(i, 999); w.eBurn[i] = 3; if (!(w.eBurnDps[i] > 0.01)) { w.eBurnDps[i] = 0.01; w.led.burnBy[i] = 999; } } } }),
  tempest: (d) => ({ who: own(d), rest: 11, gap: 0.3 }),
  apotheosis: (d) => ({ who: own(d), gap: 0.3, walk: SINGLE.includes(d), start: (w, t) => { t.grown = 60; w.recompile(t); } }),
  cataclysm: (d) => ({ each: SINGLE.includes(d) ? (w, ids) => { const i = ids[ids.length - 1]; w.eMaxHp[i] = w.eHp[i] = 1e6; } : undefined, who: SINGLE.includes(d) ? [...CROWD, ['juggernaut', 1]] : CROWD, again: true, gap: 0.3, hp: 600, secs: 20, mates: [['bolt', 8, 7], ['cannon', -8, 7]] }),
  beltfed: () => ({ who: [['goblin', 60]], gap: 0.5, far: 6 }),
  ricochet: () => ({ who: CROWD, gap: 0.4, mates: [['mine', -3, -6], ['mine', 5, -6], ['mine', -8, 6]] }),
  steelstorm: () => ({ who: [['goblin', 40]], gap: 0.9 }),
  heavyshot: () => ({ who: CROWD, walk: true }),
  clustershell: () => ({ who: CROWD, gap: 0.35, wide: 3 }),
  siegebreaker: () => ({ who: CROWD, gap: 0.25, secs: 24, each: hold }),
  lens: () => ({ who: BIG, walk: true, secs: 90 }),
  prism: () => ({ who: BIG, mates: [['beam', 4, -7]] }),
  solarlance: () => ({ who: BIG, secs: 24 }),
  overvolt: () => ({ who: CROWD, walk: true, mates: [['mine', 0, -7], ['mine', -7, -7]] }),
  conductor: () => ({ who: [['goblin', 14]], gap: 6, wide: 8 }),
  thunderhead: () => ({ who: CROWD, walk: true, secs: 60 }),
  barbs: () => ({ who: BIG, mates: [['harpoon', 5, 8], ['harpoon', -6, 8]] }),
  winch: () => ({ who: BIG, walk: true, secs: 60 }),
  widepulse: () => ({ who: [['goblin', 60]], walk: true, far: 6, gap: 0.35 }),
  resonantpulse: () => ({ who: CROWD, gap: 0.3, mates: [['mine', 3, 8], ['mine', -3, 8], ['mine', 0, 11], ['mine', 5, 11]] }),
  heartquake: () => ({ who: CROWD, gap: 0.5 }),
  shapedcharge: () => ({ who: CROWD, walk: true, far: 11 }),
  clustermine: () => ({ who: CROWD, gap: 0.35, wide: 3, rest: 10 }),
  minefield: () => ({ who: [['goblin', 40], ['ogre', 3]], walk: true, rest: 20 }),
  pack: () => ({ who: CROWD, walk: true }),
  brood: () => ({ who: CROWD, again: true, gap: 0.3, hp: 200, secs: 20, far: 6, mates: [['bolt', 8, 7], ['cannon', -8, 7]] }),
  alpha: () => ({ who: CROWD, gap: 0.3 }),
  starfall: () => ({ who: [['goblin', 60]], gap: 0.5, secs: 25 }),
  crater: () => ({ who: CROWD, walk: true }),
  extinction: () => ({ who: CROWD, gap: 0.25, each: hold, secs: 25 }),
  longchute: () => ({ who: CROWD, walk: true }),
  ironbound: () => ({ who: CROWD, gap: 0.3 }),
  landslide: () => ({ who: CROWD, walk: true }),
  longlever: () => ({ who: [['goblin', 8]], walk: true, gap: 3 }),
  counterweight: () => ({ who: CROWD, walk: true, gap: 0.3 }),
  twinplates: () => ({ who: CROWD, walk: true }),
  flywheel: () => ({ who: [['goblin', 20]], walk: true, gap: 26, squad: 5, secs: 90 }),
  deadweight: () => ({ who: [['ogre', 6]], walk: true, gap: 2 }),
  twinballs: () => ({ who: [['goblin', 60]], walk: true }),
  whaler: () => ({ who: [['ogre', 2]], gap: 5 }),
};
export const PLACE = { MID, near };
if (process.argv[1]?.endsWith('paths2.mts')) {
  const [, , ds = 'bolt', only = '', sets = ''] = process.argv, seeds = [31, 32];
  const mean = (d: DeliveryId, s: string[], on: boolean, sc: Scene) => seeds.reduce((a, q) => a + play(d, s, on, sc, q), 0) / seeds.length;
  for (const d of ds.split(',') as DeliveryId[]) {
    const olds = [0, 1, 2].map((t) => { PATHS.on = false; return specsForTier(t, d).map((s) => s.id); }), memo = new Map<string, number>();
    for (const tier of [0, 1, 2]) { PATHS.on = true; for (const id of specsForTier(tier, d).map((s) => s.id)) {
      if (!NEW_PATHS[id] || !MADE[id] || (only && !only.split(',').includes(id))) continue;
      const vs = (name: string, sc: Scene) => { const k = tier + name; if (!memo.has(k)) memo.set(k, Math.max(...olds[tier].map((o) => mean(d, [o], false, sc)))); return mean(d, [id], true, sc) / memo.get(k)!; };
      const made = vs(`made ${id}`, MADE[id](d)), rest = Object.entries(PLAIN).map(([k, sc]) => `${k} ${vs(k, sc).toFixed(2)}`);
      console.log(`${made < 1.3 || made > 1.8 ? '!' : ' '} ${d.padEnd(7)} ${String(tier * 3 + 3)} ${SPEC_BY_ID[id].name.padEnd(17)} made for it ${made.toFixed(2)}   ${rest.join('  ')}`);
    } }
    if (sets) for (const [k, sc] of Object.entries({ ...PLAIN, 'big one 40 s': { who: BIG, far: 11, secs: 40 }, 'big one, grown': { who: BIG, far: 11, secs: 40, start: (w: W, t: T) => { if (t.stats.path.giant) { t.grown = 60; w.recompile(t); } } } } as Record<string, Scene>).filter(([k]) => sets === 'all' || k.startsWith('big one 40') || k.endsWith('grown'))) for (const strong of [false, true]) for (const on of [false, true]) { PATHS.on = on; let all: string[][] = [[]]; for (const t of [0, 1, 2]) all = all.flatMap((s) => specsForTier(t, d, s).map((x) => [...s, x.id])); const v = all.map((s) => ({ s, v: play(d, s, on, sc, 31, strong ? 'arcane' : 'fire', strong ? STRONG : []) })).sort((a, b) => b.v - a.v); console.log(`  ${d} ${k}${strong ? ', strong runes' : ''} ${on ? 'new' : 'old'} best ${v[0].v.toFixed(0)} [${v[0].s}] middle ${v[v.length >> 1].v.toFixed(0)}`);
      // the rule for a crowd weapon: alone against one big enemy, never above two fifths of the best Focus Lens for the same gold
      if (on && !SINGLE.includes(d)) { const el: ElementId = strong ? 'arcane' : 'fire', mods = strong ? STRONG : [], worth = (x: DeliveryId, dmg: number) => dmg / goldOf({ r: { delivery: x, element: el, mods, when: 'none', what: 'nova' }, level: 9 }), lens = Math.max(...[['lens', 'prism', 'apotheosis'], ['sharpshooter', 'prism', 'solarlance']].map((s) => play('beam', s, true, sc, 31, el, mods))), part = worth(d, v[0].v) / worth('beam', lens); console.log(`${part > 0.4 ? '!' : ' '} ${d} ${k}${strong ? ', strong runes' : ''}: ${part.toFixed(2)} of a Focus Lens for the same gold (at most 0.4)`); } }
  }
}
