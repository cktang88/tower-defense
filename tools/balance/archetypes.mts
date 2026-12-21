// Attack the archetypes: the example builds of docs/design/archetypes.md against identical waves on one road.
// Four towers of a build stand on the same four spots at the same level. The score is the share of the horde's
// hp removed (overkill not counted), and `value` is that share per 100 gold against the median build.
//   node --import tsx tools/balance/archetypes.mts            the example builds
//   node --import tsx tools/balance/archetypes.mts mods bolt fire   every modifier on one tower: what it adds over none
// LV=5 (tower level), SEEDS=3,4, ONLY=Witch,Sniper
import { World } from '../../src/sim/world';
import { generateMap, canBuild, pathPoint } from '../../src/sim/map';
import { planWave, launchWave, type WavePlan } from '../../src/sim/waves';
import { compileRecipe, recipeCost } from '../../src/sim/recipe';
import { ALL_MODS, type Recipe } from '../../src/sim/components';

const LV = Number(process.env.LV || 5), SEEDS = (process.env.SEEDS || '3,4').split(',').map(Number);
const R = (delivery: string, element: string, mods = '', o: Partial<Recipe> = {}): Recipe => ({ delivery, element, mods: mods.split(',').filter(Boolean), when: 'none', what: 'nova', ...o }) as Recipe;
const custom = (groups: WavePlan['groups'], hpMul: number): WavePlan => ({ number: 10, act: 1, boss: false, groups, total: 0, hpMul, goldMul: 0.05, label: '', elites: 0 });
const SCEN: Record<string, (seed: number) => WavePlan> = {
  swarm: (s) => { const p = planWave(9, s); return { ...p, groups: p.groups.filter((g) => ['goblin', 'skeleton', 'imp'].includes(g.kind) && !g.affix), hpMul: 5 }; },
  armour: () => custom([{ kind: 'orc', count: 50, affix: 0, path: 0, start: 0, interval: 0.45 }, { kind: 'ogre', count: 7, affix: 0, path: 0, start: 1, interval: 3.2 }], 6),
  elites: () => custom([{ kind: 'orc', count: 8, affix: 1, path: 0, start: 0, interval: 2.5 }, { kind: 'ogre', count: 3, affix: 1, path: 0, start: 3, interval: 7 }, { kind: 'goblin', count: 60, affix: 0, path: 0, start: 0, interval: 0.35 }], 6),
  boss: () => custom([{ kind: 'boss', count: 1, affix: 0, path: 0, start: 0, interval: 1 }, { kind: 'orc', count: 12, affix: 0, path: 0, start: 0, interval: 1.5 }], 3),
};
export const BUILDS: Record<string, Recipe> = {
  'Plain Gatling': R('bolt', 'fire'),
  'Plain Siege Orb': R('cannon', 'fire'),
  'Hasten x2 (old MG)': R('bolt', 'fire', 'rapid,rapid'),
  'Overcharge x2 (old sniper)': R('bolt', 'fire', 'overcharge,overcharge'),
  Sniper: R('bolt', 'arcane', 'longshot,overcharge', { target: 'elite' }),
  'Gauss rifle': R('bolt', 'lightning', 'longshot,rail,overcharge'),
  'Machine gun': R('bolt', 'fire', 'spinup,rapid', { target: 'cluster' }),
  Bloodletter: R('bolt', 'fire', 'serrated,overcharge', { target: 'strong' }),
  'Bleed bomb': R('bolt', 'fire', 'serrated,catalyst'),
  Doom: R('bolt', 'poison', 'hex,catalyst,rapid', { target: 'afflicted' }),
  Witch: R('arc', 'arcane', 'hex,multishot', { target: 'strong' }),
  Executioner: R('arc', 'arcane', 'longshot,multishot', { target: 'weak' }),
  Artillery: R('cannon', 'fire', 'explosive,split'),
  'Siege howitzer': R('cannon', 'fire', 'longshot,explosive'),
  'Plague field': R('nova', 'poison', 'lingering,serrated'),
  'Seeker swarm': R('bolt', 'arcane', 'homing,multishot', { target: 'fast' }),
  Hounds: R('summon', 'fire', 'duplicate,serrated'),
  'Mine layer': R('mine', 'fire', 'explosive,split'),
  Lighthouse: R('beam', 'fire', 'orbit,multishot'),
  'Focus lens': R('beam', 'arcane', 'accelerate,pierce'),
  'Sky hammer': R('meteor', 'fire', 'explosive,catalyst'),
};

