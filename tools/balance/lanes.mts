// Which kit wins which lane? One road, one theme, equal gold (GOLD, default 600), level LV towers (default 1), wave-10 health, no hero or relics.
// Prints the share of the lane that leaked, best kit first; then how often each modifier is in a lane's best kit.
//   node --import tsx tools/balance/lanes.mts [seed,seed] [crowd multiplier] [themes] [kits]
//   HP=2 scales health, AT=0.45,0.75 where along the road the towers stand (never judge from one spot: a bridge
//   lets a blast throw the lane into the chasm)
// Pass: no modifier in the best kit on more than 40% of the lanes, and every archetype best somewhere.
// Runs at the game's own step (src/game/clock.ts, 1/40 s). Tables published before 22 December used 1/20 s, which
// widened piercing shots and starved guns firing faster than 20 a second: do not compare them with new ones.
import { STEP } from '../../src/game/clock';
import { Game } from '../../src/game/game';
import { recipeCost } from '../../src/sim/recipe';
import { pathPoint } from '../../src/sim/map';
import type { Recipe } from '../../src/sim/components';
import type { EnemyKind } from '../../src/sim/enemies';
const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem() {}, removeItem() {} };

const R = (delivery: string, element: string, mods: string, target?: string) => ({ delivery, element, mods: mods.split(',').filter(Boolean), when: 'none', what: 'nova', ...(target ? { target } : {}) }) as Recipe;
type G = { kind: EnemyKind; n: number; affix?: number; equip?: number };
/** theme: groups arriving over 40 s, health multiplier */
export const LANES: Record<string, { g: G[]; hp: number }> = {
  tide:  { g: [{ kind: 'goblin', n: 3200 }], hp: 6 },
  bone:  { g: [{ kind: 'skeleton', n: 600 }], hp: 5 },
  wings: { g: [{ kind: 'imp', n: 160 }], hp: 6 },
  iron:  { g: [{ kind: 'orc', n: 350 }, { kind: 'ogre', n: 30 }], hp: 2.5 },
  delve: { g: [{ kind: 'burrower', n: 250 }], hp: 3 },
  // a phalanx: one legionary in four carries a tower shield (TRAIT_BULWARK): blasts are soaked and throw nobody
  wall:  { g: [{ kind: 'skeleton', n: 450 }, { kind: 'skeleton', n: 150, equip: 8 }], hp: 5 },
  boss:  { g: [{ kind: 'juggernaut', n: 3 }, { kind: 'orc', n: 18 }], hp: 0.5 },
};
const LIVES: Partial<Record<EnemyKind, number>> = { orc: 2, ogre: 8, burrower: 3, juggernaut: 15 };
export const KITS: Record<string, Recipe> = {
  'gun+blast': R('bolt', 'fire', 'rapid,pierce,explosive'),
  lancer: R('bolt', 'fire', 'pierce,pierce,overcharge'),
  ricochet: R('bolt', 'fire', 'bounce,bounce,overcharge'),
  seeker: R('bolt', 'fire', 'homing,multishot,bounce', 'fast'),
  sniper: R('bolt', 'fire', 'longshot,overcharge,pierce', 'strong'),
  marksman: R('bolt', 'fire', 'longshot,overcharge', 'elite'),
  redrain: R('bolt', 'fire', 'serrated,bounce,rapid'),
  'sniper+blast': R('bolt', 'fire', 'longshot,overcharge,explosive', 'strong'),
  rail: R('bolt', 'fire', 'rail,overcharge,rapid'),
  'rail+blast': R('bolt', 'fire', 'rail,overcharge,explosive'),
  mg: R('bolt', 'fire', 'spinup,pierce,rapid', 'cluster'),
  'mg+blast': R('bolt', 'fire', 'spinup,pierce,explosive'),
  bleed: R('bolt', 'fire', 'serrated,hex,catalyst'),
  'bleed+blast': R('bolt', 'fire', 'serrated,hex,explosive'),
  doom: R('bolt', 'poison', 'hex,catalyst,rapid'),
  artillery: R('cannon', 'fire', 'split,split,explosive'),
  tesla: R('arc', 'fire', 'multishot,chain'),
  'tesla storm': R('arc', 'lightning', 'multishot,chain'),
  'tesla frost': R('arc', 'frost', 'multishot,chain'),
  'tesla arcane': R('arc', 'arcane', 'multishot,chain'),
  'tesla venom': R('arc', 'poison', 'multishot,chain'),
  beam: R('beam', 'fire', 'pierce,accelerate,serrated'),
  pulse: R('nova', 'fire', 'giant,lingering'),
  mines: R('mine', 'fire', 'split,explosive'),
  hounds: R('summon', 'fire', 'duplicate,multishot'),
  meteor: R('meteor', 'fire', 'split,explosive'),
};

