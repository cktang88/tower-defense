// No effect may show the flat piece it is drawn on: a pale box round a flame, a cut-off cloud, a glow with a rim.
// tools/lightrender/edges.mts draws every kind of every see-through material by itself, through haze, and measures its border.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SEE_THROUGH, bad, type Verdict } from '../tools/lightrender/edges.mts';

const ROOT = 'src/render';
const code = (f: string): string => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/^\s*(\/\/|\*|\/\*).*$/gm, '').replace(/\/\/ .*$/gm, '');
const files = (fs.readdirSync(ROOT, { recursive: true }) as string[]).filter((f) => f.endsWith('.ts')).map((f) => f.replaceAll('\\', '/'));

test('every see-through material is on the list: a new one needs a sheet, or a reason why its edge may show', () => {
  for (const f of files) {
    const n = (code(f).match(/\btransparent\s*[:=]\s*true|\balphaTest\s*[:=]\s*[\d.]/g) ?? []).length, listed = (SEE_THROUGH[f] ?? []).length;
    assert.equal(n, listed, `${f} makes ${n} see-through materials, tools/lightrender/edges.mts lists ${listed}. Add it there.`);
  }
  for (const f of Object.keys(SEE_THROUGH)) assert.ok(files.includes(f), `${f} is gone: take it off the list`);
});

test('haze is made in one place: three\'s own would paint the empty part of every glow', () => {
  for (const f of files) if (f !== 'haze.ts') {
    assert.ok(!/\b(fog|rangeFog|densityFog)\s*\(/.test(code(f)), `${f} makes its own fog: use haze() from src/render/haze.ts`);
    if (/fogNode\s*=/.test(code(f))) assert.match(code(f), /fogNode\s*=\s*haze\(/, f);
  }
});

test('no smoothstep with its edges the wrong way round: browsers may draw anything for those', () => {
  for (const f of files) for (const m of code(f).matchAll(/(?<![\w])smoothstep\(\s*(?:float\()?(-?[\d.]+)\)?\s*,\s*(?:float\()?(-?[\d.]+)/g)) assert.ok(+m[1] < +m[2], `${f}: ${m[0]}...: use ss()`);
});

test('nothing of any effect reaches the border of its piece, at any age, seed or strength', () => {
  const out = path.join(os.tmpdir(), `edges-${process.pid}.json`);
  execFileSync(process.execPath, ['--import', 'tsx', 'tools/lightrender/edges.mts', '--json', out], { stdio: ['ignore', 'ignore', 'pipe'], timeout: 300000 });
  const all = JSON.parse(fs.readFileSync(out, 'utf8')) as Verdict[]; fs.unlinkSync(out);
  assert.deepEqual(all.filter(bad).map((v) => `${v.sheet}: ${v.cell} still shows ${v.edge.toExponential(1)} at its border`), []);
  // each kind was really drawn
  const peak = new Map<string, number>();
  for (const v of all) { const k = `${v.sheet}: ${v.cell.replace(/ (age|x\d|shadow).*/, '')}`; peak.set(k, Math.max(peak.get(k) ?? 0, v.peak)); }
  const blank = [...peak].filter(([k, p]) => p < 0.01 && !k.startsWith('abyss-mist')).map(([k]) => k);
  assert.deepEqual(blank, []);
  for (const name of Object.values(SEE_THROUGH).flat().filter((s) => !/^(solid|cut out|picture): /.test(s)).flatMap((s) => s.split(', '))) assert.ok(all.some((v) => v.sheet.startsWith(name)), `no sheet called ${name}`);
});
