// What a tower's path costs the processor: ms a step with four level 9 towers of one weapon and one path, against the same four without a path.
//   node --import tsx tools/perf/pathcost.mts [foes=2500,5000] [weapons|all] [paths|all] [steps=200]     HASH=1 prints only hashes of the outcome: an optimisation leaves them alone
//   ... mix [foes=5000] [steps=1200]      14 different paths at once: the slowest single steps, and the towers' share
//   PROF=file.cpuprofile records the measured steps
// Every battle is played AGAIN=3 times and each step's best time counts. Eight plain towers stand by (some paths live off others), the board is kept full, some foes die all the time, every step is 1/40 s.
import { Session } from 'node:inspector/promises';
import fs from 'node:fs';
import { canBuild, generateMap } from '../../src/sim/map.ts';
import { World } from '../../src/sim/world.ts';
import { ENEMY_TYPES } from '../../src/sim/enemies.ts';
import { DELIVERIES, type DeliveryId } from '../../src/sim/components.ts';
import { SPECS, SIGNATURE_SPECS, specsForTier } from '../../src/sim/specs.ts';
import { RECIPES } from './stage.mts';

const map = generateMap(3), KINDS = [['skeleton', 0.42], ['goblin', 0.68], ['orc', 0.86], ['imp', 0.91], ['wraith', 0.94], ['shaman', 0.96], ['burrower', 0.98], ['ogre', 0.998], ['juggernaut', 1]] as const;
const MODS = ['multishot', 'chain', 'split', 'explosive'];
function stage(foes: number, build: [string, string[]][]) {
  const w = new World(map, 3) as any, spots: [number, number][] = [];
  for (const off of [6, -6, 9, -9]) for (let k = 24; k < 400; k += 9) for (const p of map.paths) {
    const x = p.pts[k * 2] + off, z = p.pts[k * 2 + 1] + off * 0.5;
    if (k * 2 < p.pts.length - 20 && canBuild(map, x, z) && spots.every((s) => Math.hypot(s[0] - x, s[1] - z) > 5)) spots.push([x, z]);
  }
  w.gold = 1e9; w.lives = w.maxLives = 1e9; w.lastStandUsed = true;
  const put = (r: any, level: number, specs: string[]) => { while (spots.length) { const [x, z] = spots.shift()!, t = w.placeTower(r, x, z); if (t) { t.level = level; t.specs = specs; t.maxHp = t.hp = 1e9; return t; } } throw new Error('no room'); };
  const mine: any[] = [], mates = [...RECIPES.slice(0, 8)]; // one of ours, two others, one of ours ...
  for (const [d, specs] of build) { mine.push(put({ delivery: d, element: 'fire', mods: MODS, when: 'none', what: 'nova' }, 9, specs)); for (let k = 0; k < (build.length > 8 ? 0 : 2); k++) if (mates.length) put(mates.shift(), 8, []); }
  w.recompileAll();
  let n = 0;
  const fill = () => { for (let room = 300; w.aliveCount < foes && room--; n++) {
    const u = (n * 0.618034) % 1, kind = KINDS.find((s) => u < s[1])![0], path = n % map.paths.length;
    if (w.spawn(ENEMY_TYPES.findIndex((d) => d.kind === kind), path, 0, 12, map.paths[path].length * (0.03 + 0.75 * ((n * 0.7548777) % 1))) < 0) break;
  } };
  while (w.aliveCount < foes) { const b = w.aliveCount; fill(); if (w.aliveCount === b) break; }
  return { w, mine, step: () => { const a = performance.now(); w.tick(1 / 40); const ms = performance.now() - a; w.drain(); fill(); return ms; } };
}
const hash = (w: any) => { let h = 2166136261 >>> 0; const mix = (v: number) => { h = Math.imul(h ^ (Math.round(v * 1000) | 0), 16777619) >>> 0; };
  mix(w.aliveCount); mix(w.stats.kills); mix(w.stats.damage); mix(w.projectiles.length); mix(w.rnd()); for (let i = 0; i < w.eCount; i++) if (w.eAlive[i]) { mix(w.eX[i]); mix(w.eZ[i]); mix(w.eHp[i]); }
  for (const t of w.towers) { mix(t.kills); mix(t.damageDealt); } return h.toString(16); };