const GOLD = Number(process.env.GOLD || 600), LEVEL = Number(process.env.LV || 1);
/** foes killed by a fall, against all kills: a bridge beside the towers flatters anything that throws */
const fell = new Map<Recipe, number>(), kills = new Map<Recipe, number>();
function leak(seed: number, lane: string, r: Recipe, crowd: number, at: number) {
  const L = LANES[lane], g = new Game();
  g.newRun(seed, { startWave: 10, loadout: { master: 'engineer', pacts: [], keepsakes: [] } });
  g.toast = () => {};
  const w = g.world, path = g.map.paths[0], P = { x: 0, z: 0, tx: 0, tz: 0 };
  pathPoint(path, path.length * at, P);
  for (let n = Math.max(1, Math.round(GOLD / recipeCost(r))); n > 0; n--) {
    let best: { x: number; z: number } | null = null, bd = 26;
    for (let x = P.x - 26; x <= P.x + 26; x += 1.5) for (let z = P.z - 26; z <= P.z + 26; z += 1.5) {
      const d = Math.hypot(x - P.x, z - P.z);
      if (d >= bd || !g.canPlace(x, z)) continue;
      let dr = 1e9;
      for (let k = 0; k < path.pts.length; k += 4) dr = Math.min(dr, Math.hypot(path.pts[k] - x, path.pts[k + 1] - z));
      if (dr >= 4 && dr <= 9) { best = { x, z }; bd = d; }
    }
    if (!best) break;
    const t = w.placeTower(r, best.x, best.z);
    t.level = LEVEL; t.hp = t.maxHp = 1e12;
  }
  w.recompileAll();
  const plan = g.planFor.bind(g);
  g.planFor = (...a) => { const p = plan(...a); p.groups = L.g.map((q) => { const n = Math.max(1, Math.round(q.n * (q.kind === 'juggernaut' ? 1 : crowd))); return { kind: q.kind, count: n, affix: q.affix ?? 0, equip: q.equip, path: 0, start: 0, interval: 40 / n }; }); p.hpMul *= L.hp * HP; return p; };
  const total = L.g.reduce((s, q) => s + Math.max(1, Math.round(q.n * (q.kind === 'juggernaut' ? 1 : crowd))) * (LIVES[q.kind] ?? 1), 0);
  w.maxLives = w.lives = 1e9; w.heroEnabled = false;
  g.startWave();
  for (let t = 0; g.run.phase === 'wave' && t < 400; t += STEP) g.update(STEP);
  fell.set(r, (fell.get(r) ?? 0) + w.stats.fellToDeath); kills.set(r, (kills.get(r) ?? 0) + w.stats.kills);
  return (100 * (1e9 - w.lives)) / total;
}

const HP = Number(process.env.HP || 1), AT = (process.env.AT || '0.45,0.75').split(',').map(Number);
const seeds = (process.argv[2] || '2,3,5').split(',').map(Number), crowd = Number(process.argv[3] || 1);
const lanes = process.argv[4] && process.argv[4] !== 'all' ? process.argv[4].split(',') : Object.keys(LANES), kits = process.argv[5] ? process.argv[5].split(',') : Object.keys(KITS);
const wins: Record<string, number> = {}, best: Record<string, string[]> = {};
for (const lane of lanes) for (const at of AT) {
  fell.clear(); kills.clear();
  const res = kits.map((k) => [k, seeds.reduce((s, q) => s + leak(q, lane, KITS[k], crowd, at), 0) / seeds.length] as const).sort((a, b) => a[1] - b[1]);
  const drop = (k: string) => { const f = (100 * (fell.get(KITS[k]) ?? 0)) / Math.max(1, kills.get(KITS[k]) ?? 0); return f >= 5 ? ` (${f.toFixed(0)}% fell)` : ''; };
  console.log(`${lane}@${at * 100} leaked %: ${res.map(([k, v]) => `${k} ${v.toFixed(0)}${drop(k)}`).join(' | ')}`);
  // kits within 2 points of the best are ties: each shares the lane
  const top = res.filter((r) => r[1] <= res[0][1] + 2);
  for (const [k] of top) { (best[k] ??= []).push(`${lane}@${at * 100}`); for (const m of new Set(KITS[k].mods)) wins[m] = (wins[m] ?? 0) + 1 / top.length; }
}
console.log('best kits:', JSON.stringify(best));
console.log('modifiers in best kits:', Object.entries(wins).sort((a, b) => b[1] - a[1]).map(([m, n]) => `${m} ${Math.round((100 * n) / (lanes.length * AT.length))}%`).join(', '));
process.exit(0);
