// Corpse Strata gates (docs/design/new-dimension.md): is there a choice worth making about the hills?
//   node --import tsx tools/balance/strata.mts [first seed=101] [seeds=4] [waves=9,11,13]
// Real plans on every road at once: real lane themes, mixed hosts included. Two earlier waves build the hills, nobody tidies
// them, then the wave under test marches once per option. Every road runs the same option in one sim, so one sim fills a
// column of the table [road][option]; policies are then put together from the table, under the one-torch limit.
// Env: BIAS=fire arms the guns with fire; ZONES=0.35,0.6,0.85 where along each road they stand (dealt out per seed and road);
//      ROLLS spawn seeds per case, LEVEL of the guns, FREE=1 lifts the limit on blowing, BUDGET torches a wave,
//      BY=road weighs roads equally instead of by the lives marching on them; OUT= saves the table, READ= scores saved ones.
import { generateMap, canBuild, pathPoint } from '../../src/sim/map';
import { STEP } from '../../src/game/clock';
import { World } from '../../src/sim/world';
import { planWave, launchWave } from '../../src/sim/waves';
import { ENEMY_TYPES } from '../../src/sim/enemies';
import type { Recipe } from '../../src/sim/components';
import type { Hill } from '../../src/sim/strata';

import { appendFileSync, readFileSync } from 'node:fs';

const E = process.env, seed0 = Number(process.argv[2] ?? 101), seeds = Number(process.argv[3] ?? 4), waves = (process.argv[4] ?? '9,11,13').split(',').map(Number);
const ZONES = (E.ZONES ?? '0.35,0.6,0.85').split(',').map(Number);
const ROLLS = Number(E.ROLLS ?? 2);
const HP = (E.HP ?? '1,1.5').split(',').map(Number);
const R = (o: Partial<Recipe>): Recipe => ({ delivery: 'bolt', element: 'fire', mods: [], when: 'none', what: 'nova', ...o });
const alt = E.BIAS === 'fire' ? 'fire' : 'lightning';
// no knock-back in the kit: falls deal a share of max hp, which would make hp a useless yardstick
const KIT: Recipe[] = [R({ element: 'lightning', mods: ['chain'] }), R({ delivery: 'nova', element: 'arcane' }), R({ mods: ['split'], element: alt }), R({ delivery: 'arc', element: 'lightning', mods: ['multishot'] }), R({ mods: ['pierce'], element: 'arcane' }), R({ delivery: 'nova', element: alt })];

/** what is done on a road: burn its dead first (t), then blow: never (n), as soon as five foes are at a hill (f),
 *  or just before it would burst (p); digits: how many times at most */
type Opt = 'n' | 't' | 'f1' | 'p1' | 'f9' | 'p9' | 'tf9' | 'tp9';
const OPTS: Opt[] = E.FREE ? ['n', 't', 'f9', 'p9', 'tf9', 'tp9'] : ['n', 't', 'f1', 'p1'];

