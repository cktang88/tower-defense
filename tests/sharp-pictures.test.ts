// No picture is drawn larger than it is. tests/drawn.json says how wide each one gets on 1920x1080 and 2560x1440, on plain and
// dense screens (tools/ui/sharp.cjs measures that in the real interface); here every file is held against it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { PAINTINGS } from '../src/ui/paintings';

const DRAWN: Record<string, [number, number, string, string]> = JSON.parse(readFileSync('tests/drawn.json', 'utf8'));
/** how much larger than its pixels: a plain screen shows every step, on a dense one (2 pixels a point) half as sharp again is still sharp */
const SLACK = [1.2, 1.75];
/** soft on purpose: nothing in them has an edge */
const SOFT: [RegExp, string][] = [[/key\/mist/, 'mist'], [/vignette|rays|foil|smoke/, 'light without edges'], [/bar-(blood|mana)/, 'streaks of liquid, drawn out along the bar']];
const widths = (files: string[]): Record<string, number> => JSON.parse(execFileSync('python3', ['-c', 'import json,sys\nfrom PIL import Image\nprint(json.dumps({f:Image.open(f).width for f in sys.argv[1:]}))', ...files], { encoding: 'utf8' }));

test('no picture is drawn larger than its pixels', () => {
  const files = Object.keys(DRAWN).filter((f) => !f.endsWith('.avif') && existsSync(`public/assets/${f}`)).map((f) => `public/assets/${f}`), w = widths(files);
  assert.ok(files.length > 40, 'the measured pictures were not found');
  const bad = files.filter((f) => !SOFT.some(([re]) => re.test(f))).flatMap((f) => [0, 1].flatMap((k) => { const d = DRAWN[f.slice(14)], n = d[k] as number; return n > w[f] * SLACK[k] ? [`${f}: ${w[f]} wide, drawn ${n} (${d[k + 2]}, ${k + 1} pixels a point)`] : []; }));
  assert.deepEqual(bad, [], 'bake these larger, then run tools/ui/sharp.cjs again');
});
