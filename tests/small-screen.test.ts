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
  assert.match(css('fit'), /max-height: 620px\) \{ #towerpanel \{ zoom: 0\.84;.*#wavepanel \{ zoom: 0\.84;/, 'the wave panel has another zoom: change --under84 in small.css');
  assert.match(small, /--under84: calc\(var\(--least\) \/ 0\.84\)/);
  // the smallest words in the panels of a tower and an enemy are 14 px of their own
  for (const m of small.matchAll(/zoom: calc\(([\d.]+) \/ var\(--z\)\)/g)) assert.ok(14 * Number(m[1]) >= 12, m[0]);
  const own = [...css('panels').matchAll(/(\.tp-[^{}]*|\.spec-card[^{}]*)\{([^}]*)\}/g)].flatMap((m) => [...m[2].matchAll(/(?:font-size: |font: \d+ )([\d.]+)px/g)].map((q) => Number(q[1])));
  assert.ok(own.length > 10 && Math.min(...own) >= 14, `${Math.min(...own)} px in panels.css`);
  // the rules apply on phones, and not to a small laptop window
  for (const [w, h] of [[844, 390], [932, 430], [667, 375], [740, 360]]) assert.ok(fitZoom(1, w, h) < 0.86, `${w} x ${h}`);
  assert.ok(fitZoom(1, 1024, 600) >= 0.86);
});

test('Begin wave never lies over the button that puts a rune in', () => {
  // phone: it goes while a tower's panel is open, and the panel stands over the mana orb
  assert.match(css('small'), /#ui\.phone:has\(#towerpanel:not\(\.hidden\)\) #wavepanel \{ display: none; \}/);
  assert.match(css('small'), /#ui\.phone #towerpanel \{ z-index: \d/);
  // a window up to 1640 px wide: where the panel starts and how high it may be must add up to less than where Begin wave starts
  const n = (re: RegExp, from: string) => Number(re.exec(from)?.[1]);
  const st = css('fit'), under = n(/#towerpanel\.above \{ --under: (\d+)px/, st), wave = n(/max-width: 1640px\) \{ #wavepanel \{ bottom: (\d+)px/, st);
  const low = n(/\(max-height: 860px\)[^{]*\{ #towerpanel \{ top: (\d+)px/, st), tall = n(/#towerpanel \{ position: absolute; right: 10px; top: (\d+)px/, css('panels'));
  const lowMax = n(/#wavepanel \{ bottom: 138px; \} #towerpanel \{ max-height: calc\(100cqh - (\d+)px/, st), tallMax = n(/min-height: 860\.1px\) \{ #towerpanel \{ max-height: calc\(100cqh - (\d+)px/, st);
  for (const [top, less] of [[low, lowMax], [tall, tallMax]]) assert.ok(less + under - top >= wave + 58, `panel ends ${less + under - top} px above the edge, Begin wave reaches ${wave + 58}`);
});

test('an enemy\'s panel can be closed on a phone', () => {
  // its portrait is folded away there, and the close button with it lay under the title
  assert.ok(Number(/#ui\.phone \.insp-portrait \{ height: 0;[^}]*z-index: (\d)/.exec(css('small'))?.[1]) >= 2);
});

test('a message leaves the three paths of a tower free, however narrow the window', () => {
  const voice = css('voice'), num = (s: string, re: RegExp) => Number(re.exec(s)?.[1] ?? NaN);
  const panel = num(css('fit'), /#towerpanel:has\(\.tp-ask\) \{ width: (\d+)px/), to = num(voice, /max-width: (\d+)px\) \{ #ui\.choosing #say/);
  const shift = num(voice, /#ui\.choosing #say \{ translate: (-?\d+)px/), less = num(voice, /#ui\.choosing \.say \{ max-width: calc\(100cqw - (\d+)px/);
  for (let w = 1024; w <= to; w++) assert.ok(w / 2 + shift + (w - less) / 2 <= w - 10 - panel, `it lies over the panel at ${w} px`);
  assert.ok((to + 1) / 2 + 510 / 2 <= to + 1 - 10 - panel, 'and wider windows have the room (the longest message is 510 px)');
});

test('reward cards on a phone: real pixels, no word under 13 of them, and an offer of four can be swiped', () => {
  const st = css('reward'), own = st.slice(st.indexOf('a phone: low cards'), st.indexOf('@media (prefers-reduced-motion'));
  const sizes = [...own.matchAll(/font-size: ([\d.]+)px/g)].map((m) => Number(m[1]));
  assert.ok(sizes.length > 6 && Math.min(...sizes) >= 13, `${Math.min(...sizes)} px`);
  for (const c of ['rw-type', 'rw-gain', 'rw-price', 'rw-also', 'rw-fit', 'air', 'evo-hint', 'mt-fits']) assert.ok(own.includes(`.${c}`), `${c} keeps the size of a large screen`);
  assert.match(own, /\.sm\.many \{ overflow-x: auto/); assert.match(own, /touch-action: pan-x/);
  assert.match(fs.readFileSync('src/ui/reward.ts', 'utf8'), /'--fit', \(1 \/ z\)/, 'the stage is drawn at the size of the screen');
});

test('the choice of a path on a phone: no word under 13 px', () => {
  const st = css('small'), zoom = Number(/#ui\.phone #towerpanel \{ zoom: calc\(([\d.]+) \//.exec(st)?.[1]);
  const size = Number(/#towerpanel:has\(\.tp-ask\) :is\(\.spec-card small, \.spec-card em, \.tp-bars, \.tp-bars \*\) \{ font-size: ([\d.]+)px/.exec(st)?.[1]), name = Number(/\.spec-card b \{ font-size: (\d+)px/.exec(css('panels'))?.[1]);
  assert.ok(size * zoom >= 13 && name * zoom >= 13, `${size * zoom} and ${name * zoom} px`);
});