interface State { corpses: number[]; hues: number[] }
function world(seed: number, wave: number, on: boolean): World {
  const map = generateMap(seed), w = new World(map, seed);
  w.strata.on = on; w.lives = w.maxLives = 1e9; w.heroEnabled = false;
  map.paths.forEach((p, r) => {
    const c = { x: 0, z: 0, tx: 0, tz: 0 }; pathPoint(p, p.length * ZONES[(seed + r) % ZONES.length], c);
    const spots: { x: number; z: number; d: number }[] = [];
    for (let x = -26; x <= 26; x += 2) for (let z = -26; z <= 26; z += 2) if (canBuild(map, c.x + x, c.z + z)) spots.push({ x: c.x + x, z: c.z + z, d: Math.hypot(x, z) });
    spots.sort((a, b) => a.d - b.d || a.x - b.x || a.z - b.z);
    let n = 0;
    for (const q of spots) {
      if (n >= 6) break;
      if (w.towers.some((g) => Math.hypot(g.x - q.x, g.z - q.z) < 3.8)) continue;
      const t = w.placeTower(KIT[n++], q.x, q.z); t.level = Number(E.LEVEL ?? Math.min(10, 1 + Math.floor(wave / 2.5))); t.hp = 1e9; w.recompile(t);
    }
  });
  return w;
}
/** march one wave; `hp` per road; returns the share of each road's lives that leaked */
function march(w: World, seed: number, spawn: number, wave: number, hp: number[], opt: Opt): number[] {
  const n = w.map.paths.length, plan = planWave(wave, seed, 0, n);
  for (const b of plan.groups) if (b.kind === 'boss') b.count = 0;
  w.beginWave(spawn, wave); launchWave(w, plan);
  for (const q of w.spawnQueue) q.hpMul *= hp[q.path % n];
  w.strata.beginWave(wave, w.spawnQueue);
  const total = hp.map(() => 1e-9), lost = hp.map(() => 0);
  const cost = (type: number, affix: number) => ENEMY_TYPES[type].lives * (affix & 1 ? 2 : 1);
  for (const q of w.spawnQueue) total[q.path % n] += cost(q.type, q.affix);
  const W = w as unknown as { leak(i: number): void }, leak = Object.getPrototypeOf(w).leak as (i: number) => void;
  W.leak = (i) => { lost[w.eRift[i]] += cost(w.eType[i], w.eAffix[i]); leak.call(w, i); };
  const left = hp.map(() => Number(opt.at(-1)) || 0), first = opt.includes('f');
  let t = 0;
  for (let k = 0; w.waveActive() && t < 400; k++) {
    w.tick(STEP); w.drain(); t += STEP;
    if (k % 8 || !left.some((x) => x > 0)) continue;
    const near = new Map<Hill, number>(), hills = w.strata.hills().filter((h) => left[h.path] > 0);
    if (first) for (const h of hills) { let c = 0; for (let i = 0; i < w.eCount; i++) if (w.eAlive[i] && w.ePath[i] === h.path && Math.abs(w.eS[i] - h.s) < 6) c++; near.set(h, c); }
    for (const h of hills) {
      if (left[h.path] <= 0) continue;
      const d = w.strata.dams.find((q) => q.path === h.path && q.k >= h.k0 && q.k <= h.k1);
      if (first ? near.get(h)! >= 5 : d !== undefined && d.held >= 5 && d.t >= d.hold * 0.85) { if (w.strata.blow(h)) left[h.path]--; }
    }
  }
  if (w.waveActive()) { stuck++; for (let i = 0; i < w.eCount; i++) if (w.eAlive[i]) lost[w.eRift[i]] += cost(w.eType[i], w.eAffix[i]); }
  w.strata.endWave();
  return lost.map((l, r) => l / total[r]);
}
let stuck = 0; // waves still running at the time limit: their survivors count as leaked
const load = (w: World, s: State) => { w.surface.loadCorpses(s.corpses); w.strata.hueLoad(s.hues); };
const biggest = (w: World, r: number) => w.strata.hills(r).sort((a, b) => b.h - a.h)[0] as Hill | undefined;

