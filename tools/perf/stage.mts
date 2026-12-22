// The late-game battle both benchmarks measure: 30 towers covering every element against a real wave, foes tough enough that
// the crowd stands. Wave 19 (and later) is topped up to `alive` foes on the board; earlier waves run to their natural peak.
import { generateMap, canBuild } from '../../src/sim/map.ts';
import { World } from '../../src/sim/world.ts';
import { planWave, launchWave } from '../../src/sim/waves.ts';

const RECIPES = [
  { delivery: 'bolt', element: 'lightning', mods: ['chain', 'rapid', 'bounce'], when: 'kill', what: 'chain' },
  { delivery: 'cannon', element: 'fire', mods: ['split', 'split', 'explosive'], when: 'hit', what: 'recast' },
  { delivery: 'nova', element: 'frost', mods: ['shatter', 'explosive'], when: 'shatter', what: 'nova' },
  { delivery: 'beam', element: 'arcane', mods: ['orbit', 'multishot'], when: 'crit', what: 'shards' },
  { delivery: 'arc', element: 'lightning', mods: ['multishot', 'chain'], when: 'hit', what: 'chain' },
  { delivery: 'bolt', element: 'gravity', mods: ['vortex', 'rapid'], when: 'kill', what: 'singularity' },
  { delivery: 'meteor', element: 'fire', mods: ['lingering'], when: 'none', what: 'nova' },
  { delivery: 'summon', element: 'poison', mods: ['homing'], when: 'kill', what: 'recast' },
  { delivery: 'bolt', element: 'gold', mods: ['rapid'], when: 'none', what: 'nova' },
  { delivery: 'cannon', element: 'poison', mods: ['lingering', 'explosive'], when: 'none', what: 'nova' },
] as any[];

export function lateGame(wave: number, o: { alive?: number; hp?: number; seed?: number } = {}) {
  const seed = o.seed ?? 3, map = generateMap(seed), w = new World(map, seed);
  let placed = 0;
  for (const off of [7, -7, 10, -10]) for (const p of map.paths) for (let k = 4; k < p.pts.length / 2 && placed < 30; k += 7) {
    const x = p.pts[k * 2] + off, z = p.pts[k * 2 + 1] + off * 0.5;
    if (canBuild(map, x, z) && w.towers.every((t) => Math.hypot(t.x - x, t.z - z) > 5)) { const t = w.placeTower(RECIPES[placed % RECIPES.length], x, z); if (t) { t.level = 8; placed++; } }
  }
  w.recompileAll();
  w.heroEnabled = true;
  w.diff.hp = o.hp ?? 40; w.lives = 1e9; w.maxLives = 1e9; w.lastStandUsed = true;
  const target = wave >= 19 ? o.alive ?? 10000 : 0;
  launchWave(w, planWave(wave, seed));
  for (let k = 0; k < 6000 && (target ? w.aliveCount < target : w.spawnQueue.length > 0); k++) {
    if (target && !w.spawnQueue.length) launchWave(w, planWave(wave, seed));
    w.tick(1 / 40); w.drain();
  }
  return { map, w, placed };
}
