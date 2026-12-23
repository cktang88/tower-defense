// No battlefield is dark or red: brightness and road colour of real maps in the light of their hours, measured from drawn pictures (tools/lightrender/tones.mts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const measure = (maps: string, lands: string): { name: string; mean: number; red: number }[] =>
  execFileSync(process.execPath, ['--import', 'tsx', 'tools/lightrender/tones.mts', '', maps, lands], { encoding: 'utf8', env: { ...process.env, W: '192', H: '108', LR_DIST: '120' }, stdio: ['ignore', 'pipe', 'ignore'], timeout: 400_000 })
    .split('\n').flatMap((l) => { const m = /^(\w+) +(\d) mean ([\d.]+) .*red\/blue ([\d.]+)/.exec(l); return m ? [{ name: `${m[1]} ${m[2]}`, mean: +m[3], red: +m[4] }] : []; });

test('the darkest maps are bright enough from the play camera, and no road is red', () => {
  const all = [...measure('0,3', 'barrows'), ...measure('4,7', 'inferno')]; // the first map of all, the storm, the burning sky, and the reddest road
  assert.equal(all.length, 4);
  for (const m of all) { assert.ok(m.mean >= 0.29, `${m.name}: mean brightness ${m.mean}`); assert.ok(m.red <= 2, `${m.name}: road red over blue ${m.red}`); }
});