const prof = async (run: () => void) => { if (!process.env.PROF) return run(); const s = new Session(); s.connect(); await s.post('Profiler.enable'); await s.post('Profiler.setSamplingInterval', { interval: 300 }); await s.post('Profiler.start'); run(); fs.writeFileSync(process.env.PROF, JSON.stringify((await s.post('Profiler.stop')).profile)); };
/** the same battle several times over, each step's best time: what the machine did meanwhile is gone, what the step itself costs stays */
const run = async (make: () => ReturnType<typeof stage>, warm: number, steps: number, again = Number(process.env.AGAIN ?? 3)) => {
  const best = new Array<number>(steps).fill(Infinity); let s!: ReturnType<typeof stage>, h = '';
  for (let r = 0; r < again; r++) {
    s = make(); for (let k = 0; k < warm; k++) s.step();
    const go = () => { for (let k = 0; k < steps; k++) best[k] = Math.min(best[k], s.step()); };
    if (r === again - 1) await prof(go); else go();
    const now = hash(s.w); if (h && h !== now) throw new Error('the same battle ended differently'); h = now;
  }
  return { ms: best, h };
};
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
const [, , first = '2500,5000', ds = 'all', ps = 'all', st = '200'] = process.argv;
if (first === 'mix') {
  const foes = Number(process.argv[3] ?? 5000), steps = Number(process.argv[4] ?? 1200), D = (Object.keys(DELIVERIES) as DeliveryId[]);
  for (let round = 0; round < 3; round++) { // each round another path of every weapon: its own of tier 1, 2, 3
    const own = SIGNATURE_SPECS.filter((s) => s.tier === round), some = SPECS.filter((s) => s.tier === round), build: [string, string[]][] = own.map((s) => [s.delivery!, [s.id]]);
    for (let k = 0; build.length < 14; k++) build.push([D.filter((d) => d !== 'prism')[k * 3], [some[k % some.length].id]]);
    const { ms, h } = await run(() => stage(foes, build.slice(0, 14)), 200, steps), by = ms.map((v, k) => [v, k]).sort((a, b) => b[0] - a[0]);
    console.log(`${foes} foes, tier ${round + 1} (${build.slice(0, 14).map((b) => b[1][0]).join(' ')}): mean ${mean(ms).toFixed(2)} ms, slowest ${by.slice(0, 5).map(([v, k]) => `${v.toFixed(1)} (#${k})`).join(', ')} | ${h}`);
  }
} else for (const foes of first.split(',').map(Number)) {
  await run(() => stage(foes, [['bolt', []]]), 0, 200); // warm code
  for (const d of ds === 'all' ? (Object.keys(DELIVERIES) as DeliveryId[]) : (ds.split(',') as DeliveryId[])) {
    const list = [...new Set([0, 1, 2].flatMap((t) => specsForTier(t, d).map((s) => s.id)))].filter((p) => ps === 'all' || ps.split(',').includes(p)), rows: string[] = []; let bare = 0;
    for (const p of ['', ...list]) {
      const { ms, h } = await run(() => stage(foes, Array.from({ length: 4 }, () => [d, p ? [p] : []] as [string, string[]])), 160, Number(st)), v = mean(ms); if (!p) bare = v;
      rows.push(process.env.HASH ? `${p || 'none'} ${h}` : p ? `${p} ${(v - bare) / 4 >= 0 ? '+' : ''}${((v - bare) / 4).toFixed(2)}` : `none ${v.toFixed(2)}`);
    }
    console.log(`${foes} ${d}: ${rows.join('  ')}`);
  }
}
