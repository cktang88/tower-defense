// Has a change made sieges harder or easier than it was meant to? Under a minute:  node --import tsx tools/balance/quick.mts [--write]
// Six sets of towers that won a siege (one of each planning player, synergy.mts) meet waves 9 and 14, three more wave 14, without shopping, so that one other
// purchase does not turn everything round as in a bot's run. Counted: how far the horde comes before it falls, in
// thousandths of the way to the gate, each enemy by the lives it would cost. The boss of wave 14 by itself: over 1000 it got through, and that is
// what was left of its health.
// The mean is held against tests/quick-siege.json. --write records new numbers: only when the change was meant, and in the same commit.
// It does not say how many sieges are won: only the batches on GitHub do (tools/balance/job.json).
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** weapon element runes | paths */
const SETS: Record<string, string[]> = {
  focus: ['beam arcane rapid,chain,chain,orbit,split | lens,tempest,apotheosis', 'cannon fire explosive,overcharge,multishot,giant | heavyshot,clustershell,siegebreaker', 'arc frost rapid,multishot,overcharge,spinup,chain | overvolt,ruin,cataclysm', 'beam arcane rapid,chain,chain,orbit | lens,ruin,apotheosis', 'cannon fire explosive,overcharge,multishot,giant | sharpshooter,clustershell,siegebreaker', 'arc lightning multishot,multishot,overcharge,chain,rapid | barrage,tempest,thunderhead'],
  hunters: ['bolt arcane pierce,homing,multishot,chain,rail | sharpshooter,ruin,apotheosis', 'cannon fire explosive,multishot,chain,multishot,longshot | heavyshot,ruin,siegebreaker', 'harpoon arcane rapid,split,rapid,chain,pierce | barbs,winch,whaler', 'bolt arcane pierce,homing,multishot,chain,rail | sharpshooter,ricochet,apotheosis', 'cannon fire explosive,multishot,chain,multishot,longshot | sharpshooter,ruin,siegebreaker', 'arc lightning multishot,rapid,chain,chain,giant | sharpshooter,conductor,thunderhead'],
  livewire: ['nova frost rapid,chain,giant,chain,rapid | sharpshooter,ruin,heartquake', 'harpoon arcane multishot,giant,rapid,split,chain | sharpshooter,winch,whaler', 'bolt lightning pierce,multishot,giant,explosive,shatter | sharpshooter,ruin,apotheosis', 'nova frost rapid,chain,giant,chain,rapid | widepulse,ruin,heartquake', 'harpoon arcane multishot,giant,rapid,split,chain | barbs,winch,whaler', 'bolt lightning pierce,multishot,giant,explosive,shatter | beltfed,ruin,apotheosis'],
  plague: ['cannon fire explosive,multishot,overcharge,growing,longshot | heavyshot,ruin,siegebreaker', 'harpoon lightning rapid,multishot,overcharge,overcharge,rapid | sharpshooter,winch,whaler', 'arc poison multishot,rapid,chain,overcharge,longshot | overvolt,ruin,thunderhead', 'cannon fire explosive,multishot,overcharge,growing,longshot | sharpshooter,ruin,siegebreaker', 'arc poison multishot,rapid,chain,overcharge,longshot | overvolt,ruin,thunderhead', 'arc lightning multishot,rapid,chain,overcharge,chain | barrage,conductor,thunderhead'],
  shatter: ['harpoon arcane multishot,rapid,chain,lingering,chain | sharpshooter,winch,whaler', 'cannon lightning explosive,multishot,spinup,orbit,spinup | heavyshot,ruin,siegebreaker', 'arc frost multishot,chain,rapid,multishot,chain | overvolt,conductor,thunderhead', 'cannon lightning explosive,multishot,spinup,orbit,spinup | sharpshooter,clustershell,cataclysm', 'harpoon arcane multishot,rapid,chain,lingering,chain | barbs,tempest,whaler', 'cannon lightning explosive,multishot,spinup,orbit,spinup | heavyshot,tempest,siegebreaker'],
  rift: ['mine fire explosive,multishot,multishot,longshot,longshot | sharpshooter,ruin,minefield', 'cannon gravity explosive,multishot,rapid,lingering,longshot | heavyshot,clustershell,siegebreaker', 'arc lightning multishot,chain,rapid,lingering,chain | sharpshooter,conductor,thunderhead', 'harpoon lightning rapid,multishot,chain,chain,pierce | barbs,winch,whaler', 'cannon gravity explosive,multishot,rapid,lingering,longshot | heavyshot,clustershell,apotheosis', 'mine fire explosive,multishot,multishot,longshot,longshot | shapedcharge,clustermine,cataclysm'],
  // weapons no planning player builds on: three of each, with a coil and an orb beside them. Only the wave with the boss
  boulder: ['boulder arcane giant,overcharge,rapid,hex,explosive | longchute,ironbound,landslide', 'arc frost multishot,chain,rapid,overcharge,chain | overvolt,conductor,thunderhead', 'boulder fire giant,overcharge,rapid,explosive,multishot | longchute,ironbound,landslide', 'boulder arcane giant,overcharge,rapid,hex,explosive | heavyshot,ruin,landslide', 'cannon fire explosive,overcharge,multishot,giant | heavyshot,clustershell,siegebreaker'],
  kiln: ['summon arcane multishot,rapid,overcharge,split,giant | pack,brood,alpha', 'arc frost multishot,chain,rapid,overcharge,chain | overvolt,conductor,thunderhead', 'summon fire multishot,rapid,overcharge,split,explosive | pack,brood,alpha', 'summon arcane multishot,rapid,overcharge,longshot,giant | pack,ruin,alpha', 'cannon fire explosive,overcharge,multishot,giant | heavyshot,clustershell,siegebreaker'],
  anchor: ['meteor fire multishot,rapid,overcharge,giant,lingering | starfall,crater,extinction', 'arc frost multishot,chain,rapid,overcharge,chain | overvolt,conductor,thunderhead', 'meteor arcane multishot,rapid,overcharge,giant,hex | starfall,crater,extinction', 'meteor fire multishot,rapid,overcharge,giant,explosive | heavyshot,ruin,extinction', 'cannon fire explosive,overcharge,multishot,giant | heavyshot,clustershell,siegebreaker'],
};
const LATE = ['boulder', 'kiln', 'anchor'];
/** wave, towers of the set, their level, runes on each: about what a player has by then, a little less, so that some get through */
const TESTS = JSON.parse(process.env.TESTS ?? 'null') ?? [[9, 3, 6, 3], [14, 5, 8, 5]]; // 14 ends on the boss of the second act, a Juggernaut;
/** By themselves the means move by 4 and 27 at most (a horde 0.3 to 0.6% stronger or weaker). 20% more health moves them by 12 and 67, 10% less by 2
 *  and 60: the horde shows large changes only, the boss a little smaller ones. HP=1.2 tries it. */
