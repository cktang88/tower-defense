// Corpse Strata gate (docs/design/new-dimension.md): does where you kill matter because of the piles, and does the
// right answer (keep the pile or burn it) change with who marches next?
//   node --import tsx tools/balance/strata.mts [seeds=5] [waves=10,20]
// One road, one theme at a time, a fixed set of towers round one kill zone. Leaks are a cliff, so setups are compared
// by strength: how much horde hp they take before more than 10% leaks.
import { generateMap, canBuild, pathPoint } from '../../src/sim/map';
import { World } from '../../src/sim/world';
import { planWave, LANE_THEMES, type LaneThemeId } from '../../src/sim/waves';
import { ENEMY_TYPES, ENEMY_INDEX, type EnemyKind } from '../../src/sim/enemies';
import type { Recipe } from '../../src/sim/components';

const SEED0 = Number(process.env.SEED0 ?? 1), seeds = Number(process.argv[2] ?? 5), waves = (process.argv[3] ?? '10,20').split(',').map(Number);
type Theme = 'living' | 'undead' | 'heavy';
const LANE: Record<Theme, LaneThemeId> = { living: 'tide', undead: 'bone', heavy: 'iron' };
const R = (o: Partial<Recipe>): Recipe => ({ delivery: 'bolt', element: 'fire', mods: [], when: 'none', what: 'nova', ...o });
// no knock-back in the kit: falls deal a share of max hp, which would make hp a useless yardstick
const KIT: Recipe[] = [R({ element: 'lightning', mods: ['chain'] }), R({ delivery: 'nova', element: 'arcane' }), R({ delivery: 'arc', element: 'lightning', mods: ['multishot'] }), R({ mods: ['pierce'], element: 'arcane' }), R({ mods: ['split'], element: process.env.FIRE ? 'fire' : 'lightning' }), R({ delivery: 'nova', element: process.env.FIRE ? 'fire' : 'lightning' })];

