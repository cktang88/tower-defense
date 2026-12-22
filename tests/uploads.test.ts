import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';

test('no buffer is marked dynamic: three uploads those whole, in every pass of every frame, changed or not', () => {
  const hits = execSync('grep -rln "DynamicDrawUsage" src || true', { encoding: 'utf8' }).trim();
  assert.equal(hits, '', 'use needsUpdate with addUpdateRange instead');
});
