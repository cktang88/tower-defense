// One player's sieges, one after another on the same save: what each brings that is new, what can be bought and opened between them,
// and what the player is shown to aim for.
//   node --import tsx tools/balance/career.mts [player] [sieges]      player 1, 2, ... draws other hordes; LOOK=a,b,... the bots, one a siege
//   FOLLOW=1: from the third siege on the player builds what the game proposes (game/aims.ts), with the plan that fits it
// Between sieges the player opens the first gift on the table, buys the cheapest thing on the shelf that is not a rune they own, takes a new
// Master once, and goes a step up in Danger after a siege that got past the second Warlord.
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
const store: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } };
const { loadMeta, saveMeta, metaCost, partInfo } = await import('../../src/game/run');
const M = await import('../../src/game/meta');
const { giftChoices, openGift, rewardKey, goalText, GOAL_BY_ID, NUMERAL } = await import('../../src/game/goals');
const { aimOf } = await import('../../src/game/aims');
const who = Number(process.argv[2] || 1), many = Number(process.argv[3] || 8);
const MODES = (process.env.LOOK || 'novice,naive,naive,smart,smart,synergy-shatter,synergy-livewire,synergy-hunters').split(',');
const file = join(mkdtempSync(join(tmpdir(), 'career-')), 'save.json'), run = promisify(execFile);
const name = (r: { kind: string; id: string }) => `${M.rewardInfo(r as never).name} (${r.kind})`;
const FOLLOW: Record<string, string> = { prisms: 'synergy-lenses', shatters: 'synergy-shatter', chasm: 'synergy-rift', combos: 'synergy-wildfire', masters: 'synergy-hunters', danger: 'synergy-livewire' };
let step = 0, next = '', played = new Set<string>();
for (let n = 1; n <= many; n++) {
  const mode = next && FOLLOW[next] || MODES[Math.min(n, MODES.length) - 1], seed = who * 100 + n;
  const { stdout } = await run('node', ['--import', 'tsx', 'tools/balance/bot.mts', String(seed), mode, String(step)], { env: { ...process.env, SAVE: file, ...(n === 1 && { FRESH: '1' }) }, maxBuffer: 1e9 });
  const res = stdout.match(/RESULT .*/)![0].split(' '), goals = stdout.match(/GOALS .*/)?.[0];
  for (const k of Object.keys(store)) delete store[k];
  Object.assign(store, JSON.parse(readFileSync(file, 'utf8')));
  const m = loadMeta(), p = M.prog(m), r = JSON.parse(stdout.match(/RECAP (.*)/)?.[1] ?? 'null');
  console.log(`\n== Siege ${n}: ${mode}, Danger ${step}, ${M.MASTER_BY_ID[p.master].name}: ${res[4]} in wave ${res[6]}. ${goals}`);
  console.log(`   goals won: ${(r?.gains ?? []).map((g: any) => `${GOAL_BY_ID[g.id].name} ${NUMERAL[g.level - 1]} -> ${name(g.reward)}`).join('; ') || 'NONE'}`);
  console.log(`   opened by itself in the siege: ${(r?.mid ?? []).join(', ') || '-'}`);
  const c = giftChoices(p);
  if (c.length) { console.log(`   gifts: ${c.map(name).join(' | ')}  (waiting ${p.waiting.length}); takes the first`); openGift(m, rewardKey(c[0])); } else console.log('   gifts: none');
  const bought: string[] = [];
  for (;;) {
    const keep = M.keepsakeInReach(m);
    if (keep && p.keepsakes.length <= m.unlocked.length / 2) { M.buyKeepsake(m, keep.id); bought.push(keep.name); continue; }
    const rune = M.knownParts(m).filter((k) => !m.unlocked.includes(k) && metaCost(k) <= m.essence).sort((a, b) => metaCost(b) - metaCost(a) || a.localeCompare(b))[0];
    if (rune) { m.essence -= metaCost(rune); m.unlocked.push(rune); bought.push(partInfo(rune)!.name); continue; }
    if (keep) { M.buyKeepsake(m, keep.id); bought.push(keep.name); continue; }
    break;
  }
  console.log(`   buys: ${bought.join(', ') || 'nothing'}  (${m.essence} left)`);
  console.log(`   aims shown: ${M.nextGoals(m, 3).map((s) => `${goalText(s.goal, s.level)} (${Math.round(100 * s.f)}%) -> ${name(s.goal.rewards[s.level])}`).join('; ')}`);
  played.add(p.master);
  M.chooseMaster(m, p.masters.find((x) => !played.has(x)) ?? 'engineer');
  const open = M.dangerOpen(m); step = Number(res[6]) >= 14 ? Math.min(open, step + 1) : step; M.chooseDanger(m, step);
  console.log(`   owns: Masters ${p.masters.join('/')}, ${p.keystones.length} Keystones won, Danger open ${open}, parts ${p.parts.length}, runes bought ${m.unlocked.length}`);
  const aim = aimOf(m); if (aim) console.log(`   proposed: ${goalText(aim.goal, aim.level)} -> ${name(aim.goal.rewards[aim.level])}`);
  if (process.env.FOLLOW && n >= 2) next = aim?.goal.id ?? '';
  saveMeta(m); writeFileSync(file, JSON.stringify(store));
}
