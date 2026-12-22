// node --import tsx tools/balance/breaker.mts <weapons,> <jobs,> [element] [level] [slots] [out.json]
const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem() {}, removeItem() {} };
import { World } from '../../src/sim/world';
import { generateMap, canBuild, pathPoint, heightAt } from '../../src/sim/map';
import { ENEMY_INDEX } from '../../src/sim/enemies';
import { compileRecipe, recipeCost, settle, refreshDps, SPIN_AVG } from '../../src/sim/recipe';
import { ALL_MODS, type ModId, type Recipe, type DeliveryId } from '../../src/sim/components';
import { specsForTier, SPEC_LEVELS, SPEC_BY_ID } from '../../src/sim/specs';
import { INERT } from '../../src/sim/inert';
import { writeFileSync } from 'fs';
const map = generateMap(3), path = map.paths[0], STEP = 1 / 30;
const at = (() => { const p = { x: 0, z: 0, tx: 0, tz: 0 };
  for (let s = 40; s < path.length - 40; s += 2) { pathPoint(path, s, p); for (const k of [1, -1]) { const x = p.x - p.tz * 7 * k, z = p.z + p.tx * 7 * k; if (canBuild(map, x, z) && Math.abs(heightAt(map, x, z) - heightAt(map, p.x, p.z)) < 2) return { x, z, s }; } }
  throw 0; })();
