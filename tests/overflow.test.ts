import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

test('a spot with more light than a pixel holds does not blacken the screen', () => {
  const said = execFileSync('node', ['--import', 'tsx', 'tools/lightrender/overflow.mts'], { encoding: 'utf8', timeout: 90000, stdio: ['ignore', 'pipe', 'ignore'] }).trim().split('\n').at(-1)!;
  for (const [what, dark] of Object.entries(JSON.parse(said) as Record<string, number>)) assert.ok(dark < 0.01, `${what}: ${(dark * 100).toFixed(1)}% of the picture went dark`);
});