interface Case { wave: number; seed: number; theme: string[]; main: number; hill: number[]; gate: number[]; raise: number[]; /** [spawn][opt][road] */ v: Record<string, number[]>[]; off: number[][]; /** each road's share of the wave's lives */ lives: number[] }
const cases: Case[] = E.READ ? E.READ.split(',').flatMap((f) => readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l) as Case)) : [];
if (E.READ) waves.length = 0;
const bank = { raised: 0, blown: 0, hits: 0, bursts: 0 };
for (const wave of waves) for (let seed = seed0; seed < seed0 + seeds; seed++) {
  const t0 = performance.now(), n = generateMap(seed).paths.length;
  // each road's bare strength: the horde hp at which about a quarter leaks without any hills
  const lo = new Array(n).fill(0.005), hi = new Array(n).fill(60);
  for (let k = 0; k < 8; k++) { const m = lo.map((l, r) => Math.sqrt(l * hi[r])), l = march(world(seed, wave, false), seed, seed, wave, m, 'n'); l.forEach((x, r) => { if (x > 0.25) hi[r] = m[r]; else lo[r] = m[r]; }); }
  const base = lo.map((l, r) => Math.sqrt(l * hi[r]));
  const past = world(seed, wave, true);
  for (const k of [2, 1]) march(past, seed, seed + 7000 + k, wave - k, base.map((b) => b * 0.7), 'n');
  const S: State = { corpses: past.surface.saveCorpses(), hues: past.strata.hueSave() };
  const plan = planWave(wave, seed, 0, n), hosts = plan.lanes.map((l) => l.bodies - l.fliers);
  const c: Case = { wave, seed, theme: plan.lanes.map((l) => l.theme ?? 'mixed'), main: plan.lanes.findIndex((l) => l.main), v: [], off: [], lives: [], hill: [], gate: [], raise: [] };
  for (let r = 0; r < n; r++) { const h = biggest(past, r); c.hill.push(h?.h ?? 0); c.gate.push(h ? past.map.paths[r].length - h.s : 1e9); c.raise.push(['bone', 'wall', 'hex'].includes(c.theme[r]) ? past.strata.willRaise(r, wave, hosts[r]) : 0); }
  { const w = new World(generateMap(seed), seed); launchWave(w, plan); const a = new Array(n).fill(0); for (const q of w.spawnQueue) a[q.path % n] += ENEMY_TYPES[q.type].lives; const s = a.reduce((x, y) => x + y, 0); c.lives = a.map((x) => x / s); }
  for (let j = 0; j < ROLLS; j++) {
    const mean = (f: () => World, opt: Opt) => { const a = new Array(n).fill(0); for (const m of HP) { const w = f(); w.strata.torches = 99; march(w, seed, seed + 500 + j, wave, base.map((b) => b * m), opt).forEach((x, r) => { a[r] += x / HP.length; }); bank.raised += w.strata.raisedN; bank.blown += w.strata.blown; bank.hits += w.strata.blownHits; bank.bursts += w.strata.bursts; } return a; };
    c.off.push(mean(() => world(seed, wave, false), 'n'));
    const v: Record<string, number[]> = {};
    for (const o of OPTS) v[o] = mean(() => { const w = world(seed, wave, true); load(w, S); w.strata.torches = 99; if (o[0] === 't') for (let r = 0; r < n; r++) w.strata.torch(r); return w; }, o);
    c.v.push(v);
  }
  cases.push(c); if (E.OUT) appendFileSync(E.OUT, JSON.stringify(c) + '\n');
  const f = (a: number[]) => a.map((x) => x.toFixed(2)).join(' ');
  console.log(`w${wave} seed ${seed} ${c.theme.map((t, r) => `${t}${r === c.main ? '*' : ''}`).join(' ')} | hills ${c.hill.map((h, r) => `${h.toFixed(1)}m@${c.gate[r] > 999 ? '-' : c.gate[r].toFixed(0)}`).join(' ')} raise ${c.raise.join('/')} | off ${f(c.off[0].map((_, r) => c.off.reduce((p, q) => p + q[r], 0) / ROLLS))} | ${OPTS.map((o) => `${o} ${f(c.v[0][o].map((_, r) => c.v.reduce((p, q) => p + q[o][r], 0) / ROLLS))}`).join(' | ')} | ${((performance.now() - t0) / 1000).toFixed(0)}s`);
}

