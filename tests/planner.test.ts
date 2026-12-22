// The planning player (tools/balance/synergy.mts) judges every purchase by a small trial wave. All balance tables rest on that trial,
// so it has to know the obvious things: what cannot be killed is not stopped, more tower is better, a fitting build beats a random one.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const store: Record<string, string> = {};
(globalThis as any).localStorage ??= { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
const { Game } = await import('../src/game/game');
const { Planner, PLANS } = await import('../tools/balance/synergy.mts');
const { mulberry32 } = await import('../src/sim/rng');

type Build = { d: string; e: string; mods: string[]; specs?: string[] };
const BARE: Build = { d: 'cannon', e: 'fire', mods: [] };
const setup = (layout: number, wave: number, seed = 11) => {
  const g = new Game(); g.newRun(seed, { startWave: wave, layout } as any); const p = new Planner(g, PLANS[0]) as any;
  const spots = ['cannon', 'arc', 'bolt'].map((d) => { p.spots.clear(); return p.spotFor({ where: 'gun' }, d); });
  /** three towers side by side, the first one of the kind under test */
  const group = (b: Build, level: number, rest = 4) => [{ d: b.d, e: b.e, mods: b.mods, level, specs: b.specs }, { d: 'arc', e: 'lightning', mods: [], level: rest }, { d: 'bolt', e: 'arcane', mods: [], level: rest }]
    .map((t: any, k) => ({ recipe: { delivery: t.d, element: t.e, mods: t.mods, when: 'none', what: 'nova' }, x: spots[k].x + k * 4, z: spots[k].z, level: t.level, specs: t.specs, link: -1 }));
  /** hard enough that the group under `like` stops about half */
  const fit = (like: any[]) => { p.asNow = () => like; p.hard = 1; p.tune(); return p.hard as number; };
  return { g, p, group, fit };
};
// four maps with one of the three waves; FULL=1 plays all three on every map (over a minute; a balance batch with the mode `check` does it on GitHub)
const CASES = (process.env.FULL ? [0, 1, 2, 3, 4, 5, 6, 7] : [1, 3, 5, 6]).flatMap((map) => [5, 10, 15].filter((_, k) => process.env.FULL || k === (map + 2) % 3).map((wave) => ({ map, wave })));
const GOOD = ['overcharge', 'giant', 'multishot'], POOL = ['split', 'chain', 'explosive', 'rapid', 'homing', 'hex', 'orbit', 'lingering', 'serrated', 'accelerate', 'return', 'bounce']; // GOOD: the crowd set a search over all runes found for the Siege Orb

test('what cannot be killed is not stopped, what dies at a touch is, and more tower stops more', () => {
  let ordered = 0, filled = 0, fitting = 0; const said: string[] = [], rnd = mulberry32(5);
  for (const { map, wave } of CASES) {
    const { p, group, fit } = setup(map, wave), at = `map ${map}, wave ${wave}`, mid = group(BARE, 5), hard = fit(mid);
    const v = (b: Build, level: number) => (p.arena(group(b, level), hard) + p.arena(group(b, level), hard, undefined, 107)) / 2;
    assert.ok(p.arena(mid, 1e7) < 0.005, `${at}: enemies nothing can kill count as stopped`);
    assert.ok(p.arena(mid, 1e-7) > 0.9, `${at}: enemies that die at a touch count as let through`);
    const one = v(BARE, 1), five = v(BARE, 5), nine = v(BARE, 9), good = v({ ...BARE, mods: GOOD }, 5);
    const odd = [0, 1, 2].map(() => { const q = [...POOL]; return v({ ...BARE, mods: [0, 1, 2].map(() => q.splice(Math.floor(rnd() * q.length), 1)[0]) }, 5); }).reduce((a, b) => a + b) / 3;
    assert.ok(nine > one, `${at}: level 9 stops ${nine}, level 1 ${one}`);
    ordered += Number(five > one); filled += Number(good > five); fitting += Number(good > odd);
    said.push(`${at}: x${hard.toFixed(1)} level 1/5/9 ${one.toFixed(2)}/${five.toFixed(2)}/${nine.toFixed(2)}, good set ${good.toFixed(2)}, random sets ${odd.toFixed(2)}`);
  }
  const most = Math.floor(CASES.length * (process.env.FULL ? 0.85 : 0.75)); // a trial is a small slice, so one map may be a near tie
  assert.ok(ordered >= most && filled >= most && fitting >= most, `level 5 over 1: ${ordered}, a good set over none: ${filled}, over random ones: ${fitting}, of ${CASES.length}\n${said.join('\n')}`);
  if (process.env.FULL) console.log(`level 5 over 1: ${ordered}, a good set over none: ${filled}, over random ones: ${fitting}, of ${CASES.length}\n${said.join('\n')}`);
});
