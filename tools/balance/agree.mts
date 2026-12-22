// Does the planning player's trial agree with the real wave? The same choices judged both ways, and the rank correlation between the two.
//   node --import tsx tools/balance/agree.mts [map] [wave] [seed]      as `agree-<wave>` in job.json it runs on GitHub
// The real wave is played whole, three times with 5% more or less health (how well those agree among themselves is the most a trial can reach), with its health raised until the group lets about half of it through: only then do better choices show.
import type { World } from '../../src/sim/world';
const store: Record<string, string> = {}; (globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: () => {} };
const { Game } = await import('../../src/game/game'), { Planner, PLANS } = await import('./synergy.mts'), { ENEMY_TYPES } = await import('../../src/sim/enemies');
const [map = 2, wave = 10, seed = 11] = process.argv.slice(2).map(Number);
const make = () => { const g = new Game(); g.newRun(seed, { startWave: wave, layout: map } as any); return g; };
const g = make(), p = new Planner(g, PLANS[0]) as any, spot = (d: string) => { p.spots.clear(); return p.spotFor({ where: 'gun' }, d); };
type T = { d: string; e: string; m: string[]; l: number; s?: string[] };
const base: T[] = [{ d: 'cannon', e: 'fire', m: ['rapid'], l: 5 }, { d: 'arc', e: 'lightning', m: ['chain'], l: 5 }, { d: 'bolt', e: 'arcane', m: ['pierce'], l: 5 }, { d: 'cannon', e: 'frost', m: [], l: 3 }];
const at = base.map((t, k) => { const q = spot(t.d); return { x: q.x + (k % 2 ? 4 : -4) * Math.ceil(k / 2), z: q.z + (k > 2 ? 4 : 0) }; });
const copies = (ts: T[]) => ts.map((t, k) => ({ recipe: { delivery: t.d, element: t.e, mods: t.m, when: 'none', what: 'nova' }, ...(at[k] ?? { x: at[0].x + 5, z: at[0].z + 5 }), level: t.l, specs: t.s, link: -1 }));
const edit = (k: number, f: Partial<T>) => base.map((t, j) => (j === k ? { ...t, ...f } : t));
const choices: [string, T[]][] = [['nothing', base],
  ...(['multishot', 'explosive', 'overcharge', 'giant', 'longshot', 'hex', 'lingering'].map((m) => [`Siege Orb + ${m}`, edit(0, { m: ['rapid', m] })]) as [string, T[]][]),
  ...(['multishot', 'explosive', 'overcharge', 'serrated'].map((m) => [`Tesla + ${m}`, edit(1, { m: ['chain', m] })]) as [string, T[]][]),
  ...(['multishot', 'overcharge', 'split', 'hex'].map((m) => [`Gatling + ${m}`, edit(2, { m: ['pierce', m] })]) as [string, T[]][]),
  ['Siege Orb to level 9', edit(0, { l: 9 })], ['Tesla to level 9', edit(1, { l: 9 })], ['Gatling to level 9', edit(2, { l: 9 })],
  ['a new Focus Lens', [...base, { d: 'beam', e: 'arcane', m: ['rapid'], l: 3 }]], ['a new Obelisk', [...base, { d: 'nova', e: 'frost', m: ['rapid'], l: 3 }]], ['one tower less', base.slice(0, 3)]];
/** the whole wave: the share of it, weighed as the trial weighs, that does not get through */
function real(ts: T[], hp: number, s = 0): number {
  const h = make(), w = h.world as World & Record<string, any>; w.lives = w.maxLives = 1e9; if ('heroEnabled' in w) w.heroEnabled = false;
  for (const c of copies(ts)) { const t = w.placeTower(c.recipe as any, c.x, c.z); t.level = c.level; t.specs = c.specs as any; } w.recompileAll();
  h.startWave(); w.diff.hp *= hp * (1 + 0.05 * (s - 1)); /* the dice alone hardly change a wave */ const worth = (k: number) => ENEMY_TYPES[k].lives + Math.sqrt(ENEMY_TYPES[k].hp) / 4; let lost = 0, all = 0;
  const leak = (w as any).leak.bind(w); (w as any).leak = (i: number) => { const f = Math.min(1, w.eHp[i] / w.eMaxHp[i]); lost += worth(w.eType[i]) * (0.5 + 0.5 * f); leak(i); };
  for (const q of h.run.plan.groups) all += q.count * worth(ENEMY_TYPES.findIndex((d) => d.kind === q.kind));
  for (let t = 0; t < 400 && h.run.phase === 'wave'; t += 1 / 40) h.update(1 / 40);
  return 1 - lost / all;
}
p.asNow = () => copies(base); p.tune();
let hp = 1; for (let k = 0; k < 8; k++) { const v = real(base, hp); if (v > 0.65) hp *= v > 0.85 ? 3 : 1.6; else if (v < 0.35) hp /= v < 0.15 ? 3 : 1.6; else break; }
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const trial = (ts: T[], seeds: number[], size: number) => { p.size = size; const v = mean(seeds.map((q) => p.arena(copies(ts), p.hard, undefined, q))); p.size = 1; return v; };
const rows = choices.map(([name, ts]) => ({ name, now: trial(ts, [7, 107], 1), four: trial(ts, [7, 107, 207, 307], 1), big: trial(ts, [7, 107], 2), both: trial(ts, [7, 107, 207, 307], 2), real: [0, 1, 2].map((s) => real(ts, hp, s)) }));
const rank = (v: number[]) => v.map((x) => v.filter((y) => y < x).length + (v.filter((y) => y === x).length - 1) / 2);
const corr = (a: number[], b: number[]) => { const ra = rank(a), rb = rank(b), ma = mean(ra), mb = mean(rb); return ra.reduce((s, x, k) => s + (x - ma) * (rb[k] - mb), 0) / Math.sqrt(ra.reduce((s, x) => s + (x - ma) ** 2, 0) * rb.reduce((s, x) => s + (x - mb) ** 2, 0)); };
const truth = rows.map((r) => mean(r.real));
for (const r of [...rows].sort((a, b) => mean(b.real) - mean(a.real))) console.log(`${r.name.padEnd(26)} trial ${r.now.toFixed(3)} ${r.both.toFixed(3)}  real ${mean(r.real).toFixed(3)} (${r.real.map((x) => x.toFixed(2)).join(' ')})`);
const by = (k: 'now' | 'four' | 'big' | 'both') => corr(rows.map((r) => r[k]), truth).toFixed(2);
console.log(`AGREE map ${map} | wave ${wave} | ${by('now')} | ${by('four')} | ${by('big')} | ${by('both')} | ${corr(rows.map((r) => r.real[0]), rows.map((r) => (r.real[1] + r.real[2]) / 2)).toFixed(2)} | x${p.hard.toFixed(1)} | x${hp.toFixed(1)}`);
