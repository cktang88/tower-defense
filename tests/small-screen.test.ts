// On a phone held sideways the interface is drawn at about 0.7 of its size. src/ui/small.css keeps the words of the battle at 12 px
// of the screen: its two factors must belong to the zooms the panels really have.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fitZoom } from '../src/ui/scale';

const css = (f: string) => fs.readFileSync(`src/ui/${f}.css`, 'utf8');
test('the words of the battle are 12 px or more on a phone', () => {
  const small = css('small'), least = Number(/--least: calc\((\d+)px \/ var\(--z\)\)/.exec(small)?.[1]);
  assert.ok(least >= 12);
  assert.match(css('style'), /max-height: 620px\) \{ #towerpanel \{ zoom: 0\.84;.*#wavepanel \{ zoom: 0\.84;/, 'the wave panel has another zoom: change --under84 in small.css');
  assert.match(small, /--under84: calc\(var\(--least\) \/ 0\.84\)/);
  // the smallest words in the panels of a tower and an enemy are 14 px of their own
  for (const m of small.matchAll(/zoom: calc\(([\d.]+) \/ var\(--z\)\)/g)) assert.ok(14 * Number(m[1]) >= 12, m[0]);
  const own = [...css('panels').matchAll(/(\.tp-[^{}]*|\.spec-card[^{}]*)\{([^}]*)\}/g)].flatMap((m) => [...m[2].matchAll(/(?:font-size: |font: \d+ )([\d.]+)px/g)].map((q) => Number(q[1])));
  assert.ok(own.length > 10 && Math.min(...own) >= 14, `${Math.min(...own)} px in panels.css`);
  // the rules apply on phones, and not to a small laptop window
  for (const [w, h] of [[844, 390], [932, 430], [667, 375], [740, 360]]) assert.ok(fitZoom(1, w, h) < 0.86, `${w} x ${h}`);
  assert.ok(fitZoom(1, 1024, 600) >= 0.86);
});
