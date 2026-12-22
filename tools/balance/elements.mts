// Which element is the right pick where? Every element against every lane theme at three places on one road, same
// budget each time: three towers of the element and two plain siege orbs beside them (gold with its verb switched
// off: no resistances, no status, just force). Prints the share of the road's lives-worth each pick stopped, and
// how often each element is the best and among the worst two. Each lane's health is tuned until an average pick stops
// about half of it, so every cell asks a real question.
//   node --import tsx tools/balance/elements.mts [seed=3] [wave=12]      LANE=tide,iron limits the lanes; COMPARE=1 adds what each lane loses without the pick's verb
// Runs at the game's own step (src/game/clock.ts, 1/40 s). Tables published before 22 December used 1/20 s, which
// widened piercing shots and starved guns firing faster than 20 a second: do not compare them with new ones.
import { STEP } from '../../src/game/clock';
import { generateMap, pathPoint, canBuild } from '../../src/sim/map';
import { World } from '../../src/sim/world';
import { LANE_THEMES, planWave } from '../../src/sim/waves';
import { ENEMY_INDEX, ENEMY_TYPES, type EnemyKind } from '../../src/sim/enemies';
import { ALL_ELEMENTS, ELEMENT_INDEX, type ElementId, type Recipe } from '../../src/sim/components';
import { mulberry32 } from '../../src/sim/rng';

const seed = Number(process.argv[2] ?? 3), wave = Number(process.argv[3] ?? 12);
const map = generateMap(seed), path = map.paths[0], P = { x: 0, z: 0, tx: 0, tz: 0 };
const at = (s: number) => { pathPoint(path, s, P); return { x: P.x, z: P.z }; };
const near = (cx: number, cz: number) => { // the five buildable spots closest to this point, 5 m apart
  const all: { x: number; z: number; d: number }[] = [];
  for (let x = cx - 24; x <= cx + 24; x += 2) for (let z = cz - 24; z <= cz + 24; z += 2) if (canBuild(map, x, z)) all.push({ x, z, d: Math.hypot(x - cx, z - cz) });
  const out: { x: number; z: number }[] = [];
  for (const a of all.sort((p, q) => p.d - q.d)) if (out.length < 5 && out.every((o) => Math.hypot(o.x - a.x, o.z - a.z) >= 5)) out.push(a);
  return out;
};
let bridge = path.length / 2, bd = 1e9;
for (let s = 0; s < path.length; s += 2) for (const b of map.bridges) { pathPoint(path, s, P); const d = Math.hypot(P.x - b.x, P.z - b.z); if (d < bd) { bd = d; bridge = s; } }
/** the themed lanes, plus the column that ends an act */
const LANES: Record<string, { name: string; cls?: string; kinds: Partial<Record<EnemyKind, number>> }> = { ...Object.fromEntries(Object.entries(LANE_THEMES).filter(([k]) => k !== 'wall')), siege: { name: 'Siege', kinds: { juggernaut: 1, ogre: 2 } } };
const places: [string, number][] = [['rift', path.length * 0.15], ['chasm', Math.max(0, bridge - 13)], ['gate', path.length * 0.82]];
const R = (delivery: Recipe['delivery'], element: ElementId, mods: Recipe['mods']): Recipe => ({ delivery, element, mods, when: 'none', what: 'nova' });