const NOISE = 5, NOISE_LORD = 50;

if (process.argv[2] === 'one') {
  const { Game } = await import('../../src/game/game'), { ENEMY_TYPES, AFFIX } = await import('../../src/sim/enemies'), { SPEC_BY_ID } = await import('../../src/sim/specs');
  type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
  for (const job of process.argv.slice(3)) {
    const [name, test, layout] = job.split(':'), [wave, count, level, runes] = TESTS[+test], g = new Game();
    g.toast = () => {}; g.newRun(11, { layout: +layout, startWave: wave } as Any);
    const w = g.world as Any, m = g.map; w.lives = w.maxLives = 1e9; w.gold = 0;
    const roads = m.paths.map((p) => { const n = p.pts.length / 2, out: [number, number][] = []; for (let k = Math.floor(n * 0.4); k < n * 0.95; k += 2) out.push([p.pts[k * 2], p.pts[k * 2 + 1]]); return out; });
    const spots: { x: number; z: number; see: number[] }[] = [];
    for (let x = -80; x <= 80; x += 4) for (let z = -80; z <= 80; z += 4) if (g.canPlace(x, z)) spots.push({ x, z, see: roads.map((r) => r.filter(([a, b]) => Math.hypot(a - x, b - z) < 14).length / r.length) });
    const seen = roads.map(() => 0.02); // each tower goes where it helps the least watched road most
    for (const line of SETS[name].slice(0, count)) {
      const [head, paths] = line.split(' | '), [delivery, element, mods] = head.split(' ');
      const at = spots.filter((s) => g.canPlace(s.x, s.z)).map((s) => ({ s, v: s.see.reduce((n, c, k) => n + c / seen[k], 0) })).sort((a, b) => b.v - a.v)[0].s;
      at.see.forEach((c, k) => { seen[k] += c; });
      const t = w.placeTower({ delivery, element, mods: mods.split(',').slice(0, runes), when: 'none', what: 'nova' }, at.x, at.z);
      t.level = level; for (const s of paths.split(',')) if (!(s in SPEC_BY_ID)) console.log(`GONE ${s}`);
      t.specs = paths.split(',').filter((s) => s in SPEC_BY_ID).slice(0, level >= 9 ? 3 : level >= 6 ? 2 : 1); w.recompile(t);
    }
    g.startWave();
    if (process.env.HP) w.diff.hp *= Number(process.env.HP);
    // how far each came before it fell, 1 the gate, counted by the lives it would have cost
    let sum = 0, all = 0, lord = 0, big = 0; const kill = w.kill.bind(w), leak = w.leak.bind(w), gate = m.paths[0].pts.slice(-2) as unknown as [number, number];
    const note = (i: number, at: number) => { const n = ENEMY_TYPES[w.eType[i]].lives * (w.eAffix[i] & AFFIX.champion ? 2 : 1); all += n; sum += n * Math.min(1, Math.max(0, at)); if (w.eMaxHp[i] > big) { big = w.eMaxHp[i]; lord = at >= 1 ? 1 + Math.max(0, w.eHp[i]) / big : at; } };
    w.kill = (i: number, ...rest: unknown[]) => { if (w.eAlive[i]) note(i, w.ePath[i] < 0 ? 1 - Math.hypot(w.eX[i] - gate[0], w.eZ[i] - gate[1]) / 150 : w.eS[i] / m.paths[w.ePath[i]].length); return kill(i, ...rest); };
    w.leak = (i: number) => { note(i, 1); leak(i); };
    for (let t = 0; t < 400 && (w.spawnQueue.length || w.aliveCount); t += 1 / 30) { w.tick(1 / 30); w.drain(); }
    console.log('ONE', job, Math.round((1000 * sum) / all), Math.round(1000 * lord));
  }
  process.exit();
}

