// Balance runs on GitHub (.github/workflows/balance.yml), asked for in tools/balance/job.json:
//   modes (bot.mts), seeds, ascension, layouts (empty: each seed's own map), env (BAN, GOLEM, HP, WAVES, ...).
//   node tools/balance/job.mjs list          the runs, as a job matrix
//   node tools/balance/job.mjs run           plays the run in $MODE $SEED $LAYOUT and writes result.json
//   node tools/balance/job.mjs table <dir>   one table of every result.json below <dir>
import { readFileSync, writeFileSync, readdirSync, statSync, appendFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const job = JSON.parse(readFileSync(new URL('./job.json', import.meta.url), 'utf8')), [what, dir] = process.argv.slice(2);

if (what === 'list') {
  const maps = job.layouts?.length ? job.layouts : [''];
  const include = job.modes.flatMap((mode) => job.seeds.flatMap((seed) => maps.map((layout) => ({ mode, seed, layout: String(layout) }))));
  if (include.length > 256) throw new Error(`${include.length} runs: GitHub takes 256 at most`);
  console.log(`matrix=${JSON.stringify({ include })}`);
}

if (what === 'run') {
  const { MODE, SEED, LAYOUT } = process.env;
  const args = ['--import', 'tsx', 'tools/balance/bot.mts', String(Number(SEED)), MODE, String(job.ascension ?? 0), ...(LAYOUT ? [String(Number(LAYOUT))] : [])];
  const env = { ...process.env, WHY: '1', ...Object.fromEntries(Object.entries(job.env ?? {}).map(([k, v]) => [k, String(v)])) };
  const out = spawnSync('node', args, { env, encoding: 'utf8', timeout: 35 * 60e3, maxBuffer: 1e8 });
  console.log(out.stdout); console.error(out.stderr);
  const row = out.stdout.split('\n').find((l) => l.startsWith('ROW ')) ?? '', get = (k) => new RegExp(`${k}=(\\S+)`).exec(row)?.[1] ?? '';
  const waves = [...out.stdout.matchAll(/ w(\d+) towers=(\d+) lvl=([\d.]+) gold=(\d+) lives (\S+)->(\S+) .*? t=(\d+)s/g)].map((m) => ({ wave: +m[1], towers: +m[2], level: +m[3], gold: +m[4], lives: Math.max(0, +m[6]), sec: +m[7] }));
  const lost = [...out.stdout.matchAll(/^LIVES LOST (.*)$/gm)].at(-1)?.[1] ?? '';
  // boss waves: its health, how far along its road it fell (1 = the gate), what was left of it, lives lost in that wave
  const bosses = [...out.stdout.matchAll(/ w(\d+) .* lives (\S+)->(\S+) .*BOSS (\d+) fell at ([\d.]+) \((-?\d+) left\)/g)].map((m) => `w${m[1]} ${Math.round(+m[4] / 1000)}k ${+m[5] >= 0.985 ? `through with ${Math.round((100 * m[6]) / m[4])}%` : `fell at ${m[5]}`}, ${Math.round(m[2] - Math.max(0, m[3]))} lives`).join('; ');
  const r = { mode: MODE, seed: +SEED, layout: get('layout'), result: / won /.test(row) ? 'won' : /lost (\d+)/.exec(row)?.[1] ?? 'no result', lives: get('lives'), spent: get('spent'), idle: get('idle'), towers: get('towers'), top: row.split(/ towers=\d+ /)[1] ?? '', lost, bosses, waves };
  writeFileSync('result.json', JSON.stringify(r));
  console.log('RESULT LINE', line(r));
  if (r.result === 'no result') process.exit(1);
}

function line(r) {
  const at = (n) => { const w = r.waves.find((x) => x.wave === n); return w ? String(w.lives) : '-'; };
  return [r.mode.replace('synergy-', ''), r.seed, r.layout, r.result === 'won' ? 'won' : `lost ${r.result}`, r.lives, `${at(7)}/${at(14)}`, r.spent, r.idle, r.top, r.lost, r.bosses ?? ''].join(' | ');
}

if (what === 'table') {
  const files = (d) => readdirSync(d).flatMap((f) => { const p = `${d}/${f}`; return statSync(p).isDirectory() ? files(p) : f === 'result.json' ? [p] : []; });
  const all = files(dir).map((f) => JSON.parse(readFileSync(f, 'utf8'))).sort((a, b) => job.modes.indexOf(a.mode) - job.modes.indexOf(b.mode) || a.seed - b.seed);
  const out = [`${job.note ?? ''} (commit ${(process.env.GITHUB_SHA ?? '').slice(0, 7)}, Ascension ${job.ascension ?? 0}, env ${JSON.stringify(job.env ?? {})})`, '',
    'plan | seed | map | result | lives | lives after 7/14 | gold spent | gold left | top three towers | lives lost to | bosses', '--- | --- | --- | --- | --- | --- | --- | --- | --- | --- | ---', ...all.map(line), '',
    'plan | won | waves lost at | towers, mean level and gold after 6 | after 13 | longest wave', '--- | --- | --- | --- | --- | ---'];
  for (const mode of job.modes) {
    const rs = all.filter((r) => r.mode === mode); if (!rs.length) continue;
    const mean = (n) => { const ws = rs.map((r) => r.waves.find((w) => w.wave === n)).filter(Boolean), avg = (k) => (ws.reduce((s, w) => s + w[k], 0) / ws.length).toFixed(1); return ws.length ? `${avg('towers')}, ${avg('level')}, ${Math.round(avg('gold'))}` : '-'; };
    out.push([mode.replace('synergy-', ''), `${rs.filter((r) => r.result === 'won').length} of ${rs.length}`, rs.filter((r) => r.result !== 'won').map((r) => r.result).join(' ') || '-', mean(6), mean(13), `${Math.max(...rs.flatMap((r) => r.waves.map((w) => w.sec)))} s`].join(' | '));
  }
  const missing = job.modes.length * job.seeds.length * (job.layouts?.length || 1) - all.length;
  if (missing) out.push('', `${missing} runs gave no result (see their jobs)`);
  console.log(out.join('\n'));
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${out.join('\n')}\n`);
}
