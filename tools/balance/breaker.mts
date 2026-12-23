// node --import tsx tools/balance/breaker.mts <weapons,> <jobs,> [element] [level] [slots] [out.json]
// RESCORE=<folder of an earlier run>: no search, its leaders fight once more on many other seeds (slow weapons land few shots per fight). Same switches and DIST as that run! SEED0=61 takes other seeds.
// DIST=<metres, or a share of the bare weapon's range when 1 or less> between tower and fight; without it 7 m.
const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem() {}, removeItem() {} };
import { SKIN, World } from '../../src/sim/world';
import { generateMap, canBuild, pathPoint, heightAt } from '../../src/sim/map';
import { ENEMY_INDEX, ENEMY_TYPES } from '../../src/sim/enemies';
import { compileRecipe, recipeCost, settle, refreshDps, SPIN_AVG } from '../../src/sim/recipe';
import { ALL_MODS, type ModId, type Recipe, type DeliveryId } from '../../src/sim/components';
import { specsForTier, SPEC_LEVELS, SPEC_BY_ID } from '../../src/sim/specs';
import { INERT } from '../../src/sim/inert';
import { writeFileSync, readFileSync } from 'fs';
const map = generateMap(3), path = map.paths[0], STEP = 1 / 30;
const DIST = Number(process.env.DIST || 7), spotsAt = new Map<number, { x: number; z: number; s: number }>();
export function place(d: DeliveryId, level: number, away?: number) {
  const far = away ?? (DIST <= 1 ? DIST * compileRecipe(mk(d, 'fire', []), level).range : DIST), had = spotsAt.get(far); if (had) return had;
  const p = { x: 0, z: 0, tx: 0, tz: 0 };
  for (const turn of [0, 0.35, -0.35, 0.7, -0.7]) for (let s = 40; s < path.length - 40; s += 2) { // straight out from the road, or at a slant when nothing is free there
    pathPoint(path, s, p); const c = Math.cos(turn), q = Math.sin(turn), nx = -p.tz * c - p.tx * q, nz = p.tx * c - p.tz * q;
    for (const k of [1, -1]) { const x = p.x + nx * far * k, z = p.z + nz * far * k; if (canBuild(map, x, z) && Math.abs(heightAt(map, x, z) - heightAt(map, p.x, p.z)) < 2) { const at = { x, z, s }; spotsAt.set(far, at); return at; } }
  }
  throw new Error(`no place ${far} m from the road`);
}
export type Job = 'boss' | 'swarm' | 'mixed' | 'team' | 'column' | 'warded' | 'loose' | 'strays';
export const levelsCost = (n: number) => { let c = 0; for (let l = 1; l < n; l++) c += Math.round(36 * Math.pow(l, 1.3)); return c; };
const HP = Number(process.env.HP || (process.env.WALK ? 60 : 15)); // health against wave 1
// paths for this job, out of every pair: the best on paper first
export function ranked(r: Recipe, level: number, job: Job): string[][] {
  let sets: string[][] = [[]];
  for (let tier = 0; tier < 3 && level >= SPEC_LEVELS[tier]; tier++) sets = sets.flatMap((s) => specsForTier(tier, r.delivery, s).map((x) => [...s, x.id]));
  return sets.map((ids) => { const s = compileRecipe(r, level), plain = s.damage; for (const id of ids) SPEC_BY_ID[id].apply(s); settle(s, plain); refreshDps(s, r.delivery);
    const v = job === 'boss' || job === 'team' ? s.dpsSingle * s.rampMax : job === 'swarm' ? s.dps : Math.sqrt(s.dps * s.dpsSingle * s.rampMax); return { ids, v }; }).sort((a, b) => b.v - a.v).map((x) => x.ids);
}
export const paths = (r: Recipe, level: number, job: Job) => process.env.PATHS ? process.env.PATHS.split(',') : ranked(r, level, job)[0];
const FOES: Record<Job, [string, number][]> = { boss: [['juggernaut', 1]], team: [['juggernaut', 1]], column: [['orc', 10], ['ogre', 2]], warded: [['orc', 10], ['ogre', 2]], loose: [['orc', 14]], strays: [['goblin', 24]], swarm: [['goblin', 70]], mixed: [['goblin', 30], ['orc', 12], ['skeleton', 8], ['ogre', 2], ['imp', 6]] };
export function fight(at: { x: number; z: number; s: number }, r: Recipe | null, level: number, job: Job, specs: string[], secs: number, warm: number, seed: number) {
  const w = new World(map, seed) as any, p = { x: 0, z: 0, tx: 0, tz: 0 };
  let t: any = null;
  if (r) { t = w.placeTower(r, at.x, at.z); t.level = level; t.specs = specs; t.hp = t.maxHp = 1e12; w.recompile(t); }
  if (job === 'mixed' || job === 'team') { // three plain neighbours: runes that help others count
    let n = 0; const kin: [DeliveryId, string][] = [['bolt', 'frost'], ['cannon', 'fire'], ['arc', 'lightning']];
    const near: [number, number][] = [];
    for (let a = 0; a < 24; a++) for (const q of [6, 8]) near.push([at.x + Math.cos(a * 0.26) * q, at.z + Math.sin(a * 0.26) * q]);
    if (process.env.DIST) { pathPoint(path, at.s, p); const far = (q: [number, number]) => Math.hypot(q[0] - p.x, q[1] - p.z); near.sort((a, b) => far(a) - far(b)); } // from far away only the near ones reach the fight
    for (const [x, z] of near) if (n < 3 && canBuild(map, x, z)) { const u = w.placeTower({ delivery: kin[n][0], element: kin[n][1], mods: [], when: 'none', what: 'nova' }, x, z); if (u) { u.level = level; u.hp = u.maxHp = 1e12; w.recompile(u); n++; } }
    if (t) w.recompile(t);
  }
  const mid = at.s, spots: { type: number; s: number; off: number; i: number; back: number; x: number; z: number; y: number; ser: number }[] = [];
  const list = FOES[job].flatMap(([k, n]) => Array<string>(n).fill(k)), n = list.length;
  const born = (q: any) => { const i = w.spawn(q.type, 0, 0, HP, q.s); if (i < 0) return; pathPoint(path, q.s, p); w.eX[i] = p.x - p.tz * q.off; w.eZ[i] = p.z + p.tx * q.off; w.eSpeed[i] = 0; if (process.env.NAKED) { w.eArmor[i] = 0; SKIN.fill(0); }
    if (q.x0 !== undefined) { w.eX[i] = q.x0; w.eZ[i] = q.z0; w.eY[i] = heightAt(map, q.x0, q.z0); if (job === 'warded') w.eShield[i] = w.eMaxHp[i] * 0.4; } q.i = i; q.x = w.eX[i]; q.z = w.eZ[i]; q.y = w.eY[i]; q.ser = w.eSerial[i]; };
  list.forEach((k, j) => { const h = (j * 37) % n; const q = { type: (ENEMY_INDEX as any)[k], s: n === 1 ? mid + 3 : mid - 9 + (18 * h) / n, off: n === 1 ? 0 : (((h * 7) % 11) / 11) * 5 - 2.5, i: -1, back: 0, x: 0, z: 0, y: 0, ser: 0 }; 
    // made to measure: a column one behind the other, straight out from the tower; a loose group, nobody within 6 m (goblins: 4 m) of the next
    if (job === 'column' || job === 'warded' || job === 'loose' || job === 'strays') {
      pathPoint(path, mid, p); const len = Math.hypot(p.x - at.x, p.z - at.z), ux = (p.x - at.x) / len, uz = (p.z - at.z) / len, a = q as any;
      if (job === 'column' || job === 'warded') { const f = 5 + j * 1.8; a.x0 = at.x + ux * f; a.z0 = at.z + uz * f; }
      else { const g = job === 'loose' ? 6 : 4, wide = job === 'loose' ? 4 : 6, row = Math.floor(j / wide), col = j % wide - (wide - 1) / 2 + (row % 2) / 2, f = 5 + row * g * 0.87; a.x0 = at.x + ux * f - uz * col * g; a.z0 = at.z + uz * f + ux * col * g; }
    }
    born(q); spots.push(q); });
  let d0 = 0, due = 0;
  // WALK=1: a boss walks past again and again, a swarm marches past as thick as it otherwise stands; who is past the tower leaves unharmed, who is slowed stays under fire longer
  const walk = !!process.env.WALK && (job === 'swarm' || job === 'boss'), herd = job === 'swarm', FROM = mid - 20, TO = mid + (herd ? 40 : 20), line = new Map<number, number>();
  if (walk && t) t.wrecked = true; // it shoots on; only so a boss walks past and does not stop to smash it
  if (walk) for (const q of spots) if (q.i >= 0) w.release(q.i);
  for (let k = 0; k < (warm + secs) / STEP; k++) {
    if (k === Math.round(warm / STEP)) d0 = w.stats.damage;
    if (walk) {
      const pace = ENEMY_TYPES[(ENEMY_INDEX as any).goblin].speed;
      if (!herd) { // a boss walks past again and again
        if (!line.size) { const i = w.spawn((ENEMY_INDEX as any).juggernaut, 0, 0, HP, FROM); if (i >= 0) line.set(i, w.eSerial[i]); }
        for (const i of line.keys()) w.eHp[i] = w.eMaxHp[i] * 0.9;
      } else if (k === 0) for (let s = FROM; s < TO; s += 18 / 70) { const i = w.spawn((ENEMY_INDEX as any).goblin, 0, 0, HP, s); if (i >= 0) line.set(i, w.eSerial[i]); }
      if (herd) for (due += (STEP * pace * 70) / 18; due >= 1; due--) { const i = w.spawn((ENEMY_INDEX as any).goblin, 0, 0, HP, FROM); if (i >= 0) line.set(i, w.eSerial[i]); }
      for (const [i, ser] of line) if (!w.eAlive[i] || w.eSerial[i] !== ser) line.delete(i); else if (w.eS[i] > TO) { w.release(i); line.delete(i); }
    } else if (k % 5 === 0) for (const q of spots) {
      const alive = q.i >= 0 && w.eAlive[q.i] && w.eSerial[q.i] === q.ser;
      if (!alive) { if (q.back <= 0) q.back = 0.67; else if ((q.back -= 5 * STEP) <= 0) born(q); }
      else { w.eStuck[q.i] = 0; /* or the game takes it for caught on something and moves it */ if (k % 20 === 0) { w.eX[q.i] = q.x; w.eZ[q.i] = q.z; w.eY[q.i] = q.y; w.eAir[q.i] = 0; w.eVx[q.i] = w.eVz[q.i] = w.eVy[q.i] = 0; } if (job === 'boss' || job === 'team') w.eHp[q.i] = w.eMaxHp[q.i] * 0.9; }
    }
    w.tick(STEP); w.drain();
  }
  return (w.stats.damage - d0) / secs;
}
const alone: Record<string, number> = {};
export function value(r: Recipe, level: number, job: Job, secs = job === 'boss' && process.env.WALK ? 44 : job === 'boss' || job === 'team' ? 30 : job === 'swarm' && ['cannon', 'meteor', 'harpoon', 'summon'].includes(r.delivery) ? 12 : 6, warm = 3, seeds = process.env.SEEDS ? process.env.SEEDS.split(',').map(Number) : job === 'mixed' ? [3, 4] : [3], specs = paths(r, level, job)) {
  const at = place(r.delivery, level); let v = 0;
  for (const s of seeds) { const k = `${at.x},${at.z},${level}${job}${s}${secs}`; if ((job === 'mixed' || job === 'team') && alone[k] === undefined) alone[k] = fight(at, null, level, job, [], secs, warm, s); v += fight(at, r, level, job, specs, secs, warm, s) - (alone[k] ?? 0); }
  return { v: v / seeds.length, specs, gold: recipeCost(r) + levelsCost(level) };
}
export const mk = (d: DeliveryId, e: any, mods: ModId[]): Recipe => ({ delivery: d, element: e, mods: [...mods].sort((a, b) => ALL_MODS.indexOf(a) - ALL_MODS.indexOf(b)).sort((a, b) => Number(a === 'split') - Number(b === 'split')), when: 'none', what: 'nova' });
export interface Row { mods: string; per: number; v: number; gold: number; specs: string }
/** runes two sets share; a set is clearly different from another when at least half of it is */
export const shared = (a: string, b: string) => { const q = b.split('+'); let n = 0; for (const m of a.split('+')) { const i = q.indexOf(m); if (i >= 0) { q.splice(i, 1); n++; } } return n; };
export const different = (a: string, b: string, slots: number) => slots - shared(a, b) >= slots / 2;
const FRESH = [11, 12, 13]; // the leaders fight again on seeds the search never saw, so luck does not pick the winner
export function search(d: DeliveryId, e: any, job: Job, level: number, slots: number) {
  const seen = new Map<string, Row>(), pool = ALL_MODS.filter((m) => !INERT[m]?.[d]);
  const go = (mods: ModId[]) => { const r = mk(d, e, mods), k = [...mods].sort().join('+') || '-'; let x = seen.get(k); if (!x) { const q = value(r, level, job); x = { mods: k, v: q.v, gold: q.gold, per: (1000 * q.v) / q.gold, specs: q.specs.join(',') }; seen.set(k, x); } return x; };
  const base = go([]); const singles = pool.map((m) => ({ m: [m], x: go([m]) })).sort((a, b) => b.x.per - a.x.per);
  const climb = (ok: (s: ModId[]) => boolean) => {
  let front: ModId[][] = singles.map((s) => s.m).filter(ok).slice(0, 4);
  const W = [0, 0, 5, 3, 3, 3];
  if (pool.includes('serrated') && ok(['catalyst', 'serrated'])) front.push(['catalyst', 'serrated'] as ModId[]);
  for (let n = 2; n <= slots; n++) {
    const got: { m: ModId[]; x: Row }[] = [], had = new Set<string>();
    for (const f of front) for (const m of pool) { const s = f.length >= n ? f : [...f, m], k = [...s].sort().join('+'); if (had.has(k) || !ok(s)) continue; had.add(k); got.push({ m: s, x: go(s) }); }
    got.sort((a, b) => b.x.per - a.x.per); front = got.slice(0, W[n]).map((g) => g.m);
  }
  // swap each rune of the best sets for every other
  let best = front[0];
  for (let k = 0; k < 2; k++) for (let i = 0; i < slots; i++) for (const m of pool) { const s = [...best]; s[i] = m; if (!ok(s)) continue; const x = go(s); if (x.per > go(best).per) best = s; }
  };
  const full = () => [...seen.values()].filter((x) => x.mods.split('+').length === slots).sort((a, b) => b.per - a.per);
  const again = new Map<string, Row>();
  const recheck = (rows: Row[]) => { for (const x of rows.slice(0, 8)) if (!again.has(x.mods)) { const q = value(mk(d, e, x.mods.split('+') as ModId[]), level, job, undefined, undefined, FRESH); again.set(x.mods, { ...x, v: q.v, per: (1000 * q.v) / q.gold }); } };
  const sorted = () => [...again.values()].sort((a, b) => b.per - a.per);
  climb(() => true); recheck(full());
  // a second search for the best clearly different set, twice: the re-check of its leaders may bring a new best
  for (let k = 0; k < 2; k++) { const b = sorted()[0].mods; climb((s) => shared(s.join('+'), b) <= slots - Math.ceil(slots / 2)); recheck(full().filter((x) => different(x.mods, b, slots))); }
  const top = sorted(), other = top.find((x) => different(x.mods, top[0].mods, slots)), bare = value(mk(d, e, []), level, job, undefined, undefined, FRESH);
  return { base, singles: singles.map((s) => ({ m: s.m[0], x: s.x.v / base.v })), rows: full(), n: seen.size, bare: { v: bare.v, per: (1000 * bare.v) / bare.gold }, top, other };
}
/** the leaders of an earlier search on seeds neither the search nor its re-check saw */
export function repeat(q: any, d: DeliveryId, e: any, job: Job, level: number, slots: number) {
  const seeds = Array.from({ length: job === 'boss' || job === 'team' ? 12 : job === 'swarm' ? 6 : 4 }, (_, k) => +(process.env.SEED0 || 21) + k), on = (m: string) => {
    // the paper is wrong about a path now and then, by up to 70%: its best four fight for it, on seeds of their own
    const x = mk(d, e, m ? (m.split('+') as ModId[]) : []), go = (sd: number[], s: string[]) => value(x, level, job, undefined, undefined, sd, s);
    let best = [] as string[], top = -1;
    for (const s of ranked(x, level, job).slice(0, 4)) { const v = go(job === 'boss' ? [91, 92] : [91], s).v; if (v > top) { top = v; best = s; } }
    return go(seeds, best);
  };
  const got = new Map<string, Row>(), full = (rows: Row[]) => { for (const x of rows) if (!got.has(x.mods)) { const n = on(x.mods); got.set(x.mods, { ...x, v: n.v, per: (1000 * n.v) / n.gold, specs: n.specs.join(',') }); } return [...got.values()].sort((a, b) => b.per - a.per); };
  const bare = on(''), old: Row[] = q.rows.length ? q.rows : q.top;
  let top = full(q.top.filter((x: Row) => x.per >= 0.65 * q.top[0].per)), best = '';
  // a new best has other sets that are different from it: fetch their leaders from the whole search too, until the best stays
  for (let k = 0; k < 4 && top[0].mods !== best; k++) { best = top[0].mods; top = full(old.filter((x) => different(x.mods, best, slots)).slice(0, 8)); }
  return { ...q, rows: [], top, other: top.find((x) => different(x.mods, top[0].mods, slots)) ?? q.other, bare: { v: bare.v, per: (1000 * bare.v) / bare.gold } };
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const [, , ds, js, e = 'fire', lv = '6', sl = '3', out] = process.argv, all: any = {};
  for (const d of ds.split(',') as DeliveryId[]) for (const j of js.split(',') as Job[]) {
    const t0 = Date.now(), q = process.env.RESCORE ? repeat(JSON.parse(readFileSync(`${process.env.RESCORE}/${d}-${e}-${j}.json`, 'utf8'))[`${d}/${j}`], d, e, j, +lv, +sl) : search(d, e, j, +lv, +sl); all[`${d}/${j}`] = q;
    const b = q.top[0];
    console.log(`${d}/${j}`.padEnd(13), `x${(b.v / q.bare.v).toFixed(1)}`.padStart(6), `${b.mods}[${b.specs}]`, `other ${(100 * (q.other?.per ?? 0) / b.per).toFixed(0)}% ${q.other?.mods}[${q.other?.specs}]`, `${q.n} sets ${((Date.now() - t0) / 1000).toFixed(0)}s`);
    console.log('   alone:', q.singles.map((s) => `${s.m} ${s.x.toFixed(2)}`).join(', '));
  }
  if (out) writeFileSync(out, JSON.stringify(all));
}