type Marks = Record<string, number>;
const jobs = TESTS.flatMap((_: unknown, k: number) => Object.keys(SETS).map((name, s) => ({ name, k, job: `${name}:${k}:${(s + k * 3) % 8}` }))).filter((j: { name: string; k: number }) => j.k === TESTS.length - 1 || !LATE.includes(j.name)).reverse() as { job: string }[]; // the long waves first
const t0 = Date.now(), got: Marks = {}, gone = new Set<string>();
await Promise.all([0, 1, 2, 3].map((n) => new Promise<void>((done, fail) => {
  const p = spawn('node', ['--import', 'tsx', fileURLToPath(import.meta.url), 'one', ...jobs.filter((_, k) => k % 4 === n).map((j) => j.job)], { env: process.env }); let out = '';
  p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
  p.on('close', (code) => {
    if (code) return fail(new Error(out.slice(-2000)));
    for (const q of out.matchAll(/GONE (\S+)/g)) gone.add(q[1]);
    for (const m of out.matchAll(/ONE (\w+):(\d):\d (\d+) (\d+)/g)) { got[`${m[1]}:${m[2]}`] = +m[3]; if (+m[2] === TESTS.length - 1) got[`${m[1]}:boss`] = +m[4]; }
    done();
  });
})));
const file = new URL('../../tests/quick-siege.json', import.meta.url), was: Marks = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
if (gone.size) console.log(`these paths are gone, so the towers here lack one: ${[...gone].join(', ')}. Give them others in SETS and --write.`);
const part = (o: Marks, lord: boolean) => Object.entries(o).filter(([k]) => k.endsWith('boss') === lord).map(([, v]) => v), mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const show = (key: string) => got[key] === undefined ? '' : `${got[key]}${was[key] === undefined || was[key] === got[key] ? '' : ` (was ${was[key]})`}`;
for (const name of Object.keys(SETS)) console.log(name.padEnd(9), [...TESTS.map((t: number[], k: number) => [`wave ${t[0]}`, show(`${name}:${k}`)]), ['its boss', show(`${name}:boss`)]].filter((q) => q[1]).map((q) => q.join(': ')).join('   '));
for (const [lord, what, noise] of [[false, 'THE HORDE', NOISE], [true, 'THE BOSS', NOISE_LORD]] as const) {
  const now = mean(part(got, lord)), before = mean(part(was, lord)), d = now - before;
  console.log(`${what} comes ${now.toFixed(1)} of 1000${Number.isNaN(before) ? '' : `, was ${before.toFixed(1)}: ${Math.abs(d) <= noise ? 'no difference it could see' : d > 0 ? 'HARDER' : 'EASIER'}`}`);
  if (Math.abs(d) > noise && !process.argv.includes('--write')) process.exitCode = 1;
}
console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s`);
if (process.argv.includes('--write')) writeFileSync(file, JSON.stringify(Object.fromEntries(Object.entries(got).sort()), null, 1) + '\n');
