// Runs begun in an older version of the game and gone on with in this one: random play there, and every kind of save it left
// is opened here, compared with what is written in it, and played on at random. Needs the whole history or a remote to fetch from.
//   node --import tsx tools/fuzz/oldsaves.mts <commit> [map=0] [seeds=3] [saves of each=5] [first seed=1] [grown] [oldpaths]
//   grown: every tower there is at level 9 with paths of that version; oldpaths: this version plays with the paths from before 23 December 2026 too, else with its own.
//   The old version has the paths it was played with: a commit from before that day never the new ones (PATHS2 unset).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const KEY = 'cataclysm-foundry-run-v1', [sha, ...rest] = process.argv.slice(2), [map = 0, seeds = 3, each = 5, first = 1] = rest.filter((a) => !['paths2', 'grown', 'oldpaths'].includes(a)).map(Number);
const root = resolve(import.meta.dirname, '../..'), git = (...a: string[]) => execFileSync('git', a, { cwd: root, stdio: ['ignore', 'pipe', 'inherit'] }).toString().trim();
let dir = process.env.OLD ?? '';
if (!dir) {
  dir = join(mkdtempSync(join(tmpdir(), 'old-')), 'game');
  try { git('cat-file', '-e', `${sha}^{commit}`); } catch { git('fetch', '--depth', '1', 'origin', sha); }
  git('worktree', 'add', '--detach', dir, sha);
}
if (!existsSync(join(dir, 'node_modules'))) symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'));
const old = await import(pathToFileURL(join(dir, 'tools/fuzz/player.mts')).href), was = globalThis.localStorage, kept: Record<string, string>[] = [];
// the old player keeps its store to itself: note all it writes
const now: Record<string, string> = {}, set = was.setItem.bind(was), drop = was.removeItem.bind(was);
was.setItem = (k: string, v: string) => { set(k, v); now[k] = v; if (k === KEY) kept.push({ ...now }); };
was.removeItem = (k: string) => { drop(k); delete now[k]; };
// it builds little from what it earns: gold, and towers of every weapon to begin with
const { Game: Old } = await import(pathToFileURL(join(dir, 'src/game/game.ts')).href), C = await import('../../src/sim/components'), begin = Old.prototype.newRun, { specsForTier: oldPaths } = await import(pathToFileURL(join(dir, 'src/sim/specs.ts')).href);
Old.prototype.newRun = function (seed: number, opts: { idle?: boolean } = {}) {
  begin.call(this, seed, opts.idle ? opts : { danger: seed % 9, ...opts }); if (opts.idle) return;
  this.world.gold += 40000; const mods = ['orbit', 'catalyst', 'multishot', 'pierce', 'explosive', 'homing'];
  for (let k = 0, n = 0; k < 900 && n < 12; k++) { const x = ((k * 37) % 150) - 75, z = ((k * 53) % 140) - 60; if (this.canPlace(x, z) && this.placeTower({ delivery: C.ALL_DELIVERIES[(n + seed) % C.ALL_DELIVERIES.length], element: C.ALL_ELEMENTS[(n * 3 + seed) % C.ALL_ELEMENTS.length], mods: [mods[n % 6], mods[(n + seed) % 6]].slice(0, 1 + (n % 2)), when: 'none', what: 'nova' }, x, z)) n++; }
  if (!rest.includes('grown') && !rest.includes('paths2')) return; // all of them grown up, with paths of the old kind
  this.world.gold += 1e6; let q = seed;
  for (const t of this.world.towers) { while (t.level < 9) this.buyLevel(t.id); for (const tier of [0, 1, 2]) { const can = oldPaths(tier, t.recipe.delivery); this.chooseSpec(t.id, can[(q = (q * 16807) % 2147483647) % can.length].id); } }
  this.world.gold = 40000;
};
const saves: { seed: number; store: Record<string, string> }[] = [];
for (let s = first; s < first + seeds; s++) {
  for (const k in now) delete now[k]; kept.length = 0;
  old.playRandom(s, 260, false, s % 3 !== 0, map); // the rounds from wave 12 on have endless lives
  const all = kept.filter((k, i) => i === kept.length - 1 || k[KEY] !== kept[i + 1][KEY]), horde = all.filter((k) => JSON.parse(k[KEY]).horde?.length);
  const pickFrom = (l: typeof all, n: number) => l.filter((_, i) => Math.floor((i * n) / l.length) !== Math.floor(((i - 1) * n) / l.length) || i === 0).slice(0, n);
  for (const store of new Set([...pickFrom(horde, 2), ...pickFrom(all, each)])) saves.push({ seed: s, store });
}
const { PATHS } = await import('../../src/sim/paths'); if (rest.includes('oldpaths')) PATHS.on = false;
const { specsThatFit } = await import('../../src/sim/specs');
const { playRandom } = await import('./player.mts'), { Game } = await import('../../src/game/game');
let failed = 0;
for (const [n, { seed, store }] of saves.entries()) {
  const s = JSON.parse(store[KEY]), bad: string[] = [], warn = console.warn; console.warn = (...a) => { bad.push(String((a[1] as Error)?.stack ?? a[0])); };
  localStorage.removeItem(KEY);
  for (const [k, v] of Object.entries(store)) localStorage.setItem(k, v);
  const g = new Game(); g.toast = () => {};
  if (g.loadSave()) {
    const w = g.world, same = (what: string, a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) bad.push(`${what}: ${JSON.stringify(b)} was ${JSON.stringify(a)}`); };
    same('gold', s.gold, w.gold); same('lives', [s.lives, s.maxLives], [w.lives, w.maxLives]); same('towers', s.towers.length, w.towers.length); same('harder', !!s.harder, g.run.harder);
    same('enemies on the road', s.horde?.length ?? 0, w.aliveCount); same('wave', s.wave + Number(!!s.horde?.length), g.run.wave);
    same('runes', s.towers.map((t: { recipe: unknown }) => t.recipe), w.towers.map((t) => t.recipe)); same('paths', s.towers.map((t: { specs?: string[]; recipe: { delivery: 'bolt' } }) => (PATHS.on ? specsThatFit(t.specs ?? [], t.recipe.delivery) : t.specs ?? [])), w.towers.map((t) => t.specs ?? []));
    same('Keystones', s.towers.map((t: { cores?: string[] }) => t.cores ?? []), w.towers.map((t) => t.cores ?? []));
    same('levels and what was paid', s.towers.map((t: { level: number; xp: number; invested: number }) => [t.level, t.xp, t.invested]), w.towers.map((t) => [t.level, t.xp, g.invested(t)]));
  } else bad.push('does not open');
  console.warn = warn;
  if (!bad.length) { const a = playRandom(seed + 500, 90, false, s.lives > 1e4, map, store), b = playRandom(seed + 500, 90, true, s.lives > 1e4, map, store); bad.push(...a.errors, ...b.errors.filter((e) => !a.errors.includes(e))); if (a.sign !== b.sign) { let i = 0; while (a.sign[i] === b.sign[i]) i++; bad.push(`closing and continuing changed the run: ${a.sign.slice(Math.max(0, i - 60), i + 40)} <> ${b.sign.slice(Math.max(0, i - 10), i + 40)}`); } }
  console.log(`map ${map} seed ${seed} save ${n}: wave ${s.wave}, ${s.phase}, ${s.horde?.length ?? 0} on the road, ${s.towers.length} towers ${bad.length ? '' : 'ok'}`);
  for (const e of bad.slice(0, 5)) console.log('  ' + e.slice(0, 500));
  failed += Number(bad.length > 0);
}
console.log(`${saves.length} saves, ${failed} with a fault`);
process.exitCode = failed || !saves.length ? 1 : 0;
