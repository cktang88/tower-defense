// Which tests does a change need? Prints the test files that import a changed file, directly or through others.
// Used by tools/test.sh --changed.
//   node tools/test-for.mjs [file...]      (default: everything that differs from origin/main, new files included)
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const sh = (c) => execSync(c, { encoding: 'utf8' }).split('\n').filter(Boolean);
const changed = new Set((process.argv.length > 2 ? process.argv.slice(2) : [...sh('git diff --name-only origin/main'), ...sh('git ls-files -o --exclude-standard')]).map((f) => path.normalize(f)));
const seen = new Map();
const find = (from, spec) => {
  const b = path.normalize(path.join(path.dirname(from), spec)).replace(/\.js$/, '');
  return [b, b + '.ts', b + '.mts', b + '.mjs', b + '/index.ts'].find((f) => fs.existsSync(f) && fs.statSync(f).isFile());
};
function deps(f) { // every file f pulls in; type-only imports and strings that name a repo file count too
  if (seen.has(f)) return seen.get(f);
  const out = []; seen.set(f, out);
  if (!/\.(ts|mts|mjs)$/.test(f)) return out;
  const s = fs.readFileSync(f, 'utf8');
  for (const m of s.matchAll(/(?:from|import)\s*\(?\s*['"`](\.[^'"`]+)['"`]/g)) { const d = find(f, m[1]); if (d) out.push(d); }
  for (const m of s.matchAll(/['"`](?:\.\.?\/)*((?:src|tools|public|scripts)\/[\w./-]+)['"`]/g)) if (fs.existsSync(m[1])) out.push(path.normalize(m[1]));
  return out;
}
const hits = (test, file) => { // how many imports away the changed file is, or 0
  const done = new Set(); let ring = [test];
  for (let depth = 0; ring.length; depth++) {
    const next = [];
    for (const f of ring) {
      if (done.has(f)) continue; done.add(f);
      if (f === file || (fs.statSync(f).isDirectory() && file.startsWith(f + '/'))) return depth || 1;
      // a tool or a helper in tests/ is part of the test that uses it: what it imports counts as the test's own import
      if (fs.statSync(f).isFile()) (depth && /^(tools|tests)\//.test(f) ? ring : next).push(...deps(f));
    }
    ring = next;
  }
  return 0;
};
// a hub such as world.ts is behind most tests: then only those that use it directly. GitHub runs the whole suite on every push.
const HUB = 14, pick = new Set(), tests = fs.readdirSync('tests').filter((f) => f.endsWith('.test.ts')).map((f) => 'tests/' + f);
for (const c of changed) {
  const near = tests.map((t) => [t, hits(t, c)]).filter(([, d]) => d);
  const direct = near.filter(([, d]) => d === 1);
  for (const [t] of near.length > HUB ? direct : near) pick.add(t);
}
console.log([...pick].sort().join('\n'));