function run(r: Recipe, scen: string, seed: number) {
  const w = new World(generateMap(seed), seed);
  w.heroEnabled = false; w.gold = 0; w.lives = w.maxLives = 1e9;
  const P = { x: 0, z: 0, tx: 0, tz: 0 };
  let n = 0;
  for (let s = 45; s < 300 && n < 4; s += 4) {
    pathPoint(w.map.paths[0], s, P);
    for (let off = 6; off < 12; off += 0.5) {
      const sg = n & 1 ? 1 : -1, x = P.x - P.tz * off * sg, z = P.z + P.tx * off * sg;
      if (!canBuild(w.map, x, z) || w.towers.some((t) => Math.hypot(t.x - x, t.z - z) < 7)) continue;
      const t = w.placeTower(r, x, z); t.level = LV; t.hp = t.maxHp = 1e12; n++; s += 6; break;
    }
  }
  w.recompileAll();
  let useful = 0, total = 0;
  const hurt = w.hurt.bind(w);
  w.hurt = (i, ...a) => { const hp = Math.max(0, w.eHp[i]); const d = hurt(i, ...a); useful += Math.min(d, hp); return d; };
  const spawn = w.spawn.bind(w);
  w.spawn = ((...a: Parameters<typeof spawn>) => { const i = spawn(...a); if (i >= 0) total += w.eHp[i]; return i; }) as typeof w.spawn;
  const plan = SCEN[scen](seed);
  launchWave(w, { ...plan, groups: plan.groups.map((g) => ({ ...g, path: 0 })) });
  for (let t = 0; t < 110 && (w.spawnQueue.length || w.aliveCount > 0); t += 1 / 30) { w.tick(1 / 30); w.drain(); for (const q of w.towers) { q.hp = 1e12; q.disabled = 0; } }
  return useful / Math.max(1, total);
}
const score = (r: Recipe) => Object.keys(SCEN).map((sc) => SEEDS.reduce((a, s) => a + run(r, sc, s), 0) / SEEDS.length);
const pct = (x: number) => `${(x * 100).toFixed(0)}%`.padStart(6);
const names = Object.keys(SCEN);
if (process.argv[2] === 'mods') {
  const d = process.argv[3] || 'bolt', e = process.argv[4] || 'fire';
  const base = score(R(d, e));
  console.log(`${d}+${e}, one modifier at a time (hp share)`.padEnd(44), names.map((n) => n.padStart(6)).join(' '), '  cost');
  console.log('(none)'.padEnd(44), base.map(pct).join(' '), String(recipeCost(R(d, e))).padStart(6));
  for (const m of (process.env.MODS ? process.env.MODS.split(",") : ALL_MODS) as typeof ALL_MODS) { const r = R(d, e, m), s = score(r); console.log(m.padEnd(44), s.map(pct).join(' '), String(recipeCost(r)).padStart(6), s.every((x, k) => x < base[k] * 1.05) ? '  <- adds nothing' : ''); }
} else {
  const only = process.env.ONLY?.split(',');
  const rows = Object.entries(BUILDS).filter(([n]) => !only || only.includes(n)).map(([n, r]) => { const s = score(r), c = recipeCost(r); return { n, s, c, v: (s.reduce((a, b) => a + b, 0) / s.length) / c * 100, dps: compileRecipe(r, LV).dpsSingle }; });
  const med = rows.map((r) => r.v).sort((a, b) => a - b)[rows.length >> 1];
  console.log('build'.padEnd(28), names.map((n) => n.padStart(6)).join(' '), '  cost  value  paper');
  for (const r of rows) console.log(r.n.padEnd(28), r.s.map(pct).join(' '), String(r.c).padStart(6), (r.v / med).toFixed(2).padStart(6), r.dps.toFixed(0).padStart(6));
}
process.exit(0);
