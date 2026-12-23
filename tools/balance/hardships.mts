// What does each step of the Danger ladder cost when it is the only one?   node --import tsx tools/balance/hardships.mts [bot] [seeds] [id,id,...]
// Every hardship alone, waves 1 to 10, a few seeds. A run that never bleeds shows nothing, so the horde is made PUSH times tougher in all
// games alike, the Heart gets 1000 extra lives (LIVES=6000: enough for the harder horde), and what counts is how many lives are lost. Health at known strengths (+30%, +60%, +108%) is the ruler:
// "like +n% health" is where a hardship falls on it. About half a minute a game, JOBS at a time.
import { spawn } from 'node:child_process';
import { LADDER } from '../../src/game/danger';
const bot = process.argv[2] || 'naive', seeds = (process.argv[3] || '1,2,3').split(','), only = process.argv[4]?.split(',');
const PUSH = process.env.PUSH || '1.5', WAVES = process.env.WAVES || '10', JOBS = Number(process.env.JOBS || 4);
const sets = [...new Set(['', 'blood', 'wrath', 'blood,wrath', ...(only ?? LADDER.map((x) => x.id))])];
type Row = { lost: number; gold: number; secs: number };
const play = (hard: string, seed: string) => new Promise<Row>((done) => {
  const p = spawn('node', ['--import', 'tsx', 'tools/balance/bot.mts', seed, bot], { env: { ...process.env, HARD: hard, LIVES: process.env.LIVES || '1000', HP: PUSH, WAVES } });
  let out = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.pipe(process.stderr);
  p.on('close', () => {
    const lost = [...(out.match(/^LIVES LOST (.*)$/m)?.[1] ?? '').matchAll(/:(\d+)/g)].reduce((n, m) => n + Number(m[1]), 0);
    if (!out.includes('RESULT')) console.error(`no result: ${hard} ${seed}`);
    done({ lost, gold: Number(out.match(/GOALS gold=(\d+)/)?.[1]), secs: [...out.matchAll(/ t=(\d+)s arrived/g)].reduce((n, m) => n + Number(m[1]), 0) });
  });
});
const jobs = sets.flatMap((h) => seeds.map((s) => ({ h, s }))), got = new Map<string, Row[]>(sets.map((h) => [h, []]));
await Promise.all(Array.from({ length: JOBS }, async () => { for (let j; (j = jobs.shift());) got.get(j.h)![seeds.indexOf(j.s)] = await play(j.h, j.s); }));
const mean = (h: string, k: keyof Row) => got.get(h)!.reduce((n, r) => n + r[k], 0) / seeds.length;
const ruler = [[0, ''], [30, 'blood'], [60, 'wrath'], [108, 'blood,wrath']].map(([p, h]) => [p as number, mean(h as string, 'lost')]);
const like = (x: number) => { let k = 1; while (k < 3 && x > ruler[k][1]) k++; const [a, b] = [ruler[k - 1], ruler[k]]; return Math.round(a[0] + ((x - a[1]) / Math.max(1, b[1] - a[1])) * (b[0] - a[0])); };
console.log(`${bot}, seeds ${seeds}, horde x${PUSH}, waves 1 to ${WAVES}\nhardship | lives lost (each seed) | against none | like health | gold earned | seconds`);
for (const h of sets) console.log(`${h || 'none'} | ${mean(h, 'lost').toFixed(0)} (${got.get(h)!.map((r) => r.lost).join(', ')}) | x${(mean(h, 'lost') / Math.max(1, mean('', 'lost'))).toFixed(2)} | ${like(mean(h, 'lost')) >= 0 ? '+' : ''}${like(mean(h, 'lost'))}% | ${mean(h, 'gold').toFixed(0)} | ${mean(h, 'secs').toFixed(0)}`);
