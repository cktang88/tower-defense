// Balance runs on GitHub (.github/workflows/balance.yml), asked for in tools/balance/job.json:
//   modes (bot.mts), seeds, ascension, layouts (empty: each seed's own map), env (BAN, HP, WAVES, ...).
//   variants { name: env }: the whole batch once per name, to compare a change with what is; _shift n moves each seed n maps on (pair),
//     _at <full commit> plays the game as it was then (its src) with today's bot
//   node tools/balance/job.mjs list          the runs, as a job matrix
//   node tools/balance/job.mjs run           plays the run in $MODE $SEED $LAYOUT and writes result.json
//   node tools/balance/job.mjs table <dir>   one table of every result.json below <dir>
//   node tools/balance/job.mjs logs <dir>    the same from saved job logs named <mode>_<seed>_<map>_<variant>.txt, while a batch still runs
import { readFileSync, writeFileSync, readdirSync, statSync, appendFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const { INERT } = ['table', 'logs'].includes(process.argv[2]) ? await (async () => { (await import('tsx/esm/api')).register(); return import('../../src/sim/inert.ts'); })().catch((e) => { console.error(`which runes do nothing is not known here: ${e.message}`); return { INERT: {} }; }) : { INERT: {} };
const job = JSON.parse(readFileSync(new URL('./job.json', import.meta.url), 'utf8')), [what, dir] = process.argv.slice(2);

const variants = job.variants ?? { '': {} };

if (what === 'list') {
  const maps = job.layouts?.length ? job.layouts : ['']; // every seed on every map, or with `pair` the first seed on the first map, the second on the second...
  const include = Object.entries(variants).flatMap(([variant, env]) => job.modes.flatMap((mode) => job.seeds.flatMap((seed, k) => (job.pair ? [maps[(k + (env._shift ?? 0)) % maps.length]] : maps).map((layout) => ({ mode, seed, layout: String(layout), variant })))));
  // `mixed`: the plans take turns, and each plan meets the maps on other seeds than the plan before it
  if (job.mixed) include.splice(0, include.length, ...Object.keys(variants).flatMap((variant) => job.seeds.flatMap((seed, k) => job.modes.map((mode, m) => ({ mode, seed, layout: String(maps[(k + m) % maps.length]), variant })))));
  if (job.only) include.splice(0, include.length, ...include.filter((r) => job.only.includes(`${r.mode} ${r.seed}`))); // just these games again: "synergy-rift 23"
  if (job.github && process.env.GITHUB_OUTPUT) include.splice(0, include.length, ...job.github.flatMap((v) => include.filter((r) => r.variant === v))); // in this order; the other variants are played on other machines (machine.sh)
  const first = Object.keys(variants)[0]; for (let k = include.length - 1; k >= 0; k--) if ((include[k].mode.startsWith('agree-') || include[k].mode === 'check') && (include[k].variant !== first || (include[k].mode === 'check' && include[k].seed !== job.seeds[0]))) include.splice(k, 1); // does the trial agree with the real wave: no variants
  if (include.length > 256) throw new Error(`${include.length} runs: GitHub takes 256 at most`);
  console.log(`matrix=${JSON.stringify({ include })}`);
}

if (what === 'run') {
  const { MODE, SEED, LAYOUT, VARIANT = '' } = process.env;
  if (MODE === 'check') { const out = spawnSync('node', ['--import', 'tsx', '--test', 'tests/planner.test.ts'], { env: { ...process.env, FULL: '1' }, encoding: 'utf8' }); console.log(out.stdout); process.exit(out.status ?? 1); }
  if (MODE.startsWith('agree-')) {
    const out = spawnSync('node', ['--import', 'tsx', 'tools/balance/agree.mts', String(Number(LAYOUT)), MODE.slice(6), String(Number(SEED))], { env: { ...process.env, SETTINGS: JSON.stringify(job.settings ?? [{}]) }, encoding: 'utf8', timeout: (process.env.LIMIT ?? 180) * 60e3 });
    console.log(out.stdout); console.error(out.stderr); const agree = [...out.stdout.matchAll(/^AGREE (.*)$/gm)].map((m) => m[1].split(' | '));
    writeFileSync(dir ?? 'result.json', JSON.stringify({ agree, mode: MODE, seed: +SEED, variant: VARIANT })); process.exit(agree.length ? 0 : 1);
  }
  const args = ['--import', 'tsx', 'tools/balance/bot.mts', String(Number(SEED)), MODE, String(job.danger ?? job.ascension ?? 0), ...(LAYOUT ? [String(Number(LAYOUT))] : [])];
  const env = { ...process.env, WHY: '1', ...Object.fromEntries(Object.entries({ ...job.env, ...variants[VARIANT] }).filter(([k]) => k[0] !== '_').map(([k, v]) => [k, String(v)])) };
  const at = variants[VARIANT]?._at;
  if (at) for (const git of [['fetch', '--depth', '1', 'origin', at], ['checkout', at, '--', 'src']]) { const q = spawnSync('git', git, { encoding: 'utf8' }); if (q.status) throw new Error(q.stderr); }
  const out = spawnSync('node', args, { env, encoding: 'utf8', timeout: (process.env.LIMIT ?? 180) * 60e3, maxBuffer: 1e8 });
  console.log(out.stdout); console.error(out.stderr);
  const r = read(`${out.stdout}\n${out.stderr}`, { variant: VARIANT, mode: MODE, seed: +SEED });
  writeFileSync(dir ?? 'result.json', JSON.stringify(r));
  console.log('RESULT LINE', line(r));
  if (!played(r)) process.exit(1);
}

/** a run that crashed or was cut off is neither won nor lost: no table counts it */
function played(r) { return !/^(no result|crashed)/.test(r.result); }

/** what a run printed, as the row of a table */
function read(text, id) {
  const row = text.split('\n').find((l) => l.startsWith('ROW ')) ?? '', get = (k) => new RegExp(`${k}=(\\S+)`).exec(row)?.[1] ?? '';
  const crash = /\b(\w*Error: [^\n]*)/.exec(text)?.[1].replaceAll('|', '/');
  const waves = [...text.matchAll(/ w(\d+) towers=(\d+) lvl=([\d.]+) gold=(\d+) lives (\S+)->(\S+) .*? reach=([\d.]+) t=(\d+)s([^\n]*)/g)].map((m) => ({ wave: +m[1], towers: +m[2], level: +m[3], gold: +m[4], lives: Math.max(0, +m[6]), reach: +m[7], sec: +m[8], lost: [...(m[9].split(' LOST ')[1] ?? '').matchAll(/:(\d+)/g)].reduce((n, x) => n + +x[1], 0) }));
  const builds = JSON.parse(text.split('\n').find((l) => l.startsWith('BUILDS '))?.slice(7) ?? '[]');
  const lost = [...text.matchAll(/^LIVES LOST (.*)$/gm)].at(-1)?.[1] ?? '';
  // boss waves: its health, how far along its road it fell (1 = the gate), what was left of it, lives lost in that wave
  const bosses = [...text.matchAll(/ w(\d+) .* lives (\S+)->(\S+) .*BOSS (\d+) fell at ([\d.]+) \((-?\d+) left\)/g)].map((m) => `w${m[1]} ${Math.round(+m[4] / 1000)}k ${+m[5] >= 0.985 ? `through with ${Math.round((100 * m[6]) / m[4])}%` : `fell at ${m[5]}`}, ${Math.round(m[2] - Math.max(0, m[3]))} lives`).join('; ');
  return { ...id, layout: get('layout'), result: / won /.test(row) ? 'won' : /lost (\d+)/.exec(row)?.[1] ?? (crash ? `crashed: ${crash}` : 'no result'), lives: get('lives'), spent: get('spent'), idle: get('idle'), towers: get('towers'), top: row.split(/ towers=\d+ /)[1] ?? '', lost, bosses, waves, builds, kinds: [...text.matchAll(/^KINDS (\d+) (.+)$/gm)].flatMap((m) => m[2].split(' ').map((x) => { const [kind, n, far, out] = x.split(':'); return { wave: +m[1], kind, n: +n, far: +far, out: +out }; })), fights: [...text.matchAll(/^FIGHT (\w+) wave (\d+) (\d+) s (fell|got away)$/gm)].map((m) => ({ kind: m[1], wave: +m[2], sec: +m[3], fell: m[4] === 'fell' })), heavy: [...text.matchAll(/^HEAVY (\w+) (.*?) \| biggest blow ([\d.]+)% of its health, (.*), wave (\d+)$/gm)].map((m) => ({ kind: m[1], by: m[2].split(' ').map((x) => x.split(':')).map(([k, v]) => [k.trim(), +v]), blow: +m[3], who: m[4], wave: +m[5] })), owned: (text.match(/^OWNED (.*)$/m)?.[1] ?? '').split(' ').filter(Boolean), trials: [...text.matchAll(/^TRIAL (\S+) (\S+) (\S+) (.*)$/gm)].map((m) => [m[1], m[2], m[3], m[4]]), sets: [...text.matchAll(/^SETS (.*)$/gm)].map((m) => m[1].split(' ')) };
}

function line(r) {
  const at = (n) => { const w = r.waves.find((x) => x.wave === n); return w ? String(w.lives) : '-'; };
  return [...(r.variant ? [r.variant] : []), r.mode.replace('synergy-', ''), r.seed, r.layout, r.result === 'won' || !played(r) ? r.result : `lost ${r.result}`, r.lives, `${at(7)}/${at(14)}`, r.spent, r.idle, r.top, r.lost, r.bosses ?? ''].join(' | ');
}

if (what === 'table' || what === 'logs') {
  const files = (d) => readdirSync(d).flatMap((f) => { const p = `${d}/${f}`; return statSync(p).isDirectory() ? files(p) : f === 'result.json' ? [p] : []; });
  const every = (what === 'logs' ? readdirSync(dir).filter((f) => /\.txt$/.test(f)).map((f) => { const [mode, seed, , ...variant] = f.slice(0, -4).split('_'); return read(readFileSync(`${dir}/${f}`, 'utf8'), { mode, seed: +seed, variant: variant.join('_') }); }) : files(dir).map((f) => JSON.parse(readFileSync(f, 'utf8')))).sort((a, b) => job.modes.indexOf(a.mode) - job.modes.indexOf(b.mode) || a.seed - b.seed);
  const agree = every.filter((r) => r.agree); if (agree.length) agreement(agree.flatMap((r) => r.agree));
  for (const name of Object.keys(variants)) table(name, every.filter((r) => !r.agree && (r.variant ?? '') === name));
}

/** how well each setting of the trial agrees with whole real waves (agree.mts): settings are chosen on maps 0 to 3 and checked on 4 to 7 */
function agreement(rows) {
  const mid = (v) => { const s = [...v].sort((a, b) => a - b); return s.length ? ((s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2).toFixed(2) : '-'; };
  const t = ['', 'trial | maps 0-3 | maps 4-7, kept back | wave 5 / 10 / 15 | real against real | ms a slice | every map and wave', '--- | --- | --- | --- | --- | --- | ---', ...[...new Set(rows.map((r) => r[0]))].map((q) => {
    const rs = rows.filter((r) => r[0] === q).sort((a, b) => a[1] - b[1] || a[2] - b[2]), c = (f, k = 3) => mid(rs.filter(f).map((r) => +r[k]));
    return [q, c((r) => r[1] < 4), c((r) => r[1] > 3), [5, 10, 15].map((w) => c((r) => +r[2] === w)).join(' / '), c(() => true, 4), c(() => true, 7), rs.map((r) => `${r[1]}/${r[2]} ${r[3]}`).join(', ')].join(' | '); })].join('\n');
  console.log(t); if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${t}\n`);
}

function table(name, every) {
  const all = every.filter(played), broken = every.filter((r) => !played(r));
  const out = [...(name ? [`\n## ${name} ${JSON.stringify(variants[name])}`] : []), `${job.note ?? ''} (commit ${(process.env.GITHUB_SHA ?? '').slice(0, 7)}, Danger ${job.danger ?? job.ascension ?? 0}, env ${JSON.stringify(job.env ?? {})})`, '',
    'plan | seed | map | result | lives | lives after 7/14 | gold spent | gold left | top three towers | lives lost to | bosses', '--- | --- | --- | --- | --- | --- | --- | --- | --- | --- | ---', ...every.map(line), '', ...(broken.length ? [`**${broken.length} of ${every.length} games crashed or were cut off. They are not counted below.**`, ''] : []),
    'plan | won | waves lost at | towers, mean level and gold after 6 | after 13 | longest wave', '--- | --- | --- | --- | --- | ---'];
  for (const mode of job.modes) {
    const rs = all.filter((r) => r.mode === mode); if (!rs.length) continue;
    const mean = (n) => { const ws = rs.map((r) => r.waves.find((w) => w.wave === n)).filter(Boolean), avg = (k) => (ws.reduce((s, w) => s + w[k], 0) / ws.length).toFixed(1); return ws.length ? `${avg('towers')}, ${avg('level')}, ${Math.round(avg('gold'))}` : '-'; };
    out.push([mode.replace('synergy-', ''), `${rs.filter((r) => r.result === 'won').length} of ${rs.length}`, rs.filter((r) => r.result !== 'won').map((r) => r.result).join(' ') || '-', mean(6), mean(13), `${Math.max(...rs.flatMap((r) => r.waves.map((w) => w.sec)))} s`].join(' | '));
  }
  const good = all.filter((r) => r.mode.startsWith('synergy-') && !['allcrowd', 'clash', 'hoard'].includes(r.mode.slice(8))); // the plans that set the difficulty
  // how a run goes and what ends it: lives of the runs still alive after each of these waves, what took the lives in the runs that were lost
  out.push('', 'plan | won | median last wave | lives left after 3 / 5 / 7 / 9 / 11 / 13 / 15 / 17 / 19 (runs still alive) | gold left at the end, won / lost | in lost runs the lives went to', '--- | --- | --- | --- | --- | ---');
  for (const mode of [...job.modes, '']) {
    const rs = all.filter((r) => !mode || r.mode === mode); if (!rs.length) continue;
    const avg = (v) => (v.length ? String(Math.round(v.reduce((x, y) => x + y, 0) / v.length)) : '-'), won = rs.filter((r) => r.result === 'won'), gone = rs.filter((r) => r.result !== 'won');
    const last = rs.map((r) => (r.result === 'won' ? 21 : +r.result)).sort((x, y) => x - y), n = last.length, by = {};
    for (const r of gone) for (const x of r.lost.split(' ')) { const [k, v] = x.split(':'); if (v) by[k] = (by[k] ?? 0) + +v; }
    const sum = Object.values(by).reduce((x, y) => x + y, 0);
    out.push([mode.replace('synergy-', '') || 'ALL', `${won.length} of ${n}`, (last[(n - 1) >> 1] + last[n >> 1]) / 2, [3, 5, 7, 9, 11, 13, 15, 17, 19].map((w) => { const v = rs.flatMap((r) => r.waves.filter((q) => q.wave === w && q.lives > 0).map((q) => q.lives)); return `${avg(v)} (${v.length})`; }).join(' / '),
      `${avg(won.map((r) => +r.idle))} / ${avg(gone.map((r) => +r.idle))}`, Object.entries(by).sort((x, y) => y[1] - x[1]).slice(0, 4).map(([k, v]) => `${k} ${Math.round((100 * v) / sum)}%`).join(', ') || '-'].join(' | '));
  }
  { // who takes the lives, won or lost, and who deals the damage
    const by = new Map(), gun = new Map(), sum = (m) => [...m.values()].reduce((x, y) => x + y[0], 0) || 1, add = (m, k, v) => { const o = m.get(k) ?? [0, 0]; o[0] += v; o[1]++; m.set(k, o); };
    for (const r of good) {
      for (const x of r.lost.split(' ')) { const [k, v] = x.split(':'); if (+v) add(by, k, +v); }
      const total = (r.builds ?? []).reduce((n, t) => n + t.dmg, 0) || 1, d = {}; for (const t of r.builds ?? []) d[t.d] = (d[t.d] ?? 0) + t.dmg / total; for (const [k, v] of Object.entries(d)) add(gun, k, v);
    }
    const kinds = good.flatMap((r) => r.kinds ?? []), names = [...new Set(kinds.map((k) => k.kind))];
    if (names.length) out.push('', 'kind | how far it gets on average, % of its way, act 1 / 2 / 3 | through the gate, act 1 / 2 / 3', '--- | --- | ---', ...names.map((k) => { const q = [0, 1, 2].map((a) => kinds.filter((x) => x.kind === k && Math.min(2, Math.floor((x.wave - 1) / 7)) === a)), n = (v) => v.reduce((s, x) => s + x.n, 0);
      return `${k} | ${q.map((v) => (n(v) ? Math.round(v.reduce((s, x) => s + x.far * x.n, 0) / n(v)) : '-')).join(' / ')} | ${q.map((v) => (n(v) ? `${((100 * v.reduce((s, x) => s + x.out, 0)) / n(v)).toFixed(1)}%` : '-')).join(' / ')}`; }));
    const fights = good.flatMap((r) => r.fights ?? []), quart = (v, q) => [...v].sort((x, y) => x - y)[Math.floor(q * (v.length - 1))];
    if (fights.length) out.push('', 'boss waves: seconds from the first blow to the last | how many | fell | shortest quarter / median / longest quarter', '--- | --- | --- | ---', ...[7, 14, 21].flatMap((w) => ['boss', 'juggernaut'].map((k) => [w, k, fights.filter((f) => f.wave === w && f.kind === k)])).filter((x) => x[2].length).map(([w, k, f]) => `wave ${w}, ${k} | ${f.length} | ${f.filter((x) => x.fell).length} | ${[0.25, 0.5, 0.75].map((q) => quart(f.map((x) => x.sec), q)).join(' / ')}`));
    for (const kind of ['boss', 'juggernaut']) {
      out.push('', `${kind} brought down by | plan | biggest single blow, of its full health`, '--- | --- | ---');
      for (const mode of job.modes) {
        const hs = all.filter((r) => r.mode === mode).flatMap((r) => (r.heavy ?? []).filter((h) => h.kind === kind)); if (!hs.length) continue;
        const m = new Map(); for (const h of hs) for (const [k, v] of h.by) m.set(k, (m.get(k) ?? 0) + v / hs.length); const top = hs.sort((x, y) => y.blow - x.blow)[0];
        out.push([[...m].sort((x, y) => y[1] - x[1]).slice(0, 5).map(([k, v]) => `${k} ${v.toFixed(0)}%`).join(', '), mode.replace('synergy-', ''), `${top.blow}% by ${top.who}, wave ${top.wave}`].join(' | '));
      }
    }
    for (const [what, m] of [['lives taken by (all competent games)', by], ['damage dealt by', gun]]) out.push('', `${what} | share | in how many of ${good.length} games`, '--- | --- | ---', ...[...m].sort((x, y) => y[1][0] - x[1][0]).map(([k, [v, n]]) => `${k} | ${Math.round((100 * v) / sum(m))}% | ${n}`));
  }
  // tension: lives lost by act, how far the front of a wave got (walkers, 1 = the gate), close waves (5 lives lost, or the front in the last 5% of the road)
  const close = (w) => w.lost >= 5 || w.reach >= 0.95, act = (w) => Math.min(2, Math.floor((w.wave - 1) / 7));
  out.push('', 'plan | lives lost act 1 / 2 / 3 | close waves act 1 / 2 / 3 | mean front act 1 / 2 / 3 | lost in act 1 / 2 / 3', '--- | --- | --- | --- | ---');
  for (const [name, rs] of [...job.modes.map((m) => [m.replace('synergy-', ''), all.filter((r) => r.mode === m)]), ['ALL COMPETENT', good]]) {
    if (!rs.length) continue;
    const per = (f) => [0, 1, 2].map((a) => { const ws = rs.map((r) => r.waves.filter((w) => act(w) === a)).filter((x) => x.length); return ws.length ? f(ws) : '-'; }).join(' / ');
    out.push([name, per((ws) => (ws.flat().reduce((n, w) => n + w.lost, 0) / ws.length).toFixed(1)), per((ws) => (ws.flat().filter(close).length / ws.length).toFixed(1)), per((ws) => (ws.flat().reduce((n, w) => n + w.reach, 0) / ws.flat().length).toFixed(2)), [0, 1, 2].map((a) => rs.filter((r) => r.result !== 'won' && Math.min(2, Math.floor((+r.result - 1) / 7)) === a).length).join(' / ')].join(' | '));
  }
  out.push('', `front of each wave, all competent runs (mean / share of runs in which it was close): ${Array.from({ length: 21 }, (_, k) => { const ws = good.map((r) => r.waves.find((w) => w.wave === k + 1)).filter(Boolean); return ws.length ? `${k + 1}: ${(ws.reduce((n, w) => n + w.reach, 0) / ws.length).toFixed(2)}/${Math.round((100 * ws.filter(close).length) / ws.length)}%` : ''; }).join('  ')}`);
  // what winning runs are made of
  const wins = good.filter((r) => r.result === 'won' && r.builds?.length);
  if (wins.length) { // choice, not presence: a rune counts only in runs that owned it and on weapons it does something on
    const pc = (x) => `${Math.round(100 * x)}%`, all = wins.flatMap((r) => r.builds.map((t) => ({ ...t, own: r.owned ?? [] }))), works = (m, d) => !INERT[m]?.[d], mean = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
    const ids = [...new Set(wins.flatMap((r) => r.owned ?? []))].map((m) => { const can = all.filter((t) => t.own.includes(m) && works(m, t.d)); return [m, wins.filter((r) => r.owned.includes(m)).length, can.length, can.filter((t) => t.m.includes(m)).length / Math.max(1, can.length)]; });
    out.push('', `winning runs own ${mean(wins.map((r) => (r.owned ?? []).length)).toFixed(1)} different runes; their towers hold ${mean(all.map((t) => t.m.length)).toFixed(1)} (${mean(all.map((t) => new Set(t.m).size)).toFixed(1)} different) at level ${mean(all.map((t) => t.l)).toFixed(1)}, of ${mean(all.map((t) => t.own.filter((m) => works(m, t.d)).length)).toFixed(1)} that work on them`,
      '', 'rune | winning runs that owned it | their towers it works on | chosen on', '--- | --- | --- | ---', ...ids.sort((a, b) => b[3] - a[3]).map(([m, a, n, b]) => `${m} | ${a} of ${wins.length} | ${n} | ${pc(b)}`));
    const weapons = [...new Set(all.map((t) => t.d))].map((d) => { const ts = all.filter((t) => t.d === d), use = [...new Set(ts.flatMap((t) => t.own))].filter((m) => works(m, d)).map((m) => { const can = ts.filter((t) => t.own.includes(m)); return [m, can.length, can.filter((t) => t.m.includes(m)).length / can.length]; }).filter(([, n]) => n >= 5).sort((a, b) => b[2] - a[2]); return [d, ts.length, use]; }).sort((a, b) => b[1] - a[1]);
    out.push('', 'weapon | towers | chosen most when owned (at least 5 towers)', '--- | --- | ---', ...weapons.map(([d, n, use]) => `${d} | ${n} | ${use.slice(0, 5).map(([m, , x]) => `${m} ${pc(x)}`).join(', ')}`));
  }
  const sets = good.flatMap((r) => r.sets ?? []); // [weapon, runes to choose from, slots, bare, best set, its worth, best other set, its worth]
  if (sets.length) {
    const share = (x) => (x[7] - x[3]) / (x[5] - x[3]), ok = sets.filter((x) => x[5] - x[3] > 0.02), by = [...new Set(ok.map((x) => x[0]))];
    out.push('', 'weapon | cases | the best set that shares at most one rune adds, of what the best adds (median) | cases in which it adds 83% or more', '--- | --- | --- | ---', ...['ALL', ...by].map((d) => { const v = ok.filter((x) => d === 'ALL' || x[0] === d).map(share).sort((a, b) => a - b); return `${d} | ${v.length} | ${Math.round(100 * v[Math.floor(v.length / 2)])}% | ${v.filter((x) => x >= 0.83).length}`; }));
  }
  if (wins.length) for (const [what, pick] of [['rune', (t) => [...new Set(t.m)]], ['weapon', (t) => [t.d]], ['element', (t) => [t.e]], ['path', (t) => t.s], ['trigger', (t) => (t.t ? [t.t] : [])], ['Keystone', (t) => t.c]]) {
    const n = new Map(), dmg = new Map(), tw = new Map();
    for (const r of wins) { const sum = r.builds.reduce((s, t) => s + t.dmg, 0) || 1, seen = new Set(); for (const t of r.builds) for (const k of pick(t)) { seen.add(k); tw.set(k, (tw.get(k) ?? 0) + 1); dmg.set(k, (dmg.get(k) ?? 0) + t.dmg / sum); } for (const k of seen) n.set(k, (n.get(k) ?? 0) + 1); }
    const towers = wins.reduce((s, r) => s + r.builds.length, 0), pc = (x) => `${Math.round(100 * x)}%`;
    out.push('', `${what} | in winning runs | on their towers | towers with it did`, '--- | --- | --- | ---', ...[...n].sort((a, b) => dmg.get(b[0]) - dmg.get(a[0])).map(([k, c]) => [k, pc(c / wins.length), pc(tw.get(k) / towers), pc(dmg.get(k) / wins.length)].join(' | ')));
  }
  // what the player saw when it tried: how often each choice was on the table, how often it was the best one, what it added on average (points of 100)
  for (const kind of ['path', 'rune']) {
    const seen = new Map();
    for (const r of good) for (const [k, weapon, tier, list] of r.trials ?? []) {
      if (k !== kind) continue;
      const vs = list.split(' ').map((x) => { const j = x.lastIndexOf(':'); return [x.slice(0, j), +x.slice(j + 1)]; }), top = Math.max(...vs.map((x) => x[1]));
      for (const [id, v] of vs) { const key = kind === 'path' ? `${weapon} ${+tier + 1} ${id}` : `${weapon} ${id}`, o = seen.get(key) ?? { n: 0, best: 0, sum: 0 }; o.n++; o.sum += v; if (v === top) o.best++; seen.set(key, o); }
    }
    if (seen.size) out.push('', `${kind} tried | times | the best | added on average`, '--- | --- | --- | ---', ...[...seen].filter(([, o]) => o.n >= 4).sort((a, b) => (a[0].split(' ').slice(0, kind === 'path' ? 2 : 1).join() < b[0].split(' ').slice(0, kind === 'path' ? 2 : 1).join() ? -1 : a[0].split(' ').slice(0, kind === 'path' ? 2 : 1).join() > b[0].split(' ').slice(0, kind === 'path' ? 2 : 1).join() ? 1 : b[1].sum / b[1].n - a[1].sum / a[1].n)).map(([k, o]) => `${k} | ${o.n} | ${Math.round((100 * o.best) / o.n)}% | ${((100 * o.sum) / o.n).toFixed(1)}`));
  }
  const maps = [...new Set(all.map((r) => r.layout))].sort();
  out.push('', `won by map: ${maps.map((m) => { const rs = good.filter((r) => r.layout === m); return `map ${m} ${rs.filter((r) => r.result === 'won').length} of ${rs.length}`; }).join(', ')}`);
  const missing = job.modes.length * job.seeds.length * (job.pair ? 1 : job.layouts?.length || 1) - all.length;
  if (missing) out.push('', `${missing} runs gave no result (see their jobs)`);
  console.log(out.join('\n'));
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${out.join('\n')}\n`);
}