/** a policy gives each road an option; the wave's score is the sum over its roads */
type Policy = (c: Case) => Opt[];
const top = (a: number[]) => a.indexOf(Math.max(...a));
const pickers: Record<string, (c: Case) => number> = { main: (c) => c.main, tall: (c) => top(c.hill), gate: (c) => top(c.gate.map((g) => -g)) };
const fixed: Record<string, Policy> = {};
for (const base of (E.FREE ? ['n', 'f9', 'p9'] : ['n']) as Opt[]) {
  fixed[`never ${base}`] = (c) => c.theme.map(() => base);
  for (const [k, f] of Object.entries(pickers)) for (const o of (E.FREE ? ['t'] : ['t', 'f1', 'p1']) as Opt[]) fixed[`${o}@${k} ${base}`] = (c) => { const r = f(c); return c.theme.map((_, q) => (q === r ? (E.FREE ? (base === 'n' ? 't' : `t${base}`) : o) as Opt : base)); };
}
if (!E.FREE && Number(E.BUDGET ?? 1) > 1) for (const [k, f] of Object.entries(pickers)) for (const [k2, f2] of Object.entries(pickers)) for (const a of ['t', 'f1', 'p1'] as Opt[]) for (const b of ['t', 'f1', 'p1'] as Opt[]) fixed[`${a}@${k}+${b}@${k2}`] = (c) => {
  const r = f(c), masked = { ...c, hill: c.hill.map((h, q) => (q === r ? -1 : h)), gate: c.gate.map((g, q) => (q === r ? 2e9 : g)), main: r === c.main ? top(c.hill.map((h, q) => (q === r ? -1 : h))) : c.main }, r2 = f2(masked);
  return c.theme.map((_, q) => (q === r ? a : q === r2 ? b : 'n') as Opt);
};
/** the managing rule, written down before any gate run: see the design doc */
const manage: Policy = (c) => {
  const out = c.theme.map(() => (E.FREE ? 'p9' : 'n') as Opt), r = top(c.raise), m = c.theme.map((t, q) => (/wings|rime|bone|wall|hex/.test(t) || c.gate[q] < 30 ? -1 : c.hill[q] * (q === c.main ? 2 : 1)));
  if (c.raise[r] >= 20) out[r] = E.FREE ? 'tp9' : 't'; else if (!E.FREE && Math.max(...m) > 0) out[top(m)] = 'p1';
  return out;
};
// a road the bench's guns do not reach (fliers that miss the road) leaks nearly everything whatever is done: it says nothing about hills
const missed = (c: Case, r: number) => c.off.reduce((a, o) => a + o[r], 0) / c.off.length > 0.7;
const W = (c: Case, r: number) => (missed(c, r) ? 0 : E.BY === 'road' ? 1 : c.lives[r] * c.theme.length);
const score = (c: Case, o: Opt[], j: number) => o.reduce((a, x, r) => a + c.v[j][x][r] * W(c, r), 0);
/** every way to spend the torch (and, when blowing is free, to blow) */
const BUDGET = Number(E.BUDGET ?? 1);
function all(c: Case): Opt[][] {
  let out: { o: Opt[]; left: number }[] = [{ o: [], left: BUDGET }];
  for (let r = 0; r < c.theme.length; r++) out = out.flatMap((q) => OPTS.flatMap((x) => { const uses = E.FREE ? x[0] === 't' : x !== 'n'; return uses && !q.left ? [] : [{ o: [...q.o, x], left: q.left - (uses ? 1 : 0) }]; }));
  return out.map((q) => q.o);
}
const pc = (a: number, b: number) => `${((a / b - 1) * 100).toFixed(1)}%`;
const sum = (f: (c: Case, j: number) => number) => cases.reduce((a, c) => a + c.v.reduce((p, _, j) => p + f(c, j), 0) / c.v.length, 0);
const off = sum((c, j) => c.off[j].reduce((a, b, r) => a + b * W(c, r), 0)), F = Object.entries(fixed).map(([k, p]) => [k, sum((c, j) => score(c, p(c), j))] as const).sort((a, b) => a[1] - b[1]);
const never = F.find((f) => f[0] === 'never n')![1], man = sum((c, j) => score(c, manage(c), j));
// hindsight learns on the other spawn seeds and is scored on this one, so it cannot win by picking lucky rolls
const used: Record<string, number> = {};
const best = (c: Case, rolls: number[]) => { let out: Opt[] = [], b = Infinity; for (const o of all(c)) { const s = rolls.reduce((a, j) => a + score(c, o, j), 0); if (s < b - 1e-9) { b = s; out = o; } } return out; };
const hind = sum((c, j) => { const o = best(c, c.v.map((_, k) => k).filter((k) => k !== j)); o.forEach((x, r) => { if (x !== 'n') { const k = `${x}:${c.theme[r]}`; used[k] = (used[k] ?? 0) + 1; } }); return score(c, o, j); });
const lucky = sum((c, j) => score(c, best(c, c.v.map((_, k) => k)), j));
console.log(`leaks: off ${off.toFixed(2)}  never ${never.toFixed(2)}  manage ${man.toFixed(2)}  hindsight ${hind.toFixed(2)} (seen rolls ${lucky.toFixed(2)})\nfixed ${F.slice(0, 12).map(([k, v]) => `${k} ${v.toFixed(2)}`).join('  ')}\nhindsight's choices ${JSON.stringify(used)}  ${JSON.stringify(bank)} stuck ${stuck}`);
console.log(`GATE e: hindsight vs best fixed (${F[0][0]}) ${pc(hind, F[0][1])}, on rolls it has seen ${pc(lucky, F[0][1])} (need -10%) | b: manage vs never ${pc(man, never)} (need -15%), vs best fixed ${pc(man, F[0][1])} | d: ignoring hills vs strata off ${pc(never, off)} (need under +10%)`);