function stopped(el: ElementId, theme: string, spots: { x: number; z: number }[], hp: number, verb = true): number {
  const w = new World(map, seed), rnd = mulberry32(99);
  w.heroEnabled = false; w.waveNo = wave; w.lives = w.maxLives = 1e9;
  w.verbsOff = (verb ? 0 : 1 << ELEMENT_INDEX[el]) | (el === 'gold' ? 0 : 1 << ELEMENT_INDEX.gold);
  [R('bolt', el, ['pierce']), R('arc', el, ['chain']), R('nova', el, []), R('cannon', 'gold', ['giant']), R('cannon', 'gold', ['giant'])]
    .forEach((r, k) => { const t = w.placeTower(r, spots[k].x, spots[k].z); t.level = 6; w.recompile(t); });
  const kinds = Object.entries(LANES[theme].kinds) as [EnemyKind, number][], hpMul = planWave(wave, seed).hpMul * hp;
  // the same total health marches whatever the theme, so a lane of brutes is as big a job as a lane of goblins
  let budget = 26000, clock = 0, worth = 0;
  const sum = kinds.reduce((a, k) => a + k[1], 0);
  while (budget > 0) {
    let q = rnd() * sum, kind = kinds[0][0];
    for (const [k, v] of kinds) if ((q -= v) <= 0) { kind = k; break; }
    const d = ENEMY_TYPES[ENEMY_INDEX[kind]];
    budget -= d.hp; worth += d.lives;
    w.spawnQueue.push({ type: ENEMY_INDEX[kind], affix: 0, path: 0, at: clock, hpMul }); clock += (28 * d.hp) / 26000;
  }
  w.spawnQueue.reverse();
  let t = 0;
  while (w.waveActive() && t < 400) { w.tick(STEP); w.drain(); t += STEP; }
  return 1 - (1e9 - w.lives) / worth;
}

const best: Record<string, number> = {}, worst: Record<string, number> = {};
const gain = ALL_ELEMENTS.map(() => 0);
let cells = 0, rows = 0;
console.log(`seed ${seed} wave ${wave}: share of the lane stopped, %`);
console.log(['lane @ place'.padEnd(26), ...ALL_ELEMENTS.map((e) => e.slice(0, 6).padStart(7))].join(''));
for (const theme of Object.keys(LANES).filter((l) => !process.env.LANE || process.env.LANE.split(',').includes(l))) for (const [name, s] of places) {
  // fliers cross in a straight line from the rift to the gate: meet them on it
  const p0 = at(0), p1 = at(path.length), c = at(s);
  if (LANES[theme].cls === 'flyers') { const f = name === 'rift' ? 0.2 : name === 'gate' ? 0.8 : (p0.z - map.chasmZ(0) - 10) / (p0.z - p1.z); c.x = p0.x + (p1.x - p0.x) * f; c.z = p0.z + (p1.z - p0.z) * f; }
  const spots = near(c.x, c.z);
  let lo = 0.02, hi = 60, v: number[] = [], hp = 1;
  for (let n = 0; n < 9; n++) {
    const mid = hp = Math.sqrt(lo * hi); v = ALL_ELEMENTS.map((e) => stopped(e, theme, spots, mid));
    const mean = v.reduce((a, b) => a + b, 0) / v.length;
    if (Math.abs(mean - 0.5) < 0.08) break;
    if (mean > 0.5) lo = mid; else hi = mid;
  }
  const rank = [...v].sort((a, b) => b - a);
  // a cell every element clears, or none dents, asks no question
  const open = rank[0] - rank[6] > 0.1;
  if (open) { cells++; ALL_ELEMENTS.forEach((e, k) => { if (v[k] >= rank[0] - 0.01) best[e] = (best[e] ?? 0) + 1 / v.filter((x) => x >= rank[0] - 0.01).length; if (v[k] <= rank[5]) worst[e] = (worst[e] ?? 0) + 1; }); }
  console.log([`${LANES[theme].name} @ ${name}`.padEnd(26), ...v.map((x) => `${Math.round(x * 100)}`.padStart(7)), open ? '' : '   (no choice)'].join(''));
  if (process.env.COMPARE) {
    rows++;
    const d = ALL_ELEMENTS.map((e, k) => v[k] - stopped(e, theme, spots, hp, false));
    d.forEach((x, k) => { gain[k] += x; });
    console.log(['  gained by the verb'.padEnd(26), ...d.map((x) => `${x >= 0 ? '+' : ''}${Math.round(x * 100)}`.padStart(7))].join(''));
  }
}
const row = (l: string, r: Record<string, number>) => console.log([l.padEnd(26), ...ALL_ELEMENTS.map((e) => `${Math.round((100 * (r[e] ?? 0)) / Math.max(1, cells))}`.padStart(7))].join(''));
row(`best pick, % of ${cells}`, best); row('bottom two, %', worst);
if (process.env.COMPARE) console.log(['verb gain, mean points'.padEnd(26), ...gain.map((x) => `${((100 * x) / Math.max(1, rows)).toFixed(0)}`.padStart(7))].join(''));