export type Job = 'boss' | 'swarm' | 'mixed';
export const levelsCost = (n: number) => { let c = 0; for (let l = 1; l < n; l++) c += Math.round(36 * Math.pow(l, 1.3)); return c; };
const HP = Number(process.env.HP || 15); // health against wave 1
// paths for this job: the best on paper out of every pair
export function paths(r: Recipe, level: number, job: Job) {
  let sets: string[][] = [[]];
  for (let tier = 0; tier < 3 && level >= SPEC_LEVELS[tier]; tier++) sets = sets.flatMap((s) => specsForTier(tier, r.delivery).map((x) => [...s, x.id]));
  let best = sets[0], top = -1;
  for (const ids of sets) { const s = compileRecipe(r, level); for (const id of ids) SPEC_BY_ID[id].apply(s); settle(s); refreshDps(s, r.delivery);
    const v = job === 'boss' ? s.dpsSingle * s.rampMax : job === 'swarm' ? s.dps : Math.sqrt(s.dps * s.dpsSingle * s.rampMax); if (v > top) { top = v; best = ids; } }
  return best;
}
const FOES: Record<Job, [string, number][]> = { boss: [['juggernaut', 1]], swarm: [['goblin', 70]], mixed: [['goblin', 30], ['orc', 12], ['skeleton', 8], ['ogre', 2], ['imp', 6]] };
function fight(r: Recipe | null, level: number, job: Job, specs: string[], secs: number, warm: number, seed: number) {
  const w = new World(map, seed) as any, p = { x: 0, z: 0, tx: 0, tz: 0 };
  let t: any = null;
  if (r) { t = w.placeTower(r, at.x, at.z); t.level = level; t.specs = specs; t.hp = t.maxHp = 1e12; w.recompile(t); }
  if (job === 'mixed') { // three plain neighbours: runes that help others count
    let n = 0; const kin: [DeliveryId, string][] = [['bolt', 'frost'], ['cannon', 'fire'], ['arc', 'lightning']];
    for (let a = 0; a < 24 && n < 3; a++) for (const q of [6, 8]) { const x = at.x + Math.cos(a * 0.26) * q, z = at.z + Math.sin(a * 0.26) * q; if (n < 3 && canBuild(map, x, z)) { const u = w.placeTower({ delivery: kin[n][0], element: kin[n][1], mods: [], when: 'none', what: 'nova' }, x, z); if (u) { u.level = level; u.hp = u.maxHp = 1e12; w.recompile(u); n++; } } }
    if (t) w.recompile(t);
  }
  const mid = at.s, spots: { type: number; s: number; off: number; i: number; back: number; x: number; z: number; y: number; ser: number }[] = [];
  const list = FOES[job].flatMap(([k, n]) => Array<string>(n).fill(k)), n = list.length;
  const born = (q: any) => { const i = w.spawn(q.type, 0, 0, HP, q.s); if (i < 0) return; pathPoint(path, q.s, p); w.eX[i] = p.x - p.tz * q.off; w.eZ[i] = p.z + p.tx * q.off; w.eSpeed[i] = 0; q.i = i; q.x = w.eX[i]; q.z = w.eZ[i]; q.y = w.eY[i]; q.ser = w.eSerial[i]; };
  list.forEach((k, j) => { const h = (j * 37) % n; const q = { type: (ENEMY_INDEX as any)[k], s: n === 1 ? mid + 3 : mid - 9 + (18 * h) / n, off: n === 1 ? 0 : (((h * 7) % 11) / 11) * 5 - 2.5, i: -1, back: 0, x: 0, z: 0, y: 0, ser: 0 }; born(q); spots.push(q); });
  let d0 = 0;
  for (let k = 0; k < (warm + secs) / STEP; k++) {
    if (k === Math.round(warm / STEP)) d0 = w.stats.damage;
    if (k % 5 === 0) for (const q of spots) {
      const alive = q.i >= 0 && w.eAlive[q.i] && w.eSerial[q.i] === q.ser;
      if (!alive) { if (q.back <= 0) q.back = 0.67; else if ((q.back -= 5 * STEP) <= 0) born(q); }
      else { if (k % 20 === 0) { w.eX[q.i] = q.x; w.eZ[q.i] = q.z; w.eY[q.i] = q.y; w.eAir[q.i] = 0; w.eVx[q.i] = w.eVz[q.i] = w.eVy[q.i] = 0; } if (job === 'boss') w.eHp[q.i] = w.eMaxHp[q.i] * 0.9; }
    }
    w.tick(STEP); w.drain();
  }
  return (w.stats.damage - d0) / secs;
}
const alone: Record<string, number> = {};
export function value(r: Recipe, level: number, job: Job, secs = job === 'boss' ? 30 : job === 'swarm' && ['cannon', 'meteor', 'harpoon', 'summon'].includes(r.delivery) ? 12 : 6, warm = 3) {
  const specs = paths(r, level, job); let v = 0;
  const seeds = process.env.SEEDS ? process.env.SEEDS.split(',').map(Number) : job === 'mixed' ? [3, 4] : [3];
  for (const s of seeds) { const k = `${level}${job}${s}${secs}`; if (job === 'mixed' && alone[k] === undefined) alone[k] = fight(null, level, job, [], secs, warm, s); v += fight(r, level, job, specs, secs, warm, s) - (alone[k] ?? 0); }
  return { v: v / seeds.length, specs, gold: recipeCost(r) + levelsCost(level) };
}
export const mk = (d: DeliveryId, e: any, mods: ModId[]): Recipe => ({ delivery: d, element: e, mods: [...mods].sort((a, b) => ALL_MODS.indexOf(a) - ALL_MODS.indexOf(b)).sort((a, b) => Number(a === 'split') - Number(b === 'split')), when: 'none', what: 'nova' });
export interface Row { mods: string; per: number; v: number; gold: number; specs: string }
export function search(d: DeliveryId, e: any, job: Job, level: number, slots: number) {
  const seen = new Map<string, Row>(), pool = ALL_MODS.filter((m) => !INERT[m]?.[d]);
  const go = (mods: ModId[]) => { const r = mk(d, e, mods), k = [...mods].sort().join('+') || '-'; let x = seen.get(k); if (!x) { const q = value(r, level, job); x = { mods: k, v: q.v, gold: q.gold, per: (1000 * q.v) / q.gold, specs: q.specs.join(',') }; seen.set(k, x); } return x; };
  const base = go([]); const singles = pool.map((m) => ({ m: [m], x: go([m]) })).sort((a, b) => b.x.per - a.x.per);
  let front: ModId[][] = singles.slice(0, 4).map((s) => s.m);
  const W = [0, 0, 5, 3, 3, 3];
  if (pool.includes('serrated')) front.push(['catalyst', 'serrated'] as ModId[]);
  for (let n = 2; n <= slots; n++) {
    const got: { m: ModId[]; x: Row }[] = [], had = new Set<string>();
    for (const f of front) for (const m of pool) { const s = f.length >= n ? f : [...f, m], k = [...s].sort().join('+'); if (had.has(k)) continue; had.add(k); got.push({ m: s, x: go(s) }); }
    got.sort((a, b) => b.x.per - a.x.per); front = got.slice(0, W[n]).map((g) => g.m);
  }
  // swap each rune of the best sets for every other
  let best = front[0];
  for (let k = 0; k < 2; k++) for (let i = 0; i < slots; i++) for (const m of pool) { const s = [...best]; s[i] = m; const x = go(s); if (x.per > go(best).per) best = s; }
  return { base, singles: singles.map((s) => ({ m: s.m[0], x: s.x.v / base.v })), rows: [...seen.values()].filter((x) => x.mods.split('+').length === slots).sort((a, b) => b.per - a.per), n: seen.size };
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const [, , ds, js, e = 'fire', lv = '6', sl = '3', out] = process.argv, all: any = {};
  for (const d of ds.split(',') as DeliveryId[]) for (const j of js.split(',') as Job[]) {
    const t0 = Date.now(), q = search(d, e, j, +lv, +sl); all[`${d}/${j}`] = q;
    const tenth = q.rows[9], b = q.rows[0];
    console.log(`${d}/${j}`.padEnd(13), `x${(b.v / q.base.v).toFixed(1)}`.padStart(6), `10th ${(100 * (tenth?.per ?? 0) / b.per).toFixed(0)}%`, q.rows.slice(0, 3).map((r) => `${r.mods}[${r.specs}]`).join('  |  '), `${q.n} sets ${((Date.now() - t0) / 1000).toFixed(0)}s`);
    console.log('   alone:', q.singles.map((s) => `${s.m} ${s.x.toFixed(2)}`).join(', '));
  }
  if (out) writeFileSync(out, JSON.stringify(all));
}
