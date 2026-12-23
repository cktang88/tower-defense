// The screens the title can stand without come as a download of their own (src/ui/late.ts). One direct import would quietly put them back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';

/** every file that comes along with this one: static imports only, types not counted */
function along(entry: string): Set<string> {
  const seen = new Set<string>(), todo = [entry];
  for (let f; (f = todo.pop());) {
    if (seen.has(f)) continue; seen.add(f);
    if (!f.endsWith('.ts')) continue;
    for (const m of readFileSync(f, 'utf8').matchAll(/^(?:import|export)\s+(?!type\b)(?:[^'";]*?\bfrom\s+)?'(\.[^']+)'/gm)) {
      const at = normalize(join(dirname(f), m[1])), to = [at, `${at}.ts`, `${at}/index.ts`].find((x) => /\.\w+$/.test(x) && existsSync(x));
      if (to) todo.push(to);
    }
  }
  return seen;
}

test('the first download holds none of the screens that come after the title', () => {
  const first = along('src/main.ts'), late = along('src/ui/screens.ts');
  assert.ok(first.has('src/ui/ui.ts') && first.has('src/ui/late.ts') && first.size > 150, `${first.size} files`);
  for (const n of ['screens', 'forge', 'meta', 'goals', 'campaign', 'settings', 'end', 'reward', 'summary', 'inspector', 'homeland', 'danger', 'wave', 'first-runes']) {
    assert.ok(late.has(`src/ui/${n}.ts`), `${n} comes with the screens`);
    assert.ok(!first.has(`src/ui/${n}.ts`), `src/ui/${n}.ts is in the first download: import it through src/ui/late.ts`);
  }
  assert.ok(!first.has('src/game/lore.ts'));
  assert.deepEqual([...late].filter((f) => f.endsWith('.css') && first.has(f)), ['src/ui/painting.css']); // the title has a painting too
});

test('nothing of the screens can be asked before they are here, and everything after', async () => {
  const L = await import('../src/ui/late');
  assert.equal(L.homelandOpen(), false);
  assert.throws(() => L.dangerHTML({} as never), /before the screens/);
  assert.equal(L.noReport.act('play', ''), false); assert.equal(L.noInspector.focus(), null);
});
