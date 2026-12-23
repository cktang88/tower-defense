// No effect may bleach the screen, on dark ground or on snow: about 8% of it above 0.9 at zoom 62, 10% for a moment, never over 8% for longer
// than 0.15 s. Drawn frame by frame through the game's real post passes; all kinds, elements and paths: tools/lightrender/glare.mts --all
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// the brightest of them by default (a minute and a half); GLARE_ALL=1: every kind in the whitest of its elements, and all that the powers draw (five minutes)
const KINDS = !process.env.GLARE_ALL ? '(siege|meteor|heartquake) lightning|cast (nova|pillar)|power (Meteors|Tempest)' : '(blast|siege|pulse|stone|mine|lance|burst|heartquake|meteor|lightning|twelve blasts) lightning|cast (nova|beam|tornado|storm|explosion|pillar)|power|meteor gold';
for (const land of ['dark', 'snow']) test(`no effect bleaches the screen on ${land === 'snow' ? 'snow' : 'dark ground'}`, async () => {
  const json = join(tmpdir(), `glare-${process.pid}-${land}.json`);
  await new Promise<void>((done, fail) => execFile(process.execPath, ['--import', 'tsx', 'tools/lightrender/glare.mts', '--only', KINDS, '--json', json], { env: { ...process.env, LAND: land, HZ: '20', W: '256' }, maxBuffer: 1 << 26 }, (e) => (e ? fail(e) : done())));
  const all: { name: string; most: number; long: number }[] = JSON.parse(readFileSync(json, 'utf8')); rmSync(json);
  assert.ok(all.length > 6, `${all.length} effects drawn`);
  assert.deepEqual(all.filter((g) => g.most > 0.105 || g.long > 0.151).map((g) => `${g.name}: ${(g.most * 100).toFixed(1)}%, ${g.long.toFixed(2)} s`), []);
  assert.ok(Math.max(...all.map((g) => g.most)) > 0.02, 'still bright enough to be seen');
});
