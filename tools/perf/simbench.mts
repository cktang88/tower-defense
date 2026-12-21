// Headless sim benchmark: ms per World.tick at ~1k / 5k / 10k / 20k alive with ~25 mixed towers.
// Usage: node --import tsx tools/perf/simbench.mts [seed] [--quick]
// Prints per-population timings plus a state hash (identical across runs = deterministic;
// identical before/after an optimisation = gameplay unchanged).
import { generateMap, canBuild } from '../../src/sim/map';
import { World } from '../../src/sim/world';
import { planWave, launchWave } from '../../src/sim/waves';
import type { Recipe } from '../../src/sim/components';

const seed = Number(process.argv[2] ?? 7) || 7;
const quick = process.argv.includes('--quick');

const RECIPES: Recipe[] = [
  { delivery: 'bolt', element: 'lightning', mods: ['chain', 'rapid', 'bounce'], when: 'kill', what: 'chain' },
  { delivery: 'cannon', element: 'fire', mods: ['split', 'split', 'explosive'], when: 'hit', what: 'recast' },
  { delivery: 'nova', element: 'frost', mods: ['shatter', 'explosive'], when: 'shatter', what: 'nova' },
  { delivery: 'beam', element: 'arcane', mods: ['orbit', 'multishot'], when: 'crit', what: 'shards' },
  { delivery: 'arc', element: 'lightning', mods: ['multishot', 'chain'], when: 'hit', what: 'chain' },
  { delivery: 'bolt', element: 'gravity', mods: ['vortex', 'rapid'], when: 'kill', what: 'singularity' },
  { delivery: 'meteor', element: 'fire', mods: ['lingering'], when: 'none', what: 'nova' },
  { delivery: 'summon', element: 'poison', mods: ['homing'], when: 'kill', what: 'recast' },
  { delivery: 'mine', element: 'frost', mods: ['explosive'], when: 'none', what: 'nova' },
  { delivery: 'beam', element: 'fire', mods: ['pierce'], when: 'hit', what: 'nova' },
];

function build() {
  const map = generateMap(seed);
  const w = new World(map, seed);
  w.heroEnabled = true;
  const spots: { x: number; z: number }[] = [];
  for (const p of map.paths) for (let k = 0; k < p.pts.length / 2; k += 9) {
    const x = p.pts[k * 2], z = p.pts[k * 2 + 1];
    for (const off of [6, -6, 8, -8, 10, -10]) {
      const tx = x + off, tz = z + off * 0.5;
      if (canBuild(map, tx, tz) && spots.every((s) => Math.hypot(s.x - tx, s.z - tz) > 5)) { spots.push({ x: tx, z: tz }); break; }
    }
  }
  for (let i = 0; i < Math.min(25, spots.length); i++) w.placeTower(RECIPES[i % RECIPES.length], spots[i].x, spots[i].z);
  // a couple of barricades and militia posts so their per-enemy checks are exercised
  let nb = 0, np = 0;
  for (const p of map.paths) for (let k = 40; k < p.pts.length / 2 - 40 && (nb < 3 || np < 2); k += 25) {
    const x = p.pts[k * 2], z = p.pts[k * 2 + 1];
    if (nb < 3 && w.canBarricade(x, z)) { w.placeBarricade(x, z, 4000); nb++; }
    else if (np < 2 && w.canPost(x, z)) { w.placePost(x, z, 400, 30); np++; }
  }
  // towers deal little damage vs. the inflated hp below, so the horde accumulates
  w.diff.hp = 40; w.diff.speed = 0.6; w.lives = 1e9; w.maxLives = 1e9; w.lastStandUsed = true;
  return w;
}

function hash(w: World) {
  let h = 2166136261 >>> 0;
  const mix = (v: number) => { h = Math.imul(h ^ (Math.round(v * 1000) | 0), 16777619) >>> 0; };
  mix(w.aliveCount); mix(w.stats.kills); mix(w.gold); mix(w.stats.damage); mix(w.lives); mix(w.projectiles.length);
  for (let i = 0; i < w.eCount; i++) if (w.eAlive[i]) { mix(w.eX[i]); mix(w.eZ[i]); mix(w.eHp[i]); }
  for (const t of w.towers) { mix(t.kills); mix(t.damageDealt); mix(t.level); }
  return h.toString(16);
}

const cpu = () => { const u = (process as any).threadCpuUsage?.() ?? process.cpuUsage(); return u.user + u.system; };
const targets = quick ? [1000, 5000] : [1000, 5000, 10000, 20000];
const w = build();
const dt = 1 / 30;
const buckets = new Map<number, number[]>();
const wallB = new Map<number, number[]>();
let ticks = 0, wave = 18, events = 0;
const t0 = performance.now();
const MAX_TICKS = quick ? 2500 : 9000;
while (ticks < MAX_TICKS) {
  if (w.spawnQueue.length < 6000 && w.aliveCount < 19500) { const plan = planWave(wave, seed); launchWave(w, plan); wave++; }
  const c0 = cpu(), a = performance.now();
  w.tick(dt);
  const wall = performance.now() - a;
  const ms = (cpu() - c0) / 1000; // thread CPU time (coarse ticks, so use the mean): robust to other load
  events += w.drain().events.length;
  ticks++;
  const alive = w.aliveCount;
  for (const tg of targets) if (Math.abs(alive - tg) <= tg * 0.08) { let b = buckets.get(tg); if (!b) buckets.set(tg, (b = [])); if (b.length < 300) { b.push(ms); let wb = wallB.get(tg); if (!wb) wallB.set(tg, (wb = [])); wb.push(wall); } }
  if (targets.every((tg) => (buckets.get(tg)?.length ?? 0) >= 300)) break;
}
const total = performance.now() - t0;
console.log(`seed=${seed} ticks=${ticks} wall=${(total / 1000).toFixed(1)}s alive=${w.aliveCount} events/tick=${(events / ticks).toFixed(0)} proj=${w.projectiles.length} towers=${w.towers.length} barricades=${w.barricades.length}`);
for (const tg of targets) {
  const b = buckets.get(tg) ?? [];
  if (!b.length) { console.log(`  ~${tg}: no samples`); continue; }
  const mean = b.reduce((s, v) => s + v, 0) / b.length;
  const wb = (wallB.get(tg) ?? []).slice().sort((x, y) => x - y);
  console.log(`  ~${String(tg).padStart(5)} alive: cpu mean ${mean.toFixed(2)} ms   wall p50 ${wb[wb.length >> 1].toFixed(2)} ms  (n=${b.length})`);
}
console.log('hash', hash(w), 'ticks', ticks);
