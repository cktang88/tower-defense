import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BARS, BarRule, barKind } from '../src/render/horde/bars';
import { AFFIX } from '../src/sim/enemies';

const FAR = 90 ** 2;
const rule = (inView: number, setting: BarRule['setting'] = 'auto'): BarRule => { const r = new BarRule(); r.setting = setting; r.begin(1 / 60, 999); r.begin(1 / 60, inView); return r; };

test('in a crowd only champions, big ones and the foe one looks at wear a bar', () => {
  const r = rule(600); r.selected = 4; r.hovered = 5;
  assert.equal(r.wants(1, true, 0, false, FAR), false, 'a goblin');
  assert.equal(r.wants(1, true, AFFIX.hasted, false, FAR), false, 'one of hundreds of Hasted goblins');
  assert.equal(r.wants(1, true, AFFIX.champion | AFFIX.hasted, false, FAR), true, 'a champion');
  assert.equal(r.wants(1, true, 0, true, FAR), true, 'an ogre, a juggernaut, a Warlord');
  assert.equal(r.wants(1, false, AFFIX.champion, true, FAR), false, 'not before it is hurt');
  assert.ok(r.wants(4, false, 0, false, FAR) && r.wants(5, false, 0, false, FAR), 'selected or under the pointer: also unhurt');
  assert.equal(r.wants(1, true, 0, false, 20 ** 2), true, 'close to the camera');
});

test('with few in view everyone hurt wears one, and at the limit the bars do not come and go', () => {
  assert.equal(rule(BARS.few).wants(1, true, 0, false, FAR), true);
  assert.equal(rule(BARS.few + 1).wants(1, true, 0, false, FAR), false);
  const r = rule(BARS.few); let changes = 0, was = true;
  for (let f = 0; f < 300; f++) { r.begin(1 / 60, BARS.few + (f % 9)); const on = r.wants(1, true, 0, false, FAR); if (on !== was) changes++; was = on; }
  assert.equal(changes, 0);
  r.begin(1 / 60, BARS.many + 1); assert.equal(r.wants(1, true, 0, false, FAR), false);
  const mid = ((BARS.near + BARS.far) / 2) ** 2;
  assert.equal(r.wants(1, true, 0, false, mid), false); r.shown[1] = 1; assert.equal(r.wants(1, true, 0, false, mid), true, 'nor at the distance');
});

test('Always is every hurt foe, Never is none', () => {
  assert.equal(rule(5000, 'always').wants(1, true, 0, false, FAR), true); assert.equal(rule(5000, 'always').wants(1, false, 0, false, FAR), false);
  const r = rule(3, 'never'); r.selected = 1; assert.equal(r.wants(1, true, AFFIX.champion, true, 1), false);
});

test('a bar fades in and out, and its kind survives the packing', () => {
  const r = rule(10); let last = 0, n = 0;
  while (r.ease(7, true) < 1) { assert.ok(r.shown[7] - last < 0.06, 'no jump'); last = r.shown[7]; n++; }
  assert.ok(Math.abs(n / 60 - BARS.fade) < 0.05);
  while (r.ease(7, false) > 0) n--;
  assert.ok(Math.abs(n) <= 1, 'as slowly out as in');
  for (const k of [0, 1, 2, 3]) for (const s of [0, 0.5, 1]) { const y = barKind(k, s) + 0.01, kind = Math.floor(y); assert.equal(kind, k); assert.ok(Math.abs(1 - (y - 0.01 - kind) / 0.98 - s) < 1e-9); }
});