function world(seed: number, at: number, wave: number, on: boolean) {
  const map = generateMap(seed), w = new World(map, seed);
  w.strata.on = on; w.lives = w.maxLives = 1e9; w.heroEnabled = false; if (process.env.VERBS === '0') w.verbsOff = 127;
  const path = map.paths.length > 1 ? 1 : 0, p = map.paths[path], c = { x: 0, z: 0, tx: 0, tz: 0 };
  pathPoint(p, p.length * at, c);
  const spots: { x: number; z: number; d: number }[] = [];
  for (let x = -26; x <= 26; x += 2) for (let z = -26; z <= 26; z += 2) {
    const X = c.x + x, Z = c.z + z;
    if (canBuild(map, X, Z)) spots.push({ x: X, z: Z, d: Math.hypot(x, z) });
  }
  spots.sort((a, b) => a.d - b.d || a.x - b.x || a.z - b.z);
  const got: { x: number; z: number }[] = [];
  for (const q of spots) { if (got.length >= 6) break; if (got.every((g) => Math.hypot(g.x - q.x, g.z - q.z) >= 3.8)) got.push(q); }
  got.forEach((q, i) => { const t = w.placeTower(KIT[i % KIT.length], q.x, q.z); t.level = Math.min(10, 1 + Math.floor(wave / 2.5)); t.hp = 1e9; w.recompile(t); });
  return { w, path, towers: got.length };
}
/** one themed wave down one road: the plan's bodies and hp per road, dressed in the theme */
function orders(w: World, seed: number, wave: number, theme: Theme, path: number, hp: number) {
  const plan = planWave(wave, seed);
  // bodies as in a themed road of that wave (arrivals ~2/s at wave 10, ~18/s at wave 20); hp is tuned separately
  const kinds = theme === 'living' ? ([['goblin', 0.6], ['orc', 0.4]] as [EnemyKind, number][]) : Object.entries(LANE_THEMES[LANE[theme]].kinds) as [EnemyKind, number][];
  const parts = kinds.reduce((a, [, n]) => a + n, 0), bodies = Math.min(1300, Math.round((plan.total / 3) * ({ living: 1.3, undead: 1, heavy: 0.6 })[theme]));
  const out: { type: number; path: number; affix: number; at: number; hpMul: number }[] = [];
  const span = Math.max(30, ...plan.groups.map((g) => g.start + g.count * g.interval));
  for (const [k, n] of kinds) { const c = Math.max(1, Math.round((bodies * n) / parts)); for (let i = 0; i < c; i++) out.push({ type: ENEMY_INDEX[k], path, affix: 0, at: 1 + (i / c) * span, hpMul: plan.hpMul * hp }); }
  return out;
}
function run(w: World, seed: number, wave: number, theme: Theme, path: number, hp: number): { leak: number; reach: number; s: number; n: number } {
  w.beginWave(seed, wave); w.waveNo = wave;
  const o = orders(w, seed, wave, theme, path, hp);
  w.strata.beginWave(wave, o);
  const t0 = w.spawnClock, before = w.stats.leaked, L = w.map.paths[path].length;
  w.spawnQueue = o.map((q) => ({ ...q, at: q.at + t0 })).sort((a, b) => b.at - a.at);
  // leaks weighted by lives, so an ogre counts for what it costs
  const total = o.reduce((a, q) => a + ENEMY_TYPES[q.type].lives, 0), l0 = w.lives;
  let reach = 0, t = 0;
  while (w.waveActive() && t < 200) {
    w.tick(1 / 20); w.drain(); t += 1 / 20;
    if (((t * 20) | 0) % 10 === 0) for (let i = 0; i < w.eCount; i++) if (w.eAlive[i]) reach = Math.max(reach, w.eS[i] / L);
  }
  void before;
  return { leak: (l0 - w.lives) / total, reach, s: t, n: o.length };
}
if (process.env.SHOW) { // pile profile after one living wave: height every 4 m of road
  for (const wave of waves) for (let seed = 1; seed <= seeds; seed++) for (const z of [0.38, 0.72]) {
    const q = world(seed, z, wave, true), r = run(q.w, seed, wave, 'living', q.path, Number(process.env.SHOW));
    const st = q.w.strata, L = q.w.map.paths[q.path].length, hs: string[] = [];
    for (let s = 0; s < L; s += 4) hs.push(st.heightAt(q.path, s).toFixed(1));
    console.log(`w${wave} seed ${seed} zone ${(z * L).toFixed(0)}/${L.toFixed(0)}m n=${r.n} in ${r.s.toFixed(0)}s leak ${(r.leak * 100).toFixed(0)}% scale ${st.scale.toFixed(2)} fell ${q.w.stats.fellToDeath} kills ${q.w.stats.kills} bursts ${st.bursts} biggest ${st.biggest}\n  ${hs.join(' ')}`);
  }
  process.exit(0);
}
/** the two kill zones, as shares of the road (ZONES=0.38,0.88 puts the second at the gate, where no dam forms) */
const ZONES = (process.env.ZONES ?? '0.38,0.72').split(',').map(Number);
/** Corpse maps before waves 1..n of a road that the living march down again and again and nobody tidies (index 0: bare ground). */
function history(seed: number, z: number, wave: number, n: number, hp: number): number[][] {
  const q = world(seed, z, wave, true), out: number[][] = [[]];
  for (let k = 1; k < n; k++) { run(q.w, seed + k * 100, wave, 'living', q.path, hp); out.push(q.w.surface.saveCorpses()); }
  return out;
}
/** where the mass lies: share of the road, and tallest pile */
function where(seed: number, z: number, wave: number, corpses: number[]) {
  const q = world(seed, z, wave, true); q.w.surface.loadCorpses(corpses); q.w.strata.beginWave(wave, []);
  const L = q.w.map.paths[q.path].length; let best = 0, at = 0;
  for (let s = 0; s < L; s += 2) { const h = q.w.strata.heightAt(q.path, s); if (h > best) { best = h; at = s; } }
  return `${best.toFixed(1)}m@${Math.round(L - at)}`;
}
/** The strength of a setup: the horde hp (multiplier) at which it starts to leak more than 10%. */
function strength(f: (hp: number) => number, guess = 1): number {
  let lo = guess / 2, hi = guess * 2;
  while (f(hi) < 0.1 && hi < 500) { lo = hi; hi *= 4; }
  while (f(lo) > 0.1 && lo > 0.002) { hi = lo; lo /= 4; }
  for (let k = 0; k < 5; k++) { const m = Math.sqrt(lo * hi); if (f(m) > 0.1) hi = m; else lo = m; }
  return Math.sqrt(lo * hi);
}
/** Mean leaked share over a sweep of horde hp round the bare setup's strength, and over two spawn seeds: far steadier than the
 *  single hp where the cliff starts. */
