import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Shake } from '../src/render/shake';

const run = (perSecond: number, amount: number, sec: number) => {
  const s = new Shake(), seen: number[] = [];
  for (let f = 0, owed = 0; f < sec * 60; f++) { for (owed += perSecond / 60; owed >= 1; owed--) s.jolt(amount); s.update(1 / 60); seen.push(s.value); }
  return seen;
};
test('one blast kicks, and dies away within a second', () => {
  const s = new Shake(); s.jolt(0.5); assert.ok(s.value > 0.45);
  for (let i = 0; i < 60; i++) s.update(1 / 60);
  assert.ok(s.value < 0.01);
});
test('a battery of void gatlings leaves the camera still', () => {
  for (const [rate, amount] of [[30, 0.6], [200, 0.2], [400, 0.06], [2000, 0.015]] as const) {
    const late = run(rate, amount, 10).slice(120);
    assert.ok(Math.max(...late) < 0.05, `${rate} jolts of ${amount} a second still shake by ${Math.max(...late).toFixed(3)}`);
  }
});
test('a boss falling is felt even in the thick of it', () => {
  const s = new Shake(); for (let i = 0; i < 600; i++) { s.jolt(0.6); s.update(1 / 60); }
  s.jolt(1, true); assert.ok(s.value > 0.9);
});
test('a pause does not keep the camera shaking: the shake dies away in real time', async () => {
  const { readFileSync } = await import('node:fs');
  assert.match(readFileSync('src/main.ts', 'utf8'), /const real = this\.clock\.getDelta\(\), dt = Math\.min\(0\.05, real\);[\s\S]*this\.fx\.calm\(dt\);\s*this\.rig\.shake/);
  assert.doesNotMatch(readFileSync('src/render/fx/index.ts', 'utf8').replace(/calm\(dt: number\).*/, ''), /shaker\.update/);
});
