// The big paintings: every file the code and the README name is there, and none is heavier than its budget.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { PAINTINGS } from '../src/ui/paintings';
import { battlePictures, loadingPicture } from '../src/load/pictures';
import { LEVELS } from '../src/game/levels';

const file = (n: string, i: number, w: number, t = 'avif') => `public/assets/ui/key/${n}-${i}-${w}.${t}`;
/** bytes a picture may weigh, all its layers together */
const BUDGET: Record<number, number> = { 1280: 330e3, 1920: 650e3, 2560: 1.2e6, 3840: 1.9e6 };

test('every painting comes in every width, and stays within its budget', () => {
  for (const [name, p] of Object.entries(PAINTINGS)) {
    const widths: number[] = [1280, ...p.widths]; assert.ok(widths.includes(1920) && Math.max(...widths) >= 2560, `${name}: 1920 and at least 2560 are needed`);
    for (const w of widths) {
      const sum = p.layers.reduce((s, _, i) => { assert.ok(existsSync(file(name, i, w)), `${file(name, i, w)} is missing`); return s + statSync(file(name, i, w)).size; }, 0);
      assert.ok(sum < BUDGET[w], `${name} at ${w}: ${sum >> 10} KiB`);
    }
    p.layers.forEach((_, i) => assert.ok(existsSync(file(name, i, 1920, 'webp')), `${name}-${i} has no WebP for older browsers`));
  }
});

test('a loading screen shows the picture of its battle, or one that fits the land and changes from run to run', () => {
  const have = battlePictures(), levels = LEVELS.map((l) => l.id as string);
  for (const n of have) { assert.ok(levels.includes(n), `${n} is no battle`); assert.equal(loadingPicture(n, 'barrows', 1), n); assert.ok((PAINTINGS as Record<string, { blur?: string }>)[`battle-${n}`].blur, `${n} has no blurred first moment`); }
  if (have.includes('tide') && have.includes('lean')) assert.ok(new Set([0, 1, 2, 3].map((s) => loadingPicture(undefined, 'barrows', s))).size > 1);
});

test('the pictures of the README are there and light', () => {
  const md = readFileSync('README.md', 'utf8'), art = [...md.matchAll(/(?:src="|\()(docs\/art\/[^")]+)/g)].map((m) => m[1]); assert.ok(art.length > 0);
  for (const f of new Set(art)) { assert.ok(existsSync(f), `${f} is missing`); assert.ok(statSync(f).size < 260e3, `${f}: ${statSync(f).size >> 10} KiB`); }
  for (const [, f] of md.matchAll(/href="(public\/[^"]+)"/g)) assert.ok(existsSync(f), `${f} is missing`);
});