function meanLeak(seed: number, z: number, wave: number, theme: Theme, corpses: number[], bare: number): number {
  let a = 0, n = 0;
  for (const m of [0.7, 1, 1.4, 2, 3]) for (const j of [0, 1]) {
    const q = world(seed, z, wave, true); q.w.surface.loadCorpses(corpses);
    a += run(q.w, seed + j * 50, wave, theme, q.path, bare * m).leak; n++;
  }
  return a / n;
}
if (process.env.RUNS) { // pile left alone for 1..n-1 living waves, then each theme marches: leaks against bare ground
  const n = Number(process.env.RUNS), themes = (process.env.THEMES ?? 'living').split(',') as Theme[];
  for (const wave of waves) for (let seed = SEED0; seed < SEED0 + seeds; seed++) for (const z of ZONES) {
    const B = (th: Theme) => strength((hp) => { const q = world(seed, z, wave, true); return run(q.w, seed, wave, th, q.path, hp).leak; }, 10);
    const h = history(seed, z, wave, n, B('living') * 0.6);
    for (const th of themes) {
      const s0 = B(th), bare = meanLeak(seed, z, wave, th, [], s0);
      console.log(`w${wave} seed ${seed} zone ${z} ${th.padEnd(6)} leaks bare ${(bare * 100).toFixed(0)}%; kept 1..${n - 1}: ${h.slice(1).map((c) => `${((meanLeak(seed, z, wave, th, c, s0) / bare - 1) * 100).toFixed(0)}% [${where(seed, z, wave, c)}]`).join('  ')}`);
    }
  }
  process.exit(0);
}
let flips = 0, cases = 0, shift = 0, shiftN = 0;
const AGE = Number(process.env.AGE ?? 1); // how many living waves the pile has stood
const pc = (x: number) => `${x >= 0 ? '+' : ''}${(x * 100).toFixed(0)}%`.padStart(5);
for (const wave of waves) for (let seed = SEED0; seed < SEED0 + seeds; seed++) {
  const calls: string[][] = [[], []];
  const livingOff: number[] = []; let hist: number[][] = [];
  console.log(`w${wave} seed ${seed}`);
  for (const theme of (process.env.THEMES ?? 'living,undead,heavy').split(',') as Theme[]) {
    let info = '';
    const one = (z: number, on: boolean, hp: number) => { const q = world(seed, z, wave, on); const l = run(q.w, seed, wave, theme, q.path, hp).leak; if (on) info = `bursts ${q.w.strata.bursts} max ${q.w.strata.biggest}`; return l; };
    const off = ZONES.map((z) => strength((hp) => one(z, false, hp), 5));
    if (theme === 'living') livingOff.push(...off);
    const infos: string[] = [];
    ZONES.forEach((z, k) => { one(z, true, off[k] * 0.8); infos.push(info); });
    // (c) a living wave leaves its dead here, then this theme marches: keep the pile, or burn it first
    if (theme === 'living') hist = ZONES.map((z, k) => history(seed, z, wave, 1 + AGE, livingOff[k] * 0.6)[AGE]);
    const kb = ZONES.map((z, k) => [false, true].map((burn) => {
      let raised = 0;
      const v = strength((hp) => {
        const q = world(seed, z, wave, true);
        if (!burn) q.w.surface.loadCorpses(hist[k]);
        const r0 = q.w.strata.raisedN, l = run(q.w, seed, wave, theme, q.path, hp).leak;
        raised = q.w.strata.raisedN - r0;
        return l;
      }, off[k]);
      return { v, raised };
    }));
    // (a) how much the piles move the far/near comparison, on ground that has seen one wave already
    const d = Math.abs(kb[0][0].v / kb[1][0].v / (off[0] / off[1]) - 1);
    shiftN++; if (d >= 0.15) shift++;
    const gain = kb.map(([keep, burn]) => keep.v / burn.v - 1);
    gain.forEach((x, k) => calls[k].push(x > 0.05 ? 'keep' : x < -0.05 ? 'BURN' : 'same'));
    console.log(`  ${theme.padEnd(6)} strength far/near: off ${off.map((x) => x.toFixed(2)).join(' / ')}  second wave ${kb.map(([k]) => k.v.toFixed(2)).join(' / ')}  shift ${pc(d)}  [${infos.join(' | ')}]  keeping the pile ${gain.map(pc).join(' /')}  raised ${kb.map(([k]) => k.raised).join('/')}`);
  }
  for (const c of calls) { cases++; if (c.includes('keep') && c.includes('BURN')) flips++; }
  console.log(`  answer  far: ${calls[0].join(', ')}   near: ${calls[1].join(', ')}   (living, undead, heavy)`);
}
console.log(`GATE a: piles move the far/near comparison by 15% or more in ${shift}/${shiftN}; GATE c: the answer flips between themes in ${flips}/${cases}`);
